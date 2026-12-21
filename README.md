# Recall for Hevy

**Find any set you've ever logged.** Recall is a fast search for your [Hevy](https://www.hevyapp.com) workout history.
Type what you remember, like `bench 225x5`, `squat last 3 months` or `"left knee"`, and see every matching set,
your records for that lift, a rep-record table and how it has moved over time, in a few milliseconds.

Built for the Hevy Labs 2026 competition (Utility category). Recall is an independent app and is not made or endorsed by Hevy.

![Exercise records](docs/1-exercise-records.png)

![Searching notes](docs/2-notes-search.png)

![Every matching set](docs/4-sets-table.png)

## What it does

- **One search box that understands lifting.** Exercise names (with shortcuts like `ohp`, `rdl`, `db`), muscles,
  equipment and workout titles, plus weight × reps (`225x5`, `100kg x 3`), ranges (`>=225`, `x8-12`), RPE (`@9`),
  dates (`2025`, `march 2025`, `last 3 months`, `since:2025-06`), set types (`warmup`, `dropset`, `failure`),
  records (`pr`), sort order (`heaviest`, `best`, `oldest`) and exclusions (`-incline`).
- **Notes are searchable.** Quote a phrase (`"knee"`), use `note:straps`, or just type a word that isn't an exercise
  and Recall looks in your exercise notes and workout descriptions.
- **Exercise view.** When a search is about one lift you get your heaviest set, best estimated 1RM, best set volume,
  the last time you did it, a progress chart with every record marked, and a 1RM to 12RM table.
- **Records at the time.** Every set that beat your previous best when you lifted it is marked PR.
- **Workouts, Sets or Exercises views**, CSV export of any search, kg/lb switch, keyboard-first (`/` to search, `Esc` to clear),
  bookmarkable searches, and it works offline once synced.
- **Try without an account** using built-in sample data.

## Privacy and security

- Asks Hevy only for `read-workout` and `read-exercise`. It cannot change anything in your account.
- Your history is cached **in your browser only** (IndexedDB). There is no database.
- A tiny Cloudflare Worker does the OAuth code exchange (the client secret never reaches the browser) and forwards a
  fixed allowlist of read-only GET requests. Tokens live in an AES-GCM encrypted, HttpOnly, SameSite cookie.
- "Disconnect and delete local data" wipes everything. See `public/privacy.html`.

## How it works

```
Browser (Preact app)                 Cloudflare Worker                     Hevy
  search + charts, IndexedDB  <-->    /auth/login, /auth/callback   <-->   hevy.com/oauth, /api/token
                                      /api/hevy/v1/... (allowlist)  <-->   api.hevyapp.com/v1
```

- First sync pages through `GET /v1/workouts` (10 per page, Hevy's maximum, three at a time) and `GET /v1/exercise_templates`.
- Later syncs only call `GET /v1/workouts/events?since=…` and apply updates and deletions.
- Search runs on a flattened list of sets in memory; tens of thousands of sets search in a few milliseconds.
- Records are computed per exercise, per workout, against everything before it (warm-ups excluded).
  Estimated 1RM uses the Epley formula for sets of 1 to 12 reps.

## Run it yourself

You need Node 20+, a Hevy account with an OAuth app (developers.hevy.com/apps) and a Cloudflare account.

1. In the Hevy developer portal, create an OAuth app with scopes **read-workout** and **read-exercise**, and add the
   redirect URI `https://<your-worker>.workers.dev/auth/callback` (and `http://localhost:8787/auth/callback` for local use).
2. Install and log in to Cloudflare:
   ```
   npm install
   npx wrangler login
   ```
3. Set the secrets (you'll be prompted for each value; nothing is written to the repo):
   ```
   npx wrangler secret put HEVY_CLIENT_ID
   npx wrangler secret put HEVY_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET      # any long random string, e.g. openssl rand -base64 32
   ```
4. Deploy: `npm run deploy`. Wrangler prints the live URL.

Local development: copy `.dev.vars.example` to `.dev.vars`, fill it in, then `npm run build && npx wrangler dev`.
`npm test` runs the parser, search and OAuth worker tests. `npm run build:demo` builds a single-file, sample-data-only preview.

## Project layout

```
worker/        Cloudflare Worker: OAuth, encrypted session cookie, read-only API proxy
src/lib/       query parser, search index, records, sync, local storage, sample data
src/components UI (Preact)
tests/         vitest tests
public/        privacy notice, security headers, icon
```

## License

MIT
