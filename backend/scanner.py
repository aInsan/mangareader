"""Scans the library root and syncs the SQLite database with what's on disk.

Folder convention (per user spec):
  ~/Manga/{Title}/Title.cbz              -> one-shot (single chapter file)
  ~/Manga/{Series}/Chapter 1.cbz, ...    -> series (multiple chapter files)
"""
import os
import re
from datetime import datetime

from sqlalchemy.orm import Session

import archive
from models import Series, Chapter

CHAPTER_NUM_RE = re.compile(
    r"(?:ch(?:apter)?|c)[\s._-]*(\d+(?:\.\d+)?)", re.IGNORECASE
)
LEADING_NUM_RE = re.compile(r"(\d+(?:\.\d+)?)")


def _extract_chapter_number(filename: str) -> str:
    name = os.path.splitext(filename)[0]
    m = CHAPTER_NUM_RE.search(name)
    if m:
        return m.group(1)
    m = LEADING_NUM_RE.search(name)
    if m:
        return m.group(1)
    return ""


def _sort_key_for_chapter(filename: str, num: str):
    if num:
        try:
            return (0, float(num))
        except ValueError:
            pass
    return (1, archive._natural_key(filename))


def scan_library(db: Session, library_root: str) -> dict:
    """Walk library_root/*/ as series folders. Each direct child that is a
    chapter-source (archive or image folder) becomes a Chapter.
    Returns a summary dict of what changed."""
    added_series = 0
    added_chapters = 0
    removed_series = 0
    removed_chapters = 0

    if not os.path.isdir(library_root):
        os.makedirs(library_root, exist_ok=True)

    existing_series = {s.folder_path: s for s in db.query(Series).all()}
    seen_series_paths = set()

    for entry in sorted(os.listdir(library_root)):
        series_path = os.path.join(library_root, entry)
        if not os.path.isdir(series_path):
            continue

        chapter_sources = []
        for child in sorted(os.listdir(series_path)):
            child_path = os.path.join(series_path, child)
            if archive.is_chapter_source(child_path):
                chapter_sources.append(child_path)

        if not chapter_sources:
            continue

        seen_series_paths.add(series_path)
        is_oneshot = len(chapter_sources) == 1

        series = existing_series.get(series_path)
        if series is None:
            series = Series(
                title=entry,
                folder_path=series_path,
                is_oneshot=is_oneshot,
                date_added=datetime.utcnow(),
            )
            db.add(series)
            db.flush()
            added_series += 1
        else:
            series.is_oneshot = is_oneshot

        # Try to enrich metadata from the first chapter's ComicInfo.xml,
        # but only fill fields that are still empty (don't clobber user edits).
        first_info = archive.read_comicinfo(chapter_sources[0])
        if first_info:
            _apply_comicinfo_if_empty(series, first_info)

        existing_chapters = {c.file_path: c for c in series.chapters}
        seen_chapter_paths = set()

        chapter_sources.sort(
            key=lambda p: _sort_key_for_chapter(
                os.path.basename(p), _extract_chapter_number(os.path.basename(p))
            )
        )

        for order, chapter_path in enumerate(chapter_sources):
            seen_chapter_paths.add(chapter_path)
            fname = os.path.basename(chapter_path)
            chapter = existing_chapters.get(chapter_path)

            if chapter is None:
                pages = archive.list_pages(chapter_path)
                display_name = (
                    series.title if is_oneshot
                    else os.path.splitext(fname)[0]
                )
                chapter = Chapter(
                    series_id=series.id,
                    file_path=chapter_path,
                    display_name=display_name,
                    chapter_number=_extract_chapter_number(fname),
                    sort_order=order,
                    page_count=len(pages),
                )
                db.add(chapter)
                added_chapters += 1
            else:
                chapter.sort_order = order

        for path, chapter in existing_chapters.items():
            if path not in seen_chapter_paths:
                db.delete(chapter)
                removed_chapters += 1

        db.flush()
        db.refresh(series)  # ensure series.chapters reflects newly-added rows

        if not series.cover_path and series.chapters:
            first_chapter = min(series.chapters, key=lambda c: c.sort_order)
            series.cover_path = f"auto:{first_chapter.id}:0"

    for path, series in existing_series.items():
        if path not in seen_series_paths:
            db.delete(series)
            removed_series += 1

    db.commit()
    return {
        "added_series": added_series,
        "added_chapters": added_chapters,
        "removed_series": removed_series,
        "removed_chapters": removed_chapters,
    }


def _apply_comicinfo_if_empty(series: Series, info: archive.ComicInfo):
    if not series.summary and info.summary:
        series.summary = info.summary
    if not series.series_name and info.series:
        series.series_name = info.series
    if not series.groups and info.groups:
        series.groups = info.groups
    if not series.writer and info.writer:
        series.writer = info.writer
    if not series.characters and info.characters:
        series.characters = info.characters
    if not series.tags and info.tags:
        series.tags = info.tags
    if not series.genre and info.genre:
        series.genre = info.genre
    if not series.language and info.language_iso:
        series.language = info.language_iso
    if not series.url and info.url:
        series.url = info.url
    if series.year is None and info.year:
        series.year = info.year
    if series.month is None and info.month:
        series.month = info.month
    if series.day is None and info.day:
        series.day = info.day
    series.translated = series.translated or info.translated
    series.black_and_white = info.black_and_white
