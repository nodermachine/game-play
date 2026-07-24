// ============================================
// 游戏主类 - Canvas 渲染 + 输入 + 场景管理
// 单机版:仅本地存储,无任何网络/数据库依赖
// 场景:menu(主菜单) / playing(游戏中) / over(结算) / shop(主题)
// ============================================

import Board from './board.js';
import storage from '../utils/storage.js';
import sound from '../utils/sound.js';
import { THEMES, scoreToCoin, OFFLINE, reviveCost } from '../config/balance.js';

export default class Game {
  constructor() {
    // 微信小游戏 / 浏览器双兼容地拿 canvas
    if (typeof wx !== 'undefined' && wx.createCanvas) {
      this.canvas = wx.createCanvas();
      const info = wx.getSystemInfoSync();
      this.W = info.windowWidth;
      this.H = info.windowHeight;
      this.dpr = info.pixelRatio || 1;
    } else {
      this.canvas = document.getElementById('gameCanvas') || document.createElement('canvas');
      this.W = 375;
      this.H = 667;
      this.dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    }
    // 高清适配：canvas 物理像素 = 逻辑像素 × dpr，再用 ctx.scale 缩放,这样绘制坐标仍按逻辑像素写
    this.canvas.width = this.W * this.dpr;
    this.canvas.height = this.H * this.dpr;
    if (this.canvas.style) {
      this.canvas.style.width = this.W + 'px';
      this.canvas.style.height = this.H + 'px';
    }
    this.ctx = this.canvas.getContext('2d');
    this.ctx.scale(this.dpr, this.dpr);

    this.board = new Board();
    this.scene = 'menu';
    this.reviveUsed = false;
    this.shareReviveUsed = false; // 分享复活每局限1次

    // 棋盘绘制区域
    this.padding = 16;
    this.boardTop = 140;
    this.cellSize = Math.min(
      (this.W - this.padding * 2) / this.board.cols,
      (this.H - this.boardTop - 100) / this.board.rows
    );
    this.boardW = this.cellSize * this.board.cols;
    this.boardLeft = (this.W - this.boardW) / 2;

    this.nextLevel = this.board.rollDrop();
    this.particles = [];
    this.dropAnim = null; // 掉落动画状态
    this.scorePopups = []; // 得分飘字
    this.frameCount = 0; // 帧计数（用于动画）

    this.bindInput();
    this.bindLifecycle();
    this.bindShare();
    this.checkOfflineReward();
  }

  // ---------- 生命周期(退出/隐藏时保存时间戳) ----------
  bindLifecycle() {
    if (typeof wx !== 'undefined' && wx.onHide) {
      wx.onHide(() => this.saveQuitTime());
    } else if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.saveQuitTime();
      });
      window.addEventListener('beforeunload', () => this.saveQuitTime());
    }
  }

  // ---------- 离线收益(本地时间戳实现) ----------
  checkOfflineReward() {
    const last = storage.getLastQuitTime();
    if (!last) return;
    const hours = Math.min((Date.now() - last) / 3600000, OFFLINE.MAX_HOURS);
    const gain = Math.floor(storage.getLastCoinGain() * OFFLINE.RATE * hours);
    if (gain > 0) {
      storage.addCoins(gain);
      this.offlineToast = `离线收益 +${gain} 金币`;
      setTimeout(() => { this.offlineToast = null; }, 2500);
    }
  }

  saveQuitTime() {
    storage.setLastQuitTime(Date.now());
  }

  // ---------- 全局分享配置 ----------
  bindShare() {
    if (typeof wx === 'undefined') return;
    // 显示右上角胶囊里的"转发给朋友"
    if (wx.showShareMenu) {
      wx.showShareMenu({ withShareTicket: false });
    }
    // 用户从胶囊点"转发给朋友"时,使用此分享文案
    if (wx.onShareAppMessage) {
      wx.onShareAppMessage(() => ({
        title: '富翁成长记:简单上瘾的方块合成游戏,来比比谁分高?',
        imageUrl: '',
        query: 'from=menu_share',
      }));
    }
  }

  // ---------- 输入 ----------
  bindInput() {
    const handler = (x, y) => this.onTap(x, y);
    if (typeof wx !== 'undefined' && wx.onTouchStart) {
      wx.onTouchStart((e) => {
        const t = e.touches[0];
        handler(t.clientX, t.clientY);
      });
    } else {
      this.canvas.addEventListener('click', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        handler(e.clientX - rect.left, e.clientY - rect.top);
      });
    }
  }

  onTap(x, y) {
    if (this.scene === 'menu') {
      // 开始按钮区域
      if (this.inRect(x, y, this.W / 2 - 90, 360, 180, 56)) { sound.tap(); this.startGame(); }
      // 皮肤商店
      if (this.inRect(x, y, this.W / 2 - 90, 435, 180, 48)) { sound.tap(); this.scene = 'shop'; }
      // 音效开关
      if (this.inRect(x, y, this.W / 2 - 60, 502, 120, 38)) {
        storage.setSoundOn(!storage.getSoundOn());
      }
    } else if (this.scene === 'playing') {
      // 点击某列投放
      const col = Math.floor((x - this.boardLeft) / this.cellSize);
      if (col >= 0 && col < this.board.cols && y > this.boardTop) {
        this.placeDrop(col);
      }
    } else if (this.scene === 'over') {
      // 结算卡片坐标
      const cardH = 420;
      const cardY = (this.H - cardH) / 2 - 10;
      const btnX = this.W / 2 - 90;
      // 复活
      if (!this.reviveUsed && this.inRect(x, y, btnX, cardY + 250, 180, 44)) {
        const cost = reviveCost(this.board.score);
        const canAfford = storage.getCoins() >= cost;
        if (canAfford) {
          this.doRevive();
        } else if (!this.shareReviveUsed) {
          this.doShareRevive();
        } else {
          // 金币不足且分享已用
          this.overToast = `金币不足！需要 ${cost} 💰`;
          setTimeout(() => { this.overToast = null; }, 2000);
        }
      }
      // 再来一局
      if (this.inRect(x, y, btnX, cardY + 308, 180, 44)) this.startGame();
      // 返回
      if (this.inRect(x, y, this.W / 2 - 50, cardY + 370, 100, 36)) this.toMenu();
    } else if (this.scene === 'shop') {
      // 主题项点击
      THEMES.forEach((t, i) => {
        if (this.inRect(x, y, 24, 125 + i * 95, this.W - 48, 86)) this.onThemeTap(t);
      });
      // 返回
      if (this.inRect(x, y, this.W / 2 - 60, this.H - 70, 120, 42)) this.scene = 'menu';
    }
  }

  inRect(x, y, rx, ry, rw, rh) {
    return x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
  }

  // ---------- 游戏流程 ----------
  startGame() {
    this.board.reset();
    this.nextLevel = this.board.rollDrop();
    this.reviveUsed = false;
    this.shareReviveUsed = false;
    this.scene = 'playing';
    this.resetDropTimer();
  }

  // ---------- 倒计时(5秒未操作自动投放) ----------
  resetDropTimer() {
    this.dropDeadline = Date.now() + 5000;
  }

  checkDropTimer() {
    // 动画中、游戏结束不执行
    if (this.dropAnim || this.board.gameOver || this.scene !== 'playing') return;
    const remaining = this.dropDeadline - Date.now();
    if (remaining <= 0) {
      this.autoDropRandom();
    } else if (remaining <= 2000) {
      // 最后2秒每秒 tick 一次(通过帧计数节流,约每60帧响一次)
      if (this.frameCount % 60 === 0) sound.tick();
    }
  }

  autoDropRandom() {
    // 找出未满的列
    const available = [];
    for (let c = 0; c < this.board.cols; c++) {
      if (this.board.grid[c].length < this.board.rows) available.push(c);
    }
    if (available.length === 0) return;
    const col = available[Math.floor(Math.random() * available.length)];
    this.placeDrop(col);
  }

  placeDrop(col) {
    if (this.dropAnim) return; // 动画中不可再投放
    if (col < 0 || col >= this.board.cols) return;
    if (this.board.grid[col].length >= this.board.rows) return;

    // 启动掉落动画
    const targetRow = this.board.grid[col].length; // 即将落到的行
    const startY = this.boardTop - this.cellSize;
    const endY = this.boardTop + (this.board.rows - 1 - targetRow) * this.cellSize;
    this.dropAnim = {
      col,
      level: this.nextLevel,
      y: startY,
      endY,
      speed: 18,
    };
    // 重置倒计时(下一次投放的倒计时在动画结束后重启)
  }

  updateDropAnim() {
    if (!this.dropAnim) return;
    const anim = this.dropAnim;
    anim.y += anim.speed;
    anim.speed += 2; // 加速下落

    if (anim.y >= anim.endY) {
      // 动画结束,执行真正的逻辑投放
      anim.y = anim.endY;
      sound.drop();
      const events = this.board.drop(anim.col, anim.level);
      if (events && events.length > 0) {
        events.forEach(ev => {
          this.spawnParticles(ev.col, ev.level);
          this.spawnScorePopup(ev.col, ev.gained, ev.combo);
          if (ev.combo > 1) {
            sound.combo(ev.combo);
          } else {
            sound.merge(ev.level);
          }
        });
      }
      this.nextLevel = this.board.rollDrop();
      this.dropAnim = null;
      this.resetDropTimer(); // 落地后重启倒计时

      if (this.board.gameOver) {
        sound.gameOver();
        this.settle();
      }
    }
  }

  settle() {
    const score = this.board.score;
    this.isNewRecord = score > storage.getBestScore();
    if (this.isNewRecord) storage.setBestScore(score);
    const coin = scoreToCoin(score);
    storage.addCoins(coin);
    storage.setLastCoinGain(coin);
    this.lastCoinGain = coin;
    this.scene = 'over';
  }

  doRevive() {
    const cost = reviveCost(this.board.score);
    const coins = storage.getCoins();
    if (coins < cost) {
      // 金币不足时不再走金币复活,UI 上会显示分享按钮,这里兜底提示
      this.overToast = `金币不足！需要 ${cost} 💰`;
      setTimeout(() => { this.overToast = null; }, 2000);
      return;
    }
    // 扣金币复活
    storage.setCoins(coins - cost);
    this.reviveUsed = true;
    this.board.revive();
    this.scene = 'playing';
    this.resetDropTimer();
    sound.revive();
  }

  // 分享给好友复活（每局限1次）
  doShareRevive() {
    if (this.shareReviveUsed || this.reviveUsed) return;

    const onShared = () => {
      this.shareReviveUsed = true;
      this.reviveUsed = true;
      this.board.revive();
      this.scene = 'playing';
      this.resetDropTimer();
      sound.revive();
      this.overToast = '复活成功！感谢分享 🎉';
      setTimeout(() => { this.overToast = null; }, 1800);
    };

    // 微信小游戏环境：调起转发面板。微信不提供准确的成功回调,行业惯例:调起即奖励
    if (typeof wx !== 'undefined' && wx.shareAppMessage) {
      wx.shareAppMessage({
        title: `我在富翁成长记拿了 ${this.board.score} 分,你能超过我吗?`,
        imageUrl: '', // 可选:自定义分享封面图(建议 5:4)
        query: `from=share_revive&score=${this.board.score}`,
      });
      // 调起后立即给奖励
      onShared();
    } else {
      // 浏览器调试:直接给奖励
      onShared();
    }
  }

  toMenu() {
    this.saveQuitTime();
    this.scene = 'menu';
  }

  onThemeTap(theme) {
    const unlocked = storage.getUnlockedThemes();
    if (unlocked.includes(theme.id)) {
      storage.setCurrentTheme(theme.id);
      sound.tap();
    } else if (storage.getCoins() >= theme.price) {
      storage.setCoins(storage.getCoins() - theme.price);
      storage.unlockTheme(theme.id);
      storage.setCurrentTheme(theme.id);
      sound.purchase();
    } else {
      this.shopToast = '金币不足';
      setTimeout(() => { this.shopToast = null; }, 1500);
    }
  }

  // ---------- 特效 ----------
  spawnParticles(col, level) {
    const cx = this.boardLeft + col * this.cellSize + this.cellSize / 2;
    const row = this.board.grid[col].length - 1;
    const cy = this.boardTop + (this.board.rows - 1 - row) * this.cellSize + this.cellSize / 2;
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 / 14) * i + Math.random() * 0.3;
      const speed = 3 + Math.random() * 5;
      this.particles.push({
        x: cx, y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        life: 1, level,
        size: 3 + Math.random() * 3,
      });
    }
  }

  spawnScorePopup(col, gained, combo) {
    const cx = this.boardLeft + col * this.cellSize + this.cellSize / 2;
    const row = this.board.grid[col].length - 1;
    const cy = this.boardTop + (this.board.rows - 1 - row) * this.cellSize;
    const text = combo > 1 ? `+${gained} x${combo}` : `+${gained}`;
    this.scorePopups.push({ x: cx, y: cy, text, life: 1, combo });
  }

  updateParticles() {
    this.particles.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.life -= 0.03;
      p.vx *= 0.98;
    });
    this.particles = this.particles.filter(p => p.life > 0);
  }

  updateScorePopups() {
    this.scorePopups.forEach(p => {
      p.y -= 1.5;
      p.life -= 0.025;
    });
    this.scorePopups = this.scorePopups.filter(p => p.life > 0);
  }

  // ---------- 主题色 ----------
  themeColors() {
    const id = storage.getCurrentTheme();
    return (THEMES.find(t => t.id === id) || THEMES[0]).colors;
  }

  currentTheme() {
    const id = storage.getCurrentTheme();
    return THEMES.find(t => t.id === id) || THEMES[0];
  }

  // ---------- 渲染 ----------
  start() {
    const loop = () => {
      this.frameCount++;
      this.render();
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(loop);
      } else if (typeof wx !== 'undefined') {
        this.canvas.requestAnimationFrame ? this.canvas.requestAnimationFrame(loop) : setTimeout(loop, 16);
      }
    };
    loop();
  }

  render() {
    const ctx = this.ctx;
    this.drawBackground(ctx);

    if (this.scene === 'menu') this.renderMenu(ctx);
    else if (this.scene === 'playing') this.renderPlaying(ctx);
    else if (this.scene === 'over') this.renderOver(ctx);
    else if (this.scene === 'shop') this.renderShop(ctx);

    if (this.offlineToast) this.drawToast(ctx, this.offlineToast);
  }

  // ---------- 通用绘制工具 ----------
  drawBackground(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, '#0f0c29');
    grad.addColorStop(0.5, '#1a1a3e');
    grad.addColorStop(1, '#24243e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    // 装饰性光点
    ctx.globalAlpha = 0.04;
    for (let i = 0; i < 5; i++) {
      const bx = (this.W * (i * 0.23 + 0.1)) % this.W;
      const by = (this.H * (i * 0.17 + 0.15)) % this.H;
      const br = 60 + i * 20;
      const bgrd = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      bgrd.addColorStop(0, '#a29bfe');
      bgrd.addColorStop(1, 'transparent');
      ctx.fillStyle = bgrd;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    ctx.globalAlpha = 1;
  }

  drawText(ctx, text, x, y, size, color, align = 'center', bold = false) {
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}${size}px -apple-system, "SF Pro Display", "PingFang SC", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  drawButton(ctx, label, x, y, w, h, color = '#6c5ce7', fontSize = 18) {
    // 按钮阴影
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;

    // 渐变填充
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, this.lightenColor(color, 20));
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    this.roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();

    // 顶部高光
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#fff';
    this.roundRect(ctx, x + 2, y + 2, w - 4, h / 2 - 2, h / 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    this.drawText(ctx, label, x + w / 2, y + h / 2, fontSize, '#fff', 'center', true);
  }

  lightenColor(hex, percent) {
    const num = parseInt(hex.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.min(255, (num >> 16) + amt);
    const G = Math.min(255, ((num >> 8) & 0x00FF) + amt);
    const B = Math.min(255, (num & 0x0000FF) + amt);
    return `rgb(${R},${G},${B})`;
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  drawToast(ctx, text) {
    const w = 240, h = 48;
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    this.roundRect(ctx, this.W / 2 - w / 2, 70, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    this.roundRect(ctx, this.W / 2 - w / 2, 70, w, h, h / 2);
    ctx.stroke();
    this.drawText(ctx, text, this.W / 2, 70 + h / 2, 15, '#fff', 'center', true);
  }

  // ---------- 场景渲染 ----------
  renderMenu(ctx) {
    const cx = this.W / 2;
    const titleY = 175;
    const titleSize = 46;
    const titleFont = `bold ${titleSize}px -apple-system, "PingFang SC", "Heiti SC", sans-serif`;

    // 标题呼吸光晕
    const glowAlpha = 0.25 + Math.sin(this.frameCount * 0.03) * 0.12;
    ctx.save();
    ctx.globalAlpha = glowAlpha;
    ctx.shadowColor = '#a29bfe';
    ctx.shadowBlur = 40;
    ctx.font = titleFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a29bfe';
    ctx.fillText('富翁成长记', cx, titleY);
    ctx.restore();

    // 标题立体描边（深底色 → 增加厚重感）
    ctx.save();
    ctx.font = titleFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#2d1b69';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeText('富翁成长记', cx, titleY + 2);
    ctx.restore();

    // 标题渐变填充
    ctx.save();
    ctx.font = titleFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const grad = ctx.createLinearGradient(cx - 90, titleY - 24, cx + 90, titleY + 24);
    grad.addColorStop(0, '#f8cdda');
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(1, '#a29bfe');
    ctx.fillStyle = grad;
    ctx.fillText('富翁成长记', cx, titleY);
    // 高光描边
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeText('富翁成长记', cx, titleY);
    ctx.restore();

    // 副标题装饰线(渐变淡入淡出)
    const lineGrad = ctx.createLinearGradient(cx - 80, 0, cx + 80, 0);
    lineGrad.addColorStop(0, 'rgba(162,155,254,0)');
    lineGrad.addColorStop(0.3, 'rgba(162,155,254,0.5)');
    lineGrad.addColorStop(0.7, 'rgba(162,155,254,0.5)');
    lineGrad.addColorStop(1, 'rgba(162,155,254,0)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 80, 212);
    ctx.lineTo(cx + 80, 212);
    ctx.stroke();

    // 信息面板（左右分栏）
    const panelW = 240, panelH = 70;
    const panelX = (this.W - panelW) / 2, panelY = 240;
    ctx.fillStyle = 'rgba(20,20,40,0.55)';
    this.roundRect(ctx, panelX, panelY, panelW, panelH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(162,155,254,0.18)';
    ctx.lineWidth = 1;
    this.roundRect(ctx, panelX, panelY, panelW, panelH, 16);
    ctx.stroke();

    // 分隔线
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(this.W / 2, panelY + 14);
    ctx.lineTo(this.W / 2, panelY + panelH - 14);
    ctx.stroke();

    // 左：最高分
    const leftCx = panelX + panelW / 4;
    this.drawText(ctx, '🏆 最高分', leftCx, panelY + 22, 12, '#888');
    this.drawText(ctx, `${storage.getBestScore()}`, leftCx, panelY + 48, 22, '#a29bfe', 'center', true);

    // 右：金币
    const rightCx = panelX + panelW * 3 / 4;
    this.drawText(ctx, '💰 金币', rightCx, panelY + 22, 12, '#888');
    this.drawText(ctx, `${storage.getCoins()}`, rightCx, panelY + 48, 22, '#fdcb6e', 'center', true);

    // 按钮
    this.drawButton(ctx, '开始游戏', this.W / 2 - 90, 360, 180, 56, '#6c5ce7', 20);
    this.drawButton(ctx, '皮肤商店', this.W / 2 - 90, 435, 180, 48, '#0984e3', 18);

    // 音效开关
    const soundOn = storage.getSoundOn();
    const soundLabel = soundOn ? '🔊 音效' : '🔇 静音';
    this.drawButton(ctx, soundLabel, this.W / 2 - 60, 502, 120, 38, soundOn ? '#00b894' : '#636e72', 15);
  }

  renderPlaying(ctx) {
    // 顶部得分区域
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    this.roundRect(ctx, this.W / 2 - 80, 20, 160, 70, 20);
    ctx.fill();
    this.drawText(ctx, `${this.board.score}`, this.W / 2, 48, 36, '#fff', 'center', true);
    this.drawText(ctx, `最高 ${storage.getBestScore()}`, this.W / 2, 76, 12, 'rgba(255,255,255,0.5)');

    // 下一个掉落物预览
    const colors = this.themeColors();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    this.roundRect(ctx, this.boardLeft - 2, 96, 80, 36, 12);
    ctx.fill();
    this.drawText(ctx, '下一个', this.boardLeft + 10, 114, 11, '#888', 'left');
    ctx.fillStyle = colors[this.nextLevel] || '#fff';
    ctx.shadowColor = colors[this.nextLevel] || '#fff';
    ctx.shadowBlur = 6;
    this.roundRect(ctx, this.boardLeft + 52, 102, 24, 24, 6);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 棋盘背景
    const boardH = this.cellSize * this.board.rows;
    ctx.fillStyle = 'rgba(20,20,40,0.6)';
    this.roundRect(ctx, this.boardLeft - 6, this.boardTop - 6,
      this.boardW + 12, boardH + 12, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(162,155,254,0.15)';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, this.boardLeft - 6, this.boardTop - 6,
      this.boardW + 12, boardH + 12, 14);
    ctx.stroke();

    // 网格线(淡色)
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 0.5;
    for (let c = 1; c < this.board.cols; c++) {
      const lx = this.boardLeft + c * this.cellSize;
      ctx.beginPath();
      ctx.moveTo(lx, this.boardTop);
      ctx.lineTo(lx, this.boardTop + boardH);
      ctx.stroke();
    }
    for (let r = 1; r < this.board.rows; r++) {
      const ly = this.boardTop + r * this.cellSize;
      ctx.beginPath();
      ctx.moveTo(this.boardLeft, ly);
      ctx.lineTo(this.boardLeft + this.boardW, ly);
      ctx.stroke();
    }

    // 物品(从底部往上画)
    for (let c = 0; c < this.board.cols; c++) {
      const stack = this.board.grid[c];
      for (let r = 0; r < stack.length; r++) {
        const lvl = stack[r];
        const x = this.boardLeft + c * this.cellSize + 3;
        const y = this.boardTop + (this.board.rows - 1 - r) * this.cellSize + 3;
        const s = this.cellSize - 6;
        this.drawBlock(ctx, x, y, s, lvl, colors);
      }
    }

    // 掉落动画中的物品
    this.updateDropAnim();
    this.checkDropTimer(); // 倒计时检测
    if (this.dropAnim) {
      const anim = this.dropAnim;
      const x = this.boardLeft + anim.col * this.cellSize + 3;
      const s = this.cellSize - 6;
      this.drawBlock(ctx, x, anim.y + 3, s, anim.level, colors);
    }

    // 粒子
    this.updateParticles();
    this.particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = colors[p.level] || '#fff';
      ctx.shadowColor = colors[p.level] || '#fff';
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;

    // 得分飘字
    this.updateScorePopups();
    this.scorePopups.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life);
      const size = p.combo > 1 ? 18 : 15;
      const color = p.combo > 1 ? '#fdcb6e' : '#fff';
      this.drawText(ctx, p.text, p.x, p.y, size, color, 'center', true);
    });
    ctx.globalAlpha = 1;

    // 倒计时圆弧进度(紧挨"下一个"预览右侧)
    if (!this.dropAnim && !this.board.gameOver && this.dropDeadline) {
      const remaining = Math.max(0, this.dropDeadline - Date.now());
      const ratio = remaining / 5000; // 0~1
      const sec = Math.ceil(remaining / 1000);

      // 位置：下一个预览框右边
      const arcX = this.boardLeft + 104;
      const arcY = 114;
      const arcR = 12;

      // 背景圈
      ctx.beginPath();
      ctx.arc(arcX, arcY, arcR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();

      // 进度弧(顺时针减少)
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + Math.PI * 2 * ratio;
      ctx.beginPath();
      ctx.arc(arcX, arcY, arcR, startAngle, endAngle);
      ctx.lineWidth = 3;
      // 时间紧迫时变红
      ctx.strokeStyle = ratio > 0.4 ? '#00b894' : ratio > 0.2 ? '#fdcb6e' : '#e74c3c';
      ctx.stroke();

      // 数字
      ctx.font = `bold 11px -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${sec}`, arcX, arcY + 1);
    }
  }

  drawBlock(ctx, x, y, s, lvl, colors) {
    const color = colors[lvl] || '#fff';
    const theme = this.currentTheme();
    const hasIcon = theme.icons && theme.icons[lvl];

    // 方块阴影
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;

    // 方块渐变
    const grad = ctx.createLinearGradient(x, y, x, y + s);
    grad.addColorStop(0, this.lightenColor(color, 15));
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    this.roundRect(ctx, x, y, s, s, 8);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // 顶部高光
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#fff';
    this.roundRect(ctx, x + 2, y + 2, s - 4, s * 0.4, 6);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (hasIcon) {
      // 绘制 emoji 图标
      const iconSize = Math.min(s * 0.6, 28);
      ctx.font = `${iconSize}px -apple-system, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(theme.icons[lvl], x + s / 2, y + s / 2 + 1);
    } else {
      // 等级文字（带描边效果）
      const fontSize = Math.min(20, s * 0.45);
      ctx.font = `bold ${fontSize}px -apple-system, "SF Pro Display", "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 3;
      ctx.strokeText(String(lvl), x + s / 2, y + s / 2);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(lvl), x + s / 2, y + s / 2);
    }
  }

  renderOver(ctx) {
    // 半透明遮罩
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 0, this.W, this.H);

    // 结算卡片
    const cardW = 280, cardH = 420;
    const cardX = (this.W - cardW) / 2, cardY = (this.H - cardH) / 2 - 10;
    ctx.fillStyle = 'rgba(30,30,50,0.95)';
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(162,155,254,0.2)';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.stroke();

    // 标题
    this.drawText(ctx, '游戏结束', this.W / 2, cardY + 45, 32, '#fff', 'center', true);

    if (this.isNewRecord) {
      const pulse = 0.8 + Math.sin(this.frameCount * 0.08) * 0.2;
      ctx.globalAlpha = pulse;
      this.drawText(ctx, '✨ 新纪录! ✨', this.W / 2, cardY + 82, 18, '#fdcb6e', 'center', true);
      ctx.globalAlpha = 1;
    }

    // 分数
    this.drawText(ctx, '得分', this.W / 2, cardY + 115, 14, '#888');
    this.drawText(ctx, `${this.board.score}`, this.W / 2, cardY + 148, 40, '#a29bfe', 'center', true);
    this.drawText(ctx, `最高分 ${storage.getBestScore()}`, this.W / 2, cardY + 180, 13, '#666');

    // 金币
    ctx.fillStyle = 'rgba(253,203,110,0.1)';
    this.roundRect(ctx, this.W / 2 - 60, cardY + 198, 120, 32, 16);
    ctx.fill();
    this.drawText(ctx, `💰 +${this.lastCoinGain || 0}`, this.W / 2, cardY + 214, 16, '#fdcb6e', 'center', true);

    // 按钮
    const btnX = this.W / 2 - 90;
    if (!this.reviveUsed) {
      const cost = reviveCost(this.board.score);
      const canAfford = storage.getCoins() >= cost;
      if (canAfford) {
        // 金币足够:金币复活
        const reviveLabel = `💰 ${cost} 复活`;
        this.drawButton(ctx, reviveLabel, btnX, cardY + 250, 180, 44, '#00b894', 16);
      } else if (!this.shareReviveUsed) {
        // 金币不足且未用分享:分享复活
        this.drawButton(ctx, '📤 分享好友复活', btnX, cardY + 250, 180, 44, '#fd79a8', 15);
      } else {
        // 金币不足且分享已用:灰色提示
        this.drawButton(ctx, `💰 ${cost} (金币不足)`, btnX, cardY + 250, 180, 44, '#555', 14);
      }
    } else {
      this.drawText(ctx, '已使用复活', this.W / 2, cardY + 272, 13, '#555');
    }
    this.drawButton(ctx, '再来一局', btnX, cardY + 308, 180, 44, '#6c5ce7', 16);
    this.drawButton(ctx, '返回', this.W / 2 - 50, cardY + 370, 100, 36, '#636e72', 14);

    // 结算页 toast
    if (this.overToast) this.drawToast(ctx, this.overToast);
  }

  renderShop(ctx) {
    // 顶部标题区
    this.drawText(ctx, '皮肤商店', this.W / 2, 60, 30, '#fff', 'center', true);
    ctx.fillStyle = 'rgba(253,203,110,0.1)';
    this.roundRect(ctx, this.W / 2 - 55, 78, 110, 28, 14);
    ctx.fill();
    this.drawText(ctx, `💰 ${storage.getCoins()}`, this.W / 2, 92, 14, '#fdcb6e', 'center', true);

    const unlocked = storage.getUnlockedThemes();
    const current = storage.getCurrentTheme();
    THEMES.forEach((t, i) => {
      const y = 125 + i * 95;

      // 卡片背景
      ctx.fillStyle = 'rgba(42,42,62,0.8)';
      this.roundRect(ctx, 24, y, this.W - 48, 86, 16);
      ctx.fill();
      ctx.strokeStyle = current === t.id ? 'rgba(0,184,148,0.5)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = current === t.id ? 2 : 1;
      this.roundRect(ctx, 24, y, this.W - 48, 86, 16);
      ctx.stroke();

      // 主题预览
      if (t.icons) {
        // 有图标的主题：显示 emoji
        t.icons.slice(1, 7).forEach((icon, k) => {
          ctx.fillStyle = t.colors[k + 1] || '#444';
          ctx.shadowColor = t.colors[k + 1] || '#444';
          ctx.shadowBlur = 3;
          this.roundRect(ctx, 42 + k * 38, y + 14, 30, 30, 8);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.font = '16px -apple-system, "Apple Color Emoji", "Segoe UI Emoji"';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(icon, 42 + k * 38 + 15, y + 14 + 16);
        });
      } else {
        // 纯色块预览
        t.colors.slice(1, 7).forEach((col, k) => {
          ctx.fillStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 3;
          this.roundRect(ctx, 42 + k * 38, y + 14, 30, 30, 8);
          ctx.fill();
        });
      }
      ctx.shadowBlur = 0;

      // 主题名
      this.drawText(ctx, t.name, 42, y + 62, 16, '#fff', 'left', true);

      // 状态按钮
      const isUnlocked = unlocked.includes(t.id);
      const isCurrent = current === t.id;
      let label, color;
      if (isCurrent) { label = '使用中'; color = '#00b894'; }
      else if (isUnlocked) { label = '切换'; color = '#6c5ce7'; }
      else { label = `${t.price} 💰`; color = '#0984e3'; }
      this.drawButton(ctx, label, this.W - 130, y + 48, 86, 30, color, 13);
    });

    this.drawButton(ctx, '← 返回', this.W / 2 - 60, this.H - 70, 120, 42, '#636e72', 15);
    if (this.shopToast) this.drawToast(ctx, this.shopToast);
  }
}
