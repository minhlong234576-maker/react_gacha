import { useEffect, useRef, useState } from "react";
import {
  VoiceChatClient,
  VoiceConnectionState,
  VoiceLatencyMode,
  VoicePeer,
  VoiceTelemetry,
} from "../utils/voiceClient";

interface VoiceChatBarProps {
  roomId: string;
  roomName: string;
  roomPresence: VoicePeer[];
}

function mcHead(username: string, size = 48) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(username || "Steve")}/${size}`;
}

const DEFAULT_TELEMETRY: VoiceTelemetry = {
  pipelineMs: 9.3,
  rttMs: 0,
  jitterMs: 0,
  bufferMs: 3.5,
  targetBufferMs: 3.5,
  lossPct: 0,
  micLevel: 0,
  txBytesPerSec: 0,
  rxBytesPerSec: 0,
};

export function VoiceChatBar({ roomId, roomName, roomPresence }: VoiceChatBarProps) {
  const clientRef = useRef<VoiceChatClient | null>(null);
  const connectedRoomRef = useRef<string>("");

  const [connState, setConnState] = useState<VoiceConnectionState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [selfSlot, setSelfSlot] = useState(0);
  const [livePeers, setLivePeers] = useState<VoicePeer[]>([]);
  const [telemetry, setTelemetry] = useState<VoiceTelemetry>(DEFAULT_TELEMETRY);

  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [echoMode, setEchoMode] = useState(false);
  const [vadEnabled, setVadEnabled] = useState(true);
  const [latencyMode, setLatencyMode] = useState<VoiceLatencyMode>("ultra");
  const [volumeOpenSlot, setVolumeOpenSlot] = useState<number | null>(null);

  const isConnectedOrConnecting =
    connState === "connected" || connState === "connecting" || connState === "reconnecting";

  // Switch voice room cleanly if user switches chat channel while connected, or cleanup on unmount
  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
      connectedRoomRef.current = "";
    };
  }, []);

  useEffect(() => {
    if (connectedRoomRef.current && connectedRoomRef.current !== roomId && clientRef.current) {
      clientRef.current.disconnect();
      clientRef.current = null;
      connectedRoomRef.current = "";
      setConnState("idle");
      setLivePeers([]);
      setSelfSlot(0);
    }
  }, [roomId]);

  // Keyboard shortcut 'M' to toggle mute when connected (outside text inputs)
  useEffect(() => {
    if (connState !== "connected") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        setMuted((prev) => {
          const next = !prev;
          clientRef.current?.setMuted(next);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [connState]);

  const handleJoin = async () => {
    if (isConnectedOrConnecting) return;
    setErrorMsg("");
    setVolumeOpenSlot(null);

    const client = new VoiceChatClient(roomId, {
      onStateChange(next, err) {
        setConnState(next);
        if (err) setErrorMsg(err);
      },
      onPeersChange(peers, slot) {
        setLivePeers(peers);
        setSelfSlot(slot);
      },
      onTelemetry(stats) {
        setTelemetry(stats);
      },
    });
    client.setMuted(muted);
    client.setDeafened(deafened);
    client.setEchoMode(echoMode);
    client.setVadEnabled(vadEnabled);
    client.setLatencyMode(latencyMode);

    clientRef.current = client;
    connectedRoomRef.current = roomId;
    await client.connect();
  };

  const handleLeave = () => {
    clientRef.current?.disconnect();
    clientRef.current = null;
    connectedRoomRef.current = "";
    setConnState("idle");
    setLivePeers([]);
    setSelfSlot(0);
    setVolumeOpenSlot(null);
    setTelemetry(DEFAULT_TELEMETRY);
  };

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  };

  const toggleDeafened = () => {
    const next = !deafened;
    setDeafened(next);
    clientRef.current?.setDeafened(next);
  };

  const toggleEchoMode = () => {
    const next = !echoMode;
    setEchoMode(next);
    clientRef.current?.setEchoMode(next);
  };

  const toggleVad = () => {
    const next = !vadEnabled;
    setVadEnabled(next);
    clientRef.current?.setVadEnabled(next);
  };

  const toggleLatencyMode = () => {
    const next: VoiceLatencyMode = latencyMode === "ultra" ? "stable" : "ultra";
    setLatencyMode(next);
    clientRef.current?.setLatencyMode(next);
  };

  const displayedPeers = connState === "connected" ? livePeers : roomPresence;
  const pipelineOk = telemetry.pipelineMs <= 10;

  return (
    <div className={`voice-dock ${connState === "connected" ? "is-live" : ""}`}>
      <div className="voice-dock-top">
        <div className="voice-dock-title-group">
          <span className={`voice-status-dot ${connState === "connected" ? "is-live" : ""}`} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div className="voice-dock-label">
              🎙️ Voice Chat WebSocket · <strong>{roomName}</strong>
            </div>
            <div className="voice-dock-sub">
              {connState === "connected"
                ? `Đã kết nối (${livePeers.length} thành viên) · IMA-ADPCM 24kHz · Bấm M để bật/tắt Mic`
                : connState === "connecting"
                  ? "Đang khởi tạo Micro & AudioWorklet DSP..."
                  : connState === "reconnecting"
                    ? "Đang tự kết nối lại WebSocket Voice..."
                    : roomPresence.length > 0
                      ? `${roomPresence.length} thành viên đang nói chuyện trong kênh này`
                      : "Trò chuyện giọng nói trực tiếp qua WebSocket (Pipeline < 10ms)"}
            </div>
          </div>
        </div>

        <div className="voice-dock-actions">
          {connState === "connected" ? (
            <>
              <button
                type="button"
                className={`voice-ctrl-btn ${muted ? "is-danger" : ""}`}
                onClick={toggleMuted}
                aria-pressed={muted}
                title="Bật/Tắt Micro (Phím M)"
              >
                {muted ? "🔇 Mic tắt" : "🎤 Mic bật"}
              </button>
              <button
                type="button"
                className={`voice-ctrl-btn ${deafened ? "is-danger" : ""}`}
                onClick={toggleDeafened}
                aria-pressed={deafened}
                title="Tắt/Mở âm thanh người khác"
              >
                {deafened ? "🔕 Tắt loa" : "🔊 Loa"}
              </button>
              <button
                type="button"
                className={`voice-ctrl-btn ${vadEnabled ? "is-active" : ""}`}
                onClick={toggleVad}
                aria-pressed={vadEnabled}
                title="VAD lọc tạp âm & DTX tiết kiệm băng thông"
              >
                {vadEnabled ? "✨ Lọc ồn VAD" : "🎙️ Mở liên tục"}
              </button>
              <button
                type="button"
                className={`voice-ctrl-btn ${latencyMode === "ultra" ? "is-active" : ""}`}
                onClick={toggleLatencyMode}
                title="Chuyển giữa Siêu trễ <10ms và Ổn định cho mạng yếu"
              >
                {latencyMode === "ultra" ? "⚡ Siêu trễ <10ms" : "🛡️ Ổn định"}
              </button>
              <button
                type="button"
                className={`voice-ctrl-btn ${echoMode ? "is-active" : ""}`}
                onClick={toggleEchoMode}
                aria-pressed={echoMode}
                title="Nghe lại giọng chính mình qua WebSocket để kiểm tra độ trễ"
              >
                {echoMode ? "🎧 Đang Test Mic" : "🎧 Test Mic"}
              </button>
              <button
                type="button"
                className="voice-ctrl-btn is-leave"
                onClick={handleLeave}
              >
                ✕ Rời Voice
              </button>
            </>
          ) : (
            <button
              type="button"
              className="cf-btn-primary"
              style={{ padding: "7px 14px", fontSize: "0.82rem", whiteSpace: "nowrap" }}
              disabled={connState === "connecting" || connState === "reconnecting"}
              onClick={handleJoin}
            >
              {connState === "connecting"
                ? "Đang vào Voice..."
                : connState === "reconnecting"
                  ? "Đang kết nối lại..."
                  : "🎙️ Vào Voice Chat"}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="voice-error-banner" role="alert">
          <span>⚠️ {errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg("")} aria-label="Đóng thông báo">
            ✕
          </button>
        </div>
      )}

      {(displayedPeers.length > 0 || connState === "connected") && (
        <div className="voice-dock-bottom">
          <div className="voice-peers-strip">
            {displayedPeers.map((peer) => {
              const isSelf = peer.slot === selfSlot && selfSlot !== 0;
              const isVolOpen = volumeOpenSlot === peer.slot;
              return (
                <div key={`${peer.slot}-${peer.username}`} className="voice-peer-wrap">
                  <button
                    type="button"
                    className={`voice-peer-chip ${peer.speaking && !peer.muted ? "is-speaking" : ""} ${peer.muted ? "is-muted" : ""}`}
                    onClick={() => {
                      if (!isSelf && connState === "connected") {
                        setVolumeOpenSlot((prev) => (prev === peer.slot ? null : peer.slot));
                      }
                    }}
                    title={
                      isSelf
                        ? `${peer.displayName} (Bạn)`
                        : `${peer.displayName}${connState === "connected" ? " — Bấm chỉnh âm lượng" : ""}`
                    }
                  >
                    <img
                      src={peer.avatarUrl || mcHead(peer.username, 48)}
                      alt={peer.username}
                      className="voice-peer-avatar"
                    />
                    <span className="voice-peer-name">
                      {peer.displayName || peer.username}
                      {isSelf ? " (Bạn)" : ""}
                    </span>
                    {peer.deafened ? (
                      <span aria-label="Đang tắt loa">🔕</span>
                    ) : peer.muted ? (
                      <span aria-label="Đang tắt mic">🔇</span>
                    ) : peer.speaking ? (
                      <span className="voice-wave-badge" aria-label="Đang nói">
                        🔊
                      </span>
                    ) : null}
                  </button>

                  {isVolOpen && connState === "connected" && !isSelf && (
                    <div className="voice-vol-popover">
                      <label>
                        <span>Âm lượng: {Math.round((peer.volume ?? 1) * 100)}%</span>
                        <input
                          type="range"
                          min={0}
                          max={200}
                          value={Math.round((peer.volume ?? 1) * 100)}
                          onChange={(e) => {
                            clientRef.current?.setPeerVolume(
                              peer.slot,
                              Number(e.target.value) / 100,
                            );
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {connState === "connected" && (
            <div className="voice-telemetry-bar">
              <div className="voice-meter" title="Mức âm lượng Micro hiện tại">
                <span
                  className="voice-meter-fill"
                  style={{ width: `${Math.min(100, Math.round(telemetry.micLevel * 100))}%` }}
                />
              </div>
              <span
                className={`voice-telemetry-pill ${pipelineOk ? "is-ok" : "is-warn"}`}
                title="Độ trễ pipeline xử lý âm thanh AudioWorklet + mã hóa + bộ đệm ring"
              >
                Pipeline {telemetry.pipelineMs.toFixed(1)}ms
              </span>
              <span
                className="voice-telemetry-pill"
                title="Độ trễ mạng WebSocket hai chiều (Ping RTT)"
              >
                Ping {telemetry.rttMs > 0 ? `${Math.round(telemetry.rttMs)}ms` : "—"}
              </span>
              <span className="voice-telemetry-pill" title="Dao động mạng & mất gói">
                Jitter {telemetry.jitterMs.toFixed(1)}ms · Loss {telemetry.lossPct.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

