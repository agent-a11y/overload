# Ranks

Every exercise except the box jump earns a rank, every muscle gets one from its lifts, and the overall rank averages the muscles. Ranks read the log. They never change the weights the app recommends.

## How a rank is worked out

| Step | Rule |
| --- | --- |
| A set with weight | Its estimated one-rep max, `weight x (1 + reps / 30)`. Reps 11 to 20 count half as much, and reps past 20 do not count. |
| Bodyweight | The value is adjusted for your bodyweight on that day, so a lighter lifter gets more credit for the same weight. |
| Rating | 0 to 3000, by straight lines between the exercise's five levels: Beginner 500, Novice 1000, Intermediate 1500, Advanced 2000, Elite 2500. |
| A lift | Its best set of the last 8 weeks. Only working sets of finished workouts count. |
| A muscle | The average of its two best lifts. An exercise ranks its main muscle. |
| Overall | The average of your muscles. It needs five of them. |
| Steps | Six tiers of 500 points, each with three steps: Iron III, Iron II, Iron I, Bronze III, and so on up to Diamond I. |

Some exercises are measured another way:

| Exercises | Measured by |
| --- | --- |
| Pull-ups and dips | You plus the weight you add |
| Assisted machines | You minus the help |
| Leg raises, push-ups and similar | Every rep, not adjusted for bodyweight. Weight you hold counts as a share of your own. |
| Farmer's carry | Weight per hand |

An exercise you made yourself borrows the closest one with the same main muscle and equipment, and the app says which. A few combinations, such as forearms with no equipment, have nothing close and are not ranked. A built-in exercise keeps its own numbers when you rename it. If you mark your own "Keep it steady", as you would a jump or a carry, it is not ranked.

## Where the numbers come from

**Bench press, squat and deadlift** come from competition results in the [OpenPowerlifting](https://www.openpowerlifting.org) data, which is in the public domain (download of 26 December 2026). The sample is lifters aged 18 to 44, without supportive gear, in drug-tested meets since 2012, with one best result each. Their lifts are adjusted to 170 lb for men and 145 lb for women with the exponent 0.67.

| Lift | Lifters | Lower tenth | Middle | Top tenth |
| --- | --- | --- | --- | --- |
| Squat, men | 157,453 | 306 | 400 | 493 |
| Bench press, men | 193,306 | 205 | 269 | 334 |
| Deadlift, men | 168,656 | 362 | 458 | 555 |
| Squat, women | 76,587 | 175 | 246 | 321 |
| Bench press, women | 85,788 | 96 | 134 | 183 |
| Deadlift, women | 81,874 | 218 | 291 | 372 |

These are people who compete, so they are stronger than most people in a gym. The lower tenth is therefore Intermediate (Gold), the middle is Advanced (Platinum) and the top tenth is Elite (Diamond). Novice is three quarters of Intermediate and Beginner is half. Those last two are our own choice.

**Every other exercise is an estimate.** Four separate AI estimates were made of what one lifter with a 205 lb bench press, a 306 lb squat and a 362 lb deadlift could do, without using any published standards, and the middle value was kept. They differed by about 14% on a typical exercise and by a third at most. They came from the same kind of model, so they can also be wrong together. In `src/data/standards.json` each is a share of the bench press, squat or deadlift.

Women's shares for pulling, arm, side-delt and rear-delt exercises are 1.2 times the men's, because the bench press understates how strong women are there next to men. That factor is an estimate too.

**Machines differ from gym to gym.** If one runs heavy or light, edit the exercise and change "Gold starts at". Its other ranks move with it.

Do not add numbers from strength-standards websites. Several of them, including the best known, need a licence even for free apps, and also for ratios worked out from their tables.

## Seasons

A season is one run through a program. Each workout notes which run it belongs to, and the rank before and after a season is worked out from the log. Running a program again, or switching to another, starts a new one. Fewer than three workouts is not a season.
