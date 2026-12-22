import type { Progress } from '../progress';

export const BONUS_LIMIT = 5;
export const bonuses = {
  armor: { name: 'Броня', step: 0.5, effect: 'к броне' },
  speed: { name: 'Скорость', step: 5, effect: 'к скорости полёта' },
  damage: { name: 'Урон', step: 5, effect: 'к урону оружия' },
  fireRate: { name: 'Скорострельность', step: 7, effect: 'к частоте выстрелов' },
  health: { name: 'Здоровье', step: 10, effect: 'к текущим и макс. ОЗ' },
};
export type BonusId = keyof typeof bonuses;
export const bonusIds = Object.keys(bonuses) as BonusId[];

export class RunBonuses {
  readonly levels = new Map<BonusId, number>();

  available(): BonusId[] {
    return bonusIds.filter(id => (this.levels.get(id) ?? 0) < BONUS_LIMIT);
  }

  upgrade(id: BonusId): void {
    const level = this.levels.get(id) ?? 0;
    if (level < BONUS_LIMIT) this.levels.set(id, level + 1);
  }

  apply(base: ReturnType<Progress['stats']>) {
    const value = (id: BonusId) => (this.levels.get(id) ?? 0) * bonuses[id].step;
    return {
      ...base,
      maxHealth: base.maxHealth + value('health'),
      hitDamage: base.hitDamage - value('armor'),
      speed: base.speed * (1 + value('speed') / 100),
      damage: base.damage * (1 + value('damage') / 100),
      fireRate: base.fireRate * (1 + value('fireRate') / 100),
    };
  }
}
