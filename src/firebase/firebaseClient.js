import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyCmIt0Hswmcht8H0S9vgI3A6bxvi-Bc6DY',
  authDomain: 'dbcl-haryana-abr.firebaseapp.com',
  projectId: 'dbcl-haryana-abr',
  storageBucket: 'dbcl-haryana-abr.firebasestorage.app',
  messagingSenderId: '889294708880',
  appId: '1:889294708880:web:d60dcdd1c17172d7f37815',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

let authPromise = null;

export function ensureFirebaseAuth() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!authPromise) {
    authPromise = signInAnonymously(auth)
      .then((cred) => cred.user)
      .catch((err) => {
        authPromise = null;
        throw err;
      });
  }
  return authPromise;
}
