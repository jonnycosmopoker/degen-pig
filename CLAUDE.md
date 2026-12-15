# Degen Pig: notes for Claude

Degen Pig is a 2–6 player push-your-luck dice game, live at https://degenpig.com.
The owner is CosMo (jonnycosmopoker@gmail.com, business email cosmo@degenpig.com). He is not a programmer: explain choices in plain words, show him results (screenshots or clips), and ask before anything that costs money, touches live payments or changes the rules of the game.

## How it is built

- `public/index.html` is the whole game client: HTML, CSS and JS in one file, with no build step and no packages. It holds Pass & Play, solo play against computers, the online client, the Shop, the Locker, achievements, sounds (WebAudio) and all graphics.
- `shared/engine.js` is the rules engine that the **server** runs for online tables, so the server is the one that rolls the dice.
- **The rules live in two places.** Pass & Play and solo run their own copy of the rules inside `public/index.html`, and online games use `shared/engine.js`. Any rule change must be made in both and tested in both.
- `worker/` is the Cloudflare Worker and its Durable Objects:
  - `index.js` handles routing and the Stripe webhook.
  - `api.js` holds the `/api` routes, which are shared with the dev server.
  - `room.js` is the `Table` Durable Object: one live table, including seats, the turn timer, computer stand-ins, play-again votes, emotes and the Flips live-drag relay.
  - `store.js` is `AccountsLogic` (get/put/claim/grant/revoke), which manages each player's account, owned items and purchase records.
  - `pay.js` runs the Shop: prices, Stripe Checkout and webhook handling.
- The Durable Objects are `Table`, `Lobby` and `Accounts`, all SQLite-backed.
- Shop art is in `public/shop/` (bundle preview `.jpg` and `.mp4`), with dice faces, tables and badges in their own folders. `public/terms.html`, `privacy.html` and `refunds.html` are the legal pages.
- Sign-in uses Supabase with Google. The worker checks every token with Supabase, so a player's id never comes from the phone.

## Deploying

- Every push to `main` deploys to production through Cloudflare Workers Builds within a minute or two. There is no staging site, so run the tests before pushing.
- Commit straight to `main` in small, clearly described commits, unless CosMo asks for a branch.
- `wrangler.toml` holds the public settings: `SUPABASE_URL`, `SUPABASE_KEY` (the publishable key), `ADMIN_EMAILS`, `SHOP_OPEN` (currently "1", so the Shop is open to everyone) and `STRIPE_INVOICES` ("0").

## Secrets: hard rules

- Never put secret keys in this repo or in chat. That includes `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SECRET`, Google client secrets, Resend keys and anything starting with `sk_`, `rk_` or `whsec_`.
- Secrets live only in Cloudflare (Settings > Variables and Secrets), and they must be saved as type **Secret**. A plain Variable gets wiped on the next deploy because `wrangler.toml` has a `[vars]` block.
- If CosMo pastes a secret into chat, tell him not to use it, have him rotate it, and never save or use it.
- The Supabase publishable key and the project URL are public by design.

## Running and testing locally

- The dev server needs no installs: `node dev/server.mjs 8849`, then open http://localhost:8849.
  - `ADMIN_EMAILS=ace@example.com` makes the dev user an admin.
  - `DP_FAKE_PAY=1` swaps in a pretend Stripe.
  - `SHOP_OPEN=1` opens the Shop.
  - `DP_SPEED=0.05` makes computer players fast for the scripted tests.
- Dev sign-in: set localStorage `degenpig-auth` to `{"at":"dev-ace"}` (or `dev-bob` and so on), and set `degenpig-tut` to `1` to skip the tutorial.
- On localhost the page exposes `window.__dp` (with `S`, the game state, and a few helpers) for tests. It is never exposed in production.
- Tests:
  - `node test/pay.mjs` covers Shop prices, webhook signatures, granting and revoking. It must pass before any Shop change.
  - `node test/engine-sim.mjs` runs 1,800 computer-only games through the engine.
  - `node test/triples.mjs` and `node test/money.mjs` cover engine rules.
  - `test/*.py` are Playwright browser tests against the dev server.
  - `test/protocol.mjs` plays scripted online games. It has one old, known failure that is unrelated to current work.
- For visual changes, take a phone-sized screenshot (390×780) and look at it before pushing.

## The rules (as CosMo set them)

**Basics**
- On your turn, roll two dice as many times as you like. Each roll adds to your turn total.
- Doubles score double (3+3 = 12).
- Lock in at any time to bank your turn total and pass the dice.
- A single 1 wipes the turn: the turn score rewinds to 0 and the turn ends.
- Snake eyes (1+1) burns your whole banked score to 0, shown with a fire animation.
- The target is 100 (80 is an option). The first player to lock in at or above the target triggers the final turn: every other player gets one last full turn, and the highest score wins.

**2x turns**
- At 0 while the leader has banked more than 75.
- More than 75 behind the leader going into your final turn.
- Rolling snake eyes twice in one game gives 2x for the rest of that game.
- **Five Ones 2x:** every 1 you roll fills a dot, and five dots make your next turn 2x. Snake eyes fills two dots.

**3x turns**
- **Enable 3x:** two 2x reasons on the same turn make a 3x turn.

**Defaults:** Five Ones 2x and Golden Points are on.

**Game types**
- **Prime Pig:** the first player to lock in on a prime number captures it, shown as gold chips on their name tag. After the final turns, each capture earns one bonus turn, taken around the table in seat order with normal busts and 2x/3x applying. A capture does not fill a dot.
- **Flips:** five dice, face values only, no doubles, and the total locks automatically. The highest total wins the flip, and tied players re-flip. Wins are tallied on name tags. Players drag dice from a rack at the bottom, and the Flip button rolls whatever is left. Online, the drag is shown live to everyone, but the server always decides the roll.

**Settings**
- Re-roll Pig and Verify Double are hidden for now.
- Disable Doubles has been removed.
- When hosting, Golden Points lives inside Track $.
- Online play has 15s, 30s, 1 min or no turn timer.
- If a player disconnects, a computer plays their seat until they reconnect. If anyone leaves, the table ends and everyone's scores are saved.

## The Shop

- It sells cosmetic theme bundles (table, dice, name tag border, and for ultra premium bundles a sound set), plus single pieces.
- **Prices:**
  - Regular bundle: $4.99
  - Ultra premium bundle: $14.99
  - Any 3 Bundles: $29.99
  - Ultra premium piece: $5.99
  - Regular piece: $1.99
  - Sound set: $5.99
  - Completing a partly owned bundle is cheaper: $9.99, $4.99 or $2.99 for ultra premium, and $2.99 or $1.49 for regular.
  - The server always works out the price from what the player already owns. Never trust a price sent by the client.
- **Payments:**
  - Stripe Checkout runs in live mode, with each price created at checkout time.
  - An item is granted when the player returns from checkout or when the webhook arrives, whichever comes first.
  - A full refund or a lost dispute takes the item back.
  - The webhook accepts both thin events and snapshot events.
- The Locker is where players equip what they own: dice, table, name tag and sound set.

## Next up: the mobile app

- **Plan:**
  1. First, make the site an installable web app (manifest, icons, offline caching).
  2. Then wrap the same `public/` page with Capacitor for Google Play and the App Store.
  3. Add haptics, push notifications and a splash screen so Apple doesn't reject it as a bare website wrapper.
- **Payments in the store apps:**
  - Apple requires In-App Purchase for digital items. Google's billing rules changed in 2026; check the current rules first.
  - Plan: in-app purchases through RevenueCat (or the stores directly), granting through the same `store.js` grant path as Stripe, plus a link to the web Shop where the store allows it.
- **Sign in with Apple** is needed on iOS next to Google sign-in. Supabase supports it.
- Expect a 17+ rating because of the dice and gambling theme. Track $ may need to be hidden in the store builds if a reviewer objects.
- **No Mac.** CosMo uses Windows. Android can be built locally. iOS needs a cloud build service (for example Codemagic or Ionic Appflow) and an Apple Developer account ($99 a year). Google Play is $25 one time.
