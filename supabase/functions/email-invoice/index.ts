// Super admin emails a case invoice to the company's managers.
import { admin, caller, cors, esc, json, sendEmail } from '../_shared/util.ts';

const n2 = (n: number) => (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const me = await caller(req);
  if (me?.role !== 'sa') return json({ error: 'Super admin only' }, 403);
  const { case_id } = await req.json();
  const db = admin();
  const { data: c } = await db.from('cases').select('*').eq('id', case_id).single();
  const { data: b } = await db.from('case_billing').select('*').eq('case_id', case_id).single();
  if (!c || !b?.invoice) return json({ error: 'No invoice for this case' }, 400);
  const { data: mgrs } = await db.from('profiles').select('id').eq('company_id', c.company_id).eq('role', 'manager').eq('status', 'active');
  const { data: contacts } = await db.from('profile_contacts').select('email').in('id', (mgrs || []).map((m) => m.id));
  const to = (contacts || []).map((x) => x.email).filter(Boolean);
  if (!to.length) return json({ error: 'The company has no manager email on file' }, 400);
  const v = b.invoice;
  const sub = v.lines.reduce((s: number, l: { q: number; r: number }) => s + l.q * l.r, 0);
  const taxable = sub - (+v.discount || 0);
  const g = (+v.gst || 0) / 100;
  const tax = v.supply === 'Intra-state (CGST + SGST)' || v.supply === 'Inter-state (IGST)' ? taxable * g : 0;
  const total = v.currency === 'INR' ? Math.round(taxable + tax) : Math.round((taxable + tax) * 100) / 100;
  const html = `<p>Dear ${esc(v.bill?.attn || 'Sir/Madam')},</p>
<p>Please find below invoice <b>${esc(v.no)}</b> for case #${c.no} (${esc(c.equipment)}), vessel ${esc(v.vessel?.name)} (IMO ${esc(v.vessel?.imo)}).</p>
<table cellpadding="6" style="border-collapse:collapse;border:1px solid #ccc">
${v.lines.map((l: { d: string; q: number; u: string; r: number }) => `<tr><td>${esc(l.d)}</td><td>${l.q} ${esc(l.u)}</td><td align="right">${n2(l.q * l.r)}</td></tr>`).join('')}
<tr><td colspan="2"><b>Grand total (${esc(v.currency)})</b></td><td align="right"><b>${n2(total)}</b></td></tr></table>
<p>PO / Ref: ${esc(v.po)} · Terms: ${esc(v.terms)} days.</p>
<p>The full tax invoice can be viewed and downloaded as PDF in MarineFix Remote: <a href="${esc((Deno.env.get('APP_URL') || '') + '/#/case/' + c.no)}">open case #${c.no}</a>.</p>`;
  try { await sendEmail(to, `Invoice ${v.no} for case #${c.no}`, html); } catch (e) { return json({ error: (e as Error).message }, 502); }
  await db.from('case_log').insert({ case_id, text: `Invoice ${v.no} emailed to ${to.join(', ')}`, expert_visible: false });
  return json({ ok: true });
});
