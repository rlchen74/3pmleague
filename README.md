# 3PM League

![CI](https://github.com/rlchen74/3pmleague/actions/workflows/ci.yml/badge.svg)

A full-stack web app that runs a 20-person Hong Kong mahjong league. Players self-schedule games on a shared calendar, score games hand by hand (with progress saved as they play), and follow a season leaderboard, while an algorithm suggests tables built around each player's own availability and opponent history.

I built it end to end (design, data model, API, frontend, CI, deployment) both to solve a real problem for my friends and to practice working across a modern TypeScript stack.

<!-- 
![Calendar](docs/calendar.png)
![Standings](docs/standings.png)
![Scoring](docs/scoring.png)
-->

## Features

- **Rules & Info:** polls with live results, league rules, info and etiquette (editable by admins in the app, so no redeploy), and tile-avatar profiles
- **Calendar:** a monthly view where everyone counts as free unless they mark a day off, with events such as "hosting", per-day detail, and a **Tables for you** panel of up to three suggested tables
- **Scoring:** enter a game as eight hands (winner, self-draw or deal-in, and faan), with points computed automatically and running totals shown as you go
- **Games in progress:** scoring forms auto-save to the server, so a player can leave, lose their browser data, or switch phones and resume where they left off
- **Edit and delete:** the person who entered a game (or an admin) can correct or remove it, and standings update immediately
- **Standings:** per-season leaderboard where each player's best 5 of up to 6 games count, with a tap-to-expand breakdown showing which games counted and which were dropped
- **Seasons and admin tools:** admins can start a new season, add players, and deactivate players without losing their game history
- Mobile-first layout, no installation required

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query |
| Backend | Node.js, Express, TypeScript |
| Validation | Zod, with schemas and scoring rules shared between frontend and backend |
| Database | PostgreSQL (Neon), Drizzle ORM and Drizzle Kit migrations |
| Bot protection | Cloudflare Turnstile, rate limiting, signed httpOnly cookies |
| Testing | Vitest (pairing algorithm and standings logic) |
| CI/CD | GitHub Actions (build and test on every push), automatic deploys from `main`, scheduled keep-alive ping |
| Hosting | Cloudflare (static site and DNS), Render (API), Neon (database) |

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|static files| CF[Cloudflare]
  B -->|HTTPS + signed cookie| API[Express API on Render]
  API --> DB[(Neon Postgres)]
  API -->|verify token| TS[Turnstile]
  GH[GitHub Actions] -->|CI on push| API
  GH -->|keep-alive ping| API
```

The site and the API live on two subdomains of the same domain, so the browser treats them as the same site and the session cookie works without third-party-cookie problems. CORS is restricted to the site's exact origin.

## Data model

```mermaid
erDiagram
  seasons ||--o{ games : contains
  games ||--|{ game_results : has
  games ||--|{ hands : has
  players ||--o{ game_results : plays
  players ||--o{ unavailability : marks
  players ||--o{ events : creates
  players ||--o{ polls : creates
  polls ||--|{ poll_options : has
  polls ||--o{ poll_votes : receives
  players ||--o{ poll_votes : casts
  players ||--o{ game_drafts : saves
```

A `site_content` table holds the admin-editable rules, info and etiquette text.

## Design decisions worth noting

**Standings are computed, never stored.** Each game is saved as one row per player in `game_results`, plus one row per hand in `hands`. Standings are derived from those rows, so correcting or deleting a game fixes the leaderboard automatically and there is no totals table that can drift out of sync. A "friendly game" flag lets a player sit in without the game counting toward their season.

**One source of truth for scoring and validation.** Request shapes and the scoring formula (points per hand, penalties, faan limits) live in `shared/` as Zod schemas and pure functions. The API uses them to reject bad requests and compute stored results, and the frontend uses the same code to validate before sending and to show live running totals, so the two can never disagree about the rules.

**"Best 5 of 6" as a pure function.** Players can play up to six counting games, and their top five scores make up their points. The rule lives in one small, unit-tested function (`api/src/standings.ts`) that also labels each game as counted or dropped for the breakdown view, with a deterministic tie-break.

**Per-player scheduling suggestions.** The league wants everyone to face different opponents, which makes scheduling a constraint problem. The pairing code (`api/src/pairing.ts`) is a pure, seeded function, so it is easy to test:

1. For the viewing player, it finds opponents who are free the same day, are under the game cap, and have not faced the viewer this season.
2. It enumerates every valid table on every day the viewer is free, where nobody at the table has faced anyone else there (a hard constraint).
3. It prefers tables of players who still need games, then runs several randomized passes to pick up to three tables with **completely different people**, so the options are real alternatives.
4. Randomness is seeded by player, week and a shuffle counter, so suggestions stay stable until availability changes or the player asks for new ones.
5. When no valid table exists, the response explains why instead of showing nothing.

Results are suggestions, not bookings: players organize details with their table.

**Reliable in-progress saving.** The scoring form auto-saves to the server about a second after the player stops typing. Saves never overlap (an in-flight guard queues the next one), drafts are private to their owner, and a finished game replaces its draft.

**Security proportional to the threat.** The league is about 20 friends, so identity is a name picker rather than passwords. That trust-based model is protected by Turnstile on login, a signed httpOnly session cookie, per-IP rate limiting, strict CORS, and server-side validation on every route. Only a game's creator or an admin can edit or delete it, and admin routes are checked on the server.

**Responsive feel on a free tier.** Calendar taps use optimistic updates (the screen changes immediately and rolls back on error), and TanStack Query caches the last-seen data so pages render instantly while the free-tier API wakes up. A scheduled GitHub Actions job pings the API during waking hours to avoid cold starts.

## Project structure

```
api/      Express API, Drizzle schema and migrations, pairing and standings logic with tests
web/      React single-page app
shared/   Zod schemas and scoring rules used by both api and web
docs/     README screenshots
.github/  CI workflow and keep-alive workflow
```

`shared/` installs its own dependencies through a `postinstall` step in `api` and `web`, so a normal `npm install` in either project sets it up.

## Running it locally

Requires Node 22 and a free Neon (or any Postgres) database.

```bash
# 1. API
cd api
npm install
# create api/.env with:
#   DATABASE_URL="postgresql://..."
#   SESSION_SECRET="<any long random string>"
#   TURNSTILE_SECRET_KEY="<Cloudflare's always-pass test secret>"
npm run db:migrate
npm run db:seed        # edit src/db/seed.ts for your player names
npm run dev            # http://localhost:3001

# 2. Web (new terminal)
cd web
npm install
# create web/.env with:
#   VITE_TURNSTILE_SITE_KEY="<Cloudflare's always-pass test site key>"
npm run dev            # http://localhost:5173
```

Run the tests with `npm test` inside `api`. To make yourself an admin, set `is_admin = true` on your row in the `players` table.

## Deployment

- **Frontend:** Cloudflare, built from `web/` with `npm run build` on every push to `main`
- **API:** Render web service rooted at `api/`, with environment variables for the database URL, session secret, Turnstile secret, and allowed web origin
- **Database:** Neon Postgres, migrated with Drizzle Kit
- **DNS and domain:** Cloudflare, with `api.` pointing at Render

Pull requests run the same build and test checks as `main`, so a broken change is caught before it reaches the live site.

## What I learned

- Designing a schema so derived data (standings, best-of-N results) stays correct as inputs change
- Modeling a real scheduling problem as constraint satisfaction, then making it deterministic and testable
- Sharing validation and business rules between client and server in a TypeScript project without a heavy monorepo setup
- Autosave design: debouncing, preventing overlapping requests, and server-side drafts that survive lost browser state
- Cross-origin cookies, CORS, and why same-site subdomains matter
- Safe schema changes on a live database: adding before using, and merging in the right order
- Debugging differences between Windows development and Linux CI and hosting (for example, file-name casing)

## Possible next steps

- Allowing one rematch per pair when no fresh table exists, with pacing rules so early finishers do not strand late-availability players
- Lookahead in the pairing algorithm, so a table this week cannot strand a player later in the season
- End-to-end tests with Playwright
- Reminders for availability and score entry
- Photo avatars with resizing and object storage