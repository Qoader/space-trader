/**
 * Upgrades a save from the version it names to the next, adding what that version introduced
 * with its starting value, so new state need not wipe a captain's progress. Only shape changes
 * that have a sensible default belong here; anything else stays a plain bump.
 */
const MIGRATIONS: Record<number, (save: Record<string, unknown>) => void> = {
  16: (save) => {
    save.reputation = {};
  },
  17: (save) => {
    const ship = save.ship as { parts?: Record<string, number> } | undefined;
    if (ship?.parts) ship.parts.weapons = 0;
    save.battle = null;
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.victories = 0;
  },
  18: (save) => {
    save.crew = [];
    save.recruits = {};
  },
  19: (save) => {
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.warps = 0;
  },
  20: (save) => {
    save.outposts = [];
  },
  21: (save) => {
    save.bounties = [];
    save.bountyOffers = {};
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) career.stats.bounties = 0;
  },
  22: (save) => {
    // Experience, ranks, the trade streak, market booms and nav-data caches were removed.
    const career = save.career as Record<string, unknown> | undefined;
    if (career) delete career.xp;
    delete save.streak;
    delete save.booms;
    if (Array.isArray(save.caches))
      save.caches = save.caches.filter((c) => (c as { kind?: unknown }).kind !== 'data');
  },
  23: (save) => {
    // Stakes name the faction that sold them; outposts know whether their fields are untapped.
    if (Array.isArray(save.holdings))
      for (const h of save.holdings as Record<string, unknown>[]) h.factionId ??= '';
    if (Array.isArray(save.outposts))
      for (const o of save.outposts as Record<string, unknown>[]) o.untapped ??= false;
  },
  24: (save) => {
    // Every faction already met counts as contacted: first contact pays only for new ones.
    save.contacts = Object.keys((save.reputation as Record<string, number> | undefined) ?? {});
  },
  25: (save) => {
    // Parts became modules: each slot's grade becomes the module of that grade, the hull frame
    // decides the slots, and shipyards sell modules without limit.
    const ship = save.ship as Record<string, unknown> | undefined;
    const parts = ship?.parts as Record<string, number> | undefined;
    if (ship && parts) {
      const fitted: Record<string, { type: string; grade: number }> = {
        engine: { type: 'drive', grade: parts.engine ?? 0 },
        armour: { type: 'plating', grade: parts.hull ?? 0 },
        cargo: { type: 'hold', grade: parts.cargo ?? 0 },
        containment: { type: 'tank', grade: parts.containment ?? 0 },
        sensors: { type: 'scanner', grade: parts.sensors ?? 0 },
        weapon1: { type: 'laser', grade: parts.weapons ?? 0 }
      };
      ship.fitted = fitted;
      ship.stored = [];
      delete ship.parts;
    }
    delete save.soldParts;
    // A battle saved under the old rules is called off.
    save.battle = null;
  },
  26: (save) => {
    // Anomalies were removed: their count and achievement go.
    const career = save.career as { stats?: Record<string, unknown> } | undefined;
    if (career?.stats) delete career.stats.anomalies;
    if (Array.isArray(save.achievements))
      save.achievements = save.achievements.filter((id) => id !== 'anomaly-3');
  },
  27: (save) => {
    // Merchant traffic: none until the next arrival. Raids join the career's record.
    save.traffic = [];
    save.infamy = 0;
    save.marques = [];
    const career = save.career as { stats?: Record<string, number> } | undefined;
    if (career?.stats) {
      career.stats.raids = 0;
      career.stats.plunder = 0;
      career.stats.privateering = 0;
      career.stats.extortions = 0;
    }
  }
};

/** Upgrades `save` in place, one version at a time, as far as migrations reach. */
export function migrate(save: Record<string, unknown>) {
  while (typeof save.saveVersion === 'number' && MIGRATIONS[save.saveVersion]) {
    MIGRATIONS[save.saveVersion]!(save);
    save.saveVersion++;
  }
}
