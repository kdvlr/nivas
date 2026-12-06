import os
import re
import glob
import time
import sqlite3
import hashlib
import logging
import threading
from typing import Dict, Any, List, Optional, Tuple

from ..config import get_settings

logger = logging.getLogger(__name__)

SUPPORTED_EXTENSIONS = {".m4a", ".flac", ".mp3", ".aac", ".wav", ".alac", ".ogg", ".aiff", ".aif"}
ARTWORK_NAMES = {"cover.jpg", "cover.png", "cover.jpeg", "folder.jpg", "folder.png", "folder.jpeg", "albumart.jpg", "front.jpg", "front.png"}

_PROTECTED_ARTISTS = (
    "Crosby, Stills, Nash & Young",
    "Crosby, Stills & Nash",
    "Earth, Wind & Fire",
    "Emerson, Lake & Palmer",
    "Blood, Sweat & Tears",
    "Peter, Paul & Mary",
    "Daryl Hall & John Oates",
    "Tom Petty & the Heartbreakers",
    "Bruce Springsteen & the E Street Band",
    "Bob Marley & the Wailers",
    "Nick Cave & the Bad Seeds",
    "Sly & the Family Stone",
    "Hootie & the Blowfish",
    "Gladys Knight & the Pips",
    "Martha & the Vandellas",
    "Huey Lewis & the News",
    "KC & the Sunshine Band",
    "Echo & the Bunnymen",
    "Florence + the Machine",
    "Simon & Garfunkel",
    "Kool & the Gang",
    "Hall & Oates",
    "Mumford & Sons",
    "Iron & Wine",
    "She & Him",
    "Ike & Tina Turner",
    "Sonny & Cher",
    "Sam & Dave",
    "Brooks & Dunn",
    "Above & Beyond",
    "Chase & Status",
    "Macklemore & Ryan Lewis",
    "AC/DC",
)
_PROTECTED_RE = re.compile(
    "|".join(re.escape(name) for name in _PROTECTED_ARTISTS),
    re.IGNORECASE,
)
_FEAT_PAREN_RE = re.compile(r"[\(\[]\s*(?:feat\.?|ft\.?|featuring)\s+([^\)\]]+)[\)\]]", re.IGNORECASE)
_ARTIST_SPLIT_RE = re.compile(r"\s*(?:\||;|,|&|\b(?:feat|ft)\.(?=\s)|\b(?:feat|ft|featuring|with)\b|\/)\s*", re.IGNORECASE)
_CREDIT_PREFIX_RE = re.compile(r"^(?:Music|Lyrics|Composed\s+by|Music\s+by|Singers?|Vocals?)\s*:\s*", re.IGNORECASE)
_AR_RAHMAN_RE = re.compile(r"^a\.?\s*r\.?\s*r[ae]hman$", re.IGNORECASE)


def _canonicalize_artist(name: str) -> str:
    """Normalizes known artist aliases and strips credit prefixes (e.g., 'Music: A. R. Rahman' -> 'A.R. Rahman')."""
    if not name:
        return ""
    cleaned = _CREDIT_PREFIX_RE.sub("", name.strip()).strip(" \t\r\n()[]")
    if not cleaned:
        return ""
    if _AR_RAHMAN_RE.match(cleaned):
        return "A.R. Rahman"
    return cleaned


def _split_artists(raw: str) -> List[str]:
    """Split a multi-artist tag string into individual deduplicated canonical artist names."""
    if not raw:
        return []
    text = raw.strip()
    if not text:
        return []

    placeholders: Dict[str, str] = {}

    def _protect(match: re.Match) -> str:
        key = f"__ARTIST_PROT_{len(placeholders)}__"
        placeholders[key] = match.group(0)
        return key

    text = _PROTECTED_RE.sub(_protect, text)
    text = _FEAT_PAREN_RE.sub(r", \1", text)

    parts = _ARTIST_SPLIT_RE.split(text)
    seen = set()
    result: List[str] = []
    for part in parts:
        p = part.strip(" \t\r\n()[]")
        for key, orig in placeholders.items():
            if key in p:
                p = p.replace(key, orig)
        p = _canonicalize_artist(p)
        if not p:
            continue
        norm = p.casefold()
        if norm not in seen:
            seen.add(norm)
            result.append(p)
    return result

class LocalMusicService:
    def __init__(self, music_dir: Optional[str] = None, data_dir: Optional[str] = None):
        self.music_dir = music_dir or os.getenv("MUSIC_DIR", str(get_settings().music_dir))
        self.data_dir = data_dir or str(get_settings().data_dir)
        self.db_path = os.path.join(self.data_dir, "local_music.db")
        self.artwork_cache_dir = os.path.join(self.data_dir, "local_artwork_cache")
        os.makedirs(self.artwork_cache_dir, exist_ok=True)
        
        self._is_scanning = False
        self._last_scan_time = 0.0
        self._total_tracks = 0
        self._total_albums = 0
        self._total_artists = 0
        self._art_upgrade_lock = threading.Lock()
        self._art_upgrade_inflight: set[str] = set()
        
        self._init_db()
        self._update_counts()

    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS tracks (
                        id TEXT PRIMARY KEY,
                        file_path TEXT UNIQUE,
                        title TEXT,
                        artist TEXT,
                        album_artist TEXT,
                        composer TEXT,
                        album TEXT,
                        album_id TEXT,
                        track_number INTEGER,
                        disc_number INTEGER,
                        duration REAL,
                        year TEXT,
                        genre TEXT,
                        file_format TEXT,
                        file_size INTEGER,
                        mtime REAL,
                        has_artwork INTEGER
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS albums (
                        id TEXT PRIMARY KEY,
                        title TEXT,
                        artist TEXT,
                        year TEXT,
                        track_count INTEGER,
                        has_artwork INTEGER,
                        folder_path TEXT,
                        is_compilation INTEGER DEFAULT 0
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS track_artists (
                        track_id TEXT NOT NULL,
                        artist TEXT NOT NULL,
                        role TEXT NOT NULL DEFAULT 'artist',
                        PRIMARY KEY (track_id, artist, role)
                    )
                """)
                cursor.execute("""
                    CREATE TABLE IF NOT EXISTS artwork_upgrades (
                        album_id TEXT PRIMARY KEY,
                        status TEXT NOT NULL,
                        local_width INTEGER DEFAULT 0,
                        local_height INTEGER DEFAULT 0,
                        youtube_width INTEGER DEFAULT 0,
                        youtube_height INTEGER DEFAULT 0,
                        youtube_browse_id TEXT,
                        checked_at REAL
                    )
                """)
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album_id)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks(title)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_albums_artist ON albums(artist)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_albums_title ON albums(title)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_track_artists_artist ON track_artists(artist COLLATE NOCASE)")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_track_artists_track ON track_artists(track_id)")
                
                # Migrations for existing databases
                try:
                    cursor.execute("ALTER TABLE tracks ADD COLUMN album_artist TEXT")
                except Exception:
                    pass
                try:
                    cursor.execute("ALTER TABLE tracks ADD COLUMN composer TEXT")
                except Exception:
                    pass
                try:
                    cursor.execute("ALTER TABLE albums ADD COLUMN is_compilation INTEGER DEFAULT 0")
                except Exception:
                    pass
                try:
                    cursor.execute("ALTER TABLE albums ADD COLUMN file_format TEXT")
                except Exception:
                    pass
                try:
                    cursor.execute("""
                        UPDATE albums
                        SET file_format = (
                            SELECT GROUP_CONCAT(DISTINCT file_format)
                            FROM tracks
                            WHERE tracks.album_id = albums.id
                        )
                        WHERE file_format IS NULL OR file_format = ''
                    """)
                except Exception:
                    pass
                self._consolidate_artist_aliases(conn)
                conn.commit()
        except Exception as e:
            logger.error(f"Error initializing local music db: {e}")

    def _consolidate_artist_aliases(self, conn: sqlite3.Connection):
        """Consolidates known artist aliases (e.g. A.R. Rahman variants and pipe/credit-prefixed tags) in SQLite."""
        try:
            cursor = conn.cursor()
            # 1. Consolidate track_artists rows
            rows = cursor.execute("""
                SELECT track_id, artist, role FROM track_artists
                WHERE artist LIKE '%|%'
                   OR artist LIKE 'Music:%'
                   OR artist LIKE 'Lyrics:%'
                   OR artist LIKE '%rahman%'
                   OR artist LIKE '%rehman%'
            """).fetchall()
            to_delete = []
            to_insert = []
            for row in rows:
                tid, raw_artist, role = row[0], row[1], row[2]
                normalized = _split_artists(raw_artist)
                if normalized != [raw_artist]:
                    to_delete.append((tid, raw_artist, role))
                    for canon in normalized:
                        to_insert.append((tid, canon, role))
            if to_delete:
                cursor.executemany(
                    "DELETE FROM track_artists WHERE track_id = ? AND artist = ? AND role = ?",
                    to_delete,
                )
            if to_insert:
                cursor.executemany(
                    "INSERT OR IGNORE INTO track_artists (track_id, artist, role) VALUES (?, ?, ?)",
                    to_insert,
                )

            # 2. Consolidate single-value artist columns on tracks and albums
            for table, col in (
                ("tracks", "artist"),
                ("tracks", "album_artist"),
                ("tracks", "composer"),
                ("albums", "artist"),
            ):
                distinct_vals = cursor.execute(
                    f"SELECT DISTINCT {col} FROM {table} WHERE {col} LIKE '%rahman%' OR {col} LIKE '%rehman%'"
                ).fetchall()
                for (val,) in distinct_vals:
                    if not val or val == "A.R. Rahman":
                        continue
                    canon = _canonicalize_artist(val)
                    if canon == "A.R. Rahman":
                        cursor.execute(f"UPDATE {table} SET {col} = 'A.R. Rahman' WHERE {col} = ?", (val,))
        except Exception as e:
            logger.warning(f"Artist alias consolidation skipped: {e}")

    def _update_counts(self):
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT COUNT(*) FROM tracks")
                self._total_tracks = cursor.fetchone()[0]
                cursor.execute("SELECT COUNT(*) FROM albums")
                self._total_albums = cursor.fetchone()[0]
                cursor.execute("""
                    SELECT COUNT(DISTINCT artist) FROM (
                        SELECT artist FROM track_artists
                        UNION
                        SELECT COALESCE(NULLIF(album_artist, ''), artist) AS artist FROM tracks
                        WHERE NOT EXISTS (SELECT 1 FROM track_artists ta WHERE ta.track_id = tracks.id)
                    ) WHERE artist IS NOT NULL AND artist != ''
                """)
                self._total_artists = cursor.fetchone()[0]
        except Exception as e:
            logger.error(f"Error updating local music counts: {e}")

    def start_background_scan(
        self,
        only_if_empty: bool = False,
        force: bool = False,
        folder: Optional[str] = None,
    ):
        """Spawns an asynchronous background scan if not already scanning."""
        if self._is_scanning:
            return
        if only_if_empty and self._total_tracks > 0:
            logger.info(f"Local music database already indexed ({self._total_tracks} tracks, {self._total_albums} albums). Reusing scan index.")
            return
        threading.Thread(
            target=self.scan_library,
            kwargs={"folder": folder, "force": force},
            daemon=True,
            name="local-music-scanner",
        ).start()

    def scan_library(
        self,
        folder: Optional[str] = None,
        force: bool = False,
        max_workers: int = 8,
    ) -> Dict[str, Any]:
        """Scans the music directory (or a single subfolder) and populates SQLite index.

        Incremental by default: files whose (mtime, file_size) match SQLite skip
        mutagen parsing completely. New/modified files are parsed concurrently.
        """
        if self._is_scanning:
            return {"status": "already_scanning", "total_tracks": self._total_tracks}

        if not os.path.exists(self.music_dir):
            logger.info(f"Local music directory {self.music_dir} does not exist. Skipping scan.")
            return {"status": "directory_not_found", "path": self.music_dir}

        music_real = os.path.realpath(self.music_dir)
        scan_root = self.music_dir
        is_partial = False
        if folder:
            candidate = folder if os.path.isabs(folder) else os.path.join(self.music_dir, folder)
            cand_real = os.path.realpath(candidate)
            try:
                if os.path.commonpath([music_real, cand_real]) != music_real:
                    return {"status": "invalid_folder", "path": folder}
            except ValueError:
                return {"status": "invalid_folder", "path": folder}
            if not os.path.isdir(candidate):
                return {"status": "directory_not_found", "path": candidate}
            scan_root = os.path.normpath(candidate)
            is_partial = (cand_real != music_real)

        self._is_scanning = True
        lock_file = None
        try:
            import fcntl

            os.makedirs(self.data_dir, exist_ok=True)
            lock_path = os.path.join(self.data_dir, ".local_music_scan.lock")
            lock_file = open(lock_path, "w")
            try:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                lock_file.close()
                lock_file = None
                self._is_scanning = False
                return {"status": "already_scanning", "total_tracks": self._total_tracks}
        except ImportError:
            pass
        start_time = time.time()
        logger.info(
            "Starting local music scan in %s (force=%s, partial=%s, workers=%d)...",
            scan_root,
            force,
            is_partial,
            max_workers,
        )

        # Import mutagen dynamically
        try:
            import mutagen
        except ImportError:
            logger.warning("Mutagen is not installed. Scanning metadata via basic path heuristic.")
            mutagen = None

        from concurrent.futures import ThreadPoolExecutor, as_completed

        existing_by_path: Dict[str, Dict[str, Any]] = {}
        existing_album_comp: Dict[str, int] = {}
        if not force:
            try:
                with self._get_conn() as conn:
                    conn.row_factory = sqlite3.Row
                    cursor = conn.cursor()
                    if is_partial:
                        prefix = scan_root.rstrip(os.sep) + os.sep
                        cursor.execute(
                            "SELECT * FROM tracks WHERE file_path LIKE ?",
                            (prefix + "%",),
                        )
                    else:
                        cursor.execute("SELECT * FROM tracks")
                    for row in cursor.fetchall():
                        d = dict(row)
                        existing_by_path[d["file_path"]] = d
                    cursor.execute("SELECT id, is_compilation FROM albums")
                    for row in cursor.fetchall():
                        existing_album_comp[row["id"]] = int(row["is_compilation"] or 0)
            except Exception as e:
                logger.warning(f"Could not preload existing track cache (falling back to full parse): {e}")

        scanned_track_ids = set()
        album_map: Dict[str, Dict[str, Any]] = {}
        to_parse = []
        tracks_skipped = 0
        tracks_parsed = 0
        batch_size = 100
        uncommitted_tracks: List[Dict[str, Any]] = []

        def _fold_album(track_info: Dict[str, Any], folder_path: str):
            alb_id = track_info["album_id"]
            if alb_id not in album_map:
                album_map[alb_id] = {
                    "id": alb_id,
                    "title": track_info["album"],
                    "artist": track_info.get("album_artist") or track_info["artist"],
                    "year": track_info["year"],
                    "track_count": 0,
                    "has_artwork": track_info["has_artwork"],
                    "folder_path": folder_path,
                    "is_compilation": track_info.get(
                        "is_compilation", existing_album_comp.get(alb_id, 0)
                    ),
                    "formats": set(),
                }
            album_map[alb_id]["track_count"] += 1
            if track_info["has_artwork"]:
                album_map[alb_id]["has_artwork"] = 1
            if track_info.get("file_format"):
                album_map[alb_id]["formats"].add(track_info["file_format"])

        try:
            for root, dirs, files in os.walk(scan_root):
                # Exclude hidden and system directories (e.g. .AppleDouble, .Trashes)
                dirs[:] = [d for d in dirs if not d.startswith(".")]

                # Check for folder artwork ignoring hidden files
                folder_has_art = any(
                    not f.startswith(".") and (f.lower() in ARTWORK_NAMES or f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")))
                    for f in files
                )
                for file in files:
                    if file.startswith("."):
                        continue
                    ext = os.path.splitext(file)[1].lower()
                    if ext not in SUPPORTED_EXTENSIONS:
                        continue

                    full_path = os.path.join(root, file)
                    try:
                        stat = os.stat(full_path)
                        mtime = stat.st_mtime
                        file_size = stat.st_size
                    except OSError:
                        continue

                    cached = existing_by_path.get(full_path)
                    if (
                        cached is not None
                        and not force
                        and cached.get("file_size") == file_size
                        and abs((cached.get("mtime") or 0.0) - mtime) < 1e-3
                        and (not folder_has_art or cached.get("has_artwork") == 1)
                    ):
                        tracks_skipped += 1
                        scanned_track_ids.add(cached["id"])
                        _fold_album(cached, root)
                        continue

                    to_parse.append((full_path, file, root, ext, folder_has_art, file_size, mtime))

            if to_parse:
                def _parse_one(item):
                    full_path, file, root, ext, folder_has_art, file_size, mtime = item
                    track_info = self._extract_metadata(full_path, file, root, ext, mutagen, folder_has_art)
                    track_info["file_size"] = file_size
                    track_info["mtime"] = mtime
                    return track_info, root

                worker_count = max(1, min(max_workers, len(to_parse)))
                with ThreadPoolExecutor(max_workers=worker_count, thread_name_prefix="music-tag") as pool:
                    futures = [pool.submit(_parse_one, item) for item in to_parse]
                    for fut in as_completed(futures):
                        try:
                            track_info, root = fut.result()
                            tracks_parsed += 1
                            scanned_track_ids.add(track_info["id"])
                            uncommitted_tracks.append(track_info)
                            _fold_album(track_info, root)

                            if len(uncommitted_tracks) >= batch_size:
                                self._commit_track_batch(uncommitted_tracks)
                                uncommitted_tracks = []
                                if not is_partial:
                                    self._total_tracks = tracks_skipped + tracks_parsed
                                    self._total_albums = len(album_map)
                        except Exception as e:
                            logger.debug(f"Error parsing track during parallel scan: {e}")

            # Commit remaining newly parsed tracks
            if uncommitted_tracks:
                self._commit_track_batch(uncommitted_tracks)
                uncommitted_tracks = []

            # Save albums and clean up deleted files
            with self._get_conn() as conn:
                cursor = conn.cursor()
                album_rows = [
                    (
                        a["id"], a["title"], a["artist"], a["year"],
                        a["track_count"], a["has_artwork"], a["folder_path"],
                        a.get("is_compilation", 0),
                        "/".join(sorted(a.get("formats", []))) if a.get("formats") else ""
                    )
                    for a in album_map.values()
                ]
                if album_rows:
                    cursor.executemany("""
                        INSERT OR REPLACE INTO albums (
                            id, title, artist, year, track_count, has_artwork, folder_path, is_compilation, file_format
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, album_rows)

                # Clean up tracks no longer on disk (scoped to scan_root for partial scans)
                if is_partial:
                    prefix = scan_root.rstrip(os.sep) + os.sep
                    cursor.execute("SELECT id FROM tracks WHERE file_path LIKE ?", (prefix + "%",))
                    existing_ids = {row[0] for row in cursor.fetchall()}
                    deleted_ids = existing_ids - scanned_track_ids
                elif scanned_track_ids:
                    cursor.execute("SELECT id FROM tracks")
                    existing_ids = {row[0] for row in cursor.fetchall()}
                    deleted_ids = existing_ids - scanned_track_ids
                else:
                    deleted_ids = set()

                if deleted_ids:
                    logger.info(f"Pruning {len(deleted_ids)} deleted tracks from database.")
                    deleted_list = list(deleted_ids)
                    for chunk_start in range(0, len(deleted_list), 500):
                        chunk = deleted_list[chunk_start:chunk_start + 500]
                        placeholders = ','.join('?' for _ in chunk)
                        cursor.execute(f"DELETE FROM tracks WHERE id IN ({placeholders})", chunk)
                        cursor.execute(f"DELETE FROM track_artists WHERE track_id IN ({placeholders})", chunk)

                # Purge any dot-underscore or orphaned records
                cursor.execute("DELETE FROM tracks WHERE file_path LIKE '%/._%' OR file_path LIKE '%/.%'")
                cursor.execute("DELETE FROM track_artists WHERE track_id NOT IN (SELECT id FROM tracks)")
                cursor.execute("DELETE FROM albums WHERE id NOT IN (SELECT DISTINCT album_id FROM tracks)")

                conn.commit()

            self._last_scan_time = time.time()
            self._update_counts()
            elapsed = time.time() - start_time
            logger.info(
                "Local music scan complete in %.2fs: %d total (%d parsed, %d unchanged/skipped), %d albums, %d artists.",
                elapsed,
                tracks_skipped + tracks_parsed,
                tracks_parsed,
                tracks_skipped,
                self._total_albums,
                self._total_artists,
            )
            return {
                "status": "success",
                "tracks_scanned": tracks_skipped + tracks_parsed,
                "tracks_parsed": tracks_parsed,
                "tracks_skipped": tracks_skipped,
                "albums_scanned": len(album_map),
                "duration_seconds": elapsed,
            }
        except Exception as e:
            logger.error(f"Error during local music scan: {e}", exc_info=True)
            return {"status": "error", "message": str(e)}
        finally:
            if lock_file is not None:
                try:
                    import fcntl

                    fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
                except Exception:
                    pass
                lock_file.close()
            self._is_scanning = False

    def _commit_track_batch(self, tracks: List[Dict[str, Any]]):
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                track_rows = [
                    (
                        t["id"], t["file_path"], t["title"], t["artist"],
                        t.get("album_artist", t["artist"]), t.get("composer", ""), t["album"],
                        t["album_id"], t["track_number"], t["disc_number"], t["duration"],
                        t["year"], t["genre"], t["file_format"], t["file_size"], t["mtime"],
                        t["has_artwork"]
                    )
                    for t in tracks
                ]
                cursor.executemany("""
                    INSERT OR REPLACE INTO tracks (
                        id, file_path, title, artist, album_artist, composer, album, album_id,
                        track_number, disc_number, duration, year, genre,
                        file_format, file_size, mtime, has_artwork
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, track_rows)

                track_ids = [t["id"] for t in tracks]
                for chunk_start in range(0, len(track_ids), 500):
                    chunk = track_ids[chunk_start:chunk_start + 500]
                    cursor.execute(f"DELETE FROM track_artists WHERE track_id IN ({','.join('?' for _ in chunk)})", chunk)

                artist_rows = []
                for t in tracks:
                    tid = t["id"]
                    for a in _split_artists(t.get("artist", "")):
                        artist_rows.append((tid, a, "artist"))
                    for aa in _split_artists(t.get("album_artist", "")):
                        artist_rows.append((tid, aa, "album_artist"))
                    for comp in _split_artists(t.get("composer", "")):
                        artist_rows.append((tid, comp, "composer"))
                if artist_rows:
                    cursor.executemany(
                        "INSERT OR IGNORE INTO track_artists (track_id, artist, role) VALUES (?, ?, ?)",
                        artist_rows,
                    )
                conn.commit()
        except Exception as e:
            logger.error(f"Failed to commit track batch: {e}")

    def _extract_metadata(self, full_path: str, filename: str, folder_path: str, ext: str, mutagen_mod, folder_has_artwork: bool = False) -> Dict[str, Any]:
        """Extracts audio tags using Mutagen with safe heuristic fallbacks."""
        # Clean defaults from directory & filename structure
        base_name = os.path.splitext(filename)[0]
        # remove track number prefix like "01 - " or "01 " or "1-01 "
        clean_title = re.sub(r"^\d+[\s\-_]+", "", base_name)
        clean_title = re.sub(r"^\d+\-\d+[\s\-_]+", "", clean_title)

        folder_name = os.path.basename(folder_path)
        parent_folder_name = os.path.basename(os.path.dirname(folder_path))

        title = clean_title or base_name
        artist = parent_folder_name if parent_folder_name and parent_folder_name != os.path.basename(self.music_dir) else "Unknown Artist"
        album_artist = ""
        is_compilation = False
        album = folder_name or "Unknown Album"
        track_number = 0
        disc_number = 1
        duration = 0.0
        year = ""
        genre = ""
        has_artwork = 1 if folder_has_artwork else 0

        ext_clean = ext.lstrip(".").upper()
        if ext_clean in ("M4A", "MP4"):
            file_format = "M4A"
        elif ext_clean == "ALAC":
            file_format = "ALAC"
        elif ext_clean == "MP3":
            file_format = "MP3"
        elif ext_clean == "FLAC":
            file_format = "FLAC"
        elif ext_clean in ("AIF", "AIFF"):
            file_format = "AIFF"
        elif ext_clean == "WAV":
            file_format = "WAV"
        else:
            file_format = ext_clean

        composer = ""
        if mutagen_mod:
            try:
                if ext in (".m4a", ".alac", ".mp4"):
                    from mutagen.mp4 import MP4
                    audio = MP4(full_path)
                    if audio and audio.info:
                        if hasattr(audio.info, "length"):
                            duration = float(audio.info.length)
                        if hasattr(audio.info, "codec"):
                            c_str = str(audio.info.codec).lower()
                            if "alac" in c_str:
                                file_format = "ALAC"
                            else:
                                file_format = "M4A"
                    tags = audio.tags if audio else {}
                    if tags:
                        if "\xa9nam" in tags:
                            title = str(tags["\xa9nam"][0])
                        elif "title" in tags:
                            title = str(tags["title"][0])

                        if "\xa9ART" in tags:
                            artist = ", ".join(str(x).strip() for x in tags["\xa9ART"] if str(x).strip()) or artist
                        elif "artist" in tags:
                            artist = ", ".join(str(x).strip() for x in tags["artist"] if str(x).strip()) or artist

                        # iTunes Album Artist (aART)
                        if "aART" in tags:
                            album_artist = ", ".join(str(x).strip() for x in tags["aART"] if str(x).strip())
                        elif "albumartist" in tags:
                            album_artist = ", ".join(str(x).strip() for x in tags["albumartist"] if str(x).strip())

                        if "\xa9wrt" in tags:
                            composer = ", ".join(str(x).strip() for x in tags["\xa9wrt"] if str(x).strip())
                        elif "composer" in tags:
                            composer = ", ".join(str(x).strip() for x in tags["composer"] if str(x).strip())

                        # iTunes Compilation Flag (cpil)
                        if "cpil" in tags:
                            val = tags["cpil"]
                            if isinstance(val, (list, tuple)) and val:
                                is_compilation = bool(val[0])
                            elif isinstance(val, bool):
                                is_compilation = val
                            elif isinstance(val, (int, str)):
                                is_compilation = str(val).strip() in ("1", "True", "true")

                        if "\xa9alb" in tags:
                            album = str(tags["\xa9alb"][0])
                        elif "album" in tags:
                            album = str(tags["album"][0])

                        if "\xa9day" in tags:
                            year = str(tags["\xa9day"][0])[:4]
                        elif "date" in tags:
                            year = str(tags["date"][0])[:4]

                        if "trkn" in tags and tags["trkn"] and isinstance(tags["trkn"], (list, tuple)):
                            try:
                                track_number = int(tags["trkn"][0][0])
                            except Exception:
                                pass

                        if "disk" in tags and tags["disk"] and isinstance(tags["disk"], (list, tuple)):
                            try:
                                disc_number = int(tags["disk"][0][0])
                            except Exception:
                                pass

                        if "\xa9gen" in tags:
                            genre = str(tags["\xa9gen"][0])
                        elif "genre" in tags:
                            genre = str(tags["genre"][0])

                        if "covr" in tags and tags["covr"]:
                            has_artwork = 1
                elif ext == ".flac":
                    from mutagen.flac import FLAC
                    audio = FLAC(full_path)
                    if audio and audio.info and hasattr(audio.info, "length"):
                        duration = float(audio.info.length)
                    tags = audio.tags if audio else {}
                    if tags:
                        if "title" in tags:
                            title = str(tags["title"][0])
                        if "artist" in tags:
                            artist = ", ".join(str(x).strip() for x in tags["artist"] if str(x).strip()) or artist

                        # FLAC Album Artist & Compilation
                        for aak in ("albumartist", "album artist", "ALBUMARTIST", "ALBUM ARTIST", "album_artist"):
                            if aak in tags:
                                album_artist = ", ".join(str(x).strip() for x in tags[aak] if str(x).strip())
                                break
                        for ck in ("composer", "COMPOSER"):
                            if ck in tags:
                                composer = ", ".join(str(x).strip() for x in tags[ck] if str(x).strip())
                                break
                        for ck in ("compilation", "COMPILATION"):
                            if ck in tags:
                                is_compilation = str(tags[ck][0]).strip() in ("1", "True", "true")
                                break

                        for gk in ("genre", "GENRE", "Genre"):
                            if gk in tags:
                                genre = str(tags[gk][0])
                                break

                        if "album" in tags:
                            album = str(tags["album"][0])
                        if "date" in tags:
                            year = str(tags["date"][0])[:4]
                        elif "year" in tags:
                            year = str(tags["year"][0])[:4]
                        if "tracknumber" in tags:
                            try:
                                track_number = int(str(tags["tracknumber"][0]).split("/")[0])
                            except Exception:
                                pass
                    if audio and audio.pictures:
                        has_artwork = 1
                else:
                    audio = mutagen_mod.File(full_path)
                    if audio is not None:
                        if hasattr(audio, "info") and hasattr(audio.info, "length"):
                            duration = float(audio.info.length)
                        tags = audio.tags
                        if tags and hasattr(tags, "get"):
                            for t_k in ("TIT2", "title"):
                                if t_k in tags:
                                    title = str(tags[t_k])
                                    break
                            for a_k in ("TPE1", "artist"):
                                if a_k in tags:
                                    tag_val = tags[a_k]
                                    if hasattr(tag_val, "text") and tag_val.text:
                                        artist = ", ".join(str(x).strip() for x in tag_val.text if str(x).strip()) or artist
                                    else:
                                        artist = str(tag_val)
                                    break
                            for aa_k in ("TPE2", "albumartist", "ALBUMARTIST", "ALBUM ARTIST"):
                                if aa_k in tags:
                                    tag_val = tags[aa_k]
                                    if hasattr(tag_val, "text") and tag_val.text:
                                        album_artist = ", ".join(str(x).strip() for x in tag_val.text if str(x).strip())
                                    else:
                                        album_artist = str(tag_val)
                                    break
                            for c_k in ("TCOM", "composer", "COMPOSER"):
                                if c_k in tags:
                                    tag_val = tags[c_k]
                                    if hasattr(tag_val, "text") and tag_val.text:
                                        composer = ", ".join(str(x).strip() for x in tag_val.text if str(x).strip())
                                    else:
                                        composer = str(tag_val)
                                    break
                            for c_k in ("TCMP", "compilation", "COMPILATION"):
                                if c_k in tags:
                                    is_compilation = str(tags[c_k]).strip() in ("1", "True", "true")
                                    break
                            for g_k in ("TCON", "genre", "GENRE"):
                                if g_k in tags:
                                    genre = str(tags[g_k])
                                    break
                            for alb_k in ("TALB", "album"):
                                if alb_k in tags:
                                    album = str(tags[alb_k])
                                    break
                            for y_k in ("TDRC", "TYER", "date", "year"):
                                if y_k in tags:
                                    year = str(tags[y_k])[:4]
                                    break
                            trk_tag = tags.get("TRCK")
                            if trk_tag:
                                try:
                                    track_number = int(str(trk_tag).split("/")[0])
                                except ValueError:
                                    pass
                            if hasattr(tags, "getall") and tags.getall("APIC"):
                                has_artwork = 1
                            else:
                                for k in tags.keys():
                                    if str(k).startswith("APIC"):
                                        has_artwork = 1
                                        break
            except Exception as e:
                logger.debug(f"Error parsing mutagen tags for {full_path}: {e}")

        # Resolve album artist and compilation
        resolved_album_artist = album_artist.strip()
        if not resolved_album_artist:
            if is_compilation:
                resolved_album_artist = "Various Artists"
            else:
                resolved_album_artist = artist.strip()

        # Generate stable IDs
        if is_compilation or resolved_album_artist.lower() in ("various artists", "compilation", "soundtrack"):
            # Group compilation tracks by album title and folder
            album_norm = f"compilation_{folder_path.lower().strip()}_{album.lower().strip()}"
        else:
            album_norm = f"{resolved_album_artist.lower().strip()}_{album.lower().strip()}"
        album_id = "local_alb_" + hashlib.md5(album_norm.encode("utf-8")).hexdigest()[:12]

        track_norm = f"{full_path.lower()}"
        track_id = "local_trk_" + hashlib.md5(track_norm.encode("utf-8")).hexdigest()[:12]

        return {
            "id": track_id,
            "file_path": full_path,
            "title": title.strip(),
            "artist": artist.strip(),
            "album_artist": resolved_album_artist,
            "composer": composer.strip(),
            "album": album.strip(),
            "album_id": album_id,
            "track_number": track_number,
            "disc_number": disc_number,
            "duration": round(duration),
            "year": year.strip(),
            "genre": genre.strip(),
            "file_format": file_format,
            "has_artwork": 1 if has_artwork else 0,
            "is_compilation": 1 if is_compilation else 0,
        }

    def get_status(self) -> Dict[str, Any]:
        return {
            "isScanning": self._is_scanning,
            "lastScanTime": self._last_scan_time,
            "totalTracks": self._total_tracks,
            "totalAlbums": self._total_albums,
            "totalArtists": self._total_artists,
            "musicDir": self.music_dir,
            "isAvailable": os.path.exists(self.music_dir),
        }

    def search(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """Searches local library tracks, albums, and artists."""
        query = query.strip()
        if not query:
            return []

        pattern = f"%{query}%"
        results = []
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT * FROM tracks
                    WHERE title LIKE ? OR artist LIKE ? OR album LIKE ? OR album_artist LIKE ? OR composer LIKE ?
                       OR id IN (SELECT track_id FROM track_artists WHERE artist LIKE ?)
                    ORDER BY 
                        CASE 
                            WHEN title LIKE ? THEN 1
                            WHEN artist LIKE ? THEN 2
                            ELSE 3
                        END,
                        artist, album, disc_number, track_number
                    LIMIT ?
                """, (pattern, pattern, pattern, pattern, pattern, pattern, f"{query}%", f"{query}%", limit))
                
                for row in cursor.fetchall():
                    results.append(self._format_track_dict(row))
        except Exception as e:
            logger.error(f"Error searching local music: {e}")
        return results

    def search_albums(self, query: str, limit: int = 10) -> List[Dict[str, Any]]:
        """Searches local albums."""
        query = query.strip()
        if not query:
            return []

        pattern = f"%{query}%"
        results = []
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT * FROM albums
                    WHERE title LIKE ? OR artist LIKE ?
                    ORDER BY 
                        CASE WHEN title LIKE ? THEN 1 ELSE 2 END,
                        title
                    LIMIT ?
                """, (pattern, pattern, f"{query}%", limit))
                for row in cursor.fetchall():
                    results.append(self._format_album_dict(row))
        except Exception as e:
            logger.error(f"Error searching local albums: {e}")
        return results

    def get_artists(self) -> List[Dict[str, Any]]:
        """Returns list of artists with album and track counts."""
        artists = []
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT
                        MIN(artist_name) AS artist_name,
                        COUNT(DISTINCT album_id) AS album_count,
                        COUNT(DISTINCT track_id) AS track_count
                    FROM (
                        SELECT ta.artist AS artist_name, t.album_id AS album_id, ta.track_id AS track_id
                        FROM track_artists ta
                        JOIN tracks t ON t.id = ta.track_id
                        WHERE ta.artist IS NOT NULL AND ta.artist != ''
                        UNION ALL
                        SELECT COALESCE(NULLIF(album_artist, ''), artist) AS artist_name, album_id, id AS track_id
                        FROM tracks
                        WHERE NOT EXISTS (SELECT 1 FROM track_artists ta WHERE ta.track_id = tracks.id)
                          AND ((album_artist IS NOT NULL AND album_artist != '') OR (artist IS NOT NULL AND artist != ''))
                    )
                    GROUP BY artist_name COLLATE NOCASE
                    ORDER BY artist_name COLLATE NOCASE ASC
                """)
                for row in cursor.fetchall():
                    artists.append({
                        "artist": row["artist_name"],
                        "albumCount": row["album_count"],
                        "trackCount": row["track_count"],
                        "source": "local"
                    })
        except Exception as e:
            logger.error(f"Error fetching local artists: {e}")
        return artists

    def get_albums(self, artist: Optional[str] = None, genre: Optional[str] = None) -> List[Dict[str, Any]]:
        """Returns list of albums, optionally filtered by artist or genre."""
        albums = []
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                if artist:
                    cursor.execute("""
                        SELECT * FROM albums
                        WHERE artist = ? COLLATE NOCASE
                           OR id IN (
                               SELECT DISTINCT t.album_id FROM tracks t
                               WHERE t.artist = ? COLLATE NOCASE
                                  OR t.album_artist = ? COLLATE NOCASE
                                  OR t.composer = ? COLLATE NOCASE
                                  OR t.id IN (SELECT track_id FROM track_artists WHERE artist = ? COLLATE NOCASE)
                           )
                        ORDER BY year DESC, title COLLATE NOCASE ASC
                    """, (artist, artist, artist, artist, artist))
                elif genre:
                    cursor.execute("""
                        SELECT * FROM albums
                        WHERE id IN (SELECT DISTINCT album_id FROM tracks WHERE genre = ? COLLATE NOCASE)
                        ORDER BY year DESC, title COLLATE NOCASE ASC
                    """, (genre,))
                else:
                    cursor.execute("""
                        SELECT * FROM albums
                        ORDER BY title COLLATE NOCASE ASC
                    """)
                for row in cursor.fetchall():
                    albums.append(self._format_album_dict(row))

                # If albums table is empty, synthesize from tracks table
                if not albums:
                    if artist:
                        cursor.execute("""
                            SELECT album_id as id, album as title, COALESCE(NULLIF(album_artist, ''), artist) as artist, MAX(year) as year, COUNT(*) as track_count, MAX(has_artwork) as has_artwork, GROUP_CONCAT(DISTINCT file_format) as file_formats
                            FROM tracks
                            WHERE (artist = ? OR album_artist = ?) AND album IS NOT NULL AND album != ''
                            GROUP BY album_id, album, COALESCE(NULLIF(album_artist, ''), artist)
                            ORDER BY year DESC, title COLLATE NOCASE ASC
                        """, (artist, artist))
                    elif genre:
                        cursor.execute("""
                            SELECT album_id as id, album as title, COALESCE(NULLIF(album_artist, ''), artist) as artist, MAX(year) as year, COUNT(*) as track_count, MAX(has_artwork) as has_artwork, GROUP_CONCAT(DISTINCT file_format) as file_formats
                            FROM tracks
                            WHERE genre = ? COLLATE NOCASE AND album IS NOT NULL AND album != ''
                            GROUP BY album_id, album, COALESCE(NULLIF(album_artist, ''), artist)
                            ORDER BY year DESC, title COLLATE NOCASE ASC
                        """, (genre,))
                    else:
                        cursor.execute("""
                            SELECT album_id as id, album as title, COALESCE(NULLIF(album_artist, ''), artist) as artist, MAX(year) as year, COUNT(*) as track_count, MAX(has_artwork) as has_artwork, GROUP_CONCAT(DISTINCT file_format) as file_formats
                            FROM tracks
                            WHERE album IS NOT NULL AND album != ''
                            GROUP BY album_id, album, COALESCE(NULLIF(album_artist, ''), artist)
                            ORDER BY title COLLATE NOCASE ASC
                        """)
                    for row in cursor.fetchall():
                        albums.append(self._format_album_dict(row))
        except Exception as e:
            logger.error(f"Error fetching local albums: {e}")
        return albums

    def get_genres(self) -> List[Dict[str, Any]]:
        """Returns list of genres with album and track counts."""
        genres = []
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    SELECT genre, COUNT(DISTINCT album_id) as album_count, COUNT(*) as track_count
                    FROM tracks
                    WHERE genre IS NOT NULL AND TRIM(genre) != ''
                    GROUP BY genre
                    ORDER BY genre COLLATE NOCASE ASC
                """)
                for row in cursor.fetchall():
                    genres.append({
                        "genre": row["genre"].strip(),
                        "albumCount": row["album_count"],
                        "trackCount": row["track_count"],
                        "source": "local"
                    })
        except Exception as e:
            logger.error(f"Error fetching local genres: {e}")
        return genres

    def get_album_tracks(self, album_id: str) -> Dict[str, Any]:
        """Returns album info and its ordered tracks."""
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM albums WHERE id = ?", (album_id,))
                alb_row = cursor.fetchone()

                cursor.execute("""
                    SELECT * FROM tracks
                    WHERE album_id = ?
                    ORDER BY disc_number ASC, CASE WHEN track_number <= 0 THEN 9999 ELSE track_number END ASC, title COLLATE NOCASE ASC
                """, (album_id,))
                track_rows = cursor.fetchall()
                if not track_rows and not alb_row:
                    return {}

                tracks = [self._format_track_dict(row) for row in track_rows]

                if alb_row:
                    album_dict = self._format_album_dict(alb_row)
                else:
                    first_trk = tracks[0] if tracks else {}
                    album_dict = {
                        "browseId": f"local:{album_id}",
                        "id": album_id,
                        "title": first_trk.get("album", "Unknown Album"),
                        "artist": first_trk.get("artist", "Unknown Artist"),
                        "year": first_trk.get("year", ""),
                        "trackCount": len(tracks),
                        "thumbnail": first_trk.get("thumbnail", ""),
                        "source": "local",
                        "isPureAudio": True,
                        "fileFormat": "",
                    }

                # Ensure fileFormat is derived from tracks if missing
                if not album_dict.get("fileFormat") and tracks:
                    track_formats = sorted(list({t.get("fileFormat") for t in tracks if t.get("fileFormat")}))
                    if track_formats:
                        album_dict["fileFormat"] = "/".join(track_formats)

                album_dict["tracks"] = tracks
                return album_dict
        except Exception as e:
            logger.error(f"Error fetching album tracks for {album_id}: {e}")
            return {}

    def get_artist_tracks(self, artist: str) -> List[Dict[str, Any]]:
        """Returns all tracks for a specific artist in discography/year order."""
        tracks = []
        if not artist:
            return tracks
        order_clause = (
            "ORDER BY CASE WHEN year IS NULL OR CAST(year AS INTEGER) <= 0 "
            "THEN 9999 ELSE CAST(year AS INTEGER) END ASC, "
            "album COLLATE NOCASE ASC, disc_number ASC, "
            "CASE WHEN track_number <= 0 THEN 9999 ELSE track_number END ASC, "
            "title COLLATE NOCASE ASC"
        )
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute(f"""
                    SELECT * FROM tracks
                    WHERE artist = ? COLLATE NOCASE
                       OR album_artist = ? COLLATE NOCASE
                       OR composer = ? COLLATE NOCASE
                       OR id IN (SELECT track_id FROM track_artists WHERE artist = ? COLLATE NOCASE)
                    {order_clause}
                """, (artist, artist, artist, artist))
                rows = cursor.fetchall()
                if not rows:
                    pattern = f"%{artist}%"
                    cursor.execute(f"""
                        SELECT * FROM tracks
                        WHERE artist LIKE ? OR album_artist LIKE ? OR composer LIKE ?
                           OR id IN (SELECT track_id FROM track_artists WHERE artist LIKE ?)
                        {order_clause}
                    """, (pattern, pattern, pattern, pattern))
                    rows = cursor.fetchall()
                for row in rows:
                    tracks.append(self._format_track_dict(row))
        except Exception as e:
            logger.error(f"Error fetching tracks for artist {artist}: {e}")
        return tracks

    def get_genre_tracks(self, genre: str) -> List[Dict[str, Any]]:
        """Returns all tracks for a specific genre in discography/year order."""
        tracks = []
        if not genre:
            return tracks
        order_clause = (
            "ORDER BY CASE WHEN year IS NULL OR CAST(year AS INTEGER) <= 0 "
            "THEN 9999 ELSE CAST(year AS INTEGER) END ASC, "
            "album COLLATE NOCASE ASC, disc_number ASC, "
            "CASE WHEN track_number <= 0 THEN 9999 ELSE track_number END ASC, "
            "title COLLATE NOCASE ASC"
        )
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute(f"""
                    SELECT * FROM tracks
                    WHERE genre = ? COLLATE NOCASE
                    {order_clause}
                """, (genre,))
                rows = cursor.fetchall()
                if not rows:
                    pattern = f"%{genre}%"
                    cursor.execute(f"""
                        SELECT * FROM tracks
                        WHERE genre LIKE ?
                        {order_clause}
                    """, (pattern,))
                    rows = cursor.fetchall()
                for row in rows:
                    tracks.append(self._format_track_dict(row))
        except Exception as e:
            logger.error(f"Error fetching tracks for genre {genre}: {e}")
        return tracks

    def get_track(self, track_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single track by its ID."""
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM tracks WHERE id = ?", (track_id,))
                row = cursor.fetchone()
                if row:
                    return self._format_track_dict(row)
        except Exception as e:
            logger.error(f"Error fetching track {track_id}: {e}")
        return None

    def find_matching_track(self, title: str, artist: Optional[str] = None, duration: Optional[float] = None) -> Optional[Dict[str, Any]]:
        """Finds a local track matching a title and artist with duration tolerance."""
        if not title:
            return None

        # Clean title for comparison (e.g. remove "From ..." suffixes)
        clean_t = re.sub(r"\s*[\(\[].*?[\)\]]", "", title).strip()
        if not clean_t:
            clean_t = title.strip()

        pattern = f"%{clean_t}%"
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                if artist:
                    clean_a = artist.split(",")[0].split("&")[0].split("feat")[0].strip()
                    cursor.execute("""
                        SELECT * FROM tracks
                        WHERE title LIKE ? AND artist LIKE ?
                        LIMIT 5
                    """, (pattern, f"%{clean_a}%"))
                else:
                    cursor.execute("""
                        SELECT * FROM tracks
                        WHERE title LIKE ?
                        LIMIT 5
                    """, (pattern,))

                candidates = cursor.fetchall()
                if not candidates and artist:
                    # Retry without artist filter
                    cursor.execute("SELECT * FROM tracks WHERE title LIKE ? LIMIT 5", (pattern,))
                    candidates = cursor.fetchall()

                for row in candidates:
                    row_dur = float(row["duration"] or 0)
                    if duration and row_dur > 0:
                        if abs(row_dur - float(duration)) <= 15:
                            return self._format_track_dict(row)
                    else:
                        return self._format_track_dict(row)
        except Exception as e:
            logger.error(f"Error finding matching local track for '{title}': {e}")
        return None

    def get_artwork_path(self, album_id: str) -> Optional[str]:
        """Extracts and returns the cached JPEG/PNG artwork path for an album."""
        cached_art = os.path.join(self.artwork_cache_dir, f"{album_id}.jpg")
        if os.path.exists(cached_art) and os.path.getsize(cached_art) > 0:
            return cached_art

        # Find album folder and track
        try:
            with self._get_conn() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT folder_path FROM albums WHERE id = ?", (album_id,))
                alb_row = cursor.fetchone()
                folder_path = alb_row["folder_path"] if alb_row else None

                # 1. Check folder for artwork files or any image file
                if folder_path and os.path.exists(folder_path):
                    try:
                        for f in os.listdir(folder_path):
                            if f.startswith("."):
                                continue
                            f_lower = f.lower()
                            if f_lower in ARTWORK_NAMES or f_lower.endswith((".jpg", ".jpeg", ".png", ".webp")):
                                return os.path.join(folder_path, f)
                    except Exception:
                        pass

                # 2. Extract embedded artwork from any track in this album, prioritizing tracks marked has_artwork=1
                cursor.execute("""
                    SELECT file_path FROM tracks 
                    WHERE album_id = ? 
                    ORDER BY has_artwork DESC, disc_number ASC, track_number ASC
                """, (album_id,))
                for trk_row in cursor.fetchall():
                    track_file = trk_row["file_path"]
                    if not track_file or not os.path.exists(track_file):
                        continue
                    art_bytes = self._extract_embedded_artwork_bytes(track_file)
                    if art_bytes:
                        try:
                            with open(cached_art, "wb") as f:
                                f.write(art_bytes)
                            return cached_art
                        except Exception as e:
                            logger.debug(f"Failed to cache artwork for {album_id}: {e}")
                            return None

                # 3. Online fallback (iTunes Store API) if no local art exists
                cursor.execute("SELECT title, artist FROM albums WHERE id = ?", (album_id,))
                alb_meta = cursor.fetchone()
                if alb_meta and alb_meta["title"]:
                    online_bytes = self._fetch_online_artwork(alb_meta["title"], alb_meta["artist"])
                    if online_bytes:
                        try:
                            with open(cached_art, "wb") as f:
                                f.write(online_bytes)
                            return cached_art
                        except Exception as e:
                            logger.debug(f"Failed to save online artwork for {album_id}: {e}")
        except Exception as e:
            logger.debug(f"Error retrieving artwork path for {album_id}: {e}")
        return None

    def _fetch_online_artwork(self, title: str, artist: str) -> Optional[bytes]:
        """Fetches high-resolution album artwork from iTunes Search API."""
        try:
            import urllib.request
            import urllib.parse
            import json

            # Clean query terms
            clean_artist = "" if artist.lower() in ("various artists", "various", "compilations", "soundtrack") else artist
            clean_title = title.split("(")[0].split("-")[0].replace("_", " ").strip()
            query = f"{clean_artist} {clean_title}".strip()
            term = urllib.parse.quote(query)
            url = f"https://itunes.apple.com/search?term={term}&entity=album&limit=1"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("resultCount", 0) > 0:
                    raw_art_url = data["results"][0].get("artworkUrl100", "")
                    if raw_art_url:
                        hi_res_url = raw_art_url.replace("100x100bb.jpg", "600x600bb.jpg")
                        art_req = urllib.request.Request(hi_res_url, headers={"User-Agent": "Mozilla/5.0"})
                        with urllib.request.urlopen(art_req, timeout=4) as art_resp:
                            return art_resp.read()
        except Exception as e:
            logger.debug(f"Online artwork lookup failed for '{artist} - {title}': {e}")
        return None

    def _extract_embedded_artwork_bytes(self, file_path: str) -> Optional[bytes]:
        """Extracts embedded image bytes from audio file."""
        try:
            import mutagen
            from mutagen.mp4 import MP4
            from mutagen.flac import FLAC
            from mutagen.id3 import ID3, APIC

            audio = mutagen.File(file_path)
            if not audio:
                return None

            # MP4 / ALAC
            if hasattr(audio, "tags") and audio.tags and hasattr(audio.tags, "get"):
                covr = audio.tags.get("covr")
                if covr and len(covr) > 0:
                    return bytes(covr[0])

            # FLAC
            if hasattr(audio, "pictures") and audio.pictures:
                return audio.pictures[0].data

            # ID3 (MP3)
            if hasattr(audio, "tags") and audio.tags:
                if hasattr(audio.tags, "getall"):
                    apics = audio.tags.getall("APIC")
                    if apics:
                        return apics[0].data
                for tag in audio.tags.values():
                    if isinstance(tag, APIC):
                        return tag.data
        except Exception as e:
            logger.debug(f"Error extracting embedded artwork bytes from {file_path}: {e}")
        return None

    @staticmethod
    def _upgrade_yt_thumbnail_url(url: str) -> str:
        """Upgrades Google/YouTube Music thumbnail URL to 1200x1200 master resolution."""
        if not url:
            return ""
        upgraded = re.sub(r"=w\d+-h\d+[^?&]*", "=w1200-h1200-l90-rj", url)
        upgraded = re.sub(r"=s\d+[^?&]*", "=s1200", upgraded)
        return upgraded

    @staticmethod
    def _normalize_match_text(text: str) -> str:
        """Normalizes album/artist strings for strict fuzzy comparison."""
        if not text:
            return ""
        cleaned = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", text.lower())
        cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned)
        return " ".join(cleaned.split())

    @classmethod
    def _find_best_youtube_album_match(
        cls,
        title: str,
        artist: str,
        candidates: List[Dict[str, Any]],
        composer: str = "",
    ) -> Optional[Dict[str, Any]]:
        """Picks the best matching YouTube Music album candidate, or None if no strong match."""
        norm_title = cls._normalize_match_text(title)
        if not norm_title:
            return None
        title_tokens = set(norm_title.split())

        generic_artists = {"", "various artists", "various", "compilations", "soundtrack", "unknown", "unknown artist"}
        norm_artist = cls._normalize_match_text(artist)
        norm_composer = cls._normalize_match_text(composer)
        expected_artist_tokens: set[str] = set()
        if norm_artist not in generic_artists:
            expected_artist_tokens |= set(norm_artist.split())
        if norm_composer not in generic_artists:
            expected_artist_tokens |= set(norm_composer.split())

        best_candidate = None
        best_score = 0.0

        for cand in candidates or []:
            if not isinstance(cand, dict):
                continue
            thumb = cand.get("thumbnail") or ""
            if not thumb and isinstance(cand.get("thumbnails"), list) and cand["thumbnails"]:
                last_t = cand["thumbnails"][-1]
                thumb = last_t.get("url", "") if isinstance(last_t, dict) else str(last_t)
            if not thumb:
                continue

            cand_title_raw = cand.get("title") or ""
            cand_norm_title = cls._normalize_match_text(cand_title_raw)
            if not cand_norm_title:
                continue
            cand_title_tokens = set(cand_norm_title.split())

            # Title similarity score
            if cand_norm_title == norm_title:
                title_score = 1.0
            elif cand_norm_title.startswith(norm_title + " ") or norm_title.startswith(cand_norm_title + " "):
                title_score = 0.88
            else:
                union = title_tokens | cand_title_tokens
                inter = title_tokens & cand_title_tokens
                title_score = (len(inter) / len(union)) if union else 0.0

            if title_score < 0.75:
                continue

            # Artist similarity check when we have a non-generic local artist/composer
            cand_artist_raw = cand.get("artist") or ""
            if not cand_artist_raw and isinstance(cand.get("artists"), list):
                cand_artist_raw = " ".join(
                    a.get("name", "") if isinstance(a, dict) else str(a)
                    for a in cand["artists"]
                )
            cand_artist_tokens = set(cls._normalize_match_text(cand_artist_raw).split())

            artist_bonus = 0.0
            if expected_artist_tokens:
                if cand_artist_tokens & expected_artist_tokens:
                    artist_bonus = 0.25
                elif title_score < 1.0:
                    # Reject partial title matches if artist doesn't match at all
                    continue

            total_score = title_score + artist_bonus
            if total_score > best_score:
                best_score = total_score
                best_candidate = {**cand, "thumbnail": thumb}

        return best_candidate

    @staticmethod
    def _get_image_dimensions(source: Any) -> Tuple[int, int]:
        """Returns (width, height) from a file path or raw bytes, or (0, 0) on error."""
        try:
            import io
            from PIL import Image

            if isinstance(source, (bytes, bytearray)):
                with Image.open(io.BytesIO(source)) as img:
                    return int(img.width), int(img.height)
            elif isinstance(source, str) and os.path.exists(source):
                with Image.open(source) as img:
                    return int(img.width), int(img.height)
        except Exception:
            pass
        return 0, 0

    @staticmethod
    def _embed_artwork_in_track(file_path: str, jpeg_bytes: bytes, width: int, height: int) -> bool:
        """Replaces embedded front-cover artwork in FLAC/MP3/MP4/Ogg/Opus without re-encoding audio."""
        if not file_path or not os.path.exists(file_path) or not os.access(file_path, os.W_OK):
            return False
        try:
            import base64
            import mutagen
            from mutagen.flac import FLAC, Picture
            from mutagen.id3 import APIC, ID3
            from mutagen.mp3 import MP3
            from mutagen.mp4 import MP4, MP4Cover

            audio = mutagen.File(file_path)
            if audio is None:
                return False

            if isinstance(audio, FLAC):
                pic = Picture()
                pic.type = 3  # Front cover
                pic.mime = "image/jpeg"
                pic.desc = "Front Cover"
                pic.width = width
                pic.height = height
                pic.depth = 24
                pic.data = jpeg_bytes
                audio.clear_pictures()
                audio.add_picture(pic)
                audio.save()
                return True

            if isinstance(audio, MP3):
                if audio.tags is None:
                    audio.add_tags()
                audio.tags.delall("APIC")
                audio.tags.add(
                    APIC(
                        encoding=3,
                        mime="image/jpeg",
                        type=3,
                        desc="Cover",
                        data=jpeg_bytes,
                    )
                )
                audio.save()
                return True

            if isinstance(audio, MP4):
                if audio.tags is None:
                    audio.add_tags()
                audio.tags["covr"] = [MP4Cover(jpeg_bytes, imageformat=MP4Cover.FORMAT_JPEG)]
                audio.save()
                return True

            # Ogg Vorbis / Opus
            if hasattr(audio, "tags") and audio.tags is not None and file_path.lower().endswith((".ogg", ".opus")):
                pic = Picture()
                pic.type = 3
                pic.mime = "image/jpeg"
                pic.desc = "Front Cover"
                pic.width = width
                pic.height = height
                pic.depth = 24
                pic.data = jpeg_bytes
                audio.tags["metadata_block_picture"] = [base64.b64encode(pic.write()).decode("ascii")]
                audio.save()
                return True

        except Exception as e:
            logger.warning(f"Failed to embed artwork in {file_path}: {e}")
        return False

    def upgrade_album_artwork_from_youtube(
        self,
        album_id: str,
        ytmusic_search_fn=None,
        force: bool = False,
        download_fn=None,
    ) -> Optional[Dict[str, Any]]:
        """
        Checks YouTube Music for a matching album cover and upgrades Nivas cache,
        album Folder.jpg, and embedded track artwork if YouTube's cover is strictly
        higher resolution than the current local artwork.
        """
        if not album_id:
            return None

        with self._art_upgrade_lock:
            if album_id in self._art_upgrade_inflight:
                return None
            self._art_upgrade_inflight.add(album_id)

        try:
            now = time.time()
            with self._get_conn() as conn:
                cursor = conn.cursor()
                if not force:
                    cursor.execute(
                        "SELECT status, checked_at FROM artwork_upgrades WHERE album_id = ?",
                        (album_id,),
                    )
                    prev = cursor.fetchone()
                    if prev:
                        if prev["status"] in ("upgraded", "kept_local"):
                            return {"upgraded": False, "reason": prev["status"]}
                        if prev["status"] == "no_match" and (now - float(prev["checked_at"] or 0)) < 30 * 86400:
                            return {"upgraded": False, "reason": "no_match_cached"}

                cursor.execute(
                    "SELECT id, title, artist, folder_path FROM albums WHERE id = ?",
                    (album_id,),
                )
                alb = cursor.fetchone()
                if not alb or not alb["title"]:
                    return None
                title = alb["title"]
                artist = alb["artist"] or ""
                folder_path = alb["folder_path"]

                cursor.execute(
                    "SELECT id, file_path, composer FROM tracks WHERE album_id = ? ORDER BY disc_number ASC, track_number ASC",
                    (album_id,),
                )
                track_rows = cursor.fetchall()

            composer = next((r["composer"] for r in track_rows if r["composer"]), "") or ""

            # Measure current local artwork resolution
            cur_w, cur_h = 0, 0
            existing_art_path = self.get_artwork_path(album_id)
            if existing_art_path and os.path.exists(existing_art_path):
                cur_w, cur_h = self._get_image_dimensions(existing_art_path)
            if cur_w == 0 or cur_h == 0:
                for trk in track_rows:
                    fp = trk["file_path"]
                    if fp and os.path.exists(fp):
                        emb = self._extract_embedded_artwork_bytes(fp)
                        if emb:
                            cur_w, cur_h = self._get_image_dimensions(emb)
                            if cur_w > 0 and cur_h > 0:
                                break

            # Search YouTube Music for the album
            if ytmusic_search_fn is None:
                from .ytmusic import ytmusic_service
                ytmusic_search_fn = ytmusic_service.search

            generic_artists = {"", "various artists", "various", "compilations", "soundtrack", "unknown", "unknown artist"}
            search_artist = "" if artist.strip().lower() in generic_artists else artist.strip()
            if not search_artist and composer.strip().lower() not in generic_artists:
                search_artist = composer.strip()
            clean_title = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", title).replace("_", " ").strip()
            query = f"{search_artist} {clean_title}".strip() or title

            candidates = ytmusic_search_fn(query, "albums") or []
            match = self._find_best_youtube_album_match(title, artist, candidates, composer=composer)
            if not match:
                self._record_artwork_upgrade(album_id, "no_match", cur_w, cur_h, 0, 0, None, now)
                return {"upgraded": False, "reason": "no_match"}

            hi_res_url = self._upgrade_yt_thumbnail_url(match["thumbnail"])
            if download_fn is not None:
                raw_bytes = download_fn(hi_res_url)
            else:
                import urllib.request
                req = urllib.request.Request(hi_res_url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    raw_bytes = resp.read()

            if not raw_bytes:
                self._record_artwork_upgrade(album_id, "no_match", cur_w, cur_h, 0, 0, match.get("browseId"), now)
                return {"upgraded": False, "reason": "download_failed"}

            import io
            from PIL import Image

            with Image.open(io.BytesIO(raw_bytes)) as img:
                yt_w, yt_h = int(img.width), int(img.height)
                # Ensure cover is valid and reasonably square (avoid wide video thumbnails)
                aspect = (yt_w / yt_h) if yt_h else 0.0
                if yt_w < 300 or yt_h < 300 or not (0.85 <= aspect <= 1.15):
                    self._record_artwork_upgrade(album_id, "kept_local", cur_w, cur_h, yt_w, yt_h, match.get("browseId"), now)
                    return {"upgraded": False, "reason": "invalid_yt_aspect"}

                if (yt_w * yt_h) <= (cur_w * cur_h) or min(yt_w, yt_h) <= min(cur_w, cur_h):
                    self._record_artwork_upgrade(album_id, "kept_local", cur_w, cur_h, yt_w, yt_h, match.get("browseId"), now)
                    logger.info(
                        "Keeping local artwork for '%s' (%dx%d >= YouTube %dx%d)",
                        title, cur_w, cur_h, yt_w, yt_h,
                    )
                    return {"upgraded": False, "reason": "kept_local", "local_size": (cur_w, cur_h), "youtube_size": (yt_w, yt_h)}

                out_buf = io.BytesIO()
                img.convert("RGB").save(out_buf, format="JPEG", quality=92)
                jpeg_bytes = out_buf.getvalue()

            # 1. Atomically update Nivas artwork cache
            cached_art = os.path.join(self.artwork_cache_dir, f"{album_id}.jpg")
            tmp_cache = f"{cached_art}.tmp"
            with open(tmp_cache, "wb") as f:
                f.write(jpeg_bytes)
            os.replace(tmp_cache, cached_art)

            # 2. Update Folder.jpg (or existing cover image) on NAS if writable
            folder_updated = False
            if folder_path and os.path.isdir(folder_path) and os.access(folder_path, os.W_OK):
                target_folder_art = os.path.join(folder_path, "Folder.jpg")
                try:
                    for fname in os.listdir(folder_path):
                        if fname.lower() in ("folder.jpg", "folder.jpeg", "cover.jpg", "cover.jpeg"):
                            target_folder_art = os.path.join(folder_path, fname)
                            break
                    tmp_folder = f"{target_folder_art}.tmp"
                    with open(tmp_folder, "wb") as f:
                        f.write(jpeg_bytes)
                    os.replace(tmp_folder, target_folder_art)
                    folder_updated = True
                except Exception as e:
                    logger.warning(f"Could not update folder artwork in {folder_path}: {e}")

            # 3. Embed updated artwork directly into every audio track in the album
            tracks_updated = 0
            updated_track_stats: List[Tuple[int, float, str]] = []
            for trk in track_rows:
                fp = trk["file_path"]
                if fp and self._embed_artwork_in_track(fp, jpeg_bytes, yt_w, yt_h):
                    tracks_updated += 1
                    try:
                        st = os.stat(fp)
                        updated_track_stats.append((st.st_size, st.st_mtime, trk["id"]))
                    except OSError:
                        pass

            if updated_track_stats:
                with self._get_conn() as conn:
                    conn.executemany(
                        "UPDATE tracks SET has_artwork = 1, file_size = ?, mtime = ? WHERE id = ?",
                        updated_track_stats,
                    )
                    conn.execute("UPDATE albums SET has_artwork = 1 WHERE id = ?", (album_id,))

            self._record_artwork_upgrade(album_id, "upgraded", cur_w, cur_h, yt_w, yt_h, match.get("browseId"), now)
            logger.info(
                "Upgraded artwork for '%s' (%dx%d -> %dx%d, folder=%s, tracks=%d/%d)",
                title, cur_w, cur_h, yt_w, yt_h, folder_updated, tracks_updated, len(track_rows),
            )
            return {
                "upgraded": True,
                "album_id": album_id,
                "old_size": (cur_w, cur_h),
                "new_size": (yt_w, yt_h),
                "folder_updated": folder_updated,
                "tracks_updated": tracks_updated,
                "cache_bust": int(now),
            }
        except Exception as e:
            logger.warning(f"YouTube artwork upgrade failed for {album_id}: {e}")
            return None
        finally:
            with self._art_upgrade_lock:
                self._art_upgrade_inflight.discard(album_id)

    def _record_artwork_upgrade(
        self,
        album_id: str,
        status: str,
        local_w: int,
        local_h: int,
        yt_w: int,
        yt_h: int,
        browse_id: Optional[str],
        checked_at: float,
    ) -> None:
        try:
            with self._get_conn() as conn:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO artwork_upgrades
                    (album_id, status, local_width, local_height, youtube_width, youtube_height, youtube_browse_id, checked_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (album_id, status, local_w, local_h, yt_w, yt_h, browse_id, checked_at),
                )
        except Exception as e:
            logger.debug(f"Failed to record artwork upgrade state for {album_id}: {e}")

    def _format_track_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        album_id = row["album_id"]
        thumbnail = f"/api/ytmusic/local/artwork/{album_id}"
        row_keys = row.keys() if hasattr(row, "keys") else []
        album_artist = row["album_artist"] if "album_artist" in row_keys and row["album_artist"] else row["artist"]
        composer = row["composer"] if "composer" in row_keys and row["composer"] else ""
        return {
            "videoId": f"local:{row['id']}",
            "id": row["id"],
            "title": row["title"],
            "artist": row["artist"],
            "artists": _split_artists(row["artist"] or ""),
            "albumArtist": album_artist,
            "composer": composer,
            "album": row["album"],
            "albumId": album_id,
            "trackNumber": row["track_number"],
            "discNumber": row["disc_number"],
            "duration": int(row["duration"] or 0),
            "thumbnail": thumbnail,
            "year": row["year"],
            "genre": row["genre"],
            "fileFormat": row["file_format"],
            "filePath": row["file_path"],
            "source": "local",
            "isPureAudio": True,
        }

    def _format_album_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        album_id = row["id"]
        thumbnail = f"/api/ytmusic/local/artwork/{album_id}"
        row_keys = row.keys() if hasattr(row, "keys") else []
        is_comp = bool(row["is_compilation"]) if "is_compilation" in row_keys else False
        raw_fmt = ""
        if "file_format" in row_keys and row["file_format"]:
            raw_fmt = str(row["file_format"]).strip()
        elif "file_formats" in row_keys and row["file_formats"]:
            raw_fmt = str(row["file_formats"]).strip()

        file_format = ""
        if raw_fmt:
            fmts = [f.strip() for f in raw_fmt.replace(",", "/").split("/") if f.strip()]
            file_format = "/".join(sorted(list(set(fmts))))

        return {
            "browseId": f"local:{album_id}",
            "id": album_id,
            "title": row["title"],
            "artist": row["artist"],
            "year": row["year"],
            "trackCount": row["track_count"],
            "thumbnail": thumbnail,
            "isCompilation": is_comp,
            "fileFormat": file_format,
            "source": "local",
            "isPureAudio": True,
        }

local_music_service = LocalMusicService()
