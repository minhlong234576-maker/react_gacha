import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { UserState, useApp } from "../context/AppContext";
import { ChestVariant, JellyCase, RARITY_LABELS, Rarity, formatCoin } from "../data/jellyvale";
import {
  MINECRAFT_CATEGORIES,
  MINECRAFT_VANILLA_ITEMS,
  MinecraftCategory,
  VanillaMinecraftItem,
} from "../data/minecraftItems";

interface AdminOverview {
  stats: {
    online: boolean;
    state: string;
    onlinePlayers: number;
    maxPlayers: number;
    accountCount: number;
    playerList: string[];
  };
  directory: {
    opped: { name: string; level: number; uuid: string }[];
    lpStaff: { username: string; groups: string[] }[];
  };
  players: UserState[];
  cases: JellyCase[];
  auditLogs: {
    id: number;
    admin_username: string;
    action: string;
    target: string;
    detail: string;
    created_at: number;
  }[];
}

interface NexoCatalogItem {
  id: string;
  name: string;
  material: string;
  model: string;
  customModelData: string;
  pack: string;
  file: string;
}

interface NexoCatalogResponse {
  items: NexoCatalogItem[];
  packs: string[];
  totalFiles: number;
  fetchedAt: number;
}

type AdminTab = "cases" | "nexo" | "system";

const RARITY_OPTIONS: Rarity[] = [
  "consumer",
  "industrial",
  "milspec",
  "restricted",
  "classified",
  "covert",
];

const CHEST_VARIANTS: { id: ChestVariant; label: string }[] = [
  { id: "royal", label: "Hoàng gia (Vàng)" },
  { id: "ocean", label: "Đại dương (Xanh lam)" },
  { id: "nature", label: "Thiên nhiên (Lục)" },
  { id: "candy", label: "Kẹo ngọt (Hồng)" },
];

const inputStyle: React.CSSProperties = {
  padding: "8px 11px",
  borderRadius: 8,
  border: "1px solid hsl(var(--border-subtle))",
  background: "hsl(var(--surface-overlay))",
  color: "inherit",
  fontSize: "0.88rem",
  minWidth: 0,
};

const cardStyle: React.CSSProperties = {
  padding: 16,
  borderRadius: 12,
  background: "hsl(var(--surface-raised))",
  border: "1px solid hsl(var(--border-subtle))",
};

export function AdminPage() {
  const { user, setCases, syncLiveDrops } = useApp();
  const [tab, setTab] = useState<AdminTab>("cases");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Nexo catalog state
  const [nexoCatalog, setNexoCatalog] = useState<NexoCatalogResponse | null>(null);
  const [nexoLoading, setNexoLoading] = useState(false);
  const [nexoSearch, setNexoSearch] = useState("");
  const [nexoPackFilter, setNexoPackFilter] = useState("all");
  const [quickPickQuery, setQuickPickQuery] = useState("");
  const [quickPickPack, setQuickPickPack] = useState("all");
  const [selectedNexoModel, setSelectedNexoModel] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [quickAddingId, setQuickAddingId] = useState("");
  const [poolBusy, setPoolBusy] = useState(false);

  // Selected chest & editing state
  const [targetCaseId, setTargetCaseId] = useState("jelly-starter");
  const [editingPrice, setEditingPrice] = useState("");
  const [itemSource, setItemSource] = useState<"nexo" | "minecraft">("nexo");
  const [vanillaCategory, setVanillaCategory] = useState<"Tất cả" | MinecraftCategory>("Tất cả");
  const [newItemId, setNewItemId] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemRarity, setNewItemRarity] = useState<Rarity>("restricted");
  const [newItemValue, setNewItemValue] = useState("15000");
  const [newItemChance, setNewItemChance] = useState("10");

  // RTP & inline item edit state
  const [targetRtpInput, setTargetRtpInput] = useState("85");
  const [rtpMode, setRtpMode] = useState<"rebalance_chances" | "scale_values">("rebalance_chances");
  const [rtpBusy, setRtpBusy] = useState(false);
  const [editingItemId, setEditingItemId] = useState("");
  const [editItemName, setEditItemName] = useState("");
  const [editItemRarity, setEditItemRarity] = useState<Rarity>("consumer");
  const [editItemValue, setEditItemValue] = useState("0");
  const [editItemChance, setEditItemChance] = useState("1");

  // Create chest form state
  const [showCreateCase, setShowCreateCase] = useState(false);
  const [newCaseName, setNewCaseName] = useState("");
  const [newCasePrice, setNewCasePrice] = useState("50000");
  const [newCaseVariant, setNewCaseVariant] = useState<ChestVariant>("royal");
  const [newCaseTag, setNewCaseTag] = useState("Tùy chỉnh");
  const [newCaseDesc, setNewCaseDesc] = useState("");
  const [newCaseInitId, setNewCaseInitId] = useState("");
  const [newCaseInitName, setNewCaseInitName] = useState("");

  // System / Console state
  const [consoleCmd, setConsoleCmd] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview", { credentials: "include" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
      setData(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được dữ liệu quản trị.");
    }
  }, []);

  const loadNexoCatalog = useCallback(async (refresh = false) => {
    setNexoLoading(true);
    try {
      const res = await fetch(`/api/admin/nexo/items${refresh ? "?refresh=1" : ""}`, {
        credentials: "include",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
      setNexoCatalog(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được danh sách Nexo API.");
    } finally {
      setNexoLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      void loadOverview();
      void loadNexoCatalog(false);
    }
  }, [loadNexoCatalog, loadOverview, user?.role]);

  const activeEditCase = useMemo(
    () => data?.cases.find((c) => c.id === targetCaseId) || data?.cases[0] || null,
    [data?.cases, targetCaseId],
  );

  const activeCaseMetrics = useMemo(() => {
    if (!activeEditCase) {
      return {
        totalChance: 0,
        rarePct: 0,
        ev: 0,
        rtp: 0,
        houseEdge: 0,
        minRtp: 0,
        maxRtp: 0,
        isSumExact: false,
      };
    }
    const pool = activeEditCase.pool || [];
    const totalChance = pool.reduce((s, p) => s + Math.max(0, Number(p.chance)), 0);
    const rarePct = pool
      .filter((p) => p.rarity === "restricted" || p.rarity === "classified" || p.rarity === "covert")
      .reduce(
        (s, p) => s + (totalChance > 0 ? (Math.max(0, Number(p.chance)) / totalChance) * 100 : 0),
        0,
      );
    const ev =
      totalChance > 0
        ? pool.reduce((s, p) => s + Number(p.value) * (Math.max(0, Number(p.chance)) / totalChance), 0)
        : 0;
    const rtp = activeEditCase.price > 0 ? (ev / activeEditCase.price) * 100 : 0;
    const values = pool.map((p) => Math.max(0, Number(p.value || 0)));
    const minV = values.length ? Math.min(...values) : 0;
    const maxV = values.length ? Math.max(...values) : 0;
    const minRtp = activeEditCase.price > 0 ? (minV / activeEditCase.price) * 100 : 0;
    const maxRtp = activeEditCase.price > 0 ? (maxV / activeEditCase.price) * 100 : 0;
    return {
      totalChance,
      rarePct,
      ev,
      rtp,
      houseEdge: 100 - rtp,
      minRtp,
      maxRtp,
      isSumExact: Math.abs(totalChance - 100) < 0.05,
    };
  }, [activeEditCase]);

  useEffect(() => {
    if (activeEditCase) {
      setEditingPrice(String(activeEditCase.price));
      setEditingItemId("");
      setTargetRtpInput(activeCaseMetrics.rtp > 0 ? activeCaseMetrics.rtp.toFixed(1) : "85");
      if (targetCaseId !== activeEditCase.id) setTargetCaseId(activeEditCase.id);
    }
  }, [activeCaseMetrics.rtp, activeEditCase, targetCaseId]);

  const existingItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeEditCase?.pool || []) {
      const lower = p.item_id.toLowerCase();
      set.add(lower);
      if (lower.startsWith("minecraft:")) {
        set.add(lower.slice("minecraft:".length));
      }
    }
    return set;
  }, [activeEditCase]);

  const vanillaQuickMatches = useMemo(() => {
    const q = quickPickQuery.trim().toLowerCase();
    return MINECRAFT_VANILLA_ITEMS.filter((it) => {
      if (vanillaCategory !== "Tất cả" && it.category !== vanillaCategory) return false;
      if (!q) return true;
      return (
        it.id.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    }).slice(0, q || vanillaCategory !== "Tất cả" ? 30 : 16);
  }, [quickPickQuery, vanillaCategory]);

  const quickPickMatches = useMemo(() => {
    if (!nexoCatalog?.items.length) return [];
    const q = quickPickQuery.trim().toLowerCase();
    return nexoCatalog.items
      .filter((it) => {
        if (quickPickPack !== "all" && it.pack !== quickPickPack) return false;
        if (!q) return true;
        return (
          it.id.toLowerCase().includes(q) ||
          it.name.toLowerCase().includes(q) ||
          it.model.toLowerCase().includes(q) ||
          it.pack.toLowerCase().includes(q)
        );
      })
      .slice(0, q || quickPickPack !== "all" ? 30 : 15);
  }, [nexoCatalog, quickPickPack, quickPickQuery]);

  const filteredNexoItems = useMemo(() => {
    if (!nexoCatalog?.items.length) return [];
    const q = nexoSearch.trim().toLowerCase();
    return nexoCatalog.items.filter((it) => {
      if (nexoPackFilter !== "all" && it.pack !== nexoPackFilter) return false;
      if (!q) return true;
      return (
        it.id.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.model.toLowerCase().includes(q) ||
        it.material.toLowerCase().includes(q)
      );
    });
  }, [nexoCatalog, nexoPackFilter, nexoSearch]);

  if (!user) {
    return <Navigate to="/login?next=%2Fadmin" replace />;
  }

  if (user.role !== "admin") {
    return (
      <main className="page narrow" id="main">
        <section style={{ ...cardStyle, border: "2px solid #ef4444", padding: 24 }}>
          <p className="eyebrow" style={{ color: "#ef4444" }}>
            <i /> 403 Forbidden
          </p>
          <h1 style={{ marginTop: 4 }}>Không có quyền truy cập</h1>
          <p style={{ color: "hsl(var(--text-muted))" }}>
            Tài khoản <strong>{user.username}</strong> hiện có quyền <strong>USER</strong> (nhóm:{" "}
            <code>{user.groups.join(", ")}</code>). Chỉ OP hoặc nhóm{" "}
            <code>admin / owner / developer</code> trên PikaMC mới vào được trang này.
          </p>
        </section>
      </main>
    );
  }

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 1500);
  };

  const applyNexoToAddForm = (item: NexoCatalogItem, switchTab = false) => {
    setItemSource("nexo");
    setNewItemId(item.id);
    setNewItemName(item.name);
    setSelectedNexoModel(item.model);
    if (switchTab) setTab("cases");
  };

  const applyVanillaToAddForm = (item: VanillaMinecraftItem) => {
    setItemSource("minecraft");
    setNewItemId(item.id);
    setNewItemName(item.name.replace(/\s*\([^)]*\)$/, ""));
    setNewItemRarity(item.suggestedRarity);
    setNewItemValue(String(item.suggestedValue));
    setSelectedNexoModel("");
  };

  const handleQuickAddItem = async (payload: {
    source: "nexo" | "minecraft";
    item_id: string;
    name: string;
    rarity: Rarity;
    value: number;
    chance: number;
  }) => {
    if (!activeEditCase || quickAddingId) return;
    setQuickAddingId(payload.item_id);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/cases/items/add", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: activeEditCase.id,
          ...payload,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message || "Lỗi thêm nhanh vật phẩm vào rương.");
        return;
      }
      setCases(body.cases);
      setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
      setNotice(`Đã thêm "${payload.name}" (${payload.item_id}) vào "${activeEditCase.name}".`);
    } finally {
      setQuickAddingId("");
    }
  };

  const handleNormalizeChances = async () => {
    if (!activeEditCase || poolBusy || activeEditCase.pool.length === 0) return;
    setPoolBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/cases/items/normalize", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: activeEditCase.id }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message || "Không thể chuẩn hóa tỉ lệ rơi.");
        return;
      }
      setCases(body.cases);
      setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
      setNotice(`Đã chuẩn hóa tổng tỉ lệ rơi của "${activeEditCase.name}" về đúng 100%.`);
    } finally {
      setPoolBusy(false);
    }
  };

  const handleClearCaseItems = async () => {
    if (!activeEditCase || poolBusy || activeEditCase.pool.length === 0) return;
    if (
      !window.confirm(
        `Làm trống toàn bộ ${activeEditCase.pool.length} vật phẩm trong "${activeEditCase.name}"? (Rương vẫn được giữ lại ở trạng thái rương trống)`,
      )
    ) {
      return;
    }
    setPoolBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/cases/items/clear", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: activeEditCase.id }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message || "Không thể làm trống rương.");
        return;
      }
      setCases(body.cases);
      setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
      setEditingItemId("");
      setNotice(`Đã làm trống rương "${activeEditCase.name}" (0 vật phẩm).`);
    } finally {
      setPoolBusy(false);
    }
  };

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/create", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCaseName,
        price: Number(newCasePrice),
        chestVariant: newCaseVariant,
        themeTag: newCaseTag,
        description: newCaseDesc,
        initialItem: newCaseInitId.trim()
          ? {
              item_id: newCaseInitId.trim(),
              name: newCaseInitName.trim() || newCaseInitId.trim(),
              rarity: "milspec",
              value: Math.max(1000, Math.round(Number(newCasePrice) * 0.9)),
              chance: 100,
            }
          : undefined,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi tạo rương mới.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    if (body.createdId) setTargetCaseId(body.createdId);
    const createdEmpty = !newCaseInitId.trim();
    setNotice(
      createdEmpty
        ? `Đã tạo rương trống "${newCaseName}" (${body.createdId}) — hãy bấm "+ Thêm ngay" ở bên phải để thêm từng món đồ vào rương.`
        : `Đã tạo rương mới "${newCaseName}" (${body.createdId}) kèm 1 món khởi đầu.`,
    );
    setNewCaseName("");
    setNewCaseDesc("");
    setNewCaseInitId("");
    setNewCaseInitName("");
    setShowCreateCase(false);
  };

  const handleDeleteCase = async (caseItem: JellyCase) => {
    if (!window.confirm(`Xóa vĩnh viễn "${caseItem.name}" (${caseItem.id})?`)) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/delete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: caseItem.id }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Không thể xóa rương.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setTargetCaseId(body.cases?.[0]?.id || "");
    setNotice(
      body.cases?.length
        ? `Đã xóa rương "${caseItem.name}".`
        : `Đã xóa rương cuối cùng "${caseItem.name}" — hệ thống rương hiện đang trống (0 rương).`,
    );
  };

  const handleUpdateCasePrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEditCase) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/update", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: activeEditCase.id, price: Number(editingPrice) }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi cập nhật giá rương.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã lưu giá mới cho ${activeEditCase.name}.`);
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEditCase) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/add", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: activeEditCase.id,
        source: itemSource,
        item_id: newItemId,
        name: newItemName,
        rarity: newItemRarity,
        value: Number(newItemValue),
        chance: Number(newItemChance),
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi thêm vật phẩm vào rương.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã thêm "${newItemName}" (${newItemId}) vào ${activeEditCase.name}.`);
    setNewItemId("");
    setNewItemName("");
    setSelectedNexoModel("");
  };

  const startEditingItem = (item: JellyCase["pool"][number]) => {
    setEditingItemId(item.item_id);
    setEditItemName(item.name);
    setEditItemRarity(item.rarity);
    setEditItemValue(String(item.value));
    setEditItemChance(String(item.chance));
    setNotice("");
    setError("");
  };

  const handleUpdateItem = async (e: FormEvent, itemId: string) => {
    e.preventDefault();
    if (!activeEditCase) return;
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/update", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseId: activeEditCase.id,
        item_id: itemId,
        name: editItemName,
        rarity: editItemRarity,
        value: Number(editItemValue),
        chance: Number(editItemChance),
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi cập nhật vật phẩm.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setEditingItemId("");
    setNotice(`Đã cập nhật "${editItemName}" (${itemId}).`);
  };

  const handleApplyCaseRtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEditCase || rtpBusy) return;
    const targetRtp = Number(targetRtpInput);
    setRtpBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/cases/rtp", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: activeEditCase.id,
          targetRtp,
          mode: rtpMode,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message || "Không thể điều chỉnh RTP.");
        return;
      }
      setCases(body.cases);
      setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
      setNotice(`Đã điều chỉnh RTP rương "${activeEditCase.name}" về ~${targetRtp.toFixed(1)}%.`);
    } finally {
      setRtpBusy(false);
    }
  };

  const handleApplyAllCasesRtp = async () => {
    if (rtpBusy) return;
    const targetRtp = Number(targetRtpInput);
    const modeLabel =
      rtpMode === "rebalance_chances" ? "cân lại tỉ lệ rơi (%)" : "cân lại giá trị Coin";
    if (!window.confirm(`Áp dụng RTP ${targetRtp}% (${modeLabel}) cho TẤT CẢ rương?`)) return;
    setRtpBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/admin/cases/rtp-all", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRtp, mode: rtpMode }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error?.message || "Không thể điều chỉnh RTP toàn bộ rương.");
        return;
      }
      setCases(body.cases);
      setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
      const skippedText = body.skipped?.length
        ? ` · Bỏ qua ${body.skipped.length} rương (${body.skipped.map((s: { name: string }) => s.name).join(", ")})`
        : "";
      setNotice(
        `Đã áp dụng RTP ${targetRtp}% cho ${body.updatedCount}/${body.totalCases} rương${skippedText}.`,
      );
    } finally {
      setRtpBusy(false);
    }
  };

  const handleRemoveItem = async (caseId: string, itemId: string, itemName: string) => {
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/cases/items/remove", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId, item_id: itemId }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi xóa vật phẩm khỏi rương.");
      return;
    }
    setCases(body.cases);
    if (Array.isArray(body.drops)) {
      syncLiveDrops(body.drops, body.best ?? null);
    }
    setData((prev) => (prev ? { ...prev, cases: body.cases, auditLogs: body.auditLogs } : prev));
    setNotice(`Đã xóa "${itemName}" khỏi ${caseId}.`);
  };

  const handleSendCommand = async (e: FormEvent) => {
    e.preventDefault();
    setNotice("");
    setError("");
    const res = await fetch("/api/admin/command", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: consoleCmd }),
    });
    const body = await res.json();
    if (!res.ok) {
      setError(body?.error?.message || "Lỗi gửi lệnh.");
      return;
    }
    setConsoleCmd("");
    setData((prev) => (prev ? { ...prev, auditLogs: body.auditLogs } : prev));
    setNotice("Đã gửi lệnh tới console PikaMC.");
  };

  return (
    <main className="page" id="main">
      {/* Compact Header & KPI Strip */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <div>
          <p className="eyebrow" style={{ margin: 0, color: "#ef4444" }}>
            <i /> Admin Console · {user.username} ({user.isOp ? "OP" : user.groups.join(", ")})
          </p>
          <h1 style={{ margin: "2px 0 0", fontSize: "1.55rem" }}>Quản trị JellyVale</h1>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {data && (
            <>
              <span className="jv-chip" style={{ cursor: "default" }}>
                {data.stats.online ? "🟢" : "🔴"} {data.stats.onlinePlayers}/{data.stats.maxPlayers} online
              </span>
              <span className="jv-chip" style={{ cursor: "default" }}>
                AuthMe: {data.stats.accountCount}
              </span>
              <span className="jv-chip" style={{ cursor: "default" }}>
                Rương: {data.cases.length}
              </span>
            </>
          )}
          <button
            type="button"
            className="cf-btn-ghost"
            style={{ padding: "6px 12px", fontSize: "0.8rem" }}
            onClick={() => {
              void loadOverview();
              void loadNexoCatalog(true);
            }}
          >
            ↻ Đồng bộ
          </button>
        </div>
      </div>

      {/* 3 Minimalist Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {(
          [
            { id: "cases", label: `Rương & Vật phẩm (${data?.cases.length ?? 0})` },
            {
              id: "nexo",
              label: `Kho Nexo API (${nexoLoading ? "…" : nexoCatalog?.items.length ?? 0})`,
            },
            { id: "system", label: "Console & Hệ thống" },
          ] as { id: AdminTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? "cf-btn-primary" : "cf-btn-ghost"}
            style={{ padding: "8px 14px", fontSize: "0.86rem" }}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-info" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      )}

      {!data && !error && (
        <div style={{ ...cardStyle, textAlign: "center", color: "hsl(var(--text-muted))" }}>
          Đang tải bảng quản trị…
        </div>
      )}

      {data && tab === "cases" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 16,
            alignItems: "start",
          }}
        >
          {/* Left Column: Chest List + Create New Chest */}
          <section style={cardStyle}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Danh sách rương</h2>
              <button
                type="button"
                className={showCreateCase ? "cf-btn-ghost" : "cf-btn-primary"}
                style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                onClick={() => setShowCreateCase((v) => !v)}
              >
                {showCreateCase ? "Đóng" : "+ Rương mới"}
              </button>
            </div>

            {showCreateCase && (
              <form
                onSubmit={handleCreateCase}
                style={{
                  display: "grid",
                  gap: 8,
                  padding: 12,
                  marginBottom: 12,
                  borderRadius: 10,
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-strong))",
                }}
              >
                <strong style={{ fontSize: "0.86rem" }}>Tạo rương mới</strong>
                <input
                  type="text"
                  placeholder="Tên rương (vd: Rương Wukong 7★)"
                  value={newCaseName}
                  onChange={(e) => setNewCaseName(e.target.value)}
                  required
                  style={inputStyle}
                />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="number"
                    min={0}
                    placeholder="Giá (Coin)"
                    value={newCasePrice}
                    onChange={(e) => setNewCasePrice(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <select
                    value={newCaseVariant}
                    onChange={(e) => setNewCaseVariant(e.target.value as ChestVariant)}
                    style={inputStyle}
                  >
                    {CHEST_VARIANTS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Nhãn chủ đề (vd: Thần Thoại)"
                    value={newCaseTag}
                    onChange={(e) => setNewCaseTag(e.target.value)}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Mô tả ngắn"
                    value={newCaseDesc}
                    onChange={(e) => setNewCaseDesc(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <select
                  value={newCaseInitId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setNewCaseInitId(id);
                    const nexoFound = nexoCatalog?.items.find((x) => x.id === id);
                    if (nexoFound) {
                      setNewCaseInitName(nexoFound.name);
                      return;
                    }
                    const mcFound = MINECRAFT_VANILLA_ITEMS.find((x) => x.id === id);
                    setNewCaseInitName(mcFound ? mcFound.name.replace(/\s*\([^)]*\)$/, "") : "");
                  }}
                  style={inputStyle}
                >
                  <option value="">📦 Tạo rương trống (0 món — thêm từng món sau)</option>
                  <optgroup label="🧱 Hoặc chọn sẵn 1 món Minecraft khởi đầu">
                    {MINECRAFT_VANILLA_ITEMS.slice(0, 35).map((mcItem) => (
                      <option key={mcItem.id} value={mcItem.id}>
                        [MC] {mcItem.name} ({mcItem.id})
                      </option>
                    ))}
                  </optgroup>
                  {nexoCatalog?.items.length ? (
                    <optgroup label="✨ Vật phẩm Nexo API">
                      {nexoCatalog.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          [{it.pack}] {it.name} ({it.id})
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
                <button type="submit" className="cf-btn-primary" style={{ padding: "8px 12px" }}>
                  Tạo rương ngay
                </button>
              </form>
            )}

            <div style={{ display: "grid", gap: 6, maxHeight: 540, overflowY: "auto" }}>
              {data.cases.length === 0 ? (
                <div
                  style={{
                    padding: "20px 14px",
                    borderRadius: 10,
                    textAlign: "center",
                    background: "hsl(var(--surface-overlay))",
                    border: "1px dashed hsl(var(--border-strong))",
                    color: "hsl(var(--text-muted))",
                    fontSize: "0.84rem",
                  }}
                >
                  <strong style={{ display: "block", color: "hsl(var(--text-primary))", marginBottom: 4 }}>
                    📦 Hệ thống hiện đang trống (0 rương)
                  </strong>
                  Bấm <strong>+ Rương mới</strong> ở góc trên để tạo rương mới rồi thêm từng món đồ vào rương.
                </div>
              ) : (
                data.cases.map((c) => {
                const isActive = activeEditCase?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTargetCaseId(c.id)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      width: "100%",
                      textAlign: "left",
                      padding: "9px 12px",
                      borderRadius: 9,
                      cursor: "pointer",
                      color: "inherit",
                      background: isActive
                        ? "color-mix(in srgb, hsl(var(--accent)) 14%, hsl(var(--surface-overlay)))"
                        : "hsl(var(--surface-overlay))",
                      border: isActive
                        ? "1px solid hsl(var(--accent))"
                        : "1px solid hsl(var(--border-subtle))",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: "50%",
                          background: c.accent,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.9rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.name}
                        </div>
                        <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))" }}>
                          {c.themeTag} ·{" "}
                          {c.pool.length === 0 ? (
                            <span style={{ color: "#f59e0b", fontWeight: 700 }}>Rương trống (0 món)</span>
                          ) : (
                            `${c.pool.length} món`
                          )}
                        </div>
                      </div>
                    </div>
                    <strong style={{ fontFamily: "var(--font-mono)", fontSize: "0.82rem", flexShrink: 0 }}>
                      {c.priceFmt}
                    </strong>
                  </button>
                );
              })
              )}
            </div>
          </section>

          {/* Right Column: Selected Chest Inspector */}
          {!activeEditCase ? (
            <section
              style={{
                ...cardStyle,
                textAlign: "center",
                padding: "32px 20px",
                color: "hsl(var(--text-muted))",
              }}
            >
              <strong style={{ display: "block", fontSize: "1rem", color: "hsl(var(--text-primary))", marginBottom: 6 }}>
                📦 Chưa có rương nào trong hệ thống
              </strong>
              <p style={{ margin: "0 0 14px", fontSize: "0.85rem" }}>
                Hệ thống rương đã được làm trống hoàn toàn. Hãy tạo rương mới để bắt đầu bỏ từng món đồ Nexo hoặc Minecraft vào rương.
              </p>
              <button
                type="button"
                className="cf-btn-primary"
                style={{ padding: "8px 16px" }}
                onClick={() => setShowCreateCase(true)}
              >
                + Tạo rương đầu tiên
              </button>
            </section>
          ) : (
            <section style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 12,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.12rem" }}>{activeEditCase.name}</h2>
                  <code style={{ fontSize: "0.75rem", color: "hsl(var(--text-muted))" }}>
                    {activeEditCase.id} · {activeEditCase.chestVariant}
                  </code>
                </div>
                <button
                  type="button"
                  className="cf-btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "0.76rem", color: "#ef4444" }}
                  onClick={() => handleDeleteCase(activeEditCase)}
                >
                  Xóa rương
                </button>
              </div>

              {/* Inline Price Editor */}
              <form
                onSubmit={handleUpdateCasePrice}
                style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}
              >
                <span style={{ fontSize: "0.82rem", color: "hsl(var(--text-muted))", whiteSpace: "nowrap" }}>
                  Giá mở (Coin):
                </span>
                <input
                  type="number"
                  min={0}
                  value={editingPrice}
                  onChange={(e) => setEditingPrice(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button type="submit" className="cf-btn-primary" style={{ padding: "7px 14px", fontSize: "0.82rem" }}>
                  Lưu giá
                </button>
              </form>

              {/* RTP Adjustment Panel */}
              <form
                onSubmit={handleApplyCaseRtp}
                style={{
                  display: "grid",
                  gap: 9,
                  padding: 12,
                  borderRadius: 10,
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-subtle))",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.86rem" }}>🎯 Điều chỉnh RTP hoàn trả</strong>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "hsl(var(--text-muted))" }}>
                    EV {formatCoin(activeCaseMetrics.ev)} Coin · RTP{" "}
                    <strong style={{ color: activeCaseMetrics.rtp <= 100 ? "#10b981" : "#f59e0b" }}>
                      {activeCaseMetrics.rtp.toFixed(1)}%
                    </strong>{" "}
                    · Edge {activeCaseMetrics.houseEdge.toFixed(1)}%
                  </span>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {[60, 75, 85, 92, 100, 115].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`jv-chip ${Math.abs(Number(targetRtpInput) - preset) < 0.5 ? "is-active" : ""}`}
                      style={{ padding: "3px 9px", fontSize: "0.74rem" }}
                      onClick={() => setTargetRtpInput(String(preset))}
                    >
                      {preset}%
                    </button>
                  ))}
                  {rtpMode === "rebalance_chances" && (
                    <span style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))", marginLeft: "auto" }}>
                      Biên tỉ lệ rơi: {activeCaseMetrics.minRtp.toFixed(1)}% – {activeCaseMetrics.maxRtp.toFixed(1)}%
                    </span>
                  )}
                </div>

                {activeEditCase.pool.length === 0 && (
                  <div style={{ fontSize: "0.75rem", color: "#f59e0b" }}>
                    📦 Rương đang trống — hãy thêm từng món đồ ở khung bên dưới trước khi cân chỉnh RTP.
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="range"
                    disabled={activeEditCase.pool.length === 0}
                    min={rtpMode === "rebalance_chances" ? Math.max(10, Math.floor(activeCaseMetrics.minRtp)) : 20}
                    max={
                      rtpMode === "rebalance_chances"
                        ? Math.max(Math.ceil(activeCaseMetrics.minRtp) + 10, Math.min(250, Math.ceil(activeCaseMetrics.maxRtp)))
                        : 200
                    }
                    step={0.5}
                    value={Math.min(500, Math.max(5, Number(targetRtpInput) || 85))}
                    onChange={(e) => setTargetRtpInput(e.target.value)}
                    style={{ flex: 1, minWidth: 120 }}
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <input
                      type="number"
                      min={5}
                      max={500}
                      step="0.5"
                      disabled={activeEditCase.pool.length === 0}
                      value={targetRtpInput}
                      onChange={(e) => setTargetRtpInput(e.target.value)}
                      style={{ ...inputStyle, width: 76 }}
                      required
                    />
                    <span style={{ fontSize: "0.82rem", fontWeight: 700 }}>%</span>
                  </div>
                  <select
                    value={rtpMode}
                    onChange={(e) => setRtpMode(e.target.value as "rebalance_chances" | "scale_values")}
                    style={{ ...inputStyle, minWidth: 165 }}
                  >
                    <option value="rebalance_chances">Cân lại tỉ lệ rơi (%)</option>
                    <option value="scale_values">Cân lại giá trị Coin</option>
                  </select>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="cf-btn-ghost"
                    disabled={rtpBusy}
                    style={{ padding: "6px 11px", fontSize: "0.78rem" }}
                    onClick={handleApplyAllCasesRtp}
                  >
                    Áp dụng tất cả rương
                  </button>
                  <button
                    type="submit"
                    className="cf-btn-primary"
                    disabled={rtpBusy || activeEditCase.pool.length === 0}
                    style={{ padding: "6px 13px", fontSize: "0.8rem" }}
                  >
                    {rtpBusy ? "Đang tính…" : "Áp dụng RTP rương này"}
                  </button>
                </div>
              </form>

              {/* Quick Nexo / Vanilla Minecraft Picker + Add Item */}
              <form
                onSubmit={handleAddItem}
                style={{
                  display: "grid",
                  gap: 8,
                  padding: 12,
                  borderRadius: 10,
                  background: "hsl(var(--surface-overlay))",
                  border: "1px solid hsl(var(--border-subtle))",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <strong style={{ fontSize: "0.86rem" }}>+ Thêm từng món đồ vào rương</strong>
                    <div style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                      Bấm <strong>+ Thêm ngay</strong> để bỏ liên tiếp từng món vào rương, hoặc <strong>Điền form</strong> để tùy chỉnh chi tiết.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={itemSource === "nexo" ? "cf-btn-primary" : "cf-btn-ghost"}
                      style={{ padding: "4px 10px", fontSize: "0.75rem" }}
                      onClick={() => {
                        setItemSource("nexo");
                        setQuickPickQuery("");
                      }}
                    >
                      ✨ Nexo API
                    </button>
                    <button
                      type="button"
                      className={itemSource === "minecraft" ? "cf-btn-primary" : "cf-btn-ghost"}
                      style={{ padding: "4px 10px", fontSize: "0.75rem" }}
                      onClick={() => {
                        setItemSource("minecraft");
                        setSelectedNexoModel("");
                        setQuickPickQuery("");
                      }}
                    >
                      🧱 Minecraft Mặc Định
                    </button>
                  </div>
                </div>

                {itemSource === "minecraft" ? (
                  <>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {MINECRAFT_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`jv-chip ${vanillaCategory === cat ? "is-active" : ""}`}
                          style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                          onClick={() => setVanillaCategory(cat)}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder={`Tìm từ ${MINECRAFT_VANILLA_ITEMS.length} vật phẩm Minecraft (vd: diamond_sword, elytra, kim cương, táo vàng)…`}
                      value={quickPickQuery}
                      onChange={(e) => setQuickPickQuery(e.target.value)}
                      style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
                    />
                    {vanillaQuickMatches.length > 0 && (
                      <div
                        style={{
                          display: "grid",
                          gap: 4,
                          maxHeight: 210,
                          overflowY: "auto",
                          padding: 6,
                          borderRadius: 8,
                          background: "hsl(var(--surface-raised))",
                          border: "1px solid hsl(var(--border-strong))",
                        }}
                      >
                        {vanillaQuickMatches.map((it) => {
                          const cleanId = it.id.toLowerCase().replace(/^minecraft:/, "");
                          const alreadyInCase =
                            existingItemIds.has(cleanId) || existingItemIds.has(`minecraft:${cleanId}`);
                          const cleanName = it.name.replace(/\s*\([^)]*\)$/, "");
                          return (
                            <div
                              key={it.id}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                padding: "6px 8px",
                                borderRadius: 6,
                                background: alreadyInCase
                                  ? "rgba(16, 185, 129, 0.08)"
                                  : "hsl(var(--surface-overlay))",
                                fontSize: "0.8rem",
                              }}
                            >
                              <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                <strong>{it.name}</strong>{" "}
                                <code style={{ opacity: 0.72 }}>{it.id}</code>{" "}
                                <span
                                  style={{
                                    fontSize: "0.7rem",
                                    fontFamily: "var(--font-mono)",
                                    color: "#10b981",
                                  }}
                                >
                                  · {formatCoin(it.suggestedValue)} Coin
                                </span>
                              </div>
                              <div style={{ display: "flex", gap: 5, alignItems: "center", flexShrink: 0 }}>
                                {alreadyInCase ? (
                                  <span
                                    style={{
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      color: "#10b981",
                                      padding: "3px 7px",
                                    }}
                                  >
                                    ✓ Đã có
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="cf-btn-ghost"
                                      style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                                      onClick={() => applyVanillaToAddForm(it)}
                                    >
                                      Điền form
                                    </button>
                                    <button
                                      type="button"
                                      className="cf-btn-primary"
                                      disabled={Boolean(quickAddingId)}
                                      style={{ padding: "3px 9px", fontSize: "0.72rem" }}
                                      onClick={() =>
                                        void handleQuickAddItem({
                                          source: "minecraft",
                                          item_id: it.id,
                                          name: cleanName,
                                          rarity: it.suggestedRarity,
                                          value: it.suggestedValue,
                                          chance: Math.max(0.01, Number(newItemChance) || 10),
                                        })
                                      }
                                    >
                                      {quickAddingId === it.id ? "Đang thêm…" : "+ Thêm ngay"}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ display: "grid", gap: 6 }}>
                    {selectedNexoModel && (
                      <div style={{ fontSize: "0.72rem", color: "#38bdf8" }}>
                        <code>model: {selectedNexoModel}</code>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <input
                        type="text"
                        placeholder={
                          nexoLoading
                            ? "Đang đồng bộ Nexo API…"
                            : `Tìm từ ${nexoCatalog?.items.length ?? 0} món Nexo (tên, item_id, model)…`
                        }
                        value={quickPickQuery}
                        onChange={(e) => setQuickPickQuery(e.target.value)}
                        style={{ ...inputStyle, flex: 1, minWidth: 180 }}
                      />
                      <select
                        value={quickPickPack}
                        onChange={(e) => setQuickPickPack(e.target.value)}
                        style={{ ...inputStyle, maxWidth: 170 }}
                      >
                        <option value="all">Tất cả gói ({nexoCatalog?.packs.length ?? 0})</option>
                        {(nexoCatalog?.packs || []).map((pack) => (
                          <option key={pack} value={pack}>
                            {pack}
                          </option>
                        ))}
                      </select>
                    </div>
                    {quickPickMatches.length > 0 && (
                      <div
                        style={{
                          display: "grid",
                          gap: 4,
                          maxHeight: 210,
                          overflowY: "auto",
                          padding: 6,
                          borderRadius: 8,
                          background: "hsl(var(--surface-raised))",
                          border: "1px solid hsl(var(--border-strong))",
                        }}
                      >
                        {quickPickMatches.map((it) => {
                          const alreadyInCase = existingItemIds.has(it.id.toLowerCase());
                          return (
                            <div
                              key={it.id}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                padding: "6px 8px",
                                borderRadius: 6,
                                background: alreadyInCase
                                  ? "rgba(16, 185, 129, 0.08)"
                                  : "hsl(var(--surface-overlay))",
                                fontSize: "0.8rem",
                              }}
                            >
                              <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                <strong>{it.name}</strong>{" "}
                                <code style={{ opacity: 0.72 }}>{it.id}</code>{" "}
                                <span
                                  style={{
                                    fontSize: "0.7rem",
                                    fontFamily: "var(--font-mono)",
                                    color: "#38bdf8",
                                  }}
                                >
                                  [{it.pack}]
                                </span>
                              </div>
                              <div style={{ display: "flex", gap: 5, alignItems: "center", flexShrink: 0 }}>
                                {alreadyInCase ? (
                                  <span
                                    style={{
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      color: "#10b981",
                                      padding: "3px 7px",
                                    }}
                                  >
                                    ✓ Đã có
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="cf-btn-ghost"
                                      style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                                      onClick={() => applyNexoToAddForm(it, false)}
                                    >
                                      Điền form
                                    </button>
                                    <button
                                      type="button"
                                      className="cf-btn-primary"
                                      disabled={Boolean(quickAddingId)}
                                      style={{ padding: "3px 9px", fontSize: "0.72rem" }}
                                      onClick={() =>
                                        void handleQuickAddItem({
                                          source: "nexo",
                                          item_id: it.id,
                                          name: it.name,
                                          rarity: newItemRarity,
                                          value: Math.max(0, Number(newItemValue) || 10000),
                                          chance: Math.max(0.01, Number(newItemChance) || 10),
                                        })
                                      }
                                    >
                                      {quickAddingId === it.id ? "Đang thêm…" : "+ Thêm ngay"}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <input
                    type="text"
                    placeholder={
                      itemSource === "minecraft"
                        ? "Mã Minecraft (vd: diamond_sword hoặc minecraft:elytra)"
                        : "Mã Nexo (item_id)"
                    }
                    value={newItemId}
                    onChange={(e) => setNewItemId(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Tên hiển thị"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    required
                    style={inputStyle}
                  />
                </div>

                {itemSource === "minecraft" && (
                  <div style={{ fontSize: "0.72rem", color: "hsl(var(--text-muted))" }}>
                    Có thể chọn nhanh ở trên hoặc gõ bất kỳ ID chuẩn Minecraft nào (tự chuẩn hóa thành{" "}
                    <code>minecraft:&lt;id&gt;</code> và phát bằng lệnh <code>minecraft:give</code> khi rút đồ).
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 0.8fr auto", gap: 8 }}>
                  <select
                    value={newItemRarity}
                    onChange={(e) => setNewItemRarity(e.target.value as Rarity)}
                    style={inputStyle}
                  >
                    {RARITY_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {RARITY_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder="Giá Coin"
                    value={newItemValue}
                    onChange={(e) => setNewItemValue(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <input
                    type="number"
                    min={0.001}
                    max={100}
                    step="0.01"
                    placeholder="Tỉ lệ %"
                    value={newItemChance}
                    onChange={(e) => setNewItemChance(e.target.value)}
                    required
                    style={inputStyle}
                  />
                  <button type="submit" className="cf-btn-primary" style={{ padding: "8px 14px" }}>
                    + Thêm
                  </button>
                </div>
              </form>

              {/* Pool Stats & Items */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.9rem" }}>
                    Vật phẩm trong rương ({activeEditCase.pool.length})
                  </strong>
                  {activeEditCase.pool.length > 0 && (
                    <>
                      <button
                        type="button"
                        className={activeCaseMetrics.isSumExact ? "cf-btn-ghost" : "cf-btn-primary"}
                        disabled={poolBusy}
                        style={{ padding: "3px 9px", fontSize: "0.72rem" }}
                        onClick={() => void handleNormalizeChances()}
                        title="Tự động cân tỉ lệ rơi của toàn bộ món trong rương về đúng tổng 100%"
                      >
                        ⚖️ Chuẩn hóa 100%
                      </button>
                      <button
                        type="button"
                        className="cf-btn-ghost"
                        disabled={poolBusy}
                        style={{ padding: "3px 9px", fontSize: "0.72rem", color: "#ef4444" }}
                        onClick={() => void handleClearCaseItems()}
                        title="Xóa hết vật phẩm trong rương này (giữ lại rương ở trạng thái rương trống)"
                      >
                        🧹 Làm trống rương
                      </button>
                    </>
                  )}
                </div>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color:
                      activeEditCase.pool.length === 0
                        ? "hsl(var(--text-muted))"
                        : activeCaseMetrics.isSumExact
                          ? "#10b981"
                          : "#f59e0b",
                  }}
                >
                  {activeEditCase.pool.length === 0
                    ? "Rương trống (0%)"
                    : `Tổng ${activeCaseMetrics.totalChance.toFixed(1)}% · Hiếm ${activeCaseMetrics.rarePct.toFixed(1)}% · RTP ${activeCaseMetrics.rtp.toFixed(1)}%`}
                </span>
              </div>

              {activeEditCase.pool.length === 0 ? (
                <div
                  style={{
                    padding: "18px 14px",
                    borderRadius: 10,
                    textAlign: "center",
                    background: "hsl(var(--surface-overlay))",
                    border: "1px dashed hsl(var(--border-strong))",
                    color: "hsl(var(--text-muted))",
                    fontSize: "0.84rem",
                  }}
                >
                  <strong style={{ display: "block", color: "hsl(var(--text-primary))", marginBottom: 4 }}>
                    📦 Rương này hiện đang trống (0 vật phẩm)
                  </strong>
                  Hãy bấm <strong>+ Thêm ngay</strong> trên từng món đồ ở danh sách{" "}
                  <strong>✨ Nexo API</strong> hoặc <strong>🧱 Minecraft Mặc Định</strong> phía trên để bỏ đồ vào rương, sau đó bấm{" "}
                  <strong>⚖️ Chuẩn hóa 100%</strong> hoặc cân RTP tự động.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 6, maxHeight: 340, overflowY: "auto" }}>
                  {activeEditCase.pool.map((item) => {
                  const isVanilla = item.item_id.toLowerCase().startsWith("minecraft:");
                  const isEditing = editingItemId === item.item_id;
                  return (
                    <div
                      key={item.item_id}
                      style={{
                        display: "grid",
                        gap: 8,
                        padding: "7px 10px",
                        borderRadius: 8,
                        borderLeft: `4px solid ${item.color}`,
                        background: "hsl(var(--surface-overlay))",
                        fontSize: "0.84rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <span
                              style={{
                                display: "inline-block",
                                marginRight: 6,
                                padding: "1px 5px",
                                borderRadius: 4,
                                fontSize: "0.66rem",
                                fontWeight: 800,
                                background: isVanilla ? "rgba(16,185,129,0.18)" : "rgba(56,189,248,0.18)",
                                color: isVanilla ? "#34d399" : "#38bdf8",
                              }}
                            >
                              {isVanilla ? "MC" : "NEXO"}
                            </span>
                            <strong>{item.name}</strong>{" "}
                            <code style={{ opacity: 0.72, fontSize: "0.76rem" }}>{item.item_id}</code>
                          </div>
                          <div style={{ fontSize: "0.74rem", color: "hsl(var(--text-muted))" }}>
                            <span style={{ color: item.color, fontWeight: 700 }}>
                              {RARITY_LABELS[item.rarity]}
                            </span>{" "}
                            · {formatCoin(item.value)} Coin · {item.chance}%
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="cf-btn-ghost"
                            style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                            onClick={() => (isEditing ? setEditingItemId("") : startEditingItem(item))}
                          >
                            {isEditing ? "Hủy" : "Sửa"}
                          </button>
                          <button
                            type="button"
                            className="cf-btn-ghost"
                            style={{ padding: "4px 8px", fontSize: "0.74rem" }}
                            onClick={() => handleRemoveItem(activeEditCase.id, item.item_id, item.name)}
                          >
                            Xóa
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={(e) => handleUpdateItem(e, item.item_id)}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1.4fr 1fr 0.9fr 0.7fr auto",
                            gap: 6,
                            alignItems: "center",
                          }}
                        >
                          <input
                            type="text"
                            value={editItemName}
                            onChange={(e) => setEditItemName(e.target.value)}
                            placeholder="Tên"
                            required
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: "0.8rem" }}
                          />
                          <select
                            value={editItemRarity}
                            onChange={(e) => setEditItemRarity(e.target.value as Rarity)}
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: "0.8rem" }}
                          >
                            {RARITY_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {RARITY_LABELS[r]}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={editItemValue}
                            onChange={(e) => setEditItemValue(e.target.value)}
                            placeholder="Coin"
                            required
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: "0.8rem" }}
                          />
                          <input
                            type="number"
                            min={0.001}
                            max={100}
                            step="0.001"
                            value={editItemChance}
                            onChange={(e) => setEditItemChance(e.target.value)}
                            placeholder="%"
                            required
                            style={{ ...inputStyle, padding: "5px 8px", fontSize: "0.8rem" }}
                          />
                          <button
                            type="submit"
                            className="cf-btn-primary"
                            style={{ padding: "5px 10px", fontSize: "0.76rem" }}
                          >
                            Lưu
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {data && tab === "nexo" && (
        <section style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
                Kho vật phẩm & Mã Model Nexo từ PikaMC API
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "hsl(var(--text-muted))" }}>
                Đọc trực tiếp từ <code>/plugins/Nexo/items/**/*.yml</code> ({nexoCatalog?.totalFiles ?? 0} file YAML ·{" "}
                {nexoCatalog?.items.length ?? 0} vật phẩm). Chọn rương đích bên dưới và bấm{" "}
                <strong>+ Thêm thẳng vào rương</strong> để bỏ từng món đồ liên tiếp mà không cần chuyển tab.
              </p>
            </div>
            <button
              type="button"
              className="cf-btn-ghost"
              disabled={nexoLoading}
              style={{ padding: "6px 12px", fontSize: "0.8rem" }}
              onClick={() => void loadNexoCatalog(true)}
            >
              {nexoLoading ? "Đang quét Nexo…" : "↻ Quét lại YAML Nexo"}
            </button>
          </div>

          {/* Target Chest & Default Params Bar for 1-click sequential adding */}
          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              alignItems: "center",
              padding: "10px 12px",
              marginBottom: 12,
              borderRadius: 10,
              background: "hsl(var(--surface-overlay))",
              border: "1px solid hsl(var(--border-strong))",
            }}
          >
            <span style={{ fontSize: "0.78rem", fontWeight: 700 }}>📦 Rương đích:</span>
            {data.cases.length === 0 ? (
              <>
                <span style={{ fontSize: "0.8rem", color: "#f59e0b" }}>
                  Hệ thống đang trống (0 rương)
                </span>
                <button
                  type="button"
                  className="cf-btn-primary"
                  style={{ padding: "6px 12px", fontSize: "0.76rem", marginLeft: "auto" }}
                  onClick={() => {
                    setTab("cases");
                    setShowCreateCase(true);
                  }}
                >
                  + Tạo rương mới trước →
                </button>
              </>
            ) : (
              <>
                <select
                  value={activeEditCase?.id || ""}
                  onChange={(e) => setTargetCaseId(e.target.value)}
                  style={{ ...inputStyle, minWidth: 190 }}
                >
                  {data.cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.pool.length === 0 ? "Rương trống" : `${c.pool.length} món`})
                    </option>
                  ))}
                </select>
                <select
                  value={newItemRarity}
                  onChange={(e) => setNewItemRarity(e.target.value as Rarity)}
                  style={inputStyle}
                  title="Độ hiếm mặc định khi thêm nhanh"
                >
                  {RARITY_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {RARITY_LABELS[r]}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={newItemValue}
                  onChange={(e) => setNewItemValue(e.target.value)}
                  placeholder="Giá Coin"
                  title="Giá Coin mặc định khi thêm nhanh"
                  style={{ ...inputStyle, width: 105 }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <input
                    type="number"
                    min={0.01}
                    max={100}
                    step="0.01"
                    value={newItemChance}
                    onChange={(e) => setNewItemChance(e.target.value)}
                    placeholder="Tỉ lệ %"
                    title="Tỉ lệ % mặc định khi thêm nhanh"
                    style={{ ...inputStyle, width: 78 }}
                  />
                  <span style={{ fontSize: "0.78rem", color: "hsl(var(--text-muted))" }}>%</span>
                </div>
                {activeEditCase && (
                  <button
                    type="button"
                    className="cf-btn-ghost"
                    style={{ padding: "6px 11px", fontSize: "0.76rem", marginLeft: "auto" }}
                    onClick={() => setTab("cases")}
                  >
                    Xem rương ({activeEditCase.pool.length} món) →
                  </button>
                )}
              </>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <input
              type="text"
              placeholder="Tìm theo tên, item_id hoặc mã model (vd: wukong, mirabelle, katana)..."
              value={nexoSearch}
              onChange={(e) => setNexoSearch(e.target.value)}
              style={{ ...inputStyle, flex: 1, minWidth: 220 }}
            />
            <select
              value={nexoPackFilter}
              onChange={(e) => setNexoPackFilter(e.target.value)}
              style={inputStyle}
            >
              <option value="all">Tất cả gói ({nexoCatalog?.packs.length ?? 0})</option>
              {(nexoCatalog?.packs || []).map((pack) => (
                <option key={pack} value={pack}>
                  {pack}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "grid", gap: 6, maxHeight: 520, overflowY: "auto" }}>
            {filteredNexoItems.slice(0, 150).map((it) => {
              const alreadyInCase = existingItemIds.has(it.id.toLowerCase());
              return (
                <div
                  key={it.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    padding: "9px 12px",
                    borderRadius: 9,
                    background: alreadyInCase
                      ? "rgba(16, 185, 129, 0.08)"
                      : "hsl(var(--surface-overlay))",
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ minWidth: 200, flex: 1 }}>
                    <div>
                      <strong>{it.name}</strong>{" "}
                      <span style={{ fontSize: "0.72rem", opacity: 0.7 }}>
                        [{it.pack}] · {it.material}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        flexWrap: "wrap",
                        marginTop: 4,
                        fontSize: "0.75rem",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      <span>
                        ID: <code>{it.id}</code>{" "}
                        <button
                          type="button"
                          className="jv-chip"
                          style={{ padding: "1px 6px", fontSize: "0.68rem" }}
                          onClick={() => copyText(`id:${it.id}`, it.id)}
                        >
                          {copiedKey === `id:${it.id}` ? "Đã chép" : "Copy ID"}
                        </button>
                      </span>
                      {it.model && (
                        <span style={{ color: "#38bdf8" }}>
                          Model: <code>{it.model}</code>{" "}
                          <button
                            type="button"
                            className="jv-chip"
                            style={{ padding: "1px 6px", fontSize: "0.68rem" }}
                            onClick={() => copyText(`m:${it.id}`, it.model)}
                          >
                            {copiedKey === `m:${it.id}` ? "Đã chép" : "Copy Model"}
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                    {alreadyInCase ? (
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          color: "#10b981",
                          padding: "5px 10px",
                        }}
                      >
                        ✓ Đã có trong rương
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="cf-btn-ghost"
                          style={{ padding: "6px 10px", fontSize: "0.76rem" }}
                          onClick={() => applyNexoToAddForm(it, true)}
                        >
                          Điền chi tiết
                        </button>
                        <button
                          type="button"
                          className="cf-btn-primary"
                          disabled={!activeEditCase || Boolean(quickAddingId)}
                          style={{ padding: "6px 11px", fontSize: "0.78rem" }}
                          onClick={() =>
                            void handleQuickAddItem({
                              source: "nexo",
                              item_id: it.id,
                              name: it.name,
                              rarity: newItemRarity,
                              value: Math.max(0, Number(newItemValue) || 10000),
                              chance: Math.max(0.01, Number(newItemChance) || 10),
                            })
                          }
                        >
                          {quickAddingId === it.id ? "Đang thêm…" : "+ Thêm thẳng vào rương"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredNexoItems.length > 150 && (
              <div style={{ textAlign: "center", fontSize: "0.78rem", color: "hsl(var(--text-muted))", padding: 6 }}>
                Đang hiển thị 150/{filteredNexoItems.length} kết quả — hãy gõ thêm từ khóa để lọc chính xác hơn.
              </div>
            )}
            {!nexoLoading && filteredNexoItems.length === 0 && (
              <div style={{ textAlign: "center", padding: 20, color: "hsl(var(--text-muted))" }}>
                Không tìm thấy vật phẩm Nexo phù hợp.
              </div>
            )}
          </div>
        </section>
      )}

      {data && tab === "system" && (
        <div style={{ display: "grid", gap: 16 }}>
          <section style={cardStyle}>
            <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem" }}>Console Minecraft PikaMC</h2>
            <form onSubmit={handleSendCommand} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="nexo reload items | say ..."
                value={consoleCmd}
                onChange={(e) => setConsoleCmd(e.target.value)}
                required
                style={{ ...inputStyle, flex: 1, minWidth: 220 }}
              />
              <button type="submit" className="cf-btn-primary" style={{ padding: "8px 16px" }}>
                Gửi lệnh
              </button>
            </form>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              {["nexo reload items", "list", "say JellyVale Admin đang online!"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="jv-chip"
                  onClick={() => setConsoleCmd(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </section>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 16,
            }}
          >
            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                Người chơi ({data.players.length})
              </h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                {data.players.map((pl) => (
                  <div
                    key={pl.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.84rem",
                    }}
                  >
                    <span>
                      <strong>{pl.username}</strong> ({pl.role.toUpperCase()})
                    </span>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{formatCoin(pl.balance)}</span>
                  </div>
                ))}
              </div>
            </section>

            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                OP & Staff ({data.directory.opped.length} OP · {data.directory.lpStaff.length} LP)
              </h3>
              <div style={{ fontSize: "0.8rem", color: "hsl(var(--text-muted))", marginBottom: 8 }}>
                OP: {data.directory.opped.map((o) => o.name).join(", ") || "Không có"}
              </div>
              <div style={{ display: "grid", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                {data.directory.lpStaff.map((s) => (
                  <div
                    key={s.username}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.82rem",
                    }}
                  >
                    <strong>{s.username}</strong>
                    <code>{s.groups.join(", ")}</code>
                  </div>
                ))}
              </div>
            </section>

            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.96rem" }}>
                Nhật ký thao tác ({data.auditLogs.length})
              </h3>
              <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                {data.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "hsl(var(--surface-overlay))",
                      fontSize: "0.78rem",
                    }}
                  >
                    <div>
                      <strong>{log.admin_username}</strong> · <code>{log.action}</code>
                    </div>
                    <div style={{ color: "hsl(var(--text-muted))" }}>
                      {log.target} {log.detail ? `— ${log.detail}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
