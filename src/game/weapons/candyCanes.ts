import type Phaser from 'phaser';
import { GAME_BALANCE } from '../balance';
import type { Drone } from '../enemies/drones';
import type { DroneHit } from '../hitEffects';

const BASE_DAMAGE = 3.5;
const ORBIT_RADIUS = 105;
const EXTENDED_ORBIT_RADIUS = Math.round(ORBIT_RADIUS * 1.1);
const ORBIT_MS = 3000 / 1.1;
const SIZE = 32;
const ACTIVE_MS = 7000;
const RECHARGE_MS = 5000;
const MIN_RECHARGE_MS = 3000;
const WARNING_MS = 1000;
const FULL_TURN = 2 * Math.PI;
const baseRechargeSeconds = (RECHARGE_MS / GAME_BALANCE.baseFireRate / 1000)
  .toLocaleString('ru-RU', { maximumFractionDigits: 2 });

const upgrades = [
  `Вращаются ${ACTIVE_MS / 1000} с · базовая перезарядка ${baseRechargeSeconds} с · урон ${BASE_DAMAGE.toLocaleString('ru-RU')}`,
  '+1 леденец',
  '+10% к скорости вращения',
  '+1 леденец · +1 с к длительности',
  '+10% к скорости вращения · +10% к размеру',
  '+1 леденец · +0,5 к урону · +10% к размеру и радиусу вращения',
  '+15% к размеру леденцов',
  '−1 с перезарядки',
  '+1 с к длительности',
  '+10% к размеру · −1 с перезарядки · +1 к урону',
];
export const CANDY_MAX_LEVEL = upgrades.length;

type Cane = {
  view: Phaser.GameObjects.Image;
  touching: Set<Drone>;
};

export class CandyCanes {
  level = 0;
  private canes: Cane[] = [];
  private angle = 0;
  private activeMs = 0;
  private rechargeLeft = 0;

  get canUpgrade(): boolean { return this.level < CANDY_MAX_LEVEL; }
  get upgradeLabel(): string { return upgrades[this.level]; }
  get rechargePercent(): number { return Math.ceil(this.rechargeLeft * 100); }

  upgrade(): void {
    if (this.canUpgrade) this.level++;
  }

  update(scene: Phaser.Scene, step: number, player: Phaser.GameObjects.Image,
    drones: Drone[], fireRate: number, onHit: DroneHit): void {
    if (!this.level) return;
    const duration = ACTIVE_MS + 1000 * (Number(this.level >= 4) + Number(this.level >= 9));
    const delay = RECHARGE_MS - 1000 * (Number(this.level >= 8) + Number(this.level >= 10));
    const rechargeMs = Math.max(MIN_RECHARGE_MS, delay / fireRate);

    // Ускорение меняет только скорость заполнения оставшейся части перезарядки.
    if (this.rechargeLeft > 0) {
      const remaining = this.rechargeLeft * rechargeMs;
      if (remaining > step + 1e-6) {
        this.rechargeLeft -= step / rechargeMs;
        return;
      }
      this.rechargeLeft = 0;
      step = Math.max(0, step - remaining);
    }

    this.activeMs += step;
    if (this.activeMs >= duration) {
      this.rechargeLeft = 1 - (this.activeMs - duration) / rechargeMs;
      this.activeMs = 0;
      for (const cane of this.canes) {
        cane.view.setVisible(false);
        cane.touching.clear();
      }
      return;
    }

    this.rotate(scene, step, player, duration - this.activeMs);
    this.checkHits(drones, onHit);
  }

  private rotate(scene: Phaser.Scene, step: number, player: Phaser.GameObjects.Image, left: number): void {
    const count = 1 + Number(this.level >= 2) + Number(this.level >= 4) + Number(this.level >= 6);
    const sizeBonus = 10 * (Number(this.level >= 5) + Number(this.level >= 6) + Number(this.level >= 10))
      + (this.level >= 7 ? 15 : 0);
    const size = Math.round(SIZE * (1 + sizeBonus / 100));
    const orbitRadius = this.level >= 6 ? EXTENDED_ORBIT_RADIUS : ORBIT_RADIUS;
    const speed = 1 + 0.1 * (Number(this.level >= 3) + Number(this.level >= 5));
    this.angle = (this.angle + FULL_TURN * speed * step / ORBIT_MS) % FULL_TURN;
    const alpha = left < WARNING_MS ? 0.65 + 0.35 * Math.cos(3 * FULL_TURN * left / WARNING_MS) : 1;
    while (this.canes.length < count) {
      const view = scene.add.image(0, 0, 'candy').setDepth(3);
      this.canes.push({ view, touching: new Set() });
    }

    for (let i = 0; i < count; i++) {
      const { view } = this.canes[i];
      const angle = this.angle + i * FULL_TURN / count;
      const x = player.x + orbitRadius * Math.cos(angle);
      const y = player.y + orbitRadius * Math.sin(angle);
      if (view.displayWidth !== size) view.setDisplaySize(size, size);
      view.setPosition(x, y).setRotation(angle + Math.PI / 3).setVisible(true).setAlpha(alpha);
    }
  }

  private checkHits(drones: Drone[], onHit: DroneHit): void {
    const damage = BASE_DAMAGE + (this.level >= 6 ? 0.5 : 0) + (this.level >= 10 ? 1 : 0);
    for (const { view, touching } of this.canes) {
      const { x, y } = view;
      const radius = view.displayWidth / 2;
      for (let j = drones.length - 1; j >= 0; j--) {
        const drone = drones[j];
        const dx = x - drone.view.x, dy = y - drone.view.y;
        const reach = drone.radius + radius;
        // Каждый леденец наносит урон один раз до выхода цели из контакта.
        if (dx * dx + dy * dy > reach * reach) {
          if (touching.size) touching.delete(drone);
        } else if (!touching.has(drone)) {
          if (!onHit(j, damage, 'candy')) touching.add(drone);
        }
      }
    }
  }
}
