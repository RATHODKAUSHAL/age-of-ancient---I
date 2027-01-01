import './glory.css';
import { useState } from 'react';
import type { Game } from '../Game';
import type { TaskNote } from '../glorynotes';
import { type Motif, SEALS } from '../story/seals';
import { Glyph } from './Glyph';
import { Price } from './Price';
import { useHud } from './store';

/** Pictures as the carvers cut them, in a square of 48. */
const MOTIFS: Record<Motif, string> = {
  unicorn: 'M8 24C12 19 24 20 31 21L36 14L41 16L43 21L37 23C37 28 33 31 31 31H14C10 30 8 28 8 24M36 14C37 9 41 7 45 8M13 30V41M18 31V41M28 31V41M32 30V41M8 24L5 35M31 21C32 25 32 28 31 31',
  bull: 'M7 25C11 21 19 22 23 21C25 14 31 14 33 21L38 17L43 20L42 26L36 27C35 31 32 32 30 32H14C9 31 7 29 7 25M38 17C34 13 36 8 40 7M42 19C47 16 47 11 44 8M13 31V41M18 32V41M28 32V41M32 31V41M7 25L4 35M33 27V35',
  elephant: 'M8 23C10 14 26 13 31 17C38 14 43 20 41 27C41 33 44 36 41 40M31 17C27 21 29 29 35 27M8 23V41H13V32M18 32V41H23V32M28 30V41H33V29M8 24L5 33M38 29L42 31',
  tiger: 'M6 25C13 20 25 22 32 20L36 15L42 18L43 24L36 27L32 31H13C8 31 6 29 6 25M6 25C3 18 5 13 9 13M12 30V40M17 31V40M28 31V40M32 30V40M13 23V29M18 22V29M23 22V29M28 22V28',
  rhino: 'M6 25C10 17 24 17 31 20L37 19L44 24L41 29L33 30L30 33H13C8 32 6 29 6 25M41 23L45 16M12 32V40M17 33V40M27 33V40M31 31V40M16 19V32M26 19V32M10 24H15M20 24H24',
  goat: 'M10 26C14 22 24 23 30 23L34 16L40 18L41 22L36 25L31 31H15C11 31 10 29 10 26M34 16C32 8 22 6 17 11M37 16C36 7 27 2 21 5M15 31V41M19 31V41M27 31V41M31 31V41M38 24L37 29',
  fish: 'M6 24C14 12 28 12 36 24C28 36 14 36 6 24M36 24L43 15V33L36 24M14 22V23M20 17C23 21 23 27 20 31M26 18L30 24L26 30',
  boat: 'M4 28C12 38 36 38 44 26M4 28H41M15 28V17H30V28M15 17L22 12L30 17M36 28V9M36 9L43 15M8 32L3 42M22 17V28',
  tree: 'M24 43V23M24 32C14 32 9 26 9 19C17 18 23 23 24 31M24 27C34 27 39 21 39 14C31 13 25 18 24 26M24 23C18 17 19 10 24 4C29 10 30 17 24 23',
  signs: 'M10 10V24M6 14L10 10L14 14M21 10C17 14 17 20 21 24C25 20 25 14 21 10M18 24L24 27M31 10V24M36 10V24M41 10V24M8 32H18M8 38H18M13 32V42M24 32L34 42M34 32L24 42M41 31V42M37 36H45',
  person: 'M24 20A4 4 0 1 1 24 12A4 4 0 1 1 24 20M20 13C12 13 11 7 13 4M28 13C36 13 37 7 35 4M24 20V31M24 23L12 31L10 36M24 23L36 31L38 36M24 31C16 31 8 36 7 41H41C40 36 32 31 24 31',
  cube: 'M9 17L24 9L39 17V33L24 42L9 33ZM9 17L24 25L39 17M24 25V42',
  brick: 'M5 14H43V22H5ZM5 22V38H43V22M5 30H43M18 14V22M31 14V22M12 22V30M24 22V30M37 22V30M18 30V38M31 30V38',
  wheel: 'M24 41A17 17 0 1 1 24 7A17 17 0 1 1 24 41M24 28A4 4 0 1 1 24 20A4 4 0 1 1 24 28M24 7V20M24 28V41M7 24H20M28 24H41M12 12L21 21M27 27L36 36',
  pot: 'M18 8H30M19 8C20 13 20 14 16 17C8 22 9 35 17 41H31C39 35 40 22 32 17C28 14 28 13 29 8M11 25H37M12 31H36M16 25L20 31L24 25L28 31L32 25',
  bead: 'M24 43C8 38 6 16 14 8M24 43C40 38 42 16 34 8M11 20A4 4 0 1 1 11 28A4 4 0 1 1 11 20M37 20A4 4 0 1 1 37 28A4 4 0 1 1 37 20M20 33L24 29L28 33L24 41ZM16 33A3 3 0 1 1 16 38M32 33A3 3 0 1 0 32 38',
};

/** A square of fired stone with a picture, and a line of signs above it. */
function Stamp({ motif, n }: { motif: Motif; n: number }) {
  return (
    <span className="stamp" aria-hidden>
      <svg viewBox="0 0 48 56">
        <path className="signs" d={[0, 1, 2, 3, 4].map((i) => MARKS[(n * 3 + i * (n % 4 + 2)) % MARKS.length].replace('@', String(6 + i * 8))).join('')} />
        <path d={MOTIFS[motif]} transform="translate(0 9)" />
      </svg>
    </span>
  );
}
/** Small strokes that look like the script; they are not copied from it. */
const MARKS = ['M@ 2v8', 'M@ 2l4 8', 'M@ 6h5', 'M@ 2v8m3 -8v8', 'M@ 10l2 -8l2 8', 'M@ 3h5m-2.5 0v7', 'M@ 6a2.5 3 0 1 1 5 0a2.5 3 0 1 1 -5 0'];

export function SealsView() {
  const page = useHud((s) => s.gloryPage);
  const [open, setOpen] = useState<number | null>(null);
  if (!page) return null;
  const shown = open !== null && page.seals.includes(open) ? SEALS[open] : null;
  return (
    <div className="seals-page">
      <p className="muted">{page.seals.length} of {SEALS.length} found. Old seals turn up in ruins, in the clay, at the games, on dangerous voyages and when the king walks in disguise. Each one tells what is known.</p>
      <div className="album">
        {SEALS.map((s, i) => (page.seals.includes(i)
          ? <button key={s.name} aria-pressed={i === open} title={s.name} aria-label={s.name} onClick={() => setOpen(i === open ? null : i)}><Stamp motif={s.motif} n={i} /></button>
          : <span key={s.name} className="empty" aria-label="Not found yet">?</span>))}
      </div>
      <div className="seal-note" aria-live="polite">{shown ? <><b>{shown.name}</b><p>{shown.known}</p></> : <p className="muted">{page.seals.length ? 'Choose a seal to read about it.' : 'The album is still empty.'}</p>}</div>
    </div>
  );
}

const Bar = ({ have, need }: { have: number; need: number }) => <span className="bar"><i style={{ width: `${Math.min(1, have / Math.max(1, need)) * 100}%` }} /></span>;
const Far = ({ t }: { t: TaskNote }) => <p className="far"><span>{t.text}</span><b>{t.percent ? `${t.have}%` : `${t.have} / ${t.need}`}</b><Bar have={t.have} need={t.need} /></p>;

export function GloryView({ game }: { game: Game }) {
  const page = useHud((s) => s.gloryPage);
  const title = useHud((s) => s.glory.title);
  if (!page) return null;
  const { day } = page;
  return (
    <div className="glory-page">
      <section>
        <h3>Today</h3>
        {day && (
          <div className="box">
            {day.gift
              ? <p className="gift"><span>{day.row > 1 ? `Day ${day.row} in a row.` : 'Welcome back.'} Your gift:</span><Price cost={day.gift} short="" /><button className="main small" onClick={() => game.glory({ act: 'gift' })}>Take it</button></p>
              : <p className="muted">Today's gift is taken. Tomorrow's will be larger.</p>}
            {day.done ? <p>✓ {day.text}</p> : <Far t={day} />}
          </div>
        )}
        <h3>Challenge of the year</h3>
        <div className="box">
          {page.year ? <Far t={page.year} /> : page.offers.length ? (
            <>
              <p>Take on one of these for a year. The prize: <Price cost={page.prize} short="" /></p>
              {page.offers.map((o) => <button key={o.kind} className="offer" onClick={() => game.glory({ act: 'accept', kind: o.kind })}>{o.text}</button>)}
            </>
          ) : <p className="muted">A new one comes with the next year, once 8 people live here.</p>}
          {page.kept > 0 && <p className="muted">Won so far: {page.kept}</p>}
        </div>
        <h3>Old places</h3>
        <div className="box">
          {page.ruins.map((r) => (
            <p key={r.kind} className="ruin">
              <span>{r.open || r.seen ? r.name : `Something in the ${r.way}`}<small className="muted">{r.open ? ' Explored' : r.seen ? ' Go there as the king' : ' Hidden in the unknown land'}</small></span>
              {r.seen && !r.open && <button className="small" onClick={() => { game.openBook(null); game.goTo(r); }}>Show</button>}
            </p>
          ))}
        </div>
      </section>
      <section>
        <h3>{title ? `King ${page.king} ${title}` : 'Royal titles'}</h3>
        <ul className="titles">
          {page.titles.map((t) => (
            <li key={t.name} className={t.done ? 'done' : ''}><Glyph name="crown" /><span><b>{t.name}</b><small>{t.how}</small></span>{t.done ? <em>✓</em> : <em>{t.have} / {t.need}</em>}</li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Five ways to win</h3>
        {page.wins.map((w) => (
          <div key={w.id} className={w.won ? 'box won' : 'box'}>
            <p><b>{w.won && '✓ '}{w.name}</b></p>
            <p className="muted">{w.about}</p>
            {!w.won && w.steps.map((s) => <p key={s.name} className="far"><span>{s.name}</span><b>{s.have} / {s.need}</b><Bar have={s.have} need={s.need} /></p>)}
          </div>
        ))}
      </section>
    </div>
  );
}
