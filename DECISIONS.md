# Decisions

Choices the spec left open, and the reason for each. The spec is in `docs/spec.md`.

## Stack

- **Spreadsheets:** `read-excel-file` for .xlsx and `papaparse` for .csv. Both are actively maintained. The better-known `xlsx` package is no longer updated on npm.
- **Charts:** uPlot, because it is small and fast. The weekly volume bars are plain HTML.
- **Routing:** hash routes and a relative base path. The same build works at a domain root or in a GitHub Pages subfolder, with no rewrite rules.
- **Font:** Archivo is bundled with the app, so nothing loads from a font server.

## Data

- **Weights are stored in pounds.** Kilograms are converted for display, so switching units never changes history. Bar, plates and weight steps switch to that unit's standard values.
- **Set rows are saved before they are logged.** A row has no timestamp until you log it. That is what lets an unfinished workout survive closing the app.
- **Exercise names match exactly after clean-up.** Case, word order, plurals and abbreviations such as DB or RDL are ignored. A near miss is treated as a new exercise and the app asks about it. It never guesses.

## Import

- **Reps stored as dates are repaired.** Excel turns a typed `8-12` into August 12. The importer reads it back as 8-12 and says so in the preview.
- **DELOAD is matched as a whole word in any case,** in the Notes column, the tab name or the Week cell. The preview shows which weeks were found and one tap changes them.
- **Drop sets and optional exercises come from the Notes,** because the spreadsheet has no column for them: "drop set" and "optional".
- **A blank Day or Week cell uses the value above it,** which is how merged cells arrive.
- **A rest range such as 60-90 uses the longer number.** A rest that cannot be read uses the default. Neither drops the row.
- **Time-based sets such as "30 sec" are refused** with a reason. The app tracks reps.
- **File pickers show every file.** iPhones grey out good files when a filter lists a type they do not know. The app checks the contents after you pick and says what is wrong.
- **An exercise can have its own bar.** An EZ bar starts at 25 lb and everything else uses the bar in Settings. Trap bars differ too much from gym to gym to guess, so set yours under Edit.
- **Wrong details in saved data are corrected once,** in `src/db/repair.ts`, on phones and in restored backups. It only touches what still holds the old wrong value.
- **Landmine lifts such as Meadows Row and T-Bar Row count as machine lifts.** The bar is loaded at one end, so an empty-bar weight and plates per side would be wrong. Log the plates you add.
- **An unknown name can be marked as another name for an exercise you have.** The app remembers the link.

## Program and weeks

- **The next workout is the first unfinished day of the current week,** in program order.
- **The week advances by itself when no day is left.** If you finish the last day while an earlier one is open, the finish screen asks.
- **A file with no week information repeats.** The preview asks for a number of weeks; 0 repeats until you stop.
- **Starting a program again** counts from that moment, so earlier workouts stay in history and do not tick off new days.

## Editing a program

The rules are in `src/engine/editDay.ts` and `src/db/editProgram.ts`.

- **A change goes to this week and every later one,** or to this week only. The Save button says which.
- **Only what you changed is changed in later weeks.** A week that differs keeps its other numbers. Reps travel as a whole range.
- **Sets, drop sets and notes do not travel between a deload week and a normal one,** in either direction. An exercise you add joins a deload week one set lighter. Editing a deload week starts on "only this week".
- **Days are matched by name,** so two days of one week cannot share one. A week without that day is left alone.
- **Finished and open workouts never change.** Each keeps its own copy of the plan it started with.
- **A new program is not in use until you say so,** and not while a day is empty.
- **A new day is written when you save it,** not before.
- **Unsaved changes to a day stay on the phone** until you save or discard them. They are dropped when the plan underneath has changed.
- **A repeating program has one week,** so a change there counts every week.
- **Shortening a program only removes weeks.** Longer copies the last normal week.

## Logger and rest

- **The dock at the bottom always shows the next set** with one big Log button, so most of a workout is one thumb in one place. The tick beside each set does the same.
- **A second tap within half a second is ignored** when it would log another set, take one back or finish the workout.
- **A weight you change carries to the sets after it** that still had the old weight. Logged sets never change on their own.
- **A flagged exercise makes its last working set the drop set:** two drops, each 20% lighter, logged without rest. Any set can be turned into a drop set, or back.
- **During a workout only the exercise list scrolls,** not the page. iPhones can lose track of pinned parts while a page scrolls, and once drew the rest timer in the middle of the screen. Other screens scroll the page, because iOS 26 can blur the top of an app that never does.
- **Pinching does not zoom.** It is another way to knock pinned parts out of place.
- **Warm-up sets rest 60 seconds,** not the exercise's full rest. It is a setting.
- **No rest starts after the last set of the workout.**
- **The tone sounds only at the moment rest ends.** If rest ended while the app was away, the timer says how long ago.
- **Unlogged sets are left out when you finish,** and the day counts as done.
- **One workout can be open at a time.** Starting another returns you to the open one.

## Progression

The rules are in `src/engine/progression.ts`, every threshold is in `src/engine/config.ts`, and each rule has tests in `tests/progression.test.ts`. Where the spec left room:

- **Heavy and light days of the same lift are tracked apart.** If bench is 6-8 on Monday and 8-12 on Thursday, each follows the last session in its own rep range. Without this, a heavy day would look like a missed light day and pull the weight down.
- **When a program changes a rep range,** the app starts from the closest range you have trained: 4-6 starts from your 6-8 day, not your 8-12 day. The old weight carries over if those reps fit the new range. If they were too few, the app shows the old numbers and asks you to pick a weight.
- **A session's weight** is the one used for most sets. In a tie, the heavier one counts.
- **Two misses in a row means at the same weight or heavier.** After a cut, the count starts again, so one bad day at the new weight does not cut it twice.
- **Stalled means three normal sessions in a row at the same weight** where neither total reps nor estimated 1RM beat an earlier one. A lift that just went up or down is not stalled.
- **A cut always removes at least one step.** 10% of a 20 lb dumbbell rounds back to 20, so it goes to 15.
- **A kept weight that is off your steps rounds down,** so the weight never goes up without being earned.
- **A session cut short cannot top the range.** Two of three planned sets at 12 reps is "in the range".
- **Low-energy days use the same weight, never more.** If a cut was due, the lower weight is used.
- **AMRAP sets keep their weight in deload weeks,** because the spec says it never changes on its own. The target is last time's reps, not one more.
- **After a stall the count starts again.** With no weight to take off, at bodyweight or on the lightest dumbbell, a lift goes back to the rep minimum once and then builds up.
- **Jumps and carries are held steady.** They repeat last time's weight and the program's reps, and get no warm-ups. Any exercise can be set this way under Edit.
- **A weight below the empty bar is kept.** It means you used a lighter bar, so a miss, a deload or a light day never raises it.
- **At bodyweight,** once every set passes the rep maximum the app offers a button to add one step. It never adds load by itself.
- **Drop sets do not count** toward progression, records or weekly volume. Only working sets do.

## Backup

- **A cancelled share sheet is not a backup.** The date only moves when the file was shared or saved.
- **With no backup yet, the 14 days count from your first workout.**
- **A backup with missing or wrong fields is refused before anything is replaced,** and the message says which row. The rules are in `src/db/check.ts`, one per saved field. The test setup backs up and re-reads whatever each database test leaves behind, so a rule cannot turn away the app's own data.
- **Links to rows that are gone are not a reason to refuse.** The screens cope with them, and a backup may be the only copy.
- **A backup made from data that is already damaged says so** and does not count as a backup.
- **Restoring replaces everything except photos,** in one step. If any part fails, nothing changes.
- **CSV weights use the unit on screen,** and the column heading names it.

## Low energy, swaps, plates and warm-ups

- **Low energy never adds sets.** The minimum of 2 does not turn a one-set exercise into two.
- **A swap is only offered before the first set of that exercise is logged.** After that, skip the rest and add the other exercise.
- **Plates load biggest first,** the way you would at the rack, as long as the rest can still make the weight.
- **Warm-ups wait for a weight.** When you pick a weight for the first time, the sheet offers "Warm up first". They follow the first working weight until you log one of them.
- **Warm-up steps that repeat or reach the working weight are left out,** so a 65 lb lift does not get four warm-ups.
- **Skipping warm-ups is fine.** Once a working set is logged, the app stops asking for them.

## Stats, records and photos

- **Weekly sets run Monday to Sunday** by the calendar, not by program week.
- **The first session of an exercise is the baseline,** so it does not set a dozen records.
- **A rep record has to mean something.** 110 x 8 is not flagged when you have already done 185 x 10. The full table of best reps at every weight is on the exercise page.
- **The estimated 1RM chart leaves out deload and low-energy sessions.** They are light on purpose and would draw a cliff every time.
- **Exercises with no weight to estimate from** chart the best set's reps instead.
- **Weekly rate of change** is this week's 7-day average minus last week's.
- **Photos are shrunk to 1600 px and redrawn,** which also removes the location the camera stored. A zip of photos can be read back in.
- **Finished workouts can be corrected.** The spec did not ask for it, but one typo would steer the next recommendation.

## Offline and updates

- **Updates wait for you.** A new version downloads in the background and a prompt offers it. It never shows during a workout.
- **The app checks for a new version when you open it.** That is the only network request it makes once installed.
- **The install check runs Chrome's own installability test** in `e2e/pwa.spec.ts`. Lighthouse dropped its PWA checks.
- **`npm audit` reports moderate issues in the build tool** (`workbox-build` and its file matcher). They run only while building, and none of that code is in the app.

## Crashes

- **A screen that cannot be drawn shows a crash screen, and the tabs keep working.** Before, one error left the whole app blank.
- **It can end a workout,** because a workout that cannot be shown would otherwise block every new one. With nothing logged the workout is removed, so the day stays open.
- **Restarting from it moves to the newest version that has been downloaded.** That may be the version with the fix.

## Ranks

Ranks read the log and never feed back into the progression engine. How they work and where the numbers come from is in `docs/ranks.md`. The maths is in `src/engine/ranks.ts`, and finding an exercise's numbers is in `src/engine/standards.ts`.

- **The app asks which standards to use** the first time you open Ranks. It does not assume.
- **Bodyweight comes from the day of the set.** With no weigh-in in the 7 days before it, the last earlier one is used, then the first later one. With none at all, the app asks.
- **Peaks are replayed from the log each time,** then stored. Deleting a mistyped set also removes the peak it caused, and moving a Gold mark updates old peaks too.
- **A muscle uses two lifts,** so one machine that runs light cannot decide it. With only one lift so far, that one stands alone.
- **An exercise ranks its main muscle only.** A squat ranks quads, not glutes.
- **The first rank of a muscle or of everything together is news,** and so is each step up. The first rank of a single lift is not, and neither is coming back after a long break.
- **The line during a workout** names the highest step your planned set reaches, or the next one when it is at most three reps past the plan. It stays away on deload and low-energy days, which are light on purpose.
- **It stays inside the rep range,** because a set below it counts as a miss for the plan.
- **When more reps will not do it, it offers one weight step up,** if that is no harder than three extra reps would be. Reps past 10 prove less, so a little more weight is often the easier way. It stays away after a missed or stalled session, once a set today fell short, and for exercises held steady.
- **"Try it" changes that one set.** Changing a weight by hand also moves the sets after it, and a few heavy sets short of the range would hold the plan back next time.
- **Ranks update when a workout is finished,** not after every set. With years of sets, that would slow down logging.
- **Seasons are worked out from the log,** not saved. Every season is measured the same way, and correcting an old workout corrects its season.
- **"More for Gold I" is one-rep max** at your current bodyweight, not weight on the bar for your usual reps.
- **The share card shows ranks and ratings only,** never your bodyweight.
