import { useState, useEffect } from 'react';
import { api } from '../lib/api';
import { XIcon, UploadIcon, CheckIcon } from './Icons';
import './CoverPickerModal.css';

export default function CoverPickerModal({ series, onClose, onUpdated }) {
  const [chapterId, setChapterId] = useState(series.chapters[0]?.id ?? null);
  const [pages, setPages] = useState([]);
  const [selectedPage, setSelectedPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!chapterId) return;
    setLoading(true);
    api.getChapterPages(chapterId)
      .then((data) => setPages(data.pages))
      .finally(() => setLoading(false));
  }, [chapterId]);

  const applyFromPage = async () => {
    setSaving(true);
    try {
      await api.setCoverFromPage(series.id, chapterId, selectedPage);
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (file) => {
    setSaving(true);
    try {
      await api.uploadCover(series.id, file);
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel cover-picker" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Choose cover</h2>
          <button className="modal-close" onClick={onClose}><XIcon width={18} height={18} /></button>
        </div>

        <div className="cover-picker-controls">
          {series.chapters.length > 1 && (
            <select
              className="text-input"
              value={chapterId ?? ''}
              onChange={(e) => { setChapterId(Number(e.target.value)); setSelectedPage(0); }}
            >
              {series.chapters.map((c) => (
                <option key={c.id} value={c.id}>{c.display_name}</option>
              ))}
            </select>
          )}

          <label className="ghost-btn upload-cover-btn">
            <UploadIcon width={14} height={14} />
            Upload custom image
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files[0] && handleUpload(e.target.files[0])}
            />
          </label>
        </div>

        {loading ? (
          <div className="cover-picker-loading">Loading pages…</div>
        ) : (
          <div className="cover-page-grid scroll-clean">
            {pages.map((_, i) => (
              <button
                key={i}
                className={`cover-page-thumb ${i === selectedPage ? 'selected' : ''}`}
                onClick={() => setSelectedPage(i)}
              >
                <img src={api.pageImageUrl(chapterId, i)} alt="" loading="lazy" />
                {i === selectedPage && (
                  <span className="selected-check"><CheckIcon width={12} height={12} /></span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <button className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn" onClick={applyFromPage} disabled={saving || loading}>
            {saving ? 'Saving…' : 'Use this page'}
          </button>
        </div>
      </div>
    </div>
  );
}
