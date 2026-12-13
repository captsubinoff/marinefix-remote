// Super admin invites an expert: creates their login and sends a set-password email.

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


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const me = await caller(req);
  if (me?.role !== 'sa') return json({ error: 'Super admin only' }, 403);
  const { name, email, phone, category } = await req.json();
  if (!name || !email || !['Technical', 'Electrical', 'IT', 'Marine'].includes(category)) return json({ error: 'Name, email and category are required' }, 400);
  const db = admin();
  const { data, error } = await db.auth.admin.inviteUserByEmail(String(email).trim(), { redirectTo: Deno.env.get('APP_URL') || undefined });
  if (error) return json({ error: error.message }, 400);
  const { error: e2 } = await db.rpc('create_expert_profile', { p_user: data.user.id, p_name: name, p_category: category, p_email: email, p_phone: phone || '' });
  if (e2) return json({ error: e2.message }, 400);
  return json({ ok: true, id: data.user.id });
});
