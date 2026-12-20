const COUNTER_ID = 115225820;
const GAME_VERSION = '0.5.0';
const CONSENT_KEY = 'santa-vs-drones-metrika';

export type Goal = 'game_start' | 'phase_2_reached' | 'phase_3_reached'
  | 'boss_spawn' | 'boss_killed' | 'queen_spawn' | 'queen_killed'
  | 'destroyer_spawn' | 'destroyer_killed' | 'upgrade_selected' | 'game_over' | 'restart';
export type Params = Record<string, string | number>;

type Metrika = (id: number, method: 'init' | 'reachGoal' | 'destruct', ...args: unknown[]) => void;
const page = window as Window & { ym?: Metrika };
let enabled = false;

function setEnabled(allow: boolean): void {
  if (enabled === allow) return;
  enabled = allow;
  try {
    if (!allow) {
      page.ym?.(COUNTER_ID, 'destruct');
      return;
    }
    if (!page.ym) {
      // Стандартная очередь Метрики сохраняет старт, пока загружается tag.js.
      const queue: IArguments[] = [];
      page.ym = Object.assign(function () { queue.push(arguments); }, { a: queue, l: Date.now() });
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://mc.yandex.ru/metrika/tag.js?id=${COUNTER_ID}`;
      script.onerror = () => {
        enabled = false;
        queue.length = 0;
        delete page.ym;
      };
      document.head.append(script);
    }
    page.ym(COUNTER_ID, 'init', {
      ssr: true, webvisor: false, clickmap: false, trackLinks: false, ecommerce: false,
    });
  } catch {
    enabled = false;
  }
}

export function setupAnalytics(): void {
  if (!import.meta.env.PROD || location.hostname !== 'aleshka228pro.github.io') return;
  const panel = document.getElementById('analytics-choice')!;
  const options = panel.querySelector<HTMLElement>('.analytics-options')!;
  const edit = panel.querySelector<HTMLButtonElement>('#analytics-edit')!;

  function showChoice(value: string | null): void {
    const decided = value === 'yes' || value === 'no';
    options.hidden = decided;
    edit.hidden = !decided;
    edit.textContent = value === 'yes' ? 'Статистика включена · Изменить' : 'Статистика отключена · Изменить';
    setEnabled(value === 'yes');
  }

  let saved: string | null = null;
  try { saved = localStorage.getItem(CONSENT_KEY); } catch { /* Выбор на время страницы. */ }
  showChoice(saved);
  panel.hidden = false;
  edit.onclick = () => {
    edit.hidden = true;
    options.hidden = false;
  };
  for (const button of options.querySelectorAll('button')) {
    button.onclick = () => {
      try { localStorage.setItem(CONSENT_KEY, button.value); } catch { /* Хранилище недоступно. */ }
      showChoice(button.value);
    };
  }
  window.addEventListener('storage', event => {
    if (event.key === CONSENT_KEY || event.key === null) showChoice(event.newValue);
  });
}

export function track(goal: Goal, params: Params): void {
  const data = { ...params, game_version: GAME_VERSION };
  if (import.meta.env.DEV) console.debug('[analytics]', goal, data);
  if (!enabled) return;
  try {
    page.ym?.(COUNTER_ID, 'reachGoal', goal, data);
  } catch { /* Ошибка счётчика не должна прерывать забег. */ }
}
