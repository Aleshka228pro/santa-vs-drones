import { GAME_BALANCE } from './balance';
import { MAX_HEALTH } from './world';

const STORAGE_KEY = 'santa-vs-drones-progress-v1';
const DRONE_DAMAGE = 10;

export const UPGRADES = {
  damage: { name: 'Урон', step: 5, limit: 4, price: 150, unit: '%' },
  fireRate: { name: 'Скорострельность', step: 5, limit: 3, price: 150, unit: '%' },
  armor: { name: 'Броня', step: 1, limit: 2, price: 1000, unit: '' },
  speed: { name: 'Скорость полёта', step: 7, limit: 3, price: 150, unit: '%' },
  health: { name: 'Здоровье', step: 10, limit: 5, price: 100, unit: '' },
  pickup: { name: 'Радиус сбора монет', step: 25, limit: 2, price: 300, unit: '%' },
  regen: { name: 'Регенерация', step: 0.05, limit: 5, price: 75, unit: ' ОЗ/с' },
};
export type Upgrade = keyof typeof UPGRADES;
export const upgradeIds = Object.keys(UPGRADES) as Upgrade[];

export class Progress {
  coins = 0;
  readonly levels: Record<Upgrade, number> = {
    damage: 0, fireRate: 0, armor: 0, speed: 0, health: 0, pickup: 0, regen: 0,
  };
  sessionOnly = false;

  constructor() {
    this.load();
  }

  private load(): void {
    if (this.sessionOnly) return;
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (!data) return;
      if (Number.isSafeInteger(data.coins) && data.coins >= 0) this.coins = data.coins;
      for (const id of upgradeIds) {
        const level = data.levels?.[id];
        if (Number.isInteger(level) && level >= 0 && level <= UPGRADES[id].limit) this.levels[id] = level;
      }
    } catch {
      this.sessionOnly = true;
    }
  }

  private save(): void {
    if (this.sessionOnly) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ coins: this.coins, levels: this.levels }));
    } catch {
      this.sessionOnly = true;
    }
  }

  earn(xp: number): void {
    this.load();
    this.coins += xp;
    this.save();
  }

  price(id: Upgrade): number {
    return UPGRADES[id].price * 2 ** this.levels[id];
  }

  buy(id: Upgrade): void {
    this.load();
    const cost = this.price(id);
    if (this.levels[id] >= UPGRADES[id].limit || this.coins < cost) return;
    this.coins -= cost;
    this.levels[id]++;
    this.save();
  }

  // Фиксируем характеристики в начале забега.
  stats() {
    const bonus = (id: Upgrade) => this.levels[id] * UPGRADES[id].step;
    return {
      maxHealth: MAX_HEALTH + bonus('health'),
      hitDamage: DRONE_DAMAGE - bonus('armor'),
      damage: 1 + bonus('damage') / 100,
      fireRate: GAME_BALANCE.baseFireRate * (1 + bonus('fireRate') / 100),
      speed: GAME_BALANCE.playerSpeed * (1 + bonus('speed') / 100),
      pickup: 1 + bonus('pickup') / 100,
      regen: bonus('regen'),
    };
  }
}
