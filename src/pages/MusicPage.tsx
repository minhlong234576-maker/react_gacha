import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";

interface MusicTrack {
  id: string;
  addedBy: string;
  title: string;
  sourceUrl: string;
  embedUrl: string;
  provider: "youtube" | "spotify" | "soundcloud" | "apple" | "audio";
  thumbnailUrl: string;
  note: string;
  createdAt: number;
}

const PROVIDER_META: Record<
  MusicTrack["provider"],
  { label: string; icon: string }
> = {
  youtube: { label: "YouTube", icon: "▶" },
  spotify: { label: "Spotify", icon: "🎧" },
  soundcloud: { label: "SoundCloud", icon: "☁️" },
  apple: { label: "Apple Music", icon: "🍎" },
  audio: { label: "Audio", icon: "🎵" },
};

export function MusicPage() {
  const { user } = useApp();

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [activeTrack, setActiveTrack] = useState<MusicTrack | null>(null);
  const [filterProvider, setFilterProvider] = useState<"all" | MusicTrack["provider"]>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Form state
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [busy, setBusy] = useState(false);

  const loadTracks = useCallback(async () => {
    try {
      const res = await fetch("/api/music", { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.tracks)) {
        setTracks(data.tracks);
        setActiveTrack((prev) => prev || data.tracks[0] || null);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTracks();
  }, [loadTracks]);

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tracks.filter((t) => {
      if (filterProvider !== "all" && t.provider !== filterProvider) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.addedBy.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q)
      );
    });
  }, [tracks, filterProvider, search]);

  const handlePreviewPlay = async (e?: React.FormEvent) => {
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
        addedBy: user?.username || "Khách",
        title: titleInput.trim() || parsed.defaultTitle || "Đang phát ngay",
        sourceUrl: parsed.sourceUrl,
        embedUrl: parsed.embedUrl,
        provider: parsed.provider,
        thumbnailUrl: parsed.thumbnailUrl || "",
        note: noteInput.trim(),
        createdAt: Date.now(),
      };
      setActiveTrack(tempTrack);
      setNotice(`Đang phát từ ${PROVIDER_META[tempTrack.provider].label}: ${tempTrack.title}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không phát được link nhạc.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToPlaylist = async () => {
    if (!user || !urlInput.trim() || busy) return;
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
          note: noteInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không lưu được bài nhạc.");
      const created = data.track as MusicTrack;
      setTracks((prev) => [created, ...prev]);
      setActiveTrack(created);
      setUrlInput("");
      setTitleInput("");
      setNoteInput("");
      setNotice(`Đã thêm "${created.title}" vào Playlist cộng đồng!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không lưu được bài nhạc.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTrack = async (track: MusicTrack, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (!window.confirm(`Xóa "${track.title}" khỏi Playlist?`)) return;
    try {
      const res = await fetch(`/api/music/${encodeURIComponent(track.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error?.message || "Không xóa được bài nhạc.");
        return;
      }
      setTracks((prev) => prev.filter((x) => x.id !== track.id));
      if (activeTrack?.id === track.id) {
        const next = tracks.find((x) => x.id !== track.id) || null;
        setActiveTrack(next);
      }
    } catch {
      /* ignore */
    }
  };

  const activeIdx = activeTrack
    ? filteredTracks.findIndex((t) => t.id === activeTrack.id)
    : -1;

  const playOffset = (delta: number) => {
    if (!filteredTracks.length) return;
    const base = activeIdx >= 0 ? activeIdx : 0;
    const nextIdx = (base + delta + filteredTracks.length) % filteredTracks.length;
    setActiveTrack(filteredTracks[nextIdx]);
  };

  const playerBoxClass = activeTrack
    ? activeTrack.provider === "youtube"
      ? "mus-player-box is-video"
      : activeTrack.provider === "spotify"
        ? "mus-player-box is-spotify"
        : activeTrack.provider === "soundcloud"
          ? "mus-player-box is-soundcloud"
          : activeTrack.provider === "apple"
            ? "mus-player-box is-apple"
            : "mus-player-box"
    : "mus-player-box";

  return (
    <main className="page utl-shell" id="main">
      <section className="utl-hero">
        <div className="utl-hero-head">
          <div>
            <p className="eyebrow" style={{ marginBottom: 6 }}>
              <i /> Tiện ích JellyVale · Đa nền tảng
            </p>
            <h1>🎵 Trình Phát Nhạc Cộng Đồng</h1>
            <p style={{ color: "hsl(var(--text-muted))", margin: "8px 0 0", maxWidth: "62ch" }}>
              Dán trực tiếp đường dẫn <strong>YouTube, Spotify, SoundCloud, Apple Music</strong> hoặc
              link file âm thanh (<code>.mp3</code>, <code>.ogg</code>, <code>.wav</code>) để nghe
              ngay hoặc lưu vào Playlist chung của server.
            </p>
          </div>
          <Link className="cf-btn-ghost" to="/builders">
            🏗️ Sang mục Thuê xây nhà →
          </Link>
        </div>

        <form className="mus-paste-form" onSubmit={handlePreviewPlay}>
          <div className="mus-paste-row">
            <input
              className="pf-input"
              type="url"
              required
              placeholder="Dán link YouTube, Spotify, SoundCloud, Apple Music hoặc .mp3 tại đây..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <button type="submit" className="cf-btn-primary" disabled={busy || !urlInput.trim()}>
              ▶ Phát ngay
            </button>
            {user ? (
              <button
                type="button"
                className="cf-btn-ghost"
                disabled={busy || !urlInput.trim()}
                onClick={handleSaveToPlaylist}
              >
                + Lưu vào Playlist
              </button>
            ) : (
              <Link className="cf-btn-ghost" to="/login?next=%2Fmusic">
                Đăng nhập để lưu Playlist
              </Link>
            )}
          </div>

          <div className="mus-meta-row">
            <input
              className="pf-input"
              type="text"
              maxLength={120}
              placeholder="Tên bài hát (tùy chọn, dùng khi lưu Playlist)..."
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
            />
            <input
              className="pf-input"
              type="text"
              maxLength={200}
              placeholder="Ghi chú ngắn cho bài nhạc (tùy chọn)..."
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
            />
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
        {/* LEFT: NOW PLAYING */}
        <div className="mus-stage-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {activeTrack && (
                <span className="mus-provider-pill" data-provider={activeTrack.provider}>
                  {PROVIDER_META[activeTrack.provider].icon}{" "}
                  {PROVIDER_META[activeTrack.provider].label}
                </span>
              )}
              <h2 style={{ margin: 0, fontSize: "1.1rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {activeTrack ? activeTrack.title : "Chọn hoặc dán link để phát nhạc"}
              </h2>
            </div>

            {filteredTracks.length > 1 && (
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => playOffset(-1)}
                >
                  ⏮ Trước
                </button>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => playOffset(1)}
                >
                  Tiếp ⏭
                </button>
              </div>
            )}
          </div>

          {activeTrack ? (
            <div className={playerBoxClass}>
              {activeTrack.provider === "audio" ? (
                <div className="mus-audio-stage">
                  <div>
                    <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>Đang phát tệp Audio</div>
                    <strong style={{ fontSize: "1.05rem" }}>{activeTrack.title}</strong>
                  </div>
                  <audio key={activeTrack.embedUrl} src={activeTrack.embedUrl} controls autoPlay />
                </div>
              ) : (
                <iframe
                  key={activeTrack.id + "::" + activeTrack.embedUrl}
                  src={activeTrack.embedUrl}
                  title={activeTrack.title}
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              )}
            </div>
          ) : (
            <div style={{ padding: 36, textAlign: "center", color: "hsl(var(--text-muted))" }}>
              Chưa có bài nhạc nào đang phát.
            </div>
          )}

          {activeTrack && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: "0.82rem", color: "hsl(var(--text-muted))" }}>
              <span>
                Đề xuất bởi{" "}
                <Link
                  to={`/profile/${encodeURIComponent(activeTrack.addedBy)}`}
                  style={{ fontWeight: 700, color: "inherit" }}
                >
                  @{activeTrack.addedBy}
                </Link>
                {activeTrack.note ? ` · ${activeTrack.note}` : ""}
              </span>
              <a
                className="cf-btn-ghost"
                style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                href={activeTrack.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                ↗ Mở link gốc
              </a>
            </div>
          )}
        </div>

        {/* RIGHT: COMMUNITY PLAYLIST */}
        <div className="mus-list-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
              Playlist Server ({filteredTracks.length})
            </h2>
          </div>

          <input
            className="pf-input"
            type="search"
            placeholder="Tìm theo tên bài hát hoặc người đăng..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="jv-chip-row">
            {(["all", "youtube", "spotify", "soundcloud", "audio"] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`jv-chip ${filterProvider === p ? "is-active" : ""}`}
                onClick={() => setFilterProvider(p)}
              >
                {p === "all" ? "Tất cả" : `${PROVIDER_META[p].icon} ${PROVIDER_META[p].label}`}
              </button>
            ))}
          </div>

          <div className="mus-track-list">
            {loading && tracks.length === 0 ? (
              <p style={{ margin: 0, color: "hsl(var(--text-muted))" }}>Đang tải playlist...</p>
            ) : filteredTracks.length === 0 ? (
              <p style={{ margin: 0, color: "hsl(var(--text-muted))" }}>
                Chưa có bài nhạc nào khớp bộ lọc.
              </p>
            ) : (
              filteredTracks.map((t) => {
                const isActive = activeTrack?.id === t.id;
                const canDelete =
                  Boolean(user) &&
                  (user?.role === "admin" ||
                    user?.username.toLowerCase() === t.addedBy.toLowerCase());
                return (
                  <div
                    key={t.id}
                    role="button"
                    tabIndex={0}
                    className={`mus-track-item ${isActive ? "is-active" : ""}`}
                    onClick={() => setActiveTrack(t)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveTrack(t);
                      }
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                      <span className="mus-track-thumb">
                        {t.thumbnailUrl ? (
                          <img src={t.thumbnailUrl} alt={t.title} loading="lazy" />
                        ) : (
                          PROVIDER_META[t.provider].icon
                        )}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {t.title}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))", display: "flex", gap: 6, alignItems: "center" }}>
                          <span>{PROVIDER_META[t.provider].label}</span>
                          <span>· @{t.addedBy}</span>
                        </div>
                      </div>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        className="chat-msg-del"
                        title="Xóa khỏi playlist"
                        onClick={(ev) => handleDeleteTrack(t, ev)}
                      >
                        🗑
                      </button>
                    )}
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

