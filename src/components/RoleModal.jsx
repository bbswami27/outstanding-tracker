import React, { useState } from 'react';
import {
  Check,
  Crown,
  Eye,
  KeyRound,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { getExecExpectedPin, hasExecPlanEditRight } from '../utils/planningStorage';

export default function RoleModal({
  isOpen,
  onClose,
  roleState,
  onChangeRole,
  store,
  onUpdateStore,
  executives,
}) {
  const [selectedRole, setSelectedRole] = useState(roleState.role);
  const [pinInput, setPinInput] = useState('');
  const [execPinInput, setExecPinInput] = useState('');
  const [execName, setExecName] = useState(roleState.executiveName || executives[0] || '');
  const [adminUserName, setAdminUserName] = useState(
    roleState.adminName || store.rights.adminUsers?.[0] || ''
  );
  const [newSuperPin, setNewSuperPin] = useState('');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [newAdminUser, setNewAdminUser] = useState('');
  const [rightSearch, setRightSearch] = useState('');
  const [error, setError] = useState('');
  const [modalTab, setModalTab] = useState('role'); // 'role' | 'rights'

  if (!isOpen) return null;

  const isCurrentlySuperAdmin = roleState.role === 'superadmin';
  const superAdminUnlocked =
    isCurrentlySuperAdmin || (selectedRole === 'superadmin' && pinInput === store.superAdminPin);

  const handleApplyRole = () => {
    setError('');
    if (selectedRole === 'superadmin') {
      if (!isCurrentlySuperAdmin && pinInput !== store.superAdminPin) {
        setError('Invalid Super Admin PIN. (Default PIN: 1234)');
        return;
      }
      if (newSuperPin.trim().length >= 4 || newAdminPin.trim().length >= 4) {
        onUpdateStore((prev) => ({
          ...prev,
          superAdminPin:
            newSuperPin.trim().length >= 4 ? newSuperPin.trim() : prev.superAdminPin,
          adminPin: newAdminPin.trim().length >= 4 ? newAdminPin.trim() : prev.adminPin,
        }));
      }
      onChangeRole({ role: 'superadmin', executiveName: '', adminName: '' });
      onClose();
      return;
    }

    if (selectedRole === 'admin') {
      if (!store.rights.adminUsers?.includes(adminUserName)) {
        setError('This Admin user does not have active Admin rights from Super Admin.');
        return;
      }
      if (pinInput !== store.adminPin) {
        setError('Invalid Admin PIN. (Default Admin PIN: 5678)');
        return;
      }
      onChangeRole({ role: 'admin', executiveName: '', adminName: adminUserName });
      onClose();
      return;
    }

    if (selectedRole === 'executive') {
      if (!execName) {
        setError('Please select your Recovery Executive name.');
        return;
      }
      const expected = getExecExpectedPin(store.rights, execName);
      if (execPinInput !== expected) {
        setError('Invalid Recovery Executive Passcode. (Default shared passcode: 1111)');
        return;
      }
      onChangeRole({ role: 'executive', executiveName: execName, adminName: '' });
      onClose();
      return;
    }

    onChangeRole({ role: 'viewer', executiveName: '', adminName: '' });
    onClose();
  };

  const toggleExecRight = (name) => {
    if (!superAdminUnlocked) return;
    onUpdateStore((prev) => {
      const currentlyHas = hasExecPlanEditRight(prev.rights, name);
      return {
        ...prev,
        rights: {
          ...prev.rights,
          planEditMode:
            prev.rights.planEditMode === 'none' ? 'allowlist' : prev.rights.planEditMode,
          execPlanRights: {
            ...prev.rights.execPlanRights,
            [name]: !currentlyHas,
          },
        },
      };
    });
  };

  const updateExecPin = (key, pinVal) => {
    if (!superAdminUnlocked) return;
    onUpdateStore((prev) => {
      const nextPins = { ...(prev.rights.execPins || { DEFAULT: '1111' }) };
      if (!pinVal.trim() && key !== 'DEFAULT') {
        delete nextPins[key];
      } else {
        nextPins[key] = pinVal.trim();
      }
      return {
        ...prev,
        rights: {
          ...prev.rights,
          execPins: nextPins,
        },
      };
    });
  };

  const setAllExecRights = (grant) => {
    if (!superAdminUnlocked) return;
    onUpdateStore((prev) => ({
      ...prev,
      rights: {
        ...prev.rights,
        planEditMode: grant ? 'all' : 'none',
        execPlanRights: {},
      },
    }));
  };

  const addAdminUser = () => {
    const clean = newAdminUser.trim();
    if (!clean || !superAdminUnlocked) return;
    onUpdateStore((prev) => {
      if (prev.rights.adminUsers.includes(clean)) return prev;
      return {
        ...prev,
        rights: {
          ...prev.rights,
          adminUsers: [...prev.rights.adminUsers, clean],
        },
      };
    });
    setNewAdminUser('');
  };

  const removeAdminUser = (name) => {
    if (!superAdminUnlocked) return;
    onUpdateStore((prev) => ({
      ...prev,
      rights: {
        ...prev.rights,
        adminUsers: prev.rights.adminUsers.filter((u) => u !== name),
      },
    }));
  };

  const filteredExecs = executives.filter((e) =>
    e.toLowerCase().includes(rightSearch.trim().toLowerCase())
  );

  const selectedExecHasRight = hasExecPlanEditRight(store.rights, execName);
  const defaultExecPin = store.rights?.execPins?.DEFAULT || '1111';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 740, maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title">
            <Crown size={20} style={{ color: '#7c3aed' }} />
            <h3>Super Admin &amp; Role Rights Control</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={18} /> Back
          </button>
        </div>
        <div className="modal-scroll-body">

        {/* Sub-tabs inside Modal */}
        <div className="mode-toggle" style={{ marginTop: 10, marginBottom: 12 }}>
          <button
            type="button"
            className={modalTab === 'role' ? 'active' : ''}
            onClick={() => setModalTab('role')}
          >
            <ShieldCheck size={14} /> Switch Active Role
          </button>
          <button
            type="button"
            className={modalTab === 'rights' ? 'active' : ''}
            onClick={() => setModalTab('rights')}
          >
            <Lock size={14} /> Manage Plan, PINs &amp; Admin Rights (Super Admin Only)
          </button>
        </div>

        {modalTab === 'role' && (
          <>
            <div className="role-cards">
              <button
                type="button"
                className={`role-card ${selectedRole === 'superadmin' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRole('superadmin');
                  setError('');
                }}
              >
                <Crown size={18} style={{ color: '#7c3aed' }} />
                <div>
                  <strong>Super Admin (Owner)</strong>
                  <span>
                    Full control: Grant/Remove Plan Edit &amp; Admin rights, edit Targets/Slabs,
                    set user passcodes, and manage full data.
                  </span>
                </div>
              </button>

              <button
                type="button"
                className={`role-card ${selectedRole === 'admin' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRole('admin');
                  setError('');
                }}
              >
                <ShieldCheck size={18} style={{ color: '#2563eb' }} />
                <div>
                  <strong>Admin (Delegated by Super Admin)</strong>
                  <span>
                    Can edit Business Area Targets &amp; 1st/2nd/3rd Slabs (cannot grant or remove
                    user rights).
                  </span>
                </div>
              </button>

              <button
                type="button"
                className={`role-card ${selectedRole === 'executive' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRole('executive');
                  setError('');
                }}
              >
                <UserCheck size={18} style={{ color: '#0284c7' }} />
                <div>
                  <strong>Recovery Executive</strong>
                  <span>
                    Sign in with Name &amp; Passcode to enter Projected Collection (Plan) for your
                    own parties (synced live across all 25 users).
                  </span>
                </div>
              </button>

              <button
                type="button"
                className={`role-card ${selectedRole === 'viewer' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRole('viewer');
                  setError('');
                }}
              >
                <Eye size={18} />
                <div>
                  <strong>Viewer (Read-Only)</strong>
                  <span>View all live dashboards &amp; drilldowns with zero editing access.</span>
                </div>
              </button>
            </div>

            {selectedRole === 'executive' && (
              <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                <label className="field">
                  <span>Select Recovery Executive</span>
                  <select
                    className="filter-select"
                    value={execName}
                    onChange={(e) => setExecName(e.target.value)}
                  >
                    {executives.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>
                    <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Enter Executive Passcode (Default: 1111)
                  </span>
                  <input
                    type="password"
                    className="search-input"
                    placeholder="Enter Passcode"
                    value={execPinInput}
                    onChange={(e) => setExecPinInput(e.target.value)}
                  />
                </label>

                <div
                  style={{
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    color: selectedExecHasRight ? 'var(--notdue)' : 'var(--overdue)',
                  }}
                >
                  {selectedExecHasRight
                    ? '✓ Plan Edit Right: GRANTED by Super Admin'
                    : '✕ Plan Edit Right: REMOVED / LOCKED by Super Admin'}
                </div>
              </div>
            )}

            {selectedRole === 'admin' && (
              <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                <label className="field">
                  <span>Authorized Admin User</span>
                  <select
                    className="filter-select"
                    value={adminUserName}
                    onChange={(e) => setAdminUserName(e.target.value)}
                  >
                    {(store.rights.adminUsers || []).length === 0 ? (
                      <option value="">No Admin Users Authorized by Super Admin</option>
                    ) : (
                      store.rights.adminUsers.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="field">
                  <span>Enter Admin PIN (Default: 5678)</span>
                  <input
                    type="password"
                    className="search-input"
                    placeholder="Enter Admin PIN"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                  />
                </label>
              </div>
            )}

            {selectedRole === 'superadmin' && (
              <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                {!isCurrentlySuperAdmin && (
                  <label className="field">
                    <span>
                      <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      Enter Super Admin PIN (Default: 1234)
                    </span>
                    <input
                      type="password"
                      className="search-input"
                      placeholder="Enter Super Admin PIN"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                    />
                  </label>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="field">
                    <span>Change Super Admin PIN (Optional)</span>
                    <input
                      type="password"
                      className="search-input"
                      placeholder="Min 4 chars"
                      value={newSuperPin}
                      onChange={(e) => setNewSuperPin(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Change Admin PIN (Optional)</span>
                    <input
                      type="password"
                      className="search-input"
                      placeholder="Min 4 chars"
                      value={newAdminPin}
                      onChange={(e) => setNewAdminPin(e.target.value)}
                    />
                  </label>
                </div>
              </div>
            )}
          </>
        )}

        {modalTab === 'rights' && (
          <div>
            {!superAdminUnlocked ? (
              <div className="preview-box" style={{ background: '#fef2f2', borderColor: '#fecaca' }}>
                <p style={{ margin: '0 0 10px', fontSize: '0.84rem', fontWeight: 600 }}>
                  <Lock size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  Only <strong>Super Admin</strong> can grant or remove Plan Edit and Admin rights.
                  Enter Super Admin PIN below to unlock Rights Management:
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    className="search-input"
                    placeholder="Super Admin PIN (Default: 1234)"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (e.target.value === store.superAdminPin) {
                        setSelectedRole('superadmin');
                        onChangeRole({
                          role: 'superadmin',
                          executiveName: '',
                          adminName: '',
                        });
                      }
                    }}
                  />
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 14 }}>
                <div className="rights-section">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <strong style={{ fontSize: '0.88rem' }}>
                      Recovery Executive — Plan Edit Rights &amp; Passcodes (
                      {store.rights.planEditMode === 'none'
                        ? 'All Locked'
                        : store.rights.planEditMode === 'all'
                        ? 'Default Granted'
                        : 'Allowlist'}
                      )
                    </strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() => setAllExecRights(true)}
                      >
                        Grant All
                      </button>
                      <button
                        type="button"
                        className="btn-xs"
                        style={{ color: 'var(--overdue)' }}
                        onClick={() => setAllExecRights(false)}
                      >
                        Remove All
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      alignItems: 'center',
                      marginBottom: 8,
                    }}
                  >
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.78rem',
                        fontWeight: 600,
                      }}
                    >
                      Shared Default Passcode:
                      <input
                        type="text"
                        className="grid-input"
                        style={{ width: 80 }}
                        value={defaultExecPin}
                        onChange={(e) => updateExecPin('DEFAULT', e.target.value || '1111')}
                      />
                    </label>
                    <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
                      <Search
                        size={14}
                        style={{ position: 'absolute', left: 10, top: 11, color: 'var(--muted)' }}
                      />
                      <input
                        type="text"
                        className="search-input"
                        style={{ paddingLeft: 30, width: '100%' }}
                        placeholder="Filter Recovery Executive..."
                        value={rightSearch}
                        onChange={(e) => setRightSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="rights-list">
                    {filteredExecs.map((name) => {
                      const granted = hasExecPlanEditRight(store.rights, name);
                      const customPin = store.rights?.execPins?.[name] || '';
                      return (
                        <div key={name} className="rights-row">
                          <span>{name}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="text"
                              className="grid-input"
                              style={{ width: 74, height: 26, fontSize: '0.74rem' }}
                              placeholder={defaultExecPin}
                              value={customPin}
                              title="Optional individual passcode (blank uses Shared Default)"
                              onChange={(e) => updateExecPin(name, e.target.value)}
                            />
                            <button
                              type="button"
                              className={`right-pill ${granted ? 'granted' : 'revoked'}`}
                              onClick={() => toggleExecRight(name)}
                            >
                              {granted ? (
                                <>
                                  <Check size={12} /> Granted
                                </>
                              ) : (
                                <>
                                  <X size={12} /> Removed
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rights-section">
                  <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: 8 }}>
                    Delegated Admin Users (Target &amp; Slab Edit Rights)
                  </strong>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <input
                      type="text"
                      className="search-input"
                      style={{ flex: 1 }}
                      placeholder="Add Admin user name..."
                      value={newAdminUser}
                      onChange={(e) => setNewAdminUser(e.target.value)}
                    />
                    <button type="button" className="btn-primary" onClick={addAdminUser}>
                      <Plus size={14} style={{ verticalAlign: 'middle' }} /> Grant Admin
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(store.rights.adminUsers || []).map((u) => (
                      <span key={u} className="admin-chip">
                        {u}
                        <button
                          type="button"
                          onClick={() => removeAdminUser(u)}
                          title="Remove Admin right"
                        >
                          <Trash2 size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="alert error" style={{ marginTop: 12 }}>
            <span>{error}</span>
          </div>
        )}

        </div>
        <div className="modal-footer">
          <div className="modal-actions-right">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Close
            </button>
            {modalTab === 'role' && (
              <button type="button" className="btn-primary" onClick={handleApplyRole}>
                Activate Role
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
