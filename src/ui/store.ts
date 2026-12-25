import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { type BuildingKind, START, type Stock } from '../sim/defs';
import type { Building, Caravan, Notice } from '../sim/world';

export interface BuildingInfo {
  building: Building;
  workers: number;
  hasWater: boolean;
  floodZone: boolean;
}

export interface Goal {
  text: string;
  done: boolean;
}

/** What the HUD shows. The game pushes a snapshot a few times a second; React never reads the world. */
interface HudState {
  stock: Stock;
  people: number;
  housing: number;
  idle: number;
  hungry: boolean;
  copperTools: boolean;
  seconds: number;
  fps: number;
  speed: number;
  guards: number;
  muted: boolean;
  /** Which lesson of the tutorial is showing. */
  lesson: number | null;
  raid: { on: boolean; phase: 'quiet' | 'warning' | 'here'; side: string; seconds: number; raiders: number };
  selected: number;
  /** Selected villagers; the rest are guards. */
  workers: number;
  title: string;
  doing: string;
  building: BuildingInfo | null;
  /** The resource or animal being looked at. */
  thing: { name: string; text: string } | null;
  placing: BuildingKind | null;
  placingNote: string;
  notices: Notice[];
  goals: Goal[];
  caravan: Pick<Caravan, 'name' | 'phase' | 'offers'> & { secondsLeft: number } | null;
  saving: 'on' | 'failed' | 'off';
}

export const useHud = create<HudState>(() => ({
  stock: { ...START },
  people: 0,
  housing: 0,
  idle: 0,
  hungry: false,
  copperTools: false,
  seconds: 0,
  fps: 0,
  speed: 1,
  guards: 0,
  muted: false,
  lesson: null,
  raid: { on: true, phase: 'quiet', side: '', seconds: 0, raiders: 0 },
  selected: 0,
  workers: 0,
  title: '',
  doing: '',
  building: null,
  thing: null,
  placing: null,
  placingNote: '',
  notices: [],
  goals: [],
  caravan: null,
  saving: 'on',
}));

/** Reads a few fields, and redraws only when one of them changes. */
export function useHudFields<K extends keyof HudState>(...keys: K[]): Pick<HudState, K> {
  return useHud(useShallow((s) => Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<HudState, K>));
}

/** Stores a snapshot, keeping the old object wherever nothing in it changed, so that React has less to redraw. */
export function pushHudState(next: Partial<HudState>) {
  const old = useHud.getState();
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const before = old[key as keyof HudState];
    if (before === value) continue;
    if (typeof value === 'object' && JSON.stringify(before) === JSON.stringify(value)) continue;
    changed[key] = value;
  }
  if (Object.keys(changed).length) useHud.setState(changed);
}
