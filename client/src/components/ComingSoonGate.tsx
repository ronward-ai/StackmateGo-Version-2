import { useRef, useState } from 'react';
import { ArrowRight, BookOpen, Flag, Trophy } from 'lucide-react';
import { SiteLayout, SiteHeading } from '@/site/SiteLayout';
import { BrowserFrame, LaptopFrame, PhoneFrame } from '@/site/DeviceFrame';
import { ClockTile, PayoutTile, SeatTile, StandingsTile } from '@/site/MockTiles';

const PASSWORD = import.meta.env.VITE_ACCESS_PASSWORD as string | undefined;
const STORAGE_KEY = 'smgo_unlocked';

function isUnlocked() {
  if (!PASSWORD) return true; // no password set = open
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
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
 * What replaced each: one pill badge in the hero only; heavy, tight Archivo
 * headlines in two tones; a felt-lit hero (.site-hero-bg); feature cards that
 * show a slice of the app (site/MockTiles); the product in device frames
 * (site/DeviceFrame); commas and full stops. Do not put any of the old ones back.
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
 * THE TRUST LINE LEADS WITH CREDIBILITY, NEVER WITH FAILURE. "Built by people
 * who have lost a tournament" reads to someone arriving cold as LOST DATA.
 */
export default function ComingSoonGate({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const [input, setInput] = useState('');
  const [shake, setShake] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  if (unlocked) return <>{children}</>;

  const attempt = () => {
    if (input === PASSWORD) {
      try { localStorage.setItem(STORAGE_KEY, '1'); } catch {}
      setUnlocked(true);
    } else {
      setShake(true);
      setInput('');
      setTimeout(() => setShake(false), 600);
    }
  };

  // The hero's main button goes to the access card and puts the cursor in it.
  // Not autoFocus on the input: that would scroll a first-time visitor straight
  // past the page to a form at the bottom.
  const goToAccess = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById('access')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 400);
  };

  return (
    <SiteLayout cta={{ label: 'Get early access', short: 'Get access', href: '#access' }}>
      {/* ------------------------------------------------------------ hero */}
      <section className="site-hero-bg overflow-hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-5 pb-16 pt-14 text-center sm:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3.5 py-1.5 text-[13px] font-semibold text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Poker tournament timer and league manager
          </span>
          <SiteHeading
            as="h1"
            size="hero"
            className="mt-6 max-w-[21ch]"
            first="Run the night."
            second="The league runs itself."
          />
          <p className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-foreground/75 sm:text-[20px]">
            The clock, the seating, the payouts and live league standings, with every player
            following along on their own phone.
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <a
              href="#access"
              onClick={goToAccess}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-[16px] font-bold text-primary-foreground shadow-[0_10px_30px_-10px_hsl(25_95%_53%/0.7)] transition-colors hover:bg-primary/90 sm:w-auto"
            >
              Get early access <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href="#how"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 py-3.5 text-[16px] font-semibold text-foreground transition-colors hover:bg-white/[0.08] sm:w-auto"
            >
              See how a night plays out
            </a>
          </div>
          <p className="mt-4 text-[14px] text-muted-foreground">
            Nothing to install. Works on any device. Players just scan a code.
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
        <SiteHeading first="One game." second="Every screen in the room." className="max-w-[18ch]" />
        <p className="mt-5 max-w-[56ch] text-[18px] leading-relaxed text-muted-foreground">
          Run it from a laptop, a tablet or your phone. Put the clock on the big screen. Everyone
          at the table follows on their own phone.
        </p>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureCard
            tile={<ClockTile />}
            title="A clock everyone can see"
            body="Levels, breaks and blinds run themselves, with announcements and the same time on every screen."
          />
          <FeatureCard
            tile={<SeatTile />}
            title="Their seat, on their phone"
            body="Players scan the code on the clock and see the tournament live, down to their own table and seat."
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
          <SiteHeading first="No app. No account." second="They just scan the code." className="max-w-[18ch]" />
          <p className="mt-5 max-w-[56ch] text-[18px] leading-relaxed text-muted-foreground">
            Go Live and a QR code appears on the clock. Players point their phone camera at it and
            the tournament is on their screen in seconds. You have already added everyone, so all
            they do is tap their name.
          </p>
          <ol className="mt-14 grid gap-14 md:grid-cols-3 md:gap-8">
            <QrStep
              n={1}
              title="The code is on the clock"
              body="Press Go Live on the Share tab. The code appears under the clock on the big screen, and on the Share tab for passing round the table."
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
            <QrStep
              n={2}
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
            <QrStep
              n={3}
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
        <SiteHeading first="How a night plays out." className="max-w-[18ch]" />
        <div className="mt-14 flex flex-col gap-20 sm:gap-24">
          <Step
            n={1}
            when="Before the first hand"
            title="Seat everyone in one press."
            body="Add tonight's players, or pick them from your league. Generate a blind structure from the time you want to finish. Press Seat Players and everyone has a table and a seat."
            visual={
              <BrowserFrame
                src="/shots/seating.webp"
                alt="The Seating tab: two tables of eight, every player in a numbered seat with a KO button"
              />
            }
          />
          <Step
            n={2}
            flip
            when="While you play"
            title="The game runs. You deal with people."
            body="Knock a player out and their place is set, the hit is credited and a rebuy is offered while it is allowed. When the field fits fewer tables, StackMate asks to break one and moves only the players who need to move."
            visual={
              <BrowserFrame
                src="/shots/console.webp"
                aspect="16 / 9"
                alt="The director’s console four levels in: the clock, blinds and ante, Pause, and the QR code players scan"
              />
            }
          />
          <Step
            n={3}
            when="After the last hand"
            title="Results and standings, already done."
            body="Every result was recorded as it happened. Share the night as an image for the group chat or a CSV for the spreadsheet, and tap any name in the standings for that player's whole season."
            visual={
              <BrowserFrame
                src="/shots/standings.webp"
                alt="The league standings, with the stat columns this league cares about, and one player’s season opened behind a name"
              />
            }
          />
        </div>
      </section>

      {/* ------------------------------------------------- set up a league */}
      <section className="border-y border-white/[0.06] bg-white/[0.02]">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.3fr] lg:items-center">
          <div>
            <SiteHeading first="Set your league up once." className="max-w-[14ch]" />
            <p className="mt-5 max-w-[46ch] text-[18px] leading-relaxed text-muted-foreground">
              Seasons by number of games or by dates, with the nights counted for you. A points
              system you can see before you commit, and over twenty stats to choose your columns
              from.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <BrowserFrame
              src="/shots/season-dates.webp"
              alt="Setting up a new season: a date range with the calendar open, Thursdays ticked, and the twelve games in that range counted"
            />
            <BrowserFrame
              src="/shots/stats.webp"
              alt="The league’s Stats settings: the standings columns ticked on and off, each with arrows to reorder it"
            />
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- learn teaser */}
      <section className="mx-auto w-full max-w-6xl px-5 py-24">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SiteHeading first="New to running a game?" second="Start here." className="max-w-[16ch]" />
          <a href="/learn" className="inline-flex items-center gap-1.5 text-[16px] font-semibold text-primary hover:underline">
            All guides <ArrowRight className="h-4 w-4" />
          </a>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <GuideCard icon={<Flag className="h-[18px] w-[18px]" />} href="/learn/path/first-tournament" title="Run your first tournament" body="From an empty table to a winner, step by step." />
          <GuideCard icon={<Trophy className="h-[18px] w-[18px]" />} href="/learn/path/league-season" title="Run a league season" body="Seasons, points and standings that keep themselves." />
          <GuideCard icon={<BookOpen className="h-[18px] w-[18px]" />} href="/learn/poker-blind-structure-guide" title="Build a blind structure" body="How deep to start, how fast to climb, where to break." />
        </div>
      </section>

      {/* ----------------------------------------------------------- access */}
      <section id="access" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-24">
        <div className="site-hero-bg overflow-hidden rounded-3xl border border-white/10 px-6 py-14 text-center sm:px-12">
          <SiteHeading first="Get early access." className="mx-auto max-w-[16ch]" />
          <p className="mx-auto mt-4 max-w-[46ch] text-[17px] leading-relaxed text-muted-foreground">
            StackMate is open to a handful of directors while we finish up. Got a code? Put it in
            and you are straight in.
          </p>
          <form
            className={`mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row ${shake ? 'animate-shake' : ''}`}
            onSubmit={e => { e.preventDefault(); attempt(); }}
          >
            <label htmlFor="access-code" className="sr-only">Access code</label>
            <input
              ref={inputRef}
              id="access-code"
              type="password"
              placeholder="Access code"
              value={input}
              onChange={e => setInput(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-center text-[16px] tracking-widest text-foreground placeholder:tracking-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary sm:text-left"
            />
            <button
              type="submit"
              className="rounded-xl bg-primary px-6 py-3 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Enter
            </button>
          </form>
        </div>
      </section>
    </SiteLayout>
  );
}

function FeatureCard({ tile, title, body }: { tile: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="rounded-xl bg-[radial-gradient(ellipse_at_top,hsl(150_30%_14%/0.6),transparent_70%)] p-2">
        {tile}
      </div>
      <div>
        <h3 className="text-[19px] font-bold tracking-[-0.015em]">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function Step({
  n, when, title, body, visual, flip = false,
}: { n: number; when: string; title: string; body: string; visual: React.ReactNode; flip?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className={flip ? 'lg:order-2' : ''}>
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[15px] font-extrabold text-primary-foreground">
            {n}
          </span>
          <span className="text-[15px] font-semibold text-primary">{when}</span>
        </div>
        <h3 className="mt-4 text-[1.75rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-4xl">{title}</h3>
        <p className="mt-4 max-w-[48ch] text-[17px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
      <div className={flip ? 'lg:order-1' : ''}>{visual}</div>
    </div>
  );
}

function QrStep({ n, title, body, visual }: { n: number; title: string; body: string; visual: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-6">
      <div className="flex min-h-[200px] items-center justify-center md:h-[440px]">{visual}</div>
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[15px] font-extrabold text-primary-foreground">
            {n}
          </span>
          <h3 className="text-[19px] font-bold tracking-[-0.015em]">{title}</h3>
        </div>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </li>
  );
}

function GuideCard({ icon, href, title, body }: { icon: React.ReactNode; href: string; title: string; body: string }) {
  return (
    <a
      href={href}
      className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-primary/40"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary">{icon}</span>
      <span className="text-[19px] font-bold tracking-[-0.015em]">{title}</span>
      <span className="text-[15px] leading-relaxed text-muted-foreground">{body}</span>
      <span className="mt-auto inline-flex items-center gap-1.5 pt-2 text-[14px] font-semibold text-primary">
        Read <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </a>
  );
}
