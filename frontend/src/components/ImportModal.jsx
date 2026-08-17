import { useState, useRef, useCallback } from 'react';
import { api } from '../lib/api';
import { UploadIcon, XIcon, BookIcon } from './Icons';
import './ImportModal.css';

export default function ImportModal({ onClose, onImported }) {
  const [files, setFiles] = useState([]);
  const [seriesTitle, setSeriesTitle] = useState('');
  const [asSeries, setAsSeries] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const handleFiles = useCallback((fileList) => {
    const arr = Array.from(fileList);
    setFiles(arr);
    setAsSeries(arr.length > 1);
    if (arr.length === 1) {
      const base = arr[0].name.replace(/\.(cbz|zip)$/i, '');
      setSeriesTitle(base);
    } else if (arr.length > 1 && !seriesTitle) {
      // best-effort common prefix guess, client-side
      const names = arr.map((f) => f.name.replace(/\.(cbz|zip)$/i, ''));
      let prefix = names[0];
      for (const n of names.slice(1)) {
        while (!n.startsWith(prefix) && prefix) prefix = prefix.slice(0, -1);
      }
      prefix = prefix.replace(/[\s\-_.]+(ch(apter)?|c)?[\s\-_.]*$/i, '').trim();
      setSeriesTitle(prefix || names[0]);
    }
  }, [seriesTitle]);

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  };

  const handleImport = async () => {
    if (!files.length || !seriesTitle.trim()) {
      setError('Choose at least one file and give it a title.');
      return;
    }
    setImporting(true);
    setError('');
    try {
      await api.importFiles(files, seriesTitle.trim(), asSeries);
      onImported();
    } catch (e) {
      setError(e.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Import manga</h2>
          <button className="modal-close" onClick={onClose}><XIcon width={18} height={18} /></button>
        </div>

        <div
          className={`dropzone ${dragOver ? 'dropzone-active' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
        >
          <UploadIcon width={28} height={28} />
          <p>Drop CBZ or ZIP files here, or click to browse</p>
          <p className="dropzone-hint">Select multiple files for a multi-chapter series</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".cbz,.zip"
            hidden
            onChange={(e) => e.target.files.length && handleFiles(e.target.files)}
          />
        </div>

        {files.length > 0 && (
          <div className="import-details">
            <div className="file-list scroll-clean">
              {files.map((f, i) => (
                <div key={i} className="file-row mono">
                  <BookIcon width={14} height={14} />
                  {f.name}
                </div>
              ))}
            </div>

            <label className="field-label">
              {asSeries ? 'Series title' : 'Title'}
              <input
                className="text-input"
                value={seriesTitle}
                onChange={(e) => setSeriesTitle(e.target.value)}
                placeholder="e.g. Some Series Name"
              />
            </label>

            {files.length > 1 && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={asSeries}
                  onChange={(e) => setAsSeries(e.target.checked)}
                />
                Import as a multi-chapter series (files are chapters, read in order)
              </label>
            )}

            <p className="import-preview mono">
              → ~/Manga/{seriesTitle || '…'}/
              {asSeries || files.length > 1
                ? ` (${files.length} chapter files)`
                : `${seriesTitle || '…'}.${files[0]?.name.split('.').pop() || 'cbz'}`}
            </p>
          </div>
        )}

        {error && <p className="import-error">{error}</p>}

        <div className="modal-actions">
          <button className="ghost-btn" onClick={onClose}>Cancel</button>
          <button
            className="primary-btn"
            onClick={handleImport}
            disabled={importing || !files.length}
          >
            {importing ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  );
}
