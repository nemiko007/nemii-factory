"use strict";

/*
 * ねみい工場（単体版）
 * サーバー不要。セーブはブラウザの localStorage に保存されます。
 * Muse内のアプリ版とはセーブデータを共有しません。
 */

const NemiiFactory = (() => {
  const WIDTH = 8;
  const HEIGHT = 6;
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
    shipper: { name: "出荷ポスト", icon: "📦", baseCost: 25, description: "素材を出荷してねみい度に" },
  };

  const ITEMS = {
    dust: { name: "星くず", icon: "✦", value: 1 },
    ingot: { name: "星インゴット", icon: "▬", value: 4 },
    gear: { name: "月の歯車", icon: "⚙", value: 20 },
  };

  const UPGRADES = {
    click: { name: "星集め強化", icon: "⭐", baseCost: 20, max: 30, description: "クリックで得るねみい度 +1" },
    miner: { name: "採掘速度", icon: "⛏️", baseCost: 35, max: 30, description: "採掘機の速度 +25%" },
    belt: { name: "ベルト速度", icon: "💨", baseCost: 30, max: 30, description: "ベルトと出荷の速度 +25%" },
    process: { name: "加工速度", icon: "🔥", baseCost: 60, max: 30, description: "炉・組み立て機の速度 +25%" },
    value: { name: "出荷ボーナス", icon: "🌙", baseCost: 80, max: 30, description: "出荷で得るねみい度 +25%" },
  };

  const GOALS = [
    { id: "click10", name: "星を10回集める", reward: 15, check: (s) => s.stats.clicks >= 10 },
    { id: "place1", name: "設備を1つ置く", reward: 25, check: (s) => s.stats.placed >= 1 },
    { id: "upgrade1", name: "アップグレードを1つ買う", reward: 40, check: (s) => totalUpgradeLevels(s) >= 1 },
    { id: "gear10", name: "月の歯車を10個出荷する", reward: 100, check: (s) => s.stats.shipped.gear >= 10 },
    { id: "earn1000", name: "この周回でねみい度を1,000稼ぐ", reward: 200, check: (s) => s.stats.earnedRun >= 1000 },
    { id: "prestige1", name: "転生する", reward: 100, check: (s) => s.stats.prestiges >= 1 },
  ];

  function emptyCell() {
    return { type: null, dir: 0, item: null, timer: 0, phase: "idle" };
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
    cell.timer = 0;
    cell.phase = "idle";
  }

  function createState(now = Date.now()) {
    const state = {
      version: 1,
      nemi: 10,
      shards: 0,
      grid: Array.from({ length: WIDTH * HEIGHT }, emptyCell),
      upgrades: { click: 0, miner: 0, belt: 0, process: 0, value: 0 },
      goalsClaimed: [],
      stats: {
        clicks: 0,
        placed: 0,
        shipped: { dust: 0, ingot: 0, gear: 0 },
        earnedRun: 0,
        earnedTotal: 0,
        prestiges: 0,
      },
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
    state.upgrades = { ...base.upgrades, ...(raw.upgrades || {}) };
    for (const key of Object.keys(UPGRADES)) {
      state.upgrades[key] = clampInt(state.upgrades[key], 0, UPGRADES[key].max);
    }
    state.goalsClaimed = Array.isArray(raw.goalsClaimed) ? raw.goalsClaimed.filter((id) => GOALS.some((g) => g.id === id)) : [];
    state.stats = {
      ...base.stats,
      ...(raw.stats || {}),
      shipped: { ...base.stats.shipped, ...((raw.stats && raw.stats.shipped) || {}) },
    };
    state.log = Array.isArray(raw.log) ? raw.log.slice(-30).map(String) : base.log;
    state.lastSavedAt = finiteOr(raw.lastSavedAt, now);

    if (!Array.isArray(raw.grid) || raw.grid.length !== WIDTH * HEIGHT) {
      state.grid = base.grid;
    } else {
      state.grid = raw.grid.map((cell) => {
        if (!cell || !BUILDINGS[cell.type]) return emptyCell();
        return {
          type: cell.type,
          dir: clampInt(cell.dir, 0, 3),
          item: ITEMS[cell.item] ? cell.item : null,
          timer: Math.max(0, finiteOr(cell.timer, 0)),
          phase: ["idle", "processing", "done"].includes(cell.phase) ? cell.phase : "idle",
        };
      });
    }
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

  function speedMultiplier(state, kind) {
    return (1 + state.upgrades[kind] * 0.25) * prestigeMultiplier(state);
  }

  function buildingCount(state, type) {
    return state.grid.filter((cell) => cell.type === type).length;
  }

  function buildingCost(state, type) {
    const def = BUILDINGS[type];
    if (!def) return Infinity;
    const count = buildingCount(state, type);
    const initialCounts = { miner: 1, belt: 3, furnace: 1, assembler: 1, shipper: 1 };
    // 初期設備ぶんを差し引いて、最初の増設を買いやすくする。
    const exponent = Math.max(0, count - (initialCounts[type] || 0));
    return Math.ceil(def.baseCost * Math.pow(1.35, exponent));
  }

  function upgradeCost(state, key) {
    const def = UPGRADES[key];
    if (!def || state.upgrades[key] >= def.max) return Infinity;
    return Math.ceil(def.baseCost * Math.pow(1.65, state.upgrades[key]));
  }

  function clickValue(state) {
    return (1 + state.upgrades.click) * prestigeMultiplier(state);
  }

  function itemValue(state, kind) {
    return ITEMS[kind].value * (1 + state.upgrades.value * 0.25) * prestigeMultiplier(state);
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

  function collectStar(state) {
    const amount = clickValue(state);
    state.stats.clicks += 1;
    earn(state, amount);
    checkGoals(state);
    return amount;
  }

  function placeBuilding(state, x, y, type, dir = 0) {
    const cell = cellAt(state, x, y);
    if (!cell || cell.type || !BUILDINGS[type]) return { ok: false, reason: "置けない場所だよ" };
    const cost = buildingCost(state, type);
    if (state.nemi < cost) return { ok: false, reason: `ねみい度が ${Math.ceil(cost - state.nemi)} 足りないよ` };
    state.nemi -= cost;
    cell.type = type;
    cell.dir = clampInt(dir, 0, 3);
    cell.item = null;
    cell.timer = 0;
    cell.phase = "idle";
    state.stats.placed += 1;
    addLog(state, `${BUILDINGS[type].name}を置いたよ（-${cost}）`);
    checkGoals(state);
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
    addLog(state, `${UPGRADES[key].name}を Lv.${state.upgrades[key]} にしたよ`);
    checkGoals(state);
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

  function canAccept(cell, kind) {
    if (!cell || !cell.type || cell.item) return false;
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
      shipper: 0.4 / speedMultiplier(state, "belt"),
    };
  }

  function tick(state, dtSeconds) {
    let remaining = Math.max(0, finiteOr(dtSeconds, 0));
    // 大きな経過時間でもアイテムが1ステップで何マスも進まないよう分割する。
    while (remaining > 0) {
      const step = Math.min(remaining, remaining > 60 ? 1 : 0.25);
      tickStep(state, step);
      remaining -= step;
    }
    checkGoals(state);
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
          cell.timer = 0;
          cell.phase = "idle";
          continue;
        }

        if (cell.type === "belt") {
          cell.timer += dt;
          if (cell.timer >= d.belt) {
            const target = frontCell(state, x, y, cell.dir);
            if (canAccept(target, cell.item)) moves.push({ from: cell, to: target, kind: cell.item });
            else cell.timer = d.belt;
          }
        } else if (cell.type === "furnace" || cell.type === "assembler") {
          const input = cell.type === "furnace" ? "dust" : "ingot";
          const output = cell.type === "furnace" ? "ingot" : "gear";
          if (cell.item === input && cell.phase !== "done") {
            cell.phase = "processing";
            cell.timer += dt;
            if (cell.timer >= d[cell.type]) {
              cell.item = output;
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
        move.from.timer = 0;
        move.from.phase = "idle";
      }
      move.to.item = move.kind;
      move.to.timer = 0;
      move.to.phase = move.to.type === "furnace" || move.to.type === "assembler" ? "processing" : "idle";
    }

    for (const cell of shipments) {
      if (!cell.item) continue;
      const kind = cell.item;
      const amount = itemValue(state, kind);
      state.stats.shipped[kind] += 1;
      earn(state, amount);
      cell.item = null;
      cell.timer = 0;
      cell.phase = "idle";
    }
  }

  function prestigeGain(state) {
    return Math.floor(Math.sqrt(state.stats.earnedRun / 600));
  }

  function prestige(state, now = Date.now()) {
    const gain = prestigeGain(state);
    if (gain < 1) return { ok: false, gain: 0, reason: "夢のかけらを1個得るには、この周回で600稼ぐ必要があるよ" };
    const kept = {
      shards: state.shards + gain,
      earnedTotal: state.stats.earnedTotal,
      prestiges: state.stats.prestiges + 1,
      goalsClaimed: state.goalsClaimed.filter((id) => id === "prestige1"),
    };
    const fresh = createState(now);
    fresh.shards = kept.shards;
    fresh.stats.earnedTotal = kept.earnedTotal;
    fresh.stats.prestiges = kept.prestiges;
    fresh.goalsClaimed = kept.goalsClaimed;
    fresh.log = [`転生したよ。夢のかけら +${gain}、永久倍率 ×${prestigeMultiplier(fresh).toFixed(2)}🌙`];
    Object.assign(state, fresh);
    checkGoals(state);
    return { ok: true, gain, multiplier: prestigeMultiplier(state) };
  }

  function simulateOffline(state, elapsedSeconds) {
    const seconds = Math.min(MAX_OFFLINE_SECONDS, Math.max(0, finiteOr(elapsedSeconds, 0)));
    const beforeEarned = state.stats.earnedTotal;
    const beforeShipped = { ...state.stats.shipped };
    tick(state, seconds);
    return {
      seconds,
      capped: elapsedSeconds > MAX_OFFLINE_SECONDS,
      earned: state.stats.earnedTotal - beforeEarned,
      shipped: {
        dust: state.stats.shipped.dust - beforeShipped.dust,
        ingot: state.stats.shipped.ingot - beforeShipped.ingot,
        gear: state.stats.shipped.gear - beforeShipped.gear,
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

  return {
    WIDTH,
    HEIGHT,
    SAVE_KEY,
    MAX_OFFLINE_SECONDS,
    DIRS,
    BUILDINGS,
    ITEMS,
    UPGRADES,
    GOALS,
    createState,
    normalizeState,
    buildingCost,
    upgradeCost,
    clickValue,
    itemValue,
    prestigeMultiplier,
    prestigeGain,
    collectStar,
    placeBuilding,
    demolish,
    rotate,
    buyUpgrade,
    tick,
    prestige,
    simulateOffline,
    serialize,
    deserialize,
    checkGoals,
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
  let lastFrame = performance.now();
  let lastSave = 0;
  let lastPanelRender = 0;
  let toastTimer = null;

  const $ = (selector) => document.querySelector(selector);
  const gridEl = $("#grid");
  const toolsEl = $("#tools");
  const upgradesEl = $("#upgrades");
  const goalsEl = $("#goals");
  const logEl = $("#log");

  function format(n) {
    if (!Number.isFinite(n)) return "∞";
    if (Math.abs(n) >= 1e12) return `${(n / 1e12).toFixed(2)}兆`;
    if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(2)}億`;
    if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(2)}万`;
    return Math.floor(n).toLocaleString("ja-JP");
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
    if (loaded) {
      const elapsed = (Date.now() - state.lastSavedAt) / 1000;
      if (elapsed >= 60) {
        const result = G.simulateOffline(state, elapsed);
        const hours = Math.floor(result.seconds / 3600);
        const minutes = Math.floor((result.seconds % 3600) / 60);
        const timeText = hours ? `${hours}時間${minutes}分` : `${minutes}分`;
        const message = `おかえり、ねみ🌙 ${timeText}の間にねみい度 +${format(result.earned)}、月の歯車 ${result.shipped.gear}個出荷したよ${result.capped ? "（オフライン進行は最大8時間）" : ""}`;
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
        button.innerHTML = '<span class="building"></span><span class="arrow"></span><span class="item"></span>';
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
      el.className = `cell${cell.type ? ` has-${cell.type}` : ""}`;
      el.setAttribute("aria-label", cell.type ? `${x + 1},${y + 1} ${G.BUILDINGS[cell.type].name}` : `${x + 1},${y + 1} 空き`);
      el.querySelector(".building").textContent = cell.type ? G.BUILDINGS[cell.type].icon : "";
      const arrow = el.querySelector(".arrow");
      arrow.textContent = cell.type && cell.type !== "shipper" ? "→" : "";
      arrow.style.transform = `rotate(${cell.dir * 90}deg)`;
      const item = el.querySelector(".item");
      item.textContent = cell.item ? G.ITEMS[cell.item].icon : "";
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
      li.innerHTML = `<span>${done ? "✅" : "⬜"} ${goal.name}</span><strong>+${goal.reward}</strong>`;
      goalsEl.appendChild(li);
    }
  }

  function render(full = true) {
    $("#nemi").textContent = format(state.nemi);
    $("#shards").textContent = format(state.shards);
    $("#multiplier").textContent = `×${G.prestigeMultiplier(state).toFixed(2)}`;
    $("#click-value").textContent = `+${format(G.clickValue(state))}`;
    $("#shipped-gear").textContent = format(state.stats.shipped.gear);
    $("#earned-run").textContent = format(state.stats.earnedRun);
    const gain = G.prestigeGain(state);
    $("#prestige-gain").textContent = gain;
    $("#prestige-button").disabled = gain < 1;
    $("#prestige-note").textContent = gain >= 1
      ? `今転生すると夢のかけら +${gain}。工場・ねみい度・強化はリセットされるよ。`
      : `この周回で ${format(state.stats.earnedRun)} / 600 稼ぐと夢のかけら1個で転生できるよ。`;
    renderGrid();
    renderTools();
    if (full) {
      renderUpgrades();
      renderGoals();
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
    render(Date.now() - lastPanelRender > 500);
    if (Date.now() - lastSave > 2000) save();
    requestAnimationFrame(frame);
  }

  document.addEventListener("DOMContentLoaded", () => {
    load();
    buildGrid();
    buildTools();
    render();

    $("#collect").addEventListener("click", () => {
      const amount = G.collectStar(state);
      showToast(`星を集めたよ +${format(amount)}🌙`);
      save();
      render();
    });
    $("#direction").addEventListener("click", () => {
      selectedDir = (selectedDir + 1) % 4;
      renderTools();
    });
    $("#prestige-button").addEventListener("click", () => {
      const gain = G.prestigeGain(state);
      if (gain < 1) return;
      if (!window.confirm(`転生して夢のかけらを${gain}個得る？ 工場・ねみい度・強化はリセットされるよ。`)) return;
      const result = G.prestige(state);
      showToast(result.ok ? `転生完了！夢のかけら +${result.gain}🌙` : result.reason);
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
