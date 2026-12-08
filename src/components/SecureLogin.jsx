import React,{useEffect,useState} from 'react';
import {loginNamed,logoutNamed,observeNamedSession} from '../firebase/namedSession';

export default function SecureLogin({children}){
 const [identity,setIdentity]=useState(null),[status,setStatus]=useState('checking');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>observeNamedSession((user,state)=>{setIdentity(user);setStatus(state)}),[]);
 async function submit(e){
  e.preventDefault();setBusy(true);setError('');
  try{await loginNamed(email,password)}catch{setError('Login failed or account not authorized. Contact your administrator.')}finally{setPassword('');setBusy(false)}
 }
 async function logout(){setIdentity(null);setStatus('checking');try{await logoutNamed()}catch{setStatus('signed-out');setError('Sign-out failed. Close the application and retry.')}}
 if(status==='checking')return <main style={{padding:24}}>Verifying account…</main>;
 if(identity)return <><header style={{padding:12,display:'flex',justifyContent:'space-between',flexWrap:'wrap'}}><span>{identity.email} · {identity.role}</span><button onClick={logout}>Logout</button></header>{typeof children==='function'?children(identity):null}</>;
 return <main style={{maxWidth:420,margin:'8vh auto',padding:24}}><h1>DBCL Haryana ABR</h1><p>Finance &amp; Accounts · Authorized employee login</p><form onSubmit={submit} style={{display:'grid',gap:12}}><label>Email<input style={{width:'100%'}} type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input style={{width:'100%'}} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button disabled={busy} type="submit">{busy?'Signing in…':'Sign in'}</button>{error&&<p role="alert">{error}</p>}</form></main>;
}
