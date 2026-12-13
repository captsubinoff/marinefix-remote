// Super admin emails a case invoice to the company's managers.

// ---- shared helpers (kept in this file so it can be pasted into the Supabase editor) ----
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Service-role client: bypasses row security, so only use after checking the caller. */
// Works with both the new secret keys and the legacy service_role key.
const serviceKey = () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
const admin = (): SupabaseClient =>
  createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), { auth: { persistSession: false } });

/** The signed-in caller's profile, or null. */
async function caller(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const a = admin();
  const { data } = await a.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await a.from('profiles').select('*').eq('id', data.user.id).eq('status', 'active').maybeSingle();
  return p as { id: string; role: string; full_name: string } | null;
}

/** Send an email through Resend (https://resend.com). Needs RESEND_API_KEY and MAIL_FROM secrets. */
async function sendEmail(to: string[], subject: string, html: string) {
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('MAIL_FROM');
  if (!key || !from || !to.length) return { skipped: true };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, html }),
  });
  if (!r.ok) throw new Error(`Email failed: ${r.status} ${await r.text()}`);
  return { sent: true };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
// ---- end helpers ----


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
