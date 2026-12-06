import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { InventoryItem, useApp } from "../context/AppContext";
import { CaseItemPoolEntry, RARITY_LABELS, formatCoin, getRarityIcon } from "../data/jellyvale";

type TargetSort = "price_asc" | "price_desc" | "chance_desc";

interface SpinSnapshot {
  items: InventoryItem[];
  target: CaseItemPoolEntry;
  chance: number;
  totalInput: number;
}

export function UpgradePage() {
  const navigate = useNavigate();
  const { user, cases, inventory, upgradeItems } = useApp();
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [targetId, setTargetId] = useState<string>("royal_36");
  const [stakeSearch, setStakeSearch] = useState("");
  const [targetSearch, setTargetSearch] = useState("");
  const [targetSort, setTargetSort] = useState<TargetSort>("price_asc");

  const [upgrading, setUpgrading] = useState(false);
  const [spinSnapshot, setSpinSnapshot] = useState<SpinSnapshot | null>(null);
  const [wheelDeg, setWheelDeg] = useState(0);
  const [stageFx, setStageFx] = useState<"" | "fx-stage-win" | "fx-stage-lose">("");
  const [resultInfo, setResultInfo] = useState<{ ok: boolean; text: string } | null>(null);

  const spinRafRef = useRef<number | null>(null);
  const wheelDegRef = useRef(0);
  const pendingCommitRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (spinRafRef.current !== null) {
        window.cancelAnimationFrame(spinRafRef.current);
      }
      pendingCommitRef.current?.();
      pendingCommitRef.current = null;
    };
  }, []);

  const inventoryUidSet = useMemo(() => new Set(inventory.map((i) => i.uid)), [inventory]);
  const activeSelectedUids = useMemo(
    () => selectedUids.filter((uid) => inventoryUidSet.has(uid)),
    [inventoryUidSet, selectedUids],
  );

  const selectedItems = useMemo(
    () => inventory.filter((i) => activeSelectedUids.includes(i.uid)),
    [inventory, activeSelectedUids],
  );
  const totalInputValue = selectedItems.reduce((s, i) => s + i.value, 0);
  const selectedItemIds = useMemo(
    () => new Set(selectedItems.map((i) => i.item_id)),
    [selectedItems],
  );

  const allTargets = useMemo(() => {
    const map = new Map<string, (typeof cases)[number]["pool"][number] & { caseId: string }>();
    for (const c of cases) {
      for (const p of c.pool) {
        if (p.value > 0 && !map.has(p.item_id)) {
          map.set(p.item_id, { ...p, caseId: c.id });
        }
      }
    }
    return Array.from(map.values());
  }, [cases]);

  const calcChance = (targetValue: number) => {
    if (totalInputValue <= 0 || targetValue <= 0) return 0;
    return Math.min(85, Math.max(1, (90 * totalInputValue) / targetValue));
  };

  const targetItem =
    allTargets.find((t) => t.item_id === targetId && !selectedItemIds.has(t.item_id)) ||
    allTargets.find((t) => !selectedItemIds.has(t.item_id)) ||
    allTargets[allTargets.length - 1];

  const liveChance =
    selectedItems.length === 2 && targetItem && !selectedItemIds.has(targetItem.item_id)
      ? calcChance(targetItem.value)
      : 0;

  const displayStakes = spinSnapshot ? spinSnapshot.items : selectedItems;
  const displayTarget = spinSnapshot ? spinSnapshot.target : targetItem;
  const displayInputValue = spinSnapshot ? spinSnapshot.totalInput : totalInputValue;
  const chance = spinSnapshot ? spinSnapshot.chance : liveChance;

  const filteredInventory = useMemo(() => {
    const q = stakeSearch.trim().toLowerCase();
    return inventory.filter(
      (i) => !q || i.name.toLowerCase().includes(q) || i.item_id.toLowerCase().includes(q),
    );
  }, [inventory, stakeSearch]);

  const filteredTargets = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    const list = allTargets.filter(
      (t) =>
        !selectedItemIds.has(t.item_id) &&
        (!q || t.name.toLowerCase().includes(q) || t.item_id.toLowerCase().includes(q)),
    );
    return list.sort((a, b) => {
      if (targetSort === "price_desc") return b.value - a.value;
      if (targetSort === "chance_desc") {
        return totalInputValue > 0 ? calcChance(b.value) - calcChance(a.value) : a.value - b.value;
      }
      return a.value - b.value;
    });
  }, [allTargets, selectedItemIds, targetSearch, targetSort, totalInputValue]);

  const toggleStake = (uid: string) => {
    if (upgrading) return;
    setResultInfo(null);
    setStageFx("");
    setSpinSnapshot(null);
    setSelectedUids((prev) => {
      const valid = prev.filter((id) => inventoryUidSet.has(id));
      return valid.includes(uid)
        ? valid.filter((id) => id !== uid)
        : valid.length >= 2
          ? [valid[1], uid]
          : [...valid, uid];
    });
  };

  const quickPickTwo = () => {
    if (upgrading || filteredInventory.length < 2) return;
    setResultInfo(null);
    setStageFx("");
    setSpinSnapshot(null);
    setSelectedUids([filteredInventory[0].uid, filteredInventory[1].uid]);
  };

  const handleUpgrade = async () => {
    if (upgrading) return;
    if (!user) {
      navigate("/login?next=%2Fupgrade");
      return;
    }
    if (inventory.length < 2) {
      setResultInfo({
        ok: false,
        text: "Bạn cần ít nhất 2 vật phẩm trong túi đồ để nâng cấp. Hãy mở thêm rương!",
      });
      return;
    }
    if (selectedItems.length !== 2) {
      setResultInfo({
        ok: false,
        text: `Hãy chọn đủ 2 vật phẩm cược ở danh sách bên dưới (đã chọn ${selectedItems.length}/2).`,
      });
      return;
    }
    if (!targetItem) {
      setResultInfo({ ok: false, text: "Vui lòng chọn 1 vật phẩm đích." });
      return;
    }
    if (selectedItemIds.has(targetItem.item_id)) {
      setResultInfo({ ok: false, text: "Không thể chọn đích trùng ID với đồ cược." });
      return;
    }

    setUpgrading(true);
    setSpinSnapshot({
      items: selectedItems,
      target: targetItem,
      chance: liveChance,
      totalInput: totalInputValue,
    });
    setResultInfo(null);
    setStageFx("");

    const res = await upgradeItems(activeSelectedUids, targetItem.item_id, true);
    if (res.error) {
      setUpgrading(false);
      setSpinSnapshot(null);
      setResultInfo({ ok: false, text: res.error });
      return;
    }

    pendingCommitRef.current = res.commitResult || null;
    const activeChance = res.chance ?? liveChance;
    const rollPct =
      res.roll ?? (res.success ? activeChance * 0.5 : activeChance + (100 - activeChance) * 0.5);
    const targetSectorAngle = (rollPct / 100) * 360;

    // Spin 4 full turns via requestAnimationFrame (works even with prefers-reduced-motion)
    const startDeg = wheelDegRef.current;
    const base = Math.ceil(startDeg / 360) * 360 + 1440;
    const endDeg = base + (360 - targetSectorAngle);
    const durationMs = 2350;
    const startTime = performance.now();

    if (spinRafRef.current !== null) {
      window.cancelAnimationFrame(spinRafRef.current);
    }

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth quintic ease-out deceleration
      const eased = 1 - Math.pow(1 - t, 4);
      const nextDeg = startDeg + (endDeg - startDeg) * eased;
      wheelDegRef.current = nextDeg;
      setWheelDeg(nextDeg);

      if (t < 1) {
        spinRafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      spinRafRef.current = null;
      pendingCommitRef.current?.();
      pendingCommitRef.current = null;
      setUpgrading(false);
      setSelectedUids([]);
      if (res.success) {
        setStageFx("fx-stage-win");
        setResultInfo({
          ok: true,
          text: `Thành công! Nhận ${targetItem.name} (+${formatCoin(targetItem.value)} Coin).`,
        });
      } else {
        setStageFx("fx-stage-lose");
        setResultInfo({
          ok: false,
          text: "Thất bại! Hai vật phẩm cược đã biến mất.",
        });
      }
    };

    spinRafRef.current = window.requestAnimationFrame(tick);
  };

  const winSliceDeg = (chance / 100) * 360;

  return (
    <main className="page" id="main">
      <div style={{ marginBottom: 14 }}>
        <p className="eyebrow">
          <i /> Cơ chế 2 → 1 · Chống trùng ID
        </p>
        <h1 style={{ margin: "4px 0" }}>Nâng cấp vật phẩm</h1>
        <p className="meta" style={{ margin: 0 }}>
          Chọn 2 món trong túi đồ và 1 món đích — tỉ lệ thành công = 90% × tổng giá cược / giá
          đích (tối đa 85%).
        </p>
      </div>

      {/* Sân khấu nâng cấp 3 cột: Đồ cược | Vòng quay tỉ lệ | Đồ đích */}
      <section className={`upgrade-stage js-stage ${stageFx}`} aria-label="Sân khấu nâng cấp">
        <div className="slot-card">
          <p className="eyebrow slot-eyebrow">Đồ cược ({displayStakes.length}/2)</p>
          {displayStakes.length === 0 ? (
            <p className="meta" style={{ marginTop: 12 }}>
              Chọn 2 món từ túi đồ bên dưới
            </p>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: displayStakes.length === 2 ? "1fr 1fr" : "1fr",
                gap: 10,
                width: "100%",
                marginTop: 10,
              }}
            >
              {displayStakes.map((item) => (
                <div
                  key={item.uid}
                  style={{
                    padding: 8,
                    borderBottom: `3px solid ${item.color}`,
                    background: "hsl(var(--surface-overlay))",
                  }}
                >
                  <img src={getRarityIcon(item.rarity)} alt="" style={{ height: 54, objectFit: "contain" }} />
                  <div style={{ fontWeight: 700, fontSize: 12 }}>{item.name}</div>
                  <div style={{ fontSize: 11, color: "hsl(var(--mc-gold))", fontWeight: 800 }}>
                    {formatCoin(item.value)} Coin
                  </div>
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 10, fontSize: 12.5, fontWeight: 700 }}>
            Tổng cược: <span className="text-accent">{formatCoin(displayInputValue)} Coin</span>
          </div>
        </div>

        <div className="gauge-wrap">
          <div
            className={`wheel ${stageFx === "fx-stage-win" ? "fx-wheel-win" : ""}`}
            onClick={() => {
              if (!upgrading && user && selectedItems.length === 2 && targetItem) {
                void handleUpgrade();
              }
            }}
            style={{
              background: "hsl(var(--surface-sunken))",
              display: "grid",
              placeItems: "center",
              cursor: !upgrading && user && selectedItems.length === 2 ? "pointer" : "default",
            }}
          >
            <div className="wheel-pointer" aria-hidden="true" />
            <div
              data-testid="upgrade-wheel-disc"
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 10,
                borderRadius: "50%",
                backgroundImage: `repeating-conic-gradient(from 0deg, hsl(0 0% 100% / 0.24) 0deg 2deg, transparent 2deg 30deg), conic-gradient(hsl(var(--positive)) 0deg ${winSliceDeg}deg, hsl(var(--border-strong) / 0.35) ${winSliceDeg}deg 360deg)`,
                transform: `rotate(${wheelDeg}deg)`,
                willChange: "transform",
              }}
            />
            <div
              style={{
                position: "relative",
                zIndex: 1,
                width: "68%",
                height: "68%",
                borderRadius: "50%",
                background: "hsl(var(--surface-raised))",
                border: "2px solid hsl(var(--border-strong))",
                display: "grid",
                placeItems: "center",
                textAlign: "center",
                padding: 12,
              }}
            >
              <div>
                <div
                  className="gauge-pct"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "2rem",
                    lineHeight: 1.1,
                  }}
                >
                  {chance.toFixed(1)}%
                </div>
                <div className="meta" style={{ fontSize: 11, marginTop: 4 }}>
                  Tỉ lệ thành công
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="cf-btn-primary lp-btn-lg"
            disabled={upgrading}
            onClick={handleUpgrade}
          >
            {upgrading
              ? "Đang quay..."
              : !user
                ? "Đăng nhập để quay"
                : selectedItems.length < 2
                  ? `Chọn thêm ${2 - selectedItems.length} món`
                  : "Nâng cấp ngay"}
          </button>

          <p
            key={resultInfo?.text || "idle"}
            className={`up-result ${resultInfo ? (resultInfo.ok ? "text-positive" : "text-negative") : ""}`}
            aria-live="polite"
            style={{ margin: 0 }}
          >
            {resultInfo ? resultInfo.text : ""}
          </p>
        </div>

        <div
          className="slot-card"
          style={displayTarget ? { borderBottom: `4px solid ${displayTarget.color}` } : undefined}
        >
          <p className="eyebrow slot-eyebrow">Vật phẩm đích</p>
          {displayTarget ? (
            <>
              <img
                src={getRarityIcon(displayTarget.rarity)}
                alt=""
                style={{ marginTop: 10, height: 74, objectFit: "contain" }}
              />
              <div style={{ fontWeight: 700, marginTop: 8 }}>{displayTarget.name}</div>
              <div style={{ fontSize: 11.5, color: displayTarget.color, fontWeight: 700 }}>
                {RARITY_LABELS[displayTarget.rarity]}
              </div>
              <div style={{ marginTop: 6, fontWeight: 800, color: "hsl(var(--mc-gold))" }}>
                {formatCoin(displayTarget.value)} Coin
              </div>
              {displayInputValue > 0 && displayTarget.value <= displayInputValue && (
                <div style={{ marginTop: 6, fontSize: 11, color: "#ef4444", fontWeight: 700 }}>
                  ⚠️ Giá đích thấp hơn hoặc bằng tổng cược
                </div>
              )}
            </>
          ) : (
            <p className="meta">Chọn 1 vật phẩm đích</p>
          )}
        </div>
      </section>

      {/* Hai bảng chọn bên dưới: Túi đồ (trái) & Vật phẩm đích (phải) */}
      <div className="upgrade-lists">
        <section aria-label="Túi đồ cược">
          <div className="upgrade-head">
            <h2 className="upgrade-title">Túi đồ của bạn ({inventory.length})</h2>
            {user && filteredInventory.length >= 2 && selectedItems.length < 2 && (
              <button
                type="button"
                className="cf-btn-ghost"
                style={{ fontSize: 12, padding: "6px 10px" }}
                disabled={upgrading}
                onClick={quickPickTwo}
              >
                Chọn nhanh 2 món
              </button>
            )}
            <input
              id="stake-search"
              type="search"
              placeholder="Tìm đồ cược..."
              value={stakeSearch}
              onChange={(e) => setStakeSearch(e.target.value)}
            />
          </div>

          {!user ? (
            <div style={{ textAlign: "center", padding: "24px 8px" }}>
              <p className="meta">Bạn cần đăng nhập để chọn đồ từ túi.</p>
              <Link className="empty-cta" to="/login?next=%2Fupgrade">
                Đăng nhập Minecraft
              </Link>
            </div>
          ) : inventory.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 8px" }}>
              <p className="meta">Túi đồ đang trống — hãy mở rương để lấy đồ nâng cấp.</p>
              <Link className="empty-cta" to="/gacha">
                Mở rương ngay
              </Link>
            </div>
          ) : (
            <fieldset className="stake-fieldset">
              <legend className="visually-hidden">Chọn 2 vật phẩm cược</legend>
              <div className="pick-grid">
                {filteredInventory.map((item) => {
                  const checked = activeSelectedUids.includes(item.uid);
                  return (
                    <label
                      key={item.uid}
                      className={`item-card pick ${checked ? "on" : ""}`}
                      style={{ "--rarity": item.color } as React.CSSProperties}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={upgrading}
                        onChange={() => toggleStake(item.uid)}
                      />
                      <div className="art" style={{ "--rarity": item.color } as React.CSSProperties}>
                        <img src={getRarityIcon(item.rarity)} alt="" loading="lazy" />
                      </div>
                      <div className="name" title={item.name}>
                        {item.name}
                      </div>
                      <div className="price" style={{ fontSize: 11.5 }}>
                        {formatCoin(item.value)} Coin
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
        </section>

        <section aria-label="Vật phẩm đích">
          <div className="upgrade-head">
            <h2 className="upgrade-title">Vật phẩm đích ({filteredTargets.length})</h2>
            <input
              id="target-search"
              type="search"
              placeholder="Tìm món đích..."
              value={targetSearch}
              onChange={(e) => setTargetSearch(e.target.value)}
            />
            <select
              id="target-sort"
              aria-label="Sắp xếp vật phẩm đích"
              value={targetSort}
              onChange={(e) => setTargetSort(e.target.value as TargetSort)}
            >
              <option value="price_asc">Giá tăng dần</option>
              <option value="price_desc">Giá giảm dần</option>
              <option value="chance_desc">Tỉ lệ cao nhất</option>
            </select>
          </div>

          <div className="pick-grid">
            {filteredTargets.map((t) => {
              const checked = targetItem?.item_id === t.item_id;
              const estChance = calcChance(t.value);
              return (
                <label
                  key={t.item_id}
                  className={`item-card pick ${checked ? "on" : ""}`}
                  style={{ "--rarity": t.color } as React.CSSProperties}
                >
                  <input
                    type="radio"
                    name="target-item"
                    checked={checked}
                    disabled={upgrading}
                    onChange={() => {
                      setTargetId(t.item_id);
                      setResultInfo(null);
                      setStageFx("");
                      setSpinSnapshot(null);
                    }}
                  />
                  <div className="art" style={{ "--rarity": t.color } as React.CSSProperties}>
                    <img src={getRarityIcon(t.rarity)} alt="" loading="lazy" />
                  </div>
                  <div className="name" title={t.name}>
                    {t.name}
                  </div>
                  <div className="price" style={{ fontSize: 11.5 }}>
                    {formatCoin(t.value)} Coin
                  </div>
                  {selectedItems.length === 2 && (
                    <div className="chance">{estChance.toFixed(1)}%</div>
                  )}
                </label>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
