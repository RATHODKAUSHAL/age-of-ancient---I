import type { SiteId } from '../sim/sites';
import type { World } from '../sim/world';
import type { PhotoName } from './photos';

export interface Objective {
  text: string;
  /** How far the village has come, and how far it must get. */
  have: (w: World) => number;
  need: number;
}

export type Challenge = 'gentle' | 'medium' | 'hard';

export interface Site {
  name: string;
  /** A short line under the name. */
  line: string;
  age: string;
  lon: number;
  lat: number;
  /** On which side of its pin the name stands on the map. */
  label: 'left' | 'right';
  modern: string;
  /** How kind the land is to a new player. */
  challenge: Challenge;
  intro: string[];
  history: string[];
  /** What the game took from the place, and what it made up. */
  game: string[];
  objectives: Objective[];
  hint: string;
  photo?: PhotoName;
  sources: { title: string; url: string }[];
}

const count = (w: World, test: (b: World['buildings'] extends Map<number, infer B> ? B : never) => boolean) => [...w.buildings.values()].filter((b) => b.progress >= 1 && test(b)).length;
const homes = (w: World, level: number) => count(w, (b) => b.kind === 'house' && b.level >= level);

export const SITES: Record<SiteId, Site> = {
  mehrgarh: {
    name: 'Mehrgarh', line: 'Before the cities', age: 'From about 7000 BCE', lon: 67.61, lat: 29.38, label: 'left', modern: 'Balochistan, Pakistan', challenge: 'hard',
    intro: [
      'Long before the great cities, families settled on this plain below the Bolan Pass. They were among the first farmers of South Asia.',
      'The river is narrow, the hills are close and the land is dry. Keep to the green strip by the water.',
    ],
    history: [
      'Mehrgarh lies west of the Indus, near the Bolan Pass, on the old way between the river plain and the highlands. People lived here for thousands of years before the first Indus city was built.',
      'The first villagers built houses of mud brick, often divided into four rooms. They grew barley and wheat and kept goats, sheep and cattle.',
      'In a graveyard here, archaeologists found eleven teeth from nine adults that had been drilled while their owners were alive. It is the oldest known work of dentists.',
      'A copper bead from a grave had kept a few threads inside it: some of the oldest cotton in the world.',
      'The usual date for the oldest village is about 7000 BCE. New measurements on teeth from its graves point to a later time, between about 5250 and 4650 BCE. The question is still open.',
    ],
    game: [
      'Mud brick, barley, goats, cattle and the river are true to the place. Pottery and copper came later than the first houses. The shape of the land, the gold and the raiders are made up.',
    ],
    objectives: [
      { text: 'Raise 4 mud-brick houses', have: (w) => homes(w, 2), need: 4 },
      { text: 'Keep a cattle shed with 5 animals', have: (w) => count(w, (b) => (b.herd ?? 0) >= 5), need: 1 },
      { text: 'Grow to 16 people', have: (w) => w.units.length, need: 16 },
    ],
    hint: 'Start with a farm by the river. There is only a little moist ground.',
    photo: 'harvest',
    sources: [{ title: 'Wikipedia: Mehrgarh', url: 'https://en.wikipedia.org/wiki/Mehrgarh' }],
  },
  harappa: {
    name: 'Harappa', line: 'The city that gave its name', age: 'About 3300 to 1300 BCE', lon: 72.87, lat: 30.63, label: 'right', modern: 'Punjab, Pakistan', challenge: 'gentle',
    intro: [
      'A village beside the Ravi grew into one of the largest cities of its time. The whole civilisation is named after it.',
      'Woods and good soil surround you. Fill the round granary and make the city rich.',
    ],
    history: [
      'The oldest village at Harappa goes back to about 3300 BCE. It stood near the river Ravi, which today flows about 8 kilometres further north.',
      'In the 1850s the railway between Lahore and Multan was built, and the workers took bricks from the ruins to lay under the rails. They filled more than a hundred miles with them. Nobody knew how old the bricks were.',
      'Daya Ram Sahni of the Archaeological Survey of India first came in 1917 and began to dig in January 1921. Together with Mohenjo-daro, his work showed that a forgotten civilisation had lived here.',
    ],
    game: ['The river, the bricks and the crafts are true to the place. The round granary and the exact plan of your town are made up.'],
    objectives: [
      { text: 'Build a granary', have: (w) => Number(w.has('granary')), need: 1 },
      { text: 'Raise 3 courtyard houses', have: (w) => homes(w, 3), need: 3 },
      { text: 'Store 300 bricks', have: (w) => w.stock.bricks, need: 300 },
    ],
    hint: 'Clay lies on the river bank. A brickyard close to it saves long walks.',
    photo: 'ruins',
    sources: [{ title: 'Harappa.com: Daya Ram Sahni', url: 'https://www.harappa.com/content/daya-ram-sahni-1917' }, { title: 'World History Encyclopedia: Harappa', url: 'https://www.worldhistory.org/article/695/harappa-an-overview-of-harappan-architecture-and-t/' }],
  },
  mohenjodaro: {
    name: 'Mohenjo-daro', line: 'City of wells', age: 'About 2500 to 1900 BCE', lon: 68.14, lat: 27.33, label: 'left', modern: 'Sindh, Pakistan', challenge: 'medium',
    intro: [
      'The broad Indus brings rich mud every year, and floods with it. Build high, build in brick, and dig wells.',
      'Crown your city with the Great Bath.',
    ],
    history: [
      'Mohenjo-daro was one of the largest cities of its age. R. D. Banerji recognised it in 1922, and John Marshall led large excavations in the years that followed.',
      'The Great Bath is about 12 metres long, 7 metres wide and up to 2.4 metres deep. Its water came from a well in a room next to it, a drain carried the used water away, and natural tar kept it from leaking. It was probably used for ceremonies.',
      'The city is thought to have had about 700 wells. Waste water ran from the houses into covered drains along the streets.',
      'Two famous small figures were found here: the bronze "Dancing Girl", 10.8 centimetres high, and the stone "Priest-King", 17.5 centimetres high. There is no proof that a priest or a king ruled the city. That is only the name the finders gave him.',
    ],
    game: ['The flood, the wells, the bricks and the bath are true to the place. How often the flood comes, and how long building takes, is made up.'],
    objectives: [
      { text: 'Dig 3 wells', have: (w) => count(w, (b) => b.kind === 'well'), need: 3 },
      { text: 'Build the Great Bath', have: (w) => Number(w.has('greatBath')), need: 1 },
      { text: 'Lay 30 tiles of street with a drain', have: (w) => count(w, (b) => b.kind === 'drain'), need: 30 },
    ],
    hint: 'Only fields belong on the low ground by the river. Houses there are damaged every year.',
    photo: 'bath',
    sources: [{ title: 'National Geographic: Mohenjo-daro', url: 'https://www.nationalgeographic.com/history/article/mohenjo-daro' }, { title: 'Wikipedia: Great Bath', url: 'https://en.wikipedia.org/wiki/Great_Bath,_Mohenjo-daro' }],
  },
  dholavira: {
    name: 'Dholavira', line: 'The city that saved every drop', age: 'About 3000 to 1500 BCE', lon: 70.21, lat: 23.89, label: 'left', modern: 'Khadir island, Gujarat, India', challenge: 'hard',
    intro: [
      'An island in the white salt desert, between two streams that swell in the rains and shrink again.',
      'Water and good soil are scarce here, stone is not. Plan with care.',
    ],
    history: [
      'Dholavira stands on Khadir, an island in the salt desert of Kutch in Gujarat. The place was not chosen for a great river but for its stone and other raw materials.',
      'The city was planned in three parts: the citadel, a walled middle town and a lower town, joined by gates.',
      'Its builders dammed a stream and led the water into a row of large reservoirs, at least 16 of them, and they collected the rain as well.',
      'Beside the north gate of the citadel lay ten large signs that had once been fixed to a wooden board. It is one of the longest texts in Indus writing. Nobody can read it.',
      'UNESCO made Dholavira a World Heritage Site on 27 July 2021.',
    ],
    game: ['The island, the two streams, the salt and the stone walls are true to the place. Build reservoirs beside the streams: they fill with the rains and carry your city through the summer.'],
    objectives: [
      { text: 'Build 4 stone towers', have: (w) => count(w, (b) => b.kind === 'tower'), need: 4 },
      { text: 'Raise 30 blocks of stone wall', have: (w) => count(w, (b) => b.kind === 'wall'), need: 30 },
      { text: 'Fill 2 reservoirs with water', have: (w) => count(w, (b) => b.kind === 'reservoir' && (b.water ?? 0) >= 0.5), need: 2 },
    ],
    hint: 'Reservoirs beside a stream fill by themselves and water the fields around them.',
    photo: 'dholavira',
    sources: [{ title: 'UNESCO: Dholavira, a Harappan city', url: 'https://whc.unesco.org/en/list/1645' }, { title: 'Harappa.com: the sign board', url: 'https://www.harappa.com/blog/dholavira-and-its-mysterious-sign-board' }],
  },
  lothal: {
    name: 'Lothal', line: 'Harbour of beads', age: 'About 2400 to 1600 BCE', lon: 72.25, lat: 22.52, label: 'right', modern: 'Gujarat, India', challenge: 'medium',
    intro: [
      'The sea begins where the fields end. Ships carry beads and cotton away and bring back news of distant lands.',
      'Fish well, make goods and sell them.',
    ],
    history: [
      'S. R. Rao of the Archaeological Survey of India found and dug Lothal in the 1950s. It was a small, busy town near the Gulf of Khambhat.',
      'On its eastern side lies a huge basin lined with baked brick. Rao called it a dock for ships. For a long time others doubted it and thought of a water tank, and people still discuss it.',
      'Next to the basin a warehouse stood on a high base of mud brick, joined to it by a long wharf.',
      'In a workshop in the lower town, craftsmen made beads of carnelian and agate that were traded far away. A round seal of the kind used in the Persian Gulf shows that foreign goods or traders came here.',
    ],
    game: ['The coast, the beads and the trade are true to the place. The sea was close, but perhaps not as close as here. Build a boat landing, and your own ships sail to Magan and the Gulf.'],
    objectives: [
      { text: 'Store 20 beads', have: (w) => w.stock.beads, need: 20 },
      { text: 'Sell goods worth 100 gold', have: (w) => w.sold, need: 100 },
      { text: 'Make 5 trades with caravans', have: (w) => w.trades, need: 5 },
    ],
    hint: 'A bead maker needs stone and wood. Put sellers in the market and they trade by themselves.',
    photo: 'dock',
    sources: [{ title: 'Penn Museum: shipping and maritime trade of the Indus people', url: 'https://penn.museum/sites/expedition/shipping-and-maritime-trade-of-the-indus-people' }, { title: 'Wikipedia: Lothal', url: 'https://en.wikipedia.org/wiki/Lothal' }],
  },
  goladhoro: {
    name: 'Gola Dhoro', line: 'Workshop behind walls', age: 'About 2500 to 1700 BCE', lon: 70.62, lat: 23.03, label: 'right', modern: 'Bagasra, Gujarat, India', challenge: 'medium',
    intro: [
      'A tiny town on the Gulf of Kutch, hardly larger than two football fields, with a strong wall and skilled hands inside.',
      'Protect your workshops and let the traders come.',
    ],
    history: [
      'Gola Dhoro, near the village of Bagasra in Gujarat, covers less than two hectares. It was dug between 1996 and 2005.',
      'A wall protected the workshops. People here cut bangles from sea shells. The floors were covered with their waste, and with the stones they used for grinding.',
      'Several seals with the picture of a unicorn were found. One is unlike any other: it has a small hollow cut into it, like a secret box. Nobody knows what it was for.',
    ],
    game: ['The gulf, the wall and the crafts are true to the place. In the game the shells lie close to the workshop; in truth people gathered them along the coast.'],
    objectives: [
      { text: 'Store 30 shell bangles', have: (w) => w.stock.bangles, need: 30 },
      { text: 'Raise 24 blocks of wall and a gate', have: (w) => Math.min(24, count(w, (b) => b.kind === 'wall' || b.kind === 'woodWall')) + Number(w.has('gate')), need: 25 },
      { text: 'Beat a raid without losing goods', have: (w) => w.raids.state.beaten, need: 1 },
    ],
    hint: 'Close the ring around your town before the first raiders come.',
    photo: 'seal',
    sources: [{ title: 'Harappa.com: Gola Dhoro (Bagasra)', url: 'https://www.harappa.com/content/gola-dhoro-bagasra-1' }],
  },
  balakot: {
    name: 'Balakot', line: 'Shells and sea wind', age: 'About 3100 to 1900 BCE', lon: 66.73, lat: 25.47, label: 'left', modern: 'Sonmiani Bay, Balochistan, Pakistan', challenge: 'hard',
    intro: [
      'Bare hills behind you, the Arabian Sea before you. Fishermen and shell cutters live here.',
      'Let the sea feed you, for the soil is poor.',
    ],
    history: [
      'Balakot is a small mound on the eastern side of Sonmiani Bay, on the coast of Balochistan. George Dales dug here from 1973 to 1976.',
      'The lower layers belong to people with a culture of their own, from about 3100 to 2600 BCE. Then pottery in the style of the Indus cities appears quite suddenly.',
      'In the Indus layers, floors were covered with pieces of shell in every stage of work, from the raw shell to the finished bangle, with the grinding stones beside them.',
    ],
    game: ['The bay, the fishing and the dry hills are true to the place. Farming here was surely harder than in the game.'],
    objectives: [
      { text: 'Store 80 fish', have: (w) => w.stock.fish, need: 80 },
      { text: 'Store 15 shell bangles', have: (w) => w.stock.bangles, need: 15 },
      { text: 'Collect 60 gold', have: (w) => w.stock.gold, need: 60 },
    ],
    hint: 'Send villagers to the fish near the shore. New shoals keep coming.',
    photo: 'bangles',
    sources: [{ title: 'Penn Museum: shell working at ancient Balakot', url: 'https://www.penn.museum/sites/expedition/shell-working-at-ancient-balakot-pakistan/' }],
  },
  banawali: {
    name: 'Banawali', line: 'The clay plough', age: 'About 2700 to 1700 BCE', lon: 75.39, lat: 29.6, label: 'right', modern: 'Haryana, India', challenge: 'gentle',
    intro: [
      'Wide fields along a gentle river that is dry today. A clay model of a plough was found here.',
      'Plough, harvest and look for gold.',
    ],
    history: [
      'Banawali lies in Haryana on the dry bed of an old river, the Ghaggar, which many call the Sarasvati. R. S. Bisht began to dig here in the 1970s.',
      'The town had strong walls of earth and mud brick, which may also have kept floods out. Wheat, barley and mustard have been identified among the grains.',
      'A complete model of a plough, made of clay, was found here. It shows what the ploughs behind the oxen looked like.',
      'One house held weights and a stone with streaks of gold on it. A goldsmith may have used it to test how pure the gold was.',
    ],
    game: ['The plough, the crops, the walls and the goldsmith are true to the place. Gold was not dug here. It came from far away, but the game puts it into the hills.'],
    objectives: [
      { text: 'Plant 4 farms', have: (w) => count(w, (b) => b.kind === 'farm'), need: 4 },
      { text: 'Collect 80 gold', have: (w) => w.stock.gold, need: 80 },
      { text: 'Build a great house', have: (w) => homes(w, 4), need: 1 },
    ],
    hint: 'Three farmers on one field: one ploughs with the oxen and two sow.',
    photo: 'cart',
    sources: [{ title: 'Haryana Tourism: ancient site of Banawali', url: 'https://haryanatourism.gov.in/places_of_interest/ancient-site-of-banawali/' }, { title: 'Wikipedia: Banawali', url: 'https://en.wikipedia.org/wiki/Banawali' }],
  },
};

/** Other places of the same civilisation, only shown on the map. */
export const OTHER_SITES: [name: string, lon: number, lat: number, label: 'left' | 'right', lower?: number][] = [
  ['Rakhigarhi', 76.11, 29.29, 'right', 9], ['Kalibangan', 74.13, 29.47, 'left'], ['Ganweriwala', 71.15, 28.6, 'right'], ['Chanhu-daro', 68.32, 26.17, 'right'],
  ['Kot Diji', 68.71, 27.34, 'right'], ['Surkotada', 70.84, 23.62, 'right'], ['Sutkagen Dor', 61.96, 25.5, 'right'], ['Shortugai', 69.52, 37.32, 'right'],
];

export interface Route {
  id: string;
  to: string;
  /** Where the name stands. */
  lon: number;
  lat: number;
  goods: string;
  icon: string;
  bySea?: boolean;
  /** Through these points, in degrees. */
  path: [number, number][];
  about: string;
}

/** Routes are drawn freely between places that are known to have been in contact. Their exact course is not known. */
export const ROUTES: Route[] = [
  { id: 'gulf', to: 'Mesopotamia (Ur)', lon: 46.1, lat: 30.96, goods: 'Carnelian, wood and ivory', icon: 'wood', bySea: true, path: [[50.5, 26.4], [49, 28.6], [47.9, 30], [46.1, 30.96]],
    about: 'Texts from Mesopotamia name ships from Meluhha that brought wood, carnelian and ivory. Meluhha was most likely the Indus region. Beads in its style lay in the royal graves of Ur.' },
  { id: 'dilmun', to: 'Dilmun (Bahrain)', lon: 50.5, lat: 26.1, goods: 'Goods in passing', icon: 'pottery', bySea: true, path: [[58.9, 23.7], [57, 26], [54.5, 25.6], [52.3, 26.4], [50.5, 26.4]],
    about: 'Dilmun was the meeting place of traders in the Gulf. It is usually placed in Bahrain and on the coast nearby.' },
  { id: 'magan', to: 'Magan (Oman)', lon: 57.6, lat: 23.2, goods: 'Copper', icon: 'copper', bySea: true, path: [[72.1, 21.8], [70.4, 20.4], [67.5, 21.6], [66.4, 24.2], [62, 24.4], [58.9, 23.7]],
    about: 'Magan lay in today\'s Oman and the Emirates. Its mountains are rich in copper.' },
  { id: 'lapis', to: 'Shortugai', lon: 69.5, lat: 37.3, goods: 'Blue lapis lazuli', icon: 'stone', path: [[68.14, 27.33], [67.6, 29.4], [67.2, 32], [68.4, 34.6], [69.5, 37.3]],
    about: 'Far in the north of Afghanistan the Harappans had an outpost near the mines of lapis lazuli, a deep blue stone.' },
  { id: 'khetri', to: 'Aravalli hills', lon: 75.8, lat: 27.9, goods: 'Copper', icon: 'copper', path: [[72.87, 30.63], [74.1, 29.5], [75.8, 28]],
    about: 'Much of the copper came from the hills around Khetri in Rajasthan.' },
  { id: 'gold', to: 'South India', lon: 76.4, lat: 14.8, goods: 'Gold, perhaps', icon: 'gold', path: [[72.25, 22.52], [73.6, 20], [75, 17.4], [76.4, 15]],
    about: 'Some of the gold may have come from the rivers and hills of southern India. It is not proven.' },
  { id: 'timber', to: 'Himalayan foothills', lon: 76.3, lat: 32.2, goods: 'Timber', icon: 'wood', path: [[72.87, 30.63], [74.4, 31.7], [76.1, 32.1]],
    about: 'Cedar and other strong wood came down from the mountains, much of it probably floating on the rivers.' },
  { id: 'river', to: 'Along the Indus', lon: 68.3, lat: 24.6, goods: 'Grain, pots, cotton and fish', icon: 'food', path: [[72.87, 30.63], [71, 29.2], [69, 28], [68.14, 27.33], [68.3, 26], [67.9, 24.3]],
    about: 'Boats and ox carts joined the cities of the plain. Dried sea fish was carried far inland.' },
  { id: 'coast', to: 'Makran coast', lon: 63.5, lat: 25.9, goods: 'Sea shells', icon: 'fish', bySea: true, path: [[67.2, 24.2], [66.5, 25.1], [64, 24.95], [61.9, 25.05]],
    about: 'Along the coast shells were gathered for bangles. Walled towns such as Sutkagen Dor watched the way to the west.' },
];
