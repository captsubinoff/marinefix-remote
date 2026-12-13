import { SUGGESTIONS, type Category } from '../lib/constants';

/** Auto-suggest chips shown only while typing (prototype behaviour). */
export function Suggest({ value, cat, onPick }: { value: string; cat?: Category; onPick: (v: string) => void }) {
  const w = (value.split(/\s+/).pop() || '').toLowerCase();
  if (w.length < 2) return null;
  const pool = [...(cat ? SUGGESTIONS[cat] : []), ...SUGGESTIONS.any];
  const hits = pool.filter((p) => p.toLowerCase().includes(w) && p.toLowerCase() !== w).slice(0, 5);
  if (!hits.length) return null;
  return (
    <div className="sug">
      {hits.map((h) => <button type="button" key={h} onClick={() => onPick(value.replace(/\S*$/, '') + h + ' ')}>{h}</button>)}
    </div>
  );
}
