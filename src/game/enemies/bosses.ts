import Phaser from 'phaser';
import { addDrone, DESTROYER_DOUBLE_HP, QUEEN_RAGE_HP, spawnDrone, type Drone } from './drones';
import { PLAYER_RADIUS } from '../world';
import type { GameAudio } from '../GameAudio';

const COMMANDER_START_MS = 180_000;
const QUEEN_DELAY_MS = 60_000;
const DESTROYER_START_MS = 600_000;
const RAMMER_INTERVAL_MS = 10_000;
const RAMMER_LIMIT = 6;
const bossNames = { commander: 'Командир', queen: 'Дрон-матка', destroyer: 'Разрушитель' };
type BossKind = keyof typeof bossNames;
const RELEASE_INTERVAL_MS = 5_000;
const RELEASE_COUNT = 4;
const MAX_RELEASES = 4;
const CHEST_SIZE = 58;
const CHEST_REACH = PLAYER_RADIUS + 22;

export class Bosses {
  private commanderSpawned = false;
  private queenAt = Infinity;
  private destroyerSpawned = false;
  private rammerAt = Infinity;
  private queen?: Drone;
  private releaseAt = Infinity;
  private readonly chests: { view: Phaser.GameObjects.Image; upgrades: number }[] = [];
  private readonly bars = new Map<Drone, { kind: BossKind; row: HTMLElement; bar: HTMLProgressElement; value: HTMLElement }>();
  commanderDefeated = false;
  destroyerDefeated = false;
  queenDefeatedAt = Infinity;

  constructor(
    private readonly hud: HTMLElement,
    private readonly audio: GameAudio,
    private readonly onBoss: (kind: BossKind, event: 'spawn' | 'killed') => void,
  ) {
    hud.replaceChildren();
  }

  advance(player: Phaser.GameObjects.Image, drones: Drone[], now: number): void {
    if (!this.commanderSpawned && now >= COMMANDER_START_MS) {
      this.spawn(player, drones, now, 'commander');
      this.commanderSpawned = true;
    }
    if (now >= this.queenAt) {
      this.queen = this.spawn(player, drones, now, 'queen');
      this.queenAt = Infinity;
      this.releaseAt = now + RELEASE_INTERVAL_MS;
    }
    if (this.queen && now >= this.releaseAt) {
      this.release(player.scene, drones, now, this.queen);
      this.releaseAt += RELEASE_INTERVAL_MS;
    }
    if (!this.destroyerSpawned && now >= DESTROYER_START_MS) {
      this.spawn(player, drones, now, 'destroyer');
      this.destroyerSpawned = true;
    }
    if (now >= this.rammerAt) {
      const active = drones.filter(d => d.kind === 'rammer');
      for (const old of active.slice(0, Math.max(0, active.length + 2 - RAMMER_LIMIT))) {
        old.view.destroy();
        drones.splice(drones.indexOf(old), 1);
      }
      for (let i = 0; i < 2; i++) spawnDrone(player, drones, now, 'rammer');
      this.rammerAt = now + RAMMER_INTERVAL_MS;
    }
  }

  onHit(drone: Drone, now: number): void {
    const display = this.bars.get(drone);
    if (!display) return;
    const { row, bar, value } = display;
    if (drone.health > 0) {
      if (drone.kind === 'destroyer' && drone.health <= DESTROYER_DOUBLE_HP && this.rammerAt === Infinity) {
        this.rammerAt = now;
      }
      bar.value = drone.health;
      value.textContent = `${Math.ceil(drone.health)} / ${bar.max}`;
      return;
    }
    this.audio.effect('victory');
    row.remove();
    this.bars.delete(drone);
    this.onBoss(display.kind, 'killed');
    const { scene, x, y } = drone.view;
    const view = scene.add.image(x, y, 'chest').setDisplaySize(CHEST_SIZE, CHEST_SIZE).setDepth(2);
    this.chests.push({ view, upgrades: drone.kind === 'commander' ? 1 : drone.kind === 'queen' ? 2 : 3 });
    if (drone.kind === 'commander') {
      this.commanderDefeated = true;
      this.queenAt = now + QUEEN_DELAY_MS;
    } else if (drone.kind === 'queen') {
      this.queen = undefined;
      this.queenDefeatedAt = now;
    } else if (drone.kind === 'destroyer') {
      this.destroyerDefeated = true;
      this.rammerAt = Infinity;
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

  private spawn(player: Phaser.GameObjects.Image, drones: Drone[], now: number, kind: BossKind): Drone {
    const drone = spawnDrone(player, drones, now, kind);
    this.audio.effect('warning');
    const row = document.createElement('label');
    row.className = `boss-bar ${kind}`;
    const name = bossNames[kind];
    const bar = document.createElement('progress');
    bar.max = drone.health;
    bar.value = drone.health;
    const value = document.createElement('span');
    value.textContent = `${drone.health} / ${drone.health}`;
    row.append(name, bar, value);
    this.hud.append(row);
    this.bars.set(drone, { kind, row, bar, value });
    this.onBoss(kind, 'spawn');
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
