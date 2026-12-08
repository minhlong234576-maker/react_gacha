import crypto from "node:crypto";

const WS_MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const VOICE_WS_PATH = "/api/chat/voice/ws";
const MAX_FRAME_BYTES = 65536;
const MAX_PEER_BACKLOG_BYTES = 8192;
const VOICE_SAMPLE_RATE = 24000;
const VOICE_FRAME_SAMPLES = 128; // 5.333 ms @ 24 kHz
const HEARTBEAT_INTERVAL_MS = 15000;
const HEARTBEAT_TIMEOUT_MS = 35000;

/**
 * Encode an unmasked RFC 6455 server frame (text, binary, ping, pong, close).
 * Pre-allocates a single contiguous Buffer so hot-path relay has zero extra copies per peer.
 */
export function encodeWsFrame(opcode, payload = Buffer.alloc(0)) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const len = data.length;
  let headerLen = 2;
  if (len >= 126 && len <= 65535) headerLen = 4;
  else if (len > 65535) headerLen = 10;

  const out = Buffer.allocUnsafe(headerLen + len);
  out[0] = 0x80 | (opcode & 0x0f);
  if (len < 126) {
    out[1] = len;
  } else if (len <= 65535) {
    out[1] = 126;
    out.writeUInt16BE(len, 2);
  } else {
    out[1] = 127;
    out.writeBigUInt64BE(BigInt(len), 2);
  }
  if (len > 0) {
    data.copy(out, headerLen);
  }
  return out;
}

/**
 * Stateful incremental RFC 6455 frame parser supporting arbitrary TCP chunk splits,
 * coalesced packets, masked client payloads, control frames inside fragments, and continuation.
 */
export function createWsFrameParser({ onFrame, onProtocolError }) {
  let rxBuf = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];
  let fragBytes = 0;
  let closed = false;

  const fail = (code, reason) => {
    if (closed) return;
    closed = true;
    rxBuf = Buffer.alloc(0);
    fragChunks = [];
    onProtocolError?.(code, reason);
  };

  return {
    push(chunk) {
      if (closed || !chunk?.length) return;
      rxBuf = rxBuf.length === 0 ? Buffer.from(chunk) : Buffer.concat([rxBuf, chunk]);

      while (!closed && rxBuf.length >= 2) {
        const b0 = rxBuf[0];
        const b1 = rxBuf[1];
        const fin = (b0 & 0x80) !== 0;
        const rsv = b0 & 0x70;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (rsv !== 0) {
          fail(1002, "Unsupported RSV bits");
          return;
        }

        if (payloadLen === 126) {
          if (rxBuf.length < offset + 2) return;
          payloadLen = rxBuf.readUInt16BE(offset);
          offset += 2;
        } else if (payloadLen === 127) {
          if (rxBuf.length < offset + 8) return;
          const bigLen = rxBuf.readBigUInt64BE(offset);
          if (bigLen > BigInt(MAX_FRAME_BYTES)) {
            fail(1009, "Frame too large");
            return;
          }
          payloadLen = Number(bigLen);
          offset += 8;
        }

        if (payloadLen > MAX_FRAME_BYTES) {
          fail(1009, "Frame exceeds 64 KiB limit");
          return;
        }

        const maskBytes = masked ? 4 : 0;
        if (rxBuf.length < offset + maskBytes + payloadLen) {
          return;
        }

        let payload;
        if (masked) {
          const m0 = rxBuf[offset];
          const m1 = rxBuf[offset + 1];
          const m2 = rxBuf[offset + 2];
          const m3 = rxBuf[offset + 3];
          offset += 4;
          payload = Buffer.allocUnsafe(payloadLen);
          const maskArr = [m0, m1, m2, m3];
          for (let i = 0; i < payloadLen; i += 1) {
            payload[i] = rxBuf[offset + i] ^ maskArr[i & 3];
          }
        } else {
          payload = Buffer.from(rxBuf.subarray(offset, offset + payloadLen));
        }

        const frameEnd = offset + payloadLen;
        rxBuf = frameEnd === rxBuf.length ? Buffer.alloc(0) : rxBuf.subarray(frameEnd);

        // Control frames (0x08 Close, 0x09 Ping, 0x0A Pong) can appear between fragments.
        if (opcode >= 0x08) {
          if (!fin || payloadLen > 125) {
            fail(1002, "Invalid control frame");
            return;
          }
          onFrame(opcode, payload);
          continue;
        }

        if (opcode === 0x00) {
          if (!fragOpcode) {
            fail(1002, "Unexpected continuation frame");
            return;
          }
          fragBytes += payload.length;
          if (fragBytes > MAX_FRAME_BYTES) {
            fail(1009, "Fragmented message too large");
            return;
          }
          fragChunks.push(payload);
          if (fin) {
            const full = Buffer.concat(fragChunks, fragBytes);
            const completedOp = fragOpcode;
            fragOpcode = 0;
            fragChunks = [];
            fragBytes = 0;
            onFrame(completedOp, full);
          }
          continue;
        }

        if (opcode !== 0x01 && opcode !== 0x02) {
          fail(1003, "Unsupported opcode");
          return;
        }

        if (fragOpcode) {
          fail(1002, "Unfinished fragmented message");
          return;
        }

        if (fin) {
          onFrame(opcode, payload);
        } else {
          fragOpcode = opcode;
          fragChunks = [payload];
          fragBytes = payload.length;
        }
      }
    },
  };
}

function writeHttpUpgradeReject(socket, statusCode, statusText, message = "") {
  try {
    const body = message ? JSON.stringify({ error: { code: statusCode, message } }) : "";
    const headers = [
      `HTTP/1.1 ${statusCode} ${statusText}`,
      "Connection: close",
      ...(body
        ? [
            "Content-Type: application/json; charset=utf-8",
            `Content-Length: ${Buffer.byteLength(body)}`,
          ]
        : []),
      "",
      body,
    ].join("\r\n");
    socket.write(headers);
  } catch {
    /* ignore write errors */
  } finally {
    socket.destroy();
  }
}

function serializePeer(client) {
  return {
    slot: client.slot,
    username: client.brief.username,
    displayName: client.brief.displayName,
    avatarUrl: client.brief.avatarUrl,
    role: client.brief.role,
    muted: client.muted,
    deafened: client.deafened,
    speaking: client.speaking,
    echoMode: client.echoMode,
  };
}

/**
 * Attach an ultra-low-latency RFC 6455 binary WebSocket voice relay to a Node HTTP server.
 */
export function attachVoiceWebSocketServer(
  server,
  { getSessionUsername, assertChatRoomAccess, getPlayerBrief, onPresenceChange },
) {
  /** @type {Map<string, Map<number, any>>} */
  const voiceRooms = new Map();
  let nextSlotSeq = 1;

  const allocSlot = (roomMap) => {
    for (let i = 0; i < 65500; i += 1) {
      const candidate = ((nextSlotSeq - 1 + i) % 65500) + 1;
      if (!roomMap.has(candidate)) {
        nextSlotSeq = (candidate % 65500) + 1;
        return candidate;
      }
    }
    return 0;
  };

  const getParticipantsList = (roomId) => {
    const roomMap = voiceRooms.get(roomId);
    if (!roomMap || roomMap.size === 0) return [];
    return [...roomMap.values()].map(serializePeer);
  };

  const getPresenceForRooms = (roomIds) => {
    const out = {};
    for (const rid of roomIds) {
      const list = getParticipantsList(rid);
      if (list.length > 0) out[rid] = list;
    }
    return out;
  };

  const broadcastControl = (roomMap, obj, excludeSlot = 0) => {
    if (!roomMap || roomMap.size === 0) return;
    const frame = encodeWsFrame(0x01, Buffer.from(JSON.stringify(obj), "utf8"));
    for (const peer of roomMap.values()) {
      if (peer.slot === excludeSlot || peer.closed || !peer.socket.writable) continue;
      try {
        peer.socket.write(frame);
      } catch {
        /* ignore broken pipe */
      }
    }
  };

  const sendControl = (client, obj) => {
    if (client.closed || !client.socket.writable) return;
    try {
      client.socket.write(encodeWsFrame(0x01, Buffer.from(JSON.stringify(obj), "utf8")));
    } catch {
      /* ignore broken pipe */
    }
  };

  const cleanupClient = (client, reasonCode = 1000) => {
    if (client.closed) return;
    client.closed = true;
    const roomMap = voiceRooms.get(client.roomId);
    if (roomMap && roomMap.get(client.slot) === client) {
      roomMap.delete(client.slot);
      if (roomMap.size === 0) {
        voiceRooms.delete(client.roomId);
      } else {
        broadcastControl(roomMap, {
          type: "peer_leave",
          slot: client.slot,
          username: client.brief.username,
        });
      }
      onPresenceChange?.(client.roomId, client.roomMembers, getParticipantsList(client.roomId));
    }
    try {
      if (client.socket.writable && reasonCode) {
        const closePayload = Buffer.allocUnsafe(2);
        closePayload.writeUInt16BE(reasonCode, 0);
        client.socket.end(encodeWsFrame(0x08, closePayload));
      } else {
        client.socket.destroy();
      }
    } catch {
      client.socket.destroy();
    }
  };

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const pingFrame = encodeWsFrame(0x09, Buffer.from("jv"));
    for (const roomMap of voiceRooms.values()) {
      for (const client of roomMap.values()) {
        if (client.closed) continue;
        if (now - client.lastSeenAt > HEARTBEAT_TIMEOUT_MS) {
          cleanupClient(client, 1001);
          continue;
        }
        if (client.socket.writable) {
          try {
            client.socket.write(pingFrame);
          } catch {
            cleanupClient(client, 1006);
          }
        }
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  server.on("close", () => {
    clearInterval(heartbeatTimer);
    for (const roomMap of voiceRooms.values()) {
      for (const client of [...roomMap.values()]) {
        cleanupClient(client, 1001);
      }
    }
  });

  server.on("upgrade", (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url || "/", "http://127.0.0.1");
    } catch {
      writeHttpUpgradeReject(socket, 400, "Bad Request");
      return;
    }

    if (url.pathname !== VOICE_WS_PATH) {
      writeHttpUpgradeReject(socket, 404, "Not Found");
      return;
    }

    const upgradeHeader = String(req.headers.upgrade || "").toLowerCase();
    const wsKey = String(req.headers["sec-websocket-key"] || "").trim();
    if (upgradeHeader !== "websocket" || !wsKey) {
      writeHttpUpgradeReject(socket, 400, "Bad Request", "Missing WebSocket upgrade headers.");
      return;
    }

    const username = getSessionUsername(req);
    if (!username) {
      writeHttpUpgradeReject(socket, 401, "Unauthorized", "Bạn cần đăng nhập để vào Voice Chat.");
      return;
    }

    const roomId = String(url.searchParams.get("roomId") || "global").trim() || "global";
    let access;
    try {
      access = assertChatRoomAccess(roomId, username);
    } catch (err) {
      const status = Number(err?.status) || 403;
      const text = status === 404 ? "Not Found" : status === 401 ? "Unauthorized" : "Forbidden";
      writeHttpUpgradeReject(socket, status, text, err?.message || "Không có quyền truy cập phòng.");
      return;
    }

    const canonicalRoomId = access.room.id;
    const roomMembers = access.room.type === "public" ? null : access.members;
    const brief = getPlayerBrief(username);

    let roomMap = voiceRooms.get(canonicalRoomId);
    if (!roomMap) {
      roomMap = new Map();
      voiceRooms.set(canonicalRoomId, roomMap);
    }

    // Disconnect previous tab/session for the same user in the same voice room to prevent duplicate audio.
    for (const existing of [...roomMap.values()]) {
      if (existing.brief.username.toLowerCase() === brief.username.toLowerCase()) {
        sendControl(existing, {
          type: "replaced",
          message: "Tài khoản đã kết nối Voice Chat từ tab/thiết bị khác.",
        });
        cleanupClient(existing, 4000);
      }
    }
    if (!voiceRooms.has(canonicalRoomId)) {
      voiceRooms.set(canonicalRoomId, roomMap);
    }

    const slot = allocSlot(roomMap);
    if (!slot) {
      writeHttpUpgradeReject(socket, 503, "Service Unavailable", "Phòng Voice đã đầy.");
      return;
    }

    const acceptKey = crypto
      .createHash("sha1")
      .update(`${wsKey}${WS_MAGIC_GUID}`)
      .digest("base64");

    const responseHeaders = [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${acceptKey}`,
      "X-Accel-Buffering: no",
      "",
      "",
    ].join("\r\n");

    socket.setNoDelay(true);
    socket.setKeepAlive(true, 10000);
    socket.write(responseHeaders);

    const client = {
      slot,
      roomId: canonicalRoomId,
      roomMembers,
      socket,
      brief: {
        username: brief.username || username,
        displayName: brief.displayName || brief.username || username,
        avatarUrl: brief.avatarUrl || "",
        role: brief.role === "admin" ? "admin" : "user",
      },
      muted: false,
      deafened: false,
      speaking: false,
      echoMode: false,
      closed: false,
      lastSeenAt: Date.now(),
    };

    const existingPeers = [...roomMap.values()].map(serializePeer);
    roomMap.set(slot, client);

    sendControl(client, {
      type: "welcome",
      selfSlot: slot,
      selfUsername: client.brief.username,
      roomId: canonicalRoomId,
      sampleRate: VOICE_SAMPLE_RATE,
      frameSamples: VOICE_FRAME_SAMPLES,
      peers: existingPeers,
    });

    broadcastControl(
      roomMap,
      {
        type: "peer_join",
        peer: serializePeer(client),
      },
      slot,
    );

    onPresenceChange?.(canonicalRoomId, roomMembers, getParticipantsList(canonicalRoomId));

    const parser = createWsFrameParser({
      onProtocolError(code) {
        cleanupClient(client, code);
      },
      onFrame(opcode, payload) {
        client.lastSeenAt = Date.now();

        if (opcode === 0x08) {
          cleanupClient(client, 1000);
          return;
        }
        if (opcode === 0x09) {
          if (socket.writable) {
            try {
              socket.write(encodeWsFrame(0x0a, payload));
            } catch {
              /* ignore */
            }
          }
          return;
        }
        if (opcode === 0x0a) {
          return;
        }

        if (opcode === 0x01) {
          let msg;
          try {
            msg = JSON.parse(payload.toString("utf8"));
          } catch {
            return;
          }
          if (!msg || typeof msg !== "object") return;

          if (msg.type === "ping") {
            sendControl(client, { type: "pong", t: msg.t, serverTs: Date.now() });
            return;
          }
          if (msg.type === "echo_mode") {
            client.echoMode = Boolean(msg.enabled);
            sendControl(client, {
              type: "peer_state",
              slot: client.slot,
              muted: client.muted,
              deafened: client.deafened,
              speaking: client.speaking,
              echoMode: client.echoMode,
            });
            return;
          }
          if (msg.type === "state") {
            const nextMuted = typeof msg.muted === "boolean" ? msg.muted : client.muted;
            const nextDeafened = typeof msg.deafened === "boolean" ? msg.deafened : client.deafened;
            const nextSpeaking = typeof msg.speaking === "boolean" ? msg.speaking : client.speaking;
            const muteOrDeafenChanged =
              nextMuted !== client.muted || nextDeafened !== client.deafened;
            const changed = muteOrDeafenChanged || nextSpeaking !== client.speaking;
            client.muted = nextMuted;
            client.deafened = nextDeafened;
            client.speaking = nextSpeaking;
            if (changed) {
              broadcastControl(
                roomMap,
                {
                  type: "peer_state",
                  slot: client.slot,
                  muted: client.muted,
                  deafened: client.deafened,
                  speaking: client.speaking,
                },
                client.slot,
              );
              if (muteOrDeafenChanged) {
                onPresenceChange?.(canonicalRoomId, roomMembers, getParticipantsList(canonicalRoomId));
              }
            }
          }
          return;
        }

        if (opcode === 0x02) {
          // Binary audio packet hot-path:
          // [0] versionFlags (bit 7 = echo loopback test)
          // [1] codec (1 = IMA-ADPCM, 2 = Int16 PCM)
          // [2..3] senderSlot (uint16LE, overwritten unconditionally by server)
          // [4..5] seq (uint16LE)
          // [6..9] clientTsMs (uint32LE)
          // [10..11] sampleCount (uint16LE)
          if (payload.length < 12) return;
          if (client.muted) return;

          // Unconditionally stamp real server-assigned slot to prevent sender spoofing.
          payload.writeUInt16LE(client.slot, 2);

          const isLoopback = (payload[0] & 0x80) !== 0 || client.echoMode;
          const wsFrame = encodeWsFrame(0x02, payload);

          if (isLoopback) {
            if (!client.deafened && socket.writable && socket.writableLength <= MAX_PEER_BACKLOG_BYTES) {
              try {
                socket.write(wsFrame);
              } catch {
                /* ignore */
              }
            }
            return;
          }

          for (const peer of roomMap.values()) {
            if (
              peer === client ||
              peer.closed ||
              peer.deafened ||
              !peer.socket.writable ||
              peer.socket.writableLength > MAX_PEER_BACKLOG_BYTES
            ) {
              continue;
            }
            try {
              peer.socket.write(wsFrame);
            } catch {
              /* ignore */
            }
          }
        }
      },
    });

    if (head && head.length > 0) {
      parser.push(head);
    }

    socket.on("data", (chunk) => parser.push(chunk));
    socket.on("end", () => cleanupClient(client, 1000));
    socket.on("close", () => cleanupClient(client, 1000));
    socket.on("error", () => cleanupClient(client, 1006));
  });

  return {
    getPresenceForRooms,
    getParticipantsList,
  };
}
