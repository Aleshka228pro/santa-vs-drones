import Phaser from 'phaser';
import type { DroneHit } from '../hitEffects';
import { type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

// Индекс — уровень оружия. На 7-м уровне сохраняется прирост +25% от 7 до 8,75.
const SNOWFLAKE_DAMAGE_BY_LEVEL = [0, 5, 5.4, 5.8, 6.2, 6.6, 7, 8.75, 9, 9.5, 10] as const;
const SNOWFLAKE_BASE_SPEED = 480;
const SNOWFLAKE_BASE_DELAY_MS = 1200;
const SNOWFLAKE_RATE_BONUS = 1.07;
const SNOWFLAKE_SPEED_BONUS = 1.4;
const SNOWFLAKE_SPREAD_RADIANS = Phaser.Math.DegToRad(13);
const SNOWFLAKE_LIFETIME_MS = 1600;
const SNOWFLAKE_SIZE = 30;
export const SNOWFLAKE_MAX_LEVEL = SNOWFLAKE_DAMAGE_BY_LEVEL.length - 1;

export function snowflakeDamage(level: number): number {
  return SNOWFLAKE_DAMAGE_BY_LEVEL[level];
}

type SnowflakeShot = {
  view: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  remainingMs: number;
  hitsLeft: number;
  hitDrones: Set<Drone>;
};

export class Snowflake {
  level = 0;
  private fireTimer = 0;
  private shots: SnowflakeShot[] = [];

  get canUpgrade(): boolean {
    return this.level < SNOWFLAKE_MAX_LEVEL;
  }

  upgrade(fireRateMultiplier: number): void {
    if (!this.canUpgrade) return;
    this.level++;
    this.shortenFireTimer(fireRateMultiplier);
  }

  shortenFireTimer(fireRateMultiplier: number): void {
    if (this.level > 0) this.fireTimer = Math.min(this.fireTimer, this.delayMs(fireRateMultiplier));
  }

  tryFire(scene: Phaser.Scene, deltaMs: number, player: Phaser.GameObjects.Image,
    direction: { x: number; y: number }, fireRateMultiplier: number): void {
    if (this.level === 0) return;
    this.fireTimer -= deltaMs;
    if (this.fireTimer > 0) return;

    const count = 1 + Number(this.level >= 2) + Number(this.level >= 9) + Number(this.level >= 10);
    const speed = SNOWFLAKE_BASE_SPEED * (this.level >= 5 ? SNOWFLAKE_SPEED_BONUS : 1);
    const angle = Math.atan2(direction.y, direction.x);
    for (let i = 0; i < count; i++) {
      const shotAngle = angle + (i - (count - 1) / 2) * SNOWFLAKE_SPREAD_RADIANS;
      const view = scene.add.image(player.x, player.y, 'snowflake').setDisplaySize(SNOWFLAKE_SIZE, SNOWFLAKE_SIZE);
      this.shots.push({
        view,
        vx: Math.cos(shotAngle) * speed,
        vy: Math.sin(shotAngle) * speed,
        remainingMs: SNOWFLAKE_LIFETIME_MS,
        hitsLeft: this.level >= 6 ? 2 : 1,
        hitDrones: new Set(),
      });
    }
    this.fireTimer = this.delayMs(fireRateMultiplier);
  }

  move(deltaMs: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      shot.view.x += shot.vx * deltaMs / 1000;
      shot.view.y += shot.vy * deltaMs / 1000;
      shot.remainingMs -= deltaMs;
      if (shot.remainingMs <= 0 || shot.view.x < -SNOWFLAKE_SIZE || shot.view.x > WORLD_WIDTH + SNOWFLAKE_SIZE ||
          shot.view.y < -SNOWFLAKE_SIZE || shot.view.y > WORLD_HEIGHT + SNOWFLAKE_SIZE) {
        shot.view.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  checkHits(drones: Drone[], onHit: DroneHit): void {
    const damage = snowflakeDamage(this.level);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      for (let j = drones.length - 1; j >= 0; j--) {
        const drone = drones[j];
        if (shot.hitDrones.has(drone) ||
            Phaser.Math.Distance.Between(shot.view.x, shot.view.y, drone.view.x, drone.view.y) > drone.radius + SNOWFLAKE_SIZE / 2) continue;
        shot.hitDrones.add(drone);
        onHit(j, damage, 'snowflake');
        shot.hitsLeft--;
        if (shot.hitsLeft === 0) {
          shot.view.destroy();
          this.shots.splice(i, 1);
          break;
        }
      }
    }
  }

  private delayMs(fireRateMultiplier: number): number {
    const rateLevels = Number(this.level >= 3) + Number(this.level >= 4) + Number(this.level >= 8);
    return SNOWFLAKE_BASE_DELAY_MS / SNOWFLAKE_RATE_BONUS ** rateLevels / fireRateMultiplier;
  }
}
