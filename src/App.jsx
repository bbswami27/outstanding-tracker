import RecoveryRules,{RULE_KEY,resolveRecoveryRule} from './components/RecoveryRules';
import RecoveryCloudPanel from './components/RecoveryCloudPanel';
import * as DVRXLSX from 'xlsx';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Cloud,
  Crown,
  Download,
  Eye,
  FileMinus2,
  FileSpreadsheet,
  Layers,
  Lock,
  Menu,
  MonitorDown,
  PieChart,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import CustomerMaster, {masterKey,mappedType} from './components/CustomerMaster';
import StaffDirectory from './components/StaffDirectory';
import staffDirectory from './data/staffDirectory.json';
import AreaSummaryReport from './components/AreaSummaryReport';
import BillingModal from './components/BillingModal';
import DailyCollectionModal from './components/DailyCollectionModal';
import DateControlBar from './components/DateControlBar';
import LeftMenuDrawer from './components/LeftMenuDrawer';
import MainDashboardTables from './components/MainDashboardTables';
import MonthlySummaryReport from './components/MonthlySummaryReport';
import ProvisionModal from './components/ProvisionModal';
import RoleModal from './components/RoleModal';
import SalesAgentReport from './components/SalesAgentReport';
import UploadModal from './components/UploadModal';
import {
  clearPersistedDataset,
  loadPersistedDataset,
  savePersistedDataset,
} from './utils/datasetStorage';
import {
  batchPublishPartyPlans,
  clearCloudMonthPlans,
  fetchAllCloudMonths,
  publishCloudDataset,
  saveCloudConfig,
  saveCloudMonthMeta,
  saveCloudManualDraft,
  saveCloudPartyPlan,
  subscribeCloudConfig,
  subscribeCloudDataset,
  subscribeCloudMonth,
  wipeAllCloudData,
} from './firebase/syncService';
import {
  aggregateRows,
  buildDataset,
  classifyRow,
  exportRowsToExcel,
  formatDisplayDate,
  formatINR,
  formatTypeLabel,
  sumTotals,
} from './utils/outstandingEngine';
import {
  MONTHS,
  YEARS,
  editableInputToRupees,
  formatFinancialYearLabel,
  formatMonthFullYear,
  getCategoryFromType,
  getFinancialYearStart,
  getMonthBucket,
  getMonthKey,
  getPartyPlanKey,
  hasExecPlanEditRight,
  loadPlanningStore,
  loadRoleState,
  rupeesToEditableNumber,
  savePlanningStore,
  saveRoleState,
  toDisplayAmount,
  createEmptyUnitTargets,
  getDefaultStore,
} from './utils/planningStorage';

const EMPTY_DATASET = {
  rows: [],
  meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
  fileName: 'No Data Loaded',
  isDefault: false,
};

function SortIcon({ active, dir }) {
  if (!active) return <span style={{ opacity: 0.35, marginLeft: 4 }}>↕</span>;
  return <span style={{ marginLeft: 4 }}>{dir === 'asc' ? '↑' : '↓'}</span>;
}

const BUCKET_LABELS = {
  all: 'All Outstanding',
  overdue: 'Overdues',
  due: 'Dues',
  not_due: 'Not Dues',
};

function netDocumentRows(rows) {
    const grouped = new Map();
    for (const row of rows) {
      const key = row.docNo ? String(row.docNo).trim().replace(/^0+(?=\d)/,'').replace(/\.0+$/,'') : 'row:'+row.id;
      const prev = grouped.get(key) || {base:null,gross:0,provision:0};
      if (row.docType === 'PRV') prev.provision += Math.round(row.amount*100);
      else { prev.gross += Math.round((row.gross ?? row.amount)*100); prev.provision += Math.round((row.provision ?? 0)*100); if (!prev.base) prev.base=row; }
      grouped.set(key,prev);
    }
    return Array.from(grouped.values()).filter(x=>x.base).map(x=>({...x.base,gross:x.gross/100,provision:x.provision/100,amount:(x.gross+x.provision)/100}));
}

function adjustedExportRows(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k=JSON.stringify([r.busiArea,r.customer,r.typeKey]);
    if(!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(r);
  }
  const out=[];
  for(const group of groups.values()){
    const docs=netDocumentRows(group);
    for(const d of docs)out.push({'Business Area':d.busiArea,'Customer Code':d.customer,'Party Name':d.partyName,'Customer Type':d.typeLabel,'Unit':d.salesOrg,'Recovery Executive':d._effectiveAgent,'Document No.':d.docNo,'Document Date':d.docDate,'Document Type':d.docType,'Ageing Days':d._ageDays,'Ageing Status':d._status,'Narration':d.text,'Gross O/S':d.gross,'Provision Adjustment':d.provision,'Net O/S':d.amount});
  }
  return out;
}

function statementPdf(party,rows,asOn,internal) {
 const docs=netDocumentRows(rows);
 const clean=v=>String(v??'').replace(/[^ -~]/g,'?').replace(/([\\()])/g,'\\$1');
 const money=v=>Number(v||0).toFixed(2);
 const lines=['DB CORP LIMITED - DAINIK BHASKAR','Outstanding Statement - '+(internal?'INTERNAL':'CUSTOMER'),'Party: '+party.partyName,'Customer: '+party.customer+' | Unit: '+party.busiArea+' | As on: '+asOn,'',internal?'Document No.       Date          Gross             Provision           Net':'Document No.       Date          Ledger Outstanding'];
 for(const d of docs)lines.push(String(d.docNo||'').slice(0,18).padEnd(19)+String(d.docDate||'').slice(0,12).padEnd(14)+money(d.gross).padStart(16)+(internal?money(d.provision).padStart(20)+money(d.amount).padStart(16):''));
 lines.push('', 'Total '+(internal?'Net Outstanding: ':'Ledger Outstanding: ')+'INR '+money(docs.reduce((a,d)=>a+(internal?d.amount:d.gross),0)));
 const objects=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
 const kids=[];
 for(let i=0;i<lines.length;i+=43){
  const page=objects.length,stream=page+1;kids.push(page+' 0 R');
  const body='BT /F1 10 Tf 40 790 Td 17 TL '+lines.slice(i,i+43).map((l,j)=>(j?'T* ':'')+'('+clean(l)+') Tj').join('\n')+' ET';
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+stream+' 0 R >>','<< /Length '+body.length+' >>\nstream\n'+body+'\nendstream');
 }
 objects[2]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>';
 let pdf='%PDF-1.4\n',offsets=[0];
 for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
 const xref=pdf.length;pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 return pdf;
}
async function sharePartyPdf(party,rows,asOn,internal,share) {
 if(!internal&&!window.confirm('Confirm gross ledger balances are approved for external sharing.'))return;
 if(internal&&share){alert('Internal statements are download only.');return;}
 try{
 const pdf=statementPdf(party,rows,asOn,internal);
 const name='Outstanding_'+String(party.customer).replace(/[^a-zA-Z0-9_-]/g,'_')+'_'+(internal?'Internal':'Customer')+'.pdf';
 const blob=new Blob([pdf],{type:'application/pdf'});
 if(Capacitor.isNativePlatform()){
 const saved=await Filesystem.writeFile({path:name,data:btoa(pdf),directory:Directory.Cache});
 await Share.share({title:'Outstanding Statement',files:[saved.uri],dialogTitle:share?'Share customer statement':'Save statement'});
 }else{
 const file=new File([blob],name,{type:'application/pdf'});
 if(share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Outstanding Statement'});return;}
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 if(share)alert('PDF downloaded. Attach it manually in your email or WhatsApp.');
 }
 }catch(e){if(e.name!=='AbortError')alert('PDF action failed: '+e.message);}
}
function printPartyStatement(party,rows,asOn,internal) {
 const docs=netDocumentRows(rows);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const amount=d=>internal?d.amount:d.gross;
 const total=docs.reduce((sum,d)=>sum+amount(d),0);
 if(!internal&&!window.confirm('Customer statement uses gross ledger balances, excluding internal provision adjustments. Confirm these balances are approved for external sharing.'))return;
 const w=window.open('','_blank');
 if(!w){alert('Allow pop-ups to preview and print the statement.');return;}
 w.opener=null;
 w.document.write('<!doctype html><html><head><title>Outstanding Statement</title><style>body{font:12px Arial;color:#172033;margin:24px}h1,h2{text-align:center}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:6px;text-align:left}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4 landscape;margin:12mm}@media print{button{display:none}}</style></head><body><h1>DB CORP LIMITED</h1><h2>'+ (internal?'Internal Outstanding Statement':'Customer Outstanding Statement')+'</h2><p>Party: '+esc(party.partyName)+' | Customer: '+esc(party.customer)+' | Unit: '+esc(party.busiArea)+' | As on: '+esc(asOn)+'</p><table><thead><tr><th>Document No.</th><th>Date</th><th>Ageing</th><th>Status</th><th>Gross O/S</th>'+(internal?'<th>Provision</th><th>Net O/S</th>':'')+'</tr></thead><tbody>'+docs.map(d=>'<tr><td>'+esc(d.docNo)+'</td><td>'+esc(d.docDate)+'</td><td>'+esc(d._ageDays)+'</td><td>'+esc(d._status)+'</td><td>'+esc(formatINR(d.gross))+'</td>'+(internal?'<td>'+esc(formatINR(d.provision))+'</td><td>'+esc(formatINR(d.amount))+'</td>':'')+'</tr>').join('')+'</tbody></table><h3>Total '+(internal?'Net Outstanding':'Ledger Outstanding')+': '+esc(formatINR(total))+'</h3><p>Finance &amp; Accounts Department</p><button onclick="window.print()">Print / Save as PDF</button></body></html>');
 w.document.close();
}
function reportPdf(title,headers,records,meta){
 const clean=v=>String(v??'').replace(/[^ -~]/g,'?').replace(/([\\()])/g,'\\$1');
 const widths=headers.map((h,i)=>Math.max(String(h).length,...records.map(r=>String(r[i]??'').length)));
 const total=widths.reduce((a,b)=>a+b,0)+3*(widths.length-1);
 const font=Math.min(9,760/(Math.max(total,1)*0.6));
 const line=r=>r.map((v,i)=>String(v??'').padEnd(widths[i])).join(' | ');
 const objects=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'],kids=[];
 for(let i=0;i<Math.max(1,records.length);i+=36){
 const page=objects.length,stream=page+1;kids.push(page+' 0 R');
 const lines=['DB CORP LIMITED - INTERNAL',title,meta,'',line(headers),...records.slice(i,i+36).map(line)];
 const body='BT /F1 '+font+' Tf 30 560 Td 13 TL '+lines.map((l,j)=>(j?'T* ':'')+'('+clean(l)+') Tj').join('\n')+' ET';
 objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents '+stream+' 0 R >>','<< /Length '+body.length+' >>\nstream\n'+body+'\nendstream');
 }
 objects[2]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>';
 let pdf='%PDF-1.4\n',offsets=[];
 for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
 const x=pdf.length;return pdf+'xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF';
}
async function internalReportAction(title,headers,records,meta,role,share){
 if(share&&!window.confirm('Internal financial report. Share only with authorized recipients. Continue?'))return;
 const name=title.replace(/[^a-zA-Z0-9]+/g,'_')+'.pdf';
 try{
 const pdf=reportPdf(title,headers,records,meta),file=new File([pdf],name,{type:'application/pdf'});
 let action='Download initiated';
 if(Capacitor.isNativePlatform()){const saved=await Filesystem.writeFile({path:name,data:btoa(pdf),directory:Directory.Cache});await Share.share({title,files:[saved.uri]});action='Native share returned';}
 else if(share&&navigator.canShare?.({files:[file]})){await navigator.share({title,files:[file]});action='Web share returned';}
 else{const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 try{const key='abr_report_actions_v1',history=JSON.parse(localStorage.getItem(key)||'[]');localStorage.setItem(key,JSON.stringify([{title,scope:meta,actor:role.executiveName||role.role,at:new Date().toISOString(),action},...history].slice(0,1000)));}catch{alert('Report action completed but history could not be saved.')}
 }catch(e){if(e.name!=='AbortError')alert('Report action failed: '+e.message);}
}
function HorizontalAgeing({rows,role,canManage,asOn,onBack}) {
 const [path,setPath]=useState([]),[mode,setMode]=useState('Unit');
 const permitted=role.role==='executive'?rows.filter(r=>r._effectiveAgent===role.executiveName):canManage?rows:[];
 const levels=mode==='Unit'?['Unit','Customer Type','Customer','Document']:['Executive','Unit','Customer Type','Customer','Document'];
 const keyFor=(r,l)=>l==='Unit'?String(r.busiArea):l==='Executive'?String(r._effectiveAgent):l==='Customer Type'?String(r.typeKey):l==='Customer'?masterKey(r):JSON.stringify([r.busiArea,r.customer,r.salesOrg,r.docNo,r.docDate]);
 const labelFor=(r,l)=>l==='Customer'?r.customer+' - '+r.partyName:l==='Document'?r.docNo+' / '+r.docDate:keyFor(r,l);
 const current=levels[path.length];
 const scoped=permitted.filter(r=>path.every((p,i)=>keyFor(r,levels[i])===p.key));
 const defaults=[30,60,90,120,180,365];
 const [limits,setLimits]=useState(()=>{try{const a=JSON.parse(localStorage.getItem('abr_age_limits')||'null');return Array.isArray(a)&&a.length===6&&a.every((n,i)=>Number.isInteger(n)&&n>0&&(!i||n>a[i-1]))?a:defaults}catch{return defaults}});
 const [limitText,setLimitText]=useState(limits.join(','));
 const slabs=['Future',...limits.map((n,i)=>(i?limits[i-1]+1:0)+'–'+n),(limits[5]+1)+'+','Unknown Date'];
 function saveLimits(){const a=limitText.split(',').map(x=>Number(x.trim()));if(a.length!==6||!a.every((n,i)=>Number.isSafeInteger(n)&&n>0&&(!i||n>a[i-1]))){alert('Enter six increasing positive whole-day limits.');return;}try{localStorage.setItem('abr_age_limits',JSON.stringify(a));setLimits(a)}catch(e){alert(e.message)}}
 const cents=v=>Math.round(Number(v||0)*100);
 function bucket(r){if(!r.docDate||!Number.isFinite(r._ageDays))return 8;const n=r._ageDays;const i=limits.findIndex(v=>n<=v);return n<0?0:i<0?7:i+1;}
 function empty(key,label){return {key,label,ages:Array(9).fill(0),gross:0,provision:0,net:0}}
 function add(a,r){const n=cents(r.amount);a.ages[bucket(r)]+=n;a.net+=n;a.gross+=cents(r.gross??r.amount);a.provision+=cents(r.provision);}
 const groups=new Map(),total=empty('total','Total');
 for(const r of scoped){const k=keyFor(r,current);if(!groups.has(k))groups.set(k,empty(k,labelFor(r,current)));add(groups.get(k),r);add(total,r);}
 const list=[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label));
 const headers=[current,...slabs,'Gross O/S','Provision','Net O/S'];
 const values=a=>[a.label,...a.ages.map(n=>n/100),a.gross/100,a.provision/100,a.net/100];
 function exportAge(){const w=DVRXLSX.utils.book_new();const sh=DVRXLSX.utils.aoa_to_sheet([['As on',asOn],['Scope',path.map(p=>p.label).join(' / ')||'All authorized rows'],headers,...list.map(values),values(total)]);DVRXLSX.utils.book_append_sheet(w,sh,'Ageing');DVRXLSX.writeFile(w,'Horizontal_Ageing.xlsx');}
 function exportMaster(){
 const w=DVRXLSX.utils.book_new();
 function sheet(name,keys){
 const m=new Map(),t=empty('total','Total');
 for(const r of scoped){const k=JSON.stringify(keys.map(l=>keyFor(r,l)));if(!m.has(k))m.set(k,empty(k,keys.map(l=>labelFor(r,l)).join(' / ')||'Haryana'));add(m.get(k),r);add(t,r);}
 const sh=DVRXLSX.utils.aoa_to_sheet([['As on',asOn],['Scope',path.map(p=>p.label).join(' / ')||'Authorized rows'],['Group',...slabs,'Gross O/S','Provision','Net O/S'],...[...m.values(),t].map(values)]);
 DVRXLSX.utils.book_append_sheet(w,sh,name);
 }
 sheet('Haryana Summary',[]);sheet('Unit-wise Summary',['Unit']);sheet('Customer Type-wise Summary',['Unit','Customer Type']);sheet('Customer-wise Summary',['Unit','Customer Type','Customer']);sheet('Document-wise Net Outstanding',['Unit','Customer Type','Customer','Document']);
 const recon=DVRXLSX.utils.aoa_to_sheet([['Scope','Gross','Matched Provision','Net','Difference'],['Selected rows',total.gross/100,total.provision/100,total.net/100,(total.gross+total.provision-total.net)/100],['Note','Unmatched provision source records are not included in this reconciliation.']]);
 DVRXLSX.utils.book_append_sheet(w,recon,'Provision Reconciliation');DVRXLSX.writeFile(w,'Outstanding_Master_Report.xlsx');
 }
 function printAge(){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const w=window.open('','_blank');if(!w){alert('Allow pop-ups to print the report.');return;}w.opener=null;
 w.document.write('<!doctype html><html><head><title>Internal Ageing Report</title><style>@page{size:A4 landscape;margin:8mm}body{font:9px Arial}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:4px;text-align:right}td:first-child,th:first-child{text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}@media print{button{display:none}}</style></head><body><h2>DB CORP LIMITED - Internal Outstanding Ageing</h2><p>As on '+esc(asOn)+' | '+esc(path.map(p=>p.label).join(' / ')||'Authorized rows')+' | INR</p><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+[...list,total].map(a=>'<tr>'+values(a).map((v,i)=>'<td>'+esc(i===0?v:Number(v).toFixed(2))+'</td>').join('')+'</tr>').join('')+'</tbody></table><button onclick="window.print()">Print / Save PDF</button></body></html>');w.document.close();
 }
 return <section className="panel" style={{padding:12}}><button onClick={onBack}>Back to Dashboard</button><h2>Horizontal Outstanding Ageing</h2><label>View <select value={mode} onChange={e=>{setMode(e.target.value);setPath([])}}><option>Unit</option><option>Executive</option></select></label><p>As on {asOn} | Net ageing in INR</p>{canManage&&<details><summary>Ageing Slab Settings</summary><label>Six upper day limits <input value={limitText} onChange={e=>setLimitText(e.target.value)}/></label><button onClick={saveLimits}>Apply Slabs</button><button onClick={()=>setLimitText(defaults.join(','))}>Restore Defaults (then Apply)</button></details>}<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button onClick={()=>setPath([])}>All</button>{path.map((p,i)=><button key={i} onClick={()=>setPath(path.slice(0,i+1))}>{p.label}</button>)}<button disabled={!path.length} onClick={()=>setPath(path.slice(0,-1))}>Back</button><button onClick={exportAge}>Export Excel</button><button onClick={exportMaster}>Master Excel (6 Sheets)</button><button onClick={printAge}>Landscape PDF Preview</button><button onClick={()=>internalReportAction('Outstanding Ageing',headers,[...list,total].map(a=>values(a).map((v,i)=>i?Number(v).toFixed(2):v)),asOn+' / '+path.map(p=>p.label).join(' / '),role,true)}>Share Internal PDF</button></div><div style={{overflowX:'auto',marginTop:12}}><table style={{whiteSpace:'nowrap'}}><thead><tr>{headers.map((h,i)=><th key={h} style={i===0?{position:'sticky',left:0,background:'#fff',zIndex:1}:undefined}>{h}</th>)}</tr></thead><tbody>{[...list,total].map(a=><tr key={a.key}>{values(a).map((v,i)=><td key={i} style={i===0?{position:'sticky',left:0,background:'#fff',zIndex:1}:undefined}>{i===0&&a!==total&&path.length<levels.length-1?<button onClick={()=>setPath([...path,{key:a.key,label:a.label}])}>{v}</button>:i===0?v:formatINR(v)}</td>)}</tr>)}</tbody></table></div></section>;
}
function RecoveryBars({items,label,value,title}){
 const max=Math.max(1,...items.map(x=>Math.abs(Number(x[value])||0)));
 return <div style={{padding:12,border:'1px solid #ddd',borderRadius:8,margin:'12px 0'}}><h3>{title}</h3>{items.map((x,i)=><div key={i} style={{marginBottom:8}}><div style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{x[label]}</span><strong>{Number(x[value]||0).toLocaleString('en-IN',{maximumFractionDigits:2})}</strong></div><div style={{height:10,background:'#eee',borderRadius:4}}><div style={{height:10,width:(Math.abs(Number(x[value])||0)/max*100)+'%',background:'#6941c6',borderRadius:4}}/></div></div>)}</div>;
}
function DailyVisitReport({rows,role,onBack,canManage}) {
 const executive=role.role==='executive'?role.executiveName:'';
 const allowed=role.role==='executive'?rows.filter(r=>r._effectiveAgent===executive):canManage?rows:[];
 const parties=Array.from(allowed.reduce((m,r)=>{const k=masterKey(r);const old=m.get(k);m.set(k,{...r,amount:(old?.amount||0)+r.amount});return m},new Map()).values());
 const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const blank=()=>({date:today(),partyKey:'',mode:'Physical Visit',person:'',collection:'',paymentMode:'',commitment:'',expected:'',next:'',remarks:''});
 const [draft,setDraft]=useState(blank),[edit,setEdit]=useState(null),[filter,setFilter]=useState(today),[end,setEnd]=useState(today),[unit,setUnit]=useState(''),[agent,setAgent]=useState('');
 const storage='abr_daily_visits_v1';
 const [history,setHistory]=useState(()=>{try{return JSON.parse(localStorage.getItem(storage)||'[]')}catch{return []}});
 const party=parties.find(r=>masterKey(r)===draft.partyKey);
 const permitted=history.filter(h=>executive?h.executive===executive:canManage);
 const visible=permitted.filter(h=>(!filter||h.date>=filter)&&(!end||h.date<=end)&&(!unit||h.unit===unit)&&(!agent||h.executive===agent));
 const summary=Array.from(visible.reduce((m,h)=>{const k=h.executive;const a=m.get(k)||{Executive:k,Entries:0,Visits:0,Collection:0,Commitment:0};a.Entries++;a.Visits+=h.mode==='Physical Visit'?1:0;a.Collection+=Number(h.collection||0);a.Commitment+=Number(h.commitment||0);m.set(k,a);return m},new Map()).values());
 function exportBackup(){const payload={version:1,exportedAt:new Date().toISOString(),records:permitted};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Daily_Visit_Backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 async function restoreBackup(event){const file=event.target.files?.[0];event.target.value='';if(!file)return;try{const parsed=JSON.parse(await file.text());if(parsed?.version!==1||!Array.isArray(parsed.records))throw Error('Unsupported backup format');if(parsed.records.length>10000)throw Error('Backup contains too many records');const clean=parsed.records.filter(h=>h&&typeof h==='object'&&typeof h.id==='string'&&typeof h.date==='string'&&typeof h.executive==='string'&&typeof h.remarks==='string'&&h.remarks.trim()&&['Physical Visit','Call','Email','WhatsApp'].includes(h.mode)&&Number.isFinite(Number(h.collection||0))&&Number(h.collection||0)>=0&&Number.isFinite(Number(h.commitment||0))&&Number(h.commitment||0)>=0);if(clean.length!==parsed.records.length)throw Error('Backup has invalid or incomplete entries');if(executive&&clean.some(h=>h.executive!==executive))throw Error('Backup contains entries belonging to another executive');if(!executive&&!canManage)throw Error('Not authorized');if(!window.confirm('Import '+clean.length+' visit entries? Existing entries with the same ID will be replaced.'))return;const all=JSON.parse(localStorage.getItem(storage)||'[]');const map=new Map(all.map(h=>[h.id,h]));for(const h of clean)map.set(h.id,h);const next=[...map.values()];localStorage.setItem(storage,JSON.stringify(next));setHistory(next);alert('Backup imported. Entries are still stored on this device only.');}catch(err){alert('Backup import failed: '+err.message);}}
 function exportDvr(){const w=DVRXLSX.utils.book_new();DVRXLSX.utils.book_append_sheet(w,DVRXLSX.utils.json_to_sheet(summary),'Executive Summary');DVRXLSX.utils.book_append_sheet(w,DVRXLSX.utils.json_to_sheet(visible.map(h=>({'Visit Date':h.date,Executive:h.executive,Unit:h.unit,'Customer Code':h.customer,Customer:h.partyName,Mode:h.mode,'Contact Person':h.person,'Outstanding Snapshot':h.outstanding,'Reported Collection':h.collection,'Payment Mode':h.paymentMode,Commitment:h.commitment,'Expected Payment':h.expected,'Next Visit':h.next,Remarks:h.remarks}))),'Visit Details');DVRXLSX.writeFile(w,'Daily_Visit_Report.xlsx');}

 const field=(k,v)=>setDraft(d=>({...d,[k]:v}));
 function save(e){e.preventDefault();if(!party||!draft.remarks.trim()||!draft.date||!executive){alert('Select a customer and enter visit date and detailed remarks.');return;}for(const [label,value] of [['Collection',draft.collection],['Commitment',draft.commitment]]){if(value!==''&&(!Number.isFinite(Number(value))||Number(value)<0)){alert(label+' must be a valid non-negative amount.');return;}}if(draft.expected&&draft.expected<draft.date){alert('Expected payment date cannot be earlier than visit date.');return;}const record={...draft,id:edit||crypto.randomUUID(),executive,customer:party.customer,partyName:party.partyName,unit:party.busiArea,type:party.typeKey,outstanding:party.amount,collection:Number(draft.collection||0),commitment:Number(draft.commitment||0)};try{const all=JSON.parse(localStorage.getItem(storage)||'[]');const next=[record,...all.filter(h=>h.id!==record.id)];localStorage.setItem(storage,JSON.stringify(next));setHistory(next);setDraft(blank());setEdit(null)}catch(err){alert(err.message)}}
 return <section className="panel" style={{padding:12}}><button onClick={onBack}>Back to Dashboard</button><h2>Daily Visit Report</h2><p>Reported collections are independent of ledger outstanding and actual collection reports.</p><div role="status" style={{padding:10,border:'1px solid #d97706',background:'#fffbeb',borderRadius:8,margin:'10px 0'}}><strong>Cloud Sync: Not connected</strong><br/>Entries are saved on this device only. Other devices and Admin cannot see them until Firebase staging is configured and tested.</div>
 {executive&&<form onSubmit={save} style={{display:'grid',gap:10,gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))'}}><label>Executive<input readOnly value={executive}/></label><label>Visit Date<input required type="date" value={draft.date} onChange={e=>field('date',e.target.value)}/></label><label>Customer<select required value={draft.partyKey} onChange={e=>field('partyKey',e.target.value)}><option value="">Select customer</option>{parties.map(r=><option key={masterKey(r)} value={masterKey(r)}>{r.busiArea} - {r.customer} - {r.partyName}</option>)}</select></label><label>Current Outstanding<input readOnly value={party?.amount??''}/></label><label>Mode<select value={draft.mode} onChange={e=>field('mode',e.target.value)}>{['Physical Visit','Call','Email','WhatsApp'].map(v=><option key={v}>{v}</option>)}</select></label><label>Contact Person<input value={draft.person} onChange={e=>field('person',e.target.value)}/></label><label>Today's Collection<input type="number" min="0" step="0.01" value={draft.collection} onChange={e=>field('collection',e.target.value)}/></label><label>Payment Mode<select value={draft.paymentMode} onChange={e=>field('paymentMode',e.target.value)}>{['','Cash','Cheque','NEFT','RTGS','UPI'].map(v=><option key={v}>{v}</option>)}</select></label><label>Commitment<input type="number" min="0" step="0.01" value={draft.commitment} onChange={e=>field('commitment',e.target.value)}/></label>{[['expected','Expected Payment Date'],['next','Next Visit Date']].map(([k,l])=><label key={k}>{l}<input type="date" value={draft[k]} onChange={e=>field(k,e.target.value)}/></label>)}<label style={{gridColumn:'1 / -1'}}>Detailed Remarks<textarea required rows={5} value={draft.remarks} onChange={e=>field('remarks',e.target.value)}/></label><button type="submit">Save Visit</button><button type="button" onClick={()=>{setDraft(blank());setEdit(null)}}>Cancel</button></form>}
 <div style={{display:'flex',flexWrap:'wrap',gap:10}}><label>From<input type="date" value={filter} onChange={e=>setFilter(e.target.value)}/></label><label>To<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Unit<select value={unit} onChange={e=>setUnit(e.target.value)}><option value="">All</option>{[...new Set(permitted.map(h=>h.unit))].map(v=><option key={v}>{v}</option>)}</select></label><label>Executive<select value={agent} onChange={e=>setAgent(e.target.value)}><option value="">All</option>{[...new Set(permitted.map(h=>h.executive))].map(v=><option key={v}>{v}</option>)}</select></label><button onClick={exportDvr}>Export Excel</button><button onClick={exportBackup}>Backup JSON</button><label style={{display:'inline-flex',alignItems:'center',gap:6}}>Restore JSON<input type="file" accept="application/json,.json" onChange={restoreBackup}/></label><button onClick={()=>internalReportAction('Daily Visit Report',['Date','Executive','Customer','Collection','Commitment','Remarks'],visible.flatMap(h=>{const parts=String(h.remarks||'').match(/.{1,65}/gs)||[''];return parts.map((p,i)=>i?['','','','','',p]:[h.date,h.executive,h.partyName,Number(h.collection).toFixed(2),Number(h.commitment).toFixed(2),p])}),filter+' to '+end,role,true)}>Share DVR PDF</button></div><RecoveryBars items={summary} label="Executive" value="Collection" title="Executive-wise Reported Collection (INR)"/><RecoveryBars items={summary} label="Executive" value="Visits" title="Executive-wise Physical Visits"/><h3>Executive Summary</h3><div style={{overflowX:'auto'}}><table><thead><tr>{['Executive','Contacts','Physical Visits','Reported Collection','Commitments'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{summary.map(a=><tr key={a.Executive}>{[a.Executive,a.Entries,a.Visits,a.Collection.toFixed(2),a.Commitment.toFixed(2)].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div><p>Entries: {visible.length} | Reported collection: INR {visible.reduce((a,h)=>a+Number(h.collection||0),0).toFixed(2)}</p><div style={{overflowX:'auto'}}><table><thead><tr>{['Date','Executive','Unit','Customer','Mode','Collection','Commitment','Expected','Next Visit','Remarks','Action'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{visible.map(h=><tr key={h.id}>{[h.date,h.executive,h.unit,h.partyName,h.mode,h.collection,h.commitment,h.expected,h.next,h.remarks].map((v,i)=><td key={i}>{v}</td>)}<td>{executive===h.executive&&<button onClick={()=>{setDraft({...h});setEdit(h.id)}}>Edit</button>}</td></tr>)}</tbody></table></div></section>;
}
function ReportActionHistory({role,canManage,onBack}){
 const [query,setQuery]=useState(''),[date,setDate]=useState('');
 let history=[];try{history=JSON.parse(localStorage.getItem('abr_report_actions_v1')||'[]')}catch{}
 const visible=history.filter(h=>(role.role==='executive'?h.actor===role.executiveName:canManage)&&(!date||h.at.slice(0,10)===date)&&[h.title,h.scope,h.actor,h.action].join(' ').toLowerCase().includes(query.toLowerCase()));
 function exportHistory(){const w=DVRXLSX.utils.book_new();DVRXLSX.utils.book_append_sheet(w,DVRXLSX.utils.json_to_sheet(visible),'Report Actions');DVRXLSX.writeFile(w,'Report_Action_History.xlsx')}
 return <section className="panel" style={{padding:12}}><button onClick={onBack}>Back to Dashboard</button><h2>Report Sharing History</h2><p>Device-local action history. Share return does not establish delivery or recipient identity.</p><label>Search<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Date (UTC)<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button onClick={exportHistory}>Export Excel</button><div style={{overflowX:'auto'}}><table><thead><tr>{['Date / Time','Report','Scope','User','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map((h,i)=><tr key={i}>{[h.at,h.title,h.scope,h.actor,h.action].map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></section>
}
function FollowUpDashboard({rows,role,canManage,onBack}){
 const [status,setStatus]=useState('All'),[unit,setUnit]=useState(''),[agent,setAgent]=useState('');
 const allowed=role.role==='executive'?rows.filter(r=>r._effectiveAgent===role.executiveName):canManage?rows:[];
 const parties=[...new Map(allowed.map(r=>[masterKey(r),r])).values()];
 const today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const records=parties.flatMap(p=>{try{const h=JSON.parse(localStorage.getItem('abr_followup_v1:'+masterKey(p))||'[]');return h.slice(0,1).map(x=>({...x,customer:p.customer,party:p.partyName,unit:p.busiArea,executive:p._effectiveAgent}))}catch{return []}});
 const visible=records.filter(r=>(!unit||r.unit===unit)&&(!agent||r.executive===agent)&&(status==='All'||(status==='Due follow-up'?r.nextDate&&r.nextDate<=today&&r.status!=='Payment Received':status==='Overdue commitment'?r.status==='Payment Promised'&&r.paymentDate&&r.paymentDate<today:r.status===status)));
 function exportReport(){const w=DVRXLSX.utils.book_new();DVRXLSX.utils.book_append_sheet(w,DVRXLSX.utils.json_to_sheet(visible),'Latest Follow-ups');DVRXLSX.writeFile(w,'Recovery_Follow_ups.xlsx')}
 return <section className="panel" style={{padding:12}}><button onClick={onBack}>Back to Dashboard</button><h2>Recovery Follow-up Dashboard</h2><p>Latest recorded follow-up per assigned customer. Device-local records only.</p><div style={{display:'flex',gap:10,flexWrap:'wrap'}}>{[['Unit',unit,setUnit,'unit'],['Executive',agent,setAgent,'executive']].map(([label,value,set,k])=><label key={k}>{label}<select value={value} onChange={e=>set(e.target.value)}><option value="">All</option>{[...new Set(records.map(r=>r[k]))].map(v=><option key={v}>{v}</option>)}</select></label>)}<label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>{['All','Due follow-up','Overdue commitment','Pending','Contacted','Payment Promised','Disputed','Payment Received','No Response'].map(v=><option key={v}>{v}</option>)}</select></label><button onClick={exportReport}>Export Excel</button></div><RecoveryBars items={['Pending','Contacted','Payment Promised','Disputed','Payment Received','No Response'].map(Status=>({Status,Count:visible.filter(r=>r.status===Status).length}))} label="Status" value="Count" title="Follow-up Status Distribution"/><p>Overdue commitments (recorded, not ledger verified): {visible.filter(r=>r.status==='Payment Promised'&&r.paymentDate&&r.paymentDate<today).length}</p><p>Customers: {visible.length} | Follow-ups due: {visible.filter(r=>r.nextDate&&r.nextDate<=today&&r.status!=='Payment Received').length} | Promised INR: {visible.filter(r=>r.status==='Payment Promised').reduce((a,r)=>a+Number(r.amount||0),0).toFixed(2)}</p><div style={{overflowX:'auto'}}><table><thead><tr>{['Unit','Executive','Customer Code','Party','Status','Mode','Commitment','Expected Payment','Next Follow-up','Remarks'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{visible.map((r,i)=><tr key={i}>{[r.unit,r.executive,r.customer,r.party,r.status,r.mode,r.amount,r.paymentDate,r.nextDate,r.remarks].map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></section>;
}
function PartyFollowUp({party}) {
 const key='abr_followup_v1:'+masterKey(party);
 const [history,setHistory]=useState(()=>{try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return []}});
 const [draft,setDraft]=useState({mode:'Call',status:'Pending',amount:'',paymentDate:'',nextDate:'',remarks:''});
 const field=(k,v)=>setDraft(d=>({...d,[k]:v}));
 function save(e){e.preventDefault();try{
 const next=[{...draft,recordedAt:new Date().toISOString()},...history];
 localStorage.setItem(key,JSON.stringify(next));setHistory(next);
 setDraft({mode:'Call',status:'Pending',amount:'',paymentDate:'',nextDate:'',remarks:''});
 }catch(err){alert('Unable to save follow-up: '+err.message)}}
 return <details style={{padding:12,border:'1px solid #ccc',borderRadius:8,margin:'12px 0'}}>
 <summary>Recovery Follow-up ({history.length})</summary>
 <p>Device-local history. Record actual communication manually.</p>
 <form onSubmit={save} style={{display:'grid',gap:8,gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))'}}>
 <label>Mode<select value={draft.mode} onChange={e=>field('mode',e.target.value)}>{['Call','Email','WhatsApp','Visit','Other'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Status<select value={draft.status} onChange={e=>field('status',e.target.value)}>{['Pending','Contacted','Payment Promised','Disputed','Payment Received','No Response'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Commitment Amount (INR)<input type="number" min="0" step="0.01" value={draft.amount} onChange={e=>field('amount',e.target.value)}/></label>
 <label>Expected Payment Date<input type="date" value={draft.paymentDate} onChange={e=>field('paymentDate',e.target.value)}/></label>
 <label>Next Follow-up Date<input type="date" value={draft.nextDate} onChange={e=>field('nextDate',e.target.value)}/></label>
 <label>Remarks<textarea required value={draft.remarks} onChange={e=>field('remarks',e.target.value)}/></label>
 <button type="submit">Save Follow-up</button></form>
 <div style={{overflowX:'auto'}}><table><thead><tr>{['Recorded','Mode','Status','Commitment','Payment Date','Next Follow-up','Remarks'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{history.map((h,i)=><tr key={i}><td>{new Date(h.recordedAt).toLocaleString()}</td><td>{h.mode}</td><td>{h.status}</td><td>{h.amount}</td><td>{h.paymentDate}</td><td>{h.nextDate}</td><td>{h.remarks}</td></tr>)}</tbody></table></div></details>;
}
function PartyContactPanel({contact={},party,rows=[],asOn}) {
 const phone=String(contact.mobile||'').replace(/[^+\d]/g,'');
 const raw=String(contact.whatsapp||contact.mobile||'').replace(/\D/g,'');
 const wa=raw.length===10?'91'+raw:raw;
 const email=String(contact.email||'').trim();
 return <div style={{padding:12,marginBottom:12,overflowWrap:'anywhere'}}>
 <strong>Party Contact Details</strong><div>Contact Person: {contact.contactPerson||'Not updated'}</div><div>Email: {email||'Not updated'}</div><div>Mobile: {contact.mobile||'Not updated'}</div><div>WhatsApp: {contact.whatsapp||'Not updated'}</div><div>Address: {contact.address||'Not updated'}</div>
 <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:8}}>
 {party&&<><button onClick={()=>printPartyStatement(party,rows,asOn,true)}>Internal PDF</button><button onClick={()=>printPartyStatement(party,rows,asOn,false)}>Customer PDF</button><button onClick={()=>sharePartyPdf(party,rows,asOn,false,false)}>Download Customer PDF</button><button onClick={()=>sharePartyPdf(party,rows,asOn,false,true)}>Share Customer PDF</button></>}
 {phone&&<a href={'tel:'+phone}>Call Party</a>}
 {email&&<a href={'mailto:'+email.replace(/[\r\n?]/g,'')+'?subject=Outstanding%20Statement'}>Compose Email</a>}
 {wa.length>=10&&wa.length<=15&&<a href={'https://wa.me/'+wa} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>}
 </div></div>;
}

export default function App() {
  const [masterOpen,setMasterOpen]=useState(false);
  const [recoveryRules,setRecoveryRules]=useState(()=>{try{const x=JSON.parse(localStorage.getItem(RULE_KEY)||'[]');return Array.isArray(x)?x:[]}catch{return []}});
  const [rulesOpen,setRulesOpen]=useState(false);
  const [customerMaster,setCustomerMaster]=useState(()=>{try{return JSON.parse(localStorage.getItem('abr_customer_master_v1')||'{}')}catch{return {}}});
  const [dataset, setDataset] = useState(EMPTY_DATASET);

  const [dateConfig, setDateConfig] = useState(() => ({
    mode: 'days',
    asOnDate: '2026-12-03',
    notDueMaxDays: 60,
    dueMaxDays: 90,
    overdueBeforeDate: '2026-09-04',
    dueUpToDate: '2026-10-04',
    special45DayRule: true,
    specialNotDueMaxDays: 45,
  }));

  // Manual Month & Year Selection for Target & Collection
  const [selectedYear, setSelectedYearRaw] = useState('2026');
  const [selectedMonth, setSelectedMonthRaw] = useState('12');
  const monthKey = getMonthKey(selectedYear, selectedMonth);

  // Tabs & Modals
  const [activeTab, setActiveTab] = useState('drilldown');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [provisionModalOpen, setProvisionModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [syncStatus, setSyncStatus] = useState('connecting'); // 'connecting' | 'live' | 'saving' | 'offline'
  const syncTimersRef = useRef({});
  const seededRef = useRef({ config: false, dataset: false });

  useEffect(() => {
    let cancelled = false;
    loadPersistedDataset().then((saved) => {
      if (cancelled || !saved) return;
      if (saved.cleared) {
        setDataset({
          rows: [],
          meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
          fileName: 'Cleared (No Data)',
          isDefault: false,
        });
      } else if (Array.isArray(saved.rows)) {
        const rebuilt = buildDataset(saved.rows);
        setDataset({
          ...rebuilt,
          fileName: saved.fileName || 'Uploaded.xlsx',
          isDefault: false,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Planning Store (Super Admin rights + Month-scoped targets, billing & party plans)
  const [store, setStore] = useState(() => loadPlanningStore());
  const [draft, setDraft] = useState({});
  const [manualSaving, setManualSaving] = useState(false);
  const [manualMessage, setManualMessage] = useState('');
  const dirty = Object.keys(draft).length > 0;
  const allowPeriodChange = () => {
    if (!dirty && !manualSaving) return true;
    alert('Save or cancel pending changes before changing the reporting period.');
    return false;
  };
  const setSelectedYear = value => { if (allowPeriodChange()) setSelectedYearRaw(value); };
  const setSelectedMonth = value => { if (allowPeriodChange()) setSelectedMonthRaw(value); };

  useEffect(() => { const warn = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const [roleState, setRoleState] = useState(() => loadRoleState());
  const [unitMode, setUnitMode] = useState('lakhs'); // 'lakhs' | 'inr'
  const [osBucketFilter, setOsBucketFilter] = useState('all');

  // Global Type/Category filter & agent mapping toggle
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [useMappedAgents, setUseMappedAgents] = useState(true);

  // 4-Level Drilldown Navigation State
  const [level, setLevel] = useState(1);
  const [selectedBusiArea, setSelectedBusiArea] = useState('ALL');
  const [selectedRecoveryExec, setSelectedRecoveryExec] = useState('ALL');
  const [selectedBucket, setSelectedBucket] = useState('all');
  const [selectedUnit, setSelectedUnit] = useState('ALL');
  const [selectedParty, setSelectedParty] = useState(null);

  // Recovery Executive Global Tab Drilldown State
  const [execSelectedAgent, setExecSelectedAgent] = useState(null);
  const [execUnitFilter, setExecUnitFilter] = useState('ALL');
  const [execBucketFilter, setExecBucketFilter] = useState('all');
  const [execSelectedParty, setExecSelectedParty] = useState(null);

  // Search & Sort States
  const [agentSearch, setAgentSearch] = useState('');
  const [agentSort, setAgentSort] = useState({ key: 'total', dir: 'desc' });
  const [partySearch, setPartySearch] = useState('');
  const [partySort, setPartySort] = useState({ key: 'total', dir: 'desc' });
  const [billSearch, setBillSearch] = useState('');
  const [billDocFilter, setBillDocFilter] = useState('ALL');
  const [billSort, setBillSort] = useState({ key: 'docDate', dir: 'asc' });
  const [execSearch, setExecSearch] = useState('');
  const [execSort, setExecSort] = useState({ key: 'overdue', dir: 'desc' });

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const monthBucket = useMemo(() => {
    const base = getMonthBucket(store, monthKey);
    const d = draft[monthKey];
    if (!d) return base;
    const byUnit = {...base.byUnit}, partyPlans = {...base.partyPlans};
    for (const [k,v] of Object.entries(d.units || {})) byUnit[k] = {...byUnit[k], ...v};
    for (const [k,v] of Object.entries(d.parties || {})) partyPlans[k] = {...partyPlans[k], ...v};
    return {...base, byUnit, partyPlans};
  }, [store, monthKey, draft]);
  const partyPlans = monthBucket.partyPlans;

  // Role permissions
  const isSuperAdmin = roleState.role === 'superadmin';
  const isDelegatedAdmin =
    roleState.role === 'admin' &&
    Boolean(roleState.adminName) &&
    (store.rights.adminUsers || []).includes(roleState.adminName);
  const canEditTargets = isSuperAdmin || isDelegatedAdmin;

  const canEditProjectedForParty = (partyAgentName) => {
    if (isSuperAdmin || isDelegatedAdmin) return true;
    if (
      roleState.role === 'executive' &&
      roleState.executiveName &&
      roleState.executiveName === partyAgentName
    ) {
      return hasExecPlanEditRight(store.rights, roleState.executiveName);
    }
    return false;
  };

  // Actual Collection updates via Daily Collection Excel Upload (or Super Admin override)
  const canEditActualManually = isSuperAdmin;

  const updateStore = (updater, syncConfigToCloud = false) => {
    setStore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      savePlanningStore(next);
      if (syncConfigToCloud) {
        setSyncStatus('saving');
        saveCloudConfig(next)
          .then(() => setSyncStatus('live'))
          .catch(() => setSyncStatus('offline'));
      }
      return next;
    });
  };

  // Real-time Cloud Sync (Firestore) for 25 concurrent users across Web & Android APK
  useEffect(() => {
    const unsubConfig = subscribeCloudConfig(
      (cloudCfg) => {
        if (!cloudCfg) {
          if (!seededRef.current.config) {
            seededRef.current.config = true;
            saveCloudConfig(loadPlanningStore()).catch(() => {});
          }
          return;
        }
        setSyncStatus('live');
        setStore((prev) => {
          const next = {
            ...prev,
            superAdminPin: cloudCfg.superAdminPin || prev.superAdminPin,
            adminPin: cloudCfg.adminPin || prev.adminPin,
            rights: {
              ...prev.rights,
              ...(cloudCfg.rights || {}),
              execPlanRights: { ...(cloudCfg.rights?.execPlanRights || {}) },
              execPins: { DEFAULT: '1111', ...(cloudCfg.rights?.execPins || {}) },
              adminUsers: Array.isArray(cloudCfg.rights?.adminUsers)
                ? cloudCfg.rights.adminUsers
                : prev.rights.adminUsers,
            },
          };
          savePlanningStore(next);
          return next;
        });
      },
      () => setSyncStatus('offline')
    );

    const unsubDataset = subscribeCloudDataset(
      (cloudDs) => {
        if (!cloudDs) {
          setSyncStatus('live');
          return;
        }
        setSyncStatus('live');
        if (cloudDs.cleared) {
          const emptyDs = {
            rows: [],
            meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
            fileName: cloudDs.fileName || 'No Data Loaded',
            isDefault: false,
          };
          setDataset(emptyDs);
          savePersistedDataset({ rows: [], fileName: emptyDs.fileName, cleared: true });
        } else {
          const rebuilt = buildDataset(cloudDs.rows || []);
          setDataset({
            ...rebuilt,
            fileName: cloudDs.fileName || 'Uploaded.xlsx',
            isDefault: false,
          });
          savePersistedDataset({
            rows: rebuilt.rows,
            fileName: cloudDs.fileName || 'Uploaded.xlsx',
            cleared: false,
          });
        }
      },
      () => setSyncStatus('offline')
    );

    return () => {
      unsubConfig();
      unsubDataset();
    };
  }, []);

  const handleRefreshAllMonths = async () => {
    try {
      const allCloudMonths = await fetchAllCloudMonths();
      setStore((prev) => {
        const mergedMonths = { ...prev.months };
        for (const [mKey, mVal] of Object.entries(allCloudMonths)) {
          mergedMonths[mKey] = {
            ...getMonthBucket(prev, mKey),
            ...mVal,
            byUnit: {
              ...getMonthBucket(prev, mKey).byUnit,
              ...(mVal.byUnit || {}),
            },
          };
        }
        const next = { ...prev, months: mergedMonths };
        savePlanningStore(next);
        return next;
      });
      setSyncStatus('live');
    } catch {
      // Keep local cache
    }
  };

  useEffect(() => {
    if (activeTab === 'monthly_summary') {
      handleRefreshAllMonths();
    }
  }, [activeTab]);

  // Real-time Month-scoped Targets, Plans, Daily Collections & Monthly Billing
  useEffect(() => {
    const unsubMonth = subscribeCloudMonth(
      monthKey,
      (cloudMonth) => {
        setSyncStatus('live');
        setStore((prev) => {
          const curr = getMonthBucket(prev, monthKey);
          const nextMonth = {
            ...curr,
            byUnit: cloudMonth.byUnit
              ? { ...createEmptyUnitTargets(), ...cloudMonth.byUnit }
              : curr.byUnit,
            partyPlans: cloudMonth.partyPlans || {},
            billingByPlanKey: cloudMonth.billingByPlanKey || null,
            billingSalesMetaByPlanKey:
              cloudMonth.billingSalesMetaByPlanKey || curr.billingSalesMetaByPlanKey || null,
            lastDailyUpload: cloudMonth.lastDailyUpload ?? null,
            lastBillingUpload: cloudMonth.lastBillingUpload ?? null,
          };
          const next = {
            ...prev,
            months: {
              ...prev.months,
              [monthKey]: nextMonth,
            },
          };
          savePlanningStore(next);
          return next;
        });
      },
      () => setSyncStatus('offline')
    );

    return () => unsubMonth();
  }, [monthKey]);

  const scheduleCloudWrite = (timerId, fn, delay = 350) => {
    if (syncTimersRef.current[timerId]) {
      clearTimeout(syncTimersRef.current[timerId]);
    }
    setSyncStatus('saving');
    syncTimersRef.current[timerId] = setTimeout(() => {
      fn()
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }, delay);
  };

  const stageManual = (kind, key, field, value) => {
    if (manualSaving) return;
    setManualMessage('');
    setDraft(prev => { const m = prev[monthKey] || {}; const group = m[kind] || {}; return {...prev, [monthKey]: {...m, [kind]: {...group, [key]: {...group[key], [field]: value}}}}; });
  };
  const handleUpdateUnitTarget = (unit, field, value) => {
    if (canEditTargets) stageManual('units', unit, field, value);
  };
  const handleChangeRole = (nextRole) => {
    if (dirty || manualSaving) { alert('Save or cancel pending changes before switching role.'); return; }
    setRoleState(nextRole);
    saveRoleState(nextRole);
  };
  const handleUpdatePartyPlan = (key, field, value) => {
    if (field === 'actual' && !canEditActualManually) return;
    stageManual('parties', key, field, value);
  };
  const saveManualChanges = async () => {
    if (!dirty || manualSaving) return;
    setManualSaving(true); setManualMessage(''); setSyncStatus('saving');
    try {
      for (const d of Object.values(draft)) {
        if (Object.keys(d.units || {}).length && !canEditTargets) throw Error('Target edit permission required');
        for (const v of Object.values(d.parties || {})) if ('actual' in v && !canEditActualManually) throw Error('Actual edit permission required');
      }
      await saveCloudManualDraft(draft, isSuperAdmin?'Super Admin':roleState.adminName || roleState.executiveName);
      setStore(prev => {
        const next = {...prev, months:{...prev.months}};
        for (const [m,d] of Object.entries(draft)) {
          const base=getMonthBucket(prev,m), byUnit={...base.byUnit}, partyPlans={...base.partyPlans};
          for(const [k,v] of Object.entries(d.units || {})) byUnit[k]={...byUnit[k],...v};
          for(const [k,v] of Object.entries(d.parties || {})) partyPlans[k]={...partyPlans[k],...v};
          next.months[m]={...base,byUnit,partyPlans};
        }
        savePlanningStore(next); return next;
      });
      setDraft({}); setSyncStatus('live'); setManualMessage('Changes saved successfully');
    } catch(e) { setSyncStatus('offline'); setManualMessage('Save incomplete. Draft retained; retry. '+(e.message || '')); }
    finally { setManualSaving(false); }
  };

  const handleApplyDailyCollection = ({
    fileName,
    matchedParties,
    updates,
    applyMode,
    importPlanIfPresent,
  }) => {
    let nextMonthPayload = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      const nextPlans = { ...currMonth.partyPlans };

      if (applyMode === 'replace') {
        for (const key of Object.keys(nextPlans)) {
          nextPlans[key] = { ...nextPlans[key], actual: 0 };
        }
      }

      const stamp = new Date().toISOString().slice(0, 10);
      for (const u of updates) {
        const prevEntry = nextPlans[u.planKey] || { projected: 0, actual: 0 };
        const nextActual =
          applyMode === 'add' ? (Number(prevEntry.actual) || 0) + u.collection : u.collection;
        const nextProjected =
          importPlanIfPresent && u.hasPlanCol ? u.plan : Number(prevEntry.projected) || 0;

        nextPlans[u.planKey] = {
          ...prevEntry,
          projected: nextProjected,
          actual: Math.round(nextActual * 100) / 100,
          updatedBy: prevEntry.updatedBy || u.agentName,
          dailySource: fileName,
          updatedAt: stamp,
        };
      }

      nextMonthPayload = {
        ...currMonth,
        partyPlans: nextPlans,
        lastDailyUpload: {
          fileName,
          matchedParties,
          date: stamp,
        },
      };

      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextMonthPayload,
        },
      };
    });

    if (nextMonthPayload) {
      setSyncStatus('saving');
      batchPublishPartyPlans(
        monthKey,
        nextMonthPayload.partyPlans,
        nextMonthPayload.billingByPlanKey,
        nextMonthPayload
      )
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  // Classify all rows
  const classifiedRows = useMemo(() => {
    const groups = new Map();
    for (const row of dataset.rows) {
      const key = JSON.stringify([row.busiArea,row.customer,row.salesOrg]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    return Array.from(groups.values()).flatMap(netDocumentRows).map((r) => {
      const entry=customerMaster[masterKey(r)];
      const typeKey=mappedType(r,entry);
      r={...r,typeKey,typeLabel:formatTypeLabel(typeKey)};
      const { status, ageDays } = classifyRow(r, dateConfig);
      return {
        ...r,
        _status: status,
        _ageDays: ageDays,
        _category: getCategoryFromType(r.typeKey),
        _effectiveAgent: entry?.executive !== undefined ? (entry.executive.trim() || "Unassigned / Blank") : (resolveRecoveryRule(r,recoveryRules) ?? (recoveryRules.some(x=>x.active) ? "Unassigned / Blank" : useMappedAgents ? r.agentName : r.rawAgentName || "Unassigned / Blank")),
      };
    });
  }, [dataset.rows, dateConfig, useMappedAgents, customerMaster,recoveryRules]);

  const allExecutiveNames = useMemo(() => {
    const set = new Set();
    for (const r of classifiedRows) {
      if (r._effectiveAgent) set.add(r._effectiveAgent);
    }
    for (const person of staffDirectory) if (person.designation === 'RECOVERY') set.add(person.name);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [classifiedRows]);

  const typeOptions = useMemo(() => {
    const map = new Map();
    for (const r of classifiedRows) {
      map.set(r.typeKey, r.typeLabel);
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [classifiedRows]);

  const scopedRows = useMemo(() => {
    return classifiedRows.filter((r) => {
      if (typeFilter !== 'ALL' && r.typeKey !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && r._category !== categoryFilter) return false;
      return true;
    });
  }, [classifiedRows, typeFilter, categoryFilter]);

  const globalTotals = useMemo(() => {
    let overdue = 0;
    let due = 0;
    let notDue = 0;
    let overdueCount = 0;
    let dueCount = 0;
    let notDueCount = 0;
    let jxAmount = 0;
    let jxCount = 0;
    let prvAmount = 0;
    let prvCount = 0;
    const parties = new Set();
    const agents = new Set();

    for (const r of scopedRows) {
      parties.add(r.customer);
      agents.add(r._effectiveAgent);
      if (r._status === 'overdue') {
        overdue += r.amount;
        overdueCount += 1;
      } else if (r._status === 'due') {
        due += r.amount;
        dueCount += 1;
      } else {
        notDue += r.amount;
        notDueCount += 1;
      }
      if (r.docType === 'JX') {
        jxAmount += r.amount;
        jxCount += 1;
      }
      if (r.provision) {
        prvAmount += r.provision;
        prvCount += 1;
      }
    }
    return {
      overdue,
      due,
      notDue,
      total: overdue + due + notDue,
      count: scopedRows.length,
      overdueCount,
      dueCount,
      notDueCount,
      jxAmount,
      jxCount,
      prvAmount,
      prvCount,
      partyCount: parties.size,
      agentCount: agents.size,
    };
  }, [scopedRows]);

  const attachPlanToPartyRows = (rows) => {
    return rows.map((p) => {
      const planKey = getPartyPlanKey(p.busiArea, p.category, p.customer);
      const entry = partyPlans[planKey] || { projected: 0, actual: 0 };
      const projected = Number(entry.projected) || 0;
      const actual = Number(entry.actual) || 0;
      return {
        ...p,
        planKey,
        projected,
        actual,
        planBalance: projected - actual,
      };
    });
  };

  const computeExecPlansMap = (rows) => {
    const partyAgentsAmt = new Map();
    for (const r of rows) {
      const planKey = getPartyPlanKey(r.busiArea, r._category, r.customer);
      if (!partyAgentsAmt.has(planKey)) {
        partyAgentsAmt.set(planKey, new Map());
      }
      const m = partyAgentsAmt.get(planKey);
      m.set(r._effectiveAgent, (m.get(r._effectiveAgent) || 0) + r.amount);
    }
    const execPlanSums = new Map();
    for (const [planKey, agentsMap] of partyAgentsAmt.entries()) {
      const entry = partyPlans[planKey];
      if (!entry) continue;
      let owner = '';
      if (entry.updatedBy && agentsMap.has(entry.updatedBy)) {
        owner = entry.updatedBy;
      } else {
        let bestAmt = -Infinity;
        for (const [ag, amt] of agentsMap.entries()) {
          if (amt > bestAmt) {
            bestAmt = amt;
            owner = ag;
          }
        }
      }
      if (!owner) continue;
      const prev = execPlanSums.get(owner) || { projected: 0, actual: 0 };
      prev.projected += Number(entry.projected) || 0;
      prev.actual += Number(entry.actual) || 0;
      execPlanSums.set(owner, prev);
    }
    return execPlanSums;
  };

  // LEVEL 2: Recovery Executive-wise inside selected Business Area
  const level2BaRows = useMemo(() => {
    if (selectedBusiArea === 'ALL') return scopedRows;
    return scopedRows.filter((r) => r.busiArea === selectedBusiArea);
  }, [scopedRows, selectedBusiArea]);

  const level2BucketFiltered = useMemo(() => {
    if (selectedBucket === 'all') return level2BaRows;
    return level2BaRows.filter((r) => r._status === selectedBucket);
  }, [level2BaRows, selectedBucket]);

  const level2RecoveryExecRows = useMemo(() => {
    const raw = aggregateRows(
      level2BucketFiltered,
      (r) => r._effectiveAgent,
      (r) => ({
        label: r._effectiveAgent,
        agentCode: r.agentCode,
      })
    );
    const execPlans = computeExecPlansMap(level2BaRows);
    const enriched = raw.map((item) => {
      const ep = execPlans.get(item.label) || { projected: 0, actual: 0 };
      return {
        ...item,
        projected: ep.projected,
        actual: ep.actual,
        planBalance: ep.projected - ep.actual,
      };
    });

    const q = agentSearch.trim().toLowerCase();
    const filtered = q
      ? enriched.filter(
          (e) =>
            e.label.toLowerCase().includes(q) ||
            (e.agentCode || '').toLowerCase().includes(q)
        )
      : enriched;

    return [...filtered].sort((a, b) => {
      const mul = agentSort.dir === 'asc' ? 1 : -1;
      if (agentSort.key === 'label') return mul * a.label.localeCompare(b.label);
      return mul * ((a[agentSort.key] || 0) - (b[agentSort.key] || 0));
    });
  }, [level2BucketFiltered, level2BaRows, partyPlans, agentSearch, agentSort]);

  const level2Totals = useMemo(() => {
    const base = sumTotals(level2RecoveryExecRows);
    const projected = level2RecoveryExecRows.reduce((s, r) => s + r.projected, 0);
    const actual = level2RecoveryExecRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [level2RecoveryExecRows]);

  // LEVEL 3: Party-wise inside Business Area + Recovery Executive
  const level3ExecRows = useMemo(() => {
    if (selectedRecoveryExec === 'ALL') return level2BaRows;
    return level2BaRows.filter((r) => r._effectiveAgent === selectedRecoveryExec);
  }, [level2BaRows, selectedRecoveryExec]);

  const level3BucketRows = useMemo(() => {
    if (selectedBucket === 'all') return level3ExecRows;
    return level3ExecRows.filter((r) => r._status === selectedBucket);
  }, [level3ExecRows, selectedBucket]);

  const level3UnitSummary = useMemo(
    () =>
      aggregateRows(
        level3BucketRows,
        (r) => r.salesOrg,
        (r) => ({ label: r.salesOrg })
      ),
    [level3BucketRows]
  );

  const level3UnitFilteredRows = useMemo(() => {
    if (selectedUnit === 'ALL') return level3BucketRows;
    return level3BucketRows.filter((r) => r.salesOrg === selectedUnit);
  }, [level3BucketRows, selectedUnit]);

  const level3PartyRows = useMemo(() => {
    const raw = aggregateRows(
      level3UnitFilteredRows,
      (r) => getPartyPlanKey(r.busiArea, r._category, r.customer),
      (r) => ({
        label: r.partyName,
        customer: r.customer,
        busiArea: r.busiArea,
        category: r._category,
        city: r.city,
        salesOrg: r.salesOrg,
        salesOff: r.salesOff,
        typeLabel: r.typeLabel,
        agentName: r._effectiveAgent,
      })
    );
    const withPlans = attachPlanToPartyRows(raw);

    const q = partySearch.trim().toLowerCase();
    const filtered = q
      ? withPlans.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.customer.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.salesOff.toLowerCase().includes(q) ||
            p.busiArea.toLowerCase().includes(q) ||
            p.agentName.toLowerCase().includes(q)
        )
      : withPlans;

    return [...filtered].sort((a, b) => {
      const mul = partySort.dir === 'asc' ? 1 : -1;
      if (partySort.key === 'label') return mul * a.label.localeCompare(b.label);
      if (partySort.key === 'oldestDate') return mul * a.oldestDate.localeCompare(b.oldestDate);
      return mul * ((a[partySort.key] || 0) - (b[partySort.key] || 0));
    });
  }, [level3UnitFilteredRows, partyPlans, partySearch, partySort]);

  const level3PartyTotals = useMemo(() => {
    const base = sumTotals(level3PartyRows);
    const projected = level3PartyRows.reduce((s, r) => s + r.projected, 0);
    const actual = level3PartyRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [level3PartyRows]);

  // LEVEL 4: Party Detail Bill-wise
  const level4AllPartyBills = useMemo(() => {
    if (!selectedParty) return [];
    return level3ExecRows.filter(
      (r) =>
        r.customer === selectedParty.customer &&
        r.busiArea === selectedParty.busiArea &&
        r._category === selectedParty.category &&
        (selectedUnit === 'ALL' ? true : r.salesOrg === selectedUnit)
    );
  }, [level3ExecRows, selectedParty, selectedUnit]);

  const level4FilteredBills = useMemo(() => {
    let list = netDocumentRows(level4AllPartyBills);
    if (
      billDocFilter === 'overdue' ||
      billDocFilter === 'due' ||
      billDocFilter === 'not_due'
    ) {
      list = list.filter((r) => r._status === billDocFilter);
    } else if (billDocFilter === 'JX') {
      list = list.filter((r) => r.docType === 'JX');
    } else if (billDocFilter === 'DZ') {
      list = list.filter((r) => r.docType === 'DZ');
    }
    const q = billSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.docNo.toLowerCase().includes(q) ||
          r.text.toLowerCase().includes(q) ||
          r.docType.toLowerCase().includes(q) ||
          r.invoiceRef.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const mul = billSort.dir === 'asc' ? 1 : -1;
      if (billSort.key === 'docDate') return mul * a.docDate.localeCompare(b.docDate);
      if (billSort.key === 'amount') return mul * (a.amount - b.amount);
      if (billSort.key === 'ageDays') return mul * (a._ageDays - b._ageDays);
      return mul * a.docNo.localeCompare(b.docNo);
    });
  }, [level4AllPartyBills, billDocFilter, billSearch, billSort]);

  const level4Summary = useMemo(() => {
    let overdue = 0;
    let due = 0;
    let notDue = 0;
    for (const b of level4AllPartyBills) {
      if (b._status === 'overdue') overdue += b.amount;
      else if (b._status === 'due') due += b.amount;
      else notDue += b.amount;
    }
    const plan = selectedParty
      ? partyPlans[
          getPartyPlanKey(selectedParty.busiArea, selectedParty.category, selectedParty.customer)
        ] || { projected: 0, actual: 0 }
      : { projected: 0, actual: 0 };
    return {
      overdue,
      due,
      notDue,
      total: overdue + due + notDue,
      gross: level4AllPartyBills.reduce((sum,b) => sum + (b.gross ?? b.amount),0),
      provision: level4AllPartyBills.reduce((sum,b) => sum + (b.provision ?? 0),0),
      projected: Number(plan.projected) || 0,
      actual: Number(plan.actual) || 0,
    };
  }, [level4AllPartyBills, selectedParty, partyPlans]);

  // Tab 2: Global Recovery Executive-wise Summary
  const execSummaryRows = useMemo(() => {
    const raw = aggregateRows(
      scopedRows,
      (r) => r._effectiveAgent,
      (r) => ({
        label: r._effectiveAgent,
        agentCode: r.agentCode,
      })
    );
    const execPlans = computeExecPlansMap(scopedRows);
    const enriched = raw.map((item) => {
      const ep = execPlans.get(item.label) || { projected: 0, actual: 0 };
      return {
        ...item,
        projected: ep.projected,
        actual: ep.actual,
        planBalance: ep.projected - ep.actual,
      };
    });

    const q = execSearch.trim().toLowerCase();
    const filtered = q
      ? enriched.filter(
          (e) =>
            e.label.toLowerCase().includes(q) ||
            (e.agentCode || '').toLowerCase().includes(q)
        )
      : enriched;

    return [...filtered].sort((a, b) => {
      const mul = execSort.dir === 'asc' ? 1 : -1;
      if (execSort.key === 'label') return mul * a.label.localeCompare(b.label);
      return mul * ((a[execSort.key] || 0) - (b[execSort.key] || 0));
    });
  }, [scopedRows, partyPlans, execSearch, execSort]);

  const execTotals = useMemo(() => {
    const base = sumTotals(execSummaryRows);
    const projected = execSummaryRows.reduce((s, r) => s + r.projected, 0);
    const actual = execSummaryRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [execSummaryRows]);

  const execAgentRows = useMemo(() => {
    if (!execSelectedAgent) return [];
    return scopedRows.filter((r) => r._effectiveAgent === execSelectedAgent);
  }, [scopedRows, execSelectedAgent]);

  const execBucketFilteredRows = useMemo(() => {
    if (execBucketFilter === 'all') return execAgentRows;
    return execAgentRows.filter((r) => r._status === execBucketFilter);
  }, [execAgentRows, execBucketFilter]);

  const execUnitRows = useMemo(
    () =>
      aggregateRows(
        execBucketFilteredRows,
        (r) => r.salesOrg,
        (r) => ({ label: r.salesOrg })
      ),
    [execBucketFilteredRows]
  );

  const execPartyRows = useMemo(() => {
    const scoped =
      execUnitFilter === 'ALL'
        ? execBucketFilteredRows
        : execBucketFilteredRows.filter((r) => r.salesOrg === execUnitFilter);
    const raw = aggregateRows(
      scoped,
      (r) => getPartyPlanKey(r.busiArea, r._category, r.customer),
      (r) => ({
        label: r.partyName,
        customer: r.customer,
        busiArea: r.busiArea,
        category: r._category,
        city: r.city,
        salesOrg: r.salesOrg,
        typeLabel: r.typeLabel,
        agentName: r._effectiveAgent,
      })
    );
    return attachPlanToPartyRows(raw);
  }, [execBucketFilteredRows, execUnitFilter, partyPlans]);

  const execPartyBills = useMemo(() => {
    if (!execSelectedParty) return [];
    return netDocumentRows(execAgentRows
      .filter(
        (r) =>
          r.customer === execSelectedParty.customer &&
          r.busiArea === execSelectedParty.busiArea
      ))
      .sort((a, b) => a.docDate.localeCompare(b.docDate));
  }, [execAgentRows, execSelectedParty]);

  // Tab 3: Type-wise Summary
  const typeSummaryRows = useMemo(
    () =>
      aggregateRows(
        classifiedRows,
        (r) => r.typeKey,
        (r) => ({ label: r.typeLabel })
      ),
    [classifiedRows]
  );
  const typeSummaryTotals = useMemo(() => sumTotals(typeSummaryRows), [typeSummaryRows]);

  // Navigation Handlers
  const goToLevel1 = () => {
    setLevel(1);
    setSelectedBusiArea('ALL');
    setSelectedRecoveryExec('ALL');
    setSelectedBucket('all');
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setCategoryFilter('ALL');
    setAgentSearch('');
    setPartySearch('');
  };

  const openBusinessArea = (busiArea, cat = 'ALL', bucket = 'all') => {
    setSelectedBusiArea(busiArea);
    setCategoryFilter(cat);
    setSelectedRecoveryExec('ALL');
    setSelectedBucket(bucket);
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setAgentSearch('');
    setPartySearch('');
    setLevel(3);
  };

  const openRecoveryExec = (agentName, bucket = selectedBucket) => {
    setSelectedRecoveryExec(agentName);
    setSelectedBucket(bucket);
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setPartySearch('');
    setLevel(3);
  };

  const openPartyDetail = (partyRow) => {
    setSelectedParty({
      customer: partyRow.customer,
      partyName: partyRow.label,
      busiArea: partyRow.busiArea,
      category: partyRow.category,
      city: partyRow.city,
      salesOrg: partyRow.salesOrg,
      salesOff: partyRow.salesOff,
      typeLabel: partyRow.typeLabel,
      agentName: partyRow.agentName,
    });
    setBillDocFilter(selectedBucket === 'all' ? 'ALL' : selectedBucket);
    setBillSearch('');
    setLevel(4);
  };

  const toggleSort = (setter, key) => {
    setter((prev) => ({
      key,
      dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc',
    }));
  };

  const handleApplyUpload = (parsed) => {
    setDataset({ ...parsed, isDefault: false });
    savePersistedDataset({ rows: parsed.rows, fileName: parsed.fileName, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(parsed.rows, parsed.fileName, parsed.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    if (parsed.meta.maxDate) {
      setDateConfig((prev) => ({ ...prev, asOnDate: parsed.meta.maxDate }));
    }
    setTypeFilter('ALL');
    goToLevel1();
    setExecSelectedAgent(null);
    setExecSelectedParty(null);
  };

  const handleApplyBilling = ({ rows: billingRows, fileName, mergeMode }) => {
    // Store monthly Billing & Sales Agent metadata per (busiArea, category, customer) for selected Month+Year
    const billingMap = {};
    const billingSalesMetaMap = {};
    for (const r of billingRows) {
      const cat = getCategoryFromType(r.typeKey);
      const pk = getPartyPlanKey(r.busiArea, cat, r.customer);
      const amt = Number(r.amount) || 0;
      billingMap[pk] = Math.round(((billingMap[pk] || 0) + amt) * 100) / 100;

      const agName = (r.rawAgentName || r.agentName || 'Unassigned / Direct').slice(0, 100);
      const agCode = (r.rawAgentCode || r.agentCode || '').slice(0, 40);
      if (!billingSalesMetaMap[pk]) {
        billingSalesMetaMap[pk] = {
          salesAgent: agName,
          salesAgentCode: agCode,
          billingAgents: {},
        };
      }
      billingSalesMetaMap[pk].billingAgents[agName] =
        Math.round(((billingSalesMetaMap[pk].billingAgents[agName] || 0) + amt) * 100) / 100;
      if (!billingSalesMetaMap[pk].salesAgentCode && agCode) {
        billingSalesMetaMap[pk].salesAgentCode = agCode;
      }
    }

    let nextMonthPayload = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      nextMonthPayload = {
        ...currMonth,
        billingByPlanKey: billingMap,
        billingSalesMetaByPlanKey: billingSalesMetaMap,
        lastBillingUpload: {
          fileName,
          rowCount: billingRows.length,
          date: new Date().toISOString().slice(0, 10),
        },
      };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextMonthPayload,
        },
      };
    });

    if (nextMonthPayload) {
      setSyncStatus('saving');
      batchPublishPartyPlans(
        monthKey,
        nextMonthPayload.partyPlans,
        billingMap,
        nextMonthPayload
      )
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }

    if (mergeMode === 'replace') {
      const rebuilt = buildDataset(billingRows);
      setDataset({ ...rebuilt, fileName: `Billing: ${fileName}`, isDefault: false });
      savePersistedDataset({
        rows: rebuilt.rows,
        fileName: `Billing: ${fileName}`,
        cleared: false,
      });
      publishCloudDataset(rebuilt.rows, `Billing: ${fileName}`, rebuilt.meta, false).catch(
        () => {}
      );
    } else if (mergeMode === 'merge') {
      const existingDocs = new Set(
        dataset.rows.map((r) => r.docNo).filter((d) => d && d !== '')
      );
      const fresh = billingRows.filter((r) => !r.docNo || !existingDocs.has(r.docNo));
      const combined = buildDataset([...dataset.rows, ...fresh]);
      const label = `${dataset.fileName} + ${fileName}`;
      setDataset({ ...combined, fileName: label, isDefault: false });
      savePersistedDataset({ rows: combined.rows, fileName: label, cleared: false });
      publishCloudDataset(combined.rows, label, combined.meta, false).catch(() => {});
    }
    goToLevel1();
  };

  const handleApplyProvision = ({ rows: prvRows, fileName, applyMode }) => {
    const baseRows = dataset.rows.filter((r) => r.docType !== 'PRV').map(r => ({...r, type:r.typeKey, salesAgentName:r.rawAgentName, salesAgent:r.rawAgentCode}));
    const combined = buildDataset([...baseRows, ...prvRows]);
    const cleanBaseName = dataset.fileName
      ? dataset.fileName.replace(/\s*\+\s*Provision:.*$/i, '')
      : 'No Data Loaded';
    const label =
      baseRows.length === 0
        ? `Provision: ${fileName}`
        : `${cleanBaseName} + Provision: ${fileName}`;

    setDataset({ ...combined, fileName: label, isDefault: false });
    savePersistedDataset({ rows: combined.rows, fileName: label, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(combined.rows, label, combined.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    goToLevel1();
  };

  const handleClearProvision = () => {
    const remaining = dataset.rows.filter((r) => r.docType !== 'PRV');
    if (remaining.length === 0) {
      const emptyDs = { ...EMPTY_DATASET, fileName: 'Cleared (No Data)' };
      setDataset(emptyDs);
      savePersistedDataset({ rows: [], fileName: 'Cleared (No Data)', cleared: true });
      setSyncStatus('saving');
      publishCloudDataset([], 'Cleared (No Data)', emptyDs.meta, true)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
      return;
    }
    const rebuilt = buildDataset(remaining);
    const label = (dataset.fileName || 'Uploaded.xlsx').replace(/\s*\+\s*Provision:.*$/i, '');
    setDataset({ ...rebuilt, fileName: label, isDefault: false });
    savePersistedDataset({ rows: rebuilt.rows, fileName: label, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(rebuilt.rows, label, rebuilt.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
  };

  const handleClearMonthPlans = () => {
    if (!isSuperAdmin) return;
    let currBucket = null;
    updateStore((prev) => {
      const curr = getMonthBucket(prev, monthKey);
      currBucket = curr;
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: { ...curr, partyPlans: {}, lastDailyUpload: null },
        },
      };
    });
    if (currBucket) {
      setSyncStatus('saving');
      clearCloudMonthPlans(monthKey, currBucket.byUnit, currBucket.lastBillingUpload)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  const handleClearMonthTargets = () => {
    if (!isSuperAdmin) return;
    let nextBucket = null;
    updateStore((prev) => {
      const curr = getMonthBucket(prev, monthKey);
      nextBucket = { ...curr, byUnit: createEmptyUnitTargets() };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextBucket,
        },
      };
    });
    if (nextBucket) {
      setSyncStatus('saving');
      saveCloudMonthMeta(monthKey, nextBucket)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  const handleRemoveFullData = () => {
    if (!isSuperAdmin) return;
    savePersistedDataset({ cleared: true, rows: [], fileName: 'Cleared (No Data)' });
    setDataset({
      rows: [],
      meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
      fileName: 'Cleared (No Data)',
      isDefault: false,
    });
    const freshStore = {
      ...getDefaultStore(),
      superAdminPin: store.superAdminPin,
      adminPin: store.adminPin,
      rights: store.rights,
    };
    updateStore(freshStore);
    setSyncStatus('saving');
    wipeAllCloudData(freshStore)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    goToLevel1();
    setExecSelectedAgent(null);
    setExecSelectedParty(null);
  };

  const renderProjectedInputCell = (partyRow) => {
    const editable = canEditProjectedForParty(partyRow.agentName);
    const val = partyRow.projected || 0;
    if (!editable) {
      return (
        <span
          className="locked-val"
          title="Plan edit locked — Super Admin controls Plan Edit Rights"
        >
          {val ? toDisplayAmount(val, unitMode) : '—'}
        </span>
      );
    }
    return (
      <input
        type="number"
        step="0.01"
        className="grid-input exec-input"
        value={rupeesToEditableNumber(val, unitMode)}
        placeholder="0"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          handleUpdatePartyPlan(
            partyRow.planKey,
            'projected',
            editableInputToRupees(e.target.value, unitMode)
          )
        }
      />
    );
  };

  const renderActualInputCell = (partyRow) => {
    const val = partyRow.actual || 0;
    if (!canEditActualManually) {
      return (
        <span
          className="locked-val"
          title="Updated via Daily Collection Excel Upload (or Super Admin)"
        >
          {val ? toDisplayAmount(val, unitMode) : '—'}
        </span>
      );
    }
    return (
      <input
        type="number"
        step="0.01"
        className="grid-input actual-input"
        value={rupeesToEditableNumber(val, unitMode)}
        placeholder="0"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          handleUpdatePartyPlan(
            partyRow.planKey,
            'actual',
            editableInputToRupees(e.target.value, unitMode)
          )
        }
      />
    );
  };

  const roleButtonLabel = isSuperAdmin
    ? 'Role: Super Admin'
    : isDelegatedAdmin
    ? `Admin: ${roleState.adminName}`
    : roleState.role === 'executive'
    ? `Exec: ${roleState.executiveName}`
    : 'Role: Read-Only';

  return (
    <div className={`app-shell ${activeTab === 'drilldown' && level >= 3 ? 'focused-drill' : ''}`} style={{paddingBottom:(canEditTargets || canEditActualManually || roleState.role === 'executive' || dirty)?100:undefined}}>
      {(canEditTargets || canEditActualManually || roleState.role === 'executive' || dirty) && <div style={{position:'fixed',bottom:0,left:0,right:0,zIndex:90,background:'#fff',borderTop:'1px solid #ccc',padding:'10px 16px',display:'flex',gap:10,alignItems:'center',justifyContent:'flex-end',flexWrap:'wrap',color:'#222'}}><span role="status" style={{marginRight:'auto'}}>{manualMessage || (dirty?'Unsaved changes':'No unsaved changes')}</span><button type="button" disabled={!dirty || manualSaving} onClick={()=>{setDraft({});setManualMessage('Changes cancelled');}}>Cancel</button><button type="button" disabled={!dirty || manualSaving} onClick={saveManualChanges} style={{background:'#166534',color:'#fff',padding:'8px 16px',borderRadius:6,opacity:(!dirty || manualSaving) ? 0.5 : 1}}>{manualSaving?'Saving…':'Save Changes'}</button></div>}
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand-left-wrap">
          <button
            type="button"
            className="hamburger-btn"
            aria-label="Open Left Menu"
            title="Open Menu (Uploaders, Super Admin Data Delete, Entry Guide)"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="brand">
            <h1>DBCL Haryana ABR</h1>
            <div className="brand-meta">
              <span className="meta-pill">OS File: {dataset.fileName}</span>
              <span className="meta-pill">
                Period: {formatMonthFullYear(selectedYear, selectedMonth)} (
                {formatFinancialYearLabel(getFinancialYearStart(selectedYear, selectedMonth))})
              </span>
              <span className="meta-pill">
                Rows: {dataset.rows.length.toLocaleString('en-IN')}
              </span>
              <span
                className="meta-pill"
                style={{
                  background:
                    syncStatus === 'live'
                      ? 'rgba(16, 185, 129, 0.28)'
                      : syncStatus === 'saving'
                      ? 'rgba(234, 179, 8, 0.35)'
                      : 'rgba(239, 68, 68, 0.3)',
                }}
              >
                <Cloud size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {syncStatus === 'live'
                  ? 'Live Cloud Sync'
                  : syncStatus === 'saving'
                  ? 'Syncing...'
                  : syncStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Offline Cache'}
              </span>
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          {activeTab !== 'drilldown' && (
            <button
              type="button"
              className="btn-role"
              onClick={() => {
                setActiveTab('drilldown');
                goToLevel1();
              }}
            >
              <ArrowLeft size={14} /> Dashboard
            </button>
          )}

        </div>
      </header>

      {(activeTab !== 'drilldown' || level !== 1) && (
        <div className="persistent-back-bar">
          <button type="button" onClick={() => {
            if (activeTab === 'drilldown' && level === 4) setLevel(3);
            else if (activeTab === 'executives' && execSelectedParty) setExecSelectedParty(null);
            else if (activeTab === 'executives' && execSelectedAgent) setExecSelectedAgent(null);
            else { setActiveTab('drilldown'); goToLevel1(); }
          }}><ArrowLeft size={18} /> Back</button>
          <button type="button" onClick={() => { setActiveTab('drilldown'); goToLevel1(); }}>Dashboard</button>
        </div>
      )}

      {/* Date Selection Control Bar */}
      <details key={`age-${activeTab}-${level}`} className="drill-ageing" open={activeTab !== 'drilldown' || level === 1 ? true : undefined}>
        {activeTab === 'drilldown' && level >= 3 && <summary>Ageing settings</summary>}
      <DateControlBar
        dateConfig={dateConfig}
        setDateConfig={setDateConfig}
        maxDocDate={dataset.meta.maxDate}
      />
      </details>

      {/* TAB 1: 4-LEVEL DRILLDOWN */}
      {activeTab === 'drilldown' && (
        <>
          <div className="context-bar">
            <nav className="breadcrumbs" aria-label="Drilldown Breadcrumbs">
              <button
                type="button"
                className={`crumb-btn ${level === 1 ? 'current' : ''}`}
                onClick={goToLevel1}
              >
                1. Target &amp; Collection ({formatMonthFullYear(selectedYear, selectedMonth)})
              </button>

              {level >= 3 && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <button
                    type="button"
                    className={`crumb-btn ${level === 3 ? 'current' : ''}`}
                    onClick={() => openRecoveryExec(selectedRecoveryExec, selectedBucket)}
                  >
                    2. Client-wise (
                    {selectedRecoveryExec === 'ALL'
                      ? (selectedBusiArea === 'ALL' ? 'All Units' : selectedBusiArea)
                      : selectedRecoveryExec}
                    )
                  </button>
                </>
              )}

              {level === 4 && selectedParty && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <span className="crumb-btn current">
                    3. Bill-wise: {selectedParty.partyName}
                  </span>
                </>
              )}
            </nav>

            <details key={`filter-${level}`} className="drill-filters" open={level === 1 ? true : undefined}><summary>Filters</summary><div className="global-filters">
              <div className="period-picker-group" title="Select Year and Month to review Dashboard reports">
                <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
                <select
                  className="filter-select"
                  aria-label="Dashboard Review Month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  className="filter-select"
                  aria-label="Dashboard Review Year"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <span className="chip" style={{ marginLeft: 2 }}>
                  {formatFinancialYearLabel(getFinancialYearStart(selectedYear, selectedMonth))}
                </span>
              </div>

              {level >= 2 && (
                <select
                  className="filter-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  title="Filter Category (COMM vs GOVT)"
                >
                  <option value="ALL">Category: All (Comm &amp; Govt)</option>
                  <option value="COMM">Category: COMM</option>
                  <option value="GOVT">Category: GOVT</option>
                </select>
              )}

              <select
                className="filter-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                title="Filter by Type"
              >
                <option value="ALL">All Types</option>
                {typeOptions.map((t) => (
                  <option key={t.key} value={t.key}>
                    Type: {t.label}
                  </option>
                ))}
              </select>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useMappedAgents}
                  onChange={(e) => setUseMappedAgents(e.target.checked)}
                />
                Map Blank Recovery Executives
              </label>
            </div></details>
          </div>

          {/* LEVEL 1: Target Vs Collection + Target Slab */}
          {level === 1 && (
            <>
              {dataset.rows.length === 0 && (
                <div className="panel" style={{ padding: '16px 18px', background: '#fffbeb', borderColor: '#fde68a' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <strong style={{ color: '#92400e', fontSize: '0.94rem' }}>
                        No Outstanding / Billing Data Loaded
                      </strong>
                      <div style={{ fontSize: '0.8rem', color: '#78350f', marginTop: 2 }}>
                        {canEditTargets
                          ? 'Use the top-left ☰ menu to upload Outstanding Detail, Daily Collection, Billing, or Provision Ledger Excel.'
                          : 'Only Admin and Super Admin can upload Excel reports. Sign in as Admin / Super Admin if you need to upload data.'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {canEditTargets ? (
                        <>
                          <button type="button" className="btn-upload" onClick={() => setUploadOpen(true)}>
                            Upload Outstanding Excel
                          </button>
                          <button type="button" className="btn-billing" onClick={() => setBillingModalOpen(true)}>
                            Upload Billing Excel
                          </button>
                          <button
                            type="button"
                            className="btn-upload"
                            style={{ background: '#7c3aed' }}
                            onClick={() => setProvisionModalOpen(true)}
                          >
                            Upload Provision Ledger
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn-primary" onClick={() => setRoleModalOpen(true)}>
                          Admin / Super Admin Login
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="kpi-grid">
                <div
                  className="kpi-card clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'all')}
                >
                  <div className="kpi-label">
                    <span>Net Total Outstanding</span>
                    <span>{globalTotals.count.toLocaleString('en-IN')} docs</span>
                  </div>
                  <div className="kpi-value">{formatINR(globalTotals.total)}</div>
                  <div className="kpi-sub">
                    {formatINR(globalTotals.total, true)} • {globalTotals.partyCount} Parties •{' '}
                    {globalTotals.agentCount} Recovery Executives
                  </div>
                </div>

                <div
                  className="kpi-card overdue clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'overdue')}
                >
                  <div className="kpi-label">
                    <span>Overdue</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.overdue / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--overdue)' }}>
                    {formatINR(globalTotals.overdue)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.overdueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div
                  className="kpi-card due clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'due')}
                >
                  <div className="kpi-label">
                    <span>Due</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.due / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--due)' }}>
                    {formatINR(globalTotals.due)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.dueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div
                  className="kpi-card notdue clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'not_due')}
                >
                  <div className="kpi-label">
                    <span>Not Due</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.notDue / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--notdue)' }}>
                    {formatINR(globalTotals.notDue)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.notDueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div className="kpi-card jx">
                  <div className="kpi-label">
                    <span>Cheque Rejects (JX)</span>
                    <span>{globalTotals.jxCount} docs</span>
                  </div>
                  <div className="kpi-value" style={{ color: '#7c3aed' }}>
                    {formatINR(globalTotals.jxAmount)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.prvCount > 0
                      ? `Provision Adj: ${formatINR(globalTotals.prvAmount)} (${globalTotals.prvCount} entries)`
                      : 'Included in Total Outstanding'}
                  </div>
                </div>
              </div>

              <MainDashboardTables
                classifiedRows={scopedRows}
                selectedYear={selectedYear}
                setSelectedYear={setSelectedYear}
                selectedMonth={selectedMonth}
                setSelectedMonth={setSelectedMonth}
                monthBucket={monthBucket}
                onUpdateUnitTarget={handleUpdateUnitTarget}
                unitMode={unitMode}
                setUnitMode={setUnitMode}
                osBucketFilter={osBucketFilter}
                setOsBucketFilter={setOsBucketFilter}
                canEditTargets={canEditTargets}
                isSuperAdmin={isSuperAdmin}
                onDrillBusinessArea={(ba, cat) => openBusinessArea(ba, cat, osBucketFilter)}
                onOpenRoleModal={() => setRoleModalOpen(true)}
                onOpenDailyCollection={() => setDailyModalOpen(true)}
                onOpenBillingUpload={() => setBillingModalOpen(true)}
              />
            </>
          )}

          {/* LEVEL 2: Recovery Executive-wise Breakdown */}
          {/* LEVEL 3: Party-wise Breakdown + Projected Plan & Daily Collection */}
          {level === 3 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <button type="button" className="btn-export" onClick={goToLevel1}>
                    <ArrowLeft size={14} /> Back
                  </button>
                  <span className="step-tag">2ND DRILLDOWN</span>
                  <h2>
                    {selectedBusiArea === 'ALL' ? 'All Units' : selectedBusiArea} · {level3PartyRows.length} Parties · {categoryFilter}
                  </h2>
                </div>

                <div className="panel-tools">
                  <div className="mode-toggle">
                    <button
                      type="button"
                      className={unitMode === 'lakhs' ? 'active' : ''}
                      onClick={() => setUnitMode('lakhs')}
                    >
                      ₹ Lakhs
                    </button>
                    <button
                      type="button"
                      className={unitMode === 'inr' ? 'active' : ''}
                      onClick={() => setUnitMode('inr')}
                    >
                      Exact ₹
                    </button>
                  </div>

                  <div className="mode-toggle">
                    {[
                      ['all', 'All'],
                      ['overdue', 'Overdues'],
                      ['due', 'Dues'],
                      ['not_due', 'Not Dues'],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={selectedBucket === k ? 'active' : ''}
                        onClick={() => {
                          setSelectedBucket(k);
                          setSelectedUnit('ALL');
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: 11,
                        color: 'var(--muted)',
                      }}
                    />
                    <input
                      type="text"
                      className="search-input"
                      style={{ paddingLeft: 30, width: 220 }}
                      placeholder="Search party, code, city..."
                      value={partySearch}
                      onChange={(e) => setPartySearch(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        adjustedExportRows(level3ExecRows.filter(r => level3PartyRows.some(p => p.customer === r.customer && p.busiArea === r.busiArea && p.category === r._category) && (selectedUnit === 'ALL' || r.salesOrg === selectedUnit))),
                        `Party_Wise_${selectedBusiArea}_${selectedRecoveryExec}_${selectedYear}_${selectedMonth}.xlsx`,
                        'Party Wise'
                      )
                    }
                  >
                    <Download size={14} /> Export Parties
                  </button>
                </div>
              </div>

              <div
                className="dashboard-helper-note drill-helper"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>
                  {roleState.role === 'viewer' ? (
                    <>
                      <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      Projected Plan is read-only. Actual Collection updates from{' '}
                      <strong>Daily Collection Excel</strong>.
                    </>
                  ) : roleState.role === 'executive' ? (
                    hasExecPlanEditRight(store.rights, roleState.executiveName) ? (
                      <>
                        Plan Edit Right <strong>GRANTED</strong> for{' '}
                        <strong>{roleState.executiveName}</strong> ({unitMode === 'lakhs' ? '₹ Lakhs' : 'Exact ₹'}).
                        Actual Collection updates via <strong>Daily Collection Excel</strong>.
                      </>
                    ) : (
                      <>
                        <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Plan Edit Right for <strong>{roleState.executiveName}</strong> is currently{' '}
                        <strong>REMOVED / LOCKED</strong> by Super Admin.
                      </>
                    )
                  ) : isSuperAdmin ? (
                    <>
                      <strong>Super Admin:</strong> Full edit access for Projected Plan &amp;
                      Actual Collection ({unitMode === 'lakhs' ? '₹ Lakhs' : 'Exact ₹'}).
                    </>
                  ) : (
                    <>
                      <strong>Admin ({roleState.adminName}):</strong> Can edit Projected Plan; Actual
                      Collection updates via <strong>Daily Collection Excel</strong>.
                    </>
                  )}
                </span>

              </div>

              {selectedBusiArea === 'ALL' && level3UnitSummary.length > 1 && (
                <div
                  style={{
                    padding: '8px 18px',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    alignItems: 'center',
                    background: '#fafbfc',
                  }}
                >
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)' }}>
                    Unit (Sales Org):
                  </span>
                  <button
                    type="button"
                    className={`preset-pill ${selectedUnit === 'ALL' ? 'active' : ''}`}
                    onClick={() => setSelectedUnit('ALL')}
                  >
                    All Units ({level3UnitSummary.length})
                  </button>
                  {level3UnitSummary.map((u) => (
                    <button
                      key={u.key}
                      type="button"
                      className={`preset-pill ${selectedUnit === u.key ? 'active' : ''}`}
                      onClick={() => setSelectedUnit(u.key)}
                    >
                      {u.label} ({formatINR(u.total, true)})
                    </button>
                  ))}
                </div>
              )}

              {level3PartyRows.length === 0 ? (
                <div className="empty-state">No parties found for this filter combination.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'label')}
                        >
                          Party Name (Click for Bills)
                          <SortIcon active={partySort.key === 'label'} dir={partySort.dir} />
                        </th>
                        {selectedBusiArea === 'ALL' && <th>BA</th>}
                        <th>Cat</th>
                        <th>Recovery Executive</th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'overdue')}
                        >
                          Overdue
                          <SortIcon active={partySort.key === 'overdue'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'due')}
                        >
                          Due
                          <SortIcon active={partySort.key === 'due'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'notDue')}
                        >
                          Not Due
                          <SortIcon active={partySort.key === 'notDue'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'total')}
                        >
                          Total OS
                          <SortIcon active={partySort.key === 'total'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'projected')}
                        >
                          Projected Plan ({unitMode === 'lakhs' ? 'L' : '₹'})
                          <SortIcon
                            active={partySort.key === 'projected'}
                            dir={partySort.dir}
                          />
                        </th>
                        <th
                          className="num col-yellow-head"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'actual')}
                        >
                          Actual Coll. ({unitMode === 'lakhs' ? 'L' : '₹'})
                          <SortIcon active={partySort.key === 'actual'} dir={partySort.dir} />
                        </th>
                        <th className="num">Balance</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      {level3PartyRows.map((row) => (
                        <tr
                          key={row.key}
                          className="clickable-row"
                          onClick={() => openPartyDetail(row)}
                        >
                          <td>{row.customer}</td>
                          <td className="link-cell">{row.label}</td>
                          {selectedBusiArea === 'ALL' && <td>{row.busiArea}</td>}
                          <td>
                            <span
                              className={`cat-badge ${
                                row.category === 'GOVT' ? 'govt' : 'comm'
                              }`}
                            >
                              {row.category}
                            </span>
                          </td>
                          <td>{row.agentName}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(row.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(row.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(row.notDue, unitMode)}
                          </td>
                          <td
                            className={`num ${row.total < 0 ? 'amt-neg' : ''}`}
                            style={{ fontWeight: 700 }}
                          >
                            {toDisplayAmount(row.total, unitMode)}
                          </td>
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {renderProjectedInputCell(row)}
                          </td>
                          <td
                            className="num col-yellow-cell"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {renderActualInputCell(row)}
                          </td>
                          <td
                            className="num"
                            style={{
                              fontWeight: 700,
                              color:
                                row.planBalance <= 0 ? 'var(--notdue)' : 'var(--overdue)',
                            }}
                          >
                            {toDisplayAmount(row.planBalance, unitMode)}
                          </td>
                          <td className="num">{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={selectedBusiArea === 'ALL' ? 5 : 4}>Total ({level3PartyRows.length} Parties)</td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.overdue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.due, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.notDue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.total, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.projected, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.actual, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.planBalance, unitMode)}
                        </td>
                        <td className="num">{level3PartyTotals.count}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* LEVEL 4: Party Detail Bill-wise */}
          {level === 4 && selectedParty && (
            <section className="panel">
<PartyFollowUp key={masterKey(selectedParty)} party={selectedParty}/>
<PartyContactPanel contact={customerMaster[masterKey(selectedParty)]} party={selectedParty} rows={level4AllPartyBills} asOn={dateConfig.asOnDate}/>

              <div className="panel-header">
                <div className="panel-title">
                  <button type="button" className="btn-export" onClick={() => setLevel(3)}>
                    <ArrowLeft size={14} /> Back to Parties
                  </button>
                  <span className="step-tag">3RD DRILLDOWN</span>
                  <h2>Party Detail Bill-wise — {selectedParty.partyName}</h2>
                </div>

                <div className="panel-tools">
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Search Doc No or Narration..."
                    value={billSearch}
                    onChange={(e) => setBillSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        level4FilteredBills.map((b) => ({
                          'Bill / Doc Date': b.docDate,
                          'Ageing Days': b._ageDays,
                          Status: b._status.toUpperCase(),
                          'Doc No.': b.docNo,
                          'Doc Type': b.docType,
                          'Invoice Ref': b.invoiceRef,
                          'Sp GL': b.spGl,
                          Unit: b.salesOrg,
                          'Sales Off': b.salesOff,
                          'Recovery Executive': b._effectiveAgent,
                          Narration: b.text,
                          'Gross O/S': b.gross,
                          'Provision Adjustment': b.provision,
                          'Net O/S': b.amount,
                        })),
                        `Party_Bills_${selectedParty.customer}.xlsx`,
                        'Bill Wise'
                      )
                    }
                  >
                    <Download size={14} /> Export Bills
                  </button>
                </div>
              </div>

              <div className="party-summary-banner">
                <div>
                  <span>Customer / BA / Category</span>
                  <strong>
                    {selectedParty.customer} • {selectedParty.busiArea} •{' '}
                    {selectedParty.category}
                  </strong>
                </div>
                <div>
                  <span>Recovery Executive</span>
                  <strong>{selectedParty.agentName}</strong>
                </div>
                <div>
                  <span>Overdue</span>
                  <strong style={{ color: 'var(--overdue)' }}>
                    {formatINR(level4Summary.overdue)}
                  </strong>
                </div>
                <div>
                  <span>Due / Not Due</span>
                  <strong>
                    {formatINR(level4Summary.due)} / {formatINR(level4Summary.notDue)}
                  </strong>
                </div>
                <div>
                  <span>Gross OS</span><strong>{formatINR(level4Summary.gross)}</strong>
                </div><div><span>Signed Provision</span><strong>{formatINR(level4Summary.provision)}</strong>
                </div><div><span>Party Net Total</span>
                  <strong>{formatINR(level4Summary.total)}</strong>
                </div>
                <div>
                  <span>Projected Plan</span>
                  <strong style={{ color: 'var(--primary)' }}>
                    {formatINR(level4Summary.projected)}
                  </strong>
                </div>
                <div>
                  <span>Actual Collection</span>
                  <strong style={{ color: 'var(--notdue)' }}>
                    {formatINR(level4Summary.actual)}
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: '10px 18px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)' }}>
                  Bill Filter:
                </span>
                {[
                  ['ALL', 'All Bills'],
                  ['overdue', 'Overdue'],
                  ['due', 'Due'],
                  ['not_due', 'Not Due'],
                  ['JX', 'JX Cheque Rejects'],
                  ['DZ', 'DZ Receipts'],
                ].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    className={`preset-pill ${billDocFilter === val ? 'active' : ''}`}
                    onClick={() => setBillDocFilter(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'docDate')}
                      >
                        Bill / Doc Date
                        <SortIcon active={billSort.key === 'docDate'} dir={billSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'ageDays')}
                      >
                        Age (Days)
                        <SortIcon active={billSort.key === 'ageDays'} dir={billSort.dir} />
                      </th>
                      <th>Status</th>
                      <th>Doc No.</th>
                      <th>Doc Type</th>
                      <th>Invoice Ref</th>
                      <th>Sp GL</th>
                      <th>Unit</th>
                      <th>Sales Off</th>
                      <th>Recovery Executive</th>
                      <th>Narration / Text</th><th className="num">Gross O/S (₹)</th><th className="num">Provision (₹)</th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'amount')}
                      >
                        Net O/S (₹)
                        <SortIcon active={billSort.key === 'amount'} dir={billSort.dir} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {level4FilteredBills.map((b) => (
                      <tr key={b.id}>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                          {formatDisplayDate(b.docDate)}
                        </td>
                        <td className="num">{b._ageDays}d</td>
                        <td>
                          <span className={`status-pill ${b._status}`}>
                            {b._status === 'not_due' ? 'Not Due' : b._status}
                          </span>
                        </td>
                        <td>{b.docNo || '—'}</td>
                        <td>
                          <span
                            className={`doc-pill ${
                              b.docType === 'JX' ? 'jx' : b.docType === 'DZ' ? 'dz' : ''
                            }`}
                          >
                            {b.docType}
                          </span>
                        </td>
                        <td>{b.invoiceRef || '—'}</td>
                        <td>{b.spGl || '—'}</td>
                        <td>{b.salesOrg}</td>
                        <td>{b.salesOff}</td>
                        <td>
                          <span className="agent-tag">
                            {b._effectiveAgent}
                            {useMappedAgents && b.agentSource === 'mapped' && (
                              <span
                                className="mapped-dot"
                                title="Mapped from party's primary Recovery Executive"
                              >
                                Mapped
                              </span>
                            )}
                          </span>
                        </td>
                        <td style={{ maxWidth: 280 }}>{b.text || '—'}</td><td className="num">{formatINR(b.gross)}</td><td className="num">{formatINR(b.provision)}</td>
                        <td
                          className={`num ${b.amount < 0 ? 'amt-neg' : ''}`}
                          style={{ fontWeight: 700 }}
                        >
                          {formatINR(b.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={11}>
                        Filtered Total ({level4FilteredBills.length} Documents)
                      </td><td className="num">{formatINR(level4FilteredBills.reduce((s,r)=>s+r.gross,0))}</td><td className="num">{formatINR(level4FilteredBills.reduce((s,r)=>s+r.provision,0))}</td>
                      <td className="num">
                        {formatINR(level4FilteredBills.reduce((s, r) => s + r.amount, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* TAB: Summary of Area-wise */}
      {activeTab === 'area_summary' && (
        <AreaSummaryReport
          classifiedRows={scopedRows}
          store={store}
          selectedYear={selectedYear}
          setSelectedYear={setSelectedYear}
          selectedMonth={selectedMonth}
          setSelectedMonth={setSelectedMonth}
          monthBucket={monthBucket}
          unitMode={unitMode}
          setUnitMode={setUnitMode}
          onDrillBusinessArea={(ba, cat) => {
            setActiveTab('drilldown');
            openBusinessArea(ba, cat, osBucketFilter);
          }}
          onBackToDashboard={() => {
            setActiveTab('drilldown');
            goToLevel1();
          }}
        />
      )}

      {/* TAB: Sales Agent-wise Billing & Outstanding */}
      {activeTab === 'sales_agents' && (
        <SalesAgentReport
          classifiedRows={scopedRows}
          selectedYear={selectedYear}
          setSelectedYear={setSelectedYear}
          selectedMonth={selectedMonth}
          setSelectedMonth={setSelectedMonth}
          monthBucket={monthBucket}
          unitMode={unitMode}
          setUnitMode={setUnitMode}
          canEditTargets={canEditTargets}
          onOpenBillingUpload={() => canEditTargets && setBillingModalOpen(true)}
          onBackToDashboard={() => {
            setActiveTab('drilldown');
            goToLevel1();
          }}
        />
      )}

      {/* TAB: Dedicated Billing Vs Collection Report for Each Unit */}
      {activeTab === 'billing' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="crumb-btn current">
                Billing Vs Collection ({formatMonthFullYear(selectedYear, selectedMonth)})
              </span>
            </div>
          </div>
          <MainDashboardTables
            classifiedRows={scopedRows}
            selectedYear={selectedYear}
            setSelectedYear={setSelectedYear}
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
            monthBucket={monthBucket}
            onUpdateUnitTarget={handleUpdateUnitTarget}
            unitMode={unitMode}
            setUnitMode={setUnitMode}
            osBucketFilter={osBucketFilter}
            setOsBucketFilter={setOsBucketFilter}
            canEditTargets={canEditTargets}
            isSuperAdmin={isSuperAdmin}
            onDrillBusinessArea={(ba, cat) => {
              setActiveTab('drilldown');
              openBusinessArea(ba, cat, osBucketFilter);
            }}
            onOpenRoleModal={() => setRoleModalOpen(true)}
            onOpenDailyCollection={() => setDailyModalOpen(true)}
            onOpenBillingUpload={() => setBillingModalOpen(true)}
            showOnlyBillingVsCollection
          />
        </>
      )}

      {/* TAB: Month-wise & Year-wise Summary (Target vs Collection & Billing vs Collection) */}
      {activeTab === 'monthly_summary' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="crumb-btn current">Month-wise &amp; Year-wise Summary</span>
            </div>
          </div>
          <MonthlySummaryReport
            classifiedRows={scopedRows}
            store={store}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            setSelectedYear={setSelectedYear}
            unitMode={unitMode}
            setUnitMode={setUnitMode}
            onJumpToMonth={(yr, mo, targetTab) => {
              setSelectedYear(yr);
              setSelectedMonth(mo);
              setActiveTab(targetTab);
              if (targetTab === 'drilldown') goToLevel1();
            }}
            onRefreshAllMonths={handleRefreshAllMonths}
          />
        </>
      )}

      {/* TAB 2: Global Recovery Executive-wise View */}
      {activeTab === 'executives' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <button
                type="button"
                className={`crumb-btn ${!execSelectedAgent ? 'current' : ''}`}
                onClick={() => {
                  setExecSelectedAgent(null);
                  setExecSelectedParty(null);
                  setExecUnitFilter('ALL');
                }}
              >
                <Users size={14} /> All Recovery Executives ({execSummaryRows.length})
              </button>

              {execSelectedAgent && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <button
                    type="button"
                    className={`crumb-btn ${!execSelectedParty ? 'current' : ''}`}
                    onClick={() => setExecSelectedParty(null)}
                  >
                    Recovery Executive: {execSelectedAgent}
                  </button>
                </>
              )}

              {execSelectedParty && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <span className="crumb-btn current">{execSelectedParty.partyName}</span>
                </>
              )}
            </div>

            <div className="global-filters">
              <div className="mode-toggle">
                <button
                  type="button"
                  className={unitMode === 'lakhs' ? 'active' : ''}
                  onClick={() => setUnitMode('lakhs')}
                >
                  ₹ Lakhs
                </button>
                <button
                  type="button"
                  className={unitMode === 'inr' ? 'active' : ''}
                  onClick={() => setUnitMode('inr')}
                >
                  Exact ₹
                </button>
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useMappedAgents}
                  onChange={(e) => setUseMappedAgents(e.target.checked)}
                />
                Map Blank Recovery Executives
              </label>
            </div>
          </div>

          {!execSelectedAgent && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <span className="step-tag">RECOVERY EXECUTIVES</span>
                  <h2>
                    Recovery Executive-wise ({formatMonthFullYear(selectedYear, selectedMonth)})
                  </h2>
                </div>
                <div className="panel-tools">
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Search Recovery Executive or code..."
                    value={execSearch}
                    onChange={(e) => setExecSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        execSummaryRows.map((e) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Recovery Executive': e.label,
                          'Executive Code': e.agentCode,
                          Overdue: e.overdue,
                          Due: e.due,
                          'Not Due': e.notDue,
                          'Total Outstanding': e.total,
                          'Projected Plan': e.projected,
                          'Actual Collection': e.actual,
                          Balance: e.planBalance,
                          Parties: e.partyCount,
                          Bills: e.count,
                        })),
                        `Recovery_Executive_Wise_${selectedYear}_${selectedMonth}.xlsx`,
                        'Recovery Executives'
                      )
                    }
                  >
                    <Download size={14} /> Export Excel
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'label')}
                      >
                        Recovery Executive
                        <SortIcon active={execSort.key === 'label'} dir={execSort.dir} />
                      </th>
                      <th>Code</th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'overdue')}
                      >
                        Overdue
                        <SortIcon active={execSort.key === 'overdue'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'due')}
                      >
                        Due
                        <SortIcon active={execSort.key === 'due'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'notDue')}
                      >
                        Not Due
                        <SortIcon active={execSort.key === 'notDue'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'total')}
                      >
                        Total OS
                        <SortIcon active={execSort.key === 'total'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'projected')}
                      >
                        Projected Plan
                        <SortIcon active={execSort.key === 'projected'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num col-yellow-head"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'actual')}
                      >
                        Actual Coll.
                        <SortIcon active={execSort.key === 'actual'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'partyCount')}
                      >
                        Parties
                        <SortIcon active={execSort.key === 'partyCount'} dir={execSort.dir} />
                      </th>
                      <th className="num">Bills</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execSummaryRows.map((row) => (
                      <tr
                        key={row.key}
                        className="clickable-row"
                        onClick={() => {
                          setExecSelectedAgent(row.key);
                          setExecUnitFilter('ALL');
                          setExecBucketFilter('all');
                          setExecSelectedParty(null);
                        }}
                      >
                        <td className="link-cell">{row.label}</td>
                        <td>{row.agentCode || '—'}</td>
                        <td className="num" style={{ color: 'var(--overdue)', fontWeight: 700 }}>
                          {toDisplayAmount(row.overdue, unitMode)}
                        </td>
                        <td className="num" style={{ color: 'var(--due)' }}>
                          {toDisplayAmount(row.due, unitMode)}
                        </td>
                        <td className="num" style={{ color: 'var(--notdue)' }}>
                          {toDisplayAmount(row.notDue, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.total, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {toDisplayAmount(row.projected, unitMode)}
                        </td>
                        <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.actual, unitMode)}
                        </td>
                        <td className="num">{row.partyCount}</td>
                        <td className="num">{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>
                        Grand Total ({execSummaryRows.length} Recovery Executives)
                      </td>
                      <td className="num">{toDisplayAmount(execTotals.overdue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.due, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.notDue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.total, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.projected, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.actual, unitMode)}</td>
                      <td className="num">—</td>
                      <td className="num">{execTotals.count}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {execSelectedAgent && !execSelectedParty && (
            <>
              <section className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <button
                      type="button"
                      className="btn-export"
                      onClick={() => setExecSelectedAgent(null)}
                    >
                      <ArrowLeft size={14} /> Back
                    </button>
                    <h2>Recovery Executive: {execSelectedAgent} — Unit-wise Summary</h2>
                  </div>

                  <div className="mode-toggle">
                    {[
                      ['all', 'All'],
                      ['overdue', 'Overdues'],
                      ['due', 'Dues'],
                      ['not_due', 'Not Dues'],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={execBucketFilter === k ? 'active' : ''}
                        onClick={() => {
                          setExecBucketFilter(k);
                          setExecUnitFilter('ALL');
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Unit (Sales Org)</th>
                        <th className="num">Overdue</th>
                        <th className="num">Due</th>
                        <th className="num">Not Due</th>
                        <th className="num">Total</th>
                        <th className="num">Parties</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        className={`clickable-row ${
                          execUnitFilter === 'ALL' ? 'selected-row' : ''
                        }`}
                        onClick={() => setExecUnitFilter('ALL')}
                      >
                        <td className="link-cell">All Units ({execUnitRows.length})</td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).overdue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).due, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).notDue, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(sumTotals(execUnitRows).total, unitMode)}
                        </td>
                        <td className="num">{execPartyRows.length}</td>
                        <td className="num">{sumTotals(execUnitRows).count}</td>
                      </tr>
                      {execUnitRows.map((u) => (
                        <tr
                          key={u.key}
                          className={`clickable-row ${
                            execUnitFilter === u.key ? 'selected-row' : ''
                          }`}
                          onClick={() => setExecUnitFilter(u.key)}
                        >
                          <td className="link-cell">{u.label}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(u.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(u.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(u.notDue, unitMode)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(u.total, unitMode)}
                          </td>
                          <td className="num">{u.partyCount}</td>
                          <td className="num">{u.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <h2>
                      Party-wise under Recovery Executive: {execSelectedAgent} (
                      {execPartyRows.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        execPartyRows.map((p) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Recovery Executive': execSelectedAgent,
                          'Business Area': p.busiArea,
                          Category: p.category,
                          Customer: p.customer,
                          'Party Name': p.label,
                          City: p.city,
                          Unit: p.salesOrg,
                          Overdue: p.overdue,
                          Due: p.due,
                          'Not Due': p.notDue,
                          Total: p.total,
                          'Projected Plan': p.projected,
                          'Actual Collection': p.actual,
                          Balance: p.planBalance,
                          Bills: p.count,
                        })),
                        `Recovery_Executive_${execSelectedAgent}_Parties.xlsx`,
                        'Parties'
                      )
                    }
                  >
                    <Download size={14} /> Export Parties
                  </button>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Party Name (Click for Bill-wise)</th>
                        <th>BA</th>
                        <th>Cat</th>
                        <th>Unit</th>
                        <th className="num">Overdue</th>
                        <th className="num">Due</th>
                        <th className="num">Not Due</th>
                        <th className="num">Total OS</th>
                        <th className="num">Projected Plan ({unitMode === 'lakhs' ? 'L' : '₹'})</th>
                        <th className="num col-yellow-head">
                          Actual Coll. ({unitMode === 'lakhs' ? 'L' : '₹'})
                        </th>
                        <th className="num">Balance</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      {execPartyRows.map((p) => (
                        <tr
                          key={p.key}
                          className="clickable-row"
                          onClick={() =>
                            setExecSelectedParty({
                              customer: p.customer,
                              partyName: p.label,
                              busiArea: p.busiArea,
                            })
                          }
                        >
                          <td>{p.customer}</td>
                          <td className="link-cell">{p.label}</td>
                          <td>{p.busiArea}</td>
                          <td>
                            <span
                              className={`cat-badge ${p.category === 'GOVT' ? 'govt' : 'comm'}`}
                            >
                              {p.category}
                            </span>
                          </td>
                          <td>{p.salesOrg}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(p.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(p.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(p.notDue, unitMode)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(p.total, unitMode)}
                          </td>
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {renderProjectedInputCell(p)}
                          </td>
                          <td
                            className="num col-yellow-cell"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {renderActualInputCell(p)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(p.planBalance, unitMode)}
                          </td>
                          <td className="num">{p.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {execSelectedAgent && execSelectedParty && (
            <section className="panel">
<PartyFollowUp key={masterKey(execSelectedParty)} party={execSelectedParty}/>
<PartyContactPanel contact={customerMaster[masterKey(execSelectedParty)]} party={execSelectedParty} rows={execPartyBills} asOn={dateConfig.asOnDate}/>

              <div className="panel-header">
                <div className="panel-title">
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() => setExecSelectedParty(null)}
                  >
                    <ArrowLeft size={14} /> Back to Parties
                  </button>
                  <h2>
                    {execSelectedParty.partyName} — Bill-wise Detail (Recovery Executive:{' '}
                    {execSelectedAgent})
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn-export"
                  onClick={() =>
                    exportRowsToExcel(
                      execPartyBills.map((b) => ({
                        'Doc Date': b.docDate,
                        'Age Days': b._ageDays,
                        Status: b._status,
                        'Doc No.': b.docNo,
                        'Doc Type': b.docType,
                        Unit: b.salesOrg,
                        Narration: b.text,
                        'Gross O/S': b.gross,
                        'Provision Adjustment': b.provision,
                        'Net O/S': b.amount,
                      })),
                      `RecExec_${execSelectedAgent}_${execSelectedParty.customer}.xlsx`,
                      'Bills'
                    )
                  }
                >
                  <Download size={14} /> Export Bills
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Bill / Doc Date</th>
                      <th className="num">Age (Days)</th>
                      <th>Status</th>
                      <th>Doc No.</th>
                      <th>Doc Type</th>
                      <th>Unit</th>
                      <th>Sales Off</th>
                      <th>Narration</th>
                      <th className="num">Gross O/S (₹)</th><th className="num">Provision (₹)</th><th className="num">Net O/S (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execPartyBills.map((b) => (
                      <tr key={b.id}>
                        <td>{formatDisplayDate(b.docDate)}</td>
                        <td className="num">{b._ageDays}d</td>
                        <td>
                          <span className={`status-pill ${b._status}`}>
                            {b._status === 'not_due' ? 'Not Due' : b._status}
                          </span>
                        </td>
                        <td>{b.docNo}</td>
                        <td>
                          <span className="doc-pill">{b.docType}</span>
                        </td>
                        <td>{b.salesOrg}</td>
                        <td>{b.salesOff}</td>
                        <td>{b.text || '—'}</td><td className="num">{formatINR(b.gross)}</td><td className="num">{formatINR(b.provision)}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {formatINR(b.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={8}>Total ({execPartyBills.length} Docs)</td><td className="num">{formatINR(execPartyBills.reduce((s,r)=>s+r.gross,0))}</td><td className="num">{formatINR(execPartyBills.reduce((s,r)=>s+r.provision,0))}</td>
                      <td className="num">
                        {formatINR(execPartyBills.reduce((s, r) => s + r.amount, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {activeTab === 'daily_visits' && <RecoveryCloudPanel key={roleState.role+':'+(roleState.executiveName||'')}/>}
      {activeTab === 'daily_visits' && <DailyVisitReport key={roleState.role+':'+(roleState.executiveName||'')} rows={classifiedRows} role={roleState} canManage={canEditTargets} onBack={()=>setActiveTab('drilldown')}/>}
      {activeTab === 'horizontal_ageing' && <HorizontalAgeing key={roleState.role+':'+(roleState.executiveName||'')} rows={classifiedRows} role={roleState} canManage={canEditTargets} asOn={dateConfig.asOnDate} onBack={()=>setActiveTab('drilldown')}/>}
      {activeTab === 'followup_dashboard' && <FollowUpDashboard rows={classifiedRows} role={roleState} canManage={canEditTargets} onBack={()=>setActiveTab('drilldown')}/>}
      {activeTab === 'report_actions' && <ReportActionHistory role={roleState} canManage={canEditTargets} onBack={()=>setActiveTab('drilldown')}/>}
      {activeTab === 'staff_directory' && canEditTargets && <StaffDirectory onBack={()=>setActiveTab('drilldown')}/>}
      {/* TAB 3: Type-wise Summary */}
      {activeTab === 'types' && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="step-tag">TYPE-WISE</span>
              <h2>Type-wise Total Outstanding (Click Type to filter Business Areas)</h2>
            </div>
            <button
              type="button"
              className="btn-export"
              onClick={() =>
                exportRowsToExcel(
                  adjustedExportRows(scopedRows),
                  'Type_Wise_Outstanding.xlsx',
                  'Type Wise'
                )
              }
            >
              <Download size={14} /> Export Excel
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th className="num">Overdue (₹)</th>
                  <th className="num">Due (₹)</th>
                  <th className="num">Not Due (₹)</th>
                  <th className="num">Total Outstanding (₹)</th>
                  <th className="num">Share %</th>
                  <th className="num">Parties</th>
                  <th className="num">Bills</th>
                </tr>
              </thead>
              <tbody>
                {typeSummaryRows.map((row) => (
                  <tr
                    key={row.key}
                    className="clickable-row"
                    onClick={() => {
                      setTypeFilter(row.key);
                      setActiveTab('drilldown');
                      goToLevel1();
                    }}
                  >
                    <td className="link-cell">{row.label}</td>
                    <td className="num" style={{ color: 'var(--overdue)' }}>
                      {formatINR(row.overdue)}
                    </td>
                    <td className="num" style={{ color: 'var(--due)' }}>
                      {formatINR(row.due)}
                    </td>
                    <td className="num" style={{ color: 'var(--notdue)' }}>
                      {formatINR(row.notDue)}
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {formatINR(row.total)}
                    </td>
                    <td className="num">
                      {typeSummaryTotals.total
                        ? ((row.total / typeSummaryTotals.total) * 100).toFixed(1)
                        : '0.0'}
                      %
                    </td>
                    <td className="num">{row.partyCount}</td>
                    <td className="num">{row.count}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Grand Total</td>
                  <td className="num">{formatINR(typeSummaryTotals.overdue)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.due)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.notDue)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.total)}</td>
                  <td className="num">100.0%</td>
                  <td className="num">—</td>
                  <td className="num">{typeSummaryTotals.count}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {rulesOpen && canEditTargets && <div className="modal-backdrop"><section className="modal-card" style={{background:"white",color:"#172033",padding:16,width:"96vw",maxHeight:"90vh",overflow:"auto"}}><button onClick={()=>setRulesOpen(false)}>Back</button><RecoveryRules value={recoveryRules} rows={classifiedRows} executives={allExecutiveNames.filter(n=>!n.startsWith("Unassigned"))} onSave={next=>{localStorage.setItem(RULE_KEY,JSON.stringify(next));setRecoveryRules(next)}}/></section></div>}
      {masterOpen && canEditTargets && <CustomerMaster rows={dataset.rows} value={customerMaster} onClose={()=>setMasterOpen(false)} onSave={next=>{try{localStorage.setItem('abr_customer_master_v1',JSON.stringify(next));setCustomerMaster(next);setMasterOpen(false);}catch(e){alert('Unable to save: '+e.message)}}}/>}
      <LeftMenuDrawer
        onInstallApp={installPrompt ? handleInstallApp : null}
        onOpenCustomerMaster={()=>{setDrawerOpen(false);setMasterOpen(true)}}
        onOpenRecoveryRules={()=>{setDrawerOpen(false);setRulesOpen(true)}}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'drilldown') goToLevel1();
        }}
        isSuperAdmin={isSuperAdmin}
        canEditTargets={canEditTargets}
        roleLabel={roleButtonLabel}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onOpenRoleModal={() => setRoleModalOpen(true)}
        onOpenOutstandingUpload={() => canEditTargets && setUploadOpen(true)}
        onOpenDailyCollectionUpload={() => canEditTargets && setDailyModalOpen(true)}
        onOpenBillingUpload={() => canEditTargets && setBillingModalOpen(true)}
        onOpenProvisionUpload={() => canEditTargets && setProvisionModalOpen(true)}
        onClearMonthPlans={handleClearMonthPlans}
        onClearMonthTargets={handleClearMonthTargets}
        onRemoveFullData={handleRemoveFullData}
      />

      <UploadModal
        isOpen={uploadOpen && canEditTargets}
        onClose={() => setUploadOpen(false)}
        onApplyDataset={handleApplyUpload}
      />

      <BillingModal
        isOpen={billingModalOpen && canEditTargets}
        onClose={() => setBillingModalOpen(false)}
        onApplyBilling={handleApplyBilling}
      />

      <DailyCollectionModal
        isOpen={dailyModalOpen && canEditTargets}
        onClose={() => setDailyModalOpen(false)}
        datasetRows={classifiedRows}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onApplyDailyCollection={handleApplyDailyCollection}
      />

      <ProvisionModal
        isOpen={provisionModalOpen && canEditTargets}
        onClose={() => setProvisionModalOpen(false)}
        datasetRows={dataset.rows}
        existingProvisionCount={globalTotals.prvCount}
        existingProvisionTotal={globalTotals.prvAmount}
        onApplyProvision={handleApplyProvision}
        onClearProvision={handleClearProvision}
      />

      <RoleModal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        roleState={roleState}
        onChangeRole={handleChangeRole}
        store={store}
        onUpdateStore={(updater) => updateStore(updater, true)}
        executives={allExecutiveNames}
      />
    </div>
  );
}
