import { useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { AuthModal } from '@/components/AuthModal';
import { ArrowRight, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { SiteLayout, SiteHeading } from '@/site/SiteLayout';
import { BrowserFrame, LaptopFrame, PhoneFrame } from '@/site/DeviceFrame';
import { ClockTile, ExportTile, PayoutTile, StandingsTile } from '@/site/MockTiles';

const PASSWORD = import.meta.env.VITE_ACCESS_PASSWORD as string | undefined;
const STORAGE_KEY = 'smgo_unlocked';

/** Set by "Try it without an account". Cleared by signing out (useAuth), so
 *  the next person at a shared device meets the front door, not the console. */
export const GUEST_KEY = 'smgo_guest';

function isUnlocked() {
  if (!PASSWORD) return true; // no password set = open
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

function isGuest() {
  try { return localStorage.getItem(GUEST_KEY) === '1'; } catch { return false; }
}

function dropHomeParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('home')) return;
    url.searchParams.delete('home');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {}
}

/**
 * The landing page, and the door.
 *
 * Everyone who hears about StackMate before launch lands here. The unlock
 * contract is unchanged and must stay so: no VITE_ACCESS_PASSWORD means open, a
 * correct code sets `smgo_unlocked` and the app renders instead of this.
 *
 * IT IS PART OF THE PUBLIC WEBSITE (client/src/site/), with the Learn section,
 * and follows the website's rules rather than the console's. It was redesigned
 * because it read as machine-made: small monospaced capitals over every section,
 * a serif display headline, a flat near-black page, a 2x2 grid of icon +
 * heading + paragraph, em-dashes everywhere and screenshots in plain boxes.
 * What replaced each: heavy, tight Archivo headlines in two tones; a felt-lit
 * hero (.site-hero-bg); feature cards that show a slice of the app
 * (site/MockTiles); the product in device frames (site/DeviceFrame); commas and
 * full stops. Do not put any of the old ones back.
 *
 * AND NOTHING ABOVE A HEADING. The December critique (impeccable) took out the
 * hero's pill badge and the "Before the first hand" labels over each night
 * step: a small label over a heading is the same tell as the mono eyebrows, in
 * a different font. Numbered discs went with them, since the order of three
 * steps carries no information the layout does not already give.
 *
 * THE FAQ STATES ONLY WHAT IS TRUE AND AGREED: free during the early access
 * testing phase, and that Wi-Fi is not needed (the mirror and hotspot story in
 * CLAUDE.md). Do not add a claim about moving from other software, pricing
 * after early access, or anything else without asking.
 *
 * LANGUAGE TO KEEP RIGHT: a player never registers themselves. The director
 * enters everyone, and a player's phone only says WHICH of those players they
 * are. "Check in" and "sign up" both read as self-registration.
 *
 * CLAIM DISCIPLINE, from what the code actually does:
 *  - "standings", never "the table": to a poker player a table is where they sit.
 *  - "in a league game": the standings hide entirely for a standalone game.
 *  - "any name", never "your stats": standings are shared; there is no private
 *    per-player page.
 *  - "over twenty" stats is counted from STAT_LABELS; keep it true.
 *
 * TWO DOORS, ONE PAGE. While an access code is set (before launch) the code is
 * the door, exactly as it always was. Without one (after launch) the page is the
 * front door for everybody who is not signed in: a signed-in director goes
 * straight to the console, a visitor from a search gets this page, with Sign in
 * and "Try it without an account" (a game on this device only, nothing saved
 * to an account). Until auth has answered, NOTHING renders, or every director
 * would see the website flash past on each visit. An anonymous Firebase session
 * (a QR visitor) is not signed in.
 *
 * THE TRUST LINE LEADS WITH CREDIBILITY, NEVER WITH FAILURE. "Built by people
 * who have lost a tournament" reads to someone arriving cold as LOST DATA.
 */
export default function ComingSoonGate({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const [input, setInput] = useState('');
  const [shake, setShake] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const signInRef = useRef<HTMLButtonElement>(null);
  const [guest, setGuest] = useState(isGuest);
  const [showAuth, setShowAuth] = useState(false);
  const { user, isAnonymous, isLoading } = useAuth();
  const signedIn = !!user && !isAnonymous;

  // Handing over is logging out, and logout leaves the address at `/?home=1`: "do
  // not reopen the game I just left". Signing in is the opposite request. The
  // console used to notice the sign-in itself and resume the night, but after
  // launch it is not mounted to see one that happens on this page, and the next
  // director got an empty table (December audit, D11). So the parameter goes, once,
  // before the console renders.
  const seenSignedOut = useRef(false);
  if (!isLoading && !signedIn) seenSignedOut.current = true;
  if (signedIn && seenSignedOut.current) {
    seenSignedOut.current = false;
    if (!PASSWORD && !guest) dropHomeParam();
  }

  if (PASSWORD) {
    if (unlocked) return <>{children}</>;
  } else {
    if (signedIn || guest) return <>{children}</>;
    if (isLoading) return <div className="min-h-screen bg-background" aria-busy="true" />;
  }

  const tryWithoutAccount = () => {
    try { localStorage.setItem(GUEST_KEY, '1'); } catch {}
    setGuest(true);
  };

  // Trimmed, because a code pasted from a message usually brings a space with
  // it. A wrong code keeps what was typed and selects it, so a one-letter slip
  // is one keystroke to fix rather than the whole code again, and says so in
  // words: a shake alone told a screen reader nothing.
  const attempt = () => {
    if (input.trim() === PASSWORD) {
      try { localStorage.setItem(STORAGE_KEY, '1'); } catch {}
      setUnlocked(true);
    } else {
      setWrong(true);
      setShake(true);
      inputRef.current?.select();
      setTimeout(() => setShake(false), 600);
    }
  };

  // The hero's main button goes to the access card and puts the cursor in it.
  // Not autoFocus on the input: that would scroll a first-time visitor straight
  // past the page to a form at the bottom.
  const goToAccess = (e: React.MouseEvent) => {
    e.preventDefault();
    let reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch {}
    document.getElementById('access')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => (inputRef.current ?? signInRef.current)?.focus({ preventScroll: true }), reduce ? 0 : 400);
  };

  return (
    <SiteLayout cta={PASSWORD
      ? { label: 'Access code', short: 'Code', href: '#access' }
      : { label: 'Get started', short: 'Start', href: '#access' }}>
      {/* ------------------------------------------------------------ hero */}
      <section className="site-hero-bg overflow-hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-5 pb-16 pt-16 text-center sm:pt-24">
          <SiteHeading
            as="h1"
            size="hero"
            className="max-w-[22ch]"
            first="Run your poker night."
            second="The league runs itself."
          />
          <p className="mt-6 max-w-[56ch] text-[18px] leading-relaxed text-foreground/75 sm:text-[20px]">
            The tournament clock and league manager for poker nights. Run a one-off game or a whole
            season, from the clock and the seating to the payouts and the standings, with every
            player following along on their own phone.
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            {/* Before launch the access code has one button, top right in the nav;
                a second one here, a few lines below it, was the same thing twice. */}
            {!PASSWORD && (
              <a
                href="#access"
                onClick={goToAccess}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
              >
                Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
            <a
              href="#how"
              className={PASSWORD
                ? 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto'
                : 'inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 py-3.5 text-[16px] font-semibold text-foreground transition-colors hover:bg-white/[0.08] sm:w-auto'}
            >
              See how a night plays out
            </a>
          </div>
          <p className="mt-4 text-[14px] text-muted-foreground">
            {PASSWORD ? 'Coming soon. ' : ''}Nothing to install. Works on any device. Players just scan a code.
          </p>

          <div className="relative mt-14 w-full max-w-5xl sm:mt-16">
            <LaptopFrame
              eager
              src="/shots/console.webp"
              alt="The director’s console four levels in: the clock running inside a ring that fills as the level goes, blinds and ante, and the QR code players scan to follow the game"
              className="w-[88%] sm:w-[84%]"
            />
            <PhoneFrame
              eager
              src="/shots/phone.webp"
              alt="A player’s phone during a league game: their table and seat, the live clock, and the night’s payouts"
              className="absolute -bottom-6 right-0 w-[30%] max-w-[230px] sm:-bottom-8 sm:w-[24%]"
            />
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------- feature cards */}
      <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-8 pt-24">
        <SiteHeading first="One game." second="Every screen in the room." className="max-w-[22ch]" />
        <p className="mt-5 max-w-[56ch] text-[18px] leading-relaxed text-muted-foreground">
          Run it from a laptop, a tablet or your phone, and put the clock on the big screen.
        </p>
        <div className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureCard
            tile={<ClockTile />}
            title="A clock everyone can see"
            body="Levels, breaks and blinds run themselves, with announcements and the same time on every screen."
          />
          <FeatureCard
            tile={<PayoutTile />}
            title="The money, worked out"
            body="Buy-ins, rebuys, re-entries, add-ons and bounties feed the prize pool, and every place's payout follows."
          />
          <FeatureCard
            tile={<StandingsTile />}
            title="Live league standings"
            body="In a league game the standings are on every phone and update the moment someone busts out."
          />
          <FeatureCard
            tile={<ExportTile />}
            title="Share the night"
            body="The results as an image for the group chat, or a CSV for the spreadsheet, with the columns you choose."
          />
        </div>
      </section>

      {/* -------------------------------------------- the QR code, step by step
          The one thing a director has to explain to a table of players, so it
          is shown rather than described: the code on the clock, the check-in
          list, and the game on their phone. All three are real screens with
          invented players (CLAUDE.md, "The website and the Learn section").
          Players never sign up: the director enters everyone, and the phone
          only says which of those players it belongs to. */}
      <section id="qr" className="border-y border-white/[0.06] bg-white/[0.02]">
        <div className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-24">
          <SiteHeading first="No app. No account." second="They just scan the code." className="max-w-[22ch]" />
          <p className="mt-5 max-w-[56ch] text-[18px] leading-relaxed text-muted-foreground">
            Start the game and a QR code appears on the clock. Players point their phone camera at
            it and the tournament is on their screen in seconds. You have already added everyone,
            so all they do is tap their name.
          </p>
          <ol className="mt-14 grid gap-14 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:gap-6">
            <QrStep
              title="The code is on the clock"
              body="Go live and the code appears under the clock on the big screen, and on your own screen for passing round the table."
              visual={
                <div className="w-full max-w-[320px] overflow-hidden rounded-2xl border border-white/10 bg-[#0b0c0e] p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
                  <img
                    src="/shots/qr-on-clock.webp"
                    alt="The bottom of the clock on the big screen: the Pause button, and under it the QR code with “Scan to check in”"
                    loading="lazy"
                    className="w-full rounded-xl"
                    style={{ aspectRatio: '5 / 3' }}
                  />
                </div>
              }
            />
            <StepArrow />
            <QrStep
              title="They tap their name"
              body="The phone opens a list of tonight's players. Someone missing asks you to add them; nobody signs themselves up."
              visual={
                <PhoneFrame
                  src="/shots/check-in.webp"
                  alt="A player’s phone after scanning: Thursday Night League, Autumn 2026 Game 8 of 12, and the list of tonight’s players to tap"
                  className="w-[62%] max-w-[230px]"
                />
              }
            />
            <StepArrow />
            <QrStep
              title="The night is in their pocket"
              body="Their own table and seat, the clock, the blinds, what each place pays and, in a league game, the standings as they move."
              visual={
                <PhoneFrame
                  src="/shots/phone.webp"
                  alt="A player’s phone during a league game: their table and seat, the live clock, and the night’s payouts"
                  className="w-[62%] max-w-[230px]"
                />
              }
            />
          </ol>
        </div>
      </section>

      {/* ------------------------------------------- how a night plays out */}
      <section id="how" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-24">
        <SiteHeading first="How a night plays out." className="max-w-[22ch]" />
        <div className="mt-14 flex flex-col gap-20 sm:gap-24">
          <Step
            first="Before the first hand."
            second="Seat everyone in one press."
            body="Add tonight's players, or pick them from your league. Generate a blind structure from the time you want to finish. Press Seat Players and everyone has a table and a seat."
            visual={
              <BrowserFrame
                src="/shots/seating.webp"
                mobileSrc="/shots/seating-m.webp"
                mobileAspect="720 / 690"
                alt="The Seating tab: two tables of eight, every player in a numbered seat with a KO button"
              />
            }
          />
          <Step
            flip
            first="While you play."
            second="The game runs. You deal with people."
            body="Knock a player out and their place is set, the hit is credited and a rebuy is offered while it is allowed. When the field fits fewer tables, StackMate asks to break one and moves only the players who need to move."
            visual={
              <BrowserFrame
                src="/shots/rebuy.webp"
                mobileSrc="/shots/rebuy-m.webp"
                mobileAspect="760 / 395"
                alt="A bust-out on the Players tab: Priya is out in 8th, and StackMate asks whether she rebuys, with the rules for rebuys this game"
              />
            }
          />
          <Step
            first="After the last hand."
            second="Results and standings, already done."
            body="Every result was recorded as it happened. Share the night as an image for the group chat or a CSV for the spreadsheet, and tap any name in the standings for that player's whole season."
            visual={
              <BrowserFrame
                src="/shots/standings.webp"
                mobileSrc="/shots/standings-m.webp"
                mobileAspect="760 / 579"
                alt="The league standings, with the stat columns this league cares about, and one player’s season opened behind a name"
              />
            }
          />
        </div>
      </section>

      {/* ------------------------------------------------- set up a league */}
      <section className="border-y border-white/[0.06] bg-white/[0.02]">
        <div className="mx-auto w-full max-w-6xl px-5 py-24">
          <div className="grid gap-5 lg:grid-cols-2 lg:items-end lg:gap-16">
            <SiteHeading first="Set your league up once." className="max-w-[22ch]" />
            <p className="max-w-[52ch] text-[18px] leading-relaxed text-muted-foreground">
              Seasons by number of games or by dates, with the nights counted for you. A points
              system you can see before you commit, and over twenty stats to choose your columns
              from.
            </p>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <BrowserFrame
              src="/shots/season-dates.webp"
              mobileSrc="/shots/season-dates-m.webp"
              mobileAspect="760 / 383"
              alt="Setting up a new season: a date range with the calendar open, Thursdays ticked, and the twelve games in that range counted"
            />
            <BrowserFrame
              src="/shots/stats.webp"
              mobileSrc="/shots/stats-m.webp"
              mobileAspect="760 / 679"
              alt="The league’s Stats settings: the standings columns ticked on and off, each with arrows to reorder it"
            />
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- learn teaser */}
      <section className="mx-auto w-full max-w-6xl px-5 py-24">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SiteHeading first="New to running a game?" second="Start here." className="max-w-[22ch]" />
          <a href="/learn" className="inline-flex min-h-11 items-center gap-1.5 self-start text-[16px] font-semibold text-primary hover:underline sm:self-auto">
            All guides <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
        <ul className="mt-10 grid gap-x-8 md:grid-cols-3">
          <GuideLink href="/learn/path/first-tournament" title="Run your first tournament" body="From an empty table to a winner, step by step." />
          <GuideLink href="/learn/path/league-season" title="Run a league season" body="Seasons, points and standings that keep themselves." />
          <GuideLink href="/learn/poker-blind-structure-guide" title="Build a blind structure" body="How deep to start, how fast to climb, where to break." />
        </ul>
      </section>

      {/* -------------------------------------------------------------- faq */}
      <section className="mx-auto w-full max-w-6xl px-5 pb-24">
        <SiteHeading first="Questions directors ask." className="max-w-[22ch]" />
        <dl className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-2">
          <Faq q="What does it cost?">
            Nothing. StackMate is free during the early access testing phase.
          </Faq>
          <Faq q="Do I need Wi-Fi at the venue?">
            No. A phone hotspot is enough. If the connection drops, the game carries on and this
            device keeps its own copy until it is back.
          </Faq>
          <Faq q="Do players need an app or an account?">
            No. They scan the code with their phone camera and tap their name. You add everyone;
            nobody signs themselves up.
          </Faq>
          <Faq q="Can I run a one-off game, not a league?">
            Yes. Every game is Standalone or League, chosen before the first hand. A standalone game
            has the clock, seating and payouts without any of the season.
          </Faq>
        </dl>
      </section>

      {/* ----------------------------------------------------------- access */}
      <section id="access" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] px-6 py-14 text-center sm:px-12">
          {PASSWORD ? (
            <>
            <SiteHeading first="Coming soon." className="mx-auto max-w-[22ch]" />
            <p className="mx-auto mt-4 max-w-[46ch] text-[17px] leading-relaxed text-muted-foreground">
              We are testing StackMate with a small group of directors before it opens to everyone.
              If you have an access code, enter it below.
            </p>
            <form
              noValidate
              className={`mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row ${shake ? 'animate-shake' : ''}`}
              onSubmit={e => { e.preventDefault(); attempt(); }}
            >
              <label htmlFor="access-code" className="sr-only">Access code</label>
              <div className="relative min-w-0 flex-1">
                <input
                  ref={inputRef}
                  id="access-code"
                  type={showCode ? 'text' : 'password'}
                  placeholder="Access code"
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={wrong || undefined}
                  aria-describedby="access-error"
                  value={input}
                  onChange={e => { setInput(e.target.value); setWrong(false); }}
                  className={`min-h-12 w-full rounded-xl border bg-black/40 py-3 pl-4 pr-12 text-[16px] tracking-widest text-foreground placeholder:tracking-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary ${wrong ? 'border-red-400/70' : 'border-white/15'}`}
                />
                <button
                  type="button"
                  onClick={() => setShowCode(v => !v)}
                  aria-label={showCode ? 'Hide code' : 'Show code'}
                  aria-pressed={showCode}
                  className="absolute right-0 top-0 flex h-full w-12 items-center justify-center rounded-r-xl text-muted-foreground hover:text-foreground"
                >
                  {showCode ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
              <button
                type="submit"
                className="min-h-12 rounded-xl bg-primary px-6 py-3 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Enter
              </button>
            </form>
            <p id="access-error" role="alert" className="mx-auto mt-3 min-h-[1.5rem] text-[15px] text-red-300">
              {wrong ? "That code didn't work. Check it and try again." : ''}
            </p>
            </>
          ) : (
            <>
              <SiteHeading first="Get started." className="mx-auto max-w-[22ch]" />
              <p className="mx-auto mt-4 max-w-[48ch] text-[17px] leading-relaxed text-muted-foreground">
                Sign in to keep your games in your account, put them on players&rsquo; phones and run a
                league. Or try a game on this device first, with nothing to sign up for.
              </p>
              <div className="mx-auto mt-8 flex max-w-xl flex-col gap-3 sm:flex-row sm:justify-center [&>button]:whitespace-nowrap">
                <button
                  ref={signInRef}
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className="min-h-12 rounded-xl bg-primary px-6 py-3 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Sign in or create an account
                </button>
                <button
                  type="button"
                  onClick={tryWithoutAccount}
                  className="min-h-12 rounded-xl border border-white/15 bg-white/[0.04] px-6 py-3 text-[16px] font-semibold text-foreground transition-colors hover:bg-white/[0.08]"
                >
                  Try it without an account
                </button>
              </div>
              <p className="mx-auto mt-4 max-w-[46ch] text-[14px] text-muted-foreground">
                Without an account, your game is kept on this device only.
              </p>
              <AuthModal isOpen={showAuth} onClose={() => setShowAuth(false)} />
            </>
          )}
        </div>
      </section>
    </SiteLayout>
  );
}

function FeatureCard({ tile, title, body }: { tile: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="h-[184px]">{tile}</div>
      <div>
        <h3 className="text-[19px] font-bold tracking-[-0.015em]">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function Step({
  first, second, body, visual, flip = false,
}: { first: string; second: string; body: string; visual: React.ReactNode; flip?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? 'lg:order-2' : ''}>
        <h3 className="text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-4xl">
          <span className="block text-balance">{first}</span>
          <span className="block text-balance text-primary">{second}</span>
        </h3>
        <p className="mt-4 max-w-[48ch] text-[17px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
      <div className={flip ? 'lg:order-1' : ''}>{visual}</div>
    </div>
  );
}

function QrStep({ title, body, visual }: { title: string; body: string; visual: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-6">
      <div className="flex min-h-[200px] items-end justify-center md:h-[440px]">{visual}</div>
      <div>
        <h3 className="text-[19px] font-bold tracking-[-0.015em]">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </li>
  );
}

/** Between QR steps on a wide screen; on a phone the steps simply stack. */
function StepArrow() {
  return (
    <li aria-hidden="true" className="hidden items-center text-white/25 md:flex md:h-[440px]">
      <ChevronRight className="h-7 w-7" />
    </li>
  );
}

function GuideLink({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <li className="border-t border-white/10">
      <a href={href} className="group flex flex-col gap-2 py-6">
        <h3 className="flex items-center justify-between gap-3 text-[19px] font-bold tracking-[-0.015em] group-hover:text-primary">
          {title}
          <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </h3>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      </a>
    </li>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-white/10 pt-5">
      <dt className="text-[18px] font-bold tracking-[-0.01em]">{q}</dt>
      <dd className="mt-2 max-w-[52ch] text-[16px] leading-relaxed text-muted-foreground">{children}</dd>
    </div>
  );
}
