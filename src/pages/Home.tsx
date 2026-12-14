import { Link, useNavigate } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { CaseRow } from '../components/CaseRow';
import { Empty, Icon } from '../components/ui';
import { CAT_INFO, CATEGORIES } from '../lib/constants';
import { useCases, useProfiles, useVessels } from '../offline/hooks';

export function HomePage() {
  const me = useMe();
  const nav = useNavigate();
  const cases = useCases();
  const vessels = useVessels();
  const profiles = useProfiles();
  const vessel = vessels.find((v) => v.id === me.vessel_id);
  return (
    <>
      <div className="hero"><span className="tag">Troubleshooting required?</span><h1>What needs fixing on board?</h1>
        <p className="mute" style={{ margin: '6px 0 0' }}>{me.full_name}{vessel ? ` · ${vessel.name} · IMO ${vessel.imo}` : ''}</p></div>
      <div className="rounds">
        {CATEGORIES.map((k) => (
          <button key={k} className="round" onClick={() => nav(`/new/${encodeURIComponent(k)}`)}>
            <span className="c"><Icon d={CAT_INFO[k].icon} /></span><b>{k}</b><small>{CAT_INFO[k].d}</small>
          </button>
        ))}
      </div>
      <div className="sect"><h2>Your cases</h2><Link to="/cases">See all</Link></div>
      <div className="list">
        {cases.slice(0, 4).map((c) => <CaseRow key={c.id} c={c} vessels={vessels} profiles={profiles} />)}
        {!cases.length && <Empty>No cases yet. Tap a category above to raise one.</Empty>}
      </div>
    </>
  );
}
