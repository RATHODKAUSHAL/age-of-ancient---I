import { it } from 'vitest';
import { expectGreatBath } from './testkit';

// One seed per file, so that they run side by side.
it('can be played from first hut to Great Bath (seed 1)', () => expectGreatBath(1), 180_000);
