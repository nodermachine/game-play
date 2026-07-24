// ============================================
// 棋盘核心逻辑 - 纯逻辑,不含渲染,方便单测与移植
// 物品按列下落,落到列底或叠在已有物品之上;
// 同列相邻同级自动合并并触发连锁。
// ============================================

import { BOARD, LEVEL_SCORE, comboMultiplier, dropTable } from '../config/balance.js';

export default class Board {
  constructor() {
    this.cols = BOARD.COLS;
    this.rows = BOARD.ROWS;
    // grid[col] = [底部->顶部] 的等级数组,长度即该列高度
    this.grid = Array.from({ length: this.cols }, () => []);
    this.score = 0;
    this.maxLevel = 1;
    this.gameOver = false;
  }

  // 随机生成一个掉落物等级
  rollDrop() {
    const table = dropTable(this.maxLevel);
    const total = table.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [lvl, w] of table) {
      if (r < w) return lvl;
      r -= w;
    }
    return table[0][0];
  }

  // 在指定列投放一个等级,返回本次产生的事件(用于渲染动画)
  drop(col, level) {
    if (this.gameOver) return null;
    if (col < 0 || col >= this.cols) return null;
    if (this.grid[col].length >= this.rows) return null; // 该列已满,投放无效

    this.grid[col].push(level);
    const events = this.resolveMerges(col);

    // 投放结束后检查是否有列溢出
    if (this.grid.some(c => c.length > this.rows)) {
      this.gameOver = true;
    } else if (this.grid.every(c => c.length >= this.rows)) {
      // 全满且无可合并 -> 结束
      if (!this.hasAnyMerge()) this.gameOver = true;
    }
    return events;
  }

  // 处理某列顶部新落子引发的连锁合并
  resolveMerges(col) {
    const events = [];
    let combo = 0;
    let curCol = col;

    while (true) {
      const stack = this.grid[curCol];
      if (stack.length < 2) break;
      const topIdx = stack.length - 1;
      if (stack[topIdx] !== stack[topIdx - 1]) break;

      // 合并:两个同级 -> 高一级
      const newLevel = stack[topIdx] + 1;
      stack.splice(topIdx - 1, 2, newLevel);
      combo += 1;

      const gained = Math.floor(LEVEL_SCORE[newLevel] * comboMultiplier(combo));
      this.score += gained;
      if (newLevel > this.maxLevel) this.maxLevel = newLevel;

      events.push({ type: 'merge', col: curCol, level: newLevel, combo, gained });
      // 合并后继续在同列检查(新物品可能与下方再次同级)
    }
    return events;
  }

  // 棋盘上是否存在任何可合并对(用于全满判定)
  hasAnyMerge() {
    for (const stack of this.grid) {
      for (let i = 1; i < stack.length; i++) {
        if (stack[i] === stack[i - 1]) return true;
      }
    }
    return false;
  }

  // 复活:清除每列底部以上的一半高度
  revive() {
    for (let c = 0; c < this.cols; c++) {
      const keep = Math.floor(this.grid[c].length / 2);
      this.grid[c] = this.grid[c].slice(0, keep);
    }
    this.gameOver = false;
  }

  reset() {
    this.grid = Array.from({ length: this.cols }, () => []);
    this.score = 0;
    this.maxLevel = 1;
    this.gameOver = false;
  }
}
