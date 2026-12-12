import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { withDeadline } from '@/lib/deadline';
import { isPlausibleEmail, normaliseEmail } from '@/lib/waitlist';

/**
 * "Tell me when it opens": the pre-launch waitlist (decided December 2026).
 *
 * Writes `waitlist/{auto-id}` with the email and a server time, and nothing
 * else: `firestore.rules` admits exactly that shape from anyone and lets no
 * client read, change or delete it, so the list is only ever exported from the
 * console. An auto id, not the address, so a second signup cannot tell anybody
 * whether an address is already on the list; duplicates are removed on export.
 *
 * A blocked or offline write never settles (CLAUDE.md, ad blockers), so it is
 * bounded, and a failure says so in words rather than spinning for ever.
 */
export function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'invalid' | 'failed'>('idle');

  const submit = async () => {
    const clean = normaliseEmail(email);
    if (!isPlausibleEmail(clean)) { setState('invalid'); return; }
    setState('sending');
    try {
      await withDeadline(addDoc(collection(db, 'waitlist'), { email: clean, createdAt: serverTimestamp() }), 10000, 'waitlist signup');
      setState('done');
    } catch (err) {
      console.error('Waitlist signup failed:', err);
      setState('failed');
    }
  };

  if (state === 'done') {
    return (
      <p role="status" className="mx-auto mt-8 max-w-md rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-[16px] text-foreground">
        You&rsquo;re on the list. We&rsquo;ll email you the day StackMate opens.
      </p>
    );
  }

  const message =
    state === 'invalid' ? 'That doesn’t look like an email address. Check it and try again.'
    : state === 'failed' ? 'That didn’t go through. Check your connection and try again.'
    : '';

  return (
    <>
      <form
        noValidate
        className="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row"
        onSubmit={e => { e.preventDefault(); void submit(); }}
      >
        <label htmlFor="waitlist-email" className="sr-only">Email address</label>
        <input
          id="waitlist-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={state === 'invalid' || undefined}
          aria-describedby="waitlist-message"
          value={email}
          onChange={e => { setEmail(e.target.value); if (state !== 'sending') setState('idle'); }}
          className={`min-h-12 min-w-0 flex-1 rounded-xl border bg-black/40 px-4 py-3 text-[16px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary ${state === 'invalid' ? 'border-red-400/70' : 'border-white/15'}`}
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className="min-h-12 whitespace-nowrap rounded-xl bg-primary px-6 py-3 text-[16px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-70"
        >
          {state === 'sending' ? 'Adding you…' : 'Tell me when it opens'}
        </button>
      </form>
      <p id="waitlist-message" aria-live="polite" className="mx-auto mt-3 min-h-[1.5rem] text-[15px] text-red-300">
        {message}
      </p>
      <p className="mx-auto max-w-[46ch] text-[14px] text-muted-foreground">
        We only use your email to tell you when StackMate opens.
      </p>
    </>
  );
}
