import { type Age, DIFFICULTIES, type Difficulty } from './sim/ages';
import { BUILDINGS, FIGHTERS } from './sim/defs';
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
  /** Missing in notes from before the menu showed it. */
  age?: Age;
  /** Objectives of the place that were reached. */
  done?: string[];
}

/** The few words about a village that the menu shows. */
const noteOf = ({ world, goals }: SavedGame): VillageNote => ({ people: world.units.length, tick: world.tick, at: Date.now(), age: world.progress?.age ?? 1, done: goals });

export function writeSave(game: SavedGame): boolean {
  const place = game.world.site ?? 'valley';
  const note = noteOf(game);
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
      const note = list[place];
      if (note?.age) found[place] = note;
      else {
        const saved = readSave(place);
        if (saved) found[place] = { people: saved.world.units?.length ?? 0, tick: saved.world.tick, at: 0, ...note, age: saved.world.progress?.age ?? 1 };
      }
    }
  } catch {
    // Storage is switched off: there is nothing to show.
  }
  return found;
}

/** Removes a village for good. True if it is gone. */
export function deleteVillage(place: Place): boolean {
  try {
    localStorage.removeItem(keyOf(place));
    const { [place]: _gone, ...rest } = notes();
    localStorage.setItem(LIST_KEY, JSON.stringify(rest));
    return true;
  } catch {
    return false;
  }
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

// ---- Files -------------------------------------------------------------------

const FILE = 'age-of-ancients';
/** No village comes near this size. */
const LARGEST = 8_000_000;

/** Hands a village to the browser as a file to keep. */
export function downloadSave(game: SavedGame): void {
  const place = game.world.site ?? 'valley';
  const url = URL.createObjectURL(new Blob([JSON.stringify({ file: FILE, version: VERSION, ...game })], { type: 'application/json' }));
  const day = new Date().toISOString().slice(0, 10);
  const link = Object.assign(document.createElement('a'), { href: url, download: `age-of-ancients-${place}-year-${Math.floor(game.world.tick / 4800) + 1}-${day}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Reads a file written by `downloadSave`. Throws with a message for the player when it is anything else. `check` tries whether the village can be played. */
export async function openSaveFile(file: Blob, check: (world: WorldSave) => void): Promise<SavedGame> {
  if (file.size > LARGEST) throw new Error('This file is too large to be a village.');
  let data: Partial<SavedGame> & { file?: string; version?: number };
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a village.');
  }
  const { world, goals, camera, story } = data ?? {};
  const number = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  if (data?.file !== FILE || !world || !number(world.seed) || !number(world.tick) || !Array.isArray(world.units) || !Array.isArray(world.buildings) || !Array.isArray(goals) || !number(camera?.x) || !number(camera?.z)) throw new Error('This file is not a village.');
  if (data.version !== VERSION || (world.site !== undefined && !SITE_IDS.includes(world.site))) throw new Error('This village comes from another version of the game.');
  const whole = (list: { kind?: string; x?: unknown; z?: unknown }[], kinds: object) => list.every((o) => o && typeof o.kind === 'string' && Object.hasOwn(kinds, o.kind) && number(o.x) && number(o.z));
  if (!whole(world.buildings, BUILDINGS) || !whole(world.units, FIGHTERS)) throw new Error('This file is damaged and cannot be played.');
  try {
    check(world);
  } catch {
    throw new Error('This file is damaged and cannot be played.');
  }
  return { world, goals: goals.filter((g) => typeof g === 'string'), camera: { x: camera!.x, z: camera!.z }, ...(Array.isArray(story) && { story: story.filter((c) => typeof c === 'string') }) };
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
/** Whether this device is mainly used with fingers, such as a phone or a tablet. */
export const fingers = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const savedGraphics = (): Graphics => GRAPHICS.find((g) => g === readSetting('graphics')) ?? (fingers() ? 'low' : 'medium');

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
