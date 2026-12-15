import { describeCell } from '../sim/grafts';
import { SLOTS } from '../sim/types';
import type { Body, Graft, Slot, World } from '../sim/types';
import { applyGraft, applyRandomGraft, closeVat } from '../sim/vat';
import type { GraftResult } from '../sim/vat';
import type { MenuInput } from './input';
import { VAT_ANIM } from './render';
import type { VatAnim } from './render';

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
  stage: 'root' | 'slot' | 'confirm' | 'anim' = 'root';
  pendingSlot: Slot | null = null;
  cursor = 0;
  chosen = 0;
  message = '';
  detail = '';
  anim: VatAnim | null = null;

  open(): void {
    this.stage = 'root';
    this.cursor = 0;
    this.message = '';
    this.detail = '';
    this.anim = null;
  }

  /** Starts the grafting animation and prepares the verdict shown once the organ is sewn on. */
  private play(world: World, before: Body, result: GraftResult, random: boolean): void {
    const table = world.cfg.grafts;
    const outcome = table.outcomes[result.graft.outcome ?? 'normal'];
    const mutation = result.graft.mutation ? table.mutations[result.graft.mutation] : undefined;
    const cell = describeCell(world.cfg, { element: result.graft.element, golden: result.graft.golden }, result.slot);
    const where = table.slots[result.slot].toLowerCase();
    this.message = `${random ? 'Le hasard a choisi : ' : ''}${cell.name} (${where}) — greffe ${outcome?.name ?? 'saine'}.`;
    this.detail = [outcome?.desc ?? '', mutation ? `${mutation.name} : ${mutation.desc}` : ''].filter(Boolean).join(' ');
    this.anim = {
      before,
      after: structuredClone(world.player.body),
      slot: result.slot,
      graft: result.graft,
      rejected: result.rejected,
      t: 0,
    };
    this.stage = 'anim';
  }

  rows(world: World): MenuRow[] {
    const p = world.player;
    const v = world.cfg.tuning.vat;
    if (this.stage === 'anim') return [];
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
          detail: 'Choisir un emplacement. Le même élément agit différemment selon l\'endroit, et la greffe peut mal prendre.',
          gold: g.golden,
          disabled: false,
        })),
        { label: 'Quitter la cuve', detail: '', gold: false, disabled: false },
      ];
    }
    const graft = p.inventory[this.chosen];
    if (!graft) return [];
    if (this.stage === 'confirm' && this.pendingSlot) {
      const current = p.body[this.pendingSlot];
      const lost = current ? describeCell(world.cfg, current, this.pendingSlot).name : '';
      const fate = v.replacedGraftReturns ? 'retournera au sac' : 'sera détruite';
      return [
        { label: 'Non, garder ce que j\'ai', detail: `${lost} restera en place.`, gold: false, disabled: false },
        { label: `Oui, remplacer ${lost}`, detail: `${lost} ${fate}. Un emplacement ne porte qu'une greffe.`, gold: false, disabled: false },
      ];
    }
    return SLOTS.map((slot) => {
      const cell = describeCell(world.cfg, graft, slot);
      const current = p.body[slot];
      const fate = v.replacedGraftReturns ? 'retourne au sac' : 'sera perdu';
      const replaces = current ? ` REMPLACE ${describeCell(world.cfg, current, slot).name} (${fate}).` : '';
      return {
        label: `${world.cfg.grafts.slots[slot]} : ${cell.name}${current ? '  ⚠ occupé' : ''}`,
        detail: `${cell.desc}${replaces}`,
        gold: graft.golden,
        disabled: false,
      };
    });
  }

  title(world: World): string {
    const graft = world.player.inventory[this.chosen];
    if (this.stage === 'confirm') return 'Cet emplacement est déjà greffé';
    return this.stage === 'slot' && graft ? `Où greffer ${graftName(world, graft)} ?` : 'Cuve de greffe';
  }

  update(world: World, m: MenuInput): void {
    if (this.stage === 'anim' && this.anim) {
      this.anim.t++;
      const skip = m.confirm || m.back;
      if (skip && this.anim.t < VAT_ANIM.reveal) this.anim.t = VAT_ANIM.reveal;
      else if (skip || this.anim.t >= VAT_ANIM.end) {
        this.anim = null;
        this.stage = 'root';
        this.cursor = 0;
      }
      return;
    }
    const rows = this.rows(world);
    if (m.up) this.cursor = (this.cursor + rows.length - 1) % rows.length;
    if (m.down) this.cursor = (this.cursor + 1) % rows.length;
    if (m.back) {
      if (this.stage === 'confirm') {
        this.stage = 'slot';
        this.cursor = 0;
      } else if (this.stage === 'slot') {
        this.stage = 'root';
        this.cursor = this.chosen + 1;
      } else closeVat(world);
      return;
    }
    if (!m.confirm || rows[this.cursor]?.disabled) return;

    if (this.stage === 'confirm' && this.cursor === 0) {
      this.stage = 'slot';
      return;
    }
    if (this.stage === 'slot' && SLOTS[this.cursor] && world.player.body[SLOTS[this.cursor]!]) {
      // Never destroy a graft without the player saying so.
      this.pendingSlot = SLOTS[this.cursor]!;
      this.message = '';
      this.stage = 'confirm';
      this.cursor = 0;
      return;
    }
    if (this.stage === 'slot' || this.stage === 'confirm') {
      const slot = this.stage === 'confirm' ? this.pendingSlot : SLOTS[this.cursor];
      const graft = world.player.inventory[this.chosen];
      if (slot && graft) {
        const before = structuredClone(world.player.body);
        const result = applyGraft(world, this.chosen, slot);
        if (result) this.play(world, before, result, false);
      }
      return;
    }
    if (this.cursor === 0) {
      const before = structuredClone(world.player.body);
      const result = applyRandomGraft(world);
      if (result) this.play(world, before, result, true);
    } else if (this.cursor === rows.length - 1) {
      closeVat(world);
    } else {
      this.chosen = this.cursor - 1;
      this.message = '';
      this.stage = 'slot';
      this.cursor = 0;
    }
  }
}
