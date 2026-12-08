import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from './firebaseClient';
import {authorizedIdentity} from './namedSession';
const ref=()=>doc(db,'abr_v2_recovery_rules','current');
export async function loadRecoveryRules(){
 const who=await authorizedIdentity();
 if(who.role==='executive')throw Error('Not authorized');
 const snap=await getDocFromServer(ref());
 if((await authorizedIdentity()).uid!==who.uid)throw Error('Session changed');
 return {rules:snap.data()?.rules||[],revision:snap.data()?.updatedAt?.toMillis()??null};
}
export async function saveRecoveryRules(rules,revision){
 const who=await authorizedIdentity();
 if(!['superadmin','admin','recovery_head'].includes(who.role))throw Error('Not authorized');
 if(!Array.isArray(rules)||rules.length>200||rules.some(r=>typeof r.executive!=='string'||!r.executive.trim()||!Number.isInteger(Number(r.priority))||Number(r.priority)<0))throw Error('Invalid rules');
 await runTransaction(db,async tx=>{const snap=await tx.get(ref());if((snap.data()?.updatedAt?.toMillis()??null)!==revision)throw Error('Rules changed on another device. Reload before saving.');tx.set(ref(),{rules,updatedBy:who.uid,updatedAt:serverTimestamp()});});
 return loadRecoveryRules();
}
