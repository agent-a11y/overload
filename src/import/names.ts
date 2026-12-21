import type { Equipment, Exercise, Muscle } from '../db/types';

const ABBREVIATIONS: Record<string, string> = {
  db: 'dumbbell', dbs: 'dumbbell', dumbell: 'dumbbell', dumbells: 'dumbbell',
  bb: 'barbell', kb: 'kettlebell', bw: 'bodyweight', cg: 'close grip',
  ohp: 'overhead press', rdl: 'romanian deadlift', rdls: 'romanian deadlift',
  sldl: 'stiff leg deadlift', ghr: 'glute ham raise', bss: 'bulgarian split squat',
  ext: 'extension', tri: 'tricep', bi: 'bicep', legged: 'leg', assist: 'assisted',
};

/** Words written both joined and split. */
const JOINED = [
  ['pull', 'up'], ['push', 'up'], ['chin', 'up'], ['sit', 'up'], ['step', 'up'],
  ['pull', 'down'], ['push', 'down'], ['pull', 'over'], ['press', 'down'], ['t', 'bar'],
  ['kick', 'back'], ['face', 'pull'], ['skull', 'crusher'], ['pec', 'deck'],
] as const;

const FILLER = new Set(['the', 'with', 'on', 'a', 'an', 'and', 'using', 'of']);

function singular(word: string): string {
  if (/^(flyes|flies|flys|flye)$/.test(word)) return 'fly';
  if (word === 'calves') return 'calf';
  if (word.length > 4 && /(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 2 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/**
 * One key per exercise name. Case, punctuation, word order, plurals and common
 * abbreviations are ignored. Matching is exact on this key: a near miss counts
 * as an unknown exercise, never as a guess.
 */
export function nameKey(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[̀-ͯ'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    // The two directions are different exercises, so keep them as one word each.
    .replace(/\b(low|high) to (low|high)\b/g, '$1to$2')
    .trim();
  const words = cleaned
    .split(' ')
    .flatMap((w) => (ABBREVIATIONS[w] ?? w).split(' '))
    .map(singular)
    .filter((w) => w && !FILLER.has(w));
  for (const [a, b] of JOINED) {
    const i = words.findIndex((w, n) => w === a && words[n + 1] === b);
    if (i >= 0) words.splice(i, 2, a + b);
  }
  return [...new Set(words)].sort().join(' ');
}

/** Looks an exercise up by its name or any alias. */
export class ExerciseIndex {
  private byKey = new Map<string, Exercise>();

  constructor(exercises: Iterable<Exercise>) {
    const all = [...exercises];
    for (const e of all) for (const a of e.aliases ?? []) this.byKey.set(a, e);
    // A real name always wins over another exercise's alias.
    for (const e of all) this.byKey.set(e.key, e);
  }

  find(name: string): Exercise | undefined {
    const key = nameKey(name);
    return key ? this.byKey.get(key) : undefined;
  }
}

const MUSCLE_WORDS: [RegExp, Muscle][] = [
  [/leg curl|hamstring|ham curl|nordic|good morning|romanian|rdl|stiff/, 'hamstrings'],
  [/calf|calves/, 'calves'],
  [/adduct/, 'adductors'],
  [/glute|hip thrust|abduct|kickback.*(glute|hip)/, 'glutes'],
  [/squat|lunge|leg press|leg extension|quad|step.?up|sissy|jump/, 'quads'],
  [/crunch|sit.?up|plank|\babs?\b|leg raise|knee raise|woodchop|rollout|oblique/, 'abs'],
  [/wrist|forearm|farmer|grip hold/, 'forearms'],
  [/rear delt|reverse fly|reverse pec|face.?pull/, 'rear delts'],
  [/lateral raise|side raise|side delt|upright row/, 'side delts'],
  [/tricep|push.?down|press.?down|skull|kickback|dips?\b/, 'triceps'],
  [/shrug|trap/, 'traps'],
  [/pull.?down|pull.?up|chin.?up|\blats?\b|pull.?over/, 'lats'],
  [/row\b|rows\b|back/, 'upper back'],
  [/curl|bicep/, 'biceps'],
  [/shoulder|overhead|military|arnold|front raise|landmine press/, 'front delts'],
  [/deadlift|hyperextension|back extension/, 'lower back'],
  [/chest|bench|fly|flye|pec|push.?up|press/, 'chest'],
];

const EQUIPMENT_WORDS: [RegExp, Equipment][] = [
  [/\bsmith\b|machine|hammer strength|pec.?deck|leg press|leg curl|leg extension|hack squat|assisted|landmine/, 'machine'],
  [/cable|rope|push.?down|press.?down|pull.?down|face.?pull/, 'cable'],
  [/dumbbell|\bdbs?\b|kettlebell|\bkb\b|goblet|arnold/, 'dumbbell'],
  [/body.?weight|\bbw\b|push.?up|pull.?up|chin.?up|dips?\b|plank|crunch|sit.?up|leg raise|knee raise|jump/, 'bodyweight'],
];

/** A starting answer for the muscle and equipment question. The user confirms it. */
export function guessDetails(name: string): { equipment: Equipment; primary: Muscle } {
  const text = name.toLowerCase();
  return {
    primary: MUSCLE_WORDS.find(([re]) => re.test(text))?.[1] ?? 'chest',
    equipment: EQUIPMENT_WORDS.find(([re]) => re.test(text))?.[1] ?? 'barbell',
  };
}
