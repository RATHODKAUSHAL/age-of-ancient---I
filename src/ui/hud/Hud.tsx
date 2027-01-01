import './hud.css';
import './touch.css';
import './phone.css';
import type { Game } from '../../Game';
import { AgesWindow, MomentPage } from '../Ages';
import { Book } from '../Book';
import { MainMenu } from '../MainMenu';
import { Market } from '../Market';
import { Partners } from '../Partners';
import type { Place } from '../../storage';
import { useHud, useHudFields } from '../store';
import { StoryPage } from '../StoryPage';
import { Alerts } from './Alerts';
import { BuildTray } from './BuildTray';
import { Details, TrainBar } from './Details';
import { MapFrame } from './MapFrame';
import { KingBar, KingView, Travel } from './King';
import { AutoNote, NavBar } from './NavBar';
import { ContestView, Feats, GamesWindow } from './Games';
import { KingPad, PlacingBar, TouchTools } from './Touch';
import { Clock, Goods, Guide, Overview, Profile } from './Status';
import { PhoneTop, useTidySheets } from './Phone';

/** Everything that lies over the running game. */
export function Hud({ game, onRestart, onLeave, onTravel }: { game: Game; onRestart: () => void; onLeave: () => void; onTravel: (to: Place) => void }) {
  const on = useHud((s) => s.king.on);
  const gripped = useHud((s) => s.king.gripped);
  const touch = useHud((s) => s.touch);
  const small = useHud((s) => s.small);
  const contest = useHud((s) => s.contest?.kind);
  useTidySheets();
  return (
    // Keep keyboard focus on the game when buttons are clicked with the mouse. Pages with text and sliders behave as usual.
    <div className={`hud${on ? ' kingly' : ''}${on && gripped ? ' gripped' : ''}${touch ? ' touch' : ''}${small ? ' phone' : ''}${contest ? ` contesting${{ race: ' racing', archery: ' aiming', wrestling: '' }[contest]}` : ''}`} onMouseDown={(e) => (e.target as Element).closest('.overlay') || e.preventDefault()}>
      <KingView game={game} />
      {small ? <PhoneTop game={game} /> : (
        <>
          <div className="left">
            <Profile game={game} />
            <Overview game={game} />
            <Guide game={game} />
          </div>
          <Goods />
          <div className="right">
            <Clock game={game} />
            <Alerts game={game} />
          </div>
        </>
      )}
      <MapFrame game={game} />
      <Details game={game} />
      <div className="bottom">
        <AutoNote />
        <PlacingBar game={game} />
        <KingBar game={game} />
        <BuildTray game={game} />
        <NavBar game={game} />
      </div>
      <TouchTools game={game} />
      <KingPad game={game} />
      <ContestView game={game} />
      <Feats />
      <GamesWindow game={game} />
      <MarketWindow game={game} />
      <Travel game={game} onTravel={onTravel} />
      <Partners game={game} />
      <Book game={game} />
      <TrainBar game={game} />
      <AgesWindow game={game} />
      <StoryPage game={game} />
      <MomentPage game={game} onRestart={onRestart} onLeave={onLeave} />
      <MainMenu game={game} onRestart={onRestart} onLeave={onLeave} />
    </div>
  );
}

function MarketWindow({ game }: { game: Game }) {
  const { building, placing } = useHudFields('building', 'placing');
  if (placing || !building || building.building.kind !== 'market' || building.building.progress < 1) return null;
  return <Market key={building.building.id} game={game} info={building} />;
}
