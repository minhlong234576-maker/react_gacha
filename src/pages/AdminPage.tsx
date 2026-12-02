import { FormEvent, useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { UserState, useApp } from "../context/AppContext";
import { JellyCase, RARITY_LABELS, Rarity, formatCoin } from "../data/jellyvale";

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

const RARITY_OPTIONS: Rarity[] = [
  "consumer",
  "industrial",
  "milspec",
  "restricted",
  "classified",
  "covert",
];

const inputStyle: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 8,
  border: "1px solid hsl(var(--border-subtle))",
  background: "hsl(var(--surface-overlay))",
  color: "inherit",
};

export function AdminPage() {
  const { user, setCases } = useApp();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consoleCmd, setConsoleCmd] = useState("");
  const [editingPrices, setEditingPrices] = useState<Record<string, string>>({});

  // Add item to case state
  const [targetCaseId, setTargetCaseId] = useState("jelly-starter");
  const [newItemId, setNewItemId] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemRarity, setNewItemRarity] = useState<Rarity>("restricted");
  const [newItemValue, setNewItemValue] = useState("15000");
  const [newItemChance, setNewItemChance] = useState("5");

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview", { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
      setData(body);
      const nextPrices: Record<string, string> = {};
      for (const c of body.cases || []) nextPrices[c.id] = String(c.price);
      setEditingPrices(nextPrices);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được dữ liệu quản trị.");
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      loadOverview();
    }
  }, [loadOverview, user?.role]);

  if (!user) {
    return <Navigate to="/login?next=%2Fadmin" replace />;
  }

  if (user.role !== "admin") {
    return (
      <main className="page narrow" id="main">
        <section
          style={{
            background: "hsl(var(--surface-raised))",
            border: "2px solid #ef4444",
            borderRadius: "var(--radius)",
            padding: 28,
            boxShadow: "var(--card-shadow)",
          }}
        >
          <p className="eyebrow" style={{ color: "#ef4444" }}>
            <i /> 403 Forbidden
          </p>
          <h1 style={{ marginTop: 4 }}>Không có quyền truy cập</h1>
          <p style={{ color: "hsl(var(--text-muted))" }}>
            Tài khoản <strong>{user.username}</strong> hiện có quyền <strong>USER</strong> (nhóm:{" "}
            <code>{user.groups.join(", ")}</code>). Trang quản trị chỉ cho phép tài khoản{" "}
            <strong>OP</strong> hoặc thuộc nhóm LuckPerms{" "}
            <code>admin / owner / developer</code> trên server PikaMC.
          </p>
        </section>
      </main>
    );
  }

  const activeEditCase =
    data?.cases.find((c) => c.id === targetCaseId) || data?.cases[0] || null;

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/add", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: targetCaseId,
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
    setNotice(`Đã thêm "${newItemName}" (${newItemId}) vào rương ${targetCaseId}.`);
    setNewItemId("");
    setNewItemName("");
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
    setNotice(`Đã xóa "${itemName}" khỏi rương ${caseId}.`);
  };

  const handleUpdateCasePrice = async (caseId: string) => {
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/update", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, price: Number(editingPrices[caseId]) }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi cập nhật giá rương.");
      return;
    }
    setCases(body.cases);
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã cập nhật giá rương ${caseId} trong SQLite.`);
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
    setNotice("Đã gửi lệnh tới console server PikaMC.");
  };

  return (
    <main className="page" id="main">
      <div style={{ marginBottom: 20 }}>
        <p className="eyebrow" style={{ color: "#ef4444" }}>
          <i /> Admin Console · PikaMC Server de021d06
        </p>
        <h1 style={{ margin: "4px 0" }}>Quản trị JellyVale</h1>
        <p style={{ color: "hsl(var(--text-muted))", margin: 0 }}>
          Đăng nhập với quyền <strong>ADMIN</strong> ({user.username} · nhóm:{" "}
          <code>{user.groups.join(", ")}</code>
          {user.isOp ? " · OP" : ""}).
        </p>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          {notice}
        </div>
      )}

      {data && (
        <div style={{ display: "grid", gap: 20 }}>
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 14,
            }}
          >
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "hsl(var(--surface-raised))",
                border: "1px solid hsl(var(--border-subtle))",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>Trạng thái</div>
              <strong style={{ fontSize: "1.3rem" }}>
                {data.stats.online ? "Đang chạy" : "Offline"} ({data.stats.onlinePlayers}/
                {data.stats.maxPlayers})
              </strong>
            </div>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "hsl(var(--surface-raised))",
                border: "1px solid hsl(var(--border-subtle))",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                Tài khoản AuthMe
              </div>
              <strong style={{ fontSize: "1.3rem" }}>{data.stats.accountCount}</strong>
            </div>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "hsl(var(--surface-raised))",
                border: "1px solid hsl(var(--border-subtle))",
              }}
            >
              <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                Danh sách OP ({data.directory.opped.length})
              </div>
              <div style={{ fontSize: "0.85rem", marginTop: 4 }}>
                {data.directory.opped.map((o) => o.name).join(", ")}
              </div>
            </div>
          </section>

          <div className="jv-two-col-even">
            <section
              style={{
                padding: 20,
                borderRadius: 14,
                background: "hsl(var(--surface-raised))",
                border: "1px solid hsl(var(--border-subtle))",
              }}
            >
              <h2 style={{ marginTop: 0 }}>Thêm vật phẩm vào rương</h2>
              <form onSubmit={handleAddItem} style={{ display: "grid", gap: 10 }}>
                <label style={{ display: "grid", gap: 4, fontSize: "0.85rem", fontWeight: 600 }}>
                  Chọn rương
                  <select
                    value={targetCaseId}
                    onChange={(e) => setTargetCaseId(e.target.value)}
                    style={inputStyle}
                  >
                    {data.cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.pool.length} món)
                      </option>
                    ))}
                  </select>
                </label>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <input
                    type="text"
                    placeholder="Mã Nexo / item_id (vd: starter_sword)"
                    value={newItemId}
                    onChange={(e) => setNewItemId(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Tên vật phẩm (vd: Kiếm Jelly)"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    required
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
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
                    placeholder="Giá trị (Coin)"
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
                    placeholder="Tỉ lệ (%)"
                    value={newItemChance}
                    onChange={(e) => setNewItemChance(e.target.value)}
                    required
                    style={inputStyle}
                  />
                </div>

                <button type="submit" className="cf-btn-primary">
                  + Thêm vào rương (SQLite)
                </button>
              </form>

              {activeEditCase && (
                <div style={{ marginTop: 18 }}>
                  <h3 style={{ marginBottom: 8 }}>
                    Danh sách món trong {activeEditCase.name} ({activeEditCase.pool.length})
                  </h3>
                  <div style={{ display: "grid", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                    {activeEditCase.pool.map((item) => (
                      <div
                        key={item.item_id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "7px 10px",
                          borderRadius: 8,
                          borderLeft: `4px solid ${item.color}`,
                          background: "hsl(var(--surface-overlay))",
                          fontSize: "0.84rem",
                        }}
                      >
                        <div>
                          <strong>{item.name}</strong>{" "}
                          <code style={{ opacity: 0.7 }}>{item.item_id}</code>
                          <div style={{ fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
                            {formatCoin(item.value)} Coin · {item.chance}%
                          </div>
                        </div>
                        <button
                          type="button"
                          className="cf-btn-ghost"
                          style={{ padding: "4px 8px", fontSize: "0.75rem" }}
                          onClick={() =>
                            handleRemoveItem(activeEditCase.id, item.item_id, item.name)
                          }
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section
              style={{
                padding: 20,
                borderRadius: 14,
                background: "hsl(var(--surface-raised))",
                border: "1px solid hsl(var(--border-subtle))",
              }}
            >
              <h2 style={{ marginTop: 0 }}>Gửi lệnh Console Minecraft</h2>
              <form onSubmit={handleSendCommand} style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  placeholder="say Chào mừng tới JellyVale!"
                  value={consoleCmd}
                  onChange={(e) => setConsoleCmd(e.target.value)}
                  required
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button type="submit" className="cf-btn-primary">
                  Gửi
                </button>
              </form>

              <h3 style={{ marginTop: 20 }}>Phân quyền LuckPerms Staff</h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                {data.directory.lpStaff.map((s) => (
                  <div
                    key={s.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                    }}
                  >
                    <strong>{s.username}</strong>
                    <code>{s.groups.join(", ")}</code>
                  </div>
                ))}
              </div>

              <h3 style={{ marginTop: 18 }}>Người chơi đã đăng nhập web</h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                {data.players.map((pl) => (
                  <div
                    key={pl.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.88rem",
                    }}
                  >
                    <span>
                      <strong>{pl.username}</strong> ({pl.role.toUpperCase()})
                    </span>
                    <span>{formatCoin(pl.balance)} Coin</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section
            style={{
              padding: 20,
              borderRadius: 14,
              background: "hsl(var(--surface-raised))",
              border: "1px solid hsl(var(--border-subtle))",
            }}
          >
            <h2 style={{ marginTop: 0 }}>Chỉnh sửa giá rương (SQLite)</h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                gap: 12,
              }}
            >
              {data.cases.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "hsl(var(--surface-overlay))",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <strong>{c.name}</strong>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="number"
                      min={0}
                      value={editingPrices[c.id] ?? String(c.price)}
                      onChange={(e) =>
                        setEditingPrices((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      style={{
                        flex: 1,
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid hsl(var(--border-subtle))",
                        background: "hsl(var(--surface-raised))",
                        color: "inherit",
                      }}
                    />
                    <button
                      type="button"
                      className="cf-btn-primary"
                      style={{ padding: "6px 12px", fontSize: "0.82rem" }}
                      onClick={() => handleUpdateCasePrice(c.id)}
                    >
                      Lưu
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
