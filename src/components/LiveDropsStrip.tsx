import { memo, useState } from "react";
import { useApp } from "../context/AppContext";
import { DropItem, getRarityIcon } from "../data/jellyvale";

const DropCard = memo(function DropCard({ drop }: { drop: DropItem }) {
  return (
    <div role="listitem">
      <article
        className="live-card"
        style={
          {
            "--rarity": drop.color || "#b0c3d9",
            borderBottomColor: drop.color || "#b0c3d9",
          } as React.CSSProperties
        }
      >
        <img
          src={getRarityIcon(drop.rarity, drop.image)}
          alt=""
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
        />
        <div>
          <div className="name" title={drop.name}>
            {drop.name}
          </div>
          <em className="price">{drop.value_fmt} Coin</em>
          <div className="who" title={drop.player}>
            {drop.player}
            {drop.is_bot ? " · bot" : ""}
          </div>
        </div>
      </article>
    </div>
  );
});

export const LiveDropsStrip = memo(function LiveDropsStrip() {
  const { drops, bestDrop } = useApp();
  const [paused, setPaused] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("jv_live_paused") === "1";
    } catch {
      return false;
    }
  });

  const togglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem("jv_live_paused", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  if (drops.length === 0 && !bestDrop) return null;

  return (
    <div
      id="live-drops"
      className="live-strip"
      aria-label="Drop trực tiếp"
      data-paused={paused ? "true" : "false"}
    >
      {bestDrop && (
        <aside
          className="live-best"
          style={
            {
              "--rarity": bestDrop.color || "#ec4899",
              borderColor: bestDrop.color || "#ec4899",
            } as React.CSSProperties
          }
        >
          <img
            src={getRarityIcon(bestDrop.rarity, bestDrop.image)}
            alt=""
            width={40}
            height={40}
            decoding="async"
          />
          <div className="live-best-copy">
            <span className="live-kicker">
              <i /> Best hôm nay
            </span>
            <div className="name" title={bestDrop.name}>
              {bestDrop.name}
            </div>
            <div className="price">{bestDrop.value_fmt} Coin</div>
            <div className="who">{bestDrop.player}</div>
          </div>
        </aside>
      )}
      <div className="live-viewport">
        <div className="live-marquee is-running">
          <div className="live-half live-half-primary">
            <div className="live-row" role="list">
              {drops.map((d) => (
                <DropCard key={d.id} drop={d} />
              ))}
            </div>
          </div>
          <div className="live-half live-half-clone" aria-hidden="true">
            <div className="live-row">
              {drops.map((d) => (
                <DropCard key={`clone-${d.id}`} drop={d} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="live-pause"
        onClick={togglePause}
        aria-label={paused ? "Tiếp tục chạy bảng drop trực tiếp" : "Tạm dừng bảng drop trực tiếp"}
        title={paused ? "Tiếp tục chạy bảng drop trực tiếp" : "Tạm dừng bảng drop trực tiếp"}
      >
        {paused ? "▶" : "⏸"}
      </button>
    </div>
  );
});
