import React, { useState, useRef } from 'react';
import { Upload, X, FileSpreadsheet, CheckCircle2, AlertTriangle, Download } from 'lucide-react';
import { parseUploadedExcel, formatDisplayDate, formatINR } from '../utils/outstandingEngine';
import { downloadOutstandingTemplate } from '../utils/excelTemplates';

export default function UploadModal({ isOpen, onClose, onApplyDataset }) {
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    setLoading(true);
    setPreview(null);
    try {
      const result = await parseUploadedExcel(file);
      const totalAmt = result.rows.reduce((s, r) => s + r.amount, 0);
      setPreview({
        ...result,
        totalAmt,
      });
    } catch (err) {
      setError(err?.message || 'Could not parse Excel file.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onApplyDataset(preview);
    setPreview(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FileSpreadsheet size={20} />
            <h3>Upload Outstanding Excel Report</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Back">
            <X size={18} /> Back
          </button>
        </div>
        <div className="modal-scroll-body">

        <p className="modal-subtitle">
          Supports <code>.xls</code>, <code>.xlsx</code>, <code>.xlsm</code>, and <code>.csv</code>.
          All processing happens 100% locally in your browser — trailing Grand Total rows are
          automatically skipped and blank <code>Recovery Executive</code> entries are mapped from
          the party&apos;s primary executive.
        </p>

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
          <Upload size={32} />
          <p className="drop-main">
            {loading ? 'Parsing Excel file...' : 'Click to select or drag & drop your Excel file'}
          </p>
          <span className="drop-hint">
            Required columns: Type, Busi Area, Sales Org, Doc Date, Amount., Last name, Recovery Executive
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
              <span className="chip">Sheet: {preview.sheetName}</span>
            </div>
            <div className="preview-stats">
              <div>
                <span>Valid Rows</span>
                <strong>{preview.rows.length.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span>Net Outstanding</span>
                <strong>{formatINR(preview.totalAmt)}</strong>
              </div>
              <div>
                <span>Doc Date Range</span>
                <strong>
                  {formatDisplayDate(preview.meta.minDate)} to{' '}
                  {formatDisplayDate(preview.meta.maxDate)}
                </strong>
              </div>
              <div>
                <span>Summary Rows Skipped</span>
                <strong>{preview.skippedSummary}</strong>
              </div>
              <div>
                <span>Executives Auto-Mapped</span>
                <strong>{preview.meta.mappedCount} rows</strong>
              </div>
              <div>
                <span>Unassigned Receipts</span>
                <strong>{preview.meta.unassignedCount} rows</strong>
              </div>
            </div>
          </div>
        )}

        </div>
        <div className="modal-footer">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={downloadOutstandingTemplate}
              title="Download Excel upload template with sample rows & column guide"
            >
              <Download size={15} /> Download Template (.xlsx)
            </button>
          </div>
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
              Load Report ({preview ? `${preview.rows.length} rows` : 'Select File'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
