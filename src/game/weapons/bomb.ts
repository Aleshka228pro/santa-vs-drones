import Phaser from 'phaser';
import { closestDrone, damageDrone, type Drone } from '../enemies/drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const BOMB_BASE_DAMAGE = 6;
const BOMB_BASE_RADIUS = 80;
const BOMB_BASE_SPEED = 280;
const BOMB_BASE_DELAY_MS = 2200;
const BOMB_SIZE = 32;
const BOMB_LIFETIME_MS = 3800;
const EXPLOSION_DISPLAY_MS = 350;
const AREA_BONUS = 1.2;
const SPEED_BONUS = 1.2;
export const BOMB_MAX_LEVEL = 10;

type BombShot = {
  view: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  remainingMs: number;
  target?: Drone;
};

type Explosion = { view: Phaser.GameObjects.Arc; remainingMs: number };

export class Bomb {
  constructor(private readonly damageMultiplier = 1) {}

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
    this.shots.push({ view, vx: 0, vy: 0, remainingMs: BOMB_LIFETIME_MS, target });
    this.fireTimer = this.delayMs(fireRateMultiplier);
  }

  update(scene: Phaser.Scene, deltaMs: number, drones: Drone[], onKill: (x: number, y: number, xpReward: number) => void): void {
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

    const speed = BOMB_BASE_SPEED * SPEED_BONUS ** (Number(this.level >= 5) + Number(this.level >= 7));
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      if (!shot.target || !drones.includes(shot.target)) {
        shot.target = closestDrone(drones, shot.view.x, shot.view.y);
      }
      if (shot.target) {
        const dx = shot.target.view.x - shot.view.x;
        const dy = shot.target.view.y - shot.view.y;
        const distance = Math.hypot(dx, dy) || 1;
        shot.vx = dx / distance * speed;
        shot.vy = dy / distance * speed;
      }
      shot.view.x += shot.vx * deltaMs / 1000;
      shot.view.y += shot.vy * deltaMs / 1000;
      shot.remainingMs -= deltaMs;
      const hit = drones.some(drone =>
        Phaser.Math.Distance.Between(shot.view.x, shot.view.y, drone.view.x, drone.view.y) <= drone.radius + BOMB_SIZE / 2);
      if (hit || shot.remainingMs <= 0 || shot.view.x < 0 || shot.view.x > WORLD_WIDTH ||
          shot.view.y < 0 || shot.view.y > WORLD_HEIGHT) {
        this.explode(scene, shot.view.x, shot.view.y, drones, onKill);
        shot.view.destroy();
        this.shots.splice(i, 1);
      }
    }
  }

  private explode(scene: Phaser.Scene, x: number, y: number, drones: Drone[], onKill: (x: number, y: number, xpReward: number) => void): void {
    const areaLevels = Number(this.level >= 2) + Number(this.level >= 3) +
      Number(this.level >= 6) + Number(this.level >= 9);
    const radius = BOMB_BASE_RADIUS * AREA_BONUS ** areaLevels;
    const view = scene.add.circle(x, y, radius, 0xff8a30, 0.28)
      .setStrokeStyle(3, 0xffad52, 0.7).setDepth(2);
    this.explosions.push({ view, remainingMs: EXPLOSION_DISPLAY_MS });
    const damage = BOMB_BASE_DAMAGE * this.damageMultiplier * (this.level >= 10 ? 2 : 1);
    for (let i = drones.length - 1; i >= 0; i--) {
      const drone = drones[i];
      if (Phaser.Math.Distance.Between(x, y, drone.view.x, drone.view.y) > radius + drone.radius) continue;
      if (damageDrone(drone, damage)) {
        const killX = drone.view.x;
        const killY = drone.view.y;
        drone.view.destroy();
        drones.splice(i, 1);
        onKill(killX, killY, drone.xpReward);
      }
    }
  }

  private delayMs(fireRateMultiplier: number): number {
    const rate = (this.level >= 4 ? 1.1 : 1) * (this.level >= 8 ? 1.2 : 1);
    return BOMB_BASE_DELAY_MS / rate / fireRateMultiplier;
  }
}
