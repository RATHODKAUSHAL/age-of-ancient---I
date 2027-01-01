import { type ReactNode, useEffect } from 'react';
import type { Game } from '../../Game';
import { Glyph, type GlyphName } from '../Glyph';
import { type Sheet, toggleSheet, useHud, useHudFields } from '../store';
import { Duty, Lines, Matter, type News, Notices, Requests, SIGNS, type Tone, useDangers, useTrade } from './Alerts';
import { KingHead } from './King';
import { Clock, Goods, Guide, Overview, Profile } from './Status';

/** Puts away the open sheet when something larger takes its place. */
export function useTidySheets() {
  const { category, placing, building, person, selected, book, menu, agesOpen, partnersOpen, travelling, gamesOpen } = useHudFields('category', 'placing', 'building', 'person', 'selected', 'book', 'menu', 'agesOpen', 'partnersOpen', 'travelling', 'gamesOpen');
  const on = useHud((s) => s.king.on);
  useEffect(() => useHud.setState({ sheet: null }), [category, placing, building?.building.id, person?.id, !!selected, book, menu, agesOpen, partnersOpen, travelling, gamesOpen, on]);
}

/** A piece of news as a button, with what it says in full once it is pressed. */
interface Token {
  key: string;
  tone: Tone;
  glyph: GlyphName;
  label: string;
  /** Seconds left, or how many there are. */
  badge?: string | number;
  full: ReactNode;
}

/** The top of a small screen. The news are buttons at the edge, so that the map stays free. */
export function PhoneTop({ game }: { game: Game }) {
  const on = useHud((s) => s.king.on);
  const sheet = useHud((s) => s.sheet);
  const tokens = useTokens(game, on);
  const open = tokens.find((t) => sheet === sheetOf(t));
  return (
    <>
      <div className="phone-head">{on ? <KingHead game={game} /> : <Profile game={game} />}<Clock game={game} /></div>
      {!on && <Goods />}
      <div className="phone-news" role="group" aria-label="News">
        {tokens.map((t) => (
          <button key={t.key} className={`token ${t.tone}`} aria-label={t.label} aria-expanded={t === open} onClick={() => toggleSheet(sheetOf(t))}>
            <Glyph name={t.glyph} />{t.badge !== undefined && <em>{t.badge}</em>}
          </button>
        ))}
      </div>
      <div className="phone-talk">
        {open?.full}
        {!open && !on && <Overview game={game} />}
        {!open && !on && <Guide game={game} />}
        {/* Always there, or a message that comes while a card is open would be lost. */}
        <Notices most={1} />
      </div>
    </>
  );
}

const sheetOf = (t: Token): Sheet => `news-${t.key}`;

function useTokens(game: Game, king: boolean): Token[] {
  const dangers = useDangers(game);
  const trade = useTrade(game);
  const requests = useHud((s) => s.requests);
  const { matter, duty } = useHud((s) => s.court);
  const line = (n: News): Token => ({ key: n.key, tone: n.tone, glyph: n.glyph ?? SIGNS[n.tone], label: n.text, badge: n.seconds, full: <Lines news={[n]} /> });
  const tokens = dangers.map(line);
  if (matter) tokens.push({ key: 'matter', tone: 'info', glyph: 'throne', label: matter.title, badge: matter.seconds, full: <Matter game={game} /> });
  if (duty) tokens.push({ key: 'duty', tone: 'info', glyph: 'crown', label: 'The king is wanted', badge: duty.seconds, full: <Duty game={game} /> });
  // On the ground he has his hands full. Trade waits until he is back.
  if (king) return tokens;
  if (requests.length) tokens.push({ key: 'requests', tone: 'info', glyph: 'scales', label: 'Requests for goods', badge: requests.length, full: <Requests game={game} /> });
  if (trade.length) tokens.push({ key: 'trade', tone: 'info', glyph: 'ship', label: 'Traders and voyages', badge: trade.length, full: <Lines news={trade} /> });
  return tokens;
}
