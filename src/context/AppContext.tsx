import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  CaseItemPoolEntry,
  DropItem,
  JellyCase,
  Rarity,
} from "../data/jellyvale";

export type UserRole = "admin" | "user";

export interface UserState {
  username: string;
  balance: number;
  last_bonus_at?: number;
  role: UserRole;
  isOp: boolean;
  groups: string[];
  displayName?: string;
  bio?: string;
  title?: string;
  avatarUrl?: string;
  avatarFrame?: string;
  bannerTheme?: string;
  bannerUrl?: string;
  bannerPositionY?: number;
  discord?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface InventoryItem {
  uid: string;
  item_id: string;
  name: string;
  rarity: Rarity;
  color: string;
  value: number;
  case_id: string;
  obtainedAt: number;
}

export interface ServerStats {
  online: boolean;
  state: string;
  onlinePlayers: number;
  maxPlayers: number;
  accountCount: number;
}

interface AppContextValue {
  user: UserState | null;
  cases: JellyCase[];
  inventory: InventoryItem[];
  drops: DropItem[];
  bestDrop: DropItem | null;
  serverStats: ServerStats;
  theme: "light" | "dark";
  toggleTheme: () => void;
  setCases: React.Dispatch<React.SetStateAction<JellyCase[]>>;
  syncLiveDrops: (drops: DropItem[], best: DropItem | null) => void;
  updateUserLocal: (next: UserState) => void;
  login: (username: string, password?: string) => Promise<{ error?: string }>;
  logout: () => void;
  openCase: (
    caseId: string,
    deferCommit?: boolean,
  ) => Promise<{
    wonItem?: CaseItemPoolEntry;
    commitResult?: () => void;
    error?: string;
  }>;
  sellInventoryItem: (uid: string) => Promise<{ error?: string }>;
  sellAllInventory: () => Promise<{ totalSold?: number; error?: string }>;
  withdrawInventoryItem: (uid: string) => Promise<{ giveMethod?: string; error?: string }>;
  spinRoulette: (
    side: "village" | "steve" | "pillager",
    bet: number,
  ) => Promise<{
    resultSide?: "village" | "steve" | "pillager";
    payout?: number;
    commitHash?: string;
    error?: string;
  }>;
  playBattle: (
    caseId: string,
    botName: string,
  ) => Promise<{
    playerItem?: CaseItemPoolEntry;
    botItem?: CaseItemPoolEntry;
    won?: boolean;
    tieBreak?: boolean;
    error?: string;
  }>;
  upgradeItems: (
    uids: string[],
    targetItemId: string,
    deferCommit?: boolean,
  ) => Promise<{
    success?: boolean;
    roll?: number;
    chance?: number;
    target?: CaseItemPoolEntry;
    commitResult?: () => void;
    error?: string;
  }>;
  claimBonus: () => Promise<{ reward?: number; error?: string }>;
}

const AppContext = createContext<AppContextValue | null>(null);

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getInitialTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem("jv_theme");
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
    /* ignore */
  }
  return "light";
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error?.message || `HTTP ${res.status}`);
  }
  return body as T;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserState | null>(() =>
    readStorage<UserState | null>("jv_user", null),
  );
  const [cases, setCases] = useState<JellyCase[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    readStorage<InventoryItem[]>("jv_inventory", []),
  );
  const [drops, setDrops] = useState<DropItem[]>([]);
  const [bestDrop, setBestDrop] = useState<DropItem | null>(null);
  const [serverStats, setServerStats] = useState<ServerStats>({
    online: true,
    state: "running",
    onlinePlayers: 0,
    maxPlayers: 50,
    accountCount: 0,
  });
  const [theme, setTheme] = useState<"light" | "dark">(getInitialTheme);

  const persistUser = useCallback((next: UserState | null) => {
    setUser(next);
    try {
      if (next) localStorage.setItem("jv_user", JSON.stringify(next));
      else localStorage.removeItem("jv_user");
    } catch {
      /* ignore */
    }
  }, []);

  const persistInventory = useCallback((next: InventoryItem[]) => {
    setInventory(next);
    try {
      localStorage.setItem("jv_inventory", JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) schemeMeta.setAttribute("content", theme);
    const themeColor = theme === "dark" ? "#090612" : "#fff7fb";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute("content", themeColor);
    });
  }, [theme]);

  useEffect(() => {
    let cancelled = false;

    void apiJson<{
      cases: JellyCase[];
      drops: DropItem[];
      best: DropItem | null;
      stats: ServerStats;
      authenticated?: boolean;
      user: UserState | null;
      inventory: InventoryItem[];
    }>("/api/bootstrap")
      .then((boot) => {
        if (cancelled) return;
        if (Array.isArray(boot.cases)) setCases(boot.cases);
        if (Array.isArray(boot.drops)) setDrops(boot.drops);
        setBestDrop(boot.best ?? null);
        if (boot.stats) setServerStats(boot.stats);
        persistUser(boot.user || null);
        persistInventory(boot.inventory || []);
      })
      .catch(() => {
        if (cancelled) return;
        void apiJson<{ cases: JellyCase[] }>("/api/cases")
          .then((casesRes) => {
            if (!cancelled && Array.isArray(casesRes.cases)) setCases(casesRes.cases);
          })
          .catch(() => {});
        void apiJson<{ drops: DropItem[]; best: DropItem | null }>("/api/drops")
          .then((dropsRes) => {
            if (cancelled) return;
            if (Array.isArray(dropsRes.drops)) setDrops(dropsRes.drops);
            setBestDrop(dropsRes.best ?? null);
          })
          .catch(() => {});
        void apiJson<ServerStats>("/api/stats")
          .then((statsRes) => {
            if (!cancelled && statsRes) setServerStats(statsRes);
          })
          .catch(() => {});
        void apiJson<{
          authenticated?: boolean;
          user: UserState | null;
          inventory: InventoryItem[];
        }>("/api/me")
          .then((meRes) => {
            if (!cancelled) {
              persistUser(meRes.user || null);
              persistInventory(meRes.inventory || []);
            }
          })
          .catch(() => {
            if (!cancelled) {
              persistUser(null);
              persistInventory([]);
            }
          });
      });

    return () => {
      cancelled = true;
    };
  }, [persistInventory, persistUser]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("jv_theme", next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const login = useCallback(
    async (username: string, password = "") => {
      const clean = username.trim();
      if (!clean) return { error: "Vui lòng nhập tên nhân vật." };
      try {
        const res = await apiJson<{ user: UserState; inventory: InventoryItem[] }>("/api/login", {
          method: "POST",
          body: JSON.stringify({ username: clean, password }),
        });
        persistUser(res.user);
        persistInventory(res.inventory);
        return {};
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Đăng nhập thất bại." };
      }
    },
    [persistInventory, persistUser],
  );

  const logout = useCallback(() => {
    fetch("/api/logout", { method: "POST", credentials: "include" }).catch(() => {});
    persistUser(null);
    persistInventory([]);
  }, [persistInventory, persistUser]);

  const openCase = useCallback(
    async (caseId: string, deferCommit = false) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{
          user: UserState;
          wonItem: CaseItemPoolEntry;
          inventoryItem: InventoryItem;
          drops: DropItem[];
          best: DropItem | null;
        }>("/api/gacha/open", {
          method: "POST",
          body: JSON.stringify({ username: user.username, caseId }),
        });
        persistUser(res.user);
        let committed = false;
        const commitResult = () => {
          if (committed) return;
          committed = true;
          setInventory((prev) => {
            const next = [res.inventoryItem, ...prev.filter((x) => x.uid !== res.inventoryItem.uid)];
            try {
              localStorage.setItem("jv_inventory", JSON.stringify(next));
            } catch {
              /* ignore */
            }
            return next;
          });
          if (Array.isArray(res.drops)) setDrops(res.drops);
          if ("best" in res) setBestDrop(res.best ?? null);
        };
        if (!deferCommit) commitResult();
        return { wonItem: res.wonItem, commitResult };
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Không mở được rương." };
      }
    },
    [persistUser, user],
  );

  const sellInventoryItem = useCallback(
    async (uid: string) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{ user: UserState; inventory: InventoryItem[] }>(
          "/api/inventory/sell",
          {
            method: "POST",
            body: JSON.stringify({ username: user.username, uid }),
          },
        );
        persistUser(res.user);
        persistInventory(res.inventory);
        return {};
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Không bán được vật phẩm." };
      }
    },
    [persistInventory, persistUser, user],
  );

  const sellAllInventory = useCallback(async () => {
    if (!user) return { error: "Bạn cần đăng nhập." };
    try {
      const res = await apiJson<{
        totalSold: number;
        user: UserState;
        inventory: InventoryItem[];
      }>("/api/inventory/sell-all", {
        method: "POST",
        body: JSON.stringify({ username: user.username }),
      });
      persistUser(res.user);
      persistInventory(res.inventory);
      return { totalSold: res.totalSold };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Lỗi bán toàn bộ vật phẩm." };
    }
  }, [persistInventory, persistUser, user]);

  const withdrawInventoryItem = useCallback(
    async (uid: string) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{
          user: UserState;
          inventory: InventoryItem[];
          giveMethod?: string;
        }>(
          "/api/inventory/withdraw",
          {
            method: "POST",
            body: JSON.stringify({ username: user.username, uid }),
          },
        );
        persistUser(res.user);
        persistInventory(res.inventory);
        return { giveMethod: res.giveMethod };
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Không thể rút vật phẩm." };
      }
    },
    [persistInventory, persistUser, user],
  );

  const spinRoulette = useCallback(
    async (side: "village" | "steve" | "pillager", bet: number) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{
          user: UserState;
          resultSide: "village" | "steve" | "pillager";
          payout: number;
          commitHash: string;
        }>("/api/roulette/spin", {
          method: "POST",
          body: JSON.stringify({ username: user.username, side, bet }),
        });
        persistUser(res.user);
        return {
          resultSide: res.resultSide,
          payout: res.payout,
          commitHash: res.commitHash,
        };
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Lỗi quay roulette." };
      }
    },
    [persistUser, user],
  );

  const playBattle = useCallback(
    async (caseId: string, botName: string) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{
          user: UserState;
          inventory: InventoryItem[];
          playerItem: CaseItemPoolEntry;
          botItem: CaseItemPoolEntry;
          won: boolean;
          tieBreak?: boolean;
          drops: DropItem[];
          best: DropItem | null;
        }>("/api/battles/play", {
          method: "POST",
          body: JSON.stringify({ username: user.username, caseId, botName }),
        });
        persistUser(res.user);
        persistInventory(res.inventory);
        if (Array.isArray(res.drops)) setDrops(res.drops);
        if ("best" in res) setBestDrop(res.best ?? null);
        return {
          playerItem: res.playerItem,
          botItem: res.botItem,
          won: res.won,
          tieBreak: Boolean(res.tieBreak),
        };
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Lỗi tạo trận." };
      }
    },
    [persistInventory, persistUser, user],
  );

  const upgradeItems = useCallback(
    async (uids: string[], targetItemId: string, deferCommit = false) => {
      if (!user) return { error: "Bạn cần đăng nhập." };
      try {
        const res = await apiJson<{
          success: boolean;
          roll: number;
          chance: number;
          target: CaseItemPoolEntry;
          inventory: InventoryItem[];
          drops: DropItem[];
          best: DropItem | null;
        }>("/api/upgrade", {
          method: "POST",
          body: JSON.stringify({ username: user.username, uids, targetItemId }),
        });
        const commitResult = () => {
          persistInventory(res.inventory);
          if (Array.isArray(res.drops)) setDrops(res.drops);
          if ("best" in res) setBestDrop(res.best ?? null);
        };
        if (!deferCommit) commitResult();
        return {
          success: res.success,
          roll: res.roll,
          chance: res.chance,
          target: res.target,
          commitResult,
        };
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Lỗi nâng cấp." };
      }
    },
    [persistInventory, user],
  );

  const claimBonus = useCallback(async () => {
    if (!user) return { error: "Bạn cần đăng nhập." };
    try {
      const res = await apiJson<{ reward: number; user: UserState }>("/api/bonus/claim", {
        method: "POST",
        body: JSON.stringify({ username: user.username }),
      });
      persistUser(res.user);
      return { reward: res.reward };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Lỗi nhận bonus." };
    }
  }, [persistUser, user]);

  const syncLiveDrops = useCallback((nextDrops: DropItem[], nextBest: DropItem | null) => {
    setDrops(nextDrops);
    setBestDrop(nextBest);
  }, []);

  const contextValue = useMemo(
    () => ({
      user,
      cases,
      inventory,
      drops,
      bestDrop,
      serverStats,
      theme,
      toggleTheme,
      setCases,
      syncLiveDrops,
      updateUserLocal: persistUser,
      login,
      logout,
      openCase,
      sellInventoryItem,
      sellAllInventory,
      withdrawInventoryItem,
      spinRoulette,
      playBattle,
      upgradeItems,
      claimBonus,
    }),
    [
      bestDrop,
      cases,
      claimBonus,
      drops,
      inventory,
      login,
      logout,
      openCase,
      persistUser,
      playBattle,
      sellAllInventory,
      sellInventoryItem,
      serverStats,
      spinRoulette,
      syncLiveDrops,
      theme,
      toggleTheme,
      upgradeItems,
      user,
      withdrawInventoryItem,
    ],
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
