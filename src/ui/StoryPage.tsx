import { useEffect, useRef, useState } from 'react';
import type { Game } from '../Game';
import { CHAPTERS, type Chapter } from '../story/chapters';
import { Photo } from './Photo';
import { useHud } from './store';

/** Reads the text aloud with the voice built into the browser, when there is one. */
export function ReadAloud({ text }: { text: string }) {
  const [reading, setReading] = useState(false);
  const available = 'speechSynthesis' in window;
  useEffect(() => () => {
    if (available) speechSynthesis.cancel();
  }, [available, text]);
  if (!available) return null;
  const toggle = () => {
    speechSynthesis.cancel();
    if (!reading) {
      const speech = new SpeechSynthesisUtterance(text);
      speech.rate = 0.92;
      speech.onend = speech.onerror = () => setReading(false);
      speechSynthesis.speak(speech);
    }
    setReading(!reading);
  };
  return <button aria-pressed={reading} onClick={toggle}>{reading ? 'Stop reading' : 'Read aloud'}</button>;
}

export function ChapterText({ chapter }: { chapter: Chapter }) {
  return (
    <>
      <Photo name={chapter.photo} />
      <div className="tale">{chapter.story.map((p) => <p key={p}>{p}</p>)}</div>
      <p className="known"><b>What we know.</b> {chapter.known}</p>
    </>
  );
}

/** A new chapter of the story. The game waits while it is open. */
export function StoryPage({ game }: { game: Game }) {
  const id = useHud((s) => s.chapter);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, [id]);
  const number = CHAPTERS.findIndex((c) => c.id === id);
  const chapter = CHAPTERS[number];
  if (!chapter) return null;
  return (
    <div className="overlay">
      <article className="page story" role="dialog" aria-modal="true" aria-label={chapter.title}>
        <h1>{chapter.title}</h1>
        <ChapterText chapter={chapter} />
        <div className="row">
          <button ref={button} className="main" onClick={() => game.closeChapter()}>Continue</button>
          <ReadAloud text={chapter.story.join(' ')} />
        </div>
      </article>
    </div>
  );
}
