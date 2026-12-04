import {
  type LegalPath,
  LEGAL_PAGES,
  PENDING_LEGAL_TEXT,
  type PublishedPolicy,
} from '@samkrushi/shared';
import type { ReactNode } from 'react';
import { publishedPolicies } from '@/lib/server/legal';

/**
 * Renders approved policy text: "# " / "## " headings, "- " list items and
 * blank-line separated paragraphs. Everything is text (React escapes it);
 * no HTML from the database is ever injected.
 */
function PolicyText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const out: ReactNode[] = [];
  blocks.forEach((block, i) => {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) return;
    if (lines.every((l) => /^\s*-\s+/.test(l))) {
      out.push(
        <ul key={i} className="my-3 list-disc space-y-1 pl-6">
          {lines.map((l, j) => (
            <li key={j}>{l.replace(/^\s*-\s+/, '')}</li>
          ))}
        </ul>,
      );
      return;
    }
    const first = lines[0] ?? '';
    if (first.startsWith('## ')) {
      out.push(
        <h3 key={i} className="mt-6 mb-2 text-base font-semibold">
          {first.slice(3)}
        </h3>,
      );
      if (lines.length > 1)
        out.push(
          <p key={`${i}p`} className="my-3">
            {lines.slice(1).join(' ')}
          </p>,
        );
      return;
    }
    if (first.startsWith('# ')) {
      out.push(
        <h2 key={i} className="mt-8 mb-2 text-lg font-semibold">
          {first.slice(2)}
        </h2>,
      );
      if (lines.length > 1)
        out.push(
          <p key={`${i}p`} className="my-3">
            {lines.slice(1).join(' ')}
          </p>,
        );
      return;
    }
    out.push(
      <p key={i} className="my-3">
        {lines.join(' ')}
      </p>,
    );
  });
  return <div className="text-sm leading-6 text-slate-800">{out}</div>;
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(
    new Date(iso),
  );
}

/** A public legal page: the published versions of its policies, or "pending". */
export async function LegalPage({ path }: { path: LegalPath }) {
  const page = LEGAL_PAGES[path];
  const all = await publishedPolicies();
  const sections = page.policies
    .map((type) => all.find((p) => p.type === type))
    .filter((p): p is PublishedPolicy => Boolean(p));

  return (
    <article>
      <h1 className="text-2xl font-semibold text-slate-900">{page.title}</h1>
      {sections.length === 0 ? (
        <p
          className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          data-testid="legal-pending"
        >
          {PENDING_LEGAL_TEXT}
        </p>
      ) : (
        sections.map((s) => (
          <section key={s.type} className="mt-6" data-testid={`legal-${s.type}`}>
            {sections.length > 1 ? <h2 className="text-xl font-semibold">{s.title}</h2> : null}
            <p className="mt-1 text-xs text-slate-500">
              Version {s.version} · in effect from {formatDate(s.effectiveFrom)}
            </p>
            <PolicyText text={s.bodyMarkdown} />
          </section>
        ))
      )}
    </article>
  );
}
