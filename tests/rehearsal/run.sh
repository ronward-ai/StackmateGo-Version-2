#!/bin/bash
# A whole league night against the Firestore and Auth emulators: the real app, the
# real SDK, the real rules, two consoles and a player's phone. Touches nothing live.
# It works in a throwaway copy, because lib/firebase.ts must be pointed at the
# emulators and that must never be possible in the repo itself.
#   bash tests/rehearsal/run.sh            (needs Java, and Playwright on NODE_PATH)
set -e
REPO=$(cd "$(dirname "$0")/../.." && pwd); W=$(mktemp -d); trap 'pkill -f "$W/node_modules"; sleep 2; rm -rf "$W"' EXIT
# A server left by an earlier run would be tested instead of this one.
if curl -s -m 2 -o /dev/null localhost:5077/api/health; then echo "Port 5077 is in use: stop the old rehearsal server first."; exit 1; fi
cd "$REPO"; git ls-files -co --exclude-standard | tar cf - -T - | tar xf - -C "$W"; ln -s "$REPO/node_modules" "$W/node_modules"; cd "$W"
python3 - <<'PY'
import json
p='client/src/lib/firebase.ts'; s=open(p).read()
def r(a,b):
    global s; assert s.count(a)==1,a; s=s.replace(a,b)
r("export const auth = getAuth(app);","export const auth = getAuth(app);\nconnectFirestoreEmulator(db, '127.0.0.1', 8181);\nconnectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });")
r("import { getAuth } from","import { getAuth, connectAuthEmulator } from"); s=s.replace("  initializeFirestore,","  initializeFirestore, connectFirestoreEmulator,",1)
open(p,'w').write(s)
c=json.load(open('firebase.json')); c['emulators']={"firestore":{"port":8181,"host":"127.0.0.1"},"auth":{"port":9199,"host":"127.0.0.1"},"ui":{"enabled":False}}
json.dump(c,open('firebase.json','w'))
PY
export VITE_FIREBASE_API_KEY=fake VITE_FIREBASE_PROJECT_ID=demo-rehearsal VITE_FIREBASE_APP_ID=x
npx vite build | tail -1
npx firebase emulators:start --only firestore,auth --project demo-rehearsal > emu.log 2>&1 &
NODE_ENV=production PORT=5077 npx tsx server/index.ts > srv.log 2>&1 &
for _ in $(seq 60); do grep -q "All emulators ready" emu.log && break; sleep 1; done
for night in ${1:-night bad-signal old-phone poor-wifi}; do echo "== $night"; node "$REPO/tests/rehearsal/$night.cjs"; done
