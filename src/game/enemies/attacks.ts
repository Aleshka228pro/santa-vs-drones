import Phaser from 'phaser';
import { DESTROYER_DOUBLE_HP, DESTROYER_RAGE_HP, spawnDrone, type Drone } from './drones';
import { PLAYER_HIT_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from '../world';

const SNIPER_START = 510_000; // 08:30
const SNIPER_LIMIT = 10;
const SNIPER_RANGE = 630;
const SHOT_SPEED = 720;
const SHOT_RANGE = SHOT_SPEED * 2.4;
const SHOT_RADIUS = 8;
const SHOT_INTERVAL = 3500;
const SHOT_AIM = 425;
const DASH_AIM = 1200;
const DASH_INTERVAL = 5000;
const RAGE_INTERVAL = 2000;
const RAGE_AIM = 400; // Два предупреждения и два рывка должны уместиться в 2 секунды.
const DASH_SPEED = 975; // Пятикратная скорость обычного дрона на позднем этапе.
const DASH_RANGE = 520;
const RAMMER_RANGE = 350;
const RAMMER_RECOVERY = 2000;

type Shot = { x: number; y: number; dx: number; dy: number; remaining: number };
type Player = Phaser.GameObjects.Image;

export class Attack {
  vx = 0;
  vy = 0;
  dx = 0;
  dy = 0;
  phase: 'follow' | 'aim' | 'dash' | 'recover' = 'follow';
  until = 0;
  remaining = 0;
  repeat = false;

  readyAt = 0;

  constructor(public lastSeriesAt: number) {}

  get locked(): boolean { return this.phase === 'aim' || this.phase === 'dash'; }
}

export class EnemyAttacks {
  private sniperAt = SNIPER_START;
  private readonly shots: Shot[] = [];
  private graphics?: Phaser.GameObjects.Graphics;

  spawnSniper(player: Player, drones: Drone[], now: number, queenDefeatedAt: number): void {
    if (now < Math.max(this.sniperAt, queenDefeatedAt)) return;
    if (drones.filter(d => d.kind === 'sniper').length < SNIPER_LIMIT) {
      spawnDrone(player, drones, now, 'sniper');
    }
    this.sniperAt = now + Phaser.Math.Between(3000, 5000);
  }

  advance(player: Player, drones: Drone[], now: number, step: number): boolean {
    if (now < SNIPER_START) return false;
    const graphics = this.graphics ??= player.scene.add.graphics().setDepth(4);
    graphics.clear();
    for (const drone of drones) {
      if (drone.kind !== 'sniper' && drone.kind !== 'destroyer' && drone.kind !== 'rammer') continue;
      const attack = drone.attack ??= new Attack(now);
      this.plan(drone, attack, player, now, step / 1000, graphics);
    }
    return this.moveShots(player, step / 1000, graphics);
  }

  private plan(drone: Drone, a: Attack, player: Player, now: number, dt: number, g: Phaser.GameObjects.Graphics): void {
    const { view, kind, speed } = drone;
    const sniper = kind === 'sniper';
    const boss = kind === 'destroyer';
    const dx = player.x - view.x, dy = player.y - view.y;
    const distance = Math.hypot(dx, dy) || 1;
    const camera = player.scene.cameras.main.worldView;
    const visible = camera.contains(view.x, view.y);
    a.vx = a.vy = 0;

    if (a.phase === 'dash' && a.remaining <= 0) {
      a.phase = boss ? 'follow' : 'recover';
      a.until = now + RAMMER_RECOVERY;
    }
    if (a.phase === 'recover') {
      if (now < a.until) return;
      a.phase = 'follow';
    }
    if (a.phase === 'follow') {
      view.setFlipX(dx > 0);
      const range = sniper ? SNIPER_RANGE : boss ? DASH_RANGE : RAMMER_RANGE;
      const enraged = boss && drone.health <= DESTROYER_RAGE_HP;
      const aim = sniper ? SHOT_AIM : enraged ? RAGE_AIM : DASH_AIM;
      const ready = boss
        ? now + aim >= a.lastSeriesAt + (enraged ? RAGE_INTERVAL : DASH_INTERVAL)
        : now >= a.readyAt;
      if (visible && distance <= range && (a.repeat || ready)) {
        a.phase = 'aim';
        a.until = now + aim;
        a.dx = dx / distance;
        a.dy = dy / distance;
        if (boss) {
          if (!a.repeat) a.lastSeriesAt = a.until;
          a.repeat = !a.repeat && drone.health <= DESTROYER_DOUBLE_HP;
        }
      } else {
        const keepAway = Math.min(280, Math.min(camera.width, camera.height) * 0.37);
        const move = sniper && visible ? Phaser.Math.Clamp((distance - keepAway) / 45, -1, 1) : 1;
        a.vx = speed * move * dx / distance;
        a.vy = speed * move * dy / distance;
        return;
      }
    }
    if (a.phase === 'aim') {
      if (now < a.until) {
        const length = sniper ? SHOT_RANGE : DASH_RANGE;
        const x = view.x + a.dx * length, y = view.y + a.dy * length;
        const color = sniper ? 0xffdf36 : 0xff7829;
        g.lineStyle(sniper ? 10 : drone.radius * 2, color, 0.18).lineBetween(view.x, view.y, x, y);
        if (sniper) {
          g.lineStyle(2, color, 0.95).lineBetween(view.x, view.y, x, y);
          g.strokeCircle(x, y, 6);
        } else if (boss) {
          g.lineStyle(4, color, 0.95).strokeCircle(x, y, 11);
        }
        return;
      }
      if (sniper) {
        this.shots.push({ x: view.x, y: view.y, dx: a.dx, dy: a.dy, remaining: SHOT_RANGE });
        a.phase = 'follow';
        a.readyAt = now + SHOT_INTERVAL - SHOT_AIM;
        return;
      }
      a.phase = 'dash';
      // Остановиться у границы, не скользить вдоль неё за игроком.
      const toEdge = (p: number, dir: number, size: number) =>
        dir === 0 ? Infinity : ((dir > 0 ? size - drone.radius : drone.radius) - p) / dir;
      a.remaining = Math.max(0, Math.min(DASH_RANGE, toEdge(view.x, a.dx, WORLD_WIDTH), toEdge(view.y, a.dy, WORLD_HEIGHT)));
    }
    if (a.phase === 'dash' && dt > 0) {
      const travel = Math.min(a.remaining, DASH_SPEED * dt);
      a.vx = a.dx * travel / dt;
      a.vy = a.dy * travel / dt;
      a.remaining -= travel;
    }
  }

  private moveShots(player: Player, dt: number, g: Phaser.GameObjects.Graphics): boolean {
    let hit = false;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      const travel = Math.min(shot.remaining, SHOT_SPEED * dt);
      // Проверяем весь путь за кадр, чтобы быстрый снаряд не проскочил сквозь сани.
      const px = player.x - shot.x, py = player.y - shot.y;
      const along = Phaser.Math.Clamp(px * shot.dx + py * shot.dy, 0, travel);
      const contact = (px - shot.dx * along) ** 2 + (py - shot.dy * along) ** 2 <= (PLAYER_HIT_RADIUS + SHOT_RADIUS) ** 2;
      shot.x += shot.dx * travel;
      shot.y += shot.dy * travel;
      shot.remaining -= travel;
      const { x, y, dx, dy } = shot;
      if (contact || shot.remaining <= 0 || x < 0 || x > WORLD_WIDTH || y < 0 || y > WORLD_HEIGHT) {
        this.shots.splice(i, 1);
        hit ||= contact;
        continue;
      }
      // Обводка отделяет снаряд от монет, светлый центр виден на тёмном поле.
      const tailX = x - dx * 32, tailY = y - dy * 32;
      g.lineStyle(11, 0x210b24, 0.9).lineBetween(tailX, tailY, x, y);
      g.lineStyle(7, 0xff2548).lineBetween(tailX, tailY, x, y);
      g.lineStyle(3, 0xffefab).lineBetween(x - dx * 22, y - dy * 22, x, y);
      g.fillStyle(0x210b24).fillCircle(x, y, SHOT_RADIUS + 3);
      g.fillStyle(0xff2548).fillCircle(x, y, SHOT_RADIUS + 1);
      g.fillStyle(0xffffff).fillCircle(x, y, 5);
    }
    return hit;
  }
}
