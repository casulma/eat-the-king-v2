import type { InputFrame } from '../sim/types';

export interface MenuInput {
  up: boolean;
  down: boolean;
  confirm: boolean;
  back: boolean;
}

// Physical key positions (event.code), so that it works the same on AZERTY and QWERTY.
const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space'],
  attack: ['KeyJ'],
  special: ['KeyK'],
  dodge: ['KeyL', 'ShiftLeft', 'ShiftRight'],
  interact: ['KeyE', 'ArrowUp', 'KeyW'],
  confirm: ['Enter', 'Space', 'KeyJ', 'KeyE'],
  back: ['Escape', 'KeyL', 'KeyK', 'Backspace'],
} as const;

// Standard gamepad mapping.
const PAD = { jump: 0, dodge: 1, attack: 2, special: 3, dodgeAlt: 5, up: 12, down: 13, left: 14, right: 15 };
const STICK_DEADZONE = 0.35;

export class Input {
  private readonly down = new Set<string>();
  private prevMenu = { up: false, down: false, confirm: false, back: false };
  /** Keys pressed since the last read: a tap shorter than one step still counts. */
  private readonly latched = new Set<string>();
  /** Keys pressed since the last call to `takePressed`. */
  private readonly pressed = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.code);
        this.latched.add(e.code);
      }
      this.down.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }

  /** One-shot key presses for debug shortcuts. */
  takePressed(code: string): boolean {
    return this.pressed.delete(code);
  }

  clearPressed(): void {
    this.pressed.clear();
  }

  private key(action: keyof typeof KEYS): boolean {
    return KEYS[action].some((code) => this.down.has(code) || this.latched.has(code));
  }

  private pad(): Gamepad | null {
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (pad?.connected) return pad;
    }
    return null;
  }

  read(): { game: InputFrame; menu: MenuInput } {
    const pad = this.pad();
    const btn = (i: number): boolean => pad?.buttons[i]?.pressed ?? false;
    const axisX = pad?.axes[0] ?? 0;
    const axisY = pad?.axes[1] ?? 0;

    let moveX = (this.key('right') ? 1 : 0) - (this.key('left') ? 1 : 0);
    if (btn(PAD.right) || axisX > STICK_DEADZONE) moveX = 1;
    if (btn(PAD.left) || axisX < -STICK_DEADZONE) moveX = -1;
    const padUp = btn(PAD.up) || axisY < -0.6;
    const padDown = btn(PAD.down) || axisY > 0.6;

    const game: InputFrame = {
      moveX,
      jump: this.key('jump') || btn(PAD.jump),
      attack: this.key('attack') || btn(PAD.attack),
      special: this.key('special') || btn(PAD.special),
      dodge: this.key('dodge') || btn(PAD.dodge) || btn(PAD.dodgeAlt),
      interact: this.key('interact') || padUp,
    };

    const held = {
      up: this.key('up') || padUp,
      down: this.key('down') || padDown,
      confirm: this.key('confirm') || btn(PAD.jump) || btn(PAD.attack),
      back: this.key('back') || btn(PAD.dodge) || btn(PAD.special),
    };
    const menu: MenuInput = {
      up: held.up && !this.prevMenu.up,
      down: held.down && !this.prevMenu.down,
      confirm: held.confirm && !this.prevMenu.confirm,
      back: held.back && !this.prevMenu.back,
    };
    this.prevMenu = held;
    this.latched.clear();
    return { game, menu };
  }
}
