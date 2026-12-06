import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import {
  MusicProviderKind,
  MusicRoomDetail,
  MusicTrack,
  useMusic,
} from "../context/MusicContext";

const PROVIDER_META: Record<MusicProviderKind, { label: string; icon: string }> = {
  youtube: { label: "YouTube Audio", icon: "🎵" },
  spotify: { label: "Spotify", icon: "🎧" },
  soundcloud: { label: "SoundCloud", icon: "☁️" },
  apple: { label: "Apple Music", icon: "🍎" },
  audio: { label: "Audio", icon: "🔊" },
};

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

export function MusicPage() {
  const { user } = useApp();
  const {
    tracks,
    playlists,
    loading,
    rooms,
    activeRoom,
    queueLabel,
    activeTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    repeatMode,
    shuffle,
    refreshRooms,
    setTracksState,
    setPlaylistsState,
    connectToRoom,
    disconnectFromRoom,
    setActiveRoomState,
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
  } = useMusic();

  // Paste link form (personal or push to active room)
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Private playlist selection & creation
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>("all");
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [search, setSearch] = useState("");

  // Shared listening room state
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomPublic, setNewRoomPublic] = useState(true);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [inviteUserInput, setInviteUserInput] = useState("");
  const [roomTrackUrl, setRoomTrackUrl] = useState("");
  const [roomBusy, setRoomBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const activePlaylistObj = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId],
  );

  const visibleTracks = useMemo(() => {
    let base = tracks;
    if (selectedPlaylistId !== "all" && activePlaylistObj) {
      const byId = new Map(tracks.map((t) => [t.id, t]));
      base = activePlaylistObj.trackIds
        .map((id) => byId.get(id))
        .filter((t): t is MusicTrack => Boolean(t));
    }
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q),
    );
  }, [activePlaylistObj, search, selectedPlaylistId, tracks]);

  if (!user) {
    return (
      <main className="page utl-shell" id="main">
        <section className="utl-hero mus-login-gate">
          <p className="eyebrow">
            <i /> Không gian nghe nhạc cá nhân & Phòng nghe chung
          </p>
          <h1>🎵 Nhạc Riêng Tư & Nghe Chung</h1>
          <p style={{ color: "hsl(var(--text-muted))", maxWidth: "54ch", margin: 0 }}>
            Nghe nhạc nền audio-only trong thư viện riêng của bạn, hoặc tạo phòng nghe nhạc chung để
            1 hoặc nhiều bạn bè cùng đồng bộ danh sách phát theo thời gian thực.
          </p>
          <Link className="cf-btn-primary lp-btn-lg" to="/login?next=%2Fmusic" style={{ marginTop: 8 }}>
            Đăng nhập để nghe nhạc & vào phòng
          </Link>
        </section>
      </main>
    );
  }

  const currentQueueLabel = activePlaylistObj ? activePlaylistObj.name : "Tất cả nhạc của tôi";

  const handleInstantPlay = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!urlInput.trim() || busy) return;
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/music/preview", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không phát được link này.");
      const parsed = data.parsed;
      const tempTrack: MusicTrack = {
        id: `preview_${Date.now()}`,
        addedBy: user.username,
        title: titleInput.trim() || parsed.defaultTitle || "Nhạc cá nhân",
        artist: parsed.artist || "",
        sourceUrl: parsed.sourceUrl,
        embedUrl: parsed.embedUrl,
        provider: parsed.provider,
        videoId: parsed.videoId || "",
        thumbnailUrl: parsed.thumbnailUrl || "",
        note: "",
        playlistIds: [],
        createdAt: Date.now(),
      };
      playTrack(
        tempTrack,
        visibleTracks.length ? [tempTrack, ...visibleTracks] : [tempTrack],
        "Phát nhanh",
      );
      setNotice(`Đang phát ngầm (${PROVIDER_META[tempTrack.provider].label}): ${tempTrack.title}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không phát được link nhạc.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTrack = async () => {
    if (!urlInput.trim() || busy) return;
    setBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/music", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim(),
          title: titleInput.trim(),
          playlistId: selectedPlaylistId !== "all" ? selectedPlaylistId : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không lưu được bài hát.");
      const created = data.track as MusicTrack;
      const nextTracks = [created, ...tracks];
      setTracksState(nextTracks);
      if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
      if (!activeRoom) {
        playTrack(
          created,
          selectedPlaylistId === "all" ? nextTracks : [created, ...visibleTracks],
          currentQueueLabel,
        );
      }
      setUrlInput("");
      setTitleInput("");
      setNotice(
        selectedPlaylistId !== "all" && activePlaylistObj
          ? `Đã lưu "${created.title}" vào Playlist "${activePlaylistObj.name}".`
          : `Đã lưu "${created.title}" vào thư viện riêng của bạn.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không lưu được bài hát.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    setErrorMsg("");
    try {
      const res = await fetch("/api/music/playlists", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newPlaylistName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không tạo được playlist.");
      if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
      if (data.playlist?.id) setSelectedPlaylistId(data.playlist.id);
      setNewPlaylistName("");
      setShowNewPlaylist(false);
      setNotice(`Đã tạo Playlist riêng "${data.playlist?.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi tạo playlist.");
    }
  };

  const handleDeletePlaylist = async (playlistId: string, name: string) => {
    if (!window.confirm(`Xóa Playlist "${name}"? (Các bài hát vẫn giữ trong Tất cả nhạc)`)) return;
    try {
      const res = await fetch(`/api/music/playlists/${encodeURIComponent(playlistId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không xóa được playlist.");
      if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
      if (Array.isArray(data.tracks)) setTracksState(data.tracks);
      if (selectedPlaylistId === playlistId) setSelectedPlaylistId("all");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi xóa playlist.");
    }
  };

  const handleAssignTrackToPlaylist = async (trackId: string, playlistId: string) => {
    if (!playlistId) return;
    try {
      const res = await fetch(`/api/music/playlists/${encodeURIComponent(playlistId)}/tracks`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
        if (Array.isArray(data.tracks)) setTracksState(data.tracks);
      }
    } catch {
      /* ignore */
    }
  };

  const handleRemoveFromPlaylist = async (playlistId: string, trackId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(
        `/api/music/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
        { method: "DELETE", credentials: "include" },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
        if (Array.isArray(data.tracks)) setTracksState(data.tracks);
      }
    } catch {
      /* ignore */
    }
  };

  const handleDeleteTrack = async (track: MusicTrack, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Xóa "${track.title}" khỏi thư viện của bạn?`)) return;
    try {
      const res = await fetch(`/api/music/${encodeURIComponent(track.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không xóa được bài nhạc.");
      setTracksState((prev) => prev.filter((t) => t.id !== track.id));
      if (Array.isArray(data.playlists)) setPlaylistsState(data.playlists);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi xóa bài nhạc.");
    }
  };

  /* ---------------- SHARED ROOM HANDLERS ---------------- */

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim() || roomBusy) return;
    setRoomBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/music/rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newRoomName.trim(), isPublic: newRoomPublic }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không tạo được phòng.");
      const detail = data as MusicRoomDetail;
      connectToRoom(detail.room.id, detail);
      setNewRoomName("");
      setShowCreateRoom(false);
      void refreshRooms();
      setNotice(`Đã tạo phòng "${detail.room.name}" (Mã mời: ${detail.room.inviteCode}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi tạo phòng nghe nhạc.");
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoom = async (opts: { roomId?: string; inviteCode?: string }) => {
    if (roomBusy) return;
    setRoomBusy(true);
    setErrorMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/music/rooms/join", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không vào được phòng.");
      const detail = data as MusicRoomDetail;
      connectToRoom(detail.room.id, detail);
      setJoinCodeInput("");
      void refreshRooms();
      setNotice(`Đã tham gia phòng nghe chung "${detail.room.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi tham gia phòng.");
    } finally {
      setRoomBusy(false);
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !inviteUserInput.trim() || roomBusy) return;
    setRoomBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/music/rooms/${encodeURIComponent(activeRoom.room.id)}/invite`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: inviteUserInput.trim() }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không mời được người chơi.");
      setActiveRoomState(data as MusicRoomDetail);
      setNotice(`Đã mời @${inviteUserInput.trim()} vào phòng.`);
      setInviteUserInput("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi mời người chơi.");
    } finally {
      setRoomBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom || roomBusy) return;
    setRoomBusy(true);
    const id = activeRoom.room.id;
    try {
      await fetch(`/api/music/rooms/${encodeURIComponent(id)}/leave`, {
        method: "POST",
        credentials: "include",
      });
    } catch {
      /* ignore */
    } finally {
      disconnectFromRoom();
      void refreshRooms();
      setRoomBusy(false);
      setNotice("Đã rời khỏi phòng nghe chung.");
    }
  };

  const handleDeleteRoom = async () => {
    if (!activeRoom || roomBusy) return;
    if (!window.confirm(`Xóa phòng "${activeRoom.room.name}" cho tất cả mọi người?`)) return;
    setRoomBusy(true);
    const id = activeRoom.room.id;
    try {
      const res = await fetch(`/api/music/rooms/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error?.message || "Không xóa được phòng.");
      }
      disconnectFromRoom();
      void refreshRooms();
      setNotice("Đã đóng phòng nghe chung.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi xóa phòng.");
    } finally {
      setRoomBusy(false);
    }
  };

  const handlePushTrackToRoom = async (payload: {
    url: string;
    title?: string;
    artist?: string;
    thumbnailUrl?: string;
  }) => {
    if (!activeRoom || !payload.url.trim() || roomBusy) return;
    setRoomBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/music/rooms/${encodeURIComponent(activeRoom.room.id)}/queue`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không thêm được bài vào phòng.");
      setActiveRoomState(data as MusicRoomDetail);
      setRoomTrackUrl("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi thêm bài vào phòng.");
    } finally {
      setRoomBusy(false);
    }
  };

  const handleRemoveRoomTrack = async (trackId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeRoom || roomBusy) return;
    try {
      const res = await fetch(
        `/api/music/rooms/${encodeURIComponent(activeRoom.room.id)}/queue/${encodeURIComponent(trackId)}`,
        { method: "DELETE", credentials: "include" },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.room) {
        setActiveRoomState(data as MusicRoomDetail);
      }
    } catch {
      /* ignore */
    }
  };

  const copyInviteCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1500);
  };

  const isHost = Boolean(
    activeRoom && activeRoom.room.host.toLowerCase() === user.username.toLowerCase(),
  );

  return (
    <main className="page utl-shell" id="main">
      <section className="utl-hero">
        <div className="utl-hero-head">
          <div>
            <p className="eyebrow" style={{ marginBottom: 4 }}>
              <i /> Không gian của @{user.username} · Audio Chạy Ngầm & Phòng Nghe Chung
            </p>
            <h1>🎵 Nghe Nhạc & Phòng Nghe Chung</h1>
            <p style={{ color: "hsl(var(--text-muted))", margin: "6px 0 0", maxWidth: "66ch" }}>
              Nhạc cá nhân của bạn luôn <strong>riêng tư</strong> và phát ngầm xuyên suốt khi dùng web.
              Bạn cũng có thể tạo hoặc vào <strong>Phòng Nghe Nhạc Chung</strong> để 1 hoặc nhiều người
              bạn cùng đồng bộ một danh sách phát theo thời gian thực.
            </p>
          </div>
          <Link className="cf-btn-ghost" to="/builders">
            🏗️ Sang mục Build kiến trúc →
          </Link>
        </div>

        <form className="mus-paste-form" onSubmit={handleInstantPlay}>
          <div className="mus-paste-row">
            <input
              className="pf-input"
              type="url"
              required
              placeholder="Dán link YouTube, SoundCloud, Spotify hoặc .mp3..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <input
              className="pf-input"
              type="text"
              maxLength={120}
              placeholder="Tên bài (tự lấy nếu để trống)..."
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
            />
            <button type="submit" className="cf-btn-primary" disabled={busy || !urlInput.trim()}>
              ▶ Phát ngầm
            </button>
            <button
              type="button"
              className="cf-btn-ghost"
              disabled={busy || !urlInput.trim()}
              onClick={handleSaveTrack}
            >
              + Lưu vào {activePlaylistObj ? `"${activePlaylistObj.name}"` : "Thư viện"}
            </button>
          </div>
        </form>
      </section>

      {errorMsg && (
        <div className="alert alert-error" role="alert">
          {errorMsg}
        </div>
      )}
      {notice && (
        <div className="alert alert-info" role="status">
          {notice}
        </div>
      )}

      <section className="mus-grid">
        {/* LEFT COLUMN: AUDIO PLAYER + SHARED LISTENING ROOM */}
        <div className="mus-stage-card">
          {activeTrack ? (
            <>
              <div className="mus-now-head">
                {activeTrack.thumbnailUrl ? (
                  <img className="mus-now-art" src={activeTrack.thumbnailUrl} alt="" />
                ) : (
                  <div className="mus-now-art mus-mini-thumb-fallback">🎵</div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="mus-provider-pill" data-provider={activeTrack.provider}>
                      {PROVIDER_META[activeTrack.provider].icon}{" "}
                      {PROVIDER_META[activeTrack.provider].label}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "hsl(var(--text-muted))" }}>
                      {activeRoom ? `🎧 Đồng bộ phòng: ${activeRoom.room.name}` : `Playlist: ${queueLabel}`}
                    </span>
                  </div>
                  <h2
                    style={{
                      margin: "6px 0 2px",
                      fontSize: "1.15rem",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeTrack.title}
                  </h2>
                  <div style={{ fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                    {activeTrack.artist || "Đang phát ngầm chế độ chỉ âm thanh"}
                  </div>
                </div>
              </div>

              {(activeTrack.provider === "spotify" || activeTrack.provider === "apple") && (
                <div className="mus-compact-embed">
                  <iframe
                    key={activeTrack.id + "::" + activeTrack.embedUrl}
                    src={activeTrack.embedUrl}
                    title={activeTrack.title}
                    allow="autoplay; clipboard-write; encrypted-media"
                  />
                </div>
              )}

              {activeTrack.provider !== "spotify" && activeTrack.provider !== "apple" && (
                <div className="mus-controls-bar">
                  <div className="mus-seek-row">
                    <span className="mus-clock">{formatClock(currentTime)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, Math.floor(duration || 1))}
                      value={Math.min(Math.floor(duration || 1), Math.floor(currentTime))}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Tua thời lượng"
                      className="mus-range"
                    />
                    <span className="mus-clock">{formatClock(duration)}</span>
                  </div>

                  <div className="mus-btn-row">
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      {!activeRoom && (
                        <button
                          type="button"
                          className={`jv-chip ${shuffle ? "is-active" : ""}`}
                          onClick={toggleShuffle}
                          title="Phát ngẫu nhiên"
                        >
                          🔀 {shuffle ? "Bật" : "Tắt"}
                        </button>
                      )}
                      <button type="button" className="mus-icon-btn" onClick={playPrev} title="Bài trước">
                        ⏮
                      </button>
                      <button
                        type="button"
                        className="mus-icon-btn is-primary"
                        onClick={togglePlayPause}
                        title={isPlaying ? "Tạm dừng" : "Phát tiếp"}
                      >
                        {isPlaying ? "⏸" : "▶"}
                      </button>
                      <button
                        type="button"
                        className="mus-icon-btn"
                        onClick={() => playNext(false)}
                        title="Bài tiếp theo"
                      >
                        ⏭
                      </button>
                      {!activeRoom && (
                        <button
                          type="button"
                          className="jv-chip"
                          onClick={cycleRepeatMode}
                          title="Chế độ lặp & tự chuyển bài"
                        >
                          {repeatMode === "all"
                            ? "🔁 Lặp Playlist"
                            : repeatMode === "one"
                              ? "🔂 Lặp 1 bài"
                              : "➡ Hết bài dừng"}
                        </button>
                      )}
                    </div>

                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
                      🔊
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volume}
                        onChange={(e) => setVolume(Number(e.target.value))}
                        aria-label="Âm lượng"
                        style={{ width: 84 }}
                      />
                    </label>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ padding: "20px 12px", textAlign: "center", color: "hsl(var(--text-muted))" }}>
              Chưa phát bài nào — dán link ở trên, chọn nhạc cá nhân bên phải, hoặc vào{" "}
              <strong>Phòng Nghe Nhạc Chung</strong> bên dưới.
            </div>
          )}

          {/* SHARED LISTENING ROOM MODULE */}
          <div className="mus-room-box">
            {activeRoom ? (
              <>
                <div className="mus-room-head">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>🎧 {activeRoom.room.name}</strong>
                      <span className="mus-synced-badge">
                        {activeRoom.room.isPublic ? "Công khai" : "Riêng tư"}
                      </span>
                      <button
                        type="button"
                        className="mus-room-code"
                        onClick={() => copyInviteCode(activeRoom.room.inviteCode)}
                        title="Bấm để sao chép mã mời phòng"
                      >
                        Mã mời: {activeRoom.room.inviteCode} {copiedCode ? "✓" : "📋"}
                      </button>
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))", marginTop: 3 }}>
                      Chủ phòng: <strong>@{activeRoom.room.host}</strong> · Thành viên:{" "}
                      {activeRoom.members.length} · Đang nghe trực tiếp:{" "}
                      {activeRoom.activeListeners.length}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="cf-btn-ghost"
                      style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                      onClick={handleLeaveRoom}
                      disabled={roomBusy}
                    >
                      Rời phòng
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        className="cf-btn-ghost"
                        style={{ padding: "5px 10px", fontSize: "0.78rem", color: "#ef4444" }}
                        onClick={handleDeleteRoom}
                        disabled={roomBusy}
                      >
                        Xóa phòng
                      </button>
                    )}
                  </div>
                </div>

                {/* Live listeners strip */}
                <div className="mus-room-listeners">
                  {activeRoom.members.map((m) => {
                    const online = activeRoom.activeListeners.some(
                      (u) => u.toLowerCase() === m.username.toLowerCase(),
                    );
                    return (
                      <span
                        key={m.username}
                        className={`mus-listener-pill ${online ? "is-online" : ""}`}
                      >
                        {online ? "🟢" : "⚪"} @{m.username}
                        {m.username.toLowerCase() === activeRoom.room.host.toLowerCase() ? " ★" : ""}
                      </span>
                    );
                  })}
                </div>

                {/* Invite player & push track URL into room */}
                <div style={{ display: "grid", gap: 8 }}>
                  <form onSubmit={handleInviteUser} className="mus-inline-row">
                    <input
                      className="pf-input"
                      type="text"
                      placeholder="Mời người chơi vào phòng (nhập username)..."
                      value={inviteUserInput}
                      onChange={(e) => setInviteUserInput(e.target.value)}
                    />
                    <button type="submit" className="cf-btn-ghost" disabled={roomBusy || !inviteUserInput.trim()}>
                      + Mời bạn
                    </button>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handlePushTrackToRoom({ url: roomTrackUrl });
                    }}
                    className="mus-inline-row"
                  >
                    <input
                      className="pf-input"
                      type="url"
                      required
                      placeholder="Dán link nhạc để phát chung trong phòng..."
                      value={roomTrackUrl}
                      onChange={(e) => setRoomTrackUrl(e.target.value)}
                    />
                    <button type="submit" className="cf-btn-primary" disabled={roomBusy || !roomTrackUrl.trim()}>
                      + Thêm vào phòng
                    </button>
                  </form>
                </div>

                {/* Room synchronized queue */}
                <div style={{ display: "grid", gap: 6, maxHeight: 250, overflowY: "auto" }}>
                  {activeRoom.queue.length === 0 ? (
                    <div style={{ padding: 20, textAlign: "center", fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                      Hàng đợi phòng đang trống — hãy dán link ở trên hoặc bấm{" "}
                      <strong>+ Phòng</strong> ở danh sách nhạc cá nhân bên phải!
                    </div>
                  ) : (
                    activeRoom.queue.map((qItem, idx) => {
                      const isCur = qItem.id === activeRoom.room.currentTrackId;
                      return (
                        <div
                          key={qItem.id}
                          className={`mus-track-item ${isCur ? "is-active" : ""}`}
                          onClick={() => void sendRoomControl("select", { trackId: qItem.id })}
                          role="button"
                          tabIndex={0}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                            <span style={{ fontSize: "0.74rem", opacity: 0.65, width: 18, textAlign: "center" }}>
                              {isCur && activeRoom.room.isPlaying ? "🔊" : idx + 1}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: "0.86rem",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {qItem.title}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                                {PROVIDER_META[qItem.provider].label} · Thêm bởi @{qItem.addedBy}
                              </div>
                            </div>
                          </div>
                          {(isHost || qItem.addedBy.toLowerCase() === user.username.toLowerCase()) && (
                            <button
                              type="button"
                              className="jv-chip"
                              style={{ padding: "3px 7px", fontSize: "0.72rem", color: "#ef4444" }}
                              onClick={(e) => void handleRemoveRoomTrack(qItem.id, e)}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="mus-room-head">
                  <div>
                    <strong style={{ fontSize: "0.98rem" }}>🎧 Phòng Nghe Nhạc Chung</strong>
                    <div style={{ fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
                      Tạo phòng để 1 hoặc nhiều người cùng nghe chung một hàng đợi đồng bộ thời gian thực.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="cf-btn-ghost"
                      style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                      onClick={() => void refreshRooms()}
                    >
                      ↻ Làm mới
                    </button>
                    <button
                      type="button"
                      className="cf-btn-primary"
                      style={{ padding: "5px 11px", fontSize: "0.78rem" }}
                      onClick={() => setShowCreateRoom((v) => !v)}
                    >
                      {showCreateRoom ? "Đóng" : "+ Tạo phòng mới"}
                    </button>
                  </div>
                </div>

                {showCreateRoom && (
                  <form
                    onSubmit={handleCreateRoom}
                    style={{
                      display: "grid",
                      gap: 8,
                      padding: 12,
                      borderRadius: 10,
                      background: "hsl(var(--surface-raised))",
                      border: "1px solid hsl(var(--border-subtle))",
                    }}
                  >
                    <div className="mus-inline-row">
                      <input
                        className="pf-input"
                        type="text"
                        maxLength={60}
                        required
                        placeholder="Tên phòng (vd: Phòng Chill 2 người)..."
                        value={newRoomName}
                        onChange={(e) => setNewRoomName(e.target.value)}
                      />
                      <button type="submit" className="cf-btn-primary" disabled={roomBusy}>
                        Tạo phòng
                      </button>
                    </div>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem" }}>
                      <input
                        type="checkbox"
                        checked={newRoomPublic}
                        onChange={(e) => setNewRoomPublic(e.target.checked)}
                      />
                      Phòng công khai (bỏ chọn nếu chỉ muốn mời qua mã / username)
                    </label>
                  </form>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCodeInput.trim()) void handleJoinRoom({ inviteCode: joinCodeInput.trim() });
                  }}
                  className="mus-inline-row"
                >
                  <input
                    className="pf-input"
                    type="text"
                    maxLength={12}
                    placeholder="Nhập mã mời phòng (vd: A7B9K2)..."
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  />
                  <button
                    type="submit"
                    className="cf-btn-ghost"
                    disabled={roomBusy || !joinCodeInput.trim()}
                  >
                    Vào bằng mã
                  </button>
                </form>

                <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                  {rooms.length === 0 ? (
                    <div style={{ padding: 18, textAlign: "center", fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                      Chưa có phòng nào đang mở. Bấm <strong>+ Tạo phòng mới</strong> để rủ bạn bè cùng nghe!
                    </div>
                  ) : (
                    rooms.map((rm) => (
                      <div key={rm.id} className="mus-room-card">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong>{rm.name}</strong>
                            <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                              {rm.isPublic ? "🌐 Công khai" : "🔒 Riêng tư"} · @{rm.host}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: "0.74rem",
                              color: "hsl(var(--text-muted))",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {rm.activeListeners} đang nghe · {rm.memberCount} thành viên ·{" "}
                            {rm.queueCount} bài
                            {rm.currentTrackTitle ? ` · 🎵 ${rm.currentTrackTitle}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="cf-btn-primary"
                          style={{ padding: "6px 12px", fontSize: "0.78rem", flexShrink: 0 }}
                          onClick={() => void handleJoinRoom({ roomId: rm.id })}
                        >
                          Vào nghe
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: PRIVATE LIBRARY & PLAYLISTS */}
        <div className="mus-list-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Playlist riêng của tôi</h2>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="cf-btn-ghost"
                style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                onClick={() => setShowNewPlaylist((v) => !v)}
              >
                {showNewPlaylist ? "Đóng" : "+ Tạo Playlist"}
              </button>
              {visibleTracks.length > 0 && (
                <button
                  type="button"
                  className="cf-btn-primary"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => playPlaylist(selectedPlaylistId)}
                >
                  ▶ Phát hết ({visibleTracks.length})
                </button>
              )}
            </div>
          </div>

          {showNewPlaylist && (
            <form onSubmit={handleCreatePlaylist} className="mus-inline-row">
              <input
                className="pf-input"
                type="text"
                maxLength={60}
                required
                placeholder="Tên Playlist mới (vd: Chill mở rương)..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
              />
              <button type="submit" className="cf-btn-primary">
                Tạo
              </button>
            </form>
          )}

          {/* Playlist tabs */}
          <div className="mus-playlist-pills">
            <button
              type="button"
              className={`jv-chip ${selectedPlaylistId === "all" ? "is-active" : ""}`}
              onClick={() => setSelectedPlaylistId("all")}
            >
              Tất cả ({tracks.length})
            </button>
            {playlists.map((pl) => (
              <div key={pl.id} className="mus-playlist-chip-group">
                <button
                  type="button"
                  className={`jv-chip ${selectedPlaylistId === pl.id ? "is-active" : ""}`}
                  onClick={() => setSelectedPlaylistId(pl.id)}
                >
                  {pl.name} ({pl.trackIds.length})
                </button>
                <button
                  type="button"
                  className="jv-chip"
                  style={{ padding: "5px 9px", opacity: 0.72 }}
                  title={`Xóa playlist ${pl.name}`}
                  onClick={() => void handleDeletePlaylist(pl.id, pl.name)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <input
            className="pf-input"
            type="search"
            placeholder="Tìm trong thư viện riêng..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="mus-track-list">
            {loading ? (
              <div style={{ padding: 24, textAlign: "center", color: "hsl(var(--text-muted))" }}>
                Đang tải thư viện nhạc riêng…
              </div>
            ) : visibleTracks.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", color: "hsl(var(--text-muted))" }}>
                {selectedPlaylistId === "all"
                  ? "Thư viện riêng của bạn đang trống. Hãy dán link YouTube / SoundCloud ở trên để thêm bài!"
                  : "Playlist này chưa có bài hát nào."}
              </div>
            ) : (
              visibleTracks.map((t, index) => {
                const isSelected = !activeRoom && activeTrack?.id === t.id;
                return (
                  <div
                    key={t.id}
                    className={`mus-track-item ${isSelected ? "is-active" : ""}`}
                    onClick={() => playTrack(t, visibleTracks, currentQueueLabel)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        playTrack(t, visibleTracks, currentQueueLabel);
                      }
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                      <span style={{ fontSize: "0.74rem", opacity: 0.6, width: 18, textAlign: "center" }}>
                        {isSelected && isPlaying ? "🔊" : index + 1}
                      </span>
                      <div className="mus-track-thumb">
                        {t.thumbnailUrl ? <img src={t.thumbnailUrl} alt="" loading="lazy" /> : "🎵"}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.88rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t.title}
                        </div>
                        <div
                          style={{
                            fontSize: "0.74rem",
                            color: "hsl(var(--text-muted))",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {PROVIDER_META[t.provider].label}
                          {t.artist ? ` · ${t.artist}` : ""}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {activeRoom && (
                        <button
                          type="button"
                          className="jv-chip"
                          style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                          title="Đưa bài này vào phòng nghe chung đang mở"
                          onClick={() =>
                            void handlePushTrackToRoom({
                              url: t.sourceUrl,
                              title: t.title,
                              artist: t.artist,
                              thumbnailUrl: t.thumbnailUrl,
                            })
                          }
                        >
                          + Phòng
                        </button>
                      )}
                      {selectedPlaylistId === "all" && playlists.length > 0 && (
                        <select
                          aria-label={`Thêm ${t.title} vào Playlist`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) void handleAssignTrackToPlaylist(t.id, e.target.value);
                          }}
                          style={{
                            maxWidth: 96,
                            padding: "3px 6px",
                            borderRadius: 6,
                            fontSize: "0.72rem",
                            border: "1px solid hsl(var(--border-subtle))",
                            background: "hsl(var(--surface-raised))",
                            color: "inherit",
                          }}
                        >
                          <option value="">+ Playlist</option>
                          {playlists
                            .filter((pl) => !t.playlistIds.includes(pl.id))
                            .map((pl) => (
                              <option key={pl.id} value={pl.id}>
                                {pl.name}
                              </option>
                            ))}
                        </select>
                      )}
                      {selectedPlaylistId !== "all" ? (
                        <button
                          type="button"
                          className="jv-chip"
                          style={{ padding: "3px 7px", fontSize: "0.72rem" }}
                          title="Gỡ khỏi Playlist này"
                          onClick={(e) => void handleRemoveFromPlaylist(selectedPlaylistId, t.id, e)}
                        >
                          Gỡ
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="jv-chip"
                          style={{ padding: "3px 7px", fontSize: "0.72rem", color: "#ef4444" }}
                          title="Xóa bài khỏi thư viện"
                          onClick={(e) => void handleDeleteTrack(t, e)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
