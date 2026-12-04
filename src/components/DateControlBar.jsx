import React, { useEffect, useState } from 'react';
import { Calendar, SlidersHorizontal } from 'lucide-react';
import { getBoundarySummary } from '../utils/outstandingEngine';

const PRESETS = [
  { label: '0–60 / 61–90 / >90d', notDueMaxDays: 60, dueMaxDays: 90 },
  { label: '0–30 / 31–60 / >60d', notDueMaxDays: 30, dueMaxDays: 60 },
  { label: '0–30 / 31–90 / >90d', notDueMaxDays: 30, dueMaxDays: 90 },
  { label: '0–15 / 16–45 / >45d', notDueMaxDays: 15, dueMaxDays: 45 },
  { label: '0–45 / 46–90 / >90d', notDueMaxDays: 45, dueMaxDays: 90 },
];

export default function DateControlBar({ dateConfig, setDateConfig, maxDocDate }) {
  const bounds = getBoundarySummary(dateConfig);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [notDueDraft, setNotDueDraft] = useState(String(dateConfig.notDueMaxDays));
  const [dueDraft, setDueDraft] = useState(String(dateConfig.dueMaxDays));

  useEffect(() => {
    setNotDueDraft(String(dateConfig.notDueMaxDays));
  }, [dateConfig.notDueMaxDays]);

  useEffect(() => {
    setDueDraft(String(dateConfig.dueMaxDays));
  }, [dateConfig.dueMaxDays]);

  const updateField = (key, value) => {
    setDateConfig((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <section className={`date-bar ${mobileExpanded ? "date-expanded" : ""}`}>
      <button type="button" className="mobile-date-toggle" aria-expanded={mobileExpanded} onClick={() => setMobileExpanded(v => !v)}>
        <Calendar size={15} /> <span>Ageing · {dateConfig.asOnDate}</span><span>{mobileExpanded ? "Hide ▲" : "Edit ▼"}</span>
      </button>
      <div className="date-bar-top">
        <div className="date-bar-title">
          <Calendar size={18} />
          <span>Document Date Selection (Overdue / Due / Not Due)</span>
        </div>

        <div className="mode-toggle" role="tablist" aria-label="Date Selection Mode">
          <button
            type="button"
            className={dateConfig.mode === 'days' ? 'active' : ''}
            onClick={() => updateField('mode', 'days')}
          >
            <SlidersHorizontal size={14} /> As-On Date + Days
          </button>
          <button
            type="button"
            className={dateConfig.mode === 'cutoff' ? 'active' : ''}
            onClick={() => updateField('mode', 'cutoff')}
          >
            <Calendar size={14} /> Custom Cutoff Dates
          </button>
        </div>
      </div>

      {dateConfig.mode === 'days' ? (
        <div className="date-controls-grid">
          <label className="field">
            <span>Report As-On Date</span>
            <div className="field-inline">
              <input
                type="date"
                value={dateConfig.asOnDate}
                onChange={(e) => updateField('asOnDate', e.target.value)}
              />
              {maxDocDate && dateConfig.asOnDate !== maxDocDate && (
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => updateField('asOnDate', maxDocDate)}
                  title="Set to latest Doc Date in Excel"
                >
                  Latest ({maxDocDate})
                </button>
              )}
            </div>
          </label>

          <label className="field">
            <span>Not Due (≤ Days, from 0)</span>
            <input
              type="number"
              min="0"
              max="3650"
              value={notDueDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setNotDueDraft(raw);
                if (raw === '') return;
                const parsed = Number(raw);
                if (!Number.isFinite(parsed)) return;
                const val = Math.max(0, Math.min(3650, Math.floor(parsed)));
                setDateConfig((prev) => ({
                  ...prev,
                  notDueMaxDays: val,
                  dueMaxDays: Math.max(prev.dueMaxDays, val),
                }));
              }}
              onBlur={() => {
                const parsed = Number(notDueDraft);
                const val =
                  notDueDraft === '' || !Number.isFinite(parsed)
                    ? 0
                    : Math.max(0, Math.min(3650, Math.floor(parsed)));
                setNotDueDraft(String(val));
                setDateConfig((prev) => ({
                  ...prev,
                  notDueMaxDays: val,
                  dueMaxDays: Math.max(prev.dueMaxDays, val),
                }));
              }}
            />
          </label>

          <label className="field">
            <span>Due (Up to Days, from 0)</span>
            <input
              type="number"
              min="0"
              max="3650"
              value={dueDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setDueDraft(raw);
                if (raw === '') return;
                const parsed = Number(raw);
                if (!Number.isFinite(parsed)) return;
                const val = Math.max(0, Math.min(3650, Math.floor(parsed)));
                setDateConfig((prev) => ({
                  ...prev,
                  dueMaxDays: val,
                  notDueMaxDays: val < prev.notDueMaxDays ? val : prev.notDueMaxDays,
                }));
              }}
              onBlur={() => {
                const parsed = Number(dueDraft);
                const val =
                  dueDraft === '' || !Number.isFinite(parsed)
                    ? 0
                    : Math.max(0, Math.min(3650, Math.floor(parsed)));
                setDueDraft(String(val));
                setDateConfig((prev) => ({
                  ...prev,
                  dueMaxDays: val,
                  notDueMaxDays: val < prev.notDueMaxDays ? val : prev.notDueMaxDays,
                }));
              }}
            />
          </label>

          <div className="field">
            <span>Quick Presets</span>
            <div className="preset-row">
              {PRESETS.map((p) => {
                const active =
                  dateConfig.notDueMaxDays === p.notDueMaxDays &&
                  dateConfig.dueMaxDays === p.dueMaxDays;
                return (
                  <button
                    key={p.label}
                    type="button"
                    className={`preset-pill ${active ? 'active' : ''}`}
                    onClick={() =>
                      setDateConfig((prev) => ({
                        ...prev,
                        notDueMaxDays: p.notDueMaxDays,
                        dueMaxDays: p.dueMaxDays,
                      }))
                    }
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="date-controls-grid">
          <label className="field">
            <span>Overdue Before (Doc Date &lt;)</span>
            <input
              type="date"
              value={dateConfig.overdueBeforeDate}
              onChange={(e) => {
                const val = e.target.value;
                setDateConfig((prev) => ({
                  ...prev,
                  overdueBeforeDate: val,
                  dueUpToDate: prev.dueUpToDate < val ? val : prev.dueUpToDate,
                }));
              }}
            />
          </label>

          <label className="field">
            <span>Due Up To (Doc Date ≤)</span>
            <input
              type="date"
              value={dateConfig.dueUpToDate}
              min={dateConfig.overdueBeforeDate}
              onChange={(e) => updateField('dueUpToDate', e.target.value)}
            />
          </label>

          <label className="field">
            <span>Ageing Reference Date</span>
            <input
              type="date"
              value={dateConfig.asOnDate}
              onChange={(e) => updateField('asOnDate', e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="boundary-strip">
        <span className="bound-badge overdue">
          <strong>Overdue:</strong> {bounds.overdueText}
        </span>
        <span className="bound-badge due">
          <strong>Due:</strong> {bounds.dueText}
        </span>
        <span className="bound-badge not-due">
          <strong>Not Due:</strong> {bounds.notDueText}
        </span>
        {dateConfig.mode === 'days' && (
          <label
            className="bound-badge"
            style={{
              background: '#f5f3ff',
              color: '#5b21b6',
              border: '1px solid #ddd6fe',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            <input
              type="checkbox"
              checked={dateConfig.special45DayRule !== false}
              onChange={(e) => updateField('special45DayRule', e.target.checked)}
            />
            <span>
              Non Acc, Stringer &amp; Bureau Chief: Due after 45d (Not Due ≤
              {Math.min(dateConfig.notDueMaxDays, 45)}d |{' '}
              {dateConfig.dueMaxDays > Math.min(dateConfig.notDueMaxDays, 45)
                ? `Due ${Math.min(dateConfig.notDueMaxDays, 45) + 1}–${dateConfig.dueMaxDays}d`
                : `Overdue >${dateConfig.dueMaxDays}d`}
              )
            </span>
          </label>
        )}
      </div>
    </section>
  );
}
