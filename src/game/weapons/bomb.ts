import Phaser from 'phaser';
import type { DroneHit } from '../hitEffects';
import { closestDrone, type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

export const BOMB_BASE_DAMAGE = 5;
export const BOMB_BASE_RADIUS = 80;
const BOMB_BASE_SPEED = 280;
const BOMB_BASE_DELAY_MS = 2200;
const BOMB_SIZE = 32;
const BOMB_LIFETIME_MS = 3800;
const EXPLOSION_DISPLAY_MS = 350;
export const BOMB_RADIUS_PERCENT = 15;
const RADIUS_BONUS = 1 + BOMB_RADIUS_PERCENT / 100;
const SPEED_BONUS = 1.2;
export const BOMB_MAX_LEVEL = 10;

type BombShot = {
  view: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  remainingMs: number;
};

type Explosion = { view: Phaser.GameObjects.Arc; remainingMs: number };

export class Bomb {
  level = 0;
  private fireTimer = 0;
  private shots: BombShot[] = [];
  private explosions: Explosion[] = [];

  get canUpgrade(): boolean {
    return this.level < BOMB_MAX_LEVEL;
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
    drones: Drone[], fireRateMultiplier: number): void {
    if (this.level === 0) return;
    this.fireTimer -= deltaMs;
    if (this.fireTimer > 0 || drones.length === 0) return;
    const target = closestDrone(drones, player.x, player.y);
    if (!target) return;
    const view = scene.add.image(player.x, player.y, 'bomb').setDisplaySize(BOMB_SIZE, BOMB_SIZE).setDepth(3);
    const angle = Math.atan2(target.view.y - player.y, target.view.x - player.x);
    const speed = BOMB_BASE_SPEED * SPEED_BONUS ** (Number(this.level >= 5) + Number(this.level >= 7));
    this.shots.push({
      view, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, remainingMs: BOMB_LIFETIME_MS,
    });
    this.fireTimer = this.delayMs(fireRateMultiplier);
  }

  update(scene: Phaser.Scene, deltaMs: number, drones: Drone[], onHit: DroneHit): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const explosion = this.explosions[i];
      explosion.remainingMs -= deltaMs;
      if (explosion.remainingMs <= 0) {
        explosion.view.destroy();
        this.explosions.splice(i, 1);
      } else {
        explosion.view.setAlpha(explosion.remainingMs / EXPLOSION_DISPLAY_MS);
      }
    }

    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      shot.view.x += shot.vx * deltaMs / 1000;
      shot.view.y += shot.vy * deltaMs / 1000;
      shot.remainingMs -= deltaMs;
      const hit = drones.some(drone =>
        Phaser.Math.Distance.Between(shot.view.x, shot.view.y, drone.view.x, drone.view.y) <= drone.radius + BOMB_SIZE / 2);
      if (hit || shot.remainingMs <= 0 || shot.view.x < 0 || shot.view.x > WORLD_WIDTH ||
          shot.view.y < 0 || shot.view.y > WORLD_HEIGHT) {
        this.explode(scene, shot.view.x, shot.view.y, drones, onHit);
        shot.view.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  private explode(scene: Phaser.Scene, x: number, y: number, drones: Drone[], onHit: DroneHit): void {
    const radiusLevels = Number(this.level >= 2) + Number(this.level >= 3) +
      Number(this.level >= 6) + Number(this.level >= 9);
    const radius = BOMB_BASE_RADIUS * RADIUS_BONUS ** radiusLevels;
    const view = scene.add.circle(x, y, radius, 0xff8a30, 0.28)
      .setStrokeStyle(3, 0xffad52, 0.7).setDepth(2);
    this.explosions.push({ view, remainingMs: EXPLOSION_DISPLAY_MS });
    const damage = BOMB_BASE_DAMAGE * (this.level >= 10 ? 2 : 1);
    for (let i = drones.length - 1; i >= 0; i--) {
      const drone = drones[i];
      if (Phaser.Math.Distance.Between(x, y, drone.view.x, drone.view.y) > radius + drone.radius) continue;
      onHit(i, damage, 'bomb');
    }
  }

  private delayMs(fireRateMultiplier: number): number {
    const rate = (this.level >= 4 ? 1.1 : 1) * (this.level >= 8 ? 1.2 : 1);
    return BOMB_BASE_DELAY_MS / rate / fireRateMultiplier;
  }
}
