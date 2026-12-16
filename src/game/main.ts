import { DT } from '../sim/physics';
import { refreshProfile } from '../sim/player';
import type { World } from '../sim/types';
import { createWorld, spawnWave, stepWorld } from '../sim/world';
import { createDebugPanel, loadConfig } from './debug';
import { Fx } from './fx';
import { Input } from './input';
import { INTRO_END } from './intro';
import { VatMenu } from './menu';
import { Renderer, UI_H, UI_W, VIEW_H, VIEW_W } from './render';
import { Ui } from './ui';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('Canvas 2D is not available');

const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed'));
let seed = Number.isFinite(seedParam) && params.has('seed') ? seedParam : (Date.now() % 1_000_000) | 0;

const cfg = loadConfig();
const input = new Input(window);
const renderer = new Renderer();
const fx = new Fx();
const menu = new VatMenu();
const ui = new Ui(ctx);
let world: World = createWorld(cfg, seed);
let showDebug = params.has('debug');
let paused = false;
// The opening cutscene plays when a game starts (page load, or R); not after a death.
// It waits on a title frame for a first press, so it is never played to nobody.
const introWanted = (): boolean => cfg.tuning.intro.enabled && !params.has('nointro');
let introFrame: number | null = introWanted() ? 0 : null;
let introWaiting = introFrame !== null;

function restart(nextSeed = seed): void {
  seed = nextSeed;
  world = createWorld(cfg, seed);
  fx.reset();
  renderer.updateCamera(world, true);
}

const panel = createDebugPanel(cfg, {
  give: (element, golden) => world.player.inventory.push({ element, golden }),
  heal: () => (world.player.hp = world.player.maxHp),
  killEnemies: () => (world.enemies = []),
  spawnWave: () => spawnWave(world, true),
  restart: () => restart(),
  setFullVision: (on) => (renderer.forceFullVision = on),
  onConfigChange: () => refreshProfile(world),
});
let panelOpen = false;

const elementName = (id: string): string => cfg.grafts.elements[id]?.name ?? id;

function step(): void {
  const { game, menu: menuInput } = input.read();
  if (introFrame !== null) {
    if (introWaiting) {
      if (menuInput.confirm) introWaiting = false;
      return;
    }
    introFrame++;
    if (introFrame >= INTRO_END || (introFrame > 20 && (menuInput.confirm || menuInput.back))) introFrame = null;
    return;
  }
  const wasVat = world.mode === 'vat';
  if (wasVat) menu.update(world, menuInput);
  stepWorld(world, game);
  if (!wasVat && world.mode === 'vat') menu.open();
  if (world.events.some((e) => e.type === 'room')) {
    renderer.updateCamera(world, true);
    renderer.fade = 16;
  }
  if (renderer.fade > 0) renderer.fade--;
  fx.step(world, elementName);
  if (world.mode === 'dead' && world.deadFrames >= cfg.tuning.room.restartSeconds * 60) restart(seed + 1);
}

function handleShortcuts(): void {
  if (input.takePressed('F1')) showDebug = !showDebug;
  if (input.takePressed('F2')) {
    panelOpen = !panelOpen;
    if (panelOpen) panel.show();
    else panel.hide();
  }
  if (input.takePressed('KeyP')) paused = !paused;
  if (input.takePressed('KeyR')) {
    restart();
    if (introWanted()) introFrame = 0;
  }
  if (input.takePressed('KeyO') && paused) step();
  input.clearPressed();
}

function resize(): void {
  const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H)));
  const ratio = window.devicePixelRatio || 1;
  canvas.style.width = `${VIEW_W * scale}px`;
  canvas.style.height = `${VIEW_H * scale}px`;
  canvas.width = Math.round(VIEW_W * scale * ratio);
  canvas.height = Math.round(VIEW_H * scale * ratio);
}
window.addEventListener('resize', resize);
resize();
window.addEventListener('keydown', (e) => {
  if (e.code === 'F1' || e.code === 'F2') e.preventDefault();
});

let last = performance.now();
let accumulator = 0;
let fps = 60;
let stepsThisSecond = 0;
let stepsPerSecond = 60;
let secondTimer = 0;

function frame(now: number): void {
  const elapsed = Math.min((now - last) / 1000, 0.1);
  last = now;
  fps += (1 / Math.max(elapsed, 1e-4) - fps) * 0.05;
  secondTimer += elapsed;
  if (secondTimer >= 1) {
    stepsPerSecond = stepsThisSecond / secondTimer;
    stepsThisSecond = 0;
    secondTimer = 0;
  }

  handleShortcuts();
  // Fixed 60 Hz step: the simulation never sees a variable delta.
  if (!paused) {
    accumulator += elapsed;
    while (accumulator >= DT) {
      step();
      stepsThisSecond++;
      accumulator -= DT;
    }
  }

  const scale = canvas.width / UI_W;
  ctx!.imageSmoothingEnabled = false;
  if (introFrame !== null) {
    renderer.drawIntroFrame(introFrame, cfg.tuning.look.dither);
    ctx!.drawImage(renderer.view.canvas, 0, 0, canvas.width, canvas.height);
    ui.begin(scale);
    ui.intro(introFrame, introWaiting);
    requestAnimationFrame(frame);
    return;
  }
  renderer.updateCamera(world);
  renderer.draw(world, fx, world.mode === 'vat' ? menu.anim : null);
  ctx!.drawImage(renderer.view.canvas, 0, 0, canvas.width, canvas.height);
  ui.begin(scale);
  const grafting = world.mode === 'vat' && menu.anim !== null;
  if (!grafting) ui.hud(world, fx, renderer);
  if (world.mode === 'vat') ui.vatMenu(world, menu);
  if (renderer.fade > 0) ui.box({ x: 0, y: 0, w: UI_W, h: UI_H }, `rgba(5,4,6,${renderer.fade / 16})`, null);
  if (showDebug) ui.debug(world, renderer, fps, stepsPerSecond);
  if (paused) ui.text('PAUSE (P)   O : image suivante', UI_W / 2, 4, '#9dff9d', 6, 'center');
  requestAnimationFrame(frame);
}

renderer.updateCamera(world, true);
requestAnimationFrame(frame);

// Handle for automated checks and console tinkering.
declare global {
  interface Window {
    etk: { world: () => World; restart: (seed?: number) => void; refresh: () => void; intro: (t: number | null) => void };
  }
}
window.etk = { world: () => world, restart, refresh: () => refreshProfile(world), intro: (t) => (introFrame = t) };
