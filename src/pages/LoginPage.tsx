import { FormEvent, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../context/AppContext";

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const nextUrl = searchParams.get("next") || "/gacha";
  const { login } = useApp();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = username.trim();
    if (!clean) {
      setError("Vui lòng nhập tên nhân vật Minecraft.");
      return;
    }
    if (!password) {
      setError("Vui lòng nhập mật khẩu in-game.");
      return;
    }
    setError("");
    setBusy(true);
    const res = await login(clean, password);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate(nextUrl.startsWith("/") ? nextUrl : "/gacha");
  };

  return (
    <main className="page narrow" id="main">
      <section className="login-card">
        <p className="eyebrow">
          <i /> JellyVale
        </p>
        <h1>Đăng nhập Minecraft</h1>

        <div className="alert alert-info" role="status">
          Bạn cần đăng nhập để dùng chức năng này. Sau khi đăng nhập, bạn sẽ được đưa trở lại đúng
          trang đang xem.
        </div>

        <p className="lead">
          Nick và mật khẩu khi gõ <strong>/login</strong> trong game. Không dùng Steam.
        </p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          <label htmlFor="username">
            Tên nhân vật
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              enterKeyHint="next"
              required
              maxLength={32}
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label htmlFor="password">
            Mật khẩu in-game
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              enterKeyHint="done"
              required
              maxLength={30}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="cf-btn-primary" type="submit" disabled={busy}>
            {busy ? "Đang xác thực..." : "Vào rương"}
          </button>
        </form>

        <p className="meta login-note">
          Xác thực trực tiếp qua PikaMC Hub (server Minecraft JellyVale) và đồng bộ số dư
          ExcellentEconomy.
        </p>
      </section>
    </main>
  );
}

