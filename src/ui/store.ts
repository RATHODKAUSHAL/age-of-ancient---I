import { create } from 'zustand';
import { type BuildingKind, type BuildMenuName, START, type Stock } from '../sim/defs';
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
  /** Which half of the build menu is open; number keys follow it. */
  menu: BuildMenuName;
  raid: { on: boolean; phase: 'quiet' | 'warning' | 'here'; side: string; seconds: number; raiders: number };
  selected: number;
  /** Selected villagers; the rest are guards. */
  workers: number;
  title: string;
  doing: string;
  building: BuildingInfo | null;
  node: { name: string; amount: number; resource: string } | null;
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
  menu: 'village',
  raid: { on: true, phase: 'quiet', side: '', seconds: 0, raiders: 0 },
  selected: 0,
  workers: 0,
  title: '',
  doing: '',
  building: null,
  node: null,
  placing: null,
  placingNote: '',
  notices: [],
  goals: [],
  caravan: null,
  saving: 'on',
}));
