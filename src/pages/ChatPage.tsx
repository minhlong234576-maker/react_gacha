import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { VoiceChatBar } from "../components/VoiceChatBar";
import { useApp } from "../context/AppContext";
import type { VoicePeer } from "../utils/voiceClient";

interface ChatMember {
  username: string;
  displayName: string;
  avatarUrl: string;
  role: "admin" | "user";
}

interface ChatRoom {
  id: string;
  type: "public" | "dm" | "private";
  name: string;
  inviteCode: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  memberCount: number;
  members: ChatMember[];
  peer: ChatMember | null;
  lastMessage: {
    id: number;
    sender: string;
    preview: string;
    mediaType: string;
    createdAt: number;
  } | null;
  encryption: string;
}

interface ChatMessage {
  id: number;
  roomId: string;
  sender: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  senderRole: "admin" | "user";
  text: string;
  mediaType: "" | "image" | "video";
  mediaUrl: string;
  mimeType: string;
  mediaSize: number;
  encrypted: boolean;
  encAlg: string;
  createdAt: number;
  status?: "sending" | "sent" | "failed";
  clientTempId?: string;
}

interface ChatEmote {
  id: string;
  code: string;
  label: string;
  imageUrl: string;
  mimeType: string;
  createdBy: string;
  createdAt: number;
}

const QUICK_EMOJIS = [
  "😂",
  "🔥",
  "❤️",
  "🎉",
  "😭",
  "😎",
  "👍",
  "✨",
  "💎",
  "👑",
  "🌸",
  "⚡",
  "💀",
  "🤝",
  "🥳",
  "🫶",
];

const EMOTE_TOKEN_RE = /(:[a-zA-Z0-9_]{2,24}:)/g;

function mcHead(username: string, size = 64) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(username || "Steve")}/${size}`;
}

const VI_TIME_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

function formatTimeVi(ts: number) {
  if (!ts) return "";
  try {
    return VI_TIME_FORMATTER.format(new Date(ts));
  } catch {
    return "";
  }
}

function nextClientTempId() {
  return `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function reconcileIncomingMessage(prev: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (prev.some((x) => x.id === incoming.id)) return prev;
  if (incoming.clientTempId) {
    const idx = prev.findIndex((x) => x.clientTempId === incoming.clientTempId);
    if (idx !== -1) {
      const next = prev.slice();
      next[idx] = { ...incoming, status: "sent" };
      return next;
    }
  }
  return [...prev, { ...incoming, status: "sent" }];
}

function applyMessageToRooms(prevRooms: ChatRoom[], msg: ChatMessage): ChatRoom[] {
  const previewRaw =
    msg.text ||
    (msg.mediaType === "video"
      ? "🎬 Đã gửi một video"
      : msg.mediaType === "image"
        ? "🖼️ Đã gửi một hình ảnh"
        : "");
  const preview = previewRaw.slice(0, 90);
  return prevRooms.map((r) =>
    r.id === msg.roomId
      ? {
          ...r,
          updatedAt: msg.createdAt,
          lastMessage: {
            id: msg.id,
            sender: msg.sender,
            preview,
            mediaType: msg.mediaType,
            createdAt: msg.createdAt,
          },
        }
      : r,
  );
}

function renderMessageTextWithEmotes(
  msg: ChatMessage,
  emoteByCode: Map<string, ChatEmote>,
): React.ReactNode {
  if (!msg.text) return null;
  const parts = msg.text.split(EMOTE_TOKEN_RE);

  const matchedOnly: ChatEmote[] = [];
  let hasOtherText = false;
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith(":") && part.endsWith(":") && part.length >= 4) {
      const em = emoteByCode.get(part.slice(1, -1).toLowerCase());
      if (em) {
        matchedOnly.push(em);
        continue;
      }
    }
    if (part.trim().length > 0) {
      hasOtherText = true;
      break;
    }
  }

  if (!hasOtherText && !msg.mediaUrl && matchedOnly.length >= 1 && matchedOnly.length <= 5) {
    return (
      <div className="chat-emote-jumbo-row">
        {matchedOnly.map((em, idx) => (
          <img
            key={`${em.id}_${idx}`}
            className="chat-emote-jumbo"
            src={em.imageUrl}
            alt={`:${em.code}:`}
            title={`:${em.code}: — ${em.label}`}
            loading="lazy"
            decoding="async"
          />
        ))}
      </div>
    );
  }

  return (
    <p className="chat-msg-text">
      {parts.map((part, idx) => {
        if (part.startsWith(":") && part.endsWith(":") && part.length >= 4) {
          const em = emoteByCode.get(part.slice(1, -1).toLowerCase());
          if (em) {
            return (
              <img
                key={`${em.id}_${idx}`}
                className="chat-emote-inline"
                src={em.imageUrl}
                alt={`:${em.code}:`}
                title={`:${em.code}: — ${em.label}`}
                loading="lazy"
                decoding="async"
              />
            );
          }
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </p>
  );
}

interface ChatMessageBubbleProps {
  msg: ChatMessage;
  isMine: boolean;
  canDelete: boolean;
  emoteByCode: Map<string, ChatEmote>;
  onOpenLightbox: (url: string) => void;
  onDelete: (msgId: number) => void;
}

const ChatMessageBubble = React.memo(function ChatMessageBubble({
  msg,
  isMine,
  canDelete,
  emoteByCode,
  onOpenLightbox,
  onDelete,
}: ChatMessageBubbleProps) {
  const avatarSrc = msg.senderAvatarUrl || mcHead(msg.sender, 64);
  const statusClass =
    msg.status === "sending" ? "is-sending" : msg.status === "failed" ? "is-failed" : "";

  return (
    <article className={`chat-msg ${isMine ? "is-mine" : ""} ${statusClass}`}>
      <Link
        to={`/profile/${encodeURIComponent(msg.sender)}`}
        className="chat-msg-avatar"
        title={`Xem hồ sơ @${msg.sender}`}
      >
        <img
          src={avatarSrc}
          alt={msg.senderDisplayName || msg.sender}
          loading="lazy"
          decoding="async"
        />
      </Link>

      <div className="chat-msg-col">
        <div className="chat-msg-head">
          <Link to={`/profile/${encodeURIComponent(msg.sender)}`} className="chat-msg-author">
            {msg.senderDisplayName || msg.sender}
          </Link>
          {msg.senderRole === "admin" && (
            <span
              style={{
                padding: "1px 5px",
                borderRadius: 5,
                background: "#ef4444",
                color: "#fff",
                fontSize: "0.64rem",
                fontWeight: 800,
              }}
            >
              ADMIN
            </span>
          )}
          <span>{formatTimeVi(msg.createdAt)}</span>
          <span title={`Đã lưu mã hóa ${msg.encAlg}`}>🔒</span>
          {msg.status === "sending" && <span className="chat-msg-status">Đang gửi…</span>}
          {msg.status === "failed" && <span className="chat-msg-status is-error">Gửi lỗi</span>}
        </div>

        <div className="chat-msg-bubble">
          {msg.mediaUrl && msg.mediaType === "image" && (
            <div className="chat-msg-media">
              <img
                src={msg.mediaUrl}
                alt={msg.text || "Ảnh đính kèm"}
                loading="lazy"
                decoding="async"
                onClick={() => onOpenLightbox(msg.mediaUrl)}
              />
            </div>
          )}
          {msg.mediaUrl && msg.mediaType === "video" && (
            <div className="chat-msg-media">
              <video src={msg.mediaUrl} controls playsInline preload="metadata" />
            </div>
          )}
          {renderMessageTextWithEmotes(msg, emoteByCode)}
        </div>

        {canDelete && msg.id > 0 && (
          <div className="chat-msg-actions">
            <button type="button" className="chat-msg-del" onClick={() => onDelete(msg.id)}>
              🗑 Xóa
            </button>
          </div>
        )}
      </div>
    </article>
  );
});

export function ChatPage() {
  const { user } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>("global");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sseOnline, setSseOnline] = useState(false);
  const [mobileRoomsOpen, setMobileRoomsOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Composer state
  const [text, setText] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState("");
  const [pendingMediaType, setPendingMediaType] = useState<"" | "image" | "video">("");
  const [dragOver, setDragOver] = useState(false);
  const [sending, setSending] = useState(false);

  // Modal state
  const [modalMode, setModalMode] = useState<
    "" | "dm" | "create_private" | "join_code" | "invite" | "create_emote"
  >("");
  const [directoryUsers, setDirectoryUsers] = useState<ChatMember[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [customTarget, setCustomTarget] = useState("");
  const [privateRoomName, setPrivateRoomName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [inviteTarget, setInviteTarget] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState("");

  // Emotes state
  const [emotes, setEmotes] = useState<ChatEmote[]>([]);
  const [voicePresenceByRoom, setVoicePresenceByRoom] = useState<Record<string, VoicePeer[]>>({});
  const [emotePickerOpen, setEmotePickerOpen] = useState(false);
  const [emoteSearch, setEmoteSearch] = useState("");
  const [emoteFile, setEmoteFile] = useState<File | null>(null);
  const [emotePreviewUrl, setEmotePreviewUrl] = useState("");
  const [emoteCodeInput, setEmoteCodeInput] = useState("");
  const [emoteLabelInput, setEmoteLabelInput] = useState("");

  const activeRoomIdRef = useRef(activeRoomId);
  activeRoomIdRef.current = activeRoomId;
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const roomMessagesCacheRef = useRef<Map<string, ChatMessage[]>>(new Map());
  const prevUsernameRef = useRef<string | undefined>(user?.username);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emoteFileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composerWrapRef = useRef<HTMLDivElement>(null);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || rooms[0] || null,
    [rooms, activeRoomId],
  );

  const publicRooms = useMemo(() => rooms.filter((r) => r.type === "public"), [rooms]);
  const dmRooms = useMemo(() => rooms.filter((r) => r.type === "dm"), [rooms]);
  const privateRooms = useMemo(() => rooms.filter((r) => r.type === "private"), [rooms]);

  const scrollToBottom = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, []);

  const fetchRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/rooms", { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.rooms)) {
        setRooms(data.rooms);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const updateRoomMessages = useCallback(
    (roomId: string, updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      const current = roomMessagesCacheRef.current.get(roomId) || [];
      const next = updater(current);
      roomMessagesCacheRef.current.set(roomId, next);
      if (activeRoomIdRef.current === roomId) {
        setMessages(next);
      }
      return next;
    },
    [],
  );

  const fetchMessages = useCallback(
    async (roomId: string) => {
      if (!roomId) return;
      const cached = roomMessagesCacheRef.current.get(roomId);
      const lastRealId = cached
        ? cached.reduce((max, m) => (m.id > max ? m.id : max), 0)
        : 0;

      if (cached && cached.length > 0) {
        if (activeRoomIdRef.current === roomId) {
          setMessages(cached);
          scrollToBottom();
        }
      } else {
        setLoadingMessages(true);
      }

      try {
        const query =
          lastRealId > 0
            ? `afterId=${encodeURIComponent(String(lastRealId))}&limit=100`
            : "limit=60";
        const res = await fetch(
          `/api/chat/rooms/${encodeURIComponent(roomId)}/messages?${query}`,
          { credentials: "include" },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error?.message || "Không tải được tin nhắn.");
        }
        const incoming: ChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
        if (lastRealId > 0) {
          if (incoming.length > 0) {
            updateRoomMessages(roomId, (prev) => {
              let next = prev;
              for (const item of incoming) {
                next = reconcileIncomingMessage(next, item);
              }
              return next;
            });
            if (activeRoomIdRef.current === roomId) scrollToBottom();
          }
        } else {
          roomMessagesCacheRef.current.set(roomId, incoming);
          if (activeRoomIdRef.current === roomId) {
            setMessages(incoming);
            scrollToBottom();
          }
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Không tải được tin nhắn.");
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom, updateRoomMessages],
  );

  const loadDirectoryUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/users", { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.users)) {
        setDirectoryUsers(data.users);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const fetchEmotes = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/emotes", { credentials: "include" });
      if (res.status === 304 || !res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.emotes)) {
        setEmotes(data.emotes);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const fetchVoicePresence = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/voice/rooms", { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.rooms && typeof data.rooms === "object") {
        setVoicePresenceByRoom(data.rooms as Record<string, VoicePeer[]>);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setRooms([]);
      setEmotes([]);
      setMessages([]);
      setVoicePresenceByRoom({});
      roomMessagesCacheRef.current.clear();
      return;
    }
    fetchRooms();
    fetchEmotes();
    fetchVoicePresence();
  }, [fetchEmotes, fetchRooms, fetchVoicePresence, user]);

  // Handle ?dm=<username> or ?room=<roomId> from Profile or deep links
  useEffect(() => {
    const dmTarget = searchParams.get("dm");
    const roomParam = searchParams.get("room");
    if (dmTarget && user) {
      fetch("/api/chat/rooms/dm", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername: dmTarget }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.error?.message || "Không mở được phòng nhắn riêng.");
          return data.room as ChatRoom;
        })
        .then((room) => {
          setRooms((prev) => [room, ...prev.filter((r) => r.id !== room.id)]);
          setActiveRoomId(room.id);
          setSearchParams({}, { replace: true });
        })
        .catch((err) => {
          setErrorMsg(err instanceof Error ? err.message : "Không mở được phòng nhắn riêng.");
        });
    } else if (roomParam) {
      setActiveRoomId(roomParam);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, user]);

  useEffect(() => {
    if (prevUsernameRef.current !== user?.username) {
      prevUsernameRef.current = user?.username;
      roomMessagesCacheRef.current.clear();
      setMessages([]);
    }
    if (!user) return;
    fetchMessages(activeRoomId);
  }, [activeRoomId, fetchMessages, user]);

  // Real-time SSE subscription for authenticated users
  useEffect(() => {
    if (!user) {
      setSseOnline(false);
      return;
    }

    const es = new EventSource("/api/chat/stream", { withCredentials: true });
    es.addEventListener("ready", () => {
      setSseOnline(true);
    });
    es.addEventListener("message", (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data || "{}");
        const msg = data.message as ChatMessage | undefined;
        if (!msg) return;
        const targetRoomId = String(data.roomId || msg.roomId || "");
        if (targetRoomId && (targetRoomId === activeRoomIdRef.current || roomMessagesCacheRef.current.has(targetRoomId))) {
          updateRoomMessages(targetRoomId, (prev) => reconcileIncomingMessage(prev, msg));
          if (targetRoomId === activeRoomIdRef.current) {
            scrollToBottom();
          }
        }
        if (roomsRef.current.some((r) => r.id === msg.roomId)) {
          setRooms((prev) => applyMessageToRooms(prev, msg));
        } else {
          fetchRooms();
        }
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("message_deleted", (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data || "{}");
        const targetRoomId = String(data.roomId || "");
        const deletedId = Number(data.id);
        if (targetRoomId && deletedId) {
          if (targetRoomId === activeRoomIdRef.current || roomMessagesCacheRef.current.has(targetRoomId)) {
            updateRoomMessages(targetRoomId, (prev) => prev.filter((m) => m.id !== deletedId));
          }
          const matchedRoom = roomsRef.current.find((r) => r.id === targetRoomId);
          if (matchedRoom?.lastMessage?.id === deletedId) {
            fetchRooms();
          }
        }
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("room_updated", () => {
      fetchRooms();
    });
    es.addEventListener("emote_updated", (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data || "{}");
        if (data.action === "created" && data.emote) {
          const em = data.emote as ChatEmote;
          setEmotes((prev) => (prev.some((x) => x.id === em.id) ? prev : [em, ...prev]));
        } else if (data.action === "deleted" && data.id) {
          setEmotes((prev) => prev.filter((x) => x.id !== String(data.id)));
        } else {
          fetchEmotes();
        }
      } catch {
        fetchEmotes();
      }
    });
    es.addEventListener("voice_presence", (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data || "{}");
        const targetRoomId = String(data.roomId || "");
        if (!targetRoomId) return;
        const participants = Array.isArray(data.participants) ? (data.participants as VoicePeer[]) : [];
        setVoicePresenceByRoom((prev) => {
          const next = { ...prev };
          if (participants.length > 0) next[targetRoomId] = participants;
          else delete next[targetRoomId];
          return next;
        });
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => {
      setSseOnline(false);
    };

    return () => {
      es.close();
      setSseOnline(false);
    };
  }, [user, fetchRooms, fetchEmotes, scrollToBottom, updateRoomMessages]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  useEffect(() => {
    return () => {
      if (emotePreviewUrl) URL.revokeObjectURL(emotePreviewUrl);
    };
  }, [emotePreviewUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxImageUrl("");
        setModalMode("");
        setEmotePickerOpen(false);
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (
        emotePickerOpen &&
        composerWrapRef.current &&
        !composerWrapRef.current.contains(e.target as Node)
      ) {
        setEmotePickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [emotePickerOpen]);

  const clearPendingAttachment = () => {
    setPendingFile(null);
    setPendingMediaType("");
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setPendingPreviewUrl("");
  };

  const handleSelectAttachment = (file: File | null) => {
    if (!file) return;
    const isVideo = file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv|mkv|avi|3gp)$/i.test(file.name);
    const isImage =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp|svg|heic)$/i.test(file.name);
    if (!isVideo && !isImage) {
      setErrorMsg("Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WebP, GIF, AVIF, SVG) hoặc video (MP4, WebM, MOV...).");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setErrorMsg("Tệp đính kèm quá lớn (tối đa 50 MB).");
      return;
    }
    setErrorMsg("");
    clearPendingAttachment();
    setPendingFile(file);
    setPendingMediaType(isVideo ? "video" : "image");
    setPendingPreviewUrl(URL.createObjectURL(file));
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user || !activeRoom) return;
    const roomId = activeRoom.id;
    const trimmed = text.trim();
    if (!trimmed && !pendingFile) return;

    // Upload media attachments sequentially; text-only messages send optimistically at once.
    if (pendingFile) {
      if (sending) return;
      setSending(true);
      setErrorMsg("");

      try {
        const upRes = await fetch(
          `/api/chat/rooms/${encodeURIComponent(roomId)}/upload`,
          {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": pendingFile.type || "application/octet-stream",
              "X-File-Name": encodeURIComponent(pendingFile.name || "media"),
            },
            body: pendingFile,
          },
        );
        const upData = await upRes.json().catch(() => ({}));
        if (!upRes.ok) {
          throw new Error(upData?.error?.message || "Tải ảnh / video lên thất bại.");
        }

        const clientTempId = nextClientTempId();
        const msgRes = await fetch(
          `/api/chat/rooms/${encodeURIComponent(roomId)}/messages`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: trimmed,
              mediaType: upData.mediaType,
              mediaUrl: upData.mediaUrl,
              fileName: upData.fileName,
              mimeType: upData.mimeType,
              mediaSize: upData.size,
              clientTempId,
            }),
          },
        );
        const msgData = await msgRes.json().catch(() => ({}));
        if (!msgRes.ok) {
          throw new Error(msgData?.error?.message || "Gửi tin nhắn thất bại.");
        }

        if (msgData.message) {
          const m = msgData.message as ChatMessage;
          updateRoomMessages(roomId, (prev) => reconcileIncomingMessage(prev, m));
          setRooms((prev) => applyMessageToRooms(prev, m));
          if (activeRoomIdRef.current === roomId) scrollToBottom();
        }
        setText("");
        clearPendingAttachment();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Gửi tin nhắn thất bại.");
      } finally {
        setSending(false);
      }
      return;
    }

    const clientTempId = nextClientTempId();
    const now = Date.now();
    const optimisticMsg: ChatMessage = {
      id: -now - Math.floor(Math.random() * 1000),
      roomId,
      sender: user.username,
      senderDisplayName: user.displayName || user.username,
      senderAvatarUrl: user.avatarUrl || "",
      senderRole: user.role === "admin" ? "admin" : "user",
      text: trimmed,
      mediaType: "",
      mediaUrl: "",
      mimeType: "",
      mediaSize: 0,
      encrypted: true,
      encAlg: "aes-256-gcm",
      createdAt: now,
      status: "sending",
      clientTempId,
    };

    setErrorMsg("");
    setText("");
    updateRoomMessages(roomId, (prev) => [...prev, optimisticMsg]);
    setRooms((prev) => applyMessageToRooms(prev, optimisticMsg));
    scrollToBottom();

    try {
      const msgRes = await fetch(
        `/api/chat/rooms/${encodeURIComponent(roomId)}/messages`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: trimmed,
            mediaType: "",
            mediaUrl: "",
            fileName: "",
            mimeType: "",
            mediaSize: 0,
            clientTempId,
          }),
        },
      );
      const msgData = await msgRes.json().catch(() => ({}));
      if (!msgRes.ok) {
        throw new Error(msgData?.error?.message || "Gửi tin nhắn thất bại.");
      }
      if (msgData.message) {
        const m = msgData.message as ChatMessage;
        updateRoomMessages(roomId, (prev) => reconcileIncomingMessage(prev, m));
        setRooms((prev) => applyMessageToRooms(prev, m));
      }
    } catch (err) {
      updateRoomMessages(roomId, (prev) =>
        prev.map((m) => (m.clientTempId === clientTempId ? { ...m, status: "failed" } : m)),
      );
      setErrorMsg(err instanceof Error ? err.message : "Gửi tin nhắn thất bại.");
    }
  };

  const handleDeleteMessage = useCallback(
    async (msgId: number) => {
      const roomId = activeRoomIdRef.current;
      if (!user || !roomId) return;
      if (!window.confirm("Bạn muốn xóa tin nhắn này khỏi cuộc trò chuyện?")) return;
      try {
        const res = await fetch(
          `/api/chat/rooms/${encodeURIComponent(roomId)}/messages/${msgId}`,
          { method: "DELETE", credentials: "include" },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(data?.error?.message || "Không xóa được tin nhắn.");
          return;
        }
        updateRoomMessages(roomId, (prev) => prev.filter((m) => m.id !== msgId));
        const matched = roomsRef.current.find((r) => r.id === roomId);
        if (matched?.lastMessage?.id === msgId) {
          fetchRooms();
        }
      } catch {
        /* ignore */
      }
    },
    [user, fetchRooms, updateRoomMessages],
  );

  const openDmWithUser = async (targetUsername: string) => {
    const clean = targetUsername.trim();
    if (!clean || !user) return;
    setModalBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/chat/rooms/dm", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUsername: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không thể mở chat 1-1.");
      const room = data.room as ChatRoom;
      setRooms((prev) => [room, ...prev.filter((r) => r.id !== room.id)]);
      setActiveRoomId(room.id);
      setModalMode("");
      setCustomTarget("");
      setMobileRoomsOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể mở chat 1-1.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleCreatePrivateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !privateRoomName.trim()) return;
    setModalBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/chat/rooms/private", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: privateRoomName.trim(),
          members: selectedMembers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không tạo được phòng riêng.");
      const room = data.room as ChatRoom;
      setRooms((prev) => [room, ...prev.filter((r) => r.id !== room.id)]);
      setActiveRoomId(room.id);
      setPrivateRoomName("");
      setSelectedMembers([]);
      setModalMode("");
      setMobileRoomsOpen(false);
      setNotice(`Đã tạo phòng riêng "${room.name}"! Mã mời: ${room.inviteCode}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không tạo được phòng riêng.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !joinCodeInput.trim()) return;
    setModalBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/chat/rooms/join", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: joinCodeInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không thể tham gia phòng.");
      const room = data.room as ChatRoom;
      setRooms((prev) => [room, ...prev.filter((r) => r.id !== room.id)]);
      setActiveRoomId(room.id);
      setJoinCodeInput("");
      setModalMode("");
      setMobileRoomsOpen(false);
      setNotice(`Đã tham gia phòng riêng "${room.name}"!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể tham gia phòng.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleInviteMember = async (target: string) => {
    if (!user || !activeRoom || !target.trim()) return;
    setModalBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/chat/rooms/${encodeURIComponent(activeRoom.id)}/invite`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: target.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không mời được thành viên.");
      const updated = data.room as ChatRoom;
      setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setInviteTarget("");
      setModalMode("");
      setNotice(`Đã mời @${data.invitedUsername} vào phòng "${updated.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không mời được thành viên.");
    } finally {
      setModalBusy(false);
    }
  };

  const copyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(`Đã sao chép mã mời phòng: ${code}`);
    } catch {
      setNotice(`Mã mời phòng: ${code}`);
    }
  };

  const filteredDirectory = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return directoryUsers.filter((u) => {
      if (user && u.username.toLowerCase() === user.username.toLowerCase()) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.displayName && u.displayName.toLowerCase().includes(q))
      );
    });
  }, [directoryUsers, user, userSearch]);

  const emoteByCode = useMemo(() => {
    const map = new Map<string, ChatEmote>();
    for (const em of emotes) {
      map.set(em.code.toLowerCase(), em);
    }
    return map;
  }, [emotes]);

  const filteredEmotes = useMemo(() => {
    const q = emoteSearch.trim().replace(/^:+|:+$/g, "").toLowerCase();
    if (!q) return emotes;
    return emotes.filter(
      (e) => e.code.toLowerCase().includes(q) || e.label.toLowerCase().includes(q),
    );
  }, [emotes, emoteSearch]);

  const autocompleteMatches = useMemo(() => {
    const m = /(?:^|\s):([a-zA-Z0-9_]{1,24})$/.exec(text);
    if (!m) return null;
    const prefix = m[1].toLowerCase();
    const list = emotes
      .filter((e) => e.code.toLowerCase().includes(prefix))
      .slice(0, 6);
    if (!list.length) return null;
    return { tokenLength: m[1].length + 1, items: list };
  }, [text, emotes]);

  const insertTokenIntoComposer = (token: string, replaceTrailingAutocomplete = false) => {
    if (replaceTrailingAutocomplete && autocompleteMatches) {
      setText((prev) => prev.slice(0, prev.length - autocompleteMatches.tokenLength) + token);
    } else {
      const el = textareaRef.current;
      if (el && typeof el.selectionStart === "number") {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        setText((prev) => prev.slice(0, start) + token + prev.slice(end));
        requestAnimationFrame(() => {
          el.focus();
          const pos = start + token.length;
          el.setSelectionRange(pos, pos);
        });
        return;
      }
      setText((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${token}`);
    }
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleSendEmoteInstant = async (emote: ChatEmote) => {
    if (!user || !activeRoom) return;
    const roomId = activeRoom.id;
    const clientTempId = nextClientTempId();
    const now = Date.now();
    const tokenText = `:${emote.code}:`;
    const optimisticMsg: ChatMessage = {
      id: -now - Math.floor(Math.random() * 1000),
      roomId,
      sender: user.username,
      senderDisplayName: user.displayName || user.username,
      senderAvatarUrl: user.avatarUrl || "",
      senderRole: user.role === "admin" ? "admin" : "user",
      text: tokenText,
      mediaType: "",
      mediaUrl: "",
      mimeType: "",
      mediaSize: 0,
      encrypted: true,
      encAlg: "aes-256-gcm",
      createdAt: now,
      status: "sending",
      clientTempId,
    };

    setErrorMsg("");
    setEmotePickerOpen(false);
    updateRoomMessages(roomId, (prev) => [...prev, optimisticMsg]);
    setRooms((prev) => applyMessageToRooms(prev, optimisticMsg));
    scrollToBottom();

    try {
      const res = await fetch(`/api/chat/rooms/${encodeURIComponent(roomId)}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: tokenText, clientTempId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Gửi emote thất bại.");
      if (data.message) {
        const m = data.message as ChatMessage;
        updateRoomMessages(roomId, (prev) => reconcileIncomingMessage(prev, m));
        setRooms((prev) => applyMessageToRooms(prev, m));
      }
    } catch (err) {
      updateRoomMessages(roomId, (prev) =>
        prev.map((m) => (m.clientTempId === clientTempId ? { ...m, status: "failed" } : m)),
      );
      setErrorMsg(err instanceof Error ? err.message : "Gửi emote thất bại.");
    }
  };

  const handleSelectEmoteFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Emote chỉ hỗ trợ tệp hình ảnh hoặc GIF/WebP động.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Hình ảnh emote tối đa 5 MB.");
      return;
    }
    setErrorMsg("");
    setEmoteFile(file);
    if (emotePreviewUrl) URL.revokeObjectURL(emotePreviewUrl);
    setEmotePreviewUrl(URL.createObjectURL(file));
    if (!emoteCodeInput) {
      const base = file.name
        .replace(/\.[^.]+$/, "")
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 24);
      if (base.length >= 2) setEmoteCodeInput(base);
    }
  };

  const handleCreateEmote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !emoteFile) return;
    const cleanCode = emoteCodeInput
      .trim()
      .toLowerCase()
      .replace(/^:+|:+$/g, "");
    if (!/^[a-z0-9_]{2,24}$/.test(cleanCode)) {
      setErrorMsg("Mã emote phải gồm 2-24 ký tự chữ thường (a-z), số (0-9) hoặc gạch dưới (_).");
      return;
    }
    setModalBusy(true);
    setErrorMsg("");
    try {
      const upRes = await fetch("/api/chat/emotes/upload", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": emoteFile.type || "application/octet-stream",
          "X-File-Name": encodeURIComponent(emoteFile.name || "emote.png"),
        },
        body: emoteFile,
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok) throw new Error(upData?.error?.message || "Tải ảnh emote thất bại.");

      const createRes = await fetch("/api/chat/emotes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleanCode,
          label: emoteLabelInput.trim() || cleanCode,
          imageUrl: upData.imageUrl,
          fileName: upData.fileName,
          mimeType: upData.mimeType,
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok) throw new Error(createData?.error?.message || "Tạo emote thất bại.");

      const created = createData.emote as ChatEmote;
      setEmotes((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      setEmoteFile(null);
      if (emotePreviewUrl) URL.revokeObjectURL(emotePreviewUrl);
      setEmotePreviewUrl("");
      setEmoteCodeInput("");
      setEmoteLabelInput("");
      setModalMode("");
      setNotice(`Đã tạo emote mới :${created.code}:! Bấm để gửi ngay.`);
      insertTokenIntoComposer(`:${created.code}: `);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Tạo emote thất bại.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleDeleteEmote = async (emote: ChatEmote, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    if (!window.confirm(`Xóa emote :${emote.code}: khỏi bộ sưu tập?`)) return;
    try {
      const res = await fetch(`/api/chat/emotes/${encodeURIComponent(emote.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error?.message || "Không thể xóa emote.");
        return;
      }
      setEmotes((prev) => prev.filter((x) => x.id !== emote.id));
    } catch {
      /* ignore */
    }
  };


  if (!user) {
    return (
      <main className="page narrow" id="main">
        <section
          className="utl-hero mus-login-gate"
          style={{ textAlign: "center", justifyItems: "center", padding: "36px 24px" }}
        >
          <p className="eyebrow" style={{ margin: 0 }}>
            <i /> Kênh Chat Mã Hóa AES-256-GCM
          </p>
          <h1 style={{ margin: "6px 0 4px" }}>🔒 Yêu cầu đăng nhập để xem Chat</h1>
          <p style={{ color: "hsl(var(--text-muted))", maxWidth: "52ch", margin: 0 }}>
            Nội dung trò chuyện cộng đồng, tin nhắn 1-1 và phòng chat riêng chỉ hiển thị với thành
            viên đã đăng nhập tài khoản Minecraft.
          </p>
          <Link className="cf-btn-primary lp-btn-lg" to="/login?next=%2Fchat" style={{ marginTop: 10 }}>
            Đăng nhập để vào Chat
          </Link>
        </section>
      </main>
    );
  }

  const renderRoomItem = (room: ChatRoom) => {
    const isActive = room.id === (activeRoom?.id || activeRoomId);
    const voiceCount = (voicePresenceByRoom[room.id] || []).length;
    const avatarSrc =
      room.type === "dm" && room.peer
        ? room.peer.avatarUrl || mcHead(room.peer.username, 64)
        : "";
    return (
      <button
        key={room.id}
        type="button"
        className={`chat-room-item ${isActive ? "is-active" : ""}`}
        onClick={() => {
          setActiveRoomId(room.id);
          setMobileRoomsOpen(false);
          setErrorMsg("");
        }}
      >
        <span className="chat-room-avatar">
          {avatarSrc ? (
            <img src={avatarSrc} alt={room.name} />
          ) : room.type === "public" ? (
            "🌐"
          ) : room.type === "private" ? (
            "🔐"
          ) : (
            "💬"
          )}
        </span>
        <span className="chat-room-meta">
          <span className="chat-room-name-row">
            <span className="chat-room-name">{room.name}</span>
            {voiceCount > 0 && (
              <span className="chat-room-voice-pill" title={`${voiceCount} người đang Voice Chat`}>
                🎙️ {voiceCount}
              </span>
            )}
            {room.lastMessage && (
              <span className="chat-room-time">
                {formatTimeVi(room.lastMessage.createdAt).split(" ")[0]}
              </span>
            )}
          </span>
          <span className="chat-room-preview">
            {room.lastMessage
              ? `${room.lastMessage.sender}: ${room.lastMessage.preview}`
              : room.type === "private"
                ? `${room.memberCount} thành viên · Mã ${room.inviteCode}`
                : "Chưa có tin nhắn nào"}
          </span>
        </span>
      </button>
    );
  };

  return (
    <main className="page" id="main" style={{ display: "grid", gap: 12 }}>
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

      <section className="chat-shell" aria-label="Hệ thống Chat JellyVale">
        {/* LEFT SIDEBAR: ROOMS */}
        <aside className={`chat-sidebar ${mobileRoomsOpen ? "is-mobile-open" : ""}`}>
          <div className="chat-sidebar-head">
            <div className="chat-sidebar-title-row">
              <h1>Kênh Chat</h1>
              <span className="chat-enc-pill" title="Tin nhắn được mã hóa AES-256-GCM khi lưu SQLite">
                🔒 AES-256-GCM
              </span>
            </div>

            <div className="chat-quick-actions">
              <button
                type="button"
                className="chat-action-mini"
                disabled={!user}
                title={user ? "Nhắn tin riêng 1-1 với người chơi khác" : "Cần đăng nhập"}
                onClick={() => {
                  setUserSearch("");
                  setCustomTarget("");
                  setModalMode("dm");
                  loadDirectoryUsers();
                }}
              >
                💬 Nhắn 1-1
              </button>
              <button
                type="button"
                className="chat-action-mini"
                disabled={!user}
                title={user ? "Tạo phòng chat riêng mời nhiều bạn" : "Cần đăng nhập"}
                onClick={() => {
                  setUserSearch("");
                  setPrivateRoomName("");
                  setSelectedMembers([]);
                  setModalMode("create_private");
                  loadDirectoryUsers();
                }}
              >
                ➕ Phòng riêng
              </button>
              <button
                type="button"
                className="chat-action-mini"
                disabled={!user}
                title={user ? "Vào phòng riêng bằng mã mời" : "Cần đăng nhập"}
                onClick={() => {
                  setJoinCodeInput("");
                  setModalMode("join_code");
                }}
              >
                🔑 Mã mời
              </button>
              <button
                type="button"
                className="chat-action-mini"
                disabled={!user}
                title={user ? "Tự tạo emote ảnh hoặc GIF cho tất cả phòng chat" : "Cần đăng nhập"}
                onClick={() => {
                  setEmoteFile(null);
                  setEmotePreviewUrl("");
                  setEmoteCodeInput("");
                  setEmoteLabelInput("");
                  setModalMode("create_emote");
                }}
              >
                ✨ Tạo Emote
              </button>
            </div>
          </div>

          <div className="chat-room-scroll">
            <div className="chat-room-section">
              <div className="chat-section-label">Chat Chung (Công khai)</div>
              {publicRooms.map(renderRoomItem)}
            </div>

            <div className="chat-room-section">
              <div className="chat-section-label">Nhắn riêng 1-1 ({dmRooms.length})</div>
              {dmRooms.length === 0 ? (
                <p className="chat-room-empty">
                  {user
                    ? "Bấm 'Nhắn 1-1' để bắt đầu trò chuyện riêng với một thành viên."
                    : "Đăng nhập để mở tin nhắn riêng 1-1."}
                </p>
              ) : (
                dmRooms.map(renderRoomItem)
              )}
            </div>

            <div className="chat-room-section">
              <div className="chat-section-label">Phòng Chat Riêng ({privateRooms.length})</div>
              {privateRooms.length === 0 ? (
                <p className="chat-room-empty">
                  {user
                    ? "Chưa tham gia phòng riêng nào. Bạn có thể tạo mới hoặc nhập mã mời."
                    : "Đăng nhập để tạo hoặc tham gia phòng riêng."}
                </p>
              ) : (
                privateRooms.map(renderRoomItem)
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT STAGE: ACTIVE CONVERSATION */}
        <section
          className={`chat-stage ${dragOver ? "is-dragover" : ""}`}
          onDragOver={(e) => {
            if (!user) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            if (!user) return;
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0] || null;
            handleSelectAttachment(f);
          }}
        >
          <header className="chat-stage-header">
            <div className="chat-stage-left">
              <button
                type="button"
                className="cf-btn-ghost chat-mobile-rooms-btn"
                style={{ padding: "6px 10px", fontSize: "0.8rem" }}
                onClick={() => setMobileRoomsOpen((v) => !v)}
              >
                ☰ Kênh ({rooms.length})
              </button>

              <span className="chat-room-avatar" style={{ width: 40, height: 40 }}>
                {activeRoom?.type === "dm" && activeRoom.peer ? (
                  <img
                    src={activeRoom.peer.avatarUrl || mcHead(activeRoom.peer.username, 64)}
                    alt={activeRoom.name}
                  />
                ) : activeRoom?.type === "private" ? (
                  "🔐"
                ) : (
                  "🌐"
                )}
              </span>

              <div style={{ minWidth: 0 }}>
                <h2 className="chat-stage-title">{activeRoom?.name || "Chat Chung JellyVale"}</h2>
                <div className="chat-stage-sub">
                  {activeRoom?.type === "public" && (
                    <span>Mọi thành viên đều có thể đọc &amp; nhắn tin · Ảnh &amp; Video</span>
                  )}
                  {activeRoom?.type === "dm" && activeRoom.peer && (
                    <>
                      <span>Nhắn riêng 1-1 cùng</span>
                      <Link
                        to={`/profile/${encodeURIComponent(activeRoom.peer.username)}`}
                        style={{ color: "hsl(var(--accent-text))", fontWeight: 700 }}
                      >
                        @{activeRoom.peer.username}
                      </Link>
                    </>
                  )}
                  {activeRoom?.type === "private" && (
                    <span>
                      Phòng riêng · {activeRoom.memberCount} thành viên:{" "}
                      {activeRoom.members.map((m) => `@${m.username}`).join(", ")}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="chat-stage-tools">
              {activeRoom?.type === "private" && activeRoom.inviteCode && (
                <button
                  type="button"
                  className="chat-invite-pill"
                  onClick={() => copyInviteCode(activeRoom.inviteCode)}
                  title="Bấm để sao chép mã mời phòng riêng"
                >
                  📋 Mã: {activeRoom.inviteCode}
                </button>
              )}
              {activeRoom?.type === "private" && user && (
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                  onClick={() => {
                    setUserSearch("");
                    setInviteTarget("");
                    setModalMode("invite");
                    loadDirectoryUsers();
                  }}
                >
                  + Mời thành viên
                </button>
              )}
              <span className={`chat-live-badge ${sseOnline ? "is-online" : ""}`}>
                <span className="chat-live-dot" aria-hidden="true" />
                {user ? (sseOnline ? "Trực tuyến" : "Đang kết nối...") : "Chỉ xem"}
              </span>
            </div>
          </header>

          <VoiceChatBar
            roomId={activeRoom?.id || activeRoomId}
            roomName={activeRoom?.name || "Chat Chung JellyVale"}
            roomPresence={voicePresenceByRoom[activeRoom?.id || activeRoomId] || []}
          />

          {/* MESSAGES LIST */}
          <div className="chat-messages-scroll" ref={messagesScrollRef}>
            {loadingMessages && messages.length === 0 ? (
              <p style={{ margin: "auto", color: "hsl(var(--text-muted))" }}>
                Đang giải mã &amp; tải tin nhắn...
              </p>
            ) : messages.length === 0 ? (
              <p style={{ margin: "auto", color: "hsl(var(--text-muted))", textAlign: "center" }}>
                Chưa có tin nhắn nào trong phòng này. Hãy gửi lời chào hoặc ảnh/video đầu tiên!
              </p>
            ) : (
              messages.map((msg) => {
                const isMine =
                  Boolean(user) && msg.sender.toLowerCase() === user?.username.toLowerCase();
                const canDelete = Boolean(isMine || user?.role === "admin");

                return (
                  <ChatMessageBubble
                    key={msg.clientTempId || msg.id}
                    msg={msg}
                    isMine={isMine}
                    canDelete={canDelete}
                    emoteByCode={emoteByCode}
                    onOpenLightbox={setLightboxImageUrl}
                    onDelete={handleDeleteMessage}
                  />
                );
              })
            )}
          </div>

          {/* COMPOSER */}
          <div className="chat-composer-wrap" ref={composerWrapRef}>
            {user && autocompleteMatches && !emotePickerOpen && (
              <div className="chat-autocomplete-bar" role="listbox" aria-label="Gợi ý Emote">
                <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))", fontWeight: 700 }}>
                  Tab / Bấm chọn:
                </span>
                {autocompleteMatches.items.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    className="chat-auto-chip"
                    onClick={() => insertTokenIntoComposer(`:${em.code}: `, true)}
                  >
                    <img src={em.imageUrl} alt={em.code} />
                    <span>:{em.code}:</span>
                  </button>
                ))}
              </div>
            )}

            {user && emotePickerOpen && (
              <div className="chat-emote-popover" role="dialog" aria-label="Bảng chọn Emote">
                <div className="chat-emote-pop-head">
                  <input
                    className="pf-input"
                    style={{ padding: "6px 10px", fontSize: "0.82rem" }}
                    type="search"
                    placeholder="Tìm emote (:jv_royal, tên)..."
                    value={emoteSearch}
                    onChange={(e) => setEmoteSearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cf-btn-primary"
                    style={{ padding: "6px 10px", fontSize: "0.76rem", whiteSpace: "nowrap" }}
                    onClick={() => {
                      setEmotePickerOpen(false);
                      setEmoteFile(null);
                      setEmotePreviewUrl("");
                      setEmoteCodeInput("");
                      setEmoteLabelInput("");
                      setModalMode("create_emote");
                    }}
                  >
                    + Tạo Emote
                  </button>
                </div>

                <div className="chat-emote-pop-body">
                  {filteredEmotes.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                      Chưa tìm thấy emote nào khớp. Hãy thử "+ Tạo Emote"!
                    </p>
                  ) : (
                    <div className="chat-emote-grid">
                      {filteredEmotes.map((em) => {
                        const canDel =
                          user.role === "admin" ||
                          em.createdBy.toLowerCase() === user.username.toLowerCase();
                        return (
                          <div
                            key={em.id}
                            role="button"
                            tabIndex={0}
                            className="chat-emote-tile"
                            title={`${em.label} (:${em.code}:)\n• Bấm để chèn vào tin\n• Shift+Click hoặc Double-click để gửi ngay`}
                            onClick={(e) => {
                              if (e.shiftKey) {
                                handleSendEmoteInstant(em);
                              } else {
                                insertTokenIntoComposer(`:${em.code}: `);
                              }
                            }}
                            onDoubleClick={() => handleSendEmoteInstant(em)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                insertTokenIntoComposer(`:${em.code}: `);
                              }
                            }}
                          >
                            {canDel && (
                              <button
                                type="button"
                                className="chat-emote-del"
                                aria-label={`Xóa emote :${em.code}:`}
                                onClick={(ev) => handleDeleteEmote(em, ev)}
                              >
                                ✕
                              </button>
                            )}
                            <img src={em.imageUrl} alt={em.code} />
                            <span className="chat-emote-tile-code">:{em.code}:</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="chat-unicode-bar">
                    {QUICK_EMOJIS.map((ej) => (
                      <button
                        key={ej}
                        type="button"
                        className="chat-unicode-btn"
                        onClick={() => insertTokenIntoComposer(ej)}
                      >
                        {ej}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {user ? (
              <form onSubmit={handleSendMessage} style={{ display: "grid", gap: 8 }}>
                {pendingFile && pendingPreviewUrl && (
                  <div className="chat-attach-preview">
                    <div className="chat-attach-left">
                      {pendingMediaType === "video" ? (
                        <video className="chat-attach-thumb" src={pendingPreviewUrl} muted />
                      ) : (
                        <img
                          className="chat-attach-thumb"
                          src={pendingPreviewUrl}
                          alt={pendingFile.name}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.84rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {pendingMediaType === "video" ? "🎬" : "🖼️"} {pendingFile.name}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))" }}>
                          {(pendingFile.size / (1024 * 1024)).toFixed(2)} MB · Sẵn sàng gửi (mã hóa
                          CSDL)
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cf-btn-ghost"
                      style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                      onClick={clearPendingAttachment}
                    >
                      ✕ Gỡ
                    </button>
                  </div>
                )}

                <div className="chat-composer-row">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    hidden
                    onChange={(e) => {
                      handleSelectAttachment(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="chat-attach-btn"
                    title="Đính kèm ảnh hoặc video (PNG, JPG, GIF, WebP, MP4, WebM, MOV...)"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    📎 Ảnh / Video
                  </button>

                  <button
                    type="button"
                    className="chat-attach-btn"
                    aria-expanded={emotePickerOpen}
                    title="Chọn hoặc tạo Emote mới"
                    onClick={() => setEmotePickerOpen((v) => !v)}
                  >
                    😀 Emote
                  </button>

                  <textarea
                    ref={textareaRef}
                    className="chat-textarea"
                    rows={1}
                    placeholder={`Nhắn vào "${activeRoom?.name || "Chat Chung"}" (gõ :mã_emote, Enter gửi, dán/kéo thả ảnh, video)...`}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onPaste={(e) => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (const item of Array.from(items)) {
                        if (item.kind === "file") {
                          const f = item.getAsFile();
                          if (f) {
                            handleSelectAttachment(f);
                            break;
                          }
                        }
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Tab" && autocompleteMatches) {
                        e.preventDefault();
                        insertTokenIntoComposer(`:${autocompleteMatches.items[0].code}: `, true);
                        return;
                      }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                  />

                  <button
                    type="submit"
                    className="cf-btn-primary"
                    style={{ height: 42, padding: "0 18px", flexShrink: 0 }}
                    disabled={sending || (!text.trim() && !pendingFile)}
                  >
                    {sending ? "Đang gửi..." : "Gửi ➤"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="chat-guest-bar">
                <span style={{ fontSize: "0.88rem", color: "hsl(var(--text-muted))" }}>
                  🔒 Đăng nhập tài khoản Minecraft để nhắn tin, gửi ảnh/video và tạo phòng chat
                  riêng (toàn bộ tin nhắn đều được mã hóa AES-256-GCM trong CSDL).
                </span>
                <Link className="cf-btn-primary" to="/login?next=%2Fchat">
                  Đăng nhập để Chat
                </Link>
              </div>
            )}
          </div>
        </section>
      </section>

      {/* MODAL: START 1-1 DM */}
      {modalMode === "dm" && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Nhắn tin riêng 1-1"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode("");
          }}
        >
          <div className="chat-modal">
            <div className="chat-modal-head">
              <h2>💬 Nhắn tin riêng 1-1</h2>
              <button type="button" className="cf-btn-ghost" onClick={() => setModalMode("")}>
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                openDmWithUser(customTarget);
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                className="pf-input"
                type="text"
                placeholder="Nhập tên nhân vật (VD: Steve)..."
                value={customTarget}
                onChange={(e) => {
                  setCustomTarget(e.target.value);
                  setUserSearch(e.target.value);
                }}
              />
              <button
                type="submit"
                className="cf-btn-primary"
                disabled={modalBusy || !customTarget.trim()}
              >
                Mở chat
              </button>
            </form>

            <div className="chat-user-list">
              {filteredDirectory.map((u) => (
                <button
                  key={u.username}
                  type="button"
                  className="chat-user-pick"
                  disabled={modalBusy}
                  onClick={() => openDmWithUser(u.username)}
                >
                  <span className="chat-user-pick-left">
                    <img src={u.avatarUrl || mcHead(u.username, 48)} alt={u.username} />
                    <span>
                      <strong>{u.displayName || u.username}</strong>{" "}
                      <span style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
                        @{u.username}
                      </span>
                    </span>
                  </span>
                  <span style={{ fontSize: "0.78rem", color: "hsl(var(--accent-text))" }}>
                    Nhắn riêng →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE PRIVATE ROOM */}
      {modalMode === "create_private" && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo phòng chat riêng"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode("");
          }}
        >
          <form className="chat-modal" onSubmit={handleCreatePrivateRoom}>
            <div className="chat-modal-head">
              <h2>🔐 Tạo phòng chat riêng</h2>
              <button type="button" className="cf-btn-ghost" onClick={() => setModalMode("")}>
                ✕
              </button>
            </div>

            <label className="pf-label">
              <span>Tên phòng chat riêng</span>
              <input
                className="pf-input"
                type="text"
                maxLength={60}
                required
                placeholder="VD: Team Săn Boss, Nhóm Trade Đêm..."
                value={privateRoomName}
                onChange={(e) => setPrivateRoomName(e.target.value)}
              />
            </label>

            <label className="pf-label">
              <span>Tìm thành viên để mời ngay (không bắt buộc)</span>
              <input
                className="pf-input"
                type="search"
                placeholder="Lọc theo tên thành viên..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
            </label>

            <div className="chat-user-list">
              {filteredDirectory.map((u) => {
                const picked = selectedMembers.includes(u.username);
                return (
                  <button
                    key={u.username}
                    type="button"
                    className={`chat-user-pick ${picked ? "is-selected" : ""}`}
                    onClick={() =>
                      setSelectedMembers((prev) =>
                        picked ? prev.filter((x) => x !== u.username) : [...prev, u.username],
                      )
                    }
                  >
                    <span className="chat-user-pick-left">
                      <img src={u.avatarUrl || mcHead(u.username, 48)} alt={u.username} />
                      <span>
                        <strong>{u.displayName || u.username}</strong>{" "}
                        <span style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
                          @{u.username}
                        </span>
                      </span>
                    </span>
                    <span>{picked ? "✓ Đã chọn" : "+ Mời"}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              className="cf-btn-primary"
              disabled={modalBusy || !privateRoomName.trim()}
            >
              {modalBusy ? "Đang tạo phòng..." : "Tạo phòng riêng & Sinh mã mời"}
            </button>
          </form>
        </div>
      )}

      {/* MODAL: JOIN BY INVITE CODE */}
      {modalMode === "join_code" && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Vào phòng bằng mã mời"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode("");
          }}
        >
          <form className="chat-modal" onSubmit={handleJoinByCode}>
            <div className="chat-modal-head">
              <h2>🔑 Vào phòng bằng mã mời</h2>
              <button type="button" className="cf-btn-ghost" onClick={() => setModalMode("")}>
                ✕
              </button>
            </div>
            <label className="pf-label">
              <span>Mã mời (VD: JV-8X3K2P)</span>
              <input
                className="pf-input"
                type="text"
                required
                placeholder="JV-XXXXXX"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              />
            </label>
            <button
              type="submit"
              className="cf-btn-primary"
              disabled={modalBusy || !joinCodeInput.trim()}
            >
              {modalBusy ? "Đang tham gia..." : "Tham gia phòng"}
            </button>
          </form>
        </div>
      )}

      {/* MODAL: INVITE MEMBER TO ACTIVE PRIVATE ROOM */}
      {modalMode === "invite" && activeRoom && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mời thành viên vào phòng"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode("");
          }}
        >
          <div className="chat-modal">
            <div className="chat-modal-head">
              <h2>+ Mời vào "{activeRoom.name}"</h2>
              <button type="button" className="cf-btn-ghost" onClick={() => setModalMode("")}>
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleInviteMember(inviteTarget);
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                className="pf-input"
                type="text"
                placeholder="Nhập tên nhân vật muốn mời..."
                value={inviteTarget}
                onChange={(e) => {
                  setInviteTarget(e.target.value);
                  setUserSearch(e.target.value);
                }}
              />
              <button
                type="submit"
                className="cf-btn-primary"
                disabled={modalBusy || !inviteTarget.trim()}
              >
                Mời
              </button>
            </form>

            <div className="chat-user-list">
              {filteredDirectory.map((u) => {
                const alreadyIn = activeRoom.members.some(
                  (m) => m.username.toLowerCase() === u.username.toLowerCase(),
                );
                return (
                  <button
                    key={u.username}
                    type="button"
                    className="chat-user-pick"
                    disabled={modalBusy || alreadyIn}
                    onClick={() => handleInviteMember(u.username)}
                  >
                    <span className="chat-user-pick-left">
                      <img src={u.avatarUrl || mcHead(u.username, 48)} alt={u.username} />
                      <span>
                        <strong>{u.displayName || u.username}</strong>{" "}
                        <span style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
                          @{u.username}
                        </span>
                      </span>
                    </span>
                    <span style={{ fontSize: "0.78rem" }}>
                      {alreadyIn ? "Đã ở trong phòng" : "+ Mời"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE CUSTOM EMOTE */}
      {modalMode === "create_emote" && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tự tạo Emote mới"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode("");
          }}
        >
          <form className="chat-modal" onSubmit={handleCreateEmote}>
            <div className="chat-modal-head">
              <h2>✨ Tự tạo Emote mới</h2>
              <button type="button" className="cf-btn-ghost" onClick={() => setModalMode("")}>
                ✕
              </button>
            </div>

            <div
              className="chat-emote-drop"
              onClick={() => emoteFileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleSelectEmoteFile(e.dataTransfer.files?.[0] || null);
              }}
            >
              <input
                ref={emoteFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
                hidden
                onChange={(e) => handleSelectEmoteFile(e.target.files?.[0] || null)}
              />
              <div style={{ fontSize: "1.4rem", marginBottom: 4 }}>🎨</div>
              <div style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                {emoteFile ? emoteFile.name : "Kéo thả hoặc bấm để chọn ảnh / GIF làm Emote"}
              </div>
              <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))", marginTop: 3 }}>
                PNG nền trong suốt, GIF động, WebP, JPG · tối đa 5 MB
              </div>
            </div>

            {emotePreviewUrl && (
              <div className="chat-emote-preview-strip">
                <div style={{ display: "grid", justifyItems: "center", gap: 4 }}>
                  <img
                    src={emotePreviewUrl}
                    alt="Xem trước Sticker lớn"
                    style={{ width: 56, height: 56, objectFit: "contain" }}
                  />
                  <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                    Sticker (56px)
                  </span>
                </div>
                <div style={{ display: "grid", justifyItems: "center", gap: 4 }}>
                  <img
                    src={emotePreviewUrl}
                    alt="Xem trước Inline"
                    style={{ width: 28, height: 28, objectFit: "contain" }}
                  />
                  <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                    Trong dòng (28px)
                  </span>
                </div>
              </div>
            )}

            <label className="pf-label">
              <span className="pf-label-head">
                <span>Mã Emote (gửi bằng :{emoteCodeInput || "ma_emote"}:)</span>
                <span className="pf-counter">{emoteCodeInput.length}/24</span>
              </span>
              <input
                className="pf-input"
                type="text"
                required
                maxLength={24}
                placeholder="VD: haha, gg_ez, meow_dance"
                value={emoteCodeInput}
                onChange={(e) =>
                  setEmoteCodeInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))
                }
              />
            </label>

            <label className="pf-label">
              <span className="pf-label-head">
                <span>Tên hiển thị (tùy chọn)</span>
                <span className="pf-counter">{emoteLabelInput.length}/40</span>
              </span>
              <input
                className="pf-input"
                type="text"
                maxLength={40}
                placeholder="VD: Mèo nhảy vui"
                value={emoteLabelInput}
                onChange={(e) => setEmoteLabelInput(e.target.value)}
              />
            </label>

            <button
              type="submit"
              className="cf-btn-primary"
              disabled={modalBusy || !emoteFile || emoteCodeInput.trim().length < 2}
            >
              {modalBusy ? "Đang tạo Emote..." : "Tạo Emote & Dùng ngay"}
            </button>
          </form>
        </div>
      )}

      {/* IMAGE LIGHTBOX */}
      {lightboxImageUrl && (
        <div
          className="chat-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
          onClick={() => setLightboxImageUrl("")}
        >
          <img src={lightboxImageUrl} alt="Ảnh đính kèm trong chat" />
        </div>
      )}
    </main>
  );
}

