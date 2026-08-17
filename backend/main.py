import io
import os
import shutil
import tempfile
import uuid
from typing import Optional

from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from PIL import Image

import archive
import importer
import scanner
from cache import PageCache
from models import Chapter, Series, get_session_factory, init_db

LIBRARY_ROOT = os.environ.get("MANGA_LIBRARY_ROOT", os.path.expanduser("~/Manga"))
DATA_DIR = os.environ.get("MANGA_DATA_DIR", os.path.expanduser("~/.local/share/mangareader"))
DB_PATH = os.path.join(DATA_DIR, "library.db")
CACHE_DIR = os.path.join(DATA_DIR, "page_cache")
COVERS_DIR = os.path.join(DATA_DIR, "covers")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(COVERS_DIR, exist_ok=True)

engine = init_db(DB_PATH)
SessionLocal = get_session_factory(engine)
page_cache = PageCache(CACHE_DIR)

app = FastAPI(title="Manga Reader")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ---------------------------------------------------------------- Library --

@app.post("/api/library/scan")
def scan_now():
    db = SessionLocal()
    try:
        result = scanner.scan_library(db, LIBRARY_ROOT)
        return result
    finally:
        db.close()


@app.get("/api/library")
def list_library(sort: str = "title", q: Optional[str] = None):
    db = SessionLocal()
    try:
        query = db.query(Series)
        if q:
            like = f"%{q}%"
            query = query.filter(
                (Series.title.ilike(like))
                | (Series.tags.ilike(like))
                | (Series.writer.ilike(like))
                | (Series.series_name.ilike(like))
            )
        series_list = query.all()

        if sort == "title":
            series_list.sort(key=lambda s: s.title.lower())
        elif sort == "recent":
            series_list.sort(key=lambda s: s.date_added, reverse=True)
        elif sort == "year":
            series_list.sort(key=lambda s: (s.year or 0), reverse=True)

        return [_series_summary(s) for s in series_list]
    finally:
        db.close()


@app.get("/api/series/{series_id}")
def get_series(series_id: int):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")
        return _series_detail(series)
    finally:
        db.close()


class MetadataUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    series_name: Optional[str] = None
    groups: Optional[str] = None
    writer: Optional[str] = None
    characters: Optional[str] = None
    tags: Optional[str] = None
    genre: Optional[str] = None
    language: Optional[str] = None
    translated: Optional[bool] = None
    black_and_white: Optional[bool] = None
    year: Optional[int] = None
    month: Optional[int] = None
    day: Optional[int] = None
    url: Optional[str] = None
    reading_direction: Optional[str] = None


@app.patch("/api/series/{series_id}")
def update_series(series_id: int, update: MetadataUpdate):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")
        data = update.dict(exclude_unset=True)
        for key, value in data.items():
            setattr(series, key, value)
        db.commit()
        return _series_detail(series)
    finally:
        db.close()


@app.delete("/api/series/{series_id}")
def delete_series(series_id: int, delete_files: bool = False):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")
        if delete_files and os.path.isdir(series.folder_path):
            shutil.rmtree(series.folder_path)
        db.delete(series)
        db.commit()
        return {"ok": True}
    finally:
        db.close()


# --------------------------------------------------------------- Chapters --

@app.get("/api/chapters/{chapter_id}/context")
def get_chapter_context(chapter_id: int):
    """Everything the reader needs for one chapter: the chapter itself,
    its parent series (for reading direction + title), and the next
    chapter id in sequence if there is one (for auto-advance)."""
    db = SessionLocal()
    try:
        chapter = db.query(Chapter).get(chapter_id)
        if not chapter:
            raise HTTPException(404, "Chapter not found")
        series = db.query(Series).get(chapter.series_id)

        next_chapter = (
            db.query(Chapter)
            .filter(
                Chapter.series_id == chapter.series_id,
                Chapter.sort_order > chapter.sort_order,
            )
            .order_by(Chapter.sort_order.asc())
            .first()
        )

        return {
            "series": _series_summary(series) | {
                "reading_direction": series.reading_direction,
                "folder_path": series.folder_path,
            },
            "chapter": {
                "id": chapter.id,
                "display_name": chapter.display_name,
                "chapter_number": chapter.chapter_number,
                "sort_order": chapter.sort_order,
                "page_count": chapter.page_count,
                "last_page_read": chapter.last_page_read,
                "finished": chapter.finished,
            },
            "next_chapter_id": next_chapter.id if next_chapter else None,
        }
    finally:
        db.close()


@app.get("/api/chapters/{chapter_id}/pages")
def get_chapter_pages(chapter_id: int):
    db = SessionLocal()
    try:
        chapter = db.query(Chapter).get(chapter_id)
        if not chapter:
            raise HTTPException(404, "Chapter not found")
        pages = archive.list_pages(chapter.file_path)
        return {"chapter_id": chapter.id, "pages": pages}
    finally:
        db.close()


@app.get("/api/chapters/{chapter_id}/page/{page_index}")
def get_page_image(chapter_id: int, page_index: int):
    db = SessionLocal()
    try:
        chapter = db.query(Chapter).get(chapter_id)
        if not chapter:
            raise HTTPException(404, "Chapter not found")
        pages = archive.list_pages(chapter.file_path)
        if page_index < 0 or page_index >= len(pages):
            raise HTTPException(404, "Page out of range")
        data = page_cache.get_or_read(chapter.file_path, pages[page_index])
        media_type = _guess_media_type(pages[page_index])
        return Response(content=data, media_type=media_type)
    finally:
        db.close()


@app.post("/api/chapters/{chapter_id}/preload")
def preload_chapter(chapter_id: int, around_page: int = 0, radius: int = 5):
    """Warm the cache for pages near the current reading position, plus
    kick off warming for the first few pages of the next chapter."""
    db = SessionLocal()
    try:
        chapter = db.query(Chapter).get(chapter_id)
        if not chapter:
            raise HTTPException(404, "Chapter not found")
        pages = archive.list_pages(chapter.file_path)
        lo = max(0, around_page - radius)
        hi = min(len(pages), around_page + radius + 1)
        page_cache.warm(chapter.file_path, pages[lo:hi])

        next_chapter = (
            db.query(Chapter)
            .filter(
                Chapter.series_id == chapter.series_id,
                Chapter.sort_order > chapter.sort_order,
            )
            .order_by(Chapter.sort_order.asc())
            .first()
        )
        if next_chapter:
            next_pages = archive.list_pages(next_chapter.file_path)
            page_cache.warm(next_chapter.file_path, next_pages[:3])

        return {"warmed": True}
    finally:
        db.close()


class ProgressUpdate(BaseModel):
    last_page_read: int
    finished: Optional[bool] = None


@app.patch("/api/chapters/{chapter_id}/progress")
def update_progress(chapter_id: int, update: ProgressUpdate):
    from datetime import datetime

    db = SessionLocal()
    try:
        chapter = db.query(Chapter).get(chapter_id)
        if not chapter:
            raise HTTPException(404, "Chapter not found")
        chapter.last_page_read = update.last_page_read
        if update.finished is not None:
            chapter.finished = update.finished
        chapter.last_read_at = datetime.utcnow()
        db.commit()
        return {"ok": True}
    finally:
        db.close()


# ------------------------------------------------------------------ Cover --

@app.get("/api/series/{series_id}/cover")
def get_cover(series_id: int, w: int = 400):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")

        cover_path = series.cover_path or ""
        if cover_path.startswith("custom:"):
            fname = cover_path.split(":", 1)[1]
            fpath = os.path.join(COVERS_DIR, fname)
            if os.path.isfile(fpath):
                with open(fpath, "rb") as f:
                    data = f.read()
                return _resized_response(data, w)

        if cover_path.startswith("auto:"):
            _, chap_id, page_idx = cover_path.split(":")
            chapter = db.query(Chapter).get(int(chap_id))
            if chapter:
                pages = archive.list_pages(chapter.file_path)
                idx = int(page_idx)
                if 0 <= idx < len(pages):
                    data = page_cache.get_or_read(chapter.file_path, pages[idx])
                    return _resized_response(data, w)

        raise HTTPException(404, "No cover available")
    finally:
        db.close()


class SetCoverFromPage(BaseModel):
    chapter_id: int
    page_index: int


@app.post("/api/series/{series_id}/cover/from-page")
def set_cover_from_page(series_id: int, body: SetCoverFromPage):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")
        series.cover_path = f"auto:{body.chapter_id}:{body.page_index}"
        db.commit()
        return {"ok": True}
    finally:
        db.close()


@app.post("/api/series/{series_id}/cover/upload")
async def upload_cover(series_id: int, file: UploadFile = File(...)):
    db = SessionLocal()
    try:
        series = db.query(Series).get(series_id)
        if not series:
            raise HTTPException(404, "Series not found")
        ext = os.path.splitext(file.filename or "cover.jpg")[1] or ".jpg"
        fname = f"{series_id}_{uuid.uuid4().hex[:8]}{ext}"
        fpath = os.path.join(COVERS_DIR, fname)
        with open(fpath, "wb") as f:
            f.write(await file.read())
        series.cover_path = f"custom:{fname}"
        db.commit()
        return {"ok": True}
    finally:
        db.close()


# ----------------------------------------------------------------- Import --

@app.post("/api/import")
async def import_manga(
    files: list[UploadFile] = File(...),
    series_title: str = Form(...),
    as_series: bool = Form(False),
):
    tmp_paths = []
    orig_names = []
    tmp_dir = tempfile.mkdtemp(prefix="mangaimport_")
    try:
        for f in files:
            safe_tmp = os.path.join(tmp_dir, f.filename or uuid.uuid4().hex)
            with open(safe_tmp, "wb") as out:
                out.write(await f.read())
            tmp_paths.append(safe_tmp)
            orig_names.append(f.filename or "unknown")

        result = importer.import_files(
            LIBRARY_ROOT, tmp_paths, orig_names, series_title, as_series
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    db = SessionLocal()
    try:
        scan_result = scanner.scan_library(db, LIBRARY_ROOT)
    finally:
        db.close()

    return {"import": result, "scan": scan_result}


@app.post("/api/import/suggest-title")
async def suggest_title(filenames: list[str]):
    return {"suggested": importer.suggest_series_title(filenames)}


# --------------------------------------------------------------- Settings --

@app.get("/api/settings")
def get_settings():
    return {"library_root": LIBRARY_ROOT}


# --------------------------------------------------------------- Helpers ---

def _series_summary(s: Series) -> dict:
    return {
        "id": s.id,
        "title": s.title,
        "is_oneshot": s.is_oneshot,
        "chapter_count": len(s.chapters),
        "tags": [t.strip() for t in (s.tags or "").split(",") if t.strip()],
        "writer": s.writer,
        "language": s.language,
        "year": s.year,
        "progress": _series_progress(s),
    }


def _series_progress(s: Series) -> dict:
    total = len(s.chapters)
    finished = sum(1 for c in s.chapters if c.finished)
    return {"finished_chapters": finished, "total_chapters": total}


def _series_detail(s: Series) -> dict:
    d = _series_summary(s)
    d.update({
        "folder_path": s.folder_path,
        "summary": s.summary,
        "series_name": s.series_name,
        "groups": s.groups,
        "characters": s.characters,
        "genre": s.genre,
        "translated": s.translated,
        "black_and_white": s.black_and_white,
        "month": s.month,
        "day": s.day,
        "url": s.url,
        "reading_direction": s.reading_direction,
        "chapters": [
            {
                "id": c.id,
                "display_name": c.display_name,
                "chapter_number": c.chapter_number,
                "sort_order": c.sort_order,
                "page_count": c.page_count,
                "last_page_read": c.last_page_read,
                "finished": c.finished,
            }
            for c in s.chapters
        ],
    })
    return d


def _guess_media_type(filename: str) -> str:
    ext = os.path.splitext(filename)[1].lower()
    return {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
        ".png": "image/png", ".webp": "image/webp",
        ".gif": "image/gif", ".bmp": "image/bmp",
    }.get(ext, "application/octet-stream")


def _resized_response(data: bytes, target_w: int) -> Response:
    try:
        img = Image.open(io.BytesIO(data))
        img = img.convert("RGB")
        if img.width > target_w:
            ratio = target_w / img.width
            img = img.resize((target_w, int(img.height * ratio)), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        return Response(content=buf.getvalue(), media_type="image/jpeg")
    except Exception:
        return Response(content=data, media_type="image/jpeg")


# ------------------------------------------------------- Frontend (static) --
# In production we serve the built React app directly from FastAPI, so the
# whole thing is a single process. This is mounted last so it doesn't shadow
# any /api/* route above. Falls back to index.html for client-side routing
# (the app uses HashRouter, so this mainly just serves index.html + assets).
_frontend_dist = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(_frontend_dist):
    app.mount("/", StaticFiles(directory=_frontend_dist, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8420)
