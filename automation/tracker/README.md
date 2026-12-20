# EdgeLine Sports — Headless Daily Pick Tracker

Builds one steady, append-only forward track record across **NFL, NBA, NHL, and MLB** without depending on anyone's browser `localStorage`.

It loads the exact model, ESPN normalizer, data layer, nflverse NFL data, and grading math from `/workspace/sport-app-v10` inside a Node `vm` sandbox, without modifying the web app or its model math.

## Requirements

- Node.js 18+ (uses built-in `fetch`, `node:vm`, `node:fs`). No npm packages required.
- Free ESPN public site API (`site.api.espn.com`) with DraftKings lines (same endpoints the web app uses).

## Commands

Run from `/workspace/edgeline-tracker`:

```bash
# 1. Snapshot today's and tomorrow's upcoming games (pre-game only, never overwrites)
node tracker.mjs snapshot

# Optional: look ahead N local calendar days (default: 2 = today + tomorrow)
node tracker.mjs snapshot --days=3

# 2. Grade ungraded picks from real ESPN final scores (and capture DraftKings closing lines)
node tracker.mjs grade

# 3. Print overall + league / bet-type / star / value breakdowns and refresh exports
node tracker.mjs summary
```

## Data & Export Files

- `data/picks.json` — Master append-only store of every recorded pick (keyed by `LEAGUE|GAME_ID|MARKET`). Once a pick is recorded before game time, it is never overwritten.
- `data/backups/picks-YYYY-MM-DD.json` — Daily JSON backup written whenever `picks.json` is saved.
- `data/record.json` — Structured summary (overall + breakdowns by league, bet type, star tier, rating, and value tier) for both **Recommended picks (3★+ with positive value)** and **All model picks**, plus the full pick list.
- `data/record.js` — Browser-ready global script (`window.EDGELINE_LIVE_RECORD = {...};`) formatted so the web app's Proof page can later load it with a single `<script src="..."></script>` tag. Includes `proofPicksMap` in the exact `edgeline.picks.v1` schema.
- `data/picks.csv` — Flat CSV export of all recorded picks for spreadsheets or analysis.

## How Picks Are Graded

- **Win (`W`):** `+payout(odds)` units, rounded to 2 decimal places (e.g., `-110` = `+0.91u`, `+150` = `+1.50u`), matching `js/tracker.js`.
- **Loss (`L`):** `-1.00u`.
- **Push (`P`):** `0.00u`.
- **Void (`V`):** `0.00u` (canceled/postponed games or invalid spread lines).
- **Closing Line Value (CLV):** Captured from ESPN's post-game `pickcenter` DraftKings closing line when available.

## Notes on Differences vs Browser `js/tracker.js`

1. **Scope of recorded picks:** The browser tracker only stores `3★+` positive-EV ("Solid"/"Strong") picks. This headless tracker records **all three markets** (`spread`, `moneyline`, `total`) for every upcoming game in the snapshot window, and tags each pick with `recommended: true/false` (the `3★+` positive-EV rule) and `isBestPick: true/false`. That lets us evaluate every star tier and value tier while still tracking the exact Proof-page subset.
2. **Immutability:** The browser tracker updates a pre-game pick if the line moves before kickoff and deletes it if it drops below 3 stars. This headless tracker **never overwrites or deletes** a pick once recorded.
3. **Date window:** `snapshot` defaults to today and tomorrow in local time (`America/Los_Angeles`), rather than every game on ESPN's multi-day scoreboard.

## Lock Tier (R5) — added Dec 17, 2026

The Lock tier is a strict filter on top of the model's existing output. The model math is unchanged. A recorded pick is a **Lock** (`isLock: true`) only when ALL of these hold:

1. It is **recommended** (3+ stars with positive value at the price).
2. It is a **spread or moneyline** pick (totals are never Locks).
3. **modelEdge > 0**: our projected score agrees with the picked side.
4. The **picked team has at least 1 more day of rest** than its opponent.

**Rest days** are calendar days between a team's previous completed game this season and this game, taken from live ESPN team schedules (`site.api.espn.com/.../teams/{id}/schedule`). Game days use the same Eastern convention (UTC−5) as the Lock backtest in `/workspace/edgeline-locks`. If rest can't be determined (schedule unavailable, or no earlier game this season), `isLock` is `false` and `lockReason` says why.

**Fields added to each pick** (nothing else on a pick is changed):

- `isLock` — true/false
- `lockReason` — "Lock: …" or the list of conditions that failed
- `lockInputs` — `recommended`, `market`, `side`, `modelEdge`, `modelEdgeSrc`, `restHome`, `restAway`, `restPicked`, `restOpp`, `restAdv`, `prevGameHome`, `prevGameAway`, `restSrc`
- `lockFlaggedAt` — only on picks that were recorded before the Lock tier and flagged later by the backfill

**When it runs:** `snapshot` stores these fields on every new pick. It also backfills the Lock flag onto earlier picks that don't have one yet, but only for games that haven't started. Picks stay append-only: existing fields are never overwritten, and a Lock flag, once set, is never recomputed.

**Backfill note:** for the 75 picks recorded on Dec 17, 2026 before this change, `modelEdge` was rebuilt from the projection, line and side stored with each pick, using the same formula as `js/model.js` (`modelEdgeSrc: "rebuilt from stored projection, line and side"`). New picks use the model's own factor at snapshot time.

**Where Locks show up:**

- `summary` prints a **LOCKS** section: overall record, units, win % against the average break-even of the graded Locks' prices (and the standard 52.4% for −110), broken down by league and bet type, then the list of Lock picks.
- `record.json` and `record.js` have a `locks` object with the same breakdowns and pick list, and `notes.lockRule`.
- `picks.csv` has the columns `isLock`, `lock_reason`, `lock_model_edge`, `lock_rest_home`, `lock_rest_away`, `lock_flagged_at`.

**Evidence caveat:** in the past-games test, R5 went 125-109-7 (53.4%) on earlier seasons and 108-87-0 (55.4%) on later seasons, but it averaged only about 2–5 Locks per week, and the result is not yet statistically proven. Treat the live Lock record as a test, and don't put Locks behind a paywall until it has 100–150 graded Locks.


## Player-Level Depth Analysis (v10)

- Loads `js/player-depth.js` alongside `js/model.js` from `/workspace/sport-app-v10`.
- Evaluates real free player-level factors per game:
  - **NFL / NBA**: ESPN game summary injuries (Out, Doubtful, Questionable, IR) cross-referenced with team leaders.
  - **NHL**: ESPN starting/probable goalie matchups (Confirmed/Probable, SV%, GAA, record) + key skater injuries.
  - **MLB**: Free MLB Stats API (`probablePitcher`, `lineups`, season ERA/WHIP/OPS) + ESPN injuries (offseason handled cleanly).
- Stores `baseStars` and `playerDepth` (`direction`, `ratingDelta`, `baseStars`, `finalStars`, `summary`, `awayFactors`, `homeFactors`) on newly recorded picks without ever overwriting previously recorded picks.
- **Lock guard:** A pick with `playerDepth.direction === "minus"` is automatically blocked from qualifying as a Lock.
