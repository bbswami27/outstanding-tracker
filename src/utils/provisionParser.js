import * as XLSX from 'xlsx';
import { parseExcelDate, salesOrgToBusinessArea } from './outstandingEngine';

const PROVISION_HEADER_ALIASES = {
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
  'sales org': 'salesOrg',
  'sales org.': 'salesOrg',
  salesorg: 'salesOrg',
  unit: 'salesOrg',
  type: 'type',
  category: 'type',
  'recovery executive': 'recoveryExec',
  'recovery exec': 'recoveryExec',
  'salesagent name': 'recoveryExec',
  'sales agent': 'recoveryExec',
  'doc no.': 'docNo',
  'doc no': 'docNo',
  reference: 'docNo',
  'voucher no': 'docNo',
  'doc date': 'docDate',
  'document date': 'docDate',
  date: 'docDate',
  'provision amount': 'amount',
  'credit amount': 'amount',
  provision: 'amount',
  credit: 'amount',
  'amount.': 'amount',
  amount: 'amount',
  amt: 'amount',
  narration: 'text',
  'text.': 'text',
  text: 'text',
  remarks: 'text',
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
 * Parse a SAP / Excel Provision Ledger file (.xls, .xlsx, .xlsm, .csv)
 * and convert entries into `PRV` credit adjustment rows against Outstanding.
 */
export async function parseProvisionLedgerExcel(file, datasetRows = [], options = {}) {
  const { forceCreditNegative = true } = options;
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });

  // Build lookup indexes from active Outstanding dataset
  const custIndex = new Map(); // customerCode -> { partyName, busiArea, typeKey, agentName, agentCode, city, salesOrg }
  const nameIndex = new Map();
  const docDateIndex = new Map();

  for (const r of datasetRows) {
    if (r.docType === 'PRV') continue;
    if (r.docNo && r.docDate && !docDateIndex.has(r.docNo)) {
      docDateIndex.set(r.docNo, r.docDate);
    }
    const info = {
      customer: r.customer,
      partyName: r.partyName,
      busiArea: r.busiArea,
      typeKey: r.typeKey || 'NON ACC',
      agentName: r.agentName || '',
      agentCode: r.agentCode || '',
      city: r.city || '',
      salesOrg: r.salesOrg || r.busiArea,
      salesOff: r.salesOff || 'N/A',
    };
    if (r.customer && !custIndex.has(r.customer)) {
      custIndex.set(r.customer, info);
    }
    const norm = normalizeName(r.partyName);
    if (norm && !nameIndex.has(norm)) {
      nameIndex.set(norm, info);
    }
  }

  const parsedRows = [];
  let scannedSheets = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });

    let headerRowIdx = -1;
    let colMap = {};
    for (let r = 0; r < Math.min(15, matrix.length); r += 1) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;
      const candidate = {};
      let hasPartyOrCust = false;
      let hasAmt = false;
      row.forEach((cell, cIdx) => {
        const key = String(cell || '').trim().toLowerCase();
        const mapped = PROVISION_HEADER_ALIASES[key];
        if (mapped) {
          if (mapped === 'amount' && Object.values(candidate).includes('amount')) {
            if (key.includes('provis') || key.includes('credit')) {
              for (const k of Object.keys(candidate)) {
                if (candidate[k] === 'amount') delete candidate[k];
              }
              candidate[cIdx] = mapped;
            }
          } else {
            candidate[cIdx] = mapped;
          }
          if (mapped === 'customer' || mapped === 'partyName') hasPartyOrCust = true;
          if (mapped === 'amount') hasAmt = true;
        }
      });
      if (hasPartyOrCust && hasAmt) {
        headerRowIdx = r;
        colMap = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) continue;
    scannedSheets += 1;

    const upperSheet = sheetName.trim().toUpperCase();
    const sheetBa = salesOrgToBusinessArea(upperSheet);
    const validSheetBa = ['HISS', 'PANI', 'ROHT', 'REWA', 'FARI'].includes(sheetBa) ? sheetBa : '';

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

      const rawAmt = parseNumeric(obj.amount);
      if (rawAmt === 0) continue;

      const signedAmt = forceCreditNegative ? -Math.abs(rawAmt) : rawAmt;
      const refDocNo = cleanStr(obj.docNo);
      const matched =
        (cust && custIndex.get(cust)) || (pName && nameIndex.get(normalizeName(pName))) || null;

      if (matched) matchedCount += 1;
      else unmatchedCount += 1;

      const resolvedBa =
        salesOrgToBusinessArea(obj.busiArea) ||
        salesOrgToBusinessArea(obj.salesOrg) ||
        matched?.busiArea ||
        validSheetBa ||
        'HISS';

      const parsedDate = parseExcelDate(obj.docDate) || (refDocNo && docDateIndex.get(refDocNo)) || '1900-01-01';
      const rawType = cleanStr(obj.type).toUpperCase();
      const typeVal =
        rawType === 'GOVT'
          ? 'Govt'
          : rawType === 'COMM'
          ? 'NON ACC'
          : cleanStr(obj.type) || matched?.typeKey || 'NON ACC';

      parsedRows.push({
        type: typeVal,
        busiArea: resolvedBa,
        salesOrg: cleanStr(obj.salesOrg).toUpperCase() || matched?.salesOrg || resolvedBa,
        salesOff: matched?.salesOff || 'N/A',
        customer: matched?.customer || cust || pName,
        partyName: matched?.partyName || pName || `Customer ${cust}`,
        city: matched?.city || '',
        docNo: refDocNo || `PRV_${r + 1}`,
        docDate: parsedDate,
        docType: 'PRV',
        spGl: 'P',
        amount: Math.round(signedAmt * 100) / 100,
        salesAgentName: cleanStr(obj.recoveryExec) || matched?.agentName || '',
        salesAgent: matched?.agentCode || '',
        text: cleanStr(obj.text) || `Provision Ledger Credit (${file.name})`,
      });
    }
  }

  if (scannedSheets === 0 || parsedRows.length === 0) {
    throw new Error(
      'No valid Provision Ledger rows found. Expected Customer / Party Name and Provision / Credit Amount columns.'
    );
  }

  const totalAdjustment = parsedRows.reduce((s, x) => s + x.amount, 0);

  return {
    fileName: file.name,
    scannedSheets,
    rows: parsedRows,
    matchedCount,
    unmatchedCount,
    totalAdjustment,
  };
}
