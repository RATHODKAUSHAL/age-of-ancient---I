import { useEffect, useState } from 'react';
import { WEAPONS } from '../../KingPlay';
import type { Game } from '../../Game';
import { KING_WEAPONS } from '../../sim/defs';
import { SITES } from '../../story/sites';
import { PLACES, type Place, villages } from '../../storage';
import { Glyph } from '../Glyph';
import { nameOf } from '../StartScreen';
import { toggleSheet, useHud, useHudFields } from '../store';

/** What the king carries and can do, while the player walks in his shoes. */
export function KingBar({ game }: { game: Game }) {
  const small = useHud((s) => s.small);
  return useHud((s) => s.king.on) && !small ? <Bar game={game} /> : null;
}

/** On a small screen: his health and the way back, where the name of the village stands otherwise. */
export function KingHead({ game }: { game: Game }) {
  const { hp, most, mounted } = useHud((s) => s.king);
  return (
    <header className="card king-head" aria-label="The king">
      <button className="round" aria-label="Back above the village" onClick={() => game.playKing(false)}><Glyph name="arrow" /></button>
      <div className="king-life">
        <Glyph name="crown" />
        <span className="bar" role="meter" aria-label="Health" aria-valuenow={hp} aria-valuemin={0} aria-valuemax={most}><i className={hp < most * 0.35 ? 'low' : ''} style={{ width: `${(hp / most) * 100}%` }} /></span>
        <b>{hp}</b>
      </div>
      <button className="round" aria-label={mounted ? 'Ride to another land' : 'Mount your horse to ride to another land'} disabled={!mounted} onClick={() => game.king.travel(true)}><Glyph name="land" /></button>
    </header>
  );
}

/** What he can do besides striking, around the button for the right thumb. */
export function KingSkills({ game }: { game: Game }) {
  const { weapon, mounted, rally, soldiers, followers } = useHud((s) => s.king);
  const hidden = useHud((s) => s.glory.hidden);
  const open = useHud((s) => s.sheet === 'weapons');
  return (
    <>
      {open && (
        <div className="card weapon-choice" role="group" aria-label="Weapons">
          {WEAPONS.map((w) => <button key={w} aria-pressed={weapon === w} onClick={() => { game.king.arm(w); useHud.setState({ sheet: null }); }}><Glyph name={w} />{KING_WEAPONS[w].name}</button>)}
        </div>
      )}
      <button className="skill-arms" aria-label={`Weapon: ${KING_WEAPONS[weapon].name}. Change it`} aria-expanded={open} onClick={() => toggleSheet('weapons')}><Glyph name={weapon} /><small>Change</small></button>
      {!mounted && <button className="skill-hide" aria-pressed={hidden} aria-label="Walk in disguise" onClick={() => game.king.hide(!hidden)}><Glyph name="face" /><small>{hidden ? 'Hidden' : 'Hide'}</small></button>}
      <button className="skill-horse" aria-pressed={mounted} onClick={() => game.king.mount()}><Glyph name="horse" /><small>{mounted ? 'Get off' : 'Ride'}</small></button>
      {soldiers > 0 && <button className="skill-men" aria-pressed={rally} aria-label={rally ? 'Soldiers follow you' : 'Call your soldiers'} onClick={() => game.king.rally()}><Glyph name="spears" /><small>{rally ? followers : 'Call'}</small></button>}
    </>
  );
}

/** Seconds until the player knows the keys. The menu lists them all. */
const LEARNT = 45;

function Bar({ game }: { game: Game }) {
  const king = useHud((s) => s.king);
  const [hints, setHints] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setHints(false), LEARNT * 1000);
    return () => clearTimeout(timer);
  }, []);
  const touch = useHud((s) => s.touch);
  const hidden = useHud((s) => s.glory.hidden);
  const { hp, most, mounted, rally, soldiers, followers, gripped } = king;
  return (
    <section className="card king-bar" aria-label="The king">
      <div className="king-life">
        <Glyph name="crown" />
        <span className="bar" role="meter" aria-label="Health" aria-valuenow={hp} aria-valuemin={0} aria-valuemax={most}><i className={hp < most * 0.35 ? 'low' : ''} style={{ width: `${(hp / most) * 100}%` }} /></span>
        <b>{hp}</b>
      </div>
      <div className="king-tools" role="group" aria-label="Weapons">
        {WEAPONS.map((w, i) => (
          <button key={w} aria-pressed={king.weapon === w} title={KING_WEAPONS[w].about} onClick={() => game.king.arm(w)}><Glyph name={w} /><span>{KING_WEAPONS[w].name}</span><kbd>{i + 1}</kbd></button>
        ))}
        <i className="split" />
        <button aria-pressed={mounted} title={mounted ? 'Get off your horse' : 'Mount your horse, or call it when it is far away'} onClick={() => game.king.mount()}><Glyph name="horse" /><span>{mounted ? 'Get off' : 'Ride'}</span><kbd>R</kbd></button>
        <button aria-pressed={rally} disabled={!soldiers} title={soldiers ? 'Your soldiers follow you and fight beside you' : 'Train soldiers in an army house first'} onClick={() => game.king.rally()}><Glyph name="spears" /><span>{rally ? `${followers} follow` : 'Soldiers'}</span><kbd>F</kbd></button>
        <button aria-pressed={hidden} disabled={mounted} title={mounted ? 'Get off your horse first' : 'Walk among your people in plain clothes, and hear what they think'} onClick={() => game.king.hide(!hidden)}><Glyph name="face" /><span>Disguise</span><kbd>C</kbd></button>
        {/* These need the mouse, which belongs to the king while he fights. */}
        {!gripped && (
          <>
            {!touch && <button className="main" title="The mouse turns the view and strikes" onClick={() => game.king.grip()}><Glyph name="crown" /><span>Control</span><kbd>Tab</kbd></button>}
            <button title={mounted ? 'Ride to one of the other historic places' : 'Mount your horse first'} disabled={!mounted} onClick={() => game.king.travel(true)}><Glyph name="land" /><span>Travel</span></button>
            <button title="Back above the village" onClick={() => game.playKing(false)}><Glyph name="arrow" /><span>Leave</span><kbd>Q</kbd></button>
          </>
        )}
      </div>
      {gripped && hints && <p className="muted"><kbd>W A S D</kbd> move <kbd>Shift</kbd> {mounted ? 'gallop' : 'run'} <kbd>Click</kbd> strike <kbd>Right click</kbd> shield <kbd>Tab</kbd> manage the village</p>}
    </section>
  );
}

/** The sight in the middle of the picture, what a key does here, and how badly he is hurt. */
export function KingView({ game }: { game: Game }) {
  const { king, menu, chapter, moment, travelling } = useHudFields('king', 'menu', 'chapter', 'moment', 'travelling');
  const touch = useHud((s) => s.touch);
  const aims = useHud((s) => s.contest?.kind === 'archery');
  const words = useHud((s) => s.glory.words);
  if (!king.on || menu || chapter || moment || travelling) return null;
  const weak = 1 - king.hp / king.most;
  return (
    <>
      <div className="wounds" style={{ opacity: weak > 0.4 ? (weak - 0.4) * 1.5 : 0 }} />
      {(king.gripped || aims) && <i className={king.weapon === 'bow' ? 'sight far' : 'sight'} />}
      {words && <p className="card words" aria-live="polite"><b>{words.name}</b>{words.text}</p>}
      {king.hurt > 0 ? <p className="card king-prompt">You were carried home. On your feet again in {king.hurt} s</p>
        : king.prompt && touch ? <button className="card king-prompt" onClick={() => (king.prompt?.key === 'R' ? game.king.mount() : game.king.act())}>{king.prompt.text}</button>
        : king.prompt && <p className="card king-prompt"><kbd>{king.prompt.key}</kbd>{king.prompt.text}</p>}
    </>
  );
}

/** The other lands the king can ride to. */
export function Travel({ game, onTravel }: { game: Game; onTravel: (to: Place) => void }) {
  const { travelling, place: here } = useHudFields('travelling', 'place');
  if (!travelling) return null;
  const mine = villages();
  return (
    <section className="window travel" role="dialog" aria-label="Ride to another land">
      <header><h1>Ride to another land</h1><button className="close" aria-label="Stay here" onClick={() => game.king.travel(false)}>×</button></header>
      <p className="muted">Your village here is kept as it is until you come back. In a land where you have no village yet, a new one begins.</p>
      <div className="lands">
        {PLACES.filter((p) => p !== here).map((p) => (
          <button key={p} onClick={() => onTravel(p)}>
            <b>{nameOf(p)}</b>
            <small>{p === 'valley' ? 'The open valley' : SITES[p].line}</small>
            <em>{mine[p] ? `Your village, ${mine[p]!.people} people` : 'New land'}</em>
          </button>
        ))}
      </div>
    </section>
  );
}
