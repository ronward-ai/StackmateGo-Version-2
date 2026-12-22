import { withDeadline } from '@/lib/deadline';
import { useCallback, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { clearScopedStorage, markDeletionSeen } from '@/lib/scopedStorage';
import { fetchPaymentsActive } from '@/hooks/useSubscription';
import {
  DELETION_ORDER,
  chunk,
  type WipeCounts,
  type WipeStage,
} from '@/lib/accountWipe';

/**
 * The two destructive controls in Settings.
 *
 * `resetDevice` puts this browser and this account's saved setup back to
 * factory, keeping every result. `deleteEverything` removes what the account
 * owns from Firestore and cannot be undone.
 *
 * lib/accountWipe.ts owns the order and the batching; this owns the Firestore.
 */

export interface WipeProgress {
  /** What is being deleted right now, in the user's words. */
  stage: string;
  done: number;
  total: number;
}

/** Every document id a stage will delete, resolved before anything is written. */
async function idsForStage(
  stage: WipeStage,
  uid: string,
  leagueIds: string[],
): Promise<string[]> {
  const { collection, getDocs, query, where } = await import('firebase/firestore');
  const { db } = await import('@/lib/firebase');

  const run = async (field: string, value: string) => {
    const snap = await getDocs(query(collection(db, stage.collection), where(field, '==', value)));
    return snap.docs.map(d => d.id);
  };

  if (stage.scope === 'owner') return run('ownerId', uid);
  if (stage.scope === 'user') return run('userId', uid);

  // League-scoped: one query per league, since Firestore has no OR across a
  // list this long and a league can be deleted independently anyway.
  const ids: string[] = [];
  for (const leagueId of leagueIds) ids.push(...(await run('leagueId', leagueId)));
  return ids;
}

async function ownedLeagueIds(uid: string): Promise<string[]> {
  const { collection, getDocs, query, where } = await import('firebase/firestore');
  const { db } = await import('@/lib/firebase');
  const snap = await getDocs(query(collection(db, 'leagues'), where('ownerId', '==', uid)));
  return snap.docs.map(d => d.id);
}

/** Firebase closes an account only within five minutes of signing in. */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;

/**
 * Why the account itself cannot be closed right now, or null. Asked BEFORE anything
 * is deleted: finding out afterwards would leave the data gone and the account open.
 */
async function cannotCloseAccount(): Promise<string | null> {
  const { auth, db } = await import('@/lib/firebase');
  const user = auth.currentUser;
  if (!user) return 'Sign in again, then try once more.';
  if (await fetchPaymentsActive()) {
    const { doc, getDoc } = await import('firebase/firestore');
    const status = (await getDoc(doc(db, 'users', user.uid))).data()?.subscriptionStatus;
    if (status === 'pro') return 'You have an active subscription. Cancel it under Manage subscription first, or it would carry on billing.';
  }
  const signedInAt = Date.parse(user.metadata?.lastSignInTime ?? '');
  if (!(Date.now() - signedInAt < RECENT_SIGN_IN_MS)) {
    return 'To close your account, sign out, sign back in, and do this straight away. Nothing has been deleted.';
  }
  return null;
}

export function useAccountReset() {
  const { user, isAnonymous } = useAuth();
  const uid = user && !isAnonymous ? user.id : null;

  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState<WipeProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Put this device back to factory.
   *
   * BOTH halves or neither. Clearing local storage alone leaves the account's
   * copy in userSettings/{uid}, and the next sign-in pulls back exactly what
   * was just cleared — which would make the button look broken in the most
   * confusing way possible.
   */
  const resetDevice = useCallback(async () => {
    setError(null);
    setIsWorking(true);
    try {
      if (uid) {
        try {
          const { doc, updateDoc } = await import('firebase/firestore');
          const { db } = await import('@/lib/firebase');
          // The setup and the recent names, and nothing else. lastSeenAt is
          // the ad-blocker preflight's and has nothing to do with either. Both
          // follow the account, so clearing only the device would have the
          // next sign-in pull back exactly what was just cleared.
          await withDeadline(updateDoc(doc(db, 'userSettings', uid), {
            // Marked cleared, not removed: a missing setup reads as "never saved"
            // and every other device sent its own copy back (December audit, D17).
            setup: { clearedAt: new Date().toISOString() },
            // An EMPTY list, not a deleted field (October audit, M2). An absent
            // field reads as "no cloud list" to every other device holding names
            // (lib/recentPlayers.ts resolveRecent), and each of them pushed its
            // cache straight back up. An empty list is still a list, and every
            // device adopts it.
            recentPlayers: [],
            hiddenLeagueNames: [],
          }), undefined, 'clearing the saved setup');
        } catch (err) {
          // No document yet, or offline. The local clear below is the part the
          // user asked for and must still happen.
          console.warn('Could not clear the saved setup for this account:', err);
        }
      }
      clearScopedStorage(uid);
      // The established clean slate: discards in-memory state, suppresses the
      // pin and the resume. See the logout note in CLAUDE.md.
      window.location.href = '/?home=1';
    } catch (err: any) {
      setError(err?.message || 'Could not reset this device.');
      setIsWorking(false);
    }
  }, [uid]);

  /** What deleting would remove, so the confirmation can show it. */
  const countEverything = useCallback(async (): Promise<WipeCounts> => {
    if (!uid) return {};
    const leagueIds = await ownedLeagueIds(uid);
    const counts: WipeCounts = {};
    for (const stage of DELETION_ORDER) {
      counts[stage.collection] = stage.collection === 'leagues'
        ? leagueIds.length
        : (await idsForStage(stage, uid, leagueIds)).length;
    }
    return counts;
  }, [uid]);

  /**
   * Delete everything this account owns, in DELETION_ORDER.
   *
   * Stops at the first stage that fails and says which one. A wipe that half
   * finished silently would leave a director unable to tell what they still
   * have — and for the league-scoped stages, stopping BEFORE `leagues` is
   * precisely what keeps the remainder deletable on a retry.
   */
  const deleteEverything = useCallback(async (options: { closeAccount?: boolean } = {}) => {
    if (!uid) return;
    setError(null);
    if (options.closeAccount) {
      const refusal = await cannotCloseAccount();
      if (refusal) { setError(refusal); return; }
    }
    setIsWorking(true);
    setProgress(null);

    try {
      const { collection, doc, writeBatch } = await import('firebase/firestore');
      const { db } = await import('@/lib/firebase');
      const leagueIds = await ownedLeagueIds(uid);

      for (const stage of DELETION_ORDER) {
        const ids = stage.collection === 'leagues'
          ? leagueIds
          : await idsForStage(stage, uid, leagueIds);
        if (ids.length === 0) continue;

        let done = 0;
        setProgress({ stage: stage.label, done, total: ids.length });

        for (const group of chunk(ids)) {
          try {
            const batch = writeBatch(db);
            for (const id of group) batch.delete(doc(collection(db, stage.collection), id));
            await withDeadline(batch.commit(), undefined, `deletion of ${stage.label}`);
          } catch (err: any) {
            throw new Error(`Stopped while deleting ${stage.label}: ${err?.message || err}`);
          }
          done += group.length;
          setProgress({ stage: stage.label, done, total: ids.length });
        }
      }

      // The account's own setup and recent names go last, and only those
      // fields — the document may legitimately survive holding lastSeenAt. The
      // names especially: they are real people's, and Delete means delete.
      try {
        const { deleteDoc, updateDoc } = await import('firebase/firestore');
        const settingsDoc = doc(collection(db, 'userSettings'), uid);
        const deletedAt = new Date().toISOString();
        markDeletionSeen(uid, deletedAt);
        if (options.closeAccount) await withDeadline(deleteDoc(settingsDoc), undefined, 'deletion of the settings');
        else await withDeadline(updateDoc(settingsDoc, {
          setup: { clearedAt: deletedAt },
          // Other devices clear what they hold when they next open (D17).
          dataDeletedAt: deletedAt,
          // Empty, not deleted, or another device re-pushes its cached names —
          // and Delete must mean delete (October audit, M2).
          recentPlayers: [],
          hiddenLeagueNames: [],
        }), undefined, 'clearing the saved setup');
      } catch (err) {
        // The results are gone, which is what was asked; say so if the setup
        // could not follow rather than swallowing it.
        console.warn('Could not clear the saved setup for this account:', err);
      }

      clearScopedStorage(uid);
      if (options.closeAccount) {
        // Last, because after it nothing here could be deleted at all.
        const { auth } = await import('@/lib/firebase');
        const { deleteUser } = await import('firebase/auth');
        if (auth.currentUser) await deleteUser(auth.currentUser);
      }
      window.location.href = '/?home=1';
    } catch (err: any) {
      setError(err?.message || 'Could not delete this account’s data.');
      setIsWorking(false);
      setProgress(null);
    }
  }, [uid]);

  return {
    canReset: true,
    canDelete: !!uid,
    isWorking,
    progress,
    error,
    resetDevice,
    countEverything,
    deleteEverything,
  };
}
