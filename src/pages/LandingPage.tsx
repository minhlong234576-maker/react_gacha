import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { ChestVariant } from "../data/jellyvale";

const VoxelChestScene = lazy(() =>
  import("../components/three/VoxelChestScene").then((m) => ({ default: m.VoxelChestScene })),
);

const HERO_CHESTS: { id: ChestVariant; label: string; accent: string; caseId: string }[] = [
  { id: "royal", label: "Hoàng gia", accent: "#fbbf24", caseId: "jelly-jackpot" },
  { id: "ocean", label: "Đại dương", accent: "#38bdf8", caseId: "jelly-celestial" },
  { id: "nature", label: "Thiên nhiên", accent: "#34d399", caseId: "jelly-farm" },
  { id: "candy", label: "Kẹo ngọt", accent: "#f472b6", caseId: "jelly-magic" },
];

export function LandingPage() {
  const { user, cases, serverStats } = useApp();
  const displayCases = cases;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [stageMode, setStageMode] = useState<"3d" | "video">("3d");
  const [heroChest, setHeroChest] = useState<ChestVariant>("royal");

  const currentHero = HERO_CHESTS.find((h) => h.id === heroChest) || HERO_CHESTS[0];

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onVis = () => {
      if (document.hidden) vid.pause();
      else vid.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [stageMode]);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        videoRef.current.play().catch(() => {});
      }
      return next;
    });
  };

  const targetPath = (path: string) =>
    user ? path : `/login?next=${encodeURIComponent(path)}`;

  return (
    <main className="page landing" id="main">
      <section className="lp-hero">
        <div className="lp-hero-glow" aria-hidden="true" />
        <div className="lp-hero-grid">
          <div className="lp-copy">
            <p className="lp-kicker">
              Quầy rương Minecraft ·{" "}
              <span className="lp-live">
                <i /> đang hoạt động
              </span>
            </p>
            <h1>
              Một chiếc rương.
              <br />
              <span className="lp-h1-sub">Một món đồ thật trong túi.</span>
            </h1>
            <p className="lp-lead">
              JellyVale quay rương ngay trên server Minecraft của bạn với mô hình 3D dựng từ
              Blender. Tiền nằm trong ExcellentEconomy, đồ nằm trong túi — bán lại, nâng cấp, hoặc
              rút thẳng vào game bằng lệnh <code>nexo give</code>.
            </p>
            <div className="lp-actions">
              <Link
                className="cf-btn-primary lp-btn-lg"
                to={targetPath(cases[0] ? `/case/${cases[0].id}` : "/gacha")}
              >
                Mở rương 3D ngay
              </Link>
              {!user && (
                <Link className="cf-btn-ghost lp-btn-lg" to="/login?next=%2Fgacha">
                  Đăng nhập Minecraft
                </Link>
              )}
            </div>
            <p className="lp-note">
              Không cần cài thêm gì. Chỉ cần nick và mật khẩu bạn đã đặt trong game.
            </p>
          </div>

          <div
            className="lp-stage"
            style={{
              minHeight: 360,
              background:
                stageMode === "3d"
                  ? `radial-gradient(ellipse 70% 60% at 50% 44%, color-mix(in srgb, ${currentHero.accent} 26%, transparent), rgba(11, 15, 28, 0.92))`
                  : undefined,
            }}
          >
            <div className="lp-stage-controls">
              <button
                type="button"
                className={`lp-stage-pill ${stageMode === "3d" ? "is-active" : ""}`}
                onClick={() => setStageMode("3d")}
              >
                ✦ 3D Blender
              </button>
              <button
                type="button"
                className={`lp-stage-pill ${stageMode === "video" ? "is-active" : ""}`}
                onClick={() => setStageMode("video")}
              >
                ▶ Video
              </button>
            </div>

            {stageMode === "3d" ? (
              <>
                <span className="jv-3d-badge" style={{ "--stage-accent": currentHero.accent } as React.CSSProperties}>
                  <i /> Kéo xoay 360°
                </span>
                <Suspense fallback={<div style={{ height: 360 }} />}>
                  <VoxelChestScene
                    variant={currentHero.id}
                    accentColor={currentHero.accent}
                    phase="idle"
                    height={360}
                  />
                </Suspense>
                <div className="lp-chest-bar">
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {HERO_CHESTS.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        className={`lp-stage-pill ${heroChest === ch.id ? "is-active" : ""}`}
                        onClick={() => setHeroChest(ch.id)}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                  <Link
                    to={targetPath(cases[0] ? `/case/${cases[0].id}` : "/gacha")}
                    style={{ color: "#fbbf24", fontSize: "0.78rem", fontWeight: 700 }}
                  >
                    Mở rương này →
                  </Link>
                </div>
              </>
            ) : (
              <>
                <video
                  ref={videoRef}
                  className="lp-video"
                  src="/static/media/landing-loop.mp4"
                  poster="/static/media/landing-poster.jpg"
                  autoPlay
                  muted={muted}
                  loop
                  playsInline
                  preload="auto"
                  aria-label="Video giới thiệu JellyVale"
                />
                <div className="lp-video-veil" aria-hidden="true" />
                <div className="lp-rays" aria-hidden="true" />
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Bật âm thanh video" : "Tắt âm thanh video"}
                  title={muted ? "Bật âm thanh video" : "Tắt âm thanh video"}
                  className="lp-stage-pill"
                  style={{ position: "absolute", right: 12, bottom: 12, zIndex: 5 }}
                >
                  {muted ? "🔇 Bật tiếng" : "🔊 Đang bật tiếng"}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="lp-numbers" aria-label="Thống kê hoạt động">
        <dl>
          <div>
            <dt>Rương</dt>
            <dd>{displayCases.length}</dd>
          </div>
          <div>
            <dt>Món đồ</dt>
            <dd>{displayCases.reduce((sum, c) => sum + c.pool.length, 0)}</dd>
          </div>
          <div>
            <dt>Đang online</dt>
            <dd data-online-count>{serverStats.onlinePlayers}</dd>
          </div>
          <div>
            <dt>Tài khoản</dt>
            <dd>{serverStats.accountCount}</dd>
          </div>
        </dl>
      </section>

      <section className="lp-block">
        <h2>Bộ sưu tập rương 3D</h2>
        {displayCases.length === 0 ? (
          <div
            style={{
              padding: "28px 20px",
              borderRadius: 14,
              textAlign: "center",
              background: "hsl(var(--surface-raised))",
              border: "1px dashed hsl(var(--border-strong))",
              color: "hsl(var(--text-muted))",
            }}
          >
            <strong style={{ display: "block", fontSize: "1.02rem", color: "hsl(var(--text-primary))" }}>
              📦 Hệ thống rương hiện đang trống (0 rương)
            </strong>
            <p style={{ margin: "6px 0 12px", fontSize: "0.86rem" }}>
              Quản trị viên đang thiết lập danh sách rương và vật phẩm mới cho máy chủ.
            </p>
            {user?.role === "admin" && (
              <Link className="cf-btn-primary" to="/admin" style={{ padding: "8px 16px" }}>
                ⚙️ Vào Quản trị tạo rương mới →
              </Link>
            )}
          </div>
        ) : (
          <div className="jv-case-grid">
            {displayCases.slice(0, 8).map((c) => (
              <Link
                key={c.id}
                to={targetPath(`/case/${c.id}`)}
                className="jv-case-card"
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
                  <span style={{ fontSize: "0.78rem", fontWeight: 700 }}>
                    {c.pool.length === 0 ? "Xem →" : "Mở →"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="lp-block">
        <h2>Cách chơi</h2>
        <ol className="lp-steps">
          <li>
            <span className="lp-step-n">1</span>
            <div>
              <h3>Đăng nhập</h3>
              <p>
                Dùng đúng nick và mật khẩu bạn gõ <code>/login</code> trong game. Web kiểm tra qua
                AuthMe trên chính server, không cần API key riêng.
              </p>
            </div>
          </li>
          <li>
            <span className="lp-step-n">2</span>
            <div>
              <h3>Chọn rương và quay</h3>
              <p>
                Coin trừ ngay trong game trước khi rương mở. Món trúng nằm trong túi đồ của bạn, kèm
                biểu tượng 3D theo độ hiếm và tỉ lệ trúng thật.
              </p>
            </div>
          </li>
          <li>
            <span className="lp-step-n">3</span>
            <div>
              <h3>Bán, nâng cấp hoặc rút</h3>
              <p>
                Bán đồ lấy Coin, nâng cấp 2 món thành 1 món đắt hơn, hoặc rút thẳng vào Minecraft
                bằng <code>nexo give</code>.
              </p>
            </div>
          </li>
        </ol>
      </section>

      <section className="lp-block">
        <h2>Trò chơi bên cạnh</h2>
        <div className="lp-modes">
          <Link className="lp-mode" to={targetPath("/roulette")}>
            <h3>Coinflip Roulette</h3>
            <p>
              Đoán Ngôi Làng, Steve hay Pillager cùng đồng xu 3D Blender. Mỗi vòng có hash commit
              trước khi quay để kiểm chứng kết quả.
            </p>
            <span className="lp-mode-cta">Vào vòng quay</span>
          </Link>
          <Link className="lp-mode" to={targetPath("/battles")}>
            <h3>Case Battle</h3>
            <p>
              Đấu mở rương 1v1 trực diện với bot. Người tổng giá trị đồ cao hơn thắng và mang hết đồ
              về túi.
            </p>
            <span className="lp-mode-cta">Tạo trận</span>
          </Link>
          <Link className="lp-mode" to={targetPath("/upgrade")}>
            <h3>Nâng cấp đồ</h3>
            <p>
              Cược hai món rẻ để đổi lấy một món đắt hơn. Cơ chế 2 món lên 1 món, chống trùng id và
              chống clone item.
            </p>
            <span className="lp-mode-cta">Nâng cấp</span>
          </Link>
        </div>
      </section>

      <section className="lp-block">
        <h2>Bảng giá rương</h2>
        <div
          className="lp-table-wrap"
          role="region"
          aria-label="Bảng giá rương — cuộn ngang để xem đủ cột"
          tabIndex={0}
        >
          <table className="lp-table">
            <caption className="visually-hidden">Danh sách rương và giá mỗi lượt</caption>
            <thead>
              <tr>
                <th scope="col">Rương</th>
                <th scope="col">Số món</th>
                <th scope="col">Giá mỗi lượt</th>
                <th scope="col">
                  <span className="visually-hidden">Mở</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {displayCases.map((c) => (
                <tr key={c.id}>
                  <th scope="row">
                    <img
                      src={c.image}
                      alt=""
                      width={38}
                      height={38}
                      style={{ objectFit: "contain" }}
                      loading="lazy"
                    />
                    <span>{c.name}</span>
                  </th>
                  <td>{c.itemCount}</td>
                  <td className="lp-price">{c.priceFmt} Coin</td>
                  <td>
                    <Link className="lp-open" to={targetPath(`/case/${c.id}`)}>
                      Mở<span className="visually-hidden"> rương {c.name}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="lp-cta">
        <div>
          <h2>Sẵn sàng mở rương?</h2>
          <p>Đăng nhập bằng tài khoản Minecraft của bạn và bắt đầu quay ngay.</p>
        </div>
        {user ? (
          <Link className="cf-btn-primary lp-btn-lg" to="/gacha">
            Mở rương ngay
          </Link>
        ) : (
          <Link className="cf-btn-primary lp-btn-lg" to="/login?next=%2Fgacha">
            Đăng nhập để chơi
          </Link>
        )}
      </section>
    </main>
  );
}
