# Privacy page: the facts, for approval (NOT published)

Dec D16. What the app really does, checked against the code, so a privacy page can be written from it.
Nothing here is on the site. The gaps in capitals are the owner's to fill, and the wording of a published
page (and terms) should be checked by somebody qualified.

- **Who runs it:** NAME / BUSINESS, CONTACT EMAIL.
- **Directors:** email address and sign-in (Google or password), held by Firebase Authentication.
- **Players:** the names a director types, with results, seats, knockouts and winnings. Players make no
  account; opening a game's link gives their browser an anonymous session, and checking in stores a
  device number against their seat.
- **Who can see a game:** anyone who has its link. League tables: anyone with a link to a league game.
- **Where it is kept:** Google Cloud Firestore (REGION), and a copy in the browser of the device in use.
- **Others involved:** Google (Firebase, Fonts), Railway (hosting), Stripe (payments, once switched on).
- **No** advertising or analytics code is in the app.
- **How long:** until the director deletes it. HOW LONG FOR ABANDONED ACCOUNTS?
- **Deleting:** Settings, Danger Zone, Delete everything, with an option to close the account. A player who
  wants their name removed asks the director, or CONTACT EMAIL.
