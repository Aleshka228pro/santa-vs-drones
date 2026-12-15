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

const MASS = { normal: 1, fast: 0.7, heavy: 3 } as const;
const SPACING = 2;
const MAX_STEP_SECONDS = 1 / 120;
const SEPARATION_RATE = 90;
const MIN_SPACING = 0.94;
const RETRY_RATIO = 0.76;
const MAX_PASSES = 4;
const MAX_DRONES = 70;
const DRONE_SPRITE_WIDTH = 54;
const DRONE_SPRITE_HEIGHT = 54;
const FAST_DRONE_SPEED_MULTIPLIER = 3;
const FAST_DRONE_SPRITE_SCALE = 1.3;
const HEAVY_DRONE_SPRITE_SCALE = 1.6;

export type Drone = {
  view: Phaser.GameObjects.Image;
  kind: keyof typeof MASS;
  speed: number;
  health: number;
  radius: number;
  xpReward: number;
  mass: number;
  spacingRadius: number;
};

export function spawnDrone(
  scene: Phaser.Scene, drones: Drone[], survivedMs: number, side = Phaser.Math.Between(0, 3),
  kind: keyof typeof MASS = 'normal',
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
  const radius = heavy ? DRONE_RADIUS * HEAVY_DRONE_SPRITE_SCALE : DRONE_RADIUS;
  drones.push({
    view,
    kind,
    speed: baseSpeed * (fast ? FAST_DRONE_SPEED_MULTIPLIER : 1),
    health: heavy ? HEAVY_DRONE_MAX_HEALTH : fast ? FAST_DRONE_MAX_HEALTH : DRONE_MAX_HEALTH,
    radius,
    mass: MASS[kind],
    spacingRadius: radius + (fast ? 0 : SPACING),
    xpReward: heavy ? HEAVY_DRONE_XP_REWARD : fast ? FAST_DRONE_XP_REWARD : DRONE_XP_REWARD,
  });
}

export function damageDrone(drone: Drone, damage: number): boolean {
  drone.health = Math.max(0, drone.health - damage);
  return drone.health === 0;
}

// Размер сектора не меньше дистанции контакта двух тяжёлых дронов. Внешний ряд пустых ячеек упрощает обход у стен.
const CELL_SIZE = Math.ceil(2 * (DRONE_RADIUS * HEAVY_DRONE_SPRITE_SCALE + SPACING));
const STRIDE = Math.ceil(WORLD_WIDTH / CELL_SIZE) + 2;
const ROWS = Math.ceil(WORLD_HEIGHT / CELL_SIZE) + 2;
const heads = new Int16Array(STRIDE * ROWS);
const next = new Int16Array(MAX_DRONES);

export function moveDrones(drones: Drone[], player: Phaser.GameObjects.Image, seconds: number): void {
  if (!drones.length || seconds <= 0) return;
  // Короткие шаги не дают быстрым дронам проскочить через толпу при низком FPS.
  const steps = Math.ceil(seconds / MAX_STEP_SECONDS);
  const dt = seconds / steps;
  const softness = 1 - Math.exp(-SEPARATION_RATE * dt);
  for (let step = 0; step < steps; step++) {
    for (const { view, speed } of drones) {
      const dx = player.x - view.x;
      const dy = player.y - view.y;
      if (step === 0 && dx !== 0) view.setFlipX(dx > 0);
      const distance = Math.sqrt(dx * dx + dy * dy);
      const fraction = distance > 0 ? Math.min(1, speed * dt / distance) : 0;
      view.x += dx * fraction;
      view.y += dy * fraction;
    }
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (!separateDrones(drones, player, softness, pass === 0 ? dt : 0)) break;
    }
  }
}

function separateDrones(drones: Drone[], player: Phaser.GameObjects.Image, softness: number, dt: number): boolean {
  heads.fill(-1);
  let crowded = false;
  for (let i = 0; i < drones.length; i++) {
    const a = drones[i];
    const col = Math.floor(a.view.x / CELL_SIZE) + 1;
    const row = Math.floor(a.view.y / CELL_SIZE) + 1;
    const cell = row * STRIDE + col;

    // В сетке только предыдущие дроны: каждая пара проверяется один раз за проход.
    for (let line = cell - STRIDE; line <= cell + STRIDE; line += STRIDE) {
      for (let k = line - 1; k <= line + 1; k++) {
        for (let j = heads[k]; j !== -1; j = next[j]) {
          const b = drones[j];
          const dx = a.view.x - b.view.x;
          const dy = a.view.y - b.view.y;
          const limit = a.spacingRadius + b.spacingRadius;
          const squared = dx * dx + dy * dy;
          if (squared >= limit * limit) continue;

          const distance = Math.sqrt(squared);
          // Совпавшим центрам задаём устойчивое направление по индексам пары.
          const angle = distance ? 0 : i * 2.4 + j * 1.7;
          const nx = distance ? dx / distance : Math.cos(angle);
          const ny = distance ? dy / distance : Math.sin(angle);
          // Мягко гасим касания и ограничиваем сильное наложение.
          const push = Math.max((limit - distance) * softness, limit * MIN_SPACING - distance);
          separatePair(a, b, nx, ny, push, player, dt);
          if (distance < limit * RETRY_RATIO) crowded = true;
        }
      }
    }
    next[i] = heads[cell];
    heads[cell] = i;
  }

  for (const { view, radius } of drones) {
    view.x = Phaser.Math.Clamp(view.x, radius, WORLD_WIDTH - radius);
    view.y = Phaser.Math.Clamp(view.y, radius, WORLD_HEIGHT - radius);
  }
  return crowded;
}

function separatePair(
  a: Drone, b: Drone, nx: number, ny: number, push: number, player: Phaser.GameObjects.Image, dt: number,
): void {
  const moveA = push * b.mass / (a.mass + b.mass);
  const moveB = push - moveA;
  a.view.x += nx * moveA;
  a.view.y += ny * moveA;
  b.view.x -= nx * moveB;
  b.view.y -= ny * moveB;

  if (dt > 0 && a.kind !== b.kind) {
    if (a.kind === 'fast') slide(a, player, nx, ny, push, dt);
    if (b.kind === 'fast') slide(b, player, -nx, -ny, push, dt);
  }
}

// Быстрый дрон обходит помеху по касательной, только если она впереди.
function slide(
  fast: Drone, player: Phaser.GameObjects.Image, nx: number, ny: number, push: number, dt: number,
): void {
  const dx = player.x - fast.view.x;
  const dy = player.y - fast.view.y;
  if (nx * dx + ny * dy >= 0 || !fast.speed) return;
  const amount = Math.min(push * 0.55, fast.speed * dt * 0.3);
  let side = nx * dy - ny * dx >= 0 ? 1 : -1;
  const x = fast.view.x - ny * side * amount;
  const y = fast.view.y + nx * side * amount;
  if (x < fast.radius || x > WORLD_WIDTH - fast.radius || y < fast.radius || y > WORLD_HEIGHT - fast.radius) {
    side = -side;
  }
  fast.view.x -= ny * side * amount;
  fast.view.y += nx * side * amount;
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
