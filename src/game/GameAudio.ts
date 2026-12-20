import Phaser from 'phaser';

const effects = ['click', 'level', 'warning', 'victory', 'chest', 'buff'] as const;
type Effect = typeof effects[number];
type Track = 'menu' | 'flight';
const storageKey = 'santa-vs-drones-audio';

export class GameAudio {
  // Браузер воспроизводит длинные треки потоком, Phaser хранит только короткие эффекты.
  private readonly music = new Audio();
  private readonly sounds = new Map<Effect, Phaser.Sound.BaseSound>();
  private readonly enabled = { music: true, effects: true };
  private track?: Track;
  private paused = false;

  static preload(scene: Phaser.Scene): void {
    for (const key of effects) scene.load.audio(key, `./audio/${key}.wav`);
  }

  constructor(scene: Phaser.Scene) {
    this.music.preload = 'none';
    this.music.loop = true;
    this.music.volume = 0.32;
    for (const key of effects) {
      if (scene.cache.audio.exists(key)) {
        this.sounds.set(key, scene.sound.add(key, { volume: key === 'click' ? 0.34 : 0.55 }));
      }
    }
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      this.enabled.music = saved?.music !== false;
      this.enabled.effects = saved?.effects !== false;
    } catch { /* Без локального хранилища настройки действуют до перезагрузки. */ }
    this.refreshControls();

    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('click', this.onClick, { capture: true, signal });
    document.addEventListener('keydown', this.syncMusic, { once: true, signal });
    document.addEventListener('visibilitychange', this.syncMusic, { signal });
    scene.game.events.once(Phaser.Core.Events.DESTROY, () => {
      controller.abort();
      this.music.pause();
    });
  }

  playMusic(track: Track): void {
    if (this.track !== track) {
      this.track = track;
      this.music.src = `./audio/${track}.mp3`;
    }
    this.setPaused(false);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncMusic();
  }

  effect(key: Effect): void {
    if (!this.enabled.effects || document.hidden) return;
    const sound = this.sounds.get(key);
    if (key === 'level' && sound?.isPlaying) return;
    sound?.play();
  }

  private readonly syncMusic = (): void => {
    if (this.paused || document.hidden || !this.enabled.music) {
      this.music.pause();
    } else if (this.music.paused && this.track) {
      // Если браузер запретил автозапуск, повторим при действии игрока.
      void this.music.play().catch(() => {});
    }
  };

  private readonly onClick = (event: MouseEvent): void => {
    const button = event.target instanceof Element ? event.target.closest('button:enabled') : null;
    const key = button?.getAttribute('data-audio');
    if (key === 'music' || key === 'effects') {
      this.enabled[key] = !this.enabled[key];
      if (!this.enabled.effects) this.sounds.forEach(sound => sound.stop());
      this.refreshControls();
      try {
        localStorage.setItem(storageKey, JSON.stringify(this.enabled));
      } catch { /* Настройки остаются в памяти. */ }
    }
    if (button) this.effect('click');
    this.syncMusic();
  };

  private refreshControls(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach(button => {
      const enabled = button.dataset.audio === 'music' ? this.enabled.music : this.enabled.effects;
      button.setAttribute('aria-pressed', String(enabled));
      button.title = `${enabled ? 'Выключить' : 'Включить'} ${button.dataset.audio === 'music' ? 'музыку' : 'эффекты'}`;
    });
  }
}
