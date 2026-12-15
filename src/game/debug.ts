import GUI from 'lil-gui';
import { defaultConfig } from '../sim/config';
import type { GameConfig } from '../sim/types';

const STORAGE_KEY = 'eat-the-king:config-overrides:v1';
type Overrides = Record<string, number | boolean>;
type Node = Record<string, unknown>;

function isNode(v: unknown): v is Node {
  return typeof v === 'object' && v !== null;
}

/** Flattens numbers and booleans to "a.b.c" paths. */
function leaves(node: unknown, prefix: string, out: Overrides): Overrides {
  if (!isNode(node)) return out;
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'number' || typeof value === 'boolean') out[path] = value;
    else leaves(value, path, out);
  }
  return out;
}

function setPath(root: unknown, path: string, value: number | boolean): void {
  const keys = path.split('.');
  let node: unknown = root;
  for (const key of keys.slice(0, -1)) node = isNode(node) ? node[key] : undefined;
  const last = keys[keys.length - 1];
  if (isNode(node) && last !== undefined && typeof node[last] === typeof value) node[last] = value;
}

/** What differs from the shipped defaults. */
export function configOverrides(cfg: GameConfig): Overrides {
  const base = leaves(defaultConfig(), '', {});
  const current = leaves(cfg, '', {});
  const diff: Overrides = {};
  for (const [path, value] of Object.entries(current)) if (base[path] !== value) diff[path] = value;
  return diff;
}

/** Default configuration plus the overrides saved by the debug panel in this browser. */
export function loadConfig(): GameConfig {
  const cfg = defaultConfig();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Overrides;
    for (const [path, value] of Object.entries(saved)) setPath(cfg, path, value);
  } catch {
    // Corrupt storage: fall back to defaults.
  }
  return cfg;
}

function saveOverrides(cfg: GameConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(configOverrides(cfg)));
  } catch {
    // Storage may be unavailable (sandboxed frame): tuning still applies for this session.
  }
}

export interface DebugActions {
  give: (element: string, golden: boolean) => void;
  heal: () => void;
  killEnemies: () => void;
  spawnWave: () => void;
  restart: () => void;
  setFullVision: (on: boolean) => void;
  onConfigChange: () => void;
}

function addFolder(gui: GUI, node: Node, onChange: () => void): void {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'number') {
      const fraction = value > 0 && value < 1;
      const ctrl = fraction ? gui.add(node, key, 0, 1, 0.01) : gui.add(node, key);
      ctrl.onChange(onChange);
    } else if (typeof value === 'boolean') {
      gui.add(node, key).onChange(onChange);
    } else if (isNode(value)) {
      const hasLeaves = Object.keys(leaves(value, '', {})).length > 0;
      if (!hasLeaves) continue;
      const folder = gui.addFolder(key);
      folder.close();
      addFolder(folder, value, onChange);
    }
  }
}

/** Live tuning panel over the whole configuration (F2). */
export function createDebugPanel(cfg: GameConfig, actions: DebugActions): GUI {
  const gui = new GUI({ title: 'Réglages (F2)', width: 330 });
  const onChange = (): void => {
    saveOverrides(cfg);
    actions.onConfigChange();
  };

  const tools = gui.addFolder('Outils');
  const state = { golden: false, fullVision: false };
  tools.add(state, 'golden').name('donner en doré');
  for (const [id, element] of Object.entries(cfg.grafts.elements)) {
    tools.add({ give: () => actions.give(id, state.golden) }, 'give').name(`+ ${element.name}`);
  }
  tools.add(state, 'fullVision').name('forcer la vision').onChange(actions.setFullVision);
  tools.add({ f: actions.heal }, 'f').name('soigner');
  tools.add({ f: actions.killEnemies }, 'f').name('tuer les ennemis');
  tools.add({ f: actions.spawnWave }, 'f').name('nouvelle vague');
  tools.add({ f: actions.restart }, 'f').name('recommencer la salle (R)');
  tools
    .add({ f: () => void navigator.clipboard?.writeText(JSON.stringify(configOverrides(cfg), null, 2)).catch(() => undefined) }, 'f')
    .name('copier mes réglages (JSON)');
  tools
    .add(
      {
        f: () => {
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            // Nothing saved to remove.
          }
          location.reload();
        },
      },
      'f',
    )
    .name('réinitialiser les réglages');

  for (const section of ['tuning', 'attacks', 'enemies', 'grafts', 'level'] as const) {
    const folder = gui.addFolder(section);
    folder.close();
    addFolder(folder, cfg[section] as unknown as Node, onChange);
  }
  gui.hide();
  return gui;
}
