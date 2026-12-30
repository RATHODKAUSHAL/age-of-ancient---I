import './court.css';
import { useState } from 'react';
import type { Game } from '../Game';
import {
  COUNCIL_REST, CROWN_AGE, FEASTS, type Law, LAW_LIST, LAWS, MOST_VIRTUE, type Office, OFFICES, QUARTER, type Quarter, QUARTER_LIST, QUARTERS, type Room, ROOM_LIST, ROOMS, SALARY, TAX_LIST, TAXES, TUTOR, type Virtue, VIRTUE_LIST, VIRTUES,
} from '../sim/courtdefs';
import type { RoyalNote } from '../courtnotes';
import { BUILDINGS } from '../sim/defs';
import { Glyph, type GlyphName } from './Glyph';
import { Icon, missing, Price } from './Price';
import { useHud, useHudFields } from './store';

const OFFICE_GLYPHS: Record<Office, GlyphName> = {
  mantrin: 'throne', gramika: 'hut', purohita: 'lamp', senapati: 'spears', samaharta: 'coins', sannidhata: 'seal', pradeshta: 'scales', duta: 'ship', gudhapurusha: 'eye', lipikara: 'tablet', shilpin: 'pot', karmakara: 'hammer',
};
const ROOM_GLYPHS: Record<Room, GlyphName> = { treasury: 'seal', lawCourt: 'scales', envoys: 'ship', scribes: 'tablet', workshops: 'pot', shrine: 'lamp', chambers: 'hut', garden: 'leaf' };
const VIRTUE_GLYPHS: Record<Virtue, GlyphName> = { valour: 'sword', wealth: 'coins', justice: 'scales' };

// ---- The court: the family, the offices and the palace -----------------------------

export function CourtView({ game }: { game: Game }) {
  const page = useHud((s) => s.courtPage);
  const [part, setPart] = useState<'family' | 'offices' | 'palace'>('family');
  if (!page) return null;
  const free = page.offices.filter((o) => !o.closed && !o.holder).length;
  return (
    <div className="court">
      <div className="row parts" role="group" aria-label="Parts of the court">
        <button className="small" aria-pressed={part === 'family'} onClick={() => setPart('family')}><Glyph name="crown" />Royal family</button>
        <button className="small" aria-pressed={part === 'offices'} onClick={() => setPart('offices')}><Glyph name="throne" />Officers{free > 0 && ` (${free} free)`}</button>
        <button className="small" aria-pressed={part === 'palace'} onClick={() => setPart('palace')}><Glyph name="hall" />Palace</button>
      </div>
      {part === 'family' && <Family game={game} />}
      {part === 'offices' && <Offices game={game} />}
      {part === 'palace' && <Palace game={game} />}
    </div>
  );
}

function Virtues({ r }: { r: RoyalNote }) {
  return (
    <ul className="virtues">
      {VIRTUE_LIST.map((v) => (
        <li key={v} title={`${VIRTUES[v].name}: ${VIRTUES[v].does}`}>
          <Glyph name={VIRTUE_GLYPHS[v]} /><span className="bar" role="img" aria-label={`${VIRTUES[v].name}: ${Math.floor(r.virtues[v])} of ${MOST_VIRTUE}`}><i style={{ width: `${(r.virtues[v] / MOST_VIRTUE) * 100}%` }} /></span><b>{Math.floor(r.virtues[v])}</b>
        </li>
      ))}
    </ul>
  );
}

function Family({ game }: { game: Game }) {
  const page = useHud((s) => s.courtPage)!;
  const heir = page.family.find((r) => r.heir);
  return (
    <div className="two-parts">
      <div>
        {page.regent && <p className="note">{page.regent} rules until the heir is {CROWN_AGE} years old.</p>}
        <ul className="royals">
          {page.family.map((r) => (
            <li key={r.id} className={r.role === 'king' ? 'ruler' : r.heir ? 'heir' : ''}>
              <Glyph name={r.role === 'king' ? 'crown' : r.role === 'child' ? 'star' : 'people'} />
              <span><b>{r.name}</b><small>{r.title}, {r.age} {r.age === 1 ? 'year' : 'years'} old</small></span>
              {r.mayFollow && <button className="small" title="The heir learns, and wears the crown one day" onClick={() => game.rule({ act: 'heir', id: r.id })}>Make heir</button>}
              {(r.role === 'king' || r.heir) && <Virtues r={r} />}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3>What the heir learns</h3>
        {!heir ? <p>There is no heir yet.</p> : (
          <>
            <p>{heir.learns ? `${heir.name} learns one step in ${TUTOR.step} seconds, and more by going on duties for the king.` : `${heir.name} begins to learn at ${TUTOR.from} years.`} What the heir knows counts once they are king.</p>
            <div className="choices">
              {VIRTUE_LIST.map((v) => (
                <button key={v} aria-pressed={page.lesson === v} onClick={() => game.rule({ act: 'lesson', virtue: v })}><Glyph name={VIRTUE_GLYPHS[v]} /><span><b>{VIRTUES[v].name}</b><small>{VIRTUES[v].does}</small></span></button>
              ))}
            </div>
          </>
        )}
        <h3>From the royal house</h3>
        {!page.chronicle.length && <p className="muted">Nothing yet.</p>}
        <ul className="news">{page.chronicle.map((text, i) => <li key={`${page.chronicle.length - i}${text}`}>{text}</li>)}</ul>
      </div>
    </div>
  );
}

function Offices({ game }: { game: Game }) {
  const page = useHud((s) => s.courtPage)!;
  const chosen = useHud((s) => s.office);
  const o = page.offices.find((x) => x.office === chosen) ?? page.offices[0];
  const { title, name, does, soldier } = OFFICES[o.office];
  return (
    <div className="two-parts">
      <ul className="offices">
        {page.offices.map((x) => (
          <li key={x.office}>
            <button aria-pressed={x.office === o.office} className={x.closed ? 'closed' : ''} onClick={() => game.lookAtOffice(x.office)}>
              <Glyph name={OFFICE_GLYPHS[x.office]} /><span><b>{OFFICES[x.office].title}</b><small>{OFFICES[x.office].name}</small></span><em>{x.holder?.name ?? (x.closed ? 'Closed' : 'Free')}</em>
            </button>
          </li>
        ))}
      </ul>
      <div className="deal">
        <h3>{title}</h3>
        <p className="muted">{name}</p>
        <p>{does}</p>
        {o.holder && (
          <div className="row">
            <button onClick={() => game.showPerson(o.holder!.id)}><Glyph name="people" />{o.holder.name}</button>
            <button className="small" onClick={() => game.rule({ act: 'office', office: o.office, unitId: null })}>Dismiss</button>
          </div>
        )}
        {o.closed ? <p className="note">{o.closed}.</p> : (
          <>
            <h3>{o.holder ? 'Others who could do it' : 'Who shall it be?'}</h3>
            {!page.candidates.length && <p>{soldier ? 'Train a soldier in an army house first.' : 'Nobody is free.'}</p>}
            <ul className="candidates">
              {page.candidates.map((c, i) => (
                <li key={c.id}><span><b>{c.name}</b><small>{c.what}, {c.age} years old{i === 0 ? ', the best choice' : ''}</small></span>
                  <button className={i || o.holder ? 'small' : 'small main'} onClick={() => game.rule({ act: 'office', office: o.office, unitId: c.id })}>Appoint</button></li>
              ))}
            </ul>
            <p className="muted">{soldier ? 'The commander goes on fighting.' : 'Officers leave their other work.'} Each is paid {SALARY} gold a minute.</p>
          </>
        )}
        <p className="tip muted"><Glyph name="lamp" /><span>These titles come from Sanskrit books written many centuries later. Nobody knows how the Indus cities were really ruled: no palace and no king has ever been found for certain.</span></p>
      </div>
    </div>
  );
}

function Palace({ game }: { game: Game }) {
  const page = useHud((s) => s.courtPage)!;
  const stock = useHud((s) => s.stock);
  if (page.palace === null) {
    return (
      <div className="no-palace">
        <img src={game.thumbnails.palace} alt="" />
        <div>
          <h3>No palace yet</h3>
          <p>{BUILDINGS.palace.about} It is built from the second age on. Until then the king sits in the main building, with a counsellor and a headman.</p>
          <button className="main" onClick={() => { game.openBook(null); game.startPlacing('palace'); }} disabled={!!missing(stock, BUILDINGS.palace.cost)}>Build a palace <Price cost={BUILDINGS.palace.cost} short={missing(stock, BUILDINGS.palace.cost)} /></button>
        </div>
      </div>
    );
  }
  return (
    <>
      <p>Each room adds a wing to the palace. {page.rooms.length} of {ROOM_LIST.length} are finished. <button className="plain link" onClick={() => { game.openBook(null); game.inspect(page.palace!); }}>Show the palace</button></p>
      <ul className="rooms">
        {ROOM_LIST.map((r) => {
          const { name, about, cost } = ROOMS[r];
          const done = page.rooms.includes(r);
          const now = page.works?.room === r;
          const short = missing(stock, cost);
          return (
            <li key={r} className={done ? 'done' : ''}>
              <Glyph name={ROOM_GLYPHS[r]} />
              <div><b>{name}</b><p>{about}</p></div>
              {done ? <em><Glyph name="check" />Finished</em>
                : now ? <span className="bar" role="img" aria-label="Being built"><i style={{ width: `${page.works!.progress * 100}%` }} /></span>
                  : <button className="small" disabled={!!page.works || !!short} onClick={() => game.rule({ act: 'room', room: r })}><Price cost={cost} short={short} /></button>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---- Rule: taxes, laws, feasts and quarters ------------------------------------------

export function RuleView({ game }: { game: Game }) {
  const page = useHud((s) => s.rulePage);
  const [part, setPart] = useState<'tax' | 'laws' | 'feasts' | 'quarters'>('tax');
  if (!page) return null;
  const parts = [['tax', 'coins', 'Taxes'], ['laws', 'tablet', 'Laws'], ['feasts', 'drum', 'Feasts'], ['quarters', 'village', 'Quarters']] as const;
  return (
    <div className="court">
      <div className="row parts" role="group" aria-label="What the king decides">
        {parts.map(([id, glyph, name]) => <button key={id} className="small" aria-pressed={part === id} onClick={() => setPart(id)}><Glyph name={glyph} />{name}</button>)}
      </div>
      {part === 'tax' && <Taxes game={game} />}
      {part === 'laws' && <Laws game={game} />}
      {part === 'feasts' && <Feasts game={game} />}
      {part === 'quarters' && <Quarters game={game} />}
    </div>
  );
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

function Taxes({ game }: { game: Game }) {
  const page = useHud((s) => s.rulePage)!;
  const { happiness } = useHudFields('happiness');
  const { due } = page;
  const net = Math.round((due.gold - due.wages) * 10) / 10;
  return (
    <div className="two-parts">
      <div>
        <h3>What people give</h3>
        <div className="choices">
          {TAX_LIST.map((t) => {
            const { name, gold, food, mood } = TAXES[t];
            return (
              <button key={t} aria-pressed={page.tax === t} onClick={() => game.rule({ act: 'tax', tax: t })}>
                <Glyph name="coins" /><span><b>{name}</b><small>{gold ? `Ten people give ${Math.round(gold * 100) / 10} gold and ${Math.round(food * 10)} grain a minute` : 'Nobody has to give anything'}</small></span><em>{mood ? `${signed(mood)} mood` : ''}</em>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3>Next collection in {page.next}s</h3>
        <table className="rates">
          <tbody>
            <tr><th scope="row"><Icon resource="gold" />Taxes</th><td>{due.gold}</td></tr>
            <tr><th scope="row"><Icon resource="gold" />Wages of the officers</th><td>{due.wages ? `−${due.wages}` : 0}</td></tr>
            <tr><th scope="row"><b>Left for the store</b></th><td className={net < 0 ? 'short' : net ? 'gain' : ''}>{signed(net)}</td></tr>
            <tr><th scope="row"><Icon resource="food" />Grain</th><td>{due.food}</td></tr>
          </tbody>
        </table>
        {page.unpaid > 0 && <p className="note">The officers were not paid {page.unpaid === 1 ? 'the last time' : `${page.unpaid} times`}. After three times one of them leaves.</p>}
        <h3>What the rule does to the mood ({happiness}%)</h3>
        {!page.reasons.length && <p className="muted">Nothing yet, neither good nor bad.</p>}
        <ul className="reasons">{page.reasons.map((r) => <li key={r.text}><span>{r.text}</span><b className={r.by < 0 ? 'short' : 'gain'}>{signed(r.by)}</b></li>)}</ul>
      </div>
    </div>
  );
}

function Laws({ game }: { game: Game }) {
  const page = useHud((s) => s.rulePage)!;
  const full = page.laws.length >= page.lawRoom;
  return (
    <>
      <p>The oldest of your people sit in the council: {page.elders.join(', ')}. {page.rests ? `They meet again in ${page.rests}s.` : `They can decide now, and then rest for ${COUNCIL_REST} seconds.`} <b>{page.laws.length} of {page.lawRoom}</b> laws hold. Each new age allows one more, and so does a hall of justice.</p>
      <ul className="laws">
        {LAW_LIST.map((l: Law) => {
          const { name, good, bad, not } = LAWS[l];
          const on = page.laws.includes(l);
          const swap = !!not && page.laws.includes(not);
          return (
            <li key={l} className={on ? 'done' : ''}>
              <b>{name}</b>
              <button className={on ? 'small' : 'small main'} disabled={!!page.rests || (!on && full && !swap)} title={swap && !on ? `Ends the law: ${LAWS[not!].name}` : undefined} onClick={() => game.rule({ act: 'law', law: l, on: !on })}>{on ? 'End it' : swap ? 'Change to this' : 'Decide'}</button>
              <p className="gain">{good}</p>
              <p className="short">{bad}</p>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Feasts({ game }: { game: Game }) {
  const page = useHud((s) => s.rulePage)!;
  const { stock } = useHudFields('stock');
  const feast = useHud((s) => s.court.feast);
  return (
    <>
      <p>{feast ? (feast.begins ? `${FEASTS[feast.kind].name}: people prepare it. It begins in ${feast.begins}s.` : `${FEASTS[feast.kind].name} goes on for ${feast.left}s more.`) : 'Everybody leaves their work to celebrate, and is happier for a long time after.'}</p>
      <ul className="feasts">
        {page.feasts.map(({ kind, problem, cost }) => {
          const short = missing(stock, cost);
          const { name, about, mood } = FEASTS[kind];
          return (
            <li key={kind}>
              <Glyph name={kind === 'harvest' ? 'drum' : kind === 'lamps' ? 'lamp' : 'waves'} />
              <div><b>{name}</b><p>{about}</p><small className={problem ? 'short' : 'gain'}>{problem ?? `+${mood} mood`}</small></div>
              <button className="main" disabled={!!problem || !!short} onClick={() => game.rule({ act: 'feast', feast: kind })}>Hold it <Price cost={cost} short={short} /></button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Quarters({ game }: { game: Game }) {
  const page = useHud((s) => s.rulePage)!;
  const place = (q: Quarter) => { game.openBook(null); game.startQuarter(q); };
  return (
    <div className="two-parts">
      <div>
        <h3>Plan a quarter</h3>
        <p>Buildings of one kind side by side help each other. A quarter reaches {QUARTER.reach} steps from its middle, and works from {QUARTER.least} buildings on.</p>
        <div className="choices">
          {QUARTER_LIST.map((q) => <button key={q} disabled={page.quarters.length >= QUARTER.most} onClick={() => place(q)}><Glyph name={QUARTER_GLYPHS[q]} /><span><b>{QUARTERS[q].name}</b><small>{QUARTERS[q].about}</small></span></button>)}
        </div>
      </div>
      <div>
        <h3>Your quarters ({page.quarters.length} of {QUARTER.most})</h3>
        {!page.quarters.length && <p className="muted">None yet.</p>}
        <ul className="candidates">
          {page.quarters.map((q) => (
            <li key={q.id}><span><b>{QUARTERS[q.kind].name}</b><small className={q.works ? 'gain' : 'short'}>{q.spoiled ? 'Spoiled by smoke' : q.works ? `${q.count} buildings, works` : `${q.count} of ${QUARTER.least} buildings`}</small></span>
              <button className="small" onClick={() => { game.openBook(null); game.goTo(q); }}>Show</button><button className="small" onClick={() => game.rule({ act: 'dropQuarter', id: q.id })}>Remove</button></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
const QUARTER_GLYPHS: Record<Quarter, GlyphName> = { potters: 'pot', jewellers: 'seal', homes: 'hut', traders: 'scales' };
