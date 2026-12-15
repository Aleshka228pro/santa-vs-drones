import Phaser from 'phaser';
import { damageDrone, type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const SNOWFLAKE_DAMAGE = 5;
const SNOWFLAKE_BASE_SPEED = 480;
const SNOWFLAKE_BASE_DELAY_MS = 1200;
const SNOWFLAKE_RATE_BONUS = 1.07;
const SNOWFLAKE_SPEED_BONUS = 1.4;
const SNOWFLAKE_DAMAGE_BONUS = 1.25;
const SNOWFLAKE_SPREAD_RADIANS = Phaser.Math.DegToRad(13);
const SNOWFLAKE_LIFETIME_MS = 1600;
const SNOWFLAKE_SIZE = 30;
export const SNOWFLAKE_MAX_LEVEL = 10;

type SnowflakeShot = {
  view: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  remainingMs: number;
  hitsLeft: number;
  hitDrones: Set<Drone>;
};

export class Snowflake {
  constructor(private readonly damageMultiplier = 1) {}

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

  checkHits(drones: Drone[], onKill: (x: number, y: number, xpReward: number) => void): void {
    const damage = SNOWFLAKE_DAMAGE * this.damageMultiplier * (this.level >= 7 ? SNOWFLAKE_DAMAGE_BONUS : 1);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      for (let j = drones.length - 1; j >= 0; j--) {
        const drone = drones[j];
        if (shot.hitDrones.has(drone) ||
            Phaser.Math.Distance.Between(shot.view.x, shot.view.y, drone.view.x, drone.view.y) > drone.radius + SNOWFLAKE_SIZE / 2) continue;
        shot.hitDrones.add(drone);
        if (damageDrone(drone, damage)) {
          const x = drone.view.x;
          const y = drone.view.y;
          drone.view.destroy();
          drones.splice(j, 1);
          onKill(x, y, drone.xpReward);
        }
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
