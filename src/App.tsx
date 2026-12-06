import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./context/AppContext";
import { MusicProvider } from "./context/MusicContext";
import { LiveDropsStrip } from "./components/LiveDropsStrip";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { PetChatbot } from "./components/PetChatbot";
import { IntroOverlay } from "./components/IntroOverlay";
import { GlobalMusicPlayer } from "./components/GlobalMusicPlayer";

const LandingPage = lazy(() => import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const GachaPage = lazy(() => import("./pages/GachaPage").then((m) => ({ default: m.GachaPage })));
const RoulettePage = lazy(() => import("./pages/RoulettePage").then((m) => ({ default: m.RoulettePage })));
const BattlesPage = lazy(() => import("./pages/BattlesPage").then((m) => ({ default: m.BattlesPage })));
const UpgradePage = lazy(() => import("./pages/UpgradePage").then((m) => ({ default: m.UpgradePage })));
const BonusPage = lazy(() => import("./pages/BonusPage").then((m) => ({ default: m.BonusPage })));
const InventoryPage = lazy(() => import("./pages/InventoryPage").then((m) => ({ default: m.InventoryPage })));
const MemoriesPage = lazy(() => import("./pages/MemoriesPage").then((m) => ({ default: m.MemoriesPage })));
const ChatPage = lazy(() => import("./pages/ChatPage").then((m) => ({ default: m.ChatPage })));
const MusicPage = lazy(() => import("./pages/MusicPage").then((m) => ({ default: m.MusicPage })));
const BuildersPage = lazy(() => import("./pages/BuildersPage").then((m) => ({ default: m.BuildersPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));

export function App() {
  return (
    <AppProvider>
      <MusicProvider>
        <BrowserRouter>
          <a className="skip-link" href="#main">
            Bỏ qua điều hướng
          </a>
          <LiveDropsStrip />
          <SiteHeader />
          <Suspense
            fallback={
              <main className="page" style={{ padding: "56px 20px", textAlign: "center", opacity: 0.7 }}>
                Đang tải…
              </main>
            }
          >
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/gacha" element={<GachaPage />} />
              <Route path="/case/:caseId" element={<GachaPage />} />
              <Route path="/roulette" element={<RoulettePage />} />
              <Route path="/battles" element={<BattlesPage />} />
              <Route path="/upgrade" element={<UpgradePage />} />
              <Route path="/bonus" element={<BonusPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/memories" element={<MemoriesPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/music" element={<MusicPage />} />
              <Route path="/builders" element={<BuildersPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/profile/:username" element={<ProfilePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <GlobalMusicPlayer />
          <PetChatbot />
          <SiteFooter />
          <IntroOverlay />
        </BrowserRouter>
      </MusicProvider>
    </AppProvider>
  );
}

export default App;

