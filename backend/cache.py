"""Simple disk cache for decoded page bytes, keyed by chapter path + page name.

Archives get re-opened per request otherwise, which is fine for small CBZs,
but caching avoids repeated zip-seeks when flipping back and forth, and lets
us serve pre-warmed pages instantly during preloading.
"""
import hashlib
import os

import archive


class PageCache:
    def __init__(self, cache_dir: str, max_bytes: int = 500 * 1024 * 1024):
        self.cache_dir = cache_dir
        self.max_bytes = max_bytes
        os.makedirs(cache_dir, exist_ok=True)

    def _key(self, chapter_path: str, page_name: str) -> str:
        raw = f"{chapter_path}::{page_name}".encode("utf-8")
        return hashlib.sha1(raw).hexdigest()

    def _path_for(self, chapter_path: str, page_name: str) -> str:
        key = self._key(chapter_path, page_name)
        # shard into subdirs to avoid one giant flat directory
        return os.path.join(self.cache_dir, key[:2], key)

    def get_or_read(self, chapter_path: str, page_name: str) -> bytes:
        cached_path = self._path_for(chapter_path, page_name)
        if os.path.isfile(cached_path):
            with open(cached_path, "rb") as f:
                return f.read()

        data = archive.read_page(chapter_path, page_name)
        os.makedirs(os.path.dirname(cached_path), exist_ok=True)
        try:
            with open(cached_path, "wb") as f:
                f.write(data)
        except OSError:
            pass  # cache write failures shouldn't break serving the page
        return data

    def warm(self, chapter_path: str, page_names: list[str]):
        """Pre-populate cache for a list of pages (used for preloading
        upcoming pages/chapters in the background)."""
        for name in page_names:
            try:
                self.get_or_read(chapter_path, name)
            except Exception:
                continue

    def current_size(self) -> int:
        total = 0
        for root, _, files in os.walk(self.cache_dir):
            for f in files:
                try:
                    total += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
        return total

    def evict_if_needed(self):
        """Very simple LRU-ish eviction based on mtime, run occasionally."""
        if self.current_size() <= self.max_bytes:
            return
        entries = []
        for root, _, files in os.walk(self.cache_dir):
            for f in files:
                p = os.path.join(root, f)
                try:
                    entries.append((os.path.getmtime(p), os.path.getsize(p), p))
                except OSError:
                    continue
        entries.sort()  # oldest first
        total = sum(e[1] for e in entries)
        for mtime, size, p in entries:
            if total <= self.max_bytes:
                break
            try:
                os.remove(p)
                total -= size
            except OSError:
                pass
