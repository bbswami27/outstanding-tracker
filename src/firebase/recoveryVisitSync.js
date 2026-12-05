// Staging adapter: use only with createRecoveryCloud and named accounts.
export function createVisitSync(cloud) {
 const money = (value) => {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n < 0) throw Error('Invalid amount');
  return Math.round(n * 100) / 100;
 };
 const date = (value, required = false) => {
  if (!value && !required) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) throw Error('Invalid date');
  return value;
 };
 return {
  async submit(partyId, entry) {
   const me = await cloud.identity();
   if (me.role !== 'executive') throw Error('Executive account required');
   const party = (await cloud.customers()).find(p => p.id === partyId && p.executiveUid === me.uid);
   if (!party) throw Error('Customer not assigned');
   const remarks = String(entry.remarks || '').trim();
   if (!remarks || remarks.length > 4000) throw Error('Remarks required (maximum 4000 characters)');
   if (!['Physical Visit','Call','Email','WhatsApp'].includes(entry.mode)) throw Error('Invalid contact mode');
   return cloud.addActivity(partyId,'visit',{
    visitDate:date(entry.visitDate,true), mode:entry.mode,
    contactPerson:String(entry.contactPerson || '').slice(0,200),
    collection:money(entry.collection), commitment:money(entry.commitment),
    paymentMode:String(entry.paymentMode || '').slice(0,50),
    paymentDate:date(entry.paymentDate), nextDate:date(entry.nextDate), remarks
   });
  },
  async report({from='',to='',executiveUid='',partyId=''} = {}) {
   const records = (await cloud.activities()).filter(r => r.kind === 'visit' &&
    (!from || r.payload.visitDate >= from) && (!to || r.payload.visitDate <= to) &&
    (!executiveUid || r.ownerUid === executiveUid) && (!partyId || r.partyId === partyId));
   const summary = new Map();
   for (const r of records) {
    const s = summary.get(r.ownerUid) || {executiveUid:r.ownerUid,entries:0,visits:0,collection:0,commitment:0};
    s.entries++; if(r.payload.mode === 'Physical Visit') s.visits++;
    s.collection += Math.round(money(r.payload.collection)*100);
    s.commitment += Math.round(money(r.payload.commitment)*100);
    summary.set(r.ownerUid,s);
   }
   return {records,summary:[...summary.values()].map(s=>({...s,collection:s.collection/100,commitment:s.commitment/100}))};
  }
 };
}
// No outstanding ledger writes. Server-side rules and staging integration required.
