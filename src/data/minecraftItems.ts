import { Rarity } from "./jellyvale";

export type MinecraftCategory =
  | "Khoáng sản & Đá quý"
  | "Vũ khí & Giáp"
  | "Công cụ"
  | "Đồ hiếm & Boss"
  | "Thực phẩm & Thuốc"
  | "Block & Redstone";

export interface VanillaMinecraftItem {
  id: string; // canonical `minecraft:<slug>`
  name: string;
  category: MinecraftCategory;
  suggestedRarity: Rarity;
  suggestedValue: number;
}

export const MINECRAFT_CATEGORIES: ("Tất cả" | MinecraftCategory)[] = [
  "Tất cả",
  "Khoáng sản & Đá quý",
  "Vũ khí & Giáp",
  "Công cụ",
  "Đồ hiếm & Boss",
  "Thực phẩm & Thuốc",
  "Block & Redstone",
];

function mc(
  slug: string,
  name: string,
  category: MinecraftCategory,
  suggestedRarity: Rarity,
  suggestedValue: number,
): VanillaMinecraftItem {
  return {
    id: `minecraft:${slug}`,
    name,
    category,
    suggestedRarity,
    suggestedValue,
  };
}

export const MINECRAFT_VANILLA_ITEMS: VanillaMinecraftItem[] = [
  // Khoáng sản & Đá quý
  mc("coal", "Than Đá (Coal)", "Khoáng sản & Đá quý", "consumer", 800),
  mc("copper_ingot", "Phôi Đồng (Copper Ingot)", "Khoáng sản & Đá quý", "consumer", 1200),
  mc("iron_ingot", "Phôi Sắt (Iron Ingot)", "Khoáng sản & Đá quý", "consumer", 2000),
  mc("lapis_lazuli", "Ngọc Lưu Ly (Lapis Lazuli)", "Khoáng sản & Đá quý", "consumer", 2200),
  mc("quartz", "Thạch Anh Nether (Quartz)", "Khoáng sản & Đá quý", "consumer", 2400),
  mc("redstone", "Đá Đỏ (Redstone)", "Khoáng sản & Đá quý", "consumer", 2200),
  mc("amethyst_shard", "Mảnh Thạch Anh Tím (Amethyst)", "Khoáng sản & Đá quý", "industrial", 3500),
  mc("gold_ingot", "Phôi Vàng (Gold Ingot)", "Khoáng sản & Đá quý", "industrial", 4500),
  mc("emerald", "Ngọc Lục Bảo (Emerald)", "Khoáng sản & Đá quý", "milspec", 8500),
  mc("diamond", "Kim Cương (Diamond)", "Khoáng sản & Đá quý", "milspec", 14000),
  mc("iron_block", "Khối Sắt (Iron Block)", "Khoáng sản & Đá quý", "industrial", 16000),
  mc("gold_block", "Khối Vàng (Gold Block)", "Khoáng sản & Đá quý", "milspec", 36000),
  mc("ancient_debris", "Mảnh Cổ Đại (Ancient Debris)", "Khoáng sản & Đá quý", "restricted", 42000),
  mc("netherite_scrap", "Vụn Netherite", "Khoáng sản & Đá quý", "restricted", 45000),
  mc("emerald_block", "Khối Ngọc Lục Bảo", "Khoáng sản & Đá quý", "restricted", 75000),
  mc("diamond_block", "Khối Kim Cương (Diamond Block)", "Khoáng sản & Đá quý", "classified", 120000),
  mc("netherite_ingot", "Phôi Netherite", "Khoáng sản & Đá quý", "classified", 180000),
  mc("netherite_block", "Khối Netherite", "Khoáng sản & Đá quý", "covert", 950000),

  // Vũ khí & Giáp
  mc("shield", "Khiên (Shield)", "Vũ khí & Giáp", "consumer", 3500),
  mc("bow", "Cung (Bow)", "Vũ khí & Giáp", "industrial", 5500),
  mc("crossbow", "Nỏ (Crossbow)", "Vũ khí & Giáp", "industrial", 7500),
  mc("diamond_sword", "Kiếm Kim Cương", "Vũ khí & Giáp", "milspec", 28000),
  mc("diamond_helmet", "Mũ Kim Cương", "Vũ khí & Giáp", "milspec", 45000),
  mc("diamond_chestplate", "Áo Giáp Kim Cương", "Vũ khí & Giáp", "restricted", 68000),
  mc("diamond_leggings", "Quần Kim Cương", "Vũ khí & Giáp", "restricted", 58000),
  mc("diamond_boots", "Giày Kim Cương", "Vũ khí & Giáp", "milspec", 40000),
  mc("trident", "Đinh Ba (Trident)", "Vũ khí & Giáp", "restricted", 95000),
  mc("netherite_sword", "Kiếm Netherite", "Vũ khí & Giáp", "classified", 210000),
  mc("netherite_helmet", "Mũ Netherite", "Vũ khí & Giáp", "classified", 220000),
  mc("netherite_chestplate", "Áo Giáp Netherite", "Vũ khí & Giáp", "classified", 280000),
  mc("netherite_leggings", "Quần Netherite", "Vũ khí & Giáp", "classified", 250000),
  mc("netherite_boots", "Giày Netherite", "Vũ khí & Giáp", "classified", 215000),
  mc("heavy_core", "Lõi Nặng (Heavy Core)", "Vũ khí & Giáp", "covert", 520000),
  mc("mace", "Chùy (Mace)", "Vũ khí & Giáp", "covert", 680000),

  // Công cụ
  mc("flint_and_steel", "Bật Lửa Sắt Đá", "Công cụ", "consumer", 1800),
  mc("shears", "Kéo Cắt Lông", "Công cụ", "consumer", 1800),
  mc("fishing_rod", "Cần Câu Cá", "Công cụ", "industrial", 3200),
  mc("spyglass", "Ống Nhòm (Spyglass)", "Công cụ", "industrial", 5000),
  mc("brush", "Chổi Khảo Cổ (Brush)", "Công cụ", "industrial", 4500),
  mc("diamond_pickaxe", "Cúp Kim Cương", "Công cụ", "milspec", 38000),
  mc("diamond_axe", "Rìu Kim Cương", "Công cụ", "milspec", 36000),
  mc("diamond_shovel", "Xẻng Kim Cương", "Công cụ", "industrial", 20000),
  mc("netherite_pickaxe", "Cúp Netherite", "Công cụ", "classified", 230000),
  mc("netherite_axe", "Rìu Netherite", "Công cụ", "classified", 220000),
  mc("netherite_shovel", "Xẻng Netherite", "Công cụ", "restricted", 190000),
  mc("netherite_hoe", "Cuốc Netherite", "Công cụ", "restricted", 185000),

  // Đồ hiếm & Boss
  mc("ender_pearl", "Ngọc Ender (Ender Pearl)", "Đồ hiếm & Boss", "consumer", 2500),
  mc("name_tag", "Thẻ Tên (Name Tag)", "Đồ hiếm & Boss", "industrial", 6500),
  mc("saddle", "Yên Cưỡi (Saddle)", "Đồ hiếm & Boss", "industrial", 7500),
  mc("ender_eye", "Mắt Ender (Eye of Ender)", "Đồ hiếm & Boss", "milspec", 12000),
  mc("breeze_rod", "Que Gió (Breeze Rod)", "Đồ hiếm & Boss", "milspec", 16000),
  mc("nautilus_shell", "Vỏ Ốc Nautilus", "Đồ hiếm & Boss", "milspec", 15000),
  mc("shulker_shell", "Vỏ Shulker", "Đồ hiếm & Boss", "restricted", 45000),
  mc("shulker_box", "Hộp Shulker (Shulker Box)", "Đồ hiếm & Boss", "restricted", 95000),
  mc("trial_key", "Chìa Khóa Thử Thách", "Đồ hiếm & Boss", "restricted", 32000),
  mc("ominous_trial_key", "Chìa Khóa Thử Thách Hiểm Ác", "Đồ hiếm & Boss", "classified", 95000),
  mc("totem_of_undying", "Totem Bất Tử (Totem of Undying)", "Đồ hiếm & Boss", "restricted", 85000),
  mc("heart_of_the_sea", "Trái Tim Biển Cả", "Đồ hiếm & Boss", "restricted", 80000),
  mc("conduit", "Ống Dẫn Biển (Conduit)", "Đồ hiếm & Boss", "classified", 160000),
  mc("netherite_upgrade_smithing_template", "Khuôn Nâng Cấp Netherite", "Đồ hiếm & Boss", "classified", 145000),
  mc("nether_star", "Sao Địa Ngục (Nether Star)", "Đồ hiếm & Boss", "classified", 320000),
  mc("beacon", "Đèn Hiệu (Beacon)", "Đồ hiếm & Boss", "covert", 420000),
  mc("elytra", "Cánh Cứng Elytra", "Đồ hiếm & Boss", "covert", 480000),
  mc("dragon_head", "Đầu Rồng Ender", "Đồ hiếm & Boss", "covert", 550000),
  mc("dragon_egg", "Trứng Rồng Ender", "Đồ hiếm & Boss", "covert", 980000),

  // Thực phẩm & Thuốc
  mc("cooked_beef", "Bít Tết Bò Chín", "Thực phẩm & Thuốc", "consumer", 900),
  mc("golden_carrot", "Cà Rốt Vàng", "Thực phẩm & Thuốc", "industrial", 3200),
  mc("experience_bottle", "Bình Kinh Nghiệm", "Thực phẩm & Thuốc", "industrial", 4200),
  mc("golden_apple", "Táo Vàng (Golden Apple)", "Thực phẩm & Thuốc", "milspec", 15000),
  mc("chorus_fruit", "Quả Chorus", "Thực phẩm & Thuốc", "industrial", 3800),
  mc("enchanted_golden_apple", "Táo Vàng Phù Phép (Notch Apple)", "Thực phẩm & Thuốc", "covert", 350000),

  // Block & Redstone
  mc("oak_log", "Gỗ Sồi (Oak Log)", "Block & Redstone", "consumer", 1000),
  mc("cherry_log", "Gỗ Anh Đào (Cherry Log)", "Block & Redstone", "consumer", 1400),
  mc("glowstone", "Đá Phát Sáng (Glowstone)", "Block & Redstone", "industrial", 3500),
  mc("sea_lantern", "Đèn Biển (Sea Lantern)", "Block & Redstone", "industrial", 4800),
  mc("tnt", "Thuốc Nổ TNT", "Block & Redstone", "industrial", 4500),
  mc("piston", "Piston", "Block & Redstone", "industrial", 4000),
  mc("sticky_piston", "Piston Dính", "Block & Redstone", "milspec", 6500),
  mc("observer", "Máy Quan Sát (Observer)", "Block & Redstone", "milspec", 6000),
  mc("hopper", "Phễu (Hopper)", "Block & Redstone", "milspec", 8500),
  mc("obsidian", "Hắc Diện Thạch (Obsidian)", "Block & Redstone", "milspec", 11000),
  mc("crying_obsidian", "Hắc Diện Thạch Khóc", "Block & Redstone", "restricted", 18000),
  mc("anvil", "Đe Rèn (Anvil)", "Block & Redstone", "restricted", 28000),
  mc("enchanting_table", "Bàn Cường Hóa", "Block & Redstone", "restricted", 38000),
  mc("ender_chest", "Rương Ender", "Block & Redstone", "restricted", 42000),
  mc("respawn_anchor", "Mỏ Neo Hồi Sinh", "Block & Redstone", "restricted", 48000),
  mc("end_crystal", "Pha Lê End (End Crystal)", "Block & Redstone", "classified", 65000),
];

