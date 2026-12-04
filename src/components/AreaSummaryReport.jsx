import React, { useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Download, MapPin } from 'lucide-react';
import {
  MONTHS,
  STANDARD_UNIT_ORDER,
  YEARS,
  formatMonthFullYear,
  getCategoryFromType,
  toDisplayAmount,
} from '../utils/planningStorage';
import { exportRowsToExcel, formatINR } from '../utils/outstandingEngine';

export default function AreaSummaryReport({
  classifiedRows,
  store,
  selectedYear,
  setSelectedYear,
  selectedMonth,
  setSelectedMonth,
  monthBucket,
  unitMode,
  setUnitMode,
  onDrillBusinessArea,
  onBackToDashboard,
}) {
  const [catFilter, setCatFilter] = useState('ALL'); // 'ALL' | 'COMM' | 'GOVT'
  const [selectedAreaFilter, setSelectedAreaFilter] = useState('ALL');
  const [areaSearch, setAreaSearch] = useState('');

  const { byUnit, partyPlans, billingByPlanKey } = monthBucket;
  const selectedYm = `${selectedYear}-${selectedMonth}`;
  const monthFullYr = formatMonthFullYear(selectedYear, selectedMonth);

  const orderedUnits = useMemo(() => {
    const found = new Set(classifiedRows.map((r) => r.busiArea).filter(Boolean));
    const list = STANDARD_UNIT_ORDER.filter((u) => found.has(u) || byUnit[u]);
    for (const u of found) {
      if (!list.includes(u) && u !== 'N/A') list.push(u);
    }
    return list;
  }, [classifiedRows, byUnit]);

  const baSummary = useMemo(() => {
    const osByUnit = new Map();
    const autoBillByUnit = new Map();

    for (const r of classifiedRows) {
      const cat = getCategoryFromType(r.typeKey);
      if (catFilter !== 'ALL' && cat !== catFilter) continue;
      const ba = r.busiArea || 'N/A';

      if (!osByUnit.has(ba)) {
        osByUnit.set(ba, {
          overdue: 0,
          due: 0,
          notDue: 0,
          total: 0,
          count: 0,
          parties: new Set(),
        });
      }
      const g = osByUnit.get(ba);
      if (r._status === 'overdue') g.overdue += r.amount;
      else if (r._status === 'due') g.due += r.amount;
      else g.notDue += r.amount;
      g.total += r.amount;
      g.count += 1;
      g.parties.add(r.customer);

      if (r.docType === 'J1' && r.docDate && r.docDate.startsWith(selectedYm)) {
        autoBillByUnit.set(ba, (autoBillByUnit.get(ba) || 0) + r.amount);
      }
    }

    const planByUnit = new Map();
    const collByUnit = new Map();
    for (const [pk, val] of Object.entries(partyPlans || {})) {
      const parts = pk.split('__');
      if (parts.length < 2) continue;
      const [ba, cat] = parts;
      if (catFilter !== 'ALL' && cat !== catFilter) continue;
      planByUnit.set(ba, (planByUnit.get(ba) || 0) + (Number(val?.projected) || 0));
      collByUnit.set(ba, (collByUnit.get(ba) || 0) + (Number(val?.actual) || 0));
    }

    const hasUploadedBilling =
      billingByPlanKey && Object.keys(billingByPlanKey).length > 0;
    const uploadedBillByUnit = new Map();
    if (hasUploadedBilling) {
      for (const [pk, amt] of Object.entries(billingByPlanKey)) {
        const parts = pk.split('__');
        if (parts.length < 2) continue;
        const [ba, cat] = parts;
        if (catFilter !== 'ALL' && cat !== catFilter) continue;
        uploadedBillByUnit.set(ba, (uploadedBillByUnit.get(ba) || 0) + (Number(amt) || 0));
      }
    }

    const rows = orderedUnits.map((unit) => {
      const os = osByUnit.get(unit) || {
        overdue: 0,
        due: 0,
        notDue: 0,
        total: 0,
        count: 0,
        parties: new Set(),
      };
      const tUnit = byUnit?.[unit] || {};
      const cT = Number(tUnit.commTarget) || 0;
      const gT = Number(tUnit.govtTarget) || 0;
      const target =
        catFilter === 'COMM'
          ? cT
          : catFilter === 'GOVT'
          ? gT
          : cT + gT > 0
          ? cT + gT
          : Number(tUnit.slab1) || 0;
      const plan = planByUnit.get(unit) || 0;
      const collection = collByUnit.get(unit) || 0;
      const billing = hasUploadedBilling
        ? uploadedBillByUnit.get(unit) || 0
        : autoBillByUnit.get(unit) || 0;
      const targetPct = target > 0 ? (collection / target) * 100 : 0;

      return {
        unit,
        overdue: os.overdue,
        due: os.due,
        notDue: os.notDue,
        total: os.total,
        target,
        plan,
        billing,
        collection,
        targetPct,
        partyCount: os.parties.size,
        count: os.count,
      };
    });

    const totals = rows.reduce(
      (acc, r) => {
        acc.overdue += r.overdue;
        acc.due += r.due;
        acc.notDue += r.notDue;
        acc.total += r.total;
        acc.target += r.target;
        acc.plan += r.plan;
        acc.billing += r.billing;
        acc.collection += r.collection;
        acc.partyCount += r.partyCount;
        acc.count += r.count;
        return acc;
      },
      {
        overdue: 0,
        due: 0,
        notDue: 0,
        total: 0,
        target: 0,
        plan: 0,
        billing: 0,
        collection: 0,
        partyCount: 0,
        count: 0,
      }
    );
    totals.targetPct = totals.target > 0 ? (totals.collection / totals.target) * 100 : 0;

    return { rows, totals };
  }, [classifiedRows, catFilter, orderedUnits, byUnit, partyPlans, billingByPlanKey, selectedYm]);

  // Sub-area / Sales Office breakdown
  const salesOfficeRows = useMemo(() => {
    const map = new Map();
    const q = areaSearch.trim().toLowerCase();

    for (const r of classifiedRows) {
      const cat = getCategoryFromType(r.typeKey);
      if (catFilter !== 'ALL' && cat !== catFilter) continue;
      if (selectedAreaFilter !== 'ALL' && r.busiArea !== selectedAreaFilter) continue;

      const ba = r.busiArea || 'N/A';
      const so = r.salesOff || 'N/A';
      const key = `${ba}__${so}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          busiArea: ba,
          salesOff: so,
          cities: new Set(),
          overdue: 0,
          due: 0,
          notDue: 0,
          total: 0,
          count: 0,
          parties: new Set(),
        });
      }
      const g = map.get(key);
      if (r._status === 'overdue') g.overdue += r.amount;
      else if (r._status === 'due') g.due += r.amount;
      else g.notDue += r.amount;
      g.total += r.amount;
      g.count += 1;
      g.parties.add(r.customer);
      if (r.city) g.cities.add(r.city);
    }

    let list = Array.from(map.values()).map((g) => ({
      ...g,
      partyCount: g.parties.size,
      cityLabel: Array.from(g.cities).slice(0, 3).join(', ') || '—',
    }));

    if (q) {
      list = list.filter(
        (x) =>
          x.busiArea.toLowerCase().includes(q) ||
          x.salesOff.toLowerCase().includes(q) ||
          x.cityLabel.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => b.total - a.total);
    return list;
  }, [classifiedRows, catFilter, selectedAreaFilter, areaSearch]);

  const soTotals = useMemo(
    () =>
      salesOfficeRows.reduce(
        (acc, r) => {
          acc.overdue += r.overdue;
          acc.due += r.due;
          acc.notDue += r.notDue;
          acc.total += r.total;
          acc.partyCount += r.partyCount;
          acc.count += r.count;
          return acc;
        },
        { overdue: 0, due: 0, notDue: 0, total: 0, partyCount: 0, count: 0 }
      ),
    [salesOfficeRows]
  );

  const handleExport = () => {
    const conv = (v) => (unitMode === 'lakhs' ? Number((v / 1e5).toFixed(2)) : v);
    const unitLbl = unitMode === 'lakhs' ? 'Lakhs' : 'INR';
    const out = baSummary.rows.map((r) => ({
      Period: monthFullYr,
      Category: catFilter,
      'Business Area': r.unit,
      [`Overdue (${unitLbl})`]: conv(r.overdue),
      [`Due (${unitLbl})`]: conv(r.due),
      [`Not Due (${unitLbl})`]: conv(r.notDue),
      [`Total Outstanding (${unitLbl})`]: conv(r.total),
      [`Target (${unitLbl})`]: conv(r.target),
      [`Confirmed Plan (${unitLbl})`]: conv(r.plan),
      [`Billing (${unitLbl})`]: conv(r.billing),
      [`Collection (${unitLbl})`]: conv(r.collection),
      'Target %': `${r.targetPct.toFixed(2)}%`,
      Parties: r.partyCount,
      Bills: r.count,
    }));
    exportRowsToExcel(out, `Area_Wise_Summary_${selectedYear}_${selectedMonth}.xlsx`, 'Area Summary');
  };

  return (
    <>
      <div className="context-bar">
        <div className="breadcrumbs">
          <button type="button" className="btn-export" onClick={onBackToDashboard}>
            <ArrowLeft size={14} /> Back to Dashboard
          </button>
          <span className="crumb-btn current">
            <MapPin size={14} /> Summary of Area-wise ({monthFullYr})
          </span>
        </div>

        <div className="global-filters">
          <div className="period-picker-group">
            <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
            <select
              className="filter-select"
              aria-label="Area Summary Month"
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
              aria-label="Area Summary Year"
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

          <select
            className="filter-select"
            aria-label="Area Summary Category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="ALL">Category: All</option>
            <option value="COMM">COMM Only</option>
            <option value="GOVT">GOVT Only</option>
          </select>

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
        </div>
      </div>

      {/* Panel 1: Business Area-wise Ageing & Recovery Summary */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">AREA-WISE SUMMARY</span>
            <h2>
              Business Area-wise Outstanding &amp; Recovery Summary — {monthFullYr} ({catFilter})
            </h2>
          </div>
          <div className="panel-tools">
            <button type="button" className="btn-export" onClick={handleExport}>
              <Download size={14} /> Export Area Summary
            </button>
          </div>
        </div>

        <div className="table-wrap main-dash-wrap" style={{ maxHeight: 'none' }}>
          <div className="excel-table-block main-dash-block">
            <table className="main-dash-table">
              <thead>
                <tr>
                  <th>
                    <span className="th-full">Business Area</span>
                    <span className="th-short">Area</span>
                  </th>
                  <th className="num">Overdue</th>
                  <th className="num">Due</th>
                  <th className="num">Not Due</th>
                  <th className="num">
                    <span className="th-full">Total OutStd.</span>
                    <span className="th-short">OS</span>
                  </th>
                  <th className="num">Target</th>
                  <th className="num">
                    <span className="th-full">Confirmed Plan</span>
                    <span className="th-short">Plan</span>
                  </th>
                  <th className="num">Billing</th>
                  <th className="num col-yellow-head">
                    <span className="th-full">Collection</span>
                    <span className="th-short">Coll.</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Target %</span>
                    <span className="th-short">Tgt%</span>
                  </th>
                  <th className="num">
                    <span className="th-full">Parties</span>
                    <span className="th-short">Pty</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {baSummary.rows.map((r) => (
                  <tr
                    key={`ba_sum_${r.unit}`}
                    className="clickable-row"
                    onClick={() =>
                      onDrillBusinessArea(r.unit, catFilter === 'ALL' ? 'ALL' : catFilter)
                    }
                    title={`Click to open Recovery Executives under ${r.unit}`}
                  >
                    <td className="link-cell">{r.unit}</td>
                    <td className="num" style={{ color: 'var(--overdue)', fontWeight: 700 }}>
                      {toDisplayAmount(r.overdue, unitMode)}
                    </td>
                    <td className="num" style={{ color: 'var(--due)' }}>
                      {toDisplayAmount(r.due, unitMode)}
                    </td>
                    <td className="num" style={{ color: 'var(--notdue)' }}>
                      {toDisplayAmount(r.notDue, unitMode)}
                    </td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {toDisplayAmount(r.total, unitMode)}
                    </td>
                    <td className="num">{toDisplayAmount(r.target, unitMode)}</td>
                    <td className="num">{toDisplayAmount(r.plan, unitMode)}</td>
                    <td className="num">{toDisplayAmount(r.billing, unitMode)}</td>
                    <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                      {toDisplayAmount(r.collection, unitMode)}
                    </td>
                    <td className="num">{r.targetPct.toFixed(1)}%</td>
                    <td className="num">{r.partyCount}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="har-total-row">
                  <td>Total HAR</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.overdue, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.due, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.notDue, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.total, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.target, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.plan, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.billing, unitMode)}</td>
                  <td className="num">{toDisplayAmount(baSummary.totals.collection, unitMode)}</td>
                  <td className="num">{baSummary.totals.targetPct.toFixed(1)}%</td>
                  <td className="num">{baSummary.totals.partyCount}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* Panel 2: Sales Office / Sub-Area Breakdown */}
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <span className="step-tag">SALES OFFICE / SUB-AREA</span>
            <h2>
              Sales Office &amp; City Area-wise Outstanding ({salesOfficeRows.length} areas)
            </h2>
          </div>

          <div className="panel-tools">
            <select
              className="filter-select"
              aria-label="Filter by Business Area"
              value={selectedAreaFilter}
              onChange={(e) => setSelectedAreaFilter(e.target.value)}
            >
              <option value="ALL">All Business Areas</option>
              {orderedUnits.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="search-input"
              placeholder="Search Sales Office or city..."
              value={areaSearch}
              onChange={(e) => setAreaSearch(e.target.value)}
            />
            <button
              type="button"
              className="btn-export"
              onClick={() =>
                exportRowsToExcel(
                  salesOfficeRows.map((r) => ({
                    'Business Area': r.busiArea,
                    'Sales Office': r.salesOff,
                    Cities: r.cityLabel,
                    Overdue: r.overdue,
                    Due: r.due,
                    'Not Due': r.notDue,
                    'Total Outstanding': r.total,
                    Parties: r.partyCount,
                    Bills: r.count,
                  })),
                  `Sales_Office_Area_Wise_${selectedAreaFilter}.xlsx`,
                  'Sales Office Areas'
                )
              }
            >
              <Download size={14} /> Export Areas
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Business Area</th>
                <th>Sales Office</th>
                <th>Cities</th>
                <th className="num">Overdue</th>
                <th className="num">Due</th>
                <th className="num">Not Due</th>
                <th className="num">Total OS</th>
                <th className="num">Share %</th>
                <th className="num">Parties</th>
                <th className="num">Bills</th>
              </tr>
            </thead>
            <tbody>
              {salesOfficeRows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <span className="unit-pill">{r.busiArea}</span>
                  </td>
                  <td style={{ fontWeight: 700 }}>{r.salesOff}</td>
                  <td style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{r.cityLabel}</td>
                  <td className="num" style={{ color: 'var(--overdue)', fontWeight: 700 }}>
                    {toDisplayAmount(r.overdue, unitMode)}
                  </td>
                  <td className="num" style={{ color: 'var(--due)' }}>
                    {toDisplayAmount(r.due, unitMode)}
                  </td>
                  <td className="num" style={{ color: 'var(--notdue)' }}>
                    {toDisplayAmount(r.notDue, unitMode)}
                  </td>
                  <td className="num" style={{ fontWeight: 700 }}>
                    {toDisplayAmount(r.total, unitMode)}
                  </td>
                  <td className="num">
                    {soTotals.total ? ((r.total / soTotals.total) * 100).toFixed(1) : '0.0'}%
                  </td>
                  <td className="num">{r.partyCount}</td>
                  <td className="num">{r.count}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Total ({salesOfficeRows.length} Sales Offices)</td>
                <td className="num">{toDisplayAmount(soTotals.overdue, unitMode)}</td>
                <td className="num">{toDisplayAmount(soTotals.due, unitMode)}</td>
                <td className="num">{toDisplayAmount(soTotals.notDue, unitMode)}</td>
                <td className="num">{toDisplayAmount(soTotals.total, unitMode)}</td>
                <td className="num">100.0%</td>
                <td className="num">{soTotals.partyCount}</td>
                <td className="num">{soTotals.count}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
