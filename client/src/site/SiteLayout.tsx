import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowRight, GraduationCap } from 'lucide-react';

/**
 * The public website's frame: the landing page and the Learn section.
 *
 * DELIBERATELY NOT THE CONSOLE'S LOOK. The console is a tool used in a dim room
 * and keeps its own type ramp, glass cards and mono figures. The site sells and
 * teaches, so it has its own rules (CLAUDE.md, "The website"):
 *  - one family, Archivo, with heavy tight headlines — no Instrument Serif;
 *  - no small monospaced capitals above sections — one pill badge, in a hero;
 *  - the product shown in device frames, never as a flat screenshot in a box;
 *  - no em-dashes in the copy (a test reads the Learn content for them).
 *
 * Everything here must render on the server too: scripts/prerender-site.tsx
 * renders the Learn pages with react-dom/server, so no `window`, no
 * `localStorage` and no `import.meta.env` in this tree at render time.
 */

/** Where the main button goes. On the landing page it scrolls to the access
 *  card; everywhere else it goes to `/`, which is the landing page for a
 *  visitor and the console for a director already in. */
export interface SiteCta {
  label: string;
  /** What the button says on a phone, where the nav has room for two words. */
  short: string;
  href: string;
}

const DEFAULT_CTA: SiteCta = { label: 'Open StackMate', short: 'Open', href: '/' };

export function SiteNav({ cta = DEFAULT_CTA }: { cta?: SiteCta }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[hsl(210_11%_8%/0.8)] backdrop-blur-md">
      <nav className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-5">
        <Link href="/" className="flex min-h-11 shrink-0 items-center" aria-label="StackMate Go home">
          <img src="/stackmatelogo.svg" alt="StackMate Go" className="h-5 w-auto sm:h-7" />
        </Link>
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          <a
            href="/#features"
            className="hidden min-h-11 items-center rounded-lg px-3 text-[15px] font-medium text-foreground/80 transition-colors hover:text-foreground sm:inline-flex"
          >
            Features
          </a>
          <Link
            href="/learn"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[15px] font-medium text-foreground/80 transition-colors hover:text-foreground sm:px-3"
          >
            <GraduationCap className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            Learn
          </Link>
          <a
            href={cta.href}
            className="ml-1 inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:px-4"
          >
            <span className="sm:hidden">{cta.short}</span>
            <span className="hidden sm:inline">{cta.label}</span>
            <ArrowRight className="hidden h-4 w-4 sm:block" aria-hidden="true" />
          </a>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.06]">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-12 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <img src="/stackmatelogo.svg" alt="StackMate Go" className="h-6 w-auto self-start" />
          <p className="max-w-[36ch] text-[15px] leading-relaxed text-muted-foreground">
            Made by people who know poker, and know running a poker league.
          </p>
        </div>
        <div className="flex flex-col">
          <p className="mb-1 text-[13px] font-semibold text-foreground">Product</p>
          <a href="/#features" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">Features</a>
          <a href="/#how" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">How a night plays out</a>
          <a href="/#access" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">Early access</a>
        </div>
        <div className="flex flex-col">
          <p className="mb-1 text-[13px] font-semibold text-foreground">Learn</p>
          <Link href="/learn" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">All guides</Link>
          <Link href="/learn/path/first-tournament" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">
            Your first tournament
          </Link>
          <Link href="/learn/path/league-season" className="inline-flex min-h-11 items-center self-start text-[15px] text-muted-foreground hover:text-foreground">
            Run a league season
          </Link>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-5 pb-10 text-[13px] text-muted-foreground">
        © StackMate Go · stackmatego.com
      </div>
    </footer>
  );
}

export function SiteLayout({ children, cta }: { children: ReactNode; cta?: SiteCta }) {
  return (
    <div className="site min-h-screen bg-[hsl(210_11%_8%)] text-foreground">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <SiteNav cta={cta} />
      <main id="main" tabIndex={-1} className="focus:outline-none">{children}</main>
      <SiteFooter />
    </div>
  );
}

/** The one heading style the site uses: heavy, tight, two-tone. */
export function SiteHeading({
  first,
  second,
  as: Tag = 'h2',
  className = '',
  size = 'section',
}: {
  first: ReactNode;
  second?: ReactNode;
  as?: 'h1' | 'h2';
  className?: string;
  size?: 'hero' | 'section';
}) {
  const sizes = size === 'hero'
    ? 'text-[2.6rem] leading-[1.02] sm:text-6xl lg:text-7xl'
    : 'text-[2rem] leading-[1.06] sm:text-5xl';
  return (
    <Tag className={`font-extrabold tracking-[-0.035em] ${sizes} ${className}`}>
      <span className="block text-balance">{first}</span>
      {second && <span className="block text-balance text-primary">{second}</span>}
    </Tag>
  );
}
