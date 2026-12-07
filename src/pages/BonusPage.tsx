import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";
import { VoxelCrystalScene } from "../components/three/VoxelCrystalScene";

const COOLDOWN_MS = 24 * 60 * 60 * 1000;

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export function BonusPage() {
  const { user, theme, claimBonus } = useApp();
  const [spinning, setSpinning] = useState(false);
  const [reward, setReward] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const stageColor = reward !== null ? "#34d399" : theme === "dark" ? "#a855f7" : "#ec4899";

  const lastClaim = user?.last_bonus_at || 0;
  const remainingMs = Math.max(0, lastClaim + COOLDOWN_MS - now);
  const canClaim = remainingMs <= 0;

  useEffect(() => {
    if (canClaim) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [canClaim]);

  const claim = async () => {
    if (!user || !canClaim || spinning) return;
    setSpinning(true);
    setErrMsg("");
    const [res] = await Promise.all([
      claimBonus(),
      new Promise((resolve) => setTimeout(resolve, 1100)),
    ]);
    setSpinning(false);
    setNow(Date.now());
    if (res.error) {
      setErrMsg(res.error);
      return;
    }
    if (res.reward !== undefined) {
      setReward(res.reward);
    }
  };

  return (
    <main className="page narrow" id="main">
      <section className="jv-studio-panel" style={{ textAlign: "center" }}>
        <p className="eyebrow" style={{ justifyContent: "center" }}>
          <i /> Quà tặng mỗi 24 giờ · Blender 3D Relic
        </p>
        <h1 style={{ marginTop: 6, marginBottom: 4 }}>Bonus hàng ngày</h1>
        <p style={{ color: "hsl(var(--text-muted))", marginTop: 0 }}>
          Kích hoạt tinh thể năng lượng miễn phí mỗi 24 giờ — nhận ngẫu nhiên 1 trong 6 mốc:{" "}
          <strong>2.500 · 5.000 · 10.000 · 15.000 · 25.000 · 50.000 Coin</strong> (đồng xác suất 1/6).
        </p>

        <div
          className="jv-stage-3d"
          data-phase={spinning ? "opening" : reward !== null ? "revealed" : "idle"}
          style={{ "--stage-accent": stageColor } as React.CSSProperties}
        >
          <span className="jv-3d-badge">
            <i /> Blender 3D Enchanted Crystal
          </span>
          <VoxelCrystalScene
            color={stageColor}
            active={spinning}
            height={230}
          />
        </div>

        {!canClaim && (
          <div style={{ marginTop: 14 }}>
            <span className="jv-countdown">⏳ Hồi chiêu: {formatRemaining(remainingMs)}</span>
          </div>
        )}

        {errMsg && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>
            {errMsg}
          </div>
        )}

        {reward !== null && (
          <div className="alert alert-info" role="status" style={{ marginTop: 12 }}>
            Chúc mừng! Tinh thể ban tặng <strong>+{formatCoin(reward)} Coin</strong> vào ví của bạn.
          </div>
        )}

        <button
          type="button"
          className="cf-btn-primary lp-btn-lg"
          style={{ marginTop: 18 }}
          disabled={!user || !canClaim || spinning}
          onClick={claim}
        >
          {spinning
            ? "Đang tụ năng lượng..."
            : canClaim
              ? "Nhận Bonus 24h miễn phí"
              : "Đã nhận hôm nay — Quay lại sau"}
        </button>
      </section>
    </main>
  );
}
