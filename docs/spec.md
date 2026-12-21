# Workout app: Claude Code build prompt


This is a complete build prompt for Claude Code, to be run in an empty project folder.

## What to build

Build a personal workout tracker as a progressive web app (PWA) for one user on one iPhone, installed from Safari with Add to Home Screen. Working name: Overload. It replaces Boostcamp and the Gymshark app for me. I import my program, log sets and reps, rest on a timer, and the app recommends the weight and reps for my next session.

Hard constraints:

- Runs as a Home Screen web app on iOS 18.4 or later. Design for an iPhone screen first: one-handed, dark theme, large tap targets.
- Works fully offline after the first load. Gyms have bad signal.
- All data stays on the phone in IndexedDB. No backend, no accounts, no analytics, no network calls once the app is cached.
- Single user. Units are pounds, with a setting for kilograms.
- Static files only, so it can sit on any free static host.

Out of scope: accounts, cloud sync, a social feed, push notifications, Apple Health, Apple Watch, and any AI or LLM calls. The recommendation logic is plain deterministic code.

## Stack and hosting

Use this stack unless there is a clear reason to swap a piece. Record any swap in DECISIONS.md.

- Vite, React and TypeScript
- IndexedDB through Dexie
- vite-plugin-pwa (Workbox) for the service worker and manifest
- A small chart library such as uPlot or Chart.js
- A maintained parser for .xlsx and .csv files
- Vitest for unit tests and Playwright for one smoke test at iPhone size

PWA requirements:

- A web app manifest with name, `display: standalone`, a dark theme colour and a generated placeholder icon set, including an apple-touch-icon.
- Respect the iPhone safe areas with `env(safe-area-inset-*)`.
- Precache the whole app so it opens with no connection. Show an “update available” prompt when a new version is deployed.
- Call `navigator.storage.persist()` on first run.
- Include a GitHub Actions workflow that builds and deploys to GitHub Pages. Handle the base path so the app works from a subpath. The repository holds no personal data.

## Data model

These are the records the app stores. Add fields where the features below need them.

| Record | Key fields |
| --- | --- |
| Exercise | Name, primary muscle, secondary muscles, equipment type (barbell, dumbbell, machine, cable, bodyweight), weight increment, machine notes |
| Program | Name, number of weeks, start date, deload weeks |
| Program day | Program, week, day label, order |
| Planned exercise | Day, exercise, sets, rep range (minimum and maximum), rest seconds, superset tag, drop-set flag, optional flag, notes |
| Session | Date, program day, start and end time, low-energy flag, deload flag |
| Set log | Session, exercise, set number, set type (warm-up, working, drop), weight, reps, reps in reserve, timestamp |
| Bodyweight entry | Date, weight |
| Photo | Date, image, pose label |
| Settings | Units, bar weight, available plates, default rest, default increments, volume targets, last backup date |

Ship a built-in library of about 150 common gym exercises with muscle tags and equipment types. When an import contains an unknown exercise name, create it and ask once for its muscle and equipment.

## Import and export

Import is the main way a program gets into the app, so it has to accept my existing files without edits.

Spreadsheet import (.xlsx or .csv):

- Columns, matched without regard to case: Week, Day, Exercise, Sets, Reps, Rest (seconds), Superset, Notes.
- An .xlsx can hold one tab per week (my files have 16 tabs) or one sheet with a Week column. Support both. With no week information, treat the file as one repeating week.
- Reps can be a single number, a range such as 8-12 (hyphen or en dash), or AMRAP.
- Day labels look like “Day 1 - Chest & Back (Strength)”.
- Superset holds a tag such as SS1. Rows on the same day with the same tag form one superset block.
- A week whose Notes contain the word DELOAD is a deload week.

JSON import:

- Define a program JSON format and document it in `docs/program-format.md` with one complete example. Other tools will write this format, so keep it simple and stable.

For every import, show a preview before saving: days, exercises, sets, and any rows that failed to parse, with the reason.

Export and backup:

- Export a program as a JSON file through the share sheet.
- One tap exports everything except photos as a single JSON backup file. Restore reads it back. Photos export separately as a zip.
- Export the full set log as CSV, one row per set: date, program, day, exercise, set number, set type, weight, reps, reps in reserve, estimated 1RM.
- Show a reminder on the home screen when the last backup is more than 14 days old.

## Logger and rest timer

Logging a set as planned takes one tap, and the rest timer starts by itself.

Logger:

- Home shows today’s planned day with a Start button. The workout screen lists exercises in order, with each superset grouped in a bracket.
- Each set row is pre-filled with the recommended weight and reps (see Progression engine) and shows last session’s numbers beside it. One tap logs the set as planned. Steppers and a number pad change weight and reps.
- After the last working set of each exercise, ask for reps in reserve with five buttons: 0, 1, 2, 3, 4+. The question can be skipped.
- A set flagged as a drop set expands into chained sub-sets logged without rest between them.
- During a workout I can add or remove a set, add an exercise, reorder and skip.
- Each exercise has a note field for machine settings such as seat height and pin position. It shows under the exercise name and is saved to the exercise.
- Tapping an exercise name opens its last five sessions and its estimated 1RM chart.
- An unfinished workout survives closing the app and resumes where it stopped.
- The finish screen shows duration, sets completed and any records set.

Rest timer:

- It starts when a set is logged, using that exercise’s rest time from the program. The default is 90 seconds.
- In a superset, rest starts only after the last exercise of the block.
- A large countdown stays pinned to the bottom of the workout screen, with -15 s, +15 s and Skip.
- Compute time left from a stored end timestamp, never by counting ticks. iOS suspends a web app’s JavaScript within seconds of the phone locking or the app leaving the foreground. Recompute on `visibilitychange`. If rest ended while the app was away, show how long ago.
- Hold a screen wake lock for the whole workout and re-acquire it on `visibilitychange`.
- At zero, play a short tone and flash the timer. Unlock audio on the Start workout tap, because iOS needs a user gesture first.
- Do not depend on the Vibration API or on notifications. Neither is available to this app.
- A session clock shows total workout time.

## Progression engine

The engine recommends a weight and a rep target for every working set of the next session. Write it as pure, deterministic TypeScript with a unit test for each rule. Every recommendation shows a one-line reason, and I can override any number.

The method is double progression inside each exercise’s rep range, adjusted by reps in reserve (RIR). My manual habit is 8 reps, then 10, then 12, then add 5 lb and return to 8.

Terms:

- A normal session is one that is neither low-energy nor a deload.
- One increment is the exercise’s weight increment.
- The ceiling is the rep maximum. When one increment is more than 10% of the current weight, the ceiling is the rep maximum plus 3, so small lifts earn the jump with extra reps.

Rules, checked in this order for each exercise:

1. No history. Recommend no weight. Ask me to pick one I can lift for the rep minimum with about 2 reps in reserve.
2. Deload week. Use the sets written in the program. Recommend 60% of the last normal session’s weight at the rep minimum.
3. Missed the range. If any working set in the last normal session fell below the rep minimum, keep the weight and repeat the targets. After two normal sessions in a row like that, reduce the weight by 10%.
4. Topped the range. If every working set reached the ceiling, add one increment and reset the targets to the rep minimum. Add two increments when last-set RIR was 3 or more.
5. Stalled. If neither total reps at the same weight nor estimated 1RM improved across three normal sessions in a row, flag the exercise as stalled. Recommend a 10% reduction and a rebuild.
6. In the range. Otherwise keep the weight. Each set’s target is its reps from last time plus 1, capped at the ceiling. Use plus 2 when last-set RIR was 3 or more.

Details:

- Round every recommended weight to the exercise’s increment. For barbell exercises it must also be loadable with the available plates.
- Default increments, editable per exercise: barbell 5 lb, dumbbell 5 lb per hand, machine and cable 5 lb.
- Bodyweight exercises log added load, 0 by default. While it is 0 they progress by reps, and the app suggests adding load once every set passes the rep maximum.
- AMRAP sets have no range. The target is last time’s reps plus 1, and the weight never changes automatically.
- Estimated 1RM uses the Epley formula, weight x (1 + reps / 30), on the best working set of each session. Prefer sets of 12 reps or fewer and mark values from higher-rep sets as rough. Use it for charts, records and stall detection, never to set targets.
- Keep every threshold (10%, RIR 3, plus 3 reps, three sessions, 60%) in one config object so I can tune it.

## Other features

Build all of these after the core in the previous three sections works.

| Feature | What it does |
| --- | --- |
| Low-energy mode | A toggle on the day’s start screen. It halves working sets (round up, minimum 2), drops exercises marked optional, keeps the weights and targets the rep minimum. The session is flagged and excluded from progression and stall logic. |
| Swap for today | Replace an exercise for this session only with another one for the same primary muscle. Each exercise keeps its own history and recommendations. The program is unchanged. |
| Plate calculator | For barbell exercises, show the plates per side for the set weight. Defaults: 45 lb bar; 45, 35, 25, 10, 5 and 2.5 lb plates. Both are editable in settings. |
| Warm-up sets | For the first exercise of the day and any exercise with a rep maximum of 6 or less, generate warm-ups from the first working weight: empty bar x 10 for barbell lifts, then 50% x 5, 70% x 3, 85% x 1. Round to loadable weights. Warm-ups never count toward volume, records or progression. |
| Weekly volume | Working sets per muscle group for the current week, shown as bars against a target band. A primary muscle counts 1 set and a secondary muscle 0.5. The default band is 10 to 20 sets, editable per muscle. |
| Records | Track the heaviest weight, the most reps at each weight and the best estimated 1RM for every exercise. Flag a record live in the logger and list all of them in a feed. |
| Block view | Every week of the program with days done and remaining, deload weeks marked, the current week and a progress bar. The week advances when its last day is finished, or by hand. |
| Bodyweight | Quick entry, a chart with a 7-day average, and the weekly rate of change. |
| Progress photos | Take or pick a photo, tag a pose, store it on the phone, and compare two dates side by side. |

## Build order and definition of done

Work through these phases in order without stopping to ask for approval. Make reasonable decisions and record them in DECISIONS.md. Commit after each phase with its tests passing.

1. App shell, PWA setup, data layer, settings and the exercise library.
2. Spreadsheet and JSON import with preview, plus the program and block views.
3. Workout logger, supersets, drop sets, rest timer, wake lock and resuming an unfinished workout.
4. Progression engine with unit tests, wired into the logger.
5. Backup, restore, CSV export and the backup reminder.
6. Low-energy mode, swaps, plate calculator and warm-up sets.
7. Weekly volume, records, charts, bodyweight and photos.
8. A polish pass at iPhone size, then the README.

The build is done when:

- `npm test` passes, with a test for each progression rule and for both spreadsheet layouts.
- A Playwright smoke test at 390 x 844 imports the sample program, starts a workout, logs a superset, sees the timer start and finishes the session.
- The built app opens offline and passes a PWA installability check.
- `samples/` holds one sample program in each format: .xlsx with week tabs, single-sheet .csv and JSON.
- Any files I put in `import-samples/` are used as extra import test cases.
- The README covers running locally, deploying to GitHub Pages, installing on an iPhone with Add to Home Screen, and backing up data.

Finish with a short summary of what was built, what was simplified or skipped, and what I should test on the real phone. The timer tone and the wake lock need a real-device check.

## Addendum: Ranks (phase 9, after the polish pass)

Do not change the progression engine. Rate my strength on each lift against published strength standards, adjusted for bodyweight, and show it as a game-style rank.

Rating per lift:

- Take my best estimated 1RM for the lift from the last 8 weeks, using working sets of 10 reps or fewer.
- Adjust for bodyweight: adjusted = e1RM x (referenceBodyweight / myBodyweight) ^ bodyweightExponent
- myBodyweight = 7-day average from the bodyweight log on the day of the set. If none is logged, ask for it.
- bodyweightExponent defaults to 0.67 and is a setting. 0 ignores bodyweight, 1 is pure pound-for-pound.
- referenceBodyweight defaults to 170 lb for men and 145 lb for women. Add a sex setting.
- Convert adjusted to a rating by straight-line interpolation between the lift's five standards: Beginner 500, Novice 1000, Intermediate 1500, Advanced 2000, Elite 2500. Below Beginner, scale from 0. Above Elite, continue at the Advanced-to-Elite slope and cap at 3000.
- Tiers: Iron under 500, Bronze 500+, Silver 1000+, Gold 1500+, Platinum 2000+, Diamond 2500+.
- Store the current rating and the all-time peak. The current rating can go down.
- For pull-ups and dips, rate bodyweight plus added load.

Overall rank:

- Average of my best-rated lift in each of five groups: horizontal press, overhead press, squat, hinge, pull. Needs at least three groups.

Standards:

- Keep them in src/data/standards.json so I can edit them and add lifts.
- Map exercise-name variants to one entry. An exercise with no entry is unranked and shows records only.
- Starting values, men, 1RM in lb (Beginner, Novice, Intermediate, Advanced, Elite):

| Lift | B | N | I | A | E |
| --- | --- | --- | --- | --- | --- |
| Bench press | 107 | 154 | 212 | 280 | 353 |
| Incline bench press | 96 | 138 | 190 | 251 | 317 |
| Overhead press | 65 | 97 | 137 | 185 | 236 |
| Squat | 141 | 206 | 287 | 381 | 483 |
| Front squat | 120 | 170 | 232 | 303 | 379 |
| Deadlift | 176 | 249 | 340 | 445 | 558 |
| Romanian deadlift | 121 | 185 | 266 | 361 | 466 |
| Hip thrust | 84 | 167 | 284 | 432 | 603 |
| Bent-over row | 89 | 133 | 188 | 253 | 323 |
| Pull-up (bodyweight + added load) | 164 | 199 | 239 | 284 | 332 |
| Dumbbell bench press (per dumbbell) | 37 | 58 | 85 | 117 | 153 |
| JM press | 53 | 92 | 146 | 212 | 286 |

- Starting values, women:

| Lift | B | N | I | A | E |
| --- | --- | --- | --- | --- | --- |
| Bench press | 43 | 72 | 112 | 159 | 213 |
| Squat | 65 | 107 | 161 | 227 | 300 |
| Deadlift | 91 | 139 | 200 | 273 | 352 |
| Overhead press | 29 | 47 | 72 | 102 | 135 |
| Bent-over row | 34 | 58 | 91 | 130 | 175 |
| Hip thrust | 66 | 124 | 205 | 306 | 421 |

Screens:

- Ranks screen: overall badge and rating, then a card per ranked lift with tier, rating, peak, and the pounds needed for the next tier at my bodyweight.
- Rank-up moment on the finish screen when a lift or the overall rank crosses a tier.
- Share card: render my ranks as an image and send it through the share sheet.
- Credit line on the Ranks screen: standards adapted from Strength Level community data.

Tests:

- A 225 lb bench e1RM rates about 1664 at 160 lb bodyweight and about 1412 at 200 lb.
- With the exponent at 0, both rate the same.
