import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProvider } from "./context/AppContext";
import { LiveDropsStrip } from "./components/LiveDropsStrip";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { PetChatbot } from "./components/PetChatbot";
import { IntroOverlay } from "./components/IntroOverlay";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { GachaPage } from "./pages/GachaPage";
import { RoulettePage } from "./pages/RoulettePage";
import { BattlesPage } from "./pages/BattlesPage";
import { UpgradePage } from "./pages/UpgradePage";
import { BonusPage } from "./pages/BonusPage";
import { InventoryPage } from "./pages/InventoryPage";
import { MemoriesPage } from "./pages/MemoriesPage";
import { ChatPage } from "./pages/ChatPage";
import { ProfilePage } from "./pages/ProfilePage";
import { MusicPage } from "./pages/MusicPage";
import { BuildersPage } from "./pages/BuildersPage";
import { AdminPage } from "./pages/AdminPage";

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <a className="skip-link" href="#main">
          Bỏ qua điều hướng
        </a>
        <LiveDropsStrip />
        <SiteHeader />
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
        <PetChatbot />
        <SiteFooter />
        <IntroOverlay />
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;

