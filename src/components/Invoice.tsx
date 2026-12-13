import { useState, type FormEvent } from 'react';
import { CURRENCIES, SUPPLY_TYPES } from '../lib/constants';
import { billableHours, fmtD, hms, num2 } from '../lib/format';
import { amountInWords, fyLabel, invoiceTotals, type Invoice, type InvoiceLine } from '../lib/invoice';
import type { Billing, Case, Company, Settings, Vessel } from '../lib/types';
import { Dialog, toast } from './ui';
import { supabase } from '../lib/supabase';

/** The tax invoice, laid out like Captain's model invoice (model-invoice.xlsx). */
export function InvoiceDoc({ c, v, s }: { c: Case; v: Invoice; s: Settings }) {
  const S = s.seller || {}, t = invoiceTotals(v), cur = v.currency;
  const due = new Date(new Date(v.date).getTime() + (+v.terms || 0) * 864e5);
  const th = { background: '#225a7e', color: '#fff' };
  return (
    <div className="inv">
      <img className="wm" src="/brand/watermark.webp" alt="" />
      <div className="hd"><img src="/brand/logo.webp" alt={S.name || 'Logo'} />
        <div className="seller"><b>{S.name}</b>{S.a1}<br />{S.a2}<br />GSTIN: {S.gstin} | PAN: {S.pan}<br />Tel: {S.tel} | {S.email}</div></div>
      <div className="ttl">TAX INVOICE</div><div className="line">{S.tagline}</div>
      <div className="two">
        <div><div className="bh">BILL TO</div><table><tbody>
          <tr><th>Client</th><td>{v.bill.client}</td></tr><tr><th>Address</th><td>{v.bill.a1}<br />{v.bill.a2}</td></tr>
          <tr><th>GSTIN</th><td>{v.bill.gstin}</td></tr><tr><th>State / Code</th><td>{v.bill.state}</td></tr><tr><th>Attention</th><td>{v.bill.attn}</td></tr></tbody></table></div>
        <div><div className="bh">INVOICE DETAILS</div><table><tbody>
          <tr><th>Invoice No.</th><td>{v.no || '(given on save)'}</td></tr><tr><th>Invoice Date</th><td>{fmtD(v.date)}</td></tr>
          <tr><th>Terms (days)</th><td>{v.terms}</td></tr><tr><th>Due Date</th><td>{fmtD(due)}</td></tr><tr><th>PO / Ref.</th><td>{v.po}</td></tr>
          <tr><th>Place of Supply</th><td>{v.place}</td></tr><tr><th>Supply Type</th><td>{v.supply}</td></tr><tr><th>Currency</th><td>{cur}</td></tr></tbody></table></div>
      </div>
      <div className="bh" style={{ marginTop: 10 }}>VESSEL / JOB DETAILS</div>
      <table><tbody><tr><th>Vessel Name</th><th>IMO No.</th><th>Flag</th><th>Port / Location</th><th>Service Period</th><th>Case</th></tr>
        <tr><td>{v.vessel.name}</td><td>{v.vessel.imo}</td><td>{v.vessel.flag}</td><td>{v.vessel.port}</td><td>{v.vessel.period}</td><td>#{c.no}</td></tr></tbody></table>
      <table style={{ marginTop: 10 }}><tbody>
        <tr>{['Sl.', 'Description of Service', 'SAC', 'Qty', 'Unit', `Rate (${cur})`, `Amount (${cur})`].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
        {v.lines.map((l, i) => <tr key={i}><td>{i + 1}</td><td>{l.d}</td><td>{l.sac}</td><td>{l.q}</td><td>{l.u}</td><td style={{ textAlign: 'right' }}>{num2(+l.r)}</td><td style={{ textAlign: 'right' }}>{num2((+l.q || 0) * (+l.r || 0))}</td></tr>)}
      </tbody></table>
      <div className="two">
        <div><b>Amount in words</b><br />{amountInWords(t.total, cur)}<br /><br />
          {v.supply === 'Export of services (LUT)' && <><b>Supply meant for export under LUT without payment of IGST. LUT ARN: {S.lut}</b><br /></>}
          Whether tax is payable on reverse charge: No</div>
        <table className="tot"><tbody>
          <tr><td>Sub-total</td><td>{num2(t.sub)}</td></tr><tr><td>Less: Discount</td><td>{num2(v.discount)}</td></tr>
          <tr><td><b>Taxable Value</b></td><td><b>{num2(t.taxable)}</b></td></tr>
          <tr><td>CGST @ {(+v.gst / 2).toFixed(1)}%</td><td>{num2(t.cg)}</td></tr><tr><td>SGST @ {(+v.gst / 2).toFixed(1)}%</td><td>{num2(t.cg)}</td></tr>
          <tr><td>IGST @ {(+v.gst).toFixed(1)}%</td><td>{num2(t.ig)}</td></tr><tr><td>Round Off</td><td>{num2(t.ro)}</td></tr>
          <tr className="gt"><td>GRAND TOTAL ({cur})</td><td>{num2(t.total)}</td></tr>
          {cur !== 'INR' && +v.fx ? <tr><td>Equivalent value in INR @ {v.fx}</td><td>{num2(t.inr)}</td></tr> : null}
        </tbody></table>
      </div>
      <div className="two">
        <div><div className="bh">BANK DETAILS</div><table><tbody>
          <tr><th>A/c Name</th><td>{S.acname}</td></tr><tr><th>Bank</th><td>{S.bank}</td></tr><tr><th>A/c No.</th><td>{S.acno}</td></tr>
          <tr><th>IFSC</th><td>{S.ifsc}</td></tr><tr><th>SWIFT</th><td>{S.swift}</td></tr><tr><th>UPI</th><td>{S.upi}</td></tr></tbody></table></div>
        <div><div className="bh">FOR {S.name}</div><div style={{ height: 70 }} /><div style={{ borderTop: '1px solid #333', paddingTop: 4 }}><b>Authorised Signatory</b><br />{S.sign}</div></div>
      </div>
      <div className="bh" style={{ marginTop: 10 }}>TERMS &amp; CONDITIONS</div>
      <ol style={{ margin: '6px 0', paddingLeft: 18, fontSize: 11 }}>
        <li>Payment due within the agreed terms from the invoice date by bank transfer to the account above.</li>
        <li>Hourly rates apply to logged troubleshooting time on the case; task prices are as quoted and accepted by PO.</li>
        <li>Interest at 18% p.a. may be charged on overdue amounts. Subject to {S.city} jurisdiction.</li>
      </ol>
      <div className="ft">Thanks for your service • {S.name}</div>
    </div>
  );
}

/** View the saved invoice; print or save as PDF; super admin can email it. */
export function InvoiceView({ c, v, s, canEmail, onClose }: { c: Case; v: Invoice; s: Settings; canEmail: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const email = async () => {
    setBusy(true);
    const { error } = await supabase.functions.invoke('email-invoice', { body: { case_id: c.id } });
    setBusy(false);
    toast(error ? `Email not sent: ${error.message}` : 'Invoice emailed to the company');
  };
  return (
    <Dialog title={`Invoice ${v.no || ''}`} onClose={onClose} wide>
      <div className="row"><button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
        {canEmail && <button className="btn b2" disabled={busy} onClick={email}>Email invoice</button>}</div>
      <div className="invwrap"><InvoiceDoc c={c} v={v} s={s} /></div>
    </Dialog>
  );
}

/** Super admin: create or edit the invoice for a resolved case. */
export function InvoiceEditor({ c, billing, vessel, company, s, timer, onSave, onClose }: {
  c: Case; billing: Billing | undefined; vessel: Vessel | undefined; company: Company | undefined; s: Settings; timer: number;
  onSave: (v: Invoice) => void; onClose: () => void;
}) {
  const po = billing?.po || {};
  const today = new Date();
  const [v, setV] = useState<Invoice>(() => billing?.invoice ? structuredClone(billing.invoice) : {
    no: '', date: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    terms: 30, po: po.no || '', place: po.state || company?.state_code || '', supply: 'Export of services (LUT)', currency: s.currency, gst: s.gst, fx: 0, discount: 0,
    bill: { client: po.client || company?.name || '', a1: po.a1 || company?.billing_a1 || '', a2: po.a2 || company?.billing_a2 || '', gstin: po.gstin || company?.gstin || '', state: po.state || company?.state_code || '', attn: po.attn || '' },
    vessel: { name: vessel?.name || '', imo: vessel?.imo || '', flag: vessel?.flag || '', port: 'At sea (remote)', period: `${fmtD(c.created_at)} to ${fmtD(c.updated_at)}` },
    lines: [c.quote?.mode === 'task'
      ? { d: `Remote ${c.category.toLowerCase()} troubleshooting support, ${c.equipment} (case #${c.no})`, sac: '998399', q: 1, u: 'Job', r: c.quote.amount }
      : { d: `Remote ${c.category.toLowerCase()} troubleshooting support, ${c.equipment} (case #${c.no}), logged time ${hms(timer)}`, sac: '998399', q: billableHours(timer), u: 'Hour', r: c.quote?.rate || s.rate }],
  });
  const [preview, setPreview] = useState(false);
  const set = (patch: Partial<Invoice>) => setV((x) => ({ ...x, ...patch }));
  const setLine = (i: number, k: keyof InvoiceLine, val: string) => setV((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: val } : l)) }));
  const F = (label: string, val: string | number, on: (s: string) => void, type = 'text') => <label key={label}>{label}<input type={type} value={val} onChange={(e) => on(e.target.value)} /></label>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const lines = v.lines.filter((l) => l.d || +l.r).map((l) => ({ ...l, q: +l.q || 0, r: +l.r || 0 }));
    if (!lines.length) return toast('Add at least one service line');
    onSave({ ...v, lines, terms: +v.terms || 0, gst: +v.gst || 0, fx: +v.fx || 0, discount: +v.discount || 0 });
  };
  if (preview) return <InvoiceView c={c} v={{ ...v, no: v.no || `${s.inv_prefix}/${fyLabel(new Date(v.date))}/…` }} s={s} canEmail={false} onClose={() => setPreview(false)} />;
  return (
    <Dialog title={`Invoice for case #${c.no}`} onClose={onClose} wide>
      <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
        <div className="grid2">
          {F('Invoice no. (blank = next number)', v.no || '', (x) => set({ no: x }))}
          {F('Invoice date', v.date, (x) => set({ date: x }), 'date')}
          {F('Terms (days)', v.terms, (x) => set({ terms: +x }), 'number')}
          {F('PO / Ref.', v.po, (x) => set({ po: x }))}
          {F('Place of supply', v.place, (x) => set({ place: x }))}
          <label>Supply type<select value={v.supply} onChange={(e) => set({ supply: e.target.value })}>{SUPPLY_TYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Currency<select value={v.currency} onChange={(e) => set({ currency: e.target.value })}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</select></label>
          {F('GST rate %', v.gst, (x) => set({ gst: +x }), 'number')}
          {F('Exchange rate (₹ per 1 unit)', v.fx, (x) => set({ fx: +x }), 'number')}
          {F('Discount', v.discount, (x) => set({ discount: +x }), 'number')}
        </div>
        <h3>Bill to</h3>
        <div className="grid2">
          {(['client', 'a1', 'a2', 'gstin', 'state', 'attn'] as const).map((k) => F({ client: 'Client', a1: 'Address line 1', a2: 'City, state, PIN', gstin: 'GSTIN', state: 'State / code', attn: 'Attention' }[k], v.bill[k], (x) => set({ bill: { ...v.bill, [k]: x } })))}
        </div>
        <h3>Vessel / job</h3>
        <div className="grid2">
          {(['name', 'imo', 'flag', 'port', 'period'] as const).map((k) => F({ name: 'Vessel name', imo: 'IMO no.', flag: 'Flag', port: 'Port / location', period: 'Service period' }[k], v.vessel[k], (x) => set({ vessel: { ...v.vessel, [k]: x } })))}
        </div>
        <h3>Services</h3>
        <div className="scroll"><table className="lines"><thead><tr><th>Description</th><th>SAC</th><th>Qty</th><th>Unit</th><th>Rate</th><th /></tr></thead><tbody>
          {v.lines.map((l, i) => (
            <tr key={i}>
              <td style={{ minWidth: 220 }}><input value={l.d} onChange={(e) => setLine(i, 'd', e.target.value)} /></td>
              <td style={{ width: 90 }}><input value={l.sac} onChange={(e) => setLine(i, 'sac', e.target.value)} /></td>
              <td style={{ width: 80 }}><input type="number" step="0.25" value={l.q} onChange={(e) => setLine(i, 'q', e.target.value)} /></td>
              <td style={{ width: 80 }}><input value={l.u} onChange={(e) => setLine(i, 'u', e.target.value)} /></td>
              <td style={{ width: 100 }}><input type="number" step="0.01" value={l.r} onChange={(e) => setLine(i, 'r', e.target.value)} /></td>
              <td><button type="button" className="btn gh sm" aria-label="Remove line" onClick={() => v.lines.length > 1 && set({ lines: v.lines.filter((_, j) => j !== i) })}>×</button></td>
            </tr>
          ))}
        </tbody></table></div>
        <button type="button" className="btn gh sm" onClick={() => set({ lines: [...v.lines, { d: '', sac: '998399', q: 1, u: 'Job', r: 0 }] })}>Add line</button>
        <p className="sm mute" style={{ margin: 0 }}>Grand total: {v.currency} {num2(invoiceTotals(v).total)}</p>
        <div className="row"><button className="btn">Save and post in chat</button><button type="button" className="btn b2" onClick={() => setPreview(true)}>Preview</button></div>
      </form>
    </Dialog>
  );
}
