import Dexie, { type Table } from 'dexie';
import type { Attachment, Billing, Case, CaseLog, Company, Contact, Memory, Message, Notification, Payout, Profile, Settings, Vessel } from '../lib/types';

/** One queued change waiting for a connection. Replayed in order. */
export interface OutboxItem {
  id: string;
  op: 'rpc' | 'message' | 'upload';
  fn?: string;                       // rpc name
  args?: Record<string, unknown>;    // rpc args or message row
  upload?: { caseId: string; attId: string; msgId: string; kind: string; name: string; mime: string; blob: Blob; body: string; channel: string; senderId: string; role: string };
  label: string;                     // shown to the person ("Message", "New case", ...)
  created_at: number;
  tries: number;
  error?: string;                    // set when the server refused it (will not retry)
}

/** Everything this user may see, kept on the device so the app works with no signal. */
class MarineFixDB extends Dexie {
  profiles!: Table<Profile, string>;
  contacts!: Table<Contact, string>;
  companies!: Table<Company, string>;
  vessels!: Table<Vessel, string>;
  cases!: Table<Case, string>;
  billing!: Table<Billing, string>;
  attachments!: Table<Attachment, string>;
  messages!: Table<Message, string>;
  notifications!: Table<Notification, string>;
  payouts!: Table<Payout, string>;
  memory!: Table<Memory, string>;
  log!: Table<CaseLog, number>;
  settings!: Table<Settings, number>;
  outbox!: Table<OutboxItem, string>;
  files!: Table<{ path: string; blob: Blob; at: number }, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super('marinefix');
    this.version(1).stores({
      profiles: 'id, role, company_id, vessel_id',
      contacts: 'id',
      companies: 'id, status',
      vessels: 'id, imo, company_id',
      cases: 'id, no, status, vessel_id, company_id, expert_id, updated_at',
      billing: 'case_id',
      attachments: 'id, case_id, [case_id+n]',
      messages: 'id, case_id, [case_id+channel], created_at',
      notifications: 'id, created_at, read_at',
      payouts: 'case_id, expert_id',
      memory: 'case_id, category, eq_type',
      log: 'id, case_id',
      settings: 'id',
      outbox: 'id, created_at',
      files: 'path, at',
      meta: 'key',
    });
  }
}

export const db = new MarineFixDB();

/** Wipe local data, e.g. on sign out, so the next user of a shared ship PC sees nothing. */
export async function clearLocal() {
  await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });
}
