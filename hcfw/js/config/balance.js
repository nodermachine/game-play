// ============================================
// 数值配置 - 所有可调参数集中此处,禁止散落硬编码
// ============================================

export const BOARD = {
  COLS: 5,
  ROWS: 7,
};

// 等级基础分值 Lv1 ~ Lv12
export const LEVEL_SCORE = [0, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

// combo 连锁倍率
export function comboMultiplier(combo) {
  if (combo <= 1) return 1;
  if (combo === 2) return 1.5;
  if (combo === 3) return 2;
  return 3;
}

// 掉落概率:根据当前最高合成等级返回 [等级, 权重] 列表
export function dropTable(maxLevel) {
  if (maxLevel <= 4) {
    return [[1, 70], [2, 30]];
  } else if (maxLevel <= 7) {
    return [[1, 50], [2, 35], [3, 15]];
  } else {
    return [[2, 50], [3, 35], [4, 15]];
  }
}

// 金币换算
export function scoreToCoin(score) {
  return Math.floor(score / 10);
}

// 金币复活价格：基础 50 + 分数/30，封顶 500
export function reviveCost(score) {
  const cost = 50 + Math.floor(score / 30);
  return Math.min(cost, 500);
}

// 离线收益:最近一局金币 × 系数 × 小时(封顶8h)
export const OFFLINE = {
  RATE: 0.1,
  MAX_HOURS: 8,
};

// 主题:每套 12 级,色板风格要有明显差异
export const THEMES = [
  {
    id: 'blocks',
    name: '🟦 经典方块',
    price: 0,
    // 鲜亮对比色系
    colors: ['#888', '#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#1abc9c',
             '#3498db', '#9b59b6', '#e91e63', '#00bcd4', '#8bc34a', '#ff5722', '#6c5ce7'],
    icons: null, // 纯数字
  },
  {
    id: 'fruits',
    name: '🍓 缤纷水果',
    price: 500,
    // 暖色调/果汁感柔和色系
    colors: ['#ccc', '#ff6b6b', '#ffa502', '#ffd93d', '#6bcb77', '#ff9a76',
             '#c56cf0', '#ffb8b8', '#f368e0', '#ff9ff3', '#48dbfb', '#feca57', '#ff6348'],
    icons: ['', '🍒', '🍊', '🍋', '🍎', '🥝', '🍇', '🍓', '🍑', '🍍', '🥭', '🍉', '🫐'],
  },
  {
    id: 'gems',
    name: '💎 璀璨宝石',
    price: 1500,
    // 深邃宝石色调：暗底高饱和
    colors: ['#444', '#9b2335', '#c45100', '#b8860b', '#1e6f50', '#0e4d6e',
             '#2a0a4a', '#6b1d5e', '#8b0000', '#003366', '#1a3a2a', '#4a0e4e', '#1c1c2e'],
    icons: ['', '🔮', '🪨', '🟠', '🟡', '💚', '🔵', '🟣', '❤️‍🔥', '🌑', '🪩', '💎', '👑'],
  },
  {
    id: 'animals',
    name: '🐾 萌趣动物',
    price: 800,
    // 自然/草地/森林色系
    colors: ['#999', '#f0a04b', '#7fbc8c', '#5dade2', '#f7dc6f', '#e88d72',
             '#a58fd0', '#82c4c3', '#e6a8d7', '#c0d860', '#ffab76', '#66d9e8', '#b8e986'],
    icons: ['', '🐣', '🐸', '🐱', '🐶', '🦊', '🐼', '🦁', '🐯', '🦄', '🐲', '🦅', '🐉'],
  },
];

// 广告频控(单机版仅保留逻辑桩,真机接入时用)
export const AD = {
  INTERSTITIAL_EVERY_N_ROUNDS: 3,
  INTERSTITIAL_MIN_INTERVAL_SEC: 90,
};
