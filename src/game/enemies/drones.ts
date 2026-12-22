import Phaser from 'phaser';
import { GAME_BALANCE } from '../balance';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';
import type { Attack } from './attacks';

const fastStats = { radius: 18, mass: 0.7, speed: 2.43675, hp: 5 };
const types = {
  normal:    { texture: 'drone',           size: 54,   radius: 18,   mass: 1,   speed: 1,   hp: 10,  xp: 1 },
  fast:      { texture: 'drone-fast',      size: 70.2, ...fastStats, xp: 3 },
  heavy:     { texture: 'drone-heavy',     size: 86.4, radius: 28.8, mass: 3,   speed: 1,   hp: 25,  xp: 3 },
  sniper:    { texture: 'drone-sniper',    size: 76,   radius: 25,   mass: 2,   speed: 0.9, hp: 20,  xp: 10 },
  rammer:    { texture: 'drone-destroyer', size: 76,   radius: 25,   mass: 3,   speed: 0.8, hp: 30,  xp: 10 },
  commander: { texture: 'drone-commander', size: 144,  radius: 46,   mass: 10,  speed: 1,   hp: 700, xp: 100 },
  queen:     { texture: 'drone-queen',     size: 160,  radius: 54,   mass: 12,  speed: 0.6, hp: 1000, xp: 200 },
  destroyer: { texture: 'drone-destroyer', size: 224,  radius: 76,   mass: 18,  speed: 0.7, hp: 3000, xp: 300 },
  mini:      { texture: 'drone-mini',      size: 44,   radius: 14,   mass: 0.6, speed: 1,   hp: 9,   xp: 0 },
  fastMini:  { texture: 'drone-mini',      size: 54,   ...fastStats, xp: 0 },
} as const;
export type DroneKind = keyof typeof types;
const COMMANDER_RAGE_HP = types.commander.hp - 400;
export const QUEEN_RAGE_HP = types.queen.hp / 2;
export const DESTROYER_DOUBLE_HP = types.destroyer.hp * 0.6;
export const DESTROYER_RAGE_HP = types.destroyer.hp * 0.3;
const COMMANDER_RAGE_SPEED = 1.2;
const SPACING = 2;
const MAX_STEP_SECONDS = 1 / 120;
const SEPARATION_RATE = 90;
const MIN_SPACING = 0.94;
const RETRY_RATIO = 0.76;
const MAX_PASSES = 4;
const MIN_SPAWN_DISTANCE = 220;
const FAST_SPAWN_DISTANCE = 320;

export type Drone = {
  view: Phaser.GameObjects.Image;
  kind: DroneKind;
  speed: number;
  health: number;
  radius: number;
  xpReward: number;
  mass: number;
  spacingRadius: number;
  attack?: Attack;
};

export function preloadDrones(scene: Phaser.Scene): void {
  const textures = new Set(Object.values(types).map(type => type.texture));
  for (const texture of textures) scene.load.image(texture, `./images/${texture}.png`);
}

function isFast(kind: DroneKind): boolean {
  return kind === 'fast' || kind === 'fastMini';
}

export function isReinforcement(drone: Drone): boolean {
  return drone.kind === 'mini' || drone.kind === 'fastMini' || drone.kind === 'rammer';
}

export function isBoss(drone: Drone): boolean {
  return drone.kind === 'commander' || drone.kind === 'queen' || drone.kind === 'destroyer';
}

export function spawnDrone(
  player: Phaser.GameObjects.Image, drones: Drone[], survivedMs: number,
  kind: DroneKind = 'normal', preferredSide?: number,
): Drone {
  const scene = player.scene;
  const view = scene.cameras.main.worldView;
  const margin = Math.max(35, types[kind].size / 2);
  const distance = isFast(kind) ? FAST_SPAWN_DISTANCE : MIN_SPAWN_DISTANCE;
  // Слева, справа, сверху и снизу ищем место за экраном с запасом до игрока.
  const left = Math.min(view.left - margin, player.x - distance);
  const right = Math.max(view.right + margin, player.x + distance);
  const top = Math.min(view.top - margin, player.y - distance);
  const bottom = Math.max(view.bottom + margin, player.y + distance);
  const sides: number[] = [];
  if (left >= margin) sides.push(0);
  if (right <= WORLD_WIDTH - margin) sides.push(1);
  if (top >= margin) sides.push(2);
  if (bottom <= WORLD_HEIGHT - margin) sides.push(3);

  // Если видна почти вся карта, выбираем дальний от игрока край.
  if (!sides.length) {
    const x = player.x < WORLD_WIDTH / 2 ? WORLD_WIDTH - margin : margin;
    return addDrone(scene, drones, survivedMs, kind, x, Phaser.Math.FloatBetween(margin, WORLD_HEIGHT - margin));
  }

  const side = preferredSide !== undefined && sides.includes(preferredSide)
    ? preferredSide : Phaser.Utils.Array.GetRandom(sides);
  const x = side === 0 ? left : side === 1 ? right :
    Phaser.Math.FloatBetween(Math.max(view.left, 0) + margin, Math.min(view.right, WORLD_WIDTH) - margin);
  const y = side === 2 ? top : side === 3 ? bottom :
    Phaser.Math.FloatBetween(Math.max(view.top, 0) + margin, Math.min(view.bottom, WORLD_HEIGHT) - margin);
  return addDrone(scene, drones, survivedMs, kind, x, y);
}

export function addDrone(
  scene: Phaser.Scene, drones: Drone[], survivedMs: number, kind: DroneKind, x: number, y: number,
): Drone {
  const { texture, size, radius, mass, speed, hp, xp } = types[kind];
  const inset = Math.max(24, radius);
  const view = scene.add.image(Phaser.Math.Clamp(x, inset, WORLD_WIDTH - inset),
    Phaser.Math.Clamp(y, inset, WORLD_HEIGHT - inset), texture).setDisplaySize(size, size);
  if (kind === 'fastMini') view.setTint(0xcc8fcd);
  const baseSpeed = GAME_BALANCE.droneBaseSpeed + Math.min(100, survivedMs / 1000);
  const drone = {
    view, kind, speed: baseSpeed * speed, health: hp, radius, mass,
    spacingRadius: radius + (isFast(kind) ? 0 : SPACING), xpReward: xp,
  };
  drones.push(drone);
  return drone;
}

export function damageDrone(drone: Drone, damage: number): boolean {
  const previous = drone.health;
  drone.health = Math.max(0, drone.health - damage);
  if (drone.kind === 'commander' && previous > COMMANDER_RAGE_HP && drone.health <= COMMANDER_RAGE_HP) {
    drone.speed *= COMMANDER_RAGE_SPEED;
  }
  if (drone.kind === 'destroyer' && previous > DESTROYER_RAGE_HP && drone.health <= DESTROYER_RAGE_HP) {
    drone.speed *= 1.3;
  }
  return drone.health === 0;
}

// Соседние сектора должны покрывать контакт даже двух боссов.
const CELL_SIZE = Math.ceil(2 * (Math.max(...Object.values(types).map(type => type.radius)) + SPACING));
const STRIDE = Math.ceil(WORLD_WIDTH / CELL_SIZE) + 2;
const ROWS = Math.ceil(WORLD_HEIGHT / CELL_SIZE) + 2;
const heads = new Int16Array(STRIDE * ROWS);
const next: number[] = [];

export function moveDrones(drones: Drone[], player: Phaser.GameObjects.Image, seconds: number): void {
  if (!drones.length || seconds <= 0) return;
  // Короткие шаги не дают быстрым дронам проскочить через толпу при низком FPS.
  const steps = Math.ceil(seconds / MAX_STEP_SECONDS);
  const dt = seconds / steps;
  const softness = 1 - Math.exp(-SEPARATION_RATE * dt);
  for (let step = 0; step < steps; step++) {
    for (const { view, speed, attack } of drones) {
      if (attack) {
        view.x += attack.vx * dt;
        view.y += attack.vy * dt;
        continue;
      }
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
  // Толпа не должна сдвигать предупреждение или отклонять дрон от линии рывка.
  if (a.attack?.locked && b.attack?.locked) return;
  const moveA = a.attack?.locked ? 0 : b.attack?.locked ? push : push * b.mass / (a.mass + b.mass);
  const moveB = push - moveA;
  a.view.x += nx * moveA;
  a.view.y += ny * moveA;
  b.view.x -= nx * moveB;
  b.view.y -= ny * moveB;

  if (dt > 0 && a.kind !== b.kind) {
    if (isFast(a.kind)) slide(a, player, nx, ny, push, dt);
    if (isFast(b.kind)) slide(b, player, -nx, -ny, push, dt);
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

export function closestDrone(drones: Drone[], x: number, y: number, excluded?: ReadonlySet<Drone>): Drone | undefined {
  let closest: Drone | undefined;
  let bestDistance = Infinity;
  for (const drone of drones) {
    if (excluded?.has(drone)) continue;
    const distance = (drone.view.x - x) ** 2 + (drone.view.y - y) ** 2;
    if (distance < bestDistance) {
      closest = drone;
      bestDistance = distance;
    }
  }
  return closest;
}
