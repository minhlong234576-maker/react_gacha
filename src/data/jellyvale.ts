export type Rarity =
  | "consumer"
  | "industrial"
  | "milspec"
  | "restricted"
  | "classified"
  | "covert";

export interface DropItem {
  id: number;
  player: string;
  is_bot: number;
  item_id: string;
  name: string;
  rarity: Rarity;
  value: number;
  image: string;
  color: string;
  case_id: string;
  created_at: number;
  value_fmt: string;
}

export interface CaseItemPoolEntry {
  item_id: string;
  name: string;
  rarity: Rarity;
  color: string;
  value: number;
  chance: number; // percentage 0..100
}

export type ChestVariant = "nature" | "royal" | "ocean" | "candy";

export interface JellyCase {
  id: string;
  name: string;
  itemCount: number;
  price: number;
  priceFmt: string;
  accent: string;
  chestVariant: ChestVariant;
  image: string;
  themeTag: string;
  description: string;
  pool: CaseItemPoolEntry[];
}

export const RARITY_COLORS: Record<Rarity, string> = {
  consumer: "#b0c3d9",
  industrial: "#5e98d9",
  milspec: "#4b69ff",
  restricted: "#8847ff",
  classified: "#d32ce6",
  covert: "#eb4b4b",
};

export const RARITY_LABELS: Record<Rarity, string> = {
  consumer: "Phổ thông",
  industrial: "Công nghiệp",
  milspec: "Quân dụng",
  restricted: "Hiếm",
  classified: "Cực hiếm",
  covert: "Thần thoại",
};

export const RARITY_ICONS: Record<Rarity, string> = {
  consumer: "/static/items/rarity-consumer.png",
  industrial: "/static/items/rarity-industrial.png",
  milspec: "/static/items/rarity-milspec.png",
  restricted: "/static/items/rarity-restricted.png",
  classified: "/static/items/rarity-classified.png",
  covert: "/static/items/rarity-covert.png",
};

export function getRarityIcon(rarity: Rarity, existingImage?: string): string {
  if (existingImage && !existingImage.includes("_placeholder")) {
    return existingImage;
  }
  return RARITY_ICONS[rarity] || RARITY_ICONS.consumer;
}

export function formatCoin(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export const CASES: JellyCase[] = [
  {
    id: "jelly-starter",
    name: "Rương Jelly Starter",
    itemCount: 7,
    price: 3500,
    priceFmt: "3.500",
    accent: "#88b85c",
    chestVariant: "nature",
    image: "/static/cases/chest-nature.png",
    themeTag: "Khởi đầu",
    description: "Rương nhập môn giá mềm với Táo Vàng, Ngọc Mổ và Vương Miện Starter.",
    pool: [
      { item_id: "starter_dust_1", name: "Bụi Vàng", rarity: "consumer", color: "#b0c3d9", value: 1500, chance: 36 },
      { item_id: "starter_dust_2", name: "Bụi Bạc", rarity: "consumer", color: "#b0c3d9", value: 2400, chance: 28 },
      { item_id: "starter_gem", name: "Ngọc Mổ", rarity: "consumer", color: "#b0c3d9", value: 3100, chance: 16 },
      { item_id: "starter_apple_1", name: "Táo Vàng", rarity: "industrial", color: "#5e98d9", value: 4200, chance: 11 },
      { item_id: "starter_apple_2", name: "Táo Đỏ", rarity: "milspec", color: "#4b69ff", value: 6500, chance: 7 },
      { item_id: "starter_stone", name: "Đá Quý Jelly", rarity: "restricted", color: "#8847ff", value: 20000, chance: 1.5 },
      { item_id: "starter_crown", name: "Vương Miện Starter", rarity: "classified", color: "#d32ce6", value: 45000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-farm",
    name: "Rương Nông Trại",
    itemCount: 5,
    price: 8000,
    priceFmt: "8.000",
    accent: "#34d399",
    chestVariant: "nature",
    image: "/static/cases/chest-nature.png",
    themeTag: "Nông trại",
    description: "Nông sản quý hiếm và công cụ thu hoạch tự động.",
    pool: [
      { item_id: "farm_01", name: "Hạt Giống Cổ", rarity: "consumer", color: "#b0c3d9", value: 3600, chance: 46 },
      { item_id: "farm_05", name: "Cuốc Ngọc Lục Bảo", rarity: "industrial", color: "#5e98d9", value: 6800, chance: 34 },
      { item_id: "farm_11", name: "Đồ Nông Trại 11", rarity: "milspec", color: "#4b69ff", value: 11400, chance: 18 },
      { item_id: "farm_15", name: "Bình Tưới Phép", rarity: "restricted", color: "#8847ff", value: 42000, chance: 1.5 },
      { item_id: "farm_19", name: "Máy Gặt Netherite", rarity: "classified", color: "#d32ce6", value: 110000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-magic",
    name: "Rương Ma Pháp",
    itemCount: 5,
    price: 15000,
    priceFmt: "15.000",
    accent: "#f472b6",
    chestVariant: "candy",
    image: "/static/cases/chest-candy.png",
    themeTag: "Phép thuật",
    description: "Cuộn phép, trượng pha lê và sách cường hóa cổ đại.",
    pool: [
      { item_id: "magic_01", name: "Đồ Ma Pháp 1", rarity: "consumer", color: "#b0c3d9", value: 6800, chance: 46 },
      { item_id: "magic_02", name: "Đồ Ma Pháp 2", rarity: "industrial", color: "#5e98d9", value: 12600, chance: 34 },
      { item_id: "magic_06", name: "Trượng Pha Lê", rarity: "milspec", color: "#4b69ff", value: 21600, chance: 18 },
      { item_id: "magic_09", name: "Sách Cường Hóa X", rarity: "restricted", color: "#8847ff", value: 80000, chance: 1.5 },
      { item_id: "magic_12", name: "Nhẫn Ma Pháp Tối Thượng", rarity: "classified", color: "#d32ce6", value: 200000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-elite",
    name: "Rương Elite",
    itemCount: 5,
    price: 22000,
    priceFmt: "22.000",
    accent: "#4aa3e8",
    chestVariant: "ocean",
    image: "/static/cases/chest-ocean.png",
    themeTag: "Tinh anh",
    description: "Chứa Totem Bất Tử và Cuộn Phép Xanh được săn đón.",
    pool: [
      { item_id: "elite_01", name: "Mảnh Giáp Tinh Anh", rarity: "consumer", color: "#b0c3d9", value: 11500, chance: 56 },
      { item_id: "elite_scroll_2", name: "Cuộn Phép Xanh", rarity: "milspec", color: "#4b69ff", value: 23500, chance: 42 },
      { item_id: "elite_totem", name: "Totem Bất Tử", rarity: "restricted", color: "#8847ff", value: 105000, chance: 1.2 },
      { item_id: "elite_blade", name: "Kiếm Elite Ánh Lam", rarity: "classified", color: "#d32ce6", value: 205000, chance: 0.6 },
      { item_id: "elite_core", name: "Lõi Rồng Elite", rarity: "covert", color: "#eb4b4b", value: 500000, chance: 0.2 },
    ],
  },
  {
    id: "jelly-arsenal",
    name: "Rương Kho Vũ Khí",
    itemCount: 5,
    price: 45000,
    priceFmt: "45.000",
    accent: "#f59e0b",
    chestVariant: "royal",
    image: "/static/cases/chest-royal.png",
    themeTag: "Vũ khí",
    description: "Bộ vũ khí Nexo tùy biến với sát thương và hiệu ứng riêng.",
    pool: [
      { item_id: "arsenal_01", name: "Đồ Kho Vũ Khí 1", rarity: "consumer", color: "#b0c3d9", value: 20000, chance: 46 },
      { item_id: "arsenal_04", name: "Đồ Kho Vũ Khí 4", rarity: "industrial", color: "#5e98d9", value: 38000, chance: 34 },
      { item_id: "arsenal_07", name: "Đồ Kho Vũ Khí 7", rarity: "milspec", color: "#4b69ff", value: 66000, chance: 18 },
      { item_id: "arsenal_18", name: "Đại Đao Hỏa Long", rarity: "restricted", color: "#8847ff", value: 220000, chance: 1.5 },
      { item_id: "arsenal_28", name: "Cung Thần Sấm Sét", rarity: "covert", color: "#eb4b4b", value: 640000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-vault",
    name: "Rương Vault",
    itemCount: 4,
    price: 70000,
    priceFmt: "70.000",
    accent: "#38bdf8",
    chestVariant: "ocean",
    image: "/static/cases/chest-ocean.png",
    themeTag: "Kho báu",
    description: "Kho báu bí mật với Elytra Ánh Kim và Ngọc Vault Cổ Đại.",
    pool: [
      { item_id: "vault_01", name: "Chìa Khóa Vault", rarity: "industrial", color: "#5e98d9", value: 38000, chance: 58 },
      { item_id: "vault_05", name: "Áo Choàng Bóng Đêm", rarity: "milspec", color: "#4b69ff", value: 76400, chance: 40 },
      { item_id: "vault_elytra_2", name: "Elytra Ánh Kim", rarity: "classified", color: "#d32ce6", value: 360000, chance: 1.5 },
      { item_id: "vault_core", name: "Ngọc Vault Cổ Đại", rarity: "covert", color: "#eb4b4b", value: 1000000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-nether",
    name: "Rương Hỏa Ngục Nether",
    itemCount: 4,
    price: 100000,
    priceFmt: "100.000",
    accent: "#ef4444",
    chestVariant: "royal",
    image: "/static/cases/chest-royal.png",
    themeTag: "Nether",
    description: "Trang bị Netherite rèn trong dung nham sâu thẳm.",
    pool: [
      { item_id: "nether_01", name: "Đồ Hỏa Ngục 1", rarity: "consumer", color: "#b0c3d9", value: 54000, chance: 58 },
      { item_id: "nether_07", name: "Giáp Hỏa Ngục", rarity: "milspec", color: "#4b69ff", value: 109200, chance: 40 },
      { item_id: "nether_14", name: "Rìu Địa Ngục", rarity: "restricted", color: "#8847ff", value: 520000, chance: 1.5 },
      { item_id: "nether_22", name: "Vương Miện Wither", rarity: "covert", color: "#eb4b4b", value: 1440000, chance: 0.5 },
    ],
  },
  {
    id: "jelly-celestial",
    name: "Rương Thiên Giới",
    itemCount: 4,
    price: 200000,
    priceFmt: "200.000",
    accent: "#38bdf8",
    chestVariant: "ocean",
    image: "/static/cases/chest-ocean.png",
    themeTag: "Thiên giới",
    description: "Cánh Elytra Ánh Sáng và thánh vật từ tầng mây.",
    pool: [
      { item_id: "celestial_01", name: "Bụi Sao Thiên Giới", rarity: "industrial", color: "#5e98d9", value: 150000, chance: 98 },
      { item_id: "celestial_06", name: "Kiếm Ánh Sáng", rarity: "restricted", color: "#8847ff", value: 950000, chance: 1.2 },
      { item_id: "celestial_elytra_2", name: "Cánh Elytra Ánh Sáng", rarity: "classified", color: "#d32ce6", value: 1800000, chance: 0.6 },
      { item_id: "celestial_13", name: "Hào Quang Thiên Thần", rarity: "covert", color: "#eb4b4b", value: 5400000, chance: 0.2 },
    ],
  },
  {
    id: "jelly-phantom",
    name: "Rương Dao Phantom",
    itemCount: 4,
    price: 300000,
    priceFmt: "300.000",
    accent: "#f472b6",
    chestVariant: "candy",
    image: "/static/cases/chest-candy.png",
    themeTag: "Phantom",
    description: "Bộ dao và vũ khí Phantom hiếm bậc nhất server.",
    pool: [
      { item_id: "phantom_03", name: "Đồ Tuyệt Phẩm 3", rarity: "milspec", color: "#4b69ff", value: 225000, chance: 98 },
      { item_id: "phantom_09", name: "Dao Găm Bóng Ma", rarity: "restricted", color: "#8847ff", value: 1400000, chance: 1.2 },
      { item_id: "phantom_15", name: "Katana Phantom", rarity: "classified", color: "#d32ce6", value: 2700000, chance: 0.6 },
      { item_id: "phantom_20", name: "Lưỡi Hái Hư Không", rarity: "covert", color: "#eb4b4b", value: 8250000, chance: 0.2 },
    ],
  },
  {
    id: "jelly-jackpot",
    name: "Rương Hoàng Gia VIP",
    itemCount: 4,
    price: 500000,
    priceFmt: "500.000",
    accent: "#fbbf24",
    chestVariant: "royal",
    image: "/static/cases/chest-royal.png",
    themeTag: "Hoàng gia",
    description: "Tuyệt phẩm Hoàng Gia với giá trị lên tới hơn 13 triệu Coin.",
    pool: [
      { item_id: "royal_04", name: "Đồ Hoàng Gia 4", rarity: "milspec", color: "#4b69ff", value: 375000, chance: 98 },
      { item_id: "royal_12", name: "Quyền Trượng Vàng", rarity: "restricted", color: "#8847ff", value: 2350000, chance: 1.2 },
      { item_id: "royal_24", name: "Bộ Giáp Hoàng Đế", rarity: "classified", color: "#d32ce6", value: 4550000, chance: 0.6 },
      { item_id: "royal_36", name: "Ngai Vàng JellyVale", rarity: "covert", color: "#eb4b4b", value: 13500000, chance: 0.2 },
    ],
  },
];

export const INITIAL_BEST_DROP: DropItem = {
  id: 46178,
  player: "BeeKeeper",
  is_bot: 1,
  item_id: "royal_04",
  name: "Đồ Hoàng Gia 4",
  rarity: "milspec",
  value: 295100,
  image: "/static/items/rarity-milspec.png",
  color: "#4b69ff",
  case_id: "jelly-jackpot",
  created_at: 1796221855,
  value_fmt: "295.100",
};

export const INITIAL_DROPS: DropItem[] = [
  { id: 46180, player: "NightOwl", is_bot: 1, item_id: "vault_elytra_2", name: "Elytra Ánh Kim", rarity: "classified", value: 72000, image: "/static/items/rarity-classified.png", color: "#d32ce6", case_id: "jelly-vault", created_at: 1796221863, value_fmt: "72.000" },
  { id: 46179, player: "SlimeAI", is_bot: 1, item_id: "nether_01", name: "Đồ Hỏa Ngục 1", rarity: "consumer", value: 71600, image: "/static/items/rarity-consumer.png", color: "#b0c3d9", case_id: "jelly-nether", created_at: 1796221858, value_fmt: "71.600" },
  INITIAL_BEST_DROP,
  { id: 46177, player: "JellyBot", is_bot: 1, item_id: "elite_totem", name: "Totem Bất Tử", rarity: "restricted", value: 26000, image: "/static/items/rarity-restricted.png", color: "#8847ff", case_id: "jelly-elite", created_at: 1796221847, value_fmt: "26.000" },
  { id: 46176, player: "JellyBot", is_bot: 1, item_id: "starter_gem", name: "Ngọc Mổ", rarity: "consumer", value: 680, image: "/static/items/rarity-consumer.png", color: "#b0c3d9", case_id: "jelly-starter", created_at: 1796221847, value_fmt: "680" },
  { id: 46175, player: "JellyBot", is_bot: 1, item_id: "starter_apple_1", name: "Táo Vàng", rarity: "industrial", value: 850, image: "/static/items/rarity-industrial.png", color: "#5e98d9", case_id: "jelly-starter", created_at: 1796221847, value_fmt: "850" },
  { id: 46174, player: "GolemAI", is_bot: 1, item_id: "elite_scroll_2", name: "Cuộn Phép Xanh", rarity: "milspec", value: 8200, image: "/static/items/rarity-milspec.png", color: "#4b69ff", case_id: "jelly-elite", created_at: 1796221847, value_fmt: "8.200" },
  { id: 46173, player: "GolemAI", is_bot: 1, item_id: "starter_dust_2", name: "Bụi Bạc", rarity: "consumer", value: 520, image: "/static/items/rarity-consumer.png", color: "#b0c3d9", case_id: "jelly-starter", created_at: 1796221847, value_fmt: "520" },
  { id: 46172, player: "GolemAI", is_bot: 1, item_id: "starter_apple_2", name: "Táo Đỏ", rarity: "milspec", value: 920, image: "/static/items/rarity-milspec.png", color: "#4b69ff", case_id: "jelly-starter", created_at: 1796221847, value_fmt: "920" },
  { id: 46171, player: "ValeBot", is_bot: 1, item_id: "starter_apple_1", name: "Táo Vàng", rarity: "industrial", value: 850, image: "/static/items/rarity-industrial.png", color: "#5e98d9", case_id: "jelly-starter", created_at: 1796221838, value_fmt: "850" },
  { id: 46162, player: "HoneyBot", is_bot: 1, item_id: "nether_01", name: "Đồ Hỏa Ngục 1", rarity: "consumer", value: 71600, image: "/static/items/rarity-consumer.png", color: "#b0c3d9", case_id: "jelly-nether", created_at: 1796221834, value_fmt: "71.600" },
  { id: 46161, player: "JellyBot", is_bot: 1, item_id: "celestial_elytra_2", name: "Cánh Elytra Ánh Sáng", rarity: "classified", value: 190000, image: "/static/items/rarity-classified.png", color: "#d32ce6", case_id: "jelly-celestial", created_at: 1796221832, value_fmt: "190.000" },
  { id: 46155, player: "SlimeAI", is_bot: 1, item_id: "arsenal_07", name: "Đồ Kho Vũ Khí 7", rarity: "industrial", value: 65900, image: "/static/items/rarity-industrial.png", color: "#5e98d9", case_id: "jelly-arsenal", created_at: 1796221828, value_fmt: "65.900" },
  { id: 46154, player: "HoneyBot", is_bot: 1, item_id: "farm_11", name: "Đồ Nông Trại 11", rarity: "milspec", value: 32000, image: "/static/items/rarity-milspec.png", color: "#4b69ff", case_id: "jelly-farm", created_at: 1796221824, value_fmt: "32.000" },
  { id: 46151, player: "SlimeAI", is_bot: 1, item_id: "elite_core", name: "Lõi Rồng Elite", rarity: "covert", value: 196400, image: "/static/items/rarity-covert.png", color: "#eb4b4b", case_id: "jelly-elite", created_at: 1796221809, value_fmt: "196.400" },
];

export const CHATBOT_SUGGESTIONS = [
  "Lệnh xem số dư là gì?",
  "Lệnh về nhà",
  "Lệnh mời người chơi khác qua tpa",
  "Cách đổi skin",
  "Lệnh xem ai đang online",
  "Lệnh claim vùng đất",
];

export const INTRO_TIPS = [
  "Mỗi rương có tỉ lệ rơi chính xác hiển thị trong trang chi tiết — RTP tổng thể 90%.",
  "Đồ trúng thưởng vào thẳng túi đồ. Bán lấy Coin hoặc rút thẳng vào Minecraft bằng `nexo give`.",
  "Case battle: người có tổng giá trị đồ cao nhất mang hết đồ về. Tối đa 30 vòng/trận.",
  "Nâng cấp 2 món thành 1 món đắt hơn — tỉ lệ = 90% × tổng giá cược / giá đích.",
  "Bonus ngày: quay miễn phí 1 lần mỗi 24 giờ, Coin cộng thẳng vào ví web.",
  "Coinflip Roulette: hash commit được công bố trước mỗi vòng để kiểm chứng.",
  "Giữ `Shift` khi click vào rương để mở nhanh không cần xác nhận.",
];

