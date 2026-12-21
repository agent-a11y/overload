import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { back } from '../router';

const PATHS = {
  today: 'M4 10h2v4H4zM18 10h2v4h-2zM6 7h3v10H6zM15 7h3v10h-3zM9 12h6',
  program: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  progress: 'M4 19h16M6 15l4-5 4 3 5-7',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  skip: 'M6 6l7 6-7 6zM17 6v12',
  erase: 'M9 6h11v12H9l-5-6zM12.5 9.5l5 5M17.5 9.5l-5 5',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM16 16l4 4',
  share: 'M12 15V4M8 8l4-4 4 4M6 12H5v8h14v-8h-1',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function TopBar({ title, fallback, right }: { title?: string; fallback?: string; right?: ReactNode }) {
  return (
    <div className="topbar">
      <button className="icon-btn" aria-label="Back" onClick={() => back(fallback)}><Icon name="back" /></button>
      <h3 className="grow">{title}</h3>
      {right}
    </div>
  );
}

export function Sheet({ title, onClose, children, action }: { title: string; onClose: () => void; children: ReactNode; action?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    // Focus the sheet itself, not its first button.
    el.setAttribute('autofocus', '');
    if (!el.open) el.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="sheet-head">
        <h2 className="grow">{title}</h2>
        {action}
        <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      {children}
    </dialog>
  );
}

export function Confirm({ title, body, action, danger, onConfirm, onClose }: {
  title: string; body: string; action: string; danger?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        <p className="dim">{body}</p>
        <button className={`btn wide ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>{action}</button>
        <button className="btn wide" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  );
}

export function Toggle({ checked, onChange, label, tone }: { checked: boolean; onChange: (v: boolean) => void; label: string; tone?: 'blue' }) {
  return <button role="switch" aria-checked={checked} aria-label={label} className={`toggle ${tone ?? ''}`} onClick={() => onChange(!checked)} />;
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

/** A small number box that commits on blur or Enter and refuses nonsense. */
export function NumberInput({ value, onCommit, label, min = 0, max = 9999, placeholder, className = 'input compact num' }: {
  value: number | null; onCommit: (v: number) => void; label: string; min?: number; max?: number; placeholder?: string; className?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  // Follow the stored value when it changes. Not an effect: one would also run just after the box
  // appears and could wipe what was typed in that moment.
  const [shown, setShown] = useState(value);
  if (value !== shown) { setShown(value); setText(value == null ? '' : String(value)); }
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (text.trim() && Number.isFinite(n) && n >= min && n <= max) onCommit(n);
    else setText(value == null ? '' : String(value));
  };
  return (
    <input
      className={className} inputMode="decimal" enterKeyHint="done" aria-label={label} placeholder={placeholder}
      value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

let toastText: string | null = null;
let toastTimer: ReturnType<typeof setTimeout>;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string) {
  toastText = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastText = null; emit(); }, 2600);
  emit();
}

export function Toaster() {
  const text = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => toastText);
  return <div role="status">{text && <div className="toast">{text}</div>}</div>;
}
