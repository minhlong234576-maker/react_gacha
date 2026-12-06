import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { UserState, useApp } from "../context/AppContext";
import { ChestVariant, JellyCase, RARITY_LABELS, Rarity, formatCoin } from "../data/jellyvale";

interface AdminOverview {
  stats: {
    online: boolean;
    state: string;
    onlinePlayers: number;
    maxPlayers: number;
    accountCount: number;
    playerList: string[];
  };
  directory: {
    opped: { name: string; level: number; uuid: string }[];
    lpStaff: { username: string; groups: string[] }[];
  };
  players: UserState[];
  cases: JellyCase[];
  auditLogs: {
    id: number;
    admin_username: string;
    action: string;
    target: string;
    detail: string;
    created_at: number;
  }[];
}

interface NexoCatalogItem {
  id: string;
  name: string;
  material: string;
  model: string;
  customModelData: string;
  pack: string;
  file: string;
}

interface NexoCatalogResponse {
  items: NexoCatalogItem[];
  packs: string[];
  totalFiles: number;
  fetchedAt: number;
}

type AdminTab = "cases" | "nexo" | "system";

const RARITY_OPTIONS: Rarity[] = [
  "consumer",
  "industrial",
  "milspec",
  "restricted",
  "classified",
  "covert",
];

const CHEST_VARIANTS: { id: ChestVariant; label: string }[] = [
  { id: "royal", label: "Hoàng gia (Vàng)" },
  { id: "ocean", label: "Đại dương (Xanh lam)" },
  { id: "nature", label: "Thiên nhiên (Lục)" },
  { id: "candy", label: "Kẹo ngọt (Hồng)" },
];

const inputStyle: React.CSSProperties = {
  padding: "8px 11px",
  borderRadius: 8,
  border: "1px solid hsl(var(--border-subtle))",
  background: "hsl(var(--surface-overlay))",
  color: "inherit",
  fontSize: "0.88rem",
  minWidth: 0,
};

const cardStyle: React.CSSProperties = {
  padding: 16,
  borderRadius: 12,
  background: "hsl(var(--surface-raised))",
  border: "1px solid hsl(var(--border-subtle))",
};

export function AdminPage() {
  const { user, setCases } = useApp();
  const [tab, setTab] = useState<AdminTab>("cases");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Nexo catalog state
  const [nexoCatalog, setNexoCatalog] = useState<NexoCatalogResponse | null>(null);
  const [nexoLoading, setNexoLoading] = useState(false);
  const [nexoSearch, setNexoSearch] = useState("");
  const [nexoPackFilter, setNexoPackFilter] = useState("all");
  const [quickPickQuery, setQuickPickQuery] = useState("");
  const [selectedNexoModel, setSelectedNexoModel] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  // Selected chest & editing state
  const [targetCaseId, setTargetCaseId] = useState("jelly-starter");
  const [editingPrice, setEditingPrice] = useState("");
  const [newItemId, setNewItemId] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemRarity, setNewItemRarity] = useState<Rarity>("restricted");
  const [newItemValue, setNewItemValue] = useState("15000");
  const [newItemChance, setNewItemChance] = useState("1");

  // Create chest form state
  const [showCreateCase, setShowCreateCase] = useState(false);
  const [newCaseName, setNewCaseName] = useState("");
  const [newCasePrice, setNewCasePrice] = useState("50000");
  const [newCaseVariant, setNewCaseVariant] = useState<ChestVariant>("royal");
  const [newCaseTag, setNewCaseTag] = useState("Tùy chỉnh");
  const [newCaseDesc, setNewCaseDesc] = useState("");
  const [newCaseInitId, setNewCaseInitId] = useState("");
  const [newCaseInitName, setNewCaseInitName] = useState("");

  // System / Console state
  const [consoleCmd, setConsoleCmd] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview", { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
      setData(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được dữ liệu quản trị.");
    }
  }, []);

  const loadNexoCatalog = useCallback(async (refresh = false) => {
    setNexoLoading(true);
    try {
      const res = await fetch(`/api/admin/nexo/items${refresh ? "?refresh=1" : ""}`, {
        credentials: "include",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
      setNexoCatalog(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách Nexo API.");
    } finally {
      setNexoLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      void loadOverview();
      void loadNexoCatalog(false);
    }
  }, [loadNexoCatalog, loadOverview, user?.role]);

  const activeEditCase = useMemo(
    () => data?.cases.find((c) => c.id === targetCaseId) || data?.cases[0] || null,
    [data?.cases, targetCaseId],
  );

  useEffect(() => {
    if (activeEditCase) {
      setEditingPrice(String(activeEditCase.price));
      if (targetCaseId !== activeEditCase.id) setTargetCaseId(activeEditCase.id);
    }
  }, [activeEditCase, targetCaseId]);

  const quickPickMatches = useMemo(() => {
    if (!nexoCatalog?.items.length) return [];
    const q = quickPickQuery.trim().toLowerCase();
    if (!q) return nexoCatalog.items.slice(0, 8);
    return nexoCatalog.items
      .filter(
        (it) =>
          it.id.toLowerCase().includes(q) ||
          it.name.toLowerCase().includes(q) ||
          it.model.toLowerCase().includes(q) ||
          it.pack.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [nexoCatalog, quickPickQuery]);

  const filteredNexoItems = useMemo(() => {
    if (!nexoCatalog?.items.length) return [];
    const q = nexoSearch.trim().toLowerCase();
    return nexoCatalog.items.filter((it) => {
      if (nexoPackFilter !== "all" && it.pack !== nexoPackFilter) return false;
      if (!q) return true;
      return (
        it.id.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.model.toLowerCase().includes(q) ||
        it.material.toLowerCase().includes(q)
      );
    });
  }, [nexoCatalog, nexoPackFilter, nexoSearch]);

  if (!user) {
    return <Navigate to="/login?next=%2Fadmin" replace />;
  }

  if (user.role !== "admin") {
    return (
      <main className="page narrow" id="main">
        <section style={{ ...cardStyle, border: "2px solid #ef4444", padding: 24 }}>
          <p className="eyebrow" style={{ color: "#ef4444" }}>
            <i /> 403 Forbidden
          </p>
          <h1 style={{ marginTop: 4 }}>Không có quyền truy cập</h1>
          <p style={{ color: "hsl(var(--text-muted))" }}>
            Tài khoản <strong>{user.username}</strong> hiện có quyền <strong>USER</strong> (nhóm:{" "}
            <code>{user.groups.join(", ")}</code>). Chỉ OP hoặc nhóm{" "}
            <code>admin / owner / developer</code> trên PikaMC mới vào được trang này.
          </p>
        </section>
      </main>
    );
  }

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 1500);
  };

  const applyNexoToAddForm = (item: NexoCatalogItem) => {
    setNewItemId(item.id);
    setNewItemName(item.name);
    setSelectedNexoModel(item.model);
    setQuickPickQuery("");
    setTab("cases");
  };

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/create", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCaseName,
        price: Number(newCasePrice),
        chestVariant: newCaseVariant,
        themeTag: newCaseTag,
        description: newCaseDesc,
        initialItem: newCaseInitId.trim()
          ? {
              item_id: newCaseInitId.trim(),
              name: newCaseInitName.trim() || newCaseInitId.trim(),
              rarity: "milspec",
              value: Math.max(1000, Math.round(Number(newCasePrice) * 0.9)),
              chance: 100,
            }
          : undefined,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi tạo rương mới.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    if (body.createdId) setTargetCaseId(body.createdId);
    setNotice(`Đã tạo rương mới "${newCaseName}" (${body.createdId}).`);
    setNewCaseName("");
    setNewCaseDesc("");
    setNewCaseInitId("");
    setNewCaseInitName("");
    setShowCreateCase(false);
  };

  const handleDeleteCase = async (caseItem: JellyCase) => {
    if (!window.confirm(`Xóa vĩnh viễn "${caseItem.name}" (${caseItem.id})?`)) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/delete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: caseItem.id }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Không thể xóa rương.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    if (body.cases?.[0]?.id) setTargetCaseId(body.cases[0].id);
    setNotice(`Đã xóa rương "${caseItem.name}".`);
  };

  const handleUpdateCasePrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEditCase) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/update", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: activeEditCase.id, price: Number(editingPrice) }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi cập nhật giá rương.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã lưu giá mới cho ${activeEditCase.name}.`);
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEditCase) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/add", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: activeEditCase.id,
        item_id: newItemId,
        name: newItemName,
        rarity: newItemRarity,
        value: Number(newItemValue),
        chance: Number(newItemChance),
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi thêm vật phẩm vào rương.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã thêm "${newItemName}" (${newItemId}) vào ${activeEditCase.name}.`);
    setNewItemId("");
    setNewItemName("");
    setSelectedNexoModel("");
  };

  const handleRemoveItem = async (caseId: string, itemId: string, itemName: string) => {
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/remove", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, item_id: itemId }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi xóa vật phẩm khỏi rương.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã xóa "${itemName}" khỏi ${caseId}.`);
  };

  const handleSendCommand = async (e: FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/command", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: consoleCmd }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi gửi lệnh.");
      return;
    }
    setConsoleCmd("");
    setData((prev) => (prev ? { ...prev, auditLogs: body.auditLogs } : prev));
    setNotice("Đã gửi lệnh tới console PikaMC.");
  };

  return (
    <main className="page" id="main">
      {/* Compact Header & KPI Strip */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <div>
          <p className="eyebrow" style={{ margin: 0, color: "#ef4444" }}>
            <i /> Admin Console · {user.username} ({user.isOp ? "OP" : user.groups.join(", ")})
          </p>
          <h1 style={{ margin: "2px 0 0", fontSize: "1.55rem" }}>Quản trị JellyVale</h1>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {data && (
            <>
              <span className="jv-chip" style={{ cursor: "default" }}>
                {data.stats.online ? "🟢" : "🔴"} {data.stats.onlinePlayers}/{data.stats.maxPlayers} online
              </span>
              <span className="jv-chip" style={{ cursor: "default" }}>
                AuthMe: {data.stats.accountCount}
              </span>
              <span className="jv-chip" style={{ cursor: "default" }}>
                Rương: {data.cases.length}
              </span>
            </>
          )}
          <button
            type="button"
            className="cf-btn-ghost"
            style={{ padding: "6px 12px", fontSize: "0.8rem" }}
            onClick={() => {
              void loadOverview();
              void loadNexoCatalog(true);
            }}
          >
            ↻ Đồng bộ
          </button>
        </div>
      </div>

      {/* 3 Minimalist Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {(
          [
            { id: "cases", label: `Rương & Vật phẩm (${data?.cases.length ?? 0})` },
            {
              id: "nexo",
              label: `Kho Nexo API (${nexoLoading ? "…" : nexoCatalog?.items.length ?? 0})`,
            },
            { id: "system", label: "Console & Hệ thống" },
          ] as { id: AdminTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? "cf-btn-primary" : "cf-btn-ghost"}
            style={{ padding: "8px 14px", fontSize: "0.86rem" }}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-info" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      )}

      {!data && !error && (
        <div style={{ ...cardStyle, textAlign: "center", color: "hsl(var(--text-muted))" }}>
          Đang tải bảng quản trị…
        </div>
      )}

      {data && tab === "cases" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 16,
            alignItems: "start",
          }}
        >
          {/* Left Column: Chest List + Create New Chest */}
          <section style={cardStyle}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Danh sách rương</h2>
              <button
                type="button"
                className={showCreateCase ? "cf-btn-ghost" : "cf-btn-primary"}
                style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                onClick={() => setShowCreateCase((v) => !v)}
              >
                {showCreateCase ? "Đóng" : "+ Rương mới"}
              </button>
            </div>

            {showCreateCase && (
              <form
                onSubmit={handleCreateCase}
                style={{
                  display: "grid",
                  gap: 8,
                  padding: 12,
                  marginBottom: 12,
                  borderRadius: 10,
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-strong))",
                }}
              >
                <strong style={{ fontSize: "0.86rem" }}>Tạo rương mới</strong>
                <input
                  type="text"
                  placeholder="Tên rương (vd: Rương Wukong 7★)"
                  value={newCaseName}
                  onChange={(e) => setNewCaseName(e.target.value)}
                  required
                  style={inputStyle}
                />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="number"
                    min={0}
                    placeholder="Giá (Coin)"
                    value={newCasePrice}
                    onChange={(e) => setNewCasePrice(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <select
                    value={newCaseVariant}
                    onChange={(e) => setNewCaseVariant(e.target.value as ChestVariant)}
                    style={inputStyle}
                  >
                    {CHEST_VARIANTS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Nhãn chủ đề (vd: Thần Thoại)"
                    value={newCaseTag}
                    onChange={(e) => setNewCaseTag(e.target.value)}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Mô tả ngắn"
                    value={newCaseDesc}
                    onChange={(e) => setNewCaseDesc(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                {nexoCatalog?.items.length ? (
                  <select
                    value={newCaseInitId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setNewCaseInitId(id);
                      const found = nexoCatalog.items.find((x) => x.id === id);
                      setNewCaseInitName(found ? found.name : "");
                    }}
                    style={inputStyle}
                  >
                    <option value="">-- Món khởi đầu mặc định (100%) --</option>
                    {nexoCatalog.items.map((it) => (
                      <option key={it.id} value={it.id}>
                        [{it.pack}] {it.name} ({it.id})
                      </option>
                    ))}
                  </select>
                ) : null}
                <button type="submit" className="cf-btn-primary" style={{ padding: "8px 12px" }}>
                  Tạo rương ngay
                </button>
              </form>
            )}

            <div style={{ display: "grid", gap: 6, maxHeight: 540, overflowY: "auto" }}>
              {data.cases.map((c) => {
                const isActive = activeEditCase?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTargetCaseId(c.id)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      width: "100%",
                      textAlign: "left",
                      padding: "9px 12px",
                      borderRadius: 9,
                      cursor: "pointer",
                      color: "inherit",
                      background: isActive
                        ? "color-mix(in srgb, hsl(var(--accent)) 14%, hsl(var(--surface-overlay)))"
                        : "hsl(var(--surface-overlay))",
                      border: isActive
                        ? "1px solid hsl(var(--accent))"
                        : "1px solid hsl(var(--border-subtle))",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          background: c.accent,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.9rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.name}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))" }}>
                          {c.themeTag} · {c.pool.length} món
                        </div>
                      </div>
                    </div>
                    <strong style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem", flexShrink: 0 }}>
                      {c.priceFmt}
                    </strong>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Column: Selected Chest Inspector */}
          {activeEditCase && (
            <section style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 12,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.12rem" }}>{activeEditCase.name}</h2>
                  <code style={{ fontSize: "0.75rem", color: "hsl(var(--text-muted))" }}>
                    {activeEditCase.id} · {activeEditCase.chestVariant}
                  </code>
                </div>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "0.76rem", color: "#ef4444" }}
                  onClick={() => handleDeleteCase(activeEditCase)}
                >
                  Xóa rương
                </button>
              </div>

              {/* Inline Price Editor */}
              <form
                onSubmit={handleUpdateCasePrice}
                style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}
              >
                <span style={{ fontSize: "0.82rem", color: "hsl(var(--text-muted))", whiteSpace: "nowrap" }}>
                  Giá mở (Coin):
                </span>
                <input
                  type="number"
                  min={0}
                  value={editingPrice}
                  onChange={(e) => setEditingPrice(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button type="submit" className="cf-btn-primary" style={{ padding: "7px 14px", fontSize: "0.82rem" }}>
                  Lưu giá
                </button>
              </form>

              {/* Quick Nexo Picker + Add Item */}
              <form
                onSubmit={handleAddItem}
                style={{
                  display: "grid",
                  gap: 8,
                  padding: 12,
                  borderRadius: 10,
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-subtle))",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: "0.86rem" }}>+ Thêm vật phẩm / Nexo Model</strong>
                  {selectedNexoModel && (
                    <code style={{ fontSize: "0.72rem", color: "#38bdf8" }}>
                      model: {selectedNexoModel}
                    </code>
                  )}
                </div>

                {/* Live Nexo Quick Search */}
                <div style={{ position: "relative" }}>
                  <input
                    type="text"
                    placeholder={
                      nexoLoading
                        ? "Đang đồng bộ Nexo API…"
                        : `Tìm nhanh từ ${nexoCatalog?.items.length ?? 0} mã Nexo (tên, item_id, model)…`
                    }
                    value={quickPickQuery}
                    onChange={(e) => setQuickPickQuery(e.target.value)}
                    style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
                  />
                  {quickPickQuery.trim() && quickPickMatches.length > 0 && (
                    <div
                      style={{
                        display: "grid",
                        gap: 4,
                        maxHeight: 170,
                        overflowY: "auto",
                        marginTop: 6,
                        padding: 6,
                        borderRadius: 8,
                        background: "hsl(var(--surface-raised))",
                        border: "1px solid hsl(var(--border-strong))",
                      }}
                    >
                      {quickPickMatches.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => applyNexoToAddForm(it)}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            padding: "6px 8px",
                            borderRadius: 6,
                            border: "none",
                            background: "transparent",
                            color: "inherit",
                            textAlign: "left",
                            cursor: "pointer",
                            fontSize: "0.8rem",
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <strong>{it.name}</strong>{" "}
                            <code style={{ opacity: 0.7 }}>{it.id}</code>
                          </span>
                          <span
                            style={{
                              fontSize: "0.7rem",
                              fontFamily: "var(--font-mono)",
                              color: "#38bdf8",
                              flexShrink: 0,
                            }}
                          >
                            {it.model || it.material}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Mã Nexo (item_id)"
                    value={newItemId}
                    onChange={(e) => setNewItemId(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Tên hiển thị"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    required
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 0.8fr auto", gap: 8 }}>
                  <select
                    value={newItemRarity}
                    onChange={(e) => setNewItemRarity(e.target.value as Rarity)}
                    style={inputStyle}
                  >
                    {RARITY_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {RARITY_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder="Giá Coin"
                    value={newItemValue}
                    onChange={(e) => setNewItemValue(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <input
                    type="number"
                    min={0.1}
                    max={100}
                    step="0.1"
                    placeholder="Tỉ lệ %"
                    value={newItemChance}
                    onChange={(e) => setNewItemChance(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <button type="submit" className="cf-btn-primary" style={{ padding: "8px 14px" }}>
                    + Thêm
                  </button>
                </div>
              </form>

              {/* Pool Stats & Items */}
              {(() => {
                const totalChance = activeEditCase.pool.reduce(
                  (s, p) => s + Math.max(0, Number(p.chance)),
                  0,
                );
                const rarePct = activeEditCase.pool
                  .filter((p) => p.rarity === "restricted" || p.rarity === "classified" || p.rarity === "covert")
                  .reduce((s, p) => s + (totalChance > 0 ? (Math.max(0, Number(p.chance)) / totalChance) * 100 : 0), 0);
                const ev =
                  totalChance > 0
                    ? activeEditCase.pool.reduce(
                        (s, p) => s + Number(p.value) * (Math.max(0, Number(p.chance)) / totalChance),
                        0,
                      )
                    : 0;
                const rtp = activeEditCase.price > 0 ? (ev / activeEditCase.price) * 100 : 0;
                const isSumExact = Math.abs(totalChance - 100) < 0.05;
                return (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                      marginBottom: 8,
                    }}
                  >
                    <strong style={{ fontSize: "0.9rem" }}>
                      Vật phẩm ({activeEditCase.pool.length})
                    </strong>
                    <span
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        color: isSumExact ? "#10b981" : "#f59e0b",
                      }}
                    >
                      Tổng {totalChance.toFixed(1)}% · Hiếm {rarePct.toFixed(1)}% · RTP {rtp.toFixed(1)}%
                    </span>
                  </div>
                );
              })()}

              <div style={{ display: "grid", gap: 6, maxHeight: 280, overflowY: "auto" }}>
                {activeEditCase.pool.map((item) => (
                  <div
                    key={item.item_id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "7px 10px",
                      borderRadius: 8,
                      borderLeft: `4px solid ${item.color}`,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <strong>{item.name}</strong>{" "}
                        <code style={{ opacity: 0.72, fontSize: "0.76rem" }}>{item.item_id}</code>
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))" }}>
                        <span style={{ color: item.color, fontWeight: 700 }}>
                          {RARITY_LABELS[item.rarity]}
                        </span>{" "}
                        · {formatCoin(item.value)} Coin · {item.chance}%
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cf-btn-ghost"
                      style={{ padding: "4px 8px", fontSize: "0.74rem", flexShrink: 0 }}
                      onClick={() =>
                        handleRemoveItem(activeEditCase.id, item.item_id, item.name)
                      }
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {data && tab === "nexo" && (
        <section style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
                Kho vật phẩm & Mã Model Nexo từ PikaMC API
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                Đọc trực tiếp từ <code>/plugins/Nexo/items/**/*.yml</code> ({nexoCatalog?.totalFiles ?? 0} file YAML ·{" "}
                {nexoCatalog?.items.length ?? 0} vật phẩm). Bấm <strong>+ Dùng cho rương</strong> để điền sẵn mã.
              </p>
            </div>
            <button
              type="button"
              className="cf-btn-ghost"
              disabled={nexoLoading}
              style={{ padding: "6px 12px", fontSize: "0.8rem" }}
              onClick={() => void loadNexoCatalog(true)}
            >
              {nexoLoading ? "Đang quét Nexo…" : "↻ Quét lại YAML Nexo"}
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <input
              type="text"
              placeholder="Tìm theo tên, item_id hoặc mã model (vd: wukong, mirabelle, katana)..."
              value={nexoSearch}
              onChange={(e) => setNexoSearch(e.target.value)}
              style={{ ...inputStyle, flex: 1, minWidth: 220 }}
            />
            <select
              value={nexoPackFilter}
              onChange={(e) => setNexoPackFilter(e.target.value)}
              style={inputStyle}
            >
              <option value="all">Tất cả gói ({nexoCatalog?.packs.length ?? 0})</option>
              {(nexoCatalog?.packs || []).map((pack) => (
                <option key={pack} value={pack}>
                  {pack}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "grid", gap: 6, maxHeight: 520, overflowY: "auto" }}>
            {filteredNexoItems.slice(0, 150).map((it) => (
              <div
                key={it.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "9px 12px",
                  borderRadius: 9,
                  background: "hsl(var(--surface-overlay))",
                  fontSize: "0.84rem",
                }}
              >
                <div style={{ minWidth: 200, flex: 1 }}>
                  <div>
                    <strong>{it.name}</strong>{" "}
                    <span style={{ fontSize: "0.72rem", opacity: 0.7 }}>
                      [{it.pack}] · {it.material}
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                      marginTop: 4,
                      fontSize: "0.75rem",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    <span>
                      ID: <code>{it.id}</code>{" "}
                      <button
                        type="button"
                        className="jv-chip"
                        style={{ padding: "1px 6px", fontSize: "0.68rem" }}
                        onClick={() => copyText(`id:${it.id}`, it.id)}
                      >
                        {copiedKey === `id:${it.id}` ? "Đã chép" : "Copy ID"}
                      </button>
                    </span>
                    {it.model && (
                      <span style={{ color: "#38bdf8" }}>
                        Model: <code>{it.model}</code>{" "}
                        <button
                          type="button"
                          className="jv-chip"
                          style={{ padding: "1px 6px", fontSize: "0.68rem" }}
                          onClick={() => copyText(`m:${it.id}`, it.model)}
                        >
                          {copiedKey === `m:${it.id}` ? "Đã chép" : "Copy Model"}
                        </button>
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="cf-btn-primary"
                  style={{ padding: "6px 11px", fontSize: "0.78rem" }}
                  onClick={() => applyNexoToAddForm(it)}
                >
                  + Dùng cho rương
                </button>
              </div>
            ))}
            {filteredNexoItems.length > 150 && (
              <div style={{ textAlign: "center", fontSize: "0.78rem", color: "hsl(var(--text-muted))", padding: 6 }}>
                Đang hiển thị 150/{filteredNexoItems.length} kết quả — hãy gõ thêm từ khóa để lọc chính xác hơn.
              </div>
            )}
            {!nexoLoading && filteredNexoItems.length === 0 && (
              <div style={{ textAlign: "center", padding: 20, color: "hsl(var(--text-muted))" }}>
                Không tìm thấy vật phẩm Nexo phù hợp.
              </div>
            )}
          </div>
        </section>
      )}

      {data && tab === "system" && (
        <div style={{ display: "grid", gap: 16 }}>
          <section style={cardStyle}>
            <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem" }}>Console Minecraft PikaMC</h2>
            <form onSubmit={handleSendCommand} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="nexo reload items | say ..."
                value={consoleCmd}
                onChange={(e) => setConsoleCmd(e.target.value)}
                required
                style={{ ...inputStyle, flex: 1, minWidth: 220 }}
              />
              <button type="submit" className="cf-btn-primary" style={{ padding: "8px 16px" }}>
                Gửi lệnh
              </button>
            </form>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              {["nexo reload items", "list", "say JellyVale Admin đang online!"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="jv-chip"
                  onClick={() => setConsoleCmd(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </section>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 16,
            }}
          >
            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                Người chơi ({data.players.length})
              </h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                {data.players.map((pl) => (
                  <div
                    key={pl.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.84rem",
                    }}
                  >
                    <span>
                      <strong>{pl.username}</strong> ({pl.role.toUpperCase()})
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{formatCoin(pl.balance)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                OP & Staff ({data.directory.opped.length} OP · {data.directory.lpStaff.length} LP)
              </h3>
              <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))", marginBottom: 8 }}>
                OP: {data.directory.opped.map((o) => o.name).join(", ") || "Không có"}
              </div>
              <div style={{ display: "grid", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                {data.directory.lpStaff.map((s) => (
                  <div
                    key={s.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.82rem",
                    }}
                  >
                    <strong>{s.username}</strong>
                    <code>{s.groups.join(", ")}</code>
                  </div>
                ))}
              </div>
            </section>

            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                Nhật ký thao tác ({data.auditLogs.length})
              </h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                {data.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.78rem",
                    }}
                  >
                    <div>
                      <strong>{log.admin_username}</strong> · <code>{log.action}</code>
                    </div>
                    <div style={{ color: "hsl(var(--text-muted))" }}>
                      {log.target} {log.detail ? `— ${log.detail}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
