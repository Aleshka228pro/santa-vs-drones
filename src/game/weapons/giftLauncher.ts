import Phaser from 'phaser';
import { closestDrone, damageDrone, type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const GIFT_SPEED = 560;
const GIFT_DAMAGE = 10;
const GIFT_LAUNCHER_BASE_DELAY_MS = 1100;
const GIFT_LAUNCHER_RATE_PER_LEVEL = 1.07;
export const GIFT_LAUNCHER_MAX_LEVEL = 10;
export const GIFT_LAUNCHER_RICOCHET_LEVEL = 6;
const GIFT_LIFETIME_MS = 1800;
const GIFT_SPRITE_WIDTH = 24;
const GIFT_TEXTURE_KEYS = ['gift-red', 'gift-green', 'gift-blue', 'gift-gold'] as const;

type Gift = {
  view: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  remainingMs: number;
  ricochetsLeft: number;
  target?: Drone;
};

export function preloadGifts(scene: Phaser.Scene): void {
  for (const key of GIFT_TEXTURE_KEYS) scene.load.image(key, `./images/${key}.png`);
}

export class GiftLauncher {
  constructor(private readonly damageMultiplier = 1) {}

  level = 1;
  private fireTimer = 400;
  private gifts: Gift[] = [];

  get canUpgrade(): boolean {
    return this.level < GIFT_LAUNCHER_MAX_LEVEL;
  }

  upgrade(fireRateMultiplier: number): void {
    if (!this.canUpgrade) return;
    this.level++;
    this.shortenFireTimer(fireRateMultiplier);
  }

  shortenFireTimer(fireRateMultiplier: number): void {
    this.fireTimer = Math.min(this.fireTimer, this.delayMs(fireRateMultiplier));
  }

  tryFire(
    scene: Phaser.Scene, deltaMs: number, player: Phaser.GameObjects.Image,
    drones: Drone[], fireRateMultiplier: number,
  ): void {
    this.fireTimer -= deltaMs;
    if (this.fireTimer > 0 || drones.length === 0) return;
    const target = closestDrone(drones, player.x, player.y);
    if (!target) return;
    const dx = target.view.x - player.x;
    const dy = target.view.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    const giftKey = GIFT_TEXTURE_KEYS[Phaser.Math.Between(0, GIFT_TEXTURE_KEYS.length - 1)];
    const view = scene.add.image(player.x, player.y, giftKey);
    view.setDisplaySize(GIFT_SPRITE_WIDTH, GIFT_SPRITE_WIDTH * view.height / view.width);
    this.gifts.push({
      view, vx: (dx / length) * GIFT_SPEED, vy: (dy / length) * GIFT_SPEED,
      remainingMs: GIFT_LIFETIME_MS,
      ricochetsLeft: Number(this.level >= GIFT_LAUNCHER_RICOCHET_LEVEL) +
        Number(this.level >= GIFT_LAUNCHER_MAX_LEVEL),
    });
    this.fireTimer = this.delayMs(fireRateMultiplier);
  }

  move(deltaMs: number, drones: Drone[]): void {
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const gift = this.gifts[i];
      if (gift.target) {
        if (!drones.includes(gift.target)) gift.target = closestDrone(drones, gift.view.x, gift.view.y);
        if (!gift.target) {
          gift.view.destroy();
          this.gifts.splice(i, 1);
          continue;
        }
        const dx = gift.target.view.x - gift.view.x;
        const dy = gift.target.view.y - gift.view.y;
        const length = Math.hypot(dx, dy) || 1;
        gift.vx = (dx / length) * GIFT_SPEED;
        gift.vy = (dy / length) * GIFT_SPEED;
      }
      gift.view.x += gift.vx * deltaMs / 1000;
      gift.view.y += gift.vy * deltaMs / 1000;
      gift.remainingMs -= deltaMs;
      if (gift.remainingMs <= 0 || gift.view.x < -30 || gift.view.x > WORLD_WIDTH + 30 ||
          gift.view.y < -30 || gift.view.y > WORLD_HEIGHT + 30) {
        gift.view.destroy();
        this.gifts.splice(i, 1);
      }
    }
  }

  checkHits(drones: Drone[], onKill: (x: number, y: number, xpReward: number) => void): void {
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const gift = this.gifts[i];
      for (let j = drones.length - 1; j >= 0; j--) {
        const drone = drones[j];
        if (Phaser.Math.Distance.Between(gift.view.x, gift.view.y, drone.view.x, drone.view.y) > drone.radius + 8) continue;
        let ricocheted = false;
        if (damageDrone(drone, GIFT_DAMAGE * this.damageMultiplier)) {
          const x = drone.view.x;
          const y = drone.view.y;
          drone.view.destroy();
          drones.splice(j, 1);
          if (gift.ricochetsLeft > 0) {
            gift.ricochetsLeft--;
            gift.target = closestDrone(drones, gift.view.x, gift.view.y);
            if (gift.target) {
              gift.remainingMs = GIFT_LIFETIME_MS;
              ricocheted = true;
            }
          }
          onKill(x, y, drone.xpReward);
        }
        if (!ricocheted) {
          gift.view.destroy();
          this.gifts.splice(i, 1);
        }
        break;
      }
    }
  }

  private delayMs(fireRateMultiplier: number): number {
    return GIFT_LAUNCHER_BASE_DELAY_MS /
      GIFT_LAUNCHER_RATE_PER_LEVEL ** (this.level - 1) / fireRateMultiplier;
  }
}
