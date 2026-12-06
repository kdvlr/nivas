import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import Icon from '../components/Icon'
import { api } from '../lib/api'
import { Track } from '../components/ytmusic/MiniPlayerBar'
import AirPlaySelectorModal from '../components/ytmusic/AirPlaySelectorModal'
import TopClockHeader from '../components/TopClockHeader'
import MusicSourceIcon from '../components/ytmusic/MusicSourceIcon'
import { usePlayerElapsed } from '../lib/playerProgress'

interface YTMusicViewProps {
  now?: Date
  config?: any
  currentTrack: Track | null
  isPlaying: boolean
  isBuffering?: boolean
  queue: Track[]
  durationSeconds: number
  onPlayTrack: (track: Track, queue?: Track[]) => void
  onTogglePlay: () => void
  onNextTrack: () => void
  onPrevTrack: () => void
  onSeek: (seconds: number) => void
  onQueueTrack: (track: Track, playNext: boolean) => void
  onQueueChange: (queue: Track[]) => void
  masterVolume?: number
  onMasterVolumeChange?: (volume: number) => void
  onOpenLyricsFullscreen?: () => void
}

type PlayerTab = 'queue' | 'lyrics'
type MusicView = 'browse' | 'local' | 'now-playing'
type LocalTab = 'albums' | 'artists' | 'genres'

const TARGET_PLAYLISTS = [
  { id: 'RDCLAK5uy_lBNUteBRencHzKelu5iDHwLF6mYqjL-JU', defaultTitle: 'Top Hindi Hits' },
  { id: 'RDCLAK5uy_nNhhgRET3NcJ4SJBvqhAIJ6t7vjsQYowc', defaultTitle: 'Tollywood Top 50' },
  { id: 'RDCLAK5uy_lyVnWI5JnuwKJiuE-n1x-Un0mj9WlEyZw', defaultTitle: 'Tollywood Hitlist' },
  { id: 'RDCLAK5uy_myv3cB_L96tlcINvAx0uS9LdgTdweJMYM', defaultTitle: 'Bollywood Dance Party' },
] as const

interface PlaylistItem {
  id: string
  title: string
  subtitle?: string
  thumbnail?: string
  tracks?: Track[]
}

interface AlbumItem {
  browseId: string
  playlistId?: string
  title: string
  artist: string
  thumbnail?: string
  year?: string
  trackCount?: number
  source?: 'local' | 'youtube' | string
  fileFormat?: string
}

const isSong = (item: any) => {
  return Boolean(item && item.videoId)
}

const thumbnailUrl = (item: any): string | undefined => {
  const value = item?.thumbnails || item?.thumbnail
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const image = [...value].reverse().find((entry) => typeof entry === 'string' || entry?.url)
    return typeof image === 'string' ? image : image?.url
  }
  return value?.url
}

const toTrack = (item: any): Track | null => {
  if (!isSong(item)) return null
  const durationValue = item.duration_seconds || item.durationSeconds || item.duration || 0
  let duration = Number(durationValue) || 0
  if (!duration && typeof durationValue === 'string' && durationValue.includes(':')) {
    duration = durationValue.split(':').reduce((total: number, part: string) => total * 60 + Number(part), 0)
  }
  return {
    videoId: item.videoId,
    title: item.title || 'Unknown Track',
    artist: (Array.isArray(item.artists)
      ? item.artists
          .map((artist: any) => (typeof artist === 'string' ? artist : artist?.name))
          .filter(Boolean)
          .join(', ')
      : '') || item.artist?.name || (typeof item.artist === 'string' ? item.artist : '') || 'Unknown Artist',
    thumbnail: thumbnailUrl(item),
    album: item.album?.name || item.album || '',
    duration,
    isPureAudio: item.isPureAudio !== undefined ? item.isPureAudio : (item.resultType === 'video' ? false : true),
    source: item.source || (item.videoId?.startsWith('local:') ? 'local' : 'youtube'),
    fileFormat: item.fileFormat || item.file_format,
  }
}

const formatTime = (seconds = 0) => {
  const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
}

const highResolutionArtwork = (url?: string) => {
  if (!url) return ''
  return url
    .replace(/=w\d+-h\d+[^?&]*/, '=w1200-h1200-l90-rj')
    .replace(/=s\d+[^?&]*/, '=s1200')
}

// Daily pseudo-random generator seeded by date
/** Position readout + seek bar. Subscribes to the progress store so the
 * per-second tick re-renders only this row, not the whole music view. */
function PlaybackProgress({
  className,
  duration,
  onSeek,
}: {
  className: string
  duration: number
  onSeek: (seconds: number) => void
}) {
  const elapsedSeconds = usePlayerElapsed()
  return (
    <div className={className}>
      <span>{formatTime(elapsedSeconds)}</span>
      <input
        type="range"
        min={0}
        max={duration || 100}
        value={Math.min(elapsedSeconds, duration || 100)}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Playback position"
        className="h-1.5 flex-1 cursor-pointer accent-[var(--primary)]"
      />
      <span>{formatTime(duration)}</span>
    </div>
  )
}

function getDateRandom(date: Date) {
  const dateString = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  let h = 0
  for (let i = 0; i < dateString.length; i++) {
    h = Math.imul(31, h) + dateString.charCodeAt(i) | 0
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 1 | h)
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h
    return ((h >>> 0) % 1000000) / 1000000
  }
}

function FileFormatBadge({ track }: { track: { source?: string; fileFormat?: string } }) {
  const label = track.source === 'local' ? track.fileFormat : track.source === 'youtube' ? 'YT' : track.fileFormat
  if (!label) return null
  const isLossless = label === 'FLAC' || label === 'ALAC' || label === 'WAV' || label === 'AIFF'
  return (
    <span
      className={`shrink-0 rounded px-1 sm:px-1.5 py-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border ${
        isLossless
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
          : 'bg-[var(--sc-high)] text-ink-soft border-[var(--outline-var)]'
      }`}
    >
      {label}
    </span>
  )
}

function SongRow({
  track,
  index,
  active = false,
  onPlay,
  onQueue,
}: {
  track: Track
  index?: number
  active?: boolean
  onPlay: () => void
  onQueue?: (playNext: boolean) => void
}) {
  return (
    <div
      className={`group flex min-h-[3.75rem] sm:min-h-[4.5rem] items-center gap-2 sm:gap-3 border-b border-[var(--outline-var)]/40 px-2 sm:px-3 py-1.5 sm:py-2 transition rounded-xl ${
        active ? 'bg-[var(--sc-high)]' : 'hover:bg-[var(--sc)]'
      }`}
    >
      {typeof index === 'number' && (
        <span className="w-5 shrink-0 text-center text-xs tabular-nums text-ink-soft">
          {index + 1}
        </span>
      )}
      <button
        onClick={onPlay}
        className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] cursor-pointer"
      >
        {track.thumbnail ? (
          <img src={track.thumbnail} alt="" className="h-full w-full object-cover" />
        ) : (
          <Icon name="music_note" className="text-xl sm:text-2xl text-ink-soft" />
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
          <Icon name="play_arrow" filled className="text-xl sm:text-2xl text-white" />
        </span>
      </button>
      <button onClick={onPlay} className="min-w-0 flex-1 text-left cursor-pointer">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
          <MusicSourceIcon source={track.source} size={12} />
          <p className="truncate text-xs sm:text-[0.95rem] font-semibold text-ink leading-tight">{track.title}</p>
          <FileFormatBadge track={track} />
          {track.isPureAudio === false && (
            <span className="inline-flex items-center gap-0.5 sm:gap-1 shrink-0 rounded px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30">
              <Icon name="smart_display" className="text-[10px] sm:text-xs" /> <span className="hidden xs:inline">Video</span>
            </span>
          )}
        </div>
        <p className="truncate text-[11px] sm:text-sm text-ink-soft leading-tight mt-0.5">
          {track.artist}
          {track.album ? ` · ${track.album}` : ''}
        </p>
      </button>
      {track.duration ? (
        <span className="hidden text-xs sm:text-sm tabular-nums text-ink-soft sm:block">
          {formatTime(track.duration)}
        </span>
      ) : null}
      {onQueue && (
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            onClick={() => onQueue(true)}
            title="Play next"
            className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full text-ink-soft hover:text-ink hover:bg-[var(--sc-high)] cursor-pointer"
          >
            <Icon name="playlist_play" className="text-xl sm:text-2xl" />
          </button>
          <button
            onClick={() => onQueue(false)}
            title="Add to queue"
            className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full text-ink-soft hover:text-ink hover:bg-[var(--sc-high)] cursor-pointer"
          >
            <Icon name="queue_music" className="text-lg sm:text-xl" />
          </button>
        </div>
      )}
    </div>
  )
}

export default function YTMusicView({
  now = new Date(),
  config,
  currentTrack,
  isPlaying,
  isBuffering = false,
  queue,
  durationSeconds,
  onPlayTrack,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onSeek,
  onQueueTrack,
  onQueueChange,
  masterVolume = 50,
  onMasterVolumeChange,
  onOpenLyricsFullscreen,
}: YTMusicViewProps) {
  const getSubViewFromHash = useCallback((): { view: MusicView; search: string } => {
    const hash = window.location.hash
    const queryIndex = hash.indexOf('?')
    if (queryIndex === -1) {
      return { view: currentTrack ? 'now-playing' : 'browse', search: '' }
    }
    const params = new URLSearchParams(hash.slice(queryIndex))
    const viewParam = params.get('view')
    const searchParam = params.get('search') || ''
    return {
      view: (viewParam === 'now-playing' || viewParam === 'browse' || viewParam === 'local') ? viewParam : (currentTrack ? 'now-playing' : 'browse'),
      search: searchParam,
    }
  }, [currentTrack])

  const initialParsed = getSubViewFromHash()
  const [searchQuery, setSearchQuery] = useState(initialParsed.search)
  const [searchTopResult, setSearchTopResult] = useState<Track | null>(null)
  const [searchSongs, setSearchSongs] = useState<Track[]>([])
  const [searchAlbums, setSearchAlbums] = useState<AlbumItem[]>([])
  const [searchVideos, setSearchVideos] = useState<Track[]>([])
  const [searchCategory, setSearchCategory] = useState<'all' | 'songs' | 'albums' | 'local' | 'videos'>('all')
  const [openingAlbumId, setOpeningAlbumId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Album Detail View State
  const [selectedAlbum, setSelectedAlbum] = useState<AlbumItem | null>(null)
  const [albumSongs, setAlbumSongs] = useState<Track[]>([])
  const [albumLoading, setAlbumLoading] = useState(false)

  // Local Library State (/Media/Music)
  const [localTab, setLocalTab] = useState<LocalTab>('albums')
  const [localAlbums, setLocalAlbums] = useState<AlbumItem[]>([])
  const [localAlbumsLoading, setLocalAlbumsLoading] = useState(false)
  const localLibraryReqIdRef = useRef(0)
  const [localArtists, setLocalArtists] = useState<any[]>([])
  const [artistSearch, setArtistSearch] = useState('')
  const [localGenres, setLocalGenres] = useState<any[]>([])
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null)
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null)
  const [openingArtistOrGenre, setOpeningArtistOrGenre] = useState<string | null>(null)
  const [queueingArtistOrGenre, setQueueingArtistOrGenre] = useState<string | null>(null)
  const [localStatus, setLocalStatus] = useState<any>(null)
  const [scanningStatus, setScanningStatus] = useState<boolean>(false)
  const [reshuffleKey, setReshuffleKey] = useState<number>(0)

  // Random sample of up to 12 albums for the Browse page shelf
  const randomBrowseAlbums = useMemo(() => {
    if (!localAlbums || localAlbums.length === 0) return []
    const shuffled = [...localAlbums]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    return shuffled.slice(0, 12)
  }, [localAlbums, reshuffleKey])

  const filteredLocalArtists = useMemo(() => {
    const q = artistSearch.trim().toLowerCase()
    if (!q) return localArtists
    return localArtists.filter((a) => (a.artist || '').toLowerCase().includes(q))
  }, [localArtists, artistSearch])

  // YouTube Music Home 10 Playlists (2 rows of 5)
  const [homePlaylists, setHomePlaylists] = useState<PlaylistItem[]>([])
  // Target 4 Playlists with tracks
  const [targetPlaylists, setTargetPlaylists] = useState<PlaylistItem[]>([])
  const [discoveryLoading, setDiscoveryLoading] = useState(true)
  const [openingPlaylistId, setOpeningPlaylistId] = useState<string | null>(null)

  const [activeView, setActiveView] = useState<MusicView>(initialParsed.view)
  const [showAirPlayModal, setShowAirPlayModal] = useState(false)
  const [airPlayAnchorEl, setAirPlayAnchorEl] = useState<HTMLElement | null>(null)
  const airPlayButtonRef = useRef<HTMLButtonElement>(null)
  const [playerTab, setPlayerTab] = useState<PlayerTab>('queue')
  const [lyrics, setLyrics] = useState<string>('')
  const [loadingLyrics, setLoadingLyrics] = useState(false)

  // Queue state for drag-and-drop
  const [editableQueue, setEditableQueue] = useState<Track[]>(queue)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const activePointerIdRef = useRef<number | null>(null)
  const editableQueueRef = useRef<Track[]>(queue)

  const syncUrlSubView = useCallback((nextView: MusicView, nextSearch: string = '', replace = false) => {
    const params = new URLSearchParams()
    if (nextView) params.set('view', nextView)
    if (nextSearch) params.set('search', nextSearch)
    const newHash = `#/ytmusic${params.toString() ? `?${params.toString()}` : ''}`
    if (window.location.hash !== newHash) {
      if (replace) {
        window.history.replaceState(null, '', newHash)
      } else {
        window.history.pushState(null, '', newHash)
      }
    }
    setActiveView(nextView)
    setSearchQuery(nextSearch)
    setSelectedAlbum(null)
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.hash.startsWith('#/ytmusic')) {
        const parsed = getSubViewFromHash()
        setActiveView(parsed.view)
        setSearchQuery(parsed.search)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [getSubViewFromHash])

  const handleShuffleQueue = useCallback(() => {
    const current = editableQueueRef.current
    if (current.length < 2) return
    const shuffled = [...current]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    editableQueueRef.current = shuffled
    setEditableQueue(shuffled)
    onQueueChange(shuffled)
  }, [onQueueChange])

  useEffect(() => {
    if (activePointerIdRef.current === null) {
      setEditableQueue(queue)
      editableQueueRef.current = queue
    }
  }, [queue])

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, index: number) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    activePointerIdRef.current = index
    setDraggedIndex(index)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const sourceIndex = activePointerIdRef.current
    if (sourceIndex === null) return
    const targetElement = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-queue-index]') as HTMLElement | null
    const targetIndex = targetElement ? Number(targetElement.dataset.queueIndex) : Number.NaN
    if (!Number.isInteger(targetIndex) || targetIndex === sourceIndex) return

    const newQueue = [...editableQueueRef.current]
    const [movedTrack] = newQueue.splice(sourceIndex, 1)
    newQueue.splice(targetIndex, 0, movedTrack)
    editableQueueRef.current = newQueue
    activePointerIdRef.current = targetIndex
    setEditableQueue(newQueue)
    setDraggedIndex(targetIndex)
  }

  const handlePointerUp = () => {
    if (activePointerIdRef.current !== null) {
      activePointerIdRef.current = null
      setDraggedIndex(null)
      onQueueChange(editableQueueRef.current)
    }
  }

  const removeQueueTrack = (index: number) => {
    const nextQueue = editableQueue.filter((_, itemIndex) => itemIndex !== index)
    editableQueueRef.current = nextQueue
    setEditableQueue(nextQueue)
    onQueueChange(nextQueue)
  }

  const moveQueueTrackToTop = (index: number) => {
    if (index <= 0 || index >= editableQueue.length) return
    const nextQueue = [...editableQueue]
    const [movedTrack] = nextQueue.splice(index, 1)
    nextQueue.unshift(movedTrack)
    editableQueueRef.current = nextQueue
    setEditableQueue(nextQueue)
    onQueueChange(nextQueue)
  }

  // Load Local Library (/Media/Music)
  const loadLocalLibrary = useCallback(async (artistFilter?: string | null, genreFilter?: string | null) => {
    const reqId = ++localLibraryReqIdRef.current
    setLocalAlbumsLoading(true)
    try {
      const activeArtist = artistFilter !== undefined ? artistFilter : selectedArtist
      const activeGenre = genreFilter !== undefined ? genreFilter : selectedGenre
      let albumUrl = '/api/ytmusic/local/albums'
      const params = new URLSearchParams()
      if (activeArtist) params.set('artist', activeArtist)
      if (activeGenre) params.set('genre', activeGenre)
      if (params.toString()) albumUrl += `?${params.toString()}`

      const [status, albums, artists, genres] = await Promise.all([
        api.get<any>('/api/ytmusic/local/status').catch(() => null),
        api.get<any[]>(albumUrl).catch(() => []),
        api.get<any[]>('/api/ytmusic/local/artists').catch(() => []),
        api.get<any[]>('/api/ytmusic/local/genres').catch(() => []),
      ])
      if (reqId !== localLibraryReqIdRef.current) return
      if (status) {
        setLocalStatus(status)
        setScanningStatus(status.isScanning)
      }
      if (Array.isArray(albums)) {
        setLocalAlbums(albums.map((a: any) => ({
          browseId: a.browseId || `local:${a.id}`,
          title: a.title,
          artist: a.artist,
          year: a.year,
          trackCount: a.trackCount,
          thumbnail: a.thumbnail || `/api/ytmusic/local/artwork/${a.id}`,
          source: 'local',
          fileFormat: a.fileFormat || a.file_format || a.formats || '',
        })))
      }
      if (Array.isArray(artists)) {
        setLocalArtists(artists)
      }
      if (Array.isArray(genres)) {
        setLocalGenres(genres)
      }
    } catch (err) {
      console.error('Failed to load local music library:', err)
    } finally {
      if (reqId === localLibraryReqIdRef.current) {
        setLocalAlbumsLoading(false)
      }
    }
  }, [selectedArtist, selectedGenre])

  const triggerRescan = async () => {
    setScanningStatus(true)
    try {
      await api.post('/api/ytmusic/local/scan', {})
      setTimeout(loadLocalLibrary, 1500)
    } catch (e) {
      console.error('Failed to trigger scan:', e)
    }
  }

  useEffect(() => {
    loadLocalLibrary()
  }, [loadLocalLibrary])

  // Load Top 10 YouTube Music Home playlists + The 4 Target Playlists
  useEffect(() => {
    Promise.all([
      // 1. Top 10 Home Playlists
      api.get<any[]>('/api/ytmusic/home?limit=10').catch(() => []),
      // 2. The 4 Target Playlists
      Promise.all(
        TARGET_PLAYLISTS.map(async (pl) => {
          try {
            const value = await api.get<any>(`/api/ytmusic/playlist/${pl.id}/songs?limit=25`)
            const rawTracks = Array.isArray(value?.tracks) ? value.tracks : []
            const tracks = rawTracks.map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
            const title = value?.title || pl.defaultTitle
            const thumbnail = thumbnailUrl(value) || tracks[0]?.thumbnail
            return {
              id: pl.id,
              title,
              subtitle: value?.author || 'Curated for you',
              thumbnail,
              tracks,
            }
          } catch {
            return {
              id: pl.id,
              title: pl.defaultTitle,
              subtitle: 'Curated for you',
              thumbnail: undefined,
              tracks: [],
            }
          }
        })
      ),
    ])
      .then(([homeData, targets]) => {
        // Extract 10 unique playlists from home data
        const seen = new Set<string>()
        const extracted: PlaylistItem[] = []
        for (const section of Array.isArray(homeData) ? homeData : []) {
          for (const item of section?.contents || []) {
            const plId = item?.playlistId || (item?.type === 'PLAYLIST' && item?.browseId)
            if (plId && !seen.has(plId)) {
              seen.add(plId)
              extracted.push({
                id: plId,
                title: item.title || 'Playlist',
                subtitle: item.description || section.title || 'YouTube Music',
                thumbnail: thumbnailUrl(item),
              })
            }
          }
        }
        setHomePlaylists(extracted.slice(0, 10))
        setTargetPlaylists(targets)
      })
      .finally(() => setDiscoveryLoading(false))
  }, [])

  // Play any playlist immediately
  const playAnyPlaylist = async (playlist: PlaylistItem) => {
    setOpeningPlaylistId(playlist.id)
    try {
      let tracks = playlist.tracks
      if (!tracks || !tracks.length) {
        const res = await api.get<any>(`/api/ytmusic/playlist/${playlist.id}/songs?limit=25`)
        tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      }
      if (tracks && tracks.length) {
        syncUrlSubView('now-playing')
        onPlayTrack(tracks[0], tracks.slice(1))
      }
    } finally {
      setOpeningPlaylistId(null)
    }
  }

  // Open album detail view without automatically playing
  const openAlbum = async (album: AlbumItem) => {
    setSelectedAlbum(album)
    setAlbumLoading(true)
    setAlbumSongs([])
    try {
      const res = await api.get<any>(`/api/ytmusic/album/${album.browseId}/songs`)
      const tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      setAlbumSongs(tracks)
    } catch (err) {
      console.error('Failed to load album tracks:', err)
    } finally {
      setAlbumLoading(false)
    }
  }

  // Play full album immediately
  const playAlbum = async (album: AlbumItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setOpeningAlbumId(album.browseId)
    try {
      const res = await api.get<any>(`/api/ytmusic/album/${album.browseId}/songs`)
      const tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      if (tracks && tracks.length) {
        syncUrlSubView('now-playing')
        onPlayTrack(tracks[0], tracks.slice(1))
      }
    } catch (err) {
      console.error('Failed to load album tracks:', err)
    } finally {
      setOpeningAlbumId(null)
    }
  }

  const [queueingAlbumId, setQueueingAlbumId] = useState<string | null>(null)

  // Add entire album to queue (either play next or append)
  const queueAlbum = async (album: AlbumItem, playNext: boolean = false, e?: React.MouseEvent, preloadedTracks?: Track[]) => {
    if (e) e.stopPropagation()
    setQueueingAlbumId(album.browseId)
    try {
      let tracks = preloadedTracks
      if (!tracks || !tracks.length) {
        const res = await api.get<any>(`/api/ytmusic/album/${album.browseId}/songs`)
        tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      }
      if (tracks && tracks.length) {
        if (!currentTrack) {
          syncUrlSubView('now-playing')
          onPlayTrack(tracks[0], tracks.slice(1))
        } else {
          await api.post<any>(`/api/ytmusic/player/queue/batch?play_next=${playNext}`, { tracks })
          if (onQueueChange) {
            const nextQueue = playNext ? [...tracks, ...queue] : [...queue, ...tracks]
            onQueueChange(nextQueue)
          }
        }
      }
    } catch (err) {
      console.error('Failed to queue album tracks:', err)
    } finally {
      setQueueingAlbumId(null)
    }
  }

  // Play all songs by an artist immediately (optionally shuffled)
  const playArtist = async (artist: string, shuffle: boolean = false, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setOpeningArtistOrGenre(artist)
    try {
      const res = await api.get<any>(`/api/ytmusic/local/artist/tracks?artist=${encodeURIComponent(artist)}`)
      let tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      if (tracks && tracks.length) {
        if (shuffle) {
          tracks = [...tracks].sort(() => Math.random() - 0.5)
        }
        syncUrlSubView('now-playing')
        onPlayTrack(tracks[0], tracks.slice(1))
      }
    } catch (err) {
      console.error('Failed to play artist tracks:', err)
    } finally {
      setOpeningArtistOrGenre(null)
    }
  }

  // Queue all songs by an artist (either play next or append)
  const queueArtist = async (artist: string, playNext: boolean = false, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setQueueingArtistOrGenre(artist)
    try {
      const res = await api.get<any>(`/api/ytmusic/local/artist/tracks?artist=${encodeURIComponent(artist)}`)
      const tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      if (tracks && tracks.length) {
        if (!currentTrack) {
          syncUrlSubView('now-playing')
          onPlayTrack(tracks[0], tracks.slice(1))
        } else {
          await api.post<any>(`/api/ytmusic/player/queue/batch?play_next=${playNext}`, { tracks })
          if (onQueueChange) {
            const nextQueue = playNext ? [...tracks, ...queue] : [...queue, ...tracks]
            onQueueChange(nextQueue)
          }
        }
      }
    } catch (err) {
      console.error('Failed to queue artist tracks:', err)
    } finally {
      setQueueingArtistOrGenre(null)
    }
  }

  // Play all songs in a genre immediately (optionally shuffled)
  const playGenre = async (genre: string, shuffle: boolean = false, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setOpeningArtistOrGenre(genre)
    try {
      const res = await api.get<any>(`/api/ytmusic/local/genre/tracks?genre=${encodeURIComponent(genre)}`)
      let tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      if (tracks && tracks.length) {
        if (shuffle) {
          tracks = [...tracks].sort(() => Math.random() - 0.5)
        }
        syncUrlSubView('now-playing')
        onPlayTrack(tracks[0], tracks.slice(1))
      }
    } catch (err) {
      console.error('Failed to play genre tracks:', err)
    } finally {
      setOpeningArtistOrGenre(null)
    }
  }

  // Queue all songs in a genre (either play next or append)
  const queueGenre = async (genre: string, playNext: boolean = false, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setQueueingArtistOrGenre(genre)
    try {
      const res = await api.get<any>(`/api/ytmusic/local/genre/tracks?genre=${encodeURIComponent(genre)}`)
      const tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      if (tracks && tracks.length) {
        if (!currentTrack) {
          syncUrlSubView('now-playing')
          onPlayTrack(tracks[0], tracks.slice(1))
        } else {
          await api.post<any>(`/api/ytmusic/player/queue/batch?play_next=${playNext}`, { tracks })
          if (onQueueChange) {
            const nextQueue = playNext ? [...tracks, ...queue] : [...queue, ...tracks]
            onQueueChange(nextQueue)
          }
        }
      }
    } catch (err) {
      console.error('Failed to queue genre tracks:', err)
    } finally {
      setQueueingArtistOrGenre(null)
    }
  }

  const renderAlbumDetailView = () => {
    if (!selectedAlbum) return null
    const tracks = albumSongs
    const totalDurationSecs = tracks.reduce((acc, t) => acc + (t.duration || 0), 0)
    const formattedDuration = totalDurationSecs >= 3600
      ? `${Math.floor(totalDurationSecs / 3600)} hr ${Math.floor((totalDurationSecs % 3600) / 60)} min`
      : `${Math.floor(totalDurationSecs / 60)} min`

    const albumFormats = Array.from(new Set(tracks.map((t) => t.fileFormat).filter(Boolean)))
    const formatLabel = albumFormats.length > 0
      ? albumFormats.join('/')
      : (selectedAlbum.fileFormat || (selectedAlbum.source === 'local' ? 'Local' : 'Album'))

    return (
      <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6 animate-fadeIn">
        {/* Top Header with Back Navigation */}
        <div className="flex shrink-0 items-center gap-4 mb-2 sm:mb-4">
          <button
            onClick={() => {
              setSelectedAlbum(null)
              setAlbumSongs([])
            }}
            className="flex items-center gap-2 rounded-xl bg-[var(--sc)] hover:bg-[var(--sc-high)] border border-[var(--outline-var)] px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold text-ink transition active:scale-95 cursor-pointer shadow-sm"
          >
            <Icon name="arrow_back" className="text-lg md:text-xl" />
            <span>Back</span>
          </button>
        </div>

        {/* Hero Album Card */}
        <div className="w-full max-w-full min-w-0 rounded-3xl border border-[var(--outline-var)] glass p-4 sm:p-6 md:p-8 backdrop-blur-xl flex flex-col md:flex-row items-center md:items-start gap-4 sm:gap-6 md:gap-8 shadow-xl">
          <div className="relative aspect-square w-36 sm:w-52 md:w-60 shrink-0 overflow-hidden rounded-2xl bg-[var(--sc-high)] border border-[var(--outline-var)] shadow-2xl">
            {selectedAlbum.thumbnail ? (
              <img
                src={highResolutionArtwork(selectedAlbum.thumbnail)}
                alt={selectedAlbum.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Icon name="album" className="text-6xl sm:text-7xl text-ink-soft/30" />
              </div>
            )}
          </div>

          <div className="w-full max-w-full min-w-0 flex-1 flex flex-col justify-between h-full py-1 text-center md:text-left">
            <div>
              <div className="flex items-center justify-center md:justify-start gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary-container)] px-2.5 sm:px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--on-primary-container)] border border-[var(--primary)]/30">
                  <MusicSourceIcon source={selectedAlbum.source} size={14} />
                  {selectedAlbum.source === 'local' ? `${formatLabel} Album` : 'Album'}
                </span>
                {selectedAlbum.year && (
                  <span className="text-xs font-semibold text-ink-soft">{selectedAlbum.year}</span>
                )}
              </div>

              <h1 className="mt-2.5 sm:mt-3 text-xl sm:text-3xl lg:text-4xl font-extrabold text-ink tracking-tight line-clamp-2 leading-tight">
                {selectedAlbum.title}
              </h1>
              <p
                onClick={() => {
                  if (selectedAlbum.source === 'local') {
                    setSelectedAlbum(null)
                    setAlbumSongs([])
                    setLocalAlbums([])
                    setSelectedArtist(selectedAlbum.artist)
                    setSelectedGenre(null)
                    setLocalTab('albums')
                  }
                }}
                className={`mt-1.5 sm:mt-2 text-sm sm:text-lg font-semibold text-ink-soft ${
                  selectedAlbum.source === 'local' ? 'cursor-pointer hover:text-[var(--primary)] hover:underline inline-block' : ''
                }`}
                title={selectedAlbum.source === 'local' ? `View all albums and songs by ${selectedAlbum.artist}` : undefined}
              >
                {selectedAlbum.artist}
              </p>
              <p className="mt-1 text-xs sm:text-sm text-ink-soft/80">
                {tracks.length > 0 ? `${tracks.length} tracks` : (selectedAlbum.trackCount ? `${selectedAlbum.trackCount} tracks` : '')}
                {totalDurationSecs > 0 ? ` · ${formattedDuration}` : ''}
              </p>
            </div>

            {/* Action Buttons: Play All, Shuffle, Play Next, Add to Queue */}
            <div className="mt-4 sm:mt-6 flex flex-wrap items-center justify-center md:justify-start gap-2 sm:gap-3">
              <button
                disabled={tracks.length === 0 || albumLoading}
                onClick={() => {
                  if (tracks.length > 0) {
                    syncUrlSubView('now-playing')
                    onPlayTrack(tracks[0], tracks.slice(1))
                  }
                }}
                className="flex items-center gap-1.5 sm:gap-2 rounded-full bg-[var(--primary)] hover:brightness-110 px-4 sm:px-6 py-2 sm:py-2.5 text-xs sm:text-sm font-bold text-[var(--on-primary)] transition active:scale-95 shadow-md disabled:opacity-40 cursor-pointer"
              >
                <Icon name="play_arrow" filled className="text-lg sm:text-xl" />
                Play All
              </button>

              <button
                disabled={tracks.length === 0 || albumLoading}
                onClick={() => {
                  if (tracks.length > 0) {
                    const shuffled = [...tracks].sort(() => Math.random() - 0.5)
                    syncUrlSubView('now-playing')
                    onPlayTrack(shuffled[0], shuffled.slice(1))
                  }
                }}
                className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3.5 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-40 cursor-pointer shadow-sm"
              >
                <Icon name="shuffle" className="text-lg sm:text-xl" />
                Shuffle
              </button>

              <button
                disabled={tracks.length === 0 || albumLoading}
                onClick={(e) => queueAlbum(selectedAlbum, true, e, tracks)}
                title="Play album next"
                className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-40 cursor-pointer shadow-sm"
              >
                <Icon name="playlist_play" className="text-lg sm:text-xl" />
                Play Next
              </button>

              <button
                disabled={tracks.length === 0 || albumLoading}
                onClick={(e) => queueAlbum(selectedAlbum, false, e, tracks)}
                title="Add album to queue"
                className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-40 cursor-pointer shadow-sm"
              >
                <Icon name="playlist_add" className="text-lg sm:text-xl" />
                Add to Queue
              </button>
            </div>
          </div>
        </div>

        {/* Tracks List */}
        <div className="w-full max-w-full min-w-0 rounded-2xl glass-inset border border-[var(--outline-var)] overflow-hidden">
          {albumLoading ? (
            <div className="flex items-center justify-center gap-3 py-16 text-ink-soft">
              <Icon name="progress_activity" className="animate-spin text-2xl text-[var(--primary)]" />
              <span>Loading album songs…</span>
            </div>
          ) : tracks.length === 0 ? (
            <div className="py-12 text-center text-ink-soft">
              <p className="text-sm">No tracks found in this album.</p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--outline-var)]/30">
              {tracks.map((track, idx) => (
                <div
                  key={`${track.videoId}-${idx}`}
                  className="group flex min-h-[3.5rem] sm:min-h-[4rem] items-center gap-2 sm:gap-3 px-2.5 sm:px-4 py-2 sm:py-2.5 transition hover:bg-[var(--sc-high)]"
                >
                  <span className="w-5 sm:w-6 shrink-0 text-center text-xs tabular-nums text-ink-soft font-medium">
                    {idx + 1}
                  </span>

                  <button
                    onClick={() => {
                      syncUrlSubView('now-playing')
                      onPlayTrack(track, tracks.slice(idx + 1))
                    }}
                    className="relative h-9 w-9 sm:h-10 sm:w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--sc-high)] border border-[var(--outline-var)] cursor-pointer"
                  >
                    {track.thumbnail || selectedAlbum.thumbnail ? (
                      <img
                        src={track.thumbnail || selectedAlbum.thumbnail}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Icon name="music_note" className="text-lg sm:text-xl text-ink-soft" />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                      <Icon name="play_arrow" filled className="text-white text-base sm:text-lg" />
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MusicSourceIcon source={track.source} size={12} />
                      <p
                        onClick={() => {
                          syncUrlSubView('now-playing')
                          onPlayTrack(track, tracks.slice(idx + 1))
                        }}
                        className="truncate text-xs sm:text-base font-semibold text-ink hover:underline cursor-pointer leading-tight"
                        title={track.title}
                      >
                        {track.title}
                      </p>
                      {track.fileFormat && track.source === 'local' && (
                        <span className="shrink-0 rounded px-1 sm:px-1.5 py-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-wider bg-[var(--sc-high)] text-ink-soft border border-[var(--outline-var)]">
                          {track.fileFormat}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] sm:text-xs text-ink-soft leading-tight mt-0.5">
                      {track.artist}
                      {Boolean(track.duration) && (
                        <span className="sm:hidden text-ink-soft/80"> · {formatTime(track.duration)}</span>
                      )}
                    </p>
                  </div>

                  {Boolean(track.duration) && (
                    <span className="hidden sm:block shrink-0 text-xs tabular-nums text-ink-soft font-medium">
                      {formatTime(track.duration)}
                    </span>
                  )}

                  <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                    <button
                      onClick={() => onQueueTrack(track, true)}
                      title="Play next"
                      className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc)] hover:text-ink cursor-pointer transition"
                    >
                      <Icon name="playlist_play" className="text-base sm:text-lg" />
                    </button>
                    <button
                      onClick={() => onQueueTrack(track, false)}
                      title="Add to queue"
                      className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc)] hover:text-ink cursor-pointer transition"
                    >
                      <Icon name="playlist_add" className="text-base sm:text-lg" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // Add entire playlist to queue (either play next or append)
  const queuePlaylist = async (playlist: PlaylistItem, playNext: boolean = false, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setOpeningPlaylistId(playlist.id)
    try {
      let tracks = playlist.tracks
      if (!tracks || !tracks.length) {
        const res = await api.get<any>(`/api/ytmusic/playlist/${playlist.id}/songs?limit=25`)
        tracks = (Array.isArray(res?.tracks) ? res.tracks : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
      }
      if (tracks && tracks.length) {
        if (!currentTrack) {
          syncUrlSubView('now-playing')
          onPlayTrack(tracks[0], tracks.slice(1))
        } else {
          await api.post<any>(`/api/ytmusic/player/queue/batch?play_next=${playNext}`, { tracks })
          if (onQueueChange) {
            const nextQueue = playNext ? [...tracks, ...queue] : [...queue, ...tracks]
            onQueueChange(nextQueue)
          }
        }
      }
    } catch (err) {
      console.error('Failed to queue playlist tracks:', err)
    } finally {
      setOpeningPlaylistId(null)
    }
  }

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchTopResult(null)
      setSearchSongs([])
      setSearchAlbums([])
      setSearchVideos([])
      setLoading(false)
      return
    }
    setLoading(true)
    const handle = window.setTimeout(() => {
      api
        .get<any>(`/api/ytmusic/search?q=${encodeURIComponent(searchQuery)}&filter=all`)
        .then((res) => {
          if (Array.isArray(res)) {
            const tracks: Track[] = []
            const albums: AlbumItem[] = []
            for (const item of res) {
              if (item.browseId && (item.resultType === 'album' || item.trackCount !== undefined || item.browseId.startsWith('local:'))) {
                albums.push({
                  browseId: item.browseId,
                  playlistId: item.playlistId,
                  title: item.title || 'Unknown Album',
                  artist: item.artist || 'Unknown Artist',
                  thumbnail: thumbnailUrl(item),
                  year: item.year,
                  trackCount: item.trackCount,
                  source: item.source || (item.browseId.startsWith('local:') ? 'local' : 'youtube'),
                  fileFormat: item.fileFormat || item.file_format || item.formats || '',
                })
              } else {
                const trk = toTrack(item)
                if (trk) tracks.push(trk)
              }
            }
            setSearchTopResult(tracks[0] || null)
            setSearchSongs(tracks)
            setSearchAlbums(albums)
            setSearchVideos(tracks.filter((t) => t.isPureAudio === false))
          } else if (res && typeof res === 'object') {
            const top = res.topResult ? toTrack(res.topResult) : null
            const songs = (Array.isArray(res.songs) ? res.songs : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
            const albums: AlbumItem[] = Array.isArray(res.albums) ? res.albums : []
            const videos = (Array.isArray(res.videos) ? res.videos : []).map(toTrack).filter((t: Track | null): t is Track => Boolean(t))
            setSearchTopResult(top || songs[0] || videos[0] || null)
            setSearchSongs(songs)
            setSearchAlbums(albums)
            setSearchVideos(videos)
          } else {
            setSearchTopResult(null)
            setSearchSongs([])
            setSearchAlbums([])
            setSearchVideos([])
          }
        })
        .catch(() => {
          setSearchTopResult(null)
          setSearchSongs([])
          setSearchAlbums([])
          setSearchVideos([])
        })
        .finally(() => setLoading(false))
    }, 250)
    return () => window.clearTimeout(handle)
  }, [searchQuery])

  useEffect(() => {
    setLyrics('')
    if (!currentTrack || playerTab !== 'lyrics') return
    setLoadingLyrics(true)
    const params = new URLSearchParams()
    if (currentTrack.title) params.set('title', currentTrack.title)
    if (currentTrack.artist) params.set('artist', currentTrack.artist)
    if (currentTrack.album) params.set('album', currentTrack.album)
    const dur = durationSeconds || Number(currentTrack.duration) || 0
    if (dur > 0) params.set('duration', String(Math.round(dur)))
    api
      .get<any>(`/api/ytmusic/lyrics/${encodeURIComponent(currentTrack.videoId)}?${params.toString()}`)
      .then((res) => setLyrics(res?.plain || res?.lyrics || res?.text || ''))
      .catch(() => setLyrics(''))
      .finally(() => setLoadingLyrics(false))
  }, [currentTrack?.videoId, currentTrack?.title, currentTrack?.artist, currentTrack?.album, currentTrack?.duration, durationSeconds, playerTab])

  // Compute daily randomized layout presentation
  const dailyDateKey = now.toDateString()
  const dailyLayout = useMemo(() => {
    const rnd = getDateRandom(now)

    // Format for each of the 4 target playlists: 'icon' or 'songs'
    const targetPresentations = targetPlaylists.map((pl) => {
      const mode = rnd() > 0.5 ? ('songs' as const) : ('icon' as const)
      return {
        playlist: pl,
        mode,
      }
    })

    // Randomize whether Home 10 Playlists appear first or after a hero playlist
    const showHomeTop = rnd() > 0.35

    return {
      targetPresentations,
      showHomeTop,
    }
  }, [targetPlaylists, dailyDateKey])

  const searchIsOpen = Boolean(searchQuery.trim())
  const browseIsOpen = searchIsOpen || activeView === 'browse' || activeView === 'local' || !currentTrack
  const effectiveDuration = durationSeconds || currentTrack?.duration || 0

  // Render Top 10 YouTube Music Home Playlists in 2 rows of 5
  const renderHome10Playlists = () => {
    if (!homePlaylists.length) return null

    return (
      <section>
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">From YouTube Music</p>
          <h2 className="text-2xl font-bold text-ink tracking-tight">Featured Playlists for You</h2>
        </div>
        {/* 2 Rows of 5 Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {homePlaylists.map((pl) => (
            <div
              key={pl.id}
              className="group flex flex-col rounded-2xl glass-inset hover:bg-[var(--sc-high)] p-3 text-left transition border border-[var(--outline-var)]"
            >
              <div
                onClick={() => playAnyPlaylist(pl)}
                className="relative aspect-square w-full overflow-hidden rounded-xl bg-[var(--sc-high)] shadow-md cursor-pointer"
              >
                {pl.thumbnail ? (
                  <img
                    src={pl.thumbnail}
                    alt={pl.title}
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                  />
                ) : (
                  <Icon name="album" className="absolute inset-0 m-auto text-5xl text-ink-soft/40" />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-xl">
                    <Icon name="play_arrow" filled className="text-2xl" />
                  </span>
                </div>
                {openingPlaylistId === pl.id && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/60">
                    <Icon name="progress_activity" className="animate-spin text-3xl text-white" />
                  </span>
                )}
                {/* Top-right quick queue buttons */}
                <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 flex items-center gap-1 z-10">
                  <button
                    onClick={(e) => queuePlaylist(pl, true, e)}
                    title="Play playlist next"
                    className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                  >
                    <Icon name="playlist_play" className="text-lg sm:text-xl" />
                  </button>
                  <button
                    onClick={(e) => queuePlaylist(pl, false, e)}
                    title="Add playlist to queue"
                    className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                  >
                    <Icon name="playlist_add" className="text-base sm:text-lg" />
                  </button>
                </div>
              </div>
              <p
                onClick={() => playAnyPlaylist(pl)}
                className="mt-2 line-clamp-2 font-bold text-ink text-xs sm:text-base leading-snug cursor-pointer hover:underline"
              >
                {pl.title}
              </p>
              <p className="mt-0.5 line-clamp-1 text-[11px] sm:text-xs text-ink-soft leading-tight">{pl.subtitle}</p>
            </div>
          ))}
        </div>
      </section>
    )
  }

  return (
    <div className={`text-ink flex min-w-0 max-w-full flex-col overflow-x-hidden px-3 sm:px-4 lg:px-8 pb-20 lg:pb-6 ${browseIsOpen ? 'min-h-full' : 'h-full flex-1 min-h-0 overflow-hidden'}`}>
      {/* Top Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 mb-3 lg:mb-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-4">
          <h1 className="hidden text-2xl font-semibold tracking-tight text-ink sm:block lg:text-3xl mr-1 shrink-0">Music</h1>
          <div className="inline-flex shrink-0 items-center overflow-x-auto rounded-full bg-[var(--sc)] border border-[var(--outline-var)] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              onClick={() => syncUrlSubView('browse', '')}
              className={`flex h-9 shrink-0 items-center gap-1 md:h-11 md:gap-2 rounded-full px-2.5 sm:px-3 md:px-4 text-xs md:text-sm font-semibold transition cursor-pointer ${
                activeView === 'browse' && !searchIsOpen ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <Icon name="explore" className="text-lg md:text-xl" />
              <span>Browse</span>
            </button>
            <button
              onClick={() => syncUrlSubView('local', '')}
              className={`flex h-9 shrink-0 items-center gap-1 md:h-11 md:gap-2 rounded-full px-2.5 sm:px-3 md:px-4 text-xs md:text-sm font-semibold transition cursor-pointer ${
                activeView === 'local' && !searchIsOpen ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <MusicSourceIcon source="local" size={15} />
              <span className="whitespace-nowrap"><span className="hidden sm:inline">Local </span>Library</span>
            </button>
            <button
              disabled={!currentTrack}
              onClick={() => syncUrlSubView('now-playing', '')}
              className={`flex h-9 shrink-0 items-center gap-1 md:h-11 md:gap-2 rounded-full px-2.5 sm:px-3 md:px-4 text-xs md:text-sm font-semibold disabled:opacity-30 transition cursor-pointer ${
                activeView === 'now-playing' && !searchIsOpen ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              <Icon name="graphic_eq" className="text-lg md:text-xl" /> <span className="whitespace-nowrap"><span className="hidden sm:inline">Now </span>Playing</span>
            </button>
          </div>

          {/* Desktop Search Bar */}
          <div className="hidden md:relative md:flex md:flex-1 max-w-[36rem] items-center gap-2.5">
            <div className="relative flex-1">
              <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl text-ink-soft" />
              <input
                value={searchQuery}
                onChange={(e) => syncUrlSubView('browse', e.target.value, true)}
                placeholder="Search songs, albums, videos..."
                className="h-11 md:h-12 w-full rounded-2xl border border-[var(--outline-var)] bg-[var(--sc)] pl-12 pr-11 text-base text-ink outline-none placeholder:text-ink-soft/60 focus:border-[var(--primary)] shadow-inner"
              />
              {searchQuery && (
                <button
                  onClick={() => syncUrlSubView('browse', '')}
                  className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
          <TopClockHeader now={now} config={config} className="hidden sm:flex" />
        </div>
      </header>

      {/* Mobile Search Bar (next line below header, only in mobile view) */}
      <div className="flex md:hidden w-full items-center gap-2 mb-3 shrink-0">
        <div className="relative flex-1">
          <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xl text-ink-soft" />
          <input
            value={searchQuery}
            onChange={(e) => syncUrlSubView('browse', e.target.value, true)}
            placeholder="Search songs, albums, videos..."
            className="h-11 w-full rounded-2xl border border-[var(--outline-var)] bg-[var(--sc)] pl-11 pr-10 text-sm text-ink outline-none placeholder:text-ink-soft/60 focus:border-[var(--primary)] shadow-inner"
          />
          {searchQuery && (
            <button
              onClick={() => syncUrlSubView('browse', '')}
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
            >
              <Icon name="close" className="text-lg" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {browseIsOpen ? (
        <main className="mx-auto w-full max-w-6xl min-w-0 px-2 sm:px-4 py-4 md:px-8 md:py-7">
          {selectedAlbum ? (
            renderAlbumDetailView()
          ) : searchIsOpen ? (
            <>
              <div className="mb-6 space-y-4 border-b border-[var(--outline-var)] pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">Search results</p>
                  <h1 className="mt-1 text-2xl font-bold text-ink">
                    Results matching “{searchQuery}”
                  </h1>
                </div>

                {/* Category Filter Chips */}
                {!loading && (searchTopResult || searchSongs.length > 0 || searchAlbums.length > 0 || searchVideos.length > 0) && (
                  <div className="flex items-center gap-2 pt-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-full max-w-full">
                    <button
                      onClick={() => setSearchCategory('all')}
                      className={`flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold transition shrink-0 cursor-pointer ${
                        searchCategory === 'all'
                          ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                          : 'bg-[var(--sc)] text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink border border-[var(--outline-var)]'
                      }`}
                    >
                      All
                    </button>
                    {searchSongs.length > 0 && (
                      <button
                        onClick={() => setSearchCategory('songs')}
                        className={`flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold transition shrink-0 cursor-pointer ${
                          searchCategory === 'songs'
                            ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                            : 'bg-[var(--sc)] text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink border border-[var(--outline-var)]'
                        }`}
                      >
                        Songs
                      </button>
                    )}
                    {searchAlbums.length > 0 && (
                      <button
                        onClick={() => setSearchCategory('albums')}
                        className={`flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold transition shrink-0 cursor-pointer ${
                          searchCategory === 'albums'
                            ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                            : 'bg-[var(--sc)] text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink border border-[var(--outline-var)]'
                        }`}
                      >
                        Albums
                      </button>
                    )}
                    {(searchSongs.some((t) => t.source === 'local') || searchAlbums.some((a) => a.source === 'local')) && (
                      <button
                        onClick={() => setSearchCategory('local')}
                        className={`flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold transition shrink-0 cursor-pointer ${
                          searchCategory === 'local'
                            ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                            : 'bg-[var(--sc)] text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink border border-[var(--outline-var)]'
                        }`}
                      >
                        <MusicSourceIcon source="local" size={13} />
                        Local
                      </button>
                    )}
                    {searchVideos.length > 0 && (
                      <button
                        onClick={() => setSearchCategory('videos')}
                        className={`flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs md:text-sm font-semibold transition shrink-0 cursor-pointer ${
                          searchCategory === 'videos'
                            ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                            : 'bg-[var(--sc)] text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink border border-[var(--outline-var)]'
                        }`}
                      >
                        Videos
                      </button>
                    )}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="flex items-center justify-center gap-3 py-24 text-ink-soft">
                  <Icon name="progress_activity" className="animate-spin text-2xl text-[var(--primary)]" /> Finding results for “{searchQuery}”…
                </div>
              ) : (
                <div className="space-y-10">
                  {/* Top Result Card */}
                  {(searchCategory === 'all' || (searchCategory === 'local' && searchTopResult?.source === 'local')) && searchTopResult && (
                    <section>
                      <div className="group relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-6 rounded-2xl glass p-3.5 sm:p-5 border border-[var(--outline-var)] transition shadow-xl w-full max-w-full min-w-0">
                        <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
                          <button
                            onClick={() => {
                              syncUrlSubView('now-playing', '')
                              onPlayTrack(searchTopResult)
                            }}
                            className="relative h-16 w-16 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] shadow-md group/art cursor-pointer"
                          >
                            {searchTopResult.thumbnail ? (
                              <img src={searchTopResult.thumbnail} alt="" className="h-full w-full object-cover transition group-hover/art:scale-105" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Icon name="music_note" className="text-2xl sm:text-3xl text-ink-soft" />
                              </div>
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover/art:opacity-100 transition">
                              <Icon name="play_arrow" filled className="text-xl sm:text-2xl text-white" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                              <MusicSourceIcon source={searchTopResult.source} size={15} />
                              <h2
                                onClick={() => {
                                  syncUrlSubView('now-playing', '')
                                  onPlayTrack(searchTopResult)
                                }}
                                className="text-base sm:text-xl md:text-2xl font-bold text-ink leading-tight line-clamp-2 sm:line-clamp-1 cursor-pointer hover:underline"
                                title={searchTopResult.title}
                              >
                                {searchTopResult.title}
                              </h2>
                            </div>
                            <p className="mt-1 text-xs sm:text-base text-ink-soft truncate flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-ink">
                                {searchTopResult.source === 'local' ? 'Local' : searchTopResult.isPureAudio === false ? 'Video' : 'Song'}
                              </span>
                              <span>•</span>
                              <span className="font-medium text-ink">{searchTopResult.artist}</span>
                              {searchTopResult.duration ? (
                                <>
                                  <span>•</span>
                                  <span className="tabular-nums">{formatTime(searchTopResult.duration)}</span>
                                </>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        {/* Top Result Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto justify-start sm:justify-end mt-1 sm:mt-0">
                          <button
                            onClick={() => {
                              syncUrlSubView('now-playing', '')
                              onPlayTrack(searchTopResult)
                            }}
                            className="flex items-center gap-1.5 sm:gap-2 rounded-full bg-[var(--primary)] hover:brightness-110 px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-[var(--on-primary)] transition active:scale-95 shadow-md cursor-pointer"
                          >
                            <Icon name="play_arrow" filled className="text-lg sm:text-xl" />
                            Play
                          </button>
                          <button
                            onClick={() => onQueueTrack(searchTopResult, true)}
                            title="Play next"
                            className="flex items-center gap-1 sm:gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 cursor-pointer"
                          >
                            <Icon name="playlist_play" className="text-lg sm:text-xl" />
                            Play next
                          </button>
                          <button
                            onClick={() => onQueueTrack(searchTopResult, false)}
                            title="Add to queue"
                            className="flex items-center gap-1 sm:gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 cursor-pointer"
                          >
                            <Icon name="playlist_add" className="text-lg sm:text-xl" />
                            Save
                          </button>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Songs List */}
                  {(searchCategory === 'all' || searchCategory === 'songs') && searchSongs.length > 0 && (
                    <section>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
                          <Icon name="music_note" className="text-xl text-[var(--primary)]" />
                          Songs
                        </h2>
                      </div>
                      <div className="divide-y divide-[var(--outline-var)]/30 rounded-2xl glass-inset border border-[var(--outline-var)]">
                        {searchSongs.map((track, index) => (
                          <SongRow
                            key={`${track.videoId}-${index}`}
                            track={track}
                            index={index}
                            onPlay={() => {
                              syncUrlSubView('now-playing', '')
                              onPlayTrack(track)
                            }}
                            onQueue={(playNext) => onQueueTrack(track, playNext)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Albums Shelf */}
                  {(searchCategory === 'all' || searchCategory === 'albums') && searchAlbums.length > 0 && (
                    <section>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
                          <Icon name="album" className="text-xl text-[var(--primary)]" />
                          Albums
                        </h2>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                        {searchAlbums.map((album) => (
                          <div
                            key={album.browseId}
                            className="group relative flex flex-col rounded-2xl glass-inset p-2.5 sm:p-3 text-left transition hover:bg-[var(--sc-high)] border border-[var(--outline-var)]"
                          >
                            <div
                              onClick={() => openAlbum(album)}
                              className="relative aspect-square w-full overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] cursor-pointer"
                            >
                              {album.thumbnail ? (
                                <img
                                  src={album.thumbnail}
                                  alt={album.title}
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                  <Icon name="album" className="text-4xl text-ink-soft/30" />
                                </div>
                              )}

                              {/* Format Badge Tag on Top-Left */}
                              {album.fileFormat && (
                                <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-10 pointer-events-none">
                                  <span className="inline-flex items-center rounded-md bg-black/75 backdrop-blur-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow border border-white/15">
                                    {album.fileFormat}
                                  </span>
                                </div>
                              )}

                              {/* Center Play Overlay */}
                              <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                                <span
                                  onClick={(e) => playAlbum(album, e)}
                                  className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-lg transition transform group-hover:scale-105"
                                >
                                  {openingAlbumId === album.browseId || queueingAlbumId === album.browseId ? (
                                    <Icon name="progress_activity" className="animate-spin text-2xl" />
                                  ) : (
                                    <Icon name="play_arrow" filled className="text-2xl" />
                                  )}
                                </span>
                              </div>

                              {/* Top-Right Quick Queue Action Pills */}
                              <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 flex items-center gap-1 z-10">
                                <button
                                  onClick={(e) => queueAlbum(album, true, e)}
                                  title="Play album next"
                                  className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                                >
                                  <Icon name="playlist_play" className="text-lg sm:text-xl" />
                                </button>
                                <button
                                  onClick={(e) => queueAlbum(album, false, e)}
                                  title="Add album to queue"
                                  className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                                >
                                  <Icon name="playlist_add" className="text-base sm:text-lg" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2 flex items-start justify-between gap-1">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <MusicSourceIcon source={album.source} size={12} />
                                  <p
                                    onClick={() => openAlbum(album)}
                                    className="line-clamp-2 text-xs sm:text-sm font-semibold text-ink cursor-pointer hover:underline leading-snug"
                                    title={album.title}
                                  >
                                    {album.title}
                                  </p>
                                </div>
                                <p className="mt-0.5 line-clamp-1 text-xs text-ink-soft">
                                  {album.fileFormat && (
                                    <span className="font-semibold text-ink-soft/90 mr-1">{album.fileFormat} ·</span>
                                  )}
                                  {album.artist}
                                  {album.year ? ` · ${album.year}` : ''}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Videos List: only on the dedicated 'videos' tab or on 'all' when no songs/albums exist */}
                  {(searchCategory === 'videos' || (searchCategory === 'all' && searchSongs.length === 0 && searchAlbums.length === 0)) && searchVideos.length > 0 && (
                    <section>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
                          <Icon name="smart_display" className="text-xl text-[var(--primary)]" />
                          Videos
                        </h2>
                      </div>
                      <div className="divide-y divide-[var(--outline-var)]/30 rounded-2xl glass-inset border border-[var(--outline-var)]">
                        {searchVideos.map((track, index) => (
                          <SongRow
                            key={`${track.videoId}-video-${index}`}
                            track={track}
                            index={index}
                            onPlay={() => {
                              syncUrlSubView('now-playing', '')
                              onPlayTrack(track)
                            }}
                            onQueue={(playNext) => onQueueTrack(track, playNext)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Empty state */}
                  {!searchTopResult && searchSongs.length === 0 && searchAlbums.length === 0 && searchVideos.length === 0 && (
                    <div className="py-24 text-center text-ink-soft">
                      <Icon name="search_off" className="mx-auto text-4xl text-ink-soft/40 mb-2" />
                      <p className="text-base font-medium">No results found for “{searchQuery}”</p>
                      <p className="text-xs text-ink-soft/70 mt-1">Try searching for a different song, artist, or album</p>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : activeView === 'local' ? (
            <div className="space-y-8">
              {/* Local Library Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--outline-var)]/60 pb-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <MusicSourceIcon source="local" size={22} />
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                      Local Music Library
                    </h1>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-ink-soft">
                    Mounted from <span className="font-mono text-ink">/Media/Music</span> · {localStatus?.totalTracks || 0} tracks indexed · {localAlbums.length} albums
                  </p>
                </div>

                <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full sm:w-auto">
                  {/* Category Switcher: Albums / Artists / Genres */}
                  <div className="flex rounded-xl bg-[var(--sc)] border border-[var(--outline-var)] p-1 overflow-x-auto max-w-full [scrollbar-width:none]">
                    <button
                      onClick={() => {
                        if (selectedArtist || selectedGenre) setLocalAlbums([])
                        setSelectedArtist(null)
                        setSelectedGenre(null)
                        setLocalTab('albums')
                      }}
                      className={`px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                        localTab === 'albums' && !selectedArtist && !selectedGenre
                          ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                          : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      Albums ({localAlbums.length})
                    </button>
                    <button
                      onClick={() => setLocalTab('artists')}
                      className={`px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                        localTab === 'artists'
                          ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                          : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      Artists ({localArtists.length})
                    </button>
                    <button
                      onClick={() => setLocalTab('genres')}
                      className={`px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                        localTab === 'genres'
                          ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                          : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      Genres ({localGenres.length})
                    </button>
                  </div>

                  {/* Rescan Button */}
                  <button
                    onClick={triggerRescan}
                    disabled={scanningStatus}
                    title="Rescan /Media/Music directory"
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <Icon name="sync" className={`text-base ${scanningStatus ? 'animate-spin' : ''}`} />
                    {scanningStatus ? 'Scanning…' : 'Rescan'}
                  </button>
                </div>
              </div>

              {/* Filter by artist banner */}
              {selectedArtist && (() => {
                const artistMeta = localArtists.find((a) => (a.artist || '').toLowerCase() === selectedArtist.toLowerCase())
                const albumCount = artistMeta?.albumCount ?? localAlbums.filter((a) => a.artist.toLowerCase() === selectedArtist.toLowerCase()).length
                const trackCount = artistMeta?.trackCount
                const isOpening = openingArtistOrGenre === selectedArtist
                const isQueueing = queueingArtistOrGenre === selectedArtist

                return (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[var(--sc-high)] border border-[var(--outline-var)] rounded-2xl p-4 sm:p-5 shadow-sm">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-container)] text-[var(--on-primary-container)] border border-[var(--primary)]/30 shadow-sm">
                        <Icon name="person" className="text-2xl" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] uppercase font-bold tracking-wider text-ink-soft">
                            Artist
                          </span>
                        </div>
                        <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
                          {selectedArtist}
                        </h2>
                        <p className="text-xs sm:text-sm text-ink-soft">
                          {albumCount} {albumCount === 1 ? 'album' : 'albums'}{trackCount !== undefined ? ` · ${trackCount} tracks` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                      <button
                        onClick={(e) => playArtist(selectedArtist, false, e)}
                        disabled={isOpening || isQueueing}
                        className="flex items-center gap-1.5 rounded-full bg-[var(--primary)] hover:brightness-110 px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-[var(--on-primary)] transition active:scale-95 shadow-md disabled:opacity-50 cursor-pointer"
                      >
                        {isOpening ? (
                          <Icon name="sync" className="text-base animate-spin" />
                        ) : (
                          <Icon name="play_arrow" filled className="text-lg" />
                        )}
                        <span>Play All</span>
                      </button>

                      <button
                        onClick={(e) => playArtist(selectedArtist, true, e)}
                        disabled={isOpening || isQueueing}
                        className="flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="shuffle" className="text-base" />
                        <span>Shuffle</span>
                      </button>

                      <button
                        onClick={(e) => queueArtist(selectedArtist, true, e)}
                        disabled={isOpening || isQueueing}
                        title="Play artist next"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="playlist_play" className="text-lg" />
                        <span className="hidden sm:inline">Play Next</span>
                      </button>

                      <button
                        onClick={(e) => queueArtist(selectedArtist, false, e)}
                        disabled={isOpening || isQueueing}
                        title="Add all songs by artist to queue"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="playlist_add" className="text-lg" />
                        <span className="hidden sm:inline">Queue</span>
                      </button>

                      <button
                        onClick={() => {
                          setLocalAlbums([])
                          setSelectedArtist(null)
                        }}
                        title="Show all albums"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink-soft hover:text-ink transition active:scale-95 cursor-pointer shadow-sm ml-0"
                      >
                        <Icon name="close" className="text-base" />
                        <span>All Albums</span>
                      </button>
                    </div>
                  </div>
                )
              })()}

              {/* Filter by genre banner */}
              {selectedGenre && (() => {
                const genreMeta = localGenres.find((g) => (g.genre || '').toLowerCase() === selectedGenre.toLowerCase())
                const albumCount = genreMeta?.albumCount ?? localAlbums.length
                const trackCount = genreMeta?.trackCount
                const isOpening = openingArtistOrGenre === selectedGenre
                const isQueueing = queueingArtistOrGenre === selectedGenre

                return (
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[var(--sc-high)] border border-[var(--outline-var)] rounded-2xl p-4 sm:p-5 shadow-sm">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-container)] text-[var(--on-primary-container)] border border-[var(--primary)]/30 shadow-sm">
                        <Icon name="style" className="text-2xl" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] uppercase font-bold tracking-wider text-ink-soft">
                            Genre
                          </span>
                        </div>
                        <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
                          {selectedGenre}
                        </h2>
                        <p className="text-xs sm:text-sm text-ink-soft">
                          {albumCount} {albumCount === 1 ? 'album' : 'albums'}{trackCount !== undefined ? ` · ${trackCount} tracks` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                      <button
                        onClick={(e) => playGenre(selectedGenre, false, e)}
                        disabled={isOpening || isQueueing}
                        className="flex items-center gap-1.5 rounded-full bg-[var(--primary)] hover:brightness-110 px-4 sm:px-5 py-2 text-xs sm:text-sm font-bold text-[var(--on-primary)] transition active:scale-95 shadow-md disabled:opacity-50 cursor-pointer"
                      >
                        {isOpening ? (
                          <Icon name="sync" className="text-base animate-spin" />
                        ) : (
                          <Icon name="play_arrow" filled className="text-lg" />
                        )}
                        <span>Play All</span>
                      </button>

                      <button
                        onClick={(e) => playGenre(selectedGenre, true, e)}
                        disabled={isOpening || isQueueing}
                        className="flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="shuffle" className="text-base" />
                        <span>Shuffle</span>
                      </button>

                      <button
                        onClick={(e) => queueGenre(selectedGenre, true, e)}
                        disabled={isOpening || isQueueing}
                        title="Play genre next"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="playlist_play" className="text-lg" />
                        <span className="hidden sm:inline">Play Next</span>
                      </button>

                      <button
                        onClick={(e) => queueGenre(selectedGenre, false, e)}
                        disabled={isOpening || isQueueing}
                        title="Add all songs in genre to queue"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        <Icon name="playlist_add" className="text-lg" />
                        <span className="hidden sm:inline">Queue</span>
                      </button>

                      <button
                        onClick={() => {
                          setLocalAlbums([])
                          setSelectedGenre(null)
                        }}
                        title="Show all albums"
                        className="flex items-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-2 text-xs sm:text-sm font-semibold text-ink-soft hover:text-ink transition active:scale-95 cursor-pointer shadow-sm ml-0"
                      >
                        <Icon name="close" className="text-base" />
                        <span>All Albums</span>
                      </button>
                    </div>
                  </div>
                )
              })()}

              {/* Albums View */}
              {localTab === 'albums' && (
                <div>
                  {localAlbumsLoading && localAlbums.length === 0 ? (
                    <div className="py-24 text-center text-ink-soft">
                      <Icon name="progress_activity" className="mx-auto text-4xl animate-spin text-[var(--primary)] mb-3" />
                      <p className="text-sm font-medium">Loading albums…</p>
                    </div>
                  ) : localAlbums.length === 0 ? (
                    <div className="py-24 text-center text-ink-soft">
                      <Icon name="album" className="mx-auto text-5xl text-ink-soft/30 mb-3" />
                      <p className="text-base font-medium">No albums found in /Media/Music</p>
                      <p className="text-xs text-ink-soft/70 mt-1">Click Rescan to index files in /Media/Music</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                      {(selectedArtist
                        ? localAlbums.filter((a) => a.artist.toLowerCase() === selectedArtist.toLowerCase())
                        : localAlbums
                      ).map((album) => (
                        <div
                          key={album.browseId}
                          className="group relative flex flex-col rounded-2xl glass-inset p-3 text-left transition hover:bg-[var(--sc-high)] border border-[var(--outline-var)]"
                        >
                          <div
                            onClick={() => openAlbum(album)}
                            className="relative aspect-square w-full overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] cursor-pointer"
                          >
                            {album.thumbnail ? (
                              <img
                                src={album.thumbnail}
                                alt={album.title}
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Icon name="album" className="text-4xl text-ink-soft/30" />
                              </div>
                            )}

                            {/* Format Badge Tag on Top-Left */}
                            {album.fileFormat && (
                              <div className="absolute top-2 left-2 z-10 pointer-events-none">
                                <span className="inline-flex items-center rounded-md bg-black/75 backdrop-blur-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow border border-white/15">
                                  {album.fileFormat}
                                </span>
                              </div>
                            )}

                            <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                              <span
                                onClick={(e) => playAlbum(album, e)}
                                className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-lg transition transform group-hover:scale-105"
                              >
                                {openingAlbumId === album.browseId || queueingAlbumId === album.browseId ? (
                                  <Icon name="progress_activity" className="animate-spin text-2xl" />
                                ) : (
                                  <Icon name="play_arrow" filled className="text-2xl" />
                                )}
                              </span>
                            </div>

                            <div className="absolute top-2 right-2 flex items-center gap-1 z-10">
                              <button
                                onClick={(e) => queueAlbum(album, true, e)}
                                title="Play album next"
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                              >
                                <Icon name="playlist_play" className="text-xl" />
                              </button>
                              <button
                                onClick={(e) => queueAlbum(album, false, e)}
                                title="Add album to queue"
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                              >
                                <Icon name="playlist_add" className="text-lg" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <MusicSourceIcon source="local" size={12} />
                              <p
                                onClick={() => openAlbum(album)}
                                className="truncate font-bold text-ink text-sm sm:text-base leading-snug cursor-pointer hover:underline"
                                title={album.title}
                              >
                                {album.title}
                              </p>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-ink-soft">
                              {album.fileFormat && (
                                <span className="font-semibold text-ink-soft/90 mr-1">{album.fileFormat} ·</span>
                              )}
                              <span
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setLocalAlbums([])
                                  setSelectedArtist(album.artist)
                                  setSelectedGenre(null)
                                  setLocalTab('albums')
                                }}
                                className="hover:underline hover:text-[var(--primary)] cursor-pointer"
                                title={`Filter by ${album.artist}`}
                              >
                                {album.artist}
                              </span>
                              {album.year ? ` · ${album.year}` : ''}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Artists View */}
              {localTab === 'artists' && (
                <div className="space-y-4">
                  {localArtists.length === 0 ? (
                    <div className="py-24 text-center text-ink-soft">
                      <Icon name="person" className="mx-auto text-5xl text-ink-soft/30 mb-3" />
                      <p className="text-base font-medium">No artists found in /Media/Music</p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="relative flex-1 max-w-md">
                          <Icon
                            name="search"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-ink-soft"
                          />
                          <input
                            type="text"
                            value={artistSearch}
                            onChange={(e) => setArtistSearch(e.target.value)}
                            placeholder={`Search ${localArtists.length} artists…`}
                            aria-label="Search artists"
                            className="w-full rounded-full border border-[var(--outline-var)] bg-[var(--sc)] py-2 pl-10 pr-9 text-sm text-ink placeholder:text-ink-soft/70 focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 transition"
                          />
                          {artistSearch && (
                            <button
                              type="button"
                              onClick={() => setArtistSearch('')}
                              aria-label="Clear artist search"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                            >
                              <Icon name="close" className="text-base" />
                            </button>
                          )}
                        </div>
                        {artistSearch.trim() && (
                          <p className="text-xs sm:text-sm text-ink-soft">
                            Showing {filteredLocalArtists.length} of {localArtists.length} artists
                          </p>
                        )}
                      </div>

                      {filteredLocalArtists.length === 0 ? (
                        <div className="py-16 text-center text-ink-soft">
                          <Icon name="search_off" className="mx-auto text-4xl text-ink-soft/30 mb-2" />
                          <p className="text-sm sm:text-base font-medium">No artists matching "{artistSearch.trim()}"</p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                          {filteredLocalArtists.map((artistItem) => {
                        const isOpening = openingArtistOrGenre === artistItem.artist
                        return (
                          <div
                            key={artistItem.artist}
                            onClick={() => {
                              setLocalAlbums([])
                              setSelectedArtist(artistItem.artist)
                              setSelectedGenre(null)
                              setLocalTab('albums')
                            }}
                            className="flex flex-col gap-3 p-3.5 sm:p-4 rounded-2xl glass-inset border border-[var(--outline-var)] hover:bg-[var(--sc-high)] transition cursor-pointer group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--sc-high)] border border-[var(--outline-var)] text-ink-soft group-hover:text-ink">
                                <Icon name="person" className="text-xl" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-ink text-sm sm:text-base truncate group-hover:underline" title={artistItem.artist}>
                                  {artistItem.artist}
                                </p>
                                <p className="text-xs text-ink-soft truncate">
                                  {artistItem.albumCount} {artistItem.albumCount === 1 ? 'album' : 'albums'} · {artistItem.trackCount} tracks
                                </p>
                              </div>
                              <Icon name="chevron_right" className="text-ink-soft group-hover:text-ink text-lg shrink-0" />
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => playArtist(artistItem.artist, false, e)}
                                disabled={isOpening}
                                title={`Play all songs by ${artistItem.artist} in discography order`}
                                aria-label={`Play all songs by ${artistItem.artist}`}
                                className="flex flex-1 h-8 items-center justify-center gap-1 rounded-full bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)] hover:brightness-110 active:scale-95 transition shadow-sm cursor-pointer disabled:opacity-50"
                              >
                                {isOpening ? (
                                  <Icon name="sync" className="text-sm animate-spin" />
                                ) : (
                                  <Icon name="play_arrow" filled className="text-base" />
                                )}
                                <span>Play All</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => playArtist(artistItem.artist, true, e)}
                                disabled={isOpening}
                                title={`Shuffle all songs by ${artistItem.artist}`}
                                aria-label={`Shuffle all songs by ${artistItem.artist}`}
                                className="flex flex-1 h-8 items-center justify-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 text-xs font-semibold text-ink active:scale-95 transition shadow-sm cursor-pointer disabled:opacity-50"
                              >
                                <Icon name="shuffle" className="text-sm" />
                                <span>Shuffle</span>
                              </button>
                            </div>
                          </div>
                        )
                      })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Genres View */}
              {localTab === 'genres' && (
                <div>
                  {localGenres.length === 0 ? (
                    <div className="py-24 text-center text-ink-soft">
                      <Icon name="style" className="mx-auto text-5xl text-ink-soft/30 mb-3" />
                      <p className="text-base font-medium">No genres found in /Media/Music</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {localGenres.map((genreItem) => {
                        const isOpening = openingArtistOrGenre === genreItem.genre
                        return (
                          <div
                            key={genreItem.genre}
                            onClick={() => {
                              setLocalAlbums([])
                              setSelectedGenre(genreItem.genre)
                              setSelectedArtist(null)
                              setLocalTab('albums')
                            }}
                            className="flex flex-col gap-3 p-3.5 sm:p-4 rounded-2xl glass-inset border border-[var(--outline-var)] hover:bg-[var(--sc-high)] transition cursor-pointer group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--sc-high)] border border-[var(--outline-var)] text-ink-soft group-hover:text-ink">
                                <Icon name="style" className="text-xl" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-ink text-sm sm:text-base truncate group-hover:underline" title={genreItem.genre}>
                                  {genreItem.genre}
                                </p>
                                <p className="text-xs text-ink-soft truncate">
                                  {genreItem.albumCount} {genreItem.albumCount === 1 ? 'album' : 'albums'} · {genreItem.trackCount} tracks
                                </p>
                              </div>
                              <Icon name="chevron_right" className="text-ink-soft group-hover:text-ink text-lg shrink-0" />
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => playGenre(genreItem.genre, false, e)}
                                disabled={isOpening}
                                title={`Play all songs in ${genreItem.genre} in year order`}
                                aria-label={`Play all songs in ${genreItem.genre}`}
                                className="flex flex-1 h-8 items-center justify-center gap-1 rounded-full bg-[var(--primary)] px-3 text-xs font-bold text-[var(--on-primary)] hover:brightness-110 active:scale-95 transition shadow-sm cursor-pointer disabled:opacity-50"
                              >
                                {isOpening ? (
                                  <Icon name="sync" className="text-sm animate-spin" />
                                ) : (
                                  <Icon name="play_arrow" filled className="text-base" />
                                )}
                                <span>Play All</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => playGenre(genreItem.genre, true, e)}
                                disabled={isOpening}
                                title={`Shuffle all songs in ${genreItem.genre}`}
                                aria-label={`Shuffle all songs in ${genreItem.genre}`}
                                className="flex flex-1 h-8 items-center justify-center gap-1 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 text-xs font-semibold text-ink active:scale-95 transition shadow-sm cursor-pointer disabled:opacity-50"
                              >
                                <Icon name="shuffle" className="text-sm" />
                                <span>Shuffle</span>
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-12">
              {/* Local Library Shelf (/Media/Music) */}
              {localAlbums.length > 0 && (
                <section className="pt-2">
                  <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--outline-var)]/40 pb-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft flex items-center gap-1.5">
                        <MusicSourceIcon source="local" size={13} /> Local Library · /Media/Music
                      </p>
                      <h3 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">Local Albums</h3>
                    </div>
                    <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                      <button
                        onClick={() => setReshuffleKey((k) => k + 1)}
                        title="Shuffle albums"
                        className="flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink px-2.5 py-1 rounded-lg border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] transition cursor-pointer"
                      >
                        <Icon name="shuffle" className="text-sm" />
                        <span>Shuffle</span>
                      </button>
                      <span className="text-xs text-ink-soft font-medium">
                        {localAlbums.length} albums · {localStatus?.totalTracks || ''} tracks
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                    {randomBrowseAlbums.map((album) => (
                      <div
                        key={album.browseId}
                        className="group relative flex flex-col rounded-2xl glass-inset p-2.5 sm:p-3 text-left transition hover:bg-[var(--sc-high)] border border-[var(--outline-var)]"
                      >
                        <div
                          onClick={() => openAlbum(album)}
                          className="relative aspect-square w-full overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] cursor-pointer"
                        >
                          {album.thumbnail ? (
                            <img
                              src={album.thumbnail}
                              alt={album.title}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Icon name="album" className="text-4xl text-ink-soft/30" />
                            </div>
                          )}

                          {/* Format Badge Tag on Top-Left */}
                          {album.fileFormat && (
                            <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-10 pointer-events-none">
                              <span className="inline-flex items-center rounded-md bg-black/75 backdrop-blur-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow border border-white/15">
                                {album.fileFormat}
                              </span>
                            </div>
                          )}

                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                            <span
                              onClick={(e) => playAlbum(album, e)}
                              className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-lg transition transform group-hover:scale-105"
                            >
                              {openingAlbumId === album.browseId || queueingAlbumId === album.browseId ? (
                                <Icon name="progress_activity" className="animate-spin text-2xl" />
                              ) : (
                                <Icon name="play_arrow" filled className="text-2xl" />
                              )}
                            </span>
                          </div>

                          <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 flex items-center gap-1 z-10">
                            <button
                              onClick={(e) => queueAlbum(album, true, e)}
                              title="Play album next"
                              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                            >
                              <Icon name="playlist_play" className="text-lg sm:text-xl" />
                            </button>
                            <button
                              onClick={(e) => queueAlbum(album, false, e)}
                              title="Add album to queue"
                              className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--surface)]/90 hover:bg-[var(--surface)] text-ink border border-[var(--outline-var)] transition shadow hover:scale-105 cursor-pointer"
                            >
                              <Icon name="playlist_add" className="text-base sm:text-lg" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex items-start justify-between gap-1">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <MusicSourceIcon source="local" size={12} />
                              <p
                                onClick={() => openAlbum(album)}
                                className="line-clamp-2 text-xs sm:text-sm font-semibold text-ink cursor-pointer hover:underline leading-snug"
                                title={album.title}
                              >
                                {album.title}
                              </p>
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] sm:text-xs text-ink-soft leading-tight">
                              {album.artist}
                              {album.year ? ` · ${album.year}` : ''}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {discoveryLoading && (
                <div className="flex items-center justify-center gap-3 py-16 text-ink-soft">
                  <Icon name="progress_activity" className="animate-spin text-2xl text-[var(--primary)]" /> Loading YouTube Music…
                </div>
              )}

              {/* Home 10 Playlists (when placed at top in daily layout) */}
              {!discoveryLoading && dailyLayout.showHomeTop && renderHome10Playlists()}

              {/* The 4 Target Playlists with Daily Randomized Presentations */}
              {!discoveryLoading &&
                dailyLayout.targetPresentations.map(({ playlist: pl, mode }) => {
                  return (
                    <section key={pl.id} className="pt-2">
                      {mode === 'icon' ? (
                        /* Presentation A: Large Hero Icon Card */
                        <div className="rounded-3xl border border-[var(--outline-var)] glass p-6 sm:p-7 backdrop-blur-xl flex flex-col sm:flex-row items-center gap-6 shadow-xl">
                          <div className="relative aspect-square w-44 sm:w-52 shrink-0 overflow-hidden rounded-2xl bg-[var(--sc-high)] border border-[var(--outline-var)] shadow-2xl">
                            {pl.thumbnail ? (
                              <img
                                src={highResolutionArtwork(pl.thumbnail)}
                                alt={pl.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Icon name="album" className="absolute inset-0 m-auto text-7xl text-ink-soft/30" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 text-center sm:text-left">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary-container)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--on-primary-container)] border border-[var(--primary)]/30">
                              <Icon name="playlist_play" className="text-base" /> Playlist
                            </span>
                            <h3 className="mt-2.5 text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                              {pl.title}
                            </h3>
                            <p className="mt-1 text-sm text-ink-soft">
                              {pl.tracks?.length || 25} tracks curated for today
                            </p>
                            <div className="mt-5 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                              <button
                                onClick={() => playAnyPlaylist(pl)}
                                className="inline-flex items-center gap-2 rounded-full bg-[var(--primary)] hover:brightness-110 px-6 py-3 text-sm font-bold text-[var(--on-primary)] shadow-lg transition active:scale-95 cursor-pointer"
                              >
                                <Icon name="play_arrow" filled className="text-xl" />
                                <span>Play Playlist</span>
                              </button>
                              <button
                                onClick={() => queuePlaylist(pl, true)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-4 py-2.5 text-sm font-semibold text-ink transition active:scale-95 cursor-pointer"
                              >
                                <Icon name="playlist_play" className="text-xl" />
                                <span>Play next</span>
                              </button>
                              <button
                                onClick={() => queuePlaylist(pl, false)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-4 py-2.5 text-sm font-semibold text-ink transition active:scale-95 cursor-pointer"
                              >
                                <Icon name="playlist_add" className="text-xl" />
                                <span>Add to queue</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Presentation B: Expanded Song List Grid */
                        <div className="space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--outline-var)]/40 pb-3">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">
                                Playlist Tracklist
                              </p>
                              <h3 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">{pl.title}</h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => playAnyPlaylist(pl)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)] text-[var(--on-primary)] hover:brightness-110 px-3.5 sm:px-4 py-1.5 text-xs font-bold transition active:scale-95 shadow-sm cursor-pointer"
                              >
                                <Icon name="play_arrow" filled className="text-base" />
                                <span>Play All</span>
                              </button>
                              <button
                                onClick={() => queuePlaylist(pl, true)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-1.5 text-xs font-semibold text-ink transition active:scale-95 cursor-pointer"
                              >
                                <Icon name="playlist_play" className="text-base" />
                                <span>Play next</span>
                              </button>
                              <button
                                onClick={() => queuePlaylist(pl, false)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] px-3 py-1.5 text-xs font-semibold text-ink transition active:scale-95 cursor-pointer"
                              >
                                <Icon name="playlist_add" className="text-base" />
                                <span>Queue All</span>
                              </button>
                            </div>
                          </div>
                          {pl.tracks && pl.tracks.length ? (
                            <div className="grid grid-cols-1 gap-x-5 lg:grid-cols-2">
                              {pl.tracks.slice(0, 10).map((track, index) => (
                                <SongRow
                                  key={`${track.videoId}-${index}`}
                                  track={track}
                                  index={index}
                                  onPlay={() => {
                                    syncUrlSubView('now-playing', '')
                                    onPlayTrack(track, pl.tracks?.slice(index + 1))
                                  }}
                                  onQueue={(playNext) => onQueueTrack(track, playNext)}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-xl glass-inset p-8 text-center text-ink-soft border border-[var(--outline-var)]">
                              Songs are loading…
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  )
                })}

              {/* Home 10 Playlists (when placed after target playlists in daily layout) */}
              {!discoveryLoading && !dailyLayout.showHomeTop && renderHome10Playlists()}
            </div>
          )}
        </main>
      ) : (
        /* Now Playing View */
        <main className="glass flex-1 min-h-0 overflow-hidden flex flex-col xl:grid xl:grid-cols-[minmax(24rem,1.1fr)_minmax(24rem,0.9fr)]">
          {/* Desktop Artwork View */}
          <section className="hidden xl:flex h-full min-w-0 flex-col items-center justify-center overflow-hidden p-8">
            <div
              className="max-w-full"
              style={{ width: 'min(100%, max(16rem, calc(100dvh - 12rem)))' }}
            >
              <div className="aspect-square w-full overflow-hidden rounded-2xl bg-[var(--sc-lowest)] border border-[var(--outline-var)] shadow-2xl shadow-black/20 dark:shadow-black/60">
                {currentTrack?.thumbnail ? (
                  <img
                    src={highResolutionArtwork(currentTrack.thumbnail)}
                    alt={currentTrack.title}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-ink-soft/40">
                    <Icon name="album" className="text-8xl" />
                    <p className="mt-4 text-lg font-medium text-ink-soft">Choose a song to begin</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Mobile Player Bar */}
          <section className="flex shrink-0 flex-col border-b border-[var(--outline-var)] bg-[var(--sc)]/40 p-3 md:p-4 xl:hidden">
            {currentTrack && (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--sc-high)] border border-[var(--outline-var)] shadow-md">
                    {currentTrack.thumbnail ? (
                      <img
                        src={highResolutionArtwork(currentTrack.thumbnail)}
                        alt={currentTrack.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-ink-soft/40">
                        <Icon name="music_note" className="text-2xl" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MusicSourceIcon source={currentTrack.source} size={13} />
                      <h1 className="line-clamp-2 sm:truncate text-sm sm:text-base font-bold text-ink leading-tight">
                        {currentTrack.title}
                      </h1>
                      <FileFormatBadge track={currentTrack} />
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-soft">
                      {currentTrack.artist}
                      {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                    </p>
                  </div>

                  {/* Tablet / Desktop Inline Controls (hidden on mobile < sm) */}
                  <div className="hidden sm:flex shrink-0 items-center gap-1">
                    <button
                      onClick={onPrevTrack}
                      aria-label="Previous song"
                      className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="skip_previous" className="text-2xl" />
                    </button>
                    <button
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? (isBuffering ? 'Buffering' : 'Pause') : 'Play'}
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)] shadow-md transition hover:scale-105 cursor-pointer"
                    >
                      {isPlaying && isBuffering ? (
                        <Icon name="progress_activity" className="animate-spin text-2xl" />
                      ) : (
                        <Icon name={isPlaying ? 'pause' : 'play_arrow'} filled className="text-2xl" />
                      )}
                    </button>
                    <button
                      onClick={onNextTrack}
                      aria-label="Next song"
                      className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="skip_next" className="text-2xl" />
                    </button>
                    <button
                      onClick={handleShuffleQueue}
                      disabled={editableQueue.length < 2}
                      title="Shuffle queue"
                      aria-label="Shuffle queue"
                      className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                    >
                      <Icon name="shuffle" className="text-xl" />
                    </button>
                    <button
                      onClick={(e) => {
                        setAirPlayAnchorEl(e.currentTarget)
                        setShowAirPlayModal(true)
                      }}
                      title="Choose AirPlay rooms"
                      aria-label="Choose AirPlay rooms"
                      className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="airplay" className="text-xl" />
                    </button>
                  </div>

                  {/* Mobile-only AirPlay button on top-right */}
                  <button
                    onClick={(e) => {
                      setAirPlayAnchorEl(e.currentTarget)
                      setShowAirPlayModal(true)
                    }}
                    title="Choose AirPlay rooms"
                    aria-label="Choose AirPlay rooms"
                    className="flex sm:hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--outline-var)] bg-[var(--sc)] hover:bg-[var(--sc-high)] text-ink-soft hover:text-ink cursor-pointer transition active:scale-95"
                  >
                    <Icon name="airplay" className="text-xl" />
                  </button>
                </div>

                {/* Progress Bar */}
                <PlaybackProgress className="mt-2.5 flex items-center gap-2 text-[11px] tabular-nums text-ink-soft" duration={effectiveDuration} onSeek={onSeek} />

                {/* Mobile Playback Controls Row (Centered, prominent touch targets) */}
                <div className="mt-2.5 flex items-center justify-center gap-5 sm:hidden">
                  <button
                    onClick={handleShuffleQueue}
                    disabled={editableQueue.length < 2}
                    title="Shuffle queue"
                    aria-label="Shuffle queue"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink disabled:opacity-35 disabled:pointer-events-none transition active:scale-95 cursor-pointer"
                  >
                    <Icon name="shuffle" className="text-xl" />
                  </button>
                  <button
                    onClick={onPrevTrack}
                    aria-label="Previous song"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink transition active:scale-95 cursor-pointer"
                  >
                    <Icon name="skip_previous" className="text-3xl" />
                  </button>
                  <button
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? (isBuffering ? 'Buffering' : 'Pause') : 'Play'}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary)] hover:brightness-110 text-[var(--on-primary)] shadow-md transition hover:scale-105 active:scale-95 cursor-pointer"
                  >
                    {isPlaying && isBuffering ? (
                      <Icon name="progress_activity" className="animate-spin text-2xl" />
                    ) : (
                      <Icon name={isPlaying ? 'pause' : 'play_arrow'} filled className="text-2xl" />
                    )}
                  </button>
                  <button
                    onClick={onNextTrack}
                    aria-label="Next song"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink transition active:scale-95 cursor-pointer"
                  >
                    <Icon name="skip_next" className="text-3xl" />
                  </button>
                </div>

                {/* Inline All-Speakers Master Volume (Mobile & Tablet) */}
                {onMasterVolumeChange && (
                  <div className="mt-2.5 flex items-center gap-2.5 px-1">
                    <Icon
                      name={masterVolume <= 0 ? 'volume_off' : masterVolume < 50 ? 'volume_down' : 'volume_up'}
                      className="text-lg text-ink-soft shrink-0"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={masterVolume}
                      onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
                      aria-label="All speakers volume"
                      className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--sc-high)] accent-[var(--primary)]"
                    />
                    <span className="w-9 text-right text-[11px] font-medium tabular-nums text-ink-soft shrink-0">
                      {masterVolume}%
                    </span>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Right/Bottom Panel: Controls + Queue/Lyrics */}
          <aside className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden xl:border-l xl:border-[var(--outline-var)]">
            {currentTrack && (
              <div className="hidden border-b border-[var(--outline-var)] px-6 py-5 xl:block">
                <div className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <MusicSourceIcon source={currentTrack.source} size={14} />
                      <h1 className="truncate text-xl font-bold text-ink">{currentTrack.title}</h1>
                      <FileFormatBadge track={currentTrack} />
                    </div>
                    <p className="mt-1 truncate text-sm text-ink-soft">
                      {currentTrack.artist}
                      {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      onClick={onPrevTrack}
                      aria-label="Previous song"
                      className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="skip_previous" className="text-3xl" />
                    </button>
                    <button
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? (isBuffering ? 'Buffering' : 'Pause') : 'Play'}
                      className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)] hover:brightness-110 text-[var(--on-primary)] shadow-md transition hover:scale-105 cursor-pointer"
                    >
                      {isPlaying && isBuffering ? (
                        <Icon name="progress_activity" className="animate-spin text-3xl" />
                      ) : (
                        <Icon name={isPlaying ? 'pause' : 'play_arrow'} filled className="text-3xl" />
                      )}
                    </button>
                    <button
                      onClick={onNextTrack}
                      aria-label="Next song"
                      className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="skip_next" className="text-3xl" />
                    </button>
                    <button
                      onClick={handleShuffleQueue}
                      disabled={editableQueue.length < 2}
                      title="Shuffle queue"
                      aria-label="Shuffle queue"
                      className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition"
                    >
                      <Icon name="shuffle" className="text-2xl" />
                    </button>
                    <button
                      ref={airPlayButtonRef}
                      onClick={(e) => {
                        setAirPlayAnchorEl(e.currentTarget)
                        setShowAirPlayModal(true)
                      }}
                      title="Choose AirPlay rooms"
                      aria-label="Choose AirPlay rooms"
                      className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-ink cursor-pointer"
                    >
                      <Icon name="airplay" className="text-2xl" />
                    </button>
                    {onOpenLyricsFullscreen && (
                      <button
                        onClick={onOpenLyricsFullscreen}
                        title="Fullscreen Sing-Along Lyrics"
                        aria-label="Fullscreen Sing-Along Lyrics"
                        className="flex h-12 w-12 items-center justify-center rounded-full text-ink-soft hover:bg-[var(--sc-high)] hover:text-[var(--primary)] cursor-pointer transition"
                      >
                        <Icon name="lyrics" className="text-2xl" />
                      </button>
                    )}
                  </div>
                </div>
                <PlaybackProgress className="mt-4 flex items-center gap-3 text-xs tabular-nums text-ink-soft" duration={effectiveDuration} onSeek={onSeek} />
                {onMasterVolumeChange && (
                  <div className="mt-3 flex items-center gap-3">
                    <Icon
                      name={masterVolume <= 0 ? 'volume_off' : masterVolume < 50 ? 'volume_down' : 'volume_up'}
                      className="text-lg text-ink-soft shrink-0"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={masterVolume}
                      onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
                      aria-label="All speakers volume"
                      className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--sc-high)] accent-[var(--primary)]"
                    />
                    <span className="w-9 text-right text-xs font-medium tabular-nums text-ink-soft shrink-0">
                      {masterVolume}%
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="grid shrink-0 grid-cols-2 border-b border-[var(--outline-var)]">
              {[
                ['queue', 'Up next'],
                ['lyrics', 'Lyrics'],
              ].map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  onClick={() => setPlayerTab(tabKey as PlayerTab)}
                  className={`relative py-3 text-xs font-semibold uppercase tracking-wide transition md:py-4 md:text-sm cursor-pointer ${
                    playerTab === tabKey ? 'text-ink' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {tabLabel}
                  {playerTab === tabKey && <span className="absolute inset-x-4 bottom-0 h-0.5 bg-[var(--primary)]" />}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {playerTab === 'queue' && (
                <div className="py-2">
                  {editableQueue.length ? (
                    editableQueue.map((track, index) => (
                      <div
                        key={`${track.videoId}-${index}`}
                        data-queue-index={index}
                        className={`flex items-center transition rounded-xl ${
                          draggedIndex === index ? 'bg-[var(--sc-highest)] opacity-80' : 'hover:bg-[var(--sc)]'
                        }`}
                      >
                        <button
                          onPointerDown={(e) => handlePointerDown(e, index)}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerCancel={handlePointerUp}
                          aria-label={`Move ${track.title}`}
                          title="Drag to reorder"
                          className="flex h-[3.75rem] sm:h-[4.5rem] w-7 sm:w-10 shrink-0 touch-none items-center justify-center text-ink-soft hover:text-ink cursor-grab active:cursor-grabbing"
                        >
                          <Icon name="drag_indicator" className="text-xl sm:text-2xl" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <SongRow
                            track={track}
                            active={false}
                            onPlay={() => onPlayTrack(track, editableQueue.slice(index + 1))}
                          />
                        </div>
                        <button
                          disabled={index === 0}
                          onClick={(e) => {
                            e.stopPropagation()
                            moveQueueTrackToTop(index)
                          }}
                          aria-label={`Play ${track.title} next`}
                          title={index === 0 ? 'Already playing next' : 'Play next (move to top of queue)'}
                          className="flex h-[3.75rem] sm:h-[4.5rem] w-8 sm:w-10 shrink-0 items-center justify-center text-ink-soft hover:text-[var(--primary)] disabled:opacity-20 disabled:pointer-events-none cursor-pointer transition"
                        >
                          <Icon name="arrow_upward" className="text-lg sm:text-xl" />
                        </button>
                        <button
                          onClick={() => removeQueueTrack(index)}
                          aria-label={`Remove ${track.title} from queue`}
                          title="Remove from queue"
                          className="flex h-[3.75rem] sm:h-[4.5rem] w-8 sm:w-11 shrink-0 items-center justify-center text-ink-soft hover:text-red-500 cursor-pointer"
                        >
                          <Icon name="close" className="text-lg sm:text-xl" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="px-3 py-12 text-center text-sm text-ink-soft">
                      Recommendations will appear after playback starts.
                    </p>
                  )}
                </div>
              )}

              {playerTab === 'lyrics' && (
                <div className="px-3 sm:px-4 py-4 sm:py-7">
                  {onOpenLyricsFullscreen && currentTrack && (
                    <div className="mb-4 flex justify-end">
                      <button
                        onClick={onOpenLyricsFullscreen}
                        className="inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--on-primary)] shadow-sm hover:brightness-110 transition cursor-pointer"
                      >
                        <Icon name="fullscreen" className="text-lg" />
                        <span>Fullscreen Sing-Along</span>
                      </button>
                    </div>
                  )}
                  {loadingLyrics ? (
                    <div className="flex items-center gap-2 text-ink-soft">
                      <Icon name="progress_activity" className="animate-spin text-[var(--primary)]" /> Loading lyrics…
                    </div>
                  ) : lyrics ? (
                    <p className="whitespace-pre-line text-base sm:text-lg md:text-xl font-medium leading-relaxed text-ink">
                      {lyrics}
                    </p>
                  ) : (
                    <p className="py-12 text-center text-ink-soft">Lyrics are not available for this song.</p>
                  )}
                </div>
              )}
            </div>
          </aside>
        </main>
      )}

      <AirPlaySelectorModal
        isOpen={showAirPlayModal}
        onClose={() => {
          setShowAirPlayModal(false)
          setAirPlayAnchorEl(null)
        }}
        anchorRef={airPlayButtonRef}
        anchorEl={airPlayAnchorEl}
      />
    </div>
  )
}
