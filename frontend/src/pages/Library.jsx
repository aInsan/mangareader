import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { SearchIcon, RefreshIcon, PlusIcon, BookIcon } from '../components/Icons';
import ImportModal from '../components/ImportModal';
import './Library.css';

export default function Library() {
  const [series, setSeries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('title');
  const [scanning, setScanning] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getLibrary(sort, query);
      setSeries(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [sort, query]);

  useEffect(() => {
    const t = setTimeout(load, query ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  const handleScan = async () => {
    setScanning(true);
    try {
      await api.scanLibrary();
      await load();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="library-page">
      <header className="library-header">
        <div className="library-header-title">
          <BookIcon width={24} height={24} />
          <h1>Manga</h1>
        </div>

        <div className="library-header-controls">
          <div className="search-box">
            <SearchIcon width={16} height={16} />
            <input
              placeholder="Search title, tags, writer…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select value={sort} onChange={(e) => setSort(e.target.value)} className="sort-select">
            <option value="title">Title</option>
            <option value="recent">Recently added</option>
            <option value="year">Year</option>
          </select>

          <button className="icon-btn" onClick={handleScan} disabled={scanning} title="Rescan library folder">
            <RefreshIcon width={18} height={18} className={scanning ? 'spin' : ''} />
          </button>

          <button className="primary-btn" onClick={() => setShowImport(true)}>
            <PlusIcon width={16} height={16} />
            Import
          </button>
        </div>
      </header>

      <main className="library-grid-wrap">
        {loading ? (
          <div className="grid-skeleton">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="cover-skeleton" />
            ))}
          </div>
        ) : series.length === 0 ? (
          <EmptyState query={query} onImport={() => setShowImport(true)} />
        ) : (
          <div className="library-grid">
            {series.map((s) => (
              <SeriesCard key={s.id} series={s} onClick={() => navigate(`/series/${s.id}`)} />
            ))}
          </div>
        )}
      </main>

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImported={() => {
            setShowImport(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function SeriesCard({ series, onClick }) {
  const { finished_chapters, total_chapters } = series.progress;
  const complete = total_chapters > 0 && finished_chapters === total_chapters;

  return (
    <button className="series-card" onClick={onClick}>
      <div className="series-cover-wrap">
        <img
          src={api.coverUrl(series.id)}
          alt=""
          loading="lazy"
          className="series-cover"
          onError={(e) => { e.target.style.visibility = 'hidden'; }}
        />
        {series.is_oneshot && <span className="oneshot-badge">One-shot</span>}
        {!series.is_oneshot && (
          <div className="spine-progress" title={`${finished_chapters}/${total_chapters} chapters`}>
            {Array.from({ length: Math.min(total_chapters, 20) }).map((_, i) => (
              <span
                key={i}
                className={`spine ${i < finished_chapters ? 'spine-read' : ''}`}
              />
            ))}
          </div>
        )}
        {complete && <span className="complete-check">✓</span>}
      </div>
      <div className="series-card-title">{series.title}</div>
      {series.writer && <div className="series-card-sub mono">{series.writer}</div>}
    </button>
  );
}

function EmptyState({ query, onImport }) {
  if (query) {
    return (
      <div className="empty-state">
        <p>No matches for "{query}".</p>
      </div>
    );
  }
  return (
    <div className="empty-state">
      <BookIcon width={40} height={40} />
      <h2>Your library is empty</h2>
      <p>Import a CBZ, ZIP, or folder of images to get started.</p>
      <button className="primary-btn" onClick={onImport}>
        <PlusIcon width={16} height={16} />
        Import manga
      </button>
    </div>
  );
}
