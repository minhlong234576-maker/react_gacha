import { useState } from "react";
import { useApp } from "../context/AppContext";
import { CaseItemPoolEntry, formatCoin } from "../data/jellyvale";

const BOTS = ["NightOwl", "SlimeAI", "BeeKeeper", "JellyBot", "GolemAI"];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function BattlesPage() {
  const { user, cases, playBattle } = useApp();
  const [selectedCaseId, setSelectedCaseId] = useState(cases[0]?.id || "jelly-starter");
  const [botName] = useState(() => pickRandom(BOTS));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    playerItem: CaseItemPoolEntry;
    botItem: CaseItemPoolEntry;
    won: boolean;
  } | null>(null);

  const activeCase = cases.find((c) => c.id === selectedCaseId) || cases[0];

  const startBattle = async () => {
    if (!user || busy || !activeCase) return;
    if (user.balance < activeCase.price) return;
    setBusy(true);
    setResult(null);

    const [res] = await Promise.all([
      playBattle(activeCase.id, botName),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);
    setBusy(false);
    if (res.playerItem && res.botItem) {
      setResult({
        playerItem: res.playerItem,
        botItem: res.botItem,
        won: Boolean(res.won),
      });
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
        <h1>Case Battle</h1>
        <p style={{ color: "hsl(var(--text-muted))" }}>
          Đấu mở rương 1v1 với bot <strong>{botName}</strong>. Tổng giá trị cao hơn mang hết đồ về!
        </p>

        <label style={{ display: "block", marginTop: 14, fontWeight: 600 }}>
          Chọn rương thi đấu:
          <select
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            style={{
              display: "block",
              width: "100%",
              marginTop: 6,
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid hsl(var(--border-subtle))",
              background: "hsl(var(--surface-overlay))",
              color: "inherit",
            }}
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.priceFmt} Coin
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="cf-btn-primary"
          style={{ marginTop: 16 }}
          disabled={busy || !user || user.balance < activeCase.price}
          onClick={startBattle}
        >
          {busy ? "Đang đấu..." : `Tạo trận (${activeCase.priceFmt} Coin)`}
        </button>

        {result && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 20 }}>
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                border: `2px solid ${result.won ? "hsl(var(--positive))" : "hsl(var(--border-subtle))"}`,
                background: "hsl(var(--surface-overlay))",
              }}
            >
              <div style={{ fontSize: "0.8rem", opacity: 0.75 }}>{user?.username} (Bạn)</div>
              <strong>{result.playerItem.name}</strong>
              <div style={{ color: "hsl(var(--accent-text))", fontWeight: 700 }}>
                {formatCoin(result.playerItem.value)} Coin
              </div>
            </div>
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                border: `2px solid ${!result.won ? "hsl(var(--negative))" : "hsl(var(--border-subtle))"}`,
                background: "hsl(var(--surface-overlay))",
              }}
            >
              <div style={{ fontSize: "0.8rem", opacity: 0.75 }}>{botName} (Bot)</div>
              <strong>{result.botItem.name}</strong>
              <div style={{ color: "hsl(var(--accent-text))", fontWeight: 700 }}>
                {formatCoin(result.botItem.value)} Coin
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

