import {
  LEGAL_PAGES,
  POLICY_LABELS,
  PUBLISHABLE_POLICIES,
  type PublishablePolicy,
} from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  formatDateTimeIst,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PublishPolicyForm } from './publish-form';

export const metadata: Metadata = { title: 'Policies' };

/**
 * Customer policies and the public legal pages (master §13.8, decision 55).
 * Only founder/legal-approved text belongs here: until a version is
 * published, the public page says "Content pending founder/legal approval".
 */
export default async function PoliciesPage() {
  await requireCapability('managePolicies');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('policy_versions')
    .select('id, policy_type, version_number, title, status, published_at, effective_from')
    .in('policy_type', [...PUBLISHABLE_POLICIES])
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(100);
  const rows = data ?? [];
  const pageFor = (type: string) =>
    Object.entries(LEGAL_PAGES).find(([, page]) =>
      (page.policies as readonly string[]).includes(type),
    )?.[0];

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold text-ink">Policies</h2>
        <p className="text-[12.5px] text-ink-2">
          Text shown on the public legal pages and linked from the app. Publish only
          founder/legal-approved wording.
        </p>
      </div>
      {error ? <Alert tone="danger">Policies could not be loaded.</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="In effect">
          <ul className="divide-y divide-line" data-testid="policies-current">
            {PUBLISHABLE_POLICIES.map((type) => {
              const current = rows.find((r) => r.policy_type === type && r.status === 'published');
              const page = pageFor(type);
              return (
                <li key={type} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{POLICY_LABELS[type]}</span>
                    {page ? (
                      <a
                        className="ml-2 text-xs font-semibold text-brand-deep hover:underline"
                        href={page}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {page}
                      </a>
                    ) : null}
                  </span>
                  {current ? (
                    <Badge tone="success">
                      v{current.version_number} · {formatDateTimeIst(current.published_at)}
                    </Badge>
                  ) : (
                    <Badge tone="warning">Pending approval</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="Publish a new version">
          <PublishPolicyForm />
        </Card>
      </div>
      <Card title="History" description="Every published version, newest first." flush>
        {rows.length ? (
          <Table caption="Policy versions" bare>
            <thead>
              <tr>
                <Th>Policy</Th>
                <Th>Version</Th>
                <Th>Title</Th>
                <Th>Status</Th>
                <Th>Published</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td className="font-semibold">
                    {POLICY_LABELS[r.policy_type as PublishablePolicy]}
                  </Td>
                  <Td className="tabular-nums">v{r.version_number}</Td>
                  <Td>{r.title}</Td>
                  <Td>
                    <Badge tone={r.status === 'published' ? 'success' : 'neutral'}>
                      {r.status === 'published' ? 'Published' : r.status}
                    </Badge>
                  </Td>
                  <Td className="text-ink-2">{formatDateTimeIst(r.published_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState title="Nothing published yet" />
          </div>
        )}
      </Card>
    </>
  );
}
