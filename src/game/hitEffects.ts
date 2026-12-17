import type Phaser from 'phaser';

const colors = {
  gift: 0xffd25c, snowflake: 0x77edff, bomb: 0xff9945, candy: 0xff8595, garland: 0x54ffb1,
  hurt: 0xff5366, shield: 0x82eaff,
};
type HitKind = keyof typeof colors;
export type WeaponId = 'gift' | 'snowflake' | 'bomb' | 'candy' | 'garland';
export type DroneHit = (index: number, damage: number, weapon: WeaponId) => boolean;

type Burst = {
  x: number;
  y: number;
  age: number;
  kind: HitKind;
};

const MAX_BURSTS = 24;
const LABEL_DURATION_MS = 540;
const SPARK_DURATION_MS = 284;
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export class HitEffects {
  private readonly sparks: Phaser.GameObjects.Graphics;
  private readonly active: Burst[] = [];
  private readonly playerLabel: Phaser.GameObjects.Text;
  private labelAge = LABEL_DURATION_MS;
  private labelY = 0;

  constructor(scene: Phaser.Scene) {
    this.sparks = scene.add.graphics().setDepth(7);
    this.playerLabel = scene.add.text(0, 0, '', {
      fontFamily: 'Arial', fontStyle: 'bold', fontSize: 23, stroke: '#081832', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(8).setVisible(false);
  }

  show(x: number, y: number, kind: HitKind): void {
    if (this.active.length >= MAX_BURSTS) this.active.shift();
    this.active.push({ x, y, age: 0, kind });
  }

  showPlayerHit(x: number, y: number, kind: 'hurt' | 'shield', damage: number): void {
    this.show(x, y, kind);
    this.labelAge = 0;
    this.labelY = y - 39;
    this.playerLabel.setVisible(true).setAlpha(1)
      .setColor('#' + colors[kind].toString(16))
      .setText(kind === 'shield' ? 'Щит' : '−' + format.format(damage))
      .setPosition(x, this.labelY);
  }

  // Продвигаем анимацию только вместе с игровым временем.
  advance(step: number): void {
    if (this.labelAge < LABEL_DURATION_MS) {
      this.labelAge += step;
      const t = this.labelAge / LABEL_DURATION_MS;
      if (t >= 1) this.playerLabel.setVisible(false);
      else this.playerLabel.setY(this.labelY - 36 * t).setAlpha(Math.min(1, (1 - t) * 3));
    }
    if (!this.active.length) return;
    const g = this.sparks.clear();
    for (let i = this.active.length - 1; i >= 0; i--) {
      const burst = this.active[i];
      const { x, y, kind } = burst;
      burst.age += step;
      const p = burst.age / SPARK_DURATION_MS;
      if (p >= 1) {
        this.active.splice(i, 1);
        continue;
      }
      const player = kind === 'hurt' || kind === 'shield';
      const radius = (player ? 36 : 5) + 32 * (1 - (1 - p) ** 2);
      const color = colors[kind];
      g.lineStyle(3, color, 1 - p).strokeCircle(x, y, radius);
      if (!player) g.fillStyle(0xffffff, Math.max(0, 1 - 3 * p)).fillCircle(x, y, 13);
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.3;
        const dx = Math.cos(a), dy = Math.sin(a);
        const end = radius + (k % 2 ? 11 : 20) * (1 - p);
        g.lineStyle(3, k % 2 ? 0xffffff : color, 1 - p)
          .lineBetween(x + dx * radius, y + dy * radius, x + dx * end, y + dy * end);
      }
    }
  }
}
