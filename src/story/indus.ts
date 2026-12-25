import type { PhotoName } from './photos';

export interface Topic {
  id: string;
  title: string;
  photos: PhotoName[];
  text: string[];
}

/** What we know about the Indus civilisation, in plain words. The sources are listed below. */
export const TOPICS: Topic[] = [
  {
    id: 'overview', title: 'Who were they?', photos: ['map', 'ruins'],
    text: [
      'The Indus civilisation, also called Harappan, was one of the three earliest civilisations of the ancient Near East and South Asia, together with Egypt and Mesopotamia. It covered the largest area of the three: much of today\'s Pakistan and north-west India, and a part of Afghanistan.',
      'It lasted from about 3300 to 1300 BCE. Its great cities flourished between 2600 and 1900 BCE. At its height it may have had between one and five million people.',
      'More than a thousand settlements are known, but only about a hundred have been dug. Five were very large: Mohenjo-daro, Harappa, Dholavira, Rakhigarhi and Ganweriwal.',
    ],
  },
  {
    id: 'day', title: 'A day in Mohenjo-daro', photos: ['street', 'bathroom'],
    text: [
      'This day is imagined, but every object in it was really found.',
      'Morning. A woman draws water from the well in the lane, one of about 700 in the city. The family washes on a floor of tight-fitting bricks, and the water runs through a small drain into the street.',
      'Breakfast is flat bread of barley or wheat and a little milk. She ties up her hair, puts on her bangles and grinds the grain for the evening. A child pulls a clay cart across the courtyard.',
      'By noon the lanes are loud. A coppersmith hammers an axe. A bead maker drills red carnelian. At the gate an official weighs goods with small stone cubes and presses a seal into wet clay.',
      'Evening. Ox carts bring in grain and firewood. Lentils and meat simmer in a pot. Two friends throw dice, somebody shakes a rattle, and on hot nights people may have slept on the flat roofs.',
    ],
  },
  {
    id: 'city', title: 'Planned cities', photos: ['city', 'granary'],
    text: [
      'Mohenjo-daro was laid out in a grid, with wide main streets and narrow lanes. It had two parts: a high western mound with large public buildings, often called the citadel, and a lower town where most people lived. Perhaps 40,000 people lived there.',
      'The builders used baked bricks with the same proportions everywhere, 1 to 2 to 4. Many buildings stood on great mud-brick platforms, which probably kept them above the floods.',
      'One large building was named the Great Granary. No grain was ever found in it, so many archaeologists now call it a great hall. In this game the granary does store food.',
    ],
  },
  {
    id: 'water', title: 'Wells, baths and drains', photos: ['well', 'drain', 'bath'],
    text: [
      'No other city of that time looked after water so well. Mohenjo-daro had about one well for every three houses. Waste water left the houses through small drains and flowed into covered drains along the main streets.',
      'The Great Bath is a brick pool about 12 metres long, 7 metres wide and 2.4 metres deep. Steps lead down at both ends, and it was made watertight with natural tar. North of it are eight small bathing rooms. It was probably used for special ceremonies.',
    ],
  },
  {
    id: 'food', title: 'Farming and food', photos: ['harvest', 'cart'],
    text: [
      'In winter farmers grew wheat, barley, peas, lentils and sesame. In summer they grew millet, beans and, in some places, rice. The yearly floods and the monsoon watered most fields.',
      'They kept humped cattle, water buffalo, goats, sheep and pigs, and ate meat, fish and milk products. Dried and salted fish was carried far inland. Dogs lived with them.',
      'In 2017 seven round food balls, much like today\'s laddus, were found in Rajasthan. They are about 4,600 years old and were made of pulses and grain.',
    ],
  },
  {
    id: 'clothes', title: 'Clothes, hair and jewellery', photos: ['priest', 'dancer', 'figurine', 'bangles'],
    text: [
      'They were among the first people in the world to grow and weave cotton, and they also used wool. Cloth rots, so we know their clothes mostly from small statues.',
      'The "Priest-King" wears a robe with a three-leaf pattern over his left shoulder, a band around his head and another on his arm. The "Dancing Girl" wears bangles from wrist to shoulder. Clay figures of women have tall headdresses, belts and many necklaces.',
      'Bangles were worn by almost everyone, in clay, shell, copper or gold. Some clay figures even have red paint in the parting of the hair, a custom that lives on in South Asia.',
      'In this game men wear the head band and the three-leaf shawl, and women wear stacked bangles, because of these finds. The exact cut of the clothes is a guess.',
    ],
  },
  {
    id: 'crafts', title: 'Crafts', photos: ['beads', 'vessel', 'kiln'],
    text: [
      'Potters worked on a wheel and painted in black on red. Smiths cast copper and bronze, and used wax models for figures such as the Dancing Girl. Much of the copper came from the Aravalli hills in Rajasthan, and some from Oman.',
      'Bead makers drilled long carnelian beads with hard stone drills. Others carved seals, cut sea shells into bangles and made faience, a shiny blue-green glazed material.',
      'Copper tools were not only for the rich: they are found in all kinds of homes.',
    ],
  },
  {
    id: 'trade', title: 'Trade and weights', photos: ['weights', 'boat', 'dock'],
    text: [
      'There were no coins. Goods were weighed with polished stone cubes that follow one system across the whole region. The weights are often found near city gates, so they may have been used to collect taxes.',
      'Ox carts and river boats moved goods inland. Ships sailed to the Gulf. Mesopotamian texts speak of Meluhha, a land that sent carnelian, wood and ivory. Most scholars think this was the Indus region.',
      'At Lothal there is a brick basin over 200 metres long. Its excavator called it a dockyard. Others think it stored fresh water.',
    ],
  },
  {
    id: 'writing', title: 'Seals and writing', photos: ['seal', 'script'],
    text: [
      'Thousands of small square seals have been found, most of them carved in soft stone and then fired. They were pressed into wet clay to mark goods. The most common animal has one horn and is called the unicorn. Others show bulls, elephants, tigers and rhinoceroses.',
      'The writing has around 400 signs. Most texts are only about five signs long. Nobody has been able to read it, so we do not know what language they spoke or what they called themselves.',
      'Ten large signs once stood near a gate at Dholavira. It may be the oldest signboard in the world.',
    ],
  },
  {
    id: 'play', title: 'Toys, games and music', photos: ['toy', 'dice'],
    text: [
      'Children played with clay carts, animals on wheels, whistles shaped like birds, and marbles. Grown-ups threw dice with one to six dots, much like ours, and played board games.',
      'Rattles and small clay flutes have been found. Pictures and signs suggest that there were also drums and harps. The music in this game uses these four sounds, but the tunes are new: no Harappan melody has survived.',
    ],
  },
  {
    id: 'belief', title: 'Rulers and beliefs', photos: ['pashupati', 'priest'],
    text: [
      'No palace, royal tomb or certain temple has been found, and no picture of a king at war. The cities may have been run by councils, by merchants or by priests. We do not know.',
      'The famous "Pashupati" seal shows a horned figure sitting among animals. Some see an early form of the god Shiva, others disagree. The pipal, or sacred fig, appears often, and it is still sacred in India.',
      'The "Priest-King" may have been neither a priest nor a king. Archaeologists only gave him that name.',
    ],
  },
  {
    id: 'end', title: 'How it ended', photos: ['late', 'dholavira'],
    text: [
      'There was no single disaster. From about 1900 BCE the monsoon rains weakened and some rivers dried up or moved. Trade with Mesopotamia faded. People slowly left the cities for smaller villages further east.',
      'Writing, seals and stone weights disappeared, but much lived on: crops, carts, bangles, pottery and ways of building that can still be seen in the region.',
    ],
  },
  {
    id: 'found', title: 'How it was found', photos: ['ruins', 'granary'],
    text: [
      'Charles Masson described the mounds of Harappa after a visit in 1829, but nobody knew how old they were. In the 1850s builders took huge numbers of its bricks for the railway from Lahore to Multan.',
      'In the 1920s Daya Ram Sahni dug at Harappa and Rakhal Das Banerji at Mohenjo-daro. In September 1924 John Marshall told the world that a forgotten civilisation had been found.',
      'Mohenjo-daro has been a World Heritage Site since 1980, and Dholavira since 2021. Salt and heavy rain are damaging the bricks, and people are still working to save them.',
    ],
  },
  {
    id: 'truth', title: 'True or made up?', photos: ['toy'],
    text: [
      'True in this game: brick proportions, courtyard houses, wells, the Great Bath, crops in river mud, copper and pottery trade, ox carts, bangles, and wild elephants, tigers and other animals, many of which appear on seals. Lions are less certain.',
      'Not certain: horses. The game has horsemen, but bones that are surely of horses are rare and debated at Indus sites, and no seal shows one.',
      'Farming: at Kalibangan a field from before the great cities was found with furrows crossing at right angles. The fields in this game look like it.',
      'Goods: cotton cloth, beads, shell bangles, copper pots and seals were all made in Indus towns. A few threads of cotton dyed red with madder were found at Mohenjo-daro, stuck to a silver pot. Bead makers used carnelian and agate, which came from special places; here any stone will do.',
      'Streets: in Mohenjo-daro waste water ran from the houses into drains along the streets, mostly covered with bricks and with openings for cleaning. Seals did mark goods, but that a seal raised the price is our idea. So are the requests: Dilmun, Magan and Ur did trade with the Indus region, but what they asked for in words is lost.',
      'Ages: people did live at Harappa in a village first, then a town, then a great city, but that took more than 700 years and nobody pressed a button. Things to learn: cube-shaped weights, bricks of 1 by 2 by 4, wells lined with wedge-shaped bricks, the potter\'s wheel and drills for hard stone are all known. That ships sailed to Oman with the monsoon winds is likely, but argued about. Flood banks, and by how much each thing helps, are our idea.',
      'Made up: the windmill. Nothing like it is known from the Indus cities. The great round granary and the temple are imagined too: no building has been found that was certainly a temple. Gold was used for jewellery, but it did not lie beside every village, and nobody paid with it.',
      'Made up: raiders and battles, all names and characters, how long things take, and what people said. Archaeologists have found no clear signs of a great war.',
    ],
  },
];

export const SOURCES: { title: string; url: string }[] = [
  { title: 'Harappa.com: cubical weights', url: 'https://www.harappa.com/blog/cubical-weights' },
  { title: 'Harappa.com: the wells of Mohenjo-daro', url: 'https://www.harappa.com/blog/mohenjo-daro-city-wells' },
  { title: 'Harappa.com: the phases of Harappa', url: 'https://www.harappa.com/indus4/e1.html' },
  { title: 'J. M. Kenoyer, "Indus Civilization", Encyclopedia of Archaeology (2008)', url: 'https://southasiaoutreach.wisc.edu/wp-content/uploads/sites/757/2015/02/Kenoyer2008_Indus-Civilization.pdf' },
  { title: 'Wikipedia: Indus Valley Civilisation', url: 'https://en.wikipedia.org/wiki/Indus_Valley_Civilisation' },
  { title: 'Wikipedia: Mohenjo-daro', url: 'https://en.wikipedia.org/wiki/Mohenjo-daro' },
  { title: 'Wikipedia: Great Bath, Mohenjo-daro', url: 'https://en.wikipedia.org/wiki/Great_Bath,_Mohenjo-daro' },
  { title: 'Wikipedia: Lothal', url: 'https://en.wikipedia.org/wiki/Lothal' },
  { title: 'Harappa.com: the ploughed field at Kalibangan', url: 'https://www.harappa.com/blog/worlds-earliest-known-ploughed-field' },
  { title: 'Wikipedia: Meluhha', url: 'https://en.wikipedia.org/wiki/Meluhha' },
  { title: 'Harappa.com: street drains of Mohenjo-daro', url: 'https://www.harappa.com/blog/mohenjo-daro-street-drains' },
  { title: 'Wikipedia: sanitation of the Indus Valley Civilisation', url: 'https://en.wikipedia.org/wiki/Sanitation_of_the_Indus_Valley_Civilisation' },
  { title: 'Indian Culture portal: textiles in the ancient period', url: 'https://indianculture.gov.in/textiles-and-fabrics-of-india/history' },
  { title: 'Wikipedia: Indus–Mesopotamia relations', url: 'https://en.wikipedia.org/wiki/Indus%E2%80%93Mesopotamia_relations' },
  { title: 'Harappa.com: questions about daily life', url: 'https://www.harappa.com/category/questions/daily-life' },
];
