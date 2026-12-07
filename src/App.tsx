import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./context/AppContext";
import { MusicProvider } from "./context/MusicContext";
import { LiveDropsStrip } from "./components/LiveDropsStrip";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { GlobalMusicPlayer } from "./components/GlobalMusicPlayer";
import { routeLoaders } from "./routeLoaders";

const PetChatbot = lazy(() =>
  import("./components/PetChatbot").then((m) => ({ default: m.PetChatbot })),
);

const LandingPage = lazy(routeLoaders.landing);
const LoginPage = lazy(routeLoaders.login);
const GachaPage = lazy(routeLoaders.gacha);
const RoulettePage = lazy(routeLoaders.roulette);
const BattlesPage = lazy(routeLoaders.battles);
const UpgradePage = lazy(routeLoaders.upgrade);
const BonusPage = lazy(routeLoaders.bonus);
const InventoryPage = lazy(routeLoaders.inventory);
const MemoriesPage = lazy(routeLoaders.memories);
const ChatPage = lazy(routeLoaders.chat);
const MusicPage = lazy(routeLoaders.music);
const BuildersPage = lazy(routeLoaders.builders);
const ProfilePage = lazy(routeLoaders.profile);
const AdminPage = lazy(routeLoaders.admin);

function RouteSkeleton() {
  return (
    <main className="page jv-route-loading" id="main" aria-busy="true" aria-label="Đang tải trang">
      <div className="jv-skeleton-bar" style={{ width: "38%", height: 28 }} />
      <div className="jv-skeleton-bar" style={{ width: "68%" }} />
      <div className="jv-skeleton-bar" style={{ width: "100%", height: 180, borderRadius: 16 }} />
    </main>
  );
}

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
          <Suspense fallback={<RouteSkeleton />}>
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
          <Suspense fallback={null}>
            <PetChatbot />
          </Suspense>
          <SiteFooter />
        </BrowserRouter>
      </MusicProvider>
    </AppProvider>
  );
}

export default App;
