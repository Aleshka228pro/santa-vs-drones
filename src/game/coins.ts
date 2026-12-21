import Phaser from 'phaser';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from './world';

const RADII = [9, 12, 15, 18]; // медь, серебро, золото, жетон опыта
const XP_FRAME = 3;
const GOLD_VALUE = 10;
const BOSS_GOLD_COUNT = 5;
const CHEST_OFFSET = 56;
const MAX_RADIUS = Math.max(...RADII);
const CELL = 160;
const COLUMNS = Math.ceil(WORLD_WIDTH / CELL);
const VIEW_STEP = 48;
const MARGIN = VIEW_STEP + MAX_RADIUS + 8;
const STACK = 8;
const STACK_COLUMNS = Math.ceil(WORLD_WIDTH / STACK);
const PICKUP_BASE = PLAYER_RADIUS + 3;
const COIN_PICKUP_SCALE = 1.5;
const PICKUP_RADII = RADII.map((radius, frame) =>
  (PICKUP_BASE + radius) * (frame === XP_FRAME ? 1 : COIN_PICKUP_SCALE));
const MAX_PICKUP_RADIUS = Math.max(...PICKUP_RADII);
const ATLAS = 'coin-sizes';
type Coin = { x: number; y: number; xp: number; frame: number };
export type PickupReward = { xp: number; coins: number };

function drawXpToken(ctx: CanvasRenderingContext2D, left: number, size: number): void {
  const center = size / 2;
  ctx.save();
  ctx.translate(left + center, center);
  const fill = ctx.createLinearGradient(0, -center, 0, center);
  fill.addColorStop(0, '#e99cff');
  fill.addColorStop(0.5, '#9940ed');
  fill.addColorStop(1, '#4b1f98');
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    ctx.lineTo(Math.cos(angle) * (center - 2), Math.sin(angle) * (center - 2));
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#f1cbff';
  ctx.stroke();
  ctx.font = 'bold 14px Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText('XP', 0, 5);
  ctx.restore();
}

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
    if (frame === XP_FRAME) drawXpToken(ctx, left, size);
    else ctx.drawImage(source, frame * 64, 0, 64, 64, left, 0, size, size);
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
  private totalCoins = 0;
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

  dropBossLoot(x: number, y: number, xp: number, goldCount = BOSS_GOLD_COUNT): void {
    // Большую награду раскладываем двумя кольцами вокруг сундука.
    const count = goldCount + 1;
    for (let i = 0; i < count; i++) {
      const inner = Math.min(8, count);
      const angle = i * 2 * Math.PI / (i < inner ? inner : count - inner) - Math.PI / 2;
      const offset = i < inner ? CHEST_OFFSET : CHEST_OFFSET + 38;
      const px = x + Math.cos(angle) * offset;
      const py = y + Math.sin(angle) * offset;
      if (i === 0) this.addPickup(px, py, xp, XP_FRAME);
      else this.drop(px, py, GOLD_VALUE);
    }
  }

  drop(x: number, y: number, xp: number): void {
    this.addPickup(x, y, xp, xp >= GOLD_VALUE ? 2 : xp >= 3 ? 1 : 0);
    this.totalCoins += xp;
  }

  private addPickup(x: number, y: number, xp: number, frame: number): void {
    const radius = RADII[frame];
    x = Phaser.Math.Clamp(x, radius, WORLD_WIDTH - radius);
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

  collect(x: number, y: number, pickup: number, needed: number): PickupReward | undefined {
    if (!this.total) return;
    const reach = MAX_PICKUP_RADIUS * pickup;
    let xp = 0;
    let coins = 0;
    for (const cell of this.cellsIn(x - reach, y - reach, x + reach, y + reach)) {
      for (let i = cell.length - 1; i >= 0; i--) {
        const coin = cell[i];
        const radius = PICKUP_RADII[coin.frame] * pickup;
        if ((x - coin.x) ** 2 + (y - coin.y) ** 2 > radius ** 2) continue;
        cell.splice(i, 1);
        this.dirty = true;
        this.total -= coin.xp;
        xp += coin.xp;
        if (coin.frame !== XP_FRAME) {
          this.totalCoins -= coin.xp;
          coins += coin.xp;
        }
        if (xp >= needed) return { xp, coins };
      }
    }
    if (xp) return { xp, coins };
  }

  collectAll(): PickupReward | undefined {
    if (!this.total) return;
    const reward = { xp: this.total, coins: this.totalCoins };
    this.cells.clear();
    this.total = 0;
    this.totalCoins = 0;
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
