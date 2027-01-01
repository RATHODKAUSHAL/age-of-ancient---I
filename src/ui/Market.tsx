import { useState } from 'react';
import type { Game } from '../Game';
import { isFood, MARKET, RESOURCE_NAMES, RESOURCES, type Resource, WORKPLACE_SLOTS } from '../sim/defs';
import { iconUrl } from './icons';
import { type BuildingInfo, useHudFields } from './store';

const TABS: { name: string; has: (r: Resource) => boolean }[] = [
  { name: 'All', has: () => true },
  { name: 'Food', has: isFood },
  { name: 'Materials', has: (r) => ['wood', 'stone', 'clay', 'bricks'].includes(r) },
  { name: 'Metal', has: (r) => ['copper', 'gold', 'vessels'].includes(r) },
  { name: 'Crafts', has: (r) => ['pottery', 'cotton', 'cloth', 'beads', 'bangles', 'vessels', 'seals'].includes(r) },
];

export function Stepper({ value, step, max, label, onChange }: { value: number; step: number; max: number; label: string; onChange: (v: number) => void }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button aria-label="Less" disabled={value <= 0} onClick={() => onChange(Math.max(0, value - step))}>−</button>
      <b>{value}</b>
      <button aria-label="More" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </span>
  );
}

/** Buying and selling. The village goes on working while it is open. */
export function Market({ game, info }: { game: Game; info: BuildingInfo }) {
  // `glut` is read so that the prices are drawn again when they change.
  const { stock, glut, glory } = useHudFields('stock', 'glut', 'glory');
  const [tab, setTab] = useState(0);
  const [give, setGive] = useState<Resource>('pottery');
  const [wanted, setWanted] = useState<Resource>('gold');
  const [chosen, setChosen] = useState(10);
  const [keep, setKeep] = useState(20);
  const get = wanted === give ? (give === 'gold' ? 'food' : 'gold') : wanted;
  const amount = Math.min(chosen, stock[give]);
  const gain = game.quote(give, get, amount);
  const { rule } = info.building;
  const step = give === 'gold' ? 5 : 10;
  return (
    <section className="window market" aria-label="Market house">
      <header>
        <h2>Market house</h2>
        <button className="close" aria-label="Close" onClick={() => game.clearSelection()}>×</button>
      </header>
      <div className="market-body">
        <div>
          <div className="tabs" role="group" aria-label="Kinds of goods">
            {TABS.map((t, i) => <button key={t.name} className="small" aria-pressed={i === tab} onClick={() => setTab(i)}>{t.name}</button>)}
          </div>
          <h3>Choose what to give</h3>
          <div className="wares">
            {RESOURCES.filter(TABS[tab].has).map((r) => (
              <button key={r} className="ware" aria-pressed={r === give} onClick={() => setGive(r)}>
                <img src={iconUrl(r)} alt="" />
                <span>{RESOURCE_NAMES[r]}</span>
                <b>{stock[r]}</b>
              </button>
            ))}
          </div>
        </div>
        <div className="deal">
          <h3>How much</h3>
          <div className="row">
            <Stepper value={amount} step={step} max={stock[give]} label={`Amount of ${RESOURCE_NAMES[give]}`} onChange={setChosen} />
            <button className="small" onClick={() => setChosen(stock[give])}>All</button>
          </div>
          <h3>What to get for it</h3>
          <div className="wants">
            {RESOURCES.filter((r) => r !== give).map((r) => (
              <button key={r} aria-pressed={r === get} aria-label={RESOURCE_NAMES[r]} title={RESOURCE_NAMES[r]} onClick={() => setWanted(r)}><img src={iconUrl(r)} alt="" /></button>
            ))}
          </div>
          <p className="sum">You get <b><img src={iconUrl(get)} alt="" />{gain}</b> {RESOURCE_NAMES[get]}</p>
          {glory.news && <p className="news-note">{glory.news.text}: {Math.round(Math.abs(glory.news.by - 1) * 100)}% {glory.news.by > 1 ? 'more' : 'less'} for {glory.news.seconds} s. <button className="small" onClick={() => setGive(glory.news!.good)}>{RESOURCE_NAMES[glory.news.good]}</button></p>}
          {glut[give] > 0.15 && <p className="note">The buyers have plenty of this, so the price is {Math.round(glut[give] * 100)}% lower for a while.</p>}
          <button className="main" disabled={!gain} onClick={() => game.sell(give, get, amount)}>{give === 'gold' ? 'Buy now' : 'Sell now'}</button>
          <div className="auto">
            <h3>Automatic trade</h3>
            {rule ? (
              <>
                <p>Sellers give {RESOURCE_NAMES[rule.give]} for {RESOURCE_NAMES[rule.get]} and keep {rule.keep} in the store.</p>
                <button className="small" onClick={() => game.setRule(null)}>Stop this</button>
              </>
            ) : (
              <>
                <div className="row"><span>Always keep</span><Stepper value={keep} step={10} max={500} label="Amount to keep" onChange={setKeep} /></div>
                <button className="small" onClick={() => game.setRule({ give, get, keep })}>Let sellers give {RESOURCE_NAMES[give]} for {RESOURCE_NAMES[get]}</button>
              </>
            )}
            <p className={info.workers ? '' : 'note'}>
              {info.workers ? `${info.workers} of ${WORKPLACE_SLOTS} sellers at work. Each sells ${MARKET.batch} every ${MARKET.every} s.` : 'No sellers yet: send villagers to the market.'}
            </p>
          </div>
        </div>
      </div>
      <footer><button className="small" onClick={() => game.demolish()}>Tear down</button></footer>
    </section>
  );
}
