export class TouchControls {
  private readonly field: HTMLElement;
  private readonly joystick: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly abortController = new AbortController();
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  readonly direction = { x: 0, y: 0 };

  constructor(onPause: () => void) {
    const field = document.getElementById('game-field');
    const joystick = document.getElementById('touch-joystick');
    const stick = document.getElementById('touch-stick');
    const pauseButton = document.getElementById('touch-pause');
    if (!field || !joystick || !stick || !pauseButton) throw new Error('Touch controls are unavailable.');
    this.field = field;
    this.joystick = joystick;
    this.stick = stick;

    const signal = this.abortController.signal;
    field.addEventListener('pointerdown', this.onPointerDown, { signal, capture: true });
    field.addEventListener('pointermove', this.onPointerMove, { signal });
    field.addEventListener('pointerup', this.onPointerEnd, { signal });
    field.addEventListener('pointercancel', this.onPointerEnd, { signal });
    field.addEventListener('lostpointercapture', this.onPointerEnd, { signal });
    pauseButton.addEventListener('click', () => {
      this.reset();
      onPause();
    }, { signal });
  }

  destroy(): void {
    this.abortController.abort();
    this.reset();
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.pointerId !== null || event.pointerType === 'mouse') return;
    if (event.target instanceof Element && event.target.closest('button, .game-overlay')) return;
    const bounds = this.field.getBoundingClientRect();
    if (event.clientX > bounds.left + bounds.width * 0.6) return;
    event.preventDefault();
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    const left = Math.max(0, Math.min(event.clientX - bounds.left - this.joystick.offsetWidth / 2,
      bounds.width - this.joystick.offsetWidth));
    const top = Math.max(0, Math.min(event.clientY - bounds.top - this.joystick.offsetHeight / 2,
      bounds.height - this.joystick.offsetHeight));
    this.joystick.style.left = `${left}px`;
    this.joystick.style.top = `${top}px`;
    this.joystick.classList.add('active');
    this.field.setPointerCapture(event.pointerId);
    this.updateDirection(event);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    event.preventDefault();
    this.updateDirection(event);
  };

  private onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.reset();
  };

  private updateDirection(event: PointerEvent): void {
    const radius = this.joystick.offsetWidth * 0.32;
    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;
    const distance = Math.hypot(dx, dy);
    const scale = distance > radius ? radius / distance : 1;
    this.direction.x = dx * scale / radius;
    this.direction.y = dy * scale / radius;
    this.stick.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  }

  private reset(): void {
    this.pointerId = null;
    this.direction.x = 0;
    this.direction.y = 0;
    this.stick.style.transform = 'translate(0, 0)';
    this.joystick.classList.remove('active');
  }
}
