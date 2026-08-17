const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: options.body instanceof FormData
      ? undefined
      : { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch { /* ignore */ }
    throw new Error(detail);
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res;
}

export const api = {
  scanLibrary: () => request('/library/scan', { method: 'POST' }),
  getLibrary: (sort = 'title', q = '') =>
    request(`/library?sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
  getSeries: (id) => request(`/series/${id}`),
  updateSeries: (id, data) =>
    request(`/series/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSeries: (id, deleteFiles = false) =>
    request(`/series/${id}?delete_files=${deleteFiles}`, { method: 'DELETE' }),

  getChapterPages: (chapterId) => request(`/chapters/${chapterId}/pages`),
  getChapterContext: (chapterId) => request(`/chapters/${chapterId}/context`),
  pageImageUrl: (chapterId, pageIndex) =>
    `${BASE}/chapters/${chapterId}/page/${pageIndex}`,
  preloadChapter: (chapterId, aroundPage, radius = 5) =>
    request(`/chapters/${chapterId}/preload?around_page=${aroundPage}&radius=${radius}`, {
      method: 'POST',
    }),
  updateProgress: (chapterId, lastPageRead, finished) =>
    request(`/chapters/${chapterId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ last_page_read: lastPageRead, finished }),
    }),

  coverUrl: (seriesId, w = 400) => `${BASE}/series/${seriesId}/cover?w=${w}`,
  setCoverFromPage: (seriesId, chapterId, pageIndex) =>
    request(`/series/${seriesId}/cover/from-page`, {
      method: 'POST',
      body: JSON.stringify({ chapter_id: chapterId, page_index: pageIndex }),
    }),
  uploadCover: (seriesId, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request(`/series/${seriesId}/cover/upload`, { method: 'POST', body: fd });
  },

  importFiles: (files, seriesTitle, asSeries) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    fd.append('series_title', seriesTitle);
    fd.append('as_series', asSeries ? 'true' : 'false');
    return request('/import', { method: 'POST', body: fd });
  },

  getSettings: () => request('/settings'),
};
