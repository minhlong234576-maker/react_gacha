import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import {
  CaseItemPoolEntry,
  ChestVariant,
  JellyCase,
  RARITY_LABELS,
  formatCoin,
} from "../data/jellyvale";
import { ChestPhase, VoxelChestScene } from "../components/three/VoxelChestScene";

const MODEL_PRESETS: { id: ChestVariant; label: string; caseId: string }[] = [
  { id: "nature", label: "Thiên nhiên", caseId: "jelly-farm" },
  { id: "royal", label: "Hoàng gia", caseId: "jelly-jackpot" },
  { id: "ocean", label: "Đại dương", caseId: "jelly-celestial" },
  { id: "candy", label: "Kẹo ngọt", caseId: "jelly-magic" },
];

export function GachaPage() {
  const { caseId } = useParams<{ caseId?: string }>();
  const navigate = useNavigate();
  const { user, cases, openCase } = useApp();

  const activeCase: JellyCase =
    cases.find((c) => c.id === caseId) || cases[0];

  const [phase, setPhase] = useState<ChestPhase>("idle");
  const [wonItem, setWonItem] = useState<CaseItemPoolEntry | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    setPhase("idle");
    setWonItem(null);
    setStatusMsg("");
  }, [activeCase.id]);

  const handleOpen = async (fast = false) => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/case/${activeCase.id}`)}`);
      return;
    }
    if (phase === "opening") return;
    if (user.balance < activeCase.price) {
      setStatusMsg(`Không đủ Coin (cần ${activeCase.priceFmt} Coin).`);
      return;
    }

    setStatusMsg("");
    setWonItem(null);
    setPhase("opening");

    const delay = fast ? 380 : 1150;
    const [res] = await Promise.all([
      openCase(activeCase.id),
      new Promise((resolve) => setTimeout(resolve, delay)),
    ]);
    if (res.error || !res.wonItem) {
      setPhase("idle");
      setStatusMsg(res.error || "Không mở được rương.");
      return;
    }
    setWonItem(res.wonItem);
    setPhase("revealed");
  };

  return (
    <main className="page" id="main">
      <div className="jv-two-col">
        <section
          style={{
            background: "hsl(var(--surface-raised))",
            border: "1px solid hsl(var(--border-subtle))",
            borderRadius: "var(--radius)",
            padding: "24px",
            boxShadow: "var(--card-shadow)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div>
              <p className="eyebrow" style={{ marginBottom: 4 }}>
                <i /> {activeCase.themeTag}
              </p>
              <h1 style={{ margin: 0, fontSize: "1.65rem" }}>{activeCase.name}</h1>
            </div>
            <span
              style={{
                padding: "6px 12px",
                borderRadius: "999px",
                background: "hsl(var(--surface-overlay))",
                fontWeight: 700,
                color: "hsl(var(--accent-text))",
              }}
            >
              {activeCase.priceFmt} Coin
            </span>
          </div>

          <p style={{ color: "hsl(var(--text-muted))", marginTop: 8 }}>{activeCase.description}</p>

          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {MODEL_PRESETS.map((preset) => {
              const isSelected = activeCase.chestVariant === preset.id;
              return (
                <Link
                  key={preset.id}
                  to={`/case/${preset.caseId}`}
                  className={isSelected ? "cf-btn-primary" : "cf-btn-ghost"}
                  style={{ padding: "5px 11px", fontSize: "0.78rem" }}
                >
                  {preset.label}
                </Link>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 12,
              borderRadius: "16px",
              background:
                "radial-gradient(circle at 50% 45%, rgba(245, 158, 11, 0.14), rgba(15, 23, 42, 0.08))",
              border: "1px solid hsl(var(--border-subtle))",
              overflow: "hidden",
            }}
          >
            <VoxelChestScene
              variant={activeCase.chestVariant}
              accentColor={activeCase.accent}
              rewardColor={wonItem?.color}
              phase={phase}
              height={340}
            />
          </div>

          {statusMsg && (
            <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
              {statusMsg}
            </div>
          )}

          {wonItem && phase === "revealed" && (
            <div
              style={{
                marginTop: 16,
                padding: "14px 16px",
                borderRadius: "12px",
                border: `2px solid ${wonItem.color}`,
                background: "hsl(var(--surface-overlay))",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: "0.78rem", color: wonItem.color, fontWeight: 700 }}>
                  {RARITY_LABELS[wonItem.rarity]}
                </div>
                <strong style={{ fontSize: "1.1rem" }}>{wonItem.name}</strong>
                <div style={{ fontSize: "0.88rem", color: "hsl(var(--text-muted))" }}>
                  Giá trị: {formatCoin(wonItem.value)} Coin · Đã thêm vào Kỷ niệm
                </div>
              </div>
              <Link className="cf-btn-ghost" to="/inventory">
                Xem túi đồ
              </Link>
            </div>
          )}

          <div style={{ display: "flex", gap: 12, marginTop: 18, flexWrap: "wrap" }}>
            <button
              type="button"
              className="cf-btn-primary lp-btn-lg"
              disabled={phase === "opening"}
              onClick={(e) => handleOpen(e.shiftKey)}
            >
              {phase === "opening"
                ? "Đang mở rương..."
                : `Mở rương (${activeCase.priceFmt} Coin)`}
            </button>
            <button
              type="button"
              className="cf-btn-ghost"
              disabled={phase === "opening"}
              onClick={() => handleOpen(true)}
            >
              Mở nhanh (Shift+Click)
            </button>
          </div>
        </section>

        <section
          style={{
            background: "hsl(var(--surface-raised))",
            border: "1px solid hsl(var(--border-subtle))",
            borderRadius: "var(--radius)",
            padding: "20px",
            boxShadow: "var(--card-shadow)",
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Vật phẩm trong rương</h2>
          <div style={{ display: "grid", gap: 10 }}>
            {activeCase.pool.map((item) => (
              <div
                key={item.item_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  borderLeft: `4px solid ${item.color}`,
                  background: "hsl(var(--surface-overlay))",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{item.name}</div>
                  <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                    {RARITY_LABELS[item.rarity]} · {item.chance}%
                  </div>
                </div>
                <strong style={{ color: "hsl(var(--accent-text))" }}>
                  {formatCoin(item.value)} Coin
                </strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section style={{ marginTop: 32 }}>
        <h2 style={{ marginBottom: 14 }}>Tất cả rương ({cases.length})</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: 14,
          }}
        >
          {cases.map((c) => {
            const isActive = c.id === activeCase.id;
            return (
              <Link
                key={c.id}
                to={`/case/${c.id}`}
                className="case-card"
                style={{
                  display: "block",
                  padding: "16px",
                  borderRadius: "14px",
                  background: "hsl(var(--surface-raised))",
                  border: isActive
                    ? `2px solid ${c.accent}`
                    : "1px solid hsl(var(--border-subtle))",
                  textDecoration: "none",
                  color: "inherit",
                  boxShadow: "var(--card-shadow)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <img
                    src={c.image}
                    alt=""
                    width={44}
                    height={44}
                    style={{ objectFit: "contain" }}
                  />
                  <div>
                    <div style={{ fontWeight: 700 }}>{c.name}</div>
                    <div style={{ fontSize: "0.82rem", color: "hsl(var(--text-muted))" }}>
                      {c.itemCount} món
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    marginTop: 12,
                    fontWeight: 700,
                    color: "hsl(var(--accent-text))",
                  }}
                >
                  {c.priceFmt} Coin
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}

