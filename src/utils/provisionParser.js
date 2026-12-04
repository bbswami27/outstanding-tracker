import * as XLSX from 'xlsx';
const key = v => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const doc = v => String(v ?? '').trim().replace(/^0+(?=\d)/,'').replace(/\.0+$/,'');
const cents = v => { const s=String(v??'').trim().replace(/,/g,'').replace(/^\((.*)\)$/,'-$1').replace(/^(.*)-$/,'-$1'); if(!s)return null; const n=Number(s); return Number.isFinite(n)?Math.round(n*100):null; };
export async function parseProvisionLedgerExcel(file, datasetRows=[]) {
 const index=new Map();
 for(const r of datasetRows){if(r.docType==='PRV'||!doc(r.docNo))continue;const d=doc(r.docNo);if(!index.has(d))index.set(d,[]);index.get(d).push(r);}
 if(!index.size)throw new Error('Upload Outstanding Excel first (document numbers required).');
 const wb=XLSX.read(await file.arrayBuffer(),{type:'array',dense:true});
 const sums=new Map();let scannedSheets=0,invalidCount=0;
 for(const name of wb.SheetNames){const m=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:''});let h=-1,di=-1,ai=-1;
 for(let i=0;i<Math.min(30,m.length);i++){const k=m[i].map(key);di=k.findIndex(x=>['documentno','documentnumber','docno','docnumber'].includes(x));ai=k.findIndex(x=>['amountinlocalcur','amountinlocalcurrency','provisionamount','creditamount','amount'].includes(x));if(di>=0&&ai>=0){h=i;break;}}
 if(h<0)continue;scannedSheets++;
 for(let i=h+1;i<m.length;i++){const d=doc(m[i][di]),a=cents(m[i][ai]);if(!d||!/^\d+$/.test(d)||a===null){invalidCount++;continue;}sums.set(d,(sums.get(d)||0)+a);}}
 if(!scannedSheets)throw new Error('Expected DocumentNo and Amount in local cur. columns.');
 const rows=[];let unmatchedCount=0,ambiguousCount=0,matchedCount=0;
 for(const [d,a] of sums){if(!a)continue;const candidates=index.get(d);if(!candidates){unmatchedCount++;continue;}const identities=new Set(candidates.map(r=>JSON.stringify([r.customer,r.busiArea,r.docDate,r.typeKey])));if(identities.size!==1){ambiguousCount++;continue;}const r=candidates[0];matchedCount++;rows.push({...r,type:r.typeKey,docNo:r.docNo,docType:'PRV',spGl:'P',amount:a/100,salesAgentName:r.rawAgentName||r.agentName,salesAgent:r.rawAgentCode||r.agentCode,text:'Signed provision adjustment: '+file.name});}
 if(!rows.length)throw new Error('No matching non-zero provision documents. Unmatched: '+unmatchedCount+'; ambiguous: '+ambiguousCount);
 return {fileName:file.name,scannedSheets,rows,matchedCount,unmatchedCount,ambiguousCount,invalidCount,totalAdjustment:rows.reduce((s,r)=>s+Math.round(r.amount*100),0)/100};
}
