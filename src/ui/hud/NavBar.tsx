import type { Game } from '../../Game';
import { QUARTERS } from '../../sim/courtdefs';
import { LESSONS } from '../../tutorial';
import { Glyph, type GlyphName } from '../Glyph';
import { toggleSheet, useHud, useHudFields } from '../store';

/** Tells what the village is doing by itself. */
export function AutoNote() {
  const auto = useHud((s) => s.auto);
  const quarter = useHud((s) => s.quartering);
  const touch = useHud((s) => s.touch);
  // Fingers get a line with a button to end it: see `PlacingBar`.
  if (quarter && touch) return null;
  if (quarter) return <p className="card auto-note"><b>{QUARTERS[quarter].name}</b> Click where its middle shall be. Right-click ends.</p>;
  return auto && <p className="card auto-note"><b>Auto</b> {auto}</p>;
}

/** On a small screen only these stay in the bar, large enough for a thumb. The rest waits behind More. */
const FIRST = ['Build', 'Court', 'People'];

/** The main parts of the game. */
export function NavBar({ game }: { game: Game }) {
  const { category, book, agesOpen, partnersOpen, menu, lesson, ripe } = useHudFields('category', 'book', 'agesOpen', 'partnersOpen', 'menu', 'lesson', 'ripe');
  const auto = useHud((s) => s.auto !== null);
  const king = useHud((s) => s.king.on);
  const small = useHud((s) => s.small);
  const more = useHud((s) => s.sheet === 'more');
  const reading = !!book || agesOpen || partnersOpen;
  const page = (id: 'court' | 'people' | 'report' | 'cities') => () => game.openBook(book === id ? null : id);
  // Behind an open window the buildings are only hidden, so then they come back.
  const build = () => {
    useHud.setState({ book: null, agesOpen: false, partnersOpen: false });
    if (!category || !reading) game.openCategory(category ? null : 'homes');
  };
  const tabs: { name: string; glyph: GlyphName; key: string; on: boolean; call?: boolean; open: () => void }[] = [
    { name: 'Build', glyph: 'hammer', key: 'B', on: category !== null && !reading, call: lesson !== null && !!LESSONS[lesson].build && !category, open: build },
    { name: 'Court', glyph: 'throne', key: 'O', on: book === 'court' || book === 'rule', open: page('court') },
    { name: 'People', glyph: 'people', key: 'J', on: book === 'people', open: page('people') },
    { name: 'Economy', glyph: 'coins', key: 'I', on: book === 'report' || partnersOpen, open: page('report') },
    { name: 'Research', glyph: 'flask', key: 'C', on: agesOpen, call: ripe && !agesOpen, open: () => useHud.setState({ agesOpen: !agesOpen, book: null, partnersOpen: false }) },
    { name: 'Map', glyph: 'pin', key: 'N', on: book === 'cities', open: page('cities') },
    { name: 'Settings', glyph: 'gear', key: 'Esc', on: menu !== null, open: () => game.openMenu('settings') },
  ];
  const tab = (t: (typeof tabs)[number]) => <button key={t.name} className={t.call ? 'hint' : ''} aria-pressed={t.on} title={`${t.name} (${t.key})`} onClick={t.open}><Glyph name={t.glyph} />{t.name}</button>;
  const kingButton = <button className="king-button" aria-pressed={king} title="Play as the king: walk, ride and fight on the ground (Q)" onClick={() => game.playKing(!king)}><Glyph name="crown" />King</button>;
  const autoButton = (
    <button className="auto-button" aria-pressed={auto} title="The village runs itself: it gathers, builds, trades and defends, and learns from floods and attacks. You can still give orders. (R)" onClick={() => game.toggleAuto()}>
      <Glyph name="wheel" />Auto
    </button>
  );
  if (small) {
    const rest = tabs.filter((t) => !FIRST.includes(t.name));
    return (
      <>
        {more && <div className="card more-tabs" role="group" aria-label="More" onClick={() => useHud.setState({ sheet: null })}>{rest.map(tab)}{autoButton}</div>}
        <nav className="card nav-bar" aria-label="Main">
          {tabs.filter((t) => FIRST.includes(t.name)).map(tab)}
          {kingButton}
          <button className={rest.some((t) => t.call) && !more ? 'hint' : ''} aria-pressed={more || rest.some((t) => t.on)} aria-expanded={more} onClick={() => toggleSheet('more')}><Glyph name="menu" />More</button>
        </nav>
      </>
    );
  }
  return <nav className="card nav-bar" aria-label="Main">{tabs.map(tab)}{kingButton}{autoButton}</nav>;
}
