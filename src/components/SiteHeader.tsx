import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";
import { prefetchRoute } from "../routeLoaders";

export function SiteHeader() {
  const { user, inventory, theme, toggleTheme, logout } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [utilMenuOpen, setUtilMenuOpen] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);
  const utilGroupRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
    setUtilMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (groupRef.current && !groupRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (utilGroupRef.current && !utilGroupRef.current.contains(e.target as Node)) {
        setUtilMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setUtilMenuOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const isLocked = !user;
  const featureHref = (target: string) =>
    isLocked ? `/login?next=${encodeURIComponent(target)}` : target;
  const isNohuActive =
    location.pathname === "/gacha" ||
    location.pathname.startsWith("/case/") ||
    location.pathname === "/roulette" ||
    location.pathname === "/battles" ||
    location.pathname === "/upgrade" ||
    location.pathname === "/bonus" ||
    location.pathname === "/inventory";
  const isUtilActive =
    location.pathname === "/music" ||
    location.pathname === "/builders" ||
    location.pathname === "/memories";

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand header-brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            JV
          </span>
          <span>
            Jelly<span>Vale</span>
          </span>
        </Link>

        <nav aria-label="Chính">
          <div className="nav-group" ref={groupRef}>
            <button
              id="feature-nav-trigger"
              className={`nav-link nav-group-trigger ${isLocked ? "is-locked" : ""} ${isNohuActive ? "on" : ""}`}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="feature-nav-menu"
              aria-label={isLocked ? "Nổ hũ — cần đăng nhập để dùng" : "Nổ hũ"}
              onClick={() => {
                setUtilMenuOpen(false);
                setMenuOpen((v) => !v);
              }}
            >
              Nổ hũ <span className="nav-chevron" aria-hidden="true" />
            </button>
            <ul id="feature-nav-menu" className="nav-group-menu" hidden={!menuOpen}>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/gacha" || location.pathname.startsWith("/case/") ? "on" : ""}`}
                  to={featureHref("/gacha")}
                  onPointerEnter={() => prefetchRoute("/gacha")}
                  onFocus={() => prefetchRoute("/gacha")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Rương
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/roulette" ? "on" : ""}`}
                  to={featureHref("/roulette")}
                  onPointerEnter={() => prefetchRoute("/roulette")}
                  onFocus={() => prefetchRoute("/roulette")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Roulette
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/battles" ? "on" : ""}`}
                  to={featureHref("/battles")}
                  onPointerEnter={() => prefetchRoute("/battles")}
                  onFocus={() => prefetchRoute("/battles")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Battle
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/upgrade" ? "on" : ""}`}
                  to={featureHref("/upgrade")}
                  onPointerEnter={() => prefetchRoute("/upgrade")}
                  onFocus={() => prefetchRoute("/upgrade")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Nâng cấp
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/bonus" ? "on" : ""}`}
                  to={featureHref("/bonus")}
                  onPointerEnter={() => prefetchRoute("/bonus")}
                  onFocus={() => prefetchRoute("/bonus")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Bonus
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/inventory" ? "on" : ""}`}
                  to={featureHref("/inventory")}
                  onPointerEnter={() => prefetchRoute("/inventory")}
                  onFocus={() => prefetchRoute("/inventory")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Túi đồ
                  {user && <span className="held-badge">{inventory.length}</span>}
                </Link>
              </li>
            </ul>
          </div>

          <div className="nav-group" ref={utilGroupRef}>
            <button
              id="util-nav-trigger"
              className={`nav-link nav-group-trigger ${isUtilActive ? "on" : ""}`}
              type="button"
              aria-expanded={utilMenuOpen}
              aria-controls="util-nav-menu"
              onClick={() => {
                setMenuOpen(false);
                setUtilMenuOpen((v) => !v);
              }}
            >
              Tiện ích <span className="nav-chevron" aria-hidden="true" />
            </button>
            <ul id="util-nav-menu" className="nav-group-menu" hidden={!utilMenuOpen}>
              <li>
                <Link
                  className={`nav-link ${location.pathname === "/music" ? "on" : ""}`}
                  to="/music"
                  onPointerEnter={() => prefetchRoute("/music")}
                  onFocus={() => prefetchRoute("/music")}
                >
                  🎵 Nghe nhạc
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${location.pathname === "/builders" ? "on" : ""}`}
                  to="/builders"
                  onPointerEnter={() => prefetchRoute("/builders")}
                  onFocus={() => prefetchRoute("/builders")}
                >
                  🏗️ Build kiến trúc
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${location.pathname === "/memories" ? "on" : ""}`}
                  to="/memories"
                  onPointerEnter={() => prefetchRoute("/memories")}
                  onFocus={() => prefetchRoute("/memories")}
                >
                  📸 Kỷ niệm
                </Link>
              </li>
            </ul>
          </div>

          <Link
            className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname.startsWith("/chat") ? "on" : ""}`}
            to={featureHref("/chat")}
            onPointerEnter={() => prefetchRoute("/chat")}
            onFocus={() => prefetchRoute("/chat")}
            title={isLocked ? "Cần đăng nhập để vào Chat" : undefined}
          >
            Chat
          </Link>

          <Link
            className={`nav-link ${location.pathname.startsWith("/profile") ? "on" : ""}`}
            to="/profile"
            onPointerEnter={() => prefetchRoute("/profile")}
            onFocus={() => prefetchRoute("/profile")}
          >
            Hồ sơ
          </Link>

          {user?.role === "admin" && (
            <Link
              className={`nav-link ${location.pathname === "/admin" ? "on" : ""}`}
              to="/admin"
              onPointerEnter={() => prefetchRoute("/admin")}
              onFocus={() => prefetchRoute("/admin")}
              style={{ color: "hsl(var(--negative))", fontWeight: 700 }}
            >
              Quản trị
            </Link>
          )}
        </nav>

        <div className="header-right">
          <button
            id="theme-toggle"
            className="theme-btn"
            type="button"
            onClick={toggleTheme}
            title={
              theme === "dark"
                ? "Đang dùng Đen Tím · Bấm chuyển sang Trắng Hồng"
                : "Đang dùng Trắng Hồng · Bấm chuyển sang Đen Tím"
            }
            aria-label={
              theme === "dark"
                ? "Chuyển sang giao diện Trắng Hồng"
                : "Chuyển sang giao diện Đen Tím"
            }
            aria-pressed={theme === "dark"}
          >
            <span aria-hidden="true">{theme === "dark" ? "🌌" : "🌸"}</span>
            <span>{theme === "dark" ? "Đen Tím" : "Trắng Hồng"}</span>
          </button>

          {user ? (
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Link
                to="/profile"
                className="balance-pill"
                title="Xem & chỉnh sửa hồ sơ cá nhân"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "4px 12px 4px 5px",
                  borderRadius: "999px",
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-subtle))",
                  fontWeight: 700,
                  fontSize: "0.86rem",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                <img
                  src={
                    user.avatarUrl ||
                    `https://mc-heads.net/avatar/${encodeURIComponent(user.username)}/48`
                  }
                  alt={user.displayName || user.username}
                  width={26}
                  height={26}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    objectFit: "cover",
                    background: "hsl(var(--surface-elevated))",
                    border: "1px solid hsl(var(--border-strong))",
                    flexShrink: 0,
                  }}
                />
                <span style={{ color: "hsl(var(--accent-text))" }}>
                  {formatCoin(user.balance)} Coin
                </span>
                <span style={{ opacity: 0.72 }}>
                  · {user.displayName?.trim() || user.username}
                </span>
                <span
                  style={{
                    padding: "2px 6px",
                    borderRadius: 6,
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    letterSpacing: "0.04em",
                    background: user.role === "admin" ? "#ef4444" : "hsl(var(--border-strong))",
                    color: user.role === "admin" ? "#fff" : "hsl(var(--text-primary))",
                  }}
                >
                  {user.role === "admin" ? "ADMIN" : "USER"}
                </span>
              </Link>
              <button
                type="button"
                className="cf-btn-ghost"
                style={{ padding: "6px 12px", fontSize: "0.82rem" }}
                onClick={logout}
              >
                Thoát
              </button>
            </div>
          ) : (
            <Link className="cf-btn-primary signin-btn" to="/login?next=%2Fgacha">
              Đăng nhập
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

