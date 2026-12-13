import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { toast } from '../components/ui';
import { resetCursors } from '../offline/sync';

/** After sign-up: register a company (managers) or join a vessel with a code (crew). */
export function Onboarding({ rejoin }: { rejoin?: boolean }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const chosen = auth.kind === 'noProfile' ? (auth.session.user.user_metadata?.account_type as string | undefined) : undefined;
  const [show, setShow] = useState<'company' | 'ship' | 'both'>(chosen === 'company' || chosen === 'ship' ? chosen : 'both');
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) return toast(error.message);
    toast(ok);
    await resetCursors();
    await auth.refresh();
  };
  const val = (f: HTMLFormElement, n: string) => (f.elements.namedItem(n) as HTMLInputElement).value.trim();

  const company = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget;
    run('register_company', { p_full_name: val(f, 'name'), p_title: val(f, 'title'), p_phone: val(f, 'phone'), p_company: val(f, 'company'), p_a1: val(f, 'a1'), p_a2: val(f, 'a2'), p_gstin: val(f, 'gstin'), p_state: val(f, 'state') }, 'Company registered. MarineFix Control will approve it.');
  };
  const join = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget;
    run('join_vessel', { p_code: val(f, 'code'), p_full_name: val(f, 'name'), p_rank: val(f, 'rank'), p_phone: val(f, 'phone') }, 'You have joined the vessel.');
  };

  const joinForm = (
    <form className="card" onSubmit={join} style={{ display: 'grid', gap: 10 }}>
      <h2>{rejoin ? 'Join your vessel' : 'Join a vessel'}</h2>
      <p className="sm mute" style={{ margin: 0 }}>For ship's crew. Ask your company's manager for your vessel's 6-character join code.</p>
      {!rejoin && <><label>Your name<input name="name" required /></label><label>Rank<input name="rank" placeholder="e.g. Chief Engineer" required /></label><label>Phone <small>optional</small><input name="phone" /></label></>}
      <label>Join code<input name="code" maxLength={6} minLength={6} required placeholder="K7Q2MX" style={{ textTransform: 'uppercase', fontSize: 22, letterSpacing: 3 }} /></label>
      <button className="btn" disabled={busy}>Join vessel</button>
    </form>
  );
  if (rejoin) return <div style={{ maxWidth: 560 }}>{joinForm}</div>;

  const companyForm = (
    <form className="card" onSubmit={company} style={{ display: 'grid', gap: 10 }}>
      <h2>Register your company</h2>
      <p className="sm mute" style={{ margin: 0 }}>For managers and superintendents ashore. MarineFix Control approves each company once.</p>
      <label>Your name<input name="name" required /></label>
      <label>Your title<input name="title" placeholder="e.g. Technical Superintendent" /></label>
      <label>Phone<input name="phone" required /></label>
      <label>Company name<input name="company" required /></label>
      <label>Billing address<input name="a1" required /></label>
      <label>City, state, PIN<input name="a2" /></label>
      <div className="grid2"><label>GSTIN <small>optional</small><input name="gstin" /></label><label>State / code<input name="state" placeholder="Maharashtra / 27" /></label></div>
      <button className="btn" disabled={busy}>Register company</button>
    </form>
  );
  const other = show === 'company' ? 'ship' : 'company';

  return (
    <>
      <h1>{show === 'company' ? 'Register your company' : show === 'ship' ? 'Join your vessel' : 'Join MarineFix Remote'}</h1>
      <p className="mute" style={{ margin: '6px 0 16px' }}>{show === 'ship' ? "Enter your details and the 6-character join code from your company's manager." : show === 'company' ? 'Once MarineFix Control approves your company, you can add your vessels and give each crew a join code.' : 'Companies register first. The manager then adds each vessel by IMO and gives the crew a join code.'}</p>
      {show === 'both'
        ? <div className="grid2" style={{ alignItems: 'start' }}>{companyForm}{joinForm}</div>
        : <div style={{ maxWidth: 560 }}>{show === 'company' ? companyForm : joinForm}</div>}
      {show !== 'both' && <p className="sm"><button className="btn gh sm" onClick={() => setShow(other)}>{other === 'ship' ? "I'm ship's crew instead" : "I'm registering a company instead"}</button></p>}
    </>
  );
}
