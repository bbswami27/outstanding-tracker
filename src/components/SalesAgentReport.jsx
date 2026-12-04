import React, { useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronRight, Download, Receipt, Users } from 'lucide-react';
import {
  MONTHS,
  STANDARD_UNIT_ORDER,
  YEARS,
  formatMonthFullYear,
  getCategoryFromType,
  getPartyPlanKey,
  toDisplayAmount,
} from '../utils/planningStorage';
import { exportRowsToExcel, formatDisplayDate, formatINR } from '../utils/outstandingEngine';

export default function SalesAgentReport({
  classifiedRows,
  selectedYear,
  setSelectedYear,
  selectedMonth,
  setSelectedMonth,
  monthBucket,
  unitMode,
  setUnitMode,
  canEditTargets = false,
  onOpenBillingUpload,
  onBackToDashboard,
}) {
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [selectedParty, setSelectedParty] = useState(null);

  const { partyPlans, billingByPlanKey, billingSalesMetaByPlanKey, lastBillingUpload } =
    monthBucket;
  const selectedYm = `${selectedYear}-${selectedMonth}`;
  const monthFullYr = formatMonthFullYear(selectedYear, selectedMonth);

  const availableUnits = useMemo(() => {
    const found = new Set(classifiedRows.map((r) => r.busiArea).filter(Boolean));
    const list = STANDARD_UNIT_ORDER.filter((u) => found.has(u));
    for (const u of found) {
      if (!list.includes(u) && u !== 'N/A') list.push(u);
    }
    return list;
  }, [classifiedRows]);

  const hasUploadedBilling =
    Boolean(billingByPlanKey && Object.keys(billingByPlanKey).length > 0) ||
    Boolean(billingSalesMetaByPlanKey && Object.keys(billingSalesMetaByPlanKey).length > 0);

  // Build Outstanding lookup per planKey (`busiArea__cat__customer`)
  const osByPlanKey = useMemo(() => {
    const map = new Map();
    for (const r of classifiedRows) {
      const cat = getCategoryFromType(r.typeKey);
      if (catFilter !== 'ALL' && cat !== catFilter) continue;
      if (unitFilter !== 'ALL' && r.busiArea !== unitFilter) continue;

      const pk = getPartyPlanKey(r.busiArea, cat, r.customer);
      if (!map.has(pk)) {
        map.set(pk, {
          planKey: pk,
          customer: r.customer,
          partyName: r.partyName,
          busiArea: r.busiArea,
          category: cat,
          city: r.city,
          recoveryExec: r._effectiveAgent || r.agentName || 'Unassigned / Receipt',
          overdue: 0,
          due: 0,
          notDue: 0,
          total: 0,
          count: 0,
          rawAgentsAmt: new Map(),
          j1MonthAmt: 0,
          j1MonthByAgent: new Map(),
          j1AgentCodes: new Map(),
          bills: [],
        });
      }
      const p = map.get(pk);
      if (r._status === 'overdue') p.overdue += r.amount;
      else if (r._status === 'due') p.due += r.amount;
      else p.notDue += r.amount;
      p.total += r.amount;
      p.count += 1;
      p.bills.push(r);

      const ag = r.rawAgentName || r.agentName || 'Unassigned / Direct';
      p.rawAgentsAmt.set(ag, (p.rawAgentsAmt.get(ag) || 0) + r.amount);
      if (r.rawAgentCode && !p.j1AgentCodes.has(ag)) {
        p.j1AgentCodes.set(ag, r.rawAgentCode);
      }

      if (r.docType === 'J1' && r.docDate && r.docDate.startsWith(selectedYm)) {
        p.j1MonthAmt += r.amount;
        p.j1MonthByAgent.set(ag, (p.j1MonthByAgent.get(ag) || 0) + r.amount);
      }
    }
    return map;
  }, [classifiedRows, catFilter, unitFilter, selectedYm]);

  // Build Sales Agent-wise Billing + Outstanding records
  const agentData = useMemo(() => {
    const agentsMap = new Map(); // agentName -> summary + parties[]

    const ensureAgent = (agentName, code = '') => {
      const name = String(agentName || 'Unassigned / Direct').trim() || 'Unassigned / Direct';
      if (!agentsMap.has(name)) {
        agentsMap.set(name, {
          key: name,
          label: name,
          salesAgentCode: code,
          billing: 0,
          collection: 0,
          overdue: 0,
          due: 0,
          notDue: 0,
          totalOs: 0,
          count: 0,
          parties: [],
        });
      }
      const entry = agentsMap.get(name);
      if (!entry.salesAgentCode && code) entry.salesAgentCode = code;
      return entry;
    };

    const allPlanKeys = new Set([
      ...osByPlanKey.keys(),
      ...(hasUploadedBilling ? Object.keys(billingByPlanKey || {}) : []),
    ]);

    for (const pk of allPlanKeys) {
      const parts = pk.split('__');
      const pkBa = parts[0] || 'N/A';
      const pkCat = parts[1] || 'COMM';
      const pkCust = parts.slice(2).join('__') || pk;

      if (catFilter !== 'ALL' && pkCat !== catFilter) continue;
      if (unitFilter !== 'ALL' && pkBa !== unitFilter) continue;

      const osInfo = osByPlanKey.get(pk);
      const planInfo = partyPlans?.[pk] || { projected: 0, actual: 0 };
      const actualColl = Number(planInfo.actual) || 0;

      // Determine Sales Agent shares for Billing
      let agentShares = []; // [{ name, code, billing }]
      if (hasUploadedBilling) {
        const sm = billingSalesMetaByPlanKey?.[pk];
        const totalUploadedBill = Number(billingByPlanKey?.[pk]) || 0;
        if (sm?.billingAgents && Object.keys(sm.billingAgents).length > 0) {
          for (const [agName, amt] of Object.entries(sm.billingAgents)) {
            agentShares.push({
              name: agName,
              code: sm.salesAgentCode || '',
              billing: Number(amt) || 0,
            });
          }
        } else if (sm?.salesAgent || totalUploadedBill !== 0) {
          const fallbackName =
            sm?.salesAgent ||
            (osInfo?.j1MonthByAgent.size > 0
              ? Array.from(osInfo.j1MonthByAgent.entries()).sort((a, b) => b[1] - a[1])[0][0]
              : osInfo?.recoveryExec || 'Unassigned / Direct');
          agentShares.push({
            name: fallbackName,
            code: sm?.salesAgentCode || '',
            billing: totalUploadedBill,
          });
        } else if (osInfo) {
          // Party has Outstanding only (no billing in this month's Billing Excel)
          const fallbackName =
            osInfo.rawAgentsAmt.size > 0
              ? Array.from(osInfo.rawAgentsAmt.entries()).sort((a, b) => b[1] - a[1])[0][0]
              : osInfo.recoveryExec;
          agentShares.push({
            name: fallbackName,
            code: osInfo.j1AgentCodes.get(fallbackName) || '',
            billing: 0,
          });
        }
      } else if (osInfo) {
        // Fallback: J1 Bills in Outstanding dataset
        if (osInfo.j1MonthByAgent.size > 0) {
          for (const [agName, amt] of osInfo.j1MonthByAgent.entries()) {
            agentShares.push({
              name: agName,
              code: osInfo.j1AgentCodes.get(agName) || '',
              billing: amt,
            });
          }
        } else {
          const fallbackName =
            osInfo.rawAgentsAmt.size > 0
              ? Array.from(osInfo.rawAgentsAmt.entries()).sort((a, b) => b[1] - a[1])[0][0]
              : osInfo.recoveryExec;
          agentShares.push({
            name: fallbackName,
            code: osInfo.j1AgentCodes.get(fallbackName) || '',
            billing: 0,
          });
        }
      }

      if (agentShares.length === 0) continue;

      const totalShareBilling = agentShares.reduce((s, x) => s + Math.abs(x.billing), 0);
      for (const sh of agentShares) {
        const weight =
          agentShares.length === 1
            ? 1
            : totalShareBilling > 0
            ? Math.abs(sh.billing) / totalShareBilling
            : 1 / agentShares.length;

        const agEntry = ensureAgent(sh.name, sh.code);
        const oOverdue = (osInfo?.overdue || 0) * weight;
        const oDue = (osInfo?.due || 0) * weight;
        const oNotDue = (osInfo?.notDue || 0) * weight;
        const oTotal = (osInfo?.total || 0) * weight;
        const oColl = actualColl * weight;
        const billCount = Math.round((osInfo?.count || 0) * weight);

        agEntry.billing += sh.billing;
        agEntry.collection += oColl;
        agEntry.overdue += oOverdue;
        agEntry.due += oDue;
        agEntry.notDue += oNotDue;
        agEntry.totalOs += oTotal;
        agEntry.count += billCount;

        agEntry.parties.push({
          planKey: pk,
          customer: osInfo?.customer || pkCust,
          partyName: osInfo?.partyName || `Customer ${pkCust}`,
          busiArea: osInfo?.busiArea || pkBa,
          category: osInfo?.category || pkCat,
          recoveryExec: osInfo?.recoveryExec || 'Unassigned',
          billing: sh.billing,
          collection: oColl,
          overdue: oOverdue,
          due: oDue,
          notDue: oNotDue,
          totalOs: oTotal,
          count: osInfo?.count || 0,
          bills: osInfo?.bills || [],
        });
      }
    }

    const q = search.trim().toLowerCase();
    let list = Array.from(agentsMap.values()).map((a) => ({
      ...a,
      partyCount: a.parties.length,
      billingPct: a.billing > 0 ? (a.collection / a.billing) * 100 : 0,
    }));

    if (q) {
      list = list.filter(
        (x) =>
          x.label.toLowerCase().includes(q) ||
          (x.salesAgentCode || '').toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => b.billing - a.billing || b.totalOs - a.totalOs);
    return list;
  }, [
    osByPlanKey,
    hasUploadedBilling,
    billingByPlanKey,
    billingSalesMetaByPlanKey,
    partyPlans,
    catFilter,
    unitFilter,
    search,
  ]);

  const totals = useMemo(() => {
    const t = agentData.reduce(
      (acc, r) => {
        acc.billing += r.billing;
        acc.collection += r.collection;
        acc.overdue += r.overdue;
        acc.due += r.due;
        acc.notDue += r.notDue;
        acc.totalOs += r.totalOs;
        acc.partyCount += r.partyCount;
        acc.count += r.count;
        return acc;
      },
      {
        billing: 0,
        collection: 0,
        overdue: 0,
        due: 0,
        notDue: 0,
        totalOs: 0,
        partyCount: 0,
        count: 0,
      }
    );
    t.billingPct = t.billing > 0 ? (t.collection / t.billing) * 100 : 0;
    return t;
  }, [agentData]);

  const activeAgentObj = useMemo(
    () => (selectedAgent ? agentData.find((a) => a.key === selectedAgent) || null : null),
    [agentData, selectedAgent]
  );

  const handleExport = () => {
    const conv = (v) => (unitMode === 'lakhs' ? Number((v / 1e5).toFixed(2)) : v);
    const unitLbl = unitMode === 'lakhs' ? 'Lakhs' : 'INR';
    const out = agentData.map((r) => ({
      Period: monthFullYr,
      'Sales Agent': r.label,
      'Sales Agent Code': r.salesAgentCode,
      [`Billing (${unitLbl})`]: conv(r.billing),
      [`Collection (${unitLbl})`]: conv(r.collection),
      'Billing v/s Coll. %': `${r.billingPct.toFixed(2)}%`,
      [`Overdue OS (${unitLbl})`]: conv(r.overdue),
      [`Due OS (${unitLbl})`]: conv(r.due),
      [`Not Due OS (${unitLbl})`]: conv(r.notDue),
      [`Total Outstanding (${unitLbl})`]: conv(r.totalOs),
      Parties: r.partyCount,
      Bills: r.count,
    }));
    exportRowsToExcel(
      out,
      `Sales_Agent_Billing_Outstanding_${selectedYear}_${selectedMonth}.xlsx`,
      'Sales Agent Report'
    );
  };

  return (
    <>
      <div className="context-bar">
        <div className="breadcrumbs">
          <button type="button" className="btn-export" onClick={onBackToDashboard}>
            <ArrowLeft size={14} /> Back to Dashboard
          </button>
          <button
            type="button"
            className={`crumb-btn ${!activeAgentObj ? 'current' : ''}`}
            onClick={() => {
              setSelectedAgent(null);
              setSelectedParty(null);
            }}
          >
            <Users size={14} /> All Sales Agents ({agentData.length})
          </button>
          {activeAgentObj && (
            <>
              <ChevronRight size={14} className="crumb-sep" />
              <button
                type="button"
                className={`crumb-btn ${!selectedParty ? 'current' : ''}`}
                onClick={() => setSelectedParty(null)}
              >
                Sales Agent: {activeAgentObj.label}
              </button>
            </>
          )}
          {selectedParty && (
            <>
              <ChevronRight size={14} className="crumb-sep" />
              <span className="crumb-btn current">{selectedParty.partyName}</span>
            </>
          )}
        </div>

        <div className="global-filters">
          <div className="period-picker-group">
            <CalendarDays size={15} style={{ color: 'var(--primary)' }} />
            <select
              className="filter-select"
              aria-label="Sales Agent Month"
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
              aria-label="Sales Agent Year"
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
            aria-label="Sales Agent Unit"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
          >
            <option value="ALL">All Units</option>
            {availableUnits.map((u) => (
              <option key={u} value={u}>
                Unit: {u}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            aria-label="Sales Agent Category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="ALL">Category: All</option>
            <option value="COMM">COMM</option>
            <option value="GOVT">GOVT</option>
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

      {/* Level 1: Sales Agent-wise Billing & Outstanding */}
      {!activeAgentObj && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <span className="step-tag">SALES AGENT REPORT</span>
              <h2>Sales Agent-wise Billing &amp; Outstanding — {monthFullYr}</h2>
            </div>

            <div className="panel-tools">
              <input
                type="text"
                className="search-input"
                placeholder="Search Sales Agent or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {canEditTargets && (
                <button type="button" className="btn-billing" onClick={onOpenBillingUpload}>
                  <Receipt size={14} /> Upload Billing Excel
                </button>
              )}
              <button type="button" className="btn-export" onClick={handleExport}>
                <Download size={14} /> Export Excel
              </button>
            </div>
          </div>

          <div className="dashboard-helper-note">
            <span>
              <strong>Sales Agent Billing Source ({monthFullYr}):</strong>{' '}
              {hasUploadedBilling && lastBillingUpload ? (
                <>
                  Uploaded Billing Excel (<strong>{lastBillingUpload.fileName}</strong>,{' '}
                  {lastBillingUpload.date}) — Billing uses <strong>Sales Agent</strong>, while
                  Outstanding links party dues alongside their <strong>Recovery Executive</strong>.
                </>
              ) : (
                <>
                  Auto-computed from <code>J1</code> invoices dated in{' '}
                  <strong>{monthFullYr}</strong>. Upload a <strong>Billing Excel</strong> (with{' '}
                  <code>Sales Agent</code> column) anytime to attribute Billing separately from
                  Recovery Executives.
                </>
              )}
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sales Agent (Billing Data)</th>
                  <th>Sales Agent Code</th>
                  <th className="num">Billing ({monthFullYr})</th>
                  <th className="num col-yellow-head">Collection</th>
                  <th className="num">Billing v/s Coll. %</th>
                  <th className="num">Overdue OS</th>
                  <th className="num">Due OS</th>
                  <th className="num">Not Due OS</th>
                  <th className="num">Total OS</th>
                  <th className="num">Parties</th>
                  <th className="num">Bills</th>
                </tr>
              </thead>
              <tbody>
                {agentData.map((row) => (
                  <tr
                    key={row.key}
                    className="clickable-row"
                    onClick={() => {
                      setSelectedAgent(row.key);
                      setSelectedParty(null);
                    }}
                  >
                    <td className="link-cell">{row.label}</td>
                    <td>{row.salesAgentCode || '—'}</td>
                    <td className="num" style={{ fontWeight: 700, color: '#2563eb' }}>
                      {toDisplayAmount(row.billing, unitMode)}
                    </td>
                    <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                      {toDisplayAmount(row.collection, unitMode)}
                    </td>
                    <td className="num">{row.billingPct.toFixed(1)}%</td>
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
                      {toDisplayAmount(row.totalOs, unitMode)}
                    </td>
                    <td className="num">{row.partyCount}</td>
                    <td className="num">{row.count}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Grand Total ({agentData.length} Sales Agents)</td>
                  <td className="num">{toDisplayAmount(totals.billing, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.collection, unitMode)}</td>
                  <td className="num">{totals.billingPct.toFixed(1)}%</td>
                  <td className="num">{toDisplayAmount(totals.overdue, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.due, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.notDue, unitMode)}</td>
                  <td className="num">{toDisplayAmount(totals.totalOs, unitMode)}</td>
                  <td className="num">{totals.partyCount}</td>
                  <td className="num">{totals.count}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* Level 2: Parties under selected Sales Agent */}
      {activeAgentObj && !selectedParty && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <button
                type="button"
                className="btn-export"
                onClick={() => setSelectedAgent(null)}
              >
                <ArrowLeft size={14} /> Back
              </button>
              <h2>
                Sales Agent: {activeAgentObj.label} — Party-wise Billing &amp; Outstanding (
                {activeAgentObj.parties.length})
              </h2>
            </div>
            <button
              type="button"
              className="btn-export"
              onClick={() =>
                exportRowsToExcel(
                  activeAgentObj.parties.map((p) => ({
                    Period: monthFullYr,
                    'Sales Agent': activeAgentObj.label,
                    'Recovery Executive': p.recoveryExec,
                    'Business Area': p.busiArea,
                    Category: p.category,
                    Customer: p.customer,
                    'Party Name': p.partyName,
                    Billing: p.billing,
                    Collection: p.collection,
                    Overdue: p.overdue,
                    Due: p.due,
                    'Not Due': p.notDue,
                    'Total OS': p.totalOs,
                    Bills: p.count,
                  })),
                  `SalesAgent_${activeAgentObj.label}_Parties.xlsx`,
                  'Sales Agent Parties'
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
                  <th>Party Name (Click for Bills)</th>
                  <th>BA</th>
                  <th>Cat</th>
                  <th>Recovery Executive</th>
                  <th className="num">Billing</th>
                  <th className="num col-yellow-head">Collection</th>
                  <th className="num">Overdue</th>
                  <th className="num">Due</th>
                  <th className="num">Not Due</th>
                  <th className="num">Total OS</th>
                  <th className="num">Bills</th>
                </tr>
              </thead>
              <tbody>
                {activeAgentObj.parties
                  .slice()
                  .sort((a, b) => b.billing - a.billing || b.totalOs - a.totalOs)
                  .map((p) => (
                    <tr
                      key={p.planKey}
                      className="clickable-row"
                      onClick={() => setSelectedParty(p)}
                    >
                      <td>{p.customer}</td>
                      <td className="link-cell">{p.partyName}</td>
                      <td>{p.busiArea}</td>
                      <td>
                        <span className={`cat-badge ${p.category === 'GOVT' ? 'govt' : 'comm'}`}>
                          {p.category}
                        </span>
                      </td>
                      <td>{p.recoveryExec}</td>
                      <td className="num" style={{ fontWeight: 700, color: '#2563eb' }}>
                        {toDisplayAmount(p.billing, unitMode)}
                      </td>
                      <td className="num col-yellow-cell" style={{ fontWeight: 700 }}>
                        {toDisplayAmount(p.collection, unitMode)}
                      </td>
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
                        {toDisplayAmount(p.totalOs, unitMode)}
                      </td>
                      <td className="num">{p.count}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Level 3: Bills for selected Party */}
      {activeAgentObj && selectedParty && (
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <button
                type="button"
                className="btn-export"
                onClick={() => setSelectedParty(null)}
              >
                <ArrowLeft size={14} /> Back to Parties
              </button>
              <h2>
                {selectedParty.partyName} — Bills (Sales Agent: {activeAgentObj.label} | Recovery
                Exec: {selectedParty.recoveryExec})
              </h2>
            </div>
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
                  <th>Narration</th>
                  <th className="num">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {selectedParty.bills.map((b) => (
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
                    <td>{b.text || '—'}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {formatINR(b.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
