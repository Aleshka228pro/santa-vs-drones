import Phaser from 'phaser';
import { GAME_BALANCE } from '../balance';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

export const DRONE_RADIUS = 18;
export const DRONE_MAX_HEALTH = 10;
export const FAST_DRONE_MAX_HEALTH = 5;
export const HEAVY_DRONE_MAX_HEALTH = 25;
const DRONE_XP_REWARD = 1;
const FAST_DRONE_XP_REWARD = 3;
const HEAVY_DRONE_XP_REWARD = 10;

const DRONE_SEPARATION_PADDING = 8;
const DRONE_SEPARATION_PASSES = 3;
const MAX_DRONES = 70;
const DRONE_SPRITE_WIDTH = 54;
const DRONE_SPRITE_HEIGHT = 54;
const FAST_DRONE_SPEED_MULTIPLIER = 3;
const FAST_DRONE_SPRITE_SCALE = 1.3;
const HEAVY_DRONE_SPRITE_SCALE = 1.6;

export type Drone = { view: Phaser.GameObjects.Image; speed: number; health: number; radius: number; xpReward: number };

export function spawnDrone(
  scene: Phaser.Scene, drones: Drone[], survivedMs: number, side = Phaser.Math.Between(0, 3),
  kind: 'normal' | 'fast' | 'heavy' = 'normal',
): void {
  if (drones.length >= MAX_DRONES) return;
  const fast = kind === 'fast';
  const heavy = kind === 'heavy';
  const viewBounds = scene.cameras.main.worldView;
  const x = side === 0 ? viewBounds.left - 35 : side === 1 ? viewBounds.right + 35 :
    Phaser.Math.Between(viewBounds.left + 30, viewBounds.right - 30);
  const y = side === 2 ? viewBounds.top - 35 : side === 3 ? viewBounds.bottom + 35 :
    Phaser.Math.Between(viewBounds.top + 30, viewBounds.bottom - 30);
  const spawnX = Phaser.Math.Clamp(x, 24, WORLD_WIDTH - 24);
  const spawnY = Phaser.Math.Clamp(y, 24, WORLD_HEIGHT - 24);
  const view = scene.add.image(spawnX, spawnY, heavy ? 'drone-heavy' : fast ? 'drone-fast' : 'drone');
  const spriteScale = heavy ? HEAVY_DRONE_SPRITE_SCALE : fast ? FAST_DRONE_SPRITE_SCALE : 1;
  view.setDisplaySize(DRONE_SPRITE_WIDTH * spriteScale, DRONE_SPRITE_HEIGHT * spriteScale);
  const baseSpeed = GAME_BALANCE.droneBaseSpeed + Math.min(100, survivedMs / 1000);
  drones.push({
    view,
    speed: baseSpeed * (fast ? FAST_DRONE_SPEED_MULTIPLIER : 1),
    health: heavy ? HEAVY_DRONE_MAX_HEALTH : fast ? FAST_DRONE_MAX_HEALTH : DRONE_MAX_HEALTH,
    radius: heavy ? DRONE_RADIUS * HEAVY_DRONE_SPRITE_SCALE : DRONE_RADIUS,
    xpReward: heavy ? HEAVY_DRONE_XP_REWARD : fast ? FAST_DRONE_XP_REWARD : DRONE_XP_REWARD,
  });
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
}

function separateDrones(drones: Drone[]): void {
  for (let pass = 0; pass < DRONE_SEPARATION_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < drones.length; i++) {
      const a = drones[i].view;
      for (let j = i + 1; j < drones.length; j++) {
        const b = drones[j].view;
        const minDistance = drones[i].radius + drones[j].radius + DRONE_SEPARATION_PADDING;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared >= minDistance ** 2) continue;
        moved = true;
        const distance = Math.sqrt(distanceSquared);
        if (distance === 0) {
          const angle = i * 2.4 + j * 1.7;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
        } else {
          dx /= distance;
          dy /= distance;
        }
        const push = (minDistance - distance) / 2;
        a.x += dx * push;
        a.y += dy * push;
        b.x -= dx * push;
        b.y -= dy * push;
      }
    }
    for (const drone of drones) {
      const { view, radius } = drone;
      const x = Phaser.Math.Clamp(view.x, radius, WORLD_WIDTH - radius);
      const y = Phaser.Math.Clamp(view.y, radius, WORLD_HEIGHT - radius);
      if (x !== view.x || y !== view.y) {
        view.setPosition(x, y);
        moved = true;
      }
    }
    if (!moved) break;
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
