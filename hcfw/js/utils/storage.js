// ============================================
// 本地存储封装 - 单机版核心,纯 wx.setStorageSync
// 提供浏览器 fallback,方便非微信环境调试
// ============================================

const hasWx = typeof wx !== 'undefined' && wx.setStorageSync;

function setItem(key, value) {
  const str = JSON.stringify(value);
  if (hasWx) {
    wx.setStorageSync(key, str);
  } else if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, str);
  }
}

function getItem(key, defaultValue) {
  let str;
  if (hasWx) {
    str = wx.getStorageSync(key);
  } else if (typeof localStorage !== 'undefined') {
    str = localStorage.getItem(key);
  }
  if (!str) return defaultValue;
  try {
    return JSON.parse(str);
  } catch (e) {
    return defaultValue;
  }
}

const KEYS = {
  BEST_SCORE: 'best_score',
  COINS: 'coins',
  UNLOCKED_THEMES: 'unlocked_themes',
  CURRENT_THEME: 'current_theme',
  LAST_COIN_GAIN: 'last_coin_gain',
  LAST_QUIT_TIME: 'last_quit_time',
  SOUND_ON: 'sound_on',
};

export default {
  KEYS,

  getBestScore() { return getItem(KEYS.BEST_SCORE, 0); },
  setBestScore(v) { setItem(KEYS.BEST_SCORE, v); },

  getCoins() { return getItem(KEYS.COINS, 0); },
  setCoins(v) { setItem(KEYS.COINS, v); },
  addCoins(v) { setItem(KEYS.COINS, this.getCoins() + v); },

  getUnlockedThemes() { return getItem(KEYS.UNLOCKED_THEMES, ['blocks']); },
  unlockTheme(id) {
    const list = this.getUnlockedThemes();
    if (!list.includes(id)) { list.push(id); setItem(KEYS.UNLOCKED_THEMES, list); }
  },

  getCurrentTheme() { return getItem(KEYS.CURRENT_THEME, 'blocks'); },
  setCurrentTheme(id) { setItem(KEYS.CURRENT_THEME, id); },

  getLastCoinGain() { return getItem(KEYS.LAST_COIN_GAIN, 0); },
  setLastCoinGain(v) { setItem(KEYS.LAST_COIN_GAIN, v); },

  getLastQuitTime() { return getItem(KEYS.LAST_QUIT_TIME, 0); },
  setLastQuitTime(v) { setItem(KEYS.LAST_QUIT_TIME, v); },

  getSoundOn() { return getItem(KEYS.SOUND_ON, true); },
  setSoundOn(v) { setItem(KEYS.SOUND_ON, v); },
};
