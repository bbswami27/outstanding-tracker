import React,{useState} from 'react';
import {ROLE_LABELS,permissions} from '../firebase/rolePermissions';
const rights=['recoveryMapping','customerTypeMapping','recoveryTarget','collectionProjection','outstandingUpload','provisionUpload','billingUpload','collectionUpload','staffEdit'];
export default function UserRightsPanel({identity,profiles=[]}){
 const [uid,setUid]=useState(''),[disabled,setDisabled]=useState([]),[message,setMessage]=useState('');
 if(identity?.role!=='superadmin')return null;
 const selected=profiles.find(p=>p.id===uid);
 const available=selected?rights.filter(r=>permissions({...selected,disabledRights:[]}).can(r)):[];
 function choose(id){const p=profiles.find(x=>x.id===id);setUid(id);setDisabled(Array.isArray(p?.disabledRights)?p.disabledRights:[]);setMessage('')}
 function exportReview(){const blob=new Blob([JSON.stringify({uid,disabledRights:disabled},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rights-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage('Review exported. No database changes made.')}
 return <section style={{padding:16}}><h2>User Rights Management</h2><p>Review only — trusted administrator must apply approved profile changes.</p><select value={uid} onChange={e=>choose(e.target.value)}><option value="">Select user</option>{profiles.filter(p=>p.role!=='superadmin').map(p=><option key={p.id} value={p.id}>{p.email||p.id} — {ROLE_LABELS[p.role]||p.role}</option>)}</select>{selected&&<><p>Scope: {permissions(selected).scope}</p>{available.map(r=><label key={r} style={{display:'block'}}><input type="checkbox" checked={!disabled.includes(r)} onChange={e=>setDisabled(old=>e.target.checked?old.filter(x=>x!==r):[...new Set([...old,r])])}/>{r}</label>)}<button onClick={exportReview}>Export rights for approval</button></>}{message&&<p role="status">{message}</p>}</section>
}
