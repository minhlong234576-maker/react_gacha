import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import {
  MemoryFrameStyle,
  VoxelMemoryFrameScene,
} from "../components/three/VoxelMemoryFrameScene";

interface MemoryItem {
  id: string;
  author: string;
  title: string;
  caption: string;
  mediaType: "image" | "video" | "embed";
  mediaUrl: string;
  mimeType: string;
  frameStyle: MemoryFrameStyle;
  tags: string[];
  likesCount: number;
  likedByMe: boolean;
  createdAt: number;
}

const FRAME_STYLES: {
  id: MemoryFrameStyle;
  label: string;
  icon: string;
  accent: string;
  overlay: string | null;
  animated?: boolean;
}[] = [
  { id: "fire", label: "Lửa Động 3D", icon: "🔥", accent: "#ff6b00", overlay: "/static/frames/frame-fire-anim.webp?v=4x3", animated: true },
  { id: "naruto", label: "Naruto", icon: "🍥", accent: "#ff7a00", overlay: "/static/frames/frame-naruto.webp", animated: true },
  { id: "jjk", label: "Jujutsu Kaisen", icon: "⚡", accent: "#a855f7", overlay: "/static/frames/frame-jjk_anim.webp", animated: true },
  { id: "onepiece", label: "One Piece", icon: "🏴‍☠️", accent: "#fbbf24", overlay: "/static/frames/frame-onepiece.webp", animated: true },
  { id: "conan", label: "Conan", icon: "🔎", accent: "#38bdf8", overlay: "/static/frames/frame-conan.webp", animated: true },
  { id: "doraemon", label: "Doraemon", icon: "🔔", accent: "#0ea5e9", overlay: "/static/frames/frame-doraemon.webp", animated: true },
  { id: "gundam", label: "Gundam", icon: "🤖", accent: "#ec4899", overlay: "/static/frames/frame-gundam.webp", animated: true },
  { id: "hellokitty", label: "Hello Kitty", icon: "🎀", accent: "#ff5c97", overlay: "/static/frames/frame-hellokitty_anim.webp", animated: true },
  { id: "demonslayer", label: "Demon Slayer", icon: "⚔️", accent: "#10b981", overlay: "/static/frames/frame-demonslayer.webp", animated: true },
  { id: "dragonball", label: "Dragon Ball", icon: "🐉", accent: "#facc15", overlay: "/static/frames/frame-dragonball.webp", animated: true },
  { id: "sakura", label: "Sakura", icon: "🌸", accent: "#e879f9", overlay: "/static/frames/frame-sakura.webp", animated: true },
  { id: "royal", label: "Hoàng Gia", icon: "👑", accent: "#fbbf24", overlay: "/static/frames/frame-royal.png" },
  { id: "nature", label: "Thiên Nhiên", icon: "🌿", accent: "#34d399", overlay: "/static/frames/frame-nature.png" },
  { id: "ocean", label: "Đại Dương", icon: "🌊", accent: "#38bdf8", overlay: "/static/frames/frame-ocean.png" },
  { id: "candy", label: "Kẹo Ngọt", icon: "🍬", accent: "#f472b6", overlay: "/static/frames/frame-candy.png" },
  { id: "polaroid", label: "Polaroid", icon: "📷", accent: "#e2e8f0", overlay: null },
];

function getFrameInfo(style: MemoryFrameStyle) {
  return FRAME_STYLES.find((f) => f.id === style) || FRAME_STYLES[0];
}

function getFormatBadge(item: Pick<MemoryItem, "mediaType" | "mediaUrl" | "mimeType">): string {
  if (item.mediaType === "embed") {
    return item.mediaUrl.includes("vimeo") ? "VIMEO" : "YOUTUBE";
  }
  const clean = item.mediaUrl.split("?")[0].toLowerCase();
  const extMatch = /\.([a-z0-9]{2,5})$/.exec(clean);
  if (extMatch) return `${item.mediaType === "video" ? "VIDEO" : "ẢNH"} · ${extMatch[1].toUpperCase()}`;
  if (item.mimeType.includes("/")) {
    const sub = item.mimeType.split("/")[1].replace("quicktime", "MOV").toUpperCase();
    return `${item.mediaType === "video" ? "VIDEO" : "ẢNH"} · ${sub}`;
  }
  return item.mediaType === "video" ? "VIDEO" : "ẢNH";
}

function formatDateVi(ts: number): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

function FramedMedia({
  frameStyle,
  mediaType,
  mediaUrl,
  mimeType,
  title,
  author,
  onClick,
}: {
  frameStyle: MemoryFrameStyle;
  mediaType: "image" | "video" | "embed";
  mediaUrl: string;
  mimeType?: string;
  title: string;
  author?: string;
  onClick?: () => void;
}) {
  const info = getFrameInfo(frameStyle);
  const isPolaroid = frameStyle === "polaroid";
  const isAnimated = Boolean(info.animated);

  return (
    <div
      className={`mem-frame-wrap ${isPolaroid ? "is-polaroid" : ""} ${isAnimated ? "is-fire-anim" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      aria-label={onClick ? `Xem toàn màn hình: ${title}` : title}
    >
      <div className="mem-frame-media-window">
        {mediaType === "video" ? (
          <video
            src={mediaUrl}
            muted
            loop
            playsInline
            preload="metadata"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => {
              e.currentTarget.pause();
            }}
          />
        ) : mediaType === "embed" ? (
          <iframe
            src={mediaUrl}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ pointerEvents: onClick ? "none" : "auto" }}
          />
        ) : (
          <img src={mediaUrl} alt={title} loading="lazy" />
        )}
      </div>

      {!isPolaroid && <div className="mem-frame-glare" aria-hidden="true" />}
      {info.overlay && (
        <img
          className="mem-frame-overlay"
          src={info.overlay}
          alt=""
          aria-hidden="true"
        />
      )}
      {isPolaroid && (
        <div className="mem-polaroid-stamp">
          <span>@{author || "JellyVale"}</span>
          <span>POLAROID</span>
        </div>
      )}

      <span className="mem-type-badge">
        {getFormatBadge({ mediaType, mediaUrl, mimeType: mimeType || "" })}
      </span>
      {(mediaType === "video" || mediaType === "embed") && onClick && (
        <span className="mem-play-pill" aria-hidden="true">
          ▶
        </span>
      )}
    </div>
  );
}

export function MemoriesPage() {
  const { user } = useApp();
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [errMsg, setErrMsg] = useState("");

  // Hero 3D showcase state
  const [heroFrame, setHeroFrame] = useState<MemoryFrameStyle>("fire");
  const [featuredImage, setFeaturedImage] = useState<string>("/static/media/landing-poster.jpg");

  // Filter / search / sort state
  const [filterTab, setFilterTab] = useState<"all" | "image" | "video" | "mine">("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "likes">("newest");

  // Upload composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<"file" | "url">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string>("");
  const [localMediaType, setLocalMediaType] = useState<"image" | "video">("image");
  const [externalUrl, setExternalUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState("");
  const [frameStyle, setFrameStyle] = useState<MemoryFrameStyle>("fire");
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox state
  const [activeLightboxId, setActiveLightboxId] = useState<string | null>(null);

  const fetchMemories = useCallback(async () => {
    try {
      const res = await fetch("/api/memories", { credentials: "include" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.memories)) {
        setMemories(data.memories);
        const firstImg = data.memories.find((m: MemoryItem) => m.mediaType === "image");
        if (firstImg) setFeaturedImage(firstImg.mediaUrl);
      }
    } catch {
      /* ignore network hiccup */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMemories();
  }, [fetchMemories]);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const filteredMemories = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = memories.filter((m) => {
      if (filterTab === "image" && m.mediaType !== "image") return false;
      if (filterTab === "video" && m.mediaType !== "video" && m.mediaType !== "embed") return false;
      if (filterTab === "mine" && (!user || m.author.toLowerCase() !== user.username.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.caption.toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "likes") return b.likesCount - a.likesCount || b.createdAt - a.createdAt;
      return b.createdAt - a.createdAt;
    });
  }, [memories, filterTab, search, sortBy, user]);

  const activeLightboxIndex = useMemo(
    () => (activeLightboxId ? filteredMemories.findIndex((m) => m.id === activeLightboxId) : -1),
    [activeLightboxId, filteredMemories],
  );
  const activeLightbox = activeLightboxIndex >= 0 ? filteredMemories[activeLightboxIndex] : null;

  useEffect(() => {
    if (!activeLightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveLightboxId(null);
      else if (e.key === "ArrowRight" && filteredMemories.length > 1) {
        const next = filteredMemories[(activeLightboxIndex + 1) % filteredMemories.length];
        setActiveLightboxId(next.id);
      } else if (e.key === "ArrowLeft" && filteredMemories.length > 1) {
        const prev =
          filteredMemories[
            (activeLightboxIndex - 1 + filteredMemories.length) % filteredMemories.length
          ];
        setActiveLightboxId(prev.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeLightbox, activeLightboxIndex, filteredMemories]);

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    const isVideo =
      file.type.startsWith("video/") ||
      /\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi|3gp)$/i.test(file.name);
    setSelectedFile(file);
    setLocalMediaType(isVideo ? "video" : "image");
    setLocalPreviewUrl(URL.createObjectURL(file));
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, "").slice(0, 80));
    }
    setErrMsg("");
  };

  const detectExternalPreviewType = (url: string): "image" | "video" | "embed" => {
    const u = url.trim().toLowerCase();
    if (u.includes("youtube.com") || u.includes("youtu.be") || u.includes("vimeo.com")) {
      return "embed";
    }
    if (/\.(mp4|webm|mov|m4v|ogv|ogg|mkv)(\?.*)?$/i.test(u)) return "video";
    return "image";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrMsg("Bạn cần đăng nhập Minecraft để đăng kỷ niệm.");
      return;
    }
    if (!title.trim()) {
      setErrMsg("Vui lòng nhập tiêu đề kỷ niệm.");
      return;
    }

    setSubmitting(true);
    setErrMsg("");
    setNotice("");

    try {
      let mediaUrl = externalUrl.trim();
      let mediaType: "image" | "video" | "embed" = detectExternalPreviewType(mediaUrl);
      let mimeType = "";
      let fileName = "";

      if (sourceMode === "file") {
        if (!selectedFile) {
          throw new Error("Vui lòng chọn hoặc kéo thả một tệp ảnh / video.");
        }
        const upRes = await fetch("/api/memories/upload", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": selectedFile.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(selectedFile.name),
          },
          body: selectedFile,
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          throw new Error(upData?.error?.message || "Tải tệp lên thất bại.");
        }
        mediaUrl = upData.mediaUrl;
        mediaType = upData.mediaType;
        mimeType = upData.mimeType || "";
        fileName = upData.fileName || "";
      } else if (!mediaUrl) {
        throw new Error("Vui lòng dán đường dẫn ảnh, video hoặc YouTube.");
      }

      const saveRes = await fetch("/api/memories", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          caption: caption.trim(),
          mediaUrl,
          mediaType,
          mimeType,
          fileName,
          frameStyle,
          tags: tags.trim(),
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(saveData?.error?.message || "Không lưu được kỷ niệm.");
      }

      if (saveData.memory) {
        setMemories((prev) => [saveData.memory, ...prev]);
        if (saveData.memory.mediaType === "image") {
          setFeaturedImage(saveData.memory.mediaUrl);
          setHeroFrame(saveData.memory.frameStyle);
        }
      }
      setTitle("");
      setCaption("");
      setTags("");
      setExternalUrl("");
      setSelectedFile(null);
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl("");
      setComposerOpen(false);
      setNotice("Đã treo kỷ niệm mới lên Phòng Trưng Bày!");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Đăng kỷ niệm thất bại.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (id: string) => {
    if (!user) {
      setErrMsg("Hãy đăng nhập Minecraft để thả tim cho kỷ niệm này.");
      return;
    }
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(id)}/like`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data?.error?.message || "Không thể thả tim.");
        return;
      }
      setMemories((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, likesCount: data.likesCount, likedByMe: data.likedByMe } : m,
        ),
      );
    } catch {
      /* ignore */
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Bạn có chắc muốn gỡ kỷ niệm này khỏi Phòng Trưng Bày?")) return;
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data?.error?.message || "Không thể xóa kỷ niệm.");
        return;
      }
      setMemories((prev) => prev.filter((m) => m.id !== id));
      if (activeLightboxId === id) setActiveLightboxId(null);
      setNotice("Đã gỡ kỷ niệm khỏi phòng trưng bày.");
    } catch {
      /* ignore */
    }
  };

  const totalPhotos = memories.filter((m) => m.mediaType === "image").length;
  const totalVideos = memories.filter((m) => m.mediaType !== "image").length;
  const totalLikes = memories.reduce((s, m) => s + m.likesCount, 0);
  const heroInfo = getFrameInfo(heroFrame);

  return (
    <main className="page" id="main">
      {/* MUSEUM HERO WITH LIVE 3D BLENDER FRAME */}
      <section
        className="mem-hero"
        style={{ "--mem-accent": heroInfo.accent } as React.CSSProperties}
      >
        <div>
          <p className="eyebrow" style={{ marginBottom: 6 }}>
            <i /> Cộng đồng JellyVale · Blender 3D Gallery Frames
          </p>
          <h1 style={{ margin: 0, fontSize: "clamp(1.75rem, 3.6vw, 2.65rem)", lineHeight: 1.1 }}>
            Phòng Trưng Bày Kỷ Niệm
          </h1>
          <p style={{ color: "hsl(var(--text-muted))", marginTop: 10, maxWidth: "56ch" }}>
            Chia sẻ ảnh chụp công trình, khoảnh khắc nổ hũ, clip PvP &amp; video ở{" "}
            <strong>mọi định dạng</strong> (PNG, JPG, WebP, GIF, AVIF, SVG, MP4, WebM, MOV, MKV,
            YouTube, Vimeo) lồng trong khung 3D chạm khắc từ Blender.
          </p>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
            {user ? (
              <button
                type="button"
                className="cf-btn-primary lp-btn-lg"
                onClick={() => {
                  setComposerOpen((v) => !v);
                  setErrMsg("");
                }}
              >
                {composerOpen ? "✕ Đóng khung đăng bài" : "+ Đăng ảnh / video kỷ niệm"}
              </button>
            ) : (
              <Link className="cf-btn-primary lp-btn-lg" to="/login?next=%2Fmemories">
                Đăng nhập để chia sẻ kỷ niệm
              </Link>
            )}
          </div>

          <div className="mem-stats-row">
            <div className="mem-stat-pill">
              <strong>{memories.length}</strong>
              <span>Kỷ niệm</span>
            </div>
            <div className="mem-stat-pill">
              <strong>{totalPhotos}</strong>
              <span>Bức ảnh</span>
            </div>
            <div className="mem-stat-pill">
              <strong>{totalVideos}</strong>
              <span>Video / Clip</span>
            </div>
            <div className="mem-stat-pill">
              <strong>{totalLikes}</strong>
              <span>Lượt tim</span>
            </div>
          </div>
        </div>

        <div>
          <div
            className="jv-stage-3d"
            style={{ "--stage-accent": heroInfo.accent, marginTop: 0 } as React.CSSProperties}
          >
            <span className="jv-3d-badge">
              <i />{" "}
              {heroInfo.animated
                ? `Khung Động 3D Blender · ${heroInfo.label} · Seamless Loop`
                : `Khung 3D Blender · ${heroInfo.label} · Kéo xoay 360°`}
            </span>
            {heroInfo.animated ? (
              <div
                style={{
                  height: 310,
                  display: "grid",
                  placeItems: "center",
                  padding: "28px 14px 14px",
                  background: `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${heroInfo.accent} 24%, transparent), rgba(9, 11, 18, 0.94))`,
                }}
              >
                <div style={{ width: "min(352px, 100%)" }}>
                  <FramedMedia
                    frameStyle={heroFrame}
                    mediaType="image"
                    mediaUrl={featuredImage}
                    title={`Khung ${heroInfo.label}`}
                    author="JellyVale"
                  />
                </div>
              </div>
            ) : (
              <VoxelMemoryFrameScene
                frameStyle={heroFrame}
                imageUrl={featuredImage}
                height={310}
              />
            )}
          </div>
          <div className="jv-chip-row" style={{ justifyContent: "center" }}>
            {FRAME_STYLES.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`jv-chip ${heroFrame === f.id ? "is-active" : ""}`}
                onClick={() => setHeroFrame(f.id)}
              >
                {f.icon} {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {notice && (
        <div className="alert alert-info" role="status" style={{ marginTop: 16 }}>
          {notice}
        </div>
      )}
      {errMsg && (
        <div className="alert alert-error" role="alert" style={{ marginTop: 16 }}>
          {errMsg}
        </div>
      )}

      {/* UPLOAD / SHARE COMPOSER */}
      {composerOpen && user && (
        <form className="mem-composer" onSubmit={handleSubmit}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Treo kỷ niệm mới lên Phòng Trưng Bày</h2>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className={`jv-chip ${sourceMode === "file" ? "is-active" : ""}`}
                onClick={() => setSourceMode("file")}
              >
                📁 Tải ảnh / video từ máy
              </button>
              <button
                type="button"
                className={`jv-chip ${sourceMode === "url" ? "is-active" : ""}`}
                onClick={() => setSourceMode("url")}
              >
                🔗 Dán link Ảnh / Video / YouTube
              </button>
            </div>
          </div>

          <div className="mem-composer-grid">
            <div style={{ display: "grid", gap: 12 }}>
              {sourceMode === "file" ? (
                <div
                  className={`mem-dropzone ${dragOver ? "is-dragover" : ""}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    handlePickFile(e.dataTransfer.files?.[0] || null);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*,.mkv,.mov,.avi,.heic,.avif,.webp,.gif,.svg,.m4v,.ogv,.3gp"
                    style={{ display: "none" }}
                    onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
                  />
                  <div style={{ fontSize: "1.8rem" }}>🖼️ 🎬</div>
                  <strong style={{ display: "block", marginTop: 6 }}>
                    {selectedFile
                      ? `${selectedFile.name} (${(selectedFile.size / 1024 / 1024).toFixed(2)} MB)`
                      : "Kéo thả hoặc bấm để chọn Ảnh / Video"}
                  </strong>
                  <span style={{ fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
                    Hỗ trợ mọi định dạng: PNG, JPG, WebP, GIF, AVIF, SVG, MP4, WebM, MOV, MKV… (tối đa 100 MB)
                  </span>
                </div>
              ) : (
                <label style={{ display: "grid", gap: 6, fontWeight: 600, fontSize: "0.86rem" }}>
                  Đường dẫn Ảnh, Video trực tiếp, YouTube hoặc Vimeo:
                  <input
                    className="mem-input"
                    type="url"
                    placeholder="https://youtube.com/watch?v=... hoặc https://.../screenshot.png"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                  />
                </label>
              )}

              <label style={{ display: "grid", gap: 6, fontWeight: 600, fontSize: "0.86rem" }}>
                Tiêu đề kỷ niệm *
                <input
                  className="mem-input"
                  type="text"
                  maxLength={120}
                  placeholder="Ví dụ: Đêm săn Rồng Ender cùng team..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>

              <label style={{ display: "grid", gap: 6, fontWeight: 600, fontSize: "0.86rem" }}>
                Mô tả / Lời nhắn
                <textarea
                  className="mem-input"
                  rows={3}
                  maxLength={600}
                  placeholder="Kể lại câu chuyện đằng sau bức ảnh hoặc video này..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </label>

              <label style={{ display: "grid", gap: 6, fontWeight: 600, fontSize: "0.86rem" }}>
                Thẻ (cách nhau bằng dấu phẩy)
                <input
                  className="mem-input"
                  type="text"
                  placeholder="spawn, pvp, jackpot, build"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                />
              </label>

              <div>
                <div style={{ fontWeight: 600, fontSize: "0.86rem", marginBottom: 6 }}>
                  Chọn khung ảnh 3D Blender:
                </div>
                <div className="jv-chip-row" style={{ marginTop: 0 }}>
                  {FRAME_STYLES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`jv-chip ${frameStyle === f.id ? "is-active" : ""}`}
                      onClick={() => setFrameStyle(f.id)}
                    >
                      {f.icon} {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                <button type="submit" className="cf-btn-primary lp-btn-lg" disabled={submitting}>
                  {submitting ? "Đang tải lên & lồng khung..." : "Đăng lên Phòng Trưng Bày"}
                </button>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  onClick={() => setComposerOpen(false)}
                >
                  Hủy
                </button>
              </div>
            </div>

            {/* Live Blender Frame Preview while composing */}
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "hsl(var(--text-muted))" }}>
                Xem trước trong khung {getFrameInfo(frameStyle).icon} {getFrameInfo(frameStyle).label}:
              </div>
              {sourceMode === "file" && localPreviewUrl ? (
                <FramedMedia
                  frameStyle={frameStyle}
                  mediaType={localMediaType}
                  mediaUrl={localPreviewUrl}
                  mimeType={selectedFile?.type}
                  title={title || "Xem trước kỷ niệm"}
                  author={user.username}
                />
              ) : sourceMode === "url" && externalUrl.trim() ? (
                <FramedMedia
                  frameStyle={frameStyle}
                  mediaType={detectExternalPreviewType(externalUrl)}
                  mediaUrl={externalUrl.trim()}
                  title={title || "Xem trước kỷ niệm"}
                  author={user.username}
                />
              ) : (
                <FramedMedia
                  frameStyle={frameStyle}
                  mediaType="image"
                  mediaUrl="/static/media/landing-poster.jpg"
                  title="Khung mẫu 3D Blender"
                  author={user.username}
                />
              )}
            </div>
          </div>
        </form>
      )}

      {/* FILTER & SEARCH TOOLBAR */}
      <div className="mem-toolbar">
        <div className="jv-chip-row" style={{ marginTop: 0 }}>
          {(
            [
              ["all", `Tất cả (${memories.length})`],
              ["image", `🖼️ Ảnh (${totalPhotos})`],
              ["video", `🎬 Video (${totalVideos})`],
              ...(user ? [["mine", "⭐ Của tôi"]] : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`jv-chip ${filterTab === id ? "is-active" : ""}`}
              onClick={() => setFilterTab(id as "all" | "image" | "video" | "mine")}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input
            type="search"
            className="mem-input"
            style={{ width: 230 }}
            placeholder="Tìm tiêu đề, tác giả, #tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="mem-input"
            style={{ width: "auto" }}
            aria-label="Sắp xếp kỷ niệm"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "likes")}
          >
            <option value="newest">Mới nhất</option>
            <option value="likes">Nhiều tim nhất</option>
          </select>
        </div>
      </div>

      {/* FRAMED MEMORIES GALLERY GRID */}
      {loading ? (
        <section className="jv-studio-panel" style={{ textAlign: "center", padding: 40 }}>
          Đang tải phòng trưng bày kỷ niệm...
        </section>
      ) : filteredMemories.length === 0 ? (
        <section className="jv-studio-panel" style={{ textAlign: "center", padding: 40 }}>
          <p style={{ color: "hsl(var(--text-muted))", marginBottom: 14 }}>
            Chưa có kỷ niệm nào phù hợp với bộ lọc hiện tại.
          </p>
          {user && (
            <button
              type="button"
              className="cf-btn-primary"
              onClick={() => setComposerOpen(true)}
            >
              + Đăng kỷ niệm đầu tiên
            </button>
          )}
        </section>
      ) : (
        <div className="mem-grid">
          {filteredMemories.map((item) => {
            const fInfo = getFrameInfo(item.frameStyle);
            const canDelete =
              Boolean(user) &&
              (user?.role === "admin" ||
                user?.username.toLowerCase() === item.author.toLowerCase());
            return (
              <article
                key={item.id}
                className="mem-card"
                style={{ "--frame-accent": fInfo.accent } as React.CSSProperties}
                onMouseEnter={() => {
                  if (item.mediaType === "image") {
                    setFeaturedImage(item.mediaUrl);
                    setHeroFrame(item.frameStyle);
                  }
                }}
              >
                <FramedMedia
                  frameStyle={item.frameStyle}
                  mediaType={item.mediaType}
                  mediaUrl={item.mediaUrl}
                  mimeType={item.mimeType}
                  title={item.title}
                  author={item.author}
                  onClick={() => setActiveLightboxId(item.id)}
                />

                <div className="mem-card-body">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: "0.74rem", fontFamily: "var(--font-mono)", color: fInfo.accent, fontWeight: 700 }}>
                      {fInfo.icon} Khung {fInfo.label}
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                      {formatDateVi(item.createdAt)}
                    </span>
                  </div>
                  <h3 className="mem-card-title">{item.title}</h3>
                  {item.caption && <p className="mem-card-caption">{item.caption}</p>}
                  {item.tags.length > 0 && (
                    <div className="mem-tags">
                      {item.tags.map((t) => (
                        <span key={t} className="mem-tag">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mem-card-footer">
                  <Link
                    to={`/profile/${encodeURIComponent(item.author)}`}
                    style={{
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      color: "inherit",
                      textDecoration: "none",
                    }}
                    title={`Xem hồ sơ @${item.author}`}
                  >
                    @{item.author}
                  </Link>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button
                      type="button"
                      className={`mem-heart-btn ${item.likedByMe ? "is-liked" : ""}`}
                      onClick={() => handleToggleLike(item.id)}
                      aria-label={item.likedByMe ? "Bỏ thả tim" : "Thả tim kỷ niệm"}
                    >
                      {item.likedByMe ? "♥" : "♡"} {item.likesCount}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        className="jv-chip"
                        style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                        onClick={() => handleDelete(item.id)}
                        title="Xóa kỷ niệm"
                      >
                        🗑
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* CINEMA LIGHTBOX VIEWER */}
      {activeLightbox && (
        <div
          className="mem-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeLightbox.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveLightboxId(null);
          }}
        >
          <div
            className="mem-lightbox-inner"
            style={
              {
                "--frame-accent": getFrameInfo(activeLightbox.frameStyle).accent,
              } as React.CSSProperties
            }
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <span style={{ fontSize: "0.76rem", fontFamily: "var(--font-mono)", color: getFrameInfo(activeLightbox.frameStyle).accent, fontWeight: 700 }}>
                  {getFrameInfo(activeLightbox.frameStyle).icon} Khung {getFrameInfo(activeLightbox.frameStyle).label} ·{" "}
                  {getFormatBadge(activeLightbox)}
                </span>
                <h2 style={{ margin: "2px 0 0", fontSize: "1.3rem" }}>{activeLightbox.title}</h2>
              </div>
              <button
                type="button"
                className="cf-btn-ghost"
                onClick={() => setActiveLightboxId(null)}
              >
                ✕ Đóng (Esc)
              </button>
            </div>

            <div className="mem-lightbox-stage">
              {activeLightbox.mediaType === "video" ? (
                <video
                  key={activeLightbox.id}
                  src={activeLightbox.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                />
              ) : activeLightbox.mediaType === "embed" ? (
                <iframe
                  key={activeLightbox.id}
                  src={activeLightbox.mediaUrl}
                  title={activeLightbox.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <img src={activeLightbox.mediaUrl} alt={activeLightbox.title} />
              )}
            </div>

            {activeLightbox.caption && (
              <p style={{ margin: 0, color: "hsl(var(--text-muted))", lineHeight: 1.6 }}>
                {activeLightbox.caption}
              </p>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Link
                  to={`/profile/${encodeURIComponent(activeLightbox.author)}`}
                  onClick={() => setActiveLightboxId(null)}
                  style={{ fontWeight: 800, color: "inherit", textDecoration: "none" }}
                >
                  @{activeLightbox.author}
                </Link>
                <span style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                  {formatDateVi(activeLightbox.createdAt)}
                </span>
                <button
                  type="button"
                  className={`mem-heart-btn ${activeLightbox.likedByMe ? "is-liked" : ""}`}
                  onClick={() => handleToggleLike(activeLightbox.id)}
                >
                  {activeLightbox.likedByMe ? "♥" : "♡"} {activeLightbox.likesCount}
                </button>
                {activeLightbox.mediaType !== "embed" && (
                  <a
                    className="cf-btn-ghost"
                    style={{ padding: "5px 11px", fontSize: "0.78rem" }}
                    href={activeLightbox.mediaUrl}
                    target="_blank"
                    rel="noreferrer"
                    download
                  >
                    ⬇ Tải gốc
                  </a>
                )}
              </div>

              {filteredMemories.length > 1 && (
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="cf-btn-ghost"
                    onClick={() => {
                      const prev =
                        filteredMemories[
                          (activeLightboxIndex - 1 + filteredMemories.length) %
                            filteredMemories.length
                        ];
                      setActiveLightboxId(prev.id);
                    }}
                  >
                    ← Trước
                  </button>
                  <button
                    type="button"
                    className="cf-btn-ghost"
                    onClick={() => {
                      const next =
                        filteredMemories[(activeLightboxIndex + 1) % filteredMemories.length];
                      setActiveLightboxId(next.id);
                    }}
                  >
                    Sau →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
