import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { CaseItemPoolEntry, RARITY_LABELS, formatCoin, getRarityIcon } from "../data/jellyvale";

const BOTS = ["NightOwl", "SlimeAI", "BeeKeeper", "JellyBot", "GolemAI"];

export function BattlesPage() {
  const { user, cases, playBattle } = useApp();
  const [selectedCaseId, setSelectedCaseId] = useState(cases[0]?.id || "jelly-starter");
  const [botIndex, setBotIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [result, setResult] = useState<{
    playerItem: CaseItemPoolEntry;
    botItem: CaseItemPoolEntry;
    won: boolean;
    tieBreak?: boolean;
  } | null>(null);

  const botName = BOTS[botIndex % BOTS.length];
  const activeCase = cases.find((c) => c.id === selectedCaseId) || cases[0];
  const isEmptyPool = Boolean(activeCase && activeCase.pool.length === 0);

  const startBattle = async () => {
    if (!user || busy || !activeCase) return;
    if (activeCase.pool.length === 0) {
      setErrMsg("Rương này đang trống — chưa có vật phẩm để thi đấu.");
      return;
    }
    if (user.balance < activeCase.price) {
      setErrMsg(`Không đủ Coin (cần ${activeCase.priceFmt} Coin).`);
      return;
    }
    setBusy(true);
    setErrMsg("");
    setResult(null);

    const [res] = await Promise.all([
      playBattle(activeCase.id, botName),
      new Promise((resolve) => setTimeout(resolve, 1050)),
    ]);
    setBusy(false);
    if (res.error) {
      setErrMsg(res.error);
      return;
    }
    if (res.playerItem && res.botItem) {
      setResult({
        playerItem: res.playerItem,
        botItem: res.botItem,
        won: Boolean(res.won),
        tieBreak: Boolean(res.tieBreak),
      });
    }
  };

  if (!activeCase) {
    return (
      <main className="page narrow" id="main">
        <section className="jv-studio-panel" style={{ textAlign: "center", padding: "36px 22px" }}>
          <p className="eyebrow" style={{ margin: 0 }}>
            <i /> Đấu trường 1v1 · Case Battle
          </p>
          <h1 style={{ margin: "8px 0 6px" }}>Chưa có rương thi đấu</h1>
          <p style={{ color: "hsl(var(--text-muted))", maxWidth: 460, margin: "0 auto 16px" }}>
            Hệ thống rương hiện đang trống (0 rương). Hãy quay lại sau khi Quản trị viên tạo rương mới.
          </p>
          {user?.role === "admin" && (
            <Link className="cf-btn-primary" to="/admin" style={{ padding: "9px 16px" }}>
              ⚙️ Vào Quản trị tạo rương mới
            </Link>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="page narrow" id="main">
      <section className="jv-studio-panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              <i /> Đấu trường 1v1 · Winner Takes All
            </p>
            <h1 style={{ margin: "6px 0 4px" }}>Case Battle</h1>
          </div>
          <button
            type="button"
            className="jv-chip"
            disabled={busy}
            onClick={() => setBotIndex((i) => (i + 1) % BOTS.length)}
          >
            Đổi đối thủ: {botName} ↻
          </button>
        </div>

        <p style={{ color: "hsl(var(--text-muted))", marginTop: 4 }}>
          Đấu mở rương chế độ Khó với bot <strong>{botName}</strong> (Bot ưu thế 2 lượt mở, hòa chỉ 20% thắng — tỉ lệ thắng ~20–27%).
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            padding: 14,
            marginTop: 14,
            borderRadius: 14,
            background: "hsl(var(--surface-overlay))",
            border: `1px solid ${activeCase.accent}`,
            flexWrap: "wrap",
          }}
        >
          <img
            src={activeCase.image}
            alt=""
            width={72}
            height={72}
            style={{ objectFit: "contain", filter: "drop-shadow(0 8px 14px rgba(0,0,0,0.32))" }}
          />
          <div style={{ flex: 1, minWidth: 200 }}>
            <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "hsl(var(--text-muted))" }}>
              Chọn rương thi đấu:
              <select
                value={selectedCaseId}
                onChange={(e) => {
                  setSelectedCaseId(e.target.value);
                  setResult(null);
                }}
                disabled={busy}
                style={{
                  display: "block",
                  width: "100%",
                  marginTop: 6,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid hsl(var(--border-strong))",
                  background: "hsl(var(--surface-raised))",
                  color: "inherit",
                  fontWeight: 700,
                }}
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.pool.length === 0 ? "Rương trống" : `${c.priceFmt} Coin`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            className="cf-btn-primary lp-btn-lg"
            disabled={busy || !user || isEmptyPool || user.balance < activeCase.price}
            onClick={startBattle}
          >
            {isEmptyPool
              ? "Rương đang trống"
              : busy
                ? "Đang giao tranh..."
                : `Tạo trận (${activeCase.priceFmt} Coin)`}
          </button>
        </div>

        {errMsg && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
            {errMsg}
          </div>
        )}

        <div className="jv-battle-arena">
          <div className={`jv-battle-slot ${result ? (result.won ? "is-win" : "is-lose") : ""}`}>
            <span style={{ fontSize: "0.76rem", fontFamily: "var(--font-mono)", opacity: 0.8 }}>
              {user?.username || "Bạn"} (BẠN)
            </span>
            {result ? (
              <>
                <img
                  src={getRarityIcon(result.playerItem.rarity)}
                  alt=""
                  width={68}
                  height={68}
                  style={{ objectFit: "contain", filter: `drop-shadow(0 8px 16px ${result.playerItem.color})` }}
                />
                <span style={{ fontSize: "0.72rem", fontWeight: 700, color: result.playerItem.color }}>
                  {RARITY_LABELS[result.playerItem.rarity]}
                </span>
                <strong>{result.playerItem.name}</strong>
                <div style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)", fontWeight: 700 }}>
                  {formatCoin(result.playerItem.value)} Coin
                </div>
              </>
            ) : (
              <>
                <img src={activeCase.image} alt="" width={68} height={68} style={{ objectFit: "contain", opacity: busy ? 1 : 0.65 }} />
                <span style={{ fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                  {busy ? "Đang mở rương…" : "Sẵn sàng vào trận"}
                </span>
              </>
            )}
          </div>

          <div className={`jv-battle-vs ${busy ? "is-busy" : ""}`}>VS</div>

          <div className={`jv-battle-slot ${result ? (!result.won ? "is-win" : "is-lose") : ""}`}>
            <span style={{ fontSize: "0.76rem", fontFamily: "var(--font-mono)", opacity: 0.8 }}>
              {botName} (BOT)
            </span>
            {result ? (
              <>
                <img
                  src={getRarityIcon(result.botItem.rarity)}
                  alt=""
                  width={68}
                  height={68}
                  style={{ objectFit: "contain", filter: `drop-shadow(0 8px 16px ${result.botItem.color})` }}
                />
                <span style={{ fontSize: "0.72rem", fontWeight: 700, color: result.botItem.color }}>
                  {RARITY_LABELS[result.botItem.rarity]}
                </span>
                <strong>{result.botItem.name}</strong>
                <div style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)", fontWeight: 700 }}>
                  {formatCoin(result.botItem.value)} Coin
                </div>
              </>
            ) : (
              <>
                <img src={activeCase.image} alt="" width={68} height={68} style={{ objectFit: "contain", opacity: busy ? 1 : 0.65 }} />
                <span style={{ fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                  {busy ? "Đang mở rương…" : "Đang chờ đối thủ"}
                </span>
              </>
            )}
          </div>
        </div>

        {result && (
          <div
            className={`alert ${result.won ? "alert-info" : "alert-error"}`}
            role="status"
            style={{ marginTop: 16, textAlign: "center", fontWeight: 700 }}
          >
            {result.tieBreak && <span style={{ display: "block", fontSize: "0.78rem", opacity: 0.85, marginBottom: 4 }}>⚖️ Hòa giá trị · Tung xu phụ 20% thắng</span>}
            {result.won
              ? `Chiến thắng! Bạn mang cả 2 vật phẩm về túi (tổng ${formatCoin(result.playerItem.value + result.botItem.value)} Coin).`
              : `${botName} thắng lượt này (${formatCoin(result.botItem.value)} vs ${formatCoin(result.playerItem.value)} Coin). Thử phục thù ngay!`}
          </div>
        )}
      </section>
    </main>
  );
}
