import React from 'react';
import SecureLogin from './SecureLogin';
import UserRightsPanel from './UserRightsPanel';
import {ROLE_LABELS} from '../firebase/rolePermissions';
export default function SecureAccessPreview(){
 return <SecureLogin>{identity=><main style={{padding:24}}><h2>{ROLE_LABELS[identity.role]} – Login verification</h2><p>Authorized scope: {identity.role==='executive'?'Assigned customers':'All Haryana units'}</p><p>Outstanding data access is not enabled in this preview.</p>{identity.role==='superadmin'&&<UserRightsPanel key={identity.uid} identity={identity}/>}</main>}</SecureLogin>;
}
