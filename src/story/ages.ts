import type { Age } from '../sim/ages';

/** What is told when a village enters an age. */
export const AGE_PAGES: Record<Exclude<Age, 1>, { title: string; tale: string; known: string }> = {
  2: {
    title: 'Your village is now a town',
    tale: 'Traders remember your name now. Weavers want cotton, houses want courtyards, and people ask who will sweep the lanes.',
    known: 'At Harappa the first village is older than 3000 BCE. Between about 2800 and 2600 BCE it grew into a town with streets, walls and standard weights in the making. Archaeologists call this the Kot Diji phase.',
  },
  3: {
    title: 'Your town is now a city',
    tale: 'Beads leave by the cartload and copper comes back. A seal with a bull on it tells buyers far away that the goods are yours.',
    known: 'The great cities flourished from about 2600 to 1900 BCE. In hundreds of places people used the same seals, the same brick shape and the same cube-shaped weights, which double from one size to the next.',
  },
  4: {
    title: 'A great city on the river',
    tale: 'From Dilmun to the hills, people speak of your streets. One thing is still missing: a bath of baked brick, as large as a house and as tight as a pot.',
    known: 'Mohenjo-daro may have had 40,000 people and, by one estimate, more than 700 wells. Yet no palace and no portrait of a king has surely been found, so nobody knows who ruled there.',
  },
};
export const WON = {
  title: 'You built a great city',
  tale: ['The water in the Great Bath is still. Children run along clean streets, and boats bring gold for beads that are thinner than a finger and longer than a hand.', 'You did it with bricks, fair weights and content people.'],
  known: 'The Indus cities lasted for about 700 years. From about 1900 BCE people slowly left them for smaller villages, probably because rivers and rains changed and trade faded. Their crafts lived on.',
};
export const LOST = {
  title: 'The village is empty',
  tale: ['The last family has packed its pots and gone up the river. Grass will cover the bricks.'],
  tip: 'People go when happiness stays very low for a while. Keep food in store, and click the face beside the village name to see what they want. On Easy, nobody ever leaves.',
};
