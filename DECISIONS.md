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
- **An unknown name can be marked as another name for an exercise you have.** The app remembers the link.

## Program and weeks

- **The next workout is the first unfinished day of the current week,** in program order.
- **The week advances by itself when no day is left.** If you finish the last day while an earlier one is open, the finish screen asks.
- **A file with no week information repeats.** The preview asks for a number of weeks; 0 repeats until you stop.
- **Starting a program again** counts from that moment, so earlier workouts stay in history and do not tick off new days.

## Logger and rest

- **The dock at the bottom always shows the next set** with one big Log button, so most of a workout is one thumb in one place. The tick beside each set does the same.
- **A weight you change carries to the sets after it** that still had the old weight. Logged sets never change on their own.
- **A flagged exercise makes its last working set the drop set:** two drops, each 20% lighter, logged without rest. Any set can be turned into a drop set, or back.
- **Warm-up sets rest 60 seconds,** not the exercise's full rest. It is a setting.
- **No rest starts after the last set of the workout.**
- **The tone sounds only at the moment rest ends.** If rest ended while the app was away, the timer says how long ago.
- **Unlogged sets are left out when you finish,** and the day counts as done.
- **One workout can be open at a time.** Starting another returns you to the open one.
