import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { RARITY_LABELS, formatCoin } from "../data/jellyvale";

export function MemoriesPage() {
  const { inventory, sellInventoryItem, withdrawInventoryItem } = useApp();
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const handleWithdraw = async (uid: string, name: string) => {
    setBusyUid(uid);
    setNotice("");
    const res = await withdrawInventoryItem(uid);
    setBusyUid(null);
    if (res.error) setNotice(res.error);
    else setNotice(`Đã gửi lệnh rút "${name}" trực tiếp vào server Minecraft!`);
  };

  return (
    <main className="page" id="main">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: 0 }}>Kỷ niệm & Túi đồ</h1>
          <p style={{ color: "hsl(var(--text-muted))", margin: "4px 0 0" }}>
            Bán lấy Coin hoặc sao chép lệnh <code>nexo give</code> để rút vào Minecraft.
          </p>
        </div>
        <Link className="cf-btn-primary" to="/gacha">
          Mở thêm rương
        </Link>
      </div>

      {notice && (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          {notice}
        </div>
      )}

      {inventory.length === 0 ? (
        <section
          style={{
            background: "hsl(var(--surface-raised))",
            border: "1px solid hsl(var(--border-subtle))",
            borderRadius: "var(--radius)",
            padding: 32,
            textAlign: "center",
          }}
        >
          <p>Bạn chưa có vật phẩm nào trong túi.</p>
          <Link className="cf-btn-primary" to="/gacha">
            Đi mở rương ngay
          </Link>
        </section>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap: 14,
          }}
        >
          {inventory.map((item) => (
            <article
              key={item.uid}
              style={{
                padding: 16,
                borderRadius: 14,
                background: "hsl(var(--surface-raised))",
                border: `1px solid hsl(var(--border-subtle))`,
                borderTop: `4px solid ${item.color}`,
                boxShadow: "var(--card-shadow)",
              }}
            >
              <div style={{ fontSize: "0.78rem", color: item.color, fontWeight: 700 }}>
                {RARITY_LABELS[item.rarity]}
              </div>
              <h3 style={{ margin: "4px 0" }}>{item.name}</h3>
              <div style={{ fontWeight: 700, color: "hsl(var(--accent-text))" }}>
                {formatCoin(item.value)} Coin
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  className="cf-btn-primary"
                  style={{ flex: 1, padding: "8px 10px", fontSize: "0.82rem" }}
                  onClick={() => sellInventoryItem(item.uid)}
                >
                  Bán lấy Coin
                </button>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ flex: 1, padding: "8px 10px", fontSize: "0.82rem" }}
                  disabled={busyUid === item.uid}
                  onClick={() => handleWithdraw(item.uid, item.name)}
                >
                  {busyUid === item.uid ? "Đang rút..." : "Rút vào game"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

