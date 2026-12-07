export const ROLE_LABELS = Object.freeze({superadmin:'Super Admin',admin:'Admin',recovery_head:'Recovery Head',abr_executive:'ABR Executive',executive:'Recovery Executive'});
const head=['recoveryMapping','recoveryTarget','collectionProjection'];
const abr=['customerTypeMapping','recoveryTarget','collectionProjection','outstandingUpload','provisionUpload','billingUpload','collectionUpload'];
const defaults={superadmin:[...new Set([...head,...abr,'manageUsers','staffEdit'])],admin:[...new Set([...head,...abr,'staffEdit'])],recovery_head:head,abr_executive:abr,executive:[]};
export function permissions(profile){
 const role=profile?.role;
 if(profile?.active!==true||!Object.hasOwn(defaults,role))return {scope:'none',can:()=>false};
 const disabled=Array.isArray(profile.disabledRights)?profile.disabledRights:[];
 return {scope:role==='executive'?'assigned':'haryana',can:right=>defaults[role].includes(right)&&(role==='superadmin'||!disabled.includes(right))};
}
