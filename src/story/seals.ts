/** Forty seals to find, each with something that is known about the people of the Indus. */
export type Motif = 'unicorn' | 'bull' | 'elephant' | 'tiger' | 'rhino' | 'goat' | 'fish' | 'boat' | 'tree' | 'signs' | 'person' | 'cube' | 'brick' | 'wheel' | 'pot' | 'bead';
export interface SealStory {
  name: string;
  motif: Motif;
  known: string;
}

export const SEALS: readonly SealStory[] = [
  { name: 'The one-horned animal', motif: 'unicorn', known: 'An animal with a single horn is by far the most common picture on Indus seals. Nobody knows whether it was ever meant to be a real one.' },
  { name: 'The humped bull', motif: 'bull', known: 'The mighty humped bull is rare on seals, though humped cattle were kept everywhere along the river.' },
  { name: 'The elephant', motif: 'elephant', known: 'Some elephants on seals seem to wear a cloth on their back. They may have been tamed.' },
  { name: 'The tiger', motif: 'tiger', known: 'Tigers on Indus seals have their stripes carved with care. The carvers must have seen them.' },
  { name: 'The rhinoceros', motif: 'rhino', known: 'Rhinos on seals tell us that the land was greener and wetter than it is today.' },
  { name: 'The wild goat', motif: 'goat', known: 'Goats with long curved horns live in the hills west of the valley, where stone and copper came from.' },
  { name: 'The fish sign', motif: 'fish', known: 'A fish is among the most common signs of the Indus script. What it meant is not known.' },
  { name: 'The river boat', motif: 'boat', known: 'A seal from Mohenjo-daro shows a flat boat with a cabin and a long steering oar.' },
  { name: 'The holy fig', motif: 'tree', known: 'Leaves of the pipal, the holy fig, are on seals and pots. People in India still honour this tree.' },
  { name: 'The lord of the animals', motif: 'person', known: 'A famous seal shows a seated figure with a horned headdress, among an elephant, a tiger, a rhino and a buffalo.' },
  { name: 'Four hundred signs', motif: 'signs', known: 'The Indus script has about 400 signs. Nobody has been able to read it yet.' },
  { name: 'Five signs', motif: 'signs', known: 'Most writings on seals are very short: about five signs.' },
  { name: 'From right to left', motif: 'signs', known: 'The script was mostly written from right to left. Where a line ran out of room, signs crowd at the left end.' },
  { name: 'The great signboard', motif: 'signs', known: 'At a gate of Dholavira lay a board with ten large signs, each about as long as a forearm.' },
  { name: 'Soft stone', motif: 'unicorn', known: 'Seals were cut from soapstone, which is soft, and then fired, which made them hard and white.' },
  { name: 'The small square', motif: 'bull', known: 'Most seals are squares of two or three centimetres. Much of the carving is finer than a grain of rice.' },
  { name: 'The cord', motif: 'goat', known: 'A knob with a hole on the back let people wear a seal on a cord.' },
  { name: 'The seal of Ur', motif: 'boat', known: 'Indus seals were found in Ur and other cities of Mesopotamia, more than 2,000 kilometres away.' },
  { name: 'Ships of Meluhha', motif: 'boat', known: 'King Sargon of Akkad boasted that ships from Meluhha moored at his city. Meluhha was very likely the Indus land.' },
  { name: 'The interpreter', motif: 'person', known: 'A Mesopotamian seal belonged to a man named Shu-ilishu, an interpreter of the language of Meluhha.' },
  { name: 'Marks of a rope', motif: 'signs', known: 'Lumps of clay from Lothal have a seal on the front and marks of cloth and rope on the back. They once closed bundles of goods.' },
  { name: 'The weights', motif: 'cube', known: 'Small stone cubes served as weights. They were the same in every city: each step was twice the one before.' },
  { name: 'The brick', motif: 'brick', known: 'Bricks were twice as wide as high, and twice as long as wide, in cities hundreds of kilometres apart.' },
  { name: 'The Great Bath', motif: 'brick', known: 'The Great Bath of Mohenjo-daro is about 12 metres long and 7 wide. Its floor was made tight with tar.' },
  { name: 'The dancing girl', motif: 'person', known: 'A bronze girl with bangles up to her shoulder stands just over ten centimetres high. She is more than 4,000 years old.' },
  { name: 'The bearded man', motif: 'person', known: 'A small stone figure from Mohenjo-daro is called the priest-king. Nobody knows if he was either.' },
  { name: 'The first cotton', motif: 'tree', known: 'Traces of cotton from Mehrgarh, at the edge of the valley, are about 7,000 years old.' },
  { name: 'The red bead', motif: 'bead', known: 'To drill one long carnelian bead took many days. Queens of Ur were buried with beads from the Indus.' },
  { name: 'The ploughed field', motif: 'bull', known: 'At Kalibangan, a field was found with the furrows still in it. They cross like a net.' },
  { name: 'Stone tanks', motif: 'pot', known: 'Dholavira lies in a dry land. Its people cut huge tanks into the rock to keep the rain.' },
  { name: 'The basin of Lothal', motif: 'boat', known: 'The brick basin at Lothal is more than 200 metres long. Many think it was a dock.' },
  { name: 'The covered drain', motif: 'brick', known: 'Houses in Mohenjo-daro had washing floors that emptied into drains under the street, covered with bricks.' },
  { name: 'Seven hundred wells', motif: 'pot', known: 'By one estimate Mohenjo-daro had more than 700 wells, one for every few houses.' },
  { name: 'The toy cart', motif: 'wheel', known: 'Children played with little clay carts. The real ones looked much like the ox carts of today.' },
  { name: 'The dice', motif: 'cube', known: 'Cubes with one to six dots were found in the cities. People played dice more than 4,000 years ago.' },
  { name: 'The round seal', motif: 'goat', known: 'A round seal in the style of the Gulf was found at Lothal. Somebody brought it across the sea.' },
  { name: 'The largest city', motif: 'wheel', known: 'Rakhigarhi may have been the largest of all Indus cities. Most of it still lies under fields and villages.' },
  { name: 'The blue stone', motif: 'bead', known: 'At Shortugai, far in the north by the river Oxus, Indus traders lived close to the mines of blue lapis lazuli.' },
  { name: 'Shell bangles', motif: 'bead', known: 'Workshops by the coast, such as Nageshwar, sawed bangles out of sea shells and sent them to all the cities.' },
  { name: 'No kings in sight', motif: 'person', known: 'No Indus ruler is known by name, and no grave as rich as a king\'s has been found.' },
];
