// Product constants carried over from the approved prototype.
export const CATEGORIES = ['Technical', 'Electrical', 'IT', 'Marine', 'Nav & Radio'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CAT_INFO: Record<Category, { d: string; icon: string }> = {
  Technical: { d: 'Engines, pumps, purifiers, compressors', icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>' },
  Electrical: { d: 'Generators, switchboards, motors', icon: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>' },
  IT: { d: 'VSAT, email, PCs, network', icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>' },
  Marine: { d: 'Deck, cargo, mooring, safety, hull', icon: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 12H3a9 9 0 0 0 18 0h-2M8 10h8"/>' },
  'Nav & Radio': { d: 'Radar, ECDIS, gyro, AIS, GMDSS', icon: '<path d="M12 13v8M8 21h8"/><circle cx="12" cy="11" r="2"/><path d="M8.5 7.5a5 5 0 0 0 0 7M15.5 7.5a5 5 0 0 1 0 7M5.6 4.6a9 9 0 0 0 0 12.8M18.4 4.6a9 9 0 0 1 0 12.8"/>' },
};

// Auto-suggest phrases while typing (per category, plus common replies).
export const SUGGESTIONS: Record<Category | 'any', string[]> = {
  Technical: ['Main engine', 'jacket cooling water temperature high', 'lube oil pressure low', 'purifier overflow alarm', 'air compressor not building pressure', 'exhaust gas temperature deviation', 'fuel injection', 'boiler flame failure', 'alarm code', 'readings attached'],
  Electrical: ['440 V switchboard', 'low insulation alarm', 'earth fault', 'generator not taking load', 'breaker tripping', 'AVR', 'synchronising failure', 'megger reading', 'motor overload', 'readings attached'],
  IT: ['VSAT down', 'ACU searching', 'modem no lock', 'email not syncing', 'ECDIS no GPS input', 'network switch', 'printer offline', 'restarted already', 'error message', 'screenshot attached'],
  Marine: ['mooring winch', 'hatch cover', 'cargo pump', 'ballast operation', 'lifeboat davit', 'fire detection alarm', 'hull damage', 'anchor windlass', 'steering gear', 'photo attached'],
  'Nav & Radio': ['gyro compass error', 'radar no targets', 'AIS not transmitting', 'ECDIS alarm', 'GMDSS', 'VHF / MF-HF radio', 'magnetron', 'VSWR alarm', 'echo sounder', 'screenshot attached'],
  any: ['Please advise', 'Done, no change', 'Will check and revert', 'Photo attached', 'See attachment no. ', 'Can we call now?', 'Problem solved, thank you'],
};

export const EQUIPMENT_TYPES = ['Main engine', 'Auxiliary engine / generator', 'Boiler', 'Purifier', 'Air compressor', 'Pumps', 'Steering gear', 'Refrigeration / AC', 'Switchboard / power distribution', 'Electric motors / starters', 'Automation / alarm system', 'Navigation (radar, ECDIS, gyro, AIS)', 'GMDSS / radio', 'VSAT / communications', 'IT / network / PCs', 'Deck machinery / cranes', 'Other'];

const EQ_GUESS: [string, string][] = [['main engine', 'Main engine'], ['generator', 'Auxiliary engine / generator'], ['boiler', 'Boiler'], ['purifier', 'Purifier'], ['compressor', 'Air compressor'], ['pump', 'Pumps'], ['steering', 'Steering gear'], ['switchboard', 'Switchboard / power distribution'], ['motor', 'Electric motors / starters'], ['radar', 'Navigation (radar, ECDIS, gyro, AIS)'], ['ecdis', 'Navigation (radar, ECDIS, gyro, AIS)'], ['gyro', 'Navigation (radar, ECDIS, gyro, AIS)'], ['ais', 'Navigation (radar, ECDIS, gyro, AIS)'], ['gmdss', 'GMDSS / radio'], ['vsat', 'VSAT / communications'], ['email', 'IT / network / PCs'], ['crane', 'Deck machinery / cranes']];
export function guessEqType(text: string): string {
  const t = text.toLowerCase();
  for (const [k, v] of EQ_GUESS) if (t.includes(k)) return v;
  return 'Other';
}

export const STEPS = ['New', 'Assigned', 'Quoted', 'Quote sent', 'PO submitted', 'Approved', 'Connect requested', 'In chat', 'Resolved', 'Invoiced', 'Paid'] as const;
export type CaseStatus = (typeof STEPS)[number];
export const STEP_LABELS = ['Raised', 'Assigned', 'Quoted', 'Offered', 'PO in', 'Approved', 'Connect', 'Chat', 'Resolved', 'Invoiced', 'Paid'];
export const stepIdx = (s: string) => STEPS.indexOf(s as CaseStatus);

export type Role = 'ship' | 'manager' | 'expert' | 'sa';
export const ROLE_LABEL: Record<Role, string> = { ship: 'Ship', manager: 'Manager', expert: 'Expert', sa: 'Super admin' };

export const SUPPLY_TYPES = ['Export of services (LUT)', 'Intra-state (CGST + SGST)', 'Inter-state (IGST)'] as const;
export const CURRENCIES = ['USD', 'INR', 'EUR', 'SGD'];
