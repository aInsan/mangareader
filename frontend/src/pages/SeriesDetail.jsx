import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import {
  BackIcon, EditIcon, TrashIcon, CheckIcon, XIcon,
  AlignLeftRight, BookIcon,
} from '../components/Icons';
import CoverPickerModal from '../components/CoverPickerModal';
import './SeriesDetail.css';

export default function SeriesDetail() {
  const { seriesId } = useParams();
  const navigate = useNavigate();
  const [series, setSeries] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const data = await api.getSeries(seriesId);
    setSeries(data);
  }, [seriesId]);

  useEffect(() => { load(); }, [load]);

  if (!series) return <div className="detail-loading">Loading…</div>;

  const startEdit = () => {
    setDraft({
      title: series.title,
      summary: series.summary,
      series_name: series.series_name,
      groups: series.groups,
      writer: series.writer,
      characters: series.characters,
      tags: series.tags?.join(', ') ?? '',
      genre: series.genre,
      language: series.language,
      url: series.url,
      year: series.year ?? '',
      month: series.month ?? '',
      day: series.day ?? '',
      translated: series.translated,
      black_and_white: series.black_and_white,
    });
    setEditing(true);
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      await api.updateSeries(seriesId, {
        ...draft,
        year: draft.year === '' ? null : Number(draft.year),
        month: draft.month === '' ? null : Number(draft.month),
        day: draft.day === '' ? null : Number(draft.day),
      });
      setEditing(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleDirection = async () => {
    const next = series.reading_direction === 'rtl' ? 'ltr' : 'rtl';
    await api.updateSeries(seriesId, { reading_direction: next });
    load();
  };

  const handleDelete = async (deleteFiles) => {
    await api.deleteSeries(seriesId, deleteFiles);
    navigate('/');
  };

  const nextUnreadChapter =
    series.chapters.find((c) => !c.finished) || series.chapters[series.chapters.length - 1];

  return (
    <div className="detail-page">
      <header className="detail-header">
        <button className="icon-btn" onClick={() => navigate('/')}>
          <BackIcon width={18} height={18} />
        </button>
        <span className="detail-header-title">{series.title}</span>
      </header>

      <div className="detail-body">
        <div className="detail-cover-col">
          <div className="detail-cover-wrap">
            <img src={api.coverUrl(series.id, 500)} alt="" className="detail-cover" />
          </div>
          <button className="ghost-btn full-width" onClick={() => setShowCoverPicker(true)}>
            Choose cover
          </button>

          {nextUnreadChapter && (
            <button
              className="primary-btn full-width"
              onClick={() => navigate(`/read/${nextUnreadChapter.id}`)}
            >
              <BookIcon width={16} height={16} />
              {series.chapters.every((c) => !c.finished && c.last_page_read === 0)
                ? (series.is_oneshot ? 'Read' : 'Start reading')
                : 'Continue reading'}
            </button>
          )}

          <button className="ghost-btn full-width" onClick={toggleDirection}>
            <AlignLeftRight width={15} height={15} />
            {series.reading_direction === 'rtl' ? 'Right to left' : 'Left to right'}
          </button>
        </div>

        <div className="detail-main-col">
          {!editing ? (
            <>
              <div className="detail-meta-header">
                <h1 className="detail-title">{series.title}</h1>
                <div className="detail-meta-actions">
                  <button className="icon-btn" onClick={startEdit} title="Edit metadata">
                    <EditIcon width={16} height={16} />
                  </button>
                  <button
                    className="icon-btn danger"
                    onClick={() => setConfirmDelete(true)}
                    title="Delete series"
                  >
                    <TrashIcon width={16} height={16} />
                  </button>
                </div>
              </div>

              <MetaGrid series={series} />

              {series.tags?.length > 0 && (
                <div className="tag-row">
                  {series.tags.map((t) => (
                    <span key={t} className="tag-chip">{t}</span>
                  ))}
                </div>
              )}

              {series.summary && <p className="detail-summary">{series.summary}</p>}
            </>
          ) : (
            <EditForm
              draft={draft}
              setDraft={setDraft}
              onSave={saveEdit}
              onCancel={() => setEditing(false)}
              saving={saving}
            />
          )}

          {!series.is_oneshot && (
            <div className="chapter-list">
              <h3 className="chapter-list-title mono">
                {series.chapters.length} chapters
              </h3>
              {series.chapters.map((c) => (
                <ChapterRow key={c.id} chapter={c} onClick={() => navigate(`/read/${c.id}`)} />
              ))}
            </div>
          )}
        </div>
      </div>

      {showCoverPicker && (
        <CoverPickerModal
          series={series}
          onClose={() => setShowCoverPicker(false)}
          onUpdated={() => { setShowCoverPicker(false); load(); }}
        />
      )}

      {confirmDelete && (
        <DeleteConfirm
          title={series.title}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

function MetaGrid({ series }) {
  const rows = [
    ['Series', series.series_name],
    ['Group', series.groups],
    ['Writer', series.writer],
    ['Characters', series.characters],
    ['Genre', series.genre],
    ['Language', series.language?.toUpperCase()],
    ['Translated', series.translated ? 'Yes' : 'No'],
    ['Color', series.black_and_white ? 'B&W' : 'Color'],
    ['Date', [series.year, series.month, series.day].filter(Boolean).join('-') || null],
  ].filter(([, v]) => v && v !== 'Unknown');

  if (rows.length === 0) return null;

  return (
    <div className="meta-grid mono">
      {rows.map(([label, value]) => (
        <div key={label} className="meta-row">
          <span className="meta-label">{label}</span>
          <span className="meta-value">{value}</span>
        </div>
      ))}
    </div>
  );
}

function ChapterRow({ chapter, onClick }) {
  const progressPct = chapter.page_count
    ? Math.min(100, Math.round(((chapter.last_page_read + 1) / chapter.page_count) * 100))
    : 0;

  return (
    <button className="chapter-row" onClick={onClick}>
      <span className={`chapter-status ${chapter.finished ? 'done' : ''}`}>
        {chapter.finished ? <CheckIcon width={13} height={13} /> : null}
      </span>
      <span className="chapter-name">{chapter.display_name}</span>
      <span className="chapter-pages mono">{chapter.page_count}p</span>
      {!chapter.finished && chapter.last_page_read > 0 && (
        <span className="chapter-progress-bar">
          <span className="chapter-progress-fill" style={{ width: `${progressPct}%` }} />
        </span>
      )}
    </button>
  );
}

function EditForm({ draft, setDraft, onSave, onCancel, saving }) {
  const set = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setDraft((d) => ({ ...d, [key]: val }));
  };

  return (
    <div className="edit-form">
      <label className="field-label">
        Title
        <input className="text-input" value={draft.title} onChange={set('title')} />
      </label>

      <div className="field-row">
        <label className="field-label">
          Series
          <input className="text-input" value={draft.series_name} onChange={set('series_name')} />
        </label>
        <label className="field-label">
          Group
          <input className="text-input" value={draft.groups} onChange={set('groups')} />
        </label>
      </div>

      <div className="field-row">
        <label className="field-label">
          Writer
          <input className="text-input" value={draft.writer} onChange={set('writer')} />
        </label>
        <label className="field-label">
          Characters
          <input className="text-input" value={draft.characters} onChange={set('characters')} />
        </label>
      </div>

      <label className="field-label">
        Tags (comma separated)
        <input className="text-input" value={draft.tags} onChange={set('tags')} />
      </label>

      <div className="field-row">
        <label className="field-label">
          Genre
          <input className="text-input" value={draft.genre} onChange={set('genre')} />
        </label>
        <label className="field-label">
          Language ISO
          <input className="text-input" value={draft.language} onChange={set('language')} />
        </label>
      </div>

      <div className="field-row three">
        <label className="field-label">
          Year
          <input className="text-input" type="number" value={draft.year} onChange={set('year')} />
        </label>
        <label className="field-label">
          Month
          <input className="text-input" type="number" value={draft.month} onChange={set('month')} />
        </label>
        <label className="field-label">
          Day
          <input className="text-input" type="number" value={draft.day} onChange={set('day')} />
        </label>
      </div>

      <label className="field-label">
        URL
        <input className="text-input" value={draft.url} onChange={set('url')} />
      </label>

      <div className="field-row">
        <label className="checkbox-row">
          <input type="checkbox" checked={draft.translated} onChange={set('translated')} />
          Translated
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={!draft.black_and_white} onChange={(e) =>
            setDraft((d) => ({ ...d, black_and_white: !e.target.checked }))
          } />
          Color
        </label>
      </div>

      <label className="field-label">
        Summary
        <textarea
          className="text-input textarea"
          value={draft.summary}
          onChange={set('summary')}
          rows={4}
        />
      </label>

      <div className="modal-actions">
        <button className="ghost-btn" onClick={onCancel}><XIcon width={14} height={14} /> Cancel</button>
        <button className="primary-btn" onClick={onSave} disabled={saving}>
          <CheckIcon width={14} height={14} /> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function DeleteConfirm({ title, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-panel small" onClick={(e) => e.stopPropagation()}>
        <h2>Delete "{title}"?</h2>
        <p className="delete-warning">
          This removes it from your library. You can also delete the files from disk.
        </p>
        <div className="modal-actions">
          <button className="ghost-btn" onClick={onCancel}>Cancel</button>
          <button className="ghost-btn danger" onClick={() => onConfirm(false)}>
            Remove from library
          </button>
          <button className="danger-btn" onClick={() => onConfirm(true)}>
            <TrashIcon width={14} height={14} /> Delete files too
          </button>
        </div>
      </div>
    </div>
  );
}
