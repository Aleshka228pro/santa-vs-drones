import Phaser from 'phaser';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const FIRST_BUFF_SPAWN_MS = 6000;
const MIN_BUFF_SPAWN_INTERVAL_MS = 8000;
const MAX_BUFF_SPAWN_INTERVAL_MS = 12000;
const BUFF_LIFETIME_MS = 12000;
const MAX_RANDOM_BUFFS = 2;
const BOSS_HEAL_OFFSET = 136;
const BUFF_RADIUS = 20;
const BUFF_SPAWN_MARGIN = 50;
const SHIELD_DURATION_MS = 10000;
const RAPID_FIRE_DURATION_MS = 5000;
const RAPID_FIRE_MULTIPLIER = 1.5;
const BUFF_TYPES = ['heal', 'shield', 'rapid', 'magnet'] as const;

export type BuffType = typeof BUFF_TYPES[number];
export const buffInfo = {
  heal: { name: 'Аптечка', size: 56, detail: 'Восстановить 25% максимального здоровья' },
  shield: { name: 'Щит', size: 46, detail: `Защита от одного удара на ${SHIELD_DURATION_MS / 1000} с` },
  rapid: { name: 'Скорострельность', size: 62, detail: `+50% к скорострельности на ${RAPID_FIRE_DURATION_MS / 1000} с` },
  magnet: { name: 'Магнит', size: 62, detail: 'Собрать все монеты и жетоны опыта' },
};
type Buff = { view: Phaser.GameObjects.Image; type: BuffType; expiresAtMs: number; fromBoss: boolean };

export class Buffs {
  private pickups: Buff[] = [];
  private spawnTimer = FIRST_BUFF_SPAWN_MS;
  private readonly startedAt: Record<BuffType, number> = {
    heal: -Infinity, magnet: -Infinity, shield: -Infinity, rapid: -Infinity,
  };

  static preload(scene: Phaser.Scene): void {
    for (const type of BUFF_TYPES) scene.load.image(`buff-${type}`, `./images/buff-${type}.png`);
  }

  advance(scene: Phaser.Scene, elapsedMs: number, deltaMs: number, player: Phaser.GameObjects.Image, health: number, maxHealth: number): void {
    this.spawnTimer -= deltaMs;
    if (this.spawnTimer <= 0) {
      const randomCount = this.pickups.filter(buff => !buff.fromBoss).length;
      if (randomCount < MAX_RANDOM_BUFFS) this.spawn(scene, elapsedMs, player, health, maxHealth);
      this.spawnTimer = Phaser.Math.Between(MIN_BUFF_SPAWN_INTERVAL_MS, MAX_BUFF_SPAWN_INTERVAL_MS);
    }
  }

  collect(elapsedMs: number, player: Phaser.GameObjects.Image, health: number, maxHealth: number):
    { health: number; pickedUp: boolean; rapidStarted: boolean; magnetCollected: boolean } {
    let pickedUp = false;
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
      pickedUp = true;
      if (buff.type === 'rapid') rapidStarted = true;
      if (buff.type === 'magnet') magnetCollected = true;
      buff.view.destroy();
      this.pickups.splice(i, 1);
    }
    return { health, pickedUp, rapidStarted, magnetCollected };
  }

  levelReward(health: number, maxHealth: number, hasCoins: boolean): BuffType {
    const options = BUFF_TYPES.filter(type =>
      (type !== 'heal' || health < maxHealth) && (type !== 'magnet' || hasCoins));
    return Phaser.Utils.Array.GetRandom(options);
  }

  activate(type: BuffType, elapsedMs: number, health: number, maxHealth: number): number {
    this.startedAt[type] = elapsedMs;
    if (type === 'heal') return Math.min(maxHealth, health + maxHealth / 4);
    return health;
  }

  ageMs(type: BuffType, elapsedMs: number): number {
    return elapsedMs - this.startedAt[type];
  }

  absorbHit(elapsedMs: number): boolean {
    if (!this.shieldActive(elapsedMs)) return false;
    this.startedAt.shield = -Infinity;
    return true;
  }

  shieldActive(elapsedMs: number): boolean {
    return elapsedMs < this.startedAt.shield + SHIELD_DURATION_MS;
  }

  rapidActive(elapsedMs: number): boolean {
    return elapsedMs < this.startedAt.rapid + RAPID_FIRE_DURATION_MS;
  }

  shieldSeconds(elapsedMs: number): number {
    return Math.max(0, Math.ceil((this.startedAt.shield + SHIELD_DURATION_MS - elapsedMs) / 1000));
  }

  rapidSeconds(elapsedMs: number): number {
    return Math.max(0, Math.ceil((this.startedAt.rapid + RAPID_FIRE_DURATION_MS - elapsedMs) / 1000));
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

    this.addPickup(scene, elapsedMs, type, x, y, false);
  }

  dropBossHeal(scene: Phaser.Scene, elapsedMs: number, x: number, y: number): void {
    // За внешним кольцом монет, со стороны центра карты.
    const offset = x < WORLD_WIDTH / 2 ? BOSS_HEAL_OFFSET : -BOSS_HEAL_OFFSET;
    const inset = buffInfo.heal.size / 2;
    const px = Phaser.Math.Clamp(x + offset, inset, WORLD_WIDTH - inset);
    const py = Phaser.Math.Clamp(y, inset, WORLD_HEIGHT - inset);
    this.addPickup(scene, elapsedMs, 'heal', px, py, true);
  }

  private addPickup(scene: Phaser.Scene, elapsedMs: number, type: BuffType, x: number, y: number, fromBoss: boolean): void {
    // Размер учитывает прозрачные поля PNG. Радиус подбора общий для всех усилений.
    const size = buffInfo[type].size;
    const view = scene.add.image(x, y, `buff-${type}`).setDisplaySize(size, size).setDepth(4);
    this.pickups.push({ view, type, expiresAtMs: elapsedMs + BUFF_LIFETIME_MS, fromBoss });
  }
}
