import {
  formatBusinessDate,
  type LegalPath,
  LEGAL_PAGES,
  PENDING_LEGAL_TEXT,
  type PublishedPolicy,
  toBusinessDate,
} from '@samkrushi/shared';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';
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
        <ul key={i} className="my-3 list-disc space-y-1 pl-6 marker:text-ink-3">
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
        <h3 key={i} className="mt-5 mb-2 text-sm font-bold text-ink">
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
        <h2 key={i} className="mt-[22px] mb-2 text-base font-bold text-ink">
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
  return <div className="text-sm leading-6 text-ink-2">{out}</div>;
}

/** "Version 2 · effective Fri, 4 Dec 2026" (IST date). */
const versionLine = (policy: PublishedPolicy) =>
  `Version ${policy.version} · effective ${formatBusinessDate(toBusinessDate(new Date(policy.effectiveFrom)))}`;

/** The white page card of the public pages (m2 design M2-H, 820 px). */
export function PublicCard({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="w-full max-w-[820px] self-start rounded-2xl border border-line bg-white px-6 py-8 sm:px-11 sm:py-[34px]">
      <p className="text-[11.5px] font-semibold tracking-[1px] text-ink-3">{eyebrow}</p>
      <h1 className="mt-1.5 text-[30px] leading-[38px] font-bold tracking-[-0.4px] text-ink">
        {title}
      </h1>
      {children}
    </article>
  );
}

/** "Content pending founder/legal approval" in the design's note. */
export function PendingNote({ className }: { className?: string }) {
  return (
    <div
      className={cx(
        'flex items-start gap-2.5 rounded-xl bg-tint px-3.5 py-3 text-[12.5px] leading-[18px] text-ink',
        className,
      )}
      data-testid="legal-pending"
    >
      <Icon name="info" size={17} className="mt-px text-brand-deep" />
      <span>{PENDING_LEGAL_TEXT}</span>
    </div>
  );
}

/** A public legal page: the published versions of its policies, or "pending". */
export async function LegalPage({ path }: { path: LegalPath }) {
  const page = LEGAL_PAGES[path];
  const all = await publishedPolicies();
  const sections = page.policies
    .map((type) => all.find((p) => p.type === type))
    .filter((p): p is PublishedPolicy => Boolean(p));
  // A page with one policy shows its version under the page title; others title each policy.
  const single = page.policies.length === 1 ? sections[0] : undefined;

  return (
    <PublicCard eyebrow="POLICY" title={page.title}>
      {sections.length === 0 ? (
        <PendingNote className="mt-5" />
      ) : (
        <>
          {single ? <p className="mt-1.5 text-[13px] text-ink-2">{versionLine(single)}</p> : null}
          {sections.map((s) => (
            <section key={s.type} className="mt-6" data-testid={`legal-${s.type}`}>
              {single ? null : (
                <>
                  <h2 className="text-xl font-bold text-ink">{s.title}</h2>
                  <p className="mt-1 text-[13px] text-ink-2">{versionLine(s)}</p>
                </>
              )}
              <PolicyText text={s.bodyMarkdown} />
            </section>
          ))}
        </>
      )}
    </PublicCard>
  );
}
