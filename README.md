# Overload

A workout tracker for one person and one iPhone. It imports your program, logs sets with one tap, runs the rest timer, and works out the weight and reps for your next session.

It installs from Safari as a Home Screen app and works with no signal. Everything stays on the phone. There is no account, no server and no tracking.

## Run it on your computer

You need Node 22 or later.

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests, including one for each progression rule |
| `npm run e2e` | Builds the app and drives it at iPhone size, including offline and install checks |
| `npm run build` | Writes the finished app to `dist/` |
| `npm run preview` | Serves `dist/` at `http://localhost:4173/overload/` |
| `npm run check` | Everything above that can fail |

The first time you run `npm run e2e`, install its browsers with `npx playwright install webkit chromium`.

## Put it on GitHub Pages

1. Create a repository on GitHub and push this folder to its `main` branch.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab. The "Test and deploy" run tests the app and publishes it.

Your app is then at `https://<your-username>.github.io/<repository>/`. Every push to `main` publishes a new version, and the app on your phone offers the update the next time you open it.

On a free GitHub account, Pages needs a public repository. The code holds no personal data: your workouts are only on your phone, and Git ignores anything you put in `import-samples/`.

Any other static host works too. Upload the contents of `dist/`. The app runs from a domain root or any subfolder, but it needs HTTPS.

## Install it on your iPhone

You need iOS 18.4 or later.

1. Open the address in **Safari**.
2. Tap the Share button, then **Add to Home Screen**, then **Add**.
3. Open Overload from the Home Screen once while you have a signal. After that it works offline.

Use the Home Screen app, not the Safari tab. iOS keeps their data apart, so workouts logged in one do not show in the other.

## Back up your data

Your data lives only on this phone. Deleting the app deletes it.

- **Settings > Back up now** saves everything except photos as one file. Pick **Save to Files** or send it to yourself. The home screen reminds you after 14 days.
- **Settings > Restore a backup** reads that file back. It replaces what is on the phone.
- **Progress > Progress photos** exports photos as a zip, and reads that zip back in.
- **Settings > Export every set as CSV** gives you the full log for a spreadsheet.

To move to a new phone, back up on the old one, install the app on the new one, and restore.

## Import a program

Go to **Program > Import a program** and pick a `.xlsx`, `.csv` or `.json` file. Nothing is saved until you have seen the preview.

Spreadsheets need these columns, in any order: Week, Day, Exercise, Sets, Reps, Rest (seconds), Superset, Notes. Use one tab per week, or one sheet with a Week column. `samples/` has one example of each type, and [docs/program-format.md](docs/program-format.md) describes the JSON format for other tools.

## Change how it works

- Progression thresholds: `src/engine/config.ts`
- The progression rules: `src/engine/progression.ts`, with a test for each in `tests/progression.test.ts`
- Built-in exercises: `src/db/library.ts`
- Strength standards for ranks: `src/data/standards.json`. Bench press, squat and deadlift have five one-rep-max weights in pounds for men and women. Other lifts are a share of one of those three. `docs/ranks.md` says where they come from.
- Why things are the way they are: [DECISIONS.md](DECISIONS.md)

To test your own program files, put them in `import-samples/` and run `npm test`.
