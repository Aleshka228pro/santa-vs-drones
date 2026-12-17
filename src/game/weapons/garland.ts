import type Phaser from 'phaser';
import { closestDrone, type Drone } from '../enemies/drones';
import type { DroneHit } from '../hitEffects';
import { BOMB_BASE_RADIUS } from './bomb';
import { GIFT_LAUNCHER_BASE_DELAY_MS } from './giftLauncher';

const DAMAGE = 5;
const FIRST_RANGE = 350;
const JUMP_RANGE = 1.8 * BOMB_BASE_RADIUS;
const FLASH_MS = 150;
const LIGHTS = [0xff496a, 0x54ffb1, 0xffd534, 0x60ceff];

type Upgrade = { targets?: number; rate?: number; range?: number };
const upgrades: Upgrade[] = [
  { targets: 2 },
  { targets: 1 },
  { rate: 10 },
  { rate: 10 },
  { targets: 1 },
  { rate: 10 },
  { range: 25 },
  { rate: 10 },
  { targets: 1 },
  { targets: 1, rate: 10 },
];
export const GARLAND_MAX_LEVEL = upgrades.length;

export class Garland {
  level = 0;
  private targets = 0;
  private ratePercent = 0;
  private range = JUMP_RANGE;
  private fireTimer = 0;
  private readonly hit = new Set<Drone>();
  private arc?: Phaser.GameObjects.Graphics;
  private flashLeft = 0;

  get canUpgrade(): boolean { return this.level < GARLAND_MAX_LEVEL; }

  get upgradeLabel(): string {
    const next = upgrades[this.level];
    if (!this.level) return `Цепной разряд · ${next.targets} цели · урон ${DAMAGE}`;
    const effects = [];
    if (next.targets) effects.push(`+${next.targets} цель`);
    if (next.rate) effects.push(`+${next.rate}% к скорострельности`);
    if (next.range) effects.push(`+${next.range}% к дальности перехода`);
    return effects.join(' · ');
  }

  upgrade(fireRate: number): void {
    if (!this.canUpgrade) return;
    const next = upgrades[this.level];
    this.level++;
    this.targets += next.targets ?? 0;
    this.ratePercent += next.rate ?? 0;
    this.range += JUMP_RANGE * (next.range ?? 0) / 100;
    this.shortenFireTimer(fireRate);
  }

  private delayMs(fireRate: number): number {
    return GIFT_LAUNCHER_BASE_DELAY_MS / (1 + this.ratePercent / 100) / fireRate;
  }

  shortenFireTimer(fireRate: number): void {
    this.fireTimer = Math.min(this.fireTimer, this.delayMs(fireRate));
  }

  update(scene: Phaser.Scene, step: number, player: Phaser.GameObjects.Image,
    drones: Drone[], fireRate: number, onHit: DroneHit): void {
    if (!this.level) return;
    if (this.arc && this.flashLeft > 0) {
      this.flashLeft = Math.max(0, this.flashLeft - step);
      this.arc.setAlpha(this.flashLeft / FLASH_MS);
      if (!this.flashLeft) this.arc.clear();
    }

    this.fireTimer = Math.max(0, this.fireTimer - step);
    if (this.fireTimer > 0 || !drones.length) return;
    let { x, y } = player;
    for (let i = 0; i < this.targets; i++) {
      const target = closestDrone(drones, x, y, this.hit);
      if (!target) break;
      const range = i === 0 ? FIRST_RANGE : this.range;
      const endX = target.view.x, endY = target.view.y;
      if ((endX - x) ** 2 + (endY - y) ** 2 > range ** 2) break;
      if (i === 0) {
        this.fireTimer = this.delayMs(fireRate);
        this.flashLeft = FLASH_MS;
        this.arc ??= scene.add.graphics().setDepth(4);
        this.arc.clear().setAlpha(1);
      }
      this.drawLink(this.arc!, x, y, endX, endY, i);
      // Попадание может удалить дрон из массива. Следующий переход идёт от точки удара.
      this.hit.add(target);
      onHit(drones.indexOf(target), DAMAGE, 'garland');
      x = endX;
      y = endY;
    }
    this.hit.clear();
  }

  private drawLink(g: Phaser.GameObjects.Graphics, x: number, y: number,
    endX: number, endY: number, offset: number): void {
    const dx = endX - x, dy = endY - y;
    const segments = Math.max(2, Math.ceil(Math.hypot(dx, dy) / 28));
    let px = x, py = y;
    for (let j = 1; j <= segments; j++) {
      const bend = j === segments ? 0 : (j % 2 ? 0.2 : -0.2);
      const nx = x + (dx * j - dy * bend) / segments;
      const ny = y + (dy * j + dx * bend) / segments;
      const color = LIGHTS[(offset + j - 1) % LIGHTS.length];
      g.lineStyle(7, color, 0.35).lineBetween(px, py, nx, ny);
      g.lineStyle(2, 0xf2ffff).lineBetween(px, py, nx, ny);
      if (j < segments) {
        g.fillStyle(color, 0.25).fillCircle(nx, ny, 8);
        g.fillStyle(color).fillCircle(nx, ny, 4);
        g.fillStyle(0xffffff).fillCircle(nx - 1, ny - 1, 1.5);
      }
      px = nx;
      py = ny;
    }
  }
}
