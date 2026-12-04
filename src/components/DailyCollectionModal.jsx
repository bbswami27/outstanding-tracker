import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { parseDailyCollectionExcel } from '../utils/dailyCollectionParser';
import { formatINR } from '../utils/outstandingEngine';
import { formatMonthFullYear, toDisplayAmount } from '../utils/planningStorage';
import { downloadDailyCollectionTemplate } from '../utils/excelTemplates';

export default function DailyCollectionModal({
  isOpen,
  onClose,
  datasetRows,
  selectedYear,
  selectedMonth,
  onApplyDailyCollection,
}) {
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [applyMode, setApplyMode] = useState('replace'); // 'replace' | 'add'
  const [absNegative, setAbsNegative] = useState(true);
  const [importPlanIfPresent, setImportPlanIfPresent] = useState(false);
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const parseFile = async (file, absFlag) => {
    if (!file) return;
    setError('');
    setLoading(true);
    setPreview(null);
    setSelectedFile(file);
    try {
      const result = await parseDailyCollectionExcel(file, datasetRows, {
        absNegative: absFlag,
      });
      setPreview(result);
    } catch (err) {
      setError(err?.message || 'Could not parse Daily Collection Excel file.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAbs = (checked) => {
    setAbsNegative(checked);
    if (selectedFile) {
      parseFile(selectedFile, checked);
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onApplyDailyCollection({
      ...preview,
      applyMode,
      importPlanIfPresent,
    });
    setPreview(null);
    setSelectedFile(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FileSpreadsheet size={20} style={{ color: '#ca8a04' }} />
            <h3>
              Upload Daily Collection Excel ({formatMonthFullYear(selectedYear, selectedMonth)})
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={18} /> Back
          </button>
        </div>
        <div className="modal-scroll-body">

        <p className="modal-subtitle">
          Updates <strong>Party-wise Actual Collection</strong> and automatically rolls up into{' '}
          <strong>Recovery Executive-wise</strong> and <strong>Collection Till Today</strong> on
          the Main Dashboard. Supports single-sheet SAP collections or multi-sheet unit workbooks
          (<code>HISS</code>, <code>Pani</code>, <code>Roht</code>, <code>Rewa</code>,{' '}
          <code>Fari</code>).
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 12,
            alignItems: 'center',
          }}
        >
          <div className="mode-toggle">
            <button
              type="button"
              className={applyMode === 'replace' ? 'active' : ''}
              onClick={() => setApplyMode('replace')}
            >
              Replace Month Collection
            </button>
            <button
              type="button"
              className={applyMode === 'add' ? 'active' : ''}
              onClick={() => setApplyMode('add')}
            >
              Add to Existing
            </button>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={absNegative}
              onChange={(e) => handleToggleAbs(e.target.checked)}
            />
            Convert Negative Receipts (-Amt) to Positive
          </label>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={importPlanIfPresent}
              onChange={(e) => setImportPlanIfPresent(e.target.checked)}
            />
            Also Import PLAN Column (if present)
          </label>
        </div>

        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            parseFile(e.dataTransfer.files?.[0], absNegative);
          }}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*"
            style={{ display: 'none' }}
            onChange={(e) => parseFile(e.target.files?.[0], absNegative)}
          />
          <Upload size={30} />
          <p className="drop-main">
            {loading
              ? 'Parsing Daily Collection sheet...'
              : 'Click to select or drag & drop Daily Collection Excel'}
          </p>
          <span className="drop-hint">
            Expected columns: Customer / Party Name + Collection / Amount / Receipt
          </span>
        </div>

        {error && (
          <div className="alert error">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}

        {preview && (
          <div className="preview-box">
            <div className="preview-head">
              <CheckCircle2 size={18} className="text-emerald" />
              <strong>{preview.fileName}</strong>
              <span className="chip">{preview.scannedSheets} sheet(s) scanned</span>
            </div>
            <div className="preview-stats">
              <div>
                <span>Matched Parties</span>
                <strong>{preview.matchedParties.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span>Total Collection (Lakhs)</span>
                <strong>₹{toDisplayAmount(preview.totalCollection, 'lakhs')} L</strong>
              </div>
              <div>
                <span>Total Collection (Exact ₹)</span>
                <strong>{formatINR(preview.totalCollection)}</strong>
              </div>
              <div>
                <span>Rows Parsed</span>
                <strong>{preview.totalRawRows}</strong>
              </div>
              <div>
                <span>Unmatched Rows</span>
                <strong>{preview.unmatchedCount}</strong>
              </div>
              <div>
                <span>Target Period</span>
                <strong>{formatMonthFullYear(selectedYear, selectedMonth)}</strong>
              </div>
            </div>
          </div>
        )}

        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={downloadDailyCollectionTemplate}
            title="Download Daily Collection Excel template with sample rows & column guide"
          >
            <Download size={15} /> Download Template (.xlsx)
          </button>
          <div className="modal-actions-right">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!preview || preview.matchedParties === 0}
              onClick={handleConfirm}
            >
              Update Party-wise Collection (
              {preview ? `${preview.matchedParties} parties` : 'Select File'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
