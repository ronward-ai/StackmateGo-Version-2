/**
 * Hold a listener's answers back until the SERVER has given one.
 *
 * On a bad connection Firestore answers a new listener from its cache, and after a
 * reload the cache is empty, or holds only what this device has just written. The
 * app took that for the truth: no leagues, so it created "Main League"; no results
 * for tonight, so it recorded the night again; no scoring saved, so it scored with
 * the defaults. After the first real answer the cache is complete, and everything
 * passes, offline changes included.
 *
 * The listener must ask for metadata changes, or a cached answer that turns out to
 * be right is never followed by the event that says so.
 */
export function onceConfirmed<S extends { metadata?: { fromCache?: boolean } }>(next: (snapshot: S) => void) {
  let confirmed = false;
  return (snapshot: S): void => {
    if (!confirmed && snapshot.metadata?.fromCache) return;
    confirmed = true;
    next(snapshot);
  };
}
