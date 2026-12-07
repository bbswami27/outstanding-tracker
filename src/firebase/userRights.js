import { collection, doc, getDocsFromServer, getDocFromServer, updateDoc } from 'firebase/firestore';
import { db } from './firebaseClient';
import { authorizedIdentity } from './namedSession';
import { permissions } from './rolePermissions';
async function requireSuperadmin(){const me=await authorizedIdentity();if(me.role!=='superadmin')throw Error('Super Admin required');return me;}
export async function loadUserProfiles(){await requireSuperadmin();const result=await getDocsFromServer(collection(db,'abr_v2_users'));return result.docs.map(d=>({...d.data(),id:d.id}));}
export async function saveUserRights(uid,disabledRights){
 const me=await requireSuperadmin();
 if(typeof uid!=='string'||!uid||uid.includes('/')||uid===me.uid||!Array.isArray(disabledRights))throw Error('Invalid user or rights');
 const ref=doc(db,'abr_v2_users',uid),snapshot=await getDocFromServer(ref),profile=snapshot.data();
 if(!profile||profile.role==='superadmin')throw Error('Protected or missing account');
 const allowed=permissions({...profile,active:true,disabledRights:[]});
 if(disabledRights.some(r=>typeof r!=='string'||!allowed.can(r)))throw Error('Invalid right for role');
 await updateDoc(ref,{disabledRights:[...new Set(disabledRights)]});
}
