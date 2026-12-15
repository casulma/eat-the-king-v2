import { getEnemyDef } from './config';
import type { Rng } from './rng';
import type { GameConfig, Graft } from './types';

/**
 * Loot of one corpse. Guaranteed drops are all given; otherwise there is a chance, never a
 * certainty, of a single element, which may be golden.
 */
export function rollLoot(rng: Rng, cfg: GameConfig, enemyType: string, golden: boolean): Graft[] {
  const def = getEnemyDef(cfg, enemyType);
  const d = cfg.tuning.drops;
  if (def.guaranteed?.length) return def.guaranteed.map((element) => ({ element, golden: false, stable: true }));
  if (!def.dropTable) return [];
  if (!rng.chance(golden ? d.goldenEnemyChance : (def.dropChance ?? d.baseChance))) return [];
  const element = rng.weighted(def.dropTable);
  const isGolden = rng.chance(golden ? d.goldenGraftChanceFromGolden : d.goldenGraftChance);
  return [{ element, golden: isGolden }];
}
