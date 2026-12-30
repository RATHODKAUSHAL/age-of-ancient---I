import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SITE_IDS, type SiteId } from '../sim/sites';
import { at, LAND, MAP_HEIGHT, MAP_WIDTH, RIVERS } from '../story/mapShapes';
import { OTHER_SITES, ROUTES, SITES } from '../story/sites';
import type { Place, VillageNote } from '../storage';
import { iconUrl } from './icons';
import type { Resource } from '../sim/defs';

export type MapView = 'villages' | 'trade';

/** Mountain chains, as lines in degrees, with the number of rows of peaks. */
const RANGES: [rows: number, line: [number, number][]][] = [
  [3, [[73, 35], [76, 33.8], [79, 31.6], [82, 29.8], [86, 28.2], [92, 28]]],
  [3, [[66, 34.7], [69, 35.6], [72, 36.4], [75.5, 36.2], [79, 35]]],
  [2, [[67.4, 26], [67.1, 28], [69.6, 30.2], [70, 32.2], [70.4, 33.6]]],
  [2, [[59, 26.6], [62, 26.5], [65, 26.6], [66.4, 27.6]]],
  [1, [[73, 24.7], [74, 26], [75.4, 27.6]]],
  [1, [[74.3, 22.1], [77, 22.6], [80, 22.8]]],
  [1, [[73.6, 19.6], [73.9, 17], [74.9, 14], [76, 11.6], [77, 9.4]]],
  [3, [[46, 35.6], [48.6, 33.2], [51.4, 30.6], [54.4, 28.6], [57, 28]]],
  [2, [[50, 36.4], [53, 36], [57, 37]]],
  [1, [[56.3, 25.2], [57.4, 23.4], [59, 22.6]]],
  [1, [[43.4, 13.8], [42.6, 17.4], [40.6, 20.4]]],
];
/** Where the people of this civilisation lived, roughly. */
const AREA: [number, number][] = [
  [61.8, 25.3], [63.5, 26.4], [66, 27], [67, 29.6], [69.2, 30.8], [70.6, 32.6], [73.4, 33.2], [75.4, 32.4], [77.2, 30.6], [77.8, 28.8],
  [76, 28.2], [73.6, 27.8], [71.4, 26.4], [70.6, 24.8], [72.4, 24], [73.2, 22.4], [72.8, 21.2], [71.4, 20.7], [69, 21.8], [68.6, 23.2], [67, 24.4], [66.4, 25.2], [64, 25],
];
const SEAS: [string, number, number, number][] = [['Arabian Sea', 65.6, 22.2, 0], ['Bay of Bengal', 88.2, 15, 0], ['Persian Gulf', 51.4, 27.3, 38]];

/** Always the same "random" numbers, so the map never changes. */
const wobble = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

function ranges() {
  const peaks: [number, number, number][] = [];
  let n = 0;
  for (const [rows, line] of RANGES) {
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = at(...line[i - 1]);
      const [x1, y1] = at(...line[i]);
      const length = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.round(length / 9));
      for (let s = 0; s < steps; s++) {
        for (let row = 0; row < rows; row++) {
          n++;
          const t = (s + wobble(n) * 0.7) / steps;
          const off = (row - (rows - 1) / 2) * 9 + (wobble(n + 500) - 0.5) * 6;
          const nx = -(y1 - y0) / length;
          const ny = (x1 - x0) / length;
          peaks.push([x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off, 4.5 + wobble(n + 900) * 4 + (rows === 3 ? 1.5 : 0)]);
        }
      }
    }
  }
  // Those further down stand in front.
  peaks.sort((a, b) => a[1] - b[1]);
  return peaks;
}

/** A smooth line through all points. */
function curve(points: [number, number][], closed = false): string {
  const p = points.map(([lon, lat]) => at(lon, lat));
  const get = (i: number) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))]);
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < p.length - (closed ? 0 : 1); i++) {
    const [a, b, c, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return closed ? `${d}Z` : d;
}

interface Box {
  x: number;
  y: number;
  w: number;
}

/** Which part of the map to show so that `view` lies in the part of the window that no panel covers. It leans towards the chosen place. */
function frame(view: MapView, chosen: Place, width: number, height: number): Box {
  const wide = width > 1000;
  const [left, right] = wide ? (view === 'villages' ? [362, 382] : [20, 400]) : [0, 0];
  const [lon0, lat0, lon1, lat1] = view === 'villages' ? [61.5, 35.2, 78.4, 20.2] : [44, 40.6, 80, 11];
  const [x0, y0] = at(lon0, lat0);
  const [x1, y1] = at(lon1, lat1);
  // Never more than there is of the map.
  const all = Math.min(Math.max((x1 - x0) / (width - left - right), (y1 - y0) / height), MAP_WIDTH / width, MAP_HEIGHT / height);
  const near = view === 'villages' && chosen !== 'valley' ? at(SITES[chosen].lon, SITES[chosen].lat) : null;
  const scale = near ? all * 0.9 : all;
  const [cx, cy] = near ? [(x0 + x1) * 0.42 + near[0] * 0.16, (y0 + y1) * 0.42 + near[1] * 0.16] : [(x0 + x1) / 2, (y0 + y1) / 2];
  const w = width * scale;
  const h = height * scale;
  const clamp = (v: number, most: number) => Math.max(0, Math.min(most, v));
  return { x: clamp(cx - (left + (width - left - right) / 2) * scale, MAP_WIDTH - w), y: clamp(cy - h / 2, MAP_HEIGHT - h), w };
}

/** Text and signs keep their size on the screen, whatever the zoom. */
function Sign({ lon, lat, scale, children }: { lon: number; lat: number; scale: number; children: ReactNode }) {
  const [x, y] = at(lon, lat);
  return <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(4)})`}>{children}</g>;
}

interface Props {
  view: MapView;
  chosen: Place;
  /** Places with a village of the player. */
  mine: Partial<Record<Place, VillageNote>>;
  route: string | null;
  /** The place under the mouse, on the map or in a list beside it. */
  hovered?: Place | null;
  onHover?: (site: SiteId | null) => void;
  onSite: (site: SiteId) => void;
  onRoute: (id: string) => void;
}

/** My own drawing of the lands around the Arabian Sea. It shows no borders of today. */
export function IndusMap({ view, chosen, mine, route, hovered, onHover, onSite, onRoute }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => setSize({ width: Math.max(1, el.clientWidth), height: Math.max(1, el.clientHeight) });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const goal = useMemo(() => frame(view, chosen, size.width, size.height), [view, chosen, size]);
  const [box, setBox] = useState(goal);
  const shown = useRef({ box, view, chosen });
  useEffect(() => {
    const from = shown.current.box;
    const travels = (shown.current.view !== view || shown.current.chosen !== chosen) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let handle = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = travels ? Math.min(1, Math.max(0, now - start) / 900) : 1;
      const e = t * t * (3 - 2 * t);
      const next = { x: from.x + (goal.x - from.x) * e, y: from.y + (goal.y - from.y) * e, w: from.w + (goal.w - from.w) * e };
      shown.current = { box: next, view, chosen };
      setBox(next);
      if (t < 1) handle = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(handle);
  }, [goal, view, chosen]);

  const land = useMemo(() => <Land />, []);
  const scale = box.w / size.width;
  const trade = view === 'trade';
  return (
    <div ref={host} className="indus-map">
      <svg viewBox={`${box.x} ${box.y} ${box.w} ${size.height * scale}`} role="group" aria-label={trade ? 'Map of the trade routes' : 'Map of the Indus civilisation'}>
        {land}
        {SEAS.map(([name, lon, lat, turn]) => (
          <Sign key={name} lon={lon} lat={lat} scale={scale}><text className="sea-name" transform={`rotate(${turn})`} style={{ fontSize: turn ? 13 : undefined }}>{name}</text></Sign>
        ))}
        <Sign lon={trade ? 76.9 : 76.2} lat={trade ? 19.4 : 24.6} scale={scale}><text className="land-name">India</text></Sign>
        <Sign lon={trade ? 82.6 : 76.6} lat={trade ? 31.4 : 34.4} scale={scale}><text className="range-name" transform={`rotate(${trade ? 22 : 34})`}>Himalayas</text></Sign>
        <Sign lon={trade ? 71.2 : 70.7} lat={trade ? 25.5 : 27.5} scale={scale}><text className="desert-name">Thar</text></Sign>
        {trade ? (
          <>
            {ROUTES.map((r) => (
              <g key={r.id} className={r.id === route ? 'route chosen' : 'route'} onClick={() => onRoute(r.id)}>
                <path className="hit" d={curve(r.path)} />
                <path className="edge" d={curve(r.path)} style={{ strokeWidth: 5.5 * scale }} />
                <path className="core" d={curve(r.path)} style={{ strokeWidth: 2.6 * scale }} strokeDasharray={r.bySea ? `${7 * scale} ${5 * scale}` : undefined} />
              </g>
            ))}
            {ROUTES.map((r) => {
              const west = r.path.at(-1)![0] < 60;
              return (
                <Sign key={r.id} lon={r.lon} lat={r.lat} scale={scale}>
                  <g className={r.id === route ? 'partner chosen' : 'partner'} role="button" tabIndex={0} aria-label={`${r.to}: ${r.goods}`} onClick={() => onRoute(r.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onRoute(r.id)}>
                    <circle r="17" /><image href={iconUrl(r.icon as Resource)} x="-11" y="-11" width="22" height="22" />
                    <text y={west ? 34 : 33} textAnchor="middle">{r.to}</text>
                  </g>
                </Sign>
              );
            })}
            {(['harappa', 'mohenjodaro', 'lothal'] as const).map((id) => (
              <Sign key={id} lon={SITES[id].lon} lat={SITES[id].lat} scale={scale}>
                <circle className="pin" r="5" /><text className="small-name" x={SITES[id].label === 'left' ? -10 : 10} y="4" textAnchor={SITES[id].label === 'left' ? 'end' : 'start'}>{SITES[id].name}</text>
              </Sign>
            ))}
          </>
        ) : (
          <>
            {OTHER_SITES.map(([name, lon, lat, side, lower = 0]) => (
              <Sign key={name} lon={lon} lat={lat} scale={scale}>
                <circle className="pin other" r="3" /><text className="small-name" x={side === 'left' ? -8 : 8} y={4 + lower} textAnchor={side === 'left' ? 'end' : 'start'}>{name}</text>
              </Sign>
            ))}
            {SITE_IDS.map((id) => {
              const { name, lon, lat, label } = SITES[id];
              const left = label === 'left';
              return (
                <Sign key={id} lon={lon} lat={lat} scale={scale}>
                  <g className={`site${id === chosen ? ' chosen' : ''}${id === hovered ? ' hovered' : ''}`} onPointerEnter={() => onHover?.(id)} onPointerLeave={() => onHover?.(null)} role="button" tabIndex={0} aria-pressed={id === chosen} aria-label={mine[id] ? `${name}, your village` : name} onClick={() => onSite(id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSite(id)}>
                    <rect x={left ? -130 : -14} y="-15" width="144" height="30" fill="transparent" />
                    <circle className="ring" r="10.5" /><circle className="pin" r="5.5" />
                    {mine[id] !== undefined && <path className="flag" d="M0 -5V-24L13 -19L0 -14" />}
                    <text x={left ? -17 : 17} y="5.5" textAnchor={left ? 'end' : 'start'}>{name}</text>
                    {mine[id] && <text className="yours" x={left ? -17 : 17} y="20" textAnchor={left ? 'end' : 'start'}>Your village</text>}
                  </g>
                </Sign>
              );
            })}
          </>
        )}
      </svg>
    </div>
  );
}

function Land() {
  const peaks = useMemo(ranges, []);
  return (
    <>
      <defs>
        <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V5" stroke="#8f4a26" strokeWidth="0.7" opacity="0.5" /></pattern>
        <clipPath id="on-land"><path d={LAND} /></clipPath>
        <radialGradient id="old-paper" cx="0.5" cy="0.45" r="0.75"><stop offset="0.5" stopColor="#7a5a2c" stopOpacity="0" /><stop offset="1" stopColor="#5b4020" stopOpacity="0.34" /></radialGradient>
      </defs>
      <rect x="-400" y="-400" width={MAP_WIDTH + 800} height={MAP_HEIGHT + 800} fill="#8fb3a6" />
      {/* Lines along the coast, as on old charts. */}
      {[17, 11, 5.5].map((w, i) => <path key={w} d={LAND} fill="none" stroke={['#9bbcae', '#a8c5b6', '#b9d1c0'][i]} strokeWidth={w} strokeLinejoin="round" />)}
      <path d={LAND} fill="#ecdfbf" stroke="#6e5a3a" strokeWidth="0.9" strokeLinejoin="round" />
      <g clipPath="url(#on-land)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={RIVERS[0]} stroke="#b9c48c" strokeWidth="13" opacity="0.5" />
        <path d={RIVERS[0]} stroke="#a3b676" strokeWidth="6" opacity="0.5" />
        <path d={RIVERS[1]} stroke="#b9c48c" strokeWidth="6" opacity="0.4" />
        <path d={curve(AREA, true)} fill="#d98f4f" opacity="0.28" />
        <path d={curve(AREA, true)} fill="url(#hatch)" />
        <path d={curve(AREA, true)} stroke="#8f4a26" strokeWidth="1.1" strokeDasharray="4 3" />
        <path d={RIVERS[0]} stroke="#4f8a8c" strokeWidth="1.7" />
        <path d={RIVERS[1]} stroke="#5d9596" strokeWidth="0.9" />
      </g>
      {peaks.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(s / 10).toFixed(2)})`}>
          <path d="M-9 5L-1 -9L9 5Z" fill="#dcc79c" />
          <path d="M-1 -9L9 5H2L1 -2Z" fill="#a98a5e" />
          <path d="M-9 5L-1 -9L9 5M3 -1L5 4M0 -4L1.5 3" fill="none" stroke="#6b5130" strokeWidth="1.1" />
        </g>
      ))}
      <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#old-paper)" pointerEvents="none" />
    </>
  );
}
