import { useState } from 'react';
import type { Game } from '../../Game';
import { OVERLAYS, type OverlayName } from '../../render/Overlay';
import { Glyph, type GlyphName } from '../Glyph';
import { Minimap } from '../Minimap';
import { toggleSheet, useHud, useHudFields } from '../store';

const SIGNS: Record<OverlayName, GlyphName> = { water: 'drop', happiness: 'face', streets: 'road', flood: 'waves' };

/** The small map, and what can be shown on it and on the ground. */
export function MapFrame({ game }: { game: Game }) {
  const { overlay, wholeMap } = useHudFields('overlay', 'wholeMap');
  const [choosing, setChoosing] = useState(false);
  const shown = overlay && OVERLAYS[overlay];
  const small = useHud((s) => s.small);
  const open = useHud((s) => s.sheet === 'map');
  if (small && !open) {
    return (
      <div className="map-frame">
        <div className="card map-tools"><button className="round" aria-label="Small map" aria-pressed={!!overlay || wholeMap} onClick={() => toggleSheet('map')}><Glyph name="land" /></button></div>
      </div>
    );
  }
  return (
    <div className="map-frame">
      <div className="card map"><Minimap game={game} /></div>
      <div className="card map-tools" role="group" aria-label="Map">
        <button className="round" aria-pressed={choosing || !!overlay} aria-expanded={choosing} aria-label="Layers" title="Show on the ground (V)" onClick={() => setChoosing(!choosing)}><Glyph name="layers" /></button>
        <button className="round" aria-label="Back to the village" title="Back to the village (H)" onClick={() => game.goHome()}><Glyph name="pin" /></button>
        <button className="round" aria-pressed={wholeMap} aria-label="All land" title="Show all known land (Z)" onClick={() => game.setWholeMap(!wholeMap)}><Glyph name="expand" /></button>
        {small && <button className="round" aria-label="Close the map" onClick={() => toggleSheet('map')}><Glyph name="chevron" /></button>}
      </div>
      {(choosing || shown) && (
        <aside className="card legend" aria-label="Layers">
          {choosing && (Object.keys(OVERLAYS) as OverlayName[]).map((o) => (
            <button key={o} className="plain line" aria-pressed={overlay === o} onClick={() => { game.setOverlay(overlay === o ? null : o); setChoosing(false); }}><Glyph name={SIGNS[o]} />{OVERLAYS[o].name}</button>
          ))}
          {!choosing && shown && (
            <>
              <header><b>{shown.name}</b><button className="close" aria-label="Close" onClick={() => game.setOverlay(null)}>×</button></header>
              {shown.signs.map(([color, text]) => <p key={text}><i style={{ background: color }} />{text}</p>)}
            </>
          )}
        </aside>
      )}
    </div>
  );
}
