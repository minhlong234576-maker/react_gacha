import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";

interface BuildAppEntry {
  id: number;
  jobId: string;
  applicant: string;
  applicantDisplayName: string;
  applicantAvatarUrl: string;
  note: string;
  status: "pending" | "accepted" | "rejected";
  payoutAmount: number;
  createdAt: number;
}

interface BuildJob {
  id: string;
  owner: string;
  ownerProfile: {
    username: string;
    displayName: string;
    avatarUrl: string;
    role: "admin" | "user";
  };
  title: string;
  description: string;
  blueprintUrl: string;
  budget: number;
  maxBuilders: number;
  locationHint: string;
  status: "open" | "in_progress" | "completed" | "cancelled";
  acceptedCount: number;
  applications: BuildAppEntry[];
  payoutSummary: Array<{ username: string; amount: number }>;
  createdAt: number;
  completedAt: number;
}

const STATUS_LABEL: Record<BuildJob["status"], string> = {
  open: "Đang tuyển thợ",
  in_progress: "Đang thi công",
  completed: "Đã hoàn thành",
  cancelled: "Đã hủy",
};

function mcHead(username: string, size = 48) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(username || "Steve")}/${size}`;
}

export function BuildersPage() {
  const { user, updateUserLocal } = useApp();

  const [jobs, setJobs] = useState<BuildJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<"all" | BuildJob["status"]>("all");
  const [search, setSearch] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [notice, setNotice] = useState("");

  // Post blueprint composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [budgetInput, setBudgetInput] = useState("25000");
  const [maxBuildersInput, setMaxBuildersInput] = useState("2");
  const [locationHint, setLocationHint] = useState("");
  const [description, setDescription] = useState("");
  const [blueprintMode, setBlueprintMode] = useState<"file" | "url">("file");
  const [blueprintUrlInput, setBlueprintUrlInput] = useState("");
  const [blueprintFile, setBlueprintFile] = useState<File | null>(null);
  const [blueprintPreview, setBlueprintPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Per-job apply note map
  const [applyNotes, setApplyNotes] = useState<Record<string, string>>({});
  const [busyJobId, setBusyJobId] = useState("");

  // Completion payout settlement modal
  const [settlingJob, setSettlingJob] = useState<BuildJob | null>(null);
  const [selectedBuilders, setSelectedBuilders] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [settlingBusy, setSettlingBusy] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState("");

  const loadJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/builders/jobs", { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    return () => {
      if (blueprintPreview) URL.revokeObjectURL(blueprintPreview);
    };
  }, [blueprintPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxUrl("");
        setSettlingJob(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const replaceJob = (updated: BuildJob) => {
    setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
  };

  const handleSelectBlueprintFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Bản thiết kế chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WebP, GIF, AVIF, SVG).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("Ảnh bản thiết kế tối đa 15 MB.");
      return;
    }
    setErrorMsg("");
    setBlueprintFile(file);
    if (blueprintPreview) URL.revokeObjectURL(blueprintPreview);
    setBlueprintPreview(URL.createObjectURL(file));
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    setSubmitting(true);
    setErrorMsg("");
    setNotice("");

    try {
      let nextUrl = blueprintUrlInput.trim();
      let nextFileName = "";
      if (blueprintMode === "file") {
        if (!blueprintFile) {
          throw new Error("Vui lòng chọn ảnh bản thiết kế nhà.");
        }
        const upRes = await fetch("/api/builders/upload", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": blueprintFile.type || "application/octet-stream",
            "X-File-Name": encodeURIComponent(blueprintFile.name || "blueprint.png"),
          },
          body: blueprintFile,
        });
        const upData = await upRes.json().catch(() => ({}));
        if (!upRes.ok) throw new Error(upData?.error?.message || "Tải bản thiết kế thất bại.");
        nextUrl = upData.blueprintUrl;
        nextFileName = upData.fileName || "";
      }

      const res = await fetch("/api/builders/jobs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          blueprintUrl: nextUrl,
          blueprintFile: nextFileName,
          budget: Number(budgetInput),
          maxBuilders: Number(maxBuildersInput),
          locationHint: locationHint.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không đăng được đơn thuê.");

      setJobs((prev) => [data.job as BuildJob, ...prev]);
      setTitle("");
      setDescription("");
      setLocationHint("");
      setBlueprintUrlInput("");
      setBlueprintFile(null);
      if (blueprintPreview) URL.revokeObjectURL(blueprintPreview);
      setBlueprintPreview("");
      setComposerOpen(false);
      setNotice("Đã đăng bản thiết kế thuê thợ xây thành công!");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không đăng được đơn thuê.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApply = async (jobId: string) => {
    if (!user) return;
    setBusyJobId(jobId);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/builders/jobs/${encodeURIComponent(jobId)}/apply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: applyNotes[jobId] || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không thể apply.");
      replaceJob(data.job);
      setNotice("Đã gửi đơn apply xây nhà! Chờ người thuê duyệt hoặc hoàn tất để nhận Coin.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể apply.");
    } finally {
      setBusyJobId("");
    }
  };

  const handleWithdraw = async (jobId: string) => {
    if (!user) return;
    setBusyJobId(jobId);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/builders/jobs/${encodeURIComponent(jobId)}/apply`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không thể hủy apply.");
      replaceJob(data.job);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể hủy apply.");
    } finally {
      setBusyJobId("");
    }
  };

  const handleDecision = async (jobId: string, appId: number, decision: "accepted" | "rejected") => {
    if (!user) return;
    setBusyJobId(jobId);
    setErrorMsg("");
    try {
      const res = await fetch(
        `/api/builders/jobs/${encodeURIComponent(jobId)}/applications/${appId}/decision`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không cập nhật được trạng thái thợ.");
      replaceJob(data.job);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không cập nhật được trạng thái thợ.");
    } finally {
      setBusyJobId("");
    }
  };

  const handleCancelJob = async (job: BuildJob) => {
    if (!user) return;
    if (!window.confirm(`Hủy đơn thuê "${job.title}"?`)) return;
    setBusyJobId(job.id);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/builders/jobs/${encodeURIComponent(job.id)}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không hủy được đơn.");
      replaceJob(data.job);
      setNotice("Đã hủy đơn thuê xây nhà.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không hủy được đơn.");
    } finally {
      setBusyJobId("");
    }
  };

  const openSettlementModal = (job: BuildJob) => {
    const accepted = job.applications
      .filter((a) => a.status === "accepted")
      .map((a) => a.applicant);
    const initial = accepted.length > 0 ? accepted : job.applications.slice(0, 1).map((a) => a.applicant);
    setSelectedBuilders(initial);
    setSplitMode("equal");
    const initAmounts: Record<string, string> = {};
    if (initial.length > 0) {
      const base = Math.floor(job.budget / initial.length);
      const rem = job.budget % initial.length;
      initial.forEach((u, idx) => {
        initAmounts[u] = String(idx === 0 ? base + rem : base);
      });
    }
    setCustomAmounts(initAmounts);
    setSettlingJob(job);
    setErrorMsg("");
  };

  const toggleBuilderForPayout = (username: string) => {
    if (!settlingJob) return;
    setSelectedBuilders((prev) => {
      const exists = prev.includes(username);
      const next = exists ? prev.filter((x) => x !== username) : [...prev, username];
      if (next.length > 0) {
        const base = Math.floor(settlingJob.budget / next.length);
        const rem = settlingJob.budget % next.length;
        const nextAmounts: Record<string, string> = {};
        next.forEach((u, idx) => {
          nextAmounts[u] = String(idx === 0 ? base + rem : base);
        });
        setCustomAmounts(nextAmounts);
      }
      return next;
    });
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !settlingJob || settlingBusy) return;
    if (selectedBuilders.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất 1 người thợ xây để trả Coin.");
      return;
    }

    setSettlingBusy(true);
    setErrorMsg("");
    try {
      const bodyPayload =
        splitMode === "custom"
          ? {
              payouts: selectedBuilders.map((u) => ({
                username: u,
                amount: Math.floor(Number(customAmounts[u] || 0)),
              })),
            }
          : { builders: selectedBuilders };

      const res = await fetch(
        `/api/builders/jobs/${encodeURIComponent(settlingJob.id)}/complete`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || "Không hoàn thành được đơn.");

      if (data.user) updateUserLocal(data.user);
      if (data.job) replaceJob(data.job);
      setSettlingJob(null);
      setNotice(
        `Đã hoàn thành "${settlingJob.title}"! Đã trừ ${formatCoin(data.totalPayout)} Coin và trả thưởng cho ${data.payouts?.length || 1} thợ xây.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Thanh toán thất bại.");
    } finally {
      setSettlingBusy(false);
    }
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (filterStatus !== "all" && j.status !== filterStatus) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.owner.toLowerCase().includes(q) ||
        j.description.toLowerCase().includes(q)
      );
    });
  }, [jobs, filterStatus, search]);

  const equalSharePreview = useMemo(() => {
    if (!settlingJob || !selectedBuilders.length) return {};
    const base = Math.floor(settlingJob.budget / selectedBuilders.length);
    const rem = settlingJob.budget % selectedBuilders.length;
    const out: Record<string, number> = {};
    selectedBuilders.forEach((u, idx) => {
      out[u] = idx === 0 ? base + rem : base;
    });
    return out;
  }, [settlingJob, selectedBuilders]);

  const customTotal = useMemo(() => {
    return selectedBuilders.reduce(
      (sum, u) => sum + Math.max(0, Math.floor(Number(customAmounts[u] || 0))),
      0,
    );
  }, [selectedBuilders, customAmounts]);

  return (
    <main className="page utl-shell" id="main">
      <section className="utl-hero">
        <div className="utl-hero-head">
          <div>
            <p className="eyebrow" style={{ marginBottom: 6 }}>
              <i /> Tiện ích JellyVale · Build Kiến Trúc &amp; Trả Thưởng Coin
            </p>
            <h1>🏗️ Build Kiến Trúc Theo Bản Thiết Kế</h1>
            <p style={{ color: "hsl(var(--text-muted))", margin: "8px 0 0", maxWidth: "64ch" }}>
              Đăng ảnh bản thiết kế nhà và mức thù lao Coin. Người chơi khác có thể{" "}
              <strong>apply nhận xây</strong> (1 hoặc nhiều thợ). Khi hoàn thành công trình, người
              thuê bấm <strong>Hoàn thành &amp; Trả Coin</strong> để trừ Coin trực tiếp từ mình và
              cộng vào tài khoản các thợ đã xây!
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="cf-btn-ghost" to="/music">
              🎵 Nghe nhạc
            </Link>
            {user ? (
              <button
                type="button"
                className="cf-btn-primary"
                onClick={() => {
                  setComposerOpen((v) => !v);
                  setErrorMsg("");
                }}
              >
                {composerOpen ? "✕ Đóng khung đăng thiết kế" : "+ Đăng bản thiết kế thuê xây"}
              </button>
            ) : (
              <Link className="cf-btn-primary" to="/login?next=%2Fbuilders">
                Đăng nhập để thuê / nhận xây
              </Link>
            )}
          </div>
        </div>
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

      {/* POST BLUEPRINT COMPOSER */}
      {composerOpen && user && (
        <form className="bld-composer" onSubmit={handleCreateJob}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Đăng bản thiết kế nhà cần thuê xây</h2>
            <span style={{ fontSize: "0.82rem", color: "hsl(var(--text-muted))" }}>
              Số dư hiện tại:{" "}
              <strong style={{ color: "hsl(var(--accent-text))" }}>
                {formatCoin(user.balance)} Coin
              </strong>
            </span>
          </div>

          <div className="bld-composer-grid">
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`jv-chip ${blueprintMode === "file" ? "is-active" : ""}`}
                  onClick={() => setBlueprintMode("file")}
                >
                  📁 Tải ảnh thiết kế
                </button>
                <button
                  type="button"
                  className={`jv-chip ${blueprintMode === "url" ? "is-active" : ""}`}
                  onClick={() => setBlueprintMode("url")}
                >
                  🔗 Dán link ảnh
                </button>
              </div>

              {blueprintMode === "file" ? (
                <div
                  className="pf-dropzone"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleSelectBlueprintFile(e.dataTransfer.files?.[0] || null);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => handleSelectBlueprintFile(e.target.files?.[0] || null)}
                  />
                  <div style={{ fontSize: "1.5rem", marginBottom: 4 }}>📐</div>
                  <div style={{ fontWeight: 700, fontSize: "0.86rem" }}>
                    {blueprintFile ? blueprintFile.name : "Chọn hoặc kéo thả ảnh bản thiết kế"}
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))", marginTop: 3 }}>
                    PNG, JPG, WebP, GIF · tối đa 15 MB
                  </div>
                </div>
              ) : (
                <label className="pf-label">
                  <span>URL ảnh bản thiết kế (https://...)</span>
                  <input
                    className="pf-input"
                    type="url"
                    required
                    placeholder="https://example.com/medieval-house.png"
                    value={blueprintUrlInput}
                    onChange={(e) => setBlueprintUrlInput(e.target.value)}
                  />
                </label>
              )}

              {(blueprintPreview || blueprintUrlInput.trim()) && (
                <div className="bld-blueprint-preview">
                  <img
                    src={blueprintMode === "file" ? blueprintPreview : blueprintUrlInput.trim()}
                    alt="Xem trước bản thiết kế"
                  />
                </div>
              )}
            </div>

            <div className="pf-field-grid">
              <label className="pf-label">
                <span>Tên công trình / Kiểu nhà</span>
                <input
                  className="pf-input"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  placeholder="VD: Biệt thự Gỗ Sồi 3 tầng phong cách Nhật Bản"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>

              <div className="pf-field-row-2">
                <label className="pf-label">
                  <span>Tổng thù lao trả khi xong (Coin)</span>
                  <input
                    className="pf-input"
                    type="number"
                    required
                    min={100}
                    max={100000000}
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                  />
                </label>

                <label className="pf-label">
                  <span>Số thợ xây cần tuyển (1 – 10 người)</span>
                  <input
                    className="pf-input"
                    type="number"
                    required
                    min={1}
                    max={10}
                    value={maxBuildersInput}
                    onChange={(e) => setMaxBuildersInput(e.target.value)}
                  />
                </label>
              </div>

              <label className="pf-label">
                <span>Vị trí / Tọa độ trong server (tùy chọn)</span>
                <input
                  className="pf-input"
                  type="text"
                  maxLength={100}
                  placeholder="VD: /warp lang_bac hoặc X: 420 Z: -180"
                  value={locationHint}
                  onChange={(e) => setLocationHint(e.target.value)}
                />
              </label>

              <label className="pf-label">
                <span>Mô tả chi tiết, vật liệu tự lo hay chủ cấp</span>
                <textarea
                  className="pf-textarea"
                  maxLength={1000}
                  placeholder="Ghi rõ kích thước lô đất, ai chuẩn bị nguyên liệu, yêu cầu nội thất hoặc thời hạn hoàn thành..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  onClick={() => setComposerOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="cf-btn-primary" disabled={submitting}>
                  {submitting ? "Đang đăng..." : "📐 Đăng bản thiết kế"}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* FILTER & SEARCH */}
      <div className="bld-filter-bar">
        <div className="jv-chip-row">
          {(["all", "open", "in_progress", "completed"] as const).map((st) => (
            <button
              key={st}
              type="button"
              className={`jv-chip ${filterStatus === st ? "is-active" : ""}`}
              onClick={() => setFilterStatus(st)}
            >
              {st === "all" ? `Tất cả (${jobs.length})` : STATUS_LABEL[st]}
            </button>
          ))}
        </div>

        <input
          className="pf-input"
          style={{ width: "min(280px, 100%)" }}
          type="search"
          placeholder="Tìm theo tên nhà hoặc chủ đơn..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* JOBS GRID */}
      {loading ? (
        <p style={{ color: "hsl(var(--text-muted))" }}>Đang tải danh sách bản thiết kế...</p>
      ) : filteredJobs.length === 0 ? (
        <section className="pf-section-card">
          <p style={{ margin: 0, color: "hsl(var(--text-muted))" }}>
            Chưa có bản thiết kế thuê xây nhà nào. Hãy là người đầu tiên đăng đơn thuê!
          </p>
        </section>
      ) : (
        <div className="bld-jobs-grid">
          {filteredJobs.map((job) => {
            const isOwner =
              Boolean(user) && job.owner.toLowerCase() === user?.username.toLowerCase();
            const myApp = user
              ? job.applications.find(
                  (a) => a.applicant.toLowerCase() === user.username.toLowerCase(),
                )
              : undefined;
            const isFinished = job.status === "completed" || job.status === "cancelled";

            return (
              <article key={job.id} className="bld-job-card">
                <div className="bld-job-media" onClick={() => setLightboxUrl(job.blueprintUrl)}>
                  <img src={job.blueprintUrl} alt={job.title} loading="lazy" />
                  <span className="bld-status-pill" data-status={job.status}>
                    {STATUS_LABEL[job.status]}
                  </span>
                  <span className="bld-budget-pill">💰 {formatCoin(job.budget)} Coin</span>
                </div>

                <div className="bld-job-body">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
                    <Link
                      to={`/profile/${encodeURIComponent(job.owner)}`}
                      style={{ fontWeight: 700, color: "inherit", textDecoration: "none" }}
                    >
                      Chủ đơn: @{job.ownerProfile.displayName || job.owner}
                    </Link>
                    <span>
                      👷 {job.acceptedCount}/{job.maxBuilders} thợ
                    </span>
                  </div>

                  <h2 className="bld-job-title">{job.title}</h2>
                  {job.locationHint && (
                    <div style={{ fontSize: "0.78rem", color: "hsl(var(--accent-text))", fontWeight: 700 }}>
                      📍 {job.locationHint}
                    </div>
                  )}
                  {job.description && <p className="bld-job-desc">{job.description}</p>}

                  {/* COMPLETED PAYOUT RECEIPT */}
                  {job.status === "completed" && job.payoutSummary.length > 0 && (
                    <div className="bld-receipt-box">
                      <strong>✅ Đã hoàn thành &amp; trả thưởng Coin:</strong>
                      {job.payoutSummary.map((p) => (
                        <div key={p.username} className="bld-payout-line">
                          <Link
                            to={`/profile/${encodeURIComponent(p.username)}`}
                            style={{ fontWeight: 700, color: "inherit" }}
                          >
                            @{p.username}
                          </Link>
                          <strong style={{ color: "#10b981" }}>+{formatCoin(p.amount)} Coin</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bld-apps-box">
                  {/* NON-OWNER APPLY ACTIONS */}
                  {!isOwner && !isFinished && user && (
                    <div style={{ display: "grid", gap: 8 }}>
                      {myApp ? (
                        <div className="bld-app-row">
                          <div className="bld-app-top">
                            <span style={{ fontSize: "0.82rem", fontWeight: 700 }}>
                              {myApp.status === "accepted"
                                ? "✅ Bạn đã được nhận xây công trình này"
                                : myApp.status === "rejected"
                                  ? "❌ Đơn ứng tuyển bị từ chối"
                                  : "⏳ Đã gửi đơn apply (đang chờ duyệt)"}
                            </span>
                            {myApp.status === "pending" && (
                              <button
                                type="button"
                                className="cf-btn-ghost"
                                style={{ padding: "3px 9px", fontSize: "0.74rem" }}
                                disabled={busyJobId === job.id}
                                onClick={() => handleWithdraw(job.id)}
                              >
                                Rút đơn
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <input
                            className="pf-input"
                            style={{ flex: "1 1 170px", padding: "7px 10px", fontSize: "0.82rem" }}
                            type="text"
                            maxLength={200}
                            placeholder="Lời nhắn khi apply (kinh nghiệm, thời gian rảnh)..."
                            value={applyNotes[job.id] || ""}
                            onChange={(e) =>
                              setApplyNotes((prev) => ({ ...prev, [job.id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="cf-btn-primary"
                            style={{ padding: "7px 12px", fontSize: "0.82rem" }}
                            disabled={busyJobId === job.id}
                            onClick={() => handleApply(job.id)}
                          >
                            ✋ Apply xây nhà
                          </button>
                        </div>
                      )}

                      <Link
                        className="cf-btn-ghost"
                        style={{ justifyContent: "center", fontSize: "0.78rem", padding: "5px 10px" }}
                        to={`/chat?dm=${encodeURIComponent(job.owner)}`}
                      >
                        💬 Nhắn riêng với @{job.owner}
                      </Link>
                    </div>
                  )}

                  {/* APPLICANTS LIST */}
                  <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "hsl(var(--text-muted))" }}>
                    Danh sách người apply ({job.applications.length})
                  </div>

                  {job.applications.length === 0 ? (
                    <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                      Chưa có thợ xây nào apply.
                    </div>
                  ) : (
                    job.applications.map((app) => (
                      <div key={app.id} className="bld-app-row">
                        <div className="bld-app-top">
                          <Link
                            to={`/profile/${encodeURIComponent(app.applicant)}`}
                            className="bld-app-user"
                          >
                            <img
                              src={app.applicantAvatarUrl || mcHead(app.applicant, 48)}
                              alt={app.applicant}
                            />
                            <span>{app.applicantDisplayName || app.applicant}</span>
                          </Link>

                          <span style={{ fontSize: "0.72rem", fontWeight: 700, color: app.status === "accepted" ? "#10b981" : app.status === "rejected" ? "#ef4444" : "hsl(var(--text-muted))" }}>
                            {app.status === "accepted"
                              ? app.payoutAmount > 0
                                ? `Đã nhận +${formatCoin(app.payoutAmount)} Coin`
                                : "Đã nhận xây"
                              : app.status === "rejected"
                                ? "Từ chối"
                                : "Chờ duyệt"}
                          </span>
                        </div>

                        {app.note && (
                          <div style={{ fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
                            “{app.note}”
                          </div>
                        )}

                        {isOwner && !isFinished && (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {app.status !== "accepted" && (
                              <button
                                type="button"
                                className="jv-chip is-active"
                                style={{ padding: "3px 9px", fontSize: "0.74rem" }}
                                disabled={busyJobId === job.id}
                                onClick={() => handleDecision(job.id, app.id, "accepted")}
                              >
                                ✓ Nhận thợ
                              </button>
                            )}
                            {app.status !== "rejected" && (
                              <button
                                type="button"
                                className="jv-chip"
                                style={{ padding: "3px 9px", fontSize: "0.74rem" }}
                                disabled={busyJobId === job.id}
                                onClick={() => handleDecision(job.id, app.id, "rejected")}
                              >
                                ✕ Từ chối
                              </button>
                            )}
                            <Link
                              className="jv-chip"
                              style={{ padding: "3px 9px", fontSize: "0.74rem", textDecoration: "none" }}
                              to={`/chat?dm=${encodeURIComponent(app.applicant)}`}
                            >
                              💬 Nhắn tin
                            </Link>
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {/* OWNER COMPLETION / CANCEL BAR */}
                  {isOwner && !isFinished && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                      <button
                        type="button"
                        className="cf-btn-primary"
                        style={{ flex: 1, justifyContent: "center", fontSize: "0.84rem" }}
                        disabled={job.applications.length === 0 || busyJobId === job.id}
                        title={
                          job.applications.length === 0
                            ? "Cần ít nhất 1 thợ apply để hoàn thành & trả Coin"
                            : "Xác nhận công trình xong & trả Coin cho 1 hoặc nhiều thợ"
                        }
                        onClick={() => openSettlementModal(job)}
                      >
                        ✅ Hoàn thành &amp; Trả {formatCoin(job.budget)} Coin
                      </button>
                      <button
                        type="button"
                        className="cf-btn-ghost"
                        style={{ padding: "7px 12px", fontSize: "0.8rem" }}
                        disabled={busyJobId === job.id}
                        onClick={() => handleCancelJob(job)}
                      >
                        Hủy đơn
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* COMPLETION & COIN SETTLEMENT MODAL */}
      {settlingJob && user && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Hoàn thành và trả thưởng Coin"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettlingJob(null);
          }}
        >
          <form className="chat-modal" onSubmit={handleConfirmComplete}>
            <div className="chat-modal-head">
              <h2>✅ Hoàn thành &amp; Trả thưởng Coin</h2>
              <button
                type="button"
                className="cf-btn-ghost"
                onClick={() => setSettlingJob(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: "0.86rem", color: "hsl(var(--text-muted))" }}>
              Công trình: <strong style={{ color: "hsl(var(--text-primary))" }}>{settlingJob.title}</strong>
              <br />
              Tổng thưởng sẽ trừ từ bạn:{" "}
              <strong style={{ color: "#facc15" }}>-{formatCoin(settlingJob.budget)} Coin</strong>{" "}
              (Số dư hiện tại: {formatCoin(user.balance)} Coin)
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className={`jv-chip ${splitMode === "equal" ? "is-active" : ""}`}
                onClick={() => setSplitMode("equal")}
              >
                ⚖️ Chia đều tự động
              </button>
              <button
                type="button"
                className={`jv-chip ${splitMode === "custom" ? "is-active" : ""}`}
                onClick={() => setSplitMode("custom")}
              >
                ✏️ Chia tùy chỉnh từng người
              </button>
            </div>

            <div style={{ fontSize: "0.8rem", fontWeight: 700 }}>
              Chọn 1 hoặc nhiều thợ nhận Coin ({selectedBuilders.length} đã chọn):
            </div>

            <div className="chat-user-list">
              {settlingJob.applications.map((app) => {
                const checked = selectedBuilders.includes(app.applicant);
                return (
                  <div key={app.id} className="bld-settle-row">
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBuilderForPayout(app.applicant)}
                      />
                      <img
                        src={app.applicantAvatarUrl || mcHead(app.applicant, 48)}
                        alt={app.applicant}
                        style={{ width: 26, height: 26, borderRadius: 7, objectFit: "cover" }}
                      />
                      <span style={{ fontWeight: 700, fontSize: "0.84rem" }}>
                        {app.applicantDisplayName || app.applicant}
                      </span>
                    </label>

                    {checked &&
                      (splitMode === "equal" ? (
                        <strong style={{ color: "#10b981", fontSize: "0.84rem" }}>
                          +{formatCoin(equalSharePreview[app.applicant] || 0)} Coin
                        </strong>
                      ) : (
                        <input
                          className="pf-input"
                          style={{ width: 120, padding: "5px 8px", fontSize: "0.82rem" }}
                          type="number"
                          min={1}
                          value={customAmounts[app.applicant] || ""}
                          onChange={(e) =>
                            setCustomAmounts((prev) => ({
                              ...prev,
                              [app.applicant]: e.target.value,
                            }))
                          }
                        />
                      ))}
                  </div>
                );
              })}
            </div>

            {splitMode === "custom" && (
              <div
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  color: customTotal === settlingJob.budget ? "#10b981" : "#ef4444",
                }}
              >
                Tổng đã chia: {formatCoin(customTotal)} / {formatCoin(settlingJob.budget)} Coin
              </div>
            )}

            <button
              type="submit"
              className="cf-btn-primary"
              disabled={
                settlingBusy ||
                selectedBuilders.length === 0 ||
                (splitMode === "custom" && customTotal !== settlingJob.budget)
              }
            >
              {settlingBusy
                ? "Đang chuyển Coin..."
                : `Xác nhận hoàn thành & trả ${formatCoin(settlingJob.budget)} Coin`}
            </button>
          </form>
        </div>
      )}

      {/* BLUEPRINT LIGHTBOX */}
      {lightboxUrl && (
        <div
          className="chat-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Xem bản thiết kế phóng to"
          onClick={() => setLightboxUrl("")}
        >
          <img src={lightboxUrl} alt="Bản thiết kế nhà" />
        </div>
      )}
    </main>
  );
}

