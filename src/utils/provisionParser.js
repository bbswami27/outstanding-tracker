import * as XLSX from 'xlsx';

const key = v => String(v ?? '').trim().replace(/^0+(?=\d)/, '');
const header = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export async function parseProvisionLedgerExcel(file, datasetRows = []) {
  const index = new Map();
  for (const row of datasetRows) {
    if (row.docType === 'PRV' || !key(row.docNo)) continue;
    const k = key(row.docNo);
    if (!index.has(k)) index.set(k, []);
    index.get(k).push(row);
  }
  const wb = XLSX.read(await file.arrayBuffer(), {type:'array'});
  const totals = new Map();
  let scannedSheets = 0;
  for (const name of wb.SheetNames) {
    const matrix = XLSX.utils.sheet_to_json(wb.Sheets[name], {header:1, raw:true, defval:''});
    const h = matrix.slice(0,15).findIndex(row => row.some(v=>['documentno','documentnumber','docno'].includes(header(v))) && row.some(v=>['amountinlocalcur','amountinlocalcurrency','provisionamount','creditamount','amount'].includes(header(v))));
    if(h<0) continue;
    scannedSheets++;
    const cols = matrix[h].map(header);
    const d = cols.findIndex(v=>['documentno','documentnumber','docno'].includes(v));
    const a = cols.findIndex(v=>['amountinlocalcur','amountinlocalcurrency','provisionamount','creditamount','amount'].includes(v));
    for(const row of matrix.slice(h+1)){
      const k=key(row[d]); if(!k || row[a]==='') continue;
      const n=Number(String(row[a]).replace(/,/g,'').trim().replace(/^(.*)-$/,'-$1'));
      if(!Number.isFinite(n)) continue;
      totals.set(k,(totals.get(k)||0)+Math.round(n*100));
    }
  }
  if(!scannedSheets) throw new Error('Expected DocumentNo and Amount in local cur. columns.');
  const rows=[], exceptions=[];
  for(const [docNo,cents] of totals){
    const matches=index.get(docNo)||[];
    const parties=new Set(matches.map(r=>String(r.customer||r.partyName||'').trim()));
    const allocations=new Set(matches.map(r=>[r.busiArea,r.docDate,r.typeKey,r.agentCode].join('|')));
    if(!matches.length || parties.size!==1 || parties.has('') || allocations.size!==1){
      exceptions.push({docNo,amount:cents/100,reason:!matches.length?'Not in outstanding':'Ambiguous outstanding allocation'}); continue;
    }
    if(!cents) continue;
    const r=matches[0];
    rows.push({...r,type:r.typeKey||r.type,docType:'PRV',spGl:'P',amount:cents/100,salesAgent:r.agentCode||r.salesAgent,salesAgentName:r.agentName||r.salesAgentName,text:'Document provision adjustment'});
  }
  return {fileName:file.name,scannedSheets,rows,matchedCount:rows.length,unmatchedCount:exceptions.length,exceptions,totalAdjustment:Math.round(rows.reduce((s,r)=>s+r.amount,0)*100)/100};
}
