// Super admin invites an expert: creates their login and sends a set-password email.
import { admin, caller, cors, json } from '../_shared/util.ts';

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
