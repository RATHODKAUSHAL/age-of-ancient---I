import * as THREE from 'three';
import type { TrackName } from './audio/Music';
import { type Channel, type Effect, type Place, Sound } from './audio/Sound';
import { AnimalView } from './render/AnimalView';
import { CameraRig } from './render/CameraRig';
import { BuildingView, Ghost } from './render/BuildingView';
import { BoatView, secondsLeft } from './render/BoatView';
import { CaravanView } from './render/CaravanView';
import { MinimapView } from './render/MinimapView';
import { Mountains } from './render/Mountains';
import { NodeView } from './render/NodeView';
import { OxenView } from './render/OxenView';
import { Ground, Meadow } from './render/scenery';
import { Sky } from './render/Sky';
import { type ToolKind, UnitView } from './render/UnitView';
import { ShotView } from './render/WarView';
import type { Age, Difficulty, TechName } from './sim/ages';
import { ANIMALS, type BoatKind, BUILD_MENUS, type BuildMenuName, type BuildingKind, BUILDINGS, FIGHTERS, type FighterKind, isLine, isLow, isStreet, isWall, PARTNERS, type PartnerName, CROPS, type GuardKind, type NodeKind, NODES, RECIPES, type Resource, shortOf } from './sim/defs';
import { hourOf, seasonAt } from './sim/climate';
import { CORE_OFFSET, Terrain } from './sim/map';
import type { SiteId } from './sim/sites';
import { catchOf } from './sim/wildlife';
import { type Graphics, type SavedGame, writeSave, writeSetting } from './storage';
import { loadTextures } from './render/photoTextures';
import { distanceTo, isField, TICKS_PER_SECOND, type SellRule, type Unit, type WorkTarget, World } from './sim/world';
import { CHAPTERS } from './story/chapters';
import { SITES } from './story/sites';
import { iconUrl } from './ui/icons';
import { Tutorial } from './tutorial';
import { type MenuPage, preferences, pushHudState, useHud } from './ui/store';

const TICK = 1 / TICKS_PER_SECOND;
const DRAG_THRESHOLD = 5;
const MARKER_SECONDS = 0.6;
const MAX_UNITS = 600;
const AUTOSAVE_SECONDS = 15;
/** Quiet time between two chapters of the story. */
const CHAPTER_GAP = 15;
const NOBODY = new Set<number>();
/** Stand in for the men who drive the carts. They are only drawn. */
const DRIVER = 999_999;
export const SPEEDS = [0, 1, 2, 4];

type Target = { type: WorkTarget; id: number };
const GATHERING: Record<NodeKind, string> = {
  tree: 'Cutting wood', bush: 'Picking jujube', stone: 'Breaking stone', clay: 'Digging clay', copper: 'Mining copper', gold: 'Mining gold',
};
const STROKES: Record<ToolKind, Effect> = {
  axe: 'chop', pick: 'pick', shovel: 'dig', hoe: 'dig', hammer: 'hammer', basket: 'rustle',
  spear: 'throw', sword: 'clash', bow: 'throw', sling: 'throw', knife: 'clash', club: 'clash', sickle: 'rustle',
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
  private shotView: ShotView;
  /** Where a line of wall begins, while the button is held. */
  private lineStart: { x: number; z: number } | null = null;
  private nodes: NodeView;
  private buildings: BuildingView;
  private ghost: Ghost;
  private outline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  /** The building or resource being inspected, when no villagers are selected. */
  private inspected: Target | null = null;
  private placing: BuildingKind | null = null;
  private pointer: Pixel | null = null;
  private speed = 1;
  private shadowFrame = 0;
  private shadowRest = 2;
  private lastIdle = 0;
  private reached: Set<string>;
  private caravan: CaravanView;
  /** The village's own carts on their way to trade partners. */
  private carts: CaravanView[];
  private boats: BoatView;
  private saveTimer = 0;
  private savedTick = -1;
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
  private hudTimer = 0;
  private frames = 0;
  private frameTime = 0;

  constructor(
    private host: HTMLElement,
    private options: GameOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.world = options.saved ? World.load(options.saved.world) : new World(options.seed, options.villagers, undefined, options.site, options.difficulty);
    this.seenAge = this.world.progress.state.age;
    this.seenWon = this.world.progress.state.won;
    this.reached = new Set(options.saved?.goals);
    this.rig = new CameraRig(this.world.map.size);
    this.minimap = new MinimapView(this.world, this.rig);
    // An older village keeps growing without being told what it already did.
    this.told = new Set(options.saved ? (options.saved.story ?? CHAPTERS.filter((c) => c.when(this.world)).map((c) => c.id)) : []);

    this.scene.background = new THREE.Color('#4a4029');
    this.sky = new Sky(this.world.seed);
    this.sky.onThunder = () => this.sound.play('thunder');
    this.scene.fog = this.sky.fog;

    this.ground = new Ground(this.world.map);
    this.view = new UnitView(MAX_UNITS, this.ground, true);
    this.raiderView = new UnitView(60, this.ground, false);
    this.shotView = new ShotView(this.ground);
    this.nodes = new NodeView(this.world, this.ground);
    this.buildings = new BuildingView(this.world, this.ground);
    this.thumbnails = this.buildings.thumbnails(this.renderer);
    this.animals = new AnimalView(this.ground);
    this.meadow = new Meadow(this.world.map, this.ground);
    const stroke: UnitView['onStroke'] = (u, tool) => this.sound.play(tool ? STROKES[tool] : 'dig', this.placeOf(u.x, u.z));
    this.view.onStroke = stroke;
    this.raiderView.onStroke = stroke;
    this.view.stageOf = (id) => this.world.buildings.get(id)?.crop?.stage;
    this.oxen = new OxenView(this.ground);
    this.nodes.onFall = (n) => this.sound.play('fall', this.placeOf(n.x, n.z));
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
    this.scene.add(
      this.sky.group,
      this.oxen.group,
      this.ground.group,
      new Mountains(this.world.map, this.ground).group,
      this.meadow.group,
      this.nodes.group,
      this.animals.group,
      this.buildings.group,
      this.view.group,
      this.caravan.group,
      ...this.carts.map((c) => c.group),
      this.boats.group,
      this.raiderView.group,
      this.shotView.mesh,
      this.ghost.mesh,
      this.outline,
      this.marker,
    );

    this.box.className = 'selection-box';
    this.box.hidden = true;
    this.renderer.domElement.className = 'game-canvas';
    this.tag.className = 'object-tag';
    this.tag.hidden = true;
    host.append(this.renderer.domElement, this.box, this.tag);
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(host);
    this.resize();
    if (options.saved) {
      // The first map was smaller, and now lies in the middle of this one.
      const moved = options.saved.world.size ? 0 : CORE_OFFSET;
      this.rig.lookAt(options.saved.camera.x + moved, options.saved.camera.z + moved);
    }
    else this.goHome();
    this.lastView.set(this.rig.target.x, this.rig.zoomed, this.rig.target.z);
    const choices = preferences();
    this.sky.dayAndNight = choices.dayAndNight;
    this.sky.weather = choices.weather;
    this.applyGraphics(choices.graphics);
    useHud.setState({ ...choices, menu: null, chapter: null, told: [...this.told], place: this.world.site ?? 'valley', category: null, partnersOpen: false });
    useHud.setState({ saving: options.autosave ? 'on' : 'off' });
    this.bindInput();
    this.pushHud();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  dispose() {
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
    this.buildings.dispose();
    this.ground.dispose();
    this.view.dispose();
    this.raiderView.dispose();
    this.animals.dispose();
    this.sound.dispose();
    this.oxen.dispose();
    this.sky.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.box.remove();
    this.tag.remove();
  }

  goHome() {
    const { spawn } = this.world.map;
    this.rig.lookAt(spawn.x + 2, spawn.z + 1);
  }

  /** Store the village in this browser. Does nothing if no time has passed since the last save. */
  save() {
    this.saveTimer = 0;
    if (!this.options.autosave || this.world.tick === this.savedTick) return;
    const { x, z } = this.rig.target;
    const ok = writeSave(
      { world: this.world.save(), goals: [...this.reached], camera: { x, z }, story: [...this.told] },
      { people: this.world.units.length, tick: this.world.tick, at: Date.now(), done: [...this.reached] },
    );
    if (ok) this.savedTick = this.world.tick;
    useHud.setState({ saving: ok ? 'on' : 'failed' });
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
    this.sky.setShadowSize(shadow);
    this.ground.setGraphics(graphics);
    this.meadow.setGraphics(graphics);
    this.buildings.setGraphics(graphics);
  }

  /** The game waits while the menu or a page is open. */
  private get held(): boolean {
    const { menu, chapter, moment } = useHud.getState();
    return menu !== null || chapter !== null || moment !== null;
  }

  openMenu(page: MenuPage) {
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
    if (this.placing) this.stopPlacing();
    this.rig.releaseAll();
    this.cancelDrag();
    if (next !== 'lost') this.sound.play('good');
    useHud.setState({ moment: next, agesOpen: false, partnersOpen: false });
  }

  /** Opens the next chapter once the village has earned it, but never in the middle of something. */
  private tellStory() {
    const { menu, chapter, moment, storyOn } = useHud.getState();
    if (!this.options.autosave || !storyOn || menu || chapter || moment || this.chapterWait > 0) return;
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
    // The camera looks along the map's diagonal.
    const across = (dx + dz) * Math.SQRT1_2;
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

  /** Opens the map of trade partners, at one of its routes, or closes it. */
  showPartners(open: boolean, partner = useHud.getState().partner) {
    if (open && !useHud.getState().partnersOpen) {
      this.stopPlacing();
      this.rig.releaseAll();
      useHud.setState({ agesOpen: false });
    }
    useHud.setState({ partnersOpen: open, partner });
    this.sound.play('click');
  }

  sendGoods(partner: PartnerName, give: Resource, amount: number, get: Resource) {
    this.world.issue({ type: 'send', partner, give, amount, get });
    this.sound.play('coins');
  }

  setRule(rule: SellRule | null) {
    if (this.inspected?.type === 'building') this.world.issue({ type: 'rule', id: this.inspected.id, rule });
    this.sound.play('click');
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
    this.selected.clear();
    this.inspected = null;
    this.pushHud();
  }

  /** Opens one group of buildings, or closes it. */
  openCategory(category: BuildMenuName | null) {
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
    const at = raiders[0] ?? from;
    if (at) this.rig.lookAt(at.x, at.z);
  }

  stopSelected() {
    this.world.issue({ type: 'stop', unitIds: [...this.selected] });
  }

  startPlacing(kind: BuildingKind) {
    if (!this.world.canAfford(BUILDINGS[kind].cost) || !this.world.progress.canBuild(kind)) return;
    // Building needs hands: without a selection, call the idle villagers, or else the nearest one.
    if (![...this.selected].some((id) => this.world.getUnit(id)?.kind === 'villager')) {
      const villagers = this.world.units.filter((u) => u.kind === 'villager');
      const idle = villagers.filter((u) => u.task.type === 'idle');
      const { target } = this.rig;
      const away = (u: Unit) => Math.hypot(u.x - target.x, u.z - target.z);
      const crew = idle.length ? idle : villagers.sort((a, b) => away(a) - away(b)).slice(0, 1);
      for (const u of crew) this.selected.add(u.id);
    }
    this.inspected = null;
    this.sound.play('click');
    this.placing = kind;
    this.pushHud();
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

  makeTools() {
    this.world.issue({ type: 'tools' });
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

  private frame(now: number) {
    // Cap the step so a background tab resumes calmly instead of fast-forwarding.
    const dt = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;
    const speed = this.held ? 0 : this.speed;
    this.chapterWait -= dt;
    this.accumulator += dt * speed;
    while (this.accumulator >= TICK) {
      this.world.step();
      this.accumulator -= TICK;
    }

    this.rig.update(dt, this.host.clientWidth, this.host.clientHeight);
    const alpha = this.accumulator / TICK;
    // Nothing moves while the game is paused.
    const moving = speed ? dt : 0;
    const { window } = this.rig;
    this.sky.update(this.world.seconds, dt, moving, this.rig);
    this.view.update(this.world.units, this.selected, alpha, moving, this.rig.camera, window);
    this.caravan.update(this.world.caravan, alpha, moving);
    const onLand = this.world.fleet.state.voyages.filter((v) => !v.swims && v.phase !== 'away');
    this.carts.forEach((c, i) => c.update(onLand[i] ?? null, alpha, moving));
    const carts = [this.caravan, ...this.carts].flatMap((c) => c.place ?? []);
    this.raiderView.update([...this.world.raids.state.raiders, ...carts.map((c, i) => this.driver(c, i))], NOBODY, alpha, moving, this.rig.camera, window);
    this.oxen.update(this.world, this.view, carts, moving, window);
    this.animals.update(this.world.wildlife.animals, alpha, moving, window);
    this.meadow.update(this.world.buildings, window);
    this.boats.update(this.world, alpha, moving, window);
    this.ground.dig(this.world.canalsDug);
    this.ground.flow(moving, this.world.flood);
    this.ground.tread(moving, this.world.units, this.world.buildings);
    this.sound.ambience(dt, this.water, speed ? this.sky.wet : 0, this.sky.night);
    this.looked += this.lastView.distanceTo(this.lastView.clone().set(this.rig.target.x, this.rig.zoomed, this.rig.target.z));
    this.lastView.set(this.rig.target.x, this.rig.zoomed, this.rig.target.z);
    this.shotView.update(this.world.raids.shots, dt);
    this.nodes.update(moving, window);
    this.buildings.update(moving, this.sky.night, 0.5 + this.sky.wet * 0.5);
    this.ground.setFlood(this.world.flood);
    this.updateGhost();
    this.updateOutline();
    this.updateTag();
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
    if (!hit) return null;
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
    if (useHud.getState().placingNote !== note) useHud.setState({ placingNote: note });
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
    const y = THREE.MathUtils.clamp(((1 - at.y) / 2) * height, bar.offsetHeight + 50, height - 8);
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
    const x = ((at.x + 1) / 2) * this.host.clientWidth;
    const y = ((1 - at.y) / 2) * this.host.clientHeight;
    this.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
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
    if (this.inspected && !this.boundsOf(this.inspected)) this.inspected = null;
    const b = this.inspected?.type === 'building' ? world.buildings.get(this.inspected.id) : undefined;
    const workers = units.filter((u) => u.kind === 'villager').length;
    if (this.tutorial.update({ world, selectedVillagers: workers, looked: this.looked, agesOpen: useHud.getState().agesOpen })) this.sound.play('good');
    this.listen();
    this.tellMoment();
    this.tellStory();
    const { progress } = world;
    pushHudState({
      stock: { ...world.stock },
      people: world.units.length,
      housing: world.housing,
      idle: world.units.filter((u) => u.kind === 'villager' && u.task.type === 'idle').length,
      guards: world.units.filter((u) => u.kind !== 'villager').length,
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
      doing: describe(units, world),
      building: b
        ? { building: { ...b, crop: b.crop && { ...b.crop } }, workers: world.workersAt(b.id), hasWater: world.hasWater(b), floodZone: world.inFloodZone(b), dry: world.isDry(b), boats: { fishing: world.fleet.count(b, 'fishing'), ship: world.fleet.count(b, 'ship') } }
        : null,
      placing: this.placing,
      notices: world.notices.slice(-4),
      goals: this.goals(),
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

  private goals() {
    const { world } = this;
    const all = [...world.buildings.values()];
    const goal = (text: string, met: boolean) => {
      if (met) this.reached.add(text);
      return { text, done: this.reached.has(text) };
    };
    if (world.site) return SITES[world.site].objectives.map((o) => goal(o.text, o.met(world)));
    return [
      goal('Plant a farm by the river', world.has('farm')),
      goal('Stack 30 bricks', world.stock.bricks >= 30),
      goal('Grow to 12 villagers', world.units.length >= 12),
      goal('Dig 10 tiles of canal', all.filter((b) => b.kind === 'canal' && b.progress >= 1).length >= 10),
      goal('Raise 3 mud-brick houses', all.filter((b) => b.kind === 'house' && b.level >= 2).length >= 3),
      goal('Fire 10 pots', world.stock.pottery >= 10),
      goal('Make 3 trades', world.trades >= 3),
      goal('Become a town', world.progress.state.age >= 2),
      goal('Send your first ship or cart to a trade partner', world.fleet.voyages >= 1),
      goal('Reach 75% happiness with 15 people', world.units.length >= 15 && world.city.state.happiness >= 75),
      goal('Answer 3 requests from afar', world.city.state.answered >= 3),
      goal('Learn 3 new things', world.progress.state.known.length >= 3),
      goal('Lay 20 tiles of street', all.filter((b) => isStreet(b.kind) && b.progress >= 1).length >= 20),
      goal('Weave 10 cloth', world.stock.cloth >= 10),
      goal('Trade with 3 partners', Object.keys(world.fleet.state.trust).length >= 3),
      goal('Raise a courtyard house', all.some((b) => b.level === 3)),
      goal('Become a city', world.progress.state.age >= 3),
      goal('Train 4 soldiers', world.units.filter((u) => u.kind !== 'villager').length >= 4),
      goal('Beat a raid without losing goods', world.raids.state.beaten >= 1),
      goal('Build the Great Bath', world.has('greatBath')),
      goal('Win: a great, rich and happy city', world.progress.state.won !== null),
    ];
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

    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    canvas.addEventListener('pointerdown', (e) => {
      const p = this.localPoint(e);
      this.pointer = p;
      if (this.placing && (e.button === 0 || e.button === 2)) {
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
    window.addEventListener('pointerdown', () => this.sound.wake(), { signal, capture: true });
    window.addEventListener('keydown', () => this.sound.wake(), { signal, capture: true });
    window.addEventListener('pointermove', (e) => {
      const p = this.localPoint(e);
      this.pointer = p;
      this.rig.pointer = e.pointerType === 'mouse' && !this.held ? p : null;
      if (!this.drag) return;
      if (Math.hypot(p.x - this.drag.x, p.y - this.drag.y) > DRAG_THRESHOLD) this.drag.active = true;
      if (this.drag.active) this.drawBox(this.drag, p);
    }, { signal });
    canvas.addEventListener('pointerup', (e) => {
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
    canvas.addEventListener('dblclick', () => this.selectVisible(), { signal });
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
      this.cancelDrag();
    }, { signal });
    window.addEventListener('keyup', (e) => this.rig.setKey(e.code, false), { signal });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.held) {
        if (e.code !== 'Escape') return;
        if (useHud.getState().chapter) this.closeChapter();
        else if (useHud.getState().moment) this.closeMoment();
        else this.closeMenu();
        return;
      }
      if (CameraRig.isPanKey(e.code)) {
        e.preventDefault();
        this.rig.setKey(e.code, true);
      } else if (e.code === 'KeyH') this.goHome();
      else if (e.code === 'KeyX') this.stopSelected();
      else if (e.code === 'KeyE') this.selectAll();
      else if (e.code === 'KeyG') this.selectGuards();
      else if (e.code === 'KeyC') useHud.setState((s) => ({ agesOpen: !s.agesOpen, partnersOpen: false }));
      else if (e.code === 'KeyM') this.toggleSound();
      else if (e.code === 'KeyT') this.train();
      else if (e.code === 'KeyU') this.upgrade();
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

  private cancelDrag() {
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

  private selectPoint(x: number, y: number, add: boolean) {
    const reach = THREE.MathUtils.clamp(this.rig.pixelsPerTile(this.host.clientHeight) * 0.5, 12, 60);
    let best: number | null = null;
    let bestDist = reach;
    for (const u of this.world.units) {
      const p = this.screenPosition(u.id);
      const d = p ? Math.hypot(p.x - x, p.y - y) : Infinity;
      if (d < bestDist) {
        best = u.id;
        bestDist = d;
      }
    }
    if (!add) this.selected.clear();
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
    for (const n of this.world.nodes.values()) {
      this.nodes.bounds(n, box);
      test('node', n.id);
    }
    for (const a of this.world.wildlife.animals.values()) {
      this.animals.bounds(a, box);
      test('animal', a.id);
    }
    for (const b of this.world.buildings.values()) {
      this.buildings.bounds(b, box);
      test('building', b.id);
    }
    return best;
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
    let text = u.kind === 'villager' ? 'Idle' : 'On guard';
    if (u.dropId !== null || task.type === 'deliver') text = 'Carrying goods home';
    else if (task.type === 'attack') text = 'Fighting';
    else if (task.type === 'move') text = 'Walking';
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
      else if (shop?.kind === 'market') text = !u.working && !u.path.length ? 'Waiting for goods to sell' : 'Selling at the market';
      else text = !u.working && !u.path.length ? 'Waiting for materials' : ((shop && RECIPES[shop.kind]?.doing) ?? 'Working');
    }
    else if (task.type === 'build') text = 'Building';
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, n]) => (units.length > 1 ? `${n} ${text.toLowerCase()}` : text)).join(', ');
}
