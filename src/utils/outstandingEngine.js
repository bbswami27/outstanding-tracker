import * as XLSX from 'xlsx';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const TYPE_LABELS = {
  'NON ACC': 'Non-Acc',
  AGENCY: 'Agency',
  INS: 'INS',
  STRINGER: 'Stringer',
  'BUREAU CHIEF': 'Bureau Chief',
  DIRECT: 'Direct',
  GOVT: 'Govt',
  CASH: 'Cash',
};

export function normalizeTypeKey(raw) {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ').toUpperCase();
  return clean || 'OTHER';
}

export const AGENCY_TYPES = ['AGENCY','INS','NON ACC','STRINGER','BUREAU CHIEF','DIRECT','GOVT'];
export function resolveCustomerType(group, override) {
  const code = String(group ?? '').trim().toUpperCase();
  if (['35','CG','CO','DA','SC','SG'].includes(code)) return 'GOVT';
  if (code === 'PP') return 'DIRECT';
  if (code === 'AG') {
    const type = normalizeTypeKey(override).replace(/NON-ACC/g,'NON ACC');
    return AGENCY_TYPES.includes(type) ? type : 'AGENCY';
  }
  return normalizeTypeKey(override);
}

export function formatTypeLabel(typeKey) {
  if (TYPE_LABELS[typeKey]) return TYPE_LABELS[typeKey];
  return typeKey
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Convert SAP Sales Org / Unit / Office codes (used in Billing & Provision Excel) to Business Area.
 */
export function salesOrgToBusinessArea(rawVal) {
  const s = String(rawVal || '').trim().toUpperCase();
  if (!s || s === 'N/A') return '';
  if (['HISS', 'PANI', 'ROHT', 'REWA', 'FARI'].includes(s)) return s;

  // Match prefix or city/unit names used in Sales Org
  if (s.startsWith('HIS') || s.includes('HISAR') || s.includes('HISSAR') || s.startsWith('SIR') || s.startsWith('FAT') || s.startsWith('BHI') || s.startsWith('JIN')) {
    return 'HISS';
  }
  if (s.startsWith('PAN') || s.includes('PANIPAT') || s.startsWith('KAR') || s.startsWith('KAI') || s.startsWith('KUR') || s.startsWith('AMB') || s.startsWith('YAM') || s.startsWith('SON')) {
    return 'PANI';
  }
  if (s.startsWith('ROH') || s.includes('ROHTAK') || s.startsWith('JHA') || s.startsWith('BAH')) {
    return 'ROHT';
  }
  if (s.startsWith('REW') || s.includes('REWARI') || s.startsWith('MAR') || s.startsWith('MAH') || s.startsWith('NAR')) {
    return 'REWA';
  }
  if (s.startsWith('FAR') || s.includes('FARIDABAD') || s.startsWith('GUR') || s.startsWith('PAL') || s.startsWith('BAL') || s.startsWith('NUH') || s.startsWith('MEW')) {
    return 'FARI';
  }
  return s;
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : String(val);
  }
  return String(val).trim();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function parseExcelDate(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 1000 && val < 100000) {
    const utcDays = Math.floor(val) - (val < 61 ? 25568 : 25569);
    const dt = new Date(utcDays * 86400000);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${pad2(val.getMonth() + 1)}-${pad2(val.getDate())}`;
  }
  const s = String(val).trim();
  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
  }
  // DD-MM-YYYY or DD.MM.YYYY or DD/MM/YYYY
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(mo)}-${pad2(d)}`;
    }
  }
  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    return `${fallback.getFullYear()}-${pad2(fallback.getMonth() + 1)}-${pad2(fallback.getDate())}`;
  }
  return '';
}

export function ymdToUtcMs(ymd) {
  if (!ymd) return null;
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function addDaysYmd(ymd, deltaDays) {
  const ms = ymdToUtcMs(ymd);
  if (ms === null) return '';
  const dt = new Date(ms + deltaDays * 86400000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffDaysYmd(laterYmd, earlierYmd) {
  const a = ymdToUtcMs(laterYmd);
  const b = ymdToUtcMs(earlierYmd);
  if (a === null || b === null) return 0;
  return Math.round((a - b) / 86400000);
}

export function formatDisplayDate(ymd) {
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}-${m}-${y}`;
}

export function formatINR(amount, compact = false) {
  const num = Number(amount) || 0;
  if (compact) {
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
    if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)} K`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Enrich compact or parsed rows and resolve missing SalesAgent Name from party's primary agent.
 */
export function buildDataset(rawRecords) {
  const rows = [];
  // Pass 1: collect customer -> agent strength (prefer positive billed J1 amount, fallback to row count)
  const customerAgentStats = new Map();

  for (let i = 0; i < rawRecords.length; i += 1) {
    const r = rawRecords[i];
    const typeKey = resolveCustomerType(r.custGrp ?? r.cg, r.customerTypeOverride ?? r.t ?? r.typeKey ?? r.type);
    const docDate = r.docDate ?? r.dd ?? '';
    const docNo = cleanStr(r.docNo ?? r.dn);
    const partyName = cleanStr(r.partyName ?? r.p);
    const customer = cleanStr(r.customer ?? r.c) || partyName || `ROW_${i}`;
    const amount = Number(r.amount ?? r.a) || 0;

    // Skip trailing Grand Total / blank summary rows
    if ((!r.type && !r.t) && !docNo && !docDate) {
      continue;
    }

    const rawAgentName = cleanStr(r.salesAgentName ?? r.san);
    const rawAgentCode = cleanStr(r.salesAgent ?? r.sa);
    const docType = cleanStr(r.docType ?? r.dt).toUpperCase();

    if (rawAgentName) {
      if (!customerAgentStats.has(customer)) {
        customerAgentStats.set(customer, new Map());
      }
      const agentMap = customerAgentStats.get(customer);
      const prev = agentMap.get(rawAgentName) || {
        name: rawAgentName,
        code: rawAgentCode,
        j1Amt: 0,
        count: 0,
      };
      if (docType === 'J1' && amount > 0) prev.j1Amt += amount;
      prev.count += 1;
      if (!prev.code && rawAgentCode) prev.code = rawAgentCode;
      agentMap.set(rawAgentName, prev);
    }

    rows.push({
      id: i + 1,
      customer,
      partyName: partyName || `Customer ${customer}`,
      city: cleanStr(r.city ?? r.ci),
      typeKey,
      typeLabel: formatTypeLabel(typeKey),
      custGrp: cleanStr(r.custGrp ?? r.cg),
      docNo,
      fiscalYear: cleanStr(r.fiscalYear ?? r.fy),
      cluster: cleanStr(r.cluster ?? r.cl) || 'N/A',
      invoiceRef: cleanStr(r.invoiceRef ?? r.ir),
      salesOff: cleanStr(r.salesOff ?? r.so) || 'N/A',
      rawAgentCode,
      rawAgentName,
      busiArea: cleanStr(r.busiArea ?? r.ba) || 'N/A',
      docDate,
      docType: docType || 'OTHER',
      spGl: cleanStr(r.spGl ?? r.sg),
      amount,
      text: cleanStr(r.text ?? r.tx),
      salesOrg: cleanStr(r.salesOrg ?? r.sorg) || 'N/A',
    });
  }

  // Build primary agent lookup per customer
  const partyPrimaryAgent = new Map();
  for (const [customer, agentMap] of customerAgentStats.entries()) {
    let best = null;
    for (const entry of agentMap.values()) {
      if (
        !best ||
        entry.j1Amt > best.j1Amt ||
        (entry.j1Amt === best.j1Amt && entry.count > best.count)
      ) {
        best = entry;
      }
    }
    if (best) partyPrimaryAgent.set(customer, best);
  }

  let minDate = '';
  let maxDate = '';
  let mappedCount = 0;
  let unassignedCount = 0;

  for (const row of rows) {
    if (row.rawAgentName) {
      row.agentName = row.rawAgentName;
      row.agentCode = row.rawAgentCode;
      row.agentSource = 'original';
    } else if (partyPrimaryAgent.has(row.customer)) {
      const primary = partyPrimaryAgent.get(row.customer);
      row.agentName = primary.name;
      row.agentCode = primary.code;
      row.agentSource = 'mapped';
      mappedCount += 1;
    } else {
      row.agentName = 'Unassigned / Receipt';
      row.agentCode = '';
      row.agentSource = 'unassigned';
      unassignedCount += 1;
    }

    if (row.docDate) {
      if (!minDate || row.docDate < minDate) minDate = row.docDate;
      if (!maxDate || row.docDate > maxDate) maxDate = row.docDate;
    }
  }

  return {
    rows,
    meta: {
      rowCount: rows.length,
      minDate,
      maxDate,
      mappedCount,
      unassignedCount,
    },
  };
}

const HEADER_ALIASES = {
  'last name': 'partyName',
  'party name': 'partyName',
  'customer name': 'partyName',
  party: 'partyName',
  city: 'city',
  'actual city': 'city',
  type: 'type',
  'cust grp': 'custGrp',
  'doc no.': 'docNo',
  'doc no': 'docNo',
  'bill no': 'docNo',
  'bill no.': 'docNo',
  'invoice no': 'docNo',
  'fisical year': 'fiscalYear',
  'fiscal year': 'fiscalYear',
  cluster: 'cluster',
  'invoice ref. no.': 'invoiceRef',
  'invoice ref no': 'invoiceRef',
  'sales off': 'salesOff',
  customer: 'customer',
  'customer code': 'customer',
  'cust code': 'customer',
  salesagent: 'salesAgent',
  'sales agent': 'salesAgent',
  'sales agent code': 'salesAgent',
  'recovery executive code': 'salesAgent',
  'recovery exec code': 'salesAgent',
  'executive code': 'salesAgent',
  'exec code': 'salesAgent',
  'salesagent name': 'salesAgentName',
  'sales agent name': 'salesAgentName',
  'recovery executive': 'salesAgentName',
  'recovery executive name': 'salesAgentName',
  'recovery exec': 'salesAgentName',
  'recovery exec name': 'salesAgentName',
  'recovery exe': 'salesAgentName',
  'executive name': 'salesAgentName',
  'busi area': 'busiArea',
  'business area': 'busiArea',
  'doc date': 'docDate',
  'document date': 'docDate',
  'bill date': 'docDate',
  'doc type': 'docType',
  'sp gl': 'spGl',
  'amount.': 'amount',
  amount: 'amount',
  'bill amount': 'amount',
  'billing amount': 'amount',
  'net amount': 'amount',
  'text.': 'text',
  text: 'text',
  narration: 'text',
  'sales org': 'salesOrg',
  'sales org.': 'salesOrg',
  salesorg: 'salesOrg',
  'sales organization': 'salesOrg',
  'billing unit': 'salesOrg',
  unit: 'salesOrg',
};

export async function parseUploadedExcel(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });

  // Locate header row within first 15 rows
  let headerRowIdx = -1;
  let colMap = {};
  for (let r = 0; r < Math.min(15, matrix.length); r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const candidateMap = {};
    let hits = 0;
    row.forEach((cell, cIdx) => {
      const key = String(cell || '').replace(/\*+/g, '').trim().toLowerCase();
      if (HEADER_ALIASES[key]) {
        candidateMap[cIdx] = HEADER_ALIASES[key];
        hits += 1;
      }
    });
    if (hits >= 4) {
      headerRowIdx = r;
      colMap = candidateMap;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Required columns not found (expected Type, Busi Area, Sales Org, Doc Date, Amount., Last name, Recovery Executive).'
    );
  }

  const parsed = [];
  let skippedSummary = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const rowArr = matrix[r];
    if (!Array.isArray(rowArr)) continue;
    const obj = {};
    let nonEmptyCols = 0;
    for (const [cIdxStr, field] of Object.entries(colMap)) {
      const val = rowArr[Number(cIdxStr)];
      if (val !== '' && val !== null && val !== undefined) nonEmptyCols += 1;
      obj[field] = val;
    }
    if (nonEmptyCols === 0) continue;

    const docDate = parseExcelDate(obj.docDate);
    const hasCoreId = cleanStr(obj.type) || cleanStr(obj.docNo) || docDate;
    if (!hasCoreId) {
      skippedSummary += 1;
      continue;
    }

    obj.docDate = docDate;
    obj.amount = typeof obj.amount === 'number'
      ? obj.amount
      : Number(String(obj.amount || '0').replace(/,/g, '')) || 0;
    parsed.push(obj);
  }

  const dataset = buildDataset(parsed);
  return {
    ...dataset,
    fileName: file.name,
    sheetName,
    skippedSummary,
  };
}

/**
 * Parse a Billing Excel file (.xls/.xlsx/.xlsm/.csv) and normalize rows as Billing / J1 documents.
 */
export async function parseBillingExcel(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });
  const parsed = [];
  let scannedSheets = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });

    let headerRowIdx = -1;
    let colMap = {};
    for (let r = 0; r < Math.min(15, matrix.length); r += 1) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;
      const candidate = {};
      let hits = 0;
      row.forEach((cell, cIdx) => {
        const key = String(cell || '').replace(/\*+/g, '').trim().toLowerCase();
        if (HEADER_ALIASES[key]) {
          candidate[cIdx] = HEADER_ALIASES[key];
          hits += 1;
        }
      });
      if (hits >= 3) {
        headerRowIdx = r;
        colMap = candidate;
        break;
      }
    }
    if (headerRowIdx === -1) continue;
    scannedSheets += 1;

    const upperSheet = sheetName.trim().toUpperCase();
    const sheetBa = ['HISS', 'PANI', 'ROHT', 'REWA', 'FARI'].includes(upperSheet) ? upperSheet : '';

    for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
      const arr = matrix[r];
      if (!Array.isArray(arr)) continue;
      const obj = {};
      let nonEmpty = 0;
      for (const [cIdxStr, field] of Object.entries(colMap)) {
        const val = arr[Number(cIdxStr)];
        if (val !== '' && val !== null && val !== undefined) nonEmpty += 1;
        obj[field] = val;
      }
      if (nonEmpty === 0) continue;

      const docDate = parseExcelDate(obj.docDate);
      const hasPartyOrDoc = cleanStr(obj.customer) || cleanStr(obj.partyName) || cleanStr(obj.docNo);
      if (!hasPartyOrDoc) continue;
      if (cleanStr(obj.partyName).toUpperCase() === 'GRAND TOTAL') continue;

      const amt =
        typeof obj.amount === 'number'
          ? obj.amount
          : Number(String(obj.amount || '0').replace(/,/g, '')) || 0;
      if (amt === 0) continue;

      const resolvedBa =
        salesOrgToBusinessArea(obj.salesOrg) ||
        salesOrgToBusinessArea(obj.busiArea) ||
        salesOrgToBusinessArea(obj.cluster) ||
        sheetBa ||
        'N/A';

      parsed.push({
        ...obj,
        salesOrg: cleanStr(obj.salesOrg).toUpperCase() || resolvedBa,
        busiArea: resolvedBa,
        type: cleanStr(obj.type) || 'NON ACC',
        docType: cleanStr(obj.docType) || 'J1',
        docDate,
        amount: amt,
      });
    }
  }

  if (scannedSheets === 0 || parsed.length === 0) {
    throw new Error(
      'No valid Billing rows found. Expected Customer/Party Name, Amount/Bill Amount, and Sales Org / Busi Area / Doc Date.'
    );
  }

  const dataset = buildDataset(parsed);
  return {
    ...dataset,
    fileName: file.name,
    scannedSheets,
  };
}

export function is45DayCategory(row) {
  if (row.typeKey === 'NON ACC' || row.typeKey === 'BUREAU CHIEF') return true;
  return /(STRINGER|BUREAU|BEURO)/i.test(String(row.partyName || ''));
}

/**
 * Determine bucket ('overdue' | 'due' | 'not_due') and ageDays for a row.
 */
export function classifyRow(row, dateConfig) {
  const {
    mode,
    asOnDate,
    notDueMaxDays,
    dueMaxDays,
    overdueBeforeDate,
    dueUpToDate,
    special45DayRule = true,
    specialNotDueMaxDays = 45,
  } = dateConfig;
  const ageDays = row.docDate ? diffDaysYmd(asOnDate, row.docDate) : 9999;

  if (!row.docDate) {
    return { status: 'overdue', ageDays };
  }

  if (mode === 'cutoff') {
    if (overdueBeforeDate && row.docDate < overdueBeforeDate) {
      return { status: 'overdue', ageDays };
    }
    if (dueUpToDate && row.docDate <= dueUpToDate) {
      return { status: 'due', ageDays };
    }
    return { status: 'not_due', ageDays };
  }

  // Ageing days mode based on As-On Date vs Doc Date
  const effectiveNotDueMax =
    special45DayRule && is45DayCategory(row)
      ? Math.min(notDueMaxDays, specialNotDueMaxDays)
      : notDueMaxDays;

  if (ageDays <= effectiveNotDueMax) {
    return { status: 'not_due', ageDays };
  }
  if (ageDays <= dueMaxDays) {
    return { status: 'due', ageDays };
  }
  return { status: 'overdue', ageDays };
}

export function getBoundarySummary(dateConfig) {
  const { mode, asOnDate, notDueMaxDays, dueMaxDays, overdueBeforeDate, dueUpToDate } = dateConfig;
  if (mode === 'cutoff') {
    return {
      overdueText: `Doc Date < ${formatDisplayDate(overdueBeforeDate)}`,
      dueText: `${formatDisplayDate(overdueBeforeDate)} to ${formatDisplayDate(dueUpToDate)}`,
      notDueText: `Doc Date > ${formatDisplayDate(dueUpToDate)}`,
    };
  }
  const safeNotDue = Math.max(0, Number(notDueMaxDays) || 0);
  const safeDue = Math.max(0, Number(dueMaxDays) || 0);
  const effectiveDueEnd = Math.max(safeNotDue, safeDue);
  const notDueFrom = addDaysYmd(asOnDate, -safeNotDue);
  const dueFrom = addDaysYmd(asOnDate, -effectiveDueEnd);
  const dueTo = addDaysYmd(asOnDate, -(safeNotDue + 1));
  return {
    overdueText: `< ${formatDisplayDate(dueFrom)} (> ${effectiveDueEnd}d)`,
    dueText:
      effectiveDueEnd > safeNotDue
        ? `${formatDisplayDate(dueFrom)} – ${formatDisplayDate(dueTo)} (${safeNotDue + 1}–${effectiveDueEnd}d)`
        : `None (Overdue > ${effectiveDueEnd}d)`,
    notDueText: `>= ${formatDisplayDate(notDueFrom)} (≤ ${safeNotDue}d)`,
  };
}

export function aggregateRows(classifiedRows, getKey, getExtra = null) {
  const map = new Map();

  for (const item of classifiedRows) {
    const key = getKey(item);
    if (!map.has(key)) {
      const extra = getExtra ? getExtra(item) : {};
      map.set(key, {
        key,
        label: extra.label || key,
        ...extra,
        overdue: 0,
        due: 0,
        notDue: 0,
        total: 0,
        count: 0,
        overdueCount: 0,
        dueCount: 0,
        notDueCount: 0,
        jxAmount: 0,
        jxCount: 0,
        oldestDate: '',
        maxAgeDays: -99999,
        _parties: new Set(),
        _units: new Set(),
      });
    }
    const bucket = map.get(key);
    const amt = item.amount;
    bucket.total += amt;
    bucket.count += 1;
    if (item._status === 'overdue') {
      bucket.overdue += amt;
      bucket.overdueCount += 1;
    } else if (item._status === 'due') {
      bucket.due += amt;
      bucket.dueCount += 1;
    } else {
      bucket.notDue += amt;
      bucket.notDueCount += 1;
    }
    if (item.docType === 'JX') {
      bucket.jxAmount += amt;
      bucket.jxCount += 1;
    }
    if (item.docDate && (!bucket.oldestDate || item.docDate < bucket.oldestDate)) {
      bucket.oldestDate = item.docDate;
    }
    if (item._ageDays > bucket.maxAgeDays) {
      bucket.maxAgeDays = item._ageDays;
    }
    bucket._parties.add(item.customer);
    bucket._units.add(item.salesOrg);
  }

  return Array.from(map.values())
    .map((entry) => {
      const { _parties, _units, ...rest } = entry;
      return {
        ...rest,
        partyCount: _parties.size,
        unitCount: _units.size,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function sumTotals(groups) {
  return groups.reduce(
    (acc, g) => {
      acc.overdue += g.overdue;
      acc.due += g.due;
      acc.notDue += g.notDue;
      acc.total += g.total;
      acc.count += g.count;
      acc.overdueCount += g.overdueCount;
      acc.dueCount += g.dueCount;
      acc.notDueCount += g.notDueCount;
      acc.jxAmount += g.jxAmount;
      acc.jxCount += g.jxCount;
      return acc;
    },
    {
      overdue: 0,
      due: 0,
      notDue: 0,
      total: 0,
      count: 0,
      overdueCount: 0,
      dueCount: 0,
      notDueCount: 0,
      jxAmount: 0,
      jxCount: 0,
    }
  );
}

export async function exportWorkbookToExcel(wb, fileName = 'Report.xlsx') {
  if (Capacitor.isNativePlatform()) {
    try {
      const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const saved = await Filesystem.writeFile({
        path: safeName,
        data: base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: safeName,
        url: saved.uri,
        dialogTitle: 'Save or Share Excel File',
      });
      return;
    } catch (err) {
      console.error('Native Excel export failed, falling back:', err);
    }
  }

  XLSX.writeFile(wb, fileName);
}

export async function exportRowsToExcel(rows, fileName = 'Outstanding_Export.xlsx', sheetName = 'Report') {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  await exportWorkbookToExcel(wb, fileName);
}
