import Phaser from 'phaser';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

export const DRONE_RADIUS = 18;
export const DRONE_MAX_HEALTH = 10;

const DRONE_SEPARATION_DISTANCE = 44;
const DRONE_SEPARATION_DISTANCE_SQUARED = DRONE_SEPARATION_DISTANCE ** 2;
const DRONE_SEPARATION_PASSES = 3;
const MAX_DRONES = 70;
const DRONE_SPRITE_WIDTH = 54;
const DRONE_SPRITE_HEIGHT = 54;
const FAST_DRONE_SPEED_MULTIPLIER = 2;
const FAST_DRONE_GLOW_RADIUS = 34;

export type Drone = { view: Phaser.GameObjects.Image; speed: number; health: number; glow?: Phaser.GameObjects.Arc };

export function spawnDrone(
  scene: Phaser.Scene, drones: Drone[], survivedMs: number, side = Phaser.Math.Between(0, 3), fast = false,
): void {
  if (drones.length >= MAX_DRONES) return;
  const viewBounds = scene.cameras.main.worldView;
  const x = side === 0 ? viewBounds.left - 35 : side === 1 ? viewBounds.right + 35 :
    Phaser.Math.Between(viewBounds.left + 30, viewBounds.right - 30);
  const y = side === 2 ? viewBounds.top - 35 : side === 3 ? viewBounds.bottom + 35 :
    Phaser.Math.Between(viewBounds.top + 30, viewBounds.bottom - 30);
  const spawnX = Phaser.Math.Clamp(x, 24, WORLD_WIDTH - 24);
  const spawnY = Phaser.Math.Clamp(y, 24, WORLD_HEIGHT - 24);
  const view = scene.add.image(spawnX, spawnY, 'drone');
  view.setDisplaySize(DRONE_SPRITE_WIDTH, DRONE_SPRITE_HEIGHT);
  const glow = fast ? scene.add.circle(spawnX, spawnY, FAST_DRONE_GLOW_RADIUS, 0xff3333, 0.3)
    .setStrokeStyle(3, 0xff5555, 0.9).setDepth(1) : undefined;
  if (fast) view.setTint(0xff9999).setDepth(2);
  const baseSpeed = 95 + Math.min(100, survivedMs / 1000);
  drones.push({ view, glow, speed: baseSpeed * (fast ? FAST_DRONE_SPEED_MULTIPLIER : 1), health: DRONE_MAX_HEALTH });
}

export function destroyDrone(drone: Drone): void {
  drone.view.destroy();
  drone.glow?.destroy();
}

export function damageDrone(drone: Drone, damage: number): boolean {
  drone.health = Math.max(0, drone.health - damage);
  return drone.health === 0;
}

export function moveDrones(drones: Drone[], player: Phaser.GameObjects.Image, seconds: number): void {
  for (const drone of drones) {
    const dx = player.x - drone.view.x;
    const dy = player.y - drone.view.y;
    if (dx > 0) drone.view.setFlipX(true);
    else if (dx < 0) drone.view.setFlipX(false);
    const length = Math.hypot(dx, dy) || 1;
    drone.view.x += (dx / length) * drone.speed * seconds;
    drone.view.y += (dy / length) * drone.speed * seconds;
  }
  separateDrones(drones);
  for (const drone of drones) drone.glow?.setPosition(drone.view.x, drone.view.y);
}

function separateDrones(drones: Drone[]): void {
  for (let pass = 0; pass < DRONE_SEPARATION_PASSES; pass++) {
    for (let i = 0; i < drones.length; i++) {
      const a = drones[i].view;
      for (let j = i + 1; j < drones.length; j++) {
        const b = drones[j].view;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared >= DRONE_SEPARATION_DISTANCE_SQUARED) continue;
        const distance = Math.sqrt(distanceSquared);
        if (distance === 0) {
          const angle = i * 2.4 + j * 1.7;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
        } else {
          dx /= distance;
          dy /= distance;
        }
        const push = (DRONE_SEPARATION_DISTANCE - distance) / 2;
        a.x += dx * push;
        a.y += dy * push;
        b.x -= dx * push;
        b.y -= dy * push;
      }
    }
    for (const drone of drones) {
      drone.view.x = Phaser.Math.Clamp(drone.view.x, DRONE_RADIUS, WORLD_WIDTH - DRONE_RADIUS);
      drone.view.y = Phaser.Math.Clamp(drone.view.y, DRONE_RADIUS, WORLD_HEIGHT - DRONE_RADIUS);
    }
  }
}

export function closestDrone(drones: Drone[], x: number, y: number): Drone | undefined {
  let closest: Drone | undefined;
  let bestDistance = Infinity;
  for (const drone of drones) {
    const distance = (drone.view.x - x) ** 2 + (drone.view.y - y) ** 2;
    if (distance < bestDistance) {
      closest = drone;
      bestDistance = distance;
    }
  }
  return closest;
}
