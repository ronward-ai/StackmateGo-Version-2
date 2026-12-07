import { useEffect, type ReactNode } from 'react';
import { Link } from 'wouter';
import {
  ArrowLeft, ArrowRight, ArrowRightLeft, Flag, Info, Lightbulb, Smartphone,
  TriangleAlert, Trophy,
} from 'lucide-react';
import { SiteLayout, SiteHeading } from '@/site/SiteLayout';
import { PhoneFrame } from '@/site/DeviceFrame';
import { parseInline } from './inline';
import { KIND_LABEL, TOPICS, type Article, type Block, type LearnPath, type Topic } from './types';
import { PATHS, articleBySlug, articlesInTopic, pathById, placeInPath } from './content';

/**
 * The Learn section: the hub, a guided path, and a guide.
 *
 * Rendered in the browser AND by scripts/prerender-site.tsx, so search engines
 * get real HTML. Keep this tree free of window, storage and import.meta.env at
 * render time; `useEffect` is fine, since the server never runs it.
 */

const SITE = 'StackMate Go';

/** The <title> each Learn page carries — shared with the prerender. */
export function learnTitle(path: string): string {
  if (path === '/learn') return `Learn to run a poker tournament · ${SITE}`;
  const pathMatch = path.match(/^\/learn\/path\/([a-z0-9-]+)$/);
  if (pathMatch) {
    const p = pathById(pathMatch[1]);
    return p ? `${p.title} · ${SITE}` : `Not found · ${SITE}`;
  }
  const a = articleBySlug(path.replace(/^\/learn\//, ''));
  return a ? `${a.title} · ${SITE}` : `Not found · ${SITE}`;
}

export function learnDescription(path: string): string {
  if (path === '/learn') {
    return 'Guides for poker tournament directors and players: blind structures, payouts, rebuys, ICM, league points, and how to run the night in StackMate.';
  }
  const pathMatch = path.match(/^\/learn\/path\/([a-z0-9-]+)$/);
  if (pathMatch) return pathById(pathMatch[1])?.description ?? '';
  return articleBySlug(path.replace(/^\/learn\//, ''))?.description ?? '';
}

function useDocumentTitle(path: string) {
  useEffect(() => {
    document.title = learnTitle(path);
  }, [path]);
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((t, i) => {
        if (t.kind === 'bold') return <strong key={i} className="font-semibold text-foreground">{t.text}</strong>;
        if (t.kind === 'link') {
          return (
            <Link key={i} href={t.href} className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
              {t.text}
            </Link>
          );
        }
        return <span key={i}>{t.text}</span>;
      })}
    </>
  );
}

const CALLOUT = {
  tip: { icon: Lightbulb, box: 'border-primary/30 bg-primary/[0.07]', iconTone: 'text-primary' },
  note: { icon: Info, box: 'border-sky-400/25 bg-sky-400/[0.06]', iconTone: 'text-sky-300' },
  warning: { icon: TriangleAlert, box: 'border-amber-400/30 bg-amber-400/[0.07]', iconTone: 'text-amber-300' },
} as const;

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'h2':
      return <h2 className="mt-10 text-2xl font-bold tracking-[-0.02em] text-foreground">{block.text}</h2>;
    case 'p':
      return <p className="mt-4 text-[17px] leading-[1.7] text-foreground/80"><Inline text={block.text} /></p>;
    case 'list':
      return (
        <ul className="mt-4 flex flex-col gap-2.5">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-3 text-[17px] leading-[1.65] text-foreground/80">
              <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span><Inline text={item} /></span>
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className="mt-5 flex flex-col gap-3">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-4 text-[17px] leading-[1.65] text-foreground/80">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[14px] font-bold text-primary">
                {i + 1}
              </span>
              <span className="pt-0.5"><Inline text={item} /></span>
            </li>
          ))}
        </ol>
      );
    case 'callout': {
      const c = CALLOUT[block.tone];
      const Icon = c.icon;
      return (
        <div className={`mt-6 flex gap-3 rounded-xl border p-4 ${c.box}`}>
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${c.iconTone}`} />
          <p className="text-[16px] leading-[1.6] text-foreground/85"><Inline text={block.text} /></p>
        </div>
      );
    }
    case 'image': {
      const caption = block.caption && (
        <figcaption className="mt-3 text-center text-[14px] text-muted-foreground">{block.caption}</figcaption>
      );
      if (block.frame === 'phone') {
        return (
          <figure className="mx-auto mt-8 w-[62%] max-w-[250px]">
            <PhoneFrame src={block.src} alt={block.alt} />
            {caption}
          </figure>
        );
      }
      return (
        <figure className="mx-auto mt-8 max-w-[420px]">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b0c0e] p-2">
            <img src={block.src} alt={block.alt} loading="lazy" className="w-full rounded-xl" />
          </div>
          {caption}
        </figure>
      );
    }
    case 'table':
      return (
        <div className="mt-6 overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[420px] border-collapse text-left text-[15px]">
            <thead className="bg-white/[0.04]">
              <tr>
                {block.head.map((h, i) => (
                  <th key={i} className="px-4 py-3 font-semibold text-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-white/[0.06]">
                  {row.map((cell, c) => (
                    <td key={c} className={`px-4 py-3 align-top ${c === 0 ? 'font-medium text-foreground' : 'text-foreground/75'}`}>
                      <Inline text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

const PATH_ICONS: Record<LearnPath['icon'], typeof Flag> = {
  flag: Flag,
  trophy: Trophy,
  'arrow-right-left': ArrowRightLeft,
  smartphone: Smartphone,
};

function PathCard({ path }: { path: LearnPath }) {
  const Icon = PATH_ICONS[path.icon];
  return (
    <Link
      href={`/learn/path/${path.id}`}
      className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-primary/40 hover:bg-white/[0.05]"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] text-foreground">{path.title}</h3>
      </div>
      <p className="text-[15px] leading-relaxed text-muted-foreground">{path.description}</p>
      <span className="mt-auto inline-flex items-center gap-1.5 text-[14px] font-semibold text-primary">
        {path.lessons.length} guides
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

function ArticleRow({ article }: { article: Article }) {
  return (
    <Link
      href={`/learn/${article.slug}`}
      className="group flex items-start justify-between gap-4 border-t border-white/[0.06] py-3.5"
    >
      <span>
        <span className="block text-[16px] font-semibold text-foreground group-hover:text-primary">{article.title}</span>
        <span className="mt-0.5 block text-[14px] text-muted-foreground">{KIND_LABEL[article.kind]}</span>
      </span>
      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
    </Link>
  );
}

function PageHero({ eyebrow, title, lead, back, narrow = false }: { eyebrow?: ReactNode; title: string; lead: string; back?: { href: string; label: string }; narrow?: boolean }) {
  return (
    <div className="site-glow">
      <div className={`mx-auto w-full ${narrow ? 'max-w-3xl' : 'max-w-6xl'} px-5 pb-10 pt-12 sm:pt-16`}>
        {back && (
          <Link href={back.href} className="mb-6 inline-flex items-center gap-1.5 text-[14px] text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> {back.label}
          </Link>
        )}
        {eyebrow && <div className="mb-4">{eyebrow}</div>}
        <SiteHeading as="h1" first={title} className="max-w-[20ch]" />
        <p className="mt-5 max-w-[60ch] text-[18px] leading-relaxed text-muted-foreground">{lead}</p>
      </div>
    </div>
  );
}

export function LearnHub() {
  useDocumentTitle('/learn');
  const topics = Object.keys(TOPICS) as Topic[];
  return (
    <SiteLayout>
      <PageHero
        title="Learn to run a poker tournament"
        lead="Practical guides for tournament directors and the players at their tables. Start with a guided path, or find the question you came with."
      />
      <div className="mx-auto w-full max-w-6xl px-5 pb-20">
        <h2 className="text-[15px] font-semibold text-muted-foreground">Guided paths</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {PATHS.map(p => <PathCard key={p.id} path={p} />)}
        </div>

        <h2 className="mt-16 text-[15px] font-semibold text-muted-foreground">Browse by topic</h2>
        <div className="mt-4 grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {topics.map(t => (
            <section key={t}>
              <h3 className="text-[19px] font-bold tracking-[-0.01em]">{TOPICS[t].title}</h3>
              <p className="mt-1 mb-3 text-[14px] text-muted-foreground">{TOPICS[t].description}</p>
              {articlesInTopic(t).map(a => <ArticleRow key={a.slug} article={a} />)}
            </section>
          ))}
        </div>
      </div>
    </SiteLayout>
  );
}

export function LearnPathPage({ id }: { id: string }) {
  useDocumentTitle(`/learn/path/${id}`);
  const path = pathById(id);
  if (!path) return <LearnNotFound />;
  return (
    <SiteLayout>
      <PageHero narrow back={{ href: '/learn', label: 'All guides' }} title={path.title} lead={path.description} />
      <div className="mx-auto w-full max-w-3xl px-5 pb-20">
        <ol className="flex flex-col gap-3">
          {path.lessons.map((slug, i) => {
            const a = articleBySlug(slug);
            if (!a) return null;
            return (
              <li key={slug}>
                <Link
                  href={`/learn/${slug}`}
                  className="group flex gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-primary/40"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[15px] font-bold text-primary">
                    {i + 1}
                  </span>
                  <span>
                    <span className="block text-[17px] font-semibold text-foreground group-hover:text-primary">{a.title}</span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-muted-foreground">{a.lead}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </SiteLayout>
  );
}

export function LearnArticlePage({ slug }: { slug: string }) {
  useDocumentTitle(`/learn/${slug}`);
  const article = articleBySlug(slug);
  if (!article) return <LearnNotFound />;
  const place = placeInPath(slug);
  const related = (article.related ?? []).map(articleBySlug).filter((a): a is Article => !!a);

  return (
    <SiteLayout>
      <PageHero
        narrow
        back={place ? { href: `/learn/path/${place.path.id}`, label: place.path.title } : { href: '/learn', label: 'All guides' }}
        eyebrow={
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-semibold text-muted-foreground">{TOPICS[article.topic].title}</span>
            <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-foreground/80">{KIND_LABEL[article.kind]}</span>
            {place && (
              <span className="text-muted-foreground">
                Part {place.index + 1} of {place.path.lessons.length}
              </span>
            )}
          </div>
        }
        title={article.title}
        lead={article.lead}
      />
      <article className="mx-auto w-full max-w-3xl px-5 pb-12">
        {article.body.map((b, i) => <BlockView key={i} block={b} />)}
      </article>

      <div className="mx-auto w-full max-w-3xl px-5 pb-20">
        {place && (place.prev || place.next) && (
          <nav className="grid gap-3 sm:grid-cols-2" aria-label="Previous and next in this path">
            {place.prev ? (
              <Link href={`/learn/${place.prev.slug}`} className="rounded-xl border border-white/10 p-4 hover:border-primary/40">
                <span className="text-[13px] text-muted-foreground">Previous</span>
                <span className="mt-1 block font-semibold text-foreground">{place.prev.title}</span>
              </Link>
            ) : <span />}
            {place.next && (
              <Link href={`/learn/${place.next.slug}`} className="rounded-xl border border-white/10 p-4 text-right hover:border-primary/40">
                <span className="text-[13px] text-muted-foreground">Next</span>
                <span className="mt-1 block font-semibold text-foreground">{place.next.title}</span>
              </Link>
            )}
          </nav>
        )}

        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="text-[15px] font-semibold text-muted-foreground">Related guides</h2>
            <div className="mt-2">
              {related.map(a => <ArticleRow key={a.slug} article={a} />)}
            </div>
          </section>
        )}

        <div className="mt-14 flex flex-col items-start gap-4 rounded-2xl border border-primary/25 bg-primary/[0.06] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[19px] font-bold tracking-[-0.01em]">Run your next game on StackMate</p>
            <p className="mt-1 text-[15px] text-muted-foreground">Nothing to install. Players just scan a code.</p>
          </div>
          <a href="/" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90">
            Open StackMate <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    </SiteLayout>
  );
}

export function LearnNotFound() {
  return (
    <SiteLayout>
      <PageHero
        back={{ href: '/learn', label: 'All guides' }}
        title="That guide is not here"
        lead="It may have moved. Every guide is listed on the Learn page."
      />
    </SiteLayout>
  );
}

/** One component for every /learn URL, so App needs one lazy import. */
export default function LearnRoute({ path }: { path: string }) {
  const clean = path.replace(/\/+$/, '') || '/learn';
  // A client-side move between guides keeps the scroll position otherwise, and
  // the next guide opens half way down.
  useEffect(() => { window.scrollTo(0, 0); }, [clean]);
  if (clean === '/learn') return <LearnHub />;
  const pathMatch = clean.match(/^\/learn\/path\/([^/]+)$/);
  if (pathMatch) return <LearnPathPage id={pathMatch[1]} />;
  const slugMatch = clean.match(/^\/learn\/([^/]+)$/);
  if (slugMatch) return <LearnArticlePage slug={slugMatch[1]} />;
  return <LearnNotFound />;
}
