import { collection, query, where, getDocsFromServer } from 'firebase/firestore';
import { db } from './firebaseClient';
import { authorizedIdentity } from './namedSession';
export async function loadSecureDashboard(){
 const me=await authorizedIdentity();
 const scoped=(name,field)=>{const ref=collection(db,name);return me.role==='executive'?query(ref,where(field,'==',me.uid)):ref};
 const [customers,activity]=await Promise.all([getDocsFromServer(scoped('abr_v2_customers','executiveUid')),getDocsFromServer(scoped('abr_v2_activity','ownerUid'))]);
 const current=await authorizedIdentity();
 if(current.uid!==me.uid||current.role!==me.role)throw Error('Session changed');
 return {scope:me.role==='executive'?'assigned':'haryana',customers:customers.docs.map(d=>({...d.data(),id:d.id})),activity:activity.docs.map(d=>({...d.data(),id:d.id}))};
}
