import { describeCell } from '../sim/grafts';
import { SLOTS } from '../sim/types';
import type { Graft, World } from '../sim/types';
import { applyGraft, applyRandomGraft, closeVat } from '../sim/vat';
import type { MenuInput } from './input';

export interface MenuRow {
  label: string;
  detail: string;
  gold: boolean;
  disabled: boolean;
}

export function graftName(world: World, g: Graft): string {
  const name = world.cfg.grafts.elements[g.element]?.name ?? g.element;
  return g.golden ? `${name} doré${name.endsWith('s') ? 's' : ''}` : name;
}

/** The vat menu: pick an element then a slot, or surrender to chance. */
export class VatMenu {
  stage: 'root' | 'slot' = 'root';
  cursor = 0;
  chosen = 0;
  message = '';

  open(): void {
    this.stage = 'root';
    this.cursor = 0;
    this.message = '';
  }

  rows(world: World): MenuRow[] {
    const p = world.player;
    const v = world.cfg.tuning.vat;
    if (this.stage === 'root') {
      const empty = p.inventory.length === 0;
      return [
        {
          label: 'Mutation aléatoire',
          detail: empty
            ? 'Il vous faut au moins un élément à offrir au hasard.'
            : `Un élément au hasard, greffé au hasard. Récompense : +${v.randomRewardIchor} ichor, +${v.randomRewardHeal} PV.`,
          gold: false,
          disabled: empty,
        },
        ...p.inventory.map((g) => ({
          label: `Greffer : ${graftName(world, g)}`,
          detail: 'Choisir un emplacement. Le même élément agit différemment selon l\'endroit.',
          gold: g.golden,
          disabled: false,
        })),
        { label: 'Quitter la cuve', detail: '', gold: false, disabled: false },
      ];
    }
    const graft = p.inventory[this.chosen];
    if (!graft) return [];
    return SLOTS.map((slot) => {
      const cell = describeCell(world.cfg, graft, slot);
      const current = p.body[slot];
      const fate = v.replacedGraftReturns ? 'retourne au sac' : 'sera perdu';
      const replaces = current ? ` Remplace ${describeCell(world.cfg, current, slot).name} (${fate}).` : '';
      return {
        label: `${world.cfg.grafts.slots[slot]} : ${cell.name}`,
        detail: `${cell.desc}${replaces}`,
        gold: graft.golden,
        disabled: false,
      };
    });
  }

  title(world: World): string {
    const graft = world.player.inventory[this.chosen];
    return this.stage === 'slot' && graft ? `Où greffer ${graftName(world, graft)} ?` : 'Cuve de greffe';
  }

  update(world: World, m: MenuInput): void {
    const rows = this.rows(world);
    if (m.up) this.cursor = (this.cursor + rows.length - 1) % rows.length;
    if (m.down) this.cursor = (this.cursor + 1) % rows.length;
    if (m.back) {
      if (this.stage === 'slot') {
        this.stage = 'root';
        this.cursor = this.chosen + 1;
      } else closeVat(world);
      return;
    }
    if (!m.confirm || rows[this.cursor]?.disabled) return;

    if (this.stage === 'slot') {
      const slot = SLOTS[this.cursor];
      const graft = world.player.inventory[this.chosen];
      if (slot && graft) {
        const cell = describeCell(world.cfg, graft, slot);
        applyGraft(world, this.chosen, slot);
        this.message = `Greffé : ${cell.name}.`;
      }
      this.stage = 'root';
      this.cursor = 0;
      return;
    }
    if (this.cursor === 0) {
      const result = applyRandomGraft(world);
      if (result) {
        const cell = describeCell(world.cfg, result.graft, result.slot);
        this.message = `Le hasard a choisi : ${cell.name} (${world.cfg.grafts.slots[result.slot].toLowerCase()}).`;
      }
    } else if (this.cursor === rows.length - 1) {
      closeVat(world);
    } else {
      this.chosen = this.cursor - 1;
      this.stage = 'slot';
      this.cursor = 0;
    }
  }
}
