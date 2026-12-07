import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import type { ChestPhase } from "../components/three/VoxelChestScene";

const VoxelChestScene = lazy(() =>
  import("../components/three/VoxelChestScene").then((m) => ({ default: m.VoxelChestScene })),
);

const MODEL_PRESETS: { id: ChestVariant; label: string; caseId: string }[] = [
  { id: "nature", label: "Thiên nhiên", caseId: "jelly-farm" },
  { id: "royal", label: "Hoàng gia", caseId: "jelly-jackpot" },
  { id: "ocean", label: "Đại dương", caseId: "jelly-celestial" },
  { id: "candy", label: "Kẹo ngọt", caseId: "jelly-magic" },
];

const REEL_LENGTH = 52;
const REEL_WIN_INDEX = 40;
const REEL_START_INDEX = 4;

function buildReelStrip(pool: CaseItemPoolEntry[], winner?: CaseItemPoolEntry): CaseItemPoolEntry[] {
  const validPool = pool.filter((p) => Number(p.chance) > 0);
  const safePool = validPool.length ? validPool : pool;
  if (!safePool.length) return [];

  const totalWeight = safePool.reduce((s, p) => s + Math.max(0.01, Number(p.chance)), 0);
  const pickWeighted = () => {
    let r = Math.random() * totalWeight;
    for (const entry of safePool) {
      r -= Math.max(0.01, Number(entry.chance));
      if (r <= 0) return entry;
    }
    return safePool[safePool.length - 1];
  };

  // Pick a high-tier teaser item right next to the winning card for dramatic near-misses
  const sortedByValue = [...safePool].sort((a, b) => b.value - a.value);
  const highTierTeaser = sortedByValue[0];

  const items: CaseItemPoolEntry[] = [];
  for (let i = 0; i < REEL_LENGTH; i++) {
    if (winner && i === REEL_WIN_INDEX) {
      items.push(winner);
    } else if (
      winner &&
      (i === REEL_WIN_INDEX - 1 || i === REEL_WIN_INDEX + 1) &&
      highTierTeaser &&
      highTierTeaser.item_id !== winner.item_id &&
      Math.random() < 0.45
    ) {
      items.push(highTierTeaser);
    } else {
      items.push(pickWeighted());
    }
  }
  return items;
}

function playTickAudio(ctxRef: React.MutableRefObject<AudioContext | null>, freq = 520, dur = 0.032) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) ctxRef.current = new AudioCtx();
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.045, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  } catch {
    /* ignore audio errors */
  }
}

function playWinChime(ctxRef: React.MutableRefObject<AudioContext | null>, isHighTier: boolean) {
  try {
    const notes = isHighTier ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      window.setTimeout(() => playTickAudio(ctxRef, f, 0.12), i * 70);
    });
  } catch {
    /* ignore */
  }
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
  const [highlightWin, setHighlightWin] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem("jv_gacha_sound") !== "0";
    } catch {
      return true;
    }
  });

  const reelShellRef = useRef<HTMLDivElement>(null);
  const reelTrackRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const tickTimerRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<(() => void) | null>(null);
  const finishSpinRef = useRef<(() => void) | null>(null);
  const skipRequestedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  const measureIndexOffset = useCallback((index: number): number => {
    const shell = reelShellRef.current;
    const track = reelTrackRef.current;
    if (!shell || !track) return 0;
    const card = track.children[index] as HTMLElement | undefined;
    if (!card) return 0;
    return -(card.offsetLeft + card.offsetWidth / 2 - shell.clientWidth / 2);
  }, []);

  const applyTrackX = useCallback((x: number) => {
    if (reelTrackRef.current) {
      reelTrackRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
    }
  }, []);

  // Reset & flush any uncommitted spin when switching chests
  useEffect(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (tickTimerRef.current !== null) {
      window.clearTimeout(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    finishSpinRef.current = null;
    skipRequestedRef.current = false;
    pendingCommitRef.current?.();
    pendingCommitRef.current = null;
    pointerRef.current?.classList.remove("is-tick");

    setPhase("idle");
    setWonItem(null);
    setStatusMsg("");
    setHighlightWin(false);
    setReelItems(buildReelStrip(activeCase?.pool || []));
  }, [activeCase?.id]);

  // Refresh idle reel strip if active chest's pool changes (e.g. items added to an empty chest)
  useEffect(() => {
    if (phase === "idle") {
      setReelItems(buildReelStrip(activeCase?.pool || []));
    }
  }, [activeCase?.pool, phase]);

  // Snap to exact center of REEL_START_INDEX when idle or REEL_WIN_INDEX when revealed
  useEffect(() => {
    const snap = () => {
      if (phase === "idle") {
        applyTrackX(measureIndexOffset(REEL_START_INDEX));
      } else if (phase === "revealed") {
        applyTrackX(measureIndexOffset(REEL_WIN_INDEX));
      }
    };
    const raf = window.requestAnimationFrame(snap);
    window.addEventListener("resize", snap);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", snap);
    };
  }, [phase, reelItems, applyTrackX, measureIndexOffset]);

  // Cleanup on unmount: cancel rAF and ensure won item is committed to UI
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (tickTimerRef.current !== null) window.clearTimeout(tickTimerRef.current);
      pendingCommitRef.current?.();
      pendingCommitRef.current = null;
    };
  }, []);

  const caseStats = useMemo(() => {
    if (!activeCase?.pool?.length) {
      return { totalChance: 0, rtpPct: 0, rarePct: 0, rows: [] as Array<CaseItemPoolEntry & { realPct: number }> };
    }
    const totalChance = activeCase.pool.reduce((s, p) => s + Math.max(0, Number(p.chance)), 0);
    const ev =
      totalChance > 0
        ? activeCase.pool.reduce(
            (s, p) => s + Number(p.value) * (Math.max(0, Number(p.chance)) / totalChance),
            0,
          )
        : 0;
    const rtpPct = activeCase.price > 0 ? (ev / activeCase.price) * 100 : 0;
    const rows = activeCase.pool.map((item) => ({
      ...item,
      realPct: totalChance > 0 ? (Math.max(0, Number(item.chance)) / totalChance) * 100 : 0,
    }));
    const rarePct = rows
      .filter((item) => item.rarity === "restricted" || item.rarity === "classified" || item.rarity === "covert")
      .reduce((s, item) => s + item.realPct, 0);
    return { totalChance, rtpPct, rarePct, rows };
  }, [activeCase]);

  if (!activeCase) {
    return (
      <main className="page narrow" id="main">
        <section
          className="jv-studio-panel"
          style={{ textAlign: "center", padding: "36px 22px" }}
        >
          <p className="eyebrow" style={{ margin: 0 }}>
            <i /> Quầy rương 3D JellyVale
          </p>
          <h1 style={{ margin: "8px 0 6px" }}>Hệ thống rương hiện đang trống</h1>
          <p style={{ color: "hsl(var(--text-muted))", maxWidth: 480, margin: "0 auto 16px" }}>
            Hiện chưa có rương nào được mở trên máy chủ. Quản trị viên có thể tạo rương mới và thêm từng món đồ trong bảng Quản trị.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            {user?.role === "admin" && (
              <button
                type="button"
                className="cf-btn-primary"
                style={{ padding: "9px 16px" }}
                onClick={() => navigate("/admin")}
              >
                ⚙️ Vào Quản trị tạo rương mới
              </button>
            )}
            <button
              type="button"
              className="cf-btn-ghost"
              style={{ padding: "9px 16px" }}
              onClick={() => navigate("/")}
            >
              ← Về trang chủ
            </button>
          </div>
        </section>
      </main>
    );
  }
  const isEmptyPool = activeCase.pool.length === 0;

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("jv_gacha_sound", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const handleOpen = async (fast = false) => {
    if (activeCase.pool.length === 0) {
      setStatusMsg("Rương này hiện đang trống — chưa có vật phẩm để mở.");
      return;
    }
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/case/${activeCase.id}`)}`);
      return;
    }
    if (phase === "opening") {
      skipRequestedRef.current = true;
      finishSpinRef.current?.();
      return;
    }
    if (user.balance < activeCase.price) {
      setStatusMsg(`Không đủ Coin (cần ${activeCase.priceFmt} Coin).`);
      return;
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    finishSpinRef.current = null;
    skipRequestedRef.current = false;

    if (soundOnRef.current) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && !audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        if (audioCtxRef.current?.state === "suspended") void audioCtxRef.current.resume();
      } catch {
        /* ignore audio pre-warm errors */
      }
    }

    setStatusMsg("");
    setWonItem(null);
    setHighlightWin(false);
    setPhase("opening");

    const res = await openCase(activeCase.id, true);
    if (res.error || !res.wonItem) {
      finishSpinRef.current = null;
      skipRequestedRef.current = false;
      setPhase("idle");
      setStatusMsg(res.error || "Không mở được rương.");
      return;
    }

    const winner = res.wonItem;
    pendingCommitRef.current = res.commitResult || null;
    const strip = buildReelStrip(activeCase.pool, winner);
    setReelItems(strip);

    const finalizeSpin = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (tickTimerRef.current !== null) {
        window.clearTimeout(tickTimerRef.current);
        tickTimerRef.current = null;
      }
      pointerRef.current?.classList.remove("is-tick");
      finishSpinRef.current = null;
      skipRequestedRef.current = false;
      applyTrackX(measureIndexOffset(REEL_WIN_INDEX));
      pendingCommitRef.current?.();
      pendingCommitRef.current = null;
      setWonItem(winner);
      setPhase("revealed");
      setHighlightWin(true);
      if (soundOnRef.current) {
        const isRare =
          winner.rarity === "classified" ||
          winner.rarity === "covert" ||
          winner.value >= activeCase.price * 2;
        playWinChime(audioCtxRef, isRare);
      }
    };

    finishSpinRef.current = finalizeSpin;

    const spinDuration = fast ? 380 : 1950;
    const overshootPx = fast ? 0 : 6;

    const startAnimation = () => {
      if (skipRequestedRef.current) {
        finalizeSpin();
        return;
      }
      const startOffset = measureIndexOffset(REEL_START_INDEX);
      const exactEndOffset = measureIndexOffset(REEL_WIN_INDEX);
      if (exactEndOffset === startOffset) {
        rafRef.current = window.requestAnimationFrame(startAnimation);
        return;
      }
      const distance = exactEndOffset - startOffset; // negative value moving left

      applyTrackX(startOffset);

      const cardStepApprox =
        REEL_WIN_INDEX > REEL_START_INDEX
          ? Math.abs(distance) / (REEL_WIN_INDEX - REEL_START_INDEX)
          : 140;
      let lastCardCrossed = 0;
      const startTime = performance.now();

      const tick = (now: number) => {
        const t = Math.min(1, (now - startTime) / spinDuration);

        // Quartic deceleration (0..0.92) + gentle settle back from micro-overshoot (0.92..1.0) -> exact 0px drift
        let x: number;
        if (overshootPx > 0 && t < 0.92) {
          const u = t / 0.92;
          const eased = 1 - Math.pow(1 - u, 4);
          x = startOffset + (distance - overshootPx) * eased;
        } else if (overshootPx > 0) {
          const u = (t - 0.92) / 0.08;
          const easeBack = 1 - Math.pow(1 - u, 2);
          x = exactEndOffset - overshootPx * (1 - easeBack);
        } else {
          const eased = 1 - Math.pow(1 - t, 3);
          x = startOffset + distance * eased;
        }

        applyTrackX(x);

        const crossed = Math.floor(Math.abs(x - startOffset) / cardStepApprox);
        if (crossed > lastCardCrossed && t < 0.94) {
          lastCardCrossed = crossed;
          pointerRef.current?.classList.add("is-tick");
          if (tickTimerRef.current !== null) window.clearTimeout(tickTimerRef.current);
          tickTimerRef.current = window.setTimeout(() => {
            pointerRef.current?.classList.remove("is-tick");
          }, 55);
          if (soundOnRef.current) {
            playTickAudio(audioCtxRef, 420 + Math.min(260, (1 - t) * 260), 0.028);
          }
        }

        if (t < 1) {
          rafRef.current = window.requestAnimationFrame(tick);
          return;
        }

        finalizeSpin();
      };

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(startAnimation);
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
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="cf-btn-ghost"
                style={{ padding: "6px 11px", fontSize: "0.78rem" }}
                onClick={toggleSound}
                aria-pressed={soundOn}
                title="Bật / tắt âm thanh vòng quay"
              >
                {soundOn ? "🔊 Âm thanh" : "🔇 Tắt tiếng"}
              </button>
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
              {phase === "opening" ? "Đang quay vật phẩm…" : phase === "revealed" ? "Đã mở khóa!" : "Kéo để xoay"}
            </span>
            <Suspense fallback={<div style={{ height: 320 }} />}>
              <VoxelChestScene
                variant={activeCase.chestVariant}
                accentColor={activeCase.accent}
                rewardColor={wonItem?.color}
                phase={phase}
                height={320}
              />
            </Suspense>
          </div>

          {/* Precision DOM-centered Case-Opening Vault Reel */}
          {isEmptyPool ? (
            <div
              style={{
                marginTop: 16,
                padding: "26px 18px",
                borderRadius: 16,
                border: "1px dashed hsl(var(--border-strong))",
                background: "hsl(var(--surface-overlay))",
                textAlign: "center",
                display: "grid",
                gap: 10,
                justifyItems: "center",
              }}
            >
              <strong style={{ fontSize: "0.98rem" }}>📦 Rương này hiện đang trống (0 vật phẩm)</strong>
              <span style={{ fontSize: "0.84rem", color: "hsl(var(--text-muted))" }}>
                Admin đang chuẩn bị và thêm từng vật phẩm vào rương.
              </span>
              {user?.role === "admin" && (
                <Link className="cf-btn-primary" to="/admin" style={{ padding: "7px 14px", fontSize: "0.82rem" }}>
                  + Vào Quản trị thêm từng món
                </Link>
              )}
            </div>
          ) : (
            <div
              ref={reelShellRef}
              className="jv-reel-shell"
              data-phase={phase}
              style={{ "--stage-accent": wonItem?.color || activeCase.accent } as React.CSSProperties}
              aria-label="Dải quay vật phẩm"
            >
              <div className="jv-reel-target-slot" aria-hidden="true" />
              <div ref={pointerRef} className="jv-reel-pointer" aria-hidden="true" />
              <div ref={reelTrackRef} className="jv-reel-track">
                {reelItems.map((entry, idx) => (
                  <div
                    key={`${entry.item_id}-${idx}`}
                    data-reel-index={idx}
                    className={`jv-reel-card ${highlightWin && idx === REEL_WIN_INDEX ? "is-winner" : ""}`}
                    style={{ "--rc": entry.color } as React.CSSProperties}
                  >
                    <span className="jv-reel-card-tag">{RARITY_LABELS[entry.rarity]}</span>
                    <img src={getRarityIcon(entry.rarity)} alt="" loading="lazy" />
                    <span className="jv-reel-card-name" title={entry.name}>
                      {entry.name}
                    </span>
                    <span className="jv-reel-card-val">{formatCoin(entry.value)} Coin</span>
                  </div>
                ))}
              </div>
            </div>
          )}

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
                    {wonItem.value >= activeCase.price ? " · Lãi rương!" : ""}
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
              disabled={isEmptyPool}
              onClick={(e) => {
                if (phase === "opening") {
                  skipRequestedRef.current = true;
                  finishSpinRef.current?.();
                } else {
                  void handleOpen(e.shiftKey);
                }
              }}
            >
              {isEmptyPool
                ? "Rương đang trống"
                : phase === "opening"
                  ? "Bỏ qua hiệu ứng"
                  : `Mở rương (${activeCase.priceFmt} Coin)`}
            </button>
            <button
              type="button"
              className="cf-btn-ghost"
              disabled={isEmptyPool || phase === "opening"}
              onClick={() => handleOpen(true)}
            >
              Mở nhanh (Shift+Click)
            </button>
          </div>
        </section>

        <section className="jv-studio-panel" style={{ padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14, gap: 8, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Vật phẩm trong rương</h2>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.76rem", color: "hsl(var(--text-muted))" }}>
              {isEmptyPool
                ? "Rương trống (0 món)"
                : `${caseStats.rows.length} món · Đồ hiếm ${Number(caseStats.rarePct.toFixed(1))}% · RTP ${caseStats.rtpPct.toFixed(1)}%`}
            </span>
          </div>
          {isEmptyPool ? (
            <div
              style={{
                padding: "28px 16px",
                borderRadius: 12,
                background: "hsl(var(--surface-overlay))",
                border: "1px dashed hsl(var(--border-subtle))",
                textAlign: "center",
                color: "hsl(var(--text-muted))",
                fontSize: "0.88rem",
              }}
            >
              Chưa có vật phẩm nào trong rương này.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {caseStats.rows.map((item) => (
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
                      <span style={{ color: item.color, fontWeight: 700 }}>{RARITY_LABELS[item.rarity]}</span> ·{" "}
                      {Number(item.realPct.toFixed(2))}%
                    </div>
                    <div className="jv-chance-bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, item.realPct * 2)}%` }} />
                    </div>
                  </div>
                  <strong style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)", fontSize: "0.88rem" }}>
                    {formatCoin(item.value)} Coin
                  </strong>
                </div>
              ))}
            </div>
          )}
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
                    {c.themeTag} · {c.pool.length === 0 ? "Rương trống" : `${c.pool.length} món`}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: 2 }}>{c.name}</div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 6 }}>
                  <strong style={{ color: "hsl(var(--accent-text))", fontFamily: "var(--font-mono)" }}>
                    {c.priceFmt} Coin
                  </strong>
                  <span style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.8 }}>
                    {c.pool.length === 0 ? "Trống" : "Mở →"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
