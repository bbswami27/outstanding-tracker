import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Cloud,
  Crown,
  Download,
  Eye,
  FileMinus2,
  FileSpreadsheet,
  Layers,
  Lock,
  Menu,
  MonitorDown,
  PieChart,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import AreaSummaryReport from './components/AreaSummaryReport';
import BillingModal from './components/BillingModal';
import DailyCollectionModal from './components/DailyCollectionModal';
import DateControlBar from './components/DateControlBar';
import LeftMenuDrawer from './components/LeftMenuDrawer';
import MainDashboardTables from './components/MainDashboardTables';
import MonthlySummaryReport from './components/MonthlySummaryReport';
import ProvisionModal from './components/ProvisionModal';
import RoleModal from './components/RoleModal';
import SalesAgentReport from './components/SalesAgentReport';
import UploadModal from './components/UploadModal';
import {
  clearPersistedDataset,
  loadPersistedDataset,
  savePersistedDataset,
} from './utils/datasetStorage';
import {
  batchPublishPartyPlans,
  clearCloudMonthPlans,
  fetchAllCloudMonths,
  publishCloudDataset,
  saveCloudConfig,
  saveCloudMonthMeta,
  saveCloudPartyPlan,
  subscribeCloudConfig,
  subscribeCloudDataset,
  subscribeCloudMonth,
  wipeAllCloudData,
} from './firebase/syncService';
import {
  aggregateRows,
  buildDataset,
  classifyRow,
  exportRowsToExcel,
  formatDisplayDate,
  formatINR,
  sumTotals,
} from './utils/outstandingEngine';
import {
  MONTHS,
  YEARS,
  editableInputToRupees,
  formatFinancialYearLabel,
  formatMonthFullYear,
  getCategoryFromType,
  getFinancialYearStart,
  getMonthBucket,
  getMonthKey,
  getPartyPlanKey,
  hasExecPlanEditRight,
  loadPlanningStore,
  loadRoleState,
  rupeesToEditableNumber,
  savePlanningStore,
  saveRoleState,
  toDisplayAmount,
  createEmptyUnitTargets,
  getDefaultStore,
} from './utils/planningStorage';

const EMPTY_DATASET = {
  rows: [],
  meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
  fileName: 'No Data Loaded',
  isDefault: false,
};

function SortIcon({ active, dir }) {
  if (!active) return <span style={{ opacity: 0.35, marginLeft: 4 }}>↕</span>;
  return <span style={{ marginLeft: 4 }}>{dir === 'asc' ? '↑' : '↓'}</span>;
}

const BUCKET_LABELS = {
  all: 'All Outstanding',
  overdue: 'Overdues',
  due: 'Dues',
  not_due: 'Not Dues',
};

export default function App() {
  const [dataset, setDataset] = useState(EMPTY_DATASET);

  const [dateConfig, setDateConfig] = useState(() => ({
    mode: 'days',
    asOnDate: '2026-12-03',
    notDueMaxDays: 60,
    dueMaxDays: 90,
    overdueBeforeDate: '2026-09-04',
    dueUpToDate: '2026-10-04',
    special45DayRule: true,
    specialNotDueMaxDays: 45,
  }));

  // Manual Month & Year Selection for Target & Collection
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedMonth, setSelectedMonth] = useState('12');
  const monthKey = getMonthKey(selectedYear, selectedMonth);

  // Tabs & Modals
  const [activeTab, setActiveTab] = useState('drilldown');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [provisionModalOpen, setProvisionModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [syncStatus, setSyncStatus] = useState('connecting'); // 'connecting' | 'live' | 'saving' | 'offline'
  const syncTimersRef = useRef({});
  const seededRef = useRef({ config: false, dataset: false });

  useEffect(() => {
    let cancelled = false;
    loadPersistedDataset().then((saved) => {
      if (cancelled || !saved) return;
      if (saved.cleared) {
        setDataset({
          rows: [],
          meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
          fileName: 'Cleared (No Data)',
          isDefault: false,
        });
      } else if (Array.isArray(saved.rows)) {
        const rebuilt = buildDataset(saved.rows);
        setDataset({
          ...rebuilt,
          fileName: saved.fileName || 'Uploaded.xlsx',
          isDefault: false,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Planning Store (Super Admin rights + Month-scoped targets, billing & party plans)
  const [store, setStore] = useState(() => loadPlanningStore());
  const [roleState, setRoleState] = useState(() => loadRoleState());
  const [unitMode, setUnitMode] = useState('lakhs'); // 'lakhs' | 'inr'
  const [osBucketFilter, setOsBucketFilter] = useState('all');

  // Global Type/Category filter & agent mapping toggle
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [useMappedAgents, setUseMappedAgents] = useState(true);

  // 4-Level Drilldown Navigation State
  const [level, setLevel] = useState(1);
  const [selectedBusiArea, setSelectedBusiArea] = useState('ALL');
  const [selectedRecoveryExec, setSelectedRecoveryExec] = useState('ALL');
  const [selectedBucket, setSelectedBucket] = useState('all');
  const [selectedUnit, setSelectedUnit] = useState('ALL');
  const [selectedParty, setSelectedParty] = useState(null);

  // Recovery Executive Global Tab Drilldown State
  const [execSelectedAgent, setExecSelectedAgent] = useState(null);
  const [execUnitFilter, setExecUnitFilter] = useState('ALL');
  const [execBucketFilter, setExecBucketFilter] = useState('all');
  const [execSelectedParty, setExecSelectedParty] = useState(null);

  // Search & Sort States
  const [agentSearch, setAgentSearch] = useState('');
  const [agentSort, setAgentSort] = useState({ key: 'total', dir: 'desc' });
  const [partySearch, setPartySearch] = useState('');
  const [partySort, setPartySort] = useState({ key: 'total', dir: 'desc' });
  const [billSearch, setBillSearch] = useState('');
  const [billDocFilter, setBillDocFilter] = useState('ALL');
  const [billSort, setBillSort] = useState({ key: 'docDate', dir: 'asc' });
  const [execSearch, setExecSearch] = useState('');
  const [execSort, setExecSort] = useState({ key: 'overdue', dir: 'desc' });

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const monthBucket = useMemo(() => getMonthBucket(store, monthKey), [store, monthKey]);
  const partyPlans = monthBucket.partyPlans;

  // Role permissions
  const isSuperAdmin = roleState.role === 'superadmin';
  const isDelegatedAdmin =
    roleState.role === 'admin' &&
    Boolean(roleState.adminName) &&
    (store.rights.adminUsers || []).includes(roleState.adminName);
  const canEditTargets = isSuperAdmin || isDelegatedAdmin;

  const canEditProjectedForParty = (partyAgentName) => {
    if (isSuperAdmin || isDelegatedAdmin) return true;
    if (
      roleState.role === 'executive' &&
      roleState.executiveName &&
      roleState.executiveName === partyAgentName
    ) {
      return hasExecPlanEditRight(store.rights, roleState.executiveName);
    }
    return false;
  };

  // Actual Collection updates via Daily Collection Excel Upload (or Super Admin override)
  const canEditActualManually = isSuperAdmin;

  const updateStore = (updater, syncConfigToCloud = false) => {
    setStore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      savePlanningStore(next);
      if (syncConfigToCloud) {
        setSyncStatus('saving');
        saveCloudConfig(next)
          .then(() => setSyncStatus('live'))
          .catch(() => setSyncStatus('offline'));
      }
      return next;
    });
  };

  // Real-time Cloud Sync (Firestore) for 25 concurrent users across Web & Android APK
  useEffect(() => {
    const unsubConfig = subscribeCloudConfig(
      (cloudCfg) => {
        if (!cloudCfg) {
          if (!seededRef.current.config) {
            seededRef.current.config = true;
            saveCloudConfig(loadPlanningStore()).catch(() => {});
          }
          return;
        }
        setSyncStatus('live');
        setStore((prev) => {
          const next = {
            ...prev,
            superAdminPin: cloudCfg.superAdminPin || prev.superAdminPin,
            adminPin: cloudCfg.adminPin || prev.adminPin,
            rights: {
              ...prev.rights,
              ...(cloudCfg.rights || {}),
              execPlanRights: { ...(cloudCfg.rights?.execPlanRights || {}) },
              execPins: { DEFAULT: '1111', ...(cloudCfg.rights?.execPins || {}) },
              adminUsers: Array.isArray(cloudCfg.rights?.adminUsers)
                ? cloudCfg.rights.adminUsers
                : prev.rights.adminUsers,
            },
          };
          savePlanningStore(next);
          return next;
        });
      },
      () => setSyncStatus('offline')
    );

    const unsubDataset = subscribeCloudDataset(
      (cloudDs) => {
        if (!cloudDs) {
          setSyncStatus('live');
          return;
        }
        setSyncStatus('live');
        if (cloudDs.cleared) {
          const emptyDs = {
            rows: [],
            meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
            fileName: cloudDs.fileName || 'No Data Loaded',
            isDefault: false,
          };
          setDataset(emptyDs);
          savePersistedDataset({ rows: [], fileName: emptyDs.fileName, cleared: true });
        } else {
          const rebuilt = buildDataset(cloudDs.rows || []);
          setDataset({
            ...rebuilt,
            fileName: cloudDs.fileName || 'Uploaded.xlsx',
            isDefault: false,
          });
          savePersistedDataset({
            rows: rebuilt.rows,
            fileName: cloudDs.fileName || 'Uploaded.xlsx',
            cleared: false,
          });
        }
      },
      () => setSyncStatus('offline')
    );

    return () => {
      unsubConfig();
      unsubDataset();
    };
  }, []);

  const handleRefreshAllMonths = async () => {
    try {
      const allCloudMonths = await fetchAllCloudMonths();
      setStore((prev) => {
        const mergedMonths = { ...prev.months };
        for (const [mKey, mVal] of Object.entries(allCloudMonths)) {
          mergedMonths[mKey] = {
            ...getMonthBucket(prev, mKey),
            ...mVal,
            byUnit: {
              ...getMonthBucket(prev, mKey).byUnit,
              ...(mVal.byUnit || {}),
            },
          };
        }
        const next = { ...prev, months: mergedMonths };
        savePlanningStore(next);
        return next;
      });
      setSyncStatus('live');
    } catch {
      // Keep local cache
    }
  };

  useEffect(() => {
    if (activeTab === 'monthly_summary') {
      handleRefreshAllMonths();
    }
  }, [activeTab]);

  // Real-time Month-scoped Targets, Plans, Daily Collections & Monthly Billing
  useEffect(() => {
    const unsubMonth = subscribeCloudMonth(
      monthKey,
      (cloudMonth) => {
        setSyncStatus('live');
        setStore((prev) => {
          const curr = getMonthBucket(prev, monthKey);
          const nextMonth = {
            ...curr,
            byUnit: cloudMonth.byUnit
              ? { ...createEmptyUnitTargets(), ...cloudMonth.byUnit }
              : curr.byUnit,
            partyPlans: cloudMonth.partyPlans || {},
            billingByPlanKey: cloudMonth.billingByPlanKey || null,
            billingSalesMetaByPlanKey:
              cloudMonth.billingSalesMetaByPlanKey || curr.billingSalesMetaByPlanKey || null,
            lastDailyUpload: cloudMonth.lastDailyUpload ?? null,
            lastBillingUpload: cloudMonth.lastBillingUpload ?? null,
          };
          const next = {
            ...prev,
            months: {
              ...prev.months,
              [monthKey]: nextMonth,
            },
          };
          savePlanningStore(next);
          return next;
        });
      },
      () => setSyncStatus('offline')
    );

    return () => unsubMonth();
  }, [monthKey]);

  const scheduleCloudWrite = (timerId, fn, delay = 350) => {
    if (syncTimersRef.current[timerId]) {
      clearTimeout(syncTimersRef.current[timerId]);
    }
    setSyncStatus('saving');
    syncTimersRef.current[timerId] = setTimeout(() => {
      fn()
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }, delay);
  };

  const handleUpdateUnitTarget = (unit, field, rupeesVal) => {
    if (!canEditTargets) return;
    let updatedBucket = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      updatedBucket = {
        ...currMonth,
        byUnit: {
          ...currMonth.byUnit,
          [unit]: {
            ...(currMonth.byUnit[unit] || {
              commTarget: 0,
              govtTarget: 0,
              slab1: 0,
              slab2: 0,
              slab3: 0,
            }),
            [field]: rupeesVal,
          },
        },
      };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: updatedBucket,
        },
      };
    });
    if (updatedBucket) {
      scheduleCloudWrite(`month_meta_${monthKey}`, () =>
        saveCloudMonthMeta(monthKey, updatedBucket)
      );
    }
  };

  const handleChangeRole = (nextRole) => {
    setRoleState(nextRole);
    saveRoleState(nextRole);
  };

  const handleUpdatePartyPlan = (planKey, field, rupeesVal) => {
    let savedEntry = null;
    let existingSalesMeta = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      const existing = currMonth.partyPlans[planKey] || { projected: 0, actual: 0 };
      const existingBilling = currMonth.billingByPlanKey?.[planKey];
      existingSalesMeta = currMonth.billingSalesMetaByPlanKey?.[planKey] || null;
      savedEntry = {
        ...existing,
        [field]: rupeesVal,
        ...(typeof existingBilling === 'number' ? { billing: existingBilling } : {}),
        updatedBy: isSuperAdmin
          ? 'Super Admin'
          : isDelegatedAdmin
          ? roleState.adminName
          : roleState.executiveName || 'Recovery Executive',
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: {
            ...currMonth,
            partyPlans: {
              ...currMonth.partyPlans,
              [planKey]: savedEntry,
            },
          },
        },
      };
    });
    if (savedEntry) {
      scheduleCloudWrite(`plan_${monthKey}_${planKey}`, () =>
        saveCloudPartyPlan(monthKey, planKey, savedEntry, existingSalesMeta)
      );
    }
  };

  const handleApplyDailyCollection = ({
    fileName,
    matchedParties,
    updates,
    applyMode,
    importPlanIfPresent,
  }) => {
    let nextMonthPayload = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      const nextPlans = { ...currMonth.partyPlans };

      if (applyMode === 'replace') {
        for (const key of Object.keys(nextPlans)) {
          nextPlans[key] = { ...nextPlans[key], actual: 0 };
        }
      }

      const stamp = new Date().toISOString().slice(0, 10);
      for (const u of updates) {
        const prevEntry = nextPlans[u.planKey] || { projected: 0, actual: 0 };
        const nextActual =
          applyMode === 'add' ? (Number(prevEntry.actual) || 0) + u.collection : u.collection;
        const nextProjected =
          importPlanIfPresent && u.hasPlanCol ? u.plan : Number(prevEntry.projected) || 0;

        nextPlans[u.planKey] = {
          ...prevEntry,
          projected: nextProjected,
          actual: Math.round(nextActual * 100) / 100,
          updatedBy: prevEntry.updatedBy || u.agentName,
          dailySource: fileName,
          updatedAt: stamp,
        };
      }

      nextMonthPayload = {
        ...currMonth,
        partyPlans: nextPlans,
        lastDailyUpload: {
          fileName,
          matchedParties,
          date: stamp,
        },
      };

      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextMonthPayload,
        },
      };
    });

    if (nextMonthPayload) {
      setSyncStatus('saving');
      batchPublishPartyPlans(
        monthKey,
        nextMonthPayload.partyPlans,
        nextMonthPayload.billingByPlanKey,
        nextMonthPayload
      )
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  // Classify all rows
  const classifiedRows = useMemo(() => {
    return dataset.rows.map((r) => {
      const { status, ageDays } = classifyRow(r, dateConfig);
      return {
        ...r,
        _status: status,
        _ageDays: ageDays,
        _category: getCategoryFromType(r.typeKey),
        _effectiveAgent: useMappedAgents
          ? r.agentName
          : r.rawAgentName || 'Unassigned / Blank',
      };
    });
  }, [dataset.rows, dateConfig, useMappedAgents]);

  const allExecutiveNames = useMemo(() => {
    const set = new Set();
    for (const r of classifiedRows) {
      if (r._effectiveAgent) set.add(r._effectiveAgent);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [classifiedRows]);

  const typeOptions = useMemo(() => {
    const map = new Map();
    for (const r of classifiedRows) {
      map.set(r.typeKey, r.typeLabel);
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [classifiedRows]);

  const scopedRows = useMemo(() => {
    return classifiedRows.filter((r) => {
      if (typeFilter !== 'ALL' && r.typeKey !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && r._category !== categoryFilter) return false;
      return true;
    });
  }, [classifiedRows, typeFilter, categoryFilter]);

  const globalTotals = useMemo(() => {
    let overdue = 0;
    let due = 0;
    let notDue = 0;
    let overdueCount = 0;
    let dueCount = 0;
    let notDueCount = 0;
    let jxAmount = 0;
    let jxCount = 0;
    let prvAmount = 0;
    let prvCount = 0;
    const parties = new Set();
    const agents = new Set();

    for (const r of scopedRows) {
      parties.add(r.customer);
      agents.add(r._effectiveAgent);
      if (r._status === 'overdue') {
        overdue += r.amount;
        overdueCount += 1;
      } else if (r._status === 'due') {
        due += r.amount;
        dueCount += 1;
      } else {
        notDue += r.amount;
        notDueCount += 1;
      }
      if (r.docType === 'JX') {
        jxAmount += r.amount;
        jxCount += 1;
      }
      if (r.docType === 'PRV') {
        prvAmount += r.amount;
        prvCount += 1;
      }
    }
    return {
      overdue,
      due,
      notDue,
      total: overdue + due + notDue,
      count: scopedRows.length,
      overdueCount,
      dueCount,
      notDueCount,
      jxAmount,
      jxCount,
      prvAmount,
      prvCount,
      partyCount: parties.size,
      agentCount: agents.size,
    };
  }, [scopedRows]);

  const attachPlanToPartyRows = (rows) => {
    return rows.map((p) => {
      const planKey = getPartyPlanKey(p.busiArea, p.category, p.customer);
      const entry = partyPlans[planKey] || { projected: 0, actual: 0 };
      const projected = Number(entry.projected) || 0;
      const actual = Number(entry.actual) || 0;
      return {
        ...p,
        planKey,
        projected,
        actual,
        planBalance: projected - actual,
      };
    });
  };

  const computeExecPlansMap = (rows) => {
    const partyAgentsAmt = new Map();
    for (const r of rows) {
      const planKey = getPartyPlanKey(r.busiArea, r._category, r.customer);
      if (!partyAgentsAmt.has(planKey)) {
        partyAgentsAmt.set(planKey, new Map());
      }
      const m = partyAgentsAmt.get(planKey);
      m.set(r._effectiveAgent, (m.get(r._effectiveAgent) || 0) + r.amount);
    }
    const execPlanSums = new Map();
    for (const [planKey, agentsMap] of partyAgentsAmt.entries()) {
      const entry = partyPlans[planKey];
      if (!entry) continue;
      let owner = '';
      if (entry.updatedBy && agentsMap.has(entry.updatedBy)) {
        owner = entry.updatedBy;
      } else {
        let bestAmt = -Infinity;
        for (const [ag, amt] of agentsMap.entries()) {
          if (amt > bestAmt) {
            bestAmt = amt;
            owner = ag;
          }
        }
      }
      if (!owner) continue;
      const prev = execPlanSums.get(owner) || { projected: 0, actual: 0 };
      prev.projected += Number(entry.projected) || 0;
      prev.actual += Number(entry.actual) || 0;
      execPlanSums.set(owner, prev);
    }
    return execPlanSums;
  };

  // LEVEL 2: Recovery Executive-wise inside selected Business Area
  const level2BaRows = useMemo(() => {
    if (selectedBusiArea === 'ALL') return scopedRows;
    return scopedRows.filter((r) => r.busiArea === selectedBusiArea);
  }, [scopedRows, selectedBusiArea]);

  const level2BucketFiltered = useMemo(() => {
    if (selectedBucket === 'all') return level2BaRows;
    return level2BaRows.filter((r) => r._status === selectedBucket);
  }, [level2BaRows, selectedBucket]);

  const level2RecoveryExecRows = useMemo(() => {
    const raw = aggregateRows(
      level2BucketFiltered,
      (r) => r._effectiveAgent,
      (r) => ({
        label: r._effectiveAgent,
        agentCode: r.agentCode,
      })
    );
    const execPlans = computeExecPlansMap(level2BaRows);
    const enriched = raw.map((item) => {
      const ep = execPlans.get(item.label) || { projected: 0, actual: 0 };
      return {
        ...item,
        projected: ep.projected,
        actual: ep.actual,
        planBalance: ep.projected - ep.actual,
      };
    });

    const q = agentSearch.trim().toLowerCase();
    const filtered = q
      ? enriched.filter(
          (e) =>
            e.label.toLowerCase().includes(q) ||
            (e.agentCode || '').toLowerCase().includes(q)
        )
      : enriched;

    return [...filtered].sort((a, b) => {
      const mul = agentSort.dir === 'asc' ? 1 : -1;
      if (agentSort.key === 'label') return mul * a.label.localeCompare(b.label);
      return mul * ((a[agentSort.key] || 0) - (b[agentSort.key] || 0));
    });
  }, [level2BucketFiltered, level2BaRows, partyPlans, agentSearch, agentSort]);

  const level2Totals = useMemo(() => {
    const base = sumTotals(level2RecoveryExecRows);
    const projected = level2RecoveryExecRows.reduce((s, r) => s + r.projected, 0);
    const actual = level2RecoveryExecRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [level2RecoveryExecRows]);

  // LEVEL 3: Party-wise inside Business Area + Recovery Executive
  const level3ExecRows = useMemo(() => {
    if (selectedRecoveryExec === 'ALL') return level2BaRows;
    return level2BaRows.filter((r) => r._effectiveAgent === selectedRecoveryExec);
  }, [level2BaRows, selectedRecoveryExec]);

  const level3BucketRows = useMemo(() => {
    if (selectedBucket === 'all') return level3ExecRows;
    return level3ExecRows.filter((r) => r._status === selectedBucket);
  }, [level3ExecRows, selectedBucket]);

  const level3UnitSummary = useMemo(
    () =>
      aggregateRows(
        level3BucketRows,
        (r) => r.salesOrg,
        (r) => ({ label: r.salesOrg })
      ),
    [level3BucketRows]
  );

  const level3UnitFilteredRows = useMemo(() => {
    if (selectedUnit === 'ALL') return level3BucketRows;
    return level3BucketRows.filter((r) => r.salesOrg === selectedUnit);
  }, [level3BucketRows, selectedUnit]);

  const level3PartyRows = useMemo(() => {
    const raw = aggregateRows(
      level3UnitFilteredRows,
      (r) => getPartyPlanKey(r.busiArea, r._category, r.customer),
      (r) => ({
        label: r.partyName,
        customer: r.customer,
        busiArea: r.busiArea,
        category: r._category,
        city: r.city,
        salesOrg: r.salesOrg,
        salesOff: r.salesOff,
        typeLabel: r.typeLabel,
        agentName: r._effectiveAgent,
      })
    );
    const withPlans = attachPlanToPartyRows(raw);

    const q = partySearch.trim().toLowerCase();
    const filtered = q
      ? withPlans.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.customer.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.salesOff.toLowerCase().includes(q) ||
            p.busiArea.toLowerCase().includes(q) ||
            p.agentName.toLowerCase().includes(q)
        )
      : withPlans;

    return [...filtered].sort((a, b) => {
      const mul = partySort.dir === 'asc' ? 1 : -1;
      if (partySort.key === 'label') return mul * a.label.localeCompare(b.label);
      if (partySort.key === 'oldestDate') return mul * a.oldestDate.localeCompare(b.oldestDate);
      return mul * ((a[partySort.key] || 0) - (b[partySort.key] || 0));
    });
  }, [level3UnitFilteredRows, partyPlans, partySearch, partySort]);

  const level3PartyTotals = useMemo(() => {
    const base = sumTotals(level3PartyRows);
    const projected = level3PartyRows.reduce((s, r) => s + r.projected, 0);
    const actual = level3PartyRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [level3PartyRows]);

  // LEVEL 4: Party Detail Bill-wise
  const level4AllPartyBills = useMemo(() => {
    if (!selectedParty) return [];
    return level3ExecRows.filter(
      (r) =>
        r.customer === selectedParty.customer &&
        r.busiArea === selectedParty.busiArea &&
        (selectedUnit === 'ALL' ? true : r.salesOrg === selectedUnit)
    );
  }, [level3ExecRows, selectedParty, selectedUnit]);

  const level4FilteredBills = useMemo(() => {
    let list = level4AllPartyBills;
    if (
      billDocFilter === 'overdue' ||
      billDocFilter === 'due' ||
      billDocFilter === 'not_due'
    ) {
      list = list.filter((r) => r._status === billDocFilter);
    } else if (billDocFilter === 'JX') {
      list = list.filter((r) => r.docType === 'JX');
    } else if (billDocFilter === 'DZ') {
      list = list.filter((r) => r.docType === 'DZ');
    }
    const q = billSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.docNo.toLowerCase().includes(q) ||
          r.text.toLowerCase().includes(q) ||
          r.docType.toLowerCase().includes(q) ||
          r.invoiceRef.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const mul = billSort.dir === 'asc' ? 1 : -1;
      if (billSort.key === 'docDate') return mul * a.docDate.localeCompare(b.docDate);
      if (billSort.key === 'amount') return mul * (a.amount - b.amount);
      if (billSort.key === 'ageDays') return mul * (a._ageDays - b._ageDays);
      return mul * a.docNo.localeCompare(b.docNo);
    });
  }, [level4AllPartyBills, billDocFilter, billSearch, billSort]);

  const level4Summary = useMemo(() => {
    let overdue = 0;
    let due = 0;
    let notDue = 0;
    for (const b of level4AllPartyBills) {
      if (b._status === 'overdue') overdue += b.amount;
      else if (b._status === 'due') due += b.amount;
      else notDue += b.amount;
    }
    const plan = selectedParty
      ? partyPlans[
          getPartyPlanKey(selectedParty.busiArea, selectedParty.category, selectedParty.customer)
        ] || { projected: 0, actual: 0 }
      : { projected: 0, actual: 0 };
    return {
      overdue,
      due,
      notDue,
      total: overdue + due + notDue,
      projected: Number(plan.projected) || 0,
      actual: Number(plan.actual) || 0,
    };
  }, [level4AllPartyBills, selectedParty, partyPlans]);

  // Tab 2: Global Recovery Executive-wise Summary
  const execSummaryRows = useMemo(() => {
    const raw = aggregateRows(
      scopedRows,
      (r) => r._effectiveAgent,
      (r) => ({
        label: r._effectiveAgent,
        agentCode: r.agentCode,
      })
    );
    const execPlans = computeExecPlansMap(scopedRows);
    const enriched = raw.map((item) => {
      const ep = execPlans.get(item.label) || { projected: 0, actual: 0 };
      return {
        ...item,
        projected: ep.projected,
        actual: ep.actual,
        planBalance: ep.projected - ep.actual,
      };
    });

    const q = execSearch.trim().toLowerCase();
    const filtered = q
      ? enriched.filter(
          (e) =>
            e.label.toLowerCase().includes(q) ||
            (e.agentCode || '').toLowerCase().includes(q)
        )
      : enriched;

    return [...filtered].sort((a, b) => {
      const mul = execSort.dir === 'asc' ? 1 : -1;
      if (execSort.key === 'label') return mul * a.label.localeCompare(b.label);
      return mul * ((a[execSort.key] || 0) - (b[execSort.key] || 0));
    });
  }, [scopedRows, partyPlans, execSearch, execSort]);

  const execTotals = useMemo(() => {
    const base = sumTotals(execSummaryRows);
    const projected = execSummaryRows.reduce((s, r) => s + r.projected, 0);
    const actual = execSummaryRows.reduce((s, r) => s + r.actual, 0);
    return { ...base, projected, actual, planBalance: projected - actual };
  }, [execSummaryRows]);

  const execAgentRows = useMemo(() => {
    if (!execSelectedAgent) return [];
    return scopedRows.filter((r) => r._effectiveAgent === execSelectedAgent);
  }, [scopedRows, execSelectedAgent]);

  const execBucketFilteredRows = useMemo(() => {
    if (execBucketFilter === 'all') return execAgentRows;
    return execAgentRows.filter((r) => r._status === execBucketFilter);
  }, [execAgentRows, execBucketFilter]);

  const execUnitRows = useMemo(
    () =>
      aggregateRows(
        execBucketFilteredRows,
        (r) => r.salesOrg,
        (r) => ({ label: r.salesOrg })
      ),
    [execBucketFilteredRows]
  );

  const execPartyRows = useMemo(() => {
    const scoped =
      execUnitFilter === 'ALL'
        ? execBucketFilteredRows
        : execBucketFilteredRows.filter((r) => r.salesOrg === execUnitFilter);
    const raw = aggregateRows(
      scoped,
      (r) => getPartyPlanKey(r.busiArea, r._category, r.customer),
      (r) => ({
        label: r.partyName,
        customer: r.customer,
        busiArea: r.busiArea,
        category: r._category,
        city: r.city,
        salesOrg: r.salesOrg,
        typeLabel: r.typeLabel,
        agentName: r._effectiveAgent,
      })
    );
    return attachPlanToPartyRows(raw);
  }, [execBucketFilteredRows, execUnitFilter, partyPlans]);

  const execPartyBills = useMemo(() => {
    if (!execSelectedParty) return [];
    return execAgentRows
      .filter(
        (r) =>
          r.customer === execSelectedParty.customer &&
          r.busiArea === execSelectedParty.busiArea
      )
      .sort((a, b) => a.docDate.localeCompare(b.docDate));
  }, [execAgentRows, execSelectedParty]);

  // Tab 3: Type-wise Summary
  const typeSummaryRows = useMemo(
    () =>
      aggregateRows(
        classifiedRows,
        (r) => r.typeKey,
        (r) => ({ label: r.typeLabel })
      ),
    [classifiedRows]
  );
  const typeSummaryTotals = useMemo(() => sumTotals(typeSummaryRows), [typeSummaryRows]);

  // Navigation Handlers
  const goToLevel1 = () => {
    setLevel(1);
    setSelectedBusiArea('ALL');
    setSelectedRecoveryExec('ALL');
    setSelectedBucket('all');
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setCategoryFilter('ALL');
    setAgentSearch('');
    setPartySearch('');
  };

  const openBusinessArea = (busiArea, cat = 'ALL', bucket = 'all') => {
    setSelectedBusiArea(busiArea);
    setCategoryFilter(cat);
    setSelectedRecoveryExec('ALL');
    setSelectedBucket(bucket);
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setAgentSearch('');
    setLevel(2);
  };

  const openRecoveryExec = (agentName, bucket = selectedBucket) => {
    setSelectedRecoveryExec(agentName);
    setSelectedBucket(bucket);
    setSelectedUnit('ALL');
    setSelectedParty(null);
    setPartySearch('');
    setLevel(3);
  };

  const openPartyDetail = (partyRow) => {
    setSelectedParty({
      customer: partyRow.customer,
      partyName: partyRow.label,
      busiArea: partyRow.busiArea,
      category: partyRow.category,
      city: partyRow.city,
      salesOrg: partyRow.salesOrg,
      salesOff: partyRow.salesOff,
      typeLabel: partyRow.typeLabel,
      agentName: partyRow.agentName,
    });
    setBillDocFilter(selectedBucket === 'all' ? 'ALL' : selectedBucket);
    setBillSearch('');
    setLevel(4);
  };

  const toggleSort = (setter, key) => {
    setter((prev) => ({
      key,
      dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc',
    }));
  };

  const handleApplyUpload = (parsed) => {
    setDataset({ ...parsed, isDefault: false });
    savePersistedDataset({ rows: parsed.rows, fileName: parsed.fileName, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(parsed.rows, parsed.fileName, parsed.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    if (parsed.meta.maxDate) {
      setDateConfig((prev) => ({ ...prev, asOnDate: parsed.meta.maxDate }));
    }
    setTypeFilter('ALL');
    goToLevel1();
    setExecSelectedAgent(null);
    setExecSelectedParty(null);
  };

  const handleApplyBilling = ({ rows: billingRows, fileName, mergeMode }) => {
    // Store monthly Billing & Sales Agent metadata per (busiArea, category, customer) for selected Month+Year
    const billingMap = {};
    const billingSalesMetaMap = {};
    for (const r of billingRows) {
      const cat = getCategoryFromType(r.typeKey);
      const pk = getPartyPlanKey(r.busiArea, cat, r.customer);
      const amt = Number(r.amount) || 0;
      billingMap[pk] = Math.round(((billingMap[pk] || 0) + amt) * 100) / 100;

      const agName = (r.rawAgentName || r.agentName || 'Unassigned / Direct').slice(0, 100);
      const agCode = (r.rawAgentCode || r.agentCode || '').slice(0, 40);
      if (!billingSalesMetaMap[pk]) {
        billingSalesMetaMap[pk] = {
          salesAgent: agName,
          salesAgentCode: agCode,
          billingAgents: {},
        };
      }
      billingSalesMetaMap[pk].billingAgents[agName] =
        Math.round(((billingSalesMetaMap[pk].billingAgents[agName] || 0) + amt) * 100) / 100;
      if (!billingSalesMetaMap[pk].salesAgentCode && agCode) {
        billingSalesMetaMap[pk].salesAgentCode = agCode;
      }
    }

    let nextMonthPayload = null;
    updateStore((prev) => {
      const currMonth = getMonthBucket(prev, monthKey);
      nextMonthPayload = {
        ...currMonth,
        billingByPlanKey: billingMap,
        billingSalesMetaByPlanKey: billingSalesMetaMap,
        lastBillingUpload: {
          fileName,
          rowCount: billingRows.length,
          date: new Date().toISOString().slice(0, 10),
        },
      };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextMonthPayload,
        },
      };
    });

    if (nextMonthPayload) {
      setSyncStatus('saving');
      batchPublishPartyPlans(
        monthKey,
        nextMonthPayload.partyPlans,
        billingMap,
        nextMonthPayload
      )
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }

    if (mergeMode === 'replace') {
      const rebuilt = buildDataset(billingRows);
      setDataset({ ...rebuilt, fileName: `Billing: ${fileName}`, isDefault: false });
      savePersistedDataset({
        rows: rebuilt.rows,
        fileName: `Billing: ${fileName}`,
        cleared: false,
      });
      publishCloudDataset(rebuilt.rows, `Billing: ${fileName}`, rebuilt.meta, false).catch(
        () => {}
      );
    } else if (mergeMode === 'merge') {
      const existingDocs = new Set(
        dataset.rows.map((r) => r.docNo).filter((d) => d && d !== '')
      );
      const fresh = billingRows.filter((r) => !r.docNo || !existingDocs.has(r.docNo));
      const combined = buildDataset([...dataset.rows, ...fresh]);
      const label = `${dataset.fileName} + ${fileName}`;
      setDataset({ ...combined, fileName: label, isDefault: false });
      savePersistedDataset({ rows: combined.rows, fileName: label, cleared: false });
      publishCloudDataset(combined.rows, label, combined.meta, false).catch(() => {});
    }
    goToLevel1();
  };

  const handleApplyProvision = ({ rows: prvRows, fileName, applyMode }) => {
    const baseRows =
      applyMode === 'replace'
        ? dataset.rows.filter((r) => r.docType !== 'PRV')
        : dataset.rows.slice();
    const combined = buildDataset([...baseRows, ...prvRows]);
    const cleanBaseName = dataset.fileName
      ? dataset.fileName.replace(/\s*\+\s*Provision:.*$/i, '')
      : 'No Data Loaded';
    const label =
      baseRows.length === 0
        ? `Provision: ${fileName}`
        : `${cleanBaseName} + Provision: ${fileName}`;

    setDataset({ ...combined, fileName: label, isDefault: false });
    savePersistedDataset({ rows: combined.rows, fileName: label, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(combined.rows, label, combined.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    goToLevel1();
  };

  const handleClearProvision = () => {
    const remaining = dataset.rows.filter((r) => r.docType !== 'PRV');
    if (remaining.length === 0) {
      const emptyDs = { ...EMPTY_DATASET, fileName: 'Cleared (No Data)' };
      setDataset(emptyDs);
      savePersistedDataset({ rows: [], fileName: 'Cleared (No Data)', cleared: true });
      setSyncStatus('saving');
      publishCloudDataset([], 'Cleared (No Data)', emptyDs.meta, true)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
      return;
    }
    const rebuilt = buildDataset(remaining);
    const label = (dataset.fileName || 'Uploaded.xlsx').replace(/\s*\+\s*Provision:.*$/i, '');
    setDataset({ ...rebuilt, fileName: label, isDefault: false });
    savePersistedDataset({ rows: rebuilt.rows, fileName: label, cleared: false });
    setSyncStatus('saving');
    publishCloudDataset(rebuilt.rows, label, rebuilt.meta, false)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
  };

  const handleClearMonthPlans = () => {
    if (!isSuperAdmin) return;
    let currBucket = null;
    updateStore((prev) => {
      const curr = getMonthBucket(prev, monthKey);
      currBucket = curr;
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: { ...curr, partyPlans: {}, lastDailyUpload: null },
        },
      };
    });
    if (currBucket) {
      setSyncStatus('saving');
      clearCloudMonthPlans(monthKey, currBucket.byUnit, currBucket.lastBillingUpload)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  const handleClearMonthTargets = () => {
    if (!isSuperAdmin) return;
    let nextBucket = null;
    updateStore((prev) => {
      const curr = getMonthBucket(prev, monthKey);
      nextBucket = { ...curr, byUnit: createEmptyUnitTargets() };
      return {
        ...prev,
        months: {
          ...prev.months,
          [monthKey]: nextBucket,
        },
      };
    });
    if (nextBucket) {
      setSyncStatus('saving');
      saveCloudMonthMeta(monthKey, nextBucket)
        .then(() => setSyncStatus('live'))
        .catch(() => setSyncStatus('offline'));
    }
  };

  const handleRemoveFullData = () => {
    if (!isSuperAdmin) return;
    savePersistedDataset({ cleared: true, rows: [], fileName: 'Cleared (No Data)' });
    setDataset({
      rows: [],
      meta: { rowCount: 0, minDate: '', maxDate: '', mappedCount: 0, unassignedCount: 0 },
      fileName: 'Cleared (No Data)',
      isDefault: false,
    });
    const freshStore = {
      ...getDefaultStore(),
      superAdminPin: store.superAdminPin,
      adminPin: store.adminPin,
      rights: store.rights,
    };
    updateStore(freshStore);
    setSyncStatus('saving');
    wipeAllCloudData(freshStore)
      .then(() => setSyncStatus('live'))
      .catch(() => setSyncStatus('offline'));
    goToLevel1();
    setExecSelectedAgent(null);
    setExecSelectedParty(null);
  };

  const renderProjectedInputCell = (partyRow) => {
    const editable = canEditProjectedForParty(partyRow.agentName);
    const val = partyRow.projected || 0;
    if (!editable) {
      return (
        <span
          className="locked-val"
          title="Plan edit locked — Super Admin controls Plan Edit Rights"
        >
          {val ? toDisplayAmount(val, unitMode) : '—'}
        </span>
      );
    }
    return (
      <input
        type="number"
        step="0.01"
        className="grid-input exec-input"
        value={rupeesToEditableNumber(val, unitMode)}
        placeholder="0"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          handleUpdatePartyPlan(
            partyRow.planKey,
            'projected',
            editableInputToRupees(e.target.value, unitMode)
          )
        }
      />
    );
  };

  const renderActualInputCell = (partyRow) => {
    const val = partyRow.actual || 0;
    if (!canEditActualManually) {
      return (
        <span
          className="locked-val"
          title="Updated via Daily Collection Excel Upload (or Super Admin)"
        >
          {val ? toDisplayAmount(val, unitMode) : '—'}
        </span>
      );
    }
    return (
      <input
        type="number"
        step="0.01"
        className="grid-input actual-input"
        value={rupeesToEditableNumber(val, unitMode)}
        placeholder="0"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          handleUpdatePartyPlan(
            partyRow.planKey,
            'actual',
            editableInputToRupees(e.target.value, unitMode)
          )
        }
      />
    );
  };

  const roleButtonLabel = isSuperAdmin
    ? 'Role: Super Admin'
    : isDelegatedAdmin
    ? `Admin: ${roleState.adminName}`
    : roleState.role === 'executive'
    ? `Exec: ${roleState.executiveName}`
    : 'Role: Read-Only';

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand-left-wrap">
          <button
            type="button"
            className="hamburger-btn"
            aria-label="Open Left Menu"
            title="Open Menu (Uploaders, Super Admin Data Delete, Entry Guide)"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="brand">
            <h1>DBCL Haryana ABR</h1>
            <div className="brand-meta">
              <span className="meta-pill">OS File: {dataset.fileName}</span>
              <span className="meta-pill">
                Period: {formatMonthFullYear(selectedYear, selectedMonth)} (
                {formatFinancialYearLabel(getFinancialYearStart(selectedYear, selectedMonth))})
              </span>
              <span className="meta-pill">
                Rows: {dataset.rows.length.toLocaleString('en-IN')}
              </span>
              <span
                className="meta-pill"
                style={{
                  background:
                    syncStatus === 'live'
                      ? 'rgba(16, 185, 129, 0.28)'
                      : syncStatus === 'saving'
                      ? 'rgba(234, 179, 8, 0.35)'
                      : 'rgba(239, 68, 68, 0.3)',
                }}
              >
                <Cloud size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {syncStatus === 'live'
                  ? 'Live Cloud Sync'
                  : syncStatus === 'saving'
                  ? 'Syncing...'
                  : syncStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Offline Cache'}
              </span>
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          {activeTab !== 'drilldown' && (
            <button
              type="button"
              className="btn-role"
              onClick={() => {
                setActiveTab('drilldown');
                goToLevel1();
              }}
            >
              <ArrowLeft size={14} /> Dashboard
            </button>
          )}

          <button
            type="button"
            className={`btn-role ${
              isSuperAdmin || isDelegatedAdmin
                ? 'is-admin'
                : roleState.role === 'executive'
                ? 'is-exec'
                : ''
            }`}
            onClick={() => setRoleModalOpen(true)}
          >
            {isSuperAdmin ? (
              <Crown size={15} />
            ) : isDelegatedAdmin ? (
              <ShieldCheck size={15} />
            ) : roleState.role === 'executive' ? (
              <UserCheck size={15} />
            ) : (
              <Eye size={15} />
            )}
            {roleButtonLabel}
          </button>

          {canEditTargets && (
            <>
              <button
                type="button"
                className="btn-daily-coll"
                onClick={() => setDailyModalOpen(true)}
              >
                <FileSpreadsheet size={15} /> Daily Collection
              </button>

              <button
                type="button"
                className="btn-billing"
                onClick={() => setBillingModalOpen(true)}
              >
                <Receipt size={15} /> Billing Excel
              </button>

              <button
                type="button"
                className="btn-upload"
                onClick={() => setUploadOpen(true)}
              >
                <Upload size={15} /> OS Excel
              </button>

              <button
                type="button"
                className="btn-upload"
                style={{ background: '#7c3aed' }}
                onClick={() => setProvisionModalOpen(true)}
                title="Upload Provision Ledger for credit adjustment from Outstanding"
              >
                <FileMinus2 size={15} /> Provision Ledger
              </button>
            </>
          )}

          {installPrompt && (
            <button
              type="button"
              className="btn-export"
              onClick={handleInstallApp}
              title="Install this app to Desktop / Chrome Apps"
            >
              <MonitorDown size={15} /> Install App
            </button>
          )}
        </div>
      </header>

      {/* Date Selection Control Bar */}
      <DateControlBar
        dateConfig={dateConfig}
        setDateConfig={setDateConfig}
        maxDocDate={dataset.meta.maxDate}
      />

      {/* TAB 1: 4-LEVEL DRILLDOWN */}
      {activeTab === 'drilldown' && (
        <>
          <div className="context-bar">
            <nav className="breadcrumbs" aria-label="Drilldown Breadcrumbs">
              <button
                type="button"
                className={`crumb-btn ${level === 1 ? 'current' : ''}`}
                onClick={goToLevel1}
              >
                1. Target &amp; Collection ({formatMonthFullYear(selectedYear, selectedMonth)})
              </button>

              {level >= 2 && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <button
                    type="button"
                    className={`crumb-btn ${level === 2 ? 'current' : ''}`}
                    onClick={() =>
                      openBusinessArea(selectedBusiArea, categoryFilter, selectedBucket)
                    }
                  >
                    2. Recovery Executive (
                    {selectedBusiArea === 'ALL' ? 'All Business Areas' : selectedBusiArea})
                  </button>
                </>
              )}

              {level >= 3 && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <button
                    type="button"
                    className={`crumb-btn ${level === 3 ? 'current' : ''}`}
                    onClick={() => openRecoveryExec(selectedRecoveryExec, selectedBucket)}
                  >
                    3. Party-wise (
                    {selectedRecoveryExec === 'ALL'
                      ? 'All Recovery Executives'
                      : selectedRecoveryExec}
                    )
                  </button>
                </>
              )}

              {level === 4 && selectedParty && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <span className="crumb-btn current">
                    4. Bill-wise: {selectedParty.partyName}
                  </span>
                </>
              )}
            </nav>

            <div className="global-filters">
              <div className="period-picker-group" title="Select Year and Month to review Dashboard reports">
                <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
                <select
                  className="filter-select"
                  aria-label="Dashboard Review Month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  className="filter-select"
                  aria-label="Dashboard Review Year"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <span className="chip" style={{ marginLeft: 2 }}>
                  {formatFinancialYearLabel(getFinancialYearStart(selectedYear, selectedMonth))}
                </span>
              </div>

              {level >= 2 && (
                <select
                  className="filter-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  title="Filter Category (COMM vs GOVT)"
                >
                  <option value="ALL">Category: All (Comm &amp; Govt)</option>
                  <option value="COMM">Category: COMM</option>
                  <option value="GOVT">Category: GOVT</option>
                </select>
              )}

              <select
                className="filter-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                title="Filter by Type"
              >
                <option value="ALL">All Types</option>
                {typeOptions.map((t) => (
                  <option key={t.key} value={t.key}>
                    Type: {t.label}
                  </option>
                ))}
              </select>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useMappedAgents}
                  onChange={(e) => setUseMappedAgents(e.target.checked)}
                />
                Map Blank Recovery Executives
              </label>
            </div>
          </div>

          {/* LEVEL 1: Target Vs Collection + Target Slab */}
          {level === 1 && (
            <>
              {dataset.rows.length === 0 && (
                <div className="panel" style={{ padding: '16px 18px', background: '#fffbeb', borderColor: '#fde68a' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <strong style={{ color: '#92400e', fontSize: '0.94rem' }}>
                        No Outstanding / Billing Data Loaded
                      </strong>
                      <div style={{ fontSize: '0.8rem', color: '#78350f', marginTop: 2 }}>
                        {canEditTargets
                          ? 'Use the top buttons or top-left ☰ menu to upload Outstanding Detail, Daily Collection, Billing, or Provision Ledger Excel.'
                          : 'Only Admin and Super Admin can upload Excel reports. Sign in as Admin / Super Admin if you need to upload data.'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {canEditTargets ? (
                        <>
                          <button type="button" className="btn-upload" onClick={() => setUploadOpen(true)}>
                            Upload Outstanding Excel
                          </button>
                          <button type="button" className="btn-billing" onClick={() => setBillingModalOpen(true)}>
                            Upload Billing Excel
                          </button>
                          <button
                            type="button"
                            className="btn-upload"
                            style={{ background: '#7c3aed' }}
                            onClick={() => setProvisionModalOpen(true)}
                          >
                            Upload Provision Ledger
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn-primary" onClick={() => setRoleModalOpen(true)}>
                          Admin / Super Admin Login
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="kpi-grid">
                <div
                  className="kpi-card clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'all')}
                >
                  <div className="kpi-label">
                    <span>Net Total Outstanding</span>
                    <span>{globalTotals.count.toLocaleString('en-IN')} docs</span>
                  </div>
                  <div className="kpi-value">{formatINR(globalTotals.total)}</div>
                  <div style={{fontSize:'0.85rem', marginTop:8}}>Gross Outstanding: <strong>{formatINR(globalTotals.total - (globalTotals.prvAmount || 0))}</strong></div>
                  <div style={{fontSize:'0.85rem'}}>Signed Provision: <strong>{formatINR(globalTotals.prvAmount || 0)}</strong></div>
                  <div className="kpi-sub">
                    {formatINR(globalTotals.total, true)} • {globalTotals.partyCount} Parties •{' '}
                    {globalTotals.agentCount} Recovery Executives
                  </div>
                </div>

                <div
                  className="kpi-card overdue clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'overdue')}
                >
                  <div className="kpi-label">
                    <span>Overdue</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.overdue / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--overdue)' }}>
                    {formatINR(globalTotals.overdue)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.overdueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div
                  className="kpi-card due clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'due')}
                >
                  <div className="kpi-label">
                    <span>Due</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.due / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--due)' }}>
                    {formatINR(globalTotals.due)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.dueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div
                  className="kpi-card notdue clickable"
                  onClick={() => openBusinessArea('ALL', 'ALL', 'not_due')}
                >
                  <div className="kpi-label">
                    <span>Not Due</span>
                    <span>
                      {globalTotals.total
                        ? ((globalTotals.notDue / globalTotals.total) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                  </div>
                  <div className="kpi-value" style={{ color: 'var(--notdue)' }}>
                    {formatINR(globalTotals.notDue)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.notDueCount.toLocaleString('en-IN')} docs • Click for Recovery
                    Executives
                  </div>
                </div>

                <div className="kpi-card jx">
                  <div className="kpi-label">
                    <span>Cheque Rejects (JX)</span>
                    <span>{globalTotals.jxCount} docs</span>
                  </div>
                  <div className="kpi-value" style={{ color: '#7c3aed' }}>
                    {formatINR(globalTotals.jxAmount)}
                  </div>
                  <div className="kpi-sub">
                    {globalTotals.prvCount > 0
                      ? `Provision Adj: ${formatINR(globalTotals.prvAmount)} (${globalTotals.prvCount} entries)`
                      : 'Included in Total Outstanding'}
                  </div>
                </div>
              </div>

              <MainDashboardTables
                classifiedRows={scopedRows}
                selectedYear={selectedYear}
                setSelectedYear={setSelectedYear}
                selectedMonth={selectedMonth}
                setSelectedMonth={setSelectedMonth}
                monthBucket={monthBucket}
                onUpdateUnitTarget={handleUpdateUnitTarget}
                unitMode={unitMode}
                setUnitMode={setUnitMode}
                osBucketFilter={osBucketFilter}
                setOsBucketFilter={setOsBucketFilter}
                canEditTargets={canEditTargets}
                isSuperAdmin={isSuperAdmin}
                onDrillBusinessArea={(ba, cat) => openBusinessArea(ba, cat, osBucketFilter)}
                onOpenRoleModal={() => setRoleModalOpen(true)}
                onOpenDailyCollection={() => setDailyModalOpen(true)}
                onOpenBillingUpload={() => setBillingModalOpen(true)}
              />
            </>
          )}

          {/* LEVEL 2: Recovery Executive-wise Breakdown */}
          {level === 2 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <button type="button" className="btn-export" onClick={goToLevel1}>
                    <ArrowLeft size={14} /> Back
                  </button>
                  <span className="step-tag">2ND DRILLDOWN</span>
                  <h2>
                    Recovery Executive-wise — Business Area:{' '}
                    {selectedBusiArea === 'ALL' ? 'All Business Areas' : selectedBusiArea} (
                    {BUCKET_LABELS[selectedBucket]})
                  </h2>
                </div>

                <div className="panel-tools">
                  <div className="mode-toggle">
                    <button
                      type="button"
                      className={unitMode === 'lakhs' ? 'active' : ''}
                      onClick={() => setUnitMode('lakhs')}
                    >
                      ₹ Lakhs
                    </button>
                    <button
                      type="button"
                      className={unitMode === 'inr' ? 'active' : ''}
                      onClick={() => setUnitMode('inr')}
                    >
                      Exact ₹
                    </button>
                  </div>

                  <div className="mode-toggle">
                    {[
                      ['all', 'All'],
                      ['overdue', 'Overdues'],
                      ['due', 'Dues'],
                      ['not_due', 'Not Dues'],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={selectedBucket === k ? 'active' : ''}
                        onClick={() => setSelectedBucket(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: 11,
                        color: 'var(--muted)',
                      }}
                    />
                    <input
                      type="text"
                      className="search-input"
                      style={{ paddingLeft: 30, width: 210 }}
                      placeholder="Search Recovery Executive..."
                      value={agentSearch}
                      onChange={(e) => setAgentSearch(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        level2RecoveryExecRows.map((r) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Business Area': selectedBusiArea,
                          'Recovery Executive': r.label,
                          'Executive Code': r.agentCode,
                          Overdue: r.overdue,
                          Due: r.due,
                          'Not Due': r.notDue,
                          'Total OS': r.total,
                          'Projected Collection': r.projected,
                          'Actual Collection': r.actual,
                          Balance: r.planBalance,
                          Parties: r.partyCount,
                          Bills: r.count,
                        })),
                        `BA_${selectedBusiArea}_Recovery_Executives_${selectedYear}_${selectedMonth}.xlsx`,
                        'Recovery Executives'
                      )
                    }
                  >
                    <Download size={14} /> Export Excel
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'label')}
                      >
                        Recovery Executive (Click for Party-wise)
                        <SortIcon active={agentSort.key === 'label'} dir={agentSort.dir} />
                      </th>
                      <th>Code</th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'overdue')}
                      >
                        Overdue
                        <SortIcon active={agentSort.key === 'overdue'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'due')}
                      >
                        Due
                        <SortIcon active={agentSort.key === 'due'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'notDue')}
                      >
                        Not Due
                        <SortIcon active={agentSort.key === 'notDue'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'total')}
                      >
                        Total OS
                        <SortIcon active={agentSort.key === 'total'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'projected')}
                      >
                        Projected Coll.
                        <SortIcon active={agentSort.key === 'projected'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num col-yellow-head"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'actual')}
                      >
                        Actual Coll.
                        <SortIcon active={agentSort.key === 'actual'} dir={agentSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setAgentSort, 'partyCount')}
                      >
                        Parties
                        <SortIcon
                          active={agentSort.key === 'partyCount'}
                          dir={agentSort.dir}
                        />
                      </th>
                      <th className="num">Bills</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      className="clickable-row"
                      style={{ background: '#f8fafc' }}
                      onClick={() => openRecoveryExec('ALL', selectedBucket)}
                    >
                      <td className="link-cell">
                        All Recovery Executives ({level2RecoveryExecRows.length})
                      </td>
                      <td>—</td>
                      <td className="num" style={{ color: 'var(--overdue)', fontWeight: 600 }}>
                        {toDisplayAmount(level2Totals.overdue, unitMode)}
                      </td>
                      <td className="num" style={{ color: 'var(--due)', fontWeight: 600 }}>
                        {toDisplayAmount(level2Totals.due, unitMode)}
                      </td>
                      <td className="num" style={{ color: 'var(--notdue)', fontWeight: 600 }}>
                        {toDisplayAmount(level2Totals.notDue, unitMode)}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {toDisplayAmount(level2Totals.total, unitMode)}
                      </td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {toDisplayAmount(level2Totals.projected, unitMode)}
                      </td>
                      <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                        {toDisplayAmount(level2Totals.actual, unitMode)}
                      </td>
                      <td className="num">
                        {new Set(level2BucketFiltered.map((r) => r.customer)).size}
                      </td>
                      <td className="num">{level2Totals.count}</td>
                    </tr>

                    {level2RecoveryExecRows.map((row) => (
                      <tr
                        key={row.key}
                        className="clickable-row"
                        onClick={() => openRecoveryExec(row.key, selectedBucket)}
                      >
                        <td className="link-cell">{row.label}</td>
                        <td>{row.agentCode || '—'}</td>
                        <td className="num">
                          <button
                            type="button"
                            className="bucket-btn overdue"
                            onClick={(e) => {
                              e.stopPropagation();
                              openRecoveryExec(row.key, 'overdue');
                            }}
                          >
                            {toDisplayAmount(row.overdue, unitMode)}
                          </button>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="bucket-btn due"
                            onClick={(e) => {
                              e.stopPropagation();
                              openRecoveryExec(row.key, 'due');
                            }}
                          >
                            {toDisplayAmount(row.due, unitMode)}
                          </button>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="bucket-btn notdue"
                            onClick={(e) => {
                              e.stopPropagation();
                              openRecoveryExec(row.key, 'not_due');
                            }}
                          >
                            {toDisplayAmount(row.notDue, unitMode)}
                          </button>
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.total, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {toDisplayAmount(row.projected, unitMode)}
                        </td>
                        <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.actual, unitMode)}
                        </td>
                        <td className="num">{row.partyCount}</td>
                        <td className="num">{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>
                        Total ({level2RecoveryExecRows.length} Recovery Executives)
                      </td>
                      <td className="num">{toDisplayAmount(level2Totals.overdue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(level2Totals.due, unitMode)}</td>
                      <td className="num">{toDisplayAmount(level2Totals.notDue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(level2Totals.total, unitMode)}</td>
                      <td className="num">{toDisplayAmount(level2Totals.projected, unitMode)}</td>
                      <td className="num">{toDisplayAmount(level2Totals.actual, unitMode)}</td>
                      <td className="num">
                        {new Set(level2BucketFiltered.map((r) => r.customer)).size}
                      </td>
                      <td className="num">{level2Totals.count}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* LEVEL 3: Party-wise Breakdown + Projected Plan & Daily Collection */}
          {level === 3 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <button type="button" className="btn-export" onClick={() => setLevel(2)}>
                    <ArrowLeft size={14} /> Back
                  </button>
                  <span className="step-tag">3RD DRILLDOWN</span>
                  <h2>
                    Party-wise ({level3PartyRows.length} Parties) —{' '}
                    {formatMonthFullYear(selectedYear, selectedMonth)} | BA:{' '}
                    {selectedBusiArea === 'ALL' ? 'All' : selectedBusiArea} | Recovery Executive:{' '}
                    {selectedRecoveryExec === 'ALL' ? 'All' : selectedRecoveryExec}
                  </h2>
                </div>

                <div className="panel-tools">
                  <div className="mode-toggle">
                    <button
                      type="button"
                      className={unitMode === 'lakhs' ? 'active' : ''}
                      onClick={() => setUnitMode('lakhs')}
                    >
                      ₹ Lakhs
                    </button>
                    <button
                      type="button"
                      className={unitMode === 'inr' ? 'active' : ''}
                      onClick={() => setUnitMode('inr')}
                    >
                      Exact ₹
                    </button>
                  </div>

                  <div className="mode-toggle">
                    {[
                      ['all', 'All'],
                      ['overdue', 'Overdues'],
                      ['due', 'Dues'],
                      ['not_due', 'Not Dues'],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={selectedBucket === k ? 'active' : ''}
                        onClick={() => {
                          setSelectedBucket(k);
                          setSelectedUnit('ALL');
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div style={{ position: 'relative' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: 11,
                        color: 'var(--muted)',
                      }}
                    />
                    <input
                      type="text"
                      className="search-input"
                      style={{ paddingLeft: 30, width: 220 }}
                      placeholder="Search party, code, city..."
                      value={partySearch}
                      onChange={(e) => setPartySearch(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        level3PartyRows.map((p) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Business Area': p.busiArea,
                          Category: p.category,
                          'Recovery Executive': p.agentName,
                          'Customer Code': p.customer,
                          'Party Name': p.label,
                          City: p.city,
                          'Unit (Sales Org)': p.salesOrg,
                          Overdue: p.overdue,
                          Due: p.due,
                          'Not Due': p.notDue,
                          Total: p.total,
                          'Projected Collection': p.projected,
                          'Actual Collection': p.actual,
                          'Plan Balance': p.planBalance,
                          Bills: p.count,
                        })),
                        `Party_Wise_${selectedBusiArea}_${selectedRecoveryExec}_${selectedYear}_${selectedMonth}.xlsx`,
                        'Party Wise'
                      )
                    }
                  >
                    <Download size={14} /> Export Parties
                  </button>
                </div>
              </div>

              <div
                className="dashboard-helper-note"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>
                  {roleState.role === 'viewer' ? (
                    <>
                      <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      Projected Plan is read-only. Actual Collection updates from{' '}
                      <strong>Daily Collection Excel</strong>.
                    </>
                  ) : roleState.role === 'executive' ? (
                    hasExecPlanEditRight(store.rights, roleState.executiveName) ? (
                      <>
                        Plan Edit Right <strong>GRANTED</strong> for{' '}
                        <strong>{roleState.executiveName}</strong> ({unitMode === 'lakhs' ? '₹ Lakhs' : 'Exact ₹'}).
                        Actual Collection updates via <strong>Daily Collection Excel</strong>.
                      </>
                    ) : (
                      <>
                        <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Plan Edit Right for <strong>{roleState.executiveName}</strong> is currently{' '}
                        <strong>REMOVED / LOCKED</strong> by Super Admin.
                      </>
                    )
                  ) : isSuperAdmin ? (
                    <>
                      <strong>Super Admin:</strong> Full edit access for Projected Plan &amp;
                      Actual Collection ({unitMode === 'lakhs' ? '₹ Lakhs' : 'Exact ₹'}).
                    </>
                  ) : (
                    <>
                      <strong>Admin ({roleState.adminName}):</strong> Can edit Projected Plan; Actual
                      Collection updates via <strong>Daily Collection Excel</strong>.
                    </>
                  )}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-xs"
                    onClick={() => setDailyModalOpen(true)}
                  >
                    Upload Daily Collection Excel
                  </button>
                  <button
                    type="button"
                    className="btn-xs"
                    onClick={() => setRoleModalOpen(true)}
                  >
                    Switch Role / Rights
                  </button>
                </div>
              </div>

              {level3UnitSummary.length > 1 && (
                <div
                  style={{
                    padding: '8px 18px',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    alignItems: 'center',
                    background: '#fafbfc',
                  }}
                >
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)' }}>
                    Unit (Sales Org):
                  </span>
                  <button
                    type="button"
                    className={`preset-pill ${selectedUnit === 'ALL' ? 'active' : ''}`}
                    onClick={() => setSelectedUnit('ALL')}
                  >
                    All Units ({level3UnitSummary.length})
                  </button>
                  {level3UnitSummary.map((u) => (
                    <button
                      key={u.key}
                      type="button"
                      className={`preset-pill ${selectedUnit === u.key ? 'active' : ''}`}
                      onClick={() => setSelectedUnit(u.key)}
                    >
                      {u.label} ({formatINR(u.total, true)})
                    </button>
                  ))}
                </div>
              )}

              {level3PartyRows.length === 0 ? (
                <div className="empty-state">No parties found for this filter combination.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'label')}
                        >
                          Party Name (Click for Bills)
                          <SortIcon active={partySort.key === 'label'} dir={partySort.dir} />
                        </th>
                        <th>BA</th>
                        <th>Cat</th>
                        <th>Recovery Executive</th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'overdue')}
                        >
                          Overdue
                          <SortIcon active={partySort.key === 'overdue'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'due')}
                        >
                          Due
                          <SortIcon active={partySort.key === 'due'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'notDue')}
                        >
                          Not Due
                          <SortIcon active={partySort.key === 'notDue'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'total')}
                        >
                          Total OS
                          <SortIcon active={partySort.key === 'total'} dir={partySort.dir} />
                        </th>
                        <th
                          className="num"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'projected')}
                        >
                          Projected Plan ({unitMode === 'lakhs' ? 'L' : '₹'})
                          <SortIcon
                            active={partySort.key === 'projected'}
                            dir={partySort.dir}
                          />
                        </th>
                        <th
                          className="num col-yellow-head"
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleSort(setPartySort, 'actual')}
                        >
                          Actual Coll. ({unitMode === 'lakhs' ? 'L' : '₹'})
                          <SortIcon active={partySort.key === 'actual'} dir={partySort.dir} />
                        </th>
                        <th className="num">Balance</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      {level3PartyRows.map((row) => (
                        <tr
                          key={row.key}
                          className="clickable-row"
                          onClick={() => openPartyDetail(row)}
                        >
                          <td>{row.customer}</td>
                          <td className="link-cell">{row.label}</td>
                          <td>{row.busiArea}</td>
                          <td>
                            <span
                              className={`cat-badge ${
                                row.category === 'GOVT' ? 'govt' : 'comm'
                              }`}
                            >
                              {row.category}
                            </span>
                          </td>
                          <td>{row.agentName}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(row.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(row.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(row.notDue, unitMode)}
                          </td>
                          <td
                            className={`num ${row.total < 0 ? 'amt-neg' : ''}`}
                            style={{ fontWeight: 700 }}
                          >
                            {toDisplayAmount(row.total, unitMode)}
                          </td>
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {renderProjectedInputCell(row)}
                          </td>
                          <td
                            className="num col-yellow-cell"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {renderActualInputCell(row)}
                          </td>
                          <td
                            className="num"
                            style={{
                              fontWeight: 700,
                              color:
                                row.planBalance <= 0 ? 'var(--notdue)' : 'var(--overdue)',
                            }}
                          >
                            {toDisplayAmount(row.planBalance, unitMode)}
                          </td>
                          <td className="num">{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={5}>Total ({level3PartyRows.length} Parties)</td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.overdue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.due, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.notDue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.total, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.projected, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.actual, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(level3PartyTotals.planBalance, unitMode)}
                        </td>
                        <td className="num">{level3PartyTotals.count}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* LEVEL 4: Party Detail Bill-wise */}
          {level === 4 && selectedParty && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <button type="button" className="btn-export" onClick={() => setLevel(3)}>
                    <ArrowLeft size={14} /> Back to Parties
                  </button>
                  <span className="step-tag">4TH DRILLDOWN</span>
                  <h2>Party Detail Bill-wise — {selectedParty.partyName}</h2>
                </div>

                <div className="panel-tools">
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Search Doc No or Narration..."
                    value={billSearch}
                    onChange={(e) => setBillSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        level4FilteredBills.map((b) => ({
                          'Bill / Doc Date': b.docDate,
                          'Ageing Days': b._ageDays,
                          Status: b._status.toUpperCase(),
                          'Doc No.': b.docNo,
                          'Doc Type': b.docType,
                          'Invoice Ref': b.invoiceRef,
                          'Sp GL': b.spGl,
                          Unit: b.salesOrg,
                          'Sales Off': b.salesOff,
                          'Recovery Executive': b._effectiveAgent,
                          Narration: b.text,
                          Amount: b.amount,
                        })),
                        `Party_Bills_${selectedParty.customer}.xlsx`,
                        'Bill Wise'
                      )
                    }
                  >
                    <Download size={14} /> Export Bills
                  </button>
                </div>
              </div>

              <div className="party-summary-banner">
                <div>
                  <span>Customer / BA / Category</span>
                  <strong>
                    {selectedParty.customer} • {selectedParty.busiArea} •{' '}
                    {selectedParty.category}
                  </strong>
                </div>
                <div>
                  <span>Recovery Executive</span>
                  <strong>{selectedParty.agentName}</strong>
                </div>
                <div>
                  <span>Overdue</span>
                  <strong style={{ color: 'var(--overdue)' }}>
                    {formatINR(level4Summary.overdue)}
                  </strong>
                </div>
                <div>
                  <span>Due / Not Due</span>
                  <strong>
                    {formatINR(level4Summary.due)} / {formatINR(level4Summary.notDue)}
                  </strong>
                </div>
                <div>
                  <span>Party Net Total</span>
                  <strong>{formatINR(level4Summary.total)}</strong>
                </div>
                <div>
                  <span>Projected Plan</span>
                  <strong style={{ color: 'var(--primary)' }}>
                    {formatINR(level4Summary.projected)}
                  </strong>
                </div>
                <div>
                  <span>Actual Collection</span>
                  <strong style={{ color: 'var(--notdue)' }}>
                    {formatINR(level4Summary.actual)}
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: '10px 18px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--muted)' }}>
                  Bill Filter:
                </span>
                {[
                  ['ALL', 'All Bills'],
                  ['overdue', 'Overdue'],
                  ['due', 'Due'],
                  ['not_due', 'Not Due'],
                  ['JX', 'JX Cheque Rejects'],
                  ['DZ', 'DZ Receipts'],
                ].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    className={`preset-pill ${billDocFilter === val ? 'active' : ''}`}
                    onClick={() => setBillDocFilter(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'docDate')}
                      >
                        Bill / Doc Date
                        <SortIcon active={billSort.key === 'docDate'} dir={billSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'ageDays')}
                      >
                        Age (Days)
                        <SortIcon active={billSort.key === 'ageDays'} dir={billSort.dir} />
                      </th>
                      <th>Status</th>
                      <th>Doc No.</th>
                      <th>Doc Type</th>
                      <th>Invoice Ref</th>
                      <th>Sp GL</th>
                      <th>Unit</th>
                      <th>Sales Off</th>
                      <th>Recovery Executive</th>
                      <th>Narration / Text</th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setBillSort, 'amount')}
                      >
                        Amount (₹)
                        <SortIcon active={billSort.key === 'amount'} dir={billSort.dir} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {level4FilteredBills.map((b) => (
                      <tr key={b.id}>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                          {formatDisplayDate(b.docDate)}
                        </td>
                        <td className="num">{b._ageDays}d</td>
                        <td>
                          <span className={`status-pill ${b._status}`}>
                            {b._status === 'not_due' ? 'Not Due' : b._status}
                          </span>
                        </td>
                        <td>{b.docNo || '—'}</td>
                        <td>
                          <span
                            className={`doc-pill ${
                              b.docType === 'JX' ? 'jx' : b.docType === 'DZ' ? 'dz' : ''
                            }`}
                          >
                            {b.docType}
                          </span>
                        </td>
                        <td>{b.invoiceRef || '—'}</td>
                        <td>{b.spGl || '—'}</td>
                        <td>{b.salesOrg}</td>
                        <td>{b.salesOff}</td>
                        <td>
                          <span className="agent-tag">
                            {b._effectiveAgent}
                            {useMappedAgents && b.agentSource === 'mapped' && (
                              <span
                                className="mapped-dot"
                                title="Mapped from party's primary Recovery Executive"
                              >
                                Mapped
                              </span>
                            )}
                          </span>
                        </td>
                        <td style={{ maxWidth: 280 }}>{b.text || '—'}</td>
                        <td
                          className={`num ${b.amount < 0 ? 'amt-neg' : ''}`}
                          style={{ fontWeight: 700 }}
                        >
                          {formatINR(b.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={11}>
                        Filtered Total ({level4FilteredBills.length} Documents)
                      </td>
                      <td className="num">
                        {formatINR(level4FilteredBills.reduce((s, r) => s + r.amount, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* TAB: Summary of Area-wise */}
      {activeTab === 'area_summary' && (
        <AreaSummaryReport
          classifiedRows={scopedRows}
          store={store}
          selectedYear={selectedYear}
          setSelectedYear={setSelectedYear}
          selectedMonth={selectedMonth}
          setSelectedMonth={setSelectedMonth}
          monthBucket={monthBucket}
          unitMode={unitMode}
          setUnitMode={setUnitMode}
          onDrillBusinessArea={(ba, cat) => {
            setActiveTab('drilldown');
            openBusinessArea(ba, cat, osBucketFilter);
          }}
          onBackToDashboard={() => {
            setActiveTab('drilldown');
            goToLevel1();
          }}
        />
      )}

      {/* TAB: Sales Agent-wise Billing & Outstanding */}
      {activeTab === 'sales_agents' && (
        <SalesAgentReport
          classifiedRows={scopedRows}
          selectedYear={selectedYear}
          setSelectedYear={setSelectedYear}
          selectedMonth={selectedMonth}
          setSelectedMonth={setSelectedMonth}
          monthBucket={monthBucket}
          unitMode={unitMode}
          setUnitMode={setUnitMode}
          canEditTargets={canEditTargets}
          onOpenBillingUpload={() => canEditTargets && setBillingModalOpen(true)}
          onBackToDashboard={() => {
            setActiveTab('drilldown');
            goToLevel1();
          }}
        />
      )}

      {/* TAB: Dedicated Billing Vs Collection Report for Each Unit */}
      {activeTab === 'billing' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="crumb-btn current">
                Billing Vs Collection ({formatMonthFullYear(selectedYear, selectedMonth)})
              </span>
            </div>
          </div>
          <MainDashboardTables
            classifiedRows={scopedRows}
            selectedYear={selectedYear}
            setSelectedYear={setSelectedYear}
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
            monthBucket={monthBucket}
            onUpdateUnitTarget={handleUpdateUnitTarget}
            unitMode={unitMode}
            setUnitMode={setUnitMode}
            osBucketFilter={osBucketFilter}
            setOsBucketFilter={setOsBucketFilter}
            canEditTargets={canEditTargets}
            isSuperAdmin={isSuperAdmin}
            onDrillBusinessArea={(ba, cat) => {
              setActiveTab('drilldown');
              openBusinessArea(ba, cat, osBucketFilter);
            }}
            onOpenRoleModal={() => setRoleModalOpen(true)}
            onOpenDailyCollection={() => setDailyModalOpen(true)}
            onOpenBillingUpload={() => setBillingModalOpen(true)}
            showOnlyBillingVsCollection
          />
        </>
      )}

      {/* TAB: Month-wise & Year-wise Summary (Target vs Collection & Billing vs Collection) */}
      {activeTab === 'monthly_summary' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="crumb-btn current">Month-wise &amp; Year-wise Summary</span>
            </div>
          </div>
          <MonthlySummaryReport
            classifiedRows={scopedRows}
            store={store}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            setSelectedYear={setSelectedYear}
            unitMode={unitMode}
            setUnitMode={setUnitMode}
            onJumpToMonth={(yr, mo, targetTab) => {
              setSelectedYear(yr);
              setSelectedMonth(mo);
              setActiveTab(targetTab);
              if (targetTab === 'drilldown') goToLevel1();
            }}
            onRefreshAllMonths={handleRefreshAllMonths}
          />
        </>
      )}

      {/* TAB 2: Global Recovery Executive-wise View */}
      {activeTab === 'executives' && (
        <>
          <div className="context-bar">
            <div className="breadcrumbs">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <button
                type="button"
                className={`crumb-btn ${!execSelectedAgent ? 'current' : ''}`}
                onClick={() => {
                  setExecSelectedAgent(null);
                  setExecSelectedParty(null);
                  setExecUnitFilter('ALL');
                }}
              >
                <Users size={14} /> All Recovery Executives ({execSummaryRows.length})
              </button>

              {execSelectedAgent && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <button
                    type="button"
                    className={`crumb-btn ${!execSelectedParty ? 'current' : ''}`}
                    onClick={() => setExecSelectedParty(null)}
                  >
                    Recovery Executive: {execSelectedAgent}
                  </button>
                </>
              )}

              {execSelectedParty && (
                <>
                  <ChevronRight size={14} className="crumb-sep" />
                  <span className="crumb-btn current">{execSelectedParty.partyName}</span>
                </>
              )}
            </div>

            <div className="global-filters">
              <div className="mode-toggle">
                <button
                  type="button"
                  className={unitMode === 'lakhs' ? 'active' : ''}
                  onClick={() => setUnitMode('lakhs')}
                >
                  ₹ Lakhs
                </button>
                <button
                  type="button"
                  className={unitMode === 'inr' ? 'active' : ''}
                  onClick={() => setUnitMode('inr')}
                >
                  Exact ₹
                </button>
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useMappedAgents}
                  onChange={(e) => setUseMappedAgents(e.target.checked)}
                />
                Map Blank Recovery Executives
              </label>
            </div>
          </div>

          {!execSelectedAgent && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <span className="step-tag">RECOVERY EXECUTIVES</span>
                  <h2>
                    Recovery Executive-wise ({formatMonthFullYear(selectedYear, selectedMonth)})
                  </h2>
                </div>
                <div className="panel-tools">
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Search Recovery Executive or code..."
                    value={execSearch}
                    onChange={(e) => setExecSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        execSummaryRows.map((e) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Recovery Executive': e.label,
                          'Executive Code': e.agentCode,
                          Overdue: e.overdue,
                          Due: e.due,
                          'Not Due': e.notDue,
                          'Total Outstanding': e.total,
                          'Projected Plan': e.projected,
                          'Actual Collection': e.actual,
                          Balance: e.planBalance,
                          Parties: e.partyCount,
                          Bills: e.count,
                        })),
                        `Recovery_Executive_Wise_${selectedYear}_${selectedMonth}.xlsx`,
                        'Recovery Executives'
                      )
                    }
                  >
                    <Download size={14} /> Export Excel
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'label')}
                      >
                        Recovery Executive
                        <SortIcon active={execSort.key === 'label'} dir={execSort.dir} />
                      </th>
                      <th>Code</th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'overdue')}
                      >
                        Overdue
                        <SortIcon active={execSort.key === 'overdue'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'due')}
                      >
                        Due
                        <SortIcon active={execSort.key === 'due'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'notDue')}
                      >
                        Not Due
                        <SortIcon active={execSort.key === 'notDue'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'total')}
                      >
                        Total OS
                        <SortIcon active={execSort.key === 'total'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'projected')}
                      >
                        Projected Plan
                        <SortIcon active={execSort.key === 'projected'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num col-yellow-head"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'actual')}
                      >
                        Actual Coll.
                        <SortIcon active={execSort.key === 'actual'} dir={execSort.dir} />
                      </th>
                      <th
                        className="num"
                        style={{ cursor: 'pointer' }}
                        onClick={() => toggleSort(setExecSort, 'partyCount')}
                      >
                        Parties
                        <SortIcon active={execSort.key === 'partyCount'} dir={execSort.dir} />
                      </th>
                      <th className="num">Bills</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execSummaryRows.map((row) => (
                      <tr
                        key={row.key}
                        className="clickable-row"
                        onClick={() => {
                          setExecSelectedAgent(row.key);
                          setExecUnitFilter('ALL');
                          setExecBucketFilter('all');
                          setExecSelectedParty(null);
                        }}
                      >
                        <td className="link-cell">{row.label}</td>
                        <td>{row.agentCode || '—'}</td>
                        <td className="num" style={{ color: 'var(--overdue)', fontWeight: 700 }}>
                          {toDisplayAmount(row.overdue, unitMode)}
                        </td>
                        <td className="num" style={{ color: 'var(--due)' }}>
                          {toDisplayAmount(row.due, unitMode)}
                        </td>
                        <td className="num" style={{ color: 'var(--notdue)' }}>
                          {toDisplayAmount(row.notDue, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.total, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {toDisplayAmount(row.projected, unitMode)}
                        </td>
                        <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(row.actual, unitMode)}
                        </td>
                        <td className="num">{row.partyCount}</td>
                        <td className="num">{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>
                        Grand Total ({execSummaryRows.length} Recovery Executives)
                      </td>
                      <td className="num">{toDisplayAmount(execTotals.overdue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.due, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.notDue, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.total, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.projected, unitMode)}</td>
                      <td className="num">{toDisplayAmount(execTotals.actual, unitMode)}</td>
                      <td className="num">—</td>
                      <td className="num">{execTotals.count}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {execSelectedAgent && !execSelectedParty && (
            <>
              <section className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <button
                      type="button"
                      className="btn-export"
                      onClick={() => setExecSelectedAgent(null)}
                    >
                      <ArrowLeft size={14} /> Back
                    </button>
                    <h2>Recovery Executive: {execSelectedAgent} — Unit-wise Summary</h2>
                  </div>

                  <div className="mode-toggle">
                    {[
                      ['all', 'All'],
                      ['overdue', 'Overdues'],
                      ['due', 'Dues'],
                      ['not_due', 'Not Dues'],
                    ].map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={execBucketFilter === k ? 'active' : ''}
                        onClick={() => {
                          setExecBucketFilter(k);
                          setExecUnitFilter('ALL');
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Unit (Sales Org)</th>
                        <th className="num">Overdue</th>
                        <th className="num">Due</th>
                        <th className="num">Not Due</th>
                        <th className="num">Total</th>
                        <th className="num">Parties</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        className={`clickable-row ${
                          execUnitFilter === 'ALL' ? 'selected-row' : ''
                        }`}
                        onClick={() => setExecUnitFilter('ALL')}
                      >
                        <td className="link-cell">All Units ({execUnitRows.length})</td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).overdue, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).due, unitMode)}
                        </td>
                        <td className="num">
                          {toDisplayAmount(sumTotals(execUnitRows).notDue, unitMode)}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {toDisplayAmount(sumTotals(execUnitRows).total, unitMode)}
                        </td>
                        <td className="num">{execPartyRows.length}</td>
                        <td className="num">{sumTotals(execUnitRows).count}</td>
                      </tr>
                      {execUnitRows.map((u) => (
                        <tr
                          key={u.key}
                          className={`clickable-row ${
                            execUnitFilter === u.key ? 'selected-row' : ''
                          }`}
                          onClick={() => setExecUnitFilter(u.key)}
                        >
                          <td className="link-cell">{u.label}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(u.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(u.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(u.notDue, unitMode)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(u.total, unitMode)}
                          </td>
                          <td className="num">{u.partyCount}</td>
                          <td className="num">{u.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <h2>
                      Party-wise under Recovery Executive: {execSelectedAgent} (
                      {execPartyRows.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() =>
                      exportRowsToExcel(
                        execPartyRows.map((p) => ({
                          Period: formatMonthFullYear(selectedYear, selectedMonth),
                          'Recovery Executive': execSelectedAgent,
                          'Business Area': p.busiArea,
                          Category: p.category,
                          Customer: p.customer,
                          'Party Name': p.label,
                          City: p.city,
                          Unit: p.salesOrg,
                          Overdue: p.overdue,
                          Due: p.due,
                          'Not Due': p.notDue,
                          Total: p.total,
                          'Projected Plan': p.projected,
                          'Actual Collection': p.actual,
                          Balance: p.planBalance,
                          Bills: p.count,
                        })),
                        `Recovery_Executive_${execSelectedAgent}_Parties.xlsx`,
                        'Parties'
                      )
                    }
                  >
                    <Download size={14} /> Export Parties
                  </button>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Party Name (Click for Bill-wise)</th>
                        <th>BA</th>
                        <th>Cat</th>
                        <th>Unit</th>
                        <th className="num">Overdue</th>
                        <th className="num">Due</th>
                        <th className="num">Not Due</th>
                        <th className="num">Total OS</th>
                        <th className="num">Projected Plan ({unitMode === 'lakhs' ? 'L' : '₹'})</th>
                        <th className="num col-yellow-head">
                          Actual Coll. ({unitMode === 'lakhs' ? 'L' : '₹'})
                        </th>
                        <th className="num">Balance</th>
                        <th className="num">Bills</th>
                      </tr>
                    </thead>
                    <tbody>
                      {execPartyRows.map((p) => (
                        <tr
                          key={p.key}
                          className="clickable-row"
                          onClick={() =>
                            setExecSelectedParty({
                              customer: p.customer,
                              partyName: p.label,
                              busiArea: p.busiArea,
                            })
                          }
                        >
                          <td>{p.customer}</td>
                          <td className="link-cell">{p.label}</td>
                          <td>{p.busiArea}</td>
                          <td>
                            <span
                              className={`cat-badge ${p.category === 'GOVT' ? 'govt' : 'comm'}`}
                            >
                              {p.category}
                            </span>
                          </td>
                          <td>{p.salesOrg}</td>
                          <td className="num" style={{ color: 'var(--overdue)' }}>
                            {toDisplayAmount(p.overdue, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--due)' }}>
                            {toDisplayAmount(p.due, unitMode)}
                          </td>
                          <td className="num" style={{ color: 'var(--notdue)' }}>
                            {toDisplayAmount(p.notDue, unitMode)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(p.total, unitMode)}
                          </td>
                          <td className="num" onClick={(e) => e.stopPropagation()}>
                            {renderProjectedInputCell(p)}
                          </td>
                          <td
                            className="num col-yellow-cell"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {renderActualInputCell(p)}
                          </td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {toDisplayAmount(p.planBalance, unitMode)}
                          </td>
                          <td className="num">{p.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {execSelectedAgent && execSelectedParty && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <button
                    type="button"
                    className="btn-export"
                    onClick={() => setExecSelectedParty(null)}
                  >
                    <ArrowLeft size={14} /> Back to Parties
                  </button>
                  <h2>
                    {execSelectedParty.partyName} — Bill-wise Detail (Recovery Executive:{' '}
                    {execSelectedAgent})
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn-export"
                  onClick={() =>
                    exportRowsToExcel(
                      execPartyBills.map((b) => ({
                        'Doc Date': b.docDate,
                        'Age Days': b._ageDays,
                        Status: b._status,
                        'Doc No.': b.docNo,
                        'Doc Type': b.docType,
                        Unit: b.salesOrg,
                        Narration: b.text,
                        Amount: b.amount,
                      })),
                      `RecExec_${execSelectedAgent}_${execSelectedParty.customer}.xlsx`,
                      'Bills'
                    )
                  }
                >
                  <Download size={14} /> Export Bills
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Bill / Doc Date</th>
                      <th className="num">Age (Days)</th>
                      <th>Status</th>
                      <th>Doc No.</th>
                      <th>Doc Type</th>
                      <th>Unit</th>
                      <th>Sales Off</th>
                      <th>Narration</th>
                      <th className="num">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execPartyBills.map((b) => (
                      <tr key={b.id}>
                        <td>{formatDisplayDate(b.docDate)}</td>
                        <td className="num">{b._ageDays}d</td>
                        <td>
                          <span className={`status-pill ${b._status}`}>
                            {b._status === 'not_due' ? 'Not Due' : b._status}
                          </span>
                        </td>
                        <td>{b.docNo}</td>
                        <td>
                          <span className="doc-pill">{b.docType}</span>
                        </td>
                        <td>{b.salesOrg}</td>
                        <td>{b.salesOff}</td>
                        <td>{b.text || '—'}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {formatINR(b.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={8}>Total ({execPartyBills.length} Docs)</td>
                      <td className="num">
                        {formatINR(execPartyBills.reduce((s, r) => s + r.amount, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* TAB 3: Type-wise Summary */}
      {activeTab === 'types' && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <button
                type="button"
                className="btn-export"
                onClick={() => {
                  setActiveTab('drilldown');
                  goToLevel1();
                }}
              >
                <ArrowLeft size={14} /> Back to Dashboard
              </button>
              <span className="step-tag">TYPE-WISE</span>
              <h2>Type-wise Total Outstanding (Click Type to filter Business Areas)</h2>
            </div>
            <button
              type="button"
              className="btn-export"
              onClick={() =>
                exportRowsToExcel(
                  typeSummaryRows.map((r) => ({
                    Type: r.label,
                    Overdue: r.overdue,
                    Due: r.due,
                    'Not Due': r.notDue,
                    'Total Outstanding': r.total,
                    Parties: r.partyCount,
                    Bills: r.count,
                  })),
                  'Type_Wise_Outstanding.xlsx',
                  'Type Wise'
                )
              }
            >
              <Download size={14} /> Export Excel
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th className="num">Overdue (₹)</th>
                  <th className="num">Due (₹)</th>
                  <th className="num">Not Due (₹)</th>
                  <th className="num">Total Outstanding (₹)</th>
                  <th className="num">Share %</th>
                  <th className="num">Parties</th>
                  <th className="num">Bills</th>
                </tr>
              </thead>
              <tbody>
                {typeSummaryRows.map((row) => (
                  <tr
                    key={row.key}
                    className="clickable-row"
                    onClick={() => {
                      setTypeFilter(row.key);
                      setActiveTab('drilldown');
                      goToLevel1();
                    }}
                  >
                    <td className="link-cell">{row.label}</td>
                    <td className="num" style={{ color: 'var(--overdue)' }}>
                      {formatINR(row.overdue)}
                    </td>
                    <td className="num" style={{ color: 'var(--due)' }}>
                      {formatINR(row.due)}
                    </td>
                    <td className="num" style={{ color: 'var(--notdue)' }}>
                      {formatINR(row.notDue)}
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {formatINR(row.total)}
                    </td>
                    <td className="num">
                      {typeSummaryTotals.total
                        ? ((row.total / typeSummaryTotals.total) * 100).toFixed(1)
                        : '0.0'}
                      %
                    </td>
                    <td className="num">{row.partyCount}</td>
                    <td className="num">{row.count}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Grand Total</td>
                  <td className="num">{formatINR(typeSummaryTotals.overdue)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.due)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.notDue)}</td>
                  <td className="num">{formatINR(typeSummaryTotals.total)}</td>
                  <td className="num">100.0%</td>
                  <td className="num">—</td>
                  <td className="num">{typeSummaryTotals.count}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      <LeftMenuDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'drilldown') goToLevel1();
        }}
        isSuperAdmin={isSuperAdmin}
        canEditTargets={canEditTargets}
        roleLabel={roleButtonLabel}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onOpenRoleModal={() => setRoleModalOpen(true)}
        onOpenOutstandingUpload={() => canEditTargets && setUploadOpen(true)}
        onOpenDailyCollectionUpload={() => canEditTargets && setDailyModalOpen(true)}
        onOpenBillingUpload={() => canEditTargets && setBillingModalOpen(true)}
        onOpenProvisionUpload={() => canEditTargets && setProvisionModalOpen(true)}
        onClearMonthPlans={handleClearMonthPlans}
        onClearMonthTargets={handleClearMonthTargets}
        onRemoveFullData={handleRemoveFullData}
      />

      <UploadModal
        isOpen={uploadOpen && canEditTargets}
        onClose={() => setUploadOpen(false)}
        onApplyDataset={handleApplyUpload}
      />

      <BillingModal
        isOpen={billingModalOpen && canEditTargets}
        onClose={() => setBillingModalOpen(false)}
        onApplyBilling={handleApplyBilling}
      />

      <DailyCollectionModal
        isOpen={dailyModalOpen && canEditTargets}
        onClose={() => setDailyModalOpen(false)}
        datasetRows={classifiedRows}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onApplyDailyCollection={handleApplyDailyCollection}
      />

      <ProvisionModal
        isOpen={provisionModalOpen && canEditTargets}
        onClose={() => setProvisionModalOpen(false)}
        datasetRows={dataset.rows}
        existingProvisionCount={globalTotals.prvCount}
        existingProvisionTotal={globalTotals.prvAmount}
        onApplyProvision={handleApplyProvision}
        onClearProvision={handleClearProvision}
      />

      <RoleModal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        roleState={roleState}
        onChangeRole={handleChangeRole}
        store={store}
        onUpdateStore={(updater) => updateStore(updater, true)}
        executives={allExecutiveNames}
      />
    </div>
  );
}
