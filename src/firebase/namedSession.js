import { signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from './firebaseClient';

export async function authorizedIdentity(user = auth.currentUser) {
  if (!user || user.isAnonymous) throw new Error('Email/password login required');
  const snapshot = await getDocFromServer(doc(db, 'abr_v2_users', user.uid));
  const profile = snapshot.data();
  if (auth.currentUser?.uid !== user.uid || profile?.active !== true ||
      !['superadmin', 'admin', 'executive', 'recovery_head', 'abr_executive'].includes(profile.role)) {
    throw new Error('Account not authorized');
  }
  return { uid: user.uid, email: user.email, role: profile.role };
}
export async function loginNamed(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  try { return await authorizedIdentity(credential.user); }
  catch (error) { await signOut(auth); throw error; }
}
export const logoutNamed = () => signOut(auth);
export function observeNamedSession(callback) {
  let generation = 0;
  const unsubscribe = onAuthStateChanged(auth, async user => {
    const current = ++generation;
    callback(null, 'checking');
    try {
      const identity = await authorizedIdentity(user);
      if (current === generation) callback(identity, 'ready');
    } catch {
      if (current === generation) callback(null, 'signed-out');
    }
  });
  return () => { generation++; unsubscribe(); };
}

export const resetNamedPassword = email => sendPasswordResetEmail(auth,email.trim());
