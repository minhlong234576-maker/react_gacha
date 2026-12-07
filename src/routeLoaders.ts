export const routeLoaders = {
  landing: () => import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })),
  login: () => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })),
  gacha: () => import("./pages/GachaPage").then((m) => ({ default: m.GachaPage })),
  roulette: () => import("./pages/RoulettePage").then((m) => ({ default: m.RoulettePage })),
  battles: () => import("./pages/BattlesPage").then((m) => ({ default: m.BattlesPage })),
  upgrade: () => import("./pages/UpgradePage").then((m) => ({ default: m.UpgradePage })),
  bonus: () => import("./pages/BonusPage").then((m) => ({ default: m.BonusPage })),
  inventory: () => import("./pages/InventoryPage").then((m) => ({ default: m.InventoryPage })),
  memories: () => import("./pages/MemoriesPage").then((m) => ({ default: m.MemoriesPage })),
  chat: () => import("./pages/ChatPage").then((m) => ({ default: m.ChatPage })),
  music: () => import("./pages/MusicPage").then((m) => ({ default: m.MusicPage })),
  builders: () => import("./pages/BuildersPage").then((m) => ({ default: m.BuildersPage })),
  profile: () => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })),
  admin: () => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })),
};

const prefetched = new Set<string>();

/** Warm up a lazy route chunk once when hovering or focusing its link. */
export function prefetchRoute(pathname: string) {
  const clean = pathname.split("?")[0];
  let key: keyof typeof routeLoaders | null = null;
  if (clean === "/") key = "landing";
  else if (clean.startsWith("/login")) key = "login";
  else if (clean.startsWith("/gacha") || clean.startsWith("/case/")) key = "gacha";
  else if (clean.startsWith("/roulette")) key = "roulette";
  else if (clean.startsWith("/battles")) key = "battles";
  else if (clean.startsWith("/upgrade")) key = "upgrade";
  else if (clean.startsWith("/bonus")) key = "bonus";
  else if (clean.startsWith("/inventory")) key = "inventory";
  else if (clean.startsWith("/memories")) key = "memories";
  else if (clean.startsWith("/chat")) key = "chat";
  else if (clean.startsWith("/music")) key = "music";
  else if (clean.startsWith("/builders")) key = "builders";
  else if (clean.startsWith("/profile")) key = "profile";
  else if (clean.startsWith("/admin")) key = "admin";

  if (!key || prefetched.has(key)) return;
  prefetched.add(key);
  void routeLoaders[key]().catch(() => {
    prefetched.delete(key!);
  });
}

