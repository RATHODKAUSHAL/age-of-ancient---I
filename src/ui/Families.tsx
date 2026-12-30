import { useState } from 'react';
import type { Game } from '../Game';
import type { PersonNote } from '../persons';
import { LIFE } from '../sim/people';
import { YEAR } from '../sim/defs';
import { Glyph } from './Glyph';
import { useHudFields } from './store';

const GROUPS: [name: string, fits: (p: PersonNote) => boolean][] = [
  ['Everyone', () => true],
  ['Children', (p) => p.stage === 'child'],
  ['Elders', (p) => p.stage === 'old'],
  ['Ill', (p) => !!p.ill],
  ['Idle', (p) => p.idle],
];

/** Everybody by name. A click opens their card. */
export function Families({ game }: { game: Game }) {
  const { folk, news } = useHudFields('folk', 'news');
  const [group, setGroup] = useState(0);
  const families = new Map<string, PersonNote[]>();
  for (const p of folk.filter(GROUPS[group][1])) families.set(p.family, [...(families.get(p.family) ?? []), p]);
  return (
    <div className="two-parts families">
      <div>
        <div className="row filters" role="group" aria-label="Show">
          {GROUPS.map(([name, fits], i) => <button key={name} className="small" aria-pressed={i === group} onClick={() => setGroup(i)}>{name} {folk.filter(fits).length}</button>)}
        </div>
        {!families.size && <p className="muted">Nobody.</p>}
        {[...families].sort((a, b) => b[1].length - a[1].length).map(([name, all]) => (
          <section key={name}>
            <h3>{name} family</h3>
            <ul className="folk">
              {all.map((p) => (
                <li key={p.id}>
                  <button onClick={() => game.showPerson(p.id)}>
                    <b>{p.name}</b><em>{p.age}</em>
                    <small className={p.ill ? 'short' : ''}>{p.ill ? 'Ill' : p.work}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div>
        <h3>Family news</h3>
        {!news.length && <p className="muted">Nothing yet.</p>}
        <ul className="news">{news.map((n, i) => <li key={`${n.tick}-${i}`}>{n.text}</li>)}</ul>
        <p className="tip muted"><Glyph name="lamp" /><span>People grow {YEAR / LIFE.year} years older in each year of the game. At {LIFE.grown} children start to work, from {LIFE.old} on people slow down. Nobody can read the Indus script, so these names are made up.</span></p>
      </div>
    </div>
  );
}
