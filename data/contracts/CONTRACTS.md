# REAL App shared data contracts — v1 (corrected)

Canonical contract for the shared spine that the six machines (EdgeLine intelligence, Live Data, Context, Personalization, Media, Community) use to feed the REAL App composition layer. Based on the earlier NBA draft (`real-app-data-contracts.md`), corrected against the live EdgeLine code and data (commit 158b7e5 and later). Where the newer "main" draft (`sports-real-app-data-contracts.md`) differs, this document wins.

Machine-readable checks live in `data/contracts/schemas/`. `automation/tools/export-contracts.mjs` validates every contract file before writing it and keeps the previous file if validation fails.

## 1. Envelope

Every payload starts with:

| Field | Value |
| --- | --- |
| `version` | `"1"` (string, contract version). Not `"1.0"`. |
| `schemaVersion` | `1` (integer). |
| `sourceMachine` | lowercase machine name: `"edgeline"`, `"livedata"`, `"context"`, `"personalization"`, `"media"`, `"community"`. |
| `generatedAt` | ISO 8601 UTC time of the source data. |
| `sport` | `"NFL"`, `"NBA"`, `"NHL"`, `"MLB"`, or `"multi"` at file level. Each item carries its own `sport`. |

```json
{ "version": "1", "schemaVersion": 1, "sourceMachine": "edgeline", "generatedAt": "2026-12-28T05:25:40.398Z", "sport": "multi" }
```

## 2. Shared IDs

| ID | Format | Real example |
| --- | --- | --- |
| `gameId` | Bare ESPN event id, digits only. | `"401873155"` (NYG at DET) |
| `teamId` | `"<LEAGUE>:<ESPN numeric team id>"`. The league prefix is required because ESPN team ids repeat across leagues (`"1"` is ATL in the NFL and NBA, BOS in the NHL, BAL in MLB). | `"NFL:19"` = New York Giants, `"NFL:8"` = Detroit Lions |
| `playerId` | ESPN athlete id, digits only. Same value as EdgeLine's `pid`. | `"3059318"` = Joel Embiid |
| `userId` | Supabase auth user uuid (`auth.users.id`). | Not exported by EdgeLine; used by Personalization and Community. |

Not used: `"nfl-2026-00123"` game ids, bare abbreviations (`"NE"`) or `"p-12345"` player ids as ids. Abbreviations stay as display fields (`away: "NYG"`) next to the ids (`awayTeamId: "NFL:19"`). `data/contracts/ids.v1.json` maps league + abbreviation to team id for all 124 teams.

Ids are only filled when they map from real ESPN data. If a team cannot be mapped, its id field is left out.

## 3. Common enums and formats

**Status.** Shared enum: `scheduled`, `in_progress`, `final`, `postponed`.

| EdgeLine raw (`state`) | Shared `status` |
| --- | --- |
| `pre` | `scheduled` |
| `in` | `in_progress` |
| `post` | `final` |

Exports carry both `status` (shared) and `statusRaw` (EdgeLine's `pre`/`in`/`post`). A game no longer in the current snapshot gets `status: "final"` with `statusSource: "graded"` only when every saved, not-pulled pick on it is graded W, L or P. Otherwise `status` is left out. `postponed` is reserved; EdgeLine does not currently emit it.

**Game markets.** `marketType`: `spread`, `moneyline`, `total` (same as EdgeLine's `market`).

**Prop markets.** `marketType` maps EdgeLine's prop `key`:

| EdgeLine `key` | `marketType` |
| --- | --- |
| `pts` | `points` |
| `reb` | `rebounds` |
| `ast` | `assists` |
| `pra` | `points_rebounds_assists` |
| `threes` | `threes_made` |
| `passYds` | `passing_yards` |
| `passTD` | `passing_touchdowns` |
| `carries` | `rush_attempts` |
| `rushYds` | `rushing_yards` |
| `recYds` | `receiving_yards` |
| `rec` | `receptions` |
| `sog` | `shots_on_goal` |
| `g` | `goals` |

**Confidence and probability.** Two different numbers, never mixed:
- `confidence`: EdgeLine's confidence, an integer from 50 to 100 (`conf` in EdgeLine data; `js/model.js` computes 50 + 50 × strength). Star ratings are derived from it. Example: `confidence: 54`.
- `probability`: the model's probability that the pick wins, 0 to 1 (`prob` in EdgeLine data). Example: `probability: 0.512`.

The draft's 0–1 "confidence" corresponds to `probability`, not `confidence`. Player prop picks store `prob` but no `conf`, so they carry `probability` only.

**Timestamps.** ISO 8601. EdgeLine game dates are stored as `"2026-12-29T01:15Z"` (no seconds); contracts add `startTime: "2026-12-29T01:15:00Z"`, the same instant with seconds. Existing `date` fields are unchanged. Saved and generated times are already full ISO, e.g. `"2026-12-28T05:12:55.585Z"`.

**Scores.** Points as numbers. Projected scores may have decimals (model output), e.g. `{"home": 27.22, "away": 21.79}`.

## 4. Core schemas (from real EdgeLine fields)

**Game** — `data/contracts/edgeline-games.v1.json`, one item per game:
`sport`, `gameId`, `date`, `startTime`, `away`, `home`, `awayTeamId`, `homeTeamId`, `status`, `statusRaw`, `statusText`, `predictedScore` {home, away, margin, total} (from the saved picks' real `proj`), `finalScore` {home, away} (when graded), `picks[]`, `pulledPicks[]`, `props[]`, `pulledProps[]`.
Live Data's Game adds `currentScore`, `period`, `clock` and current `odds`.

**Team** — `data/contracts/ids.v1.json`: `teamId`, `espnId`, `name`, keyed by league and abbreviation. The snapshot also has `short`, `logo`, `conference`, `standing`.

**Player** — referenced by `playerId`. Prop items carry `playerId`, `player` (name), `pos`, `team`, `teamId`, `opp`, `oppTeamId`.

**User** — `userId` (Supabase auth uuid). Favorites live in Supabase `public.favorites` (`user_id`, `league`, `team` = abbreviation). Followed teams are stored in the browser (`edgeline.follow.v1`) as `league|espnTeamId`. Personalization should key favorite teams by `teamId`.

**Pick** — `data/contracts/edgeline-picks.v1.json`: all saved EdgeLine fields (`id` e.g. `"NFL|401873155|moneyline"`, `market`, `side`, `line`, `odds`, `stars`, `recommended`, `isLock`, `result`, ...) plus `sport`, `gameId`, `awayTeamId`, `homeTeamId`, `marketType`, `confidence`, `probability`, `startTime`. Pulled picks are listed separately in `pulledPicks` and are not graded.

**Prop pick** — `data/contracts/edgeline-props.v1.json`: saved prop fields (`id` e.g. `"NBA|401910205|3059318|pra"`, `key`, `stat`, `side`, `line`, `odds`, `stars`, `proj`, ...) plus `sport`, `gameId`, `playerId`, team ids, `marketType`, `probability`, `startTime`.

## 5. Ownership

| Data | Owner |
| --- | --- |
| Predicted scores, picks, stars, props projections, track record, reasons | EdgeLine |
| Current scores, game status, clock, play-by-play, current odds and line movement | Live Data |
| Weather, venue, injuries context, matchup history, news summaries | Context |
| User preferences, feeds, watchlists, notifications | Personalization |
| Highlights, images, articles | Media |
| Posts, polls, sentiment | Community |

Today EdgeLine itself fetches scores, odds, weather and injuries from ESPN's public API; the table says who owns them once the machines are separate.

## 6. Personalization rule

Personalization may re-rank, filter, or highlight EdgeLine output for a user. It never changes EdgeLine's numbers (probabilities, projected scores, stars, lines). The earlier draft's sample that changed `homeWinProbability` from 0.68 to 0.75 is not allowed; a personalized item should reference the EdgeLine pick and add relevance, not a new probability.

## 7. Files

| File | Contents |
| --- | --- |
| `ids.v1.json` | League + abbreviation to team id. |
| `edgeline-picks.v1.json` | Game picks and pulled picks. |
| `edgeline-props.v1.json` | Recommended prop picks and pulled props. |
| `edgeline-games.v1.json` | One item per game with picks and props rolled up. |
| `schemas/` | JSON Schemas for the envelope and each file. |

Contract files are minified JSON. Transport (REST/GraphQL, WebSockets) and a schema registry are future decisions; GitHub Pages is static and serves these files as plain JSON.
