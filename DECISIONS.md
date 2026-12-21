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
