import React, { useMemo, useState } from 'react';
import { CalendarRange, Download, RefreshCw } from 'lucide-react';
import {
  MONTHS,
  STANDARD_UNIT_ORDER,
  YEARS,
  formatFinancialYearLabel,
  getCategoryFromType,
  getFinancialYearMonths,
  getFinancialYearStart,
  getMonthBucket,
  toDisplayAmount,
} from '../utils/planningStorage';
import { exportRowsToExcel } from '../utils/outstandingEngine';

export default function MonthlySummaryReport({
  classifiedRows,
  store,
  selectedYear,
  selectedMonth,
  setSelectedYear,
  unitMode,
  setUnitMode,
  onJumpToMonth,
  onRefreshAllMonths,
}) {
  const [summaryYear, setSummaryYear] = useState(
    () => getFinancialYearStart(selectedYear || '2026', selectedMonth || '12')
  ); // 'ALL' or FY start year YYYY (Apr YYYY - Mar YYYY+1)
  const fyLabel =
    summaryYear === 'ALL' ? 'All Financial Years' : formatFinancialYearLabel(summaryYear);
  const [unitFilter, setUnitFilter] = useState('ALL'); // 'ALL' | HISS | PANI | ROHT | REWA | FARI
  const [catFilter, setCatFilter] = useState('ALL'); // 'ALL' | 'COMM' | 'GOVT'
  const [refreshing, setRefreshing] = useState(false);

  const availableUnits = useMemo(() => {
    const found = new Set(classifiedRows.map((r) => r.busiArea).filter(Boolean));
    const list = STANDARD_UNIT_ORDER.filter((u) => found.has(u));
    for (const u of found) {
      if (!list.includes(u) && u !== 'N/A') list.push(u);
    }
    return list.length > 0 ? list : STANDARD_UNIT_ORDER;
  }, [classifiedRows]);

  // Pre-aggregate auto J1 billing from loaded dataset by `${ym}__${ba}__${cat}`
  const autoJ1ByYmUnitCat = useMemo(() => {
    const map = new Map();
    for (const r of classifiedRows) {
      if (r.docType !== 'J1' || !r.docDate || r.docDate.length < 7) continue;
      const ym = r.docDate.slice(0, 7);
      const ba = r.busiArea || 'N/A';
      const cat = getCategoryFromType(r.typeKey);
      const k = `${ym}__${ba}__${cat}`;
      map.set(k, (map.get(k) || 0) + r.amount);
    }
    return map;
  }, [classifiedRows]);

  // Helper to compute metrics for a single monthKey ('YYYY-MM') respecting unitFilter & catFilter
  const computeMetricsForMonth = (monthKey) => {
    const bucket = getMonthBucket(store, monthKey);
    const unitsToSum = unitFilter === 'ALL' ? availableUnits : [unitFilter];

    let target = 0;
    let slab1 = 0;
    let slab2 = 0;
    let slab3 = 0;
    let plan = 0;
    let collection = 0;
    let uploadedBilling = 0;
    let autoBilling = 0;

    for (const u of unitsToSum) {
      const tUnit = bucket.byUnit?.[u] || {};
      const cT = Number(tUnit.commTarget) || 0;
      const gT = Number(tUnit.govtTarget) || 0;
      const s1 = Number(tUnit.slab1) || 0;
      const s2 = Number(tUnit.slab2) || 0;
      const s3 = Number(tUnit.slab3) || 0;

      if (catFilter === 'COMM') target += cT;
      else if (catFilter === 'GOVT') target += gT;
      else target += cT + gT > 0 ? cT + gT : s1;

      slab1 += s1;
      slab2 += s2;
      slab3 += s3;

      const cats = catFilter === 'ALL' ? ['COMM', 'GOVT'] : [catFilter];
      for (const c of cats) {
        autoBilling += autoJ1ByYmUnitCat.get(`${monthKey}__${u}__${c}`) || 0;
      }
    }

    for (const [pk, val] of Object.entries(bucket.partyPlans || {})) {
      const parts = pk.split('__');
      if (parts.length < 2) continue;
      const [ba, cat] = parts;
      if (unitFilter !== 'ALL' && ba !== unitFilter) continue;
      if (catFilter !== 'ALL' && cat !== catFilter) continue;
      plan += Number(val?.projected) || 0;
      collection += Number(val?.actual) || 0;
    }

    const hasUploadedBilling =
      bucket.billingByPlanKey && Object.keys(bucket.billingByPlanKey).length > 0;
    if (hasUploadedBilling) {
      for (const [pk, amt] of Object.entries(bucket.billingByPlanKey)) {
        const parts = pk.split('__');
        if (parts.length < 2) continue;
        const [ba, cat] = parts;
        if (unitFilter !== 'ALL' && ba !== unitFilter) continue;
        if (catFilter !== 'ALL' && cat !== catFilter) continue;
        uploadedBilling += Number(amt) || 0;
      }
    }

    const billing = hasUploadedBilling ? uploadedBilling : autoBilling;
    const targetPct = target > 0 ? (collection / target) * 100 : 0;
    const planPct = plan > 0 ? (collection / plan) * 100 : 0;
    const billingPct = billing > 0 ? (collection / billing) * 100 : 0;
    const balance = target > 0 ? target - collection : plan - collection;
    const billingDiff = billing - collection;

    return {
      monthKey,
      target,
      plan,
      collection,
      billing,
      slab1,
      slab2,
      slab3,
      targetPct,
      planPct,
      billingPct,
      balance,
      billingDiff,
      billingSource: hasUploadedBilling
        ? 'Billing Excel'
        : autoBilling > 0
        ? 'J1 Bills'
        : '—',
    };
  };

  // Build month rows: Financial Year (Apr YYYY to Mar YYYY+1), or all active months across all Years
  const monthRows = useMemo(() => {
    if (summaryYear === 'ALL') {
      const ymSet = new Set(Object.keys(store.months || {}));
      for (const k of autoJ1ByYmUnitCat.keys()) {
        ymSet.add(k.slice(0, 7));
      }
      return Array.from(ymSet)
        .sort()
        .map((ym) => {
          const [yr, mo] = ym.split('-');
          const mObj = MONTHS.find((m) => m.value === mo);
          return {
            ...computeMetricsForMonth(ym),
            year: yr,
            month: mo,
            label: `${mObj ? mObj.short : mo} ${yr}`,
          };
        })
        .filter(
          (r) =>
            r.target !== 0 ||
            r.plan !== 0 ||
            r.collection !== 0 ||
            r.billing !== 0 ||
            r.slab1 !== 0
        );
    }

    return getFinancialYearMonths(summaryYear).map((fm) => ({
      ...computeMetricsForMonth(fm.monthKey),
      year: fm.year,
      month: fm.month,
      label: fm.label,
    }));
  }, [summaryYear, unitFilter, catFilter, store, autoJ1ByYmUnitCat, availableUnits]);

  const totals = useMemo(() => {
    const t = monthRows.reduce(
      (acc, r) => {
        acc.target += r.target;
        acc.plan += r.plan;
        acc.collection += r.collection;
        acc.billing += r.billing;
        acc.slab1 += r.slab1;
        acc.slab2 += r.slab2;
        acc.slab3 += r.slab3;
        return acc;
      },
      { target: 0, plan: 0, collection: 0, billing: 0, slab1: 0, slab2: 0, slab3: 0 }
    );
    t.targetPct = t.target > 0 ? (t.collection / t.target) * 100 : 0;
    t.planPct = t.plan > 0 ? (t.collection / t.plan) * 100 : 0;
    t.billingPct = t.billing > 0 ? (t.collection / t.billing) * 100 : 0;
    t.balance = t.target > 0 ? t.target - t.collection : t.plan - t.collection;
    t.billingDiff = t.billing - t.collection;
    return t;
  }, [monthRows]);

  // Unit-wise Financial Year YTD breakdown for selected FY (or All Financial Years)
  const unitYtdRows = useMemo(() => {
    const activeMonthKeys =
      summaryYear === 'ALL'
        ? Array.from(
            new Set([
              ...Object.keys(store.months || {}),
              ...Array.from(autoJ1ByYmUnitCat.keys()).map((k) => k.slice(0, 7)),
            ])
          )
        : getFinancialYearMonths(summaryYear).map((fm) => fm.monthKey);

    return availableUnits.map((unit) => {
      let target = 0;
      let plan = 0;
      let collection = 0;
      let billing = 0;

      for (const ym of activeMonthKeys) {
        const bucket = getMonthBucket(store, ym);
        const tUnit = bucket.byUnit?.[unit] || {};
        const cT = Number(tUnit.commTarget) || 0;
        const gT = Number(tUnit.govtTarget) || 0;
        const s1 = Number(tUnit.slab1) || 0;
        if (catFilter === 'COMM') target += cT;
        else if (catFilter === 'GOVT') target += gT;
        else target += cT + gT > 0 ? cT + gT : s1;

        for (const [pk, val] of Object.entries(bucket.partyPlans || {})) {
          const parts = pk.split('__');
          if (parts[0] !== unit) continue;
          if (catFilter !== 'ALL' && parts[1] !== catFilter) continue;
          plan += Number(val?.projected) || 0;
          collection += Number(val?.actual) || 0;
        }

        const hasUploadedBilling =
          bucket.billingByPlanKey && Object.keys(bucket.billingByPlanKey).length > 0;
        if (hasUploadedBilling) {
          for (const [pk, amt] of Object.entries(bucket.billingByPlanKey)) {
            const parts = pk.split('__');
            if (parts[0] !== unit) continue;
            if (catFilter !== 'ALL' && parts[1] !== catFilter) continue;
            billing += Number(amt) || 0;
          }
        } else {
          const cats = catFilter === 'ALL' ? ['COMM', 'GOVT'] : [catFilter];
          for (const c of cats) {
            billing += autoJ1ByYmUnitCat.get(`${ym}__${unit}__${c}`) || 0;
          }
        }
      }

      const targetPct = target > 0 ? (collection / target) * 100 : 0;
      const billingPct = billing > 0 ? (collection / billing) * 100 : 0;
      return { unit, target, plan, billing, collection, targetPct, billingPct };
    });
  }, [summaryYear, catFilter, store, autoJ1ByYmUnitCat, availableUnits]);

  const unitYtdTotal = useMemo(() => {
    const t = unitYtdRows.reduce(
      (acc, r) => {
        acc.target += r.target;
        acc.plan += r.plan;
        acc.billing += r.billing;
        acc.collection += r.collection;
        return acc;
      },
      { target: 0, plan: 0, billing: 0, collection: 0 }
    );
    t.targetPct = t.target > 0 ? (t.collection / t.target) * 100 : 0;
    t.billingPct = t.billing > 0 ? (t.collection / t.billing) * 100 : 0;
    return t;
  }, [unitYtdRows]);

  const handleRefreshCloud = async () => {
    setRefreshing(true);
    try {
      await onRefreshAllMonths();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExport = () => {
    const unitLabel = unitMode === 'lakhs' ? 'Lakhs' : 'INR';
    const conv = (v) => (unitMode === 'lakhs' ? Number((v / 1e5).toFixed(2)) : v);
    const out = monthRows.map((r) => ({
      Period: r.label,
      Unit: unitFilter,
      Category: catFilter,
      [`Target (${unitLabel})`]: conv(r.target),
      [`Confirmed Plan (${unitLabel})`]: conv(r.plan),
      [`Billing (${unitLabel})`]: conv(r.billing),
      [`Collection (${unitLabel})`]: conv(r.collection),
      'Target v/s Coll. %': `${r.targetPct.toFixed(2)}%`,
      'Plan v/s Coll. %': `${r.planPct.toFixed(2)}%`,
      'Billing v/s Coll. %': `${r.billingPct.toFixed(2)}%`,
      'Billing Source': r.billingSource,
    }));
    exportRowsToExcel(out, `Monthly_Summary_${summaryYear}_${unitFilter}.xlsx`, 'Monthly Summary');
  };

  return (
    <>
      {/* Controls Bar */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">MONTH &amp; YEAR SUMMARY</span>
            <h2>
              Month-wise &amp; Financial Year Report ({fyLabel} •{' '}
              {unitFilter === 'ALL' ? 'All Units (HAR)' : unitFilter} • {catFilter})
            </h2>
          </div>

          <div className="panel-tools">
            <div className="period-picker-group">
              <CalendarRange size={15} style={{ color: 'var(--primary)' }} />
              <select
                className="filter-select"
                aria-label="Summary Financial Year"
                value={summaryYear}
                onChange={(e) => {
                  const val = e.target.value;
                  setSummaryYear(val);
                  if (val !== 'ALL') setSelectedYear(val);
                }}
              >
                <option value="ALL">All Financial Years</option>
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {formatFinancialYearLabel(y)} (Apr–Mar)
                  </option>
                ))}
              </select>

              <select
                className="filter-select"
                aria-label="Summary Unit"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
              >
                <option value="ALL">Unit: All (Total HAR)</option>
                {availableUnits.map((u) => (
                  <option key={u} value={u}>
                    Unit: {u}
                  </option>
                ))}
              </select>

              <select
                className="filter-select"
                aria-label="Summary Category"
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
              >
                <option value="ALL">Category: All</option>
                <option value="COMM">COMM</option>
                <option value="GOVT">GOVT</option>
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

            <button
              type="button"
              className="btn-export"
              onClick={handleRefreshCloud}
              disabled={refreshing}
            >
              <RefreshCw size={14} /> {refreshing ? 'Syncing...' : 'Sync All Months'}
            </button>

            <button type="button" className="btn-export" onClick={handleExport}>
              <Download size={14} /> Export Excel
            </button>
          </div>
        </div>

        <div className="dashboard-helper-note">
          <span>
            Click any <strong>Month</strong> row below to open its full unit-wise{' '}
            <strong>Target Vs Collection</strong> or <strong>Billing Vs Collection</strong> breakdown.
          </span>
        </div>

        {/* Table 1: Month-wise Target Vs Collection */}
        <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
          <div className="excel-table-block main-dash-block">
            <table className="main-dash-table">
              <colgroup>
                <col style={{ width: '16%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className="th-full">Month (Target Vs Coll.)</span>
                    <span className="th-short">Month</span>
                  </th>
                  <th className="num">Target</th>
                  <th className="num">
                    <span className="th-full">Confirmed Plan</span>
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
                {monthRows.map((r) => (
                  <tr
                    key={`tvc_${r.monthKey}`}
                    className="clickable-row"
                    onClick={() => onJumpToMonth(r.year, r.month, 'drilldown')}
                  >
                    <td className="link-cell">{r.label}</td>
                    <td className="num">{toDisplayAmount(r.target, unitMode)}</td>
                    <td className="num">{toDisplayAmount(r.plan, unitMode)}</td>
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
                  <td>Total ({fyLabel})</td>
                  <td className="num">{toDisplayAmount(totals.target, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.plan, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.collection, unitMode)}</td>
                  <td className="num">{totals.targetPct.toFixed(2)}%</td>
                  <td className="num">{totals.planPct.toFixed(2)}%</td>
                  <td className="num">{toDisplayAmount(totals.balance, unitMode)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* Table 2: Month-wise Billing Vs Collection */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">BILLING VS COLLECTION</span>
            <h2>
              Month-wise Billing Vs Collection ({fyLabel} •{' '}
              {unitFilter === 'ALL' ? 'All Units (HAR)' : unitFilter})
            </h2>
          </div>
        </div>

        <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
          <div className="excel-table-block main-dash-block">
            <table className="main-dash-table">
              <colgroup>
                <col style={{ width: '18%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className="th-full">Month (Click for Unit View)</span>
                    <span className="th-short">Month</span>
                  </th>
                  <th className="num">Billing</th>
                  <th className="num col-yellow-head">
                    <span className="th-full">Collection Till Today</span>
                    <span className="th-short">Coll.</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Billing v/s Coll. %</span>
                    <span className="th-short">Bill%</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Short / Excess</span>
                    <span className="th-short">Diff.</span>
                  </th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((r) => (
                  <tr
                    key={`bvc_${r.monthKey}`}
                    className="clickable-row"
                    onClick={() => onJumpToMonth(r.year, r.month, 'billing')}
                  >
                    <td className="link-cell">{r.label}</td>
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
                        color: r.billingDiff <= 0 ? 'var(--notdue)' : 'var(--overdue)',
                      }}
                    >
                      {toDisplayAmount(r.billingDiff, unitMode)}
                    </td>
                    <td style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                      {r.billingSource}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="har-total-row">
                  <td>Total ({fyLabel})</td>
                  <td className="num">{toDisplayAmount(totals.billing, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.collection, unitMode)}</td>
                  <td className="num">{totals.billingPct.toFixed(2)}%</td>
                  <td className="num">{toDisplayAmount(totals.billingDiff, unitMode)}</td>
                  <td>—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* Table 3: Unit-wise Yearly Summary */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">UNIT-WISE YEAR TOTAL</span>
            <h2>
              Unit-wise Financial Year Summary ({fyLabel} • {catFilter})
            </h2>
          </div>
        </div>

        <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
          <div className="excel-table-block main-dash-block">
            <table className="main-dash-table">
              <colgroup>
                <col style={{ width: '14%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '13%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>UNIT</th>
                  <th className="num">Target</th>
                  <th className="num">
                    <span className="th-full">Confirmed Plan</span>
                    <span className="th-short">Plan</span>
                  </th>
                  <th className="num">Billing</th>
                  <th className="num col-yellow-head">
                    <span className="th-full">Collection Till Today</span>
                    <span className="th-short">Coll.</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Target v/s Coll. %</span>
                    <span className="th-short">Tgt%</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Billing v/s Coll. %</span>
                    <span className="th-short">Bill%</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {unitYtdRows.map((u) => (
                  <tr
                    key={`ytd_${u.unit}`}
                    className="clickable-row"
                    onClick={() => setUnitFilter(u.unit)}
                    title={`Click to filter Month-wise tables to ${u.unit}`}
                  >
                    <td className="link-cell">{u.unit}</td>
                    <td className="num">{toDisplayAmount(u.target, unitMode)}</td>
                    <td className="num">{toDisplayAmount(u.plan, unitMode)}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {toDisplayAmount(u.billing, unitMode)}
                    </td>
                    <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                      {toDisplayAmount(u.collection, unitMode)}
                    </td>
                    <td className="num">{u.targetPct.toFixed(2)}%</td>
                    <td className="num">{u.billingPct.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="har-total-row">
                  <td>Total HAR</td>
                  <td className="num">{toDisplayAmount(unitYtdTotal.target, unitMode)}</td>
                  <td className="num">{toDisplayAmount(unitYtdTotal.plan, unitMode)}</td>
                  <td className="num">{toDisplayAmount(unitYtdTotal.billing, unitMode)}</td>
                  <td className="num">{toDisplayAmount(unitYtdTotal.collection, unitMode)}</td>
                  <td className="num">{unitYtdTotal.targetPct.toFixed(2)}%</td>
                  <td className="num">{unitYtdTotal.billingPct.toFixed(2)}%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
