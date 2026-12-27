"use strict";

/*
 * ねみい工場（単体版）
 * サーバー不要。セーブはブラウザの localStorage に保存されます。
 * Muse内のアプリ版とはセーブデータを共有しません。
 */

const NemiiFactory = (() => {
  const COLS = 10;
  const ROWS = 8;
  const WIDTH = COLS;
  const HEIGHT = ROWS;
  const OLD_COLS = 8;
  const OLD_ROWS = 6;
  // 鉱脈は全部で15か所。採掘機は鉱脈の上にだけ置ける（旧セーブの既存採掘機はそのまま動く）。
  const VEINS = [
    { x: 0, y: 2 }, { x: 3, y: 0 }, { x: 6, y: 1 },
    { x: 2, y: 4 }, { x: 5, y: 5 }, { x: 7, y: 7 },
    { x: 0, y: 7 }, { x: 9, y: 3 }, { x: 9, y: 6 },
    { x: 9, y: 0 }, { x: 1, y: 2 }, { x: 5, y: 2 },
    { x: 2, y: 6 }, { x: 6, y: 6 }, { x: 9, y: 5 },
  ];
  const SAVE_KEY = "nemii-factory-save-v1";
  const MAX_OFFLINE_SECONDS = 8 * 60 * 60;
  const DIRS = [
    { x: 1, y: 0, arrow: "→", name: "右" },
    { x: 0, y: 1, arrow: "↓", name: "下" },
    { x: -1, y: 0, arrow: "←", name: "左" },
    { x: 0, y: -1, arrow: "↑", name: "上" },
  ];

  const BUILDINGS = {
    miner: { name: "採掘機", icon: "⛏️", baseCost: 15, description: "星くずを掘る" },
    belt: { name: "ベルト", icon: "➡️", baseCost: 5, description: "素材を運ぶ" },
    furnace: { name: "炉", icon: "🔥", baseCost: 40, description: "星くず→星インゴット" },
    assembler: { name: "組み立て機", icon: "⚙️", baseCost: 120, description: "星インゴット→月の歯車" },
    dreamweaver: { name: "夢織り機", icon: "🧵", baseCost: 600, description: "月の歯車×2→夢の回路" },
    coreforge: { name: "星核炉", icon: "🌟", baseCost: 5000, costGrowth: 1.12, description: "夢の回路×2→星核" },
    shipper: { name: "出荷ポスト", icon: "📦", baseCost: 25, description: "素材を出荷してねみい度に" },
  };

  const ITEMS = {
    dust: { name: "星くず", icon: "✦", value: 1 },
    ingot: { name: "星インゴット", icon: "▬", value: 4 },
    gear: { name: "月の歯車", icon: "⚙", value: 20 },
    circuit: { name: "夢の回路", icon: "💠", value: 180 },
    core: { name: "星核", icon: "☀️", value: 1500 },
  };

  const UPGRADES = {
    click: { name: "星集め強化", icon: "⭐", baseCost: 20, max: 30, description: "クリックで得るねみい度 +1" },
    miner: { name: "採掘速度", icon: "⛏️", baseCost: 35, max: 30, description: "採掘機の速度 +25%" },
    belt: { name: "ベルト速度", icon: "💨", baseCost: 30, max: 30, description: "ベルトと出荷の速度 +25%" },
    process: { name: "加工速度", icon: "🔥", baseCost: 60, max: 30, description: "炉・組み立て機・夢織り機・星核炉の速度 +25%" },
    value: { name: "出荷ボーナス", icon: "🌙", baseCost: 80, max: 30, description: "出荷で得るねみい度 +25%" },
  };

  const GOALS = [
    { id: "click10", name: "星を10回集める", reward: 15, check: (s) => s.stats.clicks >= 10 },
    { id: "place1", name: "設備を1つ置く", reward: 25, check: (s) => s.stats.placed >= 1 },
    { id: "upgrade1", name: "アップグレードを1つ買う", reward: 40, check: (s) => totalUpgradeLevels(s) >= 1 },
    { id: "gear10", name: "月の歯車を10個出荷する", reward: 100, check: (s) => s.stats.shipped.gear >= 10 },
    { id: "earn1000", name: "この周回でねみい度を1,000稼ぐ", reward: 200, check: (s) => s.stats.earnedRun >= 1000 },
    { id: "prestige1", name: "転生する", reward: 100, check: (s) => (s.stats.totalPrestiges ?? s.stats.prestiges ?? 0) >= 1 },
    { id: "coreforge1", name: "星核炉を設置する", reward: 2000, check: (s) => buildingCount(s, "coreforge") >= 1 },
    { id: "coreShip1", name: "星核を出荷する", reward: 5000, check: (s) => s.stats.shipped.core >= 1 },
  ];

  const ACHIEVEMENTS = [
    { id: "gear1", name: "はじめての月の歯車", description: "月の歯車を累計1個出荷", target: 1, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "gear25", name: "歯車ライン始動", description: "月の歯車を累計25個出荷", target: 25, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "gear100", name: "月明かり量産", description: "月の歯車を累計100個出荷", target: 100, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "gear500", name: "歯車の大工場", description: "月の歯車を累計500個出荷", target: 500, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "circuit1", name: "夢を織る", description: "夢の回路を累計1個出荷", target: 1, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "circuit10", name: "夢回路ライン", description: "夢の回路を累計10個出荷", target: 10, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "circuit50", name: "夢の大織物", description: "夢の回路を累計50個出荷", target: 50, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "ship100", name: "出荷ポスト大忙し", description: "素材を累計100個出荷", target: 100, metric: (s) => totalLifetimeShipped(s) },
    { id: "ship1000", name: "星空物流王", description: "素材を累計1,000個出荷", target: 1000, metric: (s) => totalLifetimeShipped(s) },
    { id: "earn1000", name: "ねみい度1,000", description: "累計ねみい度1,000を稼ぐ", target: 1000, metric: (s) => s.stats.earnedTotal },
    { id: "earn10000", name: "ねみい度10,000", description: "累計ねみい度10,000を稼ぐ", target: 10000, metric: (s) => s.stats.earnedTotal },
    { id: "earn100000", name: "ねみい度100,000", description: "累計ねみい度100,000を稼ぐ", target: 100000, metric: (s) => s.stats.earnedTotal },
    { id: "earn1000000", name: "ねみい度1,000,000", description: "累計ねみい度1,000,000を稼ぐ", target: 1000000, metric: (s) => s.stats.earnedTotal },
    { id: "prestige1", name: "はじめての転生", description: "1回転生する", target: 1, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige3", name: "夢のかけら集め", description: "3回転生する", target: 3, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige5", name: "転生の常連", description: "5回転生する", target: 5, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "buildings12", name: "工場拡張中", description: "設備を同時に12台置く", target: 12, metric: (s) => totalBuildings(s) },
    { id: "buildings20", name: "ぎっしり工場", description: "設備を同時に20台置く", target: 20, metric: (s) => totalBuildings(s) },
    { id: "upgrades10", name: "強化はじめ", description: "アップグレードを累計10回買う", target: 10, metric: (s) => s.stats.lifetime.upgradesBought },
    { id: "upgrades30", name: "強化マスター", description: "アップグレードを累計30回買う", target: 30, metric: (s) => s.stats.lifetime.upgradesBought },
    // ここから長期節目の追加20件（既存20件のID・条件は維持）
    { id: "circuit750", name: "夢回路の大河", description: "夢の回路を累計750個出荷", target: 750, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "circuit3000", name: "夢の銀河回路", description: "夢の回路を累計3,000個出荷", target: 3000, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "gear2500", name: "月面歯車都市", description: "月の歯車を累計2,500個出荷", target: 2500, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "ship10000", name: "星空物流大帝", description: "素材を累計10,000個出荷", target: 10000, metric: (s) => totalLifetimeShipped(s) },
    { id: "earn10000000", name: "ねみい度1,000万", description: "累計ねみい度10,000,000を稼ぐ", target: 10000000, metric: (s) => s.stats.earnedTotal },
    { id: "earn100000000", name: "ねみい度1億", description: "累計ねみい度100,000,000を稼ぐ", target: 100000000, metric: (s) => s.stats.earnedTotal },
    { id: "earn1000000000", name: "ねみい度10億", description: "累計ねみい度1,000,000,000を稼ぐ", target: 1000000000, metric: (s) => s.stats.earnedTotal },
    { id: "prestige10", name: "転生の達人", description: "10回転生する", target: 10, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige20", name: "夢渡りの長老", description: "20回転生する", target: 20, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "shards25", name: "夢のかけら25", description: "夢のかけらを25個持つ", target: 25, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards50", name: "夢のかけら50", description: "夢のかけらを50個持つ", target: 50, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards100", name: "夢のかけら100", description: "夢のかけらを100個持つ", target: 100, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards250", name: "夢のかけら250", description: "夢のかけらを250個持つ", target: 250, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards500", name: "夢のかけら500", description: "夢のかけらを500個持つ", target: 500, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "placed100", name: "建設ラッシュ", description: "設備を累計100台置く", target: 100, metric: (s) => s.stats.lifetime.placed },
    { id: "placed300", name: "工場建築家", description: "設備を累計300台置く", target: 300, metric: (s) => s.stats.lifetime.placed },
    { id: "clicks500", name: "星集め職人", description: "星を累計500回集める", target: 500, metric: (s) => s.stats.lifetime.clicks },
    { id: "clicks2000", name: "星集め名人", description: "星を累計2,000回集める", target: 2000, metric: (s) => s.stats.lifetime.clicks },
    { id: "upgrades75", name: "強化の探求者", description: "アップグレードを累計75回買う", target: 75, metric: (s) => s.stats.lifetime.upgradesBought },
    { id: "buildings32", name: "超ぎっしり工場", description: "設備を同時に32台置く", target: 32, metric: (s) => totalBuildings(s) },
    // ここから特殊実績20件（配置・接続・行動系）
    { id: "sp-buildings-32", name: "工場びっしり", description: "設備を同時に32台置く", target: 32, special: true, metric: (s) => totalBuildings(s) },
    { id: "sp-buildings-40", name: "隙間なし工場", description: "設備を同時に40台置く", target: 40, special: true, metric: (s) => totalBuildings(s) },
    { id: "sp-belts-15", name: "ベルトの川", description: "ベルトを同時に15台置く", target: 15, special: true, metric: (s) => buildingCount(s, "belt") },
    { id: "sp-belts-25", name: "ベルトの海", description: "ベルトを同時に25台置く", target: 25, special: true, metric: (s) => buildingCount(s, "belt") },
    { id: "sp-miners-6", name: "全鉱脈制覇", description: "採掘機を同時に6台置く", target: 6, special: true, metric: (s) => buildingCount(s, "miner") },
    { id: "sp-weavers-2", name: "夢の二重奏", description: "夢織り機を同時に2台置く", target: 2, special: true, metric: (s) => buildingCount(s, "dreamweaver") },
    { id: "sp-chests-3", name: "出荷三連星", description: "出荷ポストを同時に3台置く", target: 3, special: true, metric: (s) => buildingCount(s, "shipper") },
    { id: "sp-circuit-line", name: "夢の回路ライン完成", description: "採掘機→炉→組み立て機→夢織り機→出荷ポストを接続する", target: 1, special: true, metric: (s) => circuitLineCount(s) },
    { id: "sp-circuit-lines-2", name: "夢の二重ライン", description: "夢の回路ラインを2本完成させる", target: 2, special: true, metric: (s) => circuitLineCount(s) },
    { id: "sp-recovery", name: "詰まりからの復活", description: "出荷が止まった状態から出荷を再開する", target: 1, special: true, metric: (s) => s.stats.lifetime.recoveries },
    // アプリ版のモコ自動プレイ枠は、単体版では起動・オフライン進行に読み替え
    { id: "sp-sessions-10", name: "工場長、出勤", description: "ゲームを10回開く", target: 10, special: true, metric: (s) => s.stats.lifetime.sessions },
    { id: "sp-sessions-50", name: "常連工場長", description: "ゲームを50回開く", target: 50, special: true, metric: (s) => s.stats.lifetime.sessions },
    { id: "sp-offline-1", name: "留守番工場", description: "オフライン進行を1回受ける", target: 1, special: true, metric: (s) => s.stats.lifetime.offlineCount },
    { id: "sp-offline-10", name: "留守中も大忙し", description: "オフライン進行を10回受ける", target: 10, special: true, metric: (s) => s.stats.lifetime.offlineCount },
    { id: "sp-click-burst-15", name: "星集め連打", description: "10秒以内に星を15回集める", target: 15, special: true, metric: (s) => s.stats.lifetime.bestClickBurst },
    { id: "sp-click-burst-30", name: "星集め乱打", description: "10秒以内に星を30回集める", target: 30, special: true, metric: (s) => s.stats.lifetime.bestClickBurst },
    { id: "sp-prestige-gain-25", name: "夢の大収穫", description: "一度の転生で夢のかけらを25個得る", target: 25, special: true, metric: (s) => s.stats.lifetime.maxPrestigeGain },
    { id: "sp-prestige-gain-100", name: "夢の爆発", description: "一度の転生で夢のかけらを100個得る", target: 100, special: true, metric: (s) => s.stats.lifetime.maxPrestigeGain },
    { id: "sp-fast-prestige", name: "スピード転生", description: "周回開始から2時間以内に転生する", target: 1, special: true, metric: (s) => s.stats.lifetime.fastPrestiges },
    { id: "sp-night-owl", name: "夜更かし工場長", description: "深夜0〜5時にゲームを開く", target: 1, special: true, metric: (s) => s.stats.lifetime.nightOpens },
    // 工場拡張（10×8）で追加した2件
    { id: "sp-expansion", name: "拡張工事完了", description: "新エリア（右2列または下2行）に設備を置く", target: 1, special: true, metric: (s) => expansionBuildingCount(s) },
    { id: "sp-miners-9", name: "全鉱脈制覇・改", description: "採掘機を同時に9台置く", target: 9, special: true, metric: (s) => buildingCount(s, "miner") },
    // 鉱脈15か所への増設で追加
    { id: "sp-miners-15", name: "全鉱脈制覇・真", description: "採掘機を同時に15台置く", target: 15, special: true, metric: (s) => buildingCount(s, "miner") },
    // 星核チェーン追加に伴う20件（既存63件のID・条件は維持）
    { id: "core-1", name: "星核、点火", description: "星核を累計1個出荷", target: 1, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-25", name: "星核の量産", description: "星核を累計25個出荷", target: 25, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-150", name: "星核長者", description: "星核を累計150個出荷", target: 150, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-750", name: "星核の銀河", description: "星核を累計750個出荷", target: 750, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-3000", name: "星核の支配者", description: "星核を累計3,000個出荷", target: 3000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "earned-10t", name: "ねみい度10兆突破", description: "累計ねみい度10兆を稼ぐ", target: 1e13, metric: (s) => s.stats.earnedTotal },
    { id: "earned-100t", name: "ねみい度100兆突破", description: "累計ねみい度100兆を稼ぐ", target: 1e14, metric: (s) => s.stats.earnedTotal },
    { id: "earned-1kei", name: "ねみい度1京突破", description: "累計ねみい度1京を稼ぐ", target: 1e16, metric: (s) => s.stats.earnedTotal },
    { id: "prestige-30", name: "転生の達人", description: "30回転生する", target: 30, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige-50", name: "輪廻を超えた工場長", description: "50回転生する", target: 50, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "shards-10000", name: "夢のかけら1万個", description: "夢のかけらを10,000個持つ", target: 10000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards-100000", name: "夢のかけら10万個", description: "夢のかけらを100,000個持つ", target: 100000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards-500000", name: "夢のかけら50万個", description: "夢のかけらを500,000個持つ", target: 500000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "upgrades-100", name: "限界突破チューン", description: "アップグレードの合計レベルを100にする", target: 100, metric: (s) => totalUpgradeLevels(s) },
    { id: "clicks-2000", name: "星集めの神", description: "星を累計2,000回集める", target: 2000, metric: (s) => s.stats.lifetime.clicks },
    { id: "sp-core-line", name: "星核ライン完成", description: "採掘機→炉→組み立て機→夢織り機→星核炉→出荷ポストを接続する", target: 1, special: true, metric: (s) => coreLineCount(s) },
    { id: "sp-coreforges-2", name: "星核の二重奏", description: "星核炉を同時に2台置く", target: 2, special: true, metric: (s) => buildingCount(s, "coreforge") },
    // アプリ版のモコ自動プレイ枠は、単体版では起動・オフライン進行に読み替え
    { id: "sp-sessions-100", name: "常連工場長・真", description: "ゲームを100回開く", target: 100, special: true, metric: (s) => s.stats.lifetime.sessions },
    { id: "sp-offline-25", name: "留守中も大忙し・真", description: "オフライン進行を25回受ける", target: 25, special: true, metric: (s) => s.stats.lifetime.offlineCount },
    { id: "sp-buildings-55", name: "大工場", description: "設備を同時に55台置く", target: 55, special: true, metric: (s) => totalBuildings(s) },
    // インフィニティ（上位転生）で追加した5件
    { id: "inf-1", name: "初めてのインフィニティ", description: "インフィニティを1回する", target: 1, metric: (s) => s.infinities ?? 0 },
    { id: "inf-3", name: "インフィニティ常連", description: "インフィニティを3回する", target: 3, metric: (s) => s.infinities ?? 0 },
    { id: "inf-5", name: "無限の工場長", description: "インフィニティを5回する", target: 5, metric: (s) => s.infinities ?? 0 },
    { id: "inf-points-10", name: "∞のかけら10個", description: "∞のかけらを10個持つ", target: 10, metric: (s) => s.infinityPoints ?? 0 },
    { id: "inf-points-25", name: "∞のかけら25個", description: "∞のかけらを25個持つ", target: 25, metric: (s) => s.infinityPoints ?? 0 },
    // 実績の残りが10件になったため追加した長期節目・特殊実績20件（既存88件のID・条件は維持）
    { id: "ore-100000", name: "星くず10万個", description: "星くずを累計100,000個出荷", target: 100000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ore-250000", name: "星くず25万個", description: "星くずを累計250,000個出荷", target: 250000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ingot-25000", name: "星インゴット2.5万個", description: "星インゴットを累計25,000個出荷", target: 25000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "ingot-50000", name: "星インゴット5万個", description: "星インゴットを累計50,000個出荷", target: 50000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "gear-10000", name: "月の歯車1万個", description: "月の歯車を累計10,000個出荷", target: 10000, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "circuit-10000", name: "夢の回路1万個", description: "夢の回路を累計10,000個出荷", target: 10000, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "core-10000", name: "星核1万個", description: "星核を累計10,000個出荷", target: 10000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-25000", name: "星核2.5万個", description: "星核を累計25,000個出荷", target: 25000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "earned-10kei", name: "ねみい度10京突破", description: "累計ねみい度10京を稼ぐ", target: 1e17, metric: (s) => s.stats.earnedTotal },
    { id: "earned-1gai", name: "ねみい度1垓突破", description: "累計ねみい度1垓を稼ぐ", target: 1e18, metric: (s) => s.stats.earnedTotal },
    { id: "prestige-75", name: "転生75回の達人", description: "75回転生する", target: 75, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige-100", name: "輪廻100回", description: "100回転生する", target: 100, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "shards-1000000", name: "夢のかけら100万個", description: "夢のかけらを1,000,000個持つ", target: 1000000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "inf-10", name: "インフィニティ10回", description: "インフィニティを10回する", target: 10, metric: (s) => s.infinities ?? 0 },
    { id: "inf-20", name: "無限を超えた工場長", description: "インフィニティを20回する", target: 20, metric: (s) => s.infinities ?? 0 },
    { id: "inf-points-50", name: "∞のかけら50個", description: "∞のかけらを50個持つ", target: 50, metric: (s) => s.infinityPoints ?? 0 },
    { id: "inf-points-100", name: "∞のかけら100個", description: "∞のかけらを100個持つ", target: 100, metric: (s) => s.infinityPoints ?? 0 },
    { id: "clicks-5000", name: "星集め5,000回", description: "星を累計5,000回集める", target: 5000, metric: (s) => s.stats.lifetime.clicks },
    { id: "placed-2500", name: "建設2,500台", description: "設備を累計2,500台置く", target: 2500, metric: (s) => s.stats.lifetime.placed },
    // アプリ版のモコ自動プレイ枠は、単体版では起動回数に読み替え
    { id: "sp-sessions-250", name: "モコの常連工場", description: "ゲームを250回開く", target: 250, special: true, metric: (s) => s.stats.lifetime.sessions },
    // 実績の残りが10件になったため追加した長期節目・特殊実績20件（既存108件のID・条件は維持）
    { id: "ore-1000000", name: "星くず100万個", description: "星くずを累計1,000,000個出荷", target: 1000000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ore-2500000", name: "星くず250万個", description: "星くずを累計2,500,000個出荷", target: 2500000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ingot-100000", name: "星インゴット10万個", description: "星インゴットを累計100,000個出荷", target: 100000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "ingot-250000", name: "星インゴット25万個", description: "星インゴットを累計250,000個出荷", target: 250000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "gear-25000", name: "月の歯車2.5万個", description: "月の歯車を累計25,000個出荷", target: 25000, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "circuit-100000", name: "夢の回路10万個", description: "夢の回路を累計100,000個出荷", target: 100000, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "circuit-250000", name: "夢の回路25万個", description: "夢の回路を累計250,000個出荷", target: 250000, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "core-100000", name: "星核10万個", description: "星核を累計100,000個出荷", target: 100000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "core-250000", name: "星核25万個", description: "星核を累計250,000個出荷", target: 250000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "earned-1000kei", name: "ねみい度1000京突破", description: "累計ねみい度1000京を稼ぐ", target: 1e19, metric: (s) => s.stats.earnedTotal },
    { id: "earned-1gai-true", name: "ねみい度1垓突破・真", description: "累計ねみい度1垓を稼ぐ", target: 1e20, metric: (s) => s.stats.earnedTotal },
    { id: "prestige-150", name: "転生150回の達人", description: "150回転生する", target: 150, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige-200", name: "輪廻200回", description: "200回転生する", target: 200, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "shards-100000000", name: "夢のかけら1億個", description: "夢のかけらを100,000,000個持つ", target: 100000000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards-250000000", name: "夢のかけら2.5億個", description: "夢のかけらを250,000,000個持つ", target: 250000000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "placed-5000", name: "建設5,000台", description: "設備を累計5,000台置く", target: 5000, metric: (s) => s.stats.lifetime.placed },
    { id: "placed-10000", name: "建設1万台", description: "設備を累計10,000台置く", target: 10000, metric: (s) => s.stats.lifetime.placed },
    { id: "clicks-10000", name: "星集め1万回", description: "星を累計10,000回集める", target: 10000, metric: (s) => s.stats.lifetime.clicks },
    // アプリ版のモコ自動プレイ枠は、単体版では起動回数に読み替え
    { id: "sp-sessions-500", name: "モコの常連工場・真", description: "ゲームを500回開く", target: 500, special: true, metric: (s) => s.stats.lifetime.sessions },
    { id: "sp-night-100", name: "夜更かし工場長・真", description: "深夜0〜5時にゲームを100回開く", target: 100, special: true, metric: (s) => s.stats.lifetime.nightOpens },
    // 実績の残りが10件になったため追加した長期節目実績20件（既存128件のID・条件は維持）
    { id: "ore-5000000", name: "星くず500万個", description: "星くずを累計5,000,000個出荷", target: 5000000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ore-10000000", name: "星くず1000万個", description: "星くずを累計10,000,000個出荷", target: 10000000, metric: (s) => s.stats.lifetime.shipped.dust },
    { id: "ingot-500000", name: "星インゴット50万個", description: "星インゴットを累計500,000個出荷", target: 500000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "ingot-1000000", name: "星インゴット100万個", description: "星インゴットを累計1,000,000個出荷", target: 1000000, metric: (s) => s.stats.lifetime.shipped.ingot },
    { id: "gear-100000", name: "月の歯車10万個", description: "月の歯車を累計100,000個出荷", target: 100000, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "gear-250000", name: "月の歯車25万個", description: "月の歯車を累計250,000個出荷", target: 250000, metric: (s) => s.stats.lifetime.shipped.gear },
    { id: "circuit-500000", name: "夢の回路50万個", description: "夢の回路を累計500,000個出荷", target: 500000, metric: (s) => s.stats.lifetime.shipped.circuit },
    { id: "core-500000", name: "星核50万個", description: "星核を累計500,000個出荷", target: 500000, metric: (s) => s.stats.lifetime.shipped.core },
    { id: "earned-1sei", name: "ねみい度1正突破", description: "累計ねみい度1正を稼ぐ", target: 1e40, metric: (s) => s.stats.earnedTotal },
    { id: "earned-1sai", name: "ねみい度1載突破", description: "累計ねみい度1載を稼ぐ", target: 1e44, metric: (s) => s.stats.earnedTotal },
    { id: "prestige-250", name: "転生250回の達人", description: "250回転生する", target: 250, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "prestige-300", name: "輪廻300回", description: "300回転生する", target: 300, metric: (s) => s.stats.totalPrestiges ?? s.stats.prestiges ?? 0 },
    { id: "shards-10000000000000", name: "夢のかけら10兆個", description: "夢のかけらを10,000,000,000,000個持つ", target: 10000000000000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "shards-100000000000000", name: "夢のかけら100兆個", description: "夢のかけらを100,000,000,000,000個持つ", target: 100000000000000, metric: (s) => s.stats.maxShards ?? s.shards ?? 0 },
    { id: "placed-15000", name: "建設1.5万台", description: "設備を累計15,000台置く", target: 15000, metric: (s) => s.stats.lifetime.placed },
    { id: "placed-25000", name: "建設2.5万台", description: "設備を累計25,000台置く", target: 25000, metric: (s) => s.stats.lifetime.placed },
    { id: "inf-30", name: "インフィニティ30回", description: "インフィニティを30回する", target: 30, metric: (s) => s.infinities ?? 0 },
    { id: "inf-50", name: "無限の果ての工場長", description: "インフィニティを50回する", target: 50, metric: (s) => s.infinities ?? 0 },
    { id: "inf-points-1000000", name: "∞のかけら100万個", description: "∞のかけらを1,000,000個持つ", target: 1000000, metric: (s) => s.infinityPoints ?? 0 },
    { id: "inf-points-10000000", name: "∞のかけら1000万個", description: "∞のかけらを10,000,000個持つ", target: 10000000, metric: (s) => s.infinityPoints ?? 0 },
  ];

  function emptyCell() {
    return { type: null, dir: 0, item: null, count: 0, buffer: 0, timer: 0, phase: "idle" };
  }

  function cellAt(state, x, y) {
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return null;
    return state.grid[y * WIDTH + x];
  }

  function placeInitial(state, x, y, type, dir = 0) {
    const cell = cellAt(state, x, y);
    cell.type = type;
    cell.dir = dir;
    cell.item = null;
    cell.count = 0;
    cell.buffer = 0;
    cell.timer = 0;
    cell.phase = "idle";
  }

  function createState(now = Date.now()) {
    const state = {
      version: 1,
      nemi: 10,
      shards: 0,
      infinities: 0,
      infinityPoints: 0,
      grid: Array.from({ length: WIDTH * HEIGHT }, emptyCell),
      upgrades: { click: 0, miner: 0, belt: 0, process: 0, value: 0 },
      goalsClaimed: [],
      achievementsUnlocked: [],
      stats: {
        clicks: 0,
        placed: 0,
        shipped: { dust: 0, ingot: 0, gear: 0, circuit: 0, core: 0 },
        coresSold: 0,
        runCoresSold: 0,
        earnedRun: 0,
        earnedTotal: 0,
        prestiges: 0,
        totalPrestiges: 0,
        maxShards: 0,
        bestInfinityGain: 0,
        lifetime: {
          shipped: { dust: 0, ingot: 0, gear: 0, circuit: 0, core: 0 },
          upgradesBought: 0,
          clicks: 0,
          placed: 0,
          recoveries: 0,
          sessions: 0,
          offlineCount: 0,
          bestClickBurst: 0,
          maxPrestigeGain: 0,
          fastPrestiges: 0,
          nightOpens: 0,
        },
      },
      jamPending: false,
      noShipmentSeconds: 0,
      clickTimes: [],
      runStartedAt: now,
      log: ["工場が動き始めたよ。星を集めながらラインを伸ばそう🌙"],
      lastSavedAt: now,
    };

    // 最初から1本の加工ラインが動く。増設や分岐は自由。
    placeInitial(state, 0, 2, "miner", 0);
    placeInitial(state, 1, 2, "belt", 0);
    placeInitial(state, 2, 2, "furnace", 0);
    placeInitial(state, 3, 2, "belt", 0);
    placeInitial(state, 4, 2, "assembler", 0);
    placeInitial(state, 5, 2, "belt", 0);
    placeInitial(state, 6, 2, "shipper", 0);
    return state;
  }

  function normalizeState(raw, now = Date.now()) {
    if (!raw || typeof raw !== "object") return createState(now);
    const base = createState(now);
    const state = { ...base, ...raw };
    state.nemi = finiteOr(raw.nemi, base.nemi);
    state.shards = Math.max(0, Math.floor(finiteOr(raw.shards, 0)));
    state.infinities = Math.max(0, Math.floor(finiteOr(raw.infinities, 0)));
    state.infinityPoints = Math.max(0, Math.floor(finiteOr(raw.infinityPoints, 0)));
    state.upgrades = { ...base.upgrades, ...(raw.upgrades || {}) };
    for (const key of Object.keys(UPGRADES)) {
      state.upgrades[key] = clampInt(state.upgrades[key], 0, UPGRADES[key].max);
    }
    state.goalsClaimed = Array.isArray(raw.goalsClaimed) ? raw.goalsClaimed.filter((id) => GOALS.some((g) => g.id === id)) : [];
    state.achievementsUnlocked = Array.isArray(raw.achievementsUnlocked)
      ? raw.achievementsUnlocked.filter((id) => ACHIEVEMENTS.some((a) => a.id === id))
      : [];
    const rawStats = raw.stats || {};
    const rawLifetime = rawStats.lifetime || {};
    const shipped = { ...base.stats.shipped, ...(rawStats.shipped || {}) };
    // 星核の出荷数は shipped.core（周回）/ lifetime.shipped.core（累計）で管理し、
    // coresSold / runCoresSold にも同期する。旧セーブは0で補完。
    if (!rawStats.shipped || rawStats.shipped.core === undefined || rawStats.shipped.core === null) {
      shipped.core = Math.max(0, Math.floor(finiteOr(rawStats.runCoresSold, 0)));
    }
    for (const kind of Object.keys(ITEMS)) shipped[kind] = Math.max(0, Math.floor(finiteOr(shipped[kind], 0)));
    // 旧セーブには累計出荷がないため、現在の出荷数を累計の初期値として引き継ぐ。
    const lifetimeShipped = { ...shipped, ...(rawLifetime.shipped || {}) };
    if (!rawLifetime.shipped || rawLifetime.shipped.core === undefined || rawLifetime.shipped.core === null) {
      lifetimeShipped.core = Math.max(shipped.core, Math.floor(finiteOr(rawStats.coresSold, shipped.core)));
    }
    for (const kind of Object.keys(ITEMS)) {
      lifetimeShipped[kind] = Math.max(shipped[kind], Math.floor(finiteOr(lifetimeShipped[kind], shipped[kind])));
    }
    state.stats = {
      ...base.stats,
      ...rawStats,
      clicks: Math.max(0, Math.floor(finiteOr(rawStats.clicks, 0))),
      placed: Math.max(0, Math.floor(finiteOr(rawStats.placed, 0))),
      shipped,
      coresSold: lifetimeShipped.core,
      runCoresSold: shipped.core,
      earnedRun: Math.max(0, finiteOr(rawStats.earnedRun, 0)),
      earnedTotal: Math.max(0, finiteOr(rawStats.earnedTotal, 0)),
      prestiges: Math.max(0, Math.floor(finiteOr(rawStats.prestiges, 0))),
      // 旧セーブは生涯転生回数=現在の転生回数、かけら最大保有=現在の保有数で補完する。
      totalPrestiges: Math.max(
        Math.max(0, Math.floor(finiteOr(rawStats.prestiges, 0))),
        Math.floor(finiteOr(rawStats.totalPrestiges, rawStats.prestiges))
      ),
      maxShards: Math.max(state.shards, Math.floor(finiteOr(rawStats.maxShards, state.shards))),
      bestInfinityGain: Math.max(0, Math.floor(finiteOr(rawStats.bestInfinityGain, 0))),
      lifetime: {
        shipped: lifetimeShipped,
        upgradesBought: Math.max(
          totalUpgradeLevels(state),
          Math.floor(finiteOr(rawLifetime.upgradesBought, totalUpgradeLevels(state)))
        ),
        // 旧セーブには累計がないため、今周回の回数を累計の初期値として引き継ぐ。
        clicks: Math.max(
          Math.max(0, Math.floor(finiteOr(rawStats.clicks, 0))),
          Math.floor(finiteOr(rawLifetime.clicks, 0))
        ),
        placed: Math.max(
          Math.max(0, Math.floor(finiteOr(rawStats.placed, 0))),
          Math.floor(finiteOr(rawLifetime.placed, 0))
        ),
        recoveries: Math.max(0, Math.floor(finiteOr(rawLifetime.recoveries, 0))),
        sessions: Math.max(0, Math.floor(finiteOr(rawLifetime.sessions, 0))),
        offlineCount: Math.max(0, Math.floor(finiteOr(rawLifetime.offlineCount, 0))),
        bestClickBurst: Math.max(0, Math.floor(finiteOr(rawLifetime.bestClickBurst, 0))),
        maxPrestigeGain: Math.max(0, Math.floor(finiteOr(rawLifetime.maxPrestigeGain, 0))),
        fastPrestiges: Math.max(0, Math.floor(finiteOr(rawLifetime.fastPrestiges, 0))),
        nightOpens: Math.max(0, Math.floor(finiteOr(rawLifetime.nightOpens, 0))),
      },
    };
    state.jamPending = raw.jamPending === true;
    state.noShipmentSeconds = Math.max(0, finiteOr(raw.noShipmentSeconds, 0));
    state.clickTimes = Array.isArray(raw.clickTimes)
      ? raw.clickTimes.map(Number).filter(Number.isFinite).slice(-60)
      : [];
    // 旧セーブには周回開始時刻がないため、読み込み時刻を起点にする（遡及解除はしない）。
    state.runStartedAt = finiteOr(raw.runStartedAt, now);
    state.log = Array.isArray(raw.log) ? raw.log.slice(-30).map(String) : base.log;
    state.lastSavedAt = finiteOr(raw.lastSavedAt, now);

    const normalizeCell = (cell) => {
      if (!cell || !BUILDINGS[cell.type]) return emptyCell();
      const item = ITEMS[cell.item] ? cell.item : null;
      const maxCount = cell.type === "dreamweaver" && item === "gear" ? 2
        : cell.type === "coreforge" && item === "circuit" ? 6 : 1;
      return {
        type: cell.type,
        dir: clampInt(cell.dir, 0, 3),
        item,
        count: item ? clampInt(cell.count, 1, maxCount) : 0,
        // 星核炉の入力バッファ（夢の回路を最大6個まで保持）
        buffer: cell.type === "coreforge" ? clampInt(cell.buffer, 0, 6) : 0,
        timer: Math.max(0, finiteOr(cell.timer, 0)),
        phase: ["idle", "processing", "done"].includes(cell.phase) ? cell.phase : "idle",
      };
    };
    if (Array.isArray(raw.grid) && raw.grid.length === COLS * ROWS) {
      state.grid = raw.grid.map(normalizeCell);
    } else if (Array.isArray(raw.grid) && raw.grid.length === OLD_COLS * OLD_ROWS) {
      // 旧8×6セーブは左上基準で10×8へ移行し、既存設備の配置を保持する。
      state.grid = Array.from({ length: COLS * ROWS }, emptyCell);
      for (let y = 0; y < OLD_ROWS; y++) {
        for (let x = 0; x < OLD_COLS; x++) {
          state.grid[y * COLS + x] = normalizeCell(raw.grid[y * OLD_COLS + x]);
        }
      }
    } else {
      state.grid = base.grid;
    }
    // 旧セーブの数値から実績を遡って解除する。
    checkAchievements(state, { summaryLog: true });
    return state;
  }

  function finiteOr(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function clampInt(value, min, max) {
    return Math.min(max, Math.max(min, Math.floor(finiteOr(value, min))));
  }

  function totalUpgradeLevels(state) {
    return Object.values(state.upgrades).reduce((sum, n) => sum + n, 0);
  }

  function prestigeMultiplier(state) {
    return 1 + state.shards * 0.15;
  }

  function infinityMultiplier(state) {
    // 100個までは1個ごとに×2。それを超えた分は指数が200に近づく形で逓減し、
    // ∞のかけらが何百万個になっても倍率がInfinityにならないようにする。
    const points = Math.max(0, finiteOr(state.infinityPoints, 0));
    const exponent = points <= 100 ? points : 100 + 100 * (1 - Math.exp(-(points - 100) / 100));
    return Math.pow(2, exponent);
  }

  function infinityRequirement(state) {
    return Math.min(1e308, 1e12 * Math.pow(100, Math.max(0, finiteOr(state.infinities, 0))));
  }

  function infinityGain(state) {
    const requirement = infinityRequirement(state);
    const earned = state.stats.earnedRun || 0;
    if (earned < requirement) return 0;
    const gain = Math.floor(Math.sqrt((10 * earned) / requirement));
    return Number.isFinite(gain) ? gain : 0;
  }

  function offlineCapSeconds(state) {
    return MAX_OFFLINE_SECONDS + (state.infinities || 0) * 60 * 60;
  }

  function achievementMultiplier(state) {
    return 1 + (state.achievementsUnlocked ? state.achievementsUnlocked.length : 0) * 0.02;
  }

  function totalLifetimeShipped(state) {
    return Object.values(state.stats.lifetime.shipped).reduce((sum, n) => sum + n, 0);
  }

  function totalBuildings(state) {
    return state.grid.filter((cell) => cell.type).length;
  }

  function speedMultiplier(state, kind) {
    return (1 + state.upgrades[kind] * 0.25) * prestigeMultiplier(state) * achievementMultiplier(state);
  }

  function buildingCount(state, type) {
    return state.grid.filter((cell) => cell.type === type).length;
  }

  function isVein(x, y) {
    return VEINS.some((v) => v.x === x && v.y === y);
  }

  // 拡張で増えた新エリア（右2列または下2行）にある設備の数。
  function expansionBuildingCount(state) {
    let count = 0;
    state.grid.forEach((cell, index) => {
      const x = index % COLS;
      const y = Math.floor(index / COLS);
      if (cell.type && (x >= OLD_COLS || y >= OLD_ROWS)) count += 1;
    });
    return count;
  }

  function needsShipperWarning(state) {
    const productionTypes = ["miner", "furnace", "assembler", "dreamweaver", "coreforge"];
    const hasProduction = productionTypes.some((type) => buildingCount(state, type) > 0);
    return hasProduction && buildingCount(state, "shipper") === 0;
  }

  // 出力方向をたどって targetIndex のマスへ届くか（途中はベルトのみ通過可）。
  function reachesCell(state, startIndex, targetIndex) {
    const visited = new Set();
    let index = startIndex;
    while (index !== targetIndex) {
      if (visited.has(index)) return false;
      visited.add(index);
      const cell = state.grid[index];
      if (!cell || !cell.type || cell.type === "shipper") return false;
      const x = index % WIDTH;
      const y = Math.floor(index / WIDTH);
      const d = DIRS[cell.dir];
      const nx = x + d.x;
      const ny = y + d.y;
      if (nx < 0 || nx >= WIDTH || ny < 0 || ny >= HEIGHT) return false;
      index = ny * WIDTH + nx;
      if (index !== targetIndex && state.grid[index].type !== "belt") return false;
    }
    return true;
  }

  function reachesType(state, startIndex, type) {
    return state.grid.some((cell, index) => cell.type === type && reachesCell(state, startIndex, index));
  }

  // 採掘機→炉→組み立て機→夢織り機 まで接続されているか。
  function weaverUpstreamComplete(state, weaverIndex) {
    const assemblers = state.grid
      .map((c, i) => (c.type === "assembler" && reachesCell(state, i, weaverIndex) ? i : -1))
      .filter((i) => i >= 0);
    return assemblers.some((assemblerIndex) =>
      state.grid.some((c, furnaceIndex) =>
        c.type === "furnace" && reachesCell(state, furnaceIndex, assemblerIndex) &&
        state.grid.some((m, minerIndex) => m.type === "miner" && reachesCell(state, minerIndex, furnaceIndex))
      )
    );
  }

  // 採掘機→炉→組み立て機→夢織り機→出荷ポストが接続された夢織り機の数。
  function circuitLineCount(state) {
    let lines = 0;
    state.grid.forEach((cell, weaverIndex) => {
      if (cell.type !== "dreamweaver") return;
      if (!reachesType(state, weaverIndex, "shipper")) return;
      if (weaverUpstreamComplete(state, weaverIndex)) lines += 1;
    });
    return lines;
  }

  // 採掘機→炉→組み立て機→夢織り機→星核炉→出荷ポストが接続された星核炉の数。
  function coreLineCount(state) {
    let lines = 0;
    state.grid.forEach((cell, forgeIndex) => {
      if (cell.type !== "coreforge") return;
      if (!reachesType(state, forgeIndex, "shipper")) return;
      const complete = state.grid.some((c, weaverIndex) =>
        c.type === "dreamweaver" && reachesCell(state, weaverIndex, forgeIndex) &&
        weaverUpstreamComplete(state, weaverIndex)
      );
      if (complete) lines += 1;
    });
    return lines;
  }

  function recordOpen(state, now = Date.now()) {
    state.stats.lifetime.sessions += 1;
    const hour = new Date(now).getHours();
    if (hour >= 0 && hour < 5) state.stats.lifetime.nightOpens += 1;
    checkProgress(state);
    return state.stats.lifetime.sessions;
  }

  function buildingCost(state, type) {
    const def = BUILDINGS[type];
    if (!def) return Infinity;
    const count = buildingCount(state, type);
    const initialCounts = { miner: 1, belt: 3, furnace: 1, assembler: 1, dreamweaver: 0, coreforge: 0, shipper: 1 };
    // 初期設備ぶんを差し引いて、最初の増設を買いやすくする。
    const exponent = Math.max(0, count - (initialCounts[type] || 0));
    return Math.ceil(def.baseCost * Math.pow(def.costGrowth || 1.35, exponent));
  }

  function upgradeCost(state, key) {
    const def = UPGRADES[key];
    if (!def || state.upgrades[key] >= def.max) return Infinity;
    return Math.ceil(def.baseCost * Math.pow(1.65, state.upgrades[key]));
  }

  function clickValue(state) {
    return (1 + state.upgrades.click) * prestigeMultiplier(state) * infinityMultiplier(state);
  }

  function itemValue(state, kind) {
    return ITEMS[kind].value * (1 + state.upgrades.value * 0.25) * prestigeMultiplier(state) * infinityMultiplier(state);
  }

  function addLog(state, message) {
    state.log.push(message);
    state.log = state.log.slice(-30);
  }

  function earn(state, amount) {
    state.nemi += amount;
    state.stats.earnedRun += amount;
    state.stats.earnedTotal += amount;
  }

  function collectStar(state, now = Date.now()) {
    const amount = clickValue(state);
    state.stats.clicks += 1;
    state.stats.lifetime.clicks += 1;
    if (!Array.isArray(state.clickTimes)) state.clickTimes = [];
    state.clickTimes = state.clickTimes.filter((t) => now - t < 10000);
    state.clickTimes.push(now);
    state.stats.lifetime.bestClickBurst = Math.max(
      state.stats.lifetime.bestClickBurst || 0,
      state.clickTimes.length
    );
    earn(state, amount);
    checkProgress(state);
    return amount;
  }

  function placeBuilding(state, x, y, type, dir = 0) {
    const cell = cellAt(state, x, y);
    if (!cell || cell.type || !BUILDINGS[type]) return { ok: false, reason: "置けない場所だよ" };
    if (type === "miner" && !isVein(x, y)) return { ok: false, reason: "採掘機は鉱脈（✦）の上にだけ置けるよ" };
    const cost = buildingCost(state, type);
    if (state.nemi < cost) return { ok: false, reason: `ねみい度が ${Math.ceil(cost - state.nemi)} 足りないよ` };
    state.nemi -= cost;
    cell.type = type;
    cell.dir = clampInt(dir, 0, 3);
    cell.item = null;
    cell.count = 0;
    cell.buffer = 0;
    cell.timer = 0;
    cell.phase = "idle";
    state.stats.placed += 1;
    state.stats.lifetime.placed += 1;
    addLog(state, `${BUILDINGS[type].name}を置いたよ（-${cost}）`);
    checkProgress(state);
    return { ok: true, cost };
  }

  function demolish(state, x, y) {
    const cell = cellAt(state, x, y);
    if (!cell || !cell.type) return { ok: false, reason: "撤去する設備がないよ" };
    const refund = Math.floor(BUILDINGS[cell.type].baseCost * 0.5);
    addLog(state, `${BUILDINGS[cell.type].name}を撤去したよ（+${refund}）`);
    Object.assign(cell, emptyCell());
    state.nemi += refund;
    return { ok: true, refund };
  }

  function rotate(state, x, y) {
    const cell = cellAt(state, x, y);
    if (!cell || !cell.type) return { ok: false, reason: "回す設備がないよ" };
    cell.dir = (cell.dir + 1) % 4;
    return { ok: true, dir: cell.dir };
  }

  function buyUpgrade(state, key) {
    if (!UPGRADES[key]) return { ok: false, reason: "その強化はないよ" };
    const cost = upgradeCost(state, key);
    if (!Number.isFinite(cost)) return { ok: false, reason: "最大レベルだよ" };
    if (state.nemi < cost) return { ok: false, reason: `ねみい度が ${Math.ceil(cost - state.nemi)} 足りないよ` };
    state.nemi -= cost;
    state.upgrades[key] += 1;
    state.stats.lifetime.upgradesBought += 1;
    addLog(state, `${UPGRADES[key].name}を Lv.${state.upgrades[key]} にしたよ`);
    checkProgress(state);
    return { ok: true, cost, level: state.upgrades[key] };
  }

  function checkGoals(state) {
    const newly = [];
    for (const goal of GOALS) {
      if (!state.goalsClaimed.includes(goal.id) && goal.check(state)) {
        state.goalsClaimed.push(goal.id);
        earn(state, goal.reward);
        addLog(state, `目標達成「${goal.name}」報酬 +${goal.reward}🌙`);
        newly.push(goal);
      }
    }
    return newly;
  }

  function checkAchievements(state, options = {}) {
    if (!Array.isArray(state.achievementsUnlocked)) state.achievementsUnlocked = [];
    const newly = [];
    for (const achievement of ACHIEVEMENTS) {
      if (!state.achievementsUnlocked.includes(achievement.id) && achievement.metric(state) >= achievement.target) {
        state.achievementsUnlocked.push(achievement.id);
        newly.push(achievement);
        if (!options.summaryLog) {
          addLog(state, `実績解除「${achievement.name}」生産 +2%🏆`);
        }
      }
    }
    if (options.summaryLog && newly.length) {
      addLog(state, `実績を${newly.length}件解除したよ。生産ボーナス +${state.achievementsUnlocked.length * 2}%🏆`);
    }
    return newly;
  }

  function achievementProgress(state, achievement) {
    const current = Math.max(0, achievement.metric(state));
    return {
      current,
      target: achievement.target,
      ratio: Math.min(1, current / achievement.target),
      unlocked: state.achievementsUnlocked.includes(achievement.id),
    };
  }

  // 次に狙う実績: 未解除の中で達成率が最も高いもの（同率なら残りが少ないもの）
  function nextAchievementTarget(state) {
    let best = null;
    for (const achievement of ACHIEVEMENTS) {
      const progress = achievementProgress(state, achievement);
      if (progress.unlocked) continue;
      const remaining = progress.target - progress.current;
      if (!best || progress.ratio > best.progress.ratio ||
          (progress.ratio === best.progress.ratio && remaining < best.progress.target - best.progress.current)) {
        best = { achievement, progress };
      }
    }
    return best;
  }

  // 実績解除数に応じた工場長ランク（表示のみ、バランスには影響しない）。
  function factoryRank(unlocked) {
    if (unlocked >= ACHIEVEMENTS.length) return "実績コンプリート工場長";
    if (unlocked >= 140) return "ねみい神工場長";
    if (unlocked >= 130) return "次元工場長";
    if (unlocked >= 120) return "夢の支配者工場長";
    if (unlocked >= 110) return "宇宙工場長";
    if (unlocked >= 100) return "無限工場長";
    if (unlocked >= 90) return "銀河工場長";
    if (unlocked >= 80) return "星核マスター工場長";
    if (unlocked >= 60) return "熟練工場長";
    if (unlocked >= 30) return "一人前工場長";
    return "見習い工場長";
  }

  // ゲームの目標は実績コンプリート。バナー表示用の値をまとめる。
  function goalProgress(state) {
    const total = ACHIEVEMENTS.length;
    const unlocked = state.achievementsUnlocked ? state.achievementsUnlocked.length : 0;
    return {
      unlocked,
      total,
      percent: total ? Math.round((unlocked / total) * 100) : 100,
      ratio: total ? unlocked / total : 1,
      rank: factoryRank(unlocked),
      next: nextAchievementTarget(state),
    };
  }

  function checkProgress(state) {
    const goals = checkGoals(state);
    const achievements = checkAchievements(state);
    return { goals, achievements };
  }

  function canAccept(cell, kind) {
    if (!cell || !cell.type) return false;
    if (cell.type === "dreamweaver") {
      return kind === "gear" && cell.phase !== "processing" && cell.phase !== "done" &&
        (!cell.item || (cell.item === "gear" && (cell.count || 1) < 2));
    }
    if (cell.type === "coreforge") {
      if (kind !== "circuit") return false;
      const held = (cell.item === "circuit" ? (cell.count || 1) : 0) + (cell.buffer || 0);
      return held < 6;
    }
    if (cell.item) return false;
    if (cell.type === "belt" || cell.type === "shipper") return true;
    if (cell.type === "furnace") return kind === "dust";
    if (cell.type === "assembler") return kind === "ingot";
    return false;
  }

  function frontCell(state, x, y, dir) {
    const d = DIRS[dir];
    return cellAt(state, x + d.x, y + d.y);
  }

  function durations(state) {
    return {
      miner: 2.5 / speedMultiplier(state, "miner"),
      belt: 0.75 / speedMultiplier(state, "belt"),
      furnace: 4.0 / speedMultiplier(state, "process"),
      assembler: 7.0 / speedMultiplier(state, "process"),
      dreamweaver: 12.0 / speedMultiplier(state, "process"),
      coreforge: 14.0 / speedMultiplier(state, "process"),
      shipper: 0.4 / speedMultiplier(state, "belt"),
    };
  }

  function tick(state, dtSeconds) {
    let remaining = Math.max(0, finiteOr(dtSeconds, 0));
    const seconds = remaining;
    let shippedCount = 0;
    // 大きな経過時間でもアイテムが1ステップで何マスも進まないよう分割する。
    while (remaining > 0) {
      const step = Math.min(remaining, remaining > 60 ? 1 : 0.25);
      shippedCount += tickStep(state, step);
      remaining -= step;
    }
    // 詰まり検知: 出荷ポストなし、または生産設備があるのに60秒出荷なし。
    const hasProduction = ["miner", "furnace", "assembler", "dreamweaver", "coreforge"]
      .some((type) => buildingCount(state, type) > 0);
    if (shippedCount > 0) {
      state.noShipmentSeconds = 0;
    } else if (hasProduction && seconds > 0) {
      state.noShipmentSeconds = (state.noShipmentSeconds || 0) + seconds;
      if (needsShipperWarning(state) || state.noShipmentSeconds >= 60) {
        state.jamPending = true;
      }
    }
    checkProgress(state);
    return state;
  }

  function tickStep(state, dt) {
    const d = durations(state);
    const moves = [];
    const shipments = [];

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const cell = cellAt(state, x, y);
        if (!cell.type) continue;

        if (cell.type === "miner") {
          cell.timer += dt;
          if (cell.timer >= d.miner) {
            const target = frontCell(state, x, y, cell.dir);
            if (canAccept(target, "dust")) {
              moves.push({ from: null, to: target, kind: "dust" });
              cell.timer = 0;
            } else {
              cell.timer = d.miner;
            }
          }
          continue;
        }

        if (!cell.item) {
          // 星核炉はバッファに夢の回路が残っていれば加工を再開する。
          if (cell.type === "coreforge" && (cell.buffer || 0) > 0) {
            cell.item = "circuit";
            cell.count = cell.buffer;
            cell.buffer = 0;
            cell.phase = cell.count >= 2 ? "processing" : "idle";
          } else {
            cell.count = 0;
            cell.timer = 0;
            cell.phase = "idle";
            continue;
          }
        }

        if (cell.type === "belt") {
          cell.timer += dt;
          if (cell.timer >= d.belt) {
            const target = frontCell(state, x, y, cell.dir);
            if (canAccept(target, cell.item)) moves.push({ from: cell, to: target, kind: cell.item });
            else cell.timer = d.belt;
          }
        } else if (cell.type === "furnace" || cell.type === "assembler" || cell.type === "dreamweaver" || cell.type === "coreforge") {
          const recipes = {
            furnace: { input: "dust", output: "ingot", count: 1 },
            assembler: { input: "ingot", output: "gear", count: 1 },
            dreamweaver: { input: "gear", output: "circuit", count: 2 },
            coreforge: { input: "circuit", output: "core", count: 2 },
          };
          const recipe = recipes[cell.type];
          const input = recipe.input;
          const output = recipe.output;
          if (cell.item === input && (cell.count || 1) >= recipe.count && cell.phase !== "done") {
            cell.phase = "processing";
            cell.timer += dt;
            if (cell.timer >= d[cell.type]) {
              // 星核炉は余った夢の回路を入力バッファに残す。
              cell.buffer = cell.type === "coreforge" ? Math.max(0, (cell.count || 1) - recipe.count) : 0;
              cell.item = output;
              cell.count = 1;
              cell.phase = "done";
              cell.timer = 0;
            }
          }
          if (cell.item === output && cell.phase === "done") {
            const target = frontCell(state, x, y, cell.dir);
            if (canAccept(target, cell.item)) moves.push({ from: cell, to: target, kind: cell.item });
          }
        } else if (cell.type === "shipper") {
          cell.timer += dt;
          if (cell.timer >= d.shipper) shipments.push(cell);
        }
      }
    }

    // 同じ移動先への競合は先着1件だけ。移動元はこのステップでは再利用しない。
    const claimedTargets = new Set();
    for (const move of moves) {
      if (claimedTargets.has(move.to) || !canAccept(move.to, move.kind)) continue;
      if (move.from && move.from.item !== move.kind) continue;
      claimedTargets.add(move.to);
      if (move.from) {
        move.from.item = null;
        move.from.count = 0;
        move.from.timer = 0;
        move.from.phase = "idle";
        // 星核炉は星核を出したらバッファの夢の回路で加工を再開する。
        if (move.from.type === "coreforge" && (move.from.buffer || 0) > 0) {
          move.from.item = "circuit";
          move.from.count = move.from.buffer;
          move.from.buffer = 0;
          move.from.phase = move.from.count >= 2 ? "processing" : "idle";
        }
      }
      if (move.to.type === "dreamweaver" && move.to.item === "gear" && move.kind === "gear") {
        move.to.count = Math.min(2, (move.to.count || 1) + 1);
      } else if (move.to.type === "coreforge" && move.kind === "circuit") {
        if (move.to.item === "circuit") {
          move.to.count = Math.min(6, (move.to.count || 1) + 1);
        } else if (move.to.item === "core") {
          move.to.buffer = Math.min(6, (move.to.buffer || 0) + 1);
        } else {
          move.to.item = "circuit";
          move.to.count = 1;
        }
      } else {
        move.to.item = move.kind;
        move.to.count = 1;
      }
      move.to.timer = 0;
      if (move.to.type === "coreforge" && move.to.item === "core") {
        move.to.phase = "done";
      } else {
        move.to.phase = (move.to.type === "furnace" || move.to.type === "assembler" ||
          (move.to.type === "dreamweaver" && move.to.count >= 2) ||
          (move.to.type === "coreforge" && move.to.item === "circuit" && move.to.count >= 2)) ? "processing" : "idle";
      }
    }

    let shippedCount = 0;
    for (const cell of shipments) {
      if (!cell.item) continue;
      const kind = cell.item;
      const amount = itemValue(state, kind);
      state.stats.shipped[kind] += 1;
      state.stats.lifetime.shipped[kind] += 1;
      if (kind === "core") {
        state.stats.coresSold = state.stats.lifetime.shipped.core;
        state.stats.runCoresSold = state.stats.shipped.core;
      }
      earn(state, amount);
      shippedCount += 1;
      if (state.jamPending) {
        // 詰まり状態から出荷が再開した。
        state.jamPending = false;
        state.noShipmentSeconds = 0;
        state.stats.lifetime.recoveries += 1;
        addLog(state, "出荷が再開したよ。詰まりから復活！🏭");
      }
      cell.item = null;
      cell.count = 0;
      cell.timer = 0;
      cell.phase = "idle";
    }
    return shippedCount;
  }

  function prestigeGain(state) {
    return Math.floor(Math.sqrt(state.stats.earnedRun / 600));
  }

  function prestige(state, now = Date.now()) {
    const gain = prestigeGain(state);
    if (gain < 1) return { ok: false, gain: 0, reason: "夢のかけらを1個得るには、この周回で600稼ぐ必要があるよ" };
    const kept = {
      shards: state.shards + gain,
      infinities: state.infinities || 0,
      infinityPoints: state.infinityPoints || 0,
      earnedTotal: state.stats.earnedTotal,
      prestiges: state.stats.prestiges + 1,
      totalPrestiges: (state.stats.totalPrestiges ?? state.stats.prestiges ?? 0) + 1,
      maxShards: Math.max(state.stats.maxShards ?? state.shards ?? 0, state.shards + gain),
      bestInfinityGain: state.stats.bestInfinityGain || 0,
      goalsClaimed: state.goalsClaimed.filter((id) => id === "prestige1"),
      achievementsUnlocked: [...state.achievementsUnlocked],
      lifetime: {
        shipped: { ...state.stats.lifetime.shipped },
        upgradesBought: state.stats.lifetime.upgradesBought,
        clicks: state.stats.lifetime.clicks,
        placed: state.stats.lifetime.placed,
        recoveries: state.stats.lifetime.recoveries,
        sessions: state.stats.lifetime.sessions,
        offlineCount: state.stats.lifetime.offlineCount,
        bestClickBurst: state.stats.lifetime.bestClickBurst,
        maxPrestigeGain: Math.max(state.stats.lifetime.maxPrestigeGain || 0, gain),
        fastPrestiges: (state.stats.lifetime.fastPrestiges || 0) +
          (now - (Number.isFinite(state.runStartedAt) ? state.runStartedAt : now) <= 2 * 60 * 60 * 1000 ? 1 : 0),
        nightOpens: state.stats.lifetime.nightOpens,
      },
    };
    const fresh = createState(now);
    fresh.nemi = 10 + 40 * kept.infinityPoints;
    fresh.shards = kept.shards;
    fresh.infinities = kept.infinities;
    fresh.infinityPoints = kept.infinityPoints;
    fresh.stats.coresSold = kept.lifetime.shipped.core || 0;
    fresh.stats.runCoresSold = 0;
    fresh.stats.earnedTotal = kept.earnedTotal;
    fresh.stats.prestiges = kept.prestiges;
    fresh.stats.totalPrestiges = kept.totalPrestiges;
    fresh.stats.maxShards = kept.maxShards;
    fresh.stats.bestInfinityGain = kept.bestInfinityGain;
    fresh.goalsClaimed = kept.goalsClaimed;
    fresh.achievementsUnlocked = kept.achievementsUnlocked;
    fresh.stats.lifetime = kept.lifetime;
    fresh.log = [`転生したよ。夢のかけら +${gain}、永久倍率 ×${prestigeMultiplier(fresh).toFixed(2)}🌙`];
    Object.assign(state, fresh);
    checkProgress(state);
    return { ok: true, gain, multiplier: prestigeMultiplier(state) };
  }

  function infinity(state, now = Date.now()) {
    const gain = infinityGain(state);
    if (gain < 1) {
      return { ok: false, gain: 0, reason: `インフィニティには、この周回で${formatNum(infinityRequirement(state))}稼ぐ必要があるよ` };
    }
    const kept = {
      infinities: (state.infinities || 0) + 1,
      infinityPoints: (state.infinityPoints || 0) + gain,
      earnedTotal: state.stats.earnedTotal,
      totalPrestiges: state.stats.totalPrestiges ?? state.stats.prestiges ?? 0,
      maxShards: Math.max(state.stats.maxShards ?? 0, state.shards || 0),
      bestInfinityGain: Math.max(state.stats.bestInfinityGain || 0, gain),
      // 目標は転生目標まで巻き戻す（転生目標自体は達成済みのまま）。
      goalsClaimed: state.goalsClaimed.filter((id) => id === "prestige1"),
      achievementsUnlocked: [...state.achievementsUnlocked],
      lifetime: {
        shipped: { ...state.stats.lifetime.shipped },
        upgradesBought: state.stats.lifetime.upgradesBought,
        clicks: state.stats.lifetime.clicks,
        placed: state.stats.lifetime.placed,
        recoveries: state.stats.lifetime.recoveries,
        sessions: state.stats.lifetime.sessions,
        offlineCount: state.stats.lifetime.offlineCount,
        bestClickBurst: state.stats.lifetime.bestClickBurst,
        maxPrestigeGain: state.stats.lifetime.maxPrestigeGain,
        fastPrestiges: state.stats.lifetime.fastPrestiges,
        nightOpens: state.stats.lifetime.nightOpens,
      },
    };
    const fresh = createState(now);
    fresh.nemi = 40 + 40 * kept.infinityPoints;
    fresh.shards = 0;
    fresh.infinities = kept.infinities;
    fresh.infinityPoints = kept.infinityPoints;
    fresh.stats.coresSold = kept.lifetime.shipped.core || 0;
    fresh.stats.runCoresSold = 0;
    fresh.stats.earnedTotal = kept.earnedTotal;
    fresh.stats.prestiges = 0;
    fresh.stats.totalPrestiges = kept.totalPrestiges;
    fresh.stats.maxShards = kept.maxShards;
    fresh.stats.bestInfinityGain = kept.bestInfinityGain;
    fresh.goalsClaimed = kept.goalsClaimed;
    fresh.achievementsUnlocked = kept.achievementsUnlocked;
    fresh.stats.lifetime = kept.lifetime;
    fresh.log = [`インフィニティしたよ！∞のかけら +${gain}（合計${kept.infinityPoints}個、生産倍率 ×${formatNum(infinityMultiplier(fresh))}）♾️`];
    Object.assign(state, fresh);
    checkProgress(state);
    return { ok: true, gain, infinities: state.infinities, infinityPoints: state.infinityPoints, multiplier: infinityMultiplier(state) };
  }

  function simulateOffline(state, elapsedSeconds) {
    const cap = offlineCapSeconds(state);
    const seconds = Math.min(cap, Math.max(0, finiteOr(elapsedSeconds, 0)));
    const beforeEarned = state.stats.earnedTotal;
    const beforeShipped = { ...state.stats.shipped };
    tick(state, seconds);
    if (seconds >= 60) {
      state.stats.lifetime.offlineCount += 1;
      checkAchievements(state);
    }
    return {
      seconds,
      capped: elapsedSeconds > cap,
      earned: state.stats.earnedTotal - beforeEarned,
      shipped: {
        dust: state.stats.shipped.dust - beforeShipped.dust,
        ingot: state.stats.shipped.ingot - beforeShipped.ingot,
        gear: state.stats.shipped.gear - beforeShipped.gear,
        circuit: state.stats.shipped.circuit - beforeShipped.circuit,
        core: state.stats.shipped.core - beforeShipped.core,
      },
    };
  }

  function serialize(state, now = Date.now()) {
    return JSON.stringify({ ...state, lastSavedAt: now });
  }

  function deserialize(text, now = Date.now()) {
    try {
      return normalizeState(JSON.parse(text), now);
    } catch {
      return createState(now);
    }
  }

  const NUM_UNITS = [
    [1e48, "極"], [1e44, "載"], [1e40, "正"], [1e36, "澗"], [1e32, "溝"],
    [1e28, "穣"], [1e24, "𥝱"], [1e20, "垓"], [1e16, "京"], [1e12, "兆"],
    [1e8, "億"], [1e4, "万"],
  ];

  // 大きな数字は万〜極で省略表示し、1e52以上は指数表記にする（内部計算は正確な値のまま）
  function formatNum(n) {
    if (!Number.isFinite(n)) return "∞";
    const abs = Math.abs(n);
    if (abs >= 1e52) {
      const exponent = Math.floor(Math.log10(abs));
      const mantissa = n / Math.pow(10, exponent);
      return `${mantissa.toFixed(2).replace(/\.0+$|(\.\d)0$/, "$1")}e${exponent}`;
    }
    for (const [unit, label] of NUM_UNITS) {
      if (abs >= unit) {
        const text = (n / unit).toFixed(2).replace(/\.0+$|(\.\d)0$/, "$1");
        return `${text}${label}`;
      }
    }
    return Math.floor(n).toLocaleString("ja-JP");
  }

  // title属性用の正確な値
  function exactNum(n) {
    if (!Number.isFinite(n)) return "∞";
    return Math.floor(n).toLocaleString("ja-JP");
  }

  return {
    COLS,
    ROWS,
    WIDTH,
    HEIGHT,
    VEINS,
    isVein,
    expansionBuildingCount,
    SAVE_KEY,
    MAX_OFFLINE_SECONDS,
    DIRS,
    BUILDINGS,
    ITEMS,
    UPGRADES,
    GOALS,
    ACHIEVEMENTS,
    createState,
    normalizeState,
    buildingCost,
    upgradeCost,
    clickValue,
    itemValue,
    prestigeMultiplier,
    achievementMultiplier,
    achievementProgress,
    nextAchievementTarget,
    goalProgress,
    factoryRank,
    needsShipperWarning,
    circuitLineCount,
    coreLineCount,
    recordOpen,
    prestigeGain,
    infinityMultiplier,
    infinityRequirement,
    infinityGain,
    offlineCapSeconds,
    collectStar,
    placeBuilding,
    demolish,
    rotate,
    buyUpgrade,
    tick,
    prestige,
    infinity,
    simulateOffline,
    serialize,
    deserialize,
    checkGoals,
    checkAchievements,
    formatNum,
    exactNum,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = NemiiFactory;
}

if (typeof document !== "undefined") {
  const G = NemiiFactory;
  let state;
  let selectedTool = "belt";
  let selectedDir = 0;
  let pointerDown = false;
  let zoomed = false;
  let lastFrame = performance.now();
  let lastSave = 0;
  let lastPanelRender = 0;
  let lastRender = 0;
  let infinityArmed = false;
  let infinityArmTimer = null;
  let toastTimer = null;

  const $ = (selector) => document.querySelector(selector);
  const gridEl = $("#grid");
  const toolsEl = $("#tools");
  const upgradesEl = $("#upgrades");
  const goalsEl = $("#goals");
  const achievementsEl = $("#achievements");
  const logEl = $("#log");

  const format = G.formatNum;

  // 省略表示しつつ、正確な値をtitleで確認できるようにする
  function setNum(el, value, prefix = "", suffix = "") {
    el.textContent = `${prefix}${format(value)}${suffix}`;
    el.title = `${prefix}${G.exactNum(value)}${suffix}`;
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function save() {
    try {
      localStorage.setItem(G.SAVE_KEY, G.serialize(state));
      lastSave = Date.now();
    } catch {
      showToast("セーブできなかったよ。ブラウザの保存設定を確認してね");
    }
  }

  function load() {
    let loaded = null;
    try {
      const text = localStorage.getItem(G.SAVE_KEY);
      if (text) loaded = G.deserialize(text);
    } catch {
      loaded = null;
    }
    state = loaded || G.createState();
    G.recordOpen(state);
    if (loaded) {
      const elapsed = (Date.now() - state.lastSavedAt) / 1000;
      if (elapsed >= 60) {
        const result = G.simulateOffline(state, elapsed);
        const hours = Math.floor(result.seconds / 3600);
        const minutes = Math.floor((result.seconds % 3600) / 60);
        const timeText = hours ? `${hours}時間${minutes}分` : `${minutes}分`;
        const circuitText = result.shipped.circuit ? `、夢の回路 ${format(result.shipped.circuit)}個` : "";
        const coreText = result.shipped.core ? `、星核 ${format(result.shipped.core)}個` : "";
        const message = `おかえり、ねみ🌙 ${timeText}の間にねみい度 +${format(result.earned)}、月の歯車 ${format(result.shipped.gear)}個${circuitText}${coreText}出荷したよ${result.capped ? `（オフライン進行は最大${8 + (state.infinities || 0)}時間）` : ""}`;
        state.log.push(message);
        state.log = state.log.slice(-30);
        showToast(message);
      }
    }
    save();
  }

  function buildGrid() {
    gridEl.innerHTML = "";
    for (let y = 0; y < G.HEIGHT; y++) {
      for (let x = 0; x < G.WIDTH; x++) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cell";
        button.dataset.x = x;
        button.dataset.y = y;
        button.innerHTML = '<span class="vein-marker"></span><span class="building"></span><span class="arrow"></span><span class="item"></span>';
        button.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          pointerDown = true;
          applyTool(x, y);
        });
        button.addEventListener("pointerenter", () => {
          if (pointerDown && (selectedTool === "belt" || selectedTool === "demolish")) applyTool(x, y, true);
        });
        gridEl.appendChild(button);
      }
    }
    gridEl.addEventListener("pointermove", (event) => {
      if (!pointerDown || (selectedTool !== "belt" && selectedTool !== "demolish")) return;
      const el = document.elementFromPoint(event.clientX, event.clientY)?.closest?.(".cell");
      if (el) applyTool(Number(el.dataset.x), Number(el.dataset.y), true);
    });
    window.addEventListener("pointerup", () => { pointerDown = false; });
    window.addEventListener("pointercancel", () => { pointerDown = false; });
  }

  function applyTool(x, y, dragging = false) {
    let result;
    if (selectedTool === "demolish") result = G.demolish(state, x, y);
    else if (selectedTool === "rotate") result = G.rotate(state, x, y);
    else result = G.placeBuilding(state, x, y, selectedTool, selectedDir);
    if (!result.ok && !dragging) showToast(result.reason);
    if (result.ok) save();
    render();
  }

  function buildTools() {
    const tools = [
      ...Object.entries(G.BUILDINGS).map(([key, def]) => ({ key, label: def.name, icon: def.icon, description: def.description })),
      { key: "rotate", label: "回転", icon: "↻", description: "設備の向きを変える" },
      { key: "demolish", label: "撤去", icon: "🧹", description: "設備を撤去して半額返金" },
    ];
    toolsEl.innerHTML = "";
    for (const tool of tools) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tool";
      button.dataset.tool = tool.key;
      button.innerHTML = `<span class="tool-icon">${tool.icon}</span><span>${tool.label}</span><small></small>`;
      button.title = tool.description;
      button.addEventListener("click", () => {
        selectedTool = tool.key;
        renderTools();
      });
      toolsEl.appendChild(button);
    }
  }

  function renderTools() {
    for (const button of toolsEl.children) {
      const key = button.dataset.tool;
      button.classList.toggle("selected", key === selectedTool);
      const small = button.querySelector("small");
      if (G.BUILDINGS[key]) {
        const cost = G.buildingCost(state, key);
        small.textContent = `${format(cost)} 🌙`;
        small.title = `${G.exactNum(cost)} 🌙`;
        button.disabled = state.nemi < cost;
      } else {
        small.textContent = key === "rotate" ? "向き変更" : "半額返金";
        button.disabled = false;
      }
    }
    $("#direction-label").textContent = `向き: ${G.DIRS[selectedDir].arrow} ${G.DIRS[selectedDir].name}`;
  }

  function renderGrid() {
    const cells = gridEl.children;
    for (let i = 0; i < state.grid.length; i++) {
      const cell = state.grid[i];
      const el = cells[i];
      const x = i % G.WIDTH;
      const y = Math.floor(i / G.WIDTH);
      const vein = G.isVein(x, y);
      const expansion = x >= 8 || y >= 6;
      el.className = `cell${cell.type ? ` has-${cell.type}` : ""}${vein ? " vein" : ""}${expansion ? " expansion" : ""}`;
      el.setAttribute("aria-label", cell.type ? `${x + 1},${y + 1} ${G.BUILDINGS[cell.type].name}` : `${x + 1},${y + 1} ${vein ? "鉱脈" : "空き"}`);
      el.querySelector(".vein-marker").textContent = vein && !cell.type ? "✦" : "";
      el.querySelector(".building").textContent = cell.type ? G.BUILDINGS[cell.type].icon : "";
      const arrow = el.querySelector(".arrow");
      arrow.textContent = cell.type && cell.type !== "shipper" ? "→" : "";
      arrow.style.transform = `rotate(${cell.dir * 90}deg)`;
      const item = el.querySelector(".item");
      const heldCount = cell.type === "dreamweaver" && cell.item === "gear" ? cell.count || 1
        : cell.type === "coreforge" && cell.item === "circuit" ? cell.count || 1
        : cell.type === "coreforge" && cell.item === "core" && (cell.buffer || 0) > 0 ? cell.buffer : 0;
      item.textContent = cell.item
        ? `${G.ITEMS[cell.item].icon}${heldCount ? `×${heldCount}` : ""}`
        : "";
      item.className = `item${cell.item ? ` item-${cell.item}` : ""}${cell.phase === "processing" ? " processing" : ""}`;
    }
  }

  function renderUpgrades() {
    upgradesEl.innerHTML = "";
    for (const [key, def] of Object.entries(G.UPGRADES)) {
      const level = state.upgrades[key];
      const cost = G.upgradeCost(state, key);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "upgrade";
      button.disabled = !Number.isFinite(cost) || state.nemi < cost;
      button.innerHTML = `
        <span class="upgrade-icon">${def.icon}</span>
        <span class="upgrade-main"><strong>${def.name} Lv.${level}</strong><small>${def.description}</small></span>
        <span class="upgrade-cost">${Number.isFinite(cost) ? `${format(cost)} 🌙` : "MAX"}</span>`;
      if (Number.isFinite(cost)) button.querySelector(".upgrade-cost").title = `${G.exactNum(cost)} 🌙`;
      button.addEventListener("click", () => {
        const result = G.buyUpgrade(state, key);
        if (!result.ok) showToast(result.reason);
        else save();
        render();
      });
      upgradesEl.appendChild(button);
    }
  }

  function renderGoals() {
    goalsEl.innerHTML = "";
    for (const goal of G.GOALS) {
      const done = state.goalsClaimed.includes(goal.id);
      const li = document.createElement("li");
      li.className = done ? "done" : "";
      li.innerHTML = `<span>${done ? "✅" : "⬜"} ${goal.name}</span><strong title="+${G.exactNum(goal.reward)}">+${format(goal.reward)}</strong>`;
      goalsEl.appendChild(li);
    }
  }

  function renderAchievements() {
    const unlocked = state.achievementsUnlocked.length;
    $("#achievement-summary").textContent =
      `${unlocked} / ${G.ACHIEVEMENTS.length} 解除・生産ボーナス +${unlocked * 2}%`;
    achievementsEl.innerHTML = "";
    for (const achievement of G.ACHIEVEMENTS) {
      const progress = G.achievementProgress(state, achievement);
      const li = document.createElement("li");
      li.className = `achievement${progress.unlocked ? " unlocked" : ""}`;
      li.innerHTML = `
        <div class="achievement-head">
          <strong>${progress.unlocked ? "🏆" : "⬜"} ${achievement.name}${achievement.special ? ' <em class="special-badge">特殊</em>' : ""}</strong>
          <span title="${G.exactNum(progress.current)} / ${G.exactNum(progress.target)}">${format(progress.current)} / ${format(progress.target)}</span>
        </div>
        <small>${achievement.description}・生産 +2%</small>
        <div class="progress" aria-hidden="true"><span style="width:${Math.round(progress.ratio * 100)}%"></span></div>`;
      achievementsEl.appendChild(li);
    }
  }

  function renderGoalBanner() {
    const goal = G.goalProgress(state);
    $("#goal-banner-title").textContent =
      `目標：実績コンプリート ${goal.unlocked}/${goal.total}（${goal.percent}%）`;
    $("#goal-banner-fill").style.width = `${Math.round(goal.ratio * 100)}%`;
    const nextEl = $("#goal-banner-next");
    if (goal.next) {
      const { achievement, progress } = goal.next;
      nextEl.textContent =
        `${goal.rank}・次に狙う実績「${achievement.name}」${format(progress.current)} / ${format(progress.target)}（${Math.floor(progress.ratio * 100)}%）`;
      nextEl.title = `${achievement.name}: ${G.exactNum(progress.current)} / ${G.exactNum(progress.target)}`;
    } else {
      nextEl.textContent = `${goal.rank}・実績コンプリート達成！🏆`;
      nextEl.title = "";
    }
  }

  function render(full = true) {
    renderGoalBanner();
    setNum($("#nemi"), state.nemi);
    setNum($("#shards"), state.shards);
    setNum($("#infinity-points"), state.infinityPoints || 0);
    const multiplier = G.prestigeMultiplier(state);
    const multiplierEl = $("#multiplier");
    multiplierEl.textContent = multiplier < 1e4 ? `×${multiplier.toFixed(2)}` : `×${format(multiplier)}`;
    multiplierEl.title = `×${multiplier.toLocaleString("ja-JP", { maximumFractionDigits: 2 })}`;
    setNum($("#click-value"), G.clickValue(state), "+");
    setNum($("#shipped-gear"), state.stats.shipped.gear);
    setNum($("#shipped-circuit"), state.stats.shipped.circuit);
    setNum($("#shipped-core"), state.stats.shipped.core);
    setNum($("#earned-run"), state.stats.earnedRun);
    const gain = G.prestigeGain(state);
    setNum($("#prestige-gain"), gain);
    const prestigeTab = document.querySelector('[data-tab="prestige"]');
    if (prestigeTab) {
      prestigeTab.title = `転生（夢のかけら +${G.exactNum(gain)}）`;
      prestigeTab.setAttribute("aria-label", `転生（夢のかけら +${G.exactNum(gain)}）`);
    }
    $("#prestige-button").disabled = gain < 1;
    $("#prestige-note").textContent = gain >= 1
      ? `今転生すると夢のかけら +${format(gain)}。工場・ねみい度・強化はリセットされるよ。`
      : `この周回で ${format(state.stats.earnedRun)} / 600 稼ぐと夢のかけら1個で転生できるよ。`;
    const infRequirement = G.infinityRequirement(state);
    const infGain = G.infinityGain(state);
    const infProgress = Math.min(1, (state.stats.earnedRun || 0) / infRequirement);
    $("#infinity-condition").textContent =
      `条件: この周回で ${format(infRequirement)} 稼ぐ（今 ${format(state.stats.earnedRun)} / ${format(infRequirement)}）`;
    $("#infinity-condition").title = `条件 ${G.exactNum(infRequirement)} / 今 ${G.exactNum(state.stats.earnedRun)}`;
    $("#infinity-progress-fill").style.width = `${Math.round(infProgress * 100)}%`;
    setNum($("#infinity-gain"), infGain);
    $("#infinity-note").textContent = infGain >= 1
      ? `今インフィニティすると∞のかけら +${format(infGain)}。ねみい度・夢のかけら・転生回数・工場・強化はリセットされ、実績・生涯統計・∞のかけらは残るよ。`
      : `あと ${format(Math.max(0, infRequirement - state.stats.earnedRun))} 稼ぐとインフィニティできるよ。∞のかけら1個ごとに生産倍率×2、開始ねみい度+40。`;
    const infinityButton = $("#infinity-button");
    infinityButton.disabled = infGain < 1;
    if (infGain < 1) infinityArmed = false;
    infinityButton.textContent = infinityArmed
      ? "本当にインフィニティする？もう一度押して確定"
      : `インフィニティする（∞のかけら +${format(infGain)}）`;
    $("#infinity-status").textContent =
      `インフィニティ ${format(state.infinities || 0)}回・∞倍率 ×${format(G.infinityMultiplier(state))}・放置上限 ${8 + (state.infinities || 0)}時間`;
    $("#offline-note").textContent = `セーブはこのブラウザの localStorage に自動保存されます。オフライン進行は最大${8 + (state.infinities || 0)}時間です。`;
    $("#shipper-warning").hidden = !G.needsShipperWarning(state);
    renderGrid();
    renderTools();
    if (full) {
      renderUpgrades();
      renderGoals();
      renderAchievements();
      lastPanelRender = Date.now();
    }
    logEl.innerHTML = state.log.slice(-8).reverse().map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function frame(now) {
    const dt = Math.min(1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    if (dt > 0) G.tick(state, dt);
    // 全体再描画は100ms間隔に間引いて、数字が大きくても描画を軽くする。
    if (now - lastRender >= 100) {
      lastRender = now;
      render(Date.now() - lastPanelRender > 500);
    }
    if (Date.now() - lastSave > 2000) save();
    requestAnimationFrame(frame);
  }

  document.addEventListener("DOMContentLoaded", () => {
    load();
    buildGrid();
    buildTools();
    render();

    // タブ切替: 転生・強化・実績などをグリッドより前に置いて押しやすくする
    const tabButtons = document.querySelectorAll("[data-tab]");
    const tabPanels = document.querySelectorAll("[data-panel]");
    const selectTab = (name) => {
      tabButtons.forEach((button) => {
        const active = button.dataset.tab === name;
        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", String(active));
      });
      tabPanels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== name;
      });
    };
    tabButtons.forEach((button) => {
      button.addEventListener("click", () => selectTab(button.dataset.tab));
    });
    selectTab("factory");

    $("#goal-banner").addEventListener("click", () => selectTab("achievements"));
    $("#collect").addEventListener("click", () => {
      const amount = G.collectStar(state);
      showToast(`星を集めたよ +${format(amount)}🌙`);
      save();
      render();
    });
    $("#zoom-toggle").addEventListener("click", () => {
      zoomed = !zoomed;
      $("#grid-scroll").classList.toggle("zoomed", zoomed);
      const button = $("#zoom-toggle");
      button.textContent = zoomed ? "全体表示" : "拡大表示";
      button.setAttribute("aria-pressed", String(zoomed));
    });
    $("#direction").addEventListener("click", () => {
      selectedDir = (selectedDir + 1) % 4;
      renderTools();
    });
    $("#prestige-button").addEventListener("click", () => {
      const gain = G.prestigeGain(state);
      if (gain < 1) return;
      if (!window.confirm(`転生して夢のかけらを${format(gain)}個得る？ 工場・ねみい度・強化はリセットされるよ。`)) return;
      const result = G.prestige(state);
      showToast(result.ok ? `転生完了！夢のかけら +${format(result.gain)}🌙` : result.reason);
      save();
      render();
    });
    $("#infinity-button").addEventListener("click", () => {
      const gain = G.infinityGain(state);
      if (gain < 1) return;
      if (!infinityArmed) {
        infinityArmed = true;
        clearTimeout(infinityArmTimer);
        infinityArmTimer = setTimeout(() => { infinityArmed = false; render(); }, 5000);
        render();
        return;
      }
      clearTimeout(infinityArmTimer);
      infinityArmed = false;
      const result = G.infinity(state);
      showToast(result.ok ? `インフィニティ完了！∞のかけら +${format(result.gain)}♾️` : result.reason);
      save();
      render();
    });
    $("#reset-button").addEventListener("click", () => {
      if (!window.confirm("セーブを全部消して最初から始める？ 夢のかけらも消えるよ。")) return;
      state = G.createState();
      save();
      render();
      showToast("最初から始めたよ🌙");
    });
    $("#help-button").addEventListener("click", () => $("#help").showModal());
    $("#help-close").addEventListener("click", () => $("#help").close());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) save();
      lastFrame = performance.now();
    });
    window.addEventListener("beforeunload", save);
    requestAnimationFrame(frame);
  });
}
