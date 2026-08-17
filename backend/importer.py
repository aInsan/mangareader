"""Handles importing new manga into the managed library folder.

Rules (per user spec):
  - One-shot / doujin: ~/Manga/{Title}/{Title}.cbz
  - Series (multiple files uploaded together): ~/Manga/{Series}/{Chapter N}.cbz
"""
import os
import re
import shutil

INVALID_CHARS_RE = re.compile(r'[/\\:*?"<>|]')


def sanitize_folder_name(name: str) -> str:
    name = INVALID_CHARS_RE.sub("_", name).strip()
    name = re.sub(r"\s+", " ", name)
    return name[:180] if len(name) > 180 else name


def guess_title_from_filename(filename: str) -> str:
    return os.path.splitext(filename)[0]


def import_files(
    library_root: str,
    saved_temp_paths: list[str],
    original_filenames: list[str],
    series_title: str,
    as_series: bool,
) -> dict:
    """Copy already-saved-to-disk temp files into the organized library.

    saved_temp_paths: paths of uploaded files sitting in a temp location
    original_filenames: their original names (for chapter naming/detection)
    series_title: destination folder name (title for one-shot, series name for series)
    as_series: if True, treat multiple files as sequential chapters; if False
               and there's a single file, treat as a one-shot.
    """
    folder_name = sanitize_folder_name(series_title)
    dest_dir = os.path.join(library_root, folder_name)
    os.makedirs(dest_dir, exist_ok=True)

    imported = []

    if not as_series and len(saved_temp_paths) == 1:
        # One-shot: rename to match the title, keep original extension.
        src = saved_temp_paths[0]
        ext = os.path.splitext(original_filenames[0])[1] or ".cbz"
        dest_name = f"{folder_name}{ext}"
        dest_path = os.path.join(dest_dir, dest_name)
        dest_path = _dedupe_path(dest_path)
        shutil.move(src, dest_path)
        imported.append(dest_path)
    else:
        # Series: keep meaningful original filenames (chapter numbers etc),
        # sanitized, inside the series folder.
        for src, orig_name in zip(saved_temp_paths, original_filenames):
            safe_name = sanitize_folder_name(orig_name)
            dest_path = os.path.join(dest_dir, safe_name)
            dest_path = _dedupe_path(dest_path)
            shutil.move(src, dest_path)
            imported.append(dest_path)

    return {"dest_dir": dest_dir, "imported_files": imported}


def _dedupe_path(path: str) -> str:
    if not os.path.exists(path):
        return path
    base, ext = os.path.splitext(path)
    n = 2
    while os.path.exists(f"{base} ({n}){ext}"):
        n += 1
    return f"{base} ({n}){ext}"


def suggest_series_title(original_filenames: list[str]) -> str:
    """Best-effort guess at a series/title name from a batch of filenames,
    using ComicInfo.xml Series field if any file has one, else the longest
    common filename prefix, else the first filename."""
    if len(original_filenames) == 1:
        return guess_title_from_filename(original_filenames[0])

    # Strip chapter-number-ish suffixes to find a common series stem.
    stems = []
    for f in original_filenames:
        name = os.path.splitext(f)[0]
        name = re.sub(r"(?:ch(?:apter)?|c|vol(?:ume)?|v)[\s._-]*\d+(\.\d+)?", "", name, flags=re.IGNORECASE)
        stems.append(name.strip(" -_."))
    common = os.path.commonprefix(stems).strip(" -_.")
    return common if len(common) > 2 else stems[0]
