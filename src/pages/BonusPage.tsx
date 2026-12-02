import { useState } from "react";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";
import { VoxelCrystalScene } from "../components/three/VoxelCrystalScene";

export function BonusPage() {
  const { user, claimBonus } = useApp();
  const [spinning, setSpinning] = useState(false);
  const [reward, setReward] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState("");

  const lastClaim = user?.last_bonus_at || 0;
  const canClaim = Date.now() - lastClaim >= 24 * 60 * 60 * 1000;

  const claim = async () => {
    if (!user || !canClaim || spinning) return;
    setSpinning(true);
    setErrMsg("");
    const [res] = await Promise.all([
      claimBonus(),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);
    setSpinning(false);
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
      <section
        style={{
          background: "hsl(var(--surface-raised))",
          border: "1px solid hsl(var(--border-subtle))",
          borderRadius: "var(--radius)",
          padding: 24,
          boxShadow: "var(--card-shadow)",
          textAlign: "center",
        }}
      >
        <h1>Bonus hàng ngày</h1>
        <p style={{ color: "hsl(var(--text-muted))" }}>
          Quay miễn phí 1 lần mỗi 24 giờ, Coin cộng thẳng vào ví web.
        </p>

        <VoxelCrystalScene color="#fbbf24" active={spinning} height={200} />

        {errMsg && (
          <div className="alert alert-error" style={{ marginTop: 12 }}>
            {errMsg}
          </div>
        )}

        {reward !== null && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            Chúc mừng! Bạn nhận được <strong>+{formatCoin(reward)} Coin</strong>.
          </div>
        )}

        <button
          type="button"
          className="cf-btn-primary lp-btn-lg"
          style={{ marginTop: 16 }}
          disabled={!user || !canClaim || spinning}
          onClick={claim}
        >
          {spinning
            ? "Đang quay thưởng..."
            : canClaim
              ? "Nhận Bonus 24h miễn phí"
              : "Đã nhận hôm nay — Quay lại sau 24h"}
        </button>
      </section>
    </main>
  );
}

