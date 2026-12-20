import '../menu.css';
import { Progress, UPGRADES, upgradeIds, type Upgrade } from './progress';

const icons: Record<Upgrade, string> = {
  damage: 'M12 1l2.7 6.4 6.9-3-3.1 7 4.5 4-7.3.4L14 23l-4.1-5.8-7 3.2 3.2-7.1L1 9l7-.4Z',
  fireRate: 'M13 1h8l-7 9h6L6 24l4-11H4Z',
  armor: 'M12 1L2 5v6q0 7 10 12 10-5 10-12V5Zm0 4 6 2v4q0 4-6 8Z',
  speed: 'M1 4h22l-5 5H6Zm4 7h12l-4 4H8Zm4 6h4l-2 4Z',
  health: 'M12 22 3 13C-4 5 6-2 12 5c6-7 16 0 9 8Z',
  pickup: 'M2 3h6v10a4 4 0 0 0 8 0V3h6v10a10 10 0 0 1-20 0ZM3 7v2h4V7Zm14 0v2h4V7Z',
  regen: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7Z',
};

function get(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing menu element #${id}`);
  return element;
}

export class MainMenu {
  private readonly lobby = get('lobby');
  private readonly offers = get('offers');

  constructor(private readonly progress: Progress, start: () => void) {
    const play = get('play');
    play.removeAttribute('disabled');
    play.onclick = () => {
      this.lobby.hidden = true;
      get('app').inert = false;
      start();
    };
    get('shop').onclick = () => {
      this.show('workshop');
      this.renderShop();
    };
    get('help').onclick = () => this.show('rules');
    const sound = get('sound-settings');
    sound.onclick = () => {
      sound.setAttribute('aria-expanded', String(sound.getAttribute('aria-expanded') !== 'true'));
    };
    document.addEventListener('click', event => {
      if (event.target instanceof Element && !event.target.closest('#sound-settings, .audio-settings')) {
        sound.setAttribute('aria-expanded', 'false');
      }
    });
    this.lobby.querySelectorAll<HTMLButtonElement>('.back').forEach(button => {
      button.onclick = () => this.show('home');
    });
    document.addEventListener('keydown', event => {
      if (this.lobby.hidden || event.repeat) return;
      if (sound.getAttribute('aria-expanded') === 'true') {
        if (event.key === 'Escape') {
          sound.setAttribute('aria-expanded', 'false');
          sound.focus();
        }
        return;
      }
      if (event.key === 'Escape') this.show('home');
      if (event.key === 'Enter' && !get('home').hidden && !(event.target instanceof HTMLButtonElement)) play.click();
    });
  }

  open(record: number): void {
    get('app').inert = true;
    get('record').textContent = String(record);
    this.lobby.hidden = false;
    this.show('home');
  }

  private show(page: 'home' | 'workshop' | 'rules'): void {
    for (const id of ['home', 'workshop', 'rules']) get(id).hidden = page !== id;
    get('help').hidden = page !== 'home';
    this.lobby.scrollTop = 0;
    this.updateBalance();
  }

  private updateBalance(): void {
    get('wallet').textContent = this.progress.coins.toLocaleString('ru-RU');
    get('save-warning').hidden = !this.progress.sessionOnly;
    get('shop').classList.toggle('available', upgradeIds.some(id =>
      this.progress.levels[id] < UPGRADES[id].limit && this.progress.price(id) <= this.progress.coins));
  }

  private renderShop(): void {
    this.updateBalance();
    const { levels, coins } = this.progress;
    let minimum = Infinity;
    this.offers.replaceChildren();
    for (const id of upgradeIds) {
      const { name, step, unit, limit } = UPGRADES[id];
      const level = levels[id];
      const max = level === limit;
      const price = this.progress.price(id);
      if (!max) minimum = Math.min(minimum, price);
      const change = id === 'armor' ? `−${step} к урону от дрона` : `+${step.toLocaleString('ru-RU')}${unit} за уровень`;
      const row = document.createElement('div');
      row.className = 'offer ' + id;
      row.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${icons[id]}"/></svg>
        <div><strong>${name}</strong><small>${change}</small></div>
        <div class="ranks">${level} / ${limit}<div>${'<i></i>'.repeat(level)}${'<s></s>'.repeat(limit - level)}</div></div>
        <button>${max ? 'Макс.' : '<i class="coin"></i>' + price}</button>`;
      const button = row.querySelector('button')!;
      button.disabled = max || price > coins;
      button.setAttribute('aria-label', max ? name + ', максимум' : `Улучшить: ${name} за ${price} монет`);
      button.onclick = () => {
        this.progress.buy(id);
        this.renderShop();
        this.offers.querySelector<HTMLButtonElement>(`.${id} button:enabled`)?.focus({ preventScroll: true });
      };
      this.offers.append(row);
    }
    get('shop-status').textContent = minimum === Infinity ? 'Все улучшения куплены!' :
      minimum > coins ? `До ближайшей покупки осталось монет — ${minimum - coins}` : 'Нажми на цену, чтобы купить уровень';
  }
}
