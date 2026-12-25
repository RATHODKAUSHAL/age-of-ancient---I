import type { Game } from '../Game';
import { NEEDS, type NeedName, REQUESTERS, RESOURCE_NAMES, type Resource } from '../sim/defs';
import { iconUrl, moodIconUrl } from './icons';
import { useHud, useHudFields } from './store';

const NEED_TEXT: Record<NeedName, [name: string, tip: string]> = {
  water: ['Water', 'Homes far from the river need a well nearby.'],
  food: ['Varied food', 'Keep three kinds in the store: grain, fish, meat or milk.'],
  pots: ['Pots', 'A potter\'s kiln makes them. They are handed out every minute.'],
  cloth: ['Cloth', 'Grow cotton and build a weaver.'],
  streets: ['Streets', 'Lay a street beside every house.'],
  drains: ['Clean streets', 'Lay streets with drains beside the houses.'],
  beauty: ['Beauty', 'A temple, the Great Bath and gardens.'],
};

/** A face that shows the mood of the village. It opens the list of what people want. */
export function Mood() {
  const { happiness, needsOpen } = useHudFields('happiness', 'needsOpen');
  const face = happiness >= 70 ? 'happy' : happiness >= 40 ? 'calm' : 'worried';
  return (
    <button className="small mood" aria-expanded={needsOpen} title="Happiness. Happy people work faster. Click to see what they want." onClick={() => useHud.setState({ needsOpen: !needsOpen })}>
      <img src={moodIconUrl(face)} alt="Happiness" />{happiness}%
    </button>
  );
}

/** Stands in the place of the goals while it is open. */
export function Needs() {
  const { happiness, needs, people } = useHudFields('happiness', 'needs', 'people');
  const next = (Object.keys(NEEDS.from) as NeedName[]).filter((n) => NEEDS.from[n] > people).sort((a, b) => NEEDS.from[a] - NEEDS.from[b])[0];
  const worst = [...needs].filter((n) => n.met < 0.95).sort((a, b) => b.weight * (1 - b.met) - a.weight * (1 - a.met))[0];
  return (
    <aside className="needs" aria-label="What people want">
      <header><h2>What people want</h2><button className="close" aria-label="Close" onClick={() => useHud.setState({ needsOpen: false })}>×</button></header>
      {needs.map(({ name, met }) => (
        <p key={name} title={NEED_TEXT[name][1]}>
          <span>{NEED_TEXT[name][0]}</span>
          <span className="bar" role="img" aria-label={`${Math.round(met * 100)}%`}><i style={{ width: `${met * 100}%` }} className={met < 0.5 ? 'low' : ''} /></span>
        </p>
      ))}
      {worst && <p className="tip">{NEED_TEXT[worst.name][0]}: {NEED_TEXT[worst.name][1]}</p>}
      <small>
        {happiness < 40 ? 'Unhappy people work slower.' : happiness >= NEEDS.famous ? 'New people come to live here on their own.' : `From ${NEEDS.famous}% on, new people come by themselves.`}
        {next && ` With ${NEEDS.from[next]} people they will also want ${NEED_TEXT[next][0].toLowerCase()}.`}
      </small>
    </aside>
  );
}

function Ware({ resource, amount }: { resource: Resource; amount: number }) {
  return <b className="goods"><img className="icon" src={iconUrl(resource)} alt={RESOURCE_NAMES[resource]} title={RESOURCE_NAMES[resource]} />{amount}</b>;
}

/** Faraway places ask for goods. */
export function Requests({ game }: { game: Game }) {
  const { requests, stock } = useHudFields('requests', 'stock');
  return requests.map((r) => {
    const have = r.want === 'food' ? stock.food + stock.fish + stock.meat + stock.milk : stock[r.want];
    return (
      <section key={r.id} className="request" aria-label={`Request from ${REQUESTERS[r.who].name}`}>
        <p><b>{REQUESTERS[r.who].name}</b><small>{r.seconds}s</small></p>
        <div className="row">
          <Ware resource={r.want} amount={r.amount} /><span>for</span>
          {(Object.entries(r.reward) as [Resource, number][]).map(([g, n]) => <Ware key={g} resource={g} amount={n} />)}
          <button className="small" disabled={have < r.amount} onClick={() => game.answer(r.id)}>{have < r.amount ? `${have} of ${r.amount}` : 'Send'}</button>
        </div>
      </section>
    );
  });
}
