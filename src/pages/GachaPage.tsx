import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import {
  CaseItemPoolEntry,
  ChestVariant,
  JellyCase,
  RARITY_LABELS,
  formatCoin,
  getRarityIcon,
} from "../data/jellyvale";
import { ChestPhase, VoxelChestScene } from "../components/three/VoxelChestScene";

const MODEL_PRESETS: { id: ChestVariant; label: string; caseId: string }[] = [
  { id: "nature", label: "Thiên nhiên", caseId: "jelly-farm" },
  { id: "royal", label: "Hoàng gia", caseId: "jelly-jackpot" },
  { id: "ocean", label: "Đại dương", caseId: "jelly-celestial" },
  { id: "candy", label: "Kẹo ngọt", caseId: "jelly-magic" },
];

const REEL_LENGTH = 44;
const REEL_WIN_INDEX = 34;
const CARD_STEP = 134; // 124px card + 10px gap
const CARD_HALF = 62;

function buildReelStrip(pool: CaseItemPoolEntry[], winner?: CaseItemPoolEntry): CaseItemPoolEntry[] {
  const safePool = pool.length ? pool : [];
  if (!safePool.length) return [];
  const totalWeight = safePool.reduce((s, p) => s + Math.max(1, p.chance), 0);
  const pickWeighted = () => {
    let r = Math.random() * totalWeight;
    for (const entry of safePool) {
      r -= Math.max(1, entry.chance);
      if (r <= 0) return entry;
    }
    return safePool[safePool.length - 1];
  };
  const items: CaseItemPoolEntry[] = [];
  for (let i = 0; i < REEL_LENGTH; i++) {
    items.push(winner && i === REEL_WIN_INDEX ? winner : pickWeighted());
  }
  return items;
}

export function GachaPage() {
  const { caseId } = useParams<{ caseId?: string }>();
  const navigate = useNavigate();
  const { user, cases, openCase } = useApp();

  const activeCase: JellyCase = cases.find((c) => c.id === caseId) || cases[0];

  const [phase, setPhase] = useState<ChestPhase>("idle");
  const [wonItem, setWonItem] = useState<CaseItemPoolEntry | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [reelItems, setReelItems] = useState<CaseItemPoolEntry[]>(() =>
    buildReelStrip(activeCase?.pool || []),
  );
  const [reelOffset, setReelOffset] = useState<number>(-CARD_HALF);
  const [reelDurationMs, setReelDurationMs] = useState<number>(0);
  const [highlightWin, setHighlightWin] = useState(false);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPhase("idle");
    setWonItem(null);
    setStatusMsg("");
    setHighlightWin(false);
    setReelDurationMs(0);
    setReelOffset(-CARD_HALF);
    setReelItems(buildReelStrip(activeCase?.pool || []));
  }, [activeCase?.id]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!activeCase) return null;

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
    setHighlightWin(false);
    setPhase("opening");

    const res = await openCase(activeCase.id);
    if (res.error || !res.wonItem) {
      setPhase("idle");
      setStatusMsg(res.error || "Không mở được rương.");
      return;
    }

    const winner = res.wonItem;
    const strip = buildReelStrip(activeCase.pool, winner);
    const spinDuration = fast ? 650 : 3000;
    const jitter = Math.round((Math.random() - 0.5) * 44);
    const targetOffset = -(REEL_WIN_INDEX * CARD_STEP + CARD_HALF + jitter);

    // Snap strip to start, then trigger kinetic CSS transition on next frame
    setReelDurationMs(0);
    setReelOffset(-CARD_HALF);
    setReelItems(strip);

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setReelDurationMs(spinDuration);
        setReelOffset(targetOffset);
      });
    });

    timerRef.current = window.setTimeout(() => {
      setWonItem(winner);
      setPhase("revealed");
      setHighlightWin(true);
      timerRef.current = null;
    }, spinDuration + 60);
  };

  return (
    <main className="page" id="main">
      <div className="jv-two-col">
        <section className="jv-studio-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <p className="eyebrow" style={{ marginBottom: 4 }}>
                <i /> {activeCase.themeTag} · Blender 3D Studio
              </p>
              <h1 style={{ margin: 0, fontSize: "1.75rem" }}>{activeCase.name}</h1>
            </div>
            <span
              style={{
                padding: "7px 14px",
                borderRadius: "999px",
                background: "hsl(var(--surface-overlay))",
                border: "1px solid hsl(var(--border-strong))",
                fontFamily: "var(--font-mono)",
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
                  style={{ padding: "5px 12px", fontSize: "0.78rem" }}
                >
                  {preset.label}
                </Link>
              );
            })}
          </div>

          <div
            className="jv-stage-3d"
            data-phase={phase}
            style={{ "--stage-accent": wonItem?.color || activeCase.accent } as React.CSSProperties}
          >
            <span className="jv-3d-badge">
              <i /> 360° Blender 3D ·{" "}
              {phase === "opening" ? "Đang mở…" : phase === "revealed" ? "Đã mở khóa!" : "Kéo để xoay"}
            </span>
            <VoxelChestScene
              variant={activeCase.chestVariant}
              accentColor={activeCase.accent}
              rewardColor={wonItem?.color}
              phase={phase}
              height={320}
            />
          </div>

          {/* Kinetic Case-Opening Reel synchronized with 3D Blender chest */}
          <div className="jv-reel-shell" aria-label="Dải quay vật phẩm">
            <div className="jv-reel-pointer" aria-hidden="true" />
            <div
              className="jv-reel-track"
              style={{
                transform: `translate3d(${reelOffset}px, 0, 0)`,
                transition:
                  reelDurationMs > 0
                    ? `transform ${reelDurationMs}ms var(--motion-reel)`
                    : "none",
              }}
            >
              {reelItems.map((entry, idx) => (
                <div
                  key={`${entry.item_id}-${idx}`}
                  className={`jv-reel-card ${highlightWin && idx === REEL_WIN_INDEX ? "is-winner" : ""}`}
                  style={{ "--rc": entry.color } as React.CSSProperties}
                >
                  <span className="jv-reel-card-tag">{RARITY_LABELS[entry.rarity]}</span>
                  <img src={getRarityIcon(entry.rarity)} alt="" loading="lazy" />
                  <span className="jv-reel-card-name" title={entry.name}>
                    {entry.name}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {statusMsg && (
            <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
              {statusMsg}
            </div>
          )}

          {wonItem && phase === "revealed" && (
            <div
              className="jv-win-card"
              style={{ "--rc": wonItem.color } as React.CSSProperties}
              role="status"
              aria-live="polite"
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <img
                  className="jv-win-icon"
                  src={getRarityIcon(wonItem.rarity)}
                  alt=""
                />
                <div>
                  <div style={{ fontSize: "0.78rem", color: wonItem.color, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    {RARITY_LABELS[wonItem.rarity]}
                  </div>
                  <strong style={{ fontSize: "1.2rem" }}>{wonItem.name}</strong>
                  <div style={{ fontSize: "0.88rem", color: "hsl(var(--text-muted))" }}>
                    Giá trị: <strong style={{ color: "hsl(var(--accent-text))" }}>{formatCoin(wonItem.value)} Coin</strong> · Đã thêm vào túi đồ
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="cf-btn-primary"
                  onClick={() => handleOpen(false)}
                >
                  Mở tiếp
                </button>
                <Link className="cf-btn-ghost" to="/inventory">
                  Xem túi đồ
                </Link>
              </div>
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

        <section className="jv-studio-panel" style={{ padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
            <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Vật phẩm trong rương</h2>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
              {activeCase.pool.length} bậc · RTP 90%
            </span>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {activeCase.pool.map((item) => (
              <div
                key={item.item_id}
                className="jv-pool-item"
                style={{ "--rc": item.color } as React.CSSProperties}
              >
                <img src={getRarityIcon(item.rarity)} alt="" loading="lazy" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.name}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
                    <span style={{ color: item.color, fontWeight: 700 }}>{RARITY_LABELS[item.rarity]}</span> · {item.chance}%
                  </div>
                  <div className="jv-chance-bar" aria-hidden="true">
                    <span style={{ width: `${Math.min(100, item.chance * 2.2)}%` }} />
                  </div>
                </div>
                <strong style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)", fontSize: "0.88rem" }}>
                  {formatCoin(item.value)} Coin
                </strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section style={{ marginTop: 34 }}>
        <h2 style={{ marginBottom: 16 }}>Tất cả rương ({cases.length})</h2>
        <div className="jv-case-grid">
          {cases.map((c) => {
            const isActive = c.id === activeCase.id;
            return (
              <Link
                key={c.id}
                to={`/case/${c.id}`}
                className={`jv-case-card ${isActive ? "is-active" : ""}`}
                style={{ "--case-accent": c.accent } as React.CSSProperties}
              >
                <div className="jv-case-card-img-wrap">
                  <img src={c.image} alt="" loading="lazy" />
                </div>
                <div>
                  <div style={{ fontSize: "0.72rem", fontFamily: "var(--font-mono)", color: c.accent, fontWeight: 700, textTransform: "uppercase" }}>
                    {c.themeTag} · {c.itemCount} món
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: 2 }}>{c.name}</div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 6 }}>
                  <strong style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)" }}>
                    {c.priceFmt} Coin
                  </strong>
                  <span style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.8 }}>Mở →</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
