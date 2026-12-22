export interface TouchControlsCallbacks {
  isActive: () => boolean;
  onRotate: (deltaRad: number) => void;
  onZoom: (delta: number) => void;
}

const MAX_RADIUS = 52;
const DEAD_ZONE = 6;

/**
 * スマホ・iPad 向けマルチタッチ操作コントローラー。
 * ・左半分：フローティング仮想ジョイスティックで360°アナログ移動
 * ・右半分：1本指スワイプでカメラ回転、2本指ピンチで距離ズーム
 */
export class TouchControls {
  analogX = 0;
  analogZ = 0;

  private root: HTMLDivElement;
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private callbacks: TouchControlsCallbacks;

  private moveTouchId: number | null = null;
  private moveOriginX = 0;
  private moveOriginY = 0;

  private lookTouchId: number | null = null;
  private lastLookX = 0;
  private lastPinchDist = 0;

  private cleanupFns: (() => void)[] = [];

  constructor(container: HTMLElement, callbacks: TouchControlsCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'touch-overlay';
    this.base = document.createElement('div');
    this.base.className = 'joystick-base';
    this.knob = document.createElement('div');
    this.knob.className = 'joystick-knob';
    this.base.appendChild(this.knob);
    this.root.appendChild(this.base);
    container.appendChild(this.root);

    this.bind(container);
  }

  private isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('button, input, .modal-backdrop, .class-card, .choice-card, .title-overlay'));
  }

  private bind(container: HTMLElement): void {
    const onStart = (e: TouchEvent) => {
      if (!this.callbacks.isActive() || this.isInteractiveTarget(e.target)) return;

      const halfW = window.innerWidth * 0.5;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.clientX < halfW && this.moveTouchId === null) {
          this.moveTouchId = t.identifier;
          this.moveOriginX = t.clientX;
          this.moveOriginY = t.clientY;
          this.base.style.display = 'block';
          this.base.style.left = `${t.clientX}px`;
          this.base.style.top = `${t.clientY}px`;
          this.knob.style.transform = 'translate(-50%, -50%)';
        } else if (t.clientX >= halfW && this.lookTouchId === null) {
          this.lookTouchId = t.identifier;
          this.lastLookX = t.clientX;
        }
      }

      if (e.touches.length >= 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.lastPinchDist = Math.hypot(dx, dy);
      }
    };

    const onMove = (e: TouchEvent) => {
      if (!this.callbacks.isActive()) {
        this.reset();
        return;
      }

      if (this.moveTouchId !== null || this.lookTouchId !== null || e.touches.length >= 2) {
        e.preventDefault();
      }

      if (e.touches.length >= 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (this.lastPinchDist > 10) {
          this.callbacks.onZoom((this.lastPinchDist - dist) * 0.035);
        }
        this.lastPinchDist = dist;
        return;
      }

      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.moveTouchId) {
          let dx = t.clientX - this.moveOriginX;
          let dy = t.clientY - this.moveOriginY;
          const dist = Math.hypot(dx, dy);
          if (dist < DEAD_ZONE) {
            this.analogX = 0;
            this.analogZ = 0;
            this.knob.style.transform = 'translate(-50%, -50%)';
          } else {
            const clamped = Math.min(MAX_RADIUS, dist);
            const nx = dx / dist;
            const ny = dy / dist;
            const ratio = clamped / MAX_RADIUS;
            this.analogX = nx * ratio;
            this.analogZ = ny * ratio;
            this.knob.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;
          }
        } else if (t.identifier === this.lookTouchId) {
          const dx = t.clientX - this.lastLookX;
          this.lastLookX = t.clientX;
          this.callbacks.onRotate(-dx * 0.0085);
        }
      }
    };

    const onEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.moveTouchId) {
          this.moveTouchId = null;
          this.analogX = 0;
          this.analogZ = 0;
          this.base.style.display = 'none';
        } else if (t.identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
      if (e.touches.length < 2) {
        this.lastPinchDist = 0;
      }
    };

    container.addEventListener('touchstart', onStart, { passive: true });
    container.addEventListener('touchmove', onMove, { passive: false });
    container.addEventListener('touchend', onEnd, { passive: true });
    container.addEventListener('touchcancel', onEnd, { passive: true });

    this.cleanupFns.push(() => {
      container.removeEventListener('touchstart', onStart);
      container.removeEventListener('touchmove', onMove);
      container.removeEventListener('touchend', onEnd);
      container.removeEventListener('touchcancel', onEnd);
    });
  }

  reset(): void {
    this.moveTouchId = null;
    this.lookTouchId = null;
    this.lastPinchDist = 0;
    this.analogX = 0;
    this.analogZ = 0;
    this.base.style.display = 'none';
  }

  dispose(): void {
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];
    this.root.remove();
  }
}
