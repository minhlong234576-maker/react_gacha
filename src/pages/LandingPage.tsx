import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { CASES as FALLBACK_CASES } from "../data/jellyvale";

export function LandingPage() {
  const { user, cases, serverStats } = useApp();
  const displayCases = cases.length ? cases : FALLBACK_CASES;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onVis = () => {
      if (document.hidden) vid.pause();
      else vid.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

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
              JellyVale quay rương ngay trên server Minecraft của bạn. Tiền nằm trong
              ExcellentEconomy, đồ nằm trong túi — bán lại, nâng cấp, hoặc rút thẳng vào game bằng
              lệnh <code>nexo give</code>.
            </p>
            <div className="lp-actions">
              <Link className="cf-btn-primary lp-btn-lg" to={targetPath("/gacha")}>
                Xem các rương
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

          <div className="lp-stage">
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
              style={{
                position: "absolute",
                right: 12,
                bottom: 12,
                zIndex: 3,
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.28)",
                background: "rgba(15, 23, 42, 0.72)",
                color: "#fff",
                fontSize: "0.8rem",
                fontWeight: 600,
                cursor: "pointer",
                backdropFilter: "blur(6px)",
              }}
            >
              {muted ? "🔇 Bật tiếng" : "🔊 Đang bật tiếng"}
            </button>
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
            <dd>191</dd>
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
                Coin trừ ngay trong game trước khi rương mở. Món trúng thắng nằm trong túi đồ của
                bạn, kèm ảnh và tỉ lệ trúng thật.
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
              Đoán Ngôi Làng, Steve hay Pillager. Mỗi vòng có hash commit trước khi quay để kiểm
              chứng kết quả.
            </p>
            <span className="lp-mode-cta">Vào vòng quay</span>
          </Link>
          <Link className="lp-mode" to={targetPath("/battles")}>
            <h3>Case Battle</h3>
            <p>
              Ngồi vào bàn với bot. Người tổng đồ cao hơn thắng và mang hết đồ về. Tối đa 30 vòng
              mỗi trận.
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

