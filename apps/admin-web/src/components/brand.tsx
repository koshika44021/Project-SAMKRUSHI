import { toBusinessDate } from '@samkrushi/shared';
import Image from 'next/image';
import Link from 'next/link';
import { type PublicLink, PublicNav } from './public-nav';

/** The colour logo (1585 × 430) in public/brand/, which the proxy leaves to the image optimizer. */
export const LOGO_COLOR = '/brand/samkrushi-logo-color.png';
export const LOGO_WHITE = '/brand/samkrushi-logo-white.png';

/** Width for a logo of the given height. */
export const logoWidth = (height: number) => Math.round((height * 1585) / 430);

/**
 * Staff pages outside the dashboard (no access, change password): the logo with the ADMIN tag
 * (m2 design `brandTop`).
 */
export function AdminBrandBar() {
  return (
    <header className="flex h-[68px] shrink-0 items-center gap-3.5 border-b border-line bg-white px-7">
      <Image
        src={LOGO_COLOR}
        alt="SAMKRUSHI"
        width={logoWidth(26)}
        height={26}
        loading="eager"
        className="h-[26px] w-auto"
      />
      <span className="rounded-md bg-tint-2 px-2 py-[3px] text-[10.5px] font-bold tracking-[1px] text-brand-deep">
        ADMIN
      </span>
    </header>
  );
}

/** Top bar of the public pages (m2 design `.pubbar`): the logo and the page links. */
export function PublicHeader({ links }: { links: PublicLink[] }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="flex min-h-[72px] flex-wrap items-center gap-x-[22px] gap-y-2 px-4 py-3 sm:px-12">
        <Image
          src={LOGO_COLOR}
          alt="SAMKRUSHI"
          width={logoWidth(28)}
          height={28}
          loading="eager"
          className="mr-auto h-7 w-auto"
        />
        <PublicNav links={links} />
      </div>
    </header>
  );
}

/** Footer of the public pages (m2 design `.pubfoot`); the year is the IST year. */
export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-xs text-ink-3 sm:px-12">
        <span>© {toBusinessDate(new Date()).slice(0, 4)} SAMKRUSHI</span>
        {/* Pending like the grievance section on /contact; change both when the founders approve. */}
        <Link href="/contact" className="hover:text-ink-2 hover:underline">
          Grievance officer details: pending founder approval
        </Link>
      </div>
    </footer>
  );
}
