import { useState } from "react";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";
import { RouletteSide, VoxelCoinScene } from "../components/three/VoxelCoinScene";

const SIDES: { id: RouletteSide; label: string; mult: number; color: string; hint: string }[] = [
  { id: "village", label: "Ngôi Làng", mult: 2, color: "#10b981", hint: "Tỉ lệ thắng · 25%" },
  { id: "steve", label: "Steve", mult: 2, color: "#38bdf8", hint: "Tỉ lệ thắng · 25%" },
  { id: "pillager", label: "Pillager", mult: 14, color: "#a855f7", hint: "Tỉ lệ thắng · 2% (1/50)" },
];

export function RoulettePage() {
  const { user, spinRoulette } = useApp();
  const [bet, setBet] = useState(5000);
  const [selected, setSelected] = useState<RouletteSide>("village");
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<RouletteSide | null>(null);
  const [history, setHistory] = useState<RouletteSide[]>([]);
  const [message, setMessage] = useState("");
  const [wonLast, setWonLast] = useState<boolean | null>(null);
  const [commitHash, setCommitHash] = useState(() =>
    Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(""),
  );

  const selectedInfo = SIDES.find((s) => s.id === selected) || SIDES[0];

  const adjustBet = (next: number) => {
    const capped = user ? Math.min(user.balance, Math.max(100, Math.floor(next))) : Math.max(100, Math.floor(next));
    setBet(capped);
  };

  const spin = async () => {
    if (!user || spinning) return;
    if (bet <= 0 || user.balance < bet) {
      setMessage("Số dư Coin không đủ.");
      setWonLast(false);
      return;
    }
    setMessage("");
    setWonLast(null);
    setSpinning(true);
    setWinner(null);

    const [res] = await Promise.all([
      spinRoulette(selected, bet),
      new Promise((resolve) => setTimeout(resolve, 1450)),
    ]);
    setSpinning(false);
    if (res.error || !res.resultSide) {
      setMessage(res.error || "Lỗi quay roulette.");
      setWonLast(false);
      return;
    }
    if (res.commitHash) setCommitHash(res.commitHash);
    setWinner(res.resultSide);
    setHistory((prev) => [res.resultSide!, ...prev].slice(0, 12));
    const sideInfo = SIDES.find((s) => s.id === res.resultSide)!;
    if ((res.payout || 0) > 0) {
      setWonLast(true);
      setMessage(`Trúng ${sideInfo.label}! Nhận +${formatCoin(res.payout || 0)} Coin.`);
    } else {
      setWonLast(false);
      setMessage(`Kết quả: ${sideInfo.label}. Chúc bạn may mắn lần sau!`);
    }
  };

  return (
    <main className="page narrow" id="main">
      <section className="jv-studio-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <p className="eyebrow" style={{ margin: 0 }}>
            <i /> Provably Fair · Commit #{commitHash}
          </p>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>
            Thắng dự kiến:{" "}
            <strong style={{ color: selectedInfo.color }}>
              {formatCoin(bet * selectedInfo.mult)} Coin
            </strong>
          </span>
        </div>

        <h1 style={{ marginTop: 8, marginBottom: 4 }}>Coinflip Roulette</h1>
        <p style={{ color: "hsl(var(--text-muted))", marginTop: 0 }}>
          Đoán Ngôi Làng (2x · 25%), Steve (2x · 25%) hoặc Pillager (14x · 2%) — chế độ tỷ lệ thấp.
        </p>

        <div
          className="jv-stage-3d"
          data-phase={spinning ? "opening" : winner ? "revealed" : "idle"}
          style={
            {
              "--stage-accent": winner
                ? SIDES.find((s) => s.id === winner)?.color
                : selectedInfo.color,
            } as React.CSSProperties
          }
        >
          <span className="jv-3d-badge">
            <i /> Blender 3D Medallion · {spinning ? "Đang tung xu…" : winner ? `Kết quả: ${SIDES.find((s) => s.id === winner)?.label}` : "Sẵn sàng"}
          </span>
          <VoxelCoinScene spinning={spinning} winner={winner} />
        </div>

        {history.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
            <span style={{ fontSize: "0.74rem", fontFamily: "var(--font-mono)", color: "hsl(var(--text-muted))" }}>
              Gần đây:
            </span>
            {history.map((h, i) => {
              const info = SIDES.find((s) => s.id === h)!;
              return (
                <span
                  key={`${h}-${i}`}
                  style={{
                    padding: "2px 8px",
                    borderRadius: 999,
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    background: `color-mix(in srgb, ${info.color} 18%, transparent)`,
                    border: `1px solid ${info.color}`,
                    color: info.color,
                  }}
                >
                  {info.label}
                </span>
              );
            })}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 16 }}>
          {SIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelected(s.id)}
              className={`jv-side-card ${selected === s.id ? "is-selected" : ""} ${winner === s.id ? "is-winner" : ""}`}
              style={{ "--side-color": s.color } as React.CSSProperties}
            >
              <div style={{ fontSize: "1rem" }}>{s.label}</div>
              <div style={{ color: s.color, fontSize: "1.1rem", fontFamily: "var(--font-mono)" }}>
                {s.mult}x
              </div>
              <div style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>{s.hint}</div>
            </button>
          ))}
        </div>

        <div className="jv-chip-row">
          <button type="button" className="jv-chip" onClick={() => adjustBet(bet + 1000)}>+1K</button>
          <button type="button" className="jv-chip" onClick={() => adjustBet(bet + 5000)}>+5K</button>
          <button type="button" className="jv-chip" onClick={() => adjustBet(bet / 2)}>½</button>
          <button type="button" className="jv-chip" onClick={() => adjustBet(bet * 2)}>2x</button>
          {user && (
            <button type="button" className="jv-chip" onClick={() => adjustBet(user.balance)}>
              MAX
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 12, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="number"
            min={100}
            step={500}
            value={bet}
            onChange={(e) => setBet(Number(e.target.value) || 0)}
            aria-label="Số Coin đặt cược"
            style={{
              flex: 1,
              minWidth: 160,
              padding: "11px 14px",
              borderRadius: 12,
              border: "1px solid hsl(var(--border-strong))",
              background: "hsl(var(--surface-overlay))",
              color: "inherit",
              fontFamily: "var(--font-mono)",
              fontWeight: 700,
            }}
          />
          <button
            type="button"
            className="cf-btn-primary lp-btn-lg"
            disabled={spinning || !user}
            onClick={spin}
          >
            {spinning ? "Đang quay..." : "Đặt cược & Quay"}
          </button>
        </div>

        {message && (
          <div
            className={`alert ${wonLast ? "alert-info" : "alert-error"}`}
            role="status"
            style={{ marginTop: 14 }}
          >
            {message}
          </div>
        )}
      </section>
    </main>
  );
}
