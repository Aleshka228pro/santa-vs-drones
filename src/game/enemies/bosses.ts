import Phaser from 'phaser';
import { addDrone, QUEEN_RAGE_HP, spawnDrone, type Drone } from './drones';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const COMMANDER_START_MS = 180_000;
const QUEEN_DEADLINE_MS = 360_000;
const QUEEN_DELAY_MIN_MS = 40_000;
const QUEEN_DELAY_MAX_MS = 60_000;
const RELEASE_INTERVAL_MS = 5_000;
const RELEASE_COUNT = 4;
const MAX_RELEASES = 4;
const BOSS_MARGIN = 80;
const CHEST_SIZE = 58;
const CHEST_REACH = PLAYER_RADIUS + 22;

export class Bosses {
  private commanderSpawned = false;
  private queenAt = QUEEN_DEADLINE_MS;
  private queen?: Drone;
  private releaseAt = Infinity;
  private readonly chests: { view: Phaser.GameObjects.Image; upgrades: number }[] = [];
  private readonly bars = new Map<Drone, { row: HTMLElement; bar: HTMLProgressElement; value: HTMLElement }>();
  commanderDefeated = false;

  constructor(private readonly hud: HTMLElement) {
    hud.replaceChildren();
  }

  advance(scene: Phaser.Scene, drones: Drone[], now: number): void {
    if (!this.commanderSpawned && now >= COMMANDER_START_MS) {
      this.spawn(scene, drones, now, 'commander');
      this.commanderSpawned = true;
    }
    if (now >= this.queenAt) {
      this.queen = this.spawn(scene, drones, now, 'queen');
      this.queenAt = Infinity;
      this.releaseAt = now + RELEASE_INTERVAL_MS;
    }
    if (this.queen && now >= this.releaseAt) {
      this.release(scene, drones, now, this.queen);
      this.releaseAt += RELEASE_INTERVAL_MS;
    }
  }

  onHit(drone: Drone, now: number): void {
    const display = this.bars.get(drone);
    if (!display) return;
    const { row, bar, value } = display;
    if (drone.health > 0) {
      bar.value = drone.health;
      value.textContent = `${Math.ceil(drone.health)} / ${bar.max}`;
      return;
    }
    row.remove();
    this.bars.delete(drone);
    const { scene, x, y } = drone.view;
    const view = scene.add.image(x, y, 'chest').setDisplaySize(CHEST_SIZE, CHEST_SIZE).setDepth(2);
    this.chests.push({ view, upgrades: drone.kind === 'commander' ? 1 : 2 });
    if (drone.kind === 'commander') {
      this.commanderDefeated = true;
      // Если матка уже вышла по таймеру, повторно её не вызываем.
      if (this.queenAt !== Infinity) {
        this.queenAt = Math.min(this.queenAt, now + Phaser.Math.Between(QUEEN_DELAY_MIN_MS, QUEEN_DELAY_MAX_MS));
      }
    } else {
      this.queen = undefined;
    }
  }

  collectChest(player: Phaser.GameObjects.Image): number {
    for (let index = 0; index < this.chests.length; index++) {
      const { view, upgrades } = this.chests[index];
      if ((view.x - player.x) ** 2 + (view.y - player.y) ** 2 > CHEST_REACH ** 2) continue;
      this.chests.splice(index, 1);
      view.destroy();
      return upgrades;
    }
    return 0;
  }

  private spawn(scene: Phaser.Scene, drones: Drone[], now: number, kind: 'commander' | 'queen'): Drone {
    // У границы карты выбираем сторону, где босс может появиться за пределами экрана.
    const view = scene.cameras.main.worldView;
    const space = [view.left, WORLD_WIDTH - view.right, view.top, WORLD_HEIGHT - view.bottom];
    const sides = [0, 1, 2, 3].filter(side => space[side] >= BOSS_MARGIN * 2);
    const side = sides.length ? Phaser.Utils.Array.GetRandom(sides) : space.indexOf(Math.max(...space));
    const drone = spawnDrone(scene, drones, now, side, kind);
    const row = document.createElement('label');
    row.className = `boss-bar ${kind}`;
    const name = kind === 'commander' ? 'Командир' : 'Дрон-матка';
    const bar = document.createElement('progress');
    bar.max = drone.health;
    bar.value = drone.health;
    const value = document.createElement('span');
    value.textContent = `${drone.health} / ${drone.health}`;
    row.append(name, bar, value);
    this.hud.append(row);
    this.bars.set(drone, { row, bar, value });
    return drone;
  }

  private release(scene: Phaser.Scene, drones: Drone[], now: number, queen: Drone): void {
    const enraged = queen.health <= QUEEN_RAGE_HP;
    const count = RELEASE_COUNT + Number(enraged);
    // У каждого типа подкрепления есть место для четырёх волн.
    for (const kind of ['mini', 'fastMini'] as const) {
      const batch = kind === 'mini' ? RELEASE_COUNT : Number(enraged);
      if (!batch) continue;
      const existing = drones.filter(drone => drone.kind === kind);
      const excess = existing.length + batch - batch * MAX_RELEASES;
      for (let i = 0; i < excess; i++) {
        existing[i].view.destroy();
        drones.splice(drones.indexOf(existing[i]), 1);
      }
    }
    const distance = queen.spacingRadius + 20;
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const angle = start + i * Math.PI * 2 / count;
      const kind = i < RELEASE_COUNT ? 'mini' : 'fastMini';
      addDrone(scene, drones, now, kind, queen.view.x + Math.cos(angle) * distance,
        queen.view.y + Math.sin(angle) * distance);
    }
  }
}
