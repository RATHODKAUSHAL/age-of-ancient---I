import { useEffect, useRef, useState } from 'react';
import { version } from '../../package.json';
import { Glyph, type GlyphName } from './Glyph';
import { LATER, useHud } from './store';
import './title.css';

export interface Choice {
  icon: GlyphName;
  name: string;
  about: string;
  /** Goes on with the last village. */
  first?: boolean;
  open: () => void;
}

/** The name of the game and what to do next. One choice is always lit: by the mouse, the arrow keys or Tab. */
export function TitleMenu({ choices, known }: { choices: Choice[]; known: boolean }) {
  const [at, setAt] = useState(0);
  const list = useRef<HTMLElement>(null);
  const menu = useHud((s) => s.menu);
  useEffect(() => {
    if (menu) return;
    const onKey = (e: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      const buttons = [...list.current!.children] as HTMLElement[];
      if (step) {
        e.preventDefault();
        buttons[(at + step + buttons.length) % buttons.length].focus();
      } else if (e.key === 'Enter' && document.activeElement === document.body) buttons[at].click();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [at, menu]);
  return (
    <>
      <section className="title-menu">
        <header className="title-head">
          <p>INDUS VALLEY, 2500 BCE</p>
          <h1 aria-label="Age of Ancients"><b>A</b>GE OF<span><b>A</b>NCIENTS</span></h1>
          <svg viewBox="0 0 490 36" aria-hidden><path d="M8 18H205M285 18H482M245 3L260 18L245 33L230 18ZM245 11L252 18L245 25L238 18ZM226 10L217 18L226 26M264 10L273 18L264 26M212 18H222M268 18H278" /></svg>
        </header>
        <nav ref={list} className="title-list" aria-label="Main menu">
          {choices.map((c, i) => (
            <button key={c.name} style={{ '--i': i } as React.CSSProperties} className={`${i === at ? 'at' : ''}${c.first ? ' continue' : ''}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={c.open}>
              <Glyph name={c.icon} /><span><b>{c.name}</b><small>{c.about}</small></span>
            </button>
          ))}
        </nav>
      </section>
      <Greeting known={known} />
      <footer className="title-foot"><span><kbd>↑ ↓</kbd>Choose</span><span><kbd>Enter</kbd>Select</span><small>v{version}</small></footer>
    </>
  );
}

function Greeting({ known }: { known: boolean }) {
  const [open, setOpen] = useState(false);
  const muted = useHud((s) => s.muted);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => box.current!.contains(e.target as Node) || setOpen(false);
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div className="greeting" ref={box}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}><Glyph name="crown" />{known ? 'Welcome back' : 'Welcome'}<Glyph name="chevron" /></button>
      {open && (
        <div>
          <button onClick={() => LATER.toggleSound()}>Sound<em>{muted ? 'Off' : 'On'}</em></button>
          {/* Not on an iPhone. */}
          {document.fullscreenEnabled && <button onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); setOpen(false); }}>Full screen</button>}
        </div>
      )}
    </div>
  );
}
