import type tuningJson from '../data/tuning.json';

export type Tuning = typeof tuningJson;

export interface Vec {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SLOTS = ['skull', 'jaw', 'arms', 'torso', 'legs', 'back'] as const;
export type Slot = (typeof SLOTS)[number];
export type ElementId = string;
export type DamageType = 'physical' | 'psychic';
export type Button = 'attack' | 'special';

export interface Graft {
  element: ElementId;
  golden: boolean;
  /** How the graft took, rolled in the vat. Absent while the element is in the bag. */
  outcome?: string;
  /** Unwanted tissue grown by a degenerate graft. */
  mutation?: string;
  /** A stable element always takes normally (the first creature's organs). */
  stable?: boolean;
}
export type Body = Record<Slot, Graft | null>;

/** Hitbox relative to the owner's center, written for an owner facing right. */
export interface HitboxDef {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ProjectileDef {
  speed: number;
  lifeFrames: number;
  w: number;
  h: number;
  pierce: boolean;
  /** Lobbed: falls with this gravity, aimed to land on the target after `arcSeconds`. */
  gravity?: number;
  arcSeconds?: number;
  /** Burning puddle left where it lands. */
  puddle?: PuddleDef;
}
export interface PuddleDef {
  w: number;
  lifeFrames: number;
  /** Frames of burn given to whoever stands in it. */
  burn: number;
}
/** Frame data of an attack, at 60 frames per second. */
export interface AttackDef {
  name: string;
  startup: number;
  active: number;
  recovery: number;
  /** From this frame on, a buffered dodge, jump or attack cancels the recovery. */
  cancelFrom?: number;
  hitbox?: HitboxDef;
  projectile?: ProjectileDef;
  damage: number;
  knockback: Vec;
  hitstop: number;
  hitstun?: number;
  /** Velocity given to the attacker when the active frames start. */
  impulse?: Vec;
  /** Velocity given to the attacker when the attack connects. */
  recoil?: Vec;
  /** 0..1 share of horizontal control kept during the attack. */
  moveControl?: number;
  healOnHit?: number;
  /** Frames of burn set on whatever this hits. */
  burn?: number;
  /** Attacks chained when the same button is pressed again in time: the last is a finisher. */
  combo?: string[];
  /** Held attack: stays active while the button is held, hits every tick, then cools down. */
  channel?: { maxFrames: number; tickFrames: number; cooldownPerFrame: number };
  type: DamageType;
}
export type AttackEntry = Partial<AttackDef> & { extends?: string };

export interface EnemyDef {
  name: string;
  ai: 'carcass' | 'melee' | 'ranged' | 'boss' | 'limb';
  hp: number;
  w: number;
  h: number;
  speed?: number;
  aggroRange?: number;
  attackRange?: number;
  keepAway?: number;
  cooldownFrames?: number;
  /** Floats this many pixels above the ground instead of walking. */
  hover?: number;
  attack?: AttackDef;
  /** Never knocked back nor stunned. */
  unstoppable?: boolean;
  /** Boss: limbs that can be severed, each with the attack it gives; and what it does without them. */
  limbs?: { type: string; dx: number; dy: number; attack: string; range: number }[];
  solo?: { attack: string; range: number }[];
  /** Solo attacks join in once fewer limbs than this remain. */
  soloBelowLimbs?: number;
  /** Share of damage the core ignores while it still has limbs. */
  armorWithLimbs?: number;
  /** Extra healing for eating its corpse. */
  eatHeal?: number;
  /** Share of damage ignored when hit from the front; hits from behind or above go through. */
  frontArmor?: number;
  /** Frames it takes to turn around once the player is behind it. */
  turnFrames?: number;
  /** Chance of any drop, instead of tuning.drops.baseChance. */
  dropChance?: number;
  /** Spread of speed between individuals of a pack, 0..1. */
  scatter?: number;
  /** Bursts into a burning puddle when it dies. */
  deathPuddle?: PuddleDef;
  guaranteed?: ElementId[];
  dropTable?: Record<ElementId, number>;
}

export const STATS = [
  'jumpPower',
  'airJumps',
  'moveSpeedMult',
  'armor',
  'psychicResist',
  'rearGuard',
  'thorns',
  'contactDamage',
  'knockbackResist',
  'stompDamage',
  'dodgeDamage',
  'maxHpBonus',
  'damageMult',
  'damageTakenMult',
  'eatHeal',
  'contactBurn',
  'dodgeTrail',
  'lightBonus',
] as const;
/** Stats that multiply: their neutral value is 1. */
export const MULT_STATS: readonly string[] = ['moveSpeedMult', 'damageMult', 'damageTakenMult'];
export type StatId = (typeof STATS)[number];
export const FLAGS = ['walk', 'agile', 'devour', 'seeLoot', 'glide', 'senseEnemies'] as const;
export type FlagId = (typeof FLAGS)[number];

export type VisionSource =
  | { mode: 'full' }
  | { mode: 'radius'; radius: number }
  | { mode: 'cone'; range: number; halfAngleDeg: number }
  | { mode: 'band'; height: number };

export type Effect =
  | { type: 'stat'; stat: StatId; op: 'add' | 'mul' | 'max'; value: number }
  | { type: 'flag'; flag: FlagId }
  | ({ type: 'vision' } & VisionSource)
  | { type: 'attack'; button: Button; attack: string; scale?: number };

export interface GraftCell {
  name: string;
  desc: string;
  effects: Effect[];
  golden: { desc: string; effects: Effect[] };
}
export interface OutcomeDef {
  name: string;
  desc: string;
  weight: number;
  /** Multiplies the numeric effects of the graft. */
  efficiency: number;
  mutates: boolean;
  rejected: boolean;
}
export interface MutationDef {
  name: string;
  desc: string;
  effects: Effect[];
}
export interface GraftTable {
  slots: Record<Slot, string>;
  base: Effect[];
  /** Sight radius of a full-vision graft whose efficiency is below 1, before scaling. */
  impairedSightRadius: number;
  outcomes: Record<string, OutcomeDef>;
  mutations: Record<string, MutationDef>;
  elements: Record<ElementId, { name: string; cells: Record<Slot, GraftCell> }>;
}

export const DOORS = ['entry', 'exit', 'branch'] as const;
export type DoorId = (typeof DOORS)[number];

export interface RoomDef {
  name: string;
  width: number;
  height: number;
  solids: Rect[];
  playerSpawn: Vec;
  /** Where the scripted first creature falls, in the room that has one. */
  carcass?: Vec;
  /** Element given by the first fighter killed (see tuning.drops.firstKillGivesRoomDrop). */
  firstKillDrop?: string;
  /** A new wave falls after the room is emptied (see tuning.room.respawnSeconds). */
  respawns?: boolean;
  vats: Vec[];
  /** `count` spawns a pack, spread around x. */
  enemies: { type: string; x: number; golden: boolean; count?: number }[];
  /** Passages to other rooms: x of the centre, y of the floor under it. */
  doors: Partial<Record<DoorId, Vec>>;
}

export interface Reinforcement {
  type: string;
  count: number;
}

/** A level: hand-made rooms, and the rules the seed follows to chain them. */
export interface LevelDef {
  name: string;
  plan: {
    start: string;
    combat: string[];
    combatCount: number;
    vat: string;
    bossSealed: boolean;
    golden?: string;
    /** Room of the boss, behind the gate of the first room after the start. */
    boss?: string;
    /** What falls into the player's room at each toll of the bell but the last. */
    tolls: Reinforcement[][];
    /** What keeps falling once the last toll has rung. */
    huntWave: Reinforcement[];
  };
  rooms: Record<string, RoomDef>;
}

export interface DoorLink {
  /** Index of the node behind the door, or -1 when nothing is built there yet. */
  to: number;
  /** Door of the target room the player arrives at. */
  door: DoorId;
  sealed: boolean;
}

/** One room of the current run, with what was left in it. */
export interface LevelNode {
  room: string;
  links: Partial<Record<DoorId, DoorLink>>;
  visited: boolean;
  enemies: Enemy[];
  corpses: Corpse[];
}

export interface GameConfig {
  tuning: Tuning;
  attacks: Record<string, AttackEntry>;
  enemies: Record<string, EnemyDef>;
  grafts: GraftTable;
  level: LevelDef;
}

export interface BodyProfile {
  stats: Record<StatId, number>;
  flags: Record<FlagId, boolean>;
  vision: VisionSource[];
  fullVision: boolean;
  attacks: Partial<Record<Button, { id: string; def: AttackDef; scale: number }>>;
  /** Quality of the whole body: healthy, thriving and golden grafts make the body grow. */
  stature: number;
  /** Visual scale derived from stature. */
  scale: number;
}

export interface InputFrame {
  moveX: number;
  jump: boolean;
  attack: boolean;
  special: boolean;
  dodge: boolean;
  interact: boolean;
}
export const NO_INPUT: InputFrame = {
  moveX: 0,
  jump: false,
  attack: false,
  special: false,
  dodge: false,
  interact: false,
};

export type PlayerState = 'free' | 'attack' | 'dodge' | 'hurt' | 'dead';

export interface Player extends Rect {
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  coyote: number;
  jumpCut: boolean;
  airJumpsUsed: number;
  state: PlayerState;
  stateFrame: number;
  attackId: string | null;
  attack: AttackDef | null;
  attackButton: Button | null;
  /** Frame at which the active phase ends; -1 while a held attack is still held. */
  activeEnd: number;
  combo: { button: Button | null; step: number; timer: number };
  cooldowns: Record<Button, number>;
  /** Ids already hit by the current attack or dodge. */
  hitIds: number[];
  hp: number;
  maxHp: number;
  iframes: number;
  dodgeCooldown: number;
  buffers: { jump: number; attack: number; special: number; dodge: number };
  body: Body;
  profile: BodyProfile;
  inventory: Graft[];
  ichor: number;
  /** Frames left on fire. */
  burn: number;
}

export type EnemyState = 'fall' | 'idle' | 'chase' | 'windup' | 'strike' | 'recover' | 'hurt';

export interface Enemy extends Rect {
  id: number;
  type: string;
  golden: boolean;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  maxHp: number;
  state: EnemyState;
  stateFrame: number;
  hurtFrames: number;
  cooldown: number;
  attackHit: boolean;
  homeX: number;
  patrolDir: 1 | -1;
  /** Frames before the player's passive contact damage can hit again. */
  contactCooldown: number;
  /** Frames left on fire. */
  burn: number;
  /** Frames the player has spent behind its back. */
  turn: number;
}

export interface Corpse extends Rect {
  id: number;
  type: string;
  golden: boolean;
  vy: number;
  grounded: boolean;
  loot: Graft[];
  /** 0..1 */
  progress: number;
}

export interface Projectile extends Rect {
  id: number;
  owner: 'player' | 'enemy';
  vx: number;
  vy: number;
  life: number;
  damage: number;
  knockback: Vec;
  hitstop: number;
  hitstun: number;
  type: DamageType;
  pierce: boolean;
  hitIds: number[];
  gravity: number;
  burn: number;
  puddle: PuddleDef | null;
}
/** A patch of burning ground: sets alight whoever is not on its owner's side. */
export interface Hazard extends Rect {
  id: number;
  owner: 'player' | 'enemy';
  life: number;
  burn: number;
}

export type GameEvent =
  | { type: 'hit'; x: number; y: number; damage: number; target: 'enemy' | 'player'; heavy: boolean; dot?: boolean }
  | { type: 'death'; x: number; y: number; golden: boolean }
  | { type: 'playerDeath'; x: number; y: number }
  | { type: 'impact'; x: number; y: number }
  | { type: 'land'; x: number; y: number }
  | { type: 'jump'; x: number; y: number }
  | { type: 'dodge'; x: number; y: number }
  | { type: 'attack'; x: number; y: number; by: 'enemy' | 'player' }
  | { type: 'windup'; x: number; y: number }
  | { type: 'eat'; x: number; y: number; loot: Graft[] }
  | { type: 'graft'; slot: Slot; graft: Graft; random: boolean; rejected: boolean }
  | { type: 'vatOpen' }
  | { type: 'sever'; x: number; y: number; name: string; golden: boolean }
  | { type: 'bossArrives' }
  | { type: 'bossDeath'; x: number; y: number }
  | { type: 'levelCleared' }
  | { type: 'bell'; toll: number; last: boolean }
  | { type: 'block'; x: number; y: number }
  | { type: 'ignite'; x: number; y: number; target: 'enemy' | 'player' }
  | { type: 'puddle'; x: number; y: number }
  | { type: 'room'; name: string; first: boolean }
  | { type: 'doorRefused'; reason: 'sealed' | 'combat' };

/** The boss of the level: a core enemy and the limbs still attached to it. */
export interface BossState {
  id: number;
  type: string;
  limbs: { id: number; type: string }[];
  /** Attack being performed, and how far into it. */
  action: string | null;
  frame: number;
  cooldown: number;
  hit: boolean;
  /** Active hitbox this frame, for display. */
  box: Rect | null;
  defeated: boolean;
  followTimer: number;
}

export interface World {
  cfg: GameConfig;
  /** The room the player is in, and the rooms of this run. */
  room: RoomDef;
  nodes: LevelNode[];
  node: number;
  seed: number;
  rngState: number;
  frame: number;
  hitstop: number;
  mode: 'play' | 'vat' | 'dead';
  deadFrames: number;
  player: Player;
  enemies: Enemy[];
  corpses: Corpse[];
  projectiles: Projectile[];
  hazards: Hazard[];
  events: GameEvent[];
  nextId: number;
  carcassSpawned: boolean;
  firstKillDone: boolean;
  respawnTimer: number;
  boss: BossState | null;
  /** The boss has been eaten: the level is done. */
  cleared: boolean;
  /** The King's meal: frames since the clock started, tolls rung, frames since the last hunt wave. */
  clock: { running: boolean; frame: number; tolls: number; huntTimer: number };
  prevInput: InputFrame;
}
