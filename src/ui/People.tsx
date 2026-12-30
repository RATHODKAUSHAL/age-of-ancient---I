import type { Game } from '../Game';
import { BUILDINGS, NEEDS, type NeedName, RESOURCE_NAMES } from '../sim/defs';
import { Glyph } from './Glyph';
import { useHudFields } from './store';

const NEED_TEXT: Record<NeedName, [name: string, tip: string]> = {
  water: ['Water', 'Homes far from the river need a well nearby.'],
  food: ['Varied food', 'Keep three kinds in the store: grain, fish, meat or milk.'],
  pots: ['Pots', 'A potter\'s kiln makes them. They are handed out every minute.'],
  cloth: ['Cloth', 'Grow cotton and build a weaver.'],
  streets: ['Streets', 'Lay a street beside every house.'],
  drains: ['Clean streets', 'Lay streets with drains beside the houses.'],
  beauty: ['Beauty', 'A temple, the Great Bath and gardens.'],
};

/** What people want, and where they work. */
export function People({ game }: { game: Game }) {
  const { happiness, needs, people, guards, idle, ill } = useHudFields('happiness', 'needs', 'people', 'guards', 'idle', 'ill');
  const next = (Object.keys(NEEDS.from) as NeedName[]).filter((n) => NEEDS.from[n] > people).sort((a, b) => NEEDS.from[a] - NEEDS.from[b])[0];
  return (
    <div className="two-parts">
      <div>
        <h3>What people want</h3>
        <ul className="needs">
          {needs.map(({ name, met }) => (
            <li key={name}>
              <span>{NEED_TEXT[name][0]}</span>
              <span className="bar" role="img" aria-label={`${Math.round(met * 100)}%`}><i style={{ width: `${met * 100}%` }} className={met < 0.5 ? 'low' : ''} /></span>
              {met < 0.95 && <small className="muted">{NEED_TEXT[name][1]}</small>}
            </li>
          ))}
        </ul>
        <p className={ill ? 'short' : 'muted'}>{ill ? `${ill} ${ill === 1 ? 'person is' : 'people are'} ill. Healers, wells and streets with drains help.` : 'Nobody is ill.'}</p>
        <p className="muted">
          {happiness < 40 ? 'Unhappy people work slower.' : happiness >= NEEDS.famous ? 'New people come to live here on their own.' : `From ${NEEDS.famous}% happiness on, new people come by themselves.`}
          {next && ` With ${NEEDS.from[next]} people they will also want ${NEED_TEXT[next][0].toLowerCase()}.`}
        </p>
        <div className="row">
          <button onClick={() => { game.openBook(null); game.selectAll(); }}><Glyph name="people" />Choose villagers</button>
          <button disabled={!guards} onClick={() => { game.openBook(null); game.selectGuards(); }}><Glyph name="shield" />Choose soldiers</button>
          <button disabled={!idle} onClick={() => { game.openBook(null); game.nextIdle(); }}>Next idle ({idle})</button>
        </div>
      </div>
      <Workplaces game={game} />
    </div>
  );
}

function Workplaces({ game }: { game: Game }) {
  const { places } = useHudFields('places');
  return (
    <div>
      <h3>Workplaces</h3>
      {!places.length && <p>Nobody has a workplace yet. Build a farm or a workshop.</p>}
      <ul className="places-of-work">
        {places.map((p) => (
          <li key={p.kind}>
            <button onClick={() => { game.openBook(null); game.inspect(p.id); }} title="Show it">
              <img src={game.thumbnails[p.kind]} alt="" />
              <span><b>{BUILDINGS[p.kind].name}{p.count > 1 ? ` × ${p.count}` : ''}</b>
                <small className={p.short.length || p.workers < p.slots ? 'short' : ''}>{p.short.length ? <>Needs {p.short.map((r) => RESOURCE_NAMES[r]).join(' and ')}</> : p.workers < p.slots ? `${p.slots - p.workers} more could work here` : 'Every place is taken'}</small></span>
              <em>{p.workers}/{p.slots}</em>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
