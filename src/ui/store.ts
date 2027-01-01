import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Season } from '../sim/climate';
import { type BuildingKind, type BuildMenuName, type Cost, type KingWeapon, type PartnerName, type Resource, RESOURCES, START, type Stock } from '../sim/defs';
import { fingers, type Graphics, type Place, readSetting, savedGraphics, type Setting, writeSetting } from '../storage';
import { TRACK_SETTING, type TrackName, TRACKS } from '../audio/Music';
import { type Channel, savedVolume } from '../audio/Sound';
import type { Age, Difficulty, TechName } from '../sim/ages';
import type { Progress, ProgressState } from '../sim/progress';
import type { Voyage } from '../sim/fleet';
import type { Rate, Workplace } from '../sim/ledger';
import type { Lesson } from '../sim/mind';
import type { OverlayName } from '../render/Overlay';
import type { Need, Request } from '../sim/city';
import type { Building, Caravan, Notice } from '../sim/world';
import type { PersonCard, PersonNote } from '../persons';
import type { CourtNote, CourtPage, RulePage } from '../courtnotes';
import type { Office, Quarter } from '../sim/courtdefs';
import type { Gear } from '../sim/army';
import type { ContestNote } from '../Contest';
import type { GloryNote, GloryPage } from '../glorynotes';
import type { Contest } from '../sim/games';
import type { GlyphName } from './Glyph';

export type MenuPage = 'story' | 'settings' | 'controls' | 'music' | 'indus' | 'developer';

/** Pages of the city book, which lies open beside the game. */
export type BookPage = 'court' | 'rule' | 'people' | 'families' | 'report' | 'cities' | 'lessons' | 'messages' | 'glory' | 'seals';

/** What the player may know of another city, or of their own (number 0). */
export interface CityNote {
  id: number;
  name: string;
  met: boolean;
  mood: string;
  age: Age;
  people: number;
  soldiers: number;
  wealth: number;
  doing: string;
  won: number;
  lost: number;
  lessons: Lesson[];
  /** Goods it can give, and what it pays more or less for. */
  spare: Partial<Record<Resource, number>>;
  prices: Partial<Record<Resource, number>>;
  /** How strong it is, compared to the soldiers who would march. */
  odds: number;
  /** Those who hold a grudge against each other. */
  foes: string[];
}
export interface MarchNote {
  id: number;
  kind: 'cart' | 'army';
  from: number;
  to: number;
  phase: 'out' | 'there' | 'back';
  men: number;
  goods: Partial<Record<Resource, number>>;
}

export interface BuildingInfo {
  building: Building;
  workers: number;
  hasWater: boolean;
  floodZone: boolean;
  /** A field without river or canal. */
  dry: boolean;
  /** What a reservoir gains or loses. */
  waterFlow: number;
  /** Of a boat landing, with the ones being built. */
  boats: { fishing: number; ship: number };
  /** Soldiers who live in a camp. */
  men: number;
}

export interface Goal {
  text: string;
  done: boolean;
  /** How far it has come. */
  have: number;
  need: number;
  reward: Cost;
}

/** Something to be glad about, shown for a few seconds. */
export interface Feat {
  id: number;
  glyph: GlyphName;
  title: string;
  text: string;
  reward?: Cost;
}

export interface KingNote {
  on: boolean;
  /** The mouse turns the view and strikes. Otherwise it clicks, as always. */
  gripped: boolean;
  hp: number;
  most: number;
  weapon: KingWeapon;
  mounted: boolean;
  /** Seconds until he is on his feet again. */
  hurt: number;
  rally: boolean;
  followers: number;
  soldiers: number;
  foes: number;
  beasts: number;
  /** What a key does right here. */
  prompt: { key: string; text: string } | null;
}

/** On a small screen these wait behind a button: the city, the map, the rest of the main bar, the weapons, or one piece of news. */
export type Sheet = 'city' | 'map' | 'more' | 'weapons' | `news-${string}`;

/** What the HUD shows. The game pushes a snapshot a few times a second; React never reads the world. */
interface HudState {
  /** The player uses fingers rather than a mouse. It follows whatever was used last. */
  touch: boolean;
  /** One finger draws a box around people instead of moving the view. */
  boxing: boolean;
  place: Place;
  /** Which group of buildings is open. */
  category: BuildMenuName | null;
  /** A screen as small as a phone, either way up. */
  small: boolean;
  /** What lies open over the map on a small screen: one thing at a time, or nothing. */
  sheet: Sheet | null;
  /** The cards about the city are folded away. */
  folded: boolean;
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
  /** What came in and went out in the last minute. */
  rates: Record<Resource, Rate>;
  people: number;
  housing: number;
  idle: number;
  hungry: boolean;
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
  /** What the court asks of the king right now. */
  court: CourtNote;
  /** The pages of the court and of the rule, while one of them is open. */
  courtPage: CourtPage | null;
  rulePage: RulePage | null;
  /** The office that is being looked at. */
  office: Office | null;
  /** The next click on the ground is the middle of this quarter. */
  quartering: Quarter | null;
  gear: Gear[];
  /** Soldiers cost half. */
  levy: boolean;
  /** Beds in all camps. */
  camps: number;
  dry: boolean;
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
  /** What the village is doing by itself. Null while the player runs it. */
  auto: string | null;
  selected: number;
  /** The one person who is chosen, and whether the camera goes with them. */
  person: PersonCard | null;
  following: number | null;
  ill: number;
  children: number;
  /** The page of families: everyone, and the latest news. */
  folk: PersonNote[];
  news: { tick: number; text: string }[];
  /** Selected villagers; the rest are guards. */
  workers: number;
  title: string;
  doing: string;
  building: BuildingInfo | null;
  placing: BuildingKind | null;
  placingNote: string;
  /** Whether it can stand where the pointer is. */
  placingOk: boolean;
  notices: Notice[];
  /** The page of the city book that lies open. What stands on it is kept up to date only while it is. */
  book: BookPage | null;
  log: Notice[];
  places: Workplace[];
  cities: CityNote[];
  marches: MarchNote[];
  /** The city chosen in the list. */
  city: number;
  /** Soldiers who would march, and whether a cart is free. */
  force: number;
  cartFree: boolean;
  lessons: Lesson[];
  practice: Partial<Record<BuildingKind, number>>;
  /** What the war and trade of others means for the player right now. */
  enemy: { name: string; men: number } | null;
  overlay: OverlayName | null;
  wholeMap: boolean;
  /** The next click on the ground says where the soldiers walk to and fro. */
  patrolling: boolean;
  /** The king, and whether the player walks in his shoes. */
  king: KingNote;
  /** The list of other lands to ride to is open. */
  travelling: boolean;
  goals: Goal[];
  goalsDone: number;
  goalsAll: number;
  feats: Feat[];
  /** The festival games, while they are held: contests left, those the king took part in, and his best results. */
  games: { seconds: number; left: number; played: Contest[]; best: Partial<Record<Contest, number>> } | null;
  gamesOpen: boolean;
  contest: ContestNote | null;
  glory: GloryNote;
  gloryPage: GloryPage | null;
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

const phone = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px), (max-height: 520px)') : null;

export const useHud = create<HudState>(() => ({
  ...preferences(),
  touch: fingers(),
  boxing: false,
  place: 'valley',
  category: null,
  small: phone?.matches ?? false,
  sheet: null,
  folded: false,
  glut: { ...START },
  hour: 0.3,
  season: 'autumn',
  wet: 0,
  stock: { ...START },
  rates: Object.fromEntries(RESOURCES.map((r) => [r, { in: 0, out: 0 }])) as Record<Resource, Rate>,
  people: 0,
  housing: 0,
  idle: 0,
  hungry: false,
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
  court: { matter: null, duty: null, feast: null, fires: 0, palace: false },
  courtPage: null,
  rulePage: null,
  office: null,
  quartering: null,
  gear: [],
  levy: false,
  camps: 0,
  dry: false,
  menu: null,
  chapter: null,
  told: [],
  lesson: null,
  raid: { on: true, phase: 'quiet', side: '', seconds: 0, raiders: 0 },
  auto: null,
  selected: 0,
  person: null,
  following: null,
  ill: 0,
  children: 0,
  folk: [],
  news: [],
  workers: 0,
  title: '',
  doing: '',
  building: null,
  placing: null,
  placingNote: '',
  placingOk: true,
  notices: [],
  book: null,
  log: [],
  places: [],
  cities: [],
  marches: [],
  city: 0,
  force: 0,
  cartFree: false,
  lessons: [],
  practice: {},
  enemy: null,
  overlay: null,
  wholeMap: false,
  patrolling: false,
  king: { on: false, gripped: false, hp: 1, most: 1, weapon: 'sword', mounted: false, hurt: 0, rally: false, followers: 0, soldiers: 0, foes: 0, beasts: 0, prompt: null },
  travelling: false,
  goals: [],
  goalsDone: 0,
  goalsAll: 0,
  feats: [],
  games: null,
  gamesOpen: false,
  contest: null,
  glory: { title: null, waits: null, news: null, hidden: false, words: null },
  gloryPage: null,
  fleet: { voyages: [], trust: {} as Record<PartnerName, number>, problems: {} as Record<PartnerName, string | null> },
  partnersOpen: false,
  partner: 'river',
  caravan: null,
  saving: 'on',
}));

// Turning the phone or changing the window chooses the other interface at once.
phone?.addEventListener('change', (e) => useHud.setState({ small: e.matches, sheet: null }));

/** Opens one of the sheets of a small screen in place of any other, or closes it. */
export const toggleSheet = (sheet: Sheet) => useHud.setState((s) => ({ sheet: s.sheet === sheet ? null : sheet }));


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
