import { useState } from 'react';
import type { Game } from '../../Game';
import { AGES, ageOf } from '../../sim/ages';
import { BUILD_MENUS, type BuildMenuName, type BuildingKind, BUILDINGS, isLine, MENU_NAMES } from '../../sim/defs';
import { LESSONS } from '../../tutorial';
import { Glyph, type GlyphName } from '../Glyph';
import { learnIconUrl } from '../icons';
import { missing, Price } from '../Price';
import { useHud, useHudFields } from '../store';

const GLYPHS: Record<BuildMenuName, GlyphName> = { homes: 'hut', food: 'grain', crafts: 'tools', trade: 'scales', ways: 'road', defence: 'shield', city: 'hall' };
const GROUPS = Object.keys(BUILD_MENUS) as BuildMenuName[];

/** The buildings in groups, and beside them what the chosen one is and costs. */
export function BuildTray({ game }: { game: Game }) {
  const { category, lesson, placing } = useHudFields('category', 'lesson', 'placing');
  const [looked, setLooked] = useState<BuildingKind | null>(null);
  if (!category) return null;
  const kinds: readonly BuildingKind[] = BUILD_MENUS[category];
  const hint = lesson === null ? undefined : LESSONS[lesson].build;
  const shown = placing ?? (looked && kinds.includes(looked) ? looked : hint && kinds.includes(hint) ? hint : kinds[0]);
  return (
    <section className="tray" aria-label="Build">
      <div className="card groups" role="group" aria-label="Groups of buildings">
        {GROUPS.map((name) => (
          <button key={name} aria-pressed={category === name} className={hint && category !== name && (BUILD_MENUS[name] as BuildingKind[]).includes(hint) ? 'hint' : ''} onClick={() => game.openCategory(name)}><Glyph name={GLYPHS[name]} />{MENU_NAMES[name]}</button>
        ))}
      </div>
      <div className="card shelf">
        <div className="buildings">
          {kinds.map((kind, i) => <BuildCard key={kind} game={game} kind={kind} hotkey={i + 1} hint={kind === hint} onLook={() => setLooked(kind)} />)}
        </div>
        <Chosen game={game} kind={shown} />
      </div>
    </section>
  );
}

/** Why a building cannot be started now, or nothing. */
function useObstacle(kind: BuildingKind): { short: string; locked: boolean } {
  const short = useHud((s) => missing(s.stock, BUILDINGS[kind].cost));
  const locked = useHud((s) => s.age < ageOf(kind));
  return { short, locked };
}

function BuildCard({ game, kind, hotkey, hint, onLook }: { game: Game; kind: BuildingKind; hotkey: number; hint: boolean; onLook: () => void }) {
  const { short, locked } = useObstacle(kind);
  const active = useHud((s) => s.placing === kind);
  const off = !!short || locked;
  return (
    // Not `disabled`: one can still look at a building that is out of reach.
    <button className={`building${off ? ' off' : ''}${hint ? ' hint' : ''}`} aria-pressed={active} aria-disabled={off} title={`${BUILDINGS[kind].name} (${hotkey})`} onMouseEnter={onLook} onFocus={onLook} onClick={() => { onLook(); if (!off) game.startPlacing(kind); }}>
      <img src={game.thumbnails[kind]} alt="" />
      <span>{BUILDINGS[kind].name}</span>
      {locked ? <span className="price"><img className="icon" src={learnIconUrl('locked')} alt="" />{AGES[ageOf(kind)].name}</span> : <Price cost={BUILDINGS[kind].cost} short={short} />}
    </button>
  );
}

function Chosen({ game, kind }: { game: Game; kind: BuildingKind }) {
  const { short, locked } = useObstacle(kind);
  const { placing, placingNote, placingOk, touch } = useHudFields('placing', 'placingNote', 'placingOk', 'touch');
  const { name, about } = BUILDINGS[kind];
  return (
    <div className="chosen">
      <h2>{name}</h2>
      {placing ? (
        <>
          <p className={`verdict ${placingOk ? 'good' : 'bad'}`}><i className={`sign ${placingOk ? 'good' : 'bad'}`}><Glyph name={placingOk ? 'check' : 'warning'} /></i>{placingNote || 'Good place'}</p>
          <p className="muted">{isLine(kind) ? 'Drag to draw a row.' : touch ? 'Drag it to its place.' : 'Click the ground to build. Shift keeps going.'}</p>
          <button onClick={() => game.stopPlacing()}>Cancel</button>
        </>
      ) : (
        <>
          <p className="muted">{about}</p>
          <button className="main" disabled={locked || !!short} onClick={() => game.startPlacing(kind)}>{locked ? `Needs: ${AGES[ageOf(kind)].name}` : short ? 'Not enough goods' : 'Build'}</button>
        </>
      )}
    </div>
  );
}
