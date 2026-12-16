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
  try {
    const me = await caller(req);
    if (me?.role !== 'sa') return json({ error: 'Only the super admin can invite experts. Please sign out and in again.' }, 403);
    const { name, email: rawEmail, phone, category } = await req.json();
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!name || !email || !['Technical', 'Electrical', 'IT', 'Marine', 'Nav & Radio'].includes(category)) return json({ error: 'Name, email and category are required' }, 400);
    const db = admin();
    // Where the link should land: APP_URL secret if set, otherwise the site the super admin is using.
    const redirectTo = Deno.env.get('APP_URL') || req.headers.get('origin') || undefined;

    // Make a one-time sign-in link without depending on Supabase's own mailer (which only
    // reaches project team members until custom email is set up). The super admin can share it.
    let { data, error } = await db.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo, data: { needs_password: true, full_name: name } } });
    let again = false, linkType = 'invite';
    if (error && /already|registered|exists/i.test(error.message)) {
      // Already invited before (for example the first link expired): make a fresh link for the same expert.
      linkType = 'magiclink';
      ({ data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo } }));
      if (error) return json({ error: error.message }, 400);
      const { data: p } = await db.from('profiles').select('role').eq('id', data!.user!.id).maybeSingle();
      if (p && p.role !== 'expert') return json({ error: 'This email already belongs to a company or ship account. Use a different email for the expert.' }, 400);
      if (p) again = true;
    }
    if (error) return json({ error: error.message }, 400);
    // Share a link to OUR welcome page carrying the token, not Supabase's one-time verify URL:
    // WhatsApp/email link previews open URLs automatically, which used up the one-time link
    // before the expert tapped it. The welcome page only uses the token when the expert taps Continue.
    const user = data!.user!;
    const site = (redirectTo || '').replace(/\/+$/, '');
    const link = `${site}/#/welcome?th=${encodeURIComponent(data!.properties!.hashed_token)}&ty=${linkType}`;
    if (!again) {
      const { error: e2 } = await db.rpc('create_expert_profile', { p_user: user.id, p_name: name, p_category: category, p_email: email, p_phone: phone || '' });
      if (e2) return json({ error: e2.message }, 400);
    }
    let emailed = false;
    try {
      const r = await sendEmail([email], 'Your MarineFix Remote expert account',
        `<p>Hello ${esc(name)},</p><p>You have been invited as a ${esc(category)} expert on MarineFix Remote.</p>` +
        `<p><a href="${esc(link)}">Open MarineFix Remote and set your password</a></p><p>This link works once.</p>`);
      emailed = !!(r as { sent?: boolean }).sent;
    } catch (_) { /* the super admin can still share the link */ }
    return json({ ok: true, id: user.id, link, emailed, again });
  } catch (e) {
    return json({ error: (e as Error).message || String(e) }, 500);
  }
});
