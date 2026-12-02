import { useState } from "react";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";
import { RouletteSide, VoxelCoinScene } from "../components/three/VoxelCoinScene";

const SIDES: { id: RouletteSide; label: string; mult: number; color: string }[] = [
  { id: "village", label: "Ngôi Làng", mult: 2, color: "#10b981" },
  { id: "steve", label: "Steve", mult: 2, color: "#38bdf8" },
  { id: "pillager", label: "Pillager", mult: 14, color: "#a855f7" },
];

export function RoulettePage() {
  const { user, spinRoulette } = useApp();
  const [bet, setBet] = useState(5000);
  const [selected, setSelected] = useState<RouletteSide>("village");
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<RouletteSide | null>(null);
  const [message, setMessage] = useState("");
  const [commitHash, setCommitHash] = useState(() =>
    Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(""),
  );

  const spin = async () => {
    if (!user || spinning) return;
    if (bet <= 0 || user.balance < bet) {
      setMessage("Số dư Coin không đủ.");
      return;
    }
    setMessage("");
    setSpinning(true);
    setWinner(null);

    const [res] = await Promise.all([
      spinRoulette(selected, bet),
      new Promise((resolve) => setTimeout(resolve, 1300)),
    ]);
    setSpinning(false);
    if (res.error || !res.resultSide) {
      setMessage(res.error || "Lỗi quay roulette.");
      return;
    }
    if (res.commitHash) setCommitHash(res.commitHash);
    setWinner(res.resultSide);
    const sideInfo = SIDES.find((s) => s.id === res.resultSide)!;
    if ((res.payout || 0) > 0) {
      setMessage(`Trúng ${sideInfo.label}! Nhận +${formatCoin(res.payout || 0)} Coin.`);
    } else {
      setMessage(`Kết quả: ${sideInfo.label}. Chúc bạn may mắn lần sau!`);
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
        }}
      >
        <p className="eyebrow">
          <i /> Provably Fair · Commit #{commitHash}
        </p>
        <h1 style={{ marginTop: 4 }}>Coinflip Roulette</h1>
        <p style={{ color: "hsl(var(--text-muted))" }}>
          Đoán Ngôi Làng (2x), Steve (2x) hoặc Pillager (14x).
        </p>

        <VoxelCoinScene spinning={spinning} winner={winner} />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 12 }}>
          {SIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelected(s.id)}
              style={{
                padding: "12px 10px",
                borderRadius: 12,
                border:
                  selected === s.id
                    ? `2px solid ${s.color}`
                    : "1px solid hsl(var(--border-subtle))",
                background: "hsl(var(--surface-overlay))",
                cursor: "pointer",
                color: "inherit",
                fontWeight: 700,
              }}
            >
              <div>{s.label}</div>
              <div style={{ color: s.color, fontSize: "0.85rem" }}>{s.mult}x</div>
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 16, alignItems: "center" }}>
          <input
            type="number"
            min={100}
            step={500}
            value={bet}
            onChange={(e) => setBet(Number(e.target.value) || 0)}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid hsl(var(--border-subtle))",
              background: "hsl(var(--surface-overlay))",
              color: "inherit",
            }}
          />
          <button
            type="button"
            className="cf-btn-primary"
            disabled={spinning || !user}
            onClick={spin}
          >
            {spinning ? "Đang quay..." : "Đặt cược & Quay"}
          </button>
        </div>

        {message && (
          <div className="alert alert-info" style={{ marginTop: 14 }}>
            {message}
          </div>
        )}
      </section>
    </main>
  );
}

