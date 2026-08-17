import { HashRouter, Routes, Route } from 'react-router-dom';
import Library from './pages/Library';
import SeriesDetail from './pages/SeriesDetail';
import Reader from './pages/Reader';

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Library />} />
        <Route path="/series/:seriesId" element={<SeriesDetail />} />
        <Route path="/read/:chapterId" element={<Reader />} />
      </Routes>
    </HashRouter>
  );
}
