import * as THREE from 'three';
import type { TrackName } from './audio/Music';
import { type Channel, type Effect, type Place, Sound } from './audio/Sound';
import { AnimalView } from './render/AnimalView';
import { CameraRig } from './render/CameraRig';
import { BuildingView, Ghost } from './render/BuildingView';
import { Glow } from './render/grade';
import { BoatView, secondsLeft } from './render/BoatView';
import { CaravanView } from './render/CaravanView';
import { MinimapView } from './render/MinimapView';
import { Overlay, type OverlayName } from './render/Overlay';
import { RivalView } from './render/RivalView';
import { Mountains } from './render/Mountains';
import { NodeView } from './render/NodeView';
import { lens } from './render/plants';
import { OxenView } from './render/OxenView';
import { Ground, Meadow } from './render/scenery';
import { Sky } from './render/Sky';
import { type ToolKind, UnitView } from './render/UnitView';
import { Contact } from './render/Contact';
import { Haze } from './render/Haze';
import { type Blaze, BlazeView } from './render/Blaze';
import { pickLamps } from './render/lamps';
import { ShotView } from './render/WarView';
import type { Age, Difficulty, TechName } from './sim/ages';
import { cardOf, everyone } from './persons';
import { ageOf, LIFE } from './sim/people';
import { OFFICES, QUARTER, type Office, type Quarter, QUARTERS } from './sim/courtdefs';
import { courtNote, courtPage, rulePage } from './courtnotes';
import type { CourtOrder } from './sim/court';
import type { Gear } from './sim/army';
import { ANIMALS, type BoatKind, BUILD_MENUS, type BuildMenuName, type BuildingKind, BUILDINGS, FIGHTERS, type FighterKind, isLine, isLow, isWall, PARTNERS, type PartnerName, RESOURCES, CROPS, type GuardKind, type NodeKind, NODES, RECIPES, type Resource, shortOf } from './sim/defs';
import { droughtAt, hourOf, seasonAt } from './sim/climate';
import { Governor } from './sim/governor';
import { Ledger, workplaces } from './sim/ledger';
import { moodOf } from './sim/rivals';
import { CORE_SIZE, Terrain } from './sim/map';
import type { SiteId } from './sim/sites';
import { catchOf } from './sim/wildlife';
import { type Graphics, downloadSave, type SavedGame, writeSave, writeSetting } from './storage';
import { loadTextures } from './render/photoTextures';
import { distanceTo, EVENING, isField, isWorkshop, TICKS_PER_SECOND, type SellRule, type Unit, type WorkTarget, World } from './sim/world';
import { CHAPTERS } from './story/chapters';
import { SITES } from './story/sites';
import { iconUrl } from './ui/icons';
import { Contest } from './Contest';
import { type Contest as Contests, CONTEST_LIST } from './sim/games';
import { gloryNote, gloryPage } from './glorynotes';
import type { GloryOrder } from './sim/glory';
import { Ruins } from './render/Ruins';
import { KingPlay } from './KingPlay';
import { TouchPlay } from './TouchPlay';
import { KING_ID, type KingState } from './sim/king';
import { Tutorial } from './tutorial';
import { type BookPage, type CityNote, type Feat, type MenuPage, preferences, pushHudState, useHud } from './ui/store';

const TICK = 1 / TICKS_PER_SECOND;
const DRAG_THRESHOLD = 5;
/** How far beside a person, tree or animal a finger may come down, in pixels. */
const FINGER = 24;
const DOUBLE_TAP = 350;
const MARKER_SECONDS = 0.6;
const MAX_UNITS = 600;
const AUTOSAVE_SECONDS = 15;
/** Quiet time between two chapters of the story. */
const CHAPTER_GAP = 15;
const NOBODY = new Set<number>();
/** Stand in for the men who drive the carts. They are only drawn. */
const DRIVER = 999_999;
export const SPEEDS = [0, 1, 2, 4];

const OVERLAY_ORDER: (OverlayName | null)[] = [null, 'water', 'happiness', 'streets', 'flood'];
const BOOK_KEYS: Record<string, BookPage> = { KeyO: 'court', KeyY: 'rule', KeyJ: 'people', KeyI: 'report', KeyN: 'cities', KeyK: 'lessons', KeyL: 'messages' };

type Target = { type: WorkTarget; id: number };
const GATHERING: Record<NodeKind, string> = {
  tree: 'Cutting wood', bush: 'Picking jujube', stone: 'Breaking stone', clay: 'Digging clay', copper: 'Mining copper', gold: 'Mining gold',
};
const STROKES: Record<ToolKind, Effect> = {
  axe: 'chop', pick: 'pick', shovel: 'dig', hoe: 'dig', hammer: 'hammer', basket: 'rustle',
  spear: 'throw', sword: 'clash', bow: 'throw', sling: 'throw', knife: 'clash', club: 'clash', sickle: 'rustle',
  brick: 'dig', stick: 'rustle', saw: 'rustle', drillbow: 'rustle', mallet: 'pick', chisel: 'pick', tongs: 'hammer', peg: 'hammer', stalks: 'rustle', jar: 'splash', lamp: 'rustle', drum: 'drum',
};
/** What flies off where a tool lands, and how high above the ground. */
const STRUCK: Partial<Record<ToolKind, [what: Parameters<Haze['strike']>[2], high: number]>> = {
  axe: ['tree', 0.42], pick: ['stone', 0.2], shovel: ['clay', 0.05], hoe: ['soil', 0.03], hammer: ['soil', 0.3], brick: ['brick', 0.1], mallet: ['stone', 0.3], chisel: ['stone', 0.3],
};
interface Pixel {
  x: number;
  y: number;
}

export interface GameOptions {
  seed: number;
  villagers: number;
  /** Continue this game instead of starting a new one. */
  saved: SavedGame | null;
  autosave: boolean;
  /** Which known place this village stands at. Missing for the open valley. */
  site?: SiteId;
  /** For a new village. */
  difficulty?: Difficulty;
  /** The king comes riding from another land, and the player goes on as him. */
  arrives?: Pick<KingState, 'weapon' | 'hp' | 'foes' | 'beasts'>;
}

/** `sharpness` is the most screen dots drawn per dot of the page, `rest` how many frames one picture of the shadows lasts. */
const QUALITY: Record<Graphics, { sharpness: number; shadow: number; rest: number }> = {
  low: { sharpness: 0.75, shadow: 1024, rest: 3 },
  medium: { sharpness: 1.5, shadow: 2048, rest: 2 },
  high: { sharpness: 2, shadow: 3072, rest: 2 },
};

/** Joins the simulation, the renderer and the player's input. */
export class Game {
  readonly world: World;
  readonly selected = new Set<number>();
  readonly rig: CameraRig;
  readonly sound = new Sound();
  /** Small pictures of the buildings, for the menu. */
  readonly thumbnails: Record<BuildingKind, string>;
  readonly minimap: MinimapView;
  private told: Set<string>;
  private chapterWait = 0;
  /** The symbol and amount shown above whatever is chosen. */
  private tag = document.createElement('div');
  /** The buttons above a chosen main building or army house. The page fills it; the game moves it. */
  trainBar: HTMLElement | null = null;
  readonly king: KingPlay;
  private touch: TouchPlay;
  /** The person tapped last, and when. */
  private tapped = { id: -1, at: 0 };
  /** From the finger to the building it moves about. */
  private grasp: Pixel = { x: 0, y: 0 };
  private tutorial: Tutorial;
  /** Camera travel since the lessons began. */
  private looked = 0;
  private lastView = new THREE.Vector3();
  private heard = { notice: 0, asked: 0, raid: 'quiet', trading: false, angry: new Set<number>() };
  private water = 0;
  private animals: AnimalView;
  private meadow: Meadow;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private sky: Sky;
  private oxen: OxenView;
  private ground: Ground;
  private view: UnitView;
  private raiderView: UnitView;
  private contact: Contact;
  private haze: Haze;
  private blazes: BlazeView;
  private shotView: ShotView;
  /** Where a line of wall begins, while the button is held. */
  private lineStart: { x: number; z: number } | null = null;
  private nodes: NodeView;
  private buildings: BuildingView;
  private rivals: RivalView;
  private overlay: Overlay;
  private ledger: Ledger;
  private cityName = document.createElement('div');
  private ghost: Ghost;
  private outline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  /** The building or resource being inspected, when no villagers are selected. */
  private inspected: Target | null = null;
  /** The child whose card is open. */
  private child: number | null = null;
  /** Whom the camera goes with, and where it was led last. */
  private following: { id: number; x: number; z: number } | null = null;
  private placing: BuildingKind | null = null;
  private pointer: Pixel | null = null;
  private speed = 1;
  private shadowFrame = 0;
  private shadowRest = 2;
  private lastIdle = 0;
  private contest: Contest | null = null;
  /** What was celebrated already. */
  private cheered = { goal: -1, great: -1, feat: 0, count: 0 };
  private ruins: Ruins;
  /** Seconds for which the people still cheer. */
  private joy = 0;
  /** Seconds of slow motion that are left. */
  private slow = 0;
  private drumming = 0;
  private caravan: CaravanView;
  /** The village's own carts on their way to trade partners. */
  private carts: CaravanView[];
  private boats: BoatView;
  private saveTimer = 0;
  private savedTick = -1;
  private rings = Array.from({ length: QUARTER.most + 1 }, () => {
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(72 * 3), 3)), new THREE.LineBasicMaterial({ color: '#ffd070', depthTest: false, transparent: true }));
    ring.frustumCulled = false;
    ring.visible = false;
    return ring;
  });
  private dutyRing = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc93c', transparent: true, opacity: 0.8, depthWrite: false }));
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private markerAge = MARKER_SECONDS;
  private box = document.createElement('div');
  private drag: (Pixel & { active: boolean }) | null = null;
  private listeners = new AbortController();
  private resizer: ResizeObserver;
  private last = performance.now();
  /** What the player was already told about. */
  private seenAge: Age;
  private seenWon: number | null;
  private accumulator = 0;
  /** Runs the village while auto mode is on. */
  private governor: Governor | null = null;
  private hudTimer = 0;
  /** Spilling light, on all but the lowest graphics level. */
  private glow: Glow | null = null;
  private frames = 0;
  private frameTime = 0;

  constructor(
    private host: HTMLElement,
    private options: GameOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.world = options.saved ? World.load(options.saved.world) : new World(options.seed, options.villagers, undefined, options.site, options.difficulty);
    this.seenAge = this.world.progress.state.age;
    this.seenWon = this.world.progress.state.won;
    this.world.goals.start(this.world.site && SITES[this.world.site].objectives.map((o) => ({ ...o, reward: { gold: 15, food: 40 } })), options.saved?.goals);
    this.cheered.goal = this.world.goals.state.last?.tick ?? -1;
    this.cheered.feat = this.world.glory.state.feats;
    const today = new Date();
    this.world.issue({ type: 'glory', act: 'day', day: Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000) });
    this.rig = new CameraRig(this.world.map.size);
    this.minimap = new MinimapView(this.world, this.rig);
    // An older village keeps growing without being told what it already did.
    this.told = new Set(options.saved ? (options.saved.story ?? CHAPTERS.filter((c) => c.when(this.world)).map((c) => c.id)) : []);

    this.scene.background = new THREE.Color('#4a4029');
    this.sky = new Sky(this.world.seed);
    this.sky.onThunder = () => this.sound.play('thunder');
    this.scene.fog = this.sky.fog;

    this.ledger = new Ledger(this.world);
    this.overlay = new Overlay(this.world);
    this.minimap.overlay = this.overlay;
    this.ground = new Ground(this.world.map, this.world.fog);
    this.ground.veil.marks = this.overlay.uniforms;
    this.view = new UnitView(MAX_UNITS, this.ground, true);
    this.contact = new Contact(this.ground);
    this.haze = new Haze(this.ground);
    this.blazes = new BlazeView(this.ground);
    this.raiderView = new UnitView(170, this.ground, false);
    this.shotView = new ShotView(this.ground);
    this.nodes = new NodeView(this.world, this.ground);
    this.buildings = new BuildingView(this.world, this.ground);
    this.rivals = new RivalView(this.world, this.ground, this.buildings);
    this.buildings.passing = (x, z) => this.world.units.some((u) => Math.abs(u.x - x) < 1.6 && Math.abs(u.z - z) < 1.6);
    this.raiderView.stageOf = (id) => this.rivals.stageOf(id);
    this.thumbnails = this.buildings.thumbnails(this.renderer, 160);
    this.animals = new AnimalView(this.ground);
    this.meadow = new Meadow(this.world.map, this.ground, this.world.fog);
    const stroke = (view: UnitView): UnitView['onStroke'] => (u, tool, deed) => {
      this.sound.play(deed === 'clap' ? 'clap' : tool ? STROKES[tool] : 'dig', this.placeOf(u.x, u.z));
      const struck = tool && STRUCK[tool];
      const at = struck && view.position(u.id);
      if (at) this.haze.strike(at.x + Math.sin(at.facing) * 0.46, at.z + Math.cos(at.facing) * 0.46, ...struck);
    };
    this.view.onStroke = stroke(this.view);
    this.raiderView.onStroke = stroke(this.raiderView);
    this.view.atWell = (x, z) => {
      for (const b of this.world.buildings.values()) if (b.kind === 'well' && b.progress >= 1 && Math.abs(b.x + b.w / 2 - x) < b.w / 2 + 1 && Math.abs(b.z + b.d / 2 - z) < b.d / 2 + 1) return { x: b.x + b.w / 2, z: b.z + b.d / 2 };
      return undefined;
    };
    this.view.atFire = (x, z) => {
      const f = this.hearth;
      return f && Math.hypot(x - f.x, z - f.z) < 4.5 ? f : undefined;
    };
    this.view.placeOf = (id) => this.world.buildings.get(id)?.kind;
    this.view.stageOf = (id) => this.world.buildings.get(id)?.crop?.stage;
    this.oxen = new OxenView(this.ground);
    this.nodes.onFall = (n) => {
      this.sound.play('fall', this.placeOf(n.x, n.z));
      this.haze.crash(n.x + 0.5, n.z + 0.5);
    };
    this.tutorial = new Tutorial(options.autosave && !options.saved);
    this.heard.notice = this.world.notices.at(-1)?.id ?? 0;
    this.heard.asked = this.world.city.state.asked;
    this.ghost = new Ghost(this.ground);
    this.caravan = new CaravanView(this.ground);
    this.carts = Array.from({ length: 4 }, () => new CaravanView(this.ground));
    this.boats = new BoatView(this.ground);
    this.outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
      new THREE.LineBasicMaterial({ color: '#fff3b0', depthTest: false, transparent: true }),
    );
    this.outline.visible = false;
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.5, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthTest: false }),
    );
    this.marker.visible = false;
    this.ruins = new Ruins(this.world, this.ground, this.buildings.materials);
    this.scene.add(
      this.ruins.group,
      this.sky.group,
      this.oxen.group,
      this.ground.group,
      new Mountains(this.world.map, this.ground).group,
      this.meadow.group,
      this.nodes.group,
      this.animals.group,
      this.buildings.group,
      this.rivals.group,
      this.view.group,
      this.caravan.group,
      ...this.carts.map((c) => c.group),
      this.boats.group,
      this.raiderView.group,
      this.contact.mesh,
      this.haze.mesh,
      this.blazes.group,
      this.shotView.mesh,
      this.ghost.mesh,
      this.outline,
      ...this.rings,
      this.dutyRing,
      this.marker,
    );

    this.box.className = 'selection-box';
    this.box.hidden = true;
    this.renderer.domElement.className = 'game-canvas';
    this.tag.className = 'object-tag';
    this.tag.hidden = true;
    this.cityName.className = 'city-name';
    this.cityName.hidden = true;
    host.append(this.renderer.domElement, this.cityName, this.box, this.tag);
    this.king = new KingPlay({
      world: this.world, rig: this.rig, ground: this.ground, sound: this.sound, canvas: this.renderer.domElement,
      buildings: () => [...this.world.buildings.values(), ...this.rivals.town.buildings.values()].filter((b) => !isLow(b.kind) && b.kind !== 'bridge'),
      bounds: (b, out) => this.buildings.bounds(b, out),
      inspect: (id) => this.inspect(id),
      sendTo: (target, id) => {
        const at = target === 'node' ? this.world.nodes.get(id) : this.world.buildings.get(id);
        if (!at) return;
        this.world.issue({ type: 'work', unitIds: this.crew(at).slice(0, 3).map((u) => u.id), target, id });
        this.sound.play('click');
      },
    });
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
    if (options.saved) {
      // The first maps were smaller, and now lie in the middle of this one.
      const moved = (this.world.map.size - (options.saved.world.size ?? CORE_SIZE)) / 2;
      this.rig.lookAt(options.saved.camera.x + moved, options.saved.camera.z + moved);
    }
    else this.goHome();
    this.lastView.set(this.rig.target.x, this.rig.zoomed, this.rig.target.z);
    const choices = preferences();
    this.sky.dayAndNight = choices.dayAndNight;
    this.sky.weather = choices.weather;
    this.applyGraphics(choices.graphics);
    useHud.setState({ ...choices, auto: null, menu: null, chapter: null, told: [...this.told], place: this.world.site ?? 'valley', category: null, partnersOpen: false, book: null, contest: null, gamesOpen: false, games: null, feats: [], overlay: null, wholeMap: false, patrolling: false, quartering: null, office: null, travelling: false });
    useHud.setState({ saving: options.autosave ? 'on' : 'off' });
    this.touch = this.fingers();
    // On a phone held sideways, people would be tiny from the usual height.
    if (host.clientHeight < 520) this.rig.approach(34);
    this.bindInput();
    if (options.arrives) {
      this.world.king.arrive(options.arrives);
      this.playKing(true);
    }
    this.pushHud();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  dispose() {
    this.king.letGo();
    this.ruins.dispose();
    this.contest?.dispose();
    this.renderer.setAnimationLoop(null);
    this.listeners.abort();
    this.resizer.disconnect();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
      o.geometry.dispose();
      const material = o.material as THREE.Material & { map?: THREE.Texture | null };
      material.map?.dispose();
      material.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.rivals.dispose();
    this.overlay.dispose();
    this.buildings.dispose();
    this.ground.dispose();
    this.view.dispose();
    this.raiderView.dispose();
    this.animals.dispose();
    this.sound.dispose();
    this.oxen.dispose();
    this.sky.dispose();
    this.glow?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.box.remove();
    this.tag.remove();
    this.cityName.remove();
  }

  goHome() {
    const { spawn } = this.world.map;
    this.rig.lookAt(spawn.x + 2, spawn.z + 1);
  }

  /** Walk in the shoes of the king, or go back above the village. */
  playKing(on: boolean) {
    if (on === this.king.on) return;
    if (on) {
      this.stopPlacing();
      this.clearSelection();
      this.cancelDrag();
      this.following = null;
      if (this.speed !== 1) this.setSpeed(1);
      useHud.setState({ book: null, agesOpen: false, partnersOpen: false, category: null, overlay: null });
      this.overlay.show(null);
      this.king.start();
    } else {
      this.endContest();
      this.king.stop();
    }
    this.ground.veil.low = on;
    this.sound.play('click');
    this.pushHud();
  }

  /** Store the village in this browser. Does nothing if no time has passed since the last save. */
  save() {
    this.saveTimer = 0;
    if (!this.options.autosave || this.world.tick === this.savedTick) return;
    const ok = writeSave(this.pack());
    if (ok) this.savedTick = this.world.tick;
    useHud.setState({ saving: ok ? 'on' : 'failed' });
  }

  /** Everything needed to go on later. */
  private pack(): SavedGame {
    const { x, z } = this.rig.target;
    return { world: this.world.save(), goals: [...this.world.goals.state.done], camera: { x, z }, story: [...this.told] };
  }

  /** Gives the village to the player as a file. */
  download() {
    downloadSave(this.pack());
  }

  toggleSound() {
    this.sound.setMuted(!this.sound.muted);
    useHud.setState({ muted: this.sound.muted });
  }

  setVolume(channel: Channel, value: number) {
    this.sound.wake();
    this.sound.setVolume(channel, value);
    useHud.setState({ volumes: { ...this.sound.volumes } });
  }

  setTrack(track: TrackName) {
    this.sound.setTrack(track);
    useHud.setState({ track });
  }

  setStory(on: boolean) {
    writeSetting('story', on ? 'on' : 'off');
    useHud.setState({ storyOn: on });
  }

  setShowFps(on: boolean) {
    writeSetting('fps', on ? 'on' : 'off');
    useHud.setState({ showFps: on });
  }

  setDayAndNight(on: boolean) {
    writeSetting('day', on ? 'on' : 'off');
    this.sky.dayAndNight = on;
    useHud.setState({ dayAndNight: on });
  }

  setWeather(on: boolean) {
    writeSetting('weather', on ? 'on' : 'off');
    this.sky.weather = on;
    useHud.setState({ weather: on });
  }

  setGraphics(graphics: Graphics) {
    writeSetting('graphics', graphics);
    useHud.setState({ graphics });
    // The finer pictures are fetched only when somebody wants them.
    void loadTextures(graphics).then(() => {
      if (!this.listeners.signal.aborted && useHud.getState().graphics === graphics) this.applyGraphics(graphics);
    });
  }

  private applyGraphics(graphics: Graphics) {
    const { sharpness, shadow, rest } = QUALITY[graphics];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio * Math.min(1, sharpness), sharpness));
    this.shadowRest = rest;
    if (graphics === 'low') {
      this.glow?.dispose();
      this.glow = null;
    } else this.glow ??= new Glow();
    this.sky.setShadowSize(shadow);
    this.ground.setGraphics(graphics);
    this.meadow.setGraphics(graphics);
    this.buildings.setGraphics(graphics);
    this.contact.people = graphics !== 'low';
    this.haze.graphics = graphics;
    this.king.refresh();
  }

  /** The game waits while the menu or a page is open. */
  private get held(): boolean {
    const { menu, chapter, moment, travelling } = useHud.getState();
    return menu !== null || chapter !== null || moment !== null || travelling;
  }

  openMenu(page: MenuPage) {
    this.king.letGo();
    this.rig.releaseAll();
    this.cancelDrag();
    useHud.setState({ menu: page });
  }

  closeMenu() {
    useHud.setState({ menu: null });
    this.save();
  }

  closeChapter() {
    this.chapterWait = CHAPTER_GAP;
    useHud.setState({ chapter: null });
  }

  advance() {
    this.world.issue({ type: 'advance' });
  }

  study(name: TechName) {
    this.world.issue({ type: 'study', name });
    this.sound.play('click');
  }

  closeMoment() {
    // Nobody is left to go on with.
    if (useHud.getState().moment === 'lost') return;
    this.chapterWait = CHAPTER_GAP;
    useHud.setState({ moment: null });
    this.save();
  }

  /** A new age, victory and defeat each get a page. */
  private tellMoment() {
    const { age, won, lost } = this.world.progress.state;
    const { menu, chapter, moment } = useHud.getState();
    if (menu || chapter || moment) return;
    const next = lost ? 'lost' : won !== this.seenWon ? 'won' : age !== this.seenAge ? 'age' : null;
    if (!next) return;
    if (next === 'won') this.seenWon = won;
    this.seenAge = age;
    // In auto mode nothing but the end stops the game. A message tells of the new age.
    if (next === 'age' && this.governor) return;
    if (this.placing) this.stopPlacing();
    this.rig.releaseAll();
    this.cancelDrag();
    if (next !== 'lost') this.sound.play('good');
    useHud.setState({ moment: next, agesOpen: false, partnersOpen: false });
  }

  /** Opens the next chapter once the village has earned it, but never in the middle of something. */
  private tellStory() {
    const { menu, chapter, moment, storyOn } = useHud.getState();
    if (!this.options.autosave || !storyOn || this.governor || menu || chapter || moment || this.chapterWait > 0) return;
    if (this.placing || this.drag || this.world.raids.state.raiders.length) return;
    const next = CHAPTERS.find((c) => !this.told.has(c.id) && c.when(this.world));
    if (!next) return;
    this.told.add(next.id);
    this.rig.releaseAll();
    this.sound.play('info');
    useHud.setState({ chapter: next.id, told: [...this.told] });
  }

  startTutorial() {
    this.looked = 0;
    this.tutorial.restart();
    this.pushHud();
  }

  stopTutorial() {
    this.tutorial.stop();
    this.pushHud();
  }

  /** How a sound at this spot reaches a listener at the middle of the view. */
  private placeOf(x: number, z: number): Place {
    const dx = x - this.rig.target.x;
    const dz = z - this.rig.target.z;
    const reach = this.rig.reach;
    const { right } = this.rig;
    const across = dx * right.x + dz * right.z;
    return {
      pan: THREE.MathUtils.clamp(across / (reach * 1.6), -0.8, 0.8),
      near: Math.max(0, 1 - Math.hypot(dx, dz) / (reach * 2.2)) * THREE.MathUtils.clamp(34 / reach, 0.35, 1),
    };
  }

  /** Turns what changed since the last look into sound. */
  private listen() {
    const { world, heard, sound } = this;
    const { state } = world.raids;
    const raid = state.raiders.length ? 'here' : state.from ? 'warning' : 'quiet';
    const trading = world.caravan?.phase === 'trading';
    const latest = world.notices.at(-1);
    if (raid !== heard.raid && raid !== 'quiet') sound.play('horn');
    else if (trading && !heard.trading) sound.play('traders');
    else if (latest && latest.id > heard.notice) sound.play(latest.tone);
    else if (world.city.state.asked > heard.asked) sound.play('info');
    heard.asked = world.city.state.asked;
    heard.raid = raid;
    heard.trading = trading;
    heard.notice = latest?.id ?? heard.notice;
    for (const a of world.wildlife.animals.values()) {
      if (a.angry === null || a.dead) heard.angry.delete(a.id);
      else if (!heard.angry.has(a.id)) {
        heard.angry.add(a.id);
        sound.voice(a.kind, this.placeOf(a.x, a.z));
      }
    }
    const { size, terrain } = world.map;
    let wet = 0;
    for (let dz = -12; dz <= 12; dz += 4) {
      for (let dx = -12; dx <= 12; dx += 4) {
        const x = Math.floor(this.rig.target.x + dx);
        const z = Math.floor(this.rig.target.z + dz);
        if (x >= 0 && z >= 0 && x < size && z < size && terrain[z * size + x] >= Terrain.Water) wet++;
      }
    }
    this.water = Math.min(1, wet / 14);
  }

  trade(offer: number) {
    this.world.issue({ type: 'trade', offer });
  }

  /** What the market gives for some goods right now. */
  quote(give: Resource, get: Resource, amount: number): number {
    return this.world.quote(give, get, amount);
  }

  sell(give: Resource, get: Resource, amount: number) {
    this.world.issue({ type: 'sell', give, get, amount });
    this.sound.play('coins');
  }

  buildBoat(kind: BoatKind) {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'boat', id: this.inspected.id, kind });
    this.sound.play('click');
  }

  /** Opens a page of the city book, or closes it. */
  openBook(page: BookPage | null, city = useHud.getState().city) {
    if (page) {
      this.king.letGo();
      this.stopPlacing();
      this.rig.releaseAll();
    }
    useHud.setState({ book: page, city, ...(page && { agesOpen: false, partnersOpen: false }) });
    this.sound.play('click');
    this.pushHud();
  }

  /** Look at a place. */
  goTo(at: { x: number; z: number }) {
    this.rig.lookAt(at.x, at.z);
    this.sound.play('click');
  }

  /** Opens the card of one person, and looks at them. */
  showPerson(id: number) {
    const { world } = this;
    const c = world.people.state.children.find((o) => o.id === id);
    const who = world.getUnit(id) ?? c;
    if (!who) return;
    this.openBook(null);
    this.stopPlacing();
    this.selected.clear();
    this.inspected = null;
    this.child = c ? id : null;
    if (!c) this.selected.add(id);
    const home = c?.indoors && c.life.home !== null ? world.buildings.get(c.life.home) : undefined;
    this.goTo(home ? { x: home.x + home.w / 2, z: home.z + home.d / 2 } : who);
    if (this.following) this.follow(id);
    this.pushHud();
  }

  /** The camera goes with somebody until the player looks elsewhere. */
  follow(id: number | null) {
    this.following = id === null ? null : { id, x: this.rig.target.x, z: this.rig.target.z };
    this.pushHud();
  }

  private goAlong(dt: number) {
    const f = this.following;
    if (!f) return;
    const { target } = this.rig;
    const at = this.view.position(f.id);
    const chosen = this.selected.has(f.id) || this.child === f.id;
    if (!at || !chosen || Math.hypot(target.x - f.x, target.z - f.z) > 0.01) {
      this.following = null;
      return;
    }
    const k = 1 - Math.exp(-dt * 4);
    f.x = target.x + (at.x - target.x) * k;
    f.z = target.z + (at.z - target.z) * k;
    this.rig.lookAt(f.x, f.z);
  }

  /** The children who are out, as the view wants them. */
  private get playing() {
    const { children } = this.world.people.state;
    const { tick } = this.world;
    return children.filter((c) => !c.indoors).map((c) => ({ ...c, kind: 'villager' as const, hp: FIGHTERS.villager.hp, working: false, focus: null, carry: null, task: REST, years: ageOf(c.life, tick) }));
  }

  /** The people of the village. Whoever holds an office looks the part. */
  private get people() {
    const offices = new Map(Object.entries(this.world.court.state.offices).map(([office, id]) => [id, office as Office]));
    return offices.size ? this.world.units.map((u) => (offices.has(u.id) ? { ...u, office: offices.get(u.id) } : u)) : this.world.units;
  }

  /** The family of the king, when they walk about. */
  private get royals() {
    const { court } = this.world;
    return court.state.royals.filter((r) => !r.indoors && r.id !== court.state.king).map((r) => {
      const years = court.years(r);
      return { ...r, kind: 'villager' as const, hp: FIGHTERS.villager.hp, working: false, focus: null, carry: null, task: REST, royal: true, years: years < LIFE.grown ? years : undefined };
    });
  }

  /** The fire people sit around in the evening, while it burns. */
  private hearth: { x: number; z: number } | undefined;

  private updateHearth() {
    const { world } = this;
    const { party } = world.court.state;
    const feast = world.court.feasting ? party! : undefined;
    this.view.feast = feast?.kind;
    const hour = hourOf(world.seconds);
    this.hearth = !feast && hour > EVENING[0] && hour < EVENING[1] + 0.03 && this.sky.wet < 0.5 && !world.raids.state.raiders.length ? world.hearth : undefined;
    const open: Blaze[] = this.hearth ? [{ ...this.hearth, y: 0.1, size: 1, wood: 0.75 }] : [];
    if (feast?.kind === 'lamps') open.push({ ...feast.at, y: 0.1, size: 1, wood: 0.75 });
    // A great fire is many flames.
    if (feast?.kind === 'harvest') for (const [dx, dz, y, size, wood] of [[0, 0, 0.35, 1.7, 0.95], [-0.38, 0.2, 0.1, 1.2, 0], [0.4, 0.16, 0.1, 1.15, 0], [0.05, 0.42, 0.05, 0.95, 0], [0, -0.35, 0.3, 1.3, 0]]) open.push({ x: feast.at.x + dx, z: feast.at.z + dz, y, size, wood });
    this.buildings.open = open;
    this.haze.open = open;
  }

  /** Raiders were here a moment ago. */
  private embattled = false;
  /** Drums from far away, faster the nearer they come. */
  private beatDrums(dt: number) {
    const { from, next, raiders } = this.world.raids.state;
    if (!from || raiders.length || next === null || !dt) return;
    this.drumming -= dt;
    if (this.drumming > 0) return;
    const left = (next - this.world.tick) / TICKS_PER_SECOND;
    this.drumming = THREE.MathUtils.clamp(left / 12, 0.42, 1.8);
    this.sound.play('drum', { pan: 0, near: THREE.MathUtils.clamp(1 - left / 45, 0.25, 0.9) });
  }

  private nextCrackle = 0;

  private crackle(dt: number) {
    this.nextCrackle -= dt;
    if (this.nextCrackle > 0 || !dt) return;
    this.nextCrackle = 0.25 + Math.random() * 0.2;
    const near = [...this.world.hazards.burning.map((b) => ({ x: b.x + b.w / 2, z: b.z + b.d / 2 })), ...this.buildings.open.slice(0, 1)][0];
    if (near) this.sound.play('fire', this.placeOf(near.x, near.z));
  }

  showCity(id: number) {
    this.goTo(id ? this.world.rivals.middle({ id }) : this.world.map.spawn);
  }

  /** Choose a building and look at it. */
  inspect(id: number) {
    const b = this.world.buildings.get(id);
    if (!b) return;
    this.selected.clear();
    this.inspected = { type: 'building', id };
    this.goTo({ x: b.x + b.w / 2, z: b.z + b.d / 2 });
    this.pushHud();
  }

  deal(city: number, give: Resource, amount: number, get: Resource | null) {
    this.world.issue({ type: 'deal', city, give, amount, get });
    this.sound.play('coins');
  }

  /** The soldiers who are chosen, or else all of them. */
  get force(): number[] {
    const soldiers = this.world.units.filter((u) => u.kind !== 'villager');
    const chosen = soldiers.filter((u) => this.selected.has(u.id));
    return (chosen.length ? chosen : soldiers).map((u) => u.id);
  }

  march(city: number) {
    this.world.issue({ type: 'march', unitIds: this.force, city });
    this.sound.play('horn');
  }

  recall(id: number) {
    this.world.issue({ type: 'recall', id });
    this.sound.play('click');
  }

  /** Lays colours over the ground, or takes them away. */
  setOverlay(name: OverlayName | null) {
    this.overlay.show(name);
    useHud.setState({ overlay: name });
    this.sound.play('click');
  }

  /** The small map shows the land around the view, or all of it. */
  setWholeMap(on: boolean) {
    this.minimap.whole = on;
    useHud.setState({ wholeMap: on });
    this.sound.play('click');
  }

  /** The chosen soldiers stay where they are, whatever happens around them. */
  holdSelected() {
    this.world.issue({ type: 'hold', unitIds: [...this.selected] });
    this.sound.play('click');
  }

  /** The next click tells the chosen soldiers where to walk to and fro. */
  startPatrol(on = true) {
    if (on && !this.force.some((id) => this.selected.has(id))) return;
    useHud.setState({ patrolling: on });
    if (on) this.sound.play('click');
  }

  private patrolTo(p: Pixel) {
    const hit = this.ground.pick(this.rayAt(p));
    this.startPatrol(false);
    if (!hit) return;
    this.world.issue({ type: 'patrol', unitIds: [...this.selected], x: hit.x, z: hit.z });
    this.sound.play('click');
    this.showMarker(hit.x, hit.z);
  }

  /** Opens the map of trade partners, at one of its routes, or closes it. */
  showPartners(open: boolean, partner = useHud.getState().partner) {
    if (open && !useHud.getState().partnersOpen) {
      this.stopPlacing();
      this.rig.releaseAll();
      useHud.setState({ agesOpen: false, book: null });
    }
    useHud.setState({ partnersOpen: open, partner });
    this.sound.play('click');
  }

  sendGoods(partner: PartnerName, give: Resource, amount: number, get: Resource, bold = false) {
    this.world.issue({ type: 'send', partner, give, amount, get, bold });
    this.sound.play('coins');
  }

  setRule(rule: SellRule | null) {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'rule', id: this.inspected.id, rule });
    this.sound.play('click');
  }

  /** Every decision of the king that is not about the army. */
  rule(order: CourtOrder) {
    this.world.issue({ type: 'court', ...order });
    this.sound.play(order.act === 'tax' || order.act === 'room' ? 'coins' : 'click');
  }

  lookAtOffice(office: Office) {
    useHud.setState({ office });
    this.pushHud();
  }

  equip(gear: Gear) {
    this.world.issue({ type: 'equip', gear });
    this.sound.play('hammer');
  }

  /** The chosen soldiers, or else all of them, move into the camp. */
  toCamp() {
    this.world.issue({ type: 'camp', unitIds: this.force });
    this.sound.play('horn');
  }

  showFire() {
    const [b] = this.world.hazards.burning;
    if (b) this.inspect(b.id);
  }

  showFeast() {
    const { party } = this.world.court.state;
    if (party) this.goTo(party.at);
  }

  showDuty() {
    const { duty } = this.world.court.state;
    if (duty) this.goTo(duty);
  }

  /** Walk there as the king. */
  goToDuty() {
    this.playKing(true);
  }

  /** The next click on the ground says where the middle of the quarter is. */
  startQuarter(kind: Quarter | null) {
    if (kind) this.stopPlacing();
    if (useHud.getState().touch) this.pointer = null;
    useHud.setState({ quartering: kind });
    this.sound.play('click');
  }

  private quarterAt(p: Pixel) {
    const kind = useHud.getState().quartering;
    const hit = this.ground.pick(this.rayAt(p));
    this.startQuarter(null);
    if (kind && hit) this.rule({ act: 'quarter', kind, x: hit.x, z: hit.z });
  }

  /** Rings on the ground around the quarters, while one of them matters: when it is planned, or when a building for it is placed. */
  private updateRings() {
    const { quartering } = useHud.getState();
    const { quarters } = this.world.court.state;
    const { placing } = this;
    const shown: { x: number; z: number }[] = quarters.filter((q) => quartering || (placing && QUARTERS[q.kind].kinds.includes(placing)));
    const at = quartering && this.pointer && this.ground.pick(this.rayAt(this.pointer));
    if (at) shown.push(at);
    this.rings.forEach((ring, i) => {
      const q = shown[i];
      ring.visible = !!q;
      if (!q) return;
      const spots = ring.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < spots.count; k++) {
        const a = (k / spots.count) * Math.PI * 2;
        const [x, z] = [q.x + Math.cos(a) * QUARTER.reach, q.z + Math.sin(a) * QUARTER.reach];
        spots.setXYZ(k, x, this.ground.heightAt(x, z) + 0.12, z);
      }
      spots.needsUpdate = true;
    });
  }

  /** Where the king is wanted, a golden ring lies on the ground. */
  private updateDuty(now: number) {
    const { duty } = this.world.court.state;
    this.dutyRing.visible = !!duty && duty.heir === undefined;
    if (!duty || !this.dutyRing.visible) return;
    const beast = duty.kind === 'hunt' ? undefined : duty;
    this.dutyRing.visible = !!beast;
    if (!beast) return;
    this.dutyRing.position.set(beast.x, this.ground.heightAt(beast.x, beast.z) + 0.07, beast.z);
    this.dutyRing.scale.setScalar(1.7 + Math.sin(now * 0.004) * 0.18);
  }

  /** Send a faraway place what it asked for. */
  answer(id: number) {
    this.world.issue({ type: 'answer', id });
    this.sound.play('coins');
  }

  slaughter() {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'slaughter', id: this.inspected.id });
  }

  /** Choose nothing. */
  clearSelection() {
    this.child = null;
    this.selected.clear();
    this.inspected = null;
    this.pushHud();
  }

  /** Opens one group of buildings, or closes it. */
  openCategory(category: BuildMenuName | null) {
    if (category) this.king.letGo();
    if (!category && this.placing) this.stopPlacing();
    useHud.setState({ category });
    this.sound.play('click');
  }

  /** Show the trading yard and what the visitors offer. */
  showTraders() {
    const yard = this.world.tradingYard();
    if (!yard) return;
    this.stopPlacing();
    this.selected.clear();
    this.inspected = { type: 'building', id: yard.id };
    this.rig.lookAt(yard.x + yard.w / 2, yard.z + yard.d / 2);
    this.pushHud();
  }

  selectAll() {
    this.inspected = null;
    this.stopPlacing();
    this.selected.clear();
    for (const u of this.world.units) if (u.kind === 'villager') this.selected.add(u.id);
    this.pushHud();
  }

  selectGuards() {
    this.inspected = null;
    this.stopPlacing();
    this.selected.clear();
    for (const u of this.world.units) if (u.kind !== 'villager') this.selected.add(u.id);
    this.pushHud();
  }

  draft(kind: GuardKind) {
    if (this.inspected?.type !== 'building') return;
    this.world.issue({ type: 'draft', id: this.inspected.id, kind });
    this.sound.play('click');
  }

  setRaids(on: boolean) {
    this.world.issue({ type: 'raids', on });
    this.pushHud();
  }

  /** Look at the raiders, or at the spot they are expected to come from. */
  showRaid() {
    const { raiders, from } = this.world.raids.state;
    const at = raiders[0] ?? from ?? this.enemy;
    if (at) this.rig.lookAt(at.x, at.z);
  }

  /** The first army of another city on its way to the village. */
  private get enemy() {
    return this.world.rivals.marches.find((m) => m.kind === 'army' && !m.to && m.phase === 'out');
  }

  stopSelected() {
    this.world.issue({ type: 'stop', unitIds: [...this.selected] });
  }

  startPlacing(kind: BuildingKind) {
    if (!this.world.canAfford(BUILDINGS[kind].cost) || !this.world.progress.canBuild(kind)) return;
    // Building needs hands: without a selection, call the idle villagers, or else the nearest one.
    if (![...this.selected].some((id) => this.world.getUnit(id)?.kind === 'villager')) {
      for (const u of this.crew(this.rig.target)) this.selected.add(u.id);
    }
    this.inspected = null;
    this.sound.play('click');
    this.placing = kind;
    // A finger does not hover, so the building waits in the middle of the view.
    if (useHud.getState().touch) this.pointer = { x: this.host.clientWidth / 2, y: this.host.clientHeight * 0.45 };
    this.pushHud();
  }

  /** The button on a touch screen: build where the building stands now. */
  confirmPlacing(keepGoing: boolean) {
    if (this.placing) this.placeBuilding(keepGoing);
  }

  /** One finger draws a box around people, until some are chosen. */
  setBoxing(on: boolean) {
    if (on) {
      this.stopPlacing();
      if (useHud.getState().category) useHud.setState({ category: null });
    }
    useHud.setState({ boxing: on });
    this.sound.play('click');
  }

  stopPlacing() {
    this.placing = null;
    this.lineStart = null;
    this.ghost.hide();
    this.pushHud();
  }

  train() {
    const { world, inspected } = this;
    const chosen = inspected?.type === 'building' ? world.buildings.get(inspected.id) : undefined;
    const from = [chosen, ...world.buildings.values()].find((b) => b?.kind === 'center' && b.progress >= 1);
    if (!from) return;
    world.issue({ type: 'train', id: from.id });
    this.sound.play('click');
  }

  upgrade() {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'upgrade', id: this.inspected.id });
  }

  demolish() {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'demolish', id: this.inspected.id });
  }

  /** Sends people to mend the chosen building. */
  repair() {
    if (this.inspected?.type !== 'building') return;
    const { id } = this.inspected;
    const b = this.world.buildings.get(id);
    if (!b) return;
    this.world.issue({ type: 'work', unitIds: this.crew(b).map((u) => u.id), target: 'building', id });
    this.sound.play('click');
  }

  /** Villagers with nothing to do, or else the nearest one. */
  private crew(near: { x: number; z: number }): Unit[] {
    const villagers = this.world.units.filter((u) => u.kind === 'villager');
    const idle = villagers.filter((u) => u.task.type === 'idle');
    const away = (u: Unit) => Math.hypot(u.x - near.x, u.z - near.z);
    return idle.length ? idle : villagers.sort((a, b) => away(a) - away(b)).slice(0, 1);
  }

  makeTools() {
    this.world.issue({ type: 'tools' });
  }

  /** Lets the village run itself, or takes it back. The player can still give orders meanwhile. */
  toggleAuto() {
    this.governor = this.governor ? null : new Governor(this.world);
    if (this.governor) {
      // Whoever happens to be chosen should work too.
      this.selected.clear();
      if (this.placing) this.stopPlacing();
    }
    this.sound.play(this.governor ? 'good' : 'click');
    this.pushHud();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.pushHud();
  }

  /** Jump to the next villager with nothing to do. */
  nextIdle() {
    const idle = this.world.units.filter((u) => u.kind === 'villager' && u.task.type === 'idle');
    const next = idle.find((u) => u.id > this.lastIdle) ?? idle[0];
    if (!next) return;
    this.lastIdle = next.id;
    this.inspected = null;
    this.selected.clear();
    this.selected.add(next.id);
    this.rig.lookAt(next.x, next.z);
    this.pushHud();
  }

  /** Everybody who walks on bare ground just now. */
  private *dusty(own: readonly { id: number }[], others: readonly { id: number }[]) {
    for (const [name, list, view] of [['p', own, this.view], ['o', others, this.raiderView]] as const) {
      for (const { id } of list) {
        const at = view.position(id);
        if (at && at.effort > 0.4 && this.ground.bareAt(at.x, at.z) > 0.35) yield { x: at.x, z: at.z, id: name + id, heavy: false };
      }
    }
    let i = 0;
    for (const at of this.oxen.places()) {
      i++;
      if (at.effort > 0.4 && this.ground.bareAt(at.x, at.z) > 0.35) yield { x: at.x, z: at.z, id: `c${i}`, heavy: true };
    }
  }

  private frame(now: number) {
    // Cap the step so a background tab resumes calmly instead of fast-forwarding.
    const dt = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;
    const speed = this.held ? 0 : this.speed;
    this.chapterWait -= dt;
    // The blow that ends a fight is worth a longer look.
    this.slow = Math.max(0, this.slow - dt);
    this.accumulator += dt * speed * (this.slow ? 0.3 : 1);
    while (this.accumulator >= TICK) {
      this.world.step();
      this.ledger.tick();
      this.accumulator -= TICK;
      if (this.governor && this.world.tick % TICKS_PER_SECOND === 0) {
        this.governor.busy = this.selected;
        this.governor.turn();
      }
    }

    const alpha = this.accumulator / TICK;
    const { state: king } = this.world.king;
    // Whatever wants to be read or clicked needs the mouse.
    if (this.held && this.king.gripped) this.king.letGo();
    this.king.update(dt, alpha, speed > 0);
    this.rig.update(dt, this.host.clientWidth, this.host.clientHeight);
    if (!this.king.on) this.goAlong(dt);
    this.fly(dt);
    const fighting = this.world.raids.state.raiders.length > 0;
    if (this.contest && (fighting || king.hurt || !this.king.on)) this.endContest();
    this.contest?.update(speed ? dt : 0);
    // The result has a button, which needs the mouse.
    if (this.contest?.ended && this.king.gripped) this.king.letGo();
    // Nothing moves while the game is paused.
    const moving = speed ? dt : 0;
    const { window } = this.rig;
    this.sky.update(this.world.seconds, dt, moving, this.rig);
    // Raiders at the walls: the lookouts shoot, and the gates are shut.
    const foes = this.world.raids.state.raiders.filter((r) => this.world.fog.knows(r.x, r.z));
    this.view.steed = king.mounted || !this.world.fog.knows(king.horse.x, king.horse.z) ? null : king.horse;
    this.updateHearth();
    const own = [this.king.figure(alpha), ...this.people, ...this.royals, ...this.playing, ...(this.contest?.figures ?? []), ...this.buildings.watch(foes, moving)];
    this.view.update(own, this.child === null ? this.selected : new Set([this.child]), alpha, moving, this.rig.camera, window);
    this.caravan.update(this.world.caravan, alpha, moving);
    const onLand = this.world.fleet.state.voyages.filter((v) => !v.swims && (v.phase !== 'away' || v.far));
    this.carts.forEach((c, i) => c.update(onLand[i] ?? null, alpha, moving));
    const carts = [this.caravan, ...this.carts, ...this.rivals.carts].flatMap((c) => c.place ?? []);
    this.rivals.update(window, alpha, moving, this.sky.night, 0.5 + this.sky.wet * 0.5);
    const others = [...this.rivals.people(window, alpha, moving), ...foes, ...carts.map((c, i) => this.driver(c, i))];
    this.raiderView.update(others, NOBODY, alpha, moving, this.rig.camera, window);
    this.oxen.update(this.world, this.view, carts, moving, window);
    this.animals.update(this.world.wildlife.animals, alpha, moving, window, (x, z) => this.world.fog.knows(x, z));
    const towns = [this.world.buildings, this.rivals.town.buildings];
    this.meadow.update(towns, window);
    const wind = 0.5 + this.sky.wet * 0.5;
    this.haze.update(towns, this.dusty(own, others), this.world.seconds, moving, this.sky.wet, wind, window);
    this.contact.update(towns, [...own.map((u) => this.view.position(u.id) ?? u), ...others.map((u) => this.raiderView.position(u.id) ?? u)], this.world.wildlife.animals.values(), window);
    this.boats.update(this.world, alpha, moving, window);
    this.ground.dig(this.world.canalsDug);
    this.ground.show(window);
    this.ground.veil.update(dt, this.sky.night);
    this.ground.flow(moving, this.world.flood);
    this.ground.tread(moving, this.world.units, towns);
    this.overlay.update(dt, this.rig.target);
    this.sound.ambience(dt, this.water, speed ? this.sky.wet : 0, this.sky.night);
    this.looked += this.lastView.distanceTo(this.lastView.clone().set(this.rig.target.x, this.rig.zoomed, this.rig.target.z));
    this.lastView.set(this.rig.target.x, this.rig.zoomed, this.rig.target.z);
    for (const hit of this.world.king.hits) {
      this.sound.play(hit.fatal ? 'fall' : 'clash', this.placeOf(hit.x, hit.z));
      this.haze.strike(hit.x, hit.z, 'soil', 0.5);
      if (hit.fatal && this.king.on && !fighting && this.embattled) this.slow = 0.9;
    }
    if (this.embattled && !fighting) {
      this.sound.play('clap');
      this.joy = 12;
    }
    if (this.contest?.won) this.joy = 3;
    this.joy = Math.max(0, this.joy - moving);
    this.view.cheering = this.joy > 0;
    this.ruins.update();
    this.embattled = fighting;
    this.beatDrums(moving);
    this.world.king.hits.length = 0;
    this.shotView.update(this.world.raids.shots, dt);
    this.nodes.update(moving, window);
    lens.value = this.rig.eye ? this.rig.eye.distance + 1.6 : 0;
    this.buildings.update(moving, this.sky.night, 0.5 + this.sky.wet * 0.5);
    this.blazes.update([...this.buildings.blazes(this.sky.night), ...this.rivals.blazes(this.sky.night)], moving);
    this.crackle(moving);
    pickLamps(this.rig.target.x, this.rig.target.z, this.sky.night);
    this.ground.setFlood(this.world.flood);
    this.updateGhost();
    this.updateOutline();
    this.updateRings();
    this.updateDuty(now);
    this.updateTag();
    this.updateCityName();
    this.updateTrainBar();
    this.markerAge += dt;
    this.marker.visible = this.markerAge < MARKER_SECONDS;
    const t = this.markerAge / MARKER_SECONDS;
    this.marker.scale.setScalar(1.4 - t * 0.9);
    this.marker.material.opacity = Math.max(0, 1 - t);
    // Shadows at half rate look the same and nearly halve the drawing work.
    this.shadowFrame = (this.shadowFrame + 1) % this.shadowRest;
    this.renderer.shadowMap.needsUpdate = !this.shadowFrame;
    this.renderer.render(this.scene, this.rig.camera);
    this.glow?.render(this.renderer, this.sky.side, this.sky.night, this.sky.gold, this.shadowFrame === this.shadowRest - 1);

    this.saveTimer += dt;
    if (this.saveTimer >= AUTOSAVE_SECONDS) this.save();
    this.frames++;
    this.frameTime += dt;
    if (this.frameTime >= 1) {
      useHud.setState({ fps: Math.round(this.frames / this.frameTime) });
      this.frames = 0;
      this.frameTime = 0;
    }
    this.hudTimer += dt;
    if (this.hudTimer >= 0.25) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  private driver(cart: NonNullable<CaravanView['place']>, n: number): Unit {
    // He walks beside the oxen.
    const at = (dx: number, dz: number) => ({
      x: cart.x + Math.cos(cart.facing) * dx + Math.sin(cart.facing) * dz,
      z: cart.z - Math.sin(cart.facing) * dx + Math.cos(cart.facing) * dz,
    });
    const { x, z } = at(0.72, 0.9);
    const path = cart.moving ? [at(0.72, 3)] : [];
    return {
      id: DRIVER + n, kind: 'villager', x, z, prevX: x, prevZ: z, path, repaths: 0, nextRepathTick: 0, closest: 0, stalled: 0, hp: 30, cooldown: 0,
      post: { x, z }, task: { type: path.length ? 'move' : 'idle' }, dropId: null, carry: null, work: 0, tries: 0, spot: -1, working: false, focus: null,
    };
  }

  /** The tile a building of this kind would start on if centred under the pointer. */
  private ghostTile(kind: BuildingKind): { x: number; z: number } | null {
    const hit = this.pointer && this.ground.pick(this.rayAt(this.pointer));
    // From the ground the pointer may be on land far away, near the horizon.
    if (!hit || (this.rig.eye && Math.hypot(hit.x - this.rig.target.x, hit.z - this.rig.target.z) > 36)) return null;
    const { w, d } = BUILDINGS[kind];
    return { x: Math.round(hit.x - w / 2), z: Math.round(hit.z - d / 2) };
  }

  private updateGhost() {
    const tile = this.placing && this.ghostTile(this.placing);
    if (!this.placing || !tile) {
      this.ghost.hide();
      return;
    }
    const { placing, world } = this;
    const tiles = isLine(placing) && this.lineStart ? wallLine(this.lineStart, tile) : [tile];
    const problem = world.placementProblem(placing, tile.x, tile.z);
    const spots = tiles.map((t) => ({ ...world.footprint(placing, t.x, t.z), ok: !world.placementProblem(placing, t.x, t.z) }));
    this.ghost.show(placing, spots);
    const { w, d } = BUILDINGS[placing];
    let note = problem ?? '';
    if (isLine(placing) && this.lineStart) {
      const unit = isWall(placing) ? 'block' : 'tile';
      const count = spots.filter((s) => s.ok).length;
      const [[resource, each]] = Object.entries(BUILDINGS[placing].cost) as [Resource, number][];
      const price = count * each;
      note = `${count} ${count === 1 ? unit : `${unit}s`}: ${price} ${resource}${shortOf(world.stock, { [resource]: price }).length ? ', more than you have' : ''}`;
    }
    if (!note && !BUILDINGS[this.placing].floodproof && this.world.inFloodZone({ ...tile, w, d })) {
      note = isField(this.placing) ? 'Flood land: rich soil every year' : 'Flood land: the river will damage it every year';
    }
    if (placing === 'canal' && !problem && !world.joinsWater(tiles)) note = note ? `${note}. Dry until it joins the river` : 'Dry until it joins the river';
    const placingOk = !problem;
    const shown = useHud.getState();
    if (shown.placingNote !== note || shown.placingOk !== placingOk) useHud.setState({ placingNote: note, placingOk });
  }

  private updateOutline() {
    const box = this.inspected && this.boundsOf(this.inspected);
    this.outline.visible = !!box;
    if (!box) return;
    this.outline.position.set(box.min.x, this.ground.heightAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2) + 0.06, box.min.z);
    this.outline.scale.set(box.max.x - box.min.x, 1, box.max.z - box.min.z);
  }

  /** Keeps the training buttons above their building, and inside the window. */
  private updateTrainBar() {
    const bar = this.trainBar;
    const box = bar && this.inspected?.type === 'building' && this.boundsOf(this.inspected);
    if (!bar || !box) return;
    const at = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.2, (box.min.z + box.max.z) / 2).project(this.rig.camera);
    const { clientWidth: width, clientHeight: height } = this.host;
    const half = bar.offsetWidth / 2 + 8;
    const x = THREE.MathUtils.clamp(((at.x + 1) / 2) * width, half, Math.max(half, width - half));
    // On a small screen the goods lie in a row below the head.
    const y = THREE.MathUtils.clamp(((1 - at.y) / 2) * height, bar.offsetHeight + (useHud.getState().small ? 96 : 50), height - 8);
    bar.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    bar.style.visibility = 'visible';
  }

  /** The symbol and amount above the chosen tree, rock, animal or ripe field, or above a villager with a load. */
  private updateTag() {
    const { world } = this;
    let what: { resource: Resource; amount: number; warning?: string } | null = null;
    const at = new THREE.Vector3();
    const box = this.inspected && this.boundsOf(this.inspected);
    if (this.inspected && box) {
      const { type, id } = this.inspected;
      at.set((box.min.x + box.max.x) / 2, box.max.y + 0.25, (box.min.z + box.max.z) / 2);
      if (type === 'node') {
        const n = world.nodes.get(id)!;
        what = { resource: NODES[n.kind].resource, amount: n.amount };
      } else if (type === 'animal') {
        const a = world.wildlife.animals.get(id)!;
        what = { resource: catchOf(a.kind), amount: a.amount, warning: !a.dead && ANIMALS[a.kind].damage ? 'Fights back: send 3 or more' : undefined };
      } else {
        const crop = world.buildings.get(id)?.crop;
        if (crop?.stage === 'ripe') what = { resource: CROPS[world.buildings.get(id)!.kind]?.gives ?? 'food', amount: crop.food };
      }
    } else if (this.selected.size === 1) {
      const u = world.getUnit([...this.selected][0]);
      const pose = u && this.view.position(u.id);
      if (u?.carry && pose) {
        what = { resource: u.carry.resource, amount: u.carry.amount };
        at.set(pose.x, pose.y + 1.75, pose.z);
      }
    }
    this.tag.hidden = !what;
    if (!what) return;
    const key = JSON.stringify(what);
    if (this.tag.dataset.key !== key) {
      this.tag.dataset.key = key;
      const icon = document.createElement('img');
      icon.src = iconUrl(what.resource);
      icon.alt = what.resource;
      const amount = document.createElement('b');
      amount.textContent = String(what.amount);
      this.tag.replaceChildren(icon, amount);
      if (what.warning) this.tag.append(Object.assign(document.createElement('small'), { textContent: what.warning }));
    }
    at.project(this.rig.camera);
    this.tag.hidden = at.z > 1;
    const x = ((at.x + 1) / 2) * this.host.clientWidth;
    const y = ((1 - at.y) / 2) * this.host.clientHeight;
    this.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  /** The name of another city, above its middle. */
  private updateCityName() {
    const c = this.rivals.city;
    const middle = c && this.world.rivals.middle(c);
    const at = middle && this.world.fog.knows(middle.x, middle.z) ? new THREE.Vector3(middle.x - 3, this.ground.heightAt(middle.x, middle.z) + 6.5, middle.z - 4).project(this.rig.camera) : null;
    this.cityName.hidden = !at || at.z > 1 || Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1;
    if (!at || !c || this.cityName.hidden) return;
    if (this.cityName.textContent !== c.name) this.cityName.textContent = c.name;
    this.cityName.style.transform = `translate(${(((at.x + 1) / 2) * this.host.clientWidth).toFixed(1)}px, ${(((1 - at.y) / 2) * this.host.clientHeight).toFixed(1)}px) translate(-50%, -100%)`;
  }

  private boundsOf(t: Target): THREE.Box3 | null {
    const box = new THREE.Box3();
    if (t.type === 'node') {
      const n = this.world.nodes.get(t.id);
      return n ? this.nodes.bounds(n, box) : null;
    }
    if (t.type === 'animal') {
      const a = this.world.wildlife.animals.get(t.id);
      return a ? this.animals.bounds(a, box) : null;
    }
    const b = this.world.buildings.get(t.id);
    return b ? this.buildings.bounds(b, box) : null;
  }

  private pushHud() {
    const { world } = this;
    for (const id of this.selected) if (!world.getUnit(id)) this.selected.delete(id);
    const units = [...this.selected].map((id) => world.getUnit(id)!);
    const raids = world.raids.state;
    if (this.selected.size || this.inspected || this.placing) this.child = null;
    // Whoever has grown up in the meantime is one of the others now.
    if (this.child !== null && world.getUnit(this.child)) {
      units.push(world.getUnit(this.child)!);
      this.selected.add(this.child);
      this.child = null;
    }
    const child = this.child === null ? undefined : world.people.state.children.find((c) => c.id === this.child);
    if (!child) this.child = null;
    if (this.inspected && !this.boundsOf(this.inspected)) this.inspected = null;
    const b = this.inspected?.type === 'building' ? world.buildings.get(this.inspected.id) : undefined;
    const workers = units.filter((u) => u.kind === 'villager').length;
    if (this.tutorial.update({ world, selectedVillagers: workers, looked: this.looked, agesOpen: useHud.getState().agesOpen })) this.sound.play('good');
    if (useHud.getState().patrolling && !units.some((u) => u.kind !== 'villager')) useHud.setState({ patrolling: false });
    this.listen();
    this.rejoice();
    this.tellMoment();
    this.tellStory();
    const { progress } = world;
    pushHudState({
      stock: { ...world.stock },
      rates: this.ledger.rates(),
      people: world.units.length,
      housing: world.housing,
      idle: world.units.filter((u) => u.kind === 'villager' && u.task.type === 'idle').length,
      guards: world.units.filter((u) => u.kind !== 'villager').length,
      court: courtNote(world),
      gear: [...world.army.state.gear],
      levy: world.court.law('levy'),
      camps: world.army.beds,
      dry: droughtAt(world.seconds, world.seed),
      workers,
      lesson: this.tutorial.current,
      title: roster(units),
      raid: {
        on: world.raidsOn,
        phase: raids.raiders.length ? 'here' : raids.from ? 'warning' : 'quiet',
        side: raids.from?.side ?? '',
        seconds: raids.next === null ? 0 : Math.max(0, Math.ceil((raids.next - world.tick) / TICKS_PER_SECOND)),
        raiders: raids.raiders.length,
      },
      glut: { ...world.glut },
      hour: Math.floor(hourOf(world.seconds) * 48) / 48,
      season: seasonAt(world.seconds),
      wet: Math.round(this.sky.wet * 4) / 4,
      hungry: world.hungry,
      happiness: Math.round(world.city.state.happiness),
      needs: world.city.needs.map((n) => ({ ...n, met: Math.round(n.met * 100) / 100 })),
      requests: world.city.state.requests.map(({ until, ...r }) => ({ ...r, seconds: Math.max(0, Math.ceil((until - world.tick) / TICKS_PER_SECOND)) })),
      copperTools: world.copperTools,
      age: progress.state.age,
      difficulty: progress.state.difficulty,
      goal: progress.goal,
      ripe: progress.ripe,
      traded: Math.floor(progress.traded),
      answered: world.city.state.answered,
      most: progress.state.most,
      known: [...progress.state.known],
      study: progress.state.study && { ...progress.state.study },
      won: progress.state.won,
      seconds: Math.floor(world.seconds),
      speed: this.speed,
      selected: units.length,
      person: child ? cardOf(world, child) : units.length === 1 ? cardOf(world, units[0]) : null,
      following: this.following?.id ?? null,
      ill: world.people.ill,
      children: world.people.state.children.length,
      king: this.king.hud(),
      doing: child ? (child.indoors ? 'At home' : child.path.length ? 'Running about' : 'Playing') : describe(units, world),
      building: b
        ? { building: { ...b, crop: b.crop && { ...b.crop } }, workers: world.workersAt(b.id), hasWater: world.hasWater(b), floodZone: world.inFloodZone(b), dry: world.isDry(b), waterFlow: b.water === undefined ? 0 : Math.sign(world.tankFlow(b)), boats: { fishing: world.fleet.count(b, 'fishing'), ship: world.fleet.count(b, 'ship') }, men: b.kind === 'camp' ? world.army.membersOf(b.id).length : 0 }
        : null,
      auto: this.governor?.doing ?? null,
      placing: this.placing,
      notices: world.notices.slice(-4),
      goals: this.goals(),
      glory: gloryNote(world),
      gloryPage: useHud.getState().book === 'glory' || useHud.getState().book === 'seals' ? gloryPage(world) : null,
      goalsDone: world.goals.state.done.length,
      goalsAll: world.goals.total,
      games: world.games.state.open && { seconds: Math.max(0, Math.ceil((world.games.state.open.until - world.tick) / TICKS_PER_SECOND)), played: [...world.games.state.open.played], left: CONTEST_LIST.length - world.games.state.open.played.length, best: { ...world.games.state.best } },
      enemy: this.enemy ? { name: world.rivals.nameOf(this.enemy.from), men: this.enemy.men } : null,
      ...this.bookPage(),
      fleet: {
        voyages: world.fleet.state.voyages.map((v) => ({ id: v.id, partner: v.partner, phase: v.phase, get: Object.keys(v.get)[0] as Resource, seconds: secondsLeft(world, v) })),
        trust: byPartner((name) => world.fleet.trust(name)),
        problems: byPartner((name) => world.fleet.problem(name)),
      },
      caravan: world.caravan && {
        name: world.caravan.name,
        phase: world.caravan.phase,
        offers: world.caravan.offers.map((o) => ({ ...o })),
        secondsLeft: Math.max(0, Math.ceil((world.caravan.leaveAt - world.tick) / TICKS_PER_SECOND)),
      },
    });
  }

  /** What stands on the open page of the city book. */
  private bookPage() {
    const { world } = this;
    const { rivals } = world;
    switch (useHud.getState().book) {
      case 'court': return { courtPage: courtPage(world, useHud.getState().office ?? 'mantrin') };
      case 'rule': return { rulePage: rulePage(world) };
      case 'people': return { places: workplaces(world) };
      case 'families': return { folk: everyone(world), news: [...world.people.state.news].reverse().slice(0, 12).map((n) => ({ ...n })) };
      case 'messages': return { log: world.notices.slice() };
      case 'lessons': return { lessons: [...world.mind.lessons], practice: { ...world.mind.practice } };
      case 'cities': {
        const force = this.force;
        const might = rivals.strength(force);
        const own: CityNote = {
          id: 0, name: 'Your city', met: true, mood: '', age: world.age, people: world.units.length, soldiers: world.units.filter((u) => u.kind !== 'villager').length + rivals.away, wealth: rivals.wealth(0),
          doing: '', won: 0, lost: 0, lessons: [], spare: {}, prices: {}, odds: 0, foes: [],
        };
        const others = rivals.cities.map((c): CityNote => ({
          id: c.id, name: c.met ? c.name : 'Unknown city', met: c.met, mood: moodOf(c.feel[0]), age: c.age, people: c.people, soldiers: c.soldiers, wealth: rivals.wealth(c.id), doing: c.doing, won: c.won, lost: c.lost, lessons: [...c.mind.lessons],
          spare: Object.fromEntries(RESOURCES.map((r) => [r, rivals.spare(c, r)]).filter(([, n]) => n)), prices: Object.fromEntries(RESOURCES.map((r) => [r, Math.round(rivals.price(c, r) * 20) / 20])),
          odds: Math.round((might / Math.max(0.5, rivals.defence(c.id))) * 100) / 100, foes: rivals.cities.filter((o) => o !== c && o.met && c.feel[o.id] <= -25).map((o) => o.name),
        }));
        return {
          cities: [own, ...others].sort((a, b) => b.wealth - a.wealth), force: force.length, cartFree: !!world.fleet.base(false),
          marches: rivals.marches.filter((m) => !m.from || !m.to || (rivals.cities[m.from - 1].met && rivals.cities[m.to - 1].met)).map((m) => ({ id: m.id, kind: m.kind, from: m.from, to: m.to, phase: m.phase, men: m.troops?.length ?? m.men, goods: { ...m.goods } })),
        };
      }
      default: return {};
    }
  }

  /** What the village reached since the last look is worth a moment of joy. */
  private rejoice() {
    const { last } = this.world.goals.state;
    if (last && last.tick !== this.cheered.goal) {
      this.cheered.goal = last.tick;
      this.celebrate({ glyph: 'trophy', title: 'Goal reached', text: last.text, reward: last.reward });
    }
    const great = this.world.great.last;
    if (great && great.tick !== this.cheered.great) {
      this.cheered.great = great.tick;
      this.celebrate({ glyph: 'hall', title: 'A great work is finished', text: BUILDINGS[great.kind].name });
      this.sound.play('horn');
      this.joy = 14;
      if (!this.king.on && !this.placing && !this.governor) this.flyTo(great);
    }
    const { last: feat, feats } = this.world.glory.state;
    if (feat && feats !== this.cheered.feat) {
      this.cheered.feat = feats;
      this.celebrate({ glyph: feat.glyph, title: feat.title, text: feat.text, reward: feat.reward });
    }
  }

  /** An order that brings fame: a challenge, a gift, or a walk in disguise. */
  glory(order: GloryOrder) {
    this.world.issue({ type: 'glory', ...order });
    this.sound.play('click');
  }

  private celebrate(feat: Omit<Feat, 'id'>) {
    this.sound.play('good');
    this.sound.play('clap');
    useHud.setState((s) => ({ feats: [...s.feats, { ...feat, id: ++this.cheered.count }].slice(-3) }));
  }

  /** The camera glides to a place, until the player moves it. */
  private flight: { x: number; z: number; t: number; at: { x: number; z: number } } | null = null;
  private flyTo({ x, z }: { x: number; z: number }) {
    this.following = null;
    this.flight = { x, z, t: 0, at: { x: this.rig.target.x, z: this.rig.target.z } };
  }

  private fly(dt: number) {
    const f = this.flight;
    if (!f) return;
    const { target } = this.rig;
    if (this.king.on || Math.hypot(target.x - f.at.x, target.z - f.at.z) > 0.01 || Math.hypot(f.x - target.x, f.z - target.z) < 0.15) {
      this.flight = null;
      return;
    }
    const k = 1 - Math.exp(-dt * 2.6);
    this.rig.lookAt(target.x + (f.x - target.x) * k, target.z + (f.z - target.z) * k);
    f.at = { x: target.x, z: target.z };
  }

  // ---- Festival games ------------------------------------------------------------------

  openGames(open: boolean) {
    if (open) {
      this.stopPlacing();
      this.king.letGo();
    }
    useHud.setState({ gamesOpen: open, ...(open && { book: null, agesOpen: false, partnersOpen: false }) });
    this.sound.play('click');
  }

  startContest(kind: Contests) {
    const { open } = this.world.games.state;
    if (!open || open.played.includes(kind) || this.contest) return;
    useHud.setState({ gamesOpen: false });
    if (!this.king.on) this.playKing(true);
    else this.king.grip();
    const contest = new Contest(kind, { world: this.world, rig: this.rig, ground: this.ground, sound: this.sound, materials: this.buildings.materials });
    if (!contest.fits) {
      contest.dispose();
      this.world.notify('There is no way around the village that is wide enough for a race.', 'info');
      return;
    }
    this.contest = this.king.contest = contest;
    this.king.release();
    this.scene.add(contest.group);
    if (this.speed !== 1) this.setSpeed(1);
  }

  /** The mark and the field of the wrestlers, for the page. */
  get grip() {
    return this.contest?.bar;
  }

  /** Back to the village, with the prize or without. */
  endContest() {
    this.contest?.dispose();
    this.contest = this.king.contest = null;
    this.pushHud();
  }

  /** The chain of goals, or those of a historic place first. */
  private goals() {
    return this.world.goals.open.map((g) => ({ ...g, done: false }));
  }

  private resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height);
    this.rig.camera.aspect = width / height;
    this.rig.camera.updateProjectionMatrix();
  }

  private bindInput() {
    const canvas = this.renderer.domElement;
    const { signal } = this.listeners;
    this.king.bind(signal, () => this.held);

    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    canvas.addEventListener('pointerdown', (e) => {
      // A touch on the map puts away what lies open over it on a small screen.
      if (useHud.getState().sheet) useHud.setState({ sheet: null });
      if (this.king.gripped) {
        this.king.press(e.button);
        return;
      }
      const p = this.localPoint(e);
      if (e.pointerType !== 'mouse') {
        canvas.setPointerCapture(e.pointerId);
        this.touch.down(e.pointerId, p);
        return;
      }
      this.pointer = p;
      if (useHud.getState().quartering && (e.button === 0 || e.button === 2)) {
        if (e.button === 0) this.quarterAt(p);
        else this.startQuarter(null);
      } else if (useHud.getState().patrolling && (e.button === 0 || e.button === 2)) {
        if (e.button === 0) this.patrolTo(p);
        else this.startPatrol(false);
      } else if (this.placing && (e.button === 0 || e.button === 2)) {
        if (e.button === 0 && isLine(this.placing)) {
          canvas.setPointerCapture(e.pointerId);
          this.lineStart = this.ghostTile(this.placing);
        } else if (e.button === 0) this.placeBuilding(e.shiftKey);
        else this.stopPlacing();
      } else if (e.button === 0) {
        canvas.setPointerCapture(e.pointerId);
        this.drag = { ...p, active: false };
      } else if (e.button === 2) {
        this.order(p);
      }
    }, { signal });
    // Browsers allow sound only after the player has clicked or pressed something.
    window.addEventListener('pointerdown', (e) => {
      this.sound.wake();
      const touch = e.pointerType !== 'mouse';
      if (useHud.getState().touch !== touch) useHud.setState({ touch, boxing: false });
    }, { signal, capture: true });
    window.addEventListener('keydown', () => this.sound.wake(), { signal, capture: true });
    window.addEventListener('pointermove', (e) => {
      if (this.king.gripped) return;
      const p = this.localPoint(e);
      if (e.pointerType !== 'mouse') {
        this.rig.pointer = null;
        this.touch.move(e.pointerId, p);
        return;
      }
      this.pointer = p;
      this.rig.pointer = this.held ? null : p;
      if (!this.drag) return;
      if (Math.hypot(p.x - this.drag.x, p.y - this.drag.y) > DRAG_THRESHOLD) this.drag.active = true;
      if (this.drag.active) this.drawBox(this.drag, p);
    }, { signal });
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') {
        this.touch.up(e.pointerId, this.localPoint(e));
        return;
      }
      if (e.button === 0 && this.lineStart) {
        this.pointer = this.localPoint(e);
        this.placeWall(e.shiftKey);
        return;
      }
      if (e.button !== 0 || !this.drag) return;
      const p = this.localPoint(e);
      if (this.drag.active) this.selectBox(this.drag, p, e.shiftKey);
      else this.selectPoint(p.x, p.y, e.shiftKey);
      this.cancelDrag();
    }, { signal });
    canvas.addEventListener('pointercancel', () => this.cancelDrag(), { signal });
    // Two quick taps are seen by `tap`: they may as well be two orders.
    canvas.addEventListener('dblclick', () => useHud.getState().touch || this.selectVisible(), { signal });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.rig.zoom(e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY);
    }, { signal, passive: false });

    document.documentElement.addEventListener('pointerleave', () => (this.rig.pointer = null), { signal });
    // Closing or leaving the page: the last chance to save.
    window.addEventListener('pagehide', () => this.save(), { signal });
    document.addEventListener('visibilitychange', () => document.hidden && this.save(), { signal });
    window.addEventListener('blur', () => {
      this.rig.releaseAll();
      this.king.release();
      this.cancelDrag();
    }, { signal });
    window.addEventListener('keyup', (e) => this.rig.setKey(e.code, false), { signal });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.held) {
        if (e.code !== 'Escape') return;
        if (useHud.getState().travelling) this.king.travel(false);
        else if (useHud.getState().chapter) this.closeChapter();
        else if (useHud.getState().moment) this.closeMoment();
        else this.closeMenu();
        return;
      }
      if (e.code === 'KeyQ') {
        if (!e.repeat) this.playKing(!this.king.on);
      } else if (this.king.on && this.king.key(e)) return;
      else if (CameraRig.isPanKey(e.code)) {
        e.preventDefault();
        this.rig.setKey(e.code, true);
      } else if (e.code === 'KeyH') this.goHome();
      else if (e.code === 'KeyX') this.stopSelected();
      else if (e.code === 'KeyE') this.selectAll();
      else if (e.code === 'KeyG') this.selectGuards();
      else if (e.code === 'KeyC') {
        this.king.letGo();
        useHud.setState((s) => ({ agesOpen: !s.agesOpen, partnersOpen: false, book: null }));
      }
      else if (e.code === 'KeyB') this.openCategory(useHud.getState().category ? null : 'homes');
      else if (e.code === 'KeyF') this.holdSelected();
      else if (e.code === 'KeyP') this.startPatrol();
      else if (e.code === 'KeyV') this.setOverlay(OVERLAY_ORDER[(OVERLAY_ORDER.indexOf(useHud.getState().overlay) + 1) % OVERLAY_ORDER.length]);
      else if (e.code === 'KeyZ') this.setWholeMap(!useHud.getState().wholeMap);
      else if (BOOK_KEYS[e.code]) this.openBook(useHud.getState().book === BOOK_KEYS[e.code] ? null : BOOK_KEYS[e.code]);
      else if (e.code === 'KeyM') this.toggleSound();
      else if (e.code === 'KeyT') this.train();
      else if (e.code === 'KeyU') this.upgrade();
      else if (e.code === 'KeyR' && !e.repeat) this.toggleAuto();
      else if (e.code === 'Period') this.nextIdle();
      else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (!e.repeat) this.setSpeed(this.speed ? 0 : 1);
      } else if (/^Digit\d$/.test(e.code)) {
        // With a group open, a number picks a building from it. Otherwise it opens a group.
        const { category } = useHud.getState();
        const i = (Number(e.code[5]) + 9) % 10;
        if (category) {
          const kind = (BUILD_MENUS[category] as readonly BuildingKind[])[i];
          if (kind) this.startPlacing(kind);
        } else {
          const name = (Object.keys(BUILD_MENUS) as BuildMenuName[])[i];
          if (name) this.openCategory(name);
        }
      } else if (e.code === 'Escape') {
        if (useHud.getState().quartering) {
          this.startQuarter(null);
          return;
        }
        if (useHud.getState().patrolling) {
          this.startPatrol(false);
          return;
        }
        if (this.contest) {
          this.endContest();
          return;
        }
        if (useHud.getState().gamesOpen) {
          this.openGames(false);
          return;
        }
        if (useHud.getState().book) {
          this.openBook(null);
          return;
        }
        if (useHud.getState().partnersOpen) {
          this.showPartners(false);
          return;
        }
        if (useHud.getState().agesOpen) {
          useHud.setState({ agesOpen: false });
          return;
        }
        if (this.placing) {
          this.stopPlacing();
          return;
        }
        if (!this.selected.size && !this.inspected) {
          if (useHud.getState().category) this.openCategory(null);
          else this.openMenu('story');
          return;
        }
        this.selected.clear();
        this.inspected = null;
        this.pushHud();
      }
    }, { signal });
  }

  private fingers(): TouchPlay {
    return new TouchPlay({
      rig: {
        drag: (right, down, height) => {
          this.king.looked();
          this.rig.drag(right, down, height);
        },
        pinch: (...change) => this.rig.pinch(...change),
      },
      size: () => ({ width: this.host.clientWidth, height: this.host.clientHeight }),
      hold: (p) => {
        if (useHud.getState().boxing) return 'box';
        if (!this.placing) return 'view';
        if (isLine(this.placing)) {
          this.pointer = p;
          this.lineStart = this.ghostTile(this.placing);
          return 'line';
        }
        const ghost = this.pointer && this.ground.pick(this.rayAt(this.pointer));
        const finger = this.ground.pick(this.rayAt(p));
        const { w, d } = BUILDINGS[this.placing];
        if (!ghost || !finger || Math.hypot(ghost.x - finger.x, ghost.z - finger.z) > Math.max(w, d) / 2 + 1) return 'view';
        this.grasp = { x: this.pointer!.x - p.x, y: this.pointer!.y - p.y };
        return 'ghost';
      },
      moved: (hold, from, p) => {
        if (hold === 'box') this.drawBox(from, p);
        else this.pointer = hold === 'ghost' ? { x: p.x + this.grasp.x, y: p.y + this.grasp.y } : p;
      },
      drop: (hold, from, p) => {
        if (hold === 'line') this.placeWall(false);
        if (hold !== 'box') return;
        this.box.hidden = true;
        this.selectBox(from, p, false);
        if (this.selected.size) useHud.setState({ boxing: false });
      },
      tap: (p) => this.tap(p),
      cancel: () => {
        this.lineStart = null;
        this.box.hidden = true;
      },
    });
  }

  /** One finger does what two mouse buttons do: it chooses, and once people are chosen it tells them what to do. */
  private tap(p: Pixel) {
    const { quartering, patrolling } = useHud.getState();
    if (quartering) this.quarterAt(p);
    else if (patrolling) this.patrolTo(p);
    // In a fight a thumb often lands beside its button. What he stands before has a button of its own.
    else if (this.king.on && useHud.getState().small && !this.placing && !this.selected.size) return;
    else if (this.placing) {
      this.pointer = p;
      if (isLine(this.placing)) this.placeWall(false);
    } else {
      // With people chosen, a tap close to somebody is more often meant for the tree beside them.
      const { id } = this.unitAt(p, this.selected.size ? FINGER / 2 : FINGER);
      const twice = id !== null && id === this.tapped.id && performance.now() - this.tapped.at < DOUBLE_TAP;
      this.tapped = { id: id ?? -1, at: performance.now() };
      if (twice) this.selectVisible();
      else if (!this.selected.size) this.selectPoint(p.x, p.y, false, FINGER);
      else if (this.raiderAt(p) !== null) this.order(p);
      else if (id !== null || this.onlyToLook(p)) this.selectPoint(p.x, p.y, false, FINGER / 2);
      else this.order(this.nearTarget(p));
    }
  }

  /** Whether a tap here opens a card although people are chosen: a building where they have nothing to do, or another city. */
  private onlyToLook(p: Pixel): boolean {
    const target = this.targetAt(p);
    if (target?.type !== 'building') return !target && this.cityAt(p) !== null;
    const b = this.world.buildings.get(target.id)!;
    if (b.kind === 'bridge' || isLow(b.kind)) return false;
    const villagers = [...this.selected].some((id) => this.world.getUnit(id)?.kind === 'villager');
    return !villagers || !(b.fire || b.progress < 1 || b.hp < 100 || isField(b.kind) || isWorkshop(b.kind));
  }

  /** The point itself, or a tree, rock or animal right beside it. */
  private nearTarget(p: Pixel): Pixel {
    if (this.targetAt(p)) return p;
    const step = FINGER * 0.6;
    const around = [[0, -step], [step, 0], [-step, 0], [0, step]].map(([x, y]) => ({ x: p.x + x, y: p.y + y }));
    return around.find((q) => ['node', 'animal'].includes(this.targetAt(q)?.type ?? '')) ?? p;
  }

  private cancelDrag() {
    this.touch.reset();
    if (useHud.getState().boxing) useHud.setState({ boxing: false });
    this.drag = null;
    this.box.hidden = true;
  }

  private localPoint(e: PointerEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private drawBox(a: { x: number; y: number }, b: { x: number; y: number }) {
    this.box.hidden = false;
    this.box.style.left = `${Math.min(a.x, b.x)}px`;
    this.box.style.top = `${Math.min(a.y, b.y)}px`;
    this.box.style.width = `${Math.abs(a.x - b.x)}px`;
    this.box.style.height = `${Math.abs(a.y - b.y)}px`;
  }

  /** Where a unit's chest appears on screen, in pixels. */
  screenPosition(id: number, view = this.view): Pixel | null {
    const pose = view.position(id);
    if (!pose) return null;
    const v = new THREE.Vector3(pose.x, pose.y + 0.5, pose.z).project(this.rig.camera);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * this.host.clientWidth, y: ((1 - v.y) / 2) * this.host.clientHeight };
  }

  /** The villager or soldier closest to a point on screen, and how far away. `least` is the reach when everybody looks small. */
  private unitAt({ x, y }: Pixel, least: number): { id: number | null; away: number } {
    let id: number | null = null;
    let away = THREE.MathUtils.clamp(this.rig.pixelsPerTile(this.host.clientHeight) * 0.5, least, 60);
    for (const u of this.world.units) {
      const p = this.screenPosition(u.id);
      const d = p ? Math.hypot(p.x - x, p.y - y) : Infinity;
      if (d < away) [id, away] = [u.id, d];
    }
    return { id, away };
  }

  private selectPoint(x: number, y: number, add: boolean, least = 12) {
    let { id: best, away: bestDist } = this.unitAt({ x, y }, least);
    // Children are chosen one at a time, only to look at them.
    let child: number | null = null;
    if (!add) {
      for (const c of this.world.people.state.children) {
        const p = c.indoors ? null : this.screenPosition(c.id);
        const d = p ? Math.hypot(p.x - x, p.y - y) : Infinity;
        if (d < bestDist * 0.9) [child, bestDist] = [c.id, d];
      }
    }
    // A click on the king: go on as him.
    const crowned = this.king.on ? null : this.screenPosition(KING_ID);
    if (!add && crowned && Math.hypot(crowned.x - x, crowned.y - y) < bestDist * 0.9) {
      this.playKing(true);
      return;
    }
    if (!add) this.selected.clear();
    this.child = child;
    if (child !== null) {
      this.inspected = null;
      this.pushHud();
      return;
    }
    if (best !== null) {
      if (add && this.selected.has(best)) this.selected.delete(best);
      else this.selected.add(best);
    }
    this.inspected = null;
    if (best === null && !add) {
      const cart = this.caravan.bounds(new THREE.Box3());
      const yard = this.world.tradingYard();
      if (cart && yard && this.rayAt({ x, y }).intersectsBox(cart)) this.inspected = { type: 'building', id: yard.id };
      else this.inspected = this.targetAt({ x, y });
      const city = !this.inspected && this.cityAt({ x, y });
      if (city) this.openBook('cities', city);
      if (this.inspected?.type === 'animal') {
        const a = this.world.wildlife.animals.get(this.inspected.id)!;
        if (!a.dead) this.sound.voice(a.kind);
      }
    }
    this.pushHud();
  }

  private selectBox(a: { x: number; y: number }, b: { x: number; y: number }, add: boolean) {
    if (!add) this.selected.clear();
    for (const u of this.world.units) {
      const p = this.screenPosition(u.id);
      if (
        p &&
        p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
        p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
      ) {
        this.selected.add(u.id);
      }
    }
    this.inspected = null;
    this.pushHud();
  }

  private selectVisible() {
    // The first click of the pair already picked a unit; on empty ground there is nothing to extend.
    if (!this.selected.size) return;
    this.selectBox({ x: 0, y: 0 }, { x: this.host.clientWidth, y: this.host.clientHeight }, true);
  }

  private rayAt(p: Pixel): THREE.Ray {
    const ndc = new THREE.Vector2((p.x / this.host.clientWidth) * 2 - 1, 1 - (p.y / this.host.clientHeight) * 2);
    const caster = new THREE.Raycaster();
    caster.setFromCamera(ndc, this.rig.camera);
    return caster.ray;
  }

  /** The building, resource or animal under a point on screen, nearest to the camera first. */
  private targetAt(p: Pixel): Target | null {
    const ray = this.rayAt(p);
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    let best: Target | null = null;
    let bestDist = Infinity;
    const test = (type: Target['type'], id: number) => {
      if (!ray.intersectBox(box, hit)) return;
      const d = hit.distanceTo(ray.origin);
      if (d < bestDist) {
        best = { type, id };
        bestDist = d;
      }
    };
    // From the ground, whatever stands under the pointer is nearer than the land behind it.
    const low = !!this.rig.eye;
    const ground = low ? this.rig.focus : this.ground.pick(ray) ?? this.rig.target;
    const known = (at: { x: number; z: number }) => this.world.fog.knows(at.x, at.z);
    for (const [, nodes] of this.world.plotsNear(ground.x, ground.z, low ? 26 : 6)) {
      for (const n of nodes) {
        if (!known(n)) continue;
        this.nodes.bounds(n, box);
        test('node', n.id);
      }
    }
    for (const a of this.world.wildlife.animals.values()) {
      if (!known(a)) continue;
      this.animals.bounds(a, box);
      test('animal', a.id);
    }
    for (const b of this.world.buildings.values()) {
      this.buildings.bounds(b, box);
      test('building', b.id);
    }
    return best;
  }

  /** The other city that owns the building under a point on screen. */
  private cityAt(p: Pixel): number | null {
    const c = this.rivals.city;
    if (!c?.met) return null;
    const ray = this.rayAt(p);
    const box = new THREE.Box3();
    for (const b of this.rivals.town.buildings.values()) if (ray.intersectsBox(this.buildings.bounds(b, box))) return c.id;
    return null;
  }

  private placeBuilding(keepGoing: boolean) {
    const kind = this.placing!;
    const tile = this.ghostTile(kind);
    if (!tile || this.world.placementProblem(kind, tile.x, tile.z)) return;
    this.world.issue({ type: 'build', unitIds: [...this.selected], kind, ...tile });
    this.sound.play('place');
    if (!keepGoing) this.stopPlacing();
  }

  private placeWall(keepGoing: boolean) {
    const kind = this.placing;
    const end = kind && this.ghostTile(kind);
    const start = this.lineStart;
    this.lineStart = null;
    if (!kind || !start || !end) return;
    const unitIds = [...this.selected];
    for (const t of wallLine(start, end)) this.world.issue({ type: 'build', unitIds, kind, ...t });
    this.sound.play('place');
    // A single click adds one block and lets the player go on; a line is usually finished.
    if (!keepGoing && (start.x !== end.x || start.z !== end.z)) this.stopPlacing();
  }

  /** The raider drawn closest to a point on screen, within reach of a sloppy click. */
  private raiderAt(p: Pixel): number | null {
    let best: number | null = null;
    let bestDist = THREE.MathUtils.clamp(this.rig.pixelsPerTile(this.host.clientHeight) * 0.7, 16, 70);
    for (const r of this.world.raids.state.raiders) {
      const at = this.screenPosition(r.id, this.raiderView);
      const d = at ? Math.hypot(at.x - p.x, at.y - p.y) : Infinity;
      if (d < bestDist) {
        best = r.id;
        bestDist = d;
      }
    }
    return best;
  }

  private order(p: Pixel) {
    if (!this.selected.size) return;
    const unitIds = [...this.selected];
    const raider = this.raiderAt(p);
    if (raider !== null) {
      this.world.issue({ type: 'attack', unitIds, id: raider });
      const { x, z } = this.raiderView.position(raider)!;
      this.showMarker(x, z);
      return;
    }
    this.sound.play('click');
    const target = this.targetAt(p);
    const hit = this.ground.pick(this.rayAt(p));
    const crossing = target?.type === 'building' ? this.world.buildings.get(target.id) : undefined;
    if (target && !(crossing && (crossing.kind === 'bridge' || isLow(crossing.kind)) && crossing.progress >= 1 && (crossing.hp >= 100 || crossing.kind === 'canal'))) {
      this.world.issue({ type: 'work', unitIds, target: target.type, id: target.id });
      const box = this.boundsOf(target)!;
      this.showMarker((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
    } else if (hit) {
      this.world.issue({ type: 'move', unitIds, x: hit.x, z: hit.z });
      this.showMarker(hit.x, hit.z);
    }
  }

  private showMarker(x: number, z: number) {
    this.marker.position.set(x, this.ground.heightAt(x, z) + 0.05, z);
    this.markerAge = 0;
  }
}

/** Tiles from a to b, along one axis and then the other, so the wall has no diagonal gaps. */
function wallLine(a: { x: number; z: number }, b: { x: number; z: number }) {
  const tiles = [{ ...a }];
  const at = { ...a };
  const alongX = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
  for (const axis of alongX ? (['x', 'z'] as const) : (['z', 'x'] as const)) {
    while (at[axis] !== b[axis]) {
      at[axis] += Math.sign(b[axis] - at[axis]);
      tiles.push({ ...at });
    }
  }
  return tiles;
}

const byPartner = <T,>(get: (name: PartnerName) => T) => Object.fromEntries((Object.keys(PARTNERS) as PartnerName[]).map((name) => [name, get(name)])) as Record<PartnerName, T>;

const REST = { type: 'idle' as const };

/** "Archer", or "2 villagers, 3 spearmen". */
function roster(units: Unit[]): string {
  if (units.length === 1) return FIGHTERS[units[0].kind].name;
  const counts = new Map<FighterKind, number>();
  for (const u of units) counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${n === 1 ? FIGHTERS[kind].name.toLowerCase() : FIGHTERS[kind].plural}`).join(', ');
}

/** A short line on what the selected villagers are up to. */
function describe(units: Unit[], world: World): string {
  const counts = new Map<string, number>();
  for (const u of units) {
    const { task } = u;
    let text = u.kind === 'villager' ? 'Idle' : u.hold ? 'Holding this place' : u.patrol ? 'On patrol' : 'On guard';
    if (u.dropId !== null || task.type === 'deliver') text = 'Carrying goods home';
    else if (task.type === 'attack') text = 'Fighting';
    else if (task.type === 'move') text = u.patrol ? 'On patrol' : 'Walking';
    else if (task.type === 'gather') {
      text = GATHERING[task.kind];
    } else if (task.type === 'hunt') {
      text = world.wildlife.animals.get(task.id)?.dead ? 'Collecting meat' : 'Hunting';
    } else if (task.type === 'farm') {
      const field = world.buildings.get(task.id);
      const there = field && !u.path.length && distanceTo(field, u.x, u.z) < 0.5;
      const stage = field?.crop?.stage;
      text = there && !u.working
        ? stage === 'grow' ? 'Waiting for the crop to grow' : 'Waiting for the flood to pass'
        : u.ploughing ? 'Ploughing with oxen' : stage === 'sow' ? 'Sowing' : stage === 'ripe' ? 'Harvesting' : 'Farming';
    } else if (task.type === 'craft') {
      const shop = world.buildings.get(task.id);
      if (shop?.kind === 'dock') text = !u.working && u.path.length ? 'Walking to the landing' : world.fleet.count(shop, 'fishing') ? 'Working with the boats' : 'Waiting for a fishing boat';
      else if (shop?.kind === 'healer') text = u.patient === undefined ? 'Grinding herbs' : u.working ? 'Healing' : 'On the way to someone who is ill';
      else if (shop?.kind === 'market') text = !u.working && !u.path.length ? 'Waiting for goods to sell' : 'Selling at the market';
      else text = !u.working && !u.path.length ? 'Waiting for materials' : ((shop && RECIPES[shop.kind]?.doing) ?? 'Working');
    }
    else if (task.type === 'build') text = 'Building';
    else if (task.type === 'douse') text = u.pail ? 'Carrying water to the fire' : 'Fetching water for the fire';
    else if (task.type === 'drill') text = world.buildings.get(task.id)?.kind === 'drillYard' ? 'Drilling on the training ground' : 'Drilling in the camp';
    else if (task.type === 'feast') text = 'At the feast';
    else if (task.type === 'serve') {
      const office = world.court.officeOf(u.id);
      text = office ? `On duty as ${OFFICES[office].title}` : 'At the court';
    }
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, n]) => (units.length > 1 ? `${n} ${text.toLowerCase()}` : text)).join(', ');
}
