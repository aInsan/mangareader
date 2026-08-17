# Manga Reader

A local-first manga library manager and reader. FastAPI backend + React
frontend, single process in production, runs as a browser app-window.

## Quick start

```
./setup.sh      # one-time: venv, npm install, frontend build
./launch.sh      # starts the server (if not running) and opens the app window
./stop.sh        # stops the background server
```

By default your library lives at `~/Manga`. Override with:

```
export MANGA_LIBRARY_ROOT=/path/to/your/manga
export MANGA_DATA_DIR=~/.local/share/mangareader   # DB + cache + covers
```

Put these in your fish config (`~/.config/fish/config.fish`) if you want a
non-default location permanently:

```fish
set -gx MANGA_LIBRARY_ROOT /path/to/your/manga
```

## Desktop launcher

`setup.sh` offers to install this automatically (patches the `Exec=` path
to match wherever you cloned this, then copies it to
`~/.local/share/applications/`). If you skipped that prompt or moved the
folder afterward, you can redo it manually:

```
sed -i "s|^Exec=.*|Exec=$(pwd)/launch.sh|" mangareader.desktop
cp mangareader.desktop ~/.local/share/applications/
```

It should then show up in your niri/app launcher as "Manga Reader".

`launch.sh` opens Chromium in `--app` mode for a clean, tab-free window on
Wayland. If you'd rather it use a different browser, edit the fallback order
near the bottom of `launch.sh`.

## Folder conventions

- **One-shots / doujins**: `~/Manga/{Title}/{Title}.cbz`
- **Series**: `~/Manga/{Series Name}/Chapter 1.cbz`, `Chapter 2.cbz`, etc.

A folder with exactly one chapter file is treated as a one-shot. A folder
with multiple chapter files is a series read in sequence, and the reader
will auto-advance to the next chapter when you finish one.

Chapter files can be `.cbz`, `.zip`, or a plain folder of images (no
archive needed) — all three are supported transparently.

## Importing

Use the Import button in the library view, or drop files onto it. Drop a
single file for a one-shot, or multiple files together for a series — the
app copies (not moves-from-original... actually it *moves* the temp upload,
your original stays wherever you downloaded it from) them into
`~/Manga/...` in the convention above, so you can safely delete the
original download afterward.

## ComicInfo.xml

If a chapter file contains a `ComicInfo.xml`, its metadata (title, summary,
tags, writer, characters, series, year/month/day, translated, language,
etc.) is read in automatically on scan and used to pre-fill the series'
metadata — but only for fields you haven't already edited by hand in the
app, so your manual edits are never clobbered by a rescan.

## Rescanning

Click the refresh icon in the library header any time you've added or
removed files directly on disk (outside the app's Import flow) and want the
library database to catch up.

## Architecture

```
backend/
  main.py       FastAPI app, all HTTP routes
  models.py     SQLAlchemy models (Series, Chapter) + SQLite setup
  scanner.py    Walks ~/Manga, syncs DB with what's on disk
  archive.py    Unified CBZ/ZIP/folder page access + ComicInfo.xml parsing
  importer.py   Copies uploaded files into the organized library structure
  cache.py      Disk cache for decoded page bytes, with preloading support

frontend/
  src/pages/Library.jsx        Grid view, search, sort, import, rescan
  src/pages/SeriesDetail.jsx   Chapter list, metadata editor, cover picker
  src/pages/Reader.jsx         Paged reader: LTR/RTL, keyboard nav, preload,
                                progress tracking, auto-advance to next chapter
  src/components/              Shared UI: icons, modals
  src/lib/api.js                Thin fetch wrapper for the backend API
```

Data lives in `~/.local/share/mangareader/`:
- `library.db` — SQLite database (series/chapter metadata, reading progress)
- `page_cache/` — decoded page cache (auto-evicted past ~500MB)
- `covers/` — custom-uploaded cover images

## Reading controls

- Click left/right thirds of the page to turn pages (direction-aware);
  click the center to toggle the UI chrome.
- Arrow keys / A,D / Space also work.
- `R` toggles reading direction on the fly.
- `Esc` returns to the series page.
- The page slider at the bottom lets you jump anywhere in the chapter.

## Known limitations / things you may want to extend later

- RAR/CBR isn't supported (your collection is CBZ-heavy per your example,
  so this wasn't prioritized — `rarfile` is installed in the venv already
  if you want to wire it up in `archive.py`).
- No volume-level grouping (per your spec — chapters are flat within a
  series folder).
- No batch metadata editing across multiple series at once.
- Cover cache doesn't auto-invalidate if you replace a page image on disk
  without rescanning; a rescan or re-picking the cover fixes it.
