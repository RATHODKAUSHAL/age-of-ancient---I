import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Season } from '../sim/climate';
import { type BuildingKind, type BuildMenuName, type PartnerName, type Resource, START, type Stock } from '../sim/defs';
import { type Graphics, type Place, readSetting, savedGraphics, type Setting, writeSetting } from '../storage';
import { TRACK_SETTING, type TrackName, TRACKS } from '../audio/Music';
import { type Channel, savedVolume } from '../audio/Sound';
import type { Age, Difficulty, TechName } from '../sim/ages';
import type { Progress, ProgressState } from '../sim/progress';
import type { Voyage } from '../sim/fleet';
import type { Need, Request } from '../sim/city';
import type { Building, Caravan, Notice } from '../sim/world';

export type MenuPage = 'story' | 'settings' | 'controls' | 'music' | 'indus' | 'developer';

export interface BuildingInfo {
  building: Building;
  workers: number;
  hasWater: boolean;
  floodZone: boolean;
  /** A field without river or canal. */
  dry: boolean;
  /** Of a boat landing, with the ones being built. */
  boats: { fishing: number; ship: number };
}

export interface Goal {
  text: string;
  done: boolean;
}

/** What the HUD shows. The game pushes a snapshot a few times a second; React never reads the world. */
interface HudState {
  place: Place;
  /** Which group of buildings is open. */
  category: BuildMenuName | null;
  /** How far prices at the market have dropped. */
  glut: Stock;
  /** Time of day, from 0 (midnight) to 1. */
  hour: number;
  season: Season;
  wet: number;
  dayAndNight: boolean;
  weather: boolean;
  graphics: Graphics;
  stock: Stock;
  people: number;
  housing: number;
  idle: number;
  hungry: boolean;
  needsOpen: boolean;
  /** From 0 to 100, and what it is made of. */
  happiness: number;
  needs: Need[];
  requests: (Omit<Request, 'until'> & { seconds: number })[];
  copperTools: boolean;
  age: Age;
  difficulty: Difficulty;
  /** What the next age asks for, and whether the village is ready for it. */
  goal: Progress['goal'];
  ripe: boolean;
  traded: number;
  answered: number;
  most: number;
  known: TechName[];
  study: ProgressState['study'];
  won: number | null;
  agesOpen: boolean;
  /** A page about something that happens once: a new age, victory, or the end. */
  moment: 'age' | 'won' | 'lost' | null;
  seconds: number;
  fps: number;
  speed: number;
  guards: number;
  muted: boolean;
  volumes: Record<Channel, number>;
  track: TrackName;
  showFps: boolean;
  /** Which page of the menu is open. */
  menu: MenuPage | null;
  /** The chapter being told, and all told so far. */
  chapter: string | null;
  told: string[];
  storyOn: boolean;
  /** Which lesson of the tutorial is showing. */
  lesson: number | null;
  raid: { on: boolean; phase: 'quiet' | 'warning' | 'here'; side: string; seconds: number; raiders: number };
  selected: number;
  /** Selected villagers; the rest are guards. */
  workers: number;
  title: string;
  doing: string;
  building: BuildingInfo | null;
  placing: BuildingKind | null;
  placingNote: string;
  notices: Notice[];
  goals: Goal[];
  /** Own trade: what is under way, trips made with each partner, and why nothing can be sent there now. */
  fleet: {
    voyages: { id: number; partner: PartnerName; phase: Voyage['phase']; get: Resource; seconds: number }[];
    trust: Record<PartnerName, number>;
    problems: Record<PartnerName, string | null>;
  };
  partnersOpen: boolean;
  /** The id of the route chosen in the window of partners. */
  partner: string;
  caravan: Pick<Caravan, 'name' | 'phase' | 'offers'> & { secondsLeft: number } | null;
  saving: 'on' | 'failed' | 'off';
}

/** What the player chose earlier in this browser. */
export const preferences = () => ({
  muted: readSetting('sound') === 'off',
  volumes: { effects: savedVolume('effects'), music: savedVolume('music') },
  track: (Object.keys(TRACKS) as TrackName[]).find((t) => t === readSetting(TRACK_SETTING)) ?? 'morning',
  storyOn: readSetting('story') !== 'off',
  showFps: readSetting('fps') === 'on',
  dayAndNight: readSetting('day') !== 'off',
  weather: readSetting('weather') !== 'off',
  graphics: savedGraphics(),
});

export const useHud = create<HudState>(() => ({
  ...preferences(),
  place: 'valley',
  category: null,
  glut: { ...START },
  hour: 0.3,
  season: 'autumn',
  wet: 0,
  stock: { ...START },
  people: 0,
  housing: 0,
  idle: 0,
  hungry: false,
  needsOpen: false,
  happiness: 60,
  needs: [],
  requests: [],
  copperTools: false,
  age: 1,
  difficulty: 'normal',
  goal: { people: 1, happiness: 1, traded: 1 },
  ripe: false,
  traded: 0,
  answered: 0,
  most: 0,
  known: [],
  study: null,
  won: null,
  agesOpen: false,
  moment: null,
  seconds: 0,
  fps: 0,
  speed: 1,
  guards: 0,
  menu: null,
  chapter: null,
  told: [],
  lesson: null,
  raid: { on: true, phase: 'quiet', side: '', seconds: 0, raiders: 0 },
  selected: 0,
  workers: 0,
  title: '',
  doing: '',
  building: null,
  placing: null,
  placingNote: '',
  notices: [],
  goals: [],
  fleet: { voyages: [], trust: {} as Record<PartnerName, number>, problems: {} as Record<PartnerName, string | null> },
  partnersOpen: false,
  partner: 'river',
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

/** Everything the settings page can change. A running game does more with it than remember it. */
export interface Choices {
  toggleSound(): void;
  setVolume(channel: Channel, value: number): void;
  setTrack(track: TrackName): void;
  setStory(on: boolean): void;
  setShowFps(on: boolean): void;
  setDayAndNight(on: boolean): void;
  setWeather(on: boolean): void;
  setGraphics(graphics: Graphics): void;
}

const remember = (name: Setting, on: boolean) => writeSetting(name, on ? 'on' : 'off');

/** Used while no game is running: the choices count from the next game on. */
export const LATER: Choices = {
  toggleSound() {
    const muted = !useHud.getState().muted;
    remember('sound', !muted);
    useHud.setState({ muted });
  },
  setVolume(channel, value) {
    writeSetting(channel, String(value));
    useHud.setState((s) => ({ volumes: { ...s.volumes, [channel]: value } }));
  },
  setTrack(track) {
    writeSetting(TRACK_SETTING, track);
    useHud.setState({ track });
  },
  setStory(storyOn) {
    remember('story', storyOn);
    useHud.setState({ storyOn });
  },
  setShowFps(showFps) {
    remember('fps', showFps);
    useHud.setState({ showFps });
  },
  setDayAndNight(dayAndNight) {
    remember('day', dayAndNight);
    useHud.setState({ dayAndNight });
  },
  setWeather(weather) {
    remember('weather', weather);
    useHud.setState({ weather });
  },
  setGraphics(graphics) {
    writeSetting('graphics', graphics);
    useHud.setState({ graphics });
  },
};
