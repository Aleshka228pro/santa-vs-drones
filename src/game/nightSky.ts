import Phaser from 'phaser';

export function drawNightSky(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const random = new Phaser.Math.RandomDataGenerator(['winter']);
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, '#112849');
  sky.addColorStop(0.45, '#0b1937');
  sky.addColorStop(0.78, '#15254a');
  sky.addColorStop(1, '#0c1c36');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Светлые складки у нижнего края и длинные лучи, затухающие кверху.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  for (let band = 0; band < 4; band++) {
    const base = height * (0.17 + band * 0.25);
    const glow = ctx.createLinearGradient(0, -220, 0, 50);
    glow.addColorStop(0, '#5868df00');
    glow.addColorStop(0.45, '#835cf04d');
    glow.addColorStop(0.74, '#1dcece85');
    glow.addColorStop(0.8, '#42facaaa');
    glow.addColorStop(0.87, '#1e9dc740');
    glow.addColorStop(1, '#175fa900');
    ctx.fillStyle = glow;
    for (let x = 0; x < width + height * 0.18; x++) {
      const t = x / 125 + band * 4;
      const wave = t + 0.6 * Math.sin(t * 1.6);
      const y = base + 65 * Math.sin(wave) + 16 * Math.sin(2.6 * t);
      const intensity = 0.28 + 0.11 * Math.cos(t * 1.3);
      const ray = 0.85 + 0.1 * Math.sin(x * 0.34) + random.frac() * 0.16;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = intensity * ray;
      ctx.fillRect(0, -220, 1, 270);
      ctx.restore();
    }
  }
  ctx.restore();

  for (let i = 0; i < 700; i++) {
    const x = random.between(3, width - 3), y = random.between(3, height - 3);
    ctx.fillStyle = i % 6 === 0 ? '#a5dbff' : '#8cbce87a';
    ctx.beginPath();
    ctx.arc(x, y, i % 6 === 0 ? 0.95 : 0.6, 0, 2 * Math.PI);
    ctx.fill();
    if (i % 18 === 0) {
      ctx.fillStyle = '#91cdff77';
      ctx.fillRect(x - 3, y - 0.5, 6, 1);
      ctx.fillRect(x - 0.5, y - 3, 1, 6);
    }
  }
}
