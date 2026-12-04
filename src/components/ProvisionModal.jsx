import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileMinus2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatINR } from '../utils/outstandingEngine';
import { parseProvisionLedgerExcel } from '../utils/provisionParser';
import { downloadProvisionTemplate } from '../utils/excelTemplates';

export default function ProvisionModal({
  isOpen,
  onClose,
  datasetRows,
  existingProvisionCount,
  existingProvisionTotal,
  onApplyProvision,
  onClearProvision,
}) {
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [applyMode, setApplyMode] = useState('replace'); // 'replace' | 'add'
  const [forceCreditNegative, setForceCreditNegative] = useState(true);
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const parseFile = async (file, forceNegFlag) => {
    if (!file) return;
    setError('');
    setLoading(true);
    setPreview(null);
    setSelectedFile(file);
    try {
      const result = await parseProvisionLedgerExcel(file, datasetRows, {
        forceCreditNegative: forceNegFlag,
      });
      setPreview(result);
    } catch (err) {
      setError(err?.message || 'Could not parse Provision Ledger Excel file.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleForceNeg = (checked) => {
    setForceCreditNegative(checked);
    if (selectedFile) {
      parseFile(selectedFile, checked);
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onApplyProvision({ ...preview, applyMode });
    setPreview(null);
    setSelectedFile(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FileMinus2 size={20} style={{ color: '#7c3aed' }} />
            <h3>Provision Ledger Credit Adjustment Uploader</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="modal-subtitle">
          Upload your <strong>Provision Ledger</strong> Excel (<code>.xls</code>, <code>.xlsx</code>,{' '}
          <code>.csv</code>) to adjust <strong>Credit Amounts</strong> against Party, Recovery
          Executive &amp; Business Area Outstanding (<code>PRV</code> entries). Access is restricted
          to <strong>Admin &amp; Super Admin</strong>.
        </p>

        {existingProvisionCount > 0 && (
          <div
            className="alert"
            style={{
              background: '#f5f3ff',
              borderColor: '#ddd6fe',
              color: '#5b21b6',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <span>
              Currently Active: <strong>{existingProvisionCount}</strong> Provision entries (
              <strong>{formatINR(existingProvisionTotal)}</strong> credit adjustment)
            </span>
            <button
              type="button"
              className="btn-xs"
              style={{ borderColor: '#c4b5fd', color: '#6d28d9' }}
              onClick={() => {
                onClearProvision();
                setPreview(null);
                onClose();
              }}
            >
              <Trash2 size={12} /> Clear Provision Entries
            </button>
          </div>
        )}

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
              Replace Old Provision Adjustments
            </button>
            <button
              type="button"
              className={applyMode === 'add' ? 'active' : ''}
              onClick={() => setApplyMode('add')}
            >
              Add to Existing Provisions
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
              checked={forceCreditNegative}
              onChange={(e) => handleToggleForceNeg(e.target.checked)}
            />
            Deduct Provision as Credit Adjustment (−) from Outstanding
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
            parseFile(e.dataTransfer.files?.[0], forceCreditNegative);
          }}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*"
            style={{ display: 'none' }}
            onChange={(e) => parseFile(e.target.files?.[0], forceCreditNegative)}
          />
          <Upload size={30} />
          <p className="drop-main">
            {loading
              ? 'Parsing Provision Ledger Excel...'
              : 'Click to select or drag & drop Provision Ledger Excel'}
          </p>
          <span className="drop-hint">
            Expected columns: Customer / Party Name, Provision Amount / Credit Amount, Busi Area /
            Sales Org, Doc No., Doc Date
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
              <span className="chip">{preview.scannedSheets} sheet(s)</span>
            </div>
            <div className="preview-stats">
              <div>
                <span>Provision Entries</span>
                <strong>{preview.rows.length.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span>Net Credit Adjustment</span>
                <strong style={{ color: '#7c3aed' }}>
                  {formatINR(preview.totalAdjustment)}
                </strong>
              </div>
              <div>
                <span>Matched Outstanding Parties</span>
                <strong>{preview.matchedCount} rows</strong>
              </div>
              <div>
                <span>Direct / Unmatched Rows</span>
                <strong>{preview.unmatchedCount} rows</strong>
              </div>
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={downloadProvisionTemplate}
            title="Download Provision Ledger Excel template with sample rows & format guide"
          >
            <Download size={15} /> Download Provision Template (.xlsx)
          </button>

          <div className="modal-actions-right">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!preview || preview.rows.length === 0}
              onClick={handleConfirm}
            >
              Apply Provision Credit ({preview ? `${preview.rows.length} rows` : 'Select File'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
