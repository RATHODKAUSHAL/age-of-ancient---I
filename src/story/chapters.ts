import { FLOOD } from '../sim/defs';
import type { World } from '../sim/world';
import type { PhotoName } from './photos';

/**
 * The story of the village, told by an old potter. The people are invented: nobody can read Harappan
 * writing, so we do not know a single real name. `known` is what archaeologists really found.
 */
export interface Chapter {
  id: string;
  title: string;
  photo: PhotoName;
  story: string[];
  known: string;
  when: (w: World) => boolean;
}

const houses = (w: World, level: number) => [...w.buildings.values()].filter((b) => b.kind === 'house' && b.level >= level).length;

export const CHAPTERS: Chapter[] = [
  {
    id: 'arrival',
    title: 'The land by the great river',
    photo: 'city',
    story: [
      'Sit close to the fire, little one, and I will tell you how our city began. I am Nila the potter, and my grandmother told it to me.',
      'Six people came down from the dry hills with one ox, two baskets of seed and a clay bird on wheels that belonged to a child. They found a wide river with green land beside it, and they stopped walking.',
      '"The river gives and the river takes," said the eldest. "If we learn its ways, our children\'s children will live here." So they cut the first tree. Now it is your turn to lead them.',
    ],
    known: 'Farming reached the Indus plain from the hills of Baluchistan, where people grew barley and wheat at Mehrgarh from about 7000 BCE. The great cities stood from about 2600 to 1900 BCE. The photo shows what is left of one of them, Mohenjo-daro.',
    when: () => true,
  },
  {
    id: 'harvest',
    title: 'Seed in the wet earth',
    photo: 'harvest',
    story: [
      'The first farmers did not dig long canals. They waited for the water to go down and pressed the seed into the soft dark mud it had left.',
      'When the ears turned gold, the whole village went out with sickles. That night nobody was hungry, and somebody made a flute out of clay.',
    ],
    known: 'Indus farmers sowed wheat, barley, peas, lentils and sesame in winter, and millet, beans and rice in summer. Few people in the world grew crops in two seasons that early. The photo is from India today: wheat is still cut by hand in many places.',
    when: (w) => [...w.buildings.values()].some((b) => b.kind === 'farm' && b.progress >= 1),
  },
  {
    id: 'bricks',
    title: 'One, two, four',
    photo: 'drain',
    story: [
      'My grandmother\'s uncle made bricks. "One thumb high, two wide, four long," he sang, and every brick came out the same.',
      'People laughed at him, until they saw that his walls never leaned. Then every village on the river wanted bricks like his.',
    ],
    known: 'Bricks all over the Indus world had the same proportions: 1 high, 2 wide and 4 long. They fitted together so well that drains built with them can still be seen today.',
    when: (w) => w.stock.bricks >= 20,
  },
  {
    id: 'flood',
    title: 'The night the river rose',
    photo: 'well',
    story: [
      'It began as a sound, like many feet walking in grass. By morning the low fields had become a lake, and reed walls were floating past the storehouse.',
      'Some wept. The eldest walked into the water up to her knees, lifted a handful of mud and smiled. "This," she said, "is next year\'s bread."',
    ],
    known: 'Summer floods left rich soil on the plain. People built their cities on huge platforms of mud brick, probably to stay above the water. For drinking they dug wells lined with wedge-shaped bricks.',
    when: (w) => w.seconds > FLOOD.peak,
  },
  {
    id: 'homes',
    title: 'A door on the quiet lane',
    photo: 'bathroom',
    story: [
      'When our family built in mud brick, my grandmother chose where the door should go: on the small lane, never on the big street. "Dust and gossip come from the street," she said.',
      'Inside was a courtyard open to the sky. We cooked there, mended nets there, and slept on the roof in the hot months.',
    ],
    known: 'Many houses in Mohenjo-daro were built around a courtyard, with the entrance on a side lane. Most homes in the larger cities had their own bathing floor of tightly fitted bricks, and waste water ran out to a drain in the street.',
    when: (w) => houses(w, 2) >= 1,
  },
  {
    id: 'clay',
    title: 'The painted jar',
    photo: 'vessel',
    story: [
      'This is the part I like best. My mother gave me a lump of river clay and said nothing. I spoiled nine pots. She put the tenth in the kiln.',
      'I painted it black on red, with fig leaves and a peacock. A trader looked at it for a long time, and then he put down his copper.',
    ],
    known: 'Harappan potters used a wheel and fired their pots in kilns. Fine jars were covered in red and painted in black with leaves, fish scales, circles and birds.',
    when: (w) => w.stock.pottery >= 1,
  },
  {
    id: 'trade',
    title: 'Strangers with copper',
    photo: 'weights',
    story: [
      'They came with an ox cart and words we did not know. But a weight is a weight in any language. We put our stone cube on one side and their copper on the other.',
      'When both were content, my mother pressed her seal into wet clay on the bundle: the beast with one horn. "Now they will know it is ours, even beyond the sea."',
    ],
    known: 'Cube-shaped stone weights from distant cities match one another closely. Indus seals and beads have been found in the Gulf and in Mesopotamia, where people wrote of a land called Meluhha. Most scholars think that was the Indus.',
    when: (w) => w.trades >= 1,
  },
  {
    id: 'crafts',
    title: 'The street of bead makers',
    photo: 'beads',
    story: [
      'By then there were so many of us that I no longer knew every name. One lane smelled of kilns, the next rang with copper hammers.',
      'My cousin drilled beads of red stone. One long bead took him days. If you hold it up to the sun, he told me, you can see the fire that made it.',
    ],
    known: 'Skilled workers often lived and worked in the same part of town. They drilled long beads of carnelian with special stone drills, and made bangles of shell, clay, copper and gold.',
    when: (w) => w.units.length >= 12,
  },
  {
    id: 'raiders',
    title: 'Fires in the hills',
    photo: 'dholavira',
    story: [
      'I will not make this part longer than it was. Hungry men came at dusk. Afterwards we counted the grain, and then we counted each other.',
      '"We will build a wall," said the eldest, "and a gate in it. A wall without a gate is only a prison."',
    ],
    known: 'This chapter is made up for the game. Cities such as Dholavira had massive walls and gates, but archaeologists have found no clear signs of a great war. The walls may have been for controlling trade, or for keeping out floods.',
    when: (w) => w.raids.state.count >= 1 && !w.raids.state.raiders.length,
  },
  {
    id: 'bath',
    title: 'The still water',
    photo: 'bath',
    story: [
      'You have seen the Great Bath, but you did not see it empty. We laid the bricks on edge, so close that a hair would not go between them, and sealed them with black tar from far away.',
      'On the first morning the whole city stood around it, and nobody spoke. The eldest was gone by then. I put her clay bird on the top step.',
      'Six people and one ox, little one. That is all we were.',
    ],
    known: 'The Great Bath of Mohenjo-daro is about 12 metres long, 7 wide and 2.4 deep, and was sealed with natural tar. Many believe people washed there for religious reasons, but nobody knows for certain.',
    when: (w) => w.has('greatBath'),
  },
  {
    id: 'after',
    title: 'What the river kept',
    photo: 'late',
    story: [
      'You ask if the city will stand for ever. No. Some year the rains will come late, and then later. People will pack their baskets, as we once did.',
      'But they will take the seed with them, and the songs, and the way we shape a pot. Go to sleep now. Tomorrow there is clay to dig.',
    ],
    known: 'From about 1900 BCE the cities slowly emptied. The rains had weakened, rivers changed, and trade with Mesopotamia faded. People moved east to smaller villages, and carried many of their skills with them. You can keep playing for as long as you like.',
    when: (w) => w.has('greatBath') && w.units.length >= 20,
  },
];
