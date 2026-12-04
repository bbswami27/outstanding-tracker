import React from 'react';
import {
  Building2,
  CalendarDays,
  Download,
  FileSpreadsheet,
  Lock,
  Receipt,
  Unlock,
} from 'lucide-react';
import {
  MONTHS,
  STANDARD_UNIT_ORDER,
  YEARS,
  editableInputToRupees,
  formatMonthFullYear,
  formatMonthShortYear,
  getCategoryFromType,
  rupeesToEditableNumber,
  toDisplayAmount,
} from '../utils/planningStorage';
import { exportRowsToExcel } from '../utils/outstandingEngine';

export default function MainDashboardTables({
  classifiedRows,
  selectedYear,
  setSelectedYear,
  selectedMonth,
  setSelectedMonth,
  monthBucket,
  onUpdateUnitTarget,
  unitMode,
  setUnitMode,
  osBucketFilter,
  setOsBucketFilter,
  canEditTargets,
  isSuperAdmin,
  onDrillBusinessArea,
  onOpenRoleModal,
  onOpenDailyCollection,
  onOpenBillingUpload,
  showOnlyBillingVsCollection = false,
}) {
  const { byUnit, partyPlans, billingByPlanKey, lastDailyUpload, lastBillingUpload } = monthBucket;

  const orderedUnits = React.useMemo(() => {
    const found = new Set(classifiedRows.map((r) => r.busiArea).filter(Boolean));
    const list = STANDARD_UNIT_ORDER.filter((u) => found.has(u) || byUnit[u]);
    for (const u of found) {
      if (!list.includes(u) && u !== 'N/A') list.push(u);
    }
    return list;
  }, [classifiedRows, byUnit]);

  const selectedYm = `${selectedYear}-${selectedMonth}`;

  const matrix = React.useMemo(() => {
    const osMap = new Map();
    const autoBillingMap = new Map();

    for (const r of classifiedRows) {
      const cat = getCategoryFromType(r.typeKey);
      const ba = r.busiArea || 'N/A';
      const key = `${ba}__${cat}`;

      if (osBucketFilter === 'all' || r._status === osBucketFilter) {
        osMap.set(key, (osMap.get(key) || 0) + r.amount);
      }

      // Auto-calculate monthly Billing from J1 invoices whose Doc Date is in selected YYYY-MM
      if (r.docType === 'J1' && r.docDate && r.docDate.startsWith(selectedYm)) {
        autoBillingMap.set(key, (autoBillingMap.get(key) || 0) + r.amount);
      }
    }

    const planMap = new Map();
    const actualMap = new Map();
    for (const [key, val] of Object.entries(partyPlans || {})) {
      const parts = key.split('__');
      if (parts.length < 2) continue;
      const mapKey = `${parts[0]}__${parts[1]}`;
      planMap.set(mapKey, (planMap.get(mapKey) || 0) + (Number(val?.projected) || 0));
      actualMap.set(mapKey, (actualMap.get(mapKey) || 0) + (Number(val?.actual) || 0));
    }

    const uploadedBillingMap = new Map();
    const hasUploadedBilling = billingByPlanKey && Object.keys(billingByPlanKey).length > 0;
    if (hasUploadedBilling) {
      for (const [key, amt] of Object.entries(billingByPlanKey)) {
        const parts = key.split('__');
        if (parts.length < 2) continue;
        const mapKey = `${parts[0]}__${parts[1]}`;
        uploadedBillingMap.set(mapKey, (uploadedBillingMap.get(mapKey) || 0) + (Number(amt) || 0));
      }
    }

    const activeBillingMap = hasUploadedBilling ? uploadedBillingMap : autoBillingMap;

    const buildRowsForCategory = (cat) =>
      orderedUnits.map((unit) => {
        const key = `${unit}__${cat}`;
        const tUnit = byUnit[unit] || {
          commTarget: 0,
          govtTarget: 0,
          slab1: 0,
          slab2: 0,
          slab3: 0,
        };
        const os = osMap.get(key) || 0;
        const target =
          cat === 'COMM' ? Number(tUnit.commTarget) || 0 : Number(tUnit.govtTarget) || 0;
        const plan = planMap.get(key) || 0;
        const collection = actualMap.get(key) || 0;
        const billing = activeBillingMap.get(key) || 0;
        const targetPct = target > 0 ? (collection / target) * 100 : 0;
        const planPct = plan > 0 ? (collection / plan) * 100 : 0;
        const billingPct = billing > 0 ? (collection / billing) * 100 : 0;
        const balance = target > 0 ? target - collection : plan - collection;
        const billingShort = billing - collection;

        return {
          unit,
          category: cat,
          os,
          target,
          plan,
          collection,
          billing,
          targetPct,
          planPct,
          billingPct,
          balance,
          billingShort,
        };
      });

    const commRows = buildRowsForCategory('COMM');
    const govtRows = buildRowsForCategory('GOVT');

    const allRows = orderedUnits.map((unit, idx) => {
      const c = commRows[idx];
      const g = govtRows[idx];
      const tUnit = byUnit[unit] || { slab1: 0, slab2: 0, slab3: 0 };
      const os = c.os + g.os;
      const sumTargets = c.target + g.target;
      const slab1 = Number(tUnit.slab1) || 0;
      const slab2 = Number(tUnit.slab2) || 0;
      const slab3 = Number(tUnit.slab3) || 0;
      const target = sumTargets > 0 ? sumTargets : slab1;
      const plan = c.plan + g.plan;
      const collection = c.collection + g.collection;
      const billing = c.billing + g.billing;
      const targetPct = target > 0 ? (collection / target) * 100 : 0;
      const planPct = plan > 0 ? (collection / plan) * 100 : 0;
      const billingPct = billing > 0 ? (collection / billing) * 100 : 0;
      const balance = target > 0 ? target - collection : plan - collection;
      const billingShort = billing - collection;

      return {
        unit,
        category: 'All',
        os,
        target,
        plan,
        collection,
        billing,
        targetPct,
        planPct,
        billingPct,
        balance,
        billingShort,
        slab1,
        slab2,
        slab3,
      };
    });

    const summarize = (rows) => {
      const tot = rows.reduce(
        (acc, r) => {
          acc.os += r.os;
          acc.target += r.target;
          acc.plan += r.plan;
          acc.collection += r.collection;
          acc.billing += r.billing;
          acc.slab1 += r.slab1 || 0;
          acc.slab2 += r.slab2 || 0;
          acc.slab3 += r.slab3 || 0;
          return acc;
        },
        { os: 0, target: 0, plan: 0, collection: 0, billing: 0, slab1: 0, slab2: 0, slab3: 0 }
      );
      tot.targetPct = tot.target > 0 ? (tot.collection / tot.target) * 100 : 0;
      tot.planPct = tot.plan > 0 ? (tot.collection / tot.plan) * 100 : 0;
      tot.billingPct = tot.billing > 0 ? (tot.collection / tot.billing) * 100 : 0;
      tot.balance = tot.target > 0 ? tot.target - tot.collection : tot.plan - tot.collection;
      tot.billingShort = tot.billing - tot.collection;
      return tot;
    };

    return {
      hasUploadedBilling,
      commRows,
      commTotal: summarize(commRows),
      govtRows,
      govtTotal: summarize(govtRows),
      allRows,
      allTotal: summarize(allRows),
    };
  }, [classifiedRows, orderedUnits, osBucketFilter, partyPlans, billingByPlanKey, byUnit, selectedYm]);

  const monthShortYr = formatMonthShortYear(selectedYear, selectedMonth);
  const monthFullYr = formatMonthFullYear(selectedYear, selectedMonth);

  const handleExportSummary = () => {
    const unitLabel = unitMode === 'lakhs' ? 'Lakhs' : 'INR';
    const conv = (v) => (unitMode === 'lakhs' ? Number((v / 1e5).toFixed(2)) : v);
    const mapRow = (r, extra = {}) => ({
      Month: monthFullYr,
      UNIT: r.unit,
      Category: r.category,
      [`OutStd. (${unitLabel})`]: conv(r.os),
      [`Target (${unitLabel})`]: conv(r.target),
      'Confirmed By Unit': conv(r.plan),
      [`Billing (${unitLabel})`]: conv(r.billing),
      'Collection Till Today': conv(r.collection),
      'Target v/s Collection %': `${r.targetPct.toFixed(2)}%`,
      'Plan v/s Collection %': `${r.planPct.toFixed(2)}%`,
      'Billing v/s Collection %': `${r.billingPct.toFixed(2)}%`,
      'Balance to Collect': conv(r.balance),
      'Billing Short / Excess': conv(r.billingShort),
      ...extra,
    });

    const out = [
      ...matrix.commRows.map((r) => mapRow(r)),
      ...matrix.govtRows.map((r) => mapRow(r)),
      ...matrix.allRows.map((r) =>
        mapRow(r, {
          '1st Slab Target': conv(r.slab1),
          '2nd Slab Target': conv(r.slab2),
          '3rd Slab Target': conv(r.slab3),
        })
      ),
    ];
    exportRowsToExcel(out, `Target_Billing_Collection_${selectedYear}_${selectedMonth}.xlsx`, 'Summary');
  };

  const handleExportBillingVsCollection = () => {
    const unitLabel = unitMode === 'lakhs' ? 'Lakhs' : 'INR';
    const conv = (v) => (unitMode === 'lakhs' ? Number((v / 1e5).toFixed(2)) : v);
    const mapRow = (r) => ({
      Month: monthFullYr,
      UNIT: r.unit,
      Category: r.category,
      [`Billing (${unitLabel})`]: conv(r.billing),
      [`Collection Till Today (${unitLabel})`]: conv(r.collection),
      'Billing v/s Collection %': `${r.billingPct.toFixed(2)}%`,
      [`Short / Excess (${unitLabel})`]: conv(r.billingShort),
    });
    const out = [
      ...matrix.commRows.map(mapRow),
      ...matrix.govtRows.map(mapRow),
      ...matrix.allRows.map(mapRow),
    ];
    exportRowsToExcel(out, `Billing_Vs_Collection_${selectedYear}_${selectedMonth}.xlsx`, 'Billing Vs Collection');
  };

  const renderTargetInput = (unit, field, rupeesVal) => {
    if (!canEditTargets) {
      return (
        <span className="locked-val" title="Admin / Super Admin only">
          {toDisplayAmount(rupeesVal, unitMode)}
        </span>
      );
    }
    return (
      <input
        type="number"
        step="0.01"
        className="grid-input admin-input"
        value={rupeesToEditableNumber(rupeesVal, unitMode)}
        placeholder="0"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) =>
          onUpdateUnitTarget(unit, field, editableInputToRupees(e.target.value, unitMode))
        }
      />
    );
  };

  const renderSection = (titleCat, rows, total, targetField) => (
    <div className="excel-table-block main-dash-block">
      <table className="main-dash-table">
        <colgroup>
          <col style={{ width: '11%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '12%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>UNIT</th>
            <th>
              <span className="th-full">Category</span>
              <span className="th-short">Cat</span>
            </th>
            <th className="num">
              <span className="th-full">OutStd.</span>
              <span className="th-short">OS</span>
            </th>
            <th className="num">
              <span className="th-full">Target</span>
              <span className="th-short">Tgt</span>
              {!canEditTargets && (
                <Lock size={10} style={{ marginLeft: 2, verticalAlign: 'middle' }} />
              )}
            </th>
            <th className="num">
              <span className="th-full">Confirmed By Unit</span>
              <span className="th-short">Plan</span>
            </th>
            <th className="num col-yellow-head">
              <span className="th-full">Collection Till Today</span>
              <span className="th-short">Coll.</span>
            </th>
            <th className="num">
              <span className="th-full">Target v/s Coll. %</span>
              <span className="th-short">Tgt%</span>
            </th>
            <th className="num">
              <span className="th-full">Plan v/s Coll. %</span>
              <span className="th-short">Plan%</span>
            </th>
            <th className="num">
              <span className="th-full">Balance to Collect</span>
              <span className="th-short">Bal.</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`${titleCat}_${r.unit}`}
              className="clickable-row"
              onClick={() =>
                onDrillBusinessArea(
                  r.unit,
                  titleCat === 'COMM' ? 'COMM' : titleCat === 'GOVT' ? 'GOVT' : 'ALL'
                )
              }
              title={`Click to view Recovery Executives in ${r.unit} (${titleCat})`}
            >
              <td className="link-cell">
                <Building2
                  size={12}
                  className="unit-icon-hide-sm"
                  style={{ verticalAlign: 'middle', marginRight: 4 }}
                />
                {r.unit}
              </td>
              <td>
                <span
                  className={`cat-badge ${
                    titleCat === 'GOVT' ? 'govt' : titleCat === 'All' ? 'all' : 'comm'
                  }`}
                >
                  {r.category}
                </span>
              </td>
              <td className="num" style={{ fontWeight: 700 }}>
                {toDisplayAmount(r.os, unitMode)}
              </td>
              <td className="num" onClick={(e) => e.stopPropagation()}>
                {targetField
                  ? renderTargetInput(r.unit, targetField, r.target)
                  : toDisplayAmount(r.target, unitMode)}
              </td>
              <td className="num" style={{ fontWeight: 600 }}>
                {toDisplayAmount(r.plan, unitMode)}
              </td>
              <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                {toDisplayAmount(r.collection, unitMode)}
              </td>
              <td className="num">{r.targetPct.toFixed(2)}%</td>
              <td className="num">{r.planPct.toFixed(2)}%</td>
              <td
                className="num"
                style={{
                  fontWeight: 700,
                  color: r.balance <= 0 ? 'var(--notdue)' : 'var(--overdue)',
                }}
              >
                {toDisplayAmount(r.balance, unitMode)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="har-total-row">
            <td>Total HAR</td>
            <td>{titleCat}</td>
            <td className="num">{toDisplayAmount(total.os, unitMode)}</td>
            <td className="num">{toDisplayAmount(total.target, unitMode)}</td>
            <td className="num">{toDisplayAmount(total.plan, unitMode)}</td>
            <td className="num">{toDisplayAmount(total.collection, unitMode)}</td>
            <td className="num">{total.targetPct.toFixed(2)}%</td>
            <td className="num">{total.planPct.toFixed(2)}%</td>
            <td className="num">{toDisplayAmount(total.balance, unitMode)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const renderBillingVsCollectionSection = (titleCat, rows, total) => (
    <div className="excel-table-block main-dash-block">
      <table className="main-dash-table">
        <colgroup>
          <col style={{ width: '15%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '18%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>UNIT</th>
            <th>
              <span className="th-full">Category</span>
              <span className="th-short">Cat</span>
            </th>
            <th className="num">
              <span className="th-full">Billing ({monthShortYr})</span>
              <span className="th-short">Billing</span>
            </th>
            <th className="num col-yellow-head">
              <span className="th-full">Collection Till Today</span>
              <span className="th-short">Coll.</span>
            </th>
            <th className="num">
              <span className="th-full">Billing v/s Coll. %</span>
              <span className="th-short">Bill %</span>
            </th>
            <th className="num">
              <span className="th-full">Short / Excess</span>
              <span className="th-short">Diff.</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`bvc_${titleCat}_${r.unit}`}
              className="clickable-row"
              onClick={() =>
                onDrillBusinessArea(
                  r.unit,
                  titleCat === 'COMM' ? 'COMM' : titleCat === 'GOVT' ? 'GOVT' : 'ALL'
                )
              }
            >
              <td className="link-cell">
                <Building2
                  size={12}
                  className="unit-icon-hide-sm"
                  style={{ verticalAlign: 'middle', marginRight: 4 }}
                />
                {r.unit}
              </td>
              <td>
                <span
                  className={`cat-badge ${
                    titleCat === 'GOVT' ? 'govt' : titleCat === 'All' ? 'all' : 'comm'
                  }`}
                >
                  {r.category}
                </span>
              </td>
              <td className="num" style={{ fontWeight: 700 }}>
                {toDisplayAmount(r.billing, unitMode)}
              </td>
              <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                {toDisplayAmount(r.collection, unitMode)}
              </td>
              <td className="num" style={{ fontWeight: 700 }}>
                {r.billingPct.toFixed(2)}%
              </td>
              <td
                className="num"
                style={{
                  fontWeight: 700,
                  color: r.billingShort <= 0 ? 'var(--notdue)' : 'var(--overdue)',
                }}
              >
                {toDisplayAmount(r.billingShort, unitMode)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="har-total-row">
            <td>Total HAR</td>
            <td>{titleCat}</td>
            <td className="num">{toDisplayAmount(total.billing, unitMode)}</td>
            <td className="num">{toDisplayAmount(total.collection, unitMode)}</td>
            <td className="num">{total.billingPct.toFixed(2)}%</td>
            <td className="num">{toDisplayAmount(total.billingShort, unitMode)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <>
      {/* Period Selector & Target Vs Collection */}
      {!showOnlyBillingVsCollection && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <span className="step-tag">TARGET VS COLLECTION</span>
              <h2>Target &amp; Collection — {monthFullYr}</h2>
            </div>

            <div className="panel-tools">
              <div className="period-picker-group">
                <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
                <select
                  className="filter-select"
                  aria-label="Target & Collection Month"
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
                  aria-label="Target & Collection Year"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mode-toggle" title="Filter OutStd. column by Document Date bucket">
                {[
                  ['all', 'OS: Total'],
                  ['overdue', 'OS: Overdue'],
                  ['due', 'OS: Due'],
                  ['not_due', 'OS: Not Due'],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={osBucketFilter === k ? 'active' : ''}
                    onClick={() => setOsBucketFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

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

              {canEditTargets && (
                <button
                  type="button"
                  className="btn-daily-coll"
                  onClick={onOpenDailyCollection}
                  title="Upload Daily Collection Excel to update party-wise & dashboard collections"
                >
                  <FileSpreadsheet size={15} /> Daily Collection
                </button>
              )}

              <button
                type="button"
                className={`btn-export ${canEditTargets ? 'admin-unlocked' : ''}`}
                onClick={onOpenRoleModal}
              >
                {canEditTargets ? <Unlock size={14} /> : <Lock size={14} />}
                {isSuperAdmin
                  ? 'Super Admin Mode'
                  : canEditTargets
                  ? 'Admin Target Mode'
                  : 'Admin / Rights Login'}
              </button>

              <button type="button" className="btn-export" onClick={handleExportSummary}>
                <Download size={14} /> Export Sheet
              </button>
            </div>
          </div>

          <details className="dashboard-helper-note compact-help">
            <summary>Calculation / collection details</summary>
            <span>
              <strong>Target Vs Collection ({monthShortYr})</strong> —{' '}
              <strong>Confirmed By Unit</strong> updates from Recovery Executives&apos; Projected
              Plans (controlled by Super Admin rights), and <strong>Collection Till Today</strong>{' '}
              updates from <strong>Daily Collection</strong> Excel uploads.
              {lastDailyUpload && (
                <>
                  {' '}
                  • Last Daily Collection: <strong>{lastDailyUpload.fileName}</strong> (
                  {lastDailyUpload.matchedParties} parties, {lastDailyUpload.date})
                </>
              )}
            </span>
          </details>

          {/* Target Vs Collection (COMM, GOVT, All) */}
          <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
            {renderSection('COMM', matrix.commRows, matrix.commTotal, 'commTarget')}
            {renderSection('GOVT', matrix.govtRows, matrix.govtTotal, 'govtTarget')}
            {renderSection('All', matrix.allRows, matrix.allTotal, null)}
          </div>
        </section>
      )}

      {/* Panel 2: Target Slab for the M/O <Month>'<YY> */}
      {!showOnlyBillingVsCollection && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <span className="step-tag">TARGET SLABS</span>
              <h2>
                Target Slab for the M/O {monthShortYr}{' '}
                {!canEditTargets && (
                  <span style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 600 }}>
                    (Admin / Super Admin Entry Only)
                  </span>
                )}
              </h2>
            </div>
          </div>

          <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
            <div className="excel-table-block main-dash-block">
              <table className="main-dash-table">
                <colgroup>
                  <col style={{ width: '22%' }} />
                  <col style={{ width: '26%' }} />
                  <col style={{ width: '26%' }} />
                  <col style={{ width: '26%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>UNIT</th>
                    <th className="num col-slab-head">
                      1st Slab Target
                      {!canEditTargets && <Lock size={11} style={{ marginLeft: 4 }} />}
                    </th>
                    <th className="num col-slab-head">
                      2nd Slab Target
                      {!canEditTargets && <Lock size={11} style={{ marginLeft: 4 }} />}
                    </th>
                    <th className="num col-slab-head">
                      3rd Slab Target
                      {!canEditTargets && <Lock size={11} style={{ marginLeft: 4 }} />}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.allRows.map((r) => (
                    <tr key={`slab_${r.unit}`}>
                      <td className="link-cell" style={{ cursor: 'default' }}>
                        {r.unit}
                      </td>
                      <td className="num col-slab-cell">
                        {renderTargetInput(r.unit, 'slab1', r.slab1)}
                      </td>
                      <td
                        className={`num ${
                          r.unit === 'PANI' ? 'col-slab-cell-green' : 'col-slab-cell'
                        }`}
                      >
                        {renderTargetInput(r.unit, 'slab2', r.slab2)}
                      </td>
                      <td className="num col-slab-cell">
                        {renderTargetInput(r.unit, 'slab3', r.slab3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="slab-total-row">
                    <td>Total</td>
                    <td className="num">{toDisplayAmount(matrix.allTotal.slab1, unitMode)}</td>
                    <td className="num">{toDisplayAmount(matrix.allTotal.slab2, unitMode)}</td>
                    <td className="num">{toDisplayAmount(matrix.allTotal.slab3, unitMode)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Panel 3: Billing Vs Collection for the Month (Only visible when opened from 3-line Menu) */}
      {showOnlyBillingVsCollection && (
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">BILLING VS COLLECTION</span>
            <h2>Billing Vs Collection — {monthFullYr}</h2>
          </div>

          <div className="panel-tools">
            <div className="period-picker-group">
              <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
              <select
                className="filter-select"
                aria-label="Billing Month"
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
                aria-label="Billing Year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
              >
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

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

            {canEditTargets && (
              <button
                type="button"
                className="btn-billing"
                onClick={onOpenBillingUpload}
              >
                <Receipt size={14} /> Upload Billing Excel
              </button>
            )}

            <button
              type="button"
              className="btn-export"
              onClick={handleExportBillingVsCollection}
            >
              <Download size={14} /> Export Billing Vs Coll.
            </button>
          </div>
        </div>

        <div className="dashboard-helper-note">
          <span>
            <strong>Billing Source ({monthShortYr}):</strong>{' '}
            {matrix.hasUploadedBilling && lastBillingUpload ? (
              <>
                Uploaded Billing Excel (<strong>{lastBillingUpload.fileName}</strong>,{' '}
                {lastBillingUpload.date})
              </>
            ) : (
              <>
                Auto-computed from <code>J1</code> invoices dated in{' '}
                <strong>{monthFullYr}</strong> (upload a Billing Excel anytime to override)
              </>
            )}
          </span>
        </div>

        <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
          {renderBillingVsCollectionSection('COMM', matrix.commRows, matrix.commTotal)}
          {renderBillingVsCollectionSection('GOVT', matrix.govtRows, matrix.govtTotal)}
          {renderBillingVsCollectionSection('All', matrix.allRows, matrix.allTotal)}
        </div>
      </section>
      )}
    </>
  );
}
