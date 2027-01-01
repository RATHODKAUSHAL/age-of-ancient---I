import type { Job } from './people';
import { createRng } from './rng';
import { city, grown, join, like, met, pick, room, soldiers, type Story } from './storykit';
import type { World } from './world';

/** Parts of longer stories, and things that happen now and then. */
export type SagaKind =
  // What follows from earlier answers.
  | 'school' | 'regret' | 'neighbours' | 'landless' | 'thanks' | 'seaMap' | 'seaTreasure' | 'seaLost' | 'grateful' | 'illFame' | 'song' | 'elephantBack'
  // The child in the reeds.
  | 'foundling' | 'foundlingWord' | 'foundlingGrown' | 'foundlingClaim'
  // The false brother.
  | 'brother' | 'brotherTest' | 'brotherPrice'
  // By chance.
  | 'locusts' | 'cometNight' | 'sunkenBoat' | 'snakeCharmer' | 'diceHall' | 'oldWell' | 'bullOfTown' | 'dryRiver' | 'copperVein' | 'rivalGift' | 'spy' | 'twins' | 'dream' | 'weavers' | 'bridgeToll' | 'lostChild';

const teach = (w: World, job: Job, people: number, by: number) => {
  for (const u of grown(w).sort((a, b) => (b.life!.skills[job] ?? 0) - (a.life!.skills[job] ?? 0)).slice(0, people)) u.life!.skills[job] = Math.min(1000, (u.life!.skills[job] ?? 0) + by);
};
/** Chance within a story: the same for the same village at the same moment. */
const chance = (w: World) => createRng(w.seed * 71 + w.tick)();

export const SAGAS: Record<SagaKind, Story> = {
  school: {
    title: 'The master wants to teach', later: true, mild: 2,
    text: (a) => `${a.master}, to whom you gave a home, has become known for fine work (${String(a.what).toLowerCase()}), and wants to teach it to others.`,
    choices: [
      { text: 'Build a school', hint: 'Four people become much better at it', cost: { bricks: 20, wood: 20 }, does: (w, a) => {
        teach(w, a.job as Job, 4, 450);
        return `Four pupils sit around ${a.master}, and watch every movement of the hands.`;
      } },
      { text: 'Work for the palace', hint: '10 gold, and the knowledge stays with one', does: (w) => {
        w.receive({ gold: 10 });
        return 'The finest pieces now go to the palace.';
      } },
      { text: 'Let everything be as it is', hint: 'Nothing changes', does: (_, a) => `${a.master} nodded, and went back to work.` },
    ],
  },
  regret: {
    title: 'The stranger became famous', later: true, mild: 2,
    text: (a) => `The master you once sent away (${String(a.what).toLowerCase()}) lives in ${a.name} now, and everybody there praises the work. A messenger asks: would you like your chance again?`,
    choices: [
      { text: 'Win the master back', hint: 'One more villager, a master', cost: { gold: 12 }, blocked: room(1), does: (w, a) => {
        like(w, a, -12);
        join(w, (n) => (n.life!.skills[a.job as Job] = 1000));
        return `The master came back, smiling. ${a.name} is not amused.`;
      } },
      { text: 'Send pupils there', hint: 'Two people learn, and the other city is flattered', cost: { food: 30 }, does: (w, a) => {
        like(w, a, 10);
        teach(w, a.job as Job, 2, 400);
        return `Two of your people came home from ${a.name} with new skill in their hands.`;
      } },
      { text: 'Wish them luck', hint: 'The other city is pleased', does: (w, a) => {
        like(w, a, 5);
        return `The people of ${a.name} are proud of their master.`;
      } },
    ],
  },
  neighbours: {
    title: 'A wedding across the boundary stone', later: true, mild: 1,
    text: (a) => `Do you remember the quarrel of ${a.one} and ${a.two}? Since you shared the strip, they plough it together. Now their children want to marry, and they ask the king to come.`,
    choices: [
      { text: 'Come, and bring a gift', hint: 'The whole village celebrates with them', cost: { cloth: 2, food: 30 }, does: (w) => {
        w.court.cheer('A wedding across the boundary', 8, 200);
        w.court.grow('justice', 0.5);
        return 'The boundary stone was covered with flowers. Nobody knows any more whose side is whose.';
      } },
      { text: 'Send your blessing', hint: 'They are glad', does: (w) => {
        w.court.cheer('A happy wedding', 4, 120);
        return 'The blessing of the king was read out twice, because it was so loud.';
      } },
    ],
  },
  landless: {
    title: 'The two farmers return', later: true, mild: 2,
    text: (a) => `${a.one} and ${a.two} once quarrelled over a strip of land, until the crown took it. Now they stand before you side by side, with half the village behind them. They want it back.`,
    choices: [
      { text: 'Give it back with the harvest', hint: 'A king may admit a mistake', cost: { food: 50 }, does: (w) => {
        w.court.cheer('The king put it right', 9, 200);
        w.court.grow('justice', 1);
        return 'It was quiet at first. Then somebody began to sing.';
      } },
      { text: 'Pay for the land', hint: 'The crown keeps it', cost: { gold: 8 }, does: (w) => {
        w.court.cheer('The land was paid for', 2, 120);
        return 'They counted the gold twice, and went home.';
      } },
      { text: 'Have them led away', hint: 'Order is kept, but at a price', does: (w) => {
        w.court.cheer('Farmers were led away', -8, 200);
        return 'Nobody said a word. That was the worst of it.';
      } },
    ],
  },
  thanks: {
    title: 'The thief comes back', later: true, mild: 0,
    text: (a) => `${a.who}, whom you once forgave, comes at night, out of breath: strangers by the old ford asked about the store, and how many guards there are.`,
    choices: [
      { text: 'Hide the grain and light the fires', hint: 'The raiders lose time', does: (w, a) => {
        const { state } = w.raids;
        if (state.next !== null && !state.raiders.length && !state.from) state.next += 90 * 20;
        w.court.cheer('The village was warned', 4, 150);
        return `The strangers saw fires on every roof, and turned back. ${a.who} was given a place among the guards of the store.`;
      } },
      { text: 'Follow them to their camp', hint: 'Needs 3 soldiers. They have taken from others, too', blocked: (w) => (soldiers(w).length >= 3 ? null : 'You have too few soldiers'), does: (w, a) => {
        w.receive({ gold: 14, copper: 15 });
        w.court.grow('valour', 1);
        return `${a.who} knew the way. The camp was empty but for a chest: 14 gold and 15 copper.`;
      } },
    ],
  },
  seaMap: {
    title: 'The captain remembers you', later: true, mild: 2,
    text: () => 'The captain who told you of the sea is back, and lays a piece of hide on the table: an island in the mist, a day beyond Magan, where a ship full of copper ran aground. "I need a crew, and a king who believes me."',
    choices: [
      { text: 'Pay for a ship and a crew', hint: 'It may come back rich, or not at all', cost: { wood: 60, food: 50 }, does: (w) => {
        w.court.plan(chance(w) < 0.72 ? 'seaTreasure' : 'seaLost', {}, 200);
        return 'The sail grew smaller, until only the heir could still see it.';
      } },
      { text: 'Buy the map, and wait', hint: '10 gold. Others will pay more for it', cost: { gold: 10 }, does: (w) => {
        w.receive({ gold: 22 });
        return 'A merchant from Dilmun paid 22 gold for the map, and did not ask where it came from.';
      } },
      { text: 'Maps like this are sold on every quay', hint: 'Nothing changes', does: () => 'The captain rolled up the hide, and shrugged.' },
    ],
  },
  seaTreasure: {
    title: 'A sail on the river!', later: true, mild: 0,
    text: () => 'The ship you sent to the island is back. It lies so deep in the water that the children believe it is sinking. It is only full: copper, shells, and a box with a seal that nobody knows.',
    choices: [
      { text: 'Share it with the crew', hint: '45 copper, 20 gold, and a story for every evening', does: (w) => {
        w.receive({ copper: 45, gold: 20, bangles: 4 });
        w.court.cheer('The treasure ship', 8, 220);
        return 'The crew was carried through the streets, and the captain wept a little.';
      } },
      { text: 'All of it for the treasury', hint: '60 copper, 32 gold', does: (w) => {
        w.receive({ copper: 60, gold: 32, bangles: 8 });
        w.court.cheer('The crew got nothing', -5, 160);
        w.court.grow('wealth', 1);
        return 'The chest was filled to the brim. The captain left without a word.';
      } },
    ],
  },
  seaLost: {
    title: 'Only planks came back', later: true, mild: 1,
    text: () => 'Fishermen found planks with your mark, and two days later the crew itself: thin, burned by the sun, and alive. There was an island. There was a storm, too.',
    choices: [
      { text: 'Care for the crew', hint: 'People see that nobody is forgotten', cost: { food: 30 }, does: (w) => {
        w.court.cheer('The crew is home', 6, 160);
        w.receive({ bangles: 3 });
        return 'The cook of the ship had saved one thing: a bag of shells from the island.';
      } },
      { text: 'Ask for the ship they lost', hint: '30 wood, and bitter looks', does: (w) => {
        w.receive({ wood: 30 });
        w.court.cheer('A hard king', -5, 150);
        return 'They cut the wood. They did not sing while they did it.';
      } },
    ],
  },
  grateful: {
    title: 'The people from upstream', later: true, mild: 0,
    text: () => 'The three who came with bundles on their heads have a request. They still know the old village under the sand, and where its potters hid their best pieces before the water came.',
    choices: [
      { text: 'Let them dig for it', hint: 'It belongs to all of them now', does: (w) => {
        w.receive({ pottery: 14, beads: 3 });
        w.court.cheer('Gifts from the sunken village', 4, 150);
        return 'They came back with pots as thin as leaves. The finest one stands in the palace.';
      } },
      { text: 'Go with them, and say farewell to the place', hint: 'The king learns, and people will tell of it', cost: { food: 15 }, does: (w) => {
        w.receive({ pottery: 8 });
        w.court.grow('justice', 1);
        w.court.cheer('The king at the sunken village', 7, 180);
        return 'They laid flowers on the water, above the place where the street had been.';
      } },
    ],
  },
  illFame: {
    title: 'A bad name', later: true, mild: 1,
    text: () => 'The people you sent on have found a home elsewhere. In every yard they tell how the gates of this city stayed shut. Traders begin to ask about it.',
    choices: [
      { text: 'Send grain and an apology', hint: 'Cities think better of you', cost: { food: 50 }, does: (w) => {
        for (const c of met(w)) c.feel[0] = Math.min(100, c.feel[0] + 8);
        return 'The sacks came with a seal and a few honest words. It was enough.';
      } },
      { text: 'People talk, and forget', hint: 'Every city you know is a little cooler', does: (w) => {
        for (const c of met(w)) c.feel[0] = Math.max(-100, c.feel[0] - 8);
        return 'They talk. They have not forgotten yet.';
      } },
    ],
  },
  song: {
    title: 'A song about your city', later: true, mild: 2,
    text: () => 'The singers you once fed have made a song, and it travels faster than any cart: about a city where the drums are heard across the river. Now strangers come to see it.',
    choices: [
      { text: 'Welcome them with a market day', hint: 'They bring gold', cost: { food: 30 }, does: (w) => {
        w.receive({ gold: 18 });
        w.court.cheer('Guests from everywhere', 4, 150);
        return 'They bought everything that had a pattern on it.';
      } },
      { text: 'Ask one of them to stay', hint: 'One more villager', blocked: room(1), does: (w) => {
        const u = join(w);
        return u ? `${u.life!.name} came for the song, and stayed for the people.` : 'They had to go home before the rains.';
      } },
      { text: 'Let them look around', hint: 'They cost nothing', does: () => 'They looked at everything twice, and sang on the way home.' },
    ],
  },
  elephantBack: {
    title: 'The elephant has come back', later: true, mild: 2,
    text: () => 'The young elephant you led home stands at the edge of the fields. It has brought its mother. The farmers hold their breath.',
    choices: [
      { text: 'Greet them with fruit', hint: 'They remember you', cost: { food: 25 }, does: (w) => {
        w.receive({ wood: 90 });
        w.court.cheer('Friends from the forest', 7, 200);
        return 'The mother laid whole trunks before the gate, one after the other, as if she paid a debt.';
      } },
      { text: 'Ask it to lead the procession', hint: 'A day nobody forgets', cost: { food: 25, cloth: 2 }, does: (w) => {
        w.court.cheer('The king rode an elephant', 11, 200);
        w.court.grow('valour', 1);
        return 'With a cloth on its brow it walked through the streets, and the king sat very straight.';
      } },
      { text: 'Let them eat in peace', hint: 'A few rows of grain are gone', does: (w) => {
        w.stock.food -= Math.min(10, w.stock.food);
        return 'They ate, drank from the canal, and went home before sunrise.';
      } },
    ],
  },

  foundling: {
    title: 'A basket in the reeds', mild: 2, often: (w) => (w.court.state.threads.some((t) => t.kind.startsWith('foundling')) || w.court.state.told.includes('foundling') ? 0 : 1.6),
    text: () => 'The women who fetch water have found a basket sealed with tar. In it a child sleeps, wrapped in cloth of a kind nobody here can weave. Around its neck hangs half a seal.',
    choices: [
      { text: 'Bring it up in the palace', hint: 'Who knows what becomes of it?', cost: { milk: 5, food: 20 }, blocked: (w) => (w.stock.milk >= 5 ? null : 'Needs milk from a cattle shed'), does: (w) => {
        w.court.plan('foundlingWord', { home: 'palace' }, 320);
        w.court.cheer('The child from the river', 5, 150);
        return 'The child opened its eyes, looked at the king for a long time, and laughed.';
      } },
      { text: 'Give it to a good family', hint: 'It grows up among the people', cost: { food: 20 }, does: (w) => {
        w.court.plan('foundlingWord', { home: 'family' }, 320);
        w.court.cheer('The child from the river', 3, 120);
        return 'A potter and his wife took the basket home. They kept the half seal in a jar.';
      } },
      { text: 'Send riders upstream to ask', hint: 'Nobody will be found', does: (w) => {
        w.court.plan('foundlingWord', { home: 'family' }, 320);
        return 'The riders came back alone. By then a potter had made a cradle.';
      } },
    ],
  },
  foundlingWord: {
    title: 'The child from the river speaks', later: true, mild: 2,
    text: (a) => `The child from the basket has grown up in ${a.home === 'palace' ? 'the palace' : 'the house of a potter'}, and draws signs in the sand that only scribes know. Nobody taught them. "I dreamed them," the child says.`,
    choices: [
      { text: 'Let the scribes teach the child', hint: 'Learning goes on better', cost: { gold: 6 }, does: (w, a) => {
        w.court.plan('foundlingGrown', { ...a, way: 'wise' }, 340);
        if (w.progress.state.study) w.progress.state.study.progress = Math.min(0.98, w.progress.state.study.progress + 0.4);
        return 'After a month the scribes asked the child questions, and not the other way round.';
      } },
      { text: 'Let the soldiers teach the child', hint: 'Brave, and quick on foot', cost: { food: 30 }, does: (w, a) => {
        w.court.plan('foundlingGrown', { ...a, way: 'brave' }, 340);
        return 'The child fell off the horse nine times, and rode at the tenth.';
      } },
      { text: 'A child should play', hint: 'Happy years', does: (w, a) => {
        w.court.plan('foundlingGrown', { ...a, way: 'kind' }, 340);
        w.court.cheer('Laughter in the streets', 3, 120);
        return 'There was not a tree in the village which the child had not climbed.';
      } },
    ],
  },
  foundlingGrown: {
    title: 'The other half of the seal', later: true, mild: 0,
    text: (a) => `The child from the river is grown up, and ${a.way === 'wise' ? 'reads every seal in the store' : a.way === 'brave' ? 'rides better than your soldiers' : 'loved by everyone'}. Today a merchant wore half a seal on a cord. The two halves fit. It is the sign of a great house far up the river.`,
    choices: [
      { text: 'Tell the truth', hint: 'It is their life', does: (w, a) => {
        w.court.plan('foundlingClaim', { ...a, knows: 1 }, 260);
        w.court.grow('justice', 1);
        return 'They turned the seal in their hands for a long time. "I am from here," they said at last.';
      } },
      { text: 'Buy the other half, and say nothing', hint: '15 gold for silence', cost: { gold: 15 }, does: (w, a) => {
        w.court.plan('foundlingClaim', { ...a, knows: 0 }, 260);
        return 'The halves lie in a box in the palace now. Sometimes the king looks at them at night.';
      } },
    ],
  },
  foundlingClaim: {
    title: 'The great house sends its men', later: true, mild: 0,
    text: (a) => `Men with the sign of the whole seal stand before the gate. Their old lord is dying, and has no heir but the one who was lost on the river. ${a.knows ? 'Your foundling stands beside you, and has known for long.' : 'Your foundling hears it today for the first time, and looks at you.'}`,
    choices: [
      { text: 'Let them choose freely', hint: 'Whatever they choose, they choose it as a friend', does: (w, a) => {
        if (!a.knows) {
          w.receive({ gold: 20 });
          w.court.cheer('The foundling left in anger', -4, 150);
          return '"You knew it," they said, and left that evening. The great house paid 20 gold for the years. It was a quiet night.';
        }
        w.receive({ gold: 45, cloth: 10 });
        for (const c of met(w)) c.feel[0] = Math.min(100, c.feel[0] + 15);
        w.court.cheer('A ruler who grew up here', 10, 260);
        return 'They went, and became a just ruler. Every year a ship comes down the river with gifts: 45 gold and fine cloth. It is never late.';
      } },
      { text: 'Ask them to stay', hint: 'This is their home', blocked: room(1), does: (w) => {
        const u = join(w, (n) => {
          for (const job of ['farm', 'build', 'heal', 'sealCutter'] as Job[]) n.life!.skills[job] = 1000;
        });
        w.court.cheer('The child of the river stays', 9, 260);
        return `"The river brought me here," they said. ${u ? `${u.life!.name} is the name they chose.` : ''} There is hardly a craft they have not mastered.`;
      } },
    ],
  },

  brother: {
    title: 'The king\'s brother?', mild: 1, when: (w) => w.age >= 2, often: (w) => (w.court.state.told.includes('brother') ? 0 : 1.1),
    text: () => 'A man in a torn cloak says that he is the brother of the king, whom a tiger took as a boy. He knows the name of the nurse, and the scar on the knee. Some already bow to him.',
    choices: [
      { text: 'Take him in as a guest', hint: 'And watch him', cost: { food: 25 }, does: (w) => {
        w.court.plan('brotherTest', { guest: 1 }, 190);
        return 'He ate like a man who had been hungry for years, and slept with one eye open.';
      } },
      { text: 'Ask him before all the people', hint: 'They will judge with you', does: (w) => {
        w.court.plan('brotherTest', { guest: 0 }, 190);
        w.court.grow('justice', 0.5);
        return 'He answered every question but one. He did not know the song the nurse used to sing.';
      } },
      { text: 'Chase him from the gate', hint: 'Some will doubt you', does: (w) => {
        w.court.plan('brotherPrice', {}, 200);
        w.court.cheer('Was it his brother?', -4, 150);
        return 'He went. At the bend of the road he turned round, and smiled.';
      } },
    ],
  },
  brotherTest: {
    title: 'What the guest does at night', later: true, mild: 0,
    text: (a) => `The man who calls himself your brother has been seen at the store after dark${a.guest ? ', with the key of a guard' : ''}. In his cloak was a list, in clear signs: gates, guards, grain.`,
    choices: [
      { text: 'Send him back with a false list', hint: 'Whoever sent him will believe it', does: (w) => {
        const [c] = [...met(w)].sort((x, y) => x.feel[0] - y.feel[0]);
        if (c) c.soldiers = Math.max(0, c.soldiers - 2);
        w.court.grow('wealth', 1);
        w.court.cheer('The clever king', 5, 160);
        return 'Weeks later, men with ladders stood at a wall that is twice as high as it said on the list.';
      } },
      { text: 'Offer him an honest place', hint: 'One more villager. He knows how to read', blocked: room(1), does: (w) => {
        join(w, (n) => (n.life!.skills.sealCutter = 900));
        w.court.cheer('The brother who was none', 4, 150);
        return '"I never had a brother either," he said. He carves seals now, and very good ones.';
      } },
    ],
  },
  brotherPrice: {
    title: 'The brother has friends', later: true, mild: 2,
    text: () => 'The man you chased away tells in other towns that he is the true king. He has found a few who carry clubs for him, and sends word: gold, or trouble.',
    choices: [
      { text: 'Ride out and face him', hint: 'Works if you have 4 soldiers', does: (w) => {
        if (soldiers(w).length < 4) {
          w.stock.food -= Math.min(40, w.stock.food);
          return 'You came with too few. They laughed, and took 40 grain on their way out.';
        }
        w.court.grow('valour', 1);
        w.court.cheer('The false brother ran', 6, 180);
        return 'When he saw the spears he remembered an appointment, and ran.';
      } },
      { text: 'Pay him', hint: 'He will be gone for good', cost: { gold: 12 }, does: () => 'He counted the gold, bowed very low, and was never seen again.' },
      { text: 'Ignore him', hint: 'Something will be missing', does: (w) => {
        w.stock.food -= Math.min(30, w.stock.food);
        w.stock.wood -= Math.min(30, w.stock.wood);
        return 'In the morning 30 grain and 30 wood were gone, and so was he.';
      } },
    ],
  },

  locusts: {
    title: 'A cloud that hums', mild: 2, when: (w) => w.has('farm'),
    text: () => 'In the west the sky is brown, and it hums. Locusts. In an hour they will be over the fields.',
    choices: [
      { text: 'Smoke and drums on every field', hint: 'Saves nearly everything', cost: { wood: 30 }, does: (w) => {
        w.court.cheer('The fields were saved', 5, 150);
        return 'The whole village stood in the smoke and beat on pots, until the cloud turned away.';
      } },
      { text: 'Harvest what you can', hint: 'The fields rest for a while', does: (w) => {
        for (const b of w.buildings.values()) if (b.kind === 'farm' && b.crop?.stage === 'grow') b.crop.progress *= 0.4;
        w.receive({ food: 20 });
        return 'They saved 20 grain. The green on the fields was gone by noon.';
      } },
      { text: 'Pray', hint: 'The priest says that it helps', does: (w) => {
        if (chance(w) < 0.4) return 'The wind turned. The priest was the most surprised of all.';
        w.stock.food -= Math.min(35, w.stock.food);
        for (const b of w.buildings.values()) if (b.kind === 'farm' && b.crop?.stage === 'grow') b.crop.progress *= 0.3;
        return 'They ate the fields, and then the roofs of reed, and then they flew on.';
      } },
    ],
  },
  cometNight: {
    title: 'A star with a tail', mild: 2,
    text: () => 'For three nights a star with a long tail has stood above the river. Some have packed their bundles. The old ones say that it came once before.',
    choices: [
      { text: 'Speak from the steps', hint: 'The king must find the right words', does: (w) => {
        w.court.cheer('The words of the king', 5, 180);
        w.court.grow('justice', 0.5);
        return '"It has come to see our city," said the king. That was all. They unpacked their bundles.';
      } },
      { text: 'Have the scribes write it down', hint: 'What is being learned goes forward', cost: { clay: 10 }, does: (w) => {
        const { study } = w.progress.state;
        if (study) study.progress = Math.min(0.98, study.progress + 0.3);
        w.court.cheer('The star was counted', 2, 100);
        return study ? 'They counted nights and wrote signs, and understood more than the star.' : 'They counted the nights. One day somebody will be glad of the tablet.';
      } },
      { text: 'Say nothing', hint: 'People stay uneasy', does: (w) => {
        w.court.cheer('The star with a tail', -4, 120);
        return 'After ten nights it was gone. The fear stayed a little longer.';
      } },
    ],
  },
  sunkenBoat: {
    title: 'A boat on the sandbank', mild: 2, when: (w) => w.has('dock'),
    text: () => 'The water is low, and on the sandbank lies an old boat that nobody has missed. Its load is still tied down. The current around it is strong.',
    choices: [
      { text: 'Send the best swimmers', hint: 'Perhaps a good catch, perhaps wet feet', does: (w) => {
        const n = chance(w);
        if (n < 0.3) return 'The load was wool. It had been wool.';
        if (n < 0.75) {
          w.receive({ copper: 20, pottery: 6 });
          return '20 copper and six good pots, green with weed.';
        }
        w.receive({ gold: 16 });
        return 'Under the pots lay a small box, and in it 16 gold.';
      } },
      { text: 'Ask whose boat it was', hint: 'An honest finder is remembered', does: (w) => {
        const [c] = met(w);
        if (c) c.feel[0] = Math.min(100, c.feel[0] + 18);
        w.court.grow('justice', 0.5);
        return c ? `It belonged to a merchant from ${c.name}. ${c.name} will not forget it.` : 'Nobody came for it. But everyone heard that you asked.';
      } },
      { text: 'Use the planks', hint: '45 wood', does: (w) => {
        w.receive({ wood: 45 });
        return 'The planks are now part of three sheds and one very fine door.';
      } },
    ],
  },
  snakeCharmer: {
    title: 'The man with the baskets', mild: 2,
    text: () => 'A man with six baskets offers to free the village of snakes. He plays his pipe already. Something in the third basket is playing along.',
    choices: [
      { text: 'Hire him', hint: 'The fields are safe to work in', cost: { food: 20 }, does: (w) => {
        w.court.boon('crops', 160);
        w.court.cheer('No more snakes', 3, 120);
        return 'He left with nine baskets. Farmers walk barefoot again.';
      } },
      { text: 'Only watch', hint: 'A good evening', does: (w) => {
        w.court.cheer('The snake danced', 3, 100);
        return 'The snake was the better dancer, people agreed.';
      } },
      { text: 'Send him on', hint: 'Nothing changes', does: () => 'He went. They looked into their beds twice that night.' },
    ],
  },
  diceHall: {
    title: 'The dice of the traders', mild: 2,
    text: () => 'Traders have brought cubes of clay with dots on each side, and everybody gambles. Today somebody lost a cow. The traders smile, and ask whether the king would like to play.',
    choices: [
      { text: 'Play for 10 gold', hint: 'The dice decide', cost: { gold: 10 }, does: (w) => {
        if (chance(w) < 0.48) {
          w.receive({ gold: 24 });
          w.court.cheer('The king won at dice', 4, 120);
          return 'Six, and six again! The king won 24 gold, and gave the cow back.';
        }
        return 'One and two. The traders were very polite about it.';
      } },
      { text: 'Forbid games for goods', hint: 'Families are grateful, players are not', does: (w) => {
        w.court.grow('justice', 0.5);
        w.court.cheer('No cows at dice', 1, 100);
        return 'From now on they play for pebbles. Some have many pebbles.';
      } },
      { text: 'Look at the dice more closely', hint: 'Something is odd about them', does: (w) => {
        w.receive({ gold: 9 });
        w.court.grow('wealth', 0.5);
        return 'One side was filled with copper. The traders paid 9 gold so that the tale would stay in the village.';
      } },
    ],
  },
  oldWell: {
    title: 'A voice in the old well', mild: 1,
    text: () => 'While they cleaned an old well, people heard knocking from below. An old shaft leads off to the side, lined with bricks that are older than the village.',
    choices: [
      { text: 'Climb down yourself', hint: 'The king goes first', does: (w) => {
        w.court.grow('valour', 1);
        w.receive({ beads: 4, seals: 1 });
        w.court.cheer('The king in the well', 4, 120);
        return 'It was the wind. But behind the wall of bricks stood a jar with beads and an old seal.';
      } },
      { text: 'Take the bricks', hint: '50 bricks', does: (w) => {
        w.receive({ bricks: 50 });
        return 'Good bricks, all of the same size. Somebody had known what they were doing.';
      } },
      { text: 'Close it with a stone', hint: 'People sleep better', does: (w) => {
        w.court.cheer('The well is closed', 2, 90);
        return 'The knocking stopped. Or it is only harder to hear.';
      } },
    ],
  },
  bullOfTown: {
    title: 'The great bull', mild: 1, when: (w) => w.has('cattleShed'),
    text: () => 'The largest bull anyone has seen was born here. A breeder offers much gold for it. The herders say: as long as it stands in our shed, the herd will prosper.',
    choices: [
      { text: 'Sell it', hint: '20 gold', does: (w) => {
        w.receive({ gold: 20 });
        w.court.cheer('The bull was sold', -2, 90);
        return 'The children followed it to the edge of the fields.';
      } },
      { text: 'Keep it', hint: 'The herds grow', does: (w) => {
        for (const b of w.buildings.values()) if (b.herd !== undefined) b.herd = Math.min(6, b.herd + 1);
        w.court.cheer('The pride of the herd', 3, 120);
        return 'By summer there was one more calf in every shed.';
      } },
      { text: 'Carve it on a seal', hint: 'Traders will know whose goods they are', cost: { stone: 5 }, does: (w) => {
        w.receive({ seals: 3 });
        return 'Three seals show it now, with its heavy neck and its bad temper.';
      } },
    ],
  },
  dryRiver: {
    title: 'The boats lie in the mud', mild: 1,
    text: () => 'The old arm of the river has less water every day. The fishermen ask you to help them dig. The farmers say: every hand is needed on the fields.',
    choices: [
      { text: 'Everyone digs', hint: 'Hard work, rich catch', cost: { food: 25 }, does: (w) => {
        w.receive({ fish: 45, clay: 30 });
        return 'The water came back at night, and with it more fish than the nets could hold.';
      } },
      { text: 'The fields come first', hint: 'Fields grow faster for a while', does: (w) => {
        w.court.boon('crops', 120);
        return 'The fishermen help with the harvest now, and are bad at it.';
      } },
    ],
  },
  copperVein: {
    title: 'A green stone', mild: 1, when: (w) => w.age >= 2,
    text: () => 'A goatherd has brought a stone with green veins from the hills. The smiths say: where there is one, there are more. The way is steep.',
    choices: [
      { text: 'Send a party into the hills', hint: '20 to 50 copper, if the weather holds', cost: { food: 35, wood: 15 }, does: (w) => {
        const n = 20 + Math.round(chance(w) * 30);
        w.receive({ copper: n });
        return `They came back with ${n} copper and one broken toe.`;
      } },
      { text: 'Sell the place to miners', hint: '12 gold', does: (w) => {
        w.receive({ gold: 12 });
        return 'The miners paid at once. Perhaps the price was too low.';
      } },
      { text: 'Give the goatherd a reward', hint: 'People will keep their eyes open', cost: { gold: 2 }, does: (w) => {
        w.court.cheer('The king rewards sharp eyes', 4, 140);
        return 'Now every child brings stones to the palace. All of them are green, or nearly.';
      } },
    ],
  },
  rivalGift: {
    title: 'A statue for your city', mild: 1, when: (w) => met(w).length > 0,
    args: (w, luck) => {
      const c = pick(met(w), luck);
      return { city: c.id, name: c.name };
    },
    text: (a) => `${a.name} sends a statue of a dancer as a sign of friendship. It is beautiful. It is also hollow, says the smith, and warm.`,
    choices: [
      { text: 'Open it', hint: 'Better to know', does: (w, a) => {
        if ((city(w, a)?.feel[0] ?? 0) >= 0) {
          w.receive({ gold: 10 });
          return 'Inside was a small lamp, still burning, and 10 gold: a custom of that city. You were a little ashamed.';
        }
        w.court.grow('wealth', 0.5);
        w.receive({ copper: 12 });
        return 'Inside sat a small, sweating man with a knife. The statue made 12 copper.';
      } },
      { text: 'Set it up in the square', hint: 'They will hear how it was received', does: (w, a) => {
        like(w, a, 14);
        w.court.cheer('The dancer in the square', 4, 150);
        return `The people touch her hand for luck, and ${a.name} has heard of it.`;
      } },
      { text: 'Send it back', hint: 'They will be offended', does: (w, a) => {
        like(w, a, -12);
        return `${a.name} did not say anything. That says enough.`;
      } },
    ],
  },
  spy: {
    title: 'A drawing of your walls', mild: 1, when: (w) => w.raidsOn && met(w).length > 0 && w.units.length > 14,
    args: (w, luck) => {
      const c = pick([...met(w)].sort((a, b) => a.feel[0] - b.feel[0]).slice(0, 2), luck);
      return { city: c.id, name: c.name };
    },
    text: (a) => `The watch has caught a potter who sells nothing. Under the clay in the basket was a drawing of your walls. ${a.name} pays well, it seems.`,
    choices: [
      { text: 'Keep the spy, and ask for gold', hint: '15 gold, and cold looks', does: (w, a) => {
        w.receive({ gold: 15 });
        like(w, a, -8);
        return `${a.name} paid at once, and asked you not to mention it.`;
      } },
      { text: 'Show them everything, and let them go', hint: 'They will tell what they saw', does: (w, a) => {
        if (soldiers(w).length >= 6) {
          like(w, a, 12);
          return `The spy saw full stores and straight ranks. ${a.name} has become very friendly.`;
        }
        like(w, a, -6);
        return `The spy saw more chickens than soldiers. ${a.name} was amused.`;
      } },
      { text: 'Offer a better wage', hint: 'The soldiers learn how others fight', cost: { gold: 8 }, does: (w) => {
        for (const u of soldiers(w)) u.drill = (u.drill ?? 0) + 30;
        return 'The potter now teaches your soldiers, and has never sold a pot.';
      } },
    ],
  },
  twins: {
    title: 'Two with one face', mild: 1, when: (w) => grown(w).length > 6,
    text: () => 'Twins have run your bakery and your brewery for years, and nobody knew that there were two of them. Now one debt stands against one name. Which of them has to pay?',
    choices: [
      { text: 'Both, each a half', hint: '14 gold', does: (w) => {
        w.receive({ gold: 14 });
        w.court.grow('justice', 0.5);
        return 'They paid, and winked at each other. Or at you. It was hard to tell.';
      } },
      { text: 'Neither: it was too good a joke', hint: 'The village laughs for a week', does: (w) => {
        w.court.cheer('Two with one face', 7, 160);
        return 'From now on one of them wears a red thread. They take turns.';
      } },
    ],
  },
  dream: {
    title: 'The dream of the king', mild: 2,
    text: () => 'You dreamed of seven animals around a man with horns, who sat quite still. The priest has gone pale. "It was the lord of the beasts," the priest says. "The dream wants an answer."',
    choices: [
      { text: 'Carve the dream into stone', hint: 'A seal that will be talked about', cost: { stone: 10 }, does: (w) => {
        w.receive({ seals: 2 });
        w.court.cheer('The dream of the king', 4, 160);
        return 'The seal cutter worked for nine days, and would not show it to anybody until it was done.';
      } },
      { text: 'Let no animal be hunted for a while', hint: 'The king grows in justice', does: (w) => {
        w.court.grow('justice', 1);
        return 'A tiger crossed the path that evening, looked at the king, and went on.';
      } },
      { text: 'It was the fish', hint: 'People laugh', does: (w) => {
        w.court.cheer('It was the fish', 2, 90);
        return 'The cook was not pleased. Everyone else was.';
      } },
    ],
  },
  weavers: {
    title: 'The weavers lay down the shuttle', mild: 2, when: (w) => w.has('weaver'),
    text: () => 'The weavers sit before the door with their arms folded. Their eyes are bad, they say, because they work in dark rooms. They want windows, or a feast day, or both.',
    choices: [
      { text: 'Windows for every workshop', hint: 'All weavers work with new zeal', cost: { wood: 30, bricks: 10 }, does: (w) => {
        for (const b of w.buildings.values()) if (b.kind === 'weaver') w.court.boon('work', 240, b.id);
        return 'In the light they saw that the blue had been green all along.';
      } },
      { text: 'A feast day for weavers', hint: 'One day less work, many songs', cost: { food: 25 }, does: (w) => {
        w.court.cheer('The day of the weavers', 5, 150);
        return 'Potters and smiths ask already when their day will be.';
      } },
      { text: 'Work is work', hint: 'They go back, slowly', does: (w) => {
        w.court.cheer('Dark rooms', -4, 130);
        return 'They went back in. The next cloth had a hole exactly where the king wears it.';
      } },
    ],
  },
  bridgeToll: {
    title: 'The man at the ford', mild: 2, when: (w) => w.has('tradingYard') || w.has('market'),
    text: () => 'For a week a man has stood at the ford and taken a pot from everyone who crosses. He has a fine hat. People thought that he was from you.',
    choices: [
      { text: 'Keep the toll, and hire the man', hint: '10 gold now. Traders grumble', does: (w) => {
        w.receive({ gold: 10 });
        for (const c of met(w)) c.feel[0] = Math.max(-100, c.feel[0] - 3);
        w.court.grow('wealth', 0.5);
        return 'The man kept his hat. It is an office now.';
      } },
      { text: 'Give everybody their pots back', hint: 'Traders praise you', does: (w) => {
        for (const c of met(w)) c.feel[0] = Math.min(100, c.feel[0] + 6);
        w.court.cheer('The ford is free', 4, 140);
        return 'It took all day until everyone had found their own pot.';
      } },
      { text: 'Let him carry people across', hint: 'A useful punishment', does: (w) => {
        w.court.cheer('Dry feet for all', 5, 140);
        return 'He carried forty people over the ford. His hat floated away at the third.';
      } },
    ],
  },
  lostChild: {
    title: 'A child is missing', mild: 1, when: (w) => w.people.state.children.length > 0,
    args: (w, luck) => ({ who: pick(w.people.state.children, luck)?.life.name ?? 'Little Asha' }),
    text: (a) => `${a.who} has not come home. The sun is going down, and by the trees somebody has seen the tracks of a tiger.`,
    choices: [
      { text: 'Everyone takes a torch', hint: 'The whole village searches', cost: { wood: 15 }, does: (w, a) => {
        w.court.cheer('The child is home', 8, 180);
        return `They found ${a.who} asleep in the cattle shed, between two calves.`;
      } },
      { text: 'Ride out alone at once', hint: 'Brave, and quick', does: (w, a) => {
        w.court.grow('valour', 1);
        w.court.cheer('The king found the child', 6, 180);
        return `${a.who} sat in a tree and told the king that one has to be very quiet, because of the tiger.`;
      } },
    ],
  },
};
