const STORAGE_KEY_PLANNING = 'dbcl_recovery_planning_store_v2';
const STORAGE_KEY_ROLE = 'dbcl_recovery_active_role_v2';

export const STANDARD_UNIT_ORDER = ['HISS', 'PANI', 'ROHT', 'REWA', 'FARI'];

export const MONTHS = [
  { value: '04', short: 'Apr', label: 'April' },
  { value: '05', short: 'May', label: 'May' },
  { value: '06', short: 'Jun', label: 'June' },
  { value: '07', short: 'Jul', label: 'July' },
  { value: '08', short: 'Aug', label: 'August' },
  { value: '09', short: 'Sep', label: 'September' },
  { value: '10', short: 'Oct', label: 'October' },
  { value: '11', short: 'Nov', label: 'November' },
  { value: '12', short: 'Dec', label: 'December' },
  { value: '01', short: 'Jan', label: 'January' },
  { value: '02', short: 'Feb', label: 'February' },
  { value: '03', short: 'Mar', label: 'March' },
];

export const YEARS = ['2024', '2025', '2026', '2027', '2028', '2029', '2030'];

/**
 * Financial Year runs Apr YYYY to Mar (YYYY+1), starting with April of the same year.
 */
export function getFinancialYearStart(year, month) {
  const y = Number(year) || 2026;
  const m = Number(month) || 4;
  return String(m >= 4 ? y : y - 1);
}

export function formatFinancialYearLabel(fyStartYear) {
  const y = Number(fyStartYear) || 2026;
  const nextShort = String(y + 1).slice(-2);
  return `FY ${y}-${nextShort}`;
}

export function getFinancialYearMonths(fyStartYear) {
  const y = Number(fyStartYear) || 2026;
  return MONTHS.map((m) => {
    const calYear = Number(m.value) >= 4 ? String(y) : String(y + 1);
    return {
      monthKey: `${calYear}-${m.value}`,
      year: calYear,
      month: m.value,
      short: m.short,
      label: `${m.label} ${calYear}`,
      shortLabel: `${m.short} ${calYear}`,
    };
  });
}

export function getMonthKey(year, month) {
  return `${year}-${month}`;
}

export function formatMonthShortYear(year, month) {
  const m = MONTHS.find((x) => x.value === month);
  const short = m ? m.short : month;
  return `${short}'${String(year).slice(-2)}`;
}

export function formatMonthFullYear(year, month) {
  const m = MONTHS.find((x) => x.value === month);
  return `${m ? m.label : month} ${year}`;
}

export function getCategoryFromType(typeKey) {
  return String(typeKey || '').trim().toUpperCase() === 'GOVT' ? 'GOVT' : 'COMM';
}

export function getPartyPlanKey(busiArea, category, customer) {
  return `${busiArea || 'N/A'}__${category}__${customer}`
    .replace(/[^A-Za-z0-9_ .-]/g, '_')
    .slice(0, 120);
}

export function createEmptyUnitTargets() {
  return {
    HISS: { commTarget: 0, govtTarget: 0, slab1: 0, slab2: 0, slab3: 0 },
    PANI: { commTarget: 0, govtTarget: 0, slab1: 0, slab2: 0, slab3: 0 },
    ROHT: { commTarget: 0, govtTarget: 0, slab1: 0, slab2: 0, slab3: 0 },
    REWA: { commTarget: 0, govtTarget: 0, slab1: 0, slab2: 0, slab3: 0 },
    FARI: { commTarget: 0, govtTarget: 0, slab1: 0, slab2: 0, slab3: 0 },
  };
}

export function getDefaultStore() {
  return {
    superAdminPin: '1234',
    adminPin: '5678',
    // Rights managed exclusively by Super Admin:
    // planEditMode: 'allowlist' | 'all' | 'none'
    rights: {
      planEditMode: 'all', // Super Admin can restrict to 'allowlist' or 'none' or toggle individuals
      execPlanRights: {}, // { [execName]: boolean }
      execPins: { DEFAULT: '1111' }, // Individual or shared executive passcode
      adminUsers: ['Unit Admin'], // Delegated Admin names allowed to edit Targets
      allowExecActualEdit: false, // Actual Collection updates from Daily Collection Excel or Super Admin
    },
    // Month-scoped targets, party plans & billing: { '2026-12': { byUnit, partyPlans, billingByPlanKey, lastDailyUpload, lastBillingUpload } }
    months: {},
  };
}

export function loadPlanningStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PLANNING);
    if (!raw) return getDefaultStore();
    const parsed = JSON.parse(raw);
    const def = getDefaultStore();
    return {
      ...def,
      ...parsed,
      rights: {
        ...def.rights,
        ...(parsed.rights || {}),
        execPlanRights: { ...(parsed.rights?.execPlanRights || {}) },
        execPins: { DEFAULT: '1111', ...(parsed.rights?.execPins || {}) },
        adminUsers: Array.isArray(parsed.rights?.adminUsers)
          ? parsed.rights.adminUsers
          : def.rights.adminUsers,
      },
      months: parsed.months || {},
    };
  } catch {
    return getDefaultStore();
  }
}

export function savePlanningStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY_PLANNING, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function getMonthBucket(store, monthKey) {
  const existing = store.months?.[monthKey];
  if (existing) {
    return {
      byUnit: { ...createEmptyUnitTargets(), ...(existing.byUnit || {}) },
      partyPlans: existing.partyPlans || {},
      billingByPlanKey: existing.billingByPlanKey || null,
      billingSalesMetaByPlanKey: existing.billingSalesMetaByPlanKey || null,
      lastDailyUpload: existing.lastDailyUpload || null,
      lastBillingUpload: existing.lastBillingUpload || null,
    };
  }
  return {
    byUnit: createEmptyUnitTargets(),
    partyPlans: {},
    billingByPlanKey: null,
    billingSalesMetaByPlanKey: null,
    lastDailyUpload: null,
    lastBillingUpload: null,
  };
}

export function hasExecPlanEditRight(rights, execName) {
  if (!execName) return false;
  if (rights.planEditMode === 'none') return false;
  if (rights.planEditMode === 'all') {
    // Even in 'all' mode, explicit false overrides to remove right for that executive
    return rights.execPlanRights?.[execName] !== false;
  }
  // 'allowlist' mode: only explicit true grants right
  return rights.execPlanRights?.[execName] === true;
}

export function getExecExpectedPin(rights, execName) {
  const pins = rights?.execPins || {};
  if (execName && pins[execName]) return String(pins[execName]);
  return String(pins.DEFAULT || '1111');
}

export function loadRoleState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ROLE);
    return raw ? JSON.parse(raw) : { role: 'viewer', executiveName: '', adminName: '' };
  } catch {
    return { role: 'viewer', executiveName: '', adminName: '' };
  }
}

export function saveRoleState(roleState) {
  try {
    localStorage.setItem(STORAGE_KEY_ROLE, JSON.stringify(roleState));
  } catch {
    // Ignore
  }
}

export function toDisplayAmount(rupees, unitMode) {
  const num = Number(rupees) || 0;
  if (unitMode === 'lakhs') {
    return (num / 1e5).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function rupeesToEditableNumber(rupees, unitMode) {
  const num = Number(rupees) || 0;
  if (num === 0) return '';
  if (unitMode === 'lakhs') {
    return Number((num / 1e5).toFixed(2));
  }
  return Number(num.toFixed(2));
}

export function editableInputToRupees(inputVal, unitMode) {
  const n = Number(inputVal);
  if (Number.isNaN(n)) return 0;
  return unitMode === 'lakhs' ? Math.round(n * 1e5 * 100) / 100 : Math.round(n * 100) / 100;
}
