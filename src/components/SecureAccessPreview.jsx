import RecoveryRules from './RecoveryRules';
import {loadRecoveryRules,saveRecoveryRules} from '../firebase/recoveryRulesCloud';
import React,{useEffect,useState} from 'react';
import SecureLogin from './SecureLogin';
import UserRightsPanel from './UserRightsPanel';
import {ROLE_LABELS} from '../firebase/rolePermissions';
import {loadSecureDashboard} from '../firebase/secureDashboard';
import {readHaryanaSnapshot} from '../firebase/secureFinancialRead';
function FinancialSummary(){
 const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setBusy(true);setError('');setResult(null);try{const {rows,manifest}=await readHaryanaSnapshot();const units=new Map();for(const r of rows){const key=r.ba||'Unassigned';const item=units.get(key)||{unit:key,count:0,cents:0};item.count++;item.cents+=Math.round(r.a*100);units.set(key,item)}setResult({units:[...units.values()],count:rows.length,updatedAt:manifest.updatedAt})}catch(e){setError(e.message)}finally{setBusy(false)}}
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n/100);
 return <section><h3>Haryana financial snapshot</h3><p>Read-only reconciliation preview. Load only after legacy writes are paused. Signed source totals are not verified customer net outstanding.</p><button disabled={busy} onClick={load}>{busy?'Loading…':'Load snapshot'}</button>{error&&<p role="alert">{error}</p>}{result&&<><p>Rows: {result.count} · {result.updatedAt}</p><table><thead><tr><th>Business Area</th><th>Rows</th><th>Signed source amount</th></tr></thead><tbody>{result.units.map(u=><tr key={u.unit}><td>{u.unit}</td><td>{u.count}</td><td>{money(u.cents)}</td></tr>)}</tbody><tfoot><tr><th>Total</th><td>{result.count}</td><td>{money(result.units.reduce((s,u)=>s+u.cents,0))}</td></tr></tfoot></table></>}</section>
}
function CloudRules({customers}){
 const [rules,setRules]=useState(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;loadRecoveryRules().then(x=>{if(live)setRules(x)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[version]);
 return <section><p>Shared rule configuration. Saving does not yet migrate customer assignments.</p><button onClick={()=>{setRules(null);setError('');setVersion(x=>x+1)}}>Reload cloud rules</button>{error&&<p role="alert">{error}</p>}{rules&&<RecoveryRules cloud key={version} value={rules.rules} rows={[]} executives={[...new Set(customers.map(c=>c.executiveName).filter(Boolean))]} onSave={async next=>{setRules(await saveRecoveryRules(next,rules.revision))}}/>}</section>
}
function Dashboard({identity}){
 const [tab,setTab]=useState('customers'),[data,setData]=useState(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let live=true;setData(null);setError('');loadSecureDashboard().then(d=>{if(live)setData(d)}).catch(()=>{if(live)setError('Unable to read authorized data. Check published rules and account profile.')});return()=>{live=false}},[identity.uid,identity.role,refresh]);
 const records=data?.activity.filter(a=>a.kind===tab)||[];
 return <main style={{padding:16}}><h2>{ROLE_LABELS[identity.role]}</h2><p>Scope: {identity.role==='executive'?'Assigned customers':'All Haryana units'}</p><p>Secure preview — financial migration not enabled.</p><nav style={{display:'flex',flexWrap:'wrap',gap:8}}>{[['customers','Customer Master'],['visit','Daily Visit'],['followup','Follow-up'],...(identity.role!=='executive'?[['financial','Financial Snapshot']]:[]),...(['superadmin','admin','recovery_head'].includes(identity.role)?[['rules','Recovery Mapping Rules']]:[]),...(identity.role==='superadmin'?[['rights','User Rights']]:[])].map(([id,label])=><button key={id} onClick={()=>setTab(id)}>{label}</button>)}<button onClick={()=>setRefresh(x=>x+1)}>Refresh</button></nav>{tab==='financial'&&identity.role!=='executive'?<FinancialSummary/>:tab==='rights'&&identity.role==='superadmin'?<UserRightsPanel identity={identity}/>:tab==='rules'&&['superadmin','admin','recovery_head'].includes(identity.role)?<CloudRules customers={data?.customers||[]}/>:error?<p role="alert">{error}</p>:!data?<p>Loading authorized records…</p>:<div style={{overflowX:'auto'}}>{tab==='customers'?<table><thead><tr><th>Customer</th><th>Party</th><th>Unit</th><th>Executive</th></tr></thead><tbody>{data.customers.map(c=><tr key={c.id}><td>{c.customerCode}</td><td>{c.partyName}</td><td>{c.unit}</td><td>{c.executiveName}</td></tr>)}</tbody></table>:<table><thead><tr><th>Party</th><th>Date</th><th>Collection</th><th>Status</th><th>Remarks</th></tr></thead><tbody>{records.map(a=><tr key={a.id}><td>{a.partyId}</td><td>{a.payload?.visitDate||a.payload?.date}</td><td>{a.payload?.collection??''}</td><td>{a.payload?.status}</td><td>{a.payload?.remarks}</td></tr>)}</tbody></table>}</div>}</main>;
}
export default function SecureAccessPreview(){return <SecureLogin>{identity=><Dashboard key={identity.uid+':'+identity.role} identity={identity}/>}</SecureLogin>}
