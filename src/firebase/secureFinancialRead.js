import {collection,doc,getDocsFromServer,getDocFromServer} from 'firebase/firestore';
import {db} from './firebaseClient';
import {authorizedIdentity} from './namedSession';
export async function readHaryanaSnapshot(){
 const me=await authorizedIdentity();
 if(!['superadmin','admin','recovery_head','abr_executive'].includes(me.role))throw Error('Haryana access required');
 const ref=doc(db,'abr_state','dataset_meta');
 const before=await getDocFromServer(ref);
 if(!before.exists())throw Error('Dataset manifest missing');
 const chunks=await getDocsFromServer(collection(db,'abr_dataset_chunks'));
 const after=await getDocFromServer(ref);
 const current=await authorizedIdentity();
 if(current.uid!==me.uid||current.role!==me.role||!after.exists()||JSON.stringify(before.data())!==JSON.stringify(after.data()))throw Error('Session or dataset changed; retry');
 return {manifest:after.data(),chunks:chunks.docs.map(d=>({id:d.id,data:d.data()}))};
}
// Legacy writers are not atomic. Use only after authorized administrator pauses writes.
