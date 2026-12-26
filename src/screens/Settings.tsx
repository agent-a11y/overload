import { useEffect, useState } from 'react';
import { BackupSection } from '../components/BackupSection';
import { titleCase } from '../components/ExerciseForm';
import { Icon, NumberInput, Segmented, Sheet, toast } from '../components/ui';
import { useSettings } from '../components/hooks';
import { DEFAULT_BAND, UNIT_DEFAULTS } from '../db/defaults';
import { changeUnits, updateSettings } from '../db/setup';
import { EQUIPMENT, MUSCLES } from '../db/types';
import { REFERENCE } from '../engine/ranks';
import { fromDisplay, round2, toDisplay } from '../lib/units';
import { href } from '../router';

const round1 = (n: number) => Math.round(n * 10) / 10;
const COMMON_PLATES = { lb: [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25], kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5] };

export function SettingsScreen() {
  const settings = useSettings();
  const [volumeOpen, setVolumeOpen] = useState(false);
  const { units, plates } = settings;
  const plateChoices = [...new Set([...COMMON_PLATES[units], ...plates])].sort((a, b) => b - a);

  return (
    <main className="screen">
      <h1>Settings</h1>

      <section className="section">
        <header><h2>Weights</h2></header>
        <div className="list">
          <div className="item"><h3 className="grow">Units</h3>
            <Segmented label="Units" value={units} options={[['lb', 'Pounds'], ['kg', 'Kilograms']]}
              onChange={async (u) => { if (u !== units) { await changeUnits(u); toast(u === 'kg' ? 'Showing kilograms' : 'Showing pounds'); } }} />
          </div>
          <NumberRow title="Bar weight" note="An exercise can have its own" unit={units} value={settings.barWeight} min={0} max={200} onCommit={(barWeight) => updateSettings({ barWeight })} />
          <div className="item" style={{ display: 'block' }}>
            <h3>Plates you have</h3>
            <div className="chips" style={{ marginTop: 10 }}>
              {plateChoices.map((p) => (
                <button key={p} className="chip num" aria-pressed={plates.includes(p)} onClick={() => updateSettings((now) => ({
                  plates: (now.plates.includes(p) ? now.plates.filter((x) => x !== p) : [...now.plates, p]).sort((a, b) => b - a),
                }))}>{p}</button>
              ))}
            </div>
          </div>
        </div>
        <button className="text-btn" onClick={() => updateSettings(structuredClone(UNIT_DEFAULTS[units]))}>Reset bar, plates and steps</button>
      </section>

      <section className="section">
        <header><h2>Weight steps</h2></header>
        <div className="list">
          {EQUIPMENT.map((e) => (
            <NumberRow key={e} title={titleCase(e)} note={e === 'dumbbell' ? 'Per hand' : e === 'bodyweight' ? 'Added load' : undefined}
              unit={units} min={0.25} max={100} value={settings.increments[e]}
              onCommit={(v) => updateSettings((now) => ({ increments: { ...now.increments, [e]: v } }))} />
          ))}
        </div>
        <p className="dim small">Any exercise can have its own step. Open it under Exercises.</p>
      </section>

      <section className="section">
        <header><h2>Rest</h2></header>
        <div className="list">
          <NumberRow title="Default rest" note="Used when the program gives none" unit="s" min={0} max={900} value={settings.defaultRest} onCommit={(defaultRest) => updateSettings({ defaultRest })} />
          <NumberRow title="After warm-up sets" unit="s" min={0} max={900} value={settings.warmupRest} onCommit={(warmupRest) => updateSettings({ warmupRest })} />
        </div>
      </section>

      <section className="section">
        <header><h2>Strength ranks</h2></header>
        <div className="list">
          <div className="item"><span className="grow"><h3>Sex</h3><span className="dim small">Picks the standards</span></span>
            <Segmented label="Sex" value={settings.sex ?? ''} options={[['men', 'Men'], ['women', 'Women']] as const} onChange={(sex) => { if (sex) void updateSettings({ sex }); }} />
          </div>
          <div className="item"><span className="grow"><h3>Bodyweight exponent</h3><span className="dim small">0 ignores bodyweight, 1 is pound for pound</span></span>
            <NumberInput label="Bodyweight exponent" max={1} value={settings.bodyweightExponent} onCommit={(bodyweightExponent) => updateSettings({ bodyweightExponent })} /><span className="unit" /></div>
          <NumberRow title="Reference bodyweight" note="At this weight nothing is adjusted" unit={units} min={units === 'lb' ? 80 : 36} max={units === 'lb' ? 400 : 180}
            value={round1(toDisplay(settings.referenceBodyweight ?? REFERENCE[settings.sex ?? 'men'], units))} onCommit={(v) => updateSettings({ referenceBodyweight: fromDisplay(v, units) })} />
        </div>
        <button className="text-btn" onClick={() => updateSettings({ bodyweightExponent: 0.67, referenceBodyweight: null })}>Reset to the standard adjustment</button>
      </section>

      <section className="section">
        <header><h2>Library</h2></header>
        <div className="list">
          <a className="item" href={href('exercises')}><h3 className="grow">Exercises</h3><span className="chev"><Icon name="chevron" /></span></a>
          <button className="item" onClick={() => setVolumeOpen(true)}><h3 className="grow">Weekly set targets</h3><span className="chev"><Icon name="chevron" /></span></button>
        </div>
      </section>

      <BackupSection />
      <Storage />

      {volumeOpen && (
        <Sheet title="Weekly set targets" onClose={() => setVolumeOpen(false)}>
          <ul className="list">
            {MUSCLES.map((m) => {
              const band = settings.volume[m] ?? DEFAULT_BAND;
              const save = (patch: Partial<typeof band>) => {
                const next = { ...band, ...patch };
                if (next.min > next.max) return toast('The low end has to be below the high end');
                return updateSettings((now) => ({ volume: { ...now.volume, [m]: next } }));
              };
              return (
                <li key={m} className="item"><h3 className="grow">{titleCase(m)}</h3>
                  <NumberInput className="input compact num narrow" label={`${m} lowest sets`} max={60} value={band.min} onCommit={(min) => save({ min })} />
                  <span className="dim">to</span>
                  <NumberInput className="input compact num narrow" label={`${m} highest sets`} max={60} value={band.max} onCommit={(max) => save({ max })} />
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </main>
  );
}

function NumberRow({ title, note, unit, ...input }: { title: string; note?: string; unit: string; value: number; min: number; max: number; onCommit: (v: number) => void }) {
  return (
    <div className="item">
      <span className="grow"><h3>{title}</h3>{note && <span className="dim small">{note}</span>}</span>
      <NumberInput label={title} {...input} /><span className="dim unit">{unit}</span>
    </div>
  );
}

function Storage() {
  const [info, setInfo] = useState<{ persisted: boolean; mb: number } | null>(null);
  useEffect(() => {
    void Promise.all([navigator.storage?.persisted?.() ?? false, navigator.storage?.estimate?.() ?? {}])
      .then(([persisted, estimate]) => setInfo({ persisted, mb: round2((estimate.usage ?? 0) / 1e6) }));
  }, []);
  return (
    <p className="dim small">
      Overload {__APP_VERSION__}.{' '}
      {info && <>Using {info.mb} MB on this phone. {info.persisted
        ? 'Storage is protected from automatic clean-up.'
        : 'Storage is not protected from clean-up yet, so keep a recent backup.'}</>}
    </p>
  );
}
