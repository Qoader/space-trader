export const RESOURCE_IDS = [
  'food',
  'water',
  'ore',
  'alloys',
  'medicine',
  'electronics',
  'luxuries'
] as const;
export type ResourceId = (typeof RESOURCE_IDS)[number];

export type ResourceInfo = { id: ResourceId; name: string; basePrice: number; icon: string };

export const RESOURCES: Record<ResourceId, ResourceInfo> = {
  food: { id: 'food', name: 'Food', basePrice: 12, icon: '🌾' },
  water: { id: 'water', name: 'Water', basePrice: 8, icon: '💧' },
  ore: { id: 'ore', name: 'Ore', basePrice: 20, icon: '🪨' },
  alloys: { id: 'alloys', name: 'Alloys', basePrice: 45, icon: '🔩' },
  medicine: { id: 'medicine', name: 'Medicine', basePrice: 70, icon: '💊' },
  electronics: { id: 'electronics', name: 'Electronics', basePrice: 95, icon: '🔌' },
  luxuries: { id: 'luxuries', name: 'Luxuries', basePrice: 140, icon: '💎' }
};

export type Cargo = Partial<Record<ResourceId, number>>;

export const cargoUsed = (cargo: Cargo): number =>
  Object.values(cargo).reduce((sum, qty) => sum + (qty ?? 0), 0);
