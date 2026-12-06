import { Link, useLocation } from "react-router-dom";
import { useMusic } from "../context/MusicContext";

export function GlobalMusicPlayer() {
  const location = useLocation();
  const {
    activeTrack,
    activeRoom,
    isPlaying,
    currentTime,
    duration,
    togglePlayPause,
    playNext,
    playPrev,
    stopPlayback,
    audioRef,
    ytHostRef,
    scIframeRef,
    onAudioEnded,
    onAudioTimeUpdate,
    onAudioLoadedMeta,
    onAudioPlayState,
  } = useMusic();

  const onMusicRoute = location.pathname === "/music";
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const subLabel = activeRoom
    ? `🎧 ${activeRoom.room.name} · ${activeRoom.activeListeners.length || 1} người nghe`
    : activeTrack?.artist || "Đang phát ngầm";

  return (
    <>
      {/* Persistent off-screen audio engines so music keeps playing cleanly across pages */}
      <div className="mus-hidden-engine" aria-hidden="true">
        <div ref={ytHostRef} />
        <audio
          ref={audioRef}
          onEnded={onAudioEnded}
          onTimeUpdate={onAudioTimeUpdate}
          onLoadedMetadata={onAudioLoadedMeta}
          onPlay={() => onAudioPlayState(true)}
          onPause={() => onAudioPlayState(false)}
        />
        <iframe
          ref={scIframeRef}
          title="SoundCloud Audio Engine"
          allow="autoplay"
          src={
            activeTrack?.provider === "soundcloud"
              ? `https://w.soundcloud.com/player/?url=${encodeURIComponent(activeTrack.sourceUrl)}&auto_play=true&visual=false`
              : "about:blank"
          }
        />
      </div>

      {/* Floating background mini-player dock on other routes */}
      {activeTrack && !onMusicRoute && (
        <aside className="mus-mini-player" aria-label="Trình phát nhạc nền">
          <div className="mus-mini-progress" style={{ width: `${progressPct}%` }} />
          <div className="mus-mini-body">
            {activeTrack.thumbnailUrl ? (
              <img className="mus-mini-thumb" src={activeTrack.thumbnailUrl} alt="" />
            ) : (
              <div className="mus-mini-thumb mus-mini-thumb-fallback">🎵</div>
            )}
            <div className="mus-mini-meta">
              <strong title={activeTrack.title}>{activeTrack.title}</strong>
              <span title={subLabel}>{subLabel}</span>
            </div>
            <div className="mus-mini-actions">
              <button type="button" className="mus-icon-btn" onClick={playPrev} title="Bài trước">
                ⏮
              </button>
              <button
                type="button"
                className="mus-icon-btn is-primary"
                onClick={togglePlayPause}
                title={isPlaying ? "Tạm dừng" : "Tiếp tục"}
              >
                {isPlaying ? "⏸" : "▶"}
              </button>
              <button
                type="button"
                className="mus-icon-btn"
                onClick={() => playNext(false)}
                title="Bài tiếp"
              >
                ⏭
              </button>
              <Link className="jv-chip" to="/music" style={{ fontSize: "0.72rem", padding: "4px 8px" }}>
                Phòng
              </Link>
              <button
                type="button"
                className="mus-icon-btn"
                onClick={stopPlayback}
                title={activeRoom ? "Rời phòng & tắt nhạc" : "Tắt nhạc"}
              >
                ✕
              </button>
            </div>
          </div>
        </aside>
      )}
    </>
  );
}
