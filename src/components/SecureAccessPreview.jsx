import React,{useEffect,useState} from 'react';
import SecureLogin from './SecureLogin';
import UserRightsPanel from './UserRightsPanel';
import {ROLE_LABELS} from '../firebase/rolePermissions';
import {loadSecureDashboard} from '../firebase/secureDashboard';
function Dashboard({identity}){
 const [tab,setTab]=useState('customers'),[data,setData]=useState(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let live=true;setData(null);setError('');loadSecureDashboard().then(d=>{if(live)setData(d)}).catch(()=>{if(live)setError('Unable to read authorized data. Check published rules and account profile.')});return()=>{live=false}},[identity.uid,identity.role,refresh]);
 const records=data?.activity.filter(a=>a.kind===tab)||[];
 return <main style={{padding:16}}><h2>{ROLE_LABELS[identity.role]}</h2><p>Scope: {identity.role==='executive'?'Assigned customers':'All Haryana units'}</p><p>Secure preview — financial migration not enabled.</p><nav style={{display:'flex',flexWrap:'wrap',gap:8}}>{[['customers','Customer Master'],['visit','Daily Visit'],['followup','Follow-up'],...(identity.role==='superadmin'?[['rights','User Rights']]:[])].map(([id,label])=><button key={id} onClick={()=>setTab(id)}>{label}</button>)}<button onClick={()=>setRefresh(x=>x+1)}>Refresh</button></nav>{tab==='rights'&&identity.role==='superadmin'?<UserRightsPanel identity={identity}/>:error?<p role="alert">{error}</p>:!data?<p>Loading authorized records…</p>:<div style={{overflowX:'auto'}}>{tab==='customers'?<table><thead><tr><th>Customer</th><th>Party</th><th>Unit</th><th>Executive</th></tr></thead><tbody>{data.customers.map(c=><tr key={c.id}><td>{c.customerCode}</td><td>{c.partyName}</td><td>{c.unit}</td><td>{c.executiveName}</td></tr>)}</tbody></table>:<table><thead><tr><th>Party</th><th>Date</th><th>Collection</th><th>Status</th><th>Remarks</th></tr></thead><tbody>{records.map(a=><tr key={a.id}><td>{a.partyId}</td><td>{a.payload?.visitDate||a.payload?.date}</td><td>{a.payload?.collection??''}</td><td>{a.payload?.status}</td><td>{a.payload?.remarks}</td></tr>)}</tbody></table>}</div>}</main>;
}
export default function SecureAccessPreview(){return <SecureLogin>{identity=><Dashboard key={identity.uid+':'+identity.role} identity={identity}/>}</SecureLogin>}
