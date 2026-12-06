import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { RARITY_LABELS, Rarity, formatCoin, getRarityIcon } from "../data/jellyvale";

const RARITY_FILTERS: { id: "all" | Rarity; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "covert", label: "Thần thoại" },
  { id: "classified", label: "Cực hiếm" },
  { id: "restricted", label: "Hiếm" },
  { id: "milspec", label: "Quân dụng" },
  { id: "industrial", label: "Công nghiệp" },
  { id: "consumer", label: "Phổ thông" },
];

type SortBy = "newest" | "price_desc" | "price_asc";

export function InventoryPage() {
  const { user, inventory, sellInventoryItem, sellAllInventory, withdrawInventoryItem } = useApp();
  const [search, setSearch] = useState("");
  const [rarityFilter, setRarityFilter] = useState<"all" | Rarity>("all");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [sellingUid, setSellingUid] = useState<string | null>(null);
  const [withdrawingUid, setWithdrawingUid] = useState<string | null>(null);
  const [sellingAll, setSellingAll] = useState(false);
  const [notice, setNotice] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const totalValue = useMemo(
    () => inventory.reduce((sum, item) => sum + item.value, 0),
    [inventory],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inventory.filter(
      (i) =>
        (rarityFilter === "all" || i.rarity === rarityFilter) &&
        (!q || i.name.toLowerCase().includes(q) || i.item_id.toLowerCase().includes(q)),
    );
    return list.sort((a, b) => {
      if (sortBy === "price_desc") return b.value - a.value;
      if (sortBy === "price_asc") return a.value - b.value;
      return b.obtainedAt - a.obtainedAt;
    });
  }, [inventory, search, rarityFilter, sortBy]);

  const handleSell = async (uid: string, name: string, value: number) => {
    setSellingUid(uid);
    setNotice("");
    setErrMsg("");
    setTimeout(async () => {
      const res = await sellInventoryItem(uid);
      setSellingUid(null);
      if (res?.error) setErrMsg(res.error);
      else setNotice(`Đã bán "${name}" nhận +${formatCoin(value)} Coin.`);
    }, 240);
  };

  const handleSellAll = async () => {
    if (!inventory.length || sellingAll) return;
    if (!window.confirm(`Bán toàn bộ ${inventory.length} vật phẩm lấy ${formatCoin(totalValue)} Coin?`)) {
      return;
    }
    setSellingAll(true);
    setNotice("");
    setErrMsg("");
    const res = await sellAllInventory();
    setSellingAll(false);
    if (res.error) setErrMsg(res.error);
    else setNotice(`Đã bán toàn bộ túi đồ, nhận +${formatCoin(res.totalSold || 0)} Coin!`);
  };

  const handleWithdraw = async (uid: string, name: string, itemId: string) => {
    setWithdrawingUid(uid);
    setNotice("");
    setErrMsg("");
    const res = await withdrawInventoryItem(uid);
    setWithdrawingUid(null);
    if (res.error) setErrMsg(res.error);
    else {
      const method = res.giveMethod || (itemId.startsWith("minecraft:") ? "minecraft:give" : "nexo give");
      setNotice(`Đã gửi lệnh rút "${name}" (${method}) thẳng vào server Minecraft!`);
    }
  };

  return (
    <main className="page" id="main">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <p className="eyebrow">
            <i /> Kho đồ cá nhân
          </p>
          <h1 style={{ margin: "4px 0" }}>Túi đồ ({inventory.length} món)</h1>
          <p className="meta" style={{ margin: 0 }}>
            Tổng giá trị: <strong className="text-accent">{formatCoin(totalValue)} Coin</strong> ·
            Bán lấy Coin, nâng cấp 2→1 hoặc rút vào game bằng <code>nexo give</code> /{" "}
            <code>minecraft:give</code>.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link className="cf-btn-ghost" to="/upgrade">
            Đi Nâng cấp
          </Link>
          <Link className="cf-btn-primary" to="/gacha">
            Mở thêm rương
          </Link>
        </div>
      </div>

      {errMsg && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>
          {errMsg}
        </div>
      )}
      {notice && (
        <div className="alert alert-info" role="status" style={{ marginBottom: 14 }}>
          {notice}
        </div>
      )}

      {!user ? (
        <section
          style={{
            background: "hsl(var(--surface-raised))",
            border: "2px solid hsl(var(--border-strong))",
            padding: 32,
            textAlign: "center",
          }}
        >
          <p className="meta">Bạn cần đăng nhập tài khoản Minecraft để xem túi đồ.</p>
          <Link className="empty-cta" to="/login?next=%2Finventory">
            Đăng nhập Minecraft
          </Link>
        </section>
      ) : (
        <>
          <div className="form-bar">
            <input
              type="search"
              className="field-search"
              placeholder="Tìm vật phẩm trong túi..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="field-select"
              aria-label="Sắp xếp túi đồ"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
            >
              <option value="newest">Mới nhất</option>
              <option value="price_desc">Giá cao → thấp</option>
              <option value="price_asc">Giá thấp → cao</option>
            </select>
            <span className="result-count">
              Hiện {filtered.length} / {inventory.length} món
            </span>
            {inventory.length > 0 && (
              <button
                type="button"
                className="cf-btn-primary"
                style={{ padding: "8px 14px", fontSize: 12.5 }}
                disabled={sellingAll}
                onClick={handleSellAll}
              >
                {sellingAll ? "Đang bán..." : `Bán tất cả (${formatCoin(totalValue)} Coin)`}
              </button>
            )}
          </div>

          <div className="jv-chip-row" style={{ marginBottom: 14 }}>
            {RARITY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`jv-chip ${rarityFilter === f.id ? "is-active" : ""}`}
                onClick={() => setRarityFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <section
              style={{
                background: "hsl(var(--surface-raised))",
                border: "2px solid hsl(var(--border-strong))",
                padding: 32,
                textAlign: "center",
              }}
            >
              <p className="meta">
                {inventory.length === 0
                  ? "Túi đồ đang trống — hãy mở rương để nhận vật phẩm đầu tiên!"
                  : "Không tìm thấy vật phẩm phù hợp."}
              </p>
              {inventory.length === 0 && (
                <Link className="empty-cta" to="/gacha">
                  Mở rương ngay
                </Link>
              )}
            </section>
          ) : (
            <div className="contents">
              {filtered.map((item) => {
                const isSelling = sellingUid === item.uid;
                const isWithdrawing = withdrawingUid === item.uid;
                return (
                  <article
                    key={item.uid}
                    className={`item-card inv-card ${isSelling ? "is-selling" : ""}`}
                    style={
                      {
                        "--rarity": item.color,
                        borderBottom: `4px solid ${item.color}`,
                      } as React.CSSProperties
                    }
                  >
                    <div className="art" style={{ "--rarity": item.color } as React.CSSProperties}>
                      <img src={getRarityIcon(item.rarity)} alt="" loading="lazy" />
                    </div>
                    <h3 className="name" title={item.name}>
                      {item.name}
                    </h3>
                    <div className="meta-row">
                      <span style={{ fontSize: 11, color: item.color, fontWeight: 700 }}>
                        {RARITY_LABELS[item.rarity]}
                      </span>
                      <span className="price" style={{ fontSize: 12 }}>
                        {formatCoin(item.value)} Coin
                      </span>
                    </div>
                    <div className="inv-actions">
                      <button
                        type="button"
                        className="cf-btn-primary"
                        disabled={isSelling || isWithdrawing}
                        onClick={() => handleSell(item.uid, item.name, item.value)}
                      >
                        Bán
                      </button>
                      <button
                        type="button"
                        className={`cf-btn-ghost withdraw-one ${isWithdrawing ? "is-withdrawing" : ""}`}
                        disabled={isSelling || isWithdrawing}
                        onClick={() => handleWithdraw(item.uid, item.name, item.item_id)}
                      >
                        {isWithdrawing ? "Đang rút..." : "Rút game"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}

