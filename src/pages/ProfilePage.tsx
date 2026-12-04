import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";

interface ProfileMemory {
  id: string;
  author: string;
  title: string;
  caption: string;
  mediaType: "image" | "video" | "embed";
  mediaUrl: string;
  frameStyle: string;
  likesCount: number;
  createdAt: number;
}

interface PublicProfile {
  username: string;
  displayName: string;
  bio: string;
  title: string;
  avatarUrl: string;
  avatarFrame: string;
  bannerTheme: string;
  bannerUrl: string;
  bannerPositionY: number;
  discord: string;
  role: "admin" | "user";
  isOp: boolean;
  createdAt: number;
  updatedAt: number;
  isMe: boolean;
  stats: {
    inventoryCount: number;
    memoriesCount: number;
    totalLikesReceived: number;
  };
  memories: ProfileMemory[];
}

interface CommunityMember {
  username: string;
  displayName: string;
  bio: string;
  title: string;
  avatarUrl: string;
  avatarFrame: string;
  bannerTheme: string;
  bannerUrl: string;
  role: "admin" | "user";
  memoriesCount: number;
  totalLikesReceived: number;
}

const BANNER_THEMES = [
  { id: "obsidian", label: "Tím Đêm", swatch: "linear-gradient(135deg,#312e81,#7c3aed)" },
  { id: "sakura", label: "Hoa Anh Đào", swatch: "linear-gradient(135deg,#db2777,#a855f7,#78350f)" },
  { id: "fire", label: "Ngọn Lửa", swatch: "linear-gradient(135deg,#ea580c,#dc2626)" },
  { id: "ocean", label: "Đại Dương", swatch: "linear-gradient(135deg,#0284c7,#0d9488)" },
  { id: "royal", label: "Hoàng Gia", swatch: "linear-gradient(135deg,#ca8a04,#92400e)" },
  { id: "emerald", label: "Rừng Ngọc", swatch: "linear-gradient(135deg,#059669,#166534)" },
] as const;

function getMcHeadUrl(username: string, size = 160) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(username || "Steve")}/${size}`;
}

function formatDateVi(ts: number) {
  if (!ts) return "Mới tham gia";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

function ProfileAvatar({
  username,
  avatarUrl,
  size = "lg",
}: {
  username: string;
  avatarUrl?: string;
  size?: "lg" | "sm";
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const fallback = getMcHeadUrl(username, size === "lg" ? 160 : 80);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl, username]);

  const src = !imgFailed && avatarUrl ? avatarUrl : fallback;

  return (
    <div className={`pf-avatar-box ${size === "sm" ? "is-sm" : ""}`}>
      <div className="pf-avatar-img-wrap">
        <img
          className="pf-avatar-img"
          src={src}
          alt={username}
          onError={() => setImgFailed(true)}
        />
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { username: routeUsername } = useParams<{ username?: string }>();
  const { user, updateUserLocal } = useApp();

  const targetUsername = routeUsername || user?.username || "";

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [community, setCommunity] = useState<CommunityMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Edit form state
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [discord, setDiscord] = useState("");
  const [bannerTheme, setBannerTheme] = useState("obsidian");
  const [bannerMode, setBannerMode] = useState<"file" | "url">("file");
  const [bannerUrlInput, setBannerUrlInput] = useState("");
  const [bannerPositionY, setBannerPositionY] = useState(50);
  const [selectedBannerFile, setSelectedBannerFile] = useState<File | null>(null);
  const [localBannerPreview, setLocalBannerPreview] = useState("");
  const [bannerDragOver, setBannerDragOver] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [avatarMode, setAvatarMode] = useState<"file" | "url">("file");
  const [avatarUrlInput, setAvatarUrlInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerFileInputRef = useRef<HTMLInputElement>(null);

  const syncFormFromProfile = useCallback((p: PublicProfile) => {
    setDisplayName(p.displayName === p.username ? "" : p.displayName);
    setTitle(p.title || "");
    setBio(p.bio || "");
    setDiscord(p.discord || "");
    setBannerTheme(p.bannerTheme || "obsidian");
    setBannerUrlInput(p.bannerUrl || "");
    setBannerPositionY(typeof p.bannerPositionY === "number" ? p.bannerPositionY : 50);
    setSelectedBannerFile(null);
    setBannerImgFailed(false);
    setLocalBannerPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    setAvatarUrlInput(p.avatarUrl || "");
    setSelectedFile(null);
    setLocalPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
  }, []);

  const loadCommunity = useCallback(async () => {
    try {
      const res = await fetch("/api/profiles", { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.profiles)) setCommunity(data.profiles);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  useEffect(() => {
    if (!targetUsername) {
      setProfile(null);
      setErrorMsg("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorMsg("");
    setNotice("");
    fetch(`/api/profile/${encodeURIComponent(targetUsername)}`, { credentials: "include" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || "Không tải được hồ sơ.");
        return data.profile as PublicProfile;
      })
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        syncFormFromProfile(p);
        setEditing(Boolean(p.isMe && !routeUsername));
      })
      .catch((err) => {
        if (cancelled) return;
        setProfile(null);
        setErrorMsg(err instanceof Error ? err.message : "Không tải được hồ sơ.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetUsername, routeUsername, syncFormFromProfile]);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  useEffect(() => {
    return () => {
      if (localBannerPreview) URL.revokeObjectURL(localBannerPreview);
    };
  }, [localBannerPreview]);

  const handleSelectBannerFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Banner chỉ hỗ trợ tệp ảnh hoặc GIF động (GIF, PNG, JPG, WebP, AVIF, SVG).");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg("Ảnh / GIF Banner tối đa 20 MB.");
      return;
    }
    setErrorMsg("");
    setBannerImgFailed(false);
    setSelectedBannerFile(file);
    if (localBannerPreview) URL.revokeObjectURL(localBannerPreview);
    setLocalBannerPreview(URL.createObjectURL(file));
  };

  const handleClearBannerMedia = () => {
    setSelectedBannerFile(null);
    if (localBannerPreview) URL.revokeObjectURL(localBannerPreview);
    setLocalBannerPreview("");
    setBannerUrlInput("");
    setBannerPositionY(50);
    setBannerImgFailed(false);
  };

  const handleSelectAvatarFile = (file: File | null) => {
    if (!file) return;
    if (file.type === "image/gif" || /\.gif$/i.test(file.name)) {
      setErrorMsg(
        "Ảnh đại diện chỉ hỗ trợ ảnh tĩnh (PNG, JPG, WebP, AVIF, BMP, SVG), không hỗ trợ ảnh GIF. Bạn có thể dùng ảnh GIF cho phần Banner!",
      );
      return;
    }
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Vui lòng chọn tệp ảnh tĩnh (PNG, JPG, WebP, AVIF, BMP, SVG).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg("Ảnh đại diện tối đa 10 MB.");
      return;
    }
    setErrorMsg("");
    setSelectedFile(file);
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(URL.createObjectURL(file));
  };

  const handleResetMinecraftHead = () => {
    setSelectedFile(null);
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview("");
    setAvatarUrlInput("");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile?.isMe) return;
    setSaving(true);
    setErrorMsg("");
    setNotice("");

    try {
      let nextAvatarUrl = avatarUrlInput.trim();
      if (!selectedFile && nextAvatarUrl && /\.gif(\?|#|$)/i.test(nextAvatarUrl)) {
        throw new Error(
          "Ảnh đại diện chỉ hỗ trợ ảnh tĩnh, không hỗ trợ ảnh GIF. Hãy dùng ảnh GIF cho phần Banner.",
        );
      }
      if (selectedFile) {
        const upRes = await fetch("/api/profile/avatar/upload", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": selectedFile.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(selectedFile.name),
          },
          body: selectedFile,
        });
        const upData = await upRes.json().catch(() => ({}));
        if (!upRes.ok) {
          throw new Error(upData?.error?.message || "Tải ảnh đại diện thất bại.");
        }
        nextAvatarUrl = upData.avatarUrl;
      }

      let nextBannerUrl = bannerUrlInput.trim();
      if (selectedBannerFile) {
        const bnRes = await fetch("/api/profile/banner/upload", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": selectedBannerFile.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(selectedBannerFile.name),
          },
          body: selectedBannerFile,
        });
        const bnData = await bnRes.json().catch(() => ({}));
        if (!bnRes.ok) {
          throw new Error(bnData?.error?.message || "Tải ảnh / GIF Banner thất bại.");
        }
        nextBannerUrl = bnData.bannerUrl;
      }

      const saveRes = await fetch("/api/profile/update", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          title: title.trim(),
          bio: bio.trim(),
          discord: discord.trim(),
          avatarUrl: nextAvatarUrl,
          avatarFrame: "none",
          bannerTheme,
          bannerUrl: nextBannerUrl,
          bannerPositionY,
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) {
        throw new Error(saveData?.error?.message || "Không lưu được hồ sơ.");
      }

      if (saveData.user) updateUserLocal(saveData.user);
      if (saveData.profile) {
        setProfile(saveData.profile);
        syncFormFromProfile(saveData.profile);
      }
      setNotice("Đã cập nhật ảnh đại diện và giới thiệu bản thân thành công!");
      loadCommunity();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cập nhật hồ sơ thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const previewAvatarUrl = useMemo(() => {
    if (!editing || !profile?.isMe) return profile?.avatarUrl || "";
    if (localPreview) return localPreview;
    return avatarUrlInput.trim();
  }, [editing, profile, localPreview, avatarUrlInput]);

  const previewBannerUrl = useMemo(() => {
    if (!editing || !profile?.isMe) return profile?.bannerUrl || "";
    if (localBannerPreview) return localBannerPreview;
    return bannerUrlInput.trim();
  }, [editing, profile, localBannerPreview, bannerUrlInput]);

  const previewBannerPosY =
    editing && profile?.isMe
      ? bannerPositionY
      : typeof profile?.bannerPositionY === "number"
        ? profile.bannerPositionY
        : 50;

  useEffect(() => {
    setBannerImgFailed(false);
  }, [previewBannerUrl]);

  const isBannerGif = useMemo(() => {
    if (editing && selectedBannerFile) {
      return (
        selectedBannerFile.type === "image/gif" ||
        selectedBannerFile.name.toLowerCase().endsWith(".gif")
      );
    }
    return /\.gif(\?|#|$)/i.test(previewBannerUrl);
  }, [editing, selectedBannerFile, previewBannerUrl]);

  const hasVisibleCustomBanner = Boolean(previewBannerUrl && !bannerImgFailed);

  const previewBanner = editing && profile?.isMe ? bannerTheme : profile?.bannerTheme || "obsidian";
  const previewName =
    editing && profile?.isMe
      ? displayName.trim() || profile.username
      : profile?.displayName || profile?.username || "";
  const previewTitle = editing && profile?.isMe ? title.trim() : profile?.title || "";
  const previewBio = editing && profile?.isMe ? bio.trim() : profile?.bio || "";
  const previewDiscord = editing && profile?.isMe ? discord.trim() : profile?.discord || "";

  return (
    <main className="page pf-shell" id="main">
      {!targetUsername && (
        <section className="pf-guest-card">
          <div>
            <p className="eyebrow" style={{ marginBottom: 6 }}>
              <i /> Hồ sơ thành viên JellyVale
            </p>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 3.2vw, 2.2rem)" }}>
              Tạo hồ sơ cá nhân của bạn
            </h1>
            <p style={{ color: "hsl(var(--text-muted))", margin: "8px 0 0", maxWidth: "56ch" }}>
              Đăng nhập tài khoản Minecraft để tải ảnh đại diện, đặt ảnh bìa / GIF Banner và viết
              đôi dòng giới thiệu bản thân với cộng đồng JellyVale.
            </p>
          </div>
          <Link className="cf-btn-primary lp-btn-lg" to="/login?next=%2Fprofile">
            Đăng nhập để chỉnh sửa hồ sơ
          </Link>
        </section>
      )}

      {loading && (
        <section className="pf-section-card">
          <p style={{ margin: 0, color: "hsl(var(--text-muted))" }}>Đang tải hồ sơ...</p>
        </section>
      )}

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

      {profile && !loading && (
        <>
          {/* HERO PROFILE CARD (LIVE PREVIEW WHEN EDITING) */}
          <section className="pf-hero-card">
            <div
              className={`pf-banner ${hasVisibleCustomBanner ? "has-custom-media" : ""}`}
              data-theme={previewBanner}
            >
              {hasVisibleCustomBanner ? (
                <img
                  className="pf-banner-img"
                  src={previewBannerUrl}
                  alt={`Ảnh bìa của ${previewName}`}
                  style={{ objectPosition: `50% ${previewBannerPosY}%` }}
                  onError={() => setBannerImgFailed(true)}
                />
              ) : (
                <div className="pf-banner-grid" aria-hidden="true" />
              )}
              {hasVisibleCustomBanner && isBannerGif && (
                <span className="pf-banner-gif-badge">✦ GIF BANNER</span>
              )}
            </div>

            <div className="pf-hero-body">
              <div className="pf-avatar-anchor">
                <ProfileAvatar
                  username={profile.username}
                  avatarUrl={previewAvatarUrl}
                  size="lg"
                />
              </div>

              <div className="pf-identity">
                <div className="pf-name-row">
                  <h1 className="pf-display-name">{previewName}</h1>
                  <span className="pf-handle">@{profile.username}</span>
                  <span className={`pf-role-badge ${profile.role === "admin" ? "is-admin" : ""}`}>
                    {profile.role === "admin" ? "ADMIN" : "USER"}
                  </span>
                  {previewTitle && <span className="pf-title-pill">✦ {previewTitle}</span>}
                </div>

                <p className={`pf-bio-text ${previewBio ? "" : "pf-bio-empty"}`}>
                  {previewBio ||
                    (profile.isMe
                      ? "Bạn chưa viết giới thiệu bản thân. Hãy thêm vài dòng bên dưới để mọi người biết thêm về bạn!"
                      : "Thành viên này chưa viết lời giới thiệu.")}
                </p>

                <div className="pf-meta-row">
                  {previewDiscord && (
                    <span className="pf-meta-chip">
                      💬 Discord: <strong>{previewDiscord}</strong>
                    </span>
                  )}
                  <span className="pf-meta-chip">
                    🗓 Tham gia: <strong>{formatDateVi(profile.createdAt)}</strong>
                  </span>
                </div>
              </div>

              <div className="pf-hero-actions">
                {profile.isMe ? (
                  <button
                    type="button"
                    className={editing ? "cf-btn-ghost" : "cf-btn-primary"}
                    onClick={() => {
                      if (editing) {
                        syncFormFromProfile(profile);
                        setEditing(false);
                      } else {
                        setEditing(true);
                      }
                    }}
                  >
                    {editing ? "✕ Đóng trình chỉnh sửa" : "✎ Chỉnh sửa hồ sơ"}
                  </button>
                ) : (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Link
                      className="cf-btn-primary"
                      to={
                        user
                          ? `/chat?dm=${encodeURIComponent(profile.username)}`
                          : `/login?next=${encodeURIComponent(`/chat?dm=${profile.username}`)}`
                      }
                    >
                      💬 Nhắn tin riêng
                    </Link>
                    {user && (
                      <Link className="cf-btn-ghost" to="/profile">
                        ← Về hồ sơ của tôi
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="pf-stats-strip">
              <div className="pf-stat-card">
                <strong>{profile.stats.memoriesCount}</strong>
                <span>Kỷ niệm đã đăng</span>
              </div>
              <div className="pf-stat-card">
                <strong>♥ {profile.stats.totalLikesReceived}</strong>
                <span>Lượt tim nhận được</span>
              </div>
              <div className="pf-stat-card">
                <strong>{profile.stats.inventoryCount}</strong>
                <span>Vật phẩm trong túi</span>
              </div>
              {profile.isMe && user && (
                <div className="pf-stat-card">
                  <strong style={{ color: "hsl(var(--accent-text))" }}>
                    {formatCoin(user.balance)} Coin
                  </strong>
                  <span>Số dư hiện tại</span>
                </div>
              )}
            </div>
          </section>

          {/* PROFILE EDITOR PANEL */}
          {profile.isMe && editing && (
            <form className="pf-editor-card" onSubmit={handleSaveProfile}>
              <div className="pf-editor-header">
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.2rem" }}>
                    Cập nhật Ảnh đại diện &amp; Giới thiệu bản thân
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                    Mọi thay đổi đều hiển thị xem trước trực tiếp trên thẻ hồ sơ phía trên.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="cf-btn-ghost"
                    onClick={() => {
                      syncFormFromProfile(profile);
                      setNotice("");
                      setErrorMsg("");
                    }}
                  >
                    Hoàn tác
                  </button>
                  <button type="submit" className="cf-btn-primary" disabled={saving}>
                    {saving ? "Đang lưu..." : "💾 Lưu hồ sơ"}
                  </button>
                </div>
              </div>

              <div className="pf-editor-grid">
                {/* LEFT: AVATAR UPLOADER */}
                <div className="pf-avatar-editor-box">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: "0.92rem" }}>Ảnh đại diện</strong>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={`jv-chip ${avatarMode === "file" ? "is-active" : ""}`}
                        onClick={() => setAvatarMode("file")}
                      >
                        📁 Tải ảnh
                      </button>
                      <button
                        type="button"
                        className={`jv-chip ${avatarMode === "url" ? "is-active" : ""}`}
                        onClick={() => setAvatarMode("url")}
                      >
                        🔗 Link ảnh
                      </button>
                    </div>
                  </div>

                  {avatarMode === "file" ? (
                    <div
                      className={`pf-dropzone ${dragOver ? "is-dragover" : ""}`}
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        const f = e.dataTransfer.files?.[0] || null;
                        handleSelectAvatarFile(f);
                      }}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/avif,image/bmp,image/svg+xml"
                        hidden
                        onChange={(e) => handleSelectAvatarFile(e.target.files?.[0] || null)}
                      />
                      <div style={{ fontSize: "1.6rem", marginBottom: 4 }}>🖼️</div>
                      <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                        {selectedFile ? selectedFile.name : "Kéo thả hoặc bấm để chọn ảnh"}
                      </div>
                      <div style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))", marginTop: 4 }}>
                        Chỉ ảnh tĩnh: PNG, JPG, WebP, AVIF, SVG · tối đa 10 MB
                      </div>
                    </div>
                  ) : (
                    <label className="pf-label">
                      <span>URL ảnh đại diện (https://...)</span>
                      <input
                        className="pf-input"
                        type="url"
                        placeholder="https://example.com/my-avatar.png"
                        value={avatarUrlInput}
                        onChange={(e) => {
                          setSelectedFile(null);
                          if (localPreview) URL.revokeObjectURL(localPreview);
                          setLocalPreview("");
                          setAvatarUrlInput(e.target.value);
                        }}
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    className="cf-btn-ghost"
                    style={{ width: "100%", justifyContent: "center", fontSize: "0.82rem" }}
                    onClick={handleResetMinecraftHead}
                  >
                    🧱 Dùng ảnh đầu Minecraft mặc định
                  </button>

                  {/* BANNER GIF / IMAGE UPLOADER */}
                  <div className="pf-banner-editor-box">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "0.88rem" }}>Ảnh bìa / GIF Banner</strong>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className={`jv-chip ${bannerMode === "file" ? "is-active" : ""}`}
                          onClick={() => setBannerMode("file")}
                        >
                          🎞️ Tải GIF / Ảnh
                        </button>
                        <button
                          type="button"
                          className={`jv-chip ${bannerMode === "url" ? "is-active" : ""}`}
                          onClick={() => setBannerMode("url")}
                        >
                          🔗 Link GIF
                        </button>
                      </div>
                    </div>

                    {bannerMode === "file" ? (
                      <div
                        className={`pf-dropzone ${bannerDragOver ? "is-dragover" : ""}`}
                        onClick={() => bannerFileInputRef.current?.click()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setBannerDragOver(true);
                        }}
                        onDragLeave={() => setBannerDragOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setBannerDragOver(false);
                          const f = e.dataTransfer.files?.[0] || null;
                          handleSelectBannerFile(f);
                        }}
                      >
                        <input
                          ref={bannerFileInputRef}
                          type="file"
                          accept="image/gif,image/webp,image/png,image/jpeg,image/avif,image/*"
                          hidden
                          onChange={(e) => handleSelectBannerFile(e.target.files?.[0] || null)}
                        />
                        <div style={{ fontSize: "1.4rem", marginBottom: 3 }}>🎞️</div>
                        <div style={{ fontWeight: 700, fontSize: "0.84rem" }}>
                          {selectedBannerFile
                            ? selectedBannerFile.name
                            : "Chọn ảnh GIF động hoặc ảnh bìa"}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))", marginTop: 3 }}>
                          Hỗ trợ GIF động, WebP động, PNG, JPG · tối đa 20 MB
                        </div>
                      </div>
                    ) : (
                      <label className="pf-label">
                        <span>URL ảnh GIF / Banner (https://...)</span>
                        <input
                          className="pf-input"
                          type="url"
                          placeholder="https://media.giphy.com/.../banner.gif"
                          value={bannerUrlInput}
                          onChange={(e) => {
                            setSelectedBannerFile(null);
                            if (localBannerPreview) URL.revokeObjectURL(localBannerPreview);
                            setLocalBannerPreview("");
                            setBannerImgFailed(false);
                            setBannerUrlInput(e.target.value);
                          }}
                        />
                      </label>
                    )}

                    {hasVisibleCustomBanner && (
                      <>
                        <div className="pf-banner-mini-preview">
                          <img
                            src={previewBannerUrl}
                            alt="Xem trước Banner"
                            style={{ objectPosition: `50% ${bannerPositionY}%` }}
                          />
                        </div>

                        <div className="pf-pos-control">
                          <label className="pf-pos-header" htmlFor="pf-banner-pos-y">
                            <span>↕ Căn vị trí trên / dưới</span>
                            <span className="pf-counter">{bannerPositionY}%</span>
                          </label>
                          <input
                            id="pf-banner-pos-y"
                            className="pf-pos-slider"
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={bannerPositionY}
                            onChange={(e) => setBannerPositionY(Number(e.target.value))}
                          />
                          <div className="pf-pos-presets">
                            <button
                              type="button"
                              className={`jv-chip ${bannerPositionY === 0 ? "is-active" : ""}`}
                              onClick={() => setBannerPositionY(0)}
                            >
                              ⬆ Trên (0%)
                            </button>
                            <button
                              type="button"
                              className={`jv-chip ${bannerPositionY === 50 ? "is-active" : ""}`}
                              onClick={() => setBannerPositionY(50)}
                            >
                              ◎ Giữa (50%)
                            </button>
                            <button
                              type="button"
                              className={`jv-chip ${bannerPositionY === 100 ? "is-active" : ""}`}
                              onClick={() => setBannerPositionY(100)}
                            >
                              ⬇ Dưới (100%)
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {(previewBannerUrl || selectedBannerFile) && (
                      <button
                        type="button"
                        className="cf-btn-ghost"
                        style={{ width: "100%", justifyContent: "center", fontSize: "0.8rem" }}
                        onClick={handleClearBannerMedia}
                      >
                        🎨 Gỡ ảnh/GIF, dùng lại màu nền bìa
                      </button>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: "0.84rem", fontWeight: 700, marginBottom: 8 }}>
                      Màu nền bìa (khi không dùng ảnh/GIF)
                    </div>
                    <div className="pf-theme-swatches">
                      {BANNER_THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`pf-theme-btn ${bannerTheme === t.id ? "is-active" : ""}`}
                          onClick={() => setBannerTheme(t.id)}
                        >
                          <span className="pf-theme-dot" style={{ background: t.swatch }} />
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* RIGHT: BIO & DETAILS */}
                <div className="pf-field-grid">
                  <div className="pf-field-row-2">
                    <label className="pf-label">
                      <span className="pf-label-head">
                        <span>Tên hiển thị (Nickname)</span>
                        <span className="pf-counter">{displayName.length}/40</span>
                      </span>
                      <input
                        className="pf-input"
                        type="text"
                        maxLength={40}
                        placeholder={profile.username}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                      />
                    </label>

                    <label className="pf-label">
                      <span className="pf-label-head">
                        <span>Danh hiệu / Trạng thái</span>
                        <span className="pf-counter">{title.length}/48</span>
                      </span>
                      <input
                        className="pf-input"
                        type="text"
                        maxLength={48}
                        placeholder="VD: Builder Spawn, Thợ Săn Rương..."
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="pf-label">
                    <span className="pf-label-head">
                      <span>Giới thiệu bản thân</span>
                      <span className="pf-counter">{bio.length}/500</span>
                    </span>
                    <textarea
                      className="pf-textarea"
                      maxLength={500}
                      placeholder="Chia sẻ sở thích chơi Minecraft, công trình yêu thích, guild/clan hoặc lời chào tới mọi người trên JellyVale..."
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                    />
                  </label>

                  <label className="pf-label">
                    <span className="pf-label-head">
                      <span>Discord / Liên hệ (tùy chọn)</span>
                      <span className="pf-counter">{discord.length}/64</span>
                    </span>
                    <input
                      className="pf-input"
                      type="text"
                      maxLength={64}
                      placeholder="VD: @steve_jellyvale"
                      value={discord}
                      onChange={(e) => setDiscord(e.target.value)}
                    />
                  </label>
                </div>
              </div>
            </form>
          )}

          {/* USER'S POSTED MEMORIES */}
          <section className="pf-section-card">
            <div className="pf-section-head">
              <div>
                <h2 style={{ margin: 0, fontSize: "1.15rem" }}>
                  Kỷ niệm của {profile.displayName || profile.username}
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "hsl(var(--text-muted))" }}>
                  Ảnh và video đã đăng lên Phòng Trưng Bày Kỷ Niệm
                </p>
              </div>
              <Link className="cf-btn-ghost" to="/memories">
                Mở Phòng Trưng Bày →
              </Link>
            </div>

            {profile.memories.length === 0 ? (
              <p style={{ margin: 0, color: "hsl(var(--text-muted))", fontSize: "0.9rem" }}>
                Chưa có kỷ niệm nào được đăng.
              </p>
            ) : (
              <div className="pf-memories-mini-grid">
                {profile.memories.map((m) => (
                  <Link key={m.id} to="/memories" className="pf-mem-tile">
                    <div className="pf-mem-thumb">
                      {m.mediaType === "video" ? (
                        <video src={m.mediaUrl} muted playsInline preload="metadata" />
                      ) : m.mediaType === "embed" ? (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "grid",
                            placeItems: "center",
                            color: "#fff",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                          }}
                        >
                          ▶ Video nhúng
                        </div>
                      ) : (
                        <img src={m.mediaUrl} alt={m.title} loading="lazy" />
                      )}
                      <span className="pf-mem-thumb-badge">♥ {m.likesCount}</span>
                    </div>
                    <div className="pf-mem-tile-body">
                      <h3 className="pf-mem-tile-title">{m.title}</h3>
                      <div className="pf-mem-tile-meta">
                        <span>Khung {m.frameStyle}</span>
                        <span>{formatDateVi(m.createdAt)}</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* COMMUNITY MEMBERS DIRECTORY */}
      {community.length > 0 && (
        <section className="pf-section-card">
          <div className="pf-section-head">
            <div>
              <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Cộng đồng JellyVale</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "hsl(var(--text-muted))" }}>
                Bấm vào thành viên để ghé thăm trang cá nhân và xem ảnh kỷ niệm
              </p>
            </div>
            <span className="pf-meta-chip">
              👥 <strong>{community.length}</strong> hồ sơ
            </span>
          </div>

          <div className="pf-community-grid">
            {community.map((member) => {
              const isCurrent =
                profile && member.username.toLowerCase() === profile.username.toLowerCase();
              return (
                <Link
                  key={member.username}
                  to={`/profile/${encodeURIComponent(member.username)}`}
                  className={`pf-member-card ${isCurrent ? "is-current" : ""}`}
                >
                  <ProfileAvatar
                    username={member.username}
                    avatarUrl={member.avatarUrl}
                    size="sm"
                  />
                  <div className="pf-member-info">
                    <span className="pf-member-name">
                      {member.displayName || member.username}
                    </span>
                    <span className="pf-member-sub">
                      @{member.username}
                      {member.title ? ` · ${member.title}` : ""}
                    </span>
                    <span className="pf-member-bio">
                      {member.bio || `${member.memoriesCount} kỷ niệm · ♥ ${member.totalLikesReceived}`}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}

