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
 const manifest=after.data();
 if(!Number.isInteger(manifest.chunkCount)||manifest.chunkCount<0||!Number.isInteger(manifest.rowCount)||manifest.rowCount<0)throw Error('Invalid manifest');
 const ordered=chunks.docs.map(d=>d.data()).sort((a,b)=>a.index-b.index);
 if(ordered.length!==manifest.chunkCount||ordered.some((c,i)=>c.index!==i||c.updatedAt!==manifest.updatedAt||!Array.isArray(c.rows)))throw Error('Incomplete or inconsistent snapshot');
 const rows=ordered.flatMap(c=>c.rows);
 if(rows.length!==manifest.rowCount||rows.some(r=>!Number.isFinite(r.a)))throw Error('Row reconciliation failed');
 return {manifest,rows};
}
// Legacy writers are not atomic. Use only after authorized administrator pauses writes.
