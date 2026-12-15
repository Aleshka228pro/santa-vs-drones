import Phaser from 'phaser';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from './world';

const RADII = [9, 12, 15]; // медь, серебро, золото
const MAX_RADIUS = Math.max(...RADII);
const CELL = 160;
const COLUMNS = Math.ceil(WORLD_WIDTH / CELL);
const VIEW_STEP = 48;
const MARGIN = VIEW_STEP + MAX_RADIUS + 8;
const STACK = 8;
const STACK_COLUMNS = Math.ceil(WORLD_WIDTH / STACK);
const PICKUP_BASE = PLAYER_RADIUS + 3;
const ATLAS = 'coin-sizes';
type Coin = { x: number; y: number; xp: number; frame: number };

// Blitter рисует все монеты одним слоем. Размеры кадров готовим один раз.
function prepareAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const source = scene.textures.get('coins').getSourceImage() as HTMLImageElement;
  const side = MAX_RADIUS * 2 + 2;
  const atlas = scene.textures.createCanvas(ATLAS, side * RADII.length, side);
  if (!atlas) throw new Error('Coin atlas is unavailable.');
  const ctx = atlas.getContext();
  ctx.imageSmoothingQuality = 'high';
  RADII.forEach((radius, frame) => {
    const size = radius * 2 + 2;
    const left = frame * side;
    ctx.drawImage(source, frame * 64, 0, 64, 64, left, 0, size, size);
    atlas.add(frame, 0, left, 0, size, size);
  });
  atlas.refresh();
}

export class Coins {
  private readonly cells = new Map<number, Coin[]>();
  private readonly layer: Phaser.GameObjects.Blitter;
  private readonly slots: Phaser.GameObjects.Bob[] = [];
  private readonly stacks = new Set<number>();
  private total = 0;
  private dirty = true;
  private readonly lastView = new Phaser.Geom.Rectangle();

  constructor(scene: Phaser.Scene) {
    prepareAtlas(scene);
    this.layer = scene.add.blitter(0, 0, ATLAS).setDepth(1);
    const refresh = () => this.syncView(scene.cameras.main.worldView);
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, refresh);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_RENDER, refresh);
    });
  }

  get available(): boolean { return this.total > 0; }

  drop(x: number, y: number, xp: number): void {
    const frame = xp >= 10 ? 2 : xp >= 3 ? 1 : 0;
    const radius = RADII[frame];
    y = Phaser.Math.Clamp(y, radius, WORLD_HEIGHT - radius);
    const id = Math.floor(y / CELL) * COLUMNS + Math.floor(x / CELL);
    let cell = this.cells.get(id);
    if (!cell) {
      cell = [];
      this.cells.set(id, cell);
    }
    cell.push({ x, y, xp, frame });
    this.total += xp;
    this.dirty = true;
  }

  private *cellsIn(left: number, top: number, right: number, bottom: number) {
    const first = Math.max(0, Math.floor(left / CELL));
    const last = Math.min(COLUMNS - 1, Math.floor(right / CELL));
    const end = Math.floor(Math.min(bottom, WORLD_HEIGHT - 1) / CELL);
    for (let row = Math.max(0, Math.floor(top / CELL)); row <= end; row++) {
      for (let col = first; col <= last; col++) {
        const cell = this.cells.get(row * COLUMNS + col);
        if (cell?.length) yield cell;
      }
    }
  }

  collect(x: number, y: number, pickup: number, needed: number): number {
    if (!this.total) return 0;
    const reach = (PICKUP_BASE + MAX_RADIUS) * pickup;
    let reward = 0;
    for (const cell of this.cellsIn(x - reach, y - reach, x + reach, y + reach)) {
      for (let i = cell.length - 1; i >= 0; i--) {
        const coin = cell[i];
        const radius = (PICKUP_BASE + RADII[coin.frame]) * pickup;
        if ((x - coin.x) ** 2 + (y - coin.y) ** 2 > radius ** 2) continue;
        cell.splice(i, 1);
        this.dirty = true;
        this.total -= coin.xp;
        reward += coin.xp;
        if (reward >= needed) return reward;
      }
    }
    return reward;
  }

  collectAll(): number {
    const reward = this.total;
    this.cells.clear();
    this.total = 0;
    this.dirty = true;
    return reward;
  }

  private syncView(view: Phaser.Geom.Rectangle): void {
    if (!this.total && !this.dirty) return;
    const last = this.lastView;
    if (!this.dirty && last.width === view.width && last.height === view.height &&
        Math.abs(last.x - view.x) < VIEW_STEP && Math.abs(last.y - view.y) < VIEW_STEP) return;
    last.setTo(view.x, view.y, view.width, view.height);
    this.dirty = false;
    this.stacks.clear();
    let used = 0;
    const left = view.left - MARGIN, right = view.right + MARGIN;
    const top = view.top - MARGIN, bottom = view.bottom + MARGIN;
    for (const cell of this.cellsIn(left, top, right, bottom)) {
      for (const coin of cell) {
        const { x, y, frame } = coin;
        if (x < left || x > right || y < top || y > bottom) continue;
        // Почти совпадающие монеты одного номинала делят рисунок, но подбираются независимо.
        const key = (Math.floor(y / STACK) * STACK_COLUMNS + Math.floor(x / STACK)) * RADII.length + frame;
        if (this.stacks.has(key)) continue;
        this.stacks.add(key);
        const slot = this.slots[used] ??= this.layer.create(0, 0, frame);
        const offset = RADII[frame] + 1;
        slot.setFrame(frame).setPosition(x - offset, y - offset).setVisible(true);
        used++;
      }
    }
    for (let i = used; i < this.slots.length && this.slots[i].visible; i++) this.slots[i].setVisible(false);
  }
}
