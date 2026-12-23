import Phaser from 'phaser';
import { GameScene } from './GameScene';

export function createGame(parent: string): Phaser.Game {
  const field = document.getElementById(parent);
  if (!field) throw new Error('Game field is unavailable.');
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: field.clientWidth,
    height: field.clientHeight,
    backgroundColor: '#0f172a',
    // Длинные кадры разбивает сама сцена. Сглаживание Phaser теряет время при низком FPS.
    fps: { smoothStep: false },
    scene: [GameScene],
    scale: {
      mode: Phaser.Scale.RESIZE,
    },
  };

  return new Phaser.Game(config);
}
