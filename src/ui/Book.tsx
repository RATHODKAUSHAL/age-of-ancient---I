import { useState } from 'react';
import type { Game } from '../Game';
import { AGES } from '../sim/ages';
import { type BuildingKind, BUILDINGS, MARKET, RESOURCE_NAMES, RESOURCES, type Resource, YEAR } from '../sim/defs';
import { LESSONS, type Lesson, practised } from '../sim/mind';
import { Glyph, type GlyphName } from './Glyph';
import { iconUrl } from './icons';
import { Stepper } from './Market';
import { Families } from './Families';
import { GloryView, SealsView } from './Glory';
import { People } from './People';
import { CourtView, RuleView } from './Court';
import { type BookPage, type CityNote, type MarchNote, useHud, useHudFields } from './store';

const PAGES: { id: BookPage; title: string; glyph: GlyphName }[] = [
  { id: 'court', title: 'Court', glyph: 'throne' },
  { id: 'rule', title: 'Rule', glyph: 'scales' },
  { id: 'glory', title: 'Glory', glyph: 'trophy' },
  { id: 'seals', title: 'Seals', glyph: 'seal' },
  { id: 'people', title: 'People', glyph: 'people' },
  { id: 'families', title: 'Families', glyph: 'hut' },
  { id: 'report', title: 'Economy', glyph: 'coins' },
  { id: 'cities', title: 'Cities', glyph: 'hall' },
  { id: 'lessons', title: 'Lessons', glyph: 'lamp' },
  { id: 'messages', title: 'Messages', glyph: 'horn' },
];
const Good = ({ r, n }: { r: Resource; n?: number }) => <span className="good" title={RESOURCE_NAMES[r]}><img className="icon" src={iconUrl(r)} alt={RESOURCE_NAMES[r]} />{n}</span>;

export function Book({ game }: { game: Game }) {
  const { book, placing } = useHudFields('book', 'placing');
  if (!book || placing) return null;
  return (
    <section className="window city-book" role="dialog" aria-label={PAGES.find((p) => p.id === book)!.title}>
      <header>
        <div className="tabs" role="group" aria-label="Pages">
          {PAGES.map((p) => <button key={p.id} aria-pressed={p.id === book} onClick={() => game.openBook(p.id)}><Glyph name={p.glyph} />{p.title}</button>)}
        </div>
        <button className="close" aria-label="Close" onClick={() => game.openBook(null)}>×</button>
      </header>
      {book === 'court' && <CourtView game={game} />}
      {book === 'rule' && <RuleView game={game} />}
      {book === 'glory' && <GloryView game={game} />}
      {book === 'seals' && <SealsView />}
      {book === 'people' && <People game={game} />}
      {book === 'families' && <Families game={game} />}
      {book === 'report' && <Report game={game} />}
      {book === 'cities' && <Cities game={game} />}
      {book === 'lessons' && <Learned />}
      {book === 'messages' && <Messages game={game} />}
    </section>
  );
}

// ---- Report ------------------------------------------------------------------

function Report({ game }: { game: Game }) {
  const { rates, stock, traded } = useHudFields('rates', 'stock', 'traded');
  const goods = RESOURCES.filter((r) => stock[r] || rates[r].in || rates[r].out);
  const most = Math.max(1, ...goods.map((r) => Math.max(rates[r].in, rates[r].out)));
  return (
    <div className="two-parts">
      <div>
        <h3>Goods in one minute</h3>
        <table className="rates">
          <thead><tr><th scope="col">Good</th><th scope="col">In store</th><th scope="col">Comes in</th><th scope="col">Is used</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {goods.map((r) => {
              const { in: earned, out: used } = rates[r];
              const change = earned - used;
              return (
                <tr key={r}>
                  <th scope="row"><img className="icon" src={iconUrl(r)} alt="" />{RESOURCE_NAMES[r]}</th>
                  <td>{stock[r]}</td>
                  <td className="in"><i style={{ width: `${(earned / most) * 100}%` }} />{earned}</td>
                  <td className="out"><i style={{ width: `${(used / most) * 100}%` }} />{used}</td>
                  <td className={change < 0 ? 'short' : change ? 'gain' : ''}>{change > 0 ? '+' : change < 0 ? '−' : ''}{Math.abs(change)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div>
        <h3>Trade</h3>
        <p>Your ships and carts take goods to faraway partners, who pay well for them. Friends pay even more.</p>
        <div className="row"><button className="main" onClick={() => game.showPartners(true)}>Trade partners</button><button onClick={() => game.openBook('cities')}>Other cities</button></div>
        <p className="muted">Traded so far: {traded} gold.</p>
      </div>
    </div>
  );
}

// ---- Other cities --------------------------------------------------------------

const MOODS: Record<string, string> = { friendly: 'Friends of yours', calm: 'At peace with you', wary: 'They do not trust you', hostile: 'Your enemies' };

function Cities({ game }: { game: Game }) {
  const { cities, city, marches } = useHudFields('cities', 'city', 'marches');
  if (!cities.length) return null;
  const chosen = cities.find((c) => c.id === city) ?? cities[0];
  const nameOf = (id: number) => (id ? cities.find((c) => c.id === id)?.name ?? '' : 'your city');
  return (
    <div className="two-parts cities">
      <div>
        <h3>The richest cities</h3>
        <ol className="city-list">
          {cities.map((c, i) => (
            <li key={c.id}>
              <button aria-pressed={c.id === chosen.id} className={c.id ? c.mood : 'own'} onClick={() => useHud.setState({ city: c.id })}>
                <b className="rank">{i + 1}</b>
                <span><b>{c.name}</b><small>{!c.met ? 'Not found yet' : c.id ? `${AGES[c.age].name}, ${MOODS[c.mood].toLowerCase()}` : AGES[c.age].name}</small></span>
                <em>{c.met ? <Good r="gold" n={c.wealth} /> : '?'}</em>
              </button>
            </li>
          ))}
        </ol>
        {marches.length > 0 && (
          <>
            <h3>On the way</h3>
            <ul className="marches">{marches.map((m) => <MarchLine key={m.id} game={game} m={m} nameOf={nameOf} />)}</ul>
          </>
        )}
      </div>
      <CityPage key={chosen.id} game={game} c={chosen} />
    </div>
  );
}

function MarchLine({ game, m, nameOf }: { game: Game; m: MarchNote; nameOf: (id: number) => string }) {
  const what = m.kind === 'army' ? `${m.men} ${m.from ? 'warriors' : 'of your soldiers'}` : 'A cart';
  const goods = (Object.entries(m.goods) as [Resource, number][]).filter(([, n]) => n > 0);
  return (
    <li className={m.kind === 'army' && m.from && !m.to ? 'short' : ''}>
      <span>{what} {m.phase === 'back' ? `back from ${nameOf(m.to)} to ${nameOf(m.from)}` : m.phase === 'there' ? `from ${nameOf(m.from)} at ${nameOf(m.to)}` : `from ${nameOf(m.from)} to ${nameOf(m.to)}`} {goods.map(([r, n]) => <Good key={r} r={r} n={n} />)}</span>
      {m.kind === 'army' && !m.from && m.phase === 'out' && <button className="small" onClick={() => game.recall(m.id)}>Call back</button>}
    </li>
  );
}

function CityPage({ game, c }: { game: Game; c: CityNote }) {
  if (!c.id) {
    return (
      <div className="deal">
        <h3>Your city</h3>
        <p>{AGES[c.age].name} with {c.people} people. It is worth {c.wealth} gold, with all its buildings and stores.</p>
        <p>The other cities grow by themselves. They build, learn, trade with each other and go to war. Be a better customer than they are, or your trade partners give you up to a fifth less.</p>
        <p>Find cities by following the tracks. Then you can trade with them from your trading yard, send gifts, or march on them.</p>
      </div>
    );
  }
  if (!c.met) {
    return (
      <div className="deal">
        <h3>Unknown city</h3>
        <p>Nobody has been there. Send someone along a track through the unknown land, or wait until their traders visit you.</p>
      </div>
    );
  }
  return (
    <div className="deal">
      <h3>{c.name} <button className="small" onClick={() => game.showCity(c.id)}>Show</button></h3>
      <p className={`mood-line ${c.mood}`}>{MOODS[c.mood]}</p>
      <dl className="city-facts">
        <div><dt>Age</dt><dd>{AGES[c.age].name}</dd></div>
        <div><dt>People</dt><dd>{c.people}</dd></div>
        <div><dt>Soldiers</dt><dd>{c.soldiers}</dd></div>
        <div><dt>Wars won</dt><dd>{c.won} of {c.won + c.lost}</dd></div>
      </dl>
      <p>{c.doing}{c.doing && '. '}{c.lessons.length > 0 && <>They have learned: {c.lessons.map((l) => LESSONS[l].name.toLowerCase()).join(', ')}. </>}{c.foes.length > 0 && <>They quarrel with {c.foes.join(' and ')}.</>}</p>
      <CityTrade game={game} c={c} />
      <War game={game} c={c} />
    </div>
  );
}

function CityTrade({ game, c }: { game: Game; c: CityNote }) {
  const { stock, cartFree } = useHudFields('stock', 'cartFree');
  const mine = RESOURCES.filter((r) => stock[r] > 0);
  const theirs = (Object.keys(c.spare) as Resource[]).sort((a, b) => (c.prices[a] ?? 1) - (c.prices[b] ?? 1)).slice(0, 7);
  // Begin with what they pay best for.
  const [offered, setGive] = useState<Resource>(() => [...mine].filter((r) => r !== 'gold' && stock[r] * MARKET.worth[r] > 6).sort((a, b) => (c.prices[b] ?? 0) - (c.prices[a] ?? 0))[0] ?? mine[0] ?? 'wood');
  const [wanted, setGet] = useState<Resource | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const give = offered;
  const { rivals } = game.world;
  const most = Math.min(rivals.room(give), stock[give]);
  const amount = Math.min(chosen ?? most, most);
  // Without a choice, the good that brings most.
  const value = (r: Resource) => rivals.quote(c.id, give, amount, r) * MARKET.worth[r];
  const get = wanted && wanted !== give && theirs.includes(wanted) ? wanted : theirs.filter((r) => r !== give).sort((a, b) => value(b) - value(a))[0];
  const gain = get ? rivals.quote(c.id, give, amount, get) : 0;
  const price = c.prices[give] ?? 1;
  return (
    <>
      <h3>Trade</h3>
      <div className="wants">
        {mine.map((r) => (
          <button key={r} aria-pressed={r === give} aria-label={`Give ${RESOURCE_NAMES[r]}`} title={`${RESOURCE_NAMES[r]}: they pay ${(c.prices[r] ?? 1) > 1.1 ? 'well' : (c.prices[r] ?? 1) < 0.9 ? 'little' : 'fairly'}`} onClick={() => { setGive(r); setChosen(null); }}>
            <img src={iconUrl(r)} alt="" /><small className={(c.prices[r] ?? 1) > 1.1 ? 'gain' : ''}>{stock[r]}</small>
          </button>
        ))}
      </div>
      <div className="row">
        <span>Send {RESOURCE_NAMES[give]}{price > 1.1 ? ': they need it' : ''}</span>
        <Stepper value={amount} step={amount % 5 && amount === most ? amount % 5 : 5} max={most} label={`Amount of ${RESOURCE_NAMES[give]}`} onChange={setChosen} />
      </div>
      <p>For</p>
      <div className="wants">
        {theirs.map((r) => <button key={r} aria-pressed={r === get} disabled={r === give} aria-label={`Get ${RESOURCE_NAMES[r]}`} title={RESOURCE_NAMES[r]} onClick={() => setGet(r)}><img src={iconUrl(r)} alt="" /></button>)}
      </div>
      {get && gain > 0 && gain === c.spare[get] && <p className="note">That is all the {RESOURCE_NAMES[get]} they can spare.</p>}
      {!cartFree && <p className="note">No cart is free. It leaves from a trading yard, one cart for each yard.</p>}
      {c.mood === 'hostile' && <p className="note">They do not trade with an enemy. A gift may help.</p>}
      <div className="row">
        <button className="main" disabled={!cartFree || !gain} onClick={() => game.deal(c.id, give, amount, get!)}>Trade for {get ? <Good r={get} n={gain} /> : 'nothing'}</button>
        <button disabled={!cartFree || !amount} title="A gift makes them like you better" onClick={() => game.deal(c.id, give, amount, null)}>Send as a gift</button>
      </div>
    </>
  );
}

function War({ game, c }: { game: Game; c: CityNote }) {
  const force = useHud((s) => s.force);
  const [asking, setAsking] = useState(false);
  const chance = c.odds > 1.2 ? 'You are much stronger.' : c.odds > 1 ? 'You are a little stronger.' : c.odds > 0.85 ? 'It could go either way.' : 'They are stronger, behind their walls.';
  return (
    <>
      <h3>War</h3>
      {!force ? <p>You have no soldiers. An army house trains them.</p> : (
        <>
          <p>{force} of your soldiers against {c.soldiers}. {chance} The winner takes goods home, and the city will not forget it.</p>
          {asking ? (
            <div className="row"><span>Your village has no guard meanwhile.</span><button className="danger" onClick={() => { game.march(c.id); setAsking(false); }}>March</button><button onClick={() => setAsking(false)}>Stay</button></div>
          ) : <button onClick={() => setAsking(true)}><Glyph name="spears" />March on {c.name}</button>}
        </>
      )}
    </>
  );
}

// ---- Lessons and messages ------------------------------------------------------

function Learned() {
  const { lessons, practice } = useHudFields('lessons', 'practice');
  const crafts = (Object.entries(practice) as [BuildingKind, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return (
    <div className="two-parts learned">
      <div>
        <h3>From what happened</h3>
        {!lessons.length && <p>Nothing yet. Floods, raids, hunger and hot summers teach your people what to do better.</p>}
        <ul>
          {lessons.map((l: Lesson) => <li key={l}><Glyph name={LESSON_GLYPHS[l]} /><div><b>{LESSONS[l].name}</b><small>{LESSONS[l].why}</small><p>{LESSONS[l].change}</p></div></li>)}
        </ul>
      </div>
      <div>
        <h3>From daily work</h3>
        {!crafts.length && <p>Workshops get quicker with practice.</p>}
        <ul className="crafts">
          {crafts.map(([kind, n]) => {
            const quick = Math.round((practised({ practice } as never, kind) - 1) * 100);
            return <li key={kind}><b>{BUILDINGS[kind].name}</b><small>{Math.round(n)} pieces of work{quick ? `, now ${quick}% quicker` : ''}</small></li>;
          })}
        </ul>
      </div>
    </div>
  );
}
const LESSON_GLYPHS: Record<Lesson, GlyphName> = {
  shelter: 'hall', soldiers: 'spears', walls: 'wall', towers: 'wall', highFields: 'grain', canals: 'drop', highHomes: 'hut', stores: 'pot', tanks: 'drop', neighbours: 'village',
};

function Messages({ game }: { game: Game }) {
  const log = useHud((s) => s.log);
  const [only, setOnly] = useState<'all' | 'good' | 'bad' | 'info'>('all');
  const list = log.filter((n) => only === 'all' || n.tone === only).reverse();
  return (
    <div className="messages">
      <div className="row" role="group" aria-label="Show">
        {([['all', 'All'], ['bad', 'Trouble'], ['good', 'Good news'], ['info', 'Other']] as const).map(([id, name]) => <button key={id} className="small" aria-pressed={only === id} onClick={() => setOnly(id)}>{name}</button>)}
      </div>
      {!list.length && <p>No messages here.</p>}
      <ol>
        {list.map((n) => (
          <li key={n.id} className={n.tone}>
            <time>{n.time === undefined ? '' : `Year ${Math.floor(n.time / YEAR) + 1}, ${Math.floor(n.time / 60)}:${String(n.time % 60).padStart(2, '0')}`}</time>
            <span>{n.text}</span>
            {n.at && <button className="small" onClick={() => { game.openBook(null); game.goTo(n.at!); }}>Go there</button>}
          </li>
        ))}
      </ol>
    </div>
  );
}
