// Tamir bulmacası: açılış penceresi ve çözerken üst satırdaki hamle ile sonuç.
import type { S } from "./i18n";
import { puzzles } from "./exercises";
import type { Activity } from "./model";
import { Dialog } from "./Pop";

/** Çözülen bulmaca. `start`: bozuk ağın belgesi, paylaşılan odur. `began` 0 ise henüz başlanmadı, `spent` çözülünce yazılır. */
export type Play = { start: string; mark: string; moves: number; began: number; spent?: number };
export const markOf = (a: Activity) => JSON.stringify([a.title, a.text, a.puzzle]);

const ready = (a: Activity) => puzzles.find((p) => p.id === a.puzzle?.id);
/** Hazır bulmacanın bilinen hamle sayısı. */
export const leastOf = (a: Activity, s: S) => {
  const p = ready(a);
  return p && (p.min ? s.atLeast(p.min) : s.reference(p.ref!));
};

/** Çözülen hazır bulmacaların en iyi hamlesi, bu tarayıcıda saklanır. Okunamayan kayıt boş sayılır. */
export function bests(): Record<string, number> {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem("pigeon.best") ?? "{}")).filter((e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) > 0));
  } catch {
    return {};
  }
}
export function keepBest(id: string, moves: number) {
  const all = bests();
  try {
    localStorage.setItem("pigeon.best", JSON.stringify({ ...all, [id]: Math.min(moves, all[id] ?? moves) }));
  } catch {}
}
/** Hazır bulmacanın metni okuyanın dilinde gösterilir. */
export const told = (a: Activity, s: S): Activity => {
  const p = ready(a);
  return p ? { ...a, ...s.puzzle[p.id] } : a;
};

/** `onSave` ve `onCancel` yalnız kullanıcının kendi ağı kaybolacaksa verilir. */
export function PuzzleIntro({ s, activity, onStart, onSave, onCancel }: { s: S; activity: Activity; onStart: () => void; onSave?: () => void; onCancel?: () => void }) {
  const a = told(activity, s);
  const min = leastOf(activity, s);
  return (
    <Dialog label={a.title || s.puzzles} onClose={onCancel ?? onStart} sticky>
      <h2>{a.title || s.puzzles}</h2>
      <p>{a.text}</p>
      {min && <p className="note">{min}</p>}
      {onCancel && <p className="note">{s.linkWarning}</p>}
      <div className="buttons">
        {onCancel && <button onClick={onCancel}>{s.linkKeep}</button>}
        {onSave && <button onClick={onSave}>{s.saveAndStart}</button>}
        <button className="go" autoFocus onClick={onStart}>
          {s.start}
        </button>
      </div>
    </Dialog>
  );
}
