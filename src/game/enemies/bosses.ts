import Phaser from 'phaser';
import { addDrone, spawnDrone, type Drone } from './drones';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const COMMANDER_START_MS = 180_000;
const QUEEN_DEADLINE_MS = 360_000;
const QUEEN_DELAY_MIN_MS = 40_000;
const QUEEN_DELAY_MAX_MS = 60_000;
const RELEASE_INTERVAL_MS = 8_000;
const RELEASE_COUNT = 4;
const MAX_MINIS = 16;
const BOSS_MARGIN = 80;

export class Bosses {
  private commanderSpawned = false;
  private queenAt = QUEEN_DEADLINE_MS;
  private queen?: Drone;
  private releaseAt = Infinity;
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
    // Отдельный лимит позволяет выпускать четвёрки даже при заполненной обычной волне.
    const minis = drones.filter(drone => drone.kind === 'mini');
    for (let i = 0; i < minis.length + RELEASE_COUNT - MAX_MINIS; i++) {
      minis[i].view.destroy();
      drones.splice(drones.indexOf(minis[i]), 1);
    }
    const distance = queen.spacingRadius + 20;
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < RELEASE_COUNT; i++) {
      const angle = start + i * Math.PI * 2 / RELEASE_COUNT;
      addDrone(scene, drones, now, 'mini', queen.view.x + Math.cos(angle) * distance,
        queen.view.y + Math.sin(angle) * distance);
    }
  }
}
