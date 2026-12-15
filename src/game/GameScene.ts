import Phaser from 'phaser';
import { GAME_BALANCE } from './balance';
import { Buffs } from './buffs/buffs';
import { moveDrones, spawnDrone, type Drone } from './enemies/drones';
import { TouchControls } from './input/touchControls';
import { Bomb, BOMB_MAX_LEVEL } from './weapons/bomb';
import { GiftLauncher, GIFT_LAUNCHER_MAX_LEVEL, GIFT_LAUNCHER_RICOCHET_LEVEL, preloadGifts } from './weapons/giftLauncher';
import { Snowflake, SNOWFLAKE_MAX_LEVEL } from './weapons/snowflake';
import { MainMenu } from './MainMenu';
import { Progress } from './progress';
import { PLAYER_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from './world';

const HIT_COOLDOWN_MS = 1000;
const FIRST_LEVEL_XP = 5;
const XP_INCREASE_PER_LEVEL = 2;
const KILL_POINTS = 10;
const TIME_POINTS_PER_SECOND = 1;
const BEST_SCORE_STORAGE_KEY = 'santa-vs-drones-best-score';
const INITIAL_DRONES = 4;
const MIN_SPAWN_INTERVAL_MS = 450;
const SPAWN_ACCELERATION = 220;
const EXTRA_DRONE_AFTER_MS = 75_000;
const FAST_DRONE_START_MS = 20_000;
const FAST_DRONE_MIN_INTERVAL_MS = 3_000;
const FAST_DRONE_MAX_INTERVAL_MS = 8_000;
const HEAVY_DRONE_START_MS = 90_000;
const HEAVY_DRONE_MIN_INTERVAL_MS = 10_000;
const HEAVY_DRONE_MAX_INTERVAL_MS = 18_000;
const SANTA_SPRITE_WIDTH = 96;
const SANTA_SPRITE_HEIGHT = 96;
const BACKGROUND_STARS = 340;
type Coin = { view: Phaser.GameObjects.Arc; xpReward: number; radius: number };
type WeaponId = 'gift' | 'snowflake' | 'bomb';

function setHudText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

export class GameScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private wasd?: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private upgradeKey?: Phaser.Input.Keyboard.Key;
  private snowflakeUpgradeKey?: Phaser.Input.Keyboard.Key;
  private bombUpgradeKey?: Phaser.Input.Keyboard.Key;
  private pauseKey?: Phaser.Input.Keyboard.Key;
  private touchControls!: TouchControls;
  private shieldBubble!: Phaser.GameObjects.Arc;
  private readonly progress = new Progress();
  private stats = this.progress.stats();
  private mainMenu?: MainMenu;
  private healthDisplay!: HTMLElement;
  private healthBar!: HTMLProgressElement;
  private scoreDisplay!: HTMLElement;
  private bestScoreDisplay!: HTMLElement;
  private timerDisplay!: HTMLElement;
  private coinsDisplay!: HTMLElement;
  private shieldTimerDisplay!: HTMLElement;
  private shieldSecondsDisplay!: HTMLElement;
  private rapidTimerDisplay!: HTMLElement;
  private rapidSecondsDisplay!: HTMLElement;
  private weaponSlots: HTMLElement[] = [];
  private levelDisplay!: HTMLElement;
  private xpText!: HTMLElement;
  private xpFill!: HTMLElement;
  private xpTrack!: HTMLElement;
  private overlay?: HTMLElement;
  private drones: Drone[] = [];
  private giftLauncher = new GiftLauncher();
  private snowflake = new Snowflake();
  private bomb = new Bomb();
  private equippedWeapons: WeaponId[] = ['gift'];
  private movementDirection = { x: 1, y: 0 };
  private buffs = new Buffs();
  private coins: Coin[] = [];
  private health = this.stats.maxHealth;
  private score = 0;
  private bestScore = 0;
  private totalCoins = 0;
  private level = 1;
  private xp = 0;
  private survivedMs = 0;
  private spawnTimer = 0;
  private fastDroneSpawnTimer = 0;
  private heavyDroneSpawnTimer = 0;
  private lastHitAt = -HIT_COOLDOWN_MS;
  private gameOver = false;
  private upgradeOpen = false;
  private paused = false;
  private started = false;
  private initialWavePending = true;
  private upgradeChoices: WeaponId[] = [];

  constructor() {
    super('GameScene');
  }

  preload(): void {
    this.load.image('santa', './images/santa.png');
    this.load.image('drone', './images/drone.png');
    this.load.image('drone-fast', './images/drone-fast.png');
    this.load.image('drone-heavy', './images/drone-heavy.png');
    this.load.image('snowflake', './images/snowflake.png');
    this.load.image('bomb', './images/bomb.png');
    preloadGifts(this);
  }

  create(data?: { autoStart?: boolean }): void {
    this.stats = this.progress.stats();
    this.health = this.stats.maxHealth;
    this.score = 0;
    this.bestScore = Math.max(this.bestScore, this.readBestScore());
    this.totalCoins = 0;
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
    this.coins = [];
    this.drawBackground();
    this.createPlayer();
    this.bindHud();
    this.refreshHud();
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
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
      this.wasd = keys as typeof this.wasd;
      this.upgradeKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
      this.snowflakeUpgradeKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
      this.bombUpgradeKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);
      this.pauseKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P);
      this.input.keyboard.on('keydown-R', () => {
        if (this.gameOver) this.scene.restart({ autoStart: true });
      });
    }
    this.mainMenu ??= new MainMenu(this.progress, () => this.startGame());
    if (data?.autoStart) this.startGame();
    else this.mainMenu.open(this.bestScore);
  }

  update(_time: number, delta: number): void {
    const pausePressed = this.pauseKey ? Phaser.Input.Keyboard.JustDown(this.pauseKey) : false;
    if (!this.started || this.gameOver) return;
    if (pausePressed && !this.upgradeOpen) {
      this.togglePause();
      return;
    }
    if (this.paused) return;
    if (this.upgradeOpen) {
      if (this.upgradeKey && Phaser.Input.Keyboard.JustDown(this.upgradeKey)) this.chooseUpgrade(0);
      if (this.snowflakeUpgradeKey && Phaser.Input.Keyboard.JustDown(this.snowflakeUpgradeKey)) this.chooseUpgrade(1);
      if (this.bombUpgradeKey && Phaser.Input.Keyboard.JustDown(this.bombUpgradeKey)) this.chooseUpgrade(2);
      return;
    }
    const step = Math.min(delta, 50);
    this.survivedMs += step;
    this.refreshHud();
    this.movePlayer(step / 1000);
    this.buffs.advance(this, this.survivedMs, step, this.player, this.health, this.stats.maxHealth);
    if (this.initialWavePending) {
      for (let side = 0; side < INITIAL_DRONES; side++) spawnDrone(this, this.drones, this.survivedMs, side);
      this.initialWavePending = false;
    }
    this.spawnTimer -= step;
    if (this.spawnTimer <= 0) {
      const waveSize = this.survivedMs >= EXTRA_DRONE_AFTER_MS ? 2 : 1;
      for (let i = 0; i < waveSize; i++) spawnDrone(this, this.drones, this.survivedMs);
      this.spawnTimer = Math.max(MIN_SPAWN_INTERVAL_MS,
        GAME_BALANCE.normalDroneSpawnIntervalMs - this.survivedMs / SPAWN_ACCELERATION);
    }
    this.fastDroneSpawnTimer -= step;
    if (this.fastDroneSpawnTimer <= 0) {
      spawnDrone(this, this.drones, this.survivedMs, Phaser.Math.Between(0, 3), 'fast');
      this.fastDroneSpawnTimer = Phaser.Math.Between(FAST_DRONE_MIN_INTERVAL_MS, FAST_DRONE_MAX_INTERVAL_MS);
    }
    this.heavyDroneSpawnTimer -= step;
    if (this.heavyDroneSpawnTimer <= 0) {
      spawnDrone(this, this.drones, this.survivedMs, Phaser.Math.Between(0, 3), 'heavy');
      this.heavyDroneSpawnTimer = Phaser.Math.Between(HEAVY_DRONE_MIN_INTERVAL_MS, HEAVY_DRONE_MAX_INTERVAL_MS);
    }
    const rate = this.fireRate();
    this.giftLauncher.tryFire(this, step, this.player, this.drones, rate);
    this.snowflake.tryFire(this, step, this.player, this.movementDirection, rate);
    this.bomb.tryFire(this, step, this.player, this.drones, rate);
    moveDrones(this.drones, this.player, step / 1000);
    this.giftLauncher.move(step, this.drones);
    this.snowflake.move(step);
    const onKill = (x: number, y: number, xpReward: number): void => {
      this.dropCoin(x, y, xpReward);
      this.score++;
      this.refreshHud();
    };
    this.giftLauncher.checkHits(this.drones, onKill);
    this.snowflake.checkHits(this.drones, onKill);
    this.bomb.update(this, step, this.drones, onKill);
    const collected = this.buffs.collect(this.survivedMs, this.player, this.health, this.stats.maxHealth);
    this.health = collected.health;
    if (collected.rapidStarted) {
      const fireRateMultiplier = this.fireRate();
      this.giftLauncher.shortenFireTimer(fireRateMultiplier);
      this.snowflake.shortenFireTimer(fireRateMultiplier);
      this.bomb.shortenFireTimer(fireRateMultiplier);
    }
    if (collected.magnetCollected) this.collectAllCoins();
    this.refreshHud();
    if (this.upgradeOpen) {
      this.refreshPlayerEffects();
      return;
    }
    this.checkPlayerHits();
    if (this.gameOver) return;
    this.collectCoins();
    this.refreshPlayerEffects();
  }

  private drawBackground(): void {
    this.add.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 0x10233d);
    for (let i = 0; i < BACKGROUND_STARS; i++) {
      const x = (i * 173 + 41) % WORLD_WIDTH;
      const y = (i * 97 + 23) % WORLD_HEIGHT;
      this.add.circle(x, y, i % 4 === 0 ? 2 : 1, 0xb8d7ed, 0.48);
    }
    this.add.rectangle(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH - 4, WORLD_HEIGHT - 4, 0x10233d, 0)
      .setStrokeStyle(5, 0x80b8d3);
  }

  private createPlayer(): void {
    this.player = this.add.image(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 'santa');
    this.player.setDisplaySize(SANTA_SPRITE_WIDTH, SANTA_SPRITE_HEIGHT);
    this.player.setOrigin(0.34, 0.5);
    this.player.setDepth(5);
    this.shieldBubble = this.add.circle(this.player.x, this.player.y, 62, 0x75d7ff, 0.18)
      .setStrokeStyle(3, 0xb9efff, 0.7).setDepth(6).setVisible(false);
  }

  private bindHud(): void {
    const get = (id: string): HTMLElement => {
      const element = document.getElementById(id);
      if (!element) throw new Error(`HUD element #${id} is unavailable.`);
      return element;
    };
    this.healthDisplay = get('health-text');
    this.healthBar = get('health-bar') as HTMLProgressElement;
    this.scoreDisplay = get('score');
    this.bestScoreDisplay = get('best-score');
    this.timerDisplay = get('timer');
    this.coinsDisplay = get('coins');
    this.shieldTimerDisplay = get('shield-timer');
    this.shieldSecondsDisplay = get('shield-seconds');
    this.rapidTimerDisplay = get('rapid-timer');
    this.rapidSecondsDisplay = get('rapid-seconds');
    this.weaponSlots = Array.from(get('weapon-slots').querySelectorAll<HTMLElement>('.loadout-slot'));
    this.renderWeaponSlots();
    this.levelDisplay = get('level');
    this.xpText = get('xp-text');
    this.xpFill = get('xp-fill');
    this.xpTrack = get('xp-track');
  }

  private renderWeaponSlots(): void {
    this.weaponSlots.forEach((slot, index) => {
      const weaponId = this.equippedWeapons[index];
      slot.replaceChildren();
      slot.classList.toggle('equipped', Boolean(weaponId));
      if (!weaponId) {
        slot.removeAttribute('title');
        slot.setAttribute('aria-label', 'Свободный слот оружия');
        return;
      }
      const weapon = weaponId === 'gift'
        ? { name: 'Подаркомёт', image: 'gift-red.png', level: this.giftLauncher.level }
        : weaponId === 'snowflake'
          ? { name: 'Снежинка', image: 'snowflake.png', level: this.snowflake.level }
          : { name: 'Бомба', image: 'bomb.png', level: this.bomb.level };
      const icon = document.createElement('img');
      icon.src = `./images/${weapon.image}`;
      icon.alt = '';
      const level = document.createElement('span');
      level.className = 'slot-level';
      level.textContent = String(weapon.level);
      slot.append(icon, level);
      slot.title = weapon.name;
      slot.setAttribute('aria-label', `${weapon.name}, уровень ${weapon.level}`);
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

  private refreshHud(): void {
    const seconds = Math.floor(this.survivedMs / 1000);
    const points = this.currentPoints();
    const needed = this.xpNeeded();
    const visibleXp = Math.min(this.xp, needed);
    if (this.healthBar.value !== this.health || this.healthBar.max !== this.stats.maxHealth) {
      this.healthBar.max = this.stats.maxHealth;
      this.healthBar.value = this.health;
      setHudText(this.healthDisplay, `${this.health.toLocaleString('ru-RU')} / ${this.stats.maxHealth}`);
    }
    setHudText(this.scoreDisplay, `Очки: ${points}`);
    setHudText(this.bestScoreDisplay, `Рекорд: ${Math.max(this.bestScore, points)}`);
    setHudText(this.timerDisplay, `Время: ${this.formatTime(seconds)}`);
    setHudText(this.coinsDisplay, `Монеты: ${this.totalCoins}  •  Сбито: ${this.score}`);
    const shieldActive = this.buffs.shieldActive(this.survivedMs);
    const rapidActive = this.buffs.rapidActive(this.survivedMs);
    if (this.shieldTimerDisplay.hidden !== !shieldActive) this.shieldTimerDisplay.hidden = !shieldActive;
    if (this.rapidTimerDisplay.hidden !== !rapidActive) this.rapidTimerDisplay.hidden = !rapidActive;
    if (shieldActive) setHudText(this.shieldSecondsDisplay, String(this.buffs.shieldSeconds(this.survivedMs)));
    if (rapidActive) setHudText(this.rapidSecondsDisplay, String(this.buffs.rapidSeconds(this.survivedMs)));
    setHudText(this.levelDisplay, `Уровень ${this.level}`);
    setHudText(this.xpText, `Опыт ${visibleXp}/${needed}`);
    const xpWidth = `${(visibleXp / needed) * 100}%`;
    if (this.xpFill.style.width !== xpWidth) this.xpFill.style.width = xpWidth;
    if (this.xpTrack.getAttribute('aria-valuenow') !== String(visibleXp)) this.xpTrack.setAttribute('aria-valuenow', String(visibleXp));
    if (this.xpTrack.getAttribute('aria-valuemax') !== String(needed)) this.xpTrack.setAttribute('aria-valuemax', String(needed));
  }

  private showMenu(title: string, description: string, buttonLabel: string, action: () => void,
    extraButtons: Array<{ label: string; action: () => void }> = []): void {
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
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = buttonLabel;
    button.addEventListener('click', action);
    panel.append(heading, details, button);
    for (const extraButton of extraButtons) {
      const anotherButton = document.createElement('button');
      anotherButton.type = 'button';
      if (!this.upgradeOpen) anotherButton.className = 'secondary';
      anotherButton.textContent = extraButton.label;
      anotherButton.addEventListener('click', extraButton.action);
      panel.append(anotherButton);
    }
    overlay.append(panel);
    field.append(overlay);
    this.overlay = overlay;
  }

  private removeOverlay(): void {
    this.overlay?.remove();
    this.overlay = undefined;
  }

  private fireRate(): number {
    return this.stats.fireRate * this.buffs.fireRateMultiplier(this.survivedMs);
  }

  private startGame(): void {
    if (this.started) return;
    this.stats = this.progress.stats();
    this.health = this.stats.maxHealth;
    this.giftLauncher = new GiftLauncher(this.stats.damage);
    this.snowflake = new Snowflake(this.stats.damage);
    this.bomb = new Bomb(this.stats.damage);
    this.renderWeaponSlots();
    this.refreshHud();
    this.started = true;
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.time.paused = this.paused;
    if (this.paused) {
      this.showMenu('Пауза', 'Нажми P, чтобы продолжить. Если завершишь забег, монеты сохранятся.', 'Продолжить', () => this.togglePause(),
        [{ label: 'Завершить забег', action: () => this.endGame() }]);
    } else {
      this.removeOverlay();
    }
  }

  private formatTime(seconds: number): string {
    return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  }

  private refreshPlayerEffects(): void {
    const shieldActive = this.buffs.shieldActive(this.survivedMs);
    const rapidActive = this.buffs.rapidActive(this.survivedMs);
    const recentlyHit = this.survivedMs - this.lastHitAt < HIT_COOLDOWN_MS;
    this.shieldBubble.setPosition(this.player.x, this.player.y).setVisible(shieldActive);
    this.player.setTint(rapidActive ? 0xffe26b : 0xffffff);
    this.player.setAlpha(recentlyHit ? 0.45 : rapidActive ? 0.6 + 0.3 * (1 + Math.sin(this.survivedMs / 90)) / 2 : 1);
  }

  private movePlayer(seconds: number): void {
    let dx = Number(this.wasd?.right.isDown ?? false) - Number(this.wasd?.left.isDown ?? false);
    let dy = Number(this.wasd?.down.isDown ?? false) - Number(this.wasd?.up.isDown ?? false);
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

  private checkPlayerHits(): void {
    if (this.survivedMs - this.lastHitAt < HIT_COOLDOWN_MS) return;
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const drone = this.drones[i];
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, drone.view.x, drone.view.y) > PLAYER_RADIUS + drone.radius) continue;
      drone.view.destroy();
      this.drones.splice(i, 1);
      if (!this.buffs.absorbHit(this.survivedMs)) {
        this.health = Math.max(0, this.health - this.stats.hitDamage);
      }
      this.lastHitAt = this.survivedMs;
      this.refreshHud();
      if (this.health <= 0) this.endGame();
      break;
    }
  }

  private dropCoin(x: number, y: number, xpReward: number): void {
    const radius = xpReward >= 10 ? 15 : xpReward >= 3 ? 12 : 9;
    const color = xpReward >= 10 ? 0x7acff0 : xpReward >= 3 ? 0xffa94f : 0xffcf52;
    const stroke = xpReward >= 10 ? 0xc7efff : xpReward >= 3 ? 0xffd69a : 0xffedac;
    const view = this.add.circle(x, Phaser.Math.Clamp(y, radius, WORLD_HEIGHT - radius), radius, color);
    view.setStrokeStyle(2, stroke);
    this.coins.push({ view, xpReward, radius });
  }

  private collectCoins(): void {
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, coin.view.x, coin.view.y) > PLAYER_RADIUS + coin.radius + 3) continue;
      coin.view.destroy();
      this.coins.splice(i, 1);
      this.gainExperience(coin.xpReward);
      if (this.upgradeOpen) break;
    }
  }

  private collectAllCoins(): void {
    const count = this.coins.length;
    if (count === 0) return;
    const xpReward = this.coins.reduce((total, coin) => total + coin.xpReward, 0);
    for (const coin of this.coins) coin.view.destroy();
    this.coins = [];
    this.gainExperience(xpReward);
  }

  private gainExperience(xpReward: number): void {
    this.progress.earn(xpReward);
    this.totalCoins += xpReward;
    this.xp += xpReward;
    this.processLevelUps();
  }

  private processLevelUps(): void {
    while (!this.upgradeOpen && this.xp >= this.xpNeeded()) {
      this.xp -= this.xpNeeded();
      this.level++;
      if (this.giftLauncher.canUpgrade || this.snowflake.canUpgrade || this.bomb.canUpgrade) this.showUpgradeMenu();
    }
    this.refreshHud();
  }

  private showUpgradeMenu(): void {
    this.upgradeOpen = true;
    this.upgradeChoices = [];
    if (this.giftLauncher.canUpgrade) this.upgradeChoices.push('gift');
    if (this.snowflake.canUpgrade) this.upgradeChoices.push('snowflake');
    if (this.bomb.canUpgrade) this.upgradeChoices.push('bomb');
    const labels = this.upgradeChoices.map((choice, index) => `${index + 1}. ${choice === 'gift' ?
      this.giftUpgradeLabel() : choice === 'snowflake' ? this.snowflakeUpgradeLabel() : this.bombUpgradeLabel()}`);
    this.showMenu(
      `Уровень ${this.level}`,
      'Выбери улучшение. Игра остановлена. Нажми номер варианта или коснись кнопки.',
      labels[0],
      () => this.chooseUpgrade(0),
      labels.slice(1).map((label, index) => ({ label, action: () => this.chooseUpgrade(index + 1) })),
    );
  }

  private giftUpgradeLabel(): string {
    const nextLevel = this.giftLauncher.level + 1;
    const ricochetBonus = nextLevel === GIFT_LAUNCHER_RICOCHET_LEVEL || nextLevel === GIFT_LAUNCHER_MAX_LEVEL ?
      ', +1 рикошет' : '';
    return `Подаркомёт: скорострельность +7%${ricochetBonus}\nУровень ${this.giftLauncher.level} → ${nextLevel}/${GIFT_LAUNCHER_MAX_LEVEL}`;
  }

  private snowflakeUpgradeLabel(): string {
    const nextLevel = this.snowflake.level + 1;
    const bonuses: Record<number, string> = {
      1: 'открыть оружие (базовый урон 5)',
      2: '+1 снаряд',
      3: 'скорострельность +7%',
      4: 'скорострельность +7%',
      5: 'скорость снаряда +40%',
      6: 'снаряд проходит сквозь одного врага',
      7: 'урон +25%',
      8: 'скорострельность +7%',
      9: '+1 снаряд',
      10: '+1 снаряд',
    };
    return `Снежинка: ${bonuses[nextLevel]}\nУровень ${this.snowflake.level} → ${nextLevel}/${SNOWFLAKE_MAX_LEVEL}`;
  }

  private bombUpgradeLabel(): string {
    const nextLevel = this.bomb.level + 1;
    const bonuses: Record<number, string> = {
      1: 'открыть оружие (базовый урон по области 6)',
      2: 'область взрыва +20%',
      3: 'область взрыва +20%',
      4: 'скорострельность +10%',
      5: 'скорость снаряда +20%',
      6: 'область взрыва +20%',
      7: 'скорость снаряда +20%',
      8: 'скорострельность +20%',
      9: 'область взрыва +20%',
      10: 'урон +100%',
    };
    return `Бомба: ${bonuses[nextLevel]}\nУровень ${this.bomb.level} → ${nextLevel}/${BOMB_MAX_LEVEL}`;
  }

  private chooseUpgrade(index: number): void {
    if (!this.upgradeOpen) return;
    const choice = this.upgradeChoices[index];
    if (!choice) return;
    if (choice === 'gift') this.giftLauncher.upgrade(this.fireRate());
    else if (choice === 'snowflake') this.snowflake.upgrade(this.fireRate());
    else this.bomb.upgrade(this.fireRate());
    if (!this.equippedWeapons.includes(choice)) this.equippedWeapons.push(choice);
    this.renderWeaponSlots();
    this.upgradeOpen = false;
    this.upgradeChoices = [];
    this.removeOverlay();
    this.processLevelUps();
  }

  private endGame(): void {
    this.gameOver = true;
    const seconds = Math.floor(this.survivedMs / 1000);
    const points = this.currentPoints();
    if (points > this.bestScore) {
      this.bestScore = points;
      try {
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(points));
      } catch {
        // The record still updates for this session when browser storage is unavailable.
      }
      this.refreshHud();
    }
    this.showMenu(
      'Полёт закончен',
      `Очки: ${points}  •  Рекорд: ${this.bestScore}  •  Сбито: ${this.score}  •  Время: ${this.formatTime(seconds)}\n` +
      `Монеты за забег: +${this.totalCoins}  •  Баланс: ${this.progress.coins}`,
      'Играть снова',
      () => this.scene.restart({ autoStart: true }),
      [{ label: 'В главное меню', action: () => this.scene.restart({ autoStart: false }) }],
    );
  }
}
