// Called by a Supabase Database Webhook on every new row in public.notifications.
// Sends a push notification to the recipient's devices, and an email for the
// important steps (new case, quote, PO, invoice, payout).
import webpush from 'npm:web-push@3';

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


const EMAIL_WORTHY = /^(New .* case|Quote ready|PO .* submitted|Case #\d+ approved|Invoice|Your earning|Payout|New company registration|Your company)/;

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) return json({ error: 'forbidden' }, 403);
  const { record: n } = await req.json();
  if (!n?.recipient_id) return json({ ok: true });
  const db = admin();
  const appUrl = Deno.env.get('APP_URL') || '';
  const url = n.case_no ? `/#/case/${n.case_no}` : '/';

  // push
  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (pub && priv) {
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com', pub, priv);
    const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', n.recipient_id);
    for (const s of subs || []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: 'MarineFix Remote', body: n.text, url }));
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      }
    }
  }

  // email
  if (EMAIL_WORTHY.test(n.text)) {
    const { data: c } = await db.from('profile_contacts').select('email').eq('id', n.recipient_id).maybeSingle();
    if (c?.email) {
      await sendEmail([c.email], `MarineFix Remote: ${n.text}`,
        `<p>${esc(n.text)}</p><p><a href="${esc(appUrl + url)}">Open MarineFix Remote</a></p>`).catch((e) => console.error(e));
    }
  }
  return json({ ok: true });
});
