import type { WorldSave } from './sim/world';

const KEY = 'age-of-ancients:village';
const BROKEN_KEY = `${KEY}:unreadable`;
/** Raise this when a change to the map or rules means old saves can no longer be played. */
const VERSION = 1;

export interface SavedGame {
  world: WorldSave;
  goals: string[];
  camera: { x: number; z: number };
  /** Chapters of the story already told. Missing in older saves. */
  story?: string[];
}

export function writeSave(game: SavedGame): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...game }));
    return true;
  } catch {
    return false; // Storage is full or switched off.
  }
}

export function readSave(): SavedGame | null {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return null;
    const data = JSON.parse(text);
    if (data?.version === VERSION && data.world && Array.isArray(data.goals) && data.camera) return data;
  } catch {
    // Handled below, like any other unreadable save.
  }
  setAsideSave();
  return null;
}

/** Keep a save we cannot read under another name, so the next autosave does not destroy it. */
export function setAsideSave() {
  try {
    const text = localStorage.getItem(KEY);
    if (text) localStorage.setItem(BROKEN_KEY, text);
    localStorage.removeItem(KEY);
  } catch {
    // Nothing more we can do without storage.
  }
}

export type Setting = 'sound' | 'tutorial' | 'effects' | 'music' | 'track' | 'story' | 'fps';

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
