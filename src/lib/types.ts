import type { Category, Role } from './constants';
import type { Invoice } from './invoice';

// Row shapes as stored in Supabase (and mirrored offline in IndexedDB).
export interface Profile {
  id: string; role: Role; full_name: string; title: string;
  company_id: string | null; vessel_id: string | null; category: Category | null;
  availability: 'Active' | 'Not available'; status: 'active' | 'suspended' | 'disabled';
  updated_at: string;
}
export interface Contact { id: string; email: string; phone: string }
export interface Company {
  id: string; name: string; billing_a1: string; billing_a2: string; gstin: string; state_code: string;
  email: string; phone: string; status: 'Pending' | 'Approved' | 'Rejected' | 'Disabled'; created_at: string; updated_at: string;
}
export interface Vessel { id: string; imo: string; name: string; flag: string; company_id: string; join_code: string; updated_at: string }
export interface Quote { mode: 'hour' | 'task'; hours: number; rate: number; amount: number; note: string }
export interface Report { problem: string; cause: string; action: string; parts?: string; recommendations?: string }
export interface Case {
  id: string; no: number | null; category: Category; equipment: string; eq_type: string; description: string;
  status: string; vessel_id: string; company_id: string; vessel_ref: string;
  raised_by: string; raised_by_role: Role; expert_id: string | null; quote: Quote | null;
  timer_total_ms: number; timer_started_at: string | null; report: Report | null;
  feedback_asked: boolean; feedback: { stars: number; text: string } | null;
  created_at: string; updated_at: string;
  /** set on the device while the case waits in the offline queue */
  _pending?: boolean;
}
export interface Billing { case_id: string; po: Record<string, string> | null; invoice: Invoice | null; invoice_no: string | null; paid_at: string | null; updated_at: string }
export interface Attachment {
  id: string; case_id: string; n: number; kind: string; name: string; storage_path: string | null;
  mime: string; expert_visible: boolean; created_by: string; created_at: string; updated_at: string;
  _pending?: boolean;
}
export interface Message {
  id: string; case_id: string; channel: 'main' | 'mgr' | 'sa'; sender_id: string | null; sender_role: Role | null;
  kind: 'text' | 'sys' | 'fb'; body: string; attachment_n: number | null; voice: boolean;
  created_at: string; updated_at: string; _pending?: boolean;
}
export interface Notification { id: string; recipient_id: string; case_id: string | null; case_no: number | null; text: string; read_at: string | null; created_at: string; updated_at: string }
export interface Payout { case_id: string; expert_id: string; amount: number; share: number; currency: string; status: 'Pending' | 'Sent' | 'Settled'; signed_name: string | null; signature_path: string | null; signed_at: string | null; updated_at: string }
export interface Memory { case_id: string; case_no: number; category: Category; eq_type: string; equipment: string; problem: string; cause: string; action: string; keywords: string[]; updated_at: string }
export interface CaseLog { id: number; case_id: string; text: string; created_at: string }
export interface Seller { [k: string]: string }
export interface Settings { id: 1; rate: number; share: number; currency: string; gst: number; inv_prefix: string; seller: Seller; updated_at: string }
