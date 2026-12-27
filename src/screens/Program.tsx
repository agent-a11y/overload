import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { ShareButton } from '../components/ShareButton';
import { Confirm, Icon, Sheet, toast } from '../components/ui';
import { db } from '../db/db';
import type { Program, ProgramDay, Session } from '../db/types';
import { blockProgress, weekProgress } from '../engine/program';
import { whyNotReady } from '../db/editProgram';
import { exportProgram } from '../import/json';
import { activateProgram, deleteProgram, restartProgram } from '../db/programs';
import { formatDate } from '../lib/dates';
import { jsonFile, safeFileName } from '../lib/share';
import { href } from '../router';

export function ProgramScreen() {
  const data = useLiveQuery(async () => {
    const programs = (await db.programs.toArray()).sort((a, b) => b.active - a.active || b.createdAt - a.createdAt);
    const active = programs.find((p) => p.active);
    return {
      programs, active,
      days: active ? await db.programDays.where({ programId: active.id }).toArray() : [],
      sessions: active ? await db.sessions.where({ programId: active.id }).toArray() : [],
    };
  });
  const [menu, setMenu] = useState<Program | null>(null);
  const [deleting, setDeleting] = useState<Program | null>(null);
  if (!data) return null;
  const { active, days, sessions } = data;
  const others = data.programs.filter((p) => p !== active);

  return (
    <main className="screen">
      {active ? <Block program={active} days={days} sessions={sessions} onMenu={() => setMenu(active)} /> : (
        <div className="stack"><h1>No program yet</h1><p className="dim">Import a spreadsheet or a program file, or build one here.</p></div>
      )}
      <a className={`btn wide ${active ? '' : 'primary big'}`} href={href('import')}><Icon name="plus" />Import a program</a>
      <a className="btn wide" href={href('new')}><Icon name="plus" />Create a program</a>
      {others.length > 0 && (
        <section className="section">
          <header><h2>Other programs</h2></header>
          <ul className="list">
            {others.map((p) => (
              <li key={p.id}><button className="item" onClick={() => setMenu(p)}>
                <span className="grow"><h3>{p.name}</h3><span className="dim small">Started {formatDate(p.startDate)}</span></span>
                <span className="chev"><Icon name="more" /></span></button></li>
            ))}
          </ul>
        </section>
      )}
      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)}>
          <div className="stack">
            {!menu.active && <button className="btn primary wide" onClick={async () => { const missing = await whyNotReady(menu.id); if (missing) return toast(missing); await activateProgram(menu.id); setMenu(null); toast(`${menu.name} is now active`); }}>Use this program</button>}
            <a className="btn wide" href={href('edit', menu.id, menu.currentWeek)}>Edit program</a>
            <ShareButton build={async () => jsonFile(`${safeFileName(menu.name)}.json`, await exportProgram(menu.id))}><Icon name="share" />Export as a file</ShareButton>
            <button className="btn wide" onClick={async () => { await restartProgram(menu.id); setMenu(null); toast('Back to the first week. Your logs are kept.'); }}>Start again from week 1</button>
            <button className="btn danger wide" onClick={() => { setDeleting(menu); setMenu(null); }}><Icon name="trash" />Delete program</button>
          </div>
        </Sheet>
      )}
      {deleting && (
        <Confirm danger title={`Delete ${deleting.name}?`} body="The plan is removed. Workouts you logged with it stay in your history." action="Delete program"
          onClose={() => setDeleting(null)} onConfirm={async () => { await deleteProgram(deleting.id); setDeleting(null); toast('Program deleted'); }} />
      )}
    </main>
  );
}

function Block({ program, days, sessions, onMenu }: { program: Program; days: ProgramDay[]; sessions: Session[]; onMenu: () => void }) {
  const total = blockProgress(program, days, sessions);
  const weeks = program.repeating
    ? Array.from({ length: program.weeks || program.currentWeek + 1 }, (_, i) => i + 1)
    : [...new Set(days.map((d) => d.week))].sort((a, b) => a - b);
  const now = useRef<HTMLDetailsElement>(null);
  // Late in a program the current week is far down the list.
  useEffect(() => { if (weeks.indexOf(program.currentWeek) > 2) now.current?.scrollIntoView({ block: 'center' }); }, [program.id]);
  const percent = total.total ? Math.round((total.done / total.total) * 100) : 0;

  return (
    <>
      <div className="stack">
        <div className="row"><h1 className="grow">{program.name}</h1><button className="icon-btn" aria-label="Program options" onClick={onMenu}><Icon name="more" /></button></div>
        <p className="dim">Started {formatDate(program.startDate)} · {program.weeks ? `week ${program.currentWeek} of ${program.weeks}` : `week ${program.currentWeek}, repeating`}</p>
        <div className="bar" role="progressbar" aria-label="Program progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
        <p className="small dim">{total.done} of {total.total} {program.weeks ? 'workouts done' : 'workouts done so far'}</p>
      </div>
      <section className="stack tight">
        {weeks.map((n) => {
          const week = weekProgress(program, days, sessions, n);
          const current = n === program.currentWeek;
          const deload = program.deloadWeeks.includes(n);
          const setDeload = () => db.programs.update(program.id, { deloadWeeks: deload ? program.deloadWeeks.filter((w) => w !== n) : [...program.deloadWeeks, n].sort((a, b) => a - b) });
          return (
            <details key={`${n}-${current}`} ref={current ? now : undefined} className="card fold week" open={current} data-current={current || undefined}>
              <summary>
                <h3 className="grow">Week {n}</h3>
                {current && <span className="tag">Now</span>}
                {deload && <span className="tag blue">Deload</span>}
                <span className="dots" aria-label={`${week.done} of ${week.days.length} done`}>{week.days.map((d) => <i key={d.day.id} data-done={d.done || undefined} />)}</span>
              </summary>
              <ul className="fold-body">
                {week.days.map(({ day, done }) => (
                  <li key={day.id}><a className="item" href={href('day', day.id, n)}>
                    <span className={done ? 'tick on' : 'tick'}>{done && <Icon name="check" />}</span>
                    <span className="grow">{day.label}</span><span className="chev"><Icon name="chevron" /></span></a></li>
                ))}
              </ul>
              <div className="row fold-actions">
                {!current && <button className="text-btn" onClick={() => db.programs.update(program.id, { currentWeek: n })}>Make this the current week</button>}
                <button className="text-btn" onClick={setDeload}>{deload ? 'Not a deload week' : 'Mark as deload'}</button>
              </div>
            </details>
          );
        })}
      </section>
    </>
  );
}
