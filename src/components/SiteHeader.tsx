import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { formatCoin } from "../data/jellyvale";

export function SiteHeader() {
  const { user, inventory, theme, toggleTheme, logout } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (groupRef.current && !groupRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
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
              className={`nav-link nav-group-trigger ${isLocked ? "is-locked" : ""}`}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="feature-nav-menu"
              aria-label={isLocked ? "Nổ hũ — cần đăng nhập để dùng" : "Nổ hũ"}
              onClick={() => setMenuOpen((v) => !v)}
            >
              Nổ hũ <span className="nav-chevron" aria-hidden="true" />
            </button>
            <ul id="feature-nav-menu" className="nav-group-menu" hidden={!menuOpen}>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""}`}
                  to={featureHref("/gacha")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Rương
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""}`}
                  to={featureHref("/roulette")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Roulette
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""}`}
                  to={featureHref("/battles")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Battle
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""}`}
                  to={featureHref("/upgrade")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Nâng cấp
                </Link>
              </li>
              <li>
                <Link
                  className={`nav-link ${isLocked ? "is-locked" : ""}`}
                  to={featureHref("/bonus")}
                  title={isLocked ? "Cần đăng nhập để dùng" : undefined}
                >
                  Bonus
                </Link>
              </li>
            </ul>
          </div>

          <Link
            className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/inventory" ? "on" : ""}`}
            to={featureHref("/inventory")}
            title={isLocked ? "Cần đăng nhập để dùng" : undefined}
          >
            Túi đồ
            {user && <span className="held-badge">{inventory.length}</span>}
          </Link>

          <Link
            className={`nav-link ${isLocked ? "is-locked" : ""} ${location.pathname === "/memories" ? "on" : ""}`}
            to={featureHref("/memories")}
            title={isLocked ? "Cần đăng nhập để dùng" : undefined}
          >
            Kỷ niệm
          </Link>

          {user?.role === "admin" && (
            <Link
              className={`nav-link ${location.pathname === "/admin" ? "on" : ""}`}
              to="/admin"
              style={{ color: "#ef4444", fontWeight: 700 }}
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
            title="Đổi giao diện Sáng / Tối"
            aria-label={
              theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"
            }
            aria-pressed={theme === "dark"}
          >
            {theme === "dark" ? "🌙" : "☀️"}
          </button>

          {user ? (
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Link
                to="/gacha"
                className="balance-pill"
                style={{
                  padding: "6px 12px",
                  borderRadius: "10px",
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-subtle))",
                  fontWeight: 700,
                  fontSize: "0.875rem",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                <span style={{ color: "hsl(var(--accent-text))" }}>
                  {formatCoin(user.balance)} Coin
                </span>
                <span style={{ opacity: 0.65, marginLeft: 8 }}>· {user.username}</span>
                <span
                  style={{
                    marginLeft: 8,
                    padding: "2px 6px",
                    borderRadius: 6,
                    fontSize: "0.7rem",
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

