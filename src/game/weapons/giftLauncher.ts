import Phaser from 'phaser';
import type { DroneHit } from '../hitEffects';
import { closestDrone, type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const GIFT_SPEED = 504;
const GIFT_DAMAGE = 10;
const GIFT_LAUNCHER_BASE_DELAY_MS = 1100 / (0.9 * 1.05);
export const GIFT_RATE_PERCENT = 6;
const GIFT_LAUNCHER_RATE_PER_LEVEL = 1 + GIFT_RATE_PERCENT / 100;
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
  hitDrones?: Set<Drone>;
};

function giftVelocity(x: number, y: number, target: Drone) {
  const angle = Math.atan2(target.view.y - y, target.view.x - x);
  return { vx: Math.cos(angle) * GIFT_SPEED, vy: Math.sin(angle) * GIFT_SPEED };
}

export function preloadGifts(scene: Phaser.Scene): void {
  for (const key of GIFT_TEXTURE_KEYS) scene.load.image(key, `./images/${key}.png`);
}

export class GiftLauncher {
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
    const giftKey = GIFT_TEXTURE_KEYS[Phaser.Math.Between(0, GIFT_TEXTURE_KEYS.length - 1)];
    const view = scene.add.image(player.x, player.y, giftKey);
    view.setDisplaySize(GIFT_SPRITE_WIDTH, GIFT_SPRITE_WIDTH * view.height / view.width);
    this.gifts.push({
      view, ...giftVelocity(player.x, player.y, target),
      remainingMs: GIFT_LIFETIME_MS,
      ricochetsLeft: Number(this.level >= GIFT_LAUNCHER_RICOCHET_LEVEL) +
        Number(this.level >= GIFT_LAUNCHER_MAX_LEVEL),
    });
    this.fireTimer = this.delayMs(fireRateMultiplier);
  }

  move(deltaMs: number): void {
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const gift = this.gifts[i];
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

  checkHits(drones: Drone[], onHit: DroneHit): void {
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const gift = this.gifts[i];
      for (let j = drones.length - 1; j >= 0; j--) {
        const drone = drones[j];
        if (gift.hitDrones?.has(drone) ||
            Phaser.Math.Distance.Between(gift.view.x, gift.view.y, drone.view.x, drone.view.y) > drone.radius + 8) continue;
        onHit(j, GIFT_DAMAGE, 'gift');
        let next: Drone | undefined;
        if (gift.ricochetsLeft > 0) {
          // После уничтожения индексы сдвигаются, поэтому запоминаем сами цели.
          gift.hitDrones ??= new Set<Drone>();
          gift.hitDrones.add(drone);
          next = closestDrone(drones, gift.view.x, gift.view.y, gift.hitDrones);
        }
        if (next) {
          const velocity = giftVelocity(gift.view.x, gift.view.y, next);
          gift.vx = velocity.vx;
          gift.vy = velocity.vy;
          gift.ricochetsLeft--;
          gift.remainingMs = GIFT_LIFETIME_MS;
        } else {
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
