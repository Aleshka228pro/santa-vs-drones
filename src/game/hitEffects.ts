import type Phaser from 'phaser';

const colors = { gift: 0xffd25c, snowflake: 0x77edff, bomb: 0xff9945, hurt: 0xff5366, shield: 0x82eaff };
type HitKind = keyof typeof colors;
export type DroneHit = (index: number, damage: number, weapon: 'gift' | 'snowflake' | 'bomb') => boolean;

type Burst = {
  x: number;
  y: number;
  age: number;
  kind: HitKind;
  label: Phaser.GameObjects.Text;
};

const MAX_BURSTS = 24;
const DURATION = 540;
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export class HitEffects {
  private readonly sparks: Phaser.GameObjects.Graphics;
  private readonly active: Burst[] = [];
  private readonly spare: Phaser.GameObjects.Text[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.sparks = scene.add.graphics().setDepth(7);
  }

  show(x: number, y: number, kind: HitKind, damage: number): void {
    const player = kind === 'hurt' || kind === 'shield';
    const label = this.spare.pop() ?? (this.active.length >= MAX_BURSTS ? this.active.shift()!.label :
      this.scene.add.text(0, 0, '', { fontFamily: 'Arial', fontStyle: 'bold', stroke: '#081832', strokeThickness: 4 })
        .setOrigin(0.5).setDepth(8));
    label.setVisible(true).setAlpha(1).setFontSize(player ? 23 : 17)
      .setColor('#' + colors[kind].toString(16))
      .setText(kind === 'shield' ? 'Щит' : (player ? '−' : '') + format.format(damage))
      .setPosition(x, y - 28);
    this.active.push({ x, y, age: 0, kind, label });
  }

  // Продвигаем анимацию только вместе с игровым временем.
  advance(step: number): void {
    const g = this.sparks.clear();
    for (let i = this.active.length - 1; i >= 0; i--) {
      const burst = this.active[i];
      const { x, y, kind, label } = burst;
      burst.age += step;
      const t = burst.age / DURATION;
      if (t >= 1) {
        this.spare.push(label.setVisible(false));
        this.active.splice(i, 1);
        continue;
      }
      const player = kind === 'hurt' || kind === 'shield';
      label.setY(y - (player ? 39 : 20) - 36 * t).setAlpha(Math.min(1, (1 - t) * 3));
      const p = t * 1.9;
      if (p >= 1) continue;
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
