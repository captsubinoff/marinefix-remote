import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { uuid } from '../lib/format';
import type { Role } from '../lib/constants';
import type { Message } from '../lib/types';
import { db, type OutboxItem } from './db';

/*
 * Offline-first sync.
 *  - Reads always come from IndexedDB on the device (instant, works with no signal).
 *  - pullAll() fetches only rows changed since the last pull, per table.
 *  - Realtime pushes new rows into IndexedDB while online.
 *  - Writes go into the outbox and are sent in order as soon as there is a
 *    connection. Ids are created on the device, so a resend never duplicates.
 */

type Pullable = { table: string; local: keyof typeof db & string; key: string; cursor?: 'updated_at' | 'created_at' };
const PULL: Pullable[] = [
  { table: 'settings', local: 'settings', key: 'id', cursor: 'updated_at' },
  { table: 'profiles', local: 'profiles', key: 'id', cursor: 'updated_at' },
  { table: 'profile_contacts', local: 'contacts', key: 'id' },
  { table: 'companies', local: 'companies', key: 'id', cursor: 'updated_at' },
  { table: 'vessels', local: 'vessels', key: 'id', cursor: 'updated_at' },
  { table: 'cases', local: 'cases', key: 'id', cursor: 'updated_at' },
  { table: 'case_billing', local: 'billing', key: 'case_id', cursor: 'updated_at' },
  { table: 'attachments', local: 'attachments', key: 'id', cursor: 'updated_at' },
  { table: 'messages', local: 'messages', key: 'id', cursor: 'updated_at' },
  { table: 'notifications', local: 'notifications', key: 'id', cursor: 'updated_at' },
  { table: 'payouts', local: 'payouts', key: 'case_id', cursor: 'updated_at' },
  { table: 'case_memory', local: 'memory', key: 'case_id', cursor: 'updated_at' },
  { table: 'case_log', local: 'log', key: 'id', cursor: 'created_at' },
];

const PAGE = 1000;
let pulling: Promise<void> | null = null;

/** Fetch everything that changed since the last pull. Safe to call often. */
export function pullAll(): Promise<void> {
  if (!pulling) pulling = doPull().finally(() => { pulling = null; });
  return pulling;
}

async function doPull() {
  for (const p of PULL) {
    const cKey = 'cursor:' + p.table;
    const since = ((await db.meta.get(cKey))?.value as string) || '1970-01-01T00:00:00Z';
    for (;;) {
      let q = supabase.from(p.table).select('*');
      if (p.cursor) q = q.gt(p.cursor, since).order(p.cursor, { ascending: true }).limit(PAGE);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data || []) as Record<string, unknown>[];
      if (!p.cursor) {
        // small table without timestamps: replace it
        await (db[p.local] as any).clear();
        await (db[p.local] as any).bulkPut(rows);
        break;
      }
      if (rows.length) {
        await (db[p.local] as any).bulkPut(rows);
        await db.meta.put({ key: cKey, value: rows[rows.length - 1][p.cursor] });
      }
      if (rows.length < PAGE) break;
    }
  }
  await db.meta.put({ key: 'lastSync', value: Date.now() });
}

/** Rows that disappear from view (e.g. vessel transferred) need a full refresh now and then. */
export async function resetCursors() {
  await db.meta.where('key').startsWith('cursor:').delete();
}

// ---------------------------------------------------------------- realtime
let channel: RealtimeChannel | null = null;
const RT: [string, keyof typeof db & string][] = [
  ['cases', 'cases'], ['messages', 'messages'], ['notifications', 'notifications'],
  ['attachments', 'attachments'], ['case_billing', 'billing'], ['payouts', 'payouts'],
];

export function startRealtime(onNotification: (text: string) => void) {
  stopRealtime();
  channel = supabase.channel('mfr-live');
  for (const [table, local] of RT) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, async (ev) => {
      if (ev.eventType === 'DELETE') return;
      await (db[local] as any).put(ev.new);
      if (table === 'notifications' && ev.eventType === 'INSERT') onNotification((ev.new as { text: string }).text);
    });
  }
  channel.subscribe((status) => { if (status === 'SUBSCRIBED') pullAll().catch(() => {}); });
}
export function stopRealtime() {
  if (channel) supabase.removeChannel(channel);
  channel = null;
}

// ---------------------------------------------------------------- outbox
const listeners = new Set<() => void>();
export const onOutboxChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const changed = () => listeners.forEach((f) => f());

async function enqueue(item: Omit<OutboxItem, 'id' | 'created_at' | 'tries'>) {
  await db.outbox.put({ ...item, id: uuid(), created_at: Date.now(), tries: 0 });
  changed();
  void flush();
}

/** Queue a workflow step (a database function). Returns at once; sends when online. */
export async function rpc(fn: string, args: Record<string, unknown>, label: string) {
  if (navigator.onLine && !(await db.outbox.count())) {
    // fast path: try now so the person sees an error straight away
    const { data, error } = await supabase.rpc(fn, args);
    if (!error) { await absorb(fn, data); return { ok: true as const, data }; }
    if (!isNetworkError(error)) return { ok: false as const, error: error.message };
  }
  await enqueue({ op: 'rpc', fn, args, label });
  return { ok: true as const, queued: true };
}

/** Send a chat message. Shown at once; delivered when there is a connection. */
export async function sendMessage(me: { id: string; role: Role }, caseId: string, channelName: Message['channel'], body: string, voice = false) {
  const row: Message = {
    id: uuid(), case_id: caseId, channel: channelName, sender_id: me.id, sender_role: me.role, kind: 'text',
    body, attachment_n: null, voice, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), _pending: true,
  };
  await db.messages.put(row);
  const { _pending, ...send } = row;
  await enqueue({ op: 'message', args: send as unknown as Record<string, unknown>, label: 'Message' });
}

/** Attach a file (photo, video, voice note, document) to a case, optionally with a chat message. */
export async function attachFile(me: { id: string; role: Role }, caseId: string, blob: Blob, name: string, kind: string, body = '', channelName = 'main') {
  const attId = uuid(), msgId = uuid();
  const now = new Date().toISOString();
  // show it at once from the device copy
  const localPath = `local/${attId}`;
  await db.files.put({ path: localPath, blob, at: Date.now() });
  await db.attachments.put({ id: attId, case_id: caseId, n: 0, kind, name, storage_path: localPath, mime: blob.type, expert_visible: true, created_by: me.id, created_at: now, updated_at: now, _pending: true });
  if (channelName) await db.messages.put({ id: msgId, case_id: caseId, channel: channelName as Message['channel'], sender_id: me.id, sender_role: me.role, kind: 'text', body, attachment_n: null, voice: false, created_at: now, updated_at: now, _pending: true });
  await enqueue({ op: 'upload', upload: { caseId, attId, msgId, kind, name, mime: blob.type, blob, body, channel: channelName, senderId: me.id, role: me.role }, label: kind === 'audio' ? 'Voice note' : 'File' });
}

let flushing = false;
export async function flush(): Promise<void> {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (;;) {
      const item = (await db.outbox.orderBy('created_at').toArray()).find((x) => !x.error);
      if (!item) break;
      try {
        await sendOne(item);
        await db.outbox.delete(item.id);
      } catch (e) {
        if (isNetworkError(e)) { await db.outbox.update(item.id, { tries: item.tries + 1 }); break; }
        await db.outbox.update(item.id, { error: (e as Error).message || String(e) });  // refused: keep for the person to see
      }
      changed();
    }
  } finally {
    flushing = false;
    changed();
  }
  pullAll().catch(() => {});
}

async function sendOne(item: OutboxItem) {
  if (item.op === 'rpc') {
    const { data, error } = await supabase.rpc(item.fn!, item.args);
    if (error) throw error;
    await absorb(item.fn!, data);
  } else if (item.op === 'message') {
    const { error } = await supabase.from('messages').upsert(item.args!, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  } else if (item.op === 'upload') {
    const u = item.upload!;
    const safe = u.name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file';
    const path = `${u.caseId}/${u.attId}-${safe}`;
    const up = await supabase.storage.from('case-files').upload(path, u.blob, { contentType: u.mime || undefined, upsert: false });
    if (up.error && !/exists|Duplicate/i.test(up.error.message)) throw up.error;
    const { data: att, error } = await supabase.rpc('add_attachment', { p_id: u.attId, p_case: u.caseId, p_kind: u.kind, p_name: u.name, p_path: path, p_mime: u.mime });
    if (error) throw error;
    await db.files.put({ path, blob: u.blob, at: Date.now() });
    await db.files.delete(`local/${u.attId}`);
    await db.attachments.put(att);
    if (u.channel) {
      const { error: me } = await supabase.from('messages').upsert({
        id: u.msgId, case_id: u.caseId, channel: u.channel, sender_id: u.senderId,
        sender_role: u.role, kind: 'text', body: u.body, attachment_n: att.n,
      }, { onConflict: 'id', ignoreDuplicates: true });
      if (me) throw me;
    }
  }
}

/** Store a row returned by a workflow function. */
async function absorb(fn: string, data: unknown) {
  if (!data || typeof data !== 'object') return;
  const row = data as Record<string, unknown>;
  if ('no' in row && 'status' in row && 'vessel_ref' in row) await db.cases.put(row as any);
  else if (fn === 'add_vessel') await db.vessels.put(row as any);
}

export function isNetworkError(e: unknown) {
  const m = (e as { message?: string })?.message || String(e);
  return !navigator.onLine || /Failed to fetch|NetworkError|network|Load failed|fetch failed|timeout/i.test(m);
}

/** Get a file for display, from the device if we have it, else download and keep it. */
export async function fileBlob(path: string): Promise<Blob | null> {
  const hit = await db.files.get(path);
  if (hit) return hit.blob;
  if (path.startsWith('local/')) return null;
  const bucket = path.startsWith('sig:') ? 'signatures' : 'case-files';
  const { data, error } = await supabase.storage.from(bucket).download(path.replace(/^sig:/, ''));
  if (error || !data) return null;
  await db.files.put({ path, blob: data, at: Date.now() });
  return data;
}

/** Send queued changes whenever the connection comes back or the app is reopened. */
export function startAutoFlush() {
  const go = () => { void flush(); };
  addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') go(); });
  const t = setInterval(go, 20000);
  go();
  return () => { removeEventListener('online', go); clearInterval(t); };
}
