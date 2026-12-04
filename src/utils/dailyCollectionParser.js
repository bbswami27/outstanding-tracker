import * as XLSX from 'xlsx';
import { getCategoryFromType, getPartyPlanKey, STANDARD_UNIT_ORDER } from './planningStorage.js';

const COLLECTION_HEADER_ALIASES = {
  customer: 'customer',
  'customer code': 'customer',
  'cust code': 'customer',
  'party code': 'customer',
  account: 'customer',
  'last name': 'partyName',
  'party name': 'partyName',
  'customer name': 'partyName',
  party: 'partyName',
  'busi area': 'busiArea',
  'business area': 'busiArea',
  unit: 'busiArea',
  type: 'type',
  category: 'category',
  collection: 'collection',
  'collection till today': 'collection',
  'actual collection': 'collection',
  'collected amount': 'collection',
  receipt: 'collection',
  'receipt amount': 'collection',
  'amount.': 'collection',
  amount: 'collection',
  amt: 'collection',
  credit: 'collection',
  plan: 'plan',
  'projected collection': 'plan',
  projected: 'plan',
};

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : String(val);
  }
  return String(val).trim();
}

function normalizeName(s) {
  return String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function parseNumeric(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val || '').replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parse a Daily Collection Excel file (.xls, .xlsx, .xlsm, .csv).
 * Supports both single-sheet collection reports and multi-sheet unit workbooks (HISS, Pani, Roht, Rewa, Fari).
 */
export async function parseDailyCollectionExcel(file, datasetRows, options = {}) {
  const { absNegative = true } = options;
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });

  // Build lookups from existing Outstanding dataset
  const customerLookup = new Map(); // customerCode -> [{ busiArea, category, customer, partyName, agentName }]
  const nameLookup = new Map(); // normalized partyName -> [{ busiArea, category, customer, partyName, agentName }]

  for (const r of datasetRows) {
    const cat = getCategoryFromType(r.typeKey);
    const info = {
      busiArea: r.busiArea,
      category: cat,
      customer: r.customer,
      partyName: r.partyName,
      agentName: r.agentName,
      planKey: getPartyPlanKey(r.busiArea, cat, r.customer),
    };
    if (!customerLookup.has(r.customer)) customerLookup.set(r.customer, []);
    const cList = customerLookup.get(r.customer);
    if (!cList.some((x) => x.planKey === info.planKey)) cList.push(info);

    const norm = normalizeName(r.partyName);
    if (norm) {
      if (!nameLookup.has(norm)) nameLookup.set(norm, []);
      const nList = nameLookup.get(norm);
      if (!nList.some((x) => x.planKey === info.planKey)) nList.push(info);
    }
  }

  const unitSheetNames = new Set(STANDARD_UNIT_ORDER.map((u) => u.toUpperCase()));
  const updatesByPlanKey = new Map(); // planKey -> { customer, partyName, busiArea, category, agentName, collection, plan }
  const unmatchedRows = [];
  let scannedSheets = 0;
  let totalRawRows = 0;

  for (const sheetName of workbook.SheetNames) {
    const upperSheet = sheetName.trim().toUpperCase();
    // Skip obvious non-data sheets if multi-sheet unit workbook
    if (
      workbook.SheetNames.length > 1 &&
      (upperSheet === 'SUMMARY' || upperSheet === 'FORM RESPONSES 1' || upperSheet === 'DUMP')
    ) {
      continue;
    }

    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });

    let headerRowIdx = -1;
    let colMap = {};
    for (let r = 0; r < Math.min(15, matrix.length); r += 1) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;
      const candidate = {};
      let hasPartyOrCust = false;
      let hasColl = false;
      row.forEach((cell, idx) => {
        const key = String(cell || '').trim().toLowerCase();
        const mapped = COLLECTION_HEADER_ALIASES[key];
        if (mapped) {
          // Prefer explicit COLLECTION over generic Amount. if both exist
          if (mapped === 'collection' && Object.values(candidate).includes('collection')) {
            if (key.includes('collect') || key.includes('receipt')) {
              for (const k of Object.keys(candidate)) {
                if (candidate[k] === 'collection') delete candidate[k];
              }
              candidate[idx] = mapped;
            }
          } else {
            candidate[idx] = mapped;
          }
          if (mapped === 'customer' || mapped === 'partyName') hasPartyOrCust = true;
          if (mapped === 'collection') hasColl = true;
        }
      });
      if (hasPartyOrCust && hasColl) {
        headerRowIdx = r;
        colMap = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) continue;
    scannedSheets += 1;

    const sheetInferredBa = unitSheetNames.has(upperSheet) ? upperSheet : '';

    for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
      const arr = matrix[r];
      if (!Array.isArray(arr)) continue;
      const obj = {};
      for (const [idxStr, field] of Object.entries(colMap)) {
        obj[field] = arr[Number(idxStr)];
      }

      const cust = cleanStr(obj.customer);
      const pName = cleanStr(obj.partyName);
      if (!cust && !pName) continue;
      if (normalizeName(pName) === 'GRAND TOTAL' || normalizeName(cust) === 'GRAND TOTAL') {
        continue;
      }

      let collAmt = parseNumeric(obj.collection);
      const planAmt = obj.plan !== undefined ? parseNumeric(obj.plan) : null;
      if (collAmt === 0 && (planAmt === null || planAmt === 0)) continue;

      if (absNegative && collAmt < 0) {
        collAmt = Math.abs(collAmt);
      }

      totalRawRows += 1;

      const rowBa = cleanStr(obj.busiArea).toUpperCase() || sheetInferredBa;
      const rowCat = obj.category
        ? cleanStr(obj.category).toUpperCase() === 'GOVT'
          ? 'GOVT'
          : 'COMM'
        : obj.type
        ? getCategoryFromType(obj.type)
        : '';

      // Match against Outstanding dataset
      let candidates = cust ? customerLookup.get(cust) : null;
      if (!candidates && pName) {
        candidates = nameLookup.get(normalizeName(pName));
      }

      let matched = null;
      if (candidates && candidates.length > 0) {
        matched =
          candidates.find(
            (c) =>
              (!rowBa || c.busiArea === rowBa) && (!rowCat || c.category === rowCat)
          ) || candidates[0];
      }

      if (!matched) {
        unmatchedRows.push({
          customer: cust || '—',
          partyName: pName || 'Unknown',
          busiArea: rowBa || 'N/A',
          collection: collAmt,
        });
        continue;
      }

      const prev = updatesByPlanKey.get(matched.planKey) || {
        planKey: matched.planKey,
        customer: matched.customer,
        partyName: matched.partyName,
        busiArea: matched.busiArea,
        category: matched.category,
        agentName: matched.agentName,
        collection: 0,
        plan: 0,
        hasPlanCol: false,
      };
      prev.collection += collAmt;
      if (planAmt !== null && planAmt !== 0) {
        prev.plan += planAmt;
        prev.hasPlanCol = true;
      }
      updatesByPlanKey.set(matched.planKey, prev);
    }
  }

  if (scannedSheets === 0) {
    throw new Error(
      'Could not find Party/Customer + Collection columns in the uploaded Excel.'
    );
  }

  const updates = Array.from(updatesByPlanKey.values());
  const totalCollection = updates.reduce((s, u) => s + u.collection, 0);

  return {
    fileName: file.name,
    scannedSheets,
    totalRawRows,
    matchedParties: updates.length,
    unmatchedCount: unmatchedRows.length,
    unmatchedRows: unmatchedRows.slice(0, 20),
    totalCollection,
    updates,
  };
}
