import {doc,getDocFromServer,setDoc,serverTimestamp} from 'firebase/firestore';
import {db} from './firebaseClient';
import {authorizedIdentity} from './namedSession';
const ref=()=>doc(db,'abr_v2_recovery_rules','current');
export async function loadRecoveryRules(){
 const who=await authorizedIdentity();
 if(who.role==='executive')throw Error('Not authorized');
 const snap=await getDocFromServer(ref());
 if((await authorizedIdentity()).uid!==who.uid)throw Error('Session changed');
 return snap.exists()?snap.data().rules:[];
}
export async function saveRecoveryRules(rules){
 const who=await authorizedIdentity();
 if(!['superadmin','admin','recovery_head'].includes(who.role))throw Error('Not authorized');
 if(!Array.isArray(rules)||rules.length>200||rules.some(r=>typeof r.executive!=='string'||!r.executive.trim()||!Number.isInteger(Number(r.priority))||Number(r.priority)<0))throw Error('Invalid rules');
 await setDoc(ref(),{rules,updatedBy:who.uid,updatedAt:serverTimestamp()});
}
