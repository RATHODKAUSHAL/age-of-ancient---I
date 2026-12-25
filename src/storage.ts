import { DIFFICULTIES, type Difficulty } from './sim/ages';
import { SITE_IDS, type SiteId } from './sim/sites';
import type { WorldSave } from './sim/world';

/** One of the known places, or the open valley of the first villages. */
export type Place = SiteId | 'valley';
export const PLACES: Place[] = ['valley', ...SITE_IDS];

const KEY = 'age-of-ancients:village';
const LIST_KEY = 'age-of-ancients:villages';
/** The valley keeps the key from before there were other places. */
const keyOf = (place: Place) => (place === 'valley' ? KEY : `${KEY}:${place}`);
/** Raise this when a change to the map or rules means old saves can no longer be played. */
const VERSION = 1;

export interface SavedGame {
  world: WorldSave;
  goals: string[];
  camera: { x: number; z: number };
  /** Chapters of the story already told. Missing in older saves. */
  story?: string[];
}

/** What the main menu says about a village without opening its save. */
export interface VillageNote {
  people: number;
  tick: number;
  /** When it was saved. 0 if it is not known. */
  at: number;
  /** Objectives of the place that were reached. */
  done?: string[];
}

export function writeSave(game: SavedGame, note: VillageNote): boolean {
  const place = game.world.site ?? 'valley';
  try {
    localStorage.setItem(keyOf(place), JSON.stringify({ version: VERSION, ...game }));
    localStorage.setItem(LIST_KEY, JSON.stringify({ ...notes(), [place]: note }));
    return true;
  } catch {
    return false; // Storage is full or switched off.
  }
}

function notes(): Partial<Record<Place, VillageNote>> {
  try {
    const list = JSON.parse(localStorage.getItem(LIST_KEY) ?? '{}');
    return list && typeof list === 'object' ? list : {};
  } catch {
    return {};
  }
}

/** All villages in this browser. */
export function villages(): Partial<Record<Place, VillageNote>> {
  const list = notes();
  const found: Partial<Record<Place, VillageNote>> = {};
  try {
    for (const place of PLACES) {
      if (localStorage.getItem(keyOf(place)) === null) continue;
      if (list[place]) found[place] = list[place];
      else {
        const saved = readSave(place);
        if (saved) found[place] = { people: saved.world.units?.length ?? 0, tick: saved.world.tick, at: 0 };
      }
    }
  } catch {
    // Storage is switched off: there is nothing to show.
  }
  return found;
}

export function readSave(place: Place): SavedGame | null {
  try {
    const text = localStorage.getItem(keyOf(place));
    if (!text) return null;
    const data = JSON.parse(text);
    if (data?.version === VERSION && data.world && Array.isArray(data.goals) && data.camera) return data;
  } catch {
    // Handled below, like any other unreadable save.
  }
  setAsideSave(place);
  return null;
}

/** Keep a save we cannot read under another name, so the next autosave does not destroy it. */
export function setAsideSave(place: Place) {
  try {
    const text = localStorage.getItem(keyOf(place));
    if (text) localStorage.setItem(`${keyOf(place)}:unreadable`, text);
    localStorage.removeItem(keyOf(place));
  } catch {
    // Nothing more we can do without storage.
  }
}

export type Setting = 'sound' | 'tutorial' | 'effects' | 'music' | 'track' | 'story' | 'fps' | 'place' | 'day' | 'weather' | 'graphics' | 'difficulty';

/** How much work the computer may put into the picture. */
export type Graphics = 'low' | 'medium' | 'high';
export const GRAPHICS: Graphics[] = ['low', 'medium', 'high'];
export const savedGraphics = (): Graphics => GRAPHICS.find((g) => g === readSetting('graphics')) ?? 'medium';

/** Chosen for the next new village. */
export const savedDifficulty = (): Difficulty => (Object.keys(DIFFICULTIES) as Difficulty[]).find((d) => d === readSetting('difficulty')) ?? 'normal';

export function readSetting(name: Setting): string | null {
  try {
    return localStorage.getItem(`age-of-ancients:${name}`);
  } catch {
    return null;
  }
}

export function writeSetting(name: Setting, value: string) {
  try {
    localStorage.setItem(`age-of-ancients:${name}`, value);
  } catch {
    // The setting lasts until the page closes.
  }
}
