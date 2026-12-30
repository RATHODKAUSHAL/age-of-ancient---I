import { type ReactNode, useEffect, useState } from 'react';
import type { Game } from '../../Game';
import { larder, PARTNERS, REQUESTERS, type Resource } from '../../sim/defs';
import { FEASTS } from '../../sim/courtdefs';
import { ROUTES } from '../../story/sites';
import { Glyph, type GlyphName } from '../Glyph';
import { Icon, missing, Price } from '../Price';
import { useHud, useHudFields } from '../store';
import { floodIn } from './Status';

type Tone = 'good' | 'info' | 'bad' | 'danger';
const SIGNS: Record<Tone, GlyphName> = { good: 'check', info: 'info', bad: 'warning', danger: 'spears' };
/** Seconds before the flood when the warning appears. */
const FLOOD_WARNING = 60;

function Alert({ tone, onClick, children }: { tone: Tone; onClick?: () => void; children: ReactNode }) {
  const inside = <><i className={`sign ${tone}`}><Glyph name={SIGNS[tone]} /></i><span>{children}</span></>;
  return onClick ? <button className="card alert" onClick={onClick}>{inside}</button> : <p className="card alert">{inside}</p>;
}

/** Everything that wants to be seen now, the most pressing first. */
export function Alerts({ game }: { game: Game }) {
  return (
    <div className="alerts">
      <Danger game={game} />
      <Matter game={game} />
      <Duty game={game} />
      <Requests game={game} />
      <Trade game={game} />
      <Notices />
    </div>
  );
}

function Danger({ game }: { game: Game }) {
  const { raid, enemy, seconds, dry } = useHudFields('raid', 'enemy', 'seconds', 'dry');
  const { fires, feast } = useHud((s) => s.court);
  const flood = floodIn(seconds);
  return (
    <>
      {fires > 0 && <button className="card alert fire" onClick={() => game.showFire()}><i className="sign danger"><Glyph name="flame" /></i><span>{fires > 1 ? `${fires} buildings are burning!` : 'A building is burning!'}</span></button>}
      {raid.phase !== 'quiet' && (
        <Alert tone="danger" onClick={() => game.showRaid()}>{raid.phase === 'here' ? `${raid.raiders} raider${raid.raiders > 1 ? 's' : ''} attacking!` : `Raid from the ${raid.side} in ${raid.seconds}s`}</Alert>
      )}
      {raid.phase === 'quiet' && enemy && <Alert tone="danger" onClick={() => game.showRaid()}>{enemy.men} warriors of {enemy.name} are coming</Alert>}
      {flood <= FLOOD_WARNING && <Alert tone="bad">{flood ? `Flood in ${flood}s` : 'The river is in flood'}</Alert>}
      {dry && <Alert tone="bad">A dry year: crops grow slowly</Alert>}
      {feast && <Alert tone="good" onClick={() => game.showFeast()}>{FEASTS[feast.kind].name}{feast.begins ? ` in ${feast.begins}s` : `: ${feast.left}s`}</Alert>}
    </>
  );
}

/** Somebody stands before the king and waits for his word. */
function Matter({ game }: { game: Game }) {
  const matter = useHud((s) => s.court.matter);
  const stock = useHud((s) => s.stock);
  const [open, setOpen] = useState(true);
  if (!matter) return null;
  return (
    <section className="card matter" aria-label={matter.title}>
      <header><Glyph name="throne" /><h2>{matter.title}</h2><small className="muted">{matter.seconds}s</small><button className="plain fold" aria-expanded={open} aria-label={open ? 'Fold away' : 'Read it'} onClick={() => setOpen(!open)}><Glyph name="chevron" /></button></header>
      {open && (
        <>
          <p>{matter.text}</p>
          <div className="answers">
            {matter.choices.map((c, i) => {
              const short = c.cost ? missing(stock, c.cost) : '';
              return <button key={c.text} disabled={!!c.blocked || !!short} onClick={() => game.rule({ act: 'choose', id: matter.id, choice: i })}><span>{c.text}</span><small>{c.blocked ?? c.hint}</small>{c.cost && <Price cost={c.cost} short={short} />}</button>;
            })}
          </div>
        </>
      )}
    </section>
  );
}

/** Something the king should see to himself. */
function Duty({ game }: { game: Game }) {
  const duty = useHud((s) => s.court.duty);
  const king = useHud((s) => s.king.on);
  if (!duty) return null;
  return (
    <section className="card request duty" aria-label="A duty of the king">
      <p><b><Glyph name="crown" /> {duty.sent ? 'The heir is on the way' : 'The king is wanted'}</b><small className="muted">{duty.seconds}s</small></p>
      <span>{duty.text}</span>
      <div className="row">
        <button className="small" onClick={() => game.showDuty()}>Show</button>
        {!duty.sent && !king && <button className="small main" onClick={() => game.goToDuty()}>Go there</button>}
        {duty.heirMayGo && <button className="small" title="The heir learns from it. People are half as pleased." onClick={() => game.rule({ act: 'duty', heir: true })}>Send the heir</button>}
      </div>
    </section>
  );
}

/** Faraway places ask for goods. */
function Requests({ game }: { game: Game }) {
  const { requests, stock } = useHudFields('requests', 'stock');
  return requests.map((r) => {
    const have = r.want === 'food' ? larder(stock) : stock[r.want];
    return (
      <section key={r.id} className="card request" aria-label={`Request from ${REQUESTERS[r.who].name}`}>
        <p><b>{REQUESTERS[r.who].name}</b><small className="muted">{r.seconds}s</small></p>
        <div className="row">
          <Icon resource={r.want} />{r.amount}<span className="muted">for</span>
          {(Object.entries(r.reward) as [Resource, number][]).map(([g, n]) => <span key={g}><Icon resource={g} />{n}</span>)}
          <button className={have < r.amount ? 'small' : 'small main'} disabled={have < r.amount} onClick={() => game.answer(r.id)}>{have < r.amount ? `${have} / ${r.amount}` : 'Send'}</button>
        </div>
      </section>
    );
  });
}

/** Traders in the yard, and the village's own ships and carts. */
function Trade({ game }: { game: Game }) {
  const caravan = useHud((s) => s.caravan);
  const voyages = useHud((s) => s.fleet.voyages);
  return (
    <>
      {caravan?.phase === 'trading' && <Alert tone="info" onClick={() => game.showTraders()}>Traders are here: {caravan.secondsLeft}s</Alert>}
      {voyages.map((v) => (
        <Alert key={v.id} tone="info" onClick={() => game.showPartners(true, v.partner)}>
          {PARTNERS[v.partner].bySea ? 'Ship' : 'Cart'} {{ leaving: 'leaving for', away: 'gone to', back: 'coming home from' }[v.phase]} {ROUTES.find((r) => r.id === v.partner)!.to.replace(/ \(.*/, '')}{v.phase === 'away' ? `: ${v.seconds}s` : ''}
        </Alert>
      ))}
    </>
  );
}

/** Each message stays for a few seconds of real time. */
function Notices() {
  const notices = useHud((s) => s.notices);
  const latest = notices.at(-1)?.id ?? 0;
  const [hiddenUpTo, setHidden] = useState(latest); // Skip old messages of a loaded game.
  useEffect(() => {
    const timer = setTimeout(() => setHidden((h) => Math.max(h, latest)), 7000);
    return () => clearTimeout(timer);
  }, [latest]);
  return (
    <div className="notices" role="status">
      {notices.filter((n) => n.id > hiddenUpTo).slice(-3).reverse().map((n) => <Alert key={n.id} tone={n.tone}>{n.text}</Alert>)}
    </div>
  );
}
