import { useState } from 'react';
import { ExerciseForm } from '../components/ExerciseForm';
import { ExerciseList } from '../components/ExercisePicker';
import { TopBar } from '../components/ui';
import { useExercises } from '../components/hooks';
import { go } from '../router';

export function ExercisesScreen() {
  const exercises = useExercises();
  const [creating, setCreating] = useState<string | null>(null);
  return (
    <main className="screen">
      <TopBar fallback="settings" />
      <h1>Exercises</h1>
      {exercises && <ExerciseList exercises={[...exercises.values()]} onPick={(e) => go('exercise', e.id)} onCreate={setCreating} />}
      {creating != null && <ExerciseForm name={creating} onClose={() => setCreating(null)} onSaved={(e) => go('exercise', e.id)} />}
    </main>
  );
}
