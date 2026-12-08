export type VoiceLatencyMode = "ultra" | "stable";
export type VoiceConnectionState = "idle" | "connecting" | "connected" | "reconnecting" | "error";

export interface VoicePeer {
  slot: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: "admin" | "user";
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  echoMode?: boolean;
  volume?: number; // local 0..2 gain
}

export interface VoiceTelemetry {
  pipelineMs: number;
  rttMs: number;
  jitterMs: number;
  bufferMs: number;
  targetBufferMs: number;
  lossPct: number;
  micLevel: number;
  txBytesPerSec: number;
  rxBytesPerSec: number;
}

export interface VoiceClientCallbacks {
  onStateChange?: (state: VoiceConnectionState, errorMsg?: string) => void;
  onPeersChange?: (peers: VoicePeer[], selfSlot: number) => void;
  onTelemetry?: (stats: VoiceTelemetry) => void;
}

const CAPTURE_FRAME_MS = (128 / 24000) * 1000; // 5.333 ms
const CODEC_AND_RELAY_LOCAL_MS = 0.5;

function mapAudioDeviceError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Trình duyệt đã từ chối quyền Micro. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ và cho phép Micro.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Không tìm thấy thiết bị Micro nào đang kết nối.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Micro đang bị ứng dụng khác chiếm dụng hoặc không đọc được tín hiệu.";
  }
  if (!window.isSecureContext) {
    return "Voice Chat cần chạy qua HTTPS hoặc localhost để mở Micro.";
  }
  return err instanceof Error ? err.message : "Không thể khởi tạo Voice Chat.";
}

export class VoiceChatClient {
  private roomId: string;
  private callbacks: VoiceClientCallbacks;
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private playbackNode: AudioWorkletNode | null = null;
  private silentSink: GainNode | null = null;

  private connectionState: VoiceConnectionState = "idle";
  private selfSlot = 0;
  private peers = new Map<number, VoicePeer>();
  private peerVolumes = new Map<number, number>();

  private muted = false;
  private deafened = false;
  private echoMode = false;
  private vadEnabled = true;
  private latencyMode: VoiceLatencyMode = "ultra";
  private selfSpeaking = false;

  private seq = 0;
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private statsTimer: number | null = null;

  private rttMs = 0;
  private jitterMs = 0;
  private bufferMs = 0;
  private targetBufferMs = 3.5;
  private lossPct = 0;
  private micLevel = 0;
  private txBytesWindow = 0;
  private rxBytesWindow = 0;
  private lastBwTs = performance.now();

  constructor(roomId: string, callbacks: VoiceClientCallbacks = {}) {
    this.roomId = roomId;
    this.callbacks = callbacks;
  }

  private setState(next: VoiceConnectionState, errorMsg?: string) {
    this.connectionState = next;
    this.callbacks.onStateChange?.(next, errorMsg);
  }

  private emitPeers() {
    const list = [...this.peers.values()].map((p) => ({
      ...p,
      volume: this.peerVolumes.get(p.slot) ?? 1,
    }));
    this.callbacks.onPeersChange?.(list, this.selfSlot);
  }

  private emitTelemetry() {
    const now = performance.now();
    const dtSec = Math.max(0.25, (now - this.lastBwTs) / 1000);
    const txBytesPerSec = Math.round(this.txBytesWindow / dtSec);
    const rxBytesPerSec = Math.round(this.rxBytesWindow / dtSec);
    this.txBytesWindow = 0;
    this.rxBytesWindow = 0;
    this.lastBwTs = now;

    // Effective buffer contribution stays tight at targetBufferMs when speaking
    const activeBufMs =
      this.bufferMs > 0.2 ? Math.min(this.bufferMs, this.targetBufferMs + 1.2) : this.targetBufferMs;
    const pipelineMs = Number((CAPTURE_FRAME_MS + activeBufMs + CODEC_AND_RELAY_LOCAL_MS).toFixed(2));

    this.callbacks.onTelemetry?.({
      pipelineMs,
      rttMs: Number(this.rttMs.toFixed(1)),
      jitterMs: Number(this.jitterMs.toFixed(2)),
      bufferMs: Number(this.bufferMs.toFixed(2)),
      targetBufferMs: Number(this.targetBufferMs.toFixed(1)),
      lossPct: Number(this.lossPct.toFixed(2)),
      micLevel: this.micLevel,
      txBytesPerSec,
      rxBytesPerSec,
    });
  }

  async connect(): Promise<void> {
    if (this.connectionState === "connecting" || this.connectionState === "connected") return;
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.setState("connecting");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          window.isSecureContext
            ? "Trình duyệt không hỗ trợ Web Audio / Micro."
            : "Voice Chat yêu cầu kết nối bảo mật HTTPS hoặc localhost.",
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: { ideal: 48000 },
        },
        video: false,
      });
      this.mediaStream = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: "interactive" });
      this.audioCtx = ctx;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      await ctx.audioWorklet.addModule("/static/voice-worklet.js?v=1");

      const captureNode = new AudioWorkletNode(ctx, "jv-voice-capture", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      const playbackNode = new AudioWorkletNode(ctx, "jv-voice-playback", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      const sourceNode = ctx.createMediaStreamSource(stream);
      sourceNode.connect(captureNode);
      captureNode.connect(silentSink);
      silentSink.connect(ctx.destination);
      playbackNode.connect(ctx.destination);

      this.sourceNode = sourceNode;
      this.captureNode = captureNode;
      this.playbackNode = playbackNode;
      this.silentSink = silentSink;

      captureNode.port.postMessage({
        type: "config",
        muted: this.muted,
        vadEnabled: this.vadEnabled,
        echoMode: this.echoMode,
      });
      playbackNode.port.postMessage({
        type: "config",
        deafened: this.deafened,
        latencyMode: this.latencyMode,
      });

      captureNode.port.onmessage = (evt: MessageEvent) => {
        const msg = evt.data;
        if (!msg || typeof msg !== "object") return;
        const level = Math.min(1, Math.sqrt(Math.max(0, Number(msg.rms || 0))) * 2.2);
        this.micLevel = level;
        const nextSpeaking = !this.muted && Boolean(msg.speaking);
        if (nextSpeaking !== this.selfSpeaking) {
          this.selfSpeaking = nextSpeaking;
          if (this.selfSlot) {
            const selfPeer = this.peers.get(this.selfSlot);
            if (selfPeer) {
              selfPeer.speaking = nextSpeaking;
              this.emitPeers();
            }
          }
          this.sendControl({
            type: "state",
            muted: this.muted,
            deafened: this.deafened,
            speaking: nextSpeaking,
          });
        }

        if (msg.type === "frame" && msg.buffer instanceof ArrayBuffer) {
          const ws = this.ws;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          // Anti-bufferbloat: drop outgoing voice frame if WS socket backlog exceeds ~8 KB
          if (ws.bufferedAmount > 8192) return;
          const view = new DataView(msg.buffer);
          view.setUint16(4, this.seq++ & 0xffff, true);
          view.setUint32(6, (performance.now() >>> 0) & 0xffffffff, true);
          this.txBytesWindow += msg.buffer.byteLength;
          ws.send(msg.buffer);
        }
      };

      playbackNode.port.onmessage = (evt: MessageEvent) => {
        const msg = evt.data;
        if (!msg || msg.type !== "telemetry") return;
        this.jitterMs = Number(msg.jitterMs || 0);
        this.bufferMs = Number(msg.bufferMs || 0);
        this.targetBufferMs = Number(msg.targetBufferMs || (this.latencyMode === "ultra" ? 3.5 : 13.3));
        const rx = Number(msg.receivedPackets || 0);
        const lost = Number(msg.lostPackets || 0);
        this.lossPct = rx + lost > 0 ? (lost / (rx + lost)) * 100 : 0;
      };

      this.openWebSocket();
      this.statsTimer = window.setInterval(() => this.emitTelemetry(), 400);
    } catch (err) {
      const msg = mapAudioDeviceError(err);
      this.cleanupAll();
      this.setState("error", msg);
    }
  }

  private openWebSocket() {
    if (this.intentionalClose) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/api/chat/voice/ws?roomId=${encodeURIComponent(this.roomId)}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.setState("connected");
      this.sendControl({ type: "ping", t: performance.now() });
      this.sendControl({ type: "echo_mode", enabled: this.echoMode });
      this.sendControl({
        type: "state",
        muted: this.muted,
        deafened: this.deafened,
        speaking: this.selfSpeaking,
      });
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.sendControl({ type: "ping", t: performance.now() });
      }, 2000);
    };

    ws.onmessage = (evt: MessageEvent) => {
      if (this.ws !== ws) return;
      if (evt.data instanceof ArrayBuffer) {
        this.rxBytesWindow += evt.data.byteLength;
        this.playbackNode?.port.postMessage({ type: "packet", buffer: evt.data }, [evt.data]);
        return;
      }
      if (typeof evt.data !== "string") return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.type === "pong" && typeof msg.t === "number") {
        const sampleRtt = Math.max(0.1, performance.now() - msg.t);
        this.rttMs = this.rttMs === 0 ? sampleRtt : this.rttMs * 0.7 + sampleRtt * 0.3;
        return;
      }
      if (msg.type === "welcome") {
        this.selfSlot = Number(msg.selfSlot || 0);
        this.peers.clear();
        const list = Array.isArray(msg.peers) ? (msg.peers as VoicePeer[]) : [];
        for (const p of list) {
          this.peers.set(p.slot, p);
        }
        this.emitPeers();
        return;
      }
      if (msg.type === "peer_join" && msg.peer) {
        const peer = msg.peer as VoicePeer;
        this.peers.set(peer.slot, peer);
        this.emitPeers();
        return;
      }
      if (msg.type === "peer_leave") {
        const slot = Number(msg.slot || 0);
        this.peers.delete(slot);
        this.playbackNode?.port.postMessage({ type: "peer_remove", slot });
        this.emitPeers();
        return;
      }
      if (msg.type === "peer_state") {
        const slot = Number(msg.slot || 0);
        const existing = this.peers.get(slot);
        if (existing) {
          if (typeof msg.muted === "boolean") existing.muted = msg.muted;
          if (typeof msg.deafened === "boolean") existing.deafened = msg.deafened;
          if (typeof msg.speaking === "boolean") existing.speaking = msg.speaking;
          if (typeof msg.echoMode === "boolean") existing.echoMode = msg.echoMode;
          this.emitPeers();
        }
        return;
      }
      if (msg.type === "replaced") {
        this.intentionalClose = true;
        this.cleanupAll();
        this.setState(
          "error",
          typeof msg.message === "string"
            ? msg.message
            : "Tài khoản đã kết nối Voice Chat từ tab khác.",
        );
      }
    };

    ws.onclose = (evt: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.intentionalClose || evt.code === 1000 || evt.code === 4000) {
        if (this.connectionState !== "error" && this.connectionState !== "idle") {
          this.cleanupAll();
          this.setState("idle");
        }
        return;
      }
      if (this.reconnectAttempts < 4) {
        this.reconnectAttempts += 1;
        this.setState("reconnecting");
        const delay = 400 * Math.pow(2, this.reconnectAttempts - 1);
        this.reconnectTimer = window.setTimeout(() => {
          this.playbackNode?.port.postMessage({ type: "reset" });
          this.openWebSocket();
        }, delay);
      } else {
        this.cleanupAll();
        this.setState("error", "Mất kết nối WebSocket Voice Chat. Vui lòng thử kết nối lại.");
      }
    };

    ws.onerror = () => {
      /* onclose handles reconnect cleanly */
    };
  }

  private sendControl(obj: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(obj));
      } catch {
        /* ignore */
      }
    }
  }

  setMuted(next: boolean) {
    this.muted = next;
    if (next) this.selfSpeaking = false;
    this.captureNode?.port.postMessage({ type: "config", muted: next });
    if (this.selfSlot) {
      const selfPeer = this.peers.get(this.selfSlot);
      if (selfPeer) {
        selfPeer.muted = next;
        if (next) selfPeer.speaking = false;
        this.emitPeers();
      }
    }
    this.sendControl({ type: "state", muted: next, deafened: this.deafened, speaking: this.selfSpeaking });
  }

  setDeafened(next: boolean) {
    this.deafened = next;
    this.playbackNode?.port.postMessage({ type: "config", deafened: next });
    if (this.selfSlot) {
      const selfPeer = this.peers.get(this.selfSlot);
      if (selfPeer) {
        selfPeer.deafened = next;
        this.emitPeers();
      }
    }
    this.sendControl({ type: "state", muted: this.muted, deafened: next, speaking: this.selfSpeaking });
  }

  setEchoMode(next: boolean) {
    this.echoMode = next;
    this.captureNode?.port.postMessage({ type: "config", echoMode: next });
    this.sendControl({ type: "echo_mode", enabled: next });
  }

  setVadEnabled(next: boolean) {
    this.vadEnabled = next;
    this.captureNode?.port.postMessage({ type: "config", vadEnabled: next });
  }

  setLatencyMode(mode: VoiceLatencyMode) {
    this.latencyMode = mode;
    this.targetBufferMs = mode === "ultra" ? 3.5 : 13.3;
    this.playbackNode?.port.postMessage({ type: "config", latencyMode: mode });
  }

  setPeerVolume(slot: number, volume: number) {
    const clamped = Math.max(0, Math.min(2, volume));
    this.peerVolumes.set(slot, clamped);
    this.playbackNode?.port.postMessage({ type: "peer_volume", slot, gain: clamped });
    this.emitPeers();
  }

  disconnect() {
    this.intentionalClose = true;
    this.cleanupAll();
    this.setState("idle");
  }

  private cleanupAll() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close(1000, "user_leave");
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    try {
      this.sourceNode?.disconnect();
      this.captureNode?.disconnect();
      this.playbackNode?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      /* ignore */
    }
    this.sourceNode = null;
    this.captureNode = null;
    this.playbackNode = null;
    this.silentSink = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      }
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.peers.clear();
    this.selfSlot = 0;
    this.selfSpeaking = false;
    this.micLevel = 0;
    this.emitPeers();
  }
}

