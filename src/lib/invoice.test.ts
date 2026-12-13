import { describe, expect, it } from 'vitest';
import { amountInWords, expertShare, fyLabel, invoiceTotals } from './invoice';

const base = { lines: [{ d: 'x', sac: '998399', q: 2, u: 'Hour', r: 60 }], discount: 0, gst: 18, fx: 0, currency: 'USD' };

describe('invoice totals', () => {
  it('export under LUT has no GST', () => {
    const t = invoiceTotals({ ...base, supply: 'Export of services (LUT)' });
    expect(t).toMatchObject({ sub: 120, taxable: 120, cg: 0, ig: 0, total: 120 });
  });
  it('intra-state splits CGST and SGST', () => {
    const t = invoiceTotals({ ...base, supply: 'Intra-state (CGST + SGST)' });
    expect(t.cg).toBe(10.8);
    expect(t.total).toBe(141.6);
  });
  it('inter-state charges IGST and discount reduces taxable value', () => {
    const t = invoiceTotals({ ...base, discount: 20, supply: 'Inter-state (IGST)' });
    expect(t.taxable).toBe(100);
    expect(t.ig).toBe(18);
    expect(t.total).toBe(118);
  });
  it('INR rounds off to whole rupees', () => {
    const t = invoiceTotals({ ...base, currency: 'INR', lines: [{ d: 'x', sac: '', q: 1, u: 'Job', r: 1000.4 }], supply: 'Export of services (LUT)' });
    expect(t.ro).toBe(-0.4);
    expect(t.total).toBe(1000);
  });
  it('shows INR equivalent using the exchange rate', () => {
    expect(invoiceTotals({ ...base, fx: 83.5, supply: 'Export of services (LUT)' }).inr).toBe(10020);
  });
});

describe('helpers', () => {
  it('financial year runs April to March', () => {
    expect(fyLabel(new Date(2026, 11, 13))).toBe('2026-27');
    expect(fyLabel(new Date(2027, 2, 31))).toBe('2026-27');
    expect(fyLabel(new Date(2027, 3, 1))).toBe('2027-28');
  });
  it('amount in words', () => {
    expect(amountInWords(120, 'USD')).toBe('US Dollars One Hundred Twenty Only');
    expect(amountInWords(1234.5, 'INR')).toBe('Rupees One Thousand Two Hundred Thirty Four and Paise Fifty Only');
  });
  it('expert share', () => {
    expect(expertShare(120, 60)).toBe(72);
  });
});
