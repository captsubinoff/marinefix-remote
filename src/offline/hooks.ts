import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { stepIdx } from '../lib/constants';
import type { Case, Profile, Settings } from '../lib/types';
import { db } from './db';
import { fileBlob, onOutboxChange } from './sync';

export const DEFAULT_SETTINGS: Settings = { id: 1, rate: 60, share: 60, currency: 'USD', gst: 18, inv_prefix: 'MU', seller: {}, updated_at: '' };

export const useSettings = () => useLiveQuery(() => db.settings.get(1), []) || DEFAULT_SETTINGS;

/** All cases this user can see (the device only ever holds those). Newest activity first. */
export const useCases = () =>
  useLiveQuery(() => db.cases.orderBy('updated_at').reverse().toArray(), []) || [];

export const useCaseByNo = (no: number) => useLiveQuery(() => db.cases.where('no').equals(no).first(), [no]);

export const useProfiles = () => useLiveQuery(() => db.profiles.toArray(), []) || [];
export const useVessels = () => useLiveQuery(() => db.vessels.toArray(), []) || [];
export const useCompanies = () => useLiveQuery(() => db.companies.toArray(), []) || [];

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    addEventListener('online', a); addEventListener('offline', b);
    return () => { removeEventListener('online', a); removeEventListener('offline', b); };
  }, []);
  return on;
}

export function useOutbox() {
  const [, bump] = useState(0);
  useEffect(() => onOutboxChange(() => bump((x) => x + 1)), []);
  return useLiveQuery(() => db.outbox.orderBy('created_at').toArray(), []) || [];
}

/** Object URL for a stored file, loaded from the device or downloaded once. */
export function useFileUrl(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null, live = true;
    if (path) fileBlob(path).then((b) => { if (b && live) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [path]);
  return url;
}

/** Live-ticking timer value for a case. */
export function useTimerMs(c: Pick<Case, 'timer_total_ms' | 'timer_started_at'>) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!c.timer_started_at) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [c.timer_started_at]);
  return timerMs(c, now);
}
export const timerMs = (c: Pick<Case, 'timer_total_ms' | 'timer_started_at'>, now = Date.now()) =>
  (+c.timer_total_ms || 0) + (c.timer_started_at ? Math.max(0, now - new Date(c.timer_started_at).getTime()) : 0);

// ---------- role rules shared by screens
export const isResolved = (c: Case) => stepIdx(c.status) >= stepIdx('Resolved');
/** Experts never see billing progress after Resolved. */
export const statusFor = (me: Profile, c: Case) => (me.role === 'expert' && isResolved(c) ? 'Resolved' : c.status);

/** Vessel label: experts only ever get the masked reference. */
export function vesselLabel(me: Profile, c: Case, vessels: { id: string; name: string }[]) {
  if (me.role === 'expert') return 'Vessel ref ' + c.vessel_ref;
  return vessels.find((v) => v.id === c.vessel_id)?.name || 'Vessel';
}

export function needsMe(me: Profile, c: Case) {
  const r = me.role, s = c.status;
  if (r === 'sa') return ['New', 'Quoted', 'PO submitted', 'Invoiced'].includes(s) || (s === 'Resolved' && !!c.report);
  if (r === 'expert') return s === 'Assigned' || s === 'Connect requested' || (s === 'Resolved' && !c.report);
  return s === 'Quote sent' || (s === 'Approved' && r === 'ship') || (s !== 'In chat' && isResolved(c) && c.feedback_asked && !c.feedback && r === 'ship');
}
