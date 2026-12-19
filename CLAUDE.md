# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This project collects and parses game data for "Gaia Project" from Board Game Arena (BGA).

**Data Source**: BGA provides a public API that requires user authentication (login/password credentials in `.env`).

**End Goal**: Public interface to search Gaia Project games by in-game actions and conditions.

Example search queries:
- "Find games where Terrans built a Research Lab in round ≤ 3"
- "Find games where Gleens had Navigation level ≥ 2 by end of round 1"
- "Find games with player ELO ≥ 300 and Nevlas present"

## Tech Stack

- **Framework**: Next.js 16 (App Router) with TypeScript
- **Database**: PostgreSQL (local via Docker, production via Neon)
- **ORM**: Prisma
- **Frontend**: React with Tailwind CSS
- **Browser Automation**: Playwright (headless Chromium) for BGA API access

## Architecture

### Data Model

**Games Table** (`games`): One row per game
- `table_id` (Int, unique) — BGA table identifier
- `player_count`, `winner_name`, `min_player_elo`, `final_scorings`
- `raw_game_log` (JSONB) — full `ParsedGameData` including original BGA log at `.rawLog`

**Players Table** (`players`): One row per player per game
- `table_id` (Int, FK → games) — join key
- `player_id`, `player_name`, `race_id`, `race_name`, `final_score`, `player_elo`, `is_winner`
- `buildings_data` (JSONB, GIN indexed) — `{"buildings": [[4,5], [6], ...]}`
  - 2D array: `buildings[roundIdx]` = building IDs placed in that round (0-indexed)
  - Building IDs: 4=Mine, 5=Trading Station, 6=Research Lab, 7=Knowledge Academy, 8=QIC Academy, 9=Planetary Institute
- `research_data` (JSONB, GIN indexed) — `{"research": [[0,1,0,0,0,2], ...]}`
  - 2D array: `research[roundIdx]` = absolute track levels at end of that round (0-indexed)
  - Inner array indices 0-5 = tracks: Terraforming, Navigation, AI, Gaia Forming, Economy, Science
  - Includes initial race starting levels (e.g. Gleens start Navigation=1)

**Game Replays Table** (`game_replays`): One row per game whose log has a replayable galaxy map
- `table_id` (Int, PK, FK → games), `version` (`MAP_TIMELINE_VERSION` the row was built with)
- `map_timeline` (JSONB) — compact `StoredMapTimeline` (`src/lib/map-timeline.ts`) shown by `/timeline/[tableId]` and `/game-setup?table=<id>`; written by `storeGame()`, sent to remote by `push-to-remote.ts`. Version 2 adds research: starting levels (`r`) and one step per `notifyResearch`, which drive the replay's research-board markers; version 1 rows still load, just without markers. Version 3 adds one step per `notifyGainTech` (taken advanced techs leave the boards) and per claimed Lost Fleet artifact (`notifyDiscard` with `artifactTokenId`), and each hex's sector (`t`), which with the map drive the round board's planet counters and final scoring markers (`src/lib/final-scoring.ts`); older rows still load without them. Version 4 adds the standard tech each advanced tech covers and one step per federation token gained (`notifyTakeFedToken`, the Terraforming token, the Gleens' own), shown with the techs and artifacts below each player board. Version 5 adds the federation token turned face down (red) by an advanced tech or by reaching level 5 (`fedTokenId` on `notifyGainTech` / `notifyResearch`). Version 6 adds booster steps (`notifyChooseBoosterTile` in setup, `notifyPass` with the next round's booster), shown beside each player board, face down from passing until the next round starts. Version 7 adds one step per action taken (`notifyAction`'s `actionId`, plus ids of our own for faction actions BGA logs without one: Ivits station, Firacs downgrade, Ambas swap, Bescods research, see `src/lib/actions.ts`) and per Tinkeroid tile picked (the tile from the player's next snapshot's `activeTinkerTokenId`); actions taken in the shown round are covered with `/icons/action_complete.png` on the research board, ships, player boards, boosters, tech tiles and the Lost Fleet exploration boards (`public/exploration-boards/`) shown right of each player board. Cover positions live in `src/lib/action-spots.json`. Version 8 adds each player's resources (VP, credits, ore, knowledge, QIC, power in Gaia/I/II/III) after every step (`v`, stored only when they change), taken from BGA's player snapshots plus the VP of `notifyScore` / `notifyPass` (final scoring has no snapshot after it); shown in the player panels on the right of a replay (`src/components/PlayerPanels.tsx`). Final VP matches `players.final_score` for finished games. Version 9 adds one step per Lost Fleet ship explored (the `notifyGeneric` "pays … to explore [SHIP…]", with its cost; the Moweyds' shuttle on T.F. Mars is a setup step), which puts shuttles on the ships' spaces 1-4 and takes them off the exploration boards; base games are identical to version 8, so their rows only need the version number. The replay's log (`src/components/ReplayLog.tsx`) is built from `stepLabels()`, so it needs no stored data. Player boards (`src/lib/race-board.ts`, `public/race_board/`) are derived from the map at each step, so they need no stored data. Rebuild older local rows with `scripts/rebuild-game-replays.ts`
- `setup` (JSONB, nullable) — `StoredBoardSetup` (`src/lib/board-setup.ts`): techs, scoring tiles, boosters, ships, factions in seat order. Built from the replay page's starting board (`raw_game_log.rawLog.gamedatas.board`, any game collected via the replay page) or, for Lost Fleet, the log's own `board` copies; shown by `/game-setup?table=<id>` (which falls back to `/timeline/<id>` without it); written by `storeGame()` / `storeStartBoard()`, sent to remote by `push-to-remote.ts`
- Kept out of `games` so searches never load it (~2 KB per game)

**Importing a replay** (`/import`): a bookmarklet (`src/lib/bga-replay-bookmarklet.ts`) reads the full log and starting board off an open BGA replay page (the game runs in an iframe of `/tablereplay`) and hands them to `/import` in a new tab by `postMessage`. `src/lib/import-replay.ts` builds the timeline and setup in the browser and `src/components/ImportReplay.tsx` shows them like `/game-setup?table=<id>`. Nothing reaches the server or the database; the game is kept in `sessionStorage`, so it survives a reload of that tab only.

### Key Implementation Notes

**Re-parsing existing games**: `raw_game_log.rawLog.data.logs` contains the full BGA event stream, so most new fields can be backfilled from data already in the local database — never delete and re-collect from BGA to get a new field.

### Backfilling New Fields

Follow this exact order when introducing a field derived from data already stored in `raw_game_log` (as opposed to something that requires fresh collection):

1. **Implement the parsing logic** — add the field to `ParsedGameData`/`PlayerRaceMapping` in `game-parser.ts` (and `gaia-constants.ts` if it needs a new mapping), so newly-collected games get it going forward.
2. **Update the database schema on both local and remote** — add the column in `prisma/schema.prisma`, run `npm run db:migrate` locally, then deploy the same migration to remote: `POSTGRES_PRISMA_URL=<neon_url> POSTGRES_URL_NON_POOLING=<neon_url> npx prisma migrate deploy`. Do both before writing any backfilled data.
3. **Verify the new column exists** on both databases (`npm run db:studio`, `psql`, or `npx prisma migrate status`) before proceeding.
4. **Backfill the local database** — write a one-off script (e.g. `scripts/backfill-<field>.ts`; `scripts/` is gitignored, so these are throwaway/local-only) that re-parses `raw_game_log.rawLog` for existing games and updates just the new field(s). **Fetch and process in batches of 100 games** — the local DB has 20k+ games and `raw_game_log` is large, so loading them all at once is impractical. See `git show 2974a18:scripts/backfill-final-scorings.ts` for a reference implementation of this exact pattern (batched `findMany`, re-parse each row's stored raw log, per-row `update`).
5. **Verify locally** — spot-check the new field's value for at least one game in the local DB before touching remote.
6. **Push the new field to remote, in batches, updating only that field** — write a push script that updates existing remote rows' new field(s) only (not full rows — `raw_game_log` is intentionally cleared/never re-sent on remote to save space), in batches of 100, to keep traffic down. This is a **different** script/purpose than `scripts/push-to-remote.ts`, which only pushes brand-new games — see the reminder below for what that one needs instead.
7. **Verify remotely** — spot-check the same game's new field value on remote after the push completes.

**Also update `scripts/push-to-remote.ts` for the *new-game* path** (separate from the batched backfill-push above): it lists `Game`/`Player` fields explicitly in its `create()` call rather than copying whole rows, so any new column silently defaults (e.g. to `false`/`null`) on remote for every future newly-collected game unless added there too. Easy to miss since the file is gitignored (not version-controlled) and `npm run type-check`/tests won't catch a merely-omitted-but-valid field.

**Search pattern**: "Find games where ANY player matches condition" — uses `players: { some: { ... } }` or raw SQL EXISTS. Returns entire game rows with all players.

**Condition logic**:
- Fraction Config (structure + research) → **AND**: all conditions must be satisfied
- Player Name → **AND**
- Amount of Players → **OR**
- All filter types combine with AND

**JSONB SQL patterns**:

Buildings — "built structure X by round R":
```sql
EXISTS (
  SELECT 1 FROM jsonb_array_elements(p.buildings_data->'buildings')
  WITH ORDINALITY AS rnd(round_buildings, round_num)
  WHERE rnd.round_num <= ${maxRound}
  AND rnd.round_buildings @> jsonb_build_array(${buildingId})
)
```

Research — "track T at level ≥ N by end of round R":
```sql
jsonb_array_length(p.research_data->'research') > ${roundIdx}::int
AND (p.research_data->'research'->${roundIdx}::int->${trackIdx}::int)::int >= ${minLevel}
```
Note: explicit `::int` casts required — Prisma binds integers as `bigint`, PG's `->` operator requires `int`.

**Player ELO**: BGA stores raw ELO with +1300 offset. Subtract `BGA_ELO_OFFSET = 1300` when storing to match what users see on BGA.

## Project Structure

```
src/
├── app/
│   ├── page.tsx                  # Home — search form only
│   ├── results/page.tsx          # Results page (server-rendered, ?q=<JSON>)
│   └── api/
│       ├── search/route.ts       # POST /api/search
│       └── players/route.ts      # GET /api/players (autocomplete)
├── components/
│   ├── SearchForm.tsx            # All search filters
│   ├── SearchResults.tsx         # Results list + active filter chips
│   └── GameCard.tsx              # Single game card
├── lib/
│   ├── search.ts                 # searchGames() — Prisma + raw SQL
│   ├── bga-client.ts             # BGA API client (Playwright-based)
│   ├── game-collector.ts         # Automated collection with rate limiting
│   ├── game-parser.ts            # Parses BGA log → ParsedGameData
│   ├── gaia-constants.ts         # Race/building/research track enums + mappings
│   ├── game-storage.ts           # storeGame(), gameExists(), getGame()
│   └── db.ts                     # Prisma singleton
└── types/
    └── game.ts                   # GameResult, PlayerResult, SearchRequest, etc.
scripts/
├── collect-player.ts             # Collect games for a specific player
└── push-to-remote.ts             # Push new local games to remote (Neon) DB
prisma/
└── schema.prisma
```

## Development Commands

```bash
# Start local PostgreSQL
docker-compose up -d

# Run migrations
npm run db:migrate

# Start dev server
npm run dev

# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage

# Type check
npm run type-check

# Prisma Studio (DB UI)
npm run db:studio

# Apply migrations to remote DB
POSTGRES_PRISMA_URL=<url> POSTGRES_URL_NON_POOLING=<url> npx prisma migrate deploy
```

## Data Collection

```bash
# Collect games for a specific player
npx tsx scripts/collect-player.ts Nigator
npx tsx scripts/collect-player.ts 83983741  # by BGA player ID

# Override BGA credentials
BGA_USERNAME=user2 BGA_PASSWORD=pass2 npx tsx scripts/collect-player.ts Nigator

# Push new games to remote DB
npx tsx scripts/push-to-remote.ts
```

**Prioritizing specific players**: to collect specific players first (instead of only the DB-derived eligible set), list their BGA player ids — one per line — in `scripts/priority-players.txt` (gitignored; blank/`#` lines ignored). On the next `collect-parallel.ts` run they're **prepended** to the front of the queue (then normal eligible players follow), and the file is cleared automatically so the override fires exactly once. If a rate limit interrupts before a listed player finishes, they're picked up again by the normal `PlayerCollectionState` rules next run.

**BGA Rate Limit**: ~100 game log views per day per account. The collector detects this immediately and stops cleanly. Re-run next day or use multiple accounts.

**Replay page instead of logs.html**: games are read from their BGA replay page (`BGAClient.getGameReplay()`), which gives the same log (`g_gamelogs`) plus the starting board (`gameui.gamedatas.board`); it falls back to `logs.html` (no board) on anything but the limit. Already-stored games without a starting board are re-fetched once to add it (`gameCollectionState()` → `storeStartBoard()`); a `board: null` marker means the replay page wasn't available, so it isn't tried again. Each re-fetch costs a replay view, so `collect-parallel.ts` caps them at `BOARD_FETCHES_PER_ACCOUNT` (20) per account per run, passed to each `collect-player.ts` as `BOARD_FETCH_BUDGET` (unset = no cap); past it, stored games are skipped and keep their turn for a later run.

## Automated Daily Collection

`scripts/collect-daily.sh` runs automatically via launchd (macOS). It runs `scripts/collect-parallel.ts <NUM_USERS>`, which builds the eligible-player queue from the `PlayerCollectionState` table (via `getCollectablePlayerIds()`: `reachEnd = false` OR `collectionDate` older than 1 month), optionally prepends any one-shot priority ids from `scripts/priority-players.txt`, then runs `collect-player.ts` for each player across N parallel workers (one per BGA account). Afterwards it runs `push-to-remote.ts` (new games), then `push-game-replay-setup.ts` (board setups added to games already on remote), and busts the production cache. Each run shifts the next scheduled time +10 min to avoid BGA rate limit collisions.

- **State file**: `~/.config/bgagaia/state.json` — contains `nextRunAt` and `lastRunDate`; edit `nextRunAt` to reset the schedule
- **Logs**: `logs/collect-YYYY-MM-DD.log`
- **Check interval**: every 15 min (catches up within 15 min after machine wake)
- **launchd plist**: `~/Library/LaunchAgents/com.bgagaiaparser.collect.plist`

```bash
# Enable
launchctl load ~/Library/LaunchAgents/com.bgagaiaparser.collect.plist

# Disable
launchctl unload ~/Library/LaunchAgents/com.bgagaiaparser.collect.plist
```

## Deployment

- **Local**: Docker PostgreSQL + `npm run dev`
- **Production**: Vercel (Next.js) + Neon PostgreSQL
  - `REMOTE_POSTGRES_URL` in `.env` points to Neon
  - Migrations: `POSTGRES_PRISMA_URL=<neon_url> POSTGRES_URL_NON_POOLING=<neon_url> npx prisma migrate deploy`
  - New games synced via `npx tsx scripts/push-to-remote.ts`
