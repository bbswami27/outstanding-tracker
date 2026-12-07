import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, collection, query, where, getDocs, addDoc, setDoc, serverTimestamp } from 'firebase/firestore';

// Explicit separate staging project only; never reuse the legacy app.
export function createRecoveryCloud(config) {
 if (!config?.projectId || config.projectId === 'dbcl-haryana-abr') throw Error('Separate staging Firebase project required');
 const app=initializeApp(config,'recovery-v2'), auth=getAuth(app), db=getFirestore(app);
 async function identity(){
  const user=auth.currentUser;
  if(!user||user.isAnonymous)throw Error('Named account required');
  const snap=await getDoc(doc(db,'abr_v2_users',user.uid));
  const profile=snap.data();
  if(!profile?.active||!['superadmin','admin','executive'].includes(profile.role))throw Error('Account not authorized');
  return {uid:user.uid,role:profile.role};
 }
 async function list(name,field){
  const me=await identity(),ref=collection(db,name);
  const snap=await getDocs(me.role==='executive'?query(ref,where(field,'==',me.uid)):ref);
  return snap.docs.map(d=>({...d.data(),id:d.id}));
 }
 return {
  async login(email,password){await signInWithEmailAndPassword(auth,email,password);try{return await identity()}catch(e){await signOut(auth);throw e}},
  logout:()=>signOut(auth),
  identity,
  customers:()=>list('abr_v2_customers','executiveUid'),
  activities:()=>list('abr_v2_activity','ownerUid'),
  async staff(){const me=await identity();if(me.role==='executive')throw Error('Manager required');return list('abr_v2_staff','unused')},
  async saveStaff(id,data){const me=await identity();if(me.role==='executive')throw Error('Manager required');if(!id||id.includes('/'))throw Error('Invalid staff ID');const fields=Object.fromEntries(['name','businessArea','city','designation','email','phone'].map(k=>[k,String(data[k]||'').trim()]));if(!fields.name||!fields.businessArea)throw Error('Name and business area required');await setDoc(doc(db,'abr_v2_staff',id),fields)},
  async saveCustomer(id,data){const me=await identity();if(me.role==='executive')throw Error('Manager required');await setDoc(doc(db,'abr_v2_customers',id),data,{merge:true})},
  async addActivity(partyId,kind,payload){const me=await identity();if(!['visit','followup'].includes(kind))throw Error('Invalid activity');return addDoc(collection(db,'abr_v2_activity'),{ownerUid:me.uid,partyId,kind,payload,createdAt:serverTimestamp()})}
 };
}
