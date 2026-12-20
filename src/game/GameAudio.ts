import Phaser from 'phaser';

const effects = ['click', 'level', 'warning', 'victory', 'chest', 'buff'] as const;
type Effect = typeof effects[number];
type Track = 'menu' | 'flight';
const storageKey = 'santa-vs-drones-audio';
const clickVolumeRatio = 0.34 / 0.55;

export class GameAudio {
  // Браузер воспроизводит длинные треки потоком, Phaser хранит только короткие эффекты.
  private readonly music = new Audio();
  private readonly musicGain?: GainNode;
  private readonly effectMixer: Phaser.Sound.BaseSoundManager;
  private readonly sounds = new Map<Effect, Phaser.Sound.BaseSound>();
  private readonly enabled = { music: true, effects: true };
  private readonly volume = { music: 32, effects: 55 };
  private track?: Track;
  private paused = false;

  static preload(scene: Phaser.Scene): void {
    for (const key of effects) scene.load.audio(key, `./audio/${key}.wav`);
  }

  constructor(scene: Phaser.Scene) {
    this.music.preload = 'none';
    this.music.loop = true;
    this.effectMixer = scene.sound;
    if (scene.sound instanceof Phaser.Sound.WebAudioSoundManager) {
      // Отдельный канал музыки работает и там, где браузер игнорирует Audio.volume.
      const context = scene.sound.context;
      this.musicGain = context.createGain();
      context.createMediaElementSource(this.music).connect(this.musicGain).connect(context.destination);
    }
    for (const key of effects) {
      if (scene.cache.audio.exists(key)) {
        this.sounds.set(key, scene.sound.add(key, { volume: key === 'click' ? clickVolumeRatio : 1 }));
      }
    }
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      this.enabled.music = saved?.music !== false;
      this.enabled.effects = saved?.effects !== false;
      for (const key of ['music', 'effects'] as const) {
        const value = saved?.volume?.[key];
        if (Number.isInteger(value) && value > 0 && value <= 100) this.volume[key] = value;
      }
    } catch { /* Без локального хранилища настройки действуют до перезагрузки. */ }
    this.applyVolume();

    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('click', this.onClick, { capture: true, signal });
    document.addEventListener('input', this.onVolume, { signal });
    document.addEventListener('change', this.onVolume, { signal });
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
      this.applyVolume();
      this.saveSettings();
    }
    if (button) this.effect('click');
    this.syncMusic();
  };

  private readonly onVolume = (event: Event): void => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const key = input.dataset.volume;
    if (key !== 'music' && key !== 'effects') return;
    if (event.type === 'change') {
      this.saveSettings();
      if (key === 'effects') this.effect('click');
      return;
    }
    this.enabled[key] = input.valueAsNumber > 0;
    if (this.enabled[key]) this.volume[key] = input.valueAsNumber;
    this.applyVolume();
    this.syncMusic();
  };

  private saveSettings(): void {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...this.enabled, volume: this.volume }));
    } catch { /* Настройки остаются в памяти. */ }
  }

  private applyVolume(): void {
    const music = this.volume.music / 100;
    if (this.musicGain) this.musicGain.gain.value = music;
    else this.music.volume = music;
    this.effectMixer.volume = this.volume.effects / 100;
    if (!this.enabled.effects) this.sounds.forEach(sound => sound.stop());
    document.querySelectorAll<HTMLButtonElement>('[data-audio]').forEach(button => {
      const key = button.dataset.audio === 'music' ? 'music' : 'effects';
      const enabled = this.enabled[key];
      const value = enabled ? this.volume[key] : 0;
      button.setAttribute('aria-pressed', String(enabled));
      button.title = `${enabled ? 'Выключить' : 'Включить'} ${key === 'music' ? 'музыку' : 'эффекты'}`;
      const row = button.parentElement!;
      row.querySelector('input')!.value = String(value);
      row.querySelector('output')!.textContent = `${value}%`;
    });
  }
}
