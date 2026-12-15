import type Phaser from 'phaser';
import type { Buffs } from './buffs';

const HEAL_MS = 850;
const MAGNET_MS = 650;
const SHIELD_KEY = 'ice-bubble';

// Градиент и блики рисуем один раз, даже если игрок перезапускает забег.
function createShield(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHIELD_KEY)) return;
  const texture = scene.textures.createCanvas(SHIELD_KEY, 144, 144);
  if (!texture) throw new Error('Shield texture is unavailable.');
  const ctx = texture.getContext();
  const glow = ctx.createRadialGradient(72, 72, 32, 72, 72, 72);
  glow.addColorStop(0, '#58dfff06');
  glow.addColorStop(0.65, '#49caff44');
  glow.addColorStop(0.76, '#93ecffb0');
  glow.addColorStop(0.8, '#52bfff55');
  glow.addColorStop(1, '#369cff00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 144, 144);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#dbfcff';
  for (const [radius, start, end, width] of [
    [62, 0, Math.PI * 2, 1.5], [56, 3.65, 4.12, 3], [56, 4.25, 4.33, 2], [57, 0.6, 1, 2],
  ]) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.arc(72, 72, radius, start, end);
    ctx.stroke();
  }
  texture.refresh();
}

export class BuffEffects {
  private readonly shield: Phaser.GameObjects.Image;
  private readonly bolts: Phaser.GameObjects.Image[];
  private readonly particles: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    createShield(scene);
    this.shield = scene.add.image(0, 0, SHIELD_KEY).setDepth(6).setVisible(false);
    this.bolts = [-1, 1].map(side => scene.add.image(0, 0, 'buff-rapid')
      .setDisplaySize(26, 26).setFlipX(side < 0).setDepth(6).setVisible(false));
    this.particles = scene.add.graphics().setDepth(6).setVisible(false);
  }

  update(player: Phaser.GameObjects.Image, buffs: Buffs, now: number): void {
    const { x, y } = player;
    const shield = buffs.shieldActive(now);
    this.shield.setVisible(shield);
    if (shield) {
      const age = buffs.ageMs('shield', now);
      const open = Math.min(1, age / 250);
      this.shield.setPosition(x, y).setScale(1 - 0.32 * (1 - open) ** 3)
        .setAlpha(0.9 + 0.1 * Math.cos(age / 410));
    }

    const rapid = buffs.rapidActive(now);
    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i].setVisible(rapid);
      if (!rapid) continue;
      const age = buffs.ageMs('rapid', now);
      const wave = Math.sin(age / 175 + i * Math.PI);
      const offset = 33 + 12 * Math.max(0, 1 - age / 260) ** 2;
      bolt.setPosition(x + (i ? offset : -offset), y - 32 + 3 * wave).setAlpha(0.88 + 0.12 * wave);
    }

    const heal = buffs.ageMs('heal', now) / HEAL_MS;
    const magnet = buffs.ageMs('magnet', now) / MAGNET_MS;
    const g = this.particles;
    if (heal >= 1 && magnet >= 1) {
      if (g.visible) g.clear().setVisible(false);
      return;
    }
    g.clear().setPosition(x, y).setVisible(true);
    if (heal < 1) this.drawHealing(heal);
    if (magnet < 1) this.drawMagnet(magnet);
  }

  private drawHealing(t: number): void {
    const g = this.particles;
    for (let i = -1; i <= 1; i++) {
      const p = (t - (i + 1) * 0.1) / 0.8;
      if (p < 0 || p >= 1) continue;
      const x = i * 22;
      const y = -24 - 46 * p - (i === 0 ? 9 : 0);
      const alpha = Math.sin(Math.PI * p);
      const size = i === 0 ? 8 : 6;
      g.fillStyle(0x35ff9b, alpha * 0.18).fillCircle(x, y, size + 4);
      g.fillStyle(0x78ffb4, alpha).fillRect(x - size, y - 2, size * 2, 4)
        .fillRect(x - 2, y - size, 4, size * 2);
    }
  }

  private drawMagnet(t: number): void {
    // Число искр не зависит от количества монет на карте.
    const g = this.particles;
    const alpha = Math.sin(Math.PI * t);
    const radius = 108 - 90 * t * t;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + t * 0.65;
      const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
      g.lineStyle(2, 0xff9358, alpha * 0.75)
        .lineBetween(x, y, x + Math.cos(a - 0.55) * 16, y + Math.sin(a - 0.55) * 16);
      g.fillStyle(0xffc442, alpha).fillCircle(x, y, 4);
      g.fillStyle(0xfff8c5, alpha).fillCircle(x - 1, y - 1, 2);
    }
  }
}
