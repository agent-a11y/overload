import { useMemo, useState } from 'react';
import type { Exercise } from '../db/types';
import { nameKey } from '../import/names';
import { ExerciseForm, titleCase } from './ExerciseForm';
import { Icon, Sheet } from './ui';
import { useExercises } from './hooks';

/** Every word typed must start a word in the name, muscle or equipment. */
export function searchExercises(all: Exercise[], query: string): Exercise[] {
  const words = nameKey(query).split(' ').filter(Boolean);
  if (!words.length) return all;
  return all.filter((e) => {
    const haystack = `${e.key} ${(e.aliases ?? []).join(' ')} ${e.primary} ${e.equipment}`.split(' ');
    return words.every((w) => haystack.some((h) => h.startsWith(w)));
  });
}

export function ExerciseList({ exercises, onPick, onCreate }: { exercises: Exercise[]; onPick: (e: Exercise) => void; onCreate?: (name: string) => void }) {
  const [query, setQuery] = useState('');
  const found = useMemo(() => searchExercises(exercises, query), [exercises, query]);
  return (
    <div className="stack">
      <input className="input" type="search" placeholder="Search name, muscle or equipment" aria-label="Search exercises"
        autoComplete="off" autoCorrect="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      {onCreate && <button className="btn wide" onClick={() => onCreate(query)}><Icon name="plus" />{query.trim() ? `Create “${query.trim()}”` : 'New exercise'}</button>}
      {found.length > 0 ? (
        <ul className="list">
          {found.map((e) => (
            <li key={e.id}><button className="item" onClick={() => onPick(e)}>
              <span className="grow"><h3>{e.name}</h3><span className="dim small">{titleCase(e.primary)} · {titleCase(e.equipment)}</span></span>
              <span className="chev"><Icon name="chevron" /></span>
            </button></li>
          ))}
        </ul>
      ) : <p className="empty">Nothing matches “{query}”.</p>}
    </div>
  );
}

export function ExercisePicker({ title, filter, onPick, onClose }: {
  title: string; filter?: (e: Exercise) => boolean; onPick: (e: Exercise) => void; onClose: () => void;
}) {
  const exercises = useExercises();
  const [creating, setCreating] = useState<string | null>(null);
  if (creating != null) return <ExerciseForm name={creating} onClose={() => setCreating(null)} onSaved={onPick} />;
  return (
    <Sheet title={title} onClose={onClose}>
      <ExerciseList exercises={[...(exercises?.values() ?? [])].filter(filter ?? (() => true))} onPick={onPick} onCreate={setCreating} />
    </Sheet>
  );
}
