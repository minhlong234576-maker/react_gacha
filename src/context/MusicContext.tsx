import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useApp } from "./AppContext";

export type MusicProviderKind = "youtube" | "spotify" | "soundcloud" | "apple" | "audio";
export type RepeatMode = "all" | "one" | "off";

export interface MusicTrack {
  id: string;
  addedBy: string;
  title: string;
  artist: string;
  sourceUrl: string;
  embedUrl: string;
  provider: MusicProviderKind;
  videoId: string;
  thumbnailUrl: string;
  note: string;
  playlistIds: string[];
  createdAt: number;
}

export interface MusicPlaylist {
  id: string;
  owner: string;
  name: string;
  trackIds: string[];
  createdAt: number;
}

export interface MusicRoomSummary {
  id: string;
  name: string;
  inviteCode: string;
  host: string;
  isPublic: boolean;
  isMember: boolean;
  memberCount: number;
  queueCount: number;
  currentTrackTitle: string;
  isPlaying: boolean;
  activeListeners: number;
  createdAt: number;
}

export interface MusicRoomTrack {
  id: string;
  roomId: string;
  addedBy: string;
  title: string;
  artist: string;
  sourceUrl: string;
  embedUrl: string;
  provider: MusicProviderKind;
  videoId: string;
  thumbnailUrl: string;
  position: number;
  createdAt: number;
}

export interface MusicRoomDetail {
  room: {
    id: string;
    name: string;
    inviteCode: string;
    host: string;
    isPublic: boolean;
    currentTrackId: string;
    isPlaying: boolean;
    positionSec: number;
    updatedAt: number;
    createdAt: number;
  };
  members: { username: string; joinedAt: number }[];
  queue: MusicRoomTrack[];
  activeListeners: string[];
  serverNow: number;
}

interface YTPlayerInstance {
  loadVideoById: (opts: string | { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: string | { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (vol: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface SCWidgetInstance {
  bind: (event: string, cb: (payload?: { currentPosition?: number }) => void) => void;
  unbind: (event: string) => void;
  load: (url: string, options?: Record<string, unknown>) => void;
  play: () => void;
  pause: () => void;
  seekTo: (ms: number) => void;
  setVolume: (vol: number) => void;
  getDuration: (cb: (ms: number) => void) => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement,
        opts: {
          height?: number;
          width?: number;
          videoId?: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        },
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
    SC?: {
      Widget: ((el: HTMLIFrameElement) => SCWidgetInstance) & {
        Events: {
          READY: string;
          PLAY: string;
          PAUSE: string;
          FINISH: string;
          PLAY_PROGRESS: string;
        };
      };
    };
  }
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

let scApiPromise: Promise<void> | null = null;
function loadSoundCloudWidgetApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.SC?.Widget) return Promise.resolve();
  if (scApiPromise) return scApiPromise;
  scApiPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://w.soundcloud.com/player/api.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
  return scApiPromise;
}

function roomTrackToMusicTrack(t: MusicRoomTrack): MusicTrack {
  return {
    id: t.id,
    addedBy: t.addedBy,
    title: t.title,
    artist: t.artist,
    sourceUrl: t.sourceUrl,
    embedUrl: t.embedUrl,
    provider: t.provider,
    videoId: t.videoId,
    thumbnailUrl: t.thumbnailUrl,
    note: "",
    playlistIds: [],
    createdAt: t.createdAt,
  };
}

interface MusicContextValue {
  tracks: MusicTrack[];
  playlists: MusicPlaylist[];
  loading: boolean;
  rooms: MusicRoomSummary[];
  activeRoom: MusicRoomDetail | null;
  queue: MusicTrack[];
  queueLabel: string;
  activeTrack: MusicTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  refreshLibrary: () => Promise<void>;
  refreshRooms: () => Promise<void>;
  setTracksState: React.Dispatch<React.SetStateAction<MusicTrack[]>>;
  setPlaylistsState: React.Dispatch<React.SetStateAction<MusicPlaylist[]>>;
  connectToRoom: (roomId: string, initialDetail?: MusicRoomDetail) => void;
  disconnectFromRoom: () => void;
  setActiveRoomState: React.Dispatch<React.SetStateAction<MusicRoomDetail | null>>;
  sendRoomControl: (
    action: "play" | "pause" | "seek" | "select" | "next" | "prev",
    opts?: { trackId?: string; positionSec?: number },
  ) => Promise<void>;
  playTrack: (track: MusicTrack, list?: MusicTrack[], label?: string) => void;
  playPlaylist: (playlistId: string | "all") => void;
  togglePlayPause: () => void;
  playNext: (autoAdvance?: boolean) => void;
  playPrev: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  stopPlayback: () => void;
  audioRef: React.RefObject<HTMLAudioElement>;
  ytHostRef: React.RefObject<HTMLDivElement>;
  scIframeRef: React.RefObject<HTMLIFrameElement>;
  onAudioEnded: () => void;
  onAudioTimeUpdate: () => void;
  onAudioLoadedMeta: () => void;
  onAudioPlayState: (playing: boolean) => void;
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [rooms, setRooms] = useState<MusicRoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<MusicRoomDetail | null>(null);
  const [loading, setLoading] = useState(false);

  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [queueLabel, setQueueLabel] = useState("Nhạc cá nhân");
  const [activeTrack, setActiveTrack] = useState<MusicTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("jv_music_vol"));
      return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 75;
    } catch {
      return 75;
    }
  });
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("all");
  const [shuffle, setShuffle] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const scIframeRef = useRef<HTMLIFrameElement>(null);
  const roomEsRef = useRef<EventSource | null>(null);

  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const scWidgetRef = useRef<SCWidgetInstance | null>(null);
  const activeTrackRef = useRef<MusicTrack | null>(null);
  const activeRoomRef = useRef<MusicRoomDetail | null>(null);
  const userRef = useRef(user);
  const queueRef = useRef<MusicTrack[]>([]);
  const repeatRef = useRef<RepeatMode>(repeatMode);
  const shuffleRef = useRef<boolean>(shuffle);
  const volumeRef = useRef<number>(volume);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const currentTimeRef = useRef<number>(currentTime);
  const desiredPlayRef = useRef<boolean>(true);
  const pendingSeekRef = useRef<{ trackId: string; sec: number } | null>(null);
  const clockOffsetMsRef = useRef<number>(0);

  activeTrackRef.current = activeTrack;
  activeRoomRef.current = activeRoom;
  userRef.current = user;
  queueRef.current = queue;
  repeatRef.current = repeatMode;
  shuffleRef.current = shuffle;
  volumeRef.current = volume;
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;

  const stopAllEngines = useCallback(() => {
    try {
      ytPlayerRef.current?.stopVideo();
    } catch {
      /* ignore */
    }
    try {
      scWidgetRef.current?.pause();
    } catch {
      /* ignore */
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
  }, []);

  const refreshRooms = useCallback(async () => {
    if (!userRef.current?.username) {
      setRooms([]);
      return;
    }
    try {
      const res = await fetch("/api/music/rooms", { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.rooms)) {
        setRooms(data.rooms as MusicRoomSummary[]);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const refreshLibrary = useCallback(async () => {
    if (!user?.username) {
      setTracks([]);
      setPlaylists([]);
      setRooms([]);
      setActiveRoom(null);
      setQueue([]);
      setActiveTrack(null);
      setIsPlaying(false);
      stopAllEngines();
      return;
    }
    setLoading(true);
    try {
      const [libRes, roomsRes] = await Promise.all([
        fetch("/api/music", { credentials: "include" }),
        fetch("/api/music/rooms", { credentials: "include" }),
      ]);
      const data = await libRes.json().catch(() => ({}));
      if (libRes.ok && data.authenticated) {
        const list = Array.isArray(data.tracks) ? (data.tracks as MusicTrack[]) : [];
        const pls = Array.isArray(data.playlists) ? (data.playlists as MusicPlaylist[]) : [];
        setTracks(list);
        setPlaylists(pls);
        if (!activeRoomRef.current) {
          setQueue((prev) => (prev.length ? prev : list));
        }
      } else {
        setTracks([]);
        setPlaylists([]);
      }
      const rData = await roomsRes.json().catch(() => ({}));
      if (roomsRes.ok && Array.isArray(rData.rooms)) {
        setRooms(rData.rooms as MusicRoomSummary[]);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [stopAllEngines, user?.username]);

  const disconnectFromRoom = useCallback(() => {
    if (roomEsRef.current) {
      roomEsRef.current.close();
      roomEsRef.current = null;
    }
    setActiveRoom(null);
    stopAllEngines();
    setActiveTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setQueueLabel("Nhạc cá nhân");
  }, [stopAllEngines]);

  // Clear library & disconnect room when switching/logging out users
  useEffect(() => {
    disconnectFromRoom();
    void refreshLibrary();
  }, [disconnectFromRoom, refreshLibrary, user?.username]);

  const applyRoomDetail = useCallback((detail: MusicRoomDetail) => {
    if (Number.isFinite(detail.serverNow)) {
      clockOffsetMsRef.current = detail.serverNow - Date.now();
    }
    setActiveRoom(detail);

    const mappedQueue = detail.queue.map(roomTrackToMusicTrack);
    setQueue(mappedQueue);
    setQueueLabel(`Phòng: ${detail.room.name}`);

    const targetRoomTrack =
      detail.queue.find((q) => q.id === detail.room.currentTrackId) || detail.queue[0] || null;
    if (!targetRoomTrack) {
      desiredPlayRef.current = false;
      pendingSeekRef.current = null;
      setActiveTrack(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const mappedTrack = roomTrackToMusicTrack(targetRoomTrack);
    const serverNowEst = Date.now() + clockOffsetMsRef.current;
    const livePos = detail.room.isPlaying
      ? Math.max(
          0,
          Number(detail.room.positionSec || 0) +
            Math.max(0, (serverNowEst - Number(detail.room.updatedAt || serverNowEst)) / 1000),
        )
      : Number(detail.room.positionSec || 0);

    desiredPlayRef.current = detail.room.isPlaying;
    const sameTrack = activeTrackRef.current?.id === mappedTrack.id;

    if (!sameTrack) {
      pendingSeekRef.current = { trackId: mappedTrack.id, sec: livePos };
      setCurrentTime(livePos);
      setDuration(0);
      setActiveTrack(mappedTrack);
      setIsPlaying(detail.room.isPlaying);
      return;
    }

    // Same track already mounted: sync play/pause and drift > 2.2s
    setIsPlaying(detail.room.isPlaying);
    const drift = Math.abs(currentTimeRef.current - livePos);
    if (mappedTrack.provider === "youtube" && ytPlayerRef.current) {
      if (drift > 2.2) {
        ytPlayerRef.current.seekTo(livePos, true);
        setCurrentTime(livePos);
      }
      if (detail.room.isPlaying) ytPlayerRef.current.playVideo();
      else ytPlayerRef.current.pauseVideo();
    } else if (mappedTrack.provider === "audio" && audioRef.current) {
      if (drift > 2.2) {
        audioRef.current.currentTime = livePos;
        setCurrentTime(livePos);
      }
      if (detail.room.isPlaying) void audioRef.current.play().catch(() => {});
      else audioRef.current.pause();
    } else if (mappedTrack.provider === "soundcloud" && scWidgetRef.current) {
      if (drift > 2.2) {
        scWidgetRef.current.seekTo(livePos * 1000);
        setCurrentTime(livePos);
      }
      if (detail.room.isPlaying) scWidgetRef.current.play();
      else scWidgetRef.current.pause();
    }
  }, []);

  const connectToRoom = useCallback(
    (roomId: string, initialDetail?: MusicRoomDetail) => {
      if (roomEsRef.current) {
        roomEsRef.current.close();
        roomEsRef.current = null;
      }
      if (initialDetail) {
        applyRoomDetail(initialDetail);
      }
      const es = new EventSource(`/api/music/rooms/${encodeURIComponent(roomId)}/stream`, {
        withCredentials: true,
      });
      roomEsRef.current = es;

      es.addEventListener("room_state", (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as MusicRoomDetail;
          applyRoomDetail(parsed);
        } catch {
          /* ignore */
        }
      });

      es.addEventListener("room_deleted", () => {
        es.close();
        if (roomEsRef.current === es) roomEsRef.current = null;
        disconnectFromRoom();
        void refreshRooms();
      });
    },
    [applyRoomDetail, disconnectFromRoom, refreshRooms],
  );

  const sendRoomControl = useCallback(
    async (
      action: "play" | "pause" | "seek" | "select" | "next" | "prev",
      opts?: { trackId?: string; positionSec?: number },
    ) => {
      const room = activeRoomRef.current;
      if (!room) return;
      try {
        const res = await fetch(`/api/music/rooms/${encodeURIComponent(room.room.id)}/control`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            trackId: opts?.trackId,
            positionSec: opts?.positionSec,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.room) {
          applyRoomDetail(data as MusicRoomDetail);
        }
      } catch {
        /* ignore */
      }
    },
    [applyRoomDetail],
  );

  const activateLocalTrack = useCallback((track: MusicTrack) => {
    desiredPlayRef.current = true;
    pendingSeekRef.current = null;
    setCurrentTime(0);
    setDuration(0);
    setActiveTrack(track);
    setIsPlaying(true);
  }, []);

  const playNext = useCallback(
    (autoAdvance = false) => {
      const room = activeRoomRef.current;
      if (room) {
        if (autoAdvance) {
          const me = userRef.current?.username?.toLowerCase();
          const isHost = Boolean(me && room.room.host.toLowerCase() === me);
          const firstListener = room.activeListeners[0]?.toLowerCase();
          const hostListening = room.activeListeners.some(
            (u) => u.toLowerCase() === room.room.host.toLowerCase(),
          );
          const shouldDriveNext = isHost || (!hostListening && Boolean(me && firstListener === me));
          if (!shouldDriveNext) return;
        }
        void sendRoomControl("next");
        return;
      }

      const current = activeTrackRef.current;
      const q = queueRef.current;
      if (!q.length) {
        setIsPlaying(false);
        return;
      }

      if (autoAdvance && repeatRef.current === "one" && current) {
        if (current.provider === "youtube" && ytPlayerRef.current) {
          ytPlayerRef.current.seekTo(0, true);
          ytPlayerRef.current.playVideo();
          return;
        }
        if (current.provider === "audio" && audioRef.current) {
          audioRef.current.currentTime = 0;
          void audioRef.current.play().catch(() => {});
          return;
        }
        if (current.provider === "soundcloud" && scWidgetRef.current) {
          scWidgetRef.current.seekTo(0);
          scWidgetRef.current.play();
          return;
        }
      }

      const idx = current ? q.findIndex((t) => t.id === current.id) : -1;
      let nextTrack: MusicTrack | null = null;
      if (shuffleRef.current && q.length > 1) {
        const candidates = q.filter((_, i) => i !== idx);
        nextTrack = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        const nextIdx = idx + 1;
        if (nextIdx >= q.length) {
          if (repeatRef.current === "all" || !autoAdvance) {
            nextTrack = q[0];
          } else {
            setIsPlaying(false);
            return;
          }
        } else {
          nextTrack = q[nextIdx];
        }
      }
      if (nextTrack) {
        activateLocalTrack(nextTrack);
      }
    },
    [activateLocalTrack, sendRoomControl],
  );

  const playPrev = useCallback(() => {
    if (activeRoomRef.current) {
      void sendRoomControl("prev");
      return;
    }
    const q = queueRef.current;
    if (!q.length) return;
    const current = activeTrackRef.current;
    const idx = current ? q.findIndex((t) => t.id === current.id) : 0;
    const prevIdx = (idx - 1 + q.length) % q.length;
    activateLocalTrack(q[prevIdx]);
  }, [activateLocalTrack, sendRoomControl]);

  const playNextRef = useRef(playNext);
  const playPrevRef = useRef(playPrev);
  playNextRef.current = playNext;
  playPrevRef.current = playPrev;

  const playTrack = useCallback(
    (track: MusicTrack, list?: MusicTrack[], label?: string) => {
      if (activeRoomRef.current) {
        disconnectFromRoom();
      }
      if (list && list.length) {
        setQueue(list);
        if (label) setQueueLabel(label);
      } else if (!queueRef.current.some((x) => x.id === track.id)) {
        setQueue((prev) => (prev.length ? [track, ...prev] : [track]));
      }
      activateLocalTrack(track);
    },
    [activateLocalTrack, disconnectFromRoom],
  );

  const playPlaylist = useCallback(
    (playlistId: string | "all") => {
      if (activeRoomRef.current) {
        disconnectFromRoom();
      }
      if (playlistId === "all") {
        if (!tracks.length) return;
        setQueue(tracks);
        setQueueLabel("Tất cả nhạc của tôi");
        activateLocalTrack(tracks[0]);
        return;
      }
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return;
      const map = new Map(tracks.map((t) => [t.id, t]));
      const items = pl.trackIds.map((id) => map.get(id)).filter((t): t is MusicTrack => Boolean(t));
      if (!items.length) return;
      setQueue(items);
      setQueueLabel(pl.name);
      activateLocalTrack(items[0]);
    },
    [activateLocalTrack, disconnectFromRoom, playlists, tracks],
  );

  // Sync activeTrack onto underlying persistent audio engine
  useEffect(() => {
    const track = activeTrack;
    if (!track) {
      stopAllEngines();
      return;
    }

    let cancelled = false;
    const initialStart =
      pendingSeekRef.current && pendingSeekRef.current.trackId === track.id
        ? Math.floor(pendingSeekRef.current.sec)
        : 0;

    if (track.provider === "audio") {
      try {
        ytPlayerRef.current?.stopVideo();
      } catch {
        /* ignore */
      }
      try {
        scWidgetRef.current?.pause();
      } catch {
        /* ignore */
      }
      const audio = audioRef.current;
      if (audio) {
        audio.src = track.embedUrl;
        audio.volume = volumeRef.current / 100;
        if (desiredPlayRef.current) {
          void audio.play().catch(() => setIsPlaying(false));
        }
      }
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }

    if (track.provider === "youtube" && track.videoId) {
      try {
        scWidgetRef.current?.pause();
      } catch {
        /* ignore */
      }
      void loadYouTubeIframeApi().then(() => {
        if (cancelled || activeTrackRef.current?.id !== track.id) return;
        const host = ytHostRef.current;
        if (!host || !window.YT?.Player) return;

        if (ytPlayerRef.current) {
          ytPlayerRef.current.setVolume(volumeRef.current);
          if (desiredPlayRef.current) {
            ytPlayerRef.current.loadVideoById({ videoId: track.videoId, startSeconds: initialStart });
          } else {
            ytPlayerRef.current.cueVideoById({ videoId: track.videoId, startSeconds: initialStart });
          }
          return;
        }

        ytPlayerRef.current = new window.YT.Player(host, {
          width: 200,
          height: 200,
          videoId: track.videoId,
          playerVars: {
            autoplay: desiredPlayRef.current ? 1 : 0,
            start: initialStart,
            playsinline: 1,
            rel: 0,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              ev.target.setVolume(volumeRef.current);
              if (initialStart > 0) ev.target.seekTo(initialStart, true);
              if (desiredPlayRef.current) ev.target.playVideo();
            },
            onStateChange: (ev) => {
              if (ev.data === 1) {
                setIsPlaying(true);
                const dur = ev.target.getDuration();
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              } else if (ev.data === 2) {
                setIsPlaying(false);
              } else if (ev.data === 0) {
                playNextRef.current(true);
              }
            },
            onError: () => {
              if (queueRef.current.length > 1) {
                playNextRef.current(true);
              } else {
                setIsPlaying(false);
              }
            },
          },
        });
      });
      return () => {
        cancelled = true;
      };
    }

    try {
      ytPlayerRef.current?.stopVideo();
    } catch {
      /* ignore */
    }

    if (track.provider === "soundcloud") {
      void loadSoundCloudWidgetApi().then(() => {
        if (cancelled || activeTrackRef.current?.id !== track.id) return;
        const iframe = scIframeRef.current;
        if (!iframe || !window.SC?.Widget) return;
        const widget = window.SC.Widget(iframe);
        scWidgetRef.current = widget;
        const events = window.SC.Widget.Events;
        widget.unbind(events.READY);
        widget.unbind(events.PLAY);
        widget.unbind(events.PAUSE);
        widget.unbind(events.PLAY_PROGRESS);
        widget.unbind(events.FINISH);

        widget.bind(events.READY, () => {
          widget.setVolume(volumeRef.current);
          if (initialStart > 0) widget.seekTo(initialStart * 1000);
          if (desiredPlayRef.current) widget.play();
          widget.getDuration((ms) => {
            if (ms > 0) setDuration(ms / 1000);
          });
        });
        widget.bind(events.PLAY, () => {
          setIsPlaying(true);
          widget.getDuration((ms) => {
            if (ms > 0) setDuration(ms / 1000);
          });
        });
        widget.bind(events.PAUSE, () => setIsPlaying(false));
        widget.bind(events.PLAY_PROGRESS, (info) => {
          if (typeof info?.currentPosition === "number") {
            setCurrentTime(info.currentPosition / 1000);
          }
        });
        widget.bind(events.FINISH, () => {
          playNextRef.current(true);
        });
        widget.load(track.sourceUrl, { auto_play: desiredPlayRef.current, visual: false });
      });
      return () => {
        cancelled = true;
      };
    }

    return () => {
      cancelled = true;
    };
  }, [activeTrack, stopAllEngines]);

  // Poll YouTube clock smoothly while playing
  useEffect(() => {
    if (!activeTrack || activeTrack.provider !== "youtube" || !activeTrack.videoId) return;
    const timer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayingRef.current) return;
      try {
        const cur = player.getCurrentTime();
        const dur = player.getDuration();
        if (Number.isFinite(cur) && cur >= 0) setCurrentTime(cur);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        /* ignore */
      }
    }, 300);
    return () => window.clearInterval(timer);
  }, [activeTrack]);

  // Browser Media Session integration
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (!activeTrack) {
      ms.playbackState = "none";
      return;
    }
    try {
      ms.metadata = new MediaMetadata({
        title: activeTrack.title,
        artist: activeTrack.artist || "JellyVale Audio",
        album: queueLabel,
        artwork: activeTrack.thumbnailUrl ? [{ src: activeTrack.thumbnailUrl, sizes: "480x360" }] : [],
      });
      ms.playbackState = isPlaying ? "playing" : "paused";
      ms.setActionHandler("play", () => togglePlayPauseRef.current());
      ms.setActionHandler("pause", () => togglePlayPauseRef.current());
      ms.setActionHandler("previoustrack", () => playPrevRef.current());
      ms.setActionHandler("nexttrack", () => playNextRef.current(false));
    } catch {
      /* ignore */
    }
  }, [activeTrack, isPlaying, queueLabel]);

  const togglePlayPause = useCallback(() => {
    if (activeRoomRef.current) {
      void sendRoomControl(isPlayingRef.current ? "pause" : "play", {
        positionSec: currentTimeRef.current,
      });
      return;
    }
    const t = activeTrackRef.current;
    if (!t) return;
    if (t.provider === "youtube" && ytPlayerRef.current) {
      if (isPlayingRef.current) ytPlayerRef.current.pauseVideo();
      else ytPlayerRef.current.playVideo();
      return;
    }
    if (t.provider === "audio" && audioRef.current) {
      if (audioRef.current.paused) void audioRef.current.play().catch(() => {});
      else audioRef.current.pause();
      return;
    }
    if (t.provider === "soundcloud" && scWidgetRef.current) {
      if (isPlayingRef.current) scWidgetRef.current.pause();
      else scWidgetRef.current.play();
    }
  }, [sendRoomControl]);

  const togglePlayPauseRef = useRef(togglePlayPause);
  togglePlayPauseRef.current = togglePlayPause;

  const seekTo = useCallback(
    (sec: number) => {
      const target = Math.max(0, sec);
      const t = activeTrackRef.current;
      if (!t) return;
      setCurrentTime(target);
      if (t.provider === "youtube" && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo(target, true);
      } else if (t.provider === "audio" && audioRef.current) {
        audioRef.current.currentTime = target;
      } else if (t.provider === "soundcloud" && scWidgetRef.current) {
        scWidgetRef.current.seekTo(target * 1000);
      }
      if (activeRoomRef.current) {
        void sendRoomControl("seek", { positionSec: target });
      }
    },
    [sendRoomControl],
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    setVolumeState(clamped);
    try {
      localStorage.setItem("jv_music_vol", String(clamped));
    } catch {
      /* ignore */
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(clamped);
      } catch {
        /* ignore */
      }
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped / 100;
    }
    if (scWidgetRef.current) {
      try {
        scWidgetRef.current.setVolume(clamped);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === "all" ? "one" : prev === "one" ? "off" : "all"));
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const stopPlayback = useCallback(() => {
    if (activeRoomRef.current) {
      disconnectFromRoom();
      return;
    }
    stopAllEngines();
    setActiveTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [disconnectFromRoom, stopAllEngines]);

  const onAudioEnded = useCallback(() => playNextRef.current(true), []);
  const onAudioTimeUpdate = useCallback(() => {
    if (audioRef.current) setCurrentTime(audioRef.current.currentTime || 0);
  }, []);
  const onAudioLoadedMeta = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration)) setDuration(audio.duration || 0);
    if (
      pendingSeekRef.current &&
      activeTrackRef.current &&
      pendingSeekRef.current.trackId === activeTrackRef.current.id
    ) {
      const targetSec = pendingSeekRef.current.sec;
      pendingSeekRef.current = null;
      if (targetSec > 1) audio.currentTime = targetSec;
    }
  }, []);
  const onAudioPlayState = useCallback((playing: boolean) => setIsPlaying(playing), []);

  const value = useMemo<MusicContextValue>(
    () => ({
      tracks,
      playlists,
      loading,
      rooms,
      activeRoom,
      queue,
      queueLabel,
      activeTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      repeatMode,
      shuffle,
      refreshLibrary,
      refreshRooms,
      setTracksState: setTracks,
      setPlaylistsState: setPlaylists,
      connectToRoom,
      disconnectFromRoom,
      setActiveRoomState: setActiveRoom,
      sendRoomControl,
      playTrack,
      playPlaylist,
      togglePlayPause,
      playNext,
      playPrev,
      seekTo,
      setVolume,
      cycleRepeatMode,
      toggleShuffle,
      stopPlayback,
      audioRef,
      ytHostRef,
      scIframeRef,
      onAudioEnded,
      onAudioTimeUpdate,
      onAudioLoadedMeta,
      onAudioPlayState,
    }),
    [
      activeRoom,
      activeTrack,
      connectToRoom,
      currentTime,
      cycleRepeatMode,
      disconnectFromRoom,
      duration,
      isPlaying,
      loading,
      onAudioEnded,
      onAudioLoadedMeta,
      onAudioPlayState,
      onAudioTimeUpdate,
      playNext,
      playPlaylist,
      playPrev,
      playTrack,
      playlists,
      queue,
      queueLabel,
      refreshLibrary,
      refreshRooms,
      repeatMode,
      rooms,
      seekTo,
      sendRoomControl,
      setVolume,
      shuffle,
      stopPlayback,
      togglePlayPause,
      toggleShuffle,
      tracks,
      volume,
    ],
  );

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}

export function useMusic() {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error("useMusic must be used inside MusicProvider");
  return ctx;
}
