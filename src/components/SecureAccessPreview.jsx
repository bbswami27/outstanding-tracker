import React from 'react';
import SecureLogin from './SecureLogin';
export default function SecureAccessPreview(){
 return <SecureLogin>{identity=><main style={{padding:24}}><h2>{identity.role==='executive'?'Recovery Executive':'Administration'} – Login verification</h2><p>Account verified. Outstanding data access is not enabled in this preview.</p></main>}</SecureLogin>;
}
