import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, ensureFirebaseAuth } from './firebaseClient';

const CHUNK_SIZE = 900;

function nowIso() {
  return new Date().toISOString();
}

export function sanitizePlanKey(planKey) {
  return String(planKey || 'UNKNOWN')
    .replace(/[^A-Za-z0-9_ .-]/g, '_')
    .slice(0, 120);
}

export function toCompactRow(r) {
  return {
    p: r.partyName || '',
    ci: r.city || '',
    t: r.typeKey || '',
    cg: r.custGrp || '',
    dn: r.docNo || '',
    fy: r.fiscalYear || '',
    cl: r.cluster || '',
    ir: r.invoiceRef || '',
    so: r.salesOff || '',
    c: r.customer || '',
    sa: r.rawAgentCode || '',
    san: r.rawAgentName || '',
    ba: r.busiArea || '',
    dd: r.docDate || '',
    dt: r.docType || '',
    sg: r.spGl || '',
    a: Number(r.amount) || 0,
    tx: r.text || '',
    sorg: r.salesOrg || '',
  };
}

export function subscribeCloudConfig(onUpdate, onError) {
  let unsub = () => {};
  let active = true;

  ensureFirebaseAuth()
    .then(() => {
      if (!active) return;
      const ref = doc(db, 'abr_state', 'config');
      unsub = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) {
            onUpdate(snap.data());
          } else {
            onUpdate(null);
          }
        },
        (err) => onError?.(err)
      );
    })
    .catch((err) => onError?.(err));

  return () => {
    active = false;
    unsub();
  };
}

export async function saveCloudConfig(store) {
  await ensureFirebaseAuth();
  const ref = doc(db, 'abr_state', 'config');
  const payload = {
    superAdminPin: String(store.superAdminPin || '1234').slice(0, 16),
    adminPin: String(store.adminPin || '5678').slice(0, 16),
    rights: {
      planEditMode: ['all', 'allowlist', 'none'].includes(store.rights?.planEditMode)
        ? store.rights.planEditMode
        : 'all',
      execPlanRights: store.rights?.execPlanRights || {},
      execPins: store.rights?.execPins || {},
      adminUsers: Array.isArray(store.rights?.adminUsers)
        ? store.rights.adminUsers.slice(0, 50)
        : [],
      allowExecActualEdit: Boolean(store.rights?.allowExecActualEdit),
    },
    updatedAt: nowIso(),
  };
  await setDoc(ref, payload);
}

export function subscribeCloudDataset(onDatasetUpdate, onError) {
  let unsub = () => {};
  let active = true;
  let lastVersion = '';

  ensureFirebaseAuth()
    .then(() => {
      if (!active) return;
      const metaRef = doc(db, 'abr_state', 'dataset_meta');
      unsub = onSnapshot(
        metaRef,
        async (snap) => {
          if (!snap.exists()) {
            onDatasetUpdate(null);
            return;
          }
          const meta = snap.data();
          const versionKey = `${meta.updatedAt}_${meta.chunkCount}_${meta.cleared}`;
          if (versionKey === lastVersion) return;
          lastVersion = versionKey;

          if (meta.cleared || meta.chunkCount === 0) {
            onDatasetUpdate({
              cleared: Boolean(meta.cleared),
              fileName: meta.fileName || 'Cleared (No Data)',
              rows: [],
              meta: meta.meta || {
                rowCount: 0,
                minDate: '',
                maxDate: '',
                mappedCount: 0,
                unassignedCount: 0,
              },
            });
            return;
          }

          try {
            const chunksSnap = await getDocs(collection(db, 'abr_dataset_chunks'));
            const chunks = [];
            chunksSnap.forEach((d) => {
              const data = d.data();
              if (typeof data.index === 'number' && data.index < meta.chunkCount) {
                chunks.push(data);
              }
            });
            chunks.sort((a, b) => a.index - b.index);
            const allRows = [];
            for (const ch of chunks) {
              if (Array.isArray(ch.rows)) {
                allRows.push(...ch.rows);
              }
            }
            onDatasetUpdate({
              cleared: false,
              fileName: meta.fileName || 'Cloud Dataset.xlsx',
              rows: allRows,
              meta: meta.meta,
            });
          } catch (err) {
            onError?.(err);
          }
        },
        (err) => onError?.(err)
      );
    })
    .catch((err) => onError?.(err));

  return () => {
    active = false;
    unsub();
  };
}

export async function publishCloudDataset(rows, fileName, metaInfo, cleared = false) {
  await ensureFirebaseAuth();
  const stamp = nowIso();
  const compactRows = cleared ? [] : rows.map(toCompactRow);
  const chunkCount = cleared ? 0 : Math.ceil(compactRows.length / CHUNK_SIZE);

  // Write chunks first
  for (let i = 0; i < chunkCount; i += 1) {
    const slice = compactRows.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    await setDoc(doc(db, 'abr_dataset_chunks', `chunk_${i}`), {
      index: i,
      rows: slice,
      updatedAt: stamp,
    });
  }

  // Delete leftover chunks if dataset shrunk
  const existingChunks = await getDocs(collection(db, 'abr_dataset_chunks'));
  const deletes = [];
  existingChunks.forEach((d) => {
    const m = d.id.match(/^chunk_(\d+)$/);
    if (m && Number(m[1]) >= chunkCount) {
      deletes.push(deleteDoc(d.ref));
    }
  });
  if (deletes.length > 0) {
    await Promise.all(deletes);
  }

  // Publish dataset_meta atomically last so listeners fetch consistent chunks
  await setDoc(doc(db, 'abr_state', 'dataset_meta'), {
    fileName: String(fileName || 'Uploaded.xlsx').slice(0, 200),
    rowCount: compactRows.length,
    cleared: Boolean(cleared),
    chunkCount,
    meta: {
      rowCount: Number(metaInfo?.rowCount) || compactRows.length,
      minDate: String(metaInfo?.minDate || ''),
      maxDate: String(metaInfo?.maxDate || ''),
      mappedCount: Number(metaInfo?.mappedCount) || 0,
      unassignedCount: Number(metaInfo?.unassignedCount) || 0,
    },
    updatedAt: stamp,
  });
}

export function subscribeCloudMonth(monthKey, onMonthUpdate, onError) {
  let unsubDoc = () => {};
  let unsubPlans = () => {};
  let active = true;

  let latestMeta = null;
  let latestPlans = {};
  let latestBilling = {};
  let latestBillingMeta = {};

  const emit = () => {
    onMonthUpdate({
      monthKey,
      byUnit: latestMeta?.byUnit || null,
      lastDailyUpload: latestMeta?.lastDailyUpload || null,
      lastBillingUpload: latestMeta?.lastBillingUpload || null,
      partyPlans: latestPlans,
      billingByPlanKey: Object.keys(latestBilling).length > 0 ? latestBilling : null,
      billingSalesMetaByPlanKey:
        Object.keys(latestBillingMeta).length > 0 ? latestBillingMeta : null,
    });
  };

  ensureFirebaseAuth()
    .then(() => {
      if (!active) return;

      unsubDoc = onSnapshot(
        doc(db, 'abr_months', monthKey),
        (snap) => {
          latestMeta = snap.exists() ? snap.data() : null;
          emit();
        },
        (err) => onError?.(err)
      );

      unsubPlans = onSnapshot(
        collection(db, 'abr_months', monthKey, 'party_plans'),
        (snap) => {
          const nextPlans = {};
          const nextBilling = {};
          const nextBillingMeta = {};
          snap.forEach((d) => {
            const data = d.data();
            nextPlans[d.id] = {
              projected: Number(data.projected) || 0,
              actual: Number(data.actual) || 0,
              updatedBy: data.updatedBy || '',
              dailySource: data.dailySource || '',
              updatedAt: data.updatedAt || '',
            };
            if (typeof data.billing === 'number' && data.billing !== 0) {
              nextBilling[d.id] = data.billing;
            }
            if (data.salesAgent || data.billingAgents) {
              nextBillingMeta[d.id] = {
                salesAgent: data.salesAgent || '',
                salesAgentCode: data.salesAgentCode || '',
                billingAgents:
                  data.billingAgents && typeof data.billingAgents === 'object'
                    ? data.billingAgents
                    : null,
              };
            }
          });
          latestPlans = nextPlans;
          latestBilling = nextBilling;
          latestBillingMeta = nextBillingMeta;
          emit();
        },
        (err) => onError?.(err)
      );
    })
    .catch((err) => onError?.(err));

  return () => {
    active = false;
    unsubDoc();
    unsubPlans();
  };
}

export async function saveCloudMonthMeta(monthKey, monthBucket) {
  await ensureFirebaseAuth();
  await setDoc(doc(db, 'abr_months', monthKey), {
    byUnit: monthBucket.byUnit || {},
    lastDailyUpload: monthBucket.lastDailyUpload || null,
    lastBillingUpload: monthBucket.lastBillingUpload || null,
    updatedAt: nowIso(),
  });
}

export async function saveCloudPartyPlan(monthKey, planKey, entry, existingBillingMeta) {
  await ensureFirebaseAuth();
  const safeKey = sanitizePlanKey(planKey);
  const payload = {
    projected: Number(entry.projected) || 0,
    actual: Number(entry.actual) || 0,
    updatedBy: String(entry.updatedBy || '').slice(0, 100),
    updatedAt: nowIso(),
  };
  if (typeof entry.billing === 'number') {
    payload.billing = entry.billing;
  }
  if (entry.dailySource) {
    payload.dailySource = String(entry.dailySource).slice(0, 200);
  }
  if (existingBillingMeta?.salesAgent) {
    payload.salesAgent = String(existingBillingMeta.salesAgent).slice(0, 100);
  }
  if (existingBillingMeta?.salesAgentCode) {
    payload.salesAgentCode = String(existingBillingMeta.salesAgentCode).slice(0, 40);
  }
  if (existingBillingMeta?.billingAgents && typeof existingBillingMeta.billingAgents === 'object') {
    payload.billingAgents = existingBillingMeta.billingAgents;
  }
  await setDoc(doc(db, 'abr_months', monthKey, 'party_plans', safeKey), payload);
}

async function commitBatchedWrites(ops) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + BATCH_LIMIT);
    for (const op of slice) {
      if (op.type === 'set') batch.set(op.ref, op.data);
      else if (op.type === 'delete') batch.delete(op.ref);
    }
    await batch.commit();
  }
}

export async function batchPublishPartyPlans(monthKey, partyPlansMap, billingMap, monthBucketMeta) {
  await ensureFirebaseAuth();
  const stamp = nowIso();
  const salesMetaMap = monthBucketMeta?.billingSalesMetaByPlanKey || {};
  const allKeys = new Set([
    ...Object.keys(partyPlansMap || {}),
    ...Object.keys(billingMap || {}),
    ...Object.keys(salesMetaMap || {}),
  ]);

  const ops = [
    {
      type: 'set',
      ref: doc(db, 'abr_months', monthKey),
      data: {
        byUnit: monthBucketMeta.byUnit || {},
        lastDailyUpload: monthBucketMeta.lastDailyUpload || null,
        lastBillingUpload: monthBucketMeta.lastBillingUpload || null,
        updatedAt: stamp,
      },
    },
  ];

  for (const key of allKeys) {
    const safeKey = sanitizePlanKey(key);
    const p = partyPlansMap?.[key] || { projected: 0, actual: 0 };
    const docData = {
      projected: Number(p.projected) || 0,
      actual: Number(p.actual) || 0,
      updatedBy: String(p.updatedBy || '').slice(0, 100),
      updatedAt: stamp,
    };
    if (p.dailySource) {
      docData.dailySource = String(p.dailySource).slice(0, 200);
    }
    if (billingMap && typeof billingMap[key] === 'number') {
      docData.billing = billingMap[key];
    }
    const sm = salesMetaMap[key];
    if (sm?.salesAgent) {
      docData.salesAgent = String(sm.salesAgent).slice(0, 100);
    }
    if (sm?.salesAgentCode) {
      docData.salesAgentCode = String(sm.salesAgentCode).slice(0, 40);
    }
    if (sm?.billingAgents && typeof sm.billingAgents === 'object') {
      docData.billingAgents = sm.billingAgents;
    }
    ops.push({
      type: 'set',
      ref: doc(db, 'abr_months', monthKey, 'party_plans', safeKey),
      data: docData,
    });
  }

  await commitBatchedWrites(ops);
}

export async function clearCloudMonthPlans(monthKey, currByUnit, lastBillingUpload) {
  await ensureFirebaseAuth();
  const snap = await getDocs(collection(db, 'abr_months', monthKey, 'party_plans'));
  const ops = [
    {
      type: 'set',
      ref: doc(db, 'abr_months', monthKey),
      data: {
        byUnit: currByUnit || {},
        lastDailyUpload: null,
        lastBillingUpload: lastBillingUpload || null,
        updatedAt: nowIso(),
      },
    },
  ];
  snap.forEach((d) => {
    ops.push({ type: 'delete', ref: d.ref });
  });
  await commitBatchedWrites(ops);
}

export async function wipeAllCloudData(keepStore) {
  await ensureFirebaseAuth();
  await saveCloudConfig(keepStore);
  await publishCloudDataset([], 'Cleared (No Data)', { rowCount: 0 }, true);

  const monthsSnap = await getDocs(collection(db, 'abr_months'));
  const ops = [];
  for (const mDoc of monthsSnap.docs) {
    const plansSnap = await getDocs(collection(db, 'abr_months', mDoc.id, 'party_plans'));
    plansSnap.forEach((pDoc) => ops.push({ type: 'delete', ref: pDoc.ref }));
    ops.push({
      type: 'set',
      ref: mDoc.ref,
      data: {
        byUnit: {},
        lastDailyUpload: null,
        lastBillingUpload: null,
        updatedAt: nowIso(),
      },
    });
  }
  await commitBatchedWrites(ops);
}

export async function fetchAllCloudMonths() {
  await ensureFirebaseAuth();
  const monthsSnap = await getDocs(collection(db, 'abr_months'));
  const result = {};

  await Promise.all(
    monthsSnap.docs.map(async (mDoc) => {
      const mData = mDoc.data();
      const plansSnap = await getDocs(collection(db, 'abr_months', mDoc.id, 'party_plans'));
      const partyPlans = {};
      const billingByPlanKey = {};
      const billingSalesMetaByPlanKey = {};
      plansSnap.forEach((pDoc) => {
        const pd = pDoc.data();
        partyPlans[pDoc.id] = {
          projected: Number(pd.projected) || 0,
          actual: Number(pd.actual) || 0,
          updatedBy: pd.updatedBy || '',
          dailySource: pd.dailySource || '',
          updatedAt: pd.updatedAt || '',
        };
        if (typeof pd.billing === 'number' && pd.billing !== 0) {
          billingByPlanKey[pDoc.id] = pd.billing;
        }
        if (pd.salesAgent || pd.billingAgents) {
          billingSalesMetaByPlanKey[pDoc.id] = {
            salesAgent: pd.salesAgent || '',
            salesAgentCode: pd.salesAgentCode || '',
            billingAgents:
              pd.billingAgents && typeof pd.billingAgents === 'object' ? pd.billingAgents : null,
          };
        }
      });
      result[mDoc.id] = {
        byUnit: mData.byUnit || {},
        lastDailyUpload: mData.lastDailyUpload || null,
        lastBillingUpload: mData.lastBillingUpload || null,
        partyPlans,
        billingByPlanKey: Object.keys(billingByPlanKey).length > 0 ? billingByPlanKey : null,
        billingSalesMetaByPlanKey:
          Object.keys(billingSalesMetaByPlanKey).length > 0 ? billingSalesMetaByPlanKey : null,
      };
    })
  );

  return result;
}

// Manual edits are committed atomically and merge only edited fields.
export async function saveCloudManualDraft(draft, updatedBy) {
  await ensureFirebaseAuth();
  const batch = writeBatch(db);
  let count = 0;
  for (const [monthKey, changes] of Object.entries(draft)) {
    const units = changes.units || {};
    if (Object.keys(units).length) {
      batch.set(doc(db, 'abr_months', monthKey), {byUnit: units, updatedAt: nowIso()}, {merge:true});
      count++;
    }
    for (const [key, fields] of Object.entries(changes.parties || {})) {
      batch.set(doc(db, 'abr_months', monthKey, 'party_plans', sanitizePlanKey(key)), {...fields, updatedBy: String(updatedBy || '').slice(0,100), updatedAt: nowIso()}, {merge:true});
      count++;
    }
  }
  if (count > 400) throw Error('Too many edits for one save. Cancel and save in smaller groups.');
  if (count) await batch.commit();
}
