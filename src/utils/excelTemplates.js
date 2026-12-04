import * as XLSX from 'xlsx';
import { exportWorkbookToExcel } from './outstandingEngine';

function buildSheetWithWidths(rows, colWidths) {
  const ws = XLSX.utils.json_to_sheet(rows);
  if (Array.isArray(colWidths)) {
    ws['!cols'] = colWidths.map((wch) => ({ wch }));
  }
  return ws;
}

/**
 * 1. Outstanding Detail Upload Template (.xlsx)
 * Uses "Recovery Executive" & "Recovery Executive Code" instead of Sales Agent.
 */
export async function downloadOutstandingTemplate() {
  const sampleRows = [
    {
      Type: 'NON ACC',
      'Busi Area': 'HISS',
      'Sales Org': 'HISS',
      Customer: '60048578',
      'Last name': 'SAMPLE ADVERTISING AGENCY',
      City: 'HISAR',
      'Cust Grp': 'AG',
      'Doc No.': '722137649',
      'Doc Date': '2026-10-15',
      'Doc Type': 'J1',
      'Amount.': 25000,
      'Recovery Executive Code': '70001930',
      'Recovery Executive': 'SANJAY KUMAR',
      'Text.': 'Ad Invoice - Replace with actual rows',
    },
    {
      Type: 'BUREAU CHIEF',
      'Busi Area': 'PANI',
      'Sales Org': 'PANI',
      Customer: '40124121',
      'Last name': 'SAMPLE STRINGER BUREAU',
      City: 'PANIPAT',
      'Cust Grp': 'AG',
      'Doc No.': '722137650',
      'Doc Date': '2026-10-10',
      'Doc Type': 'J1',
      'Amount.': 18500,
      'Recovery Executive Code': '70008397',
      'Recovery Executive': 'MANISH AGARWAL',
      'Text.': 'Stringer / Bureau Chief (45d Due rule applies)',
    },
    {
      Type: 'Direct',
      'Busi Area': 'ROHT',
      'Sales Org': 'ROHT',
      Customer: '41196889',
      'Last name': 'SAMPLE DIRECT CLIENT',
      City: 'ROHTAK',
      'Cust Grp': 'PP',
      'Doc No.': '722137651',
      'Doc Date': '2026-11-20',
      'Doc Type': 'J1',
      'Amount.': 42000,
      'Recovery Executive Code': '70006677',
      'Recovery Executive': 'UMED SINGH',
      'Text.': 'Direct Party (60d Not Due cutoff applies)',
    },
    {
      Type: 'Govt',
      'Busi Area': 'REWA',
      'Sales Org': 'REWA',
      Customer: '40934003',
      'Last name': 'SAMPLE GOVT DEPARTMENT',
      City: 'REWARI',
      'Cust Grp': 'SG',
      'Doc No.': '722137652',
      'Doc Date': '2026-08-12',
      'Doc Type': 'J1',
      'Amount.': 65000,
      'Recovery Executive Code': '70009612',
      'Recovery Executive': 'MANISH YADAV',
      'Text.': 'Govt Category',
    },
  ];

  const guideRows = [
    { Column: 'Type', Required: 'Yes', Description: 'Party category: NON ACC, BUREAU CHIEF, Direct, Govt, or Cash. (Non Acc, Bureau Chief & Stringers get 45-day Due rule)' },
    { Column: 'Busi Area', Required: 'Yes', Description: 'Business Area code: HISS, PANI, ROHT, REWA, or FARI' },
    { Column: 'Sales Org', Required: 'Yes', Description: 'Unit / Sales Org code (usually same as Busi Area: HISS, PANI, ROHT, REWA, FARI)' },
    { Column: 'Customer', Required: 'Recommended', Description: 'Unique Party / Customer SAP code (used for party matching across reports)' },
    { Column: 'Last name', Required: 'Yes', Description: 'Customer / Agency / Stringer full Party Name' },
    { Column: 'City', Required: 'Optional', Description: 'Party city name' },
    { Column: 'Cust Grp', Required: 'Optional', Description: 'Customer group code (AG, PP, SG, CG)' },
    { Column: 'Doc No.', Required: 'Recommended', Description: 'SAP Document / Invoice / Receipt number' },
    { Column: 'Doc Date', Required: 'Yes', Description: 'Bill / Document date in YYYY-MM-DD or DD-MM-YYYY format' },
    { Column: 'Doc Type', Required: 'Optional', Description: 'J1 = Invoice, JX = Cheque Reject, DZ = Payment/Receipt' },
    { Column: 'Amount.', Required: 'Yes', Description: 'Numeric rupee amount (negative values represent unadjusted receipts/credits)' },
    { Column: 'Recovery Executive Code', Required: 'Optional', Description: 'Employee / Executive code for Outstanding Recovery Executive' },
    { Column: 'Recovery Executive', Required: 'Recommended', Description: 'Name of the Recovery Executive (blank receipts auto-map from party primary executive)' },
    { Column: 'Text.', Required: 'Optional', Description: 'Bill narration / remarks' },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(sampleRows, [15, 11, 11, 13, 28, 12, 10, 14, 13, 10, 13, 24, 22, 36]),
    'Outstanding_Template'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(guideRows, [25, 14, 80]),
    'Format_Guide'
  );

  await exportWorkbookToExcel(wb, 'Outstanding_Upload_Template.xlsx');
}

/**
 * 2. Daily Collection Upload Template (.xlsx)
 */
export async function downloadDailyCollectionTemplate() {
  const sampleRows = [
    {
      'Busi Area': 'HISS',
      Category: 'COMM',
      Customer: '60048578',
      'Party Name': 'SAMPLE ADVERTISING AGENCY',
      'Recovery Executive': 'SANJAY KUMAR',
      'Projected Collection': 50000,
      'Collection Till Today': 42500,
    },
    {
      'Busi Area': 'PANI',
      Category: 'COMM',
      Customer: '40124121',
      'Party Name': 'SAMPLE STRINGER BUREAU',
      'Recovery Executive': 'MANISH AGARWAL',
      'Projected Collection': 25000,
      'Collection Till Today': 25000,
    },
    {
      'Busi Area': 'ROHT',
      Category: 'GOVT',
      Customer: '40934003',
      'Party Name': 'SAMPLE GOVT DEPARTMENT',
      'Recovery Executive': 'UMED SINGH',
      'Projected Collection': 60000,
      'Collection Till Today': 30000,
    },
  ];

  const guideRows = [
    { Column: 'Busi Area', Required: 'Recommended', Description: 'HISS, PANI, ROHT, REWA, or FARI (you can also use separate unit sheet tabs named HISS, Pani, Roht, Rewa, Fari)' },
    { Column: 'Category', Required: 'Optional', Description: 'COMM or GOVT (used if a party has both Commercial & Govt accounts)' },
    { Column: 'Customer', Required: 'Yes (or Party Name)', Description: 'Party Customer Code matching Outstanding report' },
    { Column: 'Party Name', Required: 'Yes (or Customer)', Description: 'Exact Party Name (fallback match if Customer code is omitted)' },
    { Column: 'Recovery Executive', Required: 'Optional', Description: 'For reference only — matched automatically via Customer / Party Name' },
    { Column: 'Projected Collection', Required: 'Optional', Description: 'Projected Plan amount in ₹ (imported only if "Also Import PLAN Column" is checked)' },
    { Column: 'Collection Till Today', Required: 'Yes', Description: 'Actual collected amount in ₹ (negative SAP receipts -Amt auto-convert to positive when option is enabled)' },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(sampleRows, [12, 11, 13, 28, 22, 20, 22]),
    'Daily_Collection'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(guideRows, [24, 20, 80]),
    'Format_Guide'
  );

  await exportWorkbookToExcel(wb, 'Daily_Collection_Template.xlsx');
}

/**
 * 3. Billing Data Upload Template (.xlsx)
 * Uses "Sales Org" (auto-converted to Business Area) and "Sales Agent" for Billing data.
 */
export async function downloadBillingTemplate() {
  const sampleRows = [
    {
      'Sales Org': 'HISS',
      Type: 'NON ACC',
      Customer: '60048578',
      'Party Name': 'SAMPLE ADVERTISING AGENCY',
      'Sales Agent Code': '70001930',
      'Sales Agent': 'ROHIT VERMA',
      'Doc No.': '722200101',
      'Doc Date': '2026-12-01',
      'Doc Type': 'J1',
      'Bill Amount': 35000,
      Narration: 'Print Display Campaign Dec 2026',
    },
    {
      'Sales Org': 'PANI',
      Type: 'Direct',
      Customer: '41196889',
      'Party Name': 'SAMPLE DIRECT CLIENT',
      'Sales Agent Code': '70008397',
      'Sales Agent': 'ANKIT SHARMA',
      'Doc No.': '722200102',
      'Doc Date': '2026-12-02',
      'Doc Type': 'J1',
      'Bill Amount': 58000,
      Narration: 'Commercial Ad Release',
    },
    {
      'Sales Org': 'FARI',
      Type: 'Govt',
      Customer: '40934003',
      'Party Name': 'SAMPLE GOVT DEPARTMENT',
      'Sales Agent Code': '70009612',
      'Sales Agent': 'DEEPAK GUPTA',
      'Doc No.': '722200103',
      'Doc Date': '2026-12-03',
      'Doc Type': 'J1',
      'Bill Amount': 92000,
      Narration: 'Govt Tender Notice',
    },
  ];

  const guideRows = [
    { Column: 'Sales Org', Required: 'Yes', Description: 'SAP Sales Org code (HISS, PANI, ROHT, REWA, FARI or office/city name) — automatically converts to Business Area' },
    { Column: 'Type', Required: 'Recommended', Description: 'NON ACC, BUREAU CHIEF, Direct, Govt, or Cash (determines COMM vs GOVT category)' },
    { Column: 'Customer', Required: 'Yes', Description: 'Customer / Party Code (used to link Billing to Collection and Outstanding)' },
    { Column: 'Party Name', Required: 'Yes', Description: 'Customer / Agency full Party Name' },
    { Column: 'Sales Agent Code', Required: 'Optional', Description: 'Sales Agent employee / SAP code for Billing attribution' },
    { Column: 'Sales Agent', Required: 'Recommended', Description: 'Sales Agent name for Billing Data (populates Sales Agent-wise Billing & Outstanding report)' },
    { Column: 'Doc No.', Required: 'Recommended', Description: 'Billing Invoice Number (duplicate Doc No. skipped automatically when merging into Outstanding)' },
    { Column: 'Doc Date', Required: 'Yes', Description: 'Invoice date in YYYY-MM-DD or DD-MM-YYYY format' },
    { Column: 'Doc Type', Required: 'Optional', Description: 'Invoice document type (defaults to J1)' },
    { Column: 'Bill Amount', Required: 'Yes', Description: 'Billed invoice amount in ₹' },
    { Column: 'Narration', Required: 'Optional', Description: 'Campaign / bill remarks' },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(sampleRows, [12, 14, 13, 28, 17, 20, 14, 13, 10, 14, 34]),
    'Billing_Data'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(guideRows, [20, 16, 86]),
    'Format_Guide'
  );

  await exportWorkbookToExcel(wb, 'Billing_Upload_Template.xlsx');
}

/**
 * 4. Provision Ledger Upload Template (.xlsx)
 * Adjusts Credit Amount from Outstanding against matched Parties / Units.
 */
export async function downloadProvisionTemplate() {
  const sampleRows = [
    {
      'Busi Area': 'HISS',
      'Sales Org': 'HISS',
      Type: 'NON ACC',
      Customer: '60048578',
      'Party Name': 'SAMPLE ADVERTISING AGENCY',
      'Recovery Executive': 'SANJAY KUMAR',
      'Doc No.': 'PRV-1001',
      'Doc Date': '2026-06-30',
      'Provision Amount': 15000,
      Narration: 'Doubtful Debt Provision Credit Adjustment',
    },
    {
      'Busi Area': 'PANI',
      'Sales Org': 'PANI',
      Type: 'BUREAU CHIEF',
      Customer: '40124121',
      'Party Name': 'SAMPLE STRINGER BUREAU',
      'Recovery Executive': 'MANISH AGARWAL',
      'Doc No.': 'PRV-1002',
      'Doc Date': '',
      'Provision Amount': 8500,
      Narration: 'Credit adjustment (blank Doc Date adjusts Overdue)',
    },
  ];

  const guideRows = [
    { Column: 'Busi Area', Required: 'Recommended', Description: 'HISS, PANI, ROHT, REWA, or FARI (optional if Customer matches Outstanding or Sales Org is given)' },
    { Column: 'Sales Org', Required: 'Optional', Description: 'SAP Sales Org code — automatically converts to Business Area' },
    { Column: 'Type', Required: 'Optional', Description: 'NON ACC, BUREAU CHIEF, Direct, Govt, or Cash (auto-matched from party in Outstanding if blank)' },
    { Column: 'Customer', Required: 'Yes (or Party Name)', Description: 'Customer / Party Code matching Outstanding report' },
    { Column: 'Party Name', Required: 'Yes (or Customer)', Description: 'Exact Party Name (fallback match if Customer code is omitted)' },
    { Column: 'Recovery Executive', Required: 'Optional', Description: 'Auto-mapped from party primary Recovery Executive in Outstanding' },
    { Column: 'Doc No.', Required: 'Optional', Description: 'Provision ledger voucher / reference number' },
    { Column: 'Doc Date', Required: 'Optional', Description: 'Date of provisioned invoice/entry (YYYY-MM-DD). If left blank, adjusts the Overdue bucket directly.' },
    { Column: 'Provision Amount', Required: 'Yes', Description: 'Credit amount in ₹ to deduct from Outstanding (can be entered as positive 15000 or -15000; auto-applied as credit reduction)' },
    { Column: 'Narration', Required: 'Optional', Description: 'Provision ledger remarks' },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(sampleRows, [12, 12, 14, 13, 28, 22, 14, 13, 18, 38]),
    'Provision_Ledger'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithWidths(guideRows, [20, 20, 88]),
    'Format_Guide'
  );

  await exportWorkbookToExcel(wb, 'Provision_Ledger_Template.xlsx');
}
