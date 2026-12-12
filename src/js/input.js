// Keyboard, mouse and touch input merged into one small state object.
import { clamp } from './util.js';

export class Input {
  constructor(canvas, rig) {
    this.keys = new Set();
    this.edges = new Set();
    this.rig = rig;
    this.joy = { active: false, id: -1, x0: 0, y0: 0, x: 0, y: 0 };
    this.look = { id: -1, x: 0, y: 0 };
    this.held = new Set();
    this.enabled = true;
    this.onKey = null;
    addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
      const k = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.edges.add(k);
      this.keys.add(k);
      if (this.onKey) this.onKey(k, e);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.held.clear(); });
    // mouse look
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag || e.pointerType === 'touch') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (this.enabled && this.lookEnabled !== false) rig.drag(dx, dy);
      if (this.onDrag) this.onDrag(dx, dy, e);
    });
    canvas.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') return;
      if (drag && drag.moved < 6 && this.onTap) this.onTap(e.clientX, e.clientY, e);
      drag = null;
    });
    canvas.addEventListener('wheel', e => { e.preventDefault(); rig.wheel(e.deltaY); }, { passive: false });
    // touch: left half is a floating joystick, right half looks around
    const ts = { passive: false };
    canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && !this.joy.active && this.joyEnabled !== false) {
          Object.assign(this.joy, { active: true, id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0, t0: performance.now() });
          this.onJoy && this.onJoy(this.joy);
        } else if (this.look.id < 0) {
          Object.assign(this.look, { id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: performance.now() });
        }
      }
    }, ts);
    canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          const R = 56;
          this.joy.x = clamp((t.clientX - this.joy.x0) / R, -1, 1);
          this.joy.y = clamp((t.clientY - this.joy.y0) / R, -1, 1);
          this.onJoy && this.onJoy(this.joy);
        } else if (t.identifier === this.look.id) {
          const dx = t.clientX - this.look.x, dy = t.clientY - this.look.y;
          this.look.x = t.clientX; this.look.y = t.clientY;
          if (this.enabled && this.lookEnabled !== false) rig.drag(dx * 1.4, dy * 1.2);
          if (this.onDrag) this.onDrag(dx, dy, t);
        }
      }
    }, ts);
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) { Object.assign(this.joy, { active: false, id: -1, x: 0, y: 0 }); this.onJoy && this.onJoy(this.joy); }
        if (t.identifier === this.look.id) {
          const moved = Math.abs(t.clientX - this.look.sx) + Math.abs(t.clientY - this.look.sy);
          if (moved < 10 && performance.now() - this.look.t0 < 400 && this.onTap) this.onTap(t.clientX, t.clientY, t);
          if (this.onSwipe && moved > 30) this.onSwipe(t.clientX - this.look.sx, t.clientY - this.look.sy);
          this.look.id = -1;
        }
      }
    };
    canvas.addEventListener('touchend', end, ts);
    canvas.addEventListener('touchcancel', end, ts);
  }
  press(name) { this.edges.add('btn:' + name); }
  hold(name, on) { if (on) this.held.add(name); else this.held.delete(name); }
  edge(...codes) { for (const c of codes) if (this.edges.has(c)) return true; return false; }
  down(...codes) { for (const c of codes) if (this.keys.has(c)) return true; return false; }
  state() {
    const k = this.keys;
    let steer = 0, throttle = 0;
    if (this.down('KeyA', 'ArrowLeft')) steer -= 1;
    if (this.down('KeyD', 'ArrowRight')) steer += 1;
    if (this.down('KeyW', 'ArrowUp')) throttle += 1;
    if (this.down('KeyS', 'ArrowDown')) throttle -= 1;
    if (this.joy.active) {
      const dx = this.joy.x, dy = this.joy.y;
      steer += Math.abs(dx) > 0.12 ? dx : 0;
      throttle += dy < -0.2 ? Math.min(1, -dy * 1.2) : dy > 0.35 ? -Math.min(1, dy) : 0;
    }
    const s = {
      steer: clamp(steer, -1, 1), throttle: clamp(throttle, -1, 1),
      boost: this.down('ShiftLeft', 'ShiftRight') || this.held.has('boost') || (this.joy.active && this.joy.y < -0.92),
      jump: this.edge('Space', 'btn:jump'),
      act: this.edge('KeyE', 'Enter', 'btn:act'),
      toss: this.edge('KeyE', 'KeyF', 'KeyJ', 'Enter', 'btn:act'),
      esc: this.edge('Escape', 'btn:esc'),
    };
    if (!this.enabled) { s.steer = 0; s.throttle = 0; s.jump = s.act = s.toss = false; s.boost = false; }
    return s;
  }
  endFrame() { this.edges.clear(); }
}
