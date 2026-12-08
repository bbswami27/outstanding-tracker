import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CalendarRange,
  Crown,
  Download,
  FileMinus2,
  FileSpreadsheet,
  HelpCircle,
  Layers,
  Lock,
  MapPin,
  PieChart,
  Receipt,
  ShieldCheck,
  Contact,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { formatMonthFullYear } from '../utils/planningStorage';
import {
  downloadBillingTemplate,
  downloadDailyCollectionTemplate,
  downloadOutstandingTemplate,
  downloadProvisionTemplate,
} from '../utils/excelTemplates';

export default function LeftMenuDrawer({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  isSuperAdmin,
  canEditTargets = false,
  roleLabel,
  selectedYear,
  selectedMonth,
  onOpenRoleModal,
  onOpenCustomerMaster,
  onOpenRecoveryRules,
  onInstallApp,
  onOpenOutstandingUpload,
  onOpenDailyCollectionUpload,
  onOpenBillingUpload,
  onOpenProvisionUpload,
  onClearMonthPlans,
  onClearMonthTargets,
  onRemoveFullData,
}) {
  const [confirmWipe, setConfirmWipe] = useState(false);

  if (!isOpen) return null;

  const periodText = formatMonthFullYear(selectedYear, selectedMonth);

  const navTo = (tab) => {
    onSelectTab(tab);
    onClose();
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="left-drawer"
        aria-label="Main Navigation Menu"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <strong>DBCL Haryana ABR</strong>
            <span>{roleLabel}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close Menu">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {canEditTargets && <button type="button" className={`drawer-item ${activeTab === 'staff_directory' ? 'drawer-item-active' : ''}`} onClick={()=>navTo('staff_directory')}><Contact size={17}/><div><strong>Haryana Staff Directory</strong><span>76 staff contacts, designation and email IDs</span></div></button>}
          {canEditTargets && <button className="drawer-item" onClick={onOpenCustomerMaster}><UserCheck size={17}/><div><strong>Customer &amp; Recovery Executive Master</strong><span>Manual editing and Excel mapping</span></div></button>}
          {canEditTargets && <button className="drawer-item" onClick={onOpenRecoveryRules}><UserCheck size={17}/><div><strong>Recovery Executive Mapping Rules</strong><span>Automatic assignment by customer and area</span></div></button>}
          {onInstallApp && <button type="button" className="drawer-item" onClick={() => { onClose(); onInstallApp(); }}><Download size={17}/><div><strong>Install App</strong><span>Install on supported browser</span></div></button>}
          {/* 1. Reports & Tabs */}
          <div className="drawer-section">
            <div className="drawer-section-title">REPORTS &amp; TABS</div><button type="button" className="drawer-item" onClick={()=>navTo("report_actions")}><FileSpreadsheet size={17}/><div><strong>Report Sharing History</strong><span>Local report action records</span></div></button><button type="button" className="drawer-item" onClick={()=>navTo("followup_dashboard")}><CalendarRange size={17}/><div><strong>Recovery Follow-up Dashboard</strong><span>Latest customer follow-ups and commitments</span></div></button><button type="button" className="drawer-item" onClick={()=>navTo("horizontal_ageing")}><Layers size={17}/><div><strong>Horizontal Outstanding Ageing</strong><span>Unit / Executive to document ageing</span></div></button>
<button type="button" className="drawer-item" onClick={()=>navTo("daily_visits")}><CalendarRange size={17}/><div><strong>Daily Visit Report</strong><span>Customer visits and reported collections</span></div></button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'drilldown' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('drilldown')}
            >
              <Layers size={17} style={{ color: '#2563eb' }} />
              <div>
                <strong>Target &amp; Collection (Dashboard)</strong>
                <span>Main dashboard: Unit Targets, Slabs &amp; Unit → Client → Document drilldown</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'area_summary' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('area_summary')}
            >
              <MapPin size={17} style={{ color: '#0d9488' }} />
              <div>
                <strong>Summary of Area-wise</strong>
                <span>Business Area &amp; Sales Office Ageing, Target &amp; Recovery</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'executives' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('executives')}
            >
              <UserCheck size={17} style={{ color: '#059669' }} />
              <div>
                <strong>Recovery Executive-wise Outstanding</strong>
                <span>Executive-wise Overdue / Due / Not Due OS &amp; party plans</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'sales_agents' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('sales_agents')}
            >
              <Briefcase size={17} style={{ color: '#4f46e5' }} />
              <div>
                <strong>Sales Agent-wise Billing &amp; Outstanding</strong>
                <span>Sales Agent Billing vs Collection &amp; linked party OS</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'billing' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('billing')}
            >
              <Receipt size={17} style={{ color: '#0284c7' }} />
              <div>
                <strong>Billing Vs Collection ({periodText})</strong>
                <span>Monthly unit-wise Billing vs Collection report</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'monthly_summary' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('monthly_summary')}
            >
              <CalendarRange size={17} style={{ color: '#7c3aed' }} />
              <div>
                <strong>Month-wise &amp; Year-wise Summary</strong>
                <span>All months Target vs Coll. &amp; Billing vs Coll.</span>
              </div>
            </button>

            <button
              type="button"
              className={`drawer-item ${activeTab === 'types' ? 'drawer-item-active' : ''}`}
              onClick={() => navTo('types')}
            >
              <PieChart size={17} style={{ color: '#d97706' }} />
              <div>
                <strong>Type-wise Summary</strong>
                <span>Non Acc, Bureau Chief, Direct, Govt, Cash</span>
              </div>
            </button>
          </div>

          {/* 2. Role & Super Admin */}
          <div className="drawer-section">
            <div className="drawer-section-title">USER ROLE &amp; RIGHTS</div>
            <button
              type="button"
              className="drawer-item"
              onClick={() => {
                onClose();
                onOpenRoleModal();
              }}
            >
              {isSuperAdmin ? (
                <Crown size={17} style={{ color: '#7c3aed' }} />
              ) : (
                <ShieldCheck size={17} style={{ color: '#2563eb' }} />
              )}
              <div>
                <strong>Switch Role / Super Admin</strong>
                <span>Grant or remove Plan, Passcodes &amp; Admin rights</span>
              </div>
            </button>
          </div>

          {/* 3. Admin & Super Admin Only — Data Uploaders */}
          {canEditTargets && (
            <div className="drawer-section">
              <div className="drawer-section-title">EXCEL UPLOADERS (ADMIN / SUPER ADMIN)</div>

              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenOutstandingUpload();
                }}
              >
                <Upload size={17} style={{ color: '#10b981' }} />
                <div>
                  <strong>1. Outstanding Detail</strong>
                  <span>Upload Outstanding .xls / .xlsx / .csv</span>
                </div>
              </button>

              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenDailyCollectionUpload();
                }}
              >
                <FileSpreadsheet size={17} style={{ color: '#ca8a04' }} />
                <div>
                  <strong>2. Daily Collection</strong>
                  <span>Update party-wise collection ({periodText})</span>
                </div>
              </button>

              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenBillingUpload();
                }}
              >
                <BarChart3 size={17} style={{ color: '#2563eb' }} />
                <div>
                  <strong>3. Billing Excel</strong>
                  <span>Update Monthly Billing ({periodText}) &amp; bills</span>
                </div>
              </button>

              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenProvisionUpload();
                }}
              >
                <FileMinus2 size={17} style={{ color: '#7c3aed' }} />
                <div>
                  <strong>4. Provision Ledger (Credit Adjustment)</strong>
                  <span>Deduct provision credits from Outstanding</span>
                </div>
              </button>
            </div>
          )}

          {/* 3B. Download Upload Templates & Formats */}
          <div className="drawer-section">
            <div className="drawer-section-title">DOWNLOAD UPLOAD TEMPLATES (.XLSX)</div>

            <button
              type="button"
              className="drawer-item"
              onClick={downloadOutstandingTemplate}
            >
              <Download size={16} style={{ color: '#10b981' }} />
              <div>
                <strong>Outstanding Template (.xlsx)</strong>
                <span>Uses Recovery Executive column + Format Guide</span>
              </div>
            </button>

            <button
              type="button"
              className="drawer-item"
              onClick={downloadDailyCollectionTemplate}
            >
              <Download size={16} style={{ color: '#ca8a04' }} />
              <div>
                <strong>Daily Collection Template (.xlsx)</strong>
                <span>Party Collection Till Today &amp; Plan format</span>
              </div>
            </button>

            <button
              type="button"
              className="drawer-item"
              onClick={downloadBillingTemplate}
            >
              <Download size={16} style={{ color: '#2563eb' }} />
              <div>
                <strong>Billing Data Template (.xlsx)</strong>
                <span>Uses Sales Org &amp; Sales Agent + Format Guide</span>
              </div>
            </button>

            <button
              type="button"
              className="drawer-item"
              onClick={downloadProvisionTemplate}
            >
              <Download size={16} style={{ color: '#7c3aed' }} />
              <div>
                <strong>Provision Ledger Template (.xlsx)</strong>
                <span>Credit amount adjustment format + Guide</span>
              </div>
            </button>
          </div>

          {/* 4. Super Admin Only — Data Control */}
          <div className="drawer-section">
            <div className="drawer-section-title">SUPER ADMIN — DATA CONTROL</div>

            {!isSuperAdmin ? (
              <div className="drawer-locked-box">
                <Lock size={15} />
                <span>
                  Full data removal permission belongs exclusively to{' '}
                  <strong>Super Admin</strong>. Please sign in as <strong>Super Admin</strong> to
                  unlock.
                </span>
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => {
                    onClose();
                    onOpenRoleModal();
                  }}
                >
                  Login as Super Admin
                </button>
              </div>
            ) : (
              <div className="drawer-danger-group">
                <button
                  type="button"
                  className="drawer-item warn"
                  onClick={() => {
                    onClearMonthPlans();
                    onClose();
                  }}
                >
                  <Trash2 size={16} />
                  <div>
                    <strong>Clear {periodText} Plans &amp; Collections</strong>
                    <span>Reset party Projected &amp; Actual entries</span>
                  </div>
                </button>

                <button
                  type="button"
                  className="drawer-item warn"
                  onClick={() => {
                    onClearMonthTargets();
                    onClose();
                  }}
                >
                  <Trash2 size={16} />
                  <div>
                    <strong>Clear {periodText} Targets &amp; Slabs</strong>
                    <span>Reset unit targets &amp; 1st/2nd/3rd slabs</span>
                  </div>
                </button>

                {!confirmWipe ? (
                  <button
                    type="button"
                    className="drawer-item danger"
                    onClick={() => setConfirmWipe(true)}
                  >
                    <AlertTriangle size={16} />
                    <div>
                      <strong>Remove Full Data (All Clear)</strong>
                      <span>Delete Outstanding, Billing &amp; all monthly data</span>
                    </div>
                  </button>
                ) : (
                  <div className="confirm-wipe-box">
                    <p>
                      Confirm: Delete all Outstanding, Billing, Targets, Plans, and Collections
                      data?
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn-danger-sm"
                        onClick={() => {
                          onRemoveFullData();
                          setConfirmWipe(false);
                          onClose();
                        }}
                      >
                        Yes, Delete Full Data
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() => setConfirmWipe(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. Quick Entry Guide */}
          <div className="drawer-section">
            <div className="drawer-section-title">
              <HelpCircle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              HOW TO ENTER DATA (QUICK GUIDE)
            </div>
            <ol className="guide-list">
              <li>
                <strong>Targets &amp; Slabs:</strong> Sign in as <strong>Super Admin</strong> or
                an authorized Admin, then enter <em>Target</em> and <em>1st / 2nd / 3rd Slab</em>{' '}
                directly on the Main Dashboard.
              </li>
              <li>
                <strong>Party Projected Plan:</strong> Sign in as a <em>Recovery Executive</em>{' '}
                with your Passcode (if Plan Edit Rights are granted), click Business Area → your
                name, and enter <em>Projected Plan</em> against each party.
              </li>
              <li>
                <strong>Daily Collection:</strong> Upload the <strong>Daily Collection</strong>{' '}
                Excel from the menu or top bar to automatically update party-wise and dashboard{' '}
                <em>Collection Till Today</em>.
              </li>
              <li>
                <strong>Billing &amp; Sales Agents:</strong> Download the Billing template above
                (uses <em>Sales Agent</em>, while Outstanding uses <em>Recovery Executive</em>),
                upload <strong>Billing Excel</strong>, and open all report tabs from this ☰ menu.
              </li>
            </ol>
          </div>
        </div>
      </aside>
    </div>
  );
}
