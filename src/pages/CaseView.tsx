import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { AttTile, AttViewer } from '../components/Attachment';
import { Chat } from '../components/Chat';
import { InvoiceEditor, InvoiceView } from '../components/Invoice';
import { Dialog, toast } from '../components/ui';
import { STEP_LABELS, stepIdx } from '../lib/constants';
import { fmtD, fmtT, hms, money } from '../lib/format';
import { invoiceTotals, expertShare } from '../lib/invoice';
import { supabase } from '../lib/supabase';
import type { Attachment, Case, Profile, Report } from '../lib/types';
import { db } from '../offline/db';
import { needsMe, statusFor, timerMs, useCaseByNo, useCompanies, useProfiles, useSettings, useTimerMs, useVessels, vesselLabel } from '../offline/hooks';
import { pullAll, rpc } from '../offline/sync';

export function CasePage() {
  const me = useMe();
  const no = Number(useParams().no);
  const c = useCaseByNo(no);
  const profiles = useProfiles();
  const vessels = useVessels();
  const settings = useSettings();
  const [dlg, setDlg] = useState<'report' | 'invoice' | 'viewInv' | 'experts' | 'sign' | null>(null);
  const [view, setView] = useState<Attachment | null>(null);
  const atts = useLiveQuery(() => (c ? db.attachments.where('case_id').equals(c.id).sortBy('n') : []), [c?.id]) || [];
  const log = useLiveQuery(() => (c ? db.log.where('case_id').equals(c.id).sortBy('id') : []), [c?.id]) || [];

  useEffect(() => { if (!c) void pullAll().catch(() => {}); }, [c]);
  if (!c) return <div className="empty">Case #{no} not found on this device yet. If you were just given access, it will appear once the app has synced.</div>;

  const si = stepIdx(c.status);
  const expert = profiles.find((p) => p.id === c.expert_id);
  const vName = vesselLabel(me, c, vessels);
  const vessel = vessels.find((v) => v.id === c.vessel_id);
  const visAtts = atts.filter((a) => !(me.role === 'expert' && a.kind === 'invoice'));
  const chatReady = si >= stepIdx('In chat');
  const steps = me.role === 'expert' ? STEP_LABELS.slice(0, 9) : STEP_LABELS;
  const cur = Math.min(si, me.role === 'expert' ? 8 : 99);
  const info: [string, ReactNode][] = [
    ['Case', `#${c.no}`], ['Category', c.category], ['Vessel', vName],
    ...(me.role !== 'expert' && vessel ? [['IMO', vessel.imo] as [string, string]] : []),
    ['Equipment', c.equipment], ['Equipment type', c.eq_type], ['Raised', fmtT(c.created_at)],
    ...(me.role !== 'expert' && expert ? [['Expert', expert.full_name] as [string, string]] : []),
    ...(c.quote ? [['Quote', quoteText(c, settings.currency)] as [string, string]] : []),
  ];

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}><Link to="/cases" className="sm">‹ Back to cases</Link><span className={`pill ${needsMe(me, c) ? 'p-new' : ''}`}>{statusFor(me, c)}</span></div>
      <h1 style={{ marginTop: 6 }}>#{c.no} {c.equipment}</h1>
      <div className="steps">{steps.map((l, i) => <span key={l} className={i < cur ? 'd' : i === cur ? 'c' : ''}>{l}</span>)}</div>
      <div className="cv">
        <div style={{ display: 'grid', gap: 14 }}>
          <ActionCard c={c} me={me} expert={expert} open={setDlg} />
          {chatReady ? <Chat c={c} me={me} atts={visAtts} profiles={profiles} vesselName={vName} onReport={() => setDlg('report')} /> : (
            <div className="card"><h3>Trouble report</h3>
              <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0' }}>{c.description}</p>
              <div className="row" style={{ marginTop: 10 }}>{visAtts.filter((a) => a.n > 1).map((a) => <AttTile key={a.id} a={a} onOpen={setView} />)}</div>
              <p className="sm mute" style={{ margin: '10px 0 0' }}>The chat room opens once the quote is approved and the ship presses Connect.</p>
            </div>
          )}
          {c.report && <div className="card"><h3>Final report</h3><ReportView r={c.report} /></div>}
        </div>
        <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div className="card"><div className="kv">{info.map(([k, v]) => <div key={k}><span>{k}</span>{v}</div>)}</div></div>
          {(c.timer_total_ms > 0 || c.timer_started_at) && <TimerCard c={c} />}
          <div className="card"><h3 style={{ marginBottom: 8 }}>Activity</h3>
            <div className="sm" style={{ display: 'grid', gap: 6, maxHeight: 260, overflow: 'auto' }}>
              {log.slice().reverse().map((l) => <div key={l.id}><span className="mute">{fmtT(l.created_at)}</span><br />{l.text}</div>)}
            </div></div>
        </div>
      </div>
      {dlg === 'report' && <ReportDialog c={c} onClose={() => setDlg(null)} />}
      {dlg === 'experts' && <Dialog title="Choose an expert" onClose={() => setDlg(null)}><ExpertList c={c} profiles={profiles} done={() => setDlg(null)} /></Dialog>}
      {(dlg === 'invoice' || dlg === 'viewInv') && <InvoiceDialogs c={c} mode={dlg} close={() => setDlg(null)} />}
      {dlg === 'sign' && <SignDialog c={c} me={me} onClose={() => setDlg(null)} />}
      {view && <AttViewer a={view} onClose={() => setView(null)} />}
    </>
  );
}

const quoteText = (c: Case, cur: string) => !c.quote ? '' : c.quote.mode === 'hour'
  ? `${money(c.quote.rate, cur)}/h, est. ${c.quote.hours} h (${money(c.quote.amount, cur)})`
  : `Fixed task price ${money(c.quote.amount, cur)}`;

function TimerCard({ c }: { c: Case }) {
  const ms = useTimerMs(c);
  return <div className="card"><span className="mute sm">Time on case</span><div style={{ font: "700 30px 'Barlow Condensed'" }}>{hms(ms)}</div></div>;
}

// ---------------------------------------------------------------- action card
function ActionCard({ c, me, expert, open }: { c: Case; me: Profile; expert?: Profile; open: (d: 'report' | 'invoice' | 'viewInv' | 'experts' | 'sign') => void }) {
  const s = c.status, r = me.role;
  const settings = useSettings();
  const payout = useLiveQuery(() => db.payouts.get(c.id), [c.id]);
  const billing = useLiveQuery(() => db.billing.get(c.id), [c.id]);
  const profiles = useProfiles();
  const A = (t: string, b: ReactNode) => <div className="card act"><h3>{t}</h3>{b}</div>;
  const go = async (fn: string, label: string, ok: string, args: Record<string, unknown> = {}) => {
    const res = await rpc(fn, { p_case: c.id, ...args }, label);
    toast(!res.ok ? res.error : 'queued' in res ? 'No signal. Will send automatically.' : ok);
  };
  const cur = settings.currency;

  if (r === 'sa') {
    if (s === 'New' || (s === 'Assigned' && !c.quote)) return A(s === 'New' ? 'Assign an expert' : "Waiting for the expert's quote", <ExpertList c={c} profiles={profiles} done={() => {}} />);
    if (s === 'Quoted') return A('Review the quote', <><p style={{ margin: '0 0 8px' }}>{expert?.full_name} quoted <b>{quoteText(c, cur)}</b>{c.quote?.note && <><br /><span className="sm mute">{c.quote.note}</span></>}</p>
      <div className="row"><button className="btn" onClick={() => go('send_quote', 'Send quote', 'Quote sent')}>Send quote to vessel and manager</button><button className="btn gh" onClick={() => open('experts')}>Change expert</button></div></>);
    if (s === 'Quote sent') return A('Waiting for PO', <p className="sm" style={{ margin: 0 }}>Vessel or manager needs to enter a PO number and billing address.</p>);
    if (s === 'PO submitted') return A('Approve the PO', <><div className="kv" style={{ marginBottom: 10 }}><div><span>PO number</span>{billing?.po?.no}</div><div><span>Client</span>{billing?.po?.client}</div><div><span>Billing address</span>{billing?.po?.a1} {billing?.po?.a2}</div><div><span>GSTIN</span>{billing?.po?.gstin || '–'}</div></div>
      <button className="btn" onClick={() => go('approve_po', 'Approve PO', 'Approved. The ship can now Connect.')}>Approve and enable Connect</button></>);
    if (s === 'Approved' || s === 'Connect requested') return A(s === 'Approved' ? 'Waiting for the ship to Connect' : 'Waiting for the expert to accept', <><p className="sm" style={{ margin: '0 0 8px' }}>Expert: {expert?.full_name} ({expert?.availability})</p><button className="btn gh" onClick={() => open('experts')}>Change expert</button></>);
    if (s === 'In chat') return A('Case in progress', <><p className="sm" style={{ margin: '0 0 8px' }}>You can comment in the chat at any time.</p><button className="btn gh" onClick={() => open('experts')}>Change expert</button></>);
    if (s === 'Resolved') return A(c.report ? 'Create the invoice' : 'Waiting for the final report', c.report
      ? <><p className="sm" style={{ margin: '0 0 8px' }}>Time logged {hms(timerMs(c))}. {quoteText(c, cur)}</p><div className="row"><button className="btn" onClick={() => open('invoice')}>Create invoice</button><button className="btn gh" onClick={() => open('report')}>Edit final report</button></div></>
      : <p className="sm" style={{ margin: 0 }}>The expert needs to submit the final report.</p>);
    if (s === 'Invoiced') return A('Invoice sent', <div className="row"><button className="btn b2" onClick={() => open('viewInv')}>View or download invoice</button><button className="btn gh" onClick={() => open('invoice')}>Edit invoice</button><button className="btn" onClick={() => go('mark_paid', 'Mark paid', 'Marked as paid')}>Mark as paid</button></div>);
    if (s === 'Paid') return A('Payment received', <><PayoutBox c={c} sa onSent={() => go('payout_sent', 'Payout sent', 'Expert asked to confirm receipt')} /><button className="btn b2" style={{ marginTop: 8 }} onClick={() => open('viewInv')}>View invoice</button></>);
  }

  if (r === 'expert') {
    if (s === 'Assigned') return A('Send your quote', <QuoteForm c={c} rate={settings.rate} cur={cur} />);
    if (s === 'Connect requested') return A('The ship wants to connect', <div className="row"><button className="btn" onClick={() => go('accept_connect', 'Accept', 'Chat opened')}>Accept and open chat</button>
      <AvailabilityToggle me={me} /></div>);
    if (s === 'In chat') return null;
    if (s === 'Resolved' && !c.report) return A('Write the final report', <><p className="sm" style={{ margin: '0 0 8px' }}>The case is resolved. Please submit the final report so it can be invoiced.</p><button className="btn" onClick={() => open('report')}>Final report</button></>);
    if (stepIdx(s) >= stepIdx('Resolved')) {
      return A('Case resolved', payout ? <PayoutBox c={c} onSign={() => open('sign')} /> : <><p style={{ margin: 0 }}>Your share: <b>{settings.share}%</b> of the billed amount.</p><p className="sm mute" style={{ margin: '4px 0 0' }}>Payment to you follows once the client has paid. Track it in Earnings.</p></>);
    }
    return A('Waiting', <p className="sm" style={{ margin: 0 }}>{s === 'Quoted' ? 'MarineFix Control is reviewing your quote.' : s === 'Quote sent' || s === 'PO submitted' ? "Waiting for the client's PO and approval." : 'Waiting for the ship to connect.'}</p>);
  }

  // ship and manager
  if (s === 'Quote sent') return A('Quote received', <><p style={{ margin: '0 0 8px' }}><b>{quoteText(c, cur)}</b></p><PoForm c={c} /></>);
  if (s === 'Approved' && r === 'ship') return A('Ready to connect', <><p className="sm" style={{ margin: '0 0 10px' }}>Your {c.category.toLowerCase()} expert is assigned. Press Connect to open the chat.</p>
    <button className="btn" style={{ minHeight: 56, fontSize: 20, padding: '0 34px' }} onClick={() => go('request_connect', 'Connect', 'Connecting you to your expert…')}>Connect</button></>);
  if (stepIdx(s) >= stepIdx('Resolved') && c.feedback_asked && !c.feedback && r === 'ship') return A('How did we do?', <p className="sm" style={{ margin: 0 }}>Please fill in the feedback form in the chat.</p>);
  const W: Record<string, string> = { New: 'MarineFix Control is assigning an expert.', Assigned: 'An expert is preparing a quote.', Quoted: 'Your quote is being prepared.', 'PO submitted': 'Your PO is being approved.', Approved: 'Waiting for the vessel to press Connect.', 'Connect requested': 'Connecting you to the expert…', 'In chat': 'Your expert is on the case in the chat.', Resolved: 'Case resolved. Invoice to follow.', Invoiced: 'Invoice issued. See it in the chat.', Paid: 'Paid. Thank you.' };
  return A(c._pending ? 'Waiting to send' : s, <><p className="sm" style={{ margin: 0 }}>{c._pending ? 'No signal yet. This case is saved on the device and will send automatically.' : W[s]}</p>
    {(s === 'Invoiced' || s === 'Paid') && <button className="btn b2" style={{ marginTop: 8 }} onClick={() => open('viewInv')}>View invoice</button>}</>);
}

function AvailabilityToggle({ me }: { me: Profile }) {
  const set = async (a: string) => { const r = await rpc('set_availability', { p_availability: a }, 'Availability'); if (!r.ok) toast(r.error); else await db.profiles.update(me.id, { availability: a as Profile['availability'] }); };
  return <button className="btn gh" onClick={() => set(me.availability === 'Active' ? 'Not available' : 'Active')}>{me.availability === 'Active' ? 'Mark me not available' : 'Mark me active'}</button>;
}

function QuoteForm({ c, rate, cur }: { c: Case; rate: number; cur: string }) {
  const [mode, setMode] = useState<'hour' | 'task'>('hour');
  const [h, setH] = useState('2'), [a, setA] = useState(''), [n, setN] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await rpc('submit_quote', { p_case: c.id, p_mode: mode, p_hours: +h || null, p_amount: +a || null, p_note: n }, 'Quote');
    toast(res.ok ? 'Quote sent to MarineFix Control' : res.error);
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
      <div className="row">
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" checked={mode === 'hour'} onChange={() => setMode('hour')} style={{ width: 'auto', minHeight: 0 }} />Per hour ({money(rate, cur)}/h)</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" checked={mode === 'task'} onChange={() => setMode('task')} style={{ width: 'auto', minHeight: 0 }} />By task</label>
      </div>
      <div className="grid2">
        <label>Estimated hours<input type="number" min="0.25" step="0.25" value={h} onChange={(e) => setH(e.target.value)} /></label>
        <label>Task price ({cur})<input type="number" min="0" step="1" value={a} onChange={(e) => setA(e.target.value)} placeholder="Only for by task" /></label>
      </div>
      <label>Note <small>optional</small><input value={n} onChange={(e) => setN(e.target.value)} placeholder="e.g. Includes review of drawings" /></label>
      <button className="btn">Send quote</button>
    </form>
  );
}

function PoForm({ c }: { c: Case }) {
  const company = useCompanies().find((x) => x.id === c.company_id);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const po = Object.fromEntries(['no', 'client', 'a1', 'a2', 'gstin', 'state', 'attn'].map((k) => [k, String(f.get(k) || '').trim()]));
    if (!po.no || !po.client || !po.a1) return toast('PO number, company and address are required');
    const res = await rpc('submit_po', { p_case: c.id, p_po: po }, 'PO');
    toast(!res.ok ? res.error : 'queued' in res ? 'No signal. PO will send automatically.' : 'PO submitted');
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
      <div className="grid2">
        <label>PO number<input name="no" required /></label>
        <label>Client company<input name="client" defaultValue={company?.name} required /></label>
        <label>Billing address line 1<input name="a1" defaultValue={company?.billing_a1} required /></label>
        <label>City, state, PIN<input name="a2" defaultValue={company?.billing_a2} /></label>
        <label>GSTIN <small>optional</small><input name="gstin" defaultValue={company?.gstin} /></label>
        <label>State / code <small>optional</small><input name="state" defaultValue={company?.state_code} placeholder="e.g. Maharashtra / 27" /></label>
      </div>
      <label>Attention<input name="attn" defaultValue="Technical Superintendent" /></label>
      <button className="btn">Submit PO and accept</button>
    </form>
  );
}

function ExpertList({ c, profiles, done }: { c: Case; profiles: Profile[]; done: () => void }) {
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) || [];
  const experts = profiles.filter((p) => p.role === 'expert' && p.status !== 'disabled');
  const same = experts.filter((p) => p.category === c.category), other = experts.filter((p) => p.category !== c.category);
  const assign = async (p: Profile) => {
    if (p.availability !== 'Active' && !confirm(`${p.full_name} is marked not available. Assign anyway?`)) return;
    const res = await rpc('assign_expert', { p_case: c.id, p_expert: p.id }, 'Assign expert');
    toast(res.ok ? `Assigned to ${p.full_name}` : res.error);
    if (res.ok) done();
  };
  const row = (p: Profile) => {
    const ct = contacts.find((x) => x.id === p.id);
    return (
      <div key={p.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', padding: '8px 0' }}>
        <div><b>{p.full_name}</b> <span className={`pill ${p.status === 'suspended' ? '' : p.availability === 'Active' ? 'p-ok' : ''}`}>{p.status === 'suspended' ? 'Suspended' : p.availability}</span>
          <br /><span className="sm mute">{p.category} · {ct?.email} · {ct?.phone}</span></div>
        <div className="row">
          {ct?.phone && <a className="btn gh sm" href={`tel:${ct.phone.replace(/\s/g, '')}`}>Call</a>}
          {p.status === 'active' && <button className="btn sm" disabled={c.expert_id === p.id} onClick={() => assign(p)}>{c.expert_id === p.id ? 'Assigned' : 'Assign'}</button>}
        </div>
      </div>
    );
  };
  return <>
    <p className="sm mute" style={{ margin: '0 0 8px' }}>{c.category} experts. Active experts can take the case now.</p>
    {same.map(row)}{!same.length && <p className="sm">No {c.category} experts yet. Invite one on the Experts page.</p>}
    {other.length > 0 && <details style={{ marginTop: 8 }}><summary className="sm">Other categories</summary>{other.map(row)}</details>}
  </>;
}

function PayoutBox({ c, sa, onSent, onSign }: { c: Case; sa?: boolean; onSent?: () => void; onSign?: () => void }) {
  const p = useLiveQuery(() => db.payouts.get(c.id), [c.id]);
  if (!p) return <p className="sm" style={{ margin: 0 }}>Payout record will appear shortly.</p>;
  return <>
    <p style={{ margin: '0 0 8px' }}>Expert share: <b>{money(p.amount, p.currency)}</b> ({p.share}%) · <span className={`pill ${p.status === 'Settled' ? 'p-ok' : ''}`}>{p.status}</span></p>
    {p.status === 'Settled' ? <p className="sm mute" style={{ margin: 0 }}>Received and signed by {p.signed_name} on {fmtD(p.signed_at!)}</p>
      : sa && p.status === 'Pending' ? <button className="btn" onClick={onSent}>Mark payout sent</button>
      : !sa && p.status === 'Sent' ? <button className="btn" onClick={onSign}>Confirm receipt with signature</button> : null}
  </>;
}

// ---------------------------------------------------------------- dialogs
function ReportView({ r }: { r: Report }) {
  return <div className="kv" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
    {([['Problem', r.problem], ['Root cause', r.cause], ['Action taken', r.action], ['Parts used', r.parts], ['Recommendations', r.recommendations]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><span>{k}</span><span style={{ whiteSpace: 'pre-wrap', color: 'var(--ink)' }}>{v}</span></div>)}
  </div>;
}

function ReportDialog({ c, onClose }: { c: Case; onClose: () => void }) {
  const r = c.report || { problem: c.description, cause: '', action: '', parts: '', recommendations: '' };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const rep = Object.fromEntries(['problem', 'cause', 'action', 'parts', 'recommendations'].map((k) => [k, String(f.get(k) || '').trim()]));
    const res = await rpc('submit_report', { p_case: c.id, p_report: rep }, 'Final report');
    toast(res.ok ? 'Final report saved' : res.error);
    if (res.ok) onClose();
  };
  return (
    <Dialog title={`Final report, case #${c.no}`} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        <label>Problem<textarea name="problem" defaultValue={r.problem} required /></label>
        <label>Root cause<textarea name="cause" defaultValue={r.cause} /></label>
        <label>Action taken<textarea name="action" defaultValue={r.action} required /></label>
        <label>Parts used <small>optional</small><input name="parts" defaultValue={r.parts} /></label>
        <label>Recommendations <small>optional</small><textarea name="recommendations" defaultValue={r.recommendations} /></label>
        <p className="sm mute" style={{ margin: 0 }}>Saved to the solved-case memory (without vessel details) to help with future cases.</p>
        <button className="btn">Save final report</button>
      </form>
    </Dialog>
  );
}

function InvoiceDialogs({ c, mode, close }: { c: Case; mode: 'invoice' | 'viewInv'; close: () => void }) {
  const me = useMe();
  const s = useSettings();
  const billing = useLiveQuery(() => db.billing.get(c.id), [c.id]);
  const vessel = useVessels().find((v) => v.id === c.vessel_id);
  const company = useCompanies().find((x) => x.id === c.company_id);
  if (mode === 'viewInv') return billing?.invoice ? <InvoiceView c={c} v={billing.invoice} s={s} canEmail={me.role === 'sa'} onClose={close} /> : null;
  if (billing === undefined) return null;
  return <InvoiceEditor c={c} billing={billing} vessel={vessel} company={company} s={s} timer={timerMs(c)} onClose={close}
    onSave={async (v) => {
      const res = await rpc('save_invoice', { p_case: c.id, p_invoice: v }, 'Invoice');
      if (!res.ok) return toast(res.error);
      toast(`Invoice saved. Total ${money(invoiceTotals(v).total, v.currency)}. Expert share ${money(expertShare(invoiceTotals(v).taxable, s.share), v.currency)}.`);
      await pullAll().catch(() => {});
      close();
    }} />;
}

function SignDialog({ c, me, onClose }: { c: Case; me: Profile; onClose: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [name, setName] = useState(me.full_name);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const el = cv.current!; const x = el.getContext('2d')!;
    el.width = el.clientWidth * 2; el.height = el.clientHeight * 2; x.scale(2, 2); x.lineWidth = 2.2; x.lineCap = 'round'; x.strokeStyle = '#0d1d29';
    let down = false;
    const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const d = (e: PointerEvent) => { down = true; const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); };
    const m = (e: PointerEvent) => { if (!down) return; const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); setDrawn(true); };
    const u = () => { down = false; };
    el.addEventListener('pointerdown', d); el.addEventListener('pointermove', m); addEventListener('pointerup', u);
    return () => { el.removeEventListener('pointerdown', d); el.removeEventListener('pointermove', m); removeEventListener('pointerup', u); };
  }, []);
  const submit = async () => {
    if (!drawn) return toast('Please sign in the box');
    const blob: Blob = await new Promise((r) => cv.current!.toBlob((b) => r(b!), 'image/png'));
    const path = `${me.id}/${c.id}.png`;
    const up = await supabase.storage.from('signatures').upload(path, blob, { upsert: true, contentType: 'image/png' });
    if (up.error) return toast(`Signature not saved: ${up.error.message}`);
    const res = await rpc('sign_payout', { p_case: c.id, p_name: name, p_signature_path: path }, 'Signature');
    toast(res.ok ? 'Receipt confirmed. Thank you.' : res.error);
    if (res.ok) onClose();
  };
  return (
    <Dialog title="Confirm payout received" onClose={onClose}>
      <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p className="sm" style={{ margin: '10px 0 4px' }}>Sign below</p>
      <canvas ref={cv} className="sigpad" />
      <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={submit}>Confirm and sign</button></div>
    </Dialog>
  );
}
