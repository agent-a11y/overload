# Program format

Overload imports programs from a JSON file. Any tool can write this format. It is versioned, so files written today will keep working.

## Complete example

```json
{
  "format": "overload-program",
  "version": 1,
  "name": "Upper Lower",
  "weeks": [
    {
      "week": 1,
      "days": [
        {
          "label": "Day 1 - Upper (Strength)",
          "exercises": [
            { "name": "Barbell Bench Press", "sets": 4, "reps": "5-8", "rest": 150, "superset": "SS1" },
            { "name": "Barbell Row", "sets": 4, "reps": "5-8", "rest": 150, "superset": "SS1", "notes": "Pause at the chest" },
            { "name": "Machine Lateral Raise", "sets": 3, "reps": "12-15", "rest": 60, "dropSet": true },
            { "name": "Meadows Row", "sets": 3, "reps": 10, "rest": 90, "optional": true }
          ]
        },
        {
          "label": "Day 2 - Lower",
          "exercises": [
            { "name": "Barbell Back Squat", "sets": 4, "reps": "5-8", "rest": 180 },
            { "name": "Push-Up", "sets": 2, "reps": "AMRAP" }
          ]
        }
      ]
    },
    {
      "week": 2,
      "deload": true,
      "days": [
        {
          "label": "Day 1 - Upper (Strength)",
          "exercises": [{ "name": "Barbell Bench Press", "sets": 2, "reps": "5-8", "rest": 120 }]
        }
      ]
    }
  ],
  "exercises": [
    { "name": "Meadows Row", "muscle": "lats", "secondary": ["upper back", "biceps"], "equipment": "barbell", "increment": 5 }
  ]
}
```

## Program

| Field | Required | Meaning |
| --- | --- | --- |
| `format` | yes | Always `"overload-program"` |
| `version` | yes | Always `1` |
| `name` | yes | Shown in the app |
| `weeks` | yes | The weeks, each with its days |
| `repeat` | no | Use with exactly one week. A number repeats it for that many weeks; `true` repeats it until you stop. |
| `exercises` | no | Muscle and equipment for exercises the app may not know. Without this, the app asks once. |

## Week

| Field | Required | Meaning |
| --- | --- | --- |
| `week` | yes | Week number, starting at 1 |
| `deload` | no | `true` marks a deload week |
| `days` | yes | Each day has a `label` and a list of `exercises` in training order |

## Exercise in a day

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Matched to the library. Case, word order, plurals and DB/BB are ignored. |
| `sets` | yes | Working sets, 1 to 20 |
| `reps` | yes | A number, a range such as `"8-12"`, or `"AMRAP"` |
| `rest` | no | Seconds. Left out, the app uses its default rest. |
| `superset` | no | A tag such as `"SS1"`. Exercises on the same day with the same tag form one superset. |
| `dropSet` | no | `true` makes the last working set a drop set |
| `optional` | no | `true` means low-energy mode leaves it out |
| `notes` | no | Shown under the exercise |

## Exercise details

| Field | Required | Values |
| --- | --- | --- |
| `name` | yes | The same name used in the days |
| `muscle` | yes | chest, lats, upper back, traps, lower back, front delts, side delts, rear delts, biceps, triceps, forearms, abs, quads, hamstrings, glutes, adductors, calves |
| `equipment` | yes | barbell, dumbbell, machine, cable, bodyweight |
| `secondary` | no | A list of muscles. Each counts as half a set toward weekly volume. |
| `increment` | no | Weight step in the app's unit |

An exercise the app cannot read is listed in the import preview with the reason. The rest of the program still imports.
