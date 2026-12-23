import Phaser from 'phaser';
import { track, type Goal, type Params } from '../analytics';
import { GAME_BALANCE } from './balance';
import { Coins, type PickupReward } from './coins';
import { Buffs, buffInfo, type BuffType } from './buffs/buffs';
import { BuffEffects } from './buffs/buffEffects';
import { BONUS_LIMIT, bonuses, RunBonuses, type BonusId } from './buffs/runBonuses';
import { HitEffects, type DroneHit, type WeaponId } from './hitEffects';
import { damageDrone, isBoss, isReinforcement, moveDrones, preloadDrones, spawnDrone, type Drone } from './enemies/drones';
import { Bosses } from './enemies/bosses';
import { EnemyAttacks } from './enemies/attacks';
import { TouchControls } from './input/touchControls';
import { Bomb, BOMB_BASE_DAMAGE, BOMB_MAX_LEVEL, BOMB_RADIUS_PERCENT } from './weapons/bomb';
import { CandyCanes, CANDY_MAX_LEVEL } from './weapons/candyCanes';
import { Garland, GARLAND_MAX_LEVEL } from './weapons/garland';
import { GiftLauncher, GIFT_LAUNCHER_MAX_LEVEL, GIFT_LAUNCHER_RICOCHET_LEVEL, GIFT_RATE_PERCENT, preloadGifts } from './weapons/giftLauncher';
import { Snowflake, snowflakeDamage, SNOWFLAKE_MAX_LEVEL } from './weapons/snowflake';
import { MainMenu } from './MainMenu';
import { GameAudio } from './GameAudio';
import { Progress } from './progress';
import { PLAYER_HIT_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from './world';

const HIT_COOLDOWN_MS = 1000;
const MAX_STEP_MS = 25;
const MAX_FRAME_MS = 550;
const CAMERA_FOLLOW = 0.12;
const HINT_KEY = 'santa-vs-drones-controls-seen';
const FIRST_LEVEL_XP = 5;
const XP_INCREASE_PER_LEVEL = 2;
const KILL_POINTS = 10;
const TIME_POINTS_PER_SECOND = 1;
const BEST_SCORE_STORAGE_KEY = 'santa-vs-drones-best-score';
const INITIAL_DRONES = 4;
const MAX_WAVE_DRONES = 70;
const AFTER_COMMANDER_RATE = 1.2;
const AFTER_COMMANDER_HEAVY_RATE = 2;
const MIN_SPAWN_INTERVAL_MS = 450;
const SPAWN_ACCELERATION = 220;
const EXTRA_DRONE_AFTER_MS = 70_000;
const FAST_DRONE_START_MS = 30_000;
const FAST_DRONE_MID_MS = 90_000;
const FAST_DRONE_FULL_RATE_MS = 180_000;
const HEAVY_DRONE_START_MS = 90_000;
const HEAVY_DRONE_RUSH_MS = 420_000;
const HEAVY_FINAL_RUSH_MS = 570_000;
const HEAVY_AFTER_QUEEN_MS = 40_000;
const HEAVY_FINAL_RATE = 3;
const HEAVY_DRONE_MIN_INTERVAL_MS = 10_000;
const HEAVY_DRONE_MAX_INTERVAL_MS = 18_000;
const SANTA_SPRITE_WIDTH = 96;
const SANTA_SPRITE_HEIGHT = 96;
const REWARD_COINS = 20;
const SKY_TILE_SIZE = 600;
const MOBILE_SHORT_SIDE = 600;
const MOBILE_MIN_ZOOM = 0.6;
const MOBILE_MAX_ZOOM = 0.8;
type Choice = WeaponId | BonusId;
const CHOICE_LIMIT = 3;

// В 7:00 темп удваивается независимо от победы над Командиром.
function heavySpawnTime(elapsedMs: number, step: number): number {
  const rush = Phaser.Math.Clamp(elapsedMs - HEAVY_DRONE_RUSH_MS, 0, step);
  return step + rush;
}

function fastDroneIntervalMs(elapsedMs: number): number {
  if (elapsedMs < FAST_DRONE_MID_MS) return Phaser.Math.Between(7_000, 12_000);
  if (elapsedMs < FAST_DRONE_FULL_RATE_MS) return Phaser.Math.Between(5_000, 9_000);
  return Phaser.Math.Between(3_000, 8_000);
}

function drawChoices(level: number, available: Choice[], owned: Set<Choice>): Choice[] {
  if (available.length <= CHOICE_LIMIT) return available;
  const choices = new Set<Choice>();
  const upgrades = available.filter(id => owned.has(id));
  const priorityChance = level % 2 === 0 ? 0.6 : 0.3;

  // Две независимые попытки. При повторе свободное место уйдёт в общий розыгрыш.
  if (upgrades.length) {
    for (let roll = 0; roll < 2; roll++) {
      if (Math.random() < priorityChance) choices.add(Phaser.Utils.Array.GetRandom(upgrades));
    }
  }
  const pool = available.filter(id => !choices.has(id));
  while (choices.size < CHOICE_LIMIT) {
    const index = Math.floor(Math.random() * pool.length);
    choices.add(pool.splice(index, 1)[0]);
  }
  return [...choices];
}

const weaponIcons = {
  gift: { name: 'Подаркомёт', image: 'gift-red.png' },
  snowflake: { name: 'Снежинка', image: 'snowflake.png' },
  bomb: { name: 'Бомба', image: 'bomb.png' },
  candy: { name: 'Леденцы', image: 'candy.png' },
  garland: { name: 'Гирлянда', image: 'garland.svg' },
};

function isWeapon(id: Choice): id is WeaponId {
  return id in weaponIcons;
}

function itemIcon(id: Choice) {
  if (isWeapon(id)) return weaponIcons[id];
  return { name: bonuses[id].name, image: `bonus-${id}.png` };
}

function setHudText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

export class GameScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private wasd?: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private arrows?: GameScene['wasd'];
  private readonly hint = document.getElementById('controls-hint')!;
  private hintSeen = false;
  private skipFrame = false;
  private hitEffects!: HitEffects;
  private runBonuses = new RunBonuses();
  private bonusSlots: HTMLElement[] = [];
  private pauseButton!: HTMLButtonElement;
  private touchControls!: TouchControls;
  private buffEffects!: BuffEffects;
  private readonly progress = new Progress();
  private baseStats = this.progress.stats();
  private stats = this.baseStats;
  private mainMenu?: MainMenu;
  private gameAudio!: GameAudio;
  private healthDisplay!: HTMLElement;
  private healthBar!: HTMLProgressElement;
  private scoreDisplay!: HTMLElement;
  private bestScoreDisplay!: HTMLElement;
  private timerDisplay!: HTMLElement;
  private coinsDisplay!: HTMLElement;
  private killsDisplay!: HTMLElement;
  private lastHud?: {
    seconds: number; score: number; coins: number; health: number; max: number;
    xp: number; level: number; shield: number; rapid: number;
  };
  private shieldTimerDisplay!: HTMLElement;
  private shieldSecondsDisplay!: HTMLElement;
  private rapidTimerDisplay!: HTMLElement;
  private rapidSecondsDisplay!: HTMLElement;
  private weaponSlots: HTMLElement[] = [];
  private candyShade?: HTMLElement;
  private lastCandyPercent = 0;
  private levelDisplay!: HTMLElement;
  private xpText!: HTMLElement;
  private xpFill!: HTMLElement;
  private xpTrack!: HTMLElement;
  private overlay?: HTMLElement;
  private drones: Drone[] = [];
  private bosses!: Bosses;
  private enemyAttacks!: EnemyAttacks;
  private giftLauncher = new GiftLauncher();
  private snowflake = new Snowflake();
  private bomb = new Bomb();
  private candy = new CandyCanes();
  private garland = new Garland();
  private equippedWeapons: WeaponId[] = ['gift'];
  private movementDirection = { x: 1, y: 0 };
  private buffs = new Buffs();
  private coins!: Coins;
  private health = this.stats.maxHealth;
  private score = 0;
  private bestScore = 0;
  private totalCoins = 0;
  private damageDealt: Record<WeaponId, number> = { gift: 0, snowflake: 0, bomb: 0, candy: 0, garland: 0 };
  private damageTaken = 0;
  private regenMs = 0;
  private level = 1;
  private xp = 0;
  private survivedMs = 0;
  private runId = '';
  private phase = 1;
  private spawnTimer = 0;
  private fastDroneSpawnTimer = 0;
  private heavyDroneSpawnTimer = 0;
  private lastHitAt = -HIT_COOLDOWN_MS;
  private gameOver = false;
  private upgradeOpen = false;
  private paused = false;
  private started = false;
  private initialWavePending = true;
  private upgradeChoices: Choice[] = [];
  private reward?: BuffType;
  private autoCoins = false;

  constructor() {
    super('GameScene');
  }

  preload(): void {
    this.load.image('santa', './images/santa.png');
    preloadDrones(this);
    this.load.svg('chest', './images/chest.svg');
    this.load.image('snowflake', './images/snowflake.png');
    this.load.image('bomb', './images/bomb.png');
    this.load.image('candy', './images/candy.png');
    this.load.image('coins', './images/coins.png');
    preloadGifts(this);
    Buffs.preload(this);
    GameAudio.preload(this);
  }

  create(data?: { autoStart?: boolean }): void {
    // Подтверждённый повтор ещё относится к завершённому забегу.
    if (data?.autoStart && this.gameOver) this.trackRun('restart', { outcome: this.outcome() });
    this.runBonuses = new RunBonuses();
    this.lastHud = undefined;
    this.reward = undefined;
    this.autoCoins = false;
    this.score = 0;
    this.bestScore = Math.max(this.bestScore, this.readBestScore());
    this.totalCoins = 0;
    this.damageDealt = { gift: 0, snowflake: 0, bomb: 0, candy: 0, garland: 0 };
    this.damageTaken = 0;
    this.regenMs = 0;
    this.level = 1;
    this.xp = 0;
    this.survivedMs = 0;
    this.spawnTimer = GAME_BALANCE.normalDroneSpawnIntervalMs;
    this.fastDroneSpawnTimer = FAST_DRONE_START_MS;
    this.heavyDroneSpawnTimer = HEAVY_DRONE_START_MS;
    this.lastHitAt = -HIT_COOLDOWN_MS;
    this.gameOver = false;
    this.upgradeOpen = false;
    this.paused = false;
    this.time.paused = false;
    this.started = false;
    this.initialWavePending = true;
    this.upgradeChoices = [];
    this.equippedWeapons = ['gift'];
    this.drones = [];
    this.movementDirection = { x: 1, y: 0 };
    this.buffs = new Buffs();
    this.enemyAttacks = new EnemyAttacks();
    this.drawBackground();
    this.coins = new Coins(this);
    this.createPlayer();
    this.hitEffects = new HitEffects(this);
    this.gameAudio ??= new GameAudio(this);
    this.bindHud();
    this.refreshHud();
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.startFollow(this.player, true, CAMERA_FOLLOW, CAMERA_FOLLOW);
    this.adjustCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.adjustCamera, this);
    const onVisibility = () => { this.skipFrame = true; };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', this.onShortcut);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('keydown', this.onShortcut);
      document.removeEventListener('visibilitychange', onVisibility);
      this.hint.hidden = true;
      this.scale.off(Phaser.Scale.Events.RESIZE, this.adjustCamera, this);
      this.removeOverlay();
      this.touchControls.destroy();
    });

    this.touchControls = new TouchControls(() => {
      if (this.started && !this.gameOver && !this.upgradeOpen) this.togglePause();
    });
    if (this.input.keyboard) {
      const keys = this.input.keyboard.addKeys({
        up: Phaser.Input.Keyboard.KeyCodes.W,
        down: Phaser.Input.Keyboard.KeyCodes.S,
        left: Phaser.Input.Keyboard.KeyCodes.A,
        right: Phaser.Input.Keyboard.KeyCodes.D,
      });
      this.wasd = keys as GameScene['wasd'];
      const { UP, DOWN, LEFT, RIGHT } = Phaser.Input.Keyboard.KeyCodes;
      this.arrows = this.input.keyboard.addKeys({
        up: UP, down: DOWN, left: LEFT, right: RIGHT,
      }, false) as GameScene['arrows'];
      this.input.keyboard.on('keydown-R', () => {
        if (this.gameOver) {
          this.gameAudio.effect('click');
          this.scene.restart({ autoStart: true });
        }
      });
    }
    this.mainMenu ??= new MainMenu(this.progress, () => this.startGame());
    if (data?.autoStart) this.startGame('restart');
    else {
      this.gameAudio.playMusic('menu');
      this.mainMenu.open(this.bestScore);
    }
  }

  private readonly onShortcut = (event: KeyboardEvent): void => {
    if (!this.started || this.gameOver || event.repeat || event.isComposing ||
        event.ctrlKey || event.altKey || event.metaKey) return;
    if (this.upgradeOpen) {
      const digit = /^(?:Digit|Numpad)([1-3])$/.exec(event.code)?.[1] ?? event.key;
      if (/^[1-3]$/.test(digit)) {
        this.overlay?.querySelectorAll<HTMLButtonElement>('.choices button')[Number(digit) - 1]?.click();
      }
    } else if (event.code === 'KeyP' || event.key.toLowerCase() === 'p') {
      this.pauseButton.click();
    }
  };

  private adjustCamera(): void {
    const camera = this.cameras.main;
    const shortSide = Math.min(camera.width, camera.height);
    const zoom = window.matchMedia('(pointer: coarse)').matches
      ? Phaser.Math.Clamp(shortSide / MOBILE_SHORT_SIDE, MOBILE_MIN_ZOOM, MOBILE_MAX_ZOOM)
      : 1;
    camera.setZoom(zoom).centerOn(this.player.x, this.player.y);
    // Первой волне и волнам сразу после поворота нужен актуальный worldView.
    camera.preRender();
  }

  update(_time: number, delta: number): void {
    if (!this.started || this.gameOver || this.paused || this.upgradeOpen || document.hidden) return;
    if (this.skipFrame) {
      this.skipFrame = false;
      return;
    }
    // Сохраняем ход времени на медленных устройствах, но не догоняем долгие зависания.
    const elapsed = Math.min(delta, MAX_FRAME_MS);
    const steps = Math.ceil(elapsed / MAX_STEP_MS);
    // Камера обновляется раз за кадр. Ниже 60 FPS учитываем пропущенные обновления.
    const frames = Math.max(1, elapsed / (1000 / 60));
    const follow = 1 - (1 - CAMERA_FOLLOW) ** frames;
    this.cameras.main.setLerp(follow, follow);
    for (let i = 0; i < steps; i++) {
      this.advanceGame(elapsed / steps);
      if (this.gameOver) return;
      if (this.upgradeOpen) break;
    }
    this.refreshHud();
    this.refreshPlayerEffects();
  }

  private advanceGame(step: number): void {
    this.survivedMs += step;
    this.regenerate(step);
    this.hitEffects.advance(step);
    this.movePlayer(step / 1000);
    this.buffs.advance(this, this.survivedMs, step, this.player, this.health, this.stats.maxHealth);
    this.bosses.advance(this.player, this.drones, this.survivedMs);
    this.advanceWaves(step);
    const rate = this.fireRate();
    this.giftLauncher.tryFire(this, step, this.player, this.drones, rate);
    this.snowflake.tryFire(this, step, this.player, this.movementDirection, rate);
    this.bomb.tryFire(this, step, this.player, this.drones, rate);
    const shotHit = this.enemyAttacks.advance(this.player, this.drones, this.survivedMs, step);
    moveDrones(this.drones, this.player, step / 1000);
    this.giftLauncher.move(step);
    this.snowflake.move(step);
    this.giftLauncher.checkHits(this.drones, this.hitDrone);
    this.snowflake.checkHits(this.drones, this.hitDrone);
    this.bomb.update(this, step, this.drones, this.hitDrone);
    this.candy.update(this, step, this.player, this.drones, rate, this.hitDrone);
    this.garland.update(this, step, this.player, this.drones, rate, this.hitDrone);
    this.enemyAttacks.spawnSniper(this.player, this.drones, this.survivedMs, this.bosses.queenDefeatedAt);
    const collected = this.buffs.collect(this.survivedMs, this.player, this.health, this.stats.maxHealth);
    if (collected.pickedUp) this.gameAudio.effect('buff');
    this.health = collected.health;
    if (collected.rapidStarted) this.shortenFireTimers();
    if (collected.magnetCollected) this.collectAllCoins();
    if (!this.upgradeOpen) {
      const upgrades = this.bosses.collectChest(this.player);
      if (upgrades) this.openChest(upgrades);
    }
    if (!this.upgradeOpen) this.checkPlayerHits(shotHit);
    if (this.gameOver) return;
    if (!this.upgradeOpen) this.collectCoins();
  }

  private advanceWaves(step: number): void {
    if (this.initialWavePending) {
      for (let side = 0; side < INITIAL_DRONES; side++) spawnDrone(this.player, this.drones, this.survivedMs, 'normal', side);
      this.initialWavePending = false;
    }
    const boosted = this.bosses.commanderDefeated;
    const rate = boosted ? AFTER_COMMANDER_RATE : 1;
    this.spawnTimer -= step * rate;
    this.fastDroneSpawnTimer -= step * rate;
    const finalRushAt = Math.min(HEAVY_FINAL_RUSH_MS, this.bosses.queenDefeatedAt + HEAVY_AFTER_QUEEN_MS);
    const finalStep = Phaser.Math.Clamp(this.survivedMs - finalRushAt, 0, step);
    const heavyStep = heavySpawnTime(this.survivedMs, step)
      + (HEAVY_FINAL_RATE - 1) * heavySpawnTime(this.survivedMs, finalStep);
    this.heavyDroneSpawnTimer -= heavyStep * (boosted ? AFTER_COMMANDER_HEAVY_RATE : 1);
    if (this.spawnTimer > 0 && this.fastDroneSpawnTimer > 0 && this.heavyDroneSpawnTimer > 0) return;

    // Боссы и их подкрепление не занимают места в обычной волне.
    let free = Math.round(MAX_WAVE_DRONES * rate);
    for (const drone of this.drones) {
      if (!isBoss(drone) && !isReinforcement(drone)) free--;
    }
    // Если поле заполнено, особые дроны ждут первого свободного места.
    if (this.heavyDroneSpawnTimer <= 0 && free > 0) {
      spawnDrone(this.player, this.drones, this.survivedMs, 'heavy');
      if (this.phase < 3) {
        this.phase = 3;
        this.trackRun('phase_3_reached', { score: this.currentPoints() });
      }
      this.heavyDroneSpawnTimer = Phaser.Math.Between(HEAVY_DRONE_MIN_INTERVAL_MS, HEAVY_DRONE_MAX_INTERVAL_MS);
      free--;
    }
    if (this.fastDroneSpawnTimer <= 0 && free > 0) {
      spawnDrone(this.player, this.drones, this.survivedMs, 'fast');
      if (this.phase === 1) {
        this.phase = 2;
        this.trackRun('phase_2_reached', { score: this.currentPoints() });
      }
      this.fastDroneSpawnTimer = fastDroneIntervalMs(this.survivedMs);
      free--;
    }
    if (this.spawnTimer <= 0) {
      const waveSize = this.survivedMs >= EXTRA_DRONE_AFTER_MS ? 2 : 1;
      const kind = this.bosses.destroyerDefeated ? 'heavy' : 'normal';
      for (let i = 0; i < Math.min(free, waveSize); i++) spawnDrone(this.player, this.drones, this.survivedMs, kind);
      this.spawnTimer += Math.max(MIN_SPAWN_INTERVAL_MS,
        GAME_BALANCE.normalDroneSpawnIntervalMs - this.survivedMs / SPAWN_ACCELERATION);
    }
  }

  private drawBackground(): void {
    // Одна текстура на все забеги вместо сотен отдельных объектов-звёзд.
    const size = SKY_TILE_SIZE;
    if (!this.textures.exists('night-sky')) {
      const texture = this.textures.createCanvas('night-sky', size, size);
      if (!texture) throw new Error('Sky texture is unavailable.');
      const ctx = texture.getContext();
      ctx.fillStyle = '#10233d';
      ctx.fillRect(0, 0, size, size);
      const random = new Phaser.Math.RandomDataGenerator(['winter']);
      for (let i = 0; i < 32; i++) {
        const x = random.between(6, size - 6), y = random.between(6, size - 6);
        ctx.fillStyle = i % 5 === 0 ? '#99d6ff' : '#56789a';
        ctx.beginPath();
        ctx.arc(x, y, i % 5 === 0 ? 1.7 : 1, 0, 2 * Math.PI);
        ctx.fill();
        if (i % 10 === 0) {
          ctx.fillStyle = '#75bbfa77';
          ctx.fillRect(x - 5, y, 11, 1);
          ctx.fillRect(x, y - 5, 1, 11);
        }
      }
      texture.refresh();
    }
    for (let y = 0; y < WORLD_HEIGHT; y += size) {
      for (let x = 0; x < WORLD_WIDTH; x += size) {
        this.add.image(x + size / 2, y + size / 2, 'night-sky')
          .setFlip(x % (size * 2) === 0, y % (size * 2) === 0);
      }
    }
    this.add.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH - 4, WORLD_HEIGHT - 4, 0x10233d, 0)
      .setStrokeStyle(5, 0x80b8d3);
  }

  private createPlayer(): void {
    this.player = this.add.image(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 'santa');
    this.player.setDisplaySize(SANTA_SPRITE_WIDTH, SANTA_SPRITE_HEIGHT);
    this.player.setOrigin(0.34, 0.5);
    this.player.setDepth(5);
    this.buffEffects = new BuffEffects(this);
  }

  private bindHud(): void {
    const get = (id: string): HTMLElement => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`HUD element #${id} is unavailable.`);
      return element;
    };
    this.bosses = new Bosses(get('boss-hud'), this.gameAudio, (kind, event) => {
      const prefix = kind === 'commander' ? 'boss' : kind;
      this.trackRun(`${prefix}_${event}`, { boss_id: kind });
    });
    this.healthDisplay = get('health-text');
    this.pauseButton = get('touch-pause') as HTMLButtonElement;
    this.refreshPauseButton();
    this.healthBar = get('health-bar') as HTMLProgressElement;
    this.scoreDisplay = get('score');
    this.bestScoreDisplay = get('best-score');
    this.timerDisplay = get('timer');
    this.coinsDisplay = get('coins');
    this.killsDisplay = get('kills');
    this.shieldTimerDisplay = get('shield-timer');
    this.shieldSecondsDisplay = get('shield-seconds');
    this.rapidTimerDisplay = get('rapid-timer');
    this.rapidSecondsDisplay = get('rapid-seconds');
    this.bonusSlots = Array.from(get('bonus-slots').querySelectorAll<HTMLElement>('.loadout-slot'));
    this.weaponSlots = Array.from(get('weapon-slots').querySelectorAll<HTMLElement>('.loadout-slot'));
    this.renderSlots();
    this.levelDisplay = get('level');
    this.xpText = get('xp-text');
    this.xpFill = get('xp-fill');
    this.xpTrack = get('xp-track');
  }

  private renderSlots(): void {
    this.candyShade = undefined;
    const weapons = this.equippedWeapons.map(id => {
      const level = id === 'gift' ? this.giftLauncher.level : this[id].level;
      return [id, level] as const;
    });
    this.fillSlots(this.weaponSlots, weapons, 'оружия');
    this.fillSlots(this.bonusSlots, Array.from(this.runBonuses.levels), 'бонуса');
  }

  private fillSlots(slots: HTMLElement[], items: (readonly [Choice, number])[], type: string): void {
    slots.forEach((slot, index) => {
      const item = items[index];
      slot.replaceChildren();
      slot.classList.toggle('equipped', Boolean(item));
      if (!item) {
        slot.removeAttribute('title');
        slot.setAttribute('aria-label', 'Свободный слот ' + type);
        return;
      }
      const [id, rank] = item;
      const { name, image } = itemIcon(id);
      const icon = document.createElement('img');
      icon.src = `./images/${image}`;
      icon.alt = '';
      const level = document.createElement('span');
      level.className = 'slot-level';
      level.textContent = String(rank);
      slot.append(icon, level);
      if (id === 'candy') {
        this.candyShade = document.createElement('i');
        this.candyShade.className = 'candy-recharge';
        slot.insertBefore(this.candyShade, level);
        this.lastCandyPercent = -1;
        this.refreshCandyShade();
      }
      slot.title = name;
      slot.setAttribute('aria-label', `${name}, уровень ${rank}`);
    });
  }

  private xpNeeded(): number {
    return FIRST_LEVEL_XP + (this.level - 1) * XP_INCREASE_PER_LEVEL;
  }

  private currentPoints(): number {
    return Math.floor(this.survivedMs / 1000) * TIME_POINTS_PER_SECOND + this.score * KILL_POINTS;
  }

  private readBestScore(): number {
    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY));
      return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;
    } catch {
      return 0;
    }
  }

  private refreshCandyShade(): void {
    const percent = this.candy.rechargePercent;
    if (!this.candyShade || percent === this.lastCandyPercent) return;
    this.candyShade.style.transform = `scaleY(${percent / 100})`;
    this.lastCandyPercent = percent;
  }

  private refreshHud(): void {
    this.refreshCandyShade();
    const seconds = Math.floor(this.survivedMs / 1000);
    const shield = this.buffs.shieldSeconds(this.survivedMs);
    const rapid = this.buffs.rapidSeconds(this.survivedMs);
    const prev = this.lastHud;
    if (prev && prev.seconds === seconds && prev.score === this.score && prev.coins === this.totalCoins &&
        prev.health === this.health && prev.max === this.stats.maxHealth && prev.xp === this.xp &&
        prev.level === this.level && prev.shield === shield && prev.rapid === rapid) return;
    this.lastHud = { seconds, shield, rapid, score: this.score, coins: this.totalCoins,
      health: this.health, max: this.stats.maxHealth, xp: this.xp, level: this.level };
    const points = this.currentPoints();
    const needed = this.xpNeeded();
    const visibleXp = Math.min(this.xp, needed);
    if (this.healthBar.value !== this.health || this.healthBar.max !== this.stats.maxHealth) {
      this.healthBar.max = this.stats.maxHealth;
      this.healthBar.value = this.health;
      setHudText(this.healthDisplay, `${this.health.toLocaleString('ru-RU')} / ${this.stats.maxHealth}`);
    }
    setHudText(this.scoreDisplay, String(points));
    setHudText(this.bestScoreDisplay, String(Math.max(this.bestScore, points)));
    setHudText(this.timerDisplay, this.formatTime(seconds));
    setHudText(this.coinsDisplay, String(this.totalCoins));
    setHudText(this.killsDisplay, String(this.score));
    if (prev?.shield !== shield) {
      this.shieldTimerDisplay.hidden = !shield;
      setHudText(this.shieldSecondsDisplay, String(shield));
    }
    if (prev?.rapid !== rapid) {
      this.rapidTimerDisplay.hidden = !rapid;
      setHudText(this.rapidSecondsDisplay, String(rapid));
    }
    setHudText(this.levelDisplay, `Ур. ${this.level}`);
    setHudText(this.xpText, `${visibleXp} / ${needed}`);
    const xpWidth = `${(visibleXp / needed) * 100}%`;
    if (this.xpFill.style.width !== xpWidth) this.xpFill.style.width = xpWidth;
    if (this.xpTrack.getAttribute('aria-valuenow') !== String(visibleXp)) this.xpTrack.setAttribute('aria-valuenow', String(visibleXp));
    if (this.xpTrack.getAttribute('aria-valuemax') !== String(needed)) this.xpTrack.setAttribute('aria-valuemax', String(needed));
  }

  private createPanel(title: string, description: string): HTMLElement {
    this.removeOverlay();
    const field = document.getElementById('game-field');
    if (!field) throw new Error('Game field is unavailable.');
    const overlay = document.createElement('div');
    overlay.className = 'game-overlay';
    const panel = document.createElement('div');
    panel.className = 'menu-panel';
    const heading = document.createElement('h2');
    heading.textContent = title;
    const details = document.createElement('p');
    details.textContent = description;
    panel.append(heading, details);
    overlay.append(panel);
    field.append(overlay);
    this.overlay = overlay;
    return panel;
  }

  private showMenu(title: string, description: string, buttonLabel: string, action: () => void,
    extraButtons: Array<{ label: string; action: () => void }> = []): HTMLElement {
    const panel = this.createPanel(title, description);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = buttonLabel;
    button.addEventListener('click', action);
    panel.append(button);
    for (const extraButton of extraButtons) {
      const anotherButton = document.createElement('button');
      anotherButton.type = 'button';
      anotherButton.className = 'secondary';
      anotherButton.textContent = extraButton.label;
      anotherButton.addEventListener('click', extraButton.action);
      panel.append(anotherButton);
    }
    return panel;
  }

  private removeOverlay(): void {
    this.overlay?.remove();
    this.overlay = undefined;
  }

  private shortenFireTimers(): void {
    const rate = this.fireRate();
    this.giftLauncher.shortenFireTimer(rate);
    this.snowflake.shortenFireTimer(rate);
    this.bomb.shortenFireTimer(rate);
    this.garland.shortenFireTimer(rate);
  }

  private fireRate(): number {
    return this.stats.fireRate * this.buffs.fireRateMultiplier(this.survivedMs);
  }

  private trackRun(goal: Goal, params: Params): void {
    track(goal, {
      run_id: this.runId, elapsed_sec: Math.floor(this.survivedMs / 1000),
      phase: this.phase, level: this.level, ...params,
    });
  }

  private outcome(): 'defeat' | 'quit' {
    return this.health <= 0 ? 'defeat' : 'quit';
  }

  private startGame(source: 'menu' | 'restart' = 'menu'): void {
    if (this.started) return;
    this.gameAudio.playMusic('flight');
    this.baseStats = this.progress.stats();
    this.stats = this.baseStats;
    this.health = this.stats.maxHealth;
    this.giftLauncher = new GiftLauncher();
    this.snowflake = new Snowflake();
    this.bomb = new Bomb();
    this.candy = new CandyCanes();
    this.garland = new Garland();
    this.renderSlots();
    this.refreshHud();
    this.started = true;
    try { this.hintSeen ||= localStorage.getItem(HINT_KEY) === '1'; } catch { /* До закрытия страницы. */ }
    this.hint.classList.remove('leaving');
    this.hint.hidden = this.hintSeen;
    this.phase = 1;
    this.runId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.trackRun('game_start', { source });
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.time.paused = this.paused;
    this.gameAudio.setPaused(this.paused);
    this.refreshPauseButton();
    if (this.paused) {
      const panel = this.showMenu('Пауза', 'Нажми P, чтобы продолжить. Если завершишь забег, монеты сохранятся.', 'Продолжить', () => this.togglePause(),
        [{ label: 'Завершить забег', action: () => this.endGame() }]);
      if (!this.availableUpgrades().length) {
        const label = document.createElement('label');
        label.className = 'auto-coins';
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.checked = this.autoCoins;
        toggle.onchange = () => { this.autoCoins = toggle.checked; };
        label.append(toggle, `Автоматически брать ${REWARD_COINS} монет за уровень`);
        panel.insertBefore(label, panel.querySelector('button'));
      }
      const controls = document.querySelector('#lobby .audio-settings');
      if (controls) panel.insertBefore(controls.cloneNode(true), panel.querySelector('button'));
    } else {
      this.removeOverlay();
    }
  }

  private refreshPauseButton(): void {
    const label = this.paused ? 'Продолжить' : 'Пауза';
    this.pauseButton.disabled = this.gameOver || this.upgradeOpen;
    this.pauseButton.classList.toggle('paused', this.paused);
    this.pauseButton.setAttribute('aria-label', label);
    this.pauseButton.title = label + ' (P)';
  }

  private formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  }

  private refreshPlayerEffects(): void {
    const recentlyHit = this.survivedMs - this.lastHitAt < HIT_COOLDOWN_MS;
    this.player.setAlpha(recentlyHit ? 0.45 : 1);
    this.buffEffects.update(this.player, this.buffs, this.survivedMs);
  }

  private movePlayer(seconds: number): void {
    const down = (key: 'left' | 'right' | 'up' | 'down') =>
      Number(this.wasd?.[key].isDown || this.arrows?.[key].isDown || false);
    let dx = down('right') - down('left');
    let dy = down('down') - down('up');
    if (!dx && !dy) {
      dx = this.touchControls.direction.x;
      dy = this.touchControls.direction.y;
    }
    if (dx < 0) {
      this.player.setFlipX(true);
      this.player.setOrigin(0.66, 0.5);
    } else if (dx > 0) {
      this.player.setFlipX(false);
      this.player.setOrigin(0.34, 0.5);
    }
    if (dx || dy) {
      if (!this.hintSeen) {
        this.hintSeen = true;
        this.hint.classList.add('leaving');
        try { localStorage.setItem(HINT_KEY, '1'); } catch { /* До закрытия страницы. */ }
      }
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      const movementLength = Math.hypot(dx, dy);
      this.movementDirection.x = dx / movementLength;
      this.movementDirection.y = dy / movementLength;
      this.player.x += dx * this.stats.speed * seconds;
      this.player.y += dy * this.stats.speed * seconds;
    }
    this.player.x = Phaser.Math.Clamp(this.player.x, 30, WORLD_WIDTH - 30);
    this.player.y = Phaser.Math.Clamp(this.player.y, 40, WORLD_HEIGHT - 30);
  }

  private regenerate(step: number): void {
    if (!this.stats.regen || this.health >= this.stats.maxHealth) {
      this.regenMs = 0;
      return;
    }
    this.regenMs += step;
    if (this.regenMs >= 1000) {
      this.regenMs -= 1000;
      const restored = Math.round((this.health + this.stats.regen) * 100) / 100;
      this.health = Math.min(this.stats.maxHealth, restored);
    }
  }

  private checkPlayerHits(shotHit: boolean): void {
    if (this.survivedMs - this.lastHitAt < HIT_COOLDOWN_MS) return;
    let damage = shotHit ? this.stats.hitDamage : 0;
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const drone = this.drones[i];
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, drone.view.x, drone.view.y) > PLAYER_HIT_RADIUS + drone.radius) continue;
      const ram = drone.kind === 'destroyer' || drone.kind === 'rammer';
      damage = this.stats.hitDamage + (ram ? 5 : 0);
      if (!isBoss(drone)) {
        drone.view.destroy();
        this.drones.splice(i, 1);
      }
      break;
    }
    if (!damage) return;
    const blocked = this.buffs.absorbHit(this.survivedMs);
    this.hitEffects.showPlayerHit(this.player.x, this.player.y, blocked ? 'shield' : 'hurt', damage);
    if (!blocked) {
      this.damageTaken += Math.min(this.health, damage);
      this.health = Math.max(0, this.health - damage);
      this.healthBar.animate([{ filter: 'brightness(2)' }, { filter: 'none' }], 300);
    }
    this.lastHitAt = this.survivedMs;
    this.refreshHud();
    if (this.health <= 0) this.endGame();
  }

  private readonly hitDrone: DroneHit = (index, baseDamage, weapon) => {
    const drone = this.drones[index];
    const { x, y } = drone.view;
    const damage = baseDamage * this.stats.damage;
    this.damageDealt[weapon] += Math.min(drone.health, damage);
    this.hitEffects.show(x, y, weapon);
    const destroyed = damageDrone(drone, damage);
    if (isBoss(drone)) this.bosses.onHit(drone, this.survivedMs);
    if (!destroyed) return false;
    drone.view.destroy();
    this.drones.splice(index, 1);
    this.score++;
    if (isBoss(drone)) {
      this.coins.dropBossLoot(x, y, drone.xpReward, drone.kind === 'destroyer' ? 20 : undefined);
      this.buffs.dropBossHeal(this, this.survivedMs, x, y);
    } else if (drone.xpReward > 0) this.coins.drop(x, y, drone.xpReward);
    return true;
  };

  private collectCoins(): void {
    const reward = this.coins.collect(this.player.x, this.player.y, this.stats.pickup, this.xpNeeded() - this.xp);
    if (reward) this.applyPickup(reward);
  }

  private collectAllCoins(): void {
    const reward = this.coins.collectAll();
    if (reward) this.applyPickup(reward);
  }

  private applyPickup({ xp, coins }: PickupReward): void {
    if (coins) this.earnCoins(coins);
    this.xp += xp;
    this.processLevelUps();
  }

  private earnCoins(amount: number): void {
    this.progress.earn(amount);
    this.totalCoins += amount;
  }

  private processLevelUps(): void {
    while (!this.upgradeOpen && this.xp >= this.xpNeeded()) {
      this.xp -= this.xpNeeded();
      this.level++;
      this.gameAudio.effect('level');
      this.showUpgradeMenu();
    }
    if (this.pauseButton.disabled !== this.upgradeOpen) this.refreshPauseButton();
    this.refreshHud();
  }

  private availableUpgrades(): Choice[] {
    const available: Choice[] = [];
    if (this.giftLauncher.canUpgrade) available.push('gift');
    if (this.snowflake.canUpgrade) available.push('snowflake');
    if (this.bomb.canUpgrade) available.push('bomb');
    if (this.candy.canUpgrade) available.push('candy');
    if (this.garland.canUpgrade) available.push('garland');
    available.push(...this.runBonuses.available());
    return available;
  }

  private ownedUpgrades(): Set<Choice> {
    return new Set<Choice>([...this.equippedWeapons, ...this.runBonuses.levels.keys()]);
  }

  private openChest(count: number): void {
    this.upgradeOpen = true;
    this.refreshPauseButton();
    const title = count === 1 ? 'Сундук Командира' : count === 2 ? 'Сундук матки' : 'Сундук Разрушителя';
    const panel = this.showMenu(title, 'Награды получены', 'Продолжить', () => {
      this.upgradeOpen = false;
      this.removeOverlay();
      this.processLevelUps();
    });
    panel.classList.add('chest-panel');
    const list = document.createElement('div');
    list.className = 'chest-loot';
    const owned = this.ownedUpgrades();
    const awarded = new Set<Choice>();
    for (let i = 0; i < count; i++) {
      // Пересчитываем после каждого приза, чтобы не превысить максимальный уровень.
      const pool = this.availableUpgrades().filter(id => owned.has(id));
      const distinct = pool.filter(id => !awarded.has(id));
      const row = document.createElement('div');
      if (pool.length) {
        const id = Phaser.Utils.Array.GetRandom(distinct.length ? distinct : pool);
        const { name, image } = itemIcon(id);
        const [rank, limit, effect] = this.choiceDetails(id);
        this.applyUpgrade(id);
        awarded.add(id);
        row.innerHTML = `<img alt="" src="./images/${image}">
          <span><strong>${name}</strong><small>${effect}</small></span><b>${rank + 1}/${limit}</b>`;
      } else {
        this.earnCoins(REWARD_COINS);
        row.innerHTML = `<i class="coin"></i><strong>+${REWARD_COINS} монет</strong>`;
      }
      list.append(row);
    }
    this.gameAudio.effect('chest');
    const button = panel.querySelector('button')!;
    panel.insertBefore(list, button);
    button.focus({ preventScroll: true });
    this.renderSlots();
    this.refreshHud();
  }

  private showUpgradeMenu(): void {
    this.upgradeChoices = drawChoices(this.level, this.availableUpgrades(), this.ownedUpgrades());
    if (!this.upgradeChoices.length && this.autoCoins) {
      this.earnCoins(REWARD_COINS);
      return;
    }
    this.upgradeOpen = true;
    if (!this.upgradeChoices.length) {
      this.showRewardMenu();
      return;
    }
    const panel = this.createPanel(`Уровень ${this.level}`, 'Выбери одно улучшение до конца забега');
    panel.classList.add('level-panel');
    const list = document.createElement('div');
    list.className = 'choices';
    this.upgradeChoices.forEach((id, index) => {
      const { name, image } = itemIcon(id);
      const button = document.createElement('button');
      button.dataset.choice = id;
      button.className = isWeapon(id) ? 'weapon-choice' : 'bonus-choice';
      const [rank, limit, effect] = this.choiceDetails(id);
      button.innerHTML = `<img alt="" src="./images/${image}">
        <span><strong>${name}</strong><small>${effect}</small></span>
        <span class="rank">${rank === 0 ? '<b>Новое</b>' : ''}${rank + 1}/${limit}</span><kbd>${index + 1}</kbd>`;
      button.onclick = () => this.chooseUpgrade(index);
      list.append(button);
    });
    panel.append(list);
  }

  private showRewardMenu(): void {
    this.reward = this.buffs.levelReward(this.health, this.stats.maxHealth, this.coins.available);
    const buff = buffInfo[this.reward];
    const panel = this.createPanel(`Уровень ${this.level}`, 'Всё прокачано! Выбери награду');
    panel.classList.add('level-panel');
    const list = document.createElement('div');
    list.className = 'choices';
    list.innerHTML = `
      <button class="bonus-choice" data-choice="${this.reward}">
        <img class="buff-icon ${this.reward}" src="./images/buff-${this.reward}.png" alt="">
        <span><strong>${buff.name}</strong><small>${buff.detail}</small></span><kbd>1</kbd>
      </button>
      <button data-choice="coins">
        <span class="reward-icon"><i class="coin"></i></span>
        <span><strong>+${REWARD_COINS} монет</strong><small>Сразу в кошелёк без опыта</small></span><kbd>2</kbd>
      </button>
      <button data-choice="auto-coins">
        <span class="reward-icon"><i class="coin"></i></span>
        <span><strong>Всегда брать монеты</strong><small>+${REWARD_COINS} сейчас и за каждый новый уровень. Отключается в паузе.</small></span><kbd>3</kbd>
      </button>`;
    list.querySelectorAll('button').forEach((button, index) => {
      button.onclick = () => this.chooseUpgrade(index);
    });
    panel.append(list);
  }

  private takeReward(index: number): void {
    if (!this.reward || index < 0 || index > 2) return;
    const reward = this.reward;
    this.reward = undefined;
    this.upgradeOpen = false;
    this.removeOverlay();
    if (index === 1 || index === 2) {
      this.autoCoins = index === 2;
      this.earnCoins(REWARD_COINS);
    } else {
      this.health = this.buffs.activate(reward, this.survivedMs, this.health, this.stats.maxHealth);
      if (reward === 'rapid') this.shortenFireTimers();
      this.refreshPlayerEffects();
      if (reward === 'magnet') {
        this.collectAllCoins();
        return;
      }
    }
    this.processLevelUps();
  }

  private choiceDetails(id: Choice): [number, number, string] {
    if (id === 'gift') return [this.giftLauncher.level, GIFT_LAUNCHER_MAX_LEVEL, this.giftUpgradeLabel()];
    if (id === 'snowflake') return [this.snowflake.level, SNOWFLAKE_MAX_LEVEL, this.snowflakeUpgradeLabel()];
    if (id === 'bomb') return [this.bomb.level, BOMB_MAX_LEVEL, this.bombUpgradeLabel()];
    if (id === 'candy') return [this.candy.level, CANDY_MAX_LEVEL, this.candy.upgradeLabel];
    if (id === 'garland') return [this.garland.level, GARLAND_MAX_LEVEL, this.garland.upgradeLabel];
    const { step, effect } = bonuses[id];
    const unit = id === 'armor' || id === 'health' ? '' : '%';
    return [this.runBonuses.levels.get(id) ?? 0, BONUS_LIMIT, `+${step.toLocaleString('ru-RU')}${unit} ${effect}`];
  }

  private giftUpgradeLabel(): string {
    const nextLevel = this.giftLauncher.level + 1;
    const ricochetBonus = nextLevel === GIFT_LAUNCHER_RICOCHET_LEVEL || nextLevel === GIFT_LAUNCHER_MAX_LEVEL ?
      ', +1 рикошет' : '';
    return `Скорострельность +${GIFT_RATE_PERCENT}%${ricochetBonus}`;
  }

  private snowflakeUpgradeLabel(): string {
    const nextLevel = this.snowflake.level + 1;
    if (nextLevel === 1) return `Открыть · базовый урон ${snowflakeDamage(1)}`;
    const damageGain = snowflakeDamage(nextLevel) - snowflakeDamage(this.snowflake.level);
    const bonuses: Record<number, string> = {
      2: '+1 снаряд',
      3: 'скорострельность +7%',
      4: 'скорострельность +7%',
      5: 'скорость снаряда +40%',
      6: 'пробивает одного врага',
      8: 'скорострельность +7%',
      9: '+1 снаряд',
      10: '+1 снаряд',
    };
    return [bonuses[nextLevel], damageGain > 0 ? `+${damageGain} урон` : ''].filter(Boolean).join(' · ');
  }

  private bombUpgradeLabel(): string {
    const nextLevel = this.bomb.level + 1;
    const radius = `радиус взрыва +${BOMB_RADIUS_PERCENT}%`;
    const bonuses: Record<number, string> = {
      1: `Открыть · базовый урон по области ${BOMB_BASE_DAMAGE}`,
      2: radius,
      3: radius,
      4: 'скорострельность +10%',
      5: 'скорость снаряда +20%',
      6: radius,
      7: 'скорость снаряда +20%',
      8: 'скорострельность +20%',
      9: radius,
      10: 'урон +100%',
    };
    return bonuses[nextLevel];
  }

  private chooseUpgrade(index: number): void {
    if (!this.upgradeOpen) return;
    if (this.reward) {
      this.takeReward(index);
      return;
    }
    const choice = this.upgradeChoices[index];
    if (!choice) return;
    this.applyUpgrade(choice);
    const itemLevel = isWeapon(choice)
      ? (choice === 'gift' ? this.giftLauncher : this[choice]).level
      : this.runBonuses.levels.get(choice)!;
    this.trackRun('upgrade_selected', {
      item_id: choice, category: isWeapon(choice) ? 'weapon' : 'passive', item_level: itemLevel,
    });
    this.renderSlots();
    this.upgradeOpen = false;
    this.upgradeChoices = [];
    this.removeOverlay();
    this.processLevelUps();
  }

  private applyUpgrade(choice: Choice): void {
    if (isWeapon(choice)) {
      const weapon = choice === 'gift' ? this.giftLauncher : this[choice];
      weapon.upgrade(this.fireRate());
      if (!this.equippedWeapons.includes(choice)) this.equippedWeapons.push(choice);
    } else {
      const oldMax = this.stats.maxHealth;
      this.runBonuses.upgrade(choice);
      this.stats = this.runBonuses.apply(this.baseStats);
      this.health += this.stats.maxHealth - oldMax;
      if (choice === 'fireRate') this.shortenFireTimers();
    }
  }

  private endGame(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.gameAudio.playMusic('menu');
    this.refreshPauseButton();
    const seconds = Math.floor(this.survivedMs / 1000);
    const points = this.currentPoints();
    this.trackRun('game_over', { score: points, duration_sec: seconds, outcome: this.outcome() });
    if (points > this.bestScore) {
      this.bestScore = points;
      try {
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(points));
      } catch {
        // The record still updates for this session when browser storage is unavailable.
      }
      this.refreshHud();
    }
    const panel = this.showMenu(
      'Полёт закончен',
      `Время ${this.formatTime(seconds)}   •   Сбито ${this.score}   •   Рекорд ${this.bestScore}`,
      'Играть снова',
      () => this.scene.restart({ autoStart: true }),
      [{ label: 'В главное меню', action: () => this.scene.restart({ autoStart: false }) }],
    );
    panel.classList.add('result-panel');
    const results = document.createElement('div');
    results.className = 'run-results';
    const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
    const weapons = Object.keys(this.damageDealt) as WeaponId[];
    const total = weapons.reduce((sum, id) => sum + this.damageDealt[id], 0);
    results.innerHTML = `
      <div class="run-totals">
        <div>Очки<strong>${number.format(points)}</strong></div>
        <div>Получено урона<strong>${number.format(this.damageTaken)}</strong></div>
        <div>Монеты<strong>+${number.format(this.totalCoins)}</strong></div>
      </div>
      <h3>Урон оружия <span>${number.format(total)}</span></h3>
      ${weapons.map(id => {
        const damage = this.damageDealt[id];
        const share = total ? damage / total * 100 : 0;
        return `<div class="weapon-result ${id}">
          <img alt="" src="./images/${weaponIcons[id].image}">
          <span>${weaponIcons[id].name}</span>
          <strong>${number.format(damage)}</strong>
          <div class="damage-track"><div style="width: ${share}%"></div></div>
        </div>`;
      }).join('')}
      <div class="run-wallet"><i class="coin"></i> Баланс <strong>${number.format(this.progress.coins)}</strong></div>`;
    panel.insertBefore(results, panel.querySelector('button'));
  }
}
