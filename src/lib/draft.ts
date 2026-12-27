import type { Row } from '../engine/editDay';

/** Unsaved changes to a day. Kept on the phone, so switching apps or closing this one does not lose them. */
export interface Draft { label: string; rows: Row[] }
const key = (dayId: string) => `overload-draft-${dayId}`;

/** The unsaved changes for a day, if they were made to the plan as it is now. */
export function readDraft(dayId: string, saved: Draft): Draft | null {
  try {
    const found = JSON.parse(localStorage.getItem(key(dayId)) ?? 'null') as { from: string; draft: Draft } | null;
    if (found?.from === JSON.stringify(saved)) return found.draft;
    localStorage.removeItem(key(dayId));
  } catch {
    // Without storage the draft only lives as long as the screen.
  }
  return null;
}

/** After a restore the plan is another one, and so are its exercises. */
export function clearDrafts(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(key(''))) localStorage.removeItem(k);
  } catch {
    // Without storage there is nothing to clear.
  }
}

export function keepDraft(dayId: string, saved: Draft, draft: Draft | null): void {
  try {
    if (draft) localStorage.setItem(key(dayId), JSON.stringify({ from: JSON.stringify(saved), draft }));
    else localStorage.removeItem(key(dayId));
  } catch {
    // Without storage there is nothing to keep.
  }
}
