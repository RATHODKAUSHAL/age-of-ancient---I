import { useState } from 'react';
import type { Game } from '../Game';
import { AGES } from '../sim/ages';
import { PARTNERS, type PartnerName, RESOURCE_NAMES, type Resource, VOYAGE } from '../sim/defs';
import { ROUTES } from '../story/sites';
import { iconUrl } from './icons';
import { IndusMap } from './IndusMap';
import { Stepper } from './Market';
import { useHudFields } from './store';

const isPartner = (id: string): id is PartnerName => Object.hasOwn(PARTNERS, id);
const FRIENDSHIP = ['Strangers', 'Known to them', 'Welcome guests', 'Good friends', 'Trusted friends'];
/** From 0 to 4. Friends pay up to half more. */
const friendship = (trips: number) => Math.min(4, Math.ceil((trips * VOYAGE.trust * 4) / VOYAGE.trustMost));

/** Where the village can send its own goods, and what comes back for them. */
export function Partners({ game }: { game: Game }) {
  const { partnersOpen, partner, stock, fleet, age, placing } = useHudFields('partnersOpen', 'partner', 'stock', 'fleet', 'age', 'placing');
  if (!partnersOpen || placing) return null;
  const route = ROUTES.find((r) => r.id === partner) ?? ROUTES.find((r) => r.id === 'river')!;
  return (
    <section className="window partners" aria-label="Trade partners">
      <header>
        <h2>Trade partners</h2>
        <button className="close" aria-label="Close" onClick={() => game.showPartners(false)}>×</button>
      </header>
      <div className="partners-body">
        <div className="chart"><IndusMap view="trade" chosen="valley" mine={{}} route={route.id} onSite={() => {}} onRoute={(id) => game.showPartners(true, id)} /></div>
        <div className="deal">
          <h3>{route.to}</h3>
          <p>{route.about}</p>
          {isPartner(route.id)
            ? <Deal key={route.id} game={game} name={route.id} stock={stock} trips={fleet.trust[route.id]} problem={fleet.problems[route.id]} age={age} />
            : <p className="note">Too far for your own carts. Traders who visit your trading yard have been there.</p>}
        </div>
      </div>
    </section>
  );
}

function Deal({ game, name, stock, trips, problem, age }: { game: Game; name: PartnerName; stock: Record<Resource, number>; trips: number; problem: string | null; age: number }) {
  const p = PARTNERS[name];
  // Begin with something the village has.
  const [give, setGive] = useState<Resource>(() => p.wants.reduce((a, b) => (stock[b] > stock[a] ? b : a)));
  const [wanted, setGet] = useState<Resource>(p.gives[0]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [bold, setBold] = useState(false);
  const most = Math.min(game.world.fleet.room(name, give), stock[give]);
  const amount = Math.min(chosen ?? most, most);
  const get = wanted === give ? p.gives.find((r) => r !== give)! : wanted;
  const gain = Math.floor(game.world.fleet.quote(name, give, amount, get) * (bold ? VOYAGE.bold : 1));
  const level = friendship(trips);
  const reasons: Record<string, string> = {
    age: `They will trade with you once you are a ${AGES[p.age].name.toLowerCase()}.`,
    ship: age >= p.age ? 'No trade ship is free. Build one at a boat landing.' : '',
    cart: 'No cart is free. It leaves from a trading yard, one cart for each yard.',
  };
  return (
    <>
      <p className="friends" title="Every trip and every request you answer makes you better friends. Friends pay more.">
        <span aria-hidden>{'●'.repeat(level)}{'○'.repeat(4 - level)}</span> {FRIENDSHIP[level]}
      </p>
      <h3>They want</h3>
      <div className="wants">
        {p.wants.map((r) => (
          <button key={r} aria-pressed={r === give} aria-label={RESOURCE_NAMES[r]} title={RESOURCE_NAMES[r]} onClick={() => { setGive(r); setChosen(null); }}>
            <img src={iconUrl(r)} alt="" /><small>{stock[r]}</small>
          </button>
        ))}
      </div>
      <div className="row">
        <span>Send {RESOURCE_NAMES[give]}</span>
        <Stepper value={amount} step={amount % 5 && amount === most ? amount % 5 : 5} max={most} label={`Amount of ${RESOURCE_NAMES[give]}`} onChange={setChosen} />
      </div>
      <h3>They give</h3>
      <div className="wants">
        {p.gives.map((r) => (
          <button key={r} aria-pressed={r === get} disabled={r === give} aria-label={RESOURCE_NAMES[r]} title={RESOURCE_NAMES[r]} onClick={() => setGet(r)}><img src={iconUrl(r)} alt="" /></button>
        ))}
      </div>
      <p className="sum">You get <b><img src={iconUrl(get)} alt="" />{gain}</b> {RESOURCE_NAMES[get]}</p>
      <label className="bold-way"><input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} /><span>Take the dangerous way <small className="muted">Shorter, and pays {Math.round((VOYAGE.bold - 1) * 100)}% more. Storms and robbers wait there, and you decide what to do.</small></span></label>
      {problem ? <p className="note">{reasons[problem]}</p> : !gain && <p className="note">You have too little {RESOURCE_NAMES[give]} to send.</p>}
      <button className="main" disabled={!!problem || !gain} onClick={() => game.sendGoods(name, give, amount, get, bold)}>{p.bySea ? 'Send the ship' : 'Send the cart'}</button>
      <small className="while">Away for about {Math.round(game.world.fleet.time(name) * (bold ? VOYAGE.hurry : 1))} s, and the way through your valley.</small>
    </>
  );
}
