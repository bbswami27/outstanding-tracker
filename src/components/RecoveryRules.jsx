import React,{useState} from 'react';
import * as XLSX from 'xlsx';
export const RULE_KEY='abr_recovery_rules_v1';
const fields=['busiArea','city','customer','custGrp','typeKey','salesOff'];
const norm=x=>String(x??'').trim().toUpperCase();
const wildcard=x=>!norm(x)||norm(x)==='ALL'||norm(x)==='*';
export function resolveRecoveryRule(row,rules){
 const matches=rules.filter(r=>r.active&&fields.every(k=>wildcard(r[k])||norm(r[k])===norm(row[k])));
 matches.sort((a,b)=>Number(a.priority)-Number(b.priority)||fields.filter(k=>!wildcard(b[k])).length-fields.filter(k=>!wildcard(a[k])).length);
 if(!matches.length)return null;
 const a=matches[0],score=r=>fields.filter(k=>!wildcard(r[k])).length;
 if(matches.some(b=>Number(b.priority)===Number(a.priority)&&score(b)===score(a)&&norm(b.executive)!==norm(a.executive)))return 'Unassigned / Conflict';
 return a.executive;
}
const blank=()=>({id:crypto.randomUUID(),active:true,priority:100,executive:'',...Object.fromEntries(fields.map(k=>[k,'']))});
export default function RecoveryRules({value,onSave,rows,executives,cloud=false}){
 const [draft,setDraft]=useState(value),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const edit=(id,k,v)=>setDraft(d=>d.map(r=>r.id===id?{...r,[k]:v}:r));
 const valid=d=>d.every(r=>r.executive.trim()&&String(r.priority).trim()&&Number.isInteger(Number(r.priority))&&Number(r.priority)>=0);
 const exportFile=()=>{const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(draft.length?draft:[blank()]),'Rules');XLSX.writeFile(w,'Recovery_Mapping_Rules.xlsx')};
 async function upload(e){try{const f=e.target.files[0];if(!f)return;const w=XLSX.read(await f.arrayBuffer());const d=XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]],{defval:''}).map(x=>({...blank(),...Object.fromEntries(fields.map(k=>[k,String(x[k]??'').trim()])),executive:String(x.executive??'').trim(),priority:x.priority,active:!['FALSE','0','NO'].includes(norm(x.active))}));if(!d.length||!valid(d))throw Error('Invalid or empty rules');if(window.confirm('Replace draft rules with imported rules?'))setDraft(d);}catch(e){setMsg(e.message)}finally{e.target.value=''}}
 const counts=new Map();for(const r of rows){const name=resolveRecoveryRule(r,draft)||'No rule';const v=counts.get(name)||{docs:0,cents:0,customers:new Set()};v.docs++;v.cents+=Math.round(Number(r.amount||0)*100);v.customers.add(JSON.stringify([r.busiArea,r.customer]));counts.set(name,v);}
 return <section style={{padding:12,border:'1px solid #ccc',marginBottom:12}}><h3>Recovery Executive Mapping Rules</h3><p>Blank filters match all. Lower priority number wins; equal priority prefers more specific rules. Manual customer mapping overrides rules. {cloud?'Shared cloud configuration.':'Device-local only.'}</p><button onClick={()=>setDraft(d=>[...d,blank()])}>Add Rule</button> <button onClick={exportFile}>Download Excel</button> <input type="file" accept=".xlsx,.xls" onChange={upload}/><div style={{overflowX:'auto'}}><table><thead><tr>{['Active','Priority','BA','City','Customer Code','Customer Group','Customer Type','Sales Office','Executive','Action'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{draft.map(r=><tr key={r.id}><td><input type="checkbox" checked={r.active} onChange={e=>edit(r.id,'active',e.target.checked)}/></td><td><input type="number" min="0" value={r.priority} onChange={e=>edit(r.id,'priority',e.target.value)}/></td>{fields.map(k=><td key={k}><input value={r[k]} onChange={e=>edit(r.id,k,e.target.value)}/></td>)}<td><select value={r.executive} onChange={e=>edit(r.id,'executive',e.target.value)}><option value="">Select</option>{Array.from(new Set([...executives,r.executive].filter(Boolean))).map(n=><option key={n}>{n}</option>)}</select></td><td><button onClick={()=>setDraft(d=>d.filter(x=>x.id!==r.id))}>Remove</button></td></tr>)}</tbody></table></div><p>Preview (document rows, before manual overrides): {Array.from(counts,([k,v])=>k+': '+v.customers.size+' customers / '+v.docs+' documents / ₹'+(v.cents/100).toLocaleString('en-IN')).join(' | ')}</p><button onClick={()=>{setDraft(value);setMsg('Discarded')}}>Cancel Rules</button> <button disabled={busy||!valid(draft)} onClick={async()=>{setBusy(true);try{await onSave(draft);setMsg(cloud?'Cloud rules saved':'Rules saved on this device')}catch(e){setMsg(e.message)}finally{setBusy(false)}}}>Save & Apply Rules</button><p role="status">{msg}</p></section>
}
