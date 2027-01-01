import { type ReactNode, useEffect, useState } from 'react';
import type { Game } from '../../Game';
import { larder, PARTNERS, REQUESTERS, type Resource } from '../../sim/defs';
import { FEASTS } from '../../sim/courtdefs';
import { ROUTES } from '../../story/sites';
import { Glyph, type GlyphName } from '../Glyph';
import { Icon, missing, Price } from '../Price';
import { useHud, useHudFields } from '../store';
import { floodIn } from './Status';

export type Tone = 'good' | 'info' | 'bad' | 'danger';
export const SIGNS: Record<Tone, GlyphName> = { good: 'check', info: 'info', bad: 'warning', danger: 'spears' };
/** Seconds before the flood when the warning appears. */
const FLOOD_WARNING = 60;

function Alert({ tone, glyph = SIGNS[tone], onClick, children }: { tone: Tone; glyph?: GlyphName; onClick?: () => void; children: ReactNode }) {
  const inside = <><i className={`sign ${tone}`}><Glyph name={glyph} /></i><span>{children}</span></>;
  return onClick ? <button className="card alert" onClick={onClick}>{inside}</button> : <p className="card alert">{inside}</p>;
}

/** Everything that wants to be seen now, the most pressing first. */
export function Alerts({ game }: { game: Game }) {
  const dangers = useDangers(game);
  const trade = useTrade(game);
  return (
    <div className="alerts">
      <Lines news={dangers} />
      <Matter game={game} />
      <Duty game={game} />
      <Requests game={game} />
      <Lines news={trade} />
      <Notices />
    </div>
  );
}

/** One line of news, such as a raid or a ship that left. */
export interface News {
  key: string;
  tone: Tone;
  glyph?: GlyphName;
  text: string;
  /** Seconds left, for the places that have no room for the text. */
  seconds?: number;
  show?: () => void;
}

/** What threatens the village or stirs all of it. */
export function useDangers(game: Game): News[] {
  const { raid, enemy, seconds, dry } = useHudFields('raid', 'enemy', 'seconds', 'dry');
  const { fires, feast } = useHud((s) => s.court);
  const games = useHud((s) => s.games);
  const waits = useHud((s) => s.glory.waits);
  const flood = floodIn(seconds);
  const news: News[] = [];
  if (fires > 0) news.push({ key: 'fire', tone: 'danger', glyph: 'flame', text: fires > 1 ? `${fires} buildings are burning!` : 'A building is burning!', show: () => game.showFire() });
  if (raid.phase === 'here') news.push({ key: 'raid', tone: 'danger', text: `${raid.raiders} raider${raid.raiders > 1 ? 's' : ''} attacking!`, show: () => game.showRaid() });
  else if (raid.phase !== 'quiet') news.push({ key: 'raid', tone: 'danger', text: `Raid from the ${raid.side} in ${raid.seconds}s`, seconds: raid.seconds, show: () => game.showRaid() });
  else if (enemy) news.push({ key: 'raid', tone: 'danger', text: `${enemy.men} warriors of ${enemy.name} are coming`, show: () => game.showRaid() });
  if (flood <= FLOOD_WARNING) news.push({ key: 'flood', tone: 'bad', glyph: 'waves', text: flood ? `Flood in ${flood}s` : 'The river is in flood', seconds: flood || undefined });
  if (dry) news.push({ key: 'dry', tone: 'bad', glyph: 'sun', text: 'A dry year: crops grow slowly' });
  if (feast) news.push({ key: 'feast', tone: 'good', glyph: 'drum', text: `${FEASTS[feast.kind].name}${feast.begins ? ` in ${feast.begins}s` : `: ${feast.left}s`}`, seconds: feast.begins || feast.left, show: () => game.showFeast() });
  if (games?.left) news.push({ key: 'games', tone: 'good', glyph: 'trophy', text: `Festival games: take part! ${games.seconds}s`, seconds: games.seconds, show: () => game.openGames(true) });
  if (waits) news.push({ key: 'glory', tone: 'good', glyph: 'star', text: waits === 'gift' ? 'A gift waits for you today' : 'Choose a challenge for this year', show: () => game.openBook('glory') });
  return news;
}

/** Traders in the yard, and the village's own ships and carts. */
export function useTrade(game: Game): News[] {
  const caravan = useHud((s) => s.caravan);
  const voyages = useHud((s) => s.fleet.voyages);
  const rumour = useHud((s) => s.glory.news);
  const news: News[] = [];
  if (caravan?.phase === 'trading') news.push({ key: 'traders', tone: 'info', text: `Traders are here: ${caravan.secondsLeft}s`, show: () => game.showTraders() });
  if (rumour) news.push({ key: 'rumour', tone: rumour.by > 1 ? 'good' : 'info', glyph: 'scales', text: `${rumour.text}: ${rumour.by > 1 ? '+' : '−'}${Math.round(Math.abs(rumour.by - 1) * 100)}%, ${rumour.seconds}s`, show: () => game.showPartners(true) });
  for (const v of voyages) {
    const way = { leaving: 'leaving for', away: 'gone to', back: 'coming home from' }[v.phase];
    const to = ROUTES.find((r) => r.id === v.partner)!.to.replace(/ \(.*/, '');
    news.push({ key: `voyage-${v.id}`, tone: 'info', text: `${PARTNERS[v.partner].bySea ? 'Ship' : 'Cart'} ${way} ${to}${v.phase === 'away' ? `: ${v.seconds}s` : ''}`, show: () => game.showPartners(true, v.partner) });
  }
  return news;
}

/** The same news in full, one below the other. */
export const Lines = ({ news }: { news: News[] }) => news.map((n) => <Alert key={n.key} tone={n.tone} glyph={n.glyph} onClick={n.show}>{n.text}</Alert>);

/** Somebody stands before the king and waits for his word. */
export function Matter({ game }: { game: Game }) {
  const matter = useHud((s) => s.court.matter);
  const stock = useHud((s) => s.stock);
  const [open, setOpen] = useState(true);
  if (!matter) return null;
  return (
    <section className="card matter" aria-label={matter.title}>
      <header><Glyph name="throne" /><h2>{matter.title}</h2>{matter.later && <small className="tale">The story goes on</small>}<small className="muted">{matter.seconds}s</small><button className="plain fold" aria-expanded={open} aria-label={open ? 'Fold away' : 'Read it'} onClick={() => setOpen(!open)}><Glyph name="chevron" /></button></header>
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
export function Duty({ game }: { game: Game }) {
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
export function Requests({ game }: { game: Game }) {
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

/** Each message stays for a few seconds of real time. */
export function Notices({ most = 3 }: { most?: number }) {
  const notices = useHud((s) => s.notices);
  const latest = notices.at(-1)?.id ?? 0;
  const [hiddenUpTo, setHidden] = useState(latest); // Skip old messages of a loaded game.
  useEffect(() => {
    const timer = setTimeout(() => setHidden((h) => Math.max(h, latest)), 7000);
    return () => clearTimeout(timer);
  }, [latest]);
  return (
    <div className="notices" role="status">
      {/* A goal that was reached has a banner of its own. */}
      {notices.filter((n) => n.id > hiddenUpTo && !n.text.startsWith('Goal reached:')).slice(-most).reverse().map((n) => <Alert key={n.id} tone={n.tone}>{n.text}</Alert>)}
    </div>
  );
}
