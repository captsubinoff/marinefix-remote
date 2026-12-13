export const fmtT = (t: string | number | Date) =>
  new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtD = (t: string | number | Date) =>
  new Date(t).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtTime = (t: string | number | Date) =>
  new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};
export const num2 = (n: number) =>
  (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number, cur: string) => `${cur} ${num2(n)}`;
/** Billable hours from logged time: rounded up to the next quarter hour, minimum 0.25 h. */
export const billableHours = (ms: number) => Math.max(0.25, Math.ceil(ms / 9e5) / 4);
export const uuid = () => crypto.randomUUID();
