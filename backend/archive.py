"""Unified access layer for CBZ, ZIP, and loose-image-folder 'chapters'.

A chapter is either:
  - a .cbz or .zip file containing images (+ optional ComicInfo.xml)
  - a directory containing image files directly
"""
import os
import zipfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Optional

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}


@dataclass
class ComicInfo:
    manga: str = ""
    title: str = ""
    summary: str = ""
    page_count: int = 0
    url: str = ""
    gallery_id: str = ""
    genre: str = ""
    black_and_white: bool = True
    year: Optional[int] = None
    month: Optional[int] = None
    day: Optional[int] = None
    series: str = ""
    groups: str = ""
    characters: str = ""
    tags: str = ""
    writer: str = ""
    translated: bool = False
    language_iso: str = ""


def _yn(val: Optional[str]) -> bool:
    return (val or "").strip().lower() in ("yes", "true", "1")


def parse_comicinfo_bytes(data: bytes) -> ComicInfo:
    root = ET.fromstring(data)

    def get(tag: str) -> str:
        el = root.find(tag)
        return (el.text or "").strip() if el is not None and el.text else ""

    def get_int(tag: str) -> Optional[int]:
        v = get(tag)
        try:
            return int(v) if v else None
        except ValueError:
            return None

    return ComicInfo(
        manga=get("Manga"),
        title=get("Title"),
        summary=get("Summary"),
        page_count=get_int("PageCount") or 0,
        url=get("URL"),
        gallery_id=get("GalleryId"),
        genre=get("Genre"),
        black_and_white=_yn(get("BlackAndWhite")),
        year=get_int("Year"),
        month=get_int("Month"),
        day=get_int("Day"),
        series=get("Series"),
        groups=get("Groups"),
        characters=get("Characters"),
        tags=get("Tags"),
        writer=get("Writer"),
        translated=_yn(get("Translated")),
        language_iso=get("LanguageISO"),
    )


def is_archive(path: str) -> bool:
    return path.lower().endswith((".cbz", ".zip"))


def is_chapter_source(path: str) -> bool:
    """True if `path` is something we can treat as a chapter: an archive
    file, or a directory that directly contains image files."""
    if os.path.isfile(path) and is_archive(path):
        return True
    if os.path.isdir(path):
        try:
            for entry in os.listdir(path):
                if os.path.splitext(entry)[1].lower() in IMAGE_EXTS:
                    return True
        except OSError:
            return False
    return False


def list_pages(chapter_path: str) -> list[str]:
    """Return a sorted list of page identifiers for a chapter.
    For archives: names within the zip. For folders: filenames."""
    if is_archive(chapter_path):
        with zipfile.ZipFile(chapter_path) as zf:
            names = [
                n for n in zf.namelist()
                if os.path.splitext(n)[1].lower() in IMAGE_EXTS
                and not n.startswith("__MACOSX")
            ]
        return sorted(names, key=_natural_key)
    else:
        names = [
            n for n in os.listdir(chapter_path)
            if os.path.splitext(n)[1].lower() in IMAGE_EXTS
        ]
        return sorted(names, key=_natural_key)


def read_page(chapter_path: str, page_name: str) -> bytes:
    if is_archive(chapter_path):
        with zipfile.ZipFile(chapter_path) as zf:
            return zf.read(page_name)
    else:
        with open(os.path.join(chapter_path, page_name), "rb") as f:
            return f.read()


def read_comicinfo(chapter_path: str) -> Optional[ComicInfo]:
    """Look for ComicInfo.xml inside an archive, or alongside a loose folder."""
    if is_archive(chapter_path):
        try:
            with zipfile.ZipFile(chapter_path) as zf:
                for n in zf.namelist():
                    if os.path.basename(n).lower() == "comicinfo.xml":
                        return parse_comicinfo_bytes(zf.read(n))
        except (zipfile.BadZipFile, OSError):
            return None
    else:
        xml_path = os.path.join(chapter_path, "ComicInfo.xml")
        if os.path.isfile(xml_path):
            with open(xml_path, "rb") as f:
                return parse_comicinfo_bytes(f.read())
    return None


def _natural_key(s: str):
    """Sort key that handles embedded numbers naturally (page2 < page10)."""
    import re
    return [
        int(tok) if tok.isdigit() else tok.lower()
        for tok in re.split(r"(\d+)", s)
    ]
