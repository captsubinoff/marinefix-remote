import { useEffect, useRef, useState, type ReactNode } from 'react';

// ---------- toast
let push: ((m: string) => void) | null = null;
export const toast = (m: string) => push?.(m);
export function Toaster() {
  const [msg, setMsg] = useState('');
  const [on, setOn] = useState(false);
  useEffect(() => {
    let h: ReturnType<typeof setTimeout>;
    push = (m) => { setMsg(m); setOn(true); clearTimeout(h); h = setTimeout(() => setOn(false), 2800); };
    return () => { push = null; };
  }, []);
  return <div className={`toast ${on ? 'on' : ''}`} role="status">{msg}</div>;
}

// ---------- icons
export const Icon = ({ d, size }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" width={size} height={size} dangerouslySetInnerHTML={{ __html: d }} />
);

// ---------- dialog
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const c = (e: Event) => { e.preventDefault(); onClose(); };
    d.addEventListener('cancel', c);
    return () => d.removeEventListener('cancel', c);
  }, [onClose]);
  return (
    <dialog ref={ref} style={wide ? { width: 'min(980px, calc(100% - 20px))' } : undefined}>
      <div className="dh"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></div>
      <div className="db">{children}</div>
    </dialog>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Pager({ total, page, per, set }: { total: number; page: number; per: number; set: (p: number) => void }) {
  const n = Math.ceil(total / per);
  if (n <= 1) return null;
  return (
    <div className="pager">
      <button className="btn gh sm" disabled={page === 0} onClick={() => set(page - 1)}>‹ Previous</button>
      <span className="sm">Page {page + 1} of {n}</span>
      <button className="btn gh sm" disabled={page >= n - 1} onClick={() => set(page + 1)}>Next ›</button>
    </div>
  );
}
