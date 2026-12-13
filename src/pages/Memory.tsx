import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Empty, Pager } from '../components/ui';
import { CATEGORIES, EQUIPMENT_TYPES } from '../lib/constants';
import { db } from '../offline/db';

const PER = 20;

/** Solved-case memory: past problems, causes and fixes (no vessel details). Searchable offline. */
export function MemoryPage() {
  const all = useLiveQuery(() => db.memory.toArray(), []) || [];
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [eq, setEq] = useState(''), [page, setPage] = useState(0);
  const words = q.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const list = all
    .filter((m) => (!cat || m.category === cat) && (!eq || m.eq_type === eq))
    .map((m) => ({ m, score: words.length ? words.filter((w) => m.keywords.some((k) => k.includes(w)) || `${m.problem} ${m.cause} ${m.action}`.toLowerCase().includes(w)).length : 1 }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.m.case_no - a.m.case_no).map((x) => x.m);
  const pg = Math.min(page, Math.max(0, Math.ceil(list.length / PER) - 1));
  return (
    <>
      <h1>Case memory</h1>
      <p className="mute" style={{ margin: '6px 0 12px' }}>Every final report is saved here without vessel details, so past fixes help with new cases.</p>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" placeholder="Describe the alarm or fault" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} style={{ flex: '1 1 220px' }} aria-label="Search memory" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: 'auto' }} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={eq} onChange={(e) => setEq(e.target.value)} style={{ width: 'auto' }} aria-label="Equipment type"><option value="">All equipment</option>{EQUIPMENT_TYPES.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <div className="list">
        {list.slice(pg * PER, pg * PER + PER).map((m) => (
          <div className="card" key={m.case_id}>
            <div className="t sm mute">#{m.case_no} · {m.category} · {m.eq_type}</div>
            <h3>{m.equipment}: {m.problem}</h3>
            {m.cause && <p style={{ margin: '4px 0' }}><b>Cause:</b> {m.cause}</p>}
            <p style={{ margin: '4px 0 0' }}><b>Fix:</b> {m.action}</p>
          </div>
        ))}
        {!list.length && <Empty>{all.length ? 'Nothing matches.' : 'No solved cases yet.'}</Empty>}
      </div>
      <Pager total={list.length} page={pg} per={PER} set={setPage} />
    </>
  );
}
