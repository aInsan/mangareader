import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { ChevronLeft, ChevronRight, XIcon, AlignLeftRight } from '../components/Icons';
import './Reader.css';

export default function Reader() {
  const { chapterId } = useParams();
  const navigate = useNavigate();

  const [series, setSeries] = useState(null);
  const [chapter, setChapter] = useState(null);
  const [pages, setPages] = useState([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [direction, setDirection] = useState('rtl');
  const [showChrome, setShowChrome] = useState(true);
  const [loading, setLoading] = useState(true);
  const [nextChapterId, setNextChapterId] = useState(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [prevPage, setPrevPage] = useState(null);
  const [slideDir, setSlideDir] = useState(1); // 1 = forward, -1 = backward
  const chromeTimer = useRef(null);
  const containerRef = useRef(null);

  // Load chapter + its parent series (for direction pref / title / auto-advance)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setImgLoaded(false);

    (async () => {
      const [pageData, context] = await Promise.all([
        api.getChapterPages(chapterId),
        api.getChapterContext(chapterId),
      ]);
      if (cancelled) return;

      setPages(pageData.pages);
      setSeries(context.series);
      setDirection(context.series.reading_direction || 'rtl');
      setChapter(context.chapter);
      setNextChapterId(context.next_chapter_id);
      setPageIndex(
        context.chapter.last_page_read && !context.chapter.finished
          ? context.chapter.last_page_read
          : 0
      );
      setLoading(false);
    })();

    return () => { cancelled = true; };
  }, [chapterId]);

  // Preload pages around current position + warm next chapter start
  useEffect(() => {
    if (!chapterId || pages.length === 0) return;
    api.preloadChapter(chapterId, pageIndex, 5).catch(() => {});
  }, [chapterId, pageIndex, pages.length]);

  // Persist progress as the reader moves through pages
  useEffect(() => {
    if (!chapterId || pages.length === 0) return;
    const finished = pageIndex >= pages.length - 1;
    api.updateProgress(chapterId, pageIndex, finished).catch(() => {});
  }, [chapterId, pageIndex, pages.length]);

  const goToPage = useCallback((idx, dir = 1) => {
    if (idx < 0) return;
    if (idx >= pages.length) {
      if (nextChapterId) {
        navigate(`/read/${nextChapterId}`, { replace: true });
      }
      return;
    }
    setPrevPage(pageIndex);
    setSlideDir(dir);
    setImgLoaded(false);
    setPageIndex(idx);
  }, [pages.length, nextChapterId, navigate, pageIndex]);

  const advance = useCallback(() => goToPage(pageIndex + 1, 1), [goToPage, pageIndex]);
  const retreat = useCallback(() => goToPage(pageIndex - 1, -1), [goToPage, pageIndex]);

  // In RTL manga reading, "next page" is visually to the left.
  const goRight = direction === 'rtl' ? retreat : advance;
  const goLeft = direction === 'rtl' ? advance : retreat;

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' || e.key === 'd') goRight();
      else if (e.key === 'ArrowLeft' || e.key === 'a') goLeft();
      else if (e.key === ' ') { e.preventDefault(); advance(); }
      else if (e.key === 'Escape') navigate(series ? `/series/${series.id}` : '/');
      else if (e.key === 'r') toggleDirection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goRight, goLeft, advance, navigate, series]);

  // Auto-hide chrome after inactivity
  const bumpChrome = useCallback(() => {
    setShowChrome(true);
    clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => setShowChrome(false), 2200);
  }, []);
  useEffect(() => {
    bumpChrome();
    return () => clearTimeout(chromeTimer.current);
  }, [bumpChrome, pageIndex]);

  const toggleDirection = async () => {
    const next = direction === 'rtl' ? 'ltr' : 'rtl';
    setDirection(next);
    if (series) await api.updateSeries(series.id, { reading_direction: next });
  };

  const handleClick = (e) => {
    const { left, width } = containerRef.current.getBoundingClientRect();
    const relX = (e.clientX - left) / width;
    if (relX < 0.35) goLeft();
    else if (relX > 0.65) goRight();
    else setShowChrome((s) => !s);
    bumpChrome();
  };

  if (loading) {
    return <div className="reader-loading">Loading chapter…</div>;
  }

  const totalPages = pages.length;

  return (
    <div
      className="reader-page"
      ref={containerRef}
      onClick={handleClick}
      onMouseMove={bumpChrome}
    >
      {totalPages > 0 && (
        <div className="reader-image-stage">
          {prevPage !== null && (
            <div
              className="reader-image slide-out"
              style={{ '--slide-to': `${slideDir * 100}%` }}
              onAnimationEnd={() => setPrevPage(null)}
            >
              <img src={api.pageImageUrl(chapterId, prevPage)} alt="" />
            </div>
          )}
          <div
            key={pageIndex}
            className={`reader-image ${prevPage !== null ? 'slide-in' : ''}`}
            style={{ '--slide-from': `${-slideDir * 100}%` }}
          >
            <img
              src={api.pageImageUrl(chapterId, pageIndex)}
              alt={`Page ${pageIndex + 1}`}
              onLoad={() => setImgLoaded(true)}
            />
          </div>
        </div>
      )}
      {!imgLoaded && <div className="reader-spinner" />}

      <div className={`reader-chrome reader-chrome-top ${showChrome ? '' : 'hidden'}`}>
        <button
          className="reader-icon-btn"
          onClick={(e) => { e.stopPropagation(); navigate(series ? `/series/${series.id}` : '/'); }}
        >
          <XIcon width={18} height={18} />
        </button>
        <div className="reader-title-block">
          <span className="reader-series-title">{series?.title}</span>
          {chapter && <span className="reader-chapter-title mono">{chapter.display_name}</span>}
        </div>
        <button
          className="reader-icon-btn"
          onClick={(e) => { e.stopPropagation(); toggleDirection(); }}
          title={direction === 'rtl' ? 'Right to left' : 'Left to right'}
        >
          <AlignLeftRight width={16} height={16} />
          <span className="reader-direction-label mono">{direction.toUpperCase()}</span>
        </button>
      </div>

      <div className={`reader-chrome reader-chrome-bottom ${showChrome ? '' : 'hidden'}`}>
        <button
          className="reader-nav-btn"
          onClick={(e) => { e.stopPropagation(); goLeft(); }}
          disabled={direction === 'rtl' ? pageIndex >= totalPages - 1 && !nextChapterId : pageIndex === 0}
        >
          <ChevronLeft width={18} height={18} />
        </button>

        <div className="reader-progress-track" onClick={(e) => e.stopPropagation()}>
          <input
            type="range"
            min={0}
            max={Math.max(totalPages - 1, 0)}
            value={direction === 'rtl' ? totalPages - 1 - pageIndex : pageIndex}
            onChange={(e) => {
              const raw = Number(e.target.value);
              const targetIdx = direction === 'rtl' ? totalPages - 1 - raw : raw;
              goToPage(targetIdx, targetIdx > pageIndex ? 1 : -1);
            }}
            className="reader-slider"
          />
          <span className="reader-page-count mono">
            {pageIndex + 1} / {totalPages}
          </span>
        </div>

        <button
          className="reader-nav-btn"
          onClick={(e) => { e.stopPropagation(); goRight(); }}
          disabled={direction === 'rtl' ? pageIndex === 0 : pageIndex >= totalPages - 1 && !nextChapterId}
        >
          <ChevronRight width={18} height={18} />
        </button>
      </div>
    </div>
  );
}

