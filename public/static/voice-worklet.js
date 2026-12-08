// JellyVale Ultra-Low-Latency AudioWorklet DSP & Adaptive Micro-Jitter Engine
// Runs completely inside AudioWorkletGlobalScope (dedicated real-time audio thread).

const VOICE_RATE = 24000;
const FRAME_SAMPLES = 128; // 5.333 ms per frame at 24 kHz
const PKT_HEADER_BYTES = 12;
const ADPCM_HEADER_BYTES = 4;
const ADPCM_DATA_BYTES = FRAME_SAMPLES >> 1; // 64 bytes
const PACKET_TOTAL_BYTES = PKT_HEADER_BYTES + ADPCM_HEADER_BYTES + ADPCM_DATA_BYTES; // 80 bytes

const IMA_INDEX_TABLE = new Int8Array([
  -1, -1, -1, -1, 2, 4, 6, 8,
  -1, -1, -1, -1, 2, 4, 6, 8,
]);

const IMA_STEP_TABLE = new Int16Array([
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487,
  12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
]);

function clampInt16(v) {
  return v > 32767 ? 32767 : v < -32768 ? -32768 : v | 0;
}

function clampStepIdx(i) {
  return i < 0 ? 0 : i > 88 ? 88 : i | 0;
}

function encodeImaNibble(sampleInt16, state) {
  let step = IMA_STEP_TABLE[state.stepIndex];
  let diff = sampleInt16 - state.predictor;
  let nibble = 0;

  if (diff < 0) {
    nibble = 8;
    diff = -diff;
  }

  let delta = step >> 3;
  if (diff >= step) {
    nibble |= 4;
    diff -= step;
    delta += step;
  }
  step >>= 1;
  if (diff >= step) {
    nibble |= 2;
    diff -= step;
    delta += step;
  }
  step >>= 1;
  if (diff >= step) {
    nibble |= 1;
    delta += step;
  }

  state.predictor = clampInt16(
    (nibble & 8) !== 0 ? state.predictor - delta : state.predictor + delta,
  );
  state.stepIndex = clampStepIdx(state.stepIndex + IMA_INDEX_TABLE[nibble]);
  return nibble & 0x0f;
}

function decodeImaNibble(nibble, state) {
  let step = IMA_STEP_TABLE[state.stepIndex];
  let delta = step >> 3;
  if ((nibble & 4) !== 0) delta += step;
  if ((nibble & 2) !== 0) delta += step >> 1;
  if ((nibble & 1) !== 0) delta += step >> 2;

  state.predictor = clampInt16(
    (nibble & 8) !== 0 ? state.predictor - delta : state.predictor + delta,
  );
  state.stepIndex = clampStepIdx(state.stepIndex + IMA_INDEX_TABLE[nibble & 0x0f]);
  return state.predictor;
}

class VoiceCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.muted = false;
    this.vadEnabled = true;
    this.echoMode = false;
    this.vadThreshold = 0.0085;
    this.hangoverFrames = 34; // ~180 ms @ 5.33 ms/frame

    // 85 Hz 1st-order High-Pass IIR filter state (at 24 kHz)
    this.hpAlpha = 0.978;
    this.hpPrevX = 0;
    this.hpPrevY = 0;

    // Adaptive noise floor & VAD gate state
    this.noiseFloor = 0.003;
    this.hangoverLeft = 0;
    this.gateGain = 0;
    this.gateOpen = false;
    this.lastMeterPostMs = 0;

    // Resampling accumulator into 24 kHz frame buffer
    this.frameBuf = new Float32Array(FRAME_SAMPLES);
    this.frameWrite = 0;
    this.resamplePhase = 0;
    this.prevRaw = 0;

    // Continuous ADPCM encoder state across speech frames
    this.adpcm = { predictor: 0, stepIndex: 0 };

    this.port.onmessage = (evt) => {
      const msg = evt.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "config") {
        if (typeof msg.muted === "boolean") this.muted = msg.muted;
        if (typeof msg.vadEnabled === "boolean") this.vadEnabled = msg.vadEnabled;
        if (typeof msg.echoMode === "boolean") this.echoMode = msg.echoMode;
        if (typeof msg.vadThreshold === "number") {
          this.vadThreshold = Math.max(0.001, Math.min(0.15, msg.vadThreshold));
        }
      }
    };
  }

  pushSample24k(rawSample) {
    // 1. 85 Hz DC/rumble removal high-pass filter
    const hpY = this.hpAlpha * (this.hpPrevY + rawSample - this.hpPrevX);
    this.hpPrevX = rawSample;
    this.hpPrevY = hpY;

    // 2. Soft peak limiter above 0.88 so shouting stays clean
    const absY = Math.abs(hpY);
    const limited = absY > 0.88 ? Math.sign(hpY) * (0.88 + (absY - 0.88) / (1 + (absY - 0.88) * 6)) : hpY;

    this.frameBuf[this.frameWrite++] = limited;
    if (this.frameWrite >= FRAME_SAMPLES) {
      this.flushFrame();
      this.frameWrite = 0;
    }
  }

  flushFrame() {
    if (this.muted) {
      this.hangoverLeft = 0;
      this.gateOpen = false;
      this.gateGain = 0;
      const nowMs = currentTime * 1000;
      if (nowMs - this.lastMeterPostMs >= 90) {
        this.lastMeterPostMs = nowMs;
        this.port.postMessage({ type: "vad", rms: 0, speaking: false });
      }
      return;
    }

    let sumSq = 0;
    for (let i = 0; i < FRAME_SAMPLES; i += 1) {
      const s = this.frameBuf[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / FRAME_SAMPLES);

    // Adaptive noise floor tracking
    if (rms < this.noiseFloor) {
      this.noiseFloor = this.noiseFloor * 0.94 + rms * 0.06;
    } else if (!this.gateOpen) {
      this.noiseFloor = this.noiseFloor * 0.996 + rms * 0.004;
    }
    const dynamicThresh = Math.max(this.vadThreshold, this.noiseFloor * 2.5);

    let active = true;
    if (this.vadEnabled) {
      if (rms >= dynamicThresh) {
        this.hangoverLeft = this.hangoverFrames;
        active = true;
      } else if (this.hangoverLeft > 0) {
        this.hangoverLeft -= 1;
        active = true;
      } else {
        active = false;
      }
    }

    if (!active) {
      const wasOpen = this.gateOpen;
      this.gateOpen = false;
      this.gateGain = 0;
      const nowMs = currentTime * 1000;
      if (wasOpen || nowMs - this.lastMeterPostMs >= 90) {
        this.lastMeterPostMs = nowMs;
        this.port.postMessage({ type: "vad", rms, speaking: false });
      }
      return;
    }

    this.gateOpen = true;
    const nowMs = currentTime * 1000;
    this.lastMeterPostMs = nowMs;

    // Encode packet: 12B header + 4B ADPCM seed + 64B packed nibbles = 80B
    const ab = new ArrayBuffer(PACKET_TOTAL_BYTES);
    const view = new DataView(ab);
    const bytes = new Uint8Array(ab);

    const flags = 0x01 | 0x10 | (this.echoMode ? 0x80 : 0);
    view.setUint8(0, flags);
    view.setUint8(1, 1); // codec = 1 (IMA-ADPCM 4-bit @ 24 kHz)
    view.setUint16(2, 0, true); // server stamps real slot
    view.setUint16(4, 0, true); // main thread stamps seq
    view.setUint32(6, 0, true); // main thread stamps timestamp
    view.setUint16(10, FRAME_SAMPLES, true);

    // Record exact encoder seed before frame so decoder is self-synchronized on loss
    view.setInt16(12, this.adpcm.predictor, true);
    view.setUint8(14, this.adpcm.stepIndex);
    view.setUint8(15, 0);

    // 2ms smooth gate fade-in (first 48 samples) to eliminate clicks on speech onset
    for (let i = 0; i < FRAME_SAMPLES; i += 2) {
      this.gateGain += (1 - this.gateGain) * 0.08;
      const s0 = clampInt16(Math.round(this.frameBuf[i] * this.gateGain * 32767));
      const n0 = encodeImaNibble(s0, this.adpcm);

      this.gateGain += (1 - this.gateGain) * 0.08;
      const s1 = clampInt16(Math.round(this.frameBuf[i + 1] * this.gateGain * 32767));
      const n1 = encodeImaNibble(s1, this.adpcm);

      bytes[16 + (i >> 1)] = (n0 & 0x0f) | ((n1 & 0x0f) << 4);
    }

    this.port.postMessage({ type: "frame", buffer: ab, rms, speaking: true }, [ab]);
  }

  process(inputs) {
    const ch = inputs?.[0]?.[0];
    if (!ch || ch.length === 0) return true;

    const hwRate = sampleRate || 48000;
    const len = ch.length;

    if (hwRate === VOICE_RATE) {
      for (let i = 0; i < len; i += 1) {
        this.pushSample24k(ch[i]);
      }
    } else if (hwRate === VOICE_RATE * 2) {
      // Fast 48 kHz -> 24 kHz 2-tap anti-alias box decimation (0.01 ms CPU)
      for (let i = 0; i + 1 < len; i += 2) {
        this.pushSample24k((ch[i] + ch[i + 1]) * 0.5);
      }
    } else {
      // Generic phase-accumulator linear resampler for 44.1 kHz / 96 kHz / etc.
      const step = hwRate / VOICE_RATE;
      let phase = this.resamplePhase;
      for (; phase < len; phase += step) {
        const idx0 = Math.floor(phase);
        const frac = phase - idx0;
        const s0 = idx0 < 0 ? this.prevRaw : ch[idx0];
        const s1 = idx0 + 1 < len ? ch[idx0 + 1] : ch[len - 1];
        this.pushSample24k(s0 + (s1 - s0) * frac);
      }
      this.resamplePhase = phase - len;
      this.prevRaw = ch[len - 1];
    }

    return true;
  }
}

const RING_CAP = 4096; // power of 2 (~170 ms @ 24 kHz)
const RING_MASK = RING_CAP - 1;

class VoicePlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.deafened = false;
    this.latencyMode = "ultra"; // "ultra" (<10ms pipeline) | "stable" (jitter-resistant WAN)
    this.peers = new Map();
    this.decodeScratch = new Float32Array(512);
    this.decState = { predictor: 0, stepIndex: 0 };
    this.lastTelemetryMs = 0;

    this.port.onmessage = (evt) => {
      const msg = evt.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "packet" && msg.buffer) {
        this.ingestPacket(msg.buffer);
      } else if (msg.type === "config") {
        if (typeof msg.deafened === "boolean") this.deafened = msg.deafened;
        if (msg.latencyMode === "stable" || msg.latencyMode === "ultra") {
          this.latencyMode = msg.latencyMode;
        }
      } else if (msg.type === "peer_volume") {
        const slot = Number(msg.slot);
        const peer = this.peers.get(slot);
        if (peer) {
          peer.gain = Math.max(0, Math.min(2, Number(msg.gain) || 0));
        }
      } else if (msg.type === "peer_remove") {
        this.peers.delete(Number(msg.slot));
      } else if (msg.type === "reset") {
        this.peers.clear();
      }
    };
  }

  getOrCreatePeer(slot) {
    let peer = this.peers.get(slot);
    if (!peer) {
      peer = {
        slot,
        ring: new Float32Array(RING_CAP),
        writeIdx: 0,
        readIdx: 0,
        available: 0,
        readFrac: 0,
        currSample: 0,
        nextSample: 0,
        hasSamplePair: false,
        lastSample: 0,
        gain: 1.0,
        primed: false,
        jitterEwmaMs: 0.8,
        targetSamples: this.latencyMode === "ultra" ? 84 : 320,
        lastArrivalMs: 0,
        lastSeq: -1,
        receivedPackets: 0,
        lostPackets: 0,
      };
      this.peers.set(slot, peer);
    }
    return peer;
  }

  ingestPacket(arrayBuffer) {
    if (this.deafened || !arrayBuffer || arrayBuffer.byteLength < PKT_HEADER_BYTES) return;
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);

    const codec = view.getUint8(1);
    const slot = view.getUint16(2, true);
    const seq = view.getUint16(4, true);
    const sampleCount = Math.min(512, view.getUint16(10, true));
    if (!sampleCount) return;

    const peer = this.getOrCreatePeer(slot);
    const nowMs = currentTime * 1000;

    // Packet loss & inter-arrival jitter EWMA telemetry
    peer.receivedPackets += 1;
    if (peer.lastSeq >= 0) {
      const seqDiff = (seq - peer.lastSeq) & 0xffff;
      if (seqDiff > 1 && seqDiff < 64) {
        peer.lostPackets += seqDiff - 1;
      }
    }
    peer.lastSeq = seq;

    if (peer.lastArrivalMs > 0) {
      const interArrival = nowMs - peer.lastArrivalMs;
      // Ignore long DTX pauses (> 45 ms) when estimating active speech jitter
      if (interArrival < 45) {
        const expectedMs = (sampleCount / VOICE_RATE) * 1000;
        const delta = Math.abs(interArrival - expectedMs);
        peer.jitterEwmaMs = peer.jitterEwmaMs * 0.88 + delta * 0.12;
      } else {
        // Fresh talkspurt onset: reset prime cleanly for tight onset latency
        peer.primed = peer.available >= 72;
      }
    }
    peer.lastArrivalMs = nowMs;

    // Adaptive target ring fill:
    // Ultra mode: 72 samples (3.0 ms) .. 360 samples (15 ms), adapting smoothly to network jitter.
    // Stable mode: 256 samples (10.7 ms) .. 960 samples (40 ms).
    const minTarget = this.latencyMode === "ultra" ? 84 : 256;
    const maxTarget = this.latencyMode === "ultra" ? 360 : 960;
    const jitterSamples = Math.round(((peer.jitterEwmaMs * 1.35) / 1000) * VOICE_RATE);
    peer.targetSamples = Math.max(minTarget, Math.min(maxTarget, minTarget + jitterSamples));

    // Decode audio frame
    if (codec === 1 && arrayBuffer.byteLength >= 16 + (sampleCount >> 1)) {
      this.decState.predictor = view.getInt16(12, true);
      this.decState.stepIndex = clampStepIdx(view.getUint8(14));
      for (let i = 0; i < sampleCount; i += 2) {
        const packed = bytes[16 + (i >> 1)];
        const s0 = decodeImaNibble(packed & 0x0f, this.decState);
        this.decodeScratch[i] = s0 / 32768;
        if (i + 1 < sampleCount) {
          const s1 = decodeImaNibble((packed >> 4) & 0x0f, this.decState);
          this.decodeScratch[i + 1] = s1 / 32768;
        }
      }
    } else if (codec === 2 && arrayBuffer.byteLength >= 12 + sampleCount * 2) {
      for (let i = 0; i < sampleCount; i += 1) {
        this.decodeScratch[i] = view.getInt16(12 + i * 2, true) / 32768;
      }
    } else {
      return;
    }

    // Overflow / stale backlog trim: strictly cap queue to bound latency
    const maxAllowed = peer.targetSamples + 384;
    if (peer.available + sampleCount > RING_CAP - 1) {
      const drop = peer.available + sampleCount - (RING_CAP - 1);
      peer.readIdx = (peer.readIdx + drop) & RING_MASK;
      peer.available -= drop;
    } else if (peer.available > maxAllowed) {
      const trim = peer.available - peer.targetSamples;
      peer.readIdx = (peer.readIdx + trim) & RING_MASK;
      peer.available -= trim;
    }

    // Copy decoded samples into peer ring buffer
    const ring = peer.ring;
    let w = peer.writeIdx;
    for (let i = 0; i < sampleCount; i += 1) {
      ring[w] = this.decodeScratch[i];
      w = (w + 1) & RING_MASK;
    }
    peer.writeIdx = w;
    peer.available += sampleCount;

    if (!peer.primed && peer.available >= peer.targetSamples) {
      peer.primed = true;
    }
  }

  popPeerSample24k(peer) {
    if (peer.available > 0) {
      const s = peer.ring[peer.readIdx];
      peer.readIdx = (peer.readIdx + 1) & RING_MASK;
      peer.available -= 1;
      peer.lastSample = s;
      return s;
    }
    // Packet Loss Concealment (PLC): smooth exponential fade to 0 instead of click
    peer.primed = false;
    peer.lastSample *= 0.86;
    return peer.lastSample;
  }

  process(_, outputs) {
    const outCh = outputs?.[0]?.[0];
    if (!outCh) return true;
    const outLen = outCh.length;
    outCh.fill(0);

    if (!this.deafened && this.peers.size > 0) {
      const hwRate = sampleRate || 48000;
      const baseRatio = VOICE_RATE / hwRate;

      for (const peer of this.peers.values()) {
        if (!peer.primed && peer.available === 0 && Math.abs(peer.lastSample) < 0.0005) {
          continue;
        }
        if (!peer.primed && peer.available < peer.targetSamples) {
          continue;
        }
        peer.primed = true;

        // Smooth clock-drift compensation (+/- 1.5% pitch-transparent rate adjustment)
        let ratio = baseRatio;
        if (peer.available > peer.targetSamples + 192) {
          ratio = baseRatio * 1.015;
        } else if (peer.available < Math.floor(peer.targetSamples * 0.45) && peer.available > 24) {
          ratio = baseRatio * 0.985;
        }

        if (!peer.hasSamplePair && peer.available > 0) {
          peer.currSample = this.popPeerSample24k(peer);
          peer.nextSample = peer.available > 0 ? this.popPeerSample24k(peer) : peer.currSample * 0.88;
          peer.hasSamplePair = true;
          peer.readFrac = 0;
        }

        const gain = peer.gain;
        for (let i = 0; i < outLen; i += 1) {
          while (peer.readFrac >= 1) {
            peer.readFrac -= 1;
            peer.currSample = peer.nextSample;
            peer.nextSample = this.popPeerSample24k(peer);
          }
          const sample = peer.currSample + (peer.nextSample - peer.currSample) * peer.readFrac;
          outCh[i] += sample * gain;
          peer.readFrac += ratio;
        }

        if (peer.available === 0 && Math.abs(peer.lastSample) < 0.0005) {
          peer.hasSamplePair = false;
        }
      }

      // Master soft limiter
      for (let i = 0; i < outLen; i += 1) {
        const x = outCh[i];
        const ax = Math.abs(x);
        if (ax > 0.85) {
          outCh[i] = Math.sign(x) * (0.85 + (ax - 0.85) / (1 + (ax - 0.85) * 6));
        }
      }
    }

    // Mirror mono mix to right channel if stereo output
    const outRight = outputs?.[0]?.[1];
    if (outRight) {
      outRight.set(outCh);
    }

    const nowMs = currentTime * 1000;
    if (nowMs - this.lastTelemetryMs >= 500) {
      this.lastTelemetryMs = nowMs;
      let maxJitter = 0;
      let avgBufMs = 0;
      let avgTargetMs = 0;
      let activeCount = 0;
      let totalLost = 0;
      let totalRx = 0;

      for (const peer of this.peers.values()) {
        totalLost += peer.lostPackets;
        totalRx += peer.receivedPackets;
        if (peer.receivedPackets > 0) {
          maxJitter = Math.max(maxJitter, peer.jitterEwmaMs);
          avgBufMs += (peer.available / VOICE_RATE) * 1000;
          avgTargetMs += (peer.targetSamples / VOICE_RATE) * 1000;
          activeCount += 1;
        }
      }

      this.port.postMessage({
        type: "telemetry",
        jitterMs: activeCount > 0 ? maxJitter : 0,
        bufferMs: activeCount > 0 ? avgBufMs / activeCount : 0,
        targetBufferMs:
          activeCount > 0
            ? avgTargetMs / activeCount
            : this.latencyMode === "ultra"
              ? 3.5
              : 13.3,
        lostPackets: totalLost,
        receivedPackets: totalRx,
      });
    }

    return true;
  }
}

registerProcessor("jv-voice-capture", VoiceCaptureProcessor);
registerProcessor("jv-voice-playback", VoicePlaybackProcessor);
