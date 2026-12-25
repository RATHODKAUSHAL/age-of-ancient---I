import { useEffect, useRef } from 'react';
import type { Game } from '../Game';
import { type Age, ageOf, AGES, DIFFICULTIES, FROM_AGE, HOUSE_AGE, LAST_AGE, TECH_LIST, type TechName, TECHS } from '../sim/ages';
import { type BuildingKind, BUILDINGS, COPPER_TOOLS, type Cost, type HouseLevel, HOUSES, shortOf, YEAR } from '../sim/defs';
import { AGE_PAGES, LOST, WON } from '../story/ages';
import { Price } from './Hud';
import { anyIconUrl } from './icons';
import { Rings } from './Rings';
import { useHud, useHudFields } from './store';

const newIn = (age: Age) => (Object.keys(FROM_AGE) as BuildingKind[]).filter((k) => ageOf(k) === age);
const newHouse = (age: Age) => ([2, 3, 4] as HouseLevel[]).find((l) => HOUSE_AGE[l] === age && age > 1);

/** What the next age, or victory, asks for: a name, how far the village is, and what it takes. */
function useSteps() {
  const { people, happiness, traded, goal } = useHudFields('people', 'happiness', 'traded', 'goal');
  return [
    { name: 'People', tip: 'Build homes and make villagers.', have: people, need: goal.people, unit: '' },
    { name: 'Happiness', tip: 'Click the face beside the village name to see what people want.', have: happiness, need: goal.happiness, unit: '%' },
    { name: 'Goods traded', tip: 'Sell at the market, barter with caravans and answer requests. Counted in gold.', have: traded, need: goal.traded, unit: '' },
  ];
}

/** In the badge: the age, and how close the next one is. */
export function AgeButton() {
  const { age, ripe, study, won, agesOpen } = useHudFields('age', 'ripe', 'study', 'won', 'agesOpen');
  const steps = useSteps();
  const far = steps.reduce((sum, s) => sum + Math.min(1, s.have / s.need), 0) / steps.length;
  const ready = ripe && age < LAST_AGE;
  return (
    <button className={ready ? 'age-button ready' : 'age-button'} aria-expanded={agesOpen} title="Ages and learning" onClick={() => useHud.setState({ agesOpen: !agesOpen })}>
      <img src={anyIconUrl(`learn-age${age}`)} alt="" />
      <span>{ready ? `Become a ${AGES[(age + 1) as Age].name.toLowerCase()}!` : AGES[age].name}</span>
      {study && <small>Learning {Math.floor(study.progress * 100)}%</small>}
      <kbd>C</kbd>
      {(won === null || age < LAST_AGE) && <i style={{ width: `${far * 100}%` }} />}
    </button>
  );
}

export function AgesWindow({ game }: { game: Game }) {
  const { agesOpen, age, difficulty, goal, ripe, won, stock } = useHudFields('agesOpen', 'age', 'difficulty', 'goal', 'ripe', 'won', 'stock');
  const steps = useSteps();
  if (!agesOpen) return null;
  const next = age < LAST_AGE ? ((age + 1) as Age) : null;
  const short = goal.cost ? shortOf(stock, goal.cost).join() : '';
  const house = next && newHouse(next);
  return (
    <section className="window ages" role="dialog" aria-label="Ages and learning">
      <header><h2>Ages and learning</h2><button className="close" aria-label="Close" onClick={() => useHud.setState({ agesOpen: false })}>×</button></header>
      <ol className="age-line">
        {([1, 2, 3, 4] as Age[]).map((a) => (
          <li key={a} className={a === age ? 'now' : a < age ? 'past' : ''} aria-current={a === age ? 'step' : undefined}><img src={anyIconUrl(`learn-age${a}`)} alt="" />{AGES[a].name}</li>
        ))}
      </ol>
      <div className="age-body">
        <div className="next-age">
          <h3>{next ? `To become a ${AGES[next].name.toLowerCase()}` : won === null ? 'To win' : 'You have won'}</h3>
          {steps.map((s) => (
            <p key={s.name} title={s.tip} className={s.have >= s.need ? 'met' : ''}>
              <span>{s.name}</span><b>{s.have >= s.need && '✓ '}{s.have}{s.unit} of {s.need}{s.unit}</b>
              <span className="bar"><i style={{ width: `${Math.min(1, s.have / s.need) * 100}%` }} /></span>
            </p>
          ))}
          {next && goal.cost ? (
            <button className="main" disabled={!ripe || !!short} onClick={() => game.advance()}>
              Become a {AGES[next].name.toLowerCase()} <Price cost={goal.cost} short={short} />
            </button>
          ) : won === null && <p className="great-bath">And build the Great Bath.</p>}
          {next && (
            <>
              <h3>What it brings</h3>
              <ul className="brings">
                {newIn(next).map((k) => <li key={k} title={BUILDINGS[k].about}><img src={game.thumbnails[k]} alt="" />{BUILDINGS[k].name}</li>)}
                {house && <li><img src={game.thumbnails.house} alt="" />{HOUSES[house].name}</li>}
              </ul>
            </>
          )}
          <small>Difficulty: {DIFFICULTIES[difficulty].name}</small>
        </div>
        <Learning game={game} />
      </div>
    </section>
  );
}

function Learning({ game }: { game: Game }) {
  const { age, study, copperTools } = useHudFields('age', 'study', 'copperTools');
  return (
    <div className="learning">
      <h3>{study ? `Learning: ${TECHS[study.name].name.toLowerCase()}` : 'Learn something new'}</h3>
      <div className="techs">
        <TechCard icon="tools" name="Copper tools" about="Everyone works faster." cost={COPPER_TOOLS.cost} known={copperTools} onClick={() => game.makeTools()} />
        {[...TECH_LIST].sort(([, a], [, b]) => a.age - b.age).map(([name, t]) => (
          <Tech key={name} game={game} name={name} locked={t.age > age ? AGES[t.age].name : ''} progress={study?.name === name ? study.progress : null} busy={!!study} />
        ))}
      </div>
    </div>
  );
}

function Tech({ game, name, locked, progress, busy }: { game: Game; name: TechName; locked: string; progress: number | null; busy: boolean }) {
  const known = useHud((s) => s.known.includes(name));
  const { cost, about, name: title, time } = TECHS[name];
  return <TechCard icon={name} name={title} about={about} cost={cost} time={time} known={known} locked={locked} progress={progress} busy={busy} onClick={() => game.study(name)} />;
}

function TechCard(props: { icon: string; name: string; about: string; cost: Cost; time?: number; known: boolean; locked?: string; progress?: number | null; busy?: boolean; onClick: () => void }) {
  const { icon, name, about, cost, time, known, locked, progress = null, busy, onClick } = props;
  const short = useHud((s) => shortOf(s.stock, cost).join());
  return (
    <button className={known ? 'tech known' : 'tech'} disabled={known || !!locked || busy || !!short} onClick={onClick}>
      <img src={anyIconUrl(`learn-${icon}`)} alt="" />
      <span className="name">{name}</span>
      <small>{about}</small>
      {known ? <b>✓ Known</b> : progress !== null ? <b>{Math.floor(progress * 100)}%</b> : locked ? <b className="later">Needs: {locked}</b> : <span className="cost"><Price cost={cost} short={short} />{time && <small>{time} s</small>}</span>}
      {progress !== null && <i style={{ width: `${progress * 100}%` }} />}
    </button>
  );
}

/** Told once when a new age begins, when the game is won, and whenever a lost village is opened. The game waits. */
export function MomentPage({ game, onRestart, onLeave }: { game: Game; onRestart: () => void; onLeave: () => void }) {
  const { moment, age } = useHudFields('moment', 'age');
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), [moment]);
  if (!moment) return null;
  if (moment === 'age') {
    if (age === 1) return null;
    const page = AGE_PAGES[age];
    const house = newHouse(age);
    return (
      <Page title={page.title} age={age}>
        <p className="tale">{page.tale}</p>
        <h2>New</h2>
        <ul className="brings">
          {newIn(age).map((k) => <li key={k}><img src={game.thumbnails[k]} alt="" />{BUILDINGS[k].name}</li>)}
          {house && <li><img src={game.thumbnails.house} alt="" />{HOUSES[house].name}</li>}
          {TECH_LIST.filter(([, t]) => t.age === age).map(([k, t]) => <li key={k}><img src={anyIconUrl(`learn-${k}`)} alt="" />{t.name}</li>)}
        </ul>
        <p className="known"><b>What we know.</b> {page.known}</p>
        <div className="row"><button ref={button} className="main" onClick={() => game.closeMoment()}>Continue</button></div>
      </Page>
    );
  }
  if (moment === 'won') {
    return (
      <Page title={WON.title} age={4}>
        {WON.tale.map((p) => <p key={p} className="tale">{p}</p>)}
        <Numbers />
        <p className="known"><b>What we know.</b> {WON.known}</p>
        <div className="row"><button ref={button} className="main" onClick={() => game.closeMoment()}>Keep building</button><button onClick={onLeave}>Main menu</button></div>
      </Page>
    );
  }
  return (
    <Page title={LOST.title} age={1}>
      {LOST.tale.map((p) => <p key={p} className="tale">{p}</p>)}
      <Numbers />
      <p className="known">{LOST.tip}</p>
      <div className="row"><button ref={button} className="main" onClick={onRestart}>Start again</button><button onClick={onLeave}>Main menu</button></div>
    </Page>
  );
}

function Page({ title, age, children }: { title: string; age: Age; children: React.ReactNode }) {
  return (
    <div className="overlay">
      <article className="page moment" role="dialog" aria-modal="true" aria-label={title}>
        <img className="sign" src={anyIconUrl(`learn-age${age}`)} alt="" />
        <h1>{title}</h1>
        <Rings />
        {children}
      </article>
    </div>
  );
}

function Numbers() {
  const { seconds, most, traded, answered, known, difficulty } = useHudFields('seconds', 'most', 'traded', 'answered', 'known', 'difficulty');
  const list: [string, string | number][] = [
    ['Years', Math.floor(seconds / YEAR) + 1], ['Most people', most], ['Goods traded, in gold', traded], ['Requests answered', answered], ['Things learned', known.length], ['Difficulty', DIFFICULTIES[difficulty].name],
  ];
  return <dl className="numbers">{list.map(([name, n]) => <div key={name}><dd>{n}</dd><dt>{name}</dt></div>)}</dl>;
}
