// Called by a Supabase Database Webhook on every new row in public.notifications.
// Sends a push notification to the recipient's devices, and an email for the
// important steps (new case, quote, PO, invoice, payout).
import webpush from 'npm:web-push@3';
import { admin, esc, json, sendEmail } from '../_shared/util.ts';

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
