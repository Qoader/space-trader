import type { PlanetKind } from '../domain/world/bodies';

export const PLANET_COLORS: Record<PlanetKind, number> = {
  rocky: 0xa08f7a,
  ocean: 0x3f86d9,
  desert: 0xd9a55b,
  ice: 0xcfe8f5,
  lava: 0xe2542f,
  gas: 0xc59ad6,
  singularity: 0x000000
};

/** Each gas colour, as drawn on the map. */
export const GAS_COLORS = { red: 0xff5a5a, green: 0x5cf08f, blue: 0x5ab0ff } as const;

export const COLORS = {
  space: 0x05070f,
  orbit: 0x26304d,
  belt: 0x9c8f80,
  civilization: 0x7cf2b0,
  /** Neutral marks on the galaxy map: inhabited rings. */
  mark: 0xd8dde8,
  refinery: 0xffa94d,
  /** Systems beyond sensor range on the galaxy map. */
  unscanned: 0x8a94a8,
  ship: 0xf2f5ff,
  shipEngine: 0x58c4ff,
  jumpRange: 0x58c4ff,
  selection: 0xffd166,
  /** Contract destinations, on the galaxy map and in the system view. */
  contract: 0xff7ad9,
  /** Salvage caches in the system view. */
  cache: 0x9ff7ff,
  /** Sensor echoes of anomalies on the galaxy map. */
  anomaly: 0xc99bff,
  /** Black holes: the accretion disk's hot inner and cool outer edge. */
  diskHot: 0xffc46b,
  diskCool: 0x9a5bff,
  /** The captain's outposts. */
  outpost: 0xffb347,
  /** Systems of factions that ban the captain. */
  hostile: 0xff5a6a
};
