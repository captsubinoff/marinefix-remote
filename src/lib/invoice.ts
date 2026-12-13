// Invoice maths, matching Captain's model invoice (model-invoice.xlsx) and the prototype.
export interface InvoiceLine { d: string; sac: string; q: number | string; u: string; r: number | string }
export interface Invoice {
  no?: string; date: string; terms: number; po: string; place: string; supply: string;
  currency: string; gst: number; fx: number; discount: number;
  bill: { client: string; a1: string; a2: string; gstin: string; state: string; attn: string };
  vessel: { name: string; imo: string; flag: string; port: string; period: string };
  lines: InvoiceLine[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function invoiceTotals(v: Pick<Invoice, 'lines' | 'discount' | 'gst' | 'supply' | 'currency' | 'fx'>) {
  const sub = v.lines.reduce((s, l) => s + (+l.q || 0) * (+l.r || 0), 0);
  const taxable = sub - (+v.discount || 0);
  const g = (+v.gst || 0) / 100;
  const cg = v.supply === 'Intra-state (CGST + SGST)' ? r2((taxable * g) / 2) : 0;
  const ig = v.supply === 'Inter-state (IGST)' ? r2(taxable * g) : 0;
  const pre = taxable + cg * 2 + ig;
  const ro = v.currency === 'INR' ? r2(Math.round(pre) - pre) : 0;
  const total = r2(pre + ro);
  return { sub, taxable, cg, ig, ro, total, inr: v.currency === 'INR' ? total : r2(total * (+v.fx || 0)) };
}

/** Indian financial year label: April 2026 to March 2027 is "2026-27". */
export function fyLabel(d: Date) {
  const y = d.getFullYear();
  const a = d.getMonth() >= 3 ? y : y - 1;
  return `${a}-${String(a + 1).slice(2)}`;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function w3(n: number) {
  let s = '';
  if (n >= 100) { s += ONES[Math.floor(n / 100)] + ' Hundred'; n %= 100; if (n) s += ' '; }
  if (n >= 20) { s += TENS[Math.floor(n / 10)]; if (n % 10) s += ' ' + ONES[n % 10]; } else if (n) s += ONES[n];
  return s;
}
const CUR_WORDS: Record<string, [string, string]> = { USD: ['US Dollars', 'Cents'], INR: ['Rupees', 'Paise'], EUR: ['Euros', 'Cents'], SGD: ['Singapore Dollars', 'Cents'] };

/** Amount in words for the invoice, e.g. "US Dollars One Hundred Twenty Only". */
export function amountInWords(x: number, cur: string) {
  const n = Math.floor(x), c = Math.round((x - n) * 100);
  let r = n, s = '';
  for (const [v, l] of [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand'], [1, '']] as [number, string][]) {
    const q = Math.floor(r / v);
    if (q) { s += (s ? ' ' : '') + w3(q) + (l ? ' ' + l : ''); r %= v; }
  }
  const nm = CUR_WORDS[cur] || [cur, 'Cents'];
  return `${nm[0]} ${s || 'Zero'}${c ? ` and ${nm[1]} ${w3(c)}` : ''} Only`;
}

/** The expert's earning: their % share of the taxable value. */
export const expertShare = (taxable: number, sharePct: number) => r2((taxable * sharePct) / 100);
