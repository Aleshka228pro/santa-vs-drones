import Phaser from 'phaser';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const FIRST_BUFF_SPAWN_MS = 6000;
const MIN_BUFF_SPAWN_INTERVAL_MS = 8000;
const MAX_BUFF_SPAWN_INTERVAL_MS = 12000;
const BUFF_LIFETIME_MS = 12000;
const MAX_ACTIVE_BUFFS = 2;
const BUFF_RADIUS = 20;
const BUFF_SPAWN_MARGIN = 50;
const SHIELD_DURATION_MS = 10000;
const RAPID_FIRE_DURATION_MS = 5000;
const RAPID_FIRE_MULTIPLIER = 1.5;
const BUFF_TYPES = ['heal', 'shield', 'rapid', 'magnet'] as const;

export type BuffType = typeof BUFF_TYPES[number];
export const buffInfo = {
  heal: { name: 'Лечение', symbol: '+', detail: 'Восстановить 25% максимального здоровья' },
  shield: { name: 'Щит', symbol: '◆', detail: `Защита от одного удара на ${SHIELD_DURATION_MS / 1000} с` },
  rapid: { name: 'Ускорение', symbol: '⚡', detail: `+50% к скорострельности на ${RAPID_FIRE_DURATION_MS / 1000} с` },
  magnet: { name: 'Магнит', symbol: '🧲', detail: 'Собрать все монеты на карте' },
};
type Buff = { view: Phaser.GameObjects.Container; type: BuffType; expiresAtMs: number };

export class Buffs {
  private pickups: Buff[] = [];
  private spawnTimer = FIRST_BUFF_SPAWN_MS;
  private shieldHp = 0;
  private shieldUntilMs = 0;
  private rapidFireUntilMs = 0;

  advance(scene: Phaser.Scene, elapsedMs: number, deltaMs: number, player: Phaser.GameObjects.Image, health: number, maxHealth: number): void {
    if (this.shieldHp > 0 && elapsedMs >= this.shieldUntilMs) this.shieldHp = 0;
    this.spawnTimer -= deltaMs;
    if (this.spawnTimer <= 0) {
      if (this.pickups.length < MAX_ACTIVE_BUFFS) this.spawn(scene, elapsedMs, player, health, maxHealth);
      this.spawnTimer = Phaser.Math.Between(MIN_BUFF_SPAWN_INTERVAL_MS, MAX_BUFF_SPAWN_INTERVAL_MS);
    }
  }

  collect(elapsedMs: number, player: Phaser.GameObjects.Image, health: number, maxHealth: number):
    { health: number; rapidStarted: boolean; magnetCollected: boolean } {
    let rapidStarted = false;
    let magnetCollected = false;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const buff = this.pickups[i];
      if (elapsedMs >= buff.expiresAtMs) {
        buff.view.destroy();
        this.pickups.splice(i, 1);
        continue;
      }
      if (Phaser.Math.Distance.Between(player.x, player.y, buff.view.x, buff.view.y) > PLAYER_RADIUS + BUFF_RADIUS) continue;
      if (buff.type === 'heal' && health === maxHealth) continue;

      health = this.activate(buff.type, elapsedMs, health, maxHealth);
      if (buff.type === 'rapid') rapidStarted = true;
      if (buff.type === 'magnet') magnetCollected = true;
      buff.view.destroy();
      this.pickups.splice(i, 1);
    }
    return { health, rapidStarted, magnetCollected };
  }

  levelReward(health: number, maxHealth: number, hasCoins: boolean): BuffType {
    const options = BUFF_TYPES.filter(type =>
      (type !== 'heal' || health < maxHealth) && (type !== 'magnet' || hasCoins));
    return Phaser.Utils.Array.GetRandom(options);
  }

  activate(type: BuffType, elapsedMs: number, health: number, maxHealth: number): number {
    if (type === 'heal') return Math.min(maxHealth, health + maxHealth / 4);
    if (type === 'shield') {
      this.shieldHp = 1;
      this.shieldUntilMs = elapsedMs + SHIELD_DURATION_MS;
    }
    if (type === 'rapid') this.rapidFireUntilMs = elapsedMs + RAPID_FIRE_DURATION_MS;
    return health;
  }

  absorbHit(elapsedMs: number): boolean {
    if (!this.shieldActive(elapsedMs)) return false;
    this.shieldHp = 0;
    this.shieldUntilMs = 0;
    return true;
  }

  shieldActive(elapsedMs: number): boolean {
    return this.shieldHp > 0 && elapsedMs < this.shieldUntilMs;
  }

  rapidActive(elapsedMs: number): boolean {
    return elapsedMs < this.rapidFireUntilMs;
  }

  shieldSeconds(elapsedMs: number): number {
    return this.shieldActive(elapsedMs) ? Math.ceil((this.shieldUntilMs - elapsedMs) / 1000) : 0;
  }

  rapidSeconds(elapsedMs: number): number {
    return this.rapidActive(elapsedMs) ? Math.ceil((this.rapidFireUntilMs - elapsedMs) / 1000) : 0;
  }

  fireRateMultiplier(elapsedMs: number): number {
    return this.rapidActive(elapsedMs) ? RAPID_FIRE_MULTIPLIER : 1;
  }

  private spawn(scene: Phaser.Scene, elapsedMs: number, player: Phaser.GameObjects.Image, health: number, maxHealth: number): void {
    const bounds = scene.cameras.main.worldView;
    const minX = Math.max(BUFF_SPAWN_MARGIN, Math.ceil(bounds.left + BUFF_SPAWN_MARGIN));
    const maxX = Math.min(WORLD_WIDTH - BUFF_SPAWN_MARGIN, Math.floor(bounds.right - BUFF_SPAWN_MARGIN));
    const minY = Math.max(BUFF_SPAWN_MARGIN, Math.ceil(bounds.top + BUFF_SPAWN_MARGIN));
    const maxY = Math.min(WORLD_HEIGHT - BUFF_SPAWN_MARGIN, Math.floor(bounds.bottom - BUFF_SPAWN_MARGIN));
    if (minX > maxX || minY > maxY) return;

    const available: BuffType[] = health < maxHealth ? [...BUFF_TYPES] : ['shield', 'rapid', 'magnet'];
    const type = available[Phaser.Math.Between(0, available.length - 1)];
    let x = minX;
    let y = minY;
    for (let attempt = 0; attempt < 6; attempt++) {
      x = Phaser.Math.Between(minX, maxX);
      y = Phaser.Math.Between(minY, maxY);
      if (Phaser.Math.Distance.Between(x, y, player.x, player.y) >= 90) break;
    }

    const color = type === 'heal' ? 0x37ad6b : type === 'shield' ? 0x4a9fce :
      type === 'rapid' ? 0xe9a842 : 0x9a67cb;
    const symbol = buffInfo[type].symbol;
    const icon = scene.add.circle(0, 0, BUFF_RADIUS, color).setStrokeStyle(3, 0xffffff);
    const label = scene.add.text(0, 0, symbol, {
      fontFamily: 'Arial', fontSize: '24px', fontStyle: 'bold', color: '#ffffff',
    }).setOrigin(0.5);
    const view = scene.add.container(x, y, [icon, label]).setDepth(4);
    this.pickups.push({ view, type, expiresAtMs: elapsedMs + BUFF_LIFETIME_MS });
  }
}
