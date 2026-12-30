import { useHud } from '../ui/store';
import { Sound } from './Sound';

const STEP = 0.2;

/** Plays the chosen tune while no game is running. Browsers keep it silent until the first click or key. Returns how to stop it. */
export function playMenuMusic(): () => void {
  const sound = new Sound();
  const wake = (e: Event) => {
    sound.wake();
    if (e.type === 'pointerdown' && (e.target as Element).closest?.('button')) sound.play('pick', { pan: 0, near: 0.4 });
  };
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);
  const timer = setInterval(() => {
    // Hidden pages get too few timers for an even rhythm, and nobody wants music from a tab they left.
    if (!document.hidden) sound.ambience(STEP, 0.35);
  }, STEP * 1000);
  const forget = useHud.subscribe((now, before) => {
    if (now.muted !== before.muted) sound.setMuted(now.muted);
    if (now.track !== before.track) sound.setTrack(now.track);
    for (const channel of ['effects', 'music'] as const) {
      if (now.volumes[channel] !== before.volumes[channel]) sound.setVolume(channel, now.volumes[channel]);
    }
  });
  return () => {
    removeEventListener('pointerdown', wake);
    removeEventListener('keydown', wake);
    clearInterval(timer);
    forget();
    sound.dispose();
  };
}
