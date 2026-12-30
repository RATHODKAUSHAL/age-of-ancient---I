import { type PointerEvent, useRef } from 'react';
import type { Game } from '../../Game';
import { QUARTERS } from '../../sim/courtdefs';
import { BUILDINGS, isLine } from '../../sim/defs';
import { Glyph } from '../Glyph';
import { useHud, useHudFields } from '../store';

/** What the keyboard does elsewhere: ways to choose several people at once. */
export function TouchTools({ game }: { game: Game }) {
  const { touch, boxing, guards, placing, quartering } = useHudFields('touch', 'boxing', 'guards', 'placing', 'quartering');
  const king = useHud((s) => s.king.on);
  if (!touch || king || placing || quartering) return null;
  return (
    <div className="card touch-tools" role="group" aria-label="Choose people">
      <button className="round" aria-pressed={boxing} aria-label="Draw a box around people" onClick={() => game.setBoxing(!boxing)}><Glyph name="box" /></button>
      <button className="round" aria-label="Choose all villagers" onClick={() => game.selectAll()}><Glyph name="people" /></button>
      {guards > 0 && <button className="round" aria-label="Choose all soldiers" onClick={() => game.selectGuards()}><Glyph name="shield" /></button>}
    </div>
  );
}

/** What the finger does right now, with buttons to finish or to end it. */
export function PlacingBar({ game }: { game: Game }) {
  const { touch, boxing, placing, placingNote, placingOk, quartering, patrolling } = useHudFields('touch', 'boxing', 'placing', 'placingNote', 'placingOk', 'quartering', 'patrolling');
  if (!touch) return null;
  if (placing) {
    const line = isLine(placing);
    return (
      <section className="card placing-bar" aria-label="Place the building">
        <p><b>{BUILDINGS[placing].name}</b> <span className={placingOk ? '' : 'short'}>{placingNote || (line ? 'Drag to draw a row. Two fingers move the view.' : 'Tap or drag to move it.')}</span></p>
        <div className="row">
          {!line && <button className="main" disabled={!placingOk} onClick={() => game.confirmPlacing(false)}>Build here</button>}
          {!line && <button disabled={!placingOk} onClick={() => game.confirmPlacing(true)}>And another</button>}
          <button onClick={() => game.stopPlacing()}>{line ? 'Done' : 'Cancel'}</button>
        </div>
      </section>
    );
  }
  const [text, end] = quartering ? [`${QUARTERS[quartering].name}: tap where its middle shall be.`, () => game.startQuarter(null)]
    : patrolling ? ['Tap where they should walk to and back.', () => game.startPatrol(false)]
    : boxing ? ['Drag a box around people.', () => game.setBoxing(false)] : [];
  if (!text) return null;
  return <section className="card placing-bar"><p>{text}</p><div className="row"><button onClick={end}>Cancel</button></div></section>;
}

/** How far the knob of the stick goes, in pixels. */
const REACH = 46;

/** A stick for the left thumb, and buttons to fight for the right one. */
export function KingPad({ game }: { game: Game }) {
  const { touch, king, menu, chapter, moment, travelling, category, placing } = useHudFields('touch', 'king', 'menu', 'chapter', 'moment', 'travelling', 'category', 'placing');
  if (!touch || !king.on || menu || chapter || moment || travelling || category || placing) return null;
  return (
    <>
      <Stick onMove={(ahead, right) => game.king.steer(ahead, right)} />
      <div className="king-hands">
        {king.weapon !== 'bow' && <HoldButton label="Shield" glyph="shield" onHold={(on) => game.king.shield(on)} />}
        <HoldButton label="Strike" glyph={king.weapon} onHold={(on) => game.king.strike(on)} />
      </div>
    </>
  );
}

function Stick({ onMove }: { onMove: (ahead: number, right: number) => void }) {
  const knob = useRef<HTMLElement>(null);
  const put = (x: number, y: number) => {
    knob.current!.style.transform = `translate(${x}px, ${y}px)`;
    onMove(-y / REACH, x / REACH);
  };
  const move = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
    const far = Math.max(1, Math.hypot(x, y) / REACH);
    // A thumb that rests in the middle stands still.
    if (Math.hypot(x, y) < 8) put(0, 0);
    else put(x / far, y / far);
  };
  return (
    <div className="stick" role="group" aria-label="Walk" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onLostPointerCapture={() => put(0, 0)}>
      <i ref={knob} />
    </div>
  );
}

function HoldButton({ label, glyph, onHold }: { label: string; glyph: 'shield' | 'sword' | 'spear' | 'bow' | 'mace'; onHold: (on: boolean) => void }) {
  return (
    <button aria-label={label} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onHold(true); }} onLostPointerCapture={() => onHold(false)}>
      <Glyph name={glyph} />
    </button>
  );
}
