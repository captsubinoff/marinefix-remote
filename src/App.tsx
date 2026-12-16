import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth, useMe } from './auth/AuthProvider';
import { InstallBanner } from './components/Install';
import { Icon, Toaster } from './components/ui';
import { configured, supabase } from './lib/supabase';
import { fmtT } from './lib/format';
import { db } from './offline/db';
import { useOnline, useOutbox } from './offline/hooks';
import { AccountPage } from './pages/Account';
import { CasePage } from './pages/CaseView';
import { CasesPage } from './pages/Cases';
import { CompaniesPage } from './pages/Companies';
import { EarningsPage } from './pages/Earnings';
import { ExpertsPage } from './pages/Experts';
import { FleetPage } from './pages/Fleet';
import { HomePage } from './pages/Home';
import { LoginPage } from './pages/Login';
import { MemoryPage } from './pages/Memory';
import { NewCasePage } from './pages/NewCase';
import { Onboarding } from './pages/Onboarding';
import { SettingsPage } from './pages/Settings';
import { WelcomePage } from './pages/Welcome';
import type { Role } from './lib/constants';

const I = {
  home: '<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>',
  cases: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  fleet: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 4h6M18 1v6"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4a3 3 0 0 1 0 6M21 20c0-2.5-1.5-4.6-3.6-5.5"/>',
  companies: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4"/>',
  earnings: '<circle cx="12" cy="12" r="9"/><path d="M15 9a3 3 0 0 0-3-1.5c-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2A3 3 0 0 1 9 15M12 6v12"/>',
  memory: '<path d="M20 6 9 17l-5-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
};
const NAV: Record<Role, [string, string, string][]> = {
  ship: [['/', 'Home', I.home], ['/cases', 'My cases', I.cases], ['/account', 'Account', I.account]],
  manager: [['/', 'Home', I.home], ['/cases', 'My cases', I.cases], ['/fleet', 'Fleet and crew', I.fleet], ['/account', 'Account', I.account]],
  expert: [['/cases', 'My cases', I.cases], ['/earnings', 'Earnings', I.earnings], ['/memory', 'Case memory', I.memory], ['/account', 'Account', I.account]],
  sa: [['/cases', 'Cases', I.cases], ['/experts', 'Experts', I.team], ['/companies', 'Companies and vessels', I.companies], ['/memory', 'Case memory', I.memory], ['/settings', 'Settings', I.settings], ['/account', 'Account', I.account]],
};

export default function App() {
  if (!configured) return <NotConfigured />;
  return (
    <AuthProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
      <InstallBanner />
      <Toaster />
    </AuthProvider>
  );
}

function Gate() {
  const a = useAuth();
  const loc = useLocation();
  if (loc.pathname === '/welcome' && a.kind !== 'loading') return <><Top /><main className="solo"><WelcomePage /></main></>;
  if (a.kind === 'loading') return <div className="empty" style={{ marginTop: 80 }}>Loading MarineFix Remote…</div>;
  if (a.kind === 'signedOut') return <><Top /><main className="solo"><LoginPage /></main></>;
  if (a.kind === 'error') return <><Top /><main className="solo"><div className="card act"><h2>Your account could not be loaded</h2><p>The server said: <b>{a.message}</b></p><p className="sm">Please send this message to MarineFix Control.</p><div className="row"><button className="btn" onClick={() => location.reload()}>Try again</button><button className="btn gh" onClick={a.signOut}>Sign out</button></div></div></main></>;
  if (a.kind === 'noProfile') return <><Top /><main className="solo"><Onboarding /></main></>;
  if (a.session.user.user_metadata?.needs_password) return <><Top /><main className="solo"><SetPassword name={a.me.full_name} /></main></>;
  if (a.me.status !== 'active') return <><Top /><main className="solo"><div className="card act"><h2>Account {a.me.status}</h2><p>This account has been {a.me.status} by MarineFix Control. Reactivation needs the super admin's approval.</p><button className="btn gh" onClick={a.signOut}>Sign out</button></div></main></>;
  return <Shell />;
}

/** First visit from an invite link: the expert chooses a password before anything else. */
function SetPassword({ name }: { name: string }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setErr('Use at least 8 characters.');
    if (pw !== pw2) return setErr('The two passwords are not the same.');
    setBusy(true); setErr('');
    const { error } = await supabase.auth.updateUser({ password: pw, data: { needs_password: false } });
    setBusy(false);
    if (error) setErr(error.message);
  };
  return (
    <form className="card" onSubmit={save} style={{ maxWidth: 440, margin: '30px auto', display: 'grid', gap: 12 }}>
      <h2>Welcome, {name}</h2>
      <ol className="tree" style={{ margin: 0 }}>
        <li className="done">1. Invitation opened</li>
        <li className="on"><b>2. Choose your password</b> (you are here)</li>
        <li>3. Start helping ships</li>
      </ol>
      <p style={{ margin: 0 }}>Next time, sign in with your email and this password.</p>
      <label>New password<small> at least 8 characters</small><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
      <label>Type it again<input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
      {err && <p role="alert" style={{ margin: 0, color: 'var(--red)', fontWeight: 600 }}>{err}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Please wait…' : 'Save password and continue'}</button>
    </form>
  );
}

function Shell() {
  const me = useMe();
  const nav = NAV[me.role];
  const links = nav.map(([to, t, i]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}><Icon d={i} />{t}</NavLink>);
  const company = useLiveQuery(() => (me.company_id ? db.companies.get(me.company_id) : undefined), [me.company_id]);
  const blocked = me.role === 'manager' && company && company.status !== 'Approved';
  const unlinked = me.role === 'ship' && !me.vessel_id;
  return (
    <>
      <Top />
      <div className="shell">
        <nav className="side" aria-label="Main">{links}
          {me.role === 'sa' && <a href="/demo.html" target="_blank" rel="noopener" className="demo-side">
            <Icon d={'<circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l6-3.5z"/>'} />Client demo <small>opens in a new tab</small></a>}
        </nav>
        <main id="main">
          {blocked ? <WaitingApproval rejected={company!.status === 'Rejected'} name={company!.name} />
            : unlinked ? <Onboarding rejoin />
            : (
            <Routes>
              <Route path="/" element={me.role === 'ship' || me.role === 'manager' ? <HomePage /> : <Navigate to="/cases" replace />} />
              <Route path="/cases" element={<CasesPage />} />
              <Route path="/case/:no" element={<CasePage />} />
              <Route path="/new/:cat?" element={<NewCasePage />} />
              <Route path="/fleet" element={<FleetPage />} />
              <Route path="/companies" element={<CompaniesPage />} />
              <Route path="/experts" element={<ExpertsPage />} />
              <Route path="/earnings" element={<EarningsPage />} />
              <Route path="/memory" element={<MemoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          )}
        </main>
      </div>
      <nav className="tabs" aria-label="Main">{links}</nav>
    </>
  );
}

/** Always reachable from the top bar, whatever state the account is in. */
function SignOutButton() {
  const a = useAuth();
  const out = useOutbox();
  const go = () => {
    if (out.length && !confirm('Some changes have not been sent yet. Signing out deletes them from this device. Sign out anyway?')) return;
    void a.signOut();
  };
  return (
    <button className="iconb" onClick={go} aria-label="Sign out" title="Sign out" style={{ width: 'auto', padding: '0 10px', display: 'flex', alignItems: 'center', color: '#fff', font: '600 14px Barlow' }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg>
      <span className="so-label">Sign out</span>
    </button>
  );
}

function WaitingApproval({ rejected, name }: { rejected: boolean; name: string }) {
  const a = useAuth();
  return <div className="card act"><h2>{rejected ? 'Registration not approved' : 'Waiting for approval'}</h2>
    <p style={{ margin: '8px 0 0' }}>{rejected ? `MarineFix Control did not approve ${name}. Contact MarineFix Control for details.` : `Thanks for registering ${name}. MarineFix Control will check your company details. Once approved you can add your vessels and invite your crews.`}</p>
    <button className="btn gh" style={{ marginTop: 12 }} onClick={a.signOut}>Sign out</button></div>;
}

function Top() {
  const a = useAuth();
  const online = useOnline();
  const out = useOutbox();
  const waiting = out.filter((o) => !o.error).length, failed = out.filter((o) => o.error).length;
  return (
    <header className="top"><div className="in">
      <a className="brand" href="#/" aria-label="MarineFix Remote by Mariner's Update, home">
        <span className="logo"><img src="/brand/logo.webp" alt="Mariner's Update" /></span>
        <span>MarineFix Remote</span>
      </a>
      <span className="sp" />
      <span className="net" title={failed ? 'Some changes were refused. Open Account to see them.' : undefined}>
        {online ? 'Online' : <b>Offline</b>}{waiting ? <> · <b>{waiting} waiting to send</b></> : null}{failed ? <> · <b style={{ color: '#ffb35c' }}>{failed} not sent</b></> : null}
      </span>
      {a.kind === 'ready' && a.me.role === 'sa' && (
        <a className="iconb demo" href="/demo.html" target="_blank" rel="noopener" title="Open the client demo (no login needed)">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M10 8.5v7l6-3.5z" fill="currentColor" /></svg>
          <span className="so-label">Demo</span>
        </a>)}
      {a.kind === 'ready' && <Bell userId={a.me.id} />}
      {a.kind !== 'loading' && a.kind !== 'signedOut' && <SignOutButton />}
    </div></header>
  );
}

function Bell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const list = useLiveQuery(() => db.notifications.orderBy('created_at').reverse().limit(40).toArray(), []) || [];
  const unread = list.filter((n) => !n.read_at && n.recipient_id === userId).length;
  const openPanel = async () => {
    setOpen(!open);
    if (!open && unread) {
      const ids = list.filter((n) => !n.read_at).map((n) => n.id);
      const at = new Date().toISOString();
      await db.notifications.bulkUpdate(ids.map((id) => ({ key: id, changes: { read_at: at } })));
      supabase.from('notifications').update({ read_at: at }).in('id', ids).then(() => {});
    }
  };
  return (
    <>
      <button className="iconb bell" onClick={openPanel} aria-label={`Notifications${unread ? `, ${unread} new` : ''}`}>
        <svg width="30" height="30" viewBox="0 0 24 24" fill="#f2c45a" stroke="#7a5212" strokeWidth="1.2"><path d="M12 3a2 2 0 0 0-2 2v.3C7.2 6.2 5.5 8.8 5.5 12v4L4 18h16l-1.5-2v-4c0-3.2-1.7-5.8-4.5-6.7V5a2 2 0 0 0-2-2z" /><circle cx="12" cy="20.5" r="1.8" /></svg>
        {unread ? <span className="badge">{unread}</span> : null}
      </button>
      {open && (
        <div className="notif" onClick={() => setOpen(false)}>
          {list.length ? list.map((n) => (
            <button key={n.id} className={n.read_at ? '' : 'un'} onClick={() => n.case_no && nav(`/case/${n.case_no}`)}>
              <b>{n.text}</b><br /><span className="sm mute">{fmtT(n.created_at)}</span>
            </button>
          )) : <p className="mute" style={{ padding: 14, margin: 0 }}>No notifications yet.</p>}
        </div>
      )}
    </>
  );
}

function NotConfigured() {
  return (
    <main className="solo"><div className="card act">
      <h2>MarineFix Remote is not connected to its database yet</h2>
      <p>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to the hosting settings (or to a <code>.env</code> file when running on a computer), then reload. See the README.</p>
    </div></main>
  );
}
