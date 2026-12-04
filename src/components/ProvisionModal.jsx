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
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const parseFile = async (file) => {
    if (!file) return;
    setError('');
    setLoading(true);
    setPreview(null);
    setSelectedFile(file);
    try {
      const result = await parseProvisionLedgerExcel(file, datasetRows);
      setPreview(result);
    } catch (err) {
      setError(err?.message || 'Could not parse Provision Ledger Excel file.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onApplyProvision({ ...preview, applyMode: 'replace' });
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
            <h3>SAP FS1ON Provision Upload (Document Match v2)</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={18} /> Back
          </button>
        </div>
        <div className="modal-scroll-body">

        <p className="modal-subtitle">
          Upload your <strong>Provision Ledger</strong> Excel (<code>.xls</code>, <code>.xlsx</code>,{' '}
          <code>.csv</code>) to apply signed debit and credit amounts by <strong>Document Number only</strong>. Access is restricted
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
              className="active" disabled
            >
              Replace Old Provision Adjustments
            </button>
          </div>
          <span>Signed SAP amounts; match Document Number only. Unmatched and ambiguous documents excluded.</span>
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
            parseFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*"
            style={{ display: 'none' }}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; parseFile(file); }}
          />
          <Upload size={30} />
          <p className="drop-main">
            {loading
              ? 'Parsing Provision Ledger Excel...'
              : 'Click to select or drag & drop Provision Ledger Excel'}
          </p>
          <span className="drop-hint">
            Required SAP columns: DocumentNo and Amount in local cur. Customer / Party Name is not required.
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
                <span>Signed Net Adjustment</span>
                <strong style={{ color: '#7c3aed' }}>
                  {formatINR(preview.totalAdjustment)}
                </strong>
              </div>
              <div>
                <span>Matched Documents</span>
                <strong>{preview.matchedCount} rows</strong>
              </div>
              <div>
                <span>Unmatched Documents (excluded)</span>
                <strong>{preview.unmatchedCount} documents; {preview.ambiguousCount} ambiguous</strong>
              </div>
            </div>
          </div>
        )}

        </div>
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
              disabled={loading || !preview || preview.rows.length === 0}
              onClick={handleConfirm}
            >
              Replace Provision ({preview ? `${preview.rows.length} rows` : 'Select File'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
