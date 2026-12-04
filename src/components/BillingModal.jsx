import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Receipt, Upload, X } from 'lucide-react';
import { formatDisplayDate, formatINR, parseBillingExcel } from '../utils/outstandingEngine';
import { downloadBillingTemplate } from '../utils/excelTemplates';

export default function BillingModal({ isOpen, onClose, onApplyBilling }) {
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [mergeMode, setMergeMode] = useState('merge'); // 'merge' | 'replace'
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    setLoading(true);
    setPreview(null);
    try {
      const result = await parseBillingExcel(file);
      const totalAmt = result.rows.reduce((s, r) => s + r.amount, 0);
      setPreview({ ...result, totalAmt });
    } catch (err) {
      setError(err?.message || 'Could not parse Billing Excel file.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onApplyBilling({ ...preview, mergeMode });
    setPreview(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Receipt size={20} style={{ color: '#2563eb' }} />
            <h3>Upload Billing Excel</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={18} /> Back
          </button>
        </div>
        <div className="modal-scroll-body">

        <p className="modal-subtitle">
          Upload Billing / Invoice Excel (<code>.xls</code>, <code>.xlsx</code>,{' '}
          <code>.csv</code>). Automatically updates the monthly{' '}
          <strong>Billing Vs Collection</strong> report for each unit, and can also{' '}
          <strong>Merge New Bills into Outstanding</strong> (skipping duplicate{' '}
          <code>Doc No.</code>) or keep Billing separate.
        </p>

        <div className="mode-toggle" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={mergeMode === 'merge' ? 'active' : ''}
            onClick={() => setMergeMode('merge')}
          >
            Update Monthly Billing &amp; Merge Outstanding
          </button>
          <button
            type="button"
            className={mergeMode === 'billing_only' ? 'active' : ''}
            onClick={() => setMergeMode('billing_only')}
          >
            Update Monthly Billing Only
          </button>
          <button
            type="button"
            className={mergeMode === 'replace' ? 'active' : ''}
            onClick={() => setMergeMode('replace')}
          >
            Replace Entire Dataset
          </button>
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
            handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*"
            style={{ display: 'none' }}
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <Upload size={30} />
          <p className="drop-main">
            {loading ? 'Parsing Billing Excel...' : 'Click to select or drag & drop Billing Excel'}
          </p>
          <span className="drop-hint">
            Expected columns: Customer / Party Name, Sales Agent, Sales Org (converts to Business
            Area), Doc Date, Doc No., Bill Amount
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
                <span>Billing Rows</span>
                <strong>{preview.rows.length.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span>Total Billing Amount</span>
                <strong>{formatINR(preview.totalAmt)}</strong>
              </div>
              <div>
                <span>Bill Date Range</span>
                <strong>
                  {formatDisplayDate(preview.meta.minDate)} to{' '}
                  {formatDisplayDate(preview.meta.maxDate)}
                </strong>
              </div>
            </div>
          </div>
        )}

        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={downloadBillingTemplate}
            title="Download Billing Excel template (with Sales Agent column & Format Guide)"
          >
            <Download size={15} /> Download Billing Template (.xlsx)
          </button>
          <div className="modal-actions-right">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!preview}
              onClick={handleConfirm}
            >
              Apply Billing ({preview ? `${preview.rows.length} rows` : 'Select File'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
