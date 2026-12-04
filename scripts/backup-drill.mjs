#!/usr/bin/env node
// Backup and restore drill (Phase 9, decision 57; docs/runbooks/backup-restore.md).
//
//   pnpm drill:restore          dump the LOCAL database, restore it into a
//                               scratch database and prove nothing was lost
//   pnpm drill:restore --keep   keep the scratch database for inspection
//
// What it proves: a logical dump of the application schemas (auth, public,
// private, storage metadata, migration history) restores without a single
// error, with the same tables, row counts, migration version, RLS, policies
// and functions, and identical content for the money and stock tables.
// The database keeps changing while it is dumped (scheduled jobs run every
// minute), so each restored count must lie between the counts taken just
// before and just after the dump.
//
// LOCAL stack only (`pnpm db:start`): runs inside the Supabase db container.
// Vault secrets are not part of the drill: they are re-entered from the
// secrets list after a real restore.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(
  readFileSync(resolve(root, 'supabase/config.toml'), 'utf8'),
)?.[1];
const container = process.env.SUPABASE_DB_CONTAINER ?? `supabase_db_${projectId}`;
if (!/^supabase_db_[A-Za-z0-9_-]+$/.test(container)) {
  throw new Error(`Refusing to run against "${container}": local Supabase db containers only.`);
}

const SOURCE = 'postgres';
const SCRATCH = 'samkrushi_restore_drill';
const DUMP = '/tmp/samkrushi-restore-drill.dump';
const SCHEMAS = ['auth', 'public', 'private', 'storage', 'supabase_migrations'];
const FINGERPRINTED = [
  'public.orders',
  'public.order_items',
  'public.payments',
  'public.refunds',
  'public.inventory_movements',
  'public.product_batches',
  'public.cod_deposits',
  'public.operating_expenses',
  'public.policy_versions',
];

function docker(args, input) {
  const result = spawnSync('docker', ['exec', '-i', container, ...args], {
    input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function psql(database, sql) {
  const result = docker(
    ['psql', '-U', 'supabase_admin', '-d', database, '-At', '-v', 'ON_ERROR_STOP=1', '-q'],
    sql,
  );
  if (result.status !== 0) throw new Error(`psql (${database}) failed:\n${result.stderr}`);
  return result.stdout.trim();
}

const rows = (out) =>
  new Map(
    out
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [key, ...value] = line.split('|');
        return [key, value.join('|')];
      }),
  );

const countsSql = `
select table_schema || '.' || table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
 where table_schema in ('auth', 'public', 'private') and table_type = 'BASE TABLE'
 order by 1;`;

const fingerprintSql = FINGERPRINTED.map(
  (t) => `select '${t}', md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from ${t} x;`,
).join('\n');

const structureSql = `
select 'migration version', coalesce(max(version), '') from supabase_migrations.schema_migrations;
select 'tables with RLS', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public', 'private') and c.relkind = 'r' and c.relrowsecurity;
select 'RLS policies', count(*) from pg_policies where schemaname in ('public', 'private', 'storage');
select 'functions', count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'private');
select 'triggers', count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public', 'private') and not t.tgisinternal;
select 'table grants', count(*) from information_schema.role_table_grants
 where table_schema in ('public', 'private');`;

const seconds = (from) => ((Date.now() - from) / 1000).toFixed(1);

function main() {
  const running = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', container], {
    encoding: 'utf8',
  });
  if (running.stdout.trim() !== 'true') {
    throw new Error(`${container} is not running. Start the local stack: pnpm db:start`);
  }
  console.warn(`Restore drill against ${container}`);

  const before = rows(psql(SOURCE, countsSql));
  const printsBefore = rows(psql(SOURCE, fingerprintSql));
  const structure = rows(psql(SOURCE, structureSql));

  const dumpStart = Date.now();
  const dump = docker([
    'pg_dump',
    '-U',
    'supabase_admin',
    '-d',
    SOURCE,
    '-Fc',
    ...SCHEMAS.flatMap((s) => ['-n', s]),
    '-f',
    DUMP,
  ]);
  if (dump.status !== 0) throw new Error(`pg_dump failed:\n${dump.stderr}`);
  const dumpSeconds = seconds(dumpStart);
  const size = docker(['stat', '-c', '%s', DUMP]).stdout.trim();

  const after = rows(psql(SOURCE, countsSql));
  const printsAfter = rows(psql(SOURCE, fingerprintSql));

  const restoreStart = Date.now();
  psql(
    SOURCE,
    `drop database if exists ${SCRATCH};
     create database ${SCRATCH};`,
  );
  psql(
    SCRATCH,
    `drop schema public cascade;
     create schema if not exists extensions;
     create extension if not exists pgcrypto with schema extensions;
     create extension if not exists pg_trgm with schema extensions;
     create extension if not exists "uuid-ossp" with schema extensions;`,
  );
  const restore = docker(['pg_restore', '-U', 'supabase_admin', '-d', SCRATCH, DUMP]);
  const restoreSeconds = seconds(restoreStart);
  const restoreErrors = restore.stderr
    .split('\n')
    .filter((line) => line.includes('ERROR'))
    .slice(0, 20);

  const restored = rows(psql(SCRATCH, countsSql));
  const printsRestored = rows(psql(SCRATCH, fingerprintSql));
  const restoredStructure = rows(psql(SCRATCH, structureSql));

  const failures = [];
  if (restore.status !== 0 || restoreErrors.length) {
    failures.push(`pg_restore reported errors:\n  ${restoreErrors.join('\n  ')}`);
  }
  for (const [table, value] of before) {
    const lo = Math.min(Number(value), Number(after.get(table) ?? value));
    const hi = Math.max(Number(value), Number(after.get(table) ?? value));
    const got = restored.get(table);
    if (got === undefined) failures.push(`${table}: missing after restore`);
    else if (Number(got) < lo || Number(got) > hi)
      failures.push(`${table}: ${got} rows restored, expected ${lo === hi ? lo : `${lo}–${hi}`}`);
  }
  for (const table of restored.keys()) {
    if (!before.has(table)) failures.push(`${table}: not in the source database`);
  }
  for (const [table, hash] of printsRestored) {
    if (hash !== printsBefore.get(table) && hash !== printsAfter.get(table))
      failures.push(`${table}: content differs from the source`);
  }
  for (const [check, value] of structure) {
    if (restoredStructure.get(check) !== value)
      failures.push(`${check}: ${restoredStructure.get(check)} restored, ${value} in the source`);
  }

  if (!keep) psql(SOURCE, `drop database if exists ${SCRATCH};`);
  docker(['rm', '-f', DUMP]);

  const totalRows = [...restored.values()].reduce((sum, n) => sum + Number(n), 0);
  console.warn(
    [
      `Dump:     ${dumpSeconds} s, ${(Number(size) / 1024 / 1024).toFixed(1)} MB (${SCHEMAS.join(', ')})`,
      `Restore:  ${restoreSeconds} s into ${SCRATCH}${keep ? ' (kept)' : ' (dropped)'}`,
      `Checked:  ${restored.size} tables, ${totalRows} rows, ${printsRestored.size} content fingerprints`,
      ...[...structure].map(([k, v]) => `          ${k}: ${v}`),
    ].join('\n'),
  );
  if (failures.length) {
    console.error(`\nRESTORE DRILL FAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.warn('\nRestore drill passed: the restored database matches the source.');
}

main();
