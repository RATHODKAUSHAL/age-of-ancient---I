import './games.css';
import { useEffect, useRef } from 'react';
import { placeName } from '../../Contest';
import type { Game } from '../../Game';
import { type Contest, CONTEST_LIST, CONTESTS, prizeOf } from '../../sim/games';
import { Glyph, type GlyphName } from '../Glyph';
import { Price } from '../Price';
import { useHud } from '../store';

const GLYPHS: Record<Contest, GlyphName> = { race: 'horse', archery: 'bow', wrestling: 'people' };
const bestOf = (kind: Contest, n: number) => (kind === 'race' ? `${n} s` : kind === 'archery' ? `${n} points` : `${n} thrown`);

/** Which contest the king takes part in. */
export function GamesWindow({ game }: { game: Game }) {
  const open = useHud((s) => s.gamesOpen);
  const games = useHud((s) => s.games);
  useEffect(() => {
    if (open && !games) useHud.setState({ gamesOpen: false });
  }, [open, games]);
  if (!open || !games) return null;
  return (
    <section className="window games" role="dialog" aria-label="Festival games">
      <header><h1>Festival games</h1><small className="muted">{games.seconds} s left</small><button className="close" aria-label="Close" onClick={() => game.openGames(false)}>×</button></header>
      <p className="muted">The king may take part in each contest once. Whoever wins gains valour, and the people are proud of him.</p>
      <div className="contests">
        {CONTEST_LIST.map((kind) => {
          const played = games.played.includes(kind);
          const best = games.best[kind];
          return (
            <article key={kind} className="contest-card">
              <Glyph name={GLYPHS[kind]} />
              <h2>{CONTESTS[kind].name}</h2>
              <p>{CONTESTS[kind].about}</p>
              <p className="muted">{CONTESTS[kind].how}</p>
              <p className="line"><span>First prize</span><Price cost={prizeOf(game.world, 1)} short="" /></p>
              <p className="line"><span>Your best</span><b>{best === undefined ? '–' : bestOf(kind, best)}</b></p>
              <button className="main" disabled={played} onClick={() => game.startContest(kind)}>{played ? 'Done' : 'Take part'}</button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** What the king needs to know during a contest, and how it ended. */
export function ContestView({ game }: { game: Game }) {
  const note = useHud((s) => s.contest);
  const touch = useHud((s) => s.touch);
  const covered = useHud((s) => !!(s.menu || s.chapter || s.moment));
  if (!note || covered) return null;
  const { kind, phase, result } = note;
  if (result) return (
    <section className="card contest-end" role="dialog" aria-label="Result">
      <Glyph name={result.place === 1 ? 'trophy' : GLYPHS[kind]} />
      <h1>{result.place === 1 ? 'The king has won!' : `You came ${placeName(result.place)}`}</h1>
      <ol>{result.table.map((r, i) => <li key={r.name} className={r.you ? 'you' : ''}><b>{placeName(i + 1)}</b><span>{r.name}</span><em>{r.score}</em></li>)}</ol>
      <p>Your prize <Price cost={result.prize} short="" /></p>
      <button className="main" onClick={() => game.endContest()}>Go on</button>
    </section>
  );
  return (
    <>
      <section className="card contest-head" aria-label={CONTESTS[kind].name}>
        <b><Glyph name={GLYPHS[kind]} />{CONTESTS[kind].name}</b>
        <span>{note.text}</span>
        {kind === 'archery' && <Quiver hits={note.hits!} left={note.arrows!} />}
        {kind === 'archery' && <span className="wind"><Glyph name="arrow" style={{ transform: `rotate(${note.wind! < 0 ? -90 : 90}deg)`, opacity: note.wind ? 1 : 0.25 }} />Wind {Math.abs(note.wind!)}</span>}
        <button className="small" onClick={() => game.endContest()}>Give up</button>
      </section>
      {phase === 'ready' && <div className="contest-count"><b key={note.count}>{note.count}</b><p>{CONTESTS[kind].how}{kind !== 'race' && ` ${touch ? 'Press the red button.' : 'Click or press Space.'}`}</p></div>}
      {phase === 'run' && note.cheer && <p className="contest-cheer" key={note.cheer}>{note.cheer}</p>}
      {phase === 'run' && kind === 'race' && (
        <div className="contest-way">
          <Glyph name="arrow" style={{ transform: `rotate(${note.turn}rad)` }} />
          <b>{placeName(note.place!)}</b>
        </div>
      )}
      {phase === 'run' && kind === 'wrestling' && <Grip game={game} tug={note.tug!} foe={note.foe!} />}
    </>
  );
}

const Quiver = ({ hits, left }: { hits: number[]; left: number }) => (
  <span className="quiver" aria-label={`${left} arrows left`}>{hits.map((h, i) => <b key={i} className={h >= 8 ? 'good' : h ? '' : 'low'}>{h}</b>)}{Array.from({ length: left }, (_, i) => <i key={i} />)}</span>
);

/** The mark runs too fast for React, so it is moved by hand for every picture. */
function Grip({ game, tug, foe }: { game: Game; tug: number; foe: string }) {
  const mark = useRef<HTMLElement>(null);
  const field = useRef<HTMLElement>(null);
  useEffect(() => {
    let next = 0;
    const draw = () => {
      next = requestAnimationFrame(draw);
      const bar = game.grip;
      if (!bar || !mark.current || !field.current) return;
      mark.current.style.left = `${bar.mark * 100}%`;
      field.current.style.left = `${bar.from * 100}%`;
      field.current.style.width = `${bar.wide * 100}%`;
    };
    draw();
    return () => cancelAnimationFrame(next);
  }, [game]);
  return (
    <section className="card grip" aria-label="Wrestling">
      <p><b>You</b><span>{foe}</span></p>
      <div className="tug" role="meter" aria-label="Who is stronger" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={tug}><i style={{ width: `${50 + tug * 50}%` }} /></div>
      <div className="grip-bar"><i ref={field} /><em ref={mark} /></div>
    </section>
  );
}

/** Seconds that a moment of joy stays. */
const STAYS = 5;

/** Goals and great works that were just finished, one after the other. */
export function Feats() {
  const feat = useHud((s) => s.feats[0]);
  const busy = useHud((s) => !!(s.menu || s.chapter || s.moment || s.contest));
  useEffect(() => {
    if (!feat || busy) return;
    const timer = setTimeout(() => useHud.setState((s) => ({ feats: s.feats.filter((f) => f !== feat) })), STAYS * 1000);
    return () => clearTimeout(timer);
  }, [feat, busy]);
  if (!feat || busy) return null;
  return (
    <div className="card feat" role="status" key={feat.id}>
      <Glyph name={feat.glyph} />
      <div><small>{feat.title}</small><b>{feat.text}</b>{feat.reward && <Price cost={feat.reward} short="" />}</div>
    </div>
  );
}
