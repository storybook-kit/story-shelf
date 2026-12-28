/**
 * The demo's books: every title, character, place and word is made up for the demo, and every
 * picture is drawn here with kit.ts. Nothing comes from a family's book or a book for sale.
 */
import * as k from './kit';
import { at, cover, many, spread, type Art } from './kit';

export interface DemoBook {
  title: string;
  cloth: string;
  series?: string;
  seriesOrder?: number;
  kind?: string;
  ages: string;
  /** Cover, spreads, back cover. */
  art: Art[];
}

type Told = [title: string, cloth: string, cover: Art, spreads: Art[], back: string];
const told = (more: Pick<DemoBook, 'ages' | 'kind' | 'series'>, books: Told[]): DemoBook[] =>
  books.map(([title, cloth, front, spreads, figure], i) => ({ title, cloth, ...more, ...(more.series ? { seriesOrder: i + 1 } : {}), art: [front, ...spreads, k.back(cloth, figure)] }));

const { badger, rabbit, fox, bear, cat, frog, mouse, duck, bell, tree, pine, snowyPine, mushroom, flower, pumpkin, cloud, kite, wagon, boat, bee, barn, house, burrow, moon, sun, star, puddle } = k;
const nightPine = pine('#2f5560', '#284a55');
const nightTree = tree('#3f6b6a', '#4c7b78');
const flowers = (w: number) => ['#e58f7b', '#fff3df', '#d98cae', '#e58f7b', '#fff3df'].map((c, i) => at(200 + (i * w) / 5.2, 1545, 1, flower(c))).join('');
/** `n` figures in rows of `per` across one page, starting at x0. */
const rows = (g: string, n: number, per: number, x0: number, y0: number, dx: number, dy: number, s = 1) => many(g, Array.from({ length: n }, (_, i): [number, number, number] => [x0 + (i % per) * dx, y0 + Math.floor(i / per) * dy, s]));

const bedtime = told({ kind: 'Bedtime verse', ages: '0-3' }, [
  ['Hush, Little Owl', '#4f5d75', cover('Hush,\nLittle Owl', 'night', at(1270, 640, 0.93, moon()) + k.branch(1600, 1330) + at(760, 1330, 1.25, k.owl())), [
    spread('Hush, little owl,\nthe sun has gone down.', 'Soft is the blue\non the roofs of the town.', 'night', at(2700, 700, 0.9, moon()) + k.branch(1500, 1330) + at(760, 1330, 1.2, k.owl(true)) + at(2100, 1380, 0.9, house('#8a9bab', '#4f5d75')) + at(2700, 1400, 1, house('#a9a6b8', '#75608a'))),
    spread('Hush, says the wind\nin the top of the pine.', 'Hush, says the moon,\nand she starts to shine.', 'night', many(nightPine, [[260, 1380, 1.2], [760, 1430, 1.5], [1280, 1380, 1.1]]) + at(2400, 780, 1.6, moon())),
    spread('One wing, two wings,\nfold them up tight.', 'Hush, little owl.\nGood night, good night.', 'night', k.branch(3200, 1400) + at(800, 1395, 1.25, k.owl(true)) + at(2400, 1415, 1.25, k.owl()) + at(2950, 640, 0.7, moon())),
  ], at(800, 1180, 1, k.owl())],
  ['The Sleepy Stars', '#3f6f7a', cover('The Sleepy\nStars', 'night', many(star, [[360, 720, 2.2], [820, 640, 2.8], [1260, 760, 2]]) + at(800, 1480, 1.1, bear({ sleepy: true }))), [
    spread('The first star yawned\nand rubbed her eyes.', 'The second star stretched\nacross the skies.', 'night', at(800, 760, 4, star) + at(2150, 720, 3.4, star) + at(2650, 800, 2, star)),
    spread('The third star asked,\n“Is it morning yet?”', '“Not yet,” said the moon,\n“but the sun has set.”', 'night', at(800, 780, 3.4, star) + at(2400, 780, 1.5, moon()) + at(1200, 1440, 1, nightTree) + at(2900, 1420, 1.1, nightPine)),
    spread('So they all sat up\nand they all shone bright,', 'and they kept small bears\ncompany all night.', 'night', many(star, [[260, 640, 2], [660, 600, 1.8], [1020, 640, 2], [1380, 820, 1.8], [1840, 660, 2.2], [2860, 680, 2.4]]) + at(2350, 1440, 1.2, bear({ sleepy: true })) + at(700, 1440, 1, nightTree)),
  ], at(800, 900, 4, star)],
  ['Ten Soft Blankets', '#75608a', cover('Ten Soft\nBlankets', 'nightroom', at(780, 1330, 1.3, k.bed(7))), [
    spread('One soft blanket,\ntucked in at the toes.', 'Two soft blankets,\npulled up to the nose.', 'nightroom', at(780, 1360, 1.3, k.bed(1)) + at(2380, 1360, 1.3, k.bed(2))),
    spread('Three for the window,\nfour for the door,', 'five for the teddy\nasleep on the floor.', 'nightroom', at(780, 1360, 1.3, k.bed(4)) + at(2200, 1480, 1, bear({ sleepy: true })) + at(2750, 1480, 1.5, k.lantern)),
    spread('Six, seven, eight, nine,\nup to the light,', 'and ten for the dark,\nto wrap up the night.', 'nightroom', at(780, 1360, 1.3, k.bed(9)) + at(2380, 1360, 1.3, k.bed(10))),
  ], at(800, 1060, 1, k.bed(5))],
  ['Moon Over the Barn', '#4f5d75', cover('Moon Over\nthe Barn', 'night', at(1180, 660, 1.1, moon()) + at(740, 1420, 1.2, barn)), [
    spread('Moon over the barn\nand moon on the hay.', 'The ducks waddle home\nat the end of the day.', 'night', at(1250, 660, 1, moon()) + at(700, 1400, 1.2, barn) + many(duck, [[2080, 1440, 1], [2480, 1460, 1], [2880, 1440, 1]])),
    spread('Moon on the meadow\nand moon on the lane.', 'The cat counts the mice\nand then counts them again.', 'night', at(700, 720, 1.2, moon()) + at(1200, 1420, 1.1, nightTree) + at(2100, 1440, 1.1, cat()) + many(mouse, [[2480, 1480, 1], [2740, 1480, 1], [3000, 1480, 1]])),
    spread('Moon at the window,\nso round and so white.', 'Moon over the barn says,\n“Sleep tight, sleep tight.”', 'night', at(800, 760, 1.9, moon()) + at(2400, 1420, 1.25, barn) + at(1950, 1480, 0.9, cat({ sleepy: true }))),
  ], at(800, 1140, 0.9, barn)],
  ['Night Train Lullaby', '#3f6f7a', cover('Night Train\nLullaby', 'night', at(1230, 660, 0.9, moon()) + k.track(1600, 1430) + at(880, 1424, 1.15, k.train)), [
    spread('Clickety-clack,\nthe night train goes by,', 'under the bridge\nof the wide, dark sky.', 'night', k.track(3200, 1430) + at(1150, 1424, 1.35, k.train) + at(2700, 720, 1, k.crescent(k.skyOf('night'))) + at(2300, 1330, 1, nightPine)),
    spread('Past the last farm\nand the last garden gate,', 'it hums to itself,\n“I will never be late.”', 'night', at(420, 1370, 0.9, barn) + at(1080, 1370, 0.9, house('#8a9bab', '#4f5d75')) + k.track(3200, 1430) + at(2450, 1424, 1.2, k.train)),
    spread('Clickety-clack,\nnow slower, now slow.', 'The pillow’s the station.\nSleep well, off you go.', 'nightroom', k.track(1500, 1430) + at(900, 1424, 1.1, k.train) + at(2400, 1380, 1.25, k.bed(4))),
  ], at(860, 1020, 0.75, k.train)],
]);

const moss = told({ series: 'Moss the Badger', ages: '4-7' }, [
  ['Moss the Badger', '#7d5a44', cover('Moss\nthe Badger', 'day', at(240, 1260, 1, tree()) + at(1380, 1260, 1, pine()) + at(800, 1460, 1.3, badger())), [
    spread('Moss lives in a hill\nwith a round front door.', 'He has one red scarf\nand one good friend.', 'morning', flowers(3200) + at(800, 1380, 1.6, burrow) + at(2150, 1460, 1.25, badger()) + at(2700, 1480, 1.4, mouse)),
    spread('In the morning he sweeps\nthe leaves off his step.', 'In the evening he lights\na lamp for the moths.', 'peach', at(520, 1340, 1, tree('#d9793f', '#e88f4f')) + at(1080, 1460, 1.15, badger()) + at(2200, 1380, 1.4, burrow) + at(2780, 1480, 1.8, k.lantern)),
    spread('“What do you do all day?”\nasked Mouse.', '“This,” said Moss,\nand made room on the step.', 'night', at(700, 1480, 1.6, mouse) + at(2250, 1460, 1.25, badger()) + at(2680, 1480, 1.4, mouse) + at(2950, 660, 0.9, k.crescent(k.skyOf('night'))) + at(1250, 1400, 1, nightPine)),
  ], at(800, 1180, 1, badger())],
  ['Moss and the Muddy Lane', '#b0603f', cover('Moss and the\nMuddy Lane', 'grey', '<path d="M520 1600 C700 1300 620 1150 820 1060 C900 1150 980 1300 1200 1600 Z" fill="#9a7350"/>' + at(1380, 1300, 0.9, tree()) + at(800, 1460, 1.3, badger())), [
    spread('It had rained all week,\nand the lane was mud.', 'Squelch went one foot.\nSquelch went the other.', 'grey', k.rain(3200) + at(420, 1340, 1, tree()) + many(puddle, [[1000, 1500, 1], [2700, 1480, 1]]) + at(2150, 1450, 1.2, badger())),
    spread('“We could go round,”\nsaid Mouse.', '“We could,” said Moss.\n“Or we could jump.”', 'grey', at(800, 1480, 1.7, mouse) + at(1280, 1520, 0.8, puddle) + at(2350, 1440, 1.25, badger({ arm: 'up' })) + at(2850, 1500, 0.9, puddle)),
    spread('One, two, three,\nSPLASH!', 'It took two baths\nand a whole pot of tea.', 'grey', at(800, 1480, 1.6, puddle) + at(800, 1360, 1.2, badger({ arm: 'up' })) + at(1250, 1450, 1.3, mouse) + at(2200, 1380, 1.4, burrow) + at(2780, 1480, 1.4, mouse)),
  ], at(800, 1180, 1, badger({ arm: 'up' }))],
  ['Moss Finds a Feather', '#5d7a4a', cover('Moss Finds\na Feather', 'peach', at(1250, 840, 1, k.turned(28, k.feather)) + at(800, 1460, 1.3, badger())), [
    spread('Down came a feather,\nblue as the pond.', '“Somebody will want this,”\nsaid Moss.', 'peach', at(850, 820, 1.2, k.turned(28, k.feather)) + at(350, 1360, 1, tree()) + at(2350, 1450, 1.25, badger({ arm: 'up' })) + at(2700, 800, 0.7, k.turned(16, k.feather))),
    spread('He asked the ducks.\n“Ours are all yellow.”', 'He asked the owl.\nShe was fast asleep.', 'day', many(duck, [[420, 1440, 1.1], [1000, 1460, 1.1]]) + at(2400, 1440, 1.1, k.owl())),
    spread('So he put it by his door,\nwhere the wind could see.', 'In the morning it was gone,\nand a blue bird was singing.', 'morning', at(800, 1380, 1.5, burrow) + at(1330, 1330, 0.6, k.turned(12, k.feather)) + at(2300, 1450, 1.2, badger()) + at(2850, 1330, 1, tree()) + at(2830, 750, 0.9, k.bird, true) + at(2080, 640, 0.8, sun)),
  ], at(800, 900, 1.3, k.turned(28, k.feather))],
  ['Moss Under the Hill', '#8c6a4f', cover('Moss Under\nthe Hill', 'night', at(1290, 640, 0.64, moon()) + at(800, 1460, 1.3, badger({ sleepy: true }))), [
    spread('When the first snow fell,\nMoss shut his round door.', 'He had nuts in a jar\nand a lamp to read by.', 'snow', k.snowfall(1500, 30) + at(800, 1400, 1.5, burrow) + at(2200, 1450, 1.2, badger()) + at(2750, 1480, 2, k.lantern)),
    spread('Knock, knock, knock.\nIt was Mouse, all cold.', '“There is plenty of hill,”\nsaid Moss, “for two.”', 'night', at(650, 1400, 1.4, burrow) + at(1250, 1480, 1.4, mouse) + at(2250, 1450, 1.2, badger()) + at(2700, 1480, 1.4, mouse)),
    spread('They read the last page\nand then the first page again.', 'And under the hill\nit was warm until spring.', 'nightroom', at(500, 1480, 1.15, badger()) + at(950, 1500, 1.3, mouse) + at(1250, 1480, 1.6, k.lantern) + at(2400, 1380, 1.2, k.bed(5))),
  ], at(800, 1180, 1, badger({ sleepy: true }))],
  ['Moss and the Lost Bell', '#c08a35', cover('Moss and the\nLost Bell', 'morning', at(1250, 620, 1, sun) + at(230, 1240, 1, pine()) + at(1420, 1260, 0.95, tree()) + at(760, 1440, 1.25, badger({ arm: 'up' })) + at(1070, 780, 1, bell) + at(1290, 1470, 0.95, mouse) + at(330, 1500, 0.9, mushroom())), [
    spread('Moss woke up early.\nSomething was missing.', 'No ding. No dong.\nThe morning bell was gone!', 'morning', at(2780, 640, 1, sun) + at(640, 1330, 1.35, burrow) + at(1180, 1430, 1.1, badger()) + at(1900, 1260, 1, tree()) + at(2960, 1290, 0.9, pine()) + at(2340, 1400, 1, k.post, true) + flowers(3200)),
    spread('He looked under the mushrooms.\nHe looked behind the pines.', '“Have you seen a bell?”\nasked Moss. Mouse heard one, far off.', 'forest', [140, 520, 1500, 1980, 2700, 3080].map((x, i) => at(x, 1260 + (i % 2) * 40, 1.15 + (i % 3) * 0.1, pine('#4f7d63', '#3f6b54'))).join('') + at(1000, 1450, 1.1, badger()) + at(420, 1490, 1.5, mushroom()) + at(1440, 1520, 1, mushroom('#e2a83b')) + at(2350, 1480, 1.9, mushroom()) + at(2640, 1500, 1.1, mouse)),
    spread('Up the tallest hill they went,\nup where the wind lives,', 'and there, in a tree...', 'night', at(2920, 560, 0.75, k.crescent(k.skyOf('night'))) + '<path d="M1500 1600 C1800 1000 2300 860 3200 1120 V1600 Z" fill="#35525f"/>' + at(300, 1300, 1.2, nightPine) + at(2100, 1110, 1.2, nightTree) + '<path d="M2120 640 C2240 600 2340 600 2420 620" fill="none" stroke="#7a5237" stroke-width="26" stroke-linecap="round"/>' + at(2400, 660, 1, bell) + at(2790, 1330, 1.05, badger({ arm: 'bell' })) + at(1250, 1480, 1.1, mouse) + k.word(2600, 560, 'Ding!', '#f4cf78')),
    spread('They carried it home\nas the sun came up.', 'One ring for the morning,\nand one ring for you.', 'morning', at(420, 680, 1.1, sun) + at(900, 1460, 1.1, badger({ arm: 'up' })) + at(1300, 1490, 1.2, mouse) + at(2080, 1400, 1, k.post, true) + at(2265, 830, 0.9, bell) + at(2780, 1350, 1.2, burrow)),
  ], at(800, 830, 1.3, bell)],
  ['Moss Goes Home', '#3f6474', cover('Moss\nGoes Home', 'morning', at(800, 1290, 1.9, burrow) + at(800, 1460, 1.3, badger())), [
    spread('Moss had been to the sea.\nIt was very big.', '“Very nice,” he told it.\n“But I have a step to sweep.”', 'sea', at(900, 1260, 1, boat) + at(2650, 660, 1, sun) + '<path d="M1700 1600 C1900 1420 2700 1380 3200 1440 V1600 Z" fill="#ecd9a8"/>' + at(2400, 1500, 1.2, badger())),
    spread('He walked past the barn.\nHe walked past the pines.', 'He walked until the hills\nbegan to look like his.', 'peach', at(450, 1360, 0.9, barn) + many(pine(), [[1000, 1330, 1], [1330, 1360, 1.2]]) + at(2300, 1450, 1.2, badger()) + at(2850, 1350, 1, tree())),
    spread('And there was the round door,\nand there was Mouse.', '“I swept it for you,”\nsaid Mouse.', 'morning', flowers(3200) + at(750, 1380, 1.5, burrow) + at(1330, 1480, 1.4, mouse) + at(2200, 1450, 1.25, badger({ arm: 'up' })) + at(2700, 1480, 1.5, mouse)),
  ], at(800, 1130, 1.1, burrow)],
]);

const juniper = told({ series: 'Juniper Hops', ages: '2-5' }, [
  ['Juniper Hops', '#6f7f4f', cover('Juniper\nHops', 'day', at(260, 1280, 1, tree()) + at(800, 1440, 1.2, rabbit({ arm: 'up' })) + at(1330, 1520, 1.3, flower('#d98cae'))), [
    spread('Juniper hops to the door.\nHop!', 'Juniper hops to the pond.\nHop, hop!', 'day', at(480, 1380, 1, house()) + at(1100, 1420, 1.05, rabbit()) + at(2300, 1490, 1.3, puddle) + at(2300, 1470, 1, duck) + at(2850, 1400, 1, rabbit())),
    spread('“Do you ever just walk?”\nasked Duck.', 'Juniper thought about it.\nShe thought about it hopping.', 'day', at(800, 1440, 1.6, duck) + at(2050, 1440, 1, rabbit()) + at(2500, 1280, 1, rabbit({ arm: 'up' })) + at(2940, 1440, 1, rabbit())),
    spread('At bedtime she lay down,\nas still as a stone.', 'All but one foot.\nHop.', 'nightroom', at(780, 1370, 1.2, k.bed(2)) + at(2400, 1470, 1.2, rabbit({ sleepy: true }))),
  ], at(800, 1200, 0.95, rabbit())],
  ['Juniper Hops to School', '#a3a557', cover('Juniper Hops\nto School', 'morning', at(1150, 1340, 1.2, house('#f3e6d0', '#a8423a')) + at(560, 1460, 1.1, rabbit())), [
    spread('New scarf. New pencil.\nSame old feet.', 'The school had a red roof\nand a very tall door.', 'morning', at(800, 1440, 1.25, rabbit({ arm: 'up' })) + at(2400, 1380, 1.7, house('#f3e6d0', '#a8423a'))),
    spread('Inside were Fox and Bear,\nand they were new too.', '“What can you do?”\nthey asked.', 'room', at(500, 1480, 1.1, fox()) + at(1080, 1480, 1.1, bear()) + at(2400, 1480, 1.15, rabbit())),
    spread('So Juniper showed them.\nHop!', 'And at home time\nthree friends hopped out.', 'day', at(800, 1330, 1.2, rabbit({ arm: 'up' })) + at(2000, 1420, 0.95, fox({ arm: 'up' })) + at(2420, 1360, 0.95, rabbit({ arm: 'up' })) + at(2850, 1420, 0.95, bear({ arm: 'up' }))),
  ], at(800, 1140, 1, house('#f3e6d0', '#a8423a'))],
  ['Juniper Hops in the Snow', '#6f7f4f', cover('Juniper Hops\nin the Snow', 'snow', k.snowfall(1600, 40) + at(300, 1300, 1, snowyPine) + at(760, 1460, 1.1, rabbit({ arm: 'up' })) + at(1280, 1480, 1, k.snowman)), [
    spread('Overnight, the garden\nhad turned into paper.', 'Juniper wrote on it\nwith both her feet.', 'snow', many(snowyPine, [[320, 1320, 1], [1200, 1300, 0.9]]) + at(2500, 1380, 1.1, rabbit()) + [1750, 1900, 2050, 2200].map((x) => `<ellipse cx="${x}" cy="1490" rx="16" ry="34" fill="#c9dbe4"/><ellipse cx="${x + 50}" cy="1490" rx="16" ry="34" fill="#c9dbe4"/>`).join('')),
    spread('She rolled one ball.\nShe rolled one more.', 'She gave him a nose\nand a nice blue scarf.', 'snow', k.snowfall(3200, 50) + at(500, 1440, 1.05, rabbit()) + `<ellipse cx="1060" cy="1390" rx="150" ry="140" fill="#fff" stroke="#c9dbe4" stroke-width="8"/><ellipse cx="1350" cy="1440" rx="96" ry="90" fill="#fff" stroke="#c9dbe4" stroke-width="8"/>` + at(2150, 1460, 1.05, rabbit({ arm: 'up' })) + at(2700, 1480, 1.35, k.snowman)),
    spread('“Can you hop?”\nshe asked the snowman.', 'He could not.\nSo she hopped for them both.', 'snow', at(600, 1480, 1.35, k.snowman) + at(1130, 1460, 1.05, rabbit()) + many(rabbit({ arm: 'up' }), [[2400, 1280, 1.15]]) + at(2950, 1330, 1, snowyPine)),
  ], at(800, 1140, 1.2, k.snowman)],
  ['Juniper Hops Along', '#a3a557', cover('Juniper\nHops Along', 'peach', at(1300, 640, 0.9, sun) + at(400, 1470, 0.95, duck) + at(900, 1440, 1.15, rabbit())), [
    spread('Juniper hopped along,\nand Duck came too.', 'Along came Fox,\nand along came Bear.', 'peach', at(450, 1450, 1.1, duck) + at(1080, 1430, 1.05, rabbit()) + at(2080, 1440, 1.05, fox()) + at(2700, 1440, 1.05, bear())),
    spread('Over the hill,\nall in a row,', 'round the big tree\nand back again, slow.', 'day', at(380, 1420, 0.8, rabbit()) + at(760, 1430, 0.9, duck) + at(1200, 1420, 0.8, fox()) + at(2300, 1380, 1.5, tree()) + at(2850, 1440, 0.85, bear())),
    spread('“Where are we going?”\nasked Bear.', '“We went,” said Juniper.\n“Wasn’t it good?”', 'night', at(800, 1450, 1.2, bear()) + at(2300, 1450, 1.15, rabbit({ arm: 'up' })) + at(2850, 1470, 1, duck)),
  ], at(800, 1200, 0.95, rabbit({ arm: 'up' }))],
]);

const brass = told({ series: 'The Brass Kite', ages: '4-7' }, [
  ['The Brass Kite', '#b5835a', cover('The Brass Kite', 'day', at(1060, 700, 1.1, k.turned(18, kite)) + at(480, 1460, 1.1, fox({ arm: 'up' }))), [
    spread('In the attic Fox found a kite\nmade of brass.', '“Brass can’t fly,”\nsaid everyone.', 'room', at(480, 1480, 1.15, fox()) + at(1080, 960, 1, kite) + at(2080, 1480, 1.05, bear()) + at(2680, 1480, 1.05, cat())),
    spread('Fox took it up the hill\nand waited for a wind.', 'He waited all morning.\nHe did not mind.', 'day', at(520, 1420, 1.1, fox()) + at(1050, 1120, 0.8, k.turned(40, kite)) + at(2300, 1440, 1.1, fox({ sleepy: true })) + at(2850, 1350, 1, tree())),
    spread('Then the grass lay down,\nand the string went tight,', 'and up went the kite\nlike a small, loud sun.', 'peach', at(620, 1440, 1.15, fox({ arm: 'up' })) + k.string(860, 1010, 2360, 960) + at(2450, 760, 1.15, k.turned(20, kite))),
  ], at(800, 800, 1, kite)],
  ['The Brass Kite Over the Sea', '#c9743f', cover('The Brass Kite\nOver the Sea', 'sea', at(1120, 680, 0.95, k.turned(20, kite)) + at(560, 1300, 0.9, boat)), [
    spread('The wind went out to sea,\nand the kite went with it.', 'So Fox went too,\nin a borrowed boat.', 'sea', at(900, 760, 1.1, k.turned(24, kite)) + at(2400, 1320, 1.15, boat) + at(2520, 1200, 0.6, fox())),
    spread('It shone on the fishes.\nIt shone on the foam.', 'A ship saw the light\nand steered by it home.', 'sea', at(800, 740, 1.2, k.turned(12, kite)) + many(boat, [[2300, 1250, 0.8], [2850, 1420, 1]])),
    spread('“You are useful,” said Fox,\nwinding the string.', 'The kite went clink,\nwhich is brass for thank you.', 'night', at(560, 1450, 1.15, fox()) + at(1100, 1010, 0.8, kite) + at(2300, 900, 1.15, k.turned(14, kite)) + at(2880, 660, 0.8, moon())),
  ], at(800, 1180, 0.9, boat)],
  ['The Brass Kite and the Storm', '#b5835a', cover('The Brass Kite\nand the Storm', 'storm', k.rain(1600, 24) + many(cloud('#8798a5'), [[300, 640, 1.2], [1330, 620, 1.1]]) + at(820, 900, 1.1, k.turned(24, kite))), [
    spread('The sky went the colour\nof an old tin pan.', '“Come down!” called Fox.\nThe kite could not hear.', 'storm', many(cloud('#8798a5'), [[400, 660, 1.5], [1150, 720, 1.7], [2900, 640, 1.5]]) + at(2150, 1440, 1.15, fox({ arm: 'up' })) + at(2650, 900, 0.7, k.turned(30, kite))),
    spread('So Fox held on.\nBear held on to Fox.', 'Cat held on to Bear,\nand the string held them all.', 'storm', k.rain(3200) + at(560, 1450, 1.05, fox({ arm: 'up' })) + at(1120, 1450, 1.05, bear({ arm: 'up' })) + at(2100, 1450, 1.05, cat({ arm: 'up' })) + at(2700, 820, 0.9, k.turned(26, kite))),
    spread('Then the rain ran out,\nand the light came back.', 'The kite had one dent.\nIt wore it proudly.', 'morning', at(800, 720, 1.2, sun) + at(350, 1380, 1, tree()) + at(2050, 1450, 1.1, fox()) + at(2650, 900, 1.15, kite)),
  ], at(800, 900, 1.8, cloud('#e9eef0'))],
  ['The Brass Kite Comes Down', '#c9743f', cover('The Brass Kite\nComes Down', 'forest', at(1080, 1300, 1.4, tree('#6f9d78', '#87b38e')) + at(1060, 760, 0.8, k.turned(50, kite)) + at(450, 1470, 1.05, fox())), [
    spread('One day the wind\nforgot to blow.', 'Down came the kite\nin the tallest tree.', 'forest', at(800, 1450, 1.15, fox({ arm: 'up' })) + at(2400, 1400, 1.45, tree('#6f9d78', '#87b38e')) + at(2430, 790, 0.6, k.turned(50, kite))),
    spread('Fox could not reach.\nBear could not reach.', 'Mouse went up\nwithout being asked.', 'forest', at(500, 1450, 1.05, fox({ arm: 'up' })) + at(1080, 1450, 1.05, bear({ arm: 'up' })) + at(2400, 1400, 1.45, tree('#6f9d78', '#87b38e')) + at(2400, 880, 1, mouse)),
    spread('She untied the tail,\none bow at a time.', 'They gave her the string.\nIt was her turn to fly it.', 'day', at(800, 800, 1.1, kite) + at(1150, 1470, 1.5, mouse) + at(2050, 1480, 1.7, mouse) + k.string(2110, 1300, 2640, 1000) + at(2720, 760, 1, k.turned(20, kite))),
  ], at(800, 1180, 1.2, tree('#6f9d78', '#87b38e'))],
  ['The Brass Kite in Winter', '#b5835a', cover('The Brass Kite\nin Winter', 'snow', k.snowfall(1600, 40) + at(1080, 760, 1, k.turned(16, kite)) + at(480, 1460, 1.1, fox())), [
    spread('In winter the kite\nhung up on the wall.', 'It watched the snow\nand hummed a bit.', 'room', at(800, 780, 1.15, kite) + at(2150, 1480, 1.1, fox()) + `<rect x="2480" y="640" width="440" height="440" rx="16" fill="#d3e2ea" stroke="#9a6b46" stroke-width="28"/>` + at(2700, 1060, 0.6, snowyPine)),
    spread('“Is it lonely up there\nwith no wind?” asked Fox.', 'Clink, said the kite.\nClink, clink.', 'room', at(800, 1480, 1.2, fox()) + at(2400, 820, 1.25, kite)),
    spread('So they took it outside\nand hung it on a pine,', 'and every lost bird\ncame in by its shine.', 'snow', k.snowfall(3200, 50) + at(800, 1380, 1.5, snowyPine) + at(800, 620, 0.5, kite) + at(1280, 1460, 1, fox({ arm: 'up' })) + at(2100, 1400, 1.2, snowyPine) + at(2600, 1440, 0.9, k.owl(true)) + at(2960, 1480, 0.7, duck)),
  ], at(800, 1180, 1.2, snowyPine)],
]);

const captain = told({ series: 'Captain Puddle', ages: '2-5' }, [
  ['Captain Puddle', '#3d6f7a', cover('Captain\nPuddle', 'grey', k.rain(1600, 26) + at(800, 1500, 1.9, puddle) + at(800, 1470, 1.15, frog({ arm: 'up' }))), [
    spread('When it rains, most people\ngo in.', 'Captain Puddle\ngoes out.', 'grey', k.rain(3200) + at(800, 1400, 1.5, house()) + at(2400, 1450, 1.25, frog({ arm: 'up' }))),
    spread('He has a yellow hat.\nHe has no ship.', 'He has a puddle,\nand he is in charge of it.', 'grey', at(800, 1450, 1.3, frog()) + at(2400, 1500, 2, puddle) + at(2400, 1470, 1.15, frog())),
    spread('“All aboard!” he calls.\nOne duck gets on.', 'That is a full crew,\nif the duck is a good one.', 'day', at(560, 1450, 1.15, frog({ arm: 'up' })) + at(1150, 1460, 1.1, duck) + at(2400, 1510, 2, puddle) + at(2150, 1480, 1.05, frog()) + at(2750, 1480, 1, duck)),
  ], at(800, 1200, 1, frog())],
  ['Captain Puddle Sets Sail', '#4b8f9a', cover('Captain Puddle\nSets Sail', 'sea', at(860, 1300, 1.15, boat) + at(660, 1170, 0.62, frog())), [
    spread('The puddle grew\ninto a pond.', 'The pond grew\ninto the sea.', 'sea', at(800, 1500, 1.15, frog()) + at(2400, 1300, 1.15, boat) + at(2200, 1170, 0.62, frog())),
    spread('“Which way is home?”\nasked Duck.', 'The Captain licked a finger\nand held it up.', 'sea', at(800, 1400, 1.6, duck) + at(2400, 1480, 1.25, frog({ arm: 'up' }))),
    spread('“Home,” he said,\n“is where the soup is.”', 'And they sailed\nstraight to the soup.', 'peach', at(800, 1450, 1.25, frog()) + at(2150, 1380, 1.4, house()) + at(2680, 1460, 0.95, frog({ arm: 'up' })) + at(3000, 1480, 0.7, duck)),
  ], at(800, 1180, 0.9, boat)],
  ['Captain Puddle and the Duck', '#3d6f7a', cover('Captain Puddle\nand the Duck', 'day', at(500, 1450, 1.1, frog()) + at(1120, 1460, 1.4, duck)), [
    spread('The Duck had an idea.\nShe wanted to be Captain.', 'Captain Puddle held on\nto his hat.', 'day', at(800, 1450, 1.8, duck) + at(2400, 1450, 1.25, frog({ arm: 'up' }))),
    spread('“We could take turns,”\nsaid the Duck.', 'He thought about that\nfor a whole biscuit.', 'day', at(600, 1450, 1.4, duck) + at(1180, 1440, 0.95, frog()) + at(2400, 1450, 1.25, frog({ sleepy: true })) + `<circle cx="2860" cy="1440" r="70" fill="#c99468"/><circle cx="2840" cy="1420" r="9" fill="#6b4a2f"/><circle cx="2880" cy="1446" r="9" fill="#6b4a2f"/><circle cx="2846" cy="1466" r="9" fill="#6b4a2f"/>`),
    spread('On Monday he was Captain.\nOn Tuesday, the Duck.', 'On Wednesday it rained,\nand nobody minded who.', 'grey', k.rain(3200) + at(480, 1440, 1.05, frog()) + at(1080, 1450, 1.2, duck) + at(2400, 1510, 2, puddle) + at(2150, 1470, 1.05, frog({ arm: 'up' })) + at(2750, 1470, 1.1, duck)),
  ], at(800, 1080, 1.4, duck)],
]);

const counting = told({ kind: 'Counting', ages: '0-3' }, [
  ['One Red Wagon', '#c98a3a', cover('One Red\nWagon', 'day', at(740, 1420, 1.5, wagon)), [
    spread('One red wagon,\nready to roll.', 'Two yellow ducks\nwant a ride up the hill.', 'day', at(740, 1430, 1.5, wagon) + many(duck, [[2150, 1440, 1.3], [2720, 1440, 1.3]])),
    spread('Three round pumpkins,\none, two, three.', 'Four red mushrooms\nunder a tree.', 'peach', many(pumpkin, [[380, 1440, 1.4], [800, 1480, 1.4], [1220, 1440, 1.4]]) + at(2400, 1330, 1.2, tree()) + many(mushroom(), [[1880, 1480, 1.1], [2220, 1520, 1.1], [2580, 1520, 1.1], [2920, 1480, 1.1]])),
    spread('Five pink flowers,\nnodding hello.', 'Is everyone ready?\nThen off we go!', 'day', many(flower('#d98cae'), [[260, 1500, 3], [530, 1450, 3], [800, 1500, 3], [1070, 1450, 3], [1340, 1500, 3]]) + many(duck, [[2220, 1150, 0.9], [2470, 1150, 0.9]]) + at(2350, 1440, 1.4, wagon)),
  ], at(760, 1020, 1.1, wagon)],
  ['Five Fat Pumpkins', '#b8503a', cover('Five Fat\nPumpkins', 'peach', rows(pumpkin, 3, 3, 400, 1500, 400, 0, 1.3) + many(pumpkin, [[600, 1250, 1.3], [1000, 1250, 1.3]])), [
    spread('Five fat pumpkins\nsat in a row.', 'One went for soup.\nFour left to go.', 'peach', rows(pumpkin, 5, 5, 240, 1440, 280, 0) + rows(pumpkin, 4, 4, 1960, 1440, 290, 0)),
    spread('One rolled away.\nThree on the wall.', 'One made a lantern.\nTwo, big and small.', 'peach', rows(pumpkin, 3, 3, 400, 1450, 400, 0, 1.3) + at(2160, 1450, 1.8, pumpkin) + at(2720, 1450, 1.1, pumpkin)),
    spread('One fed the goat,\nand then there was one.', 'We planted its seeds.\nNow the next five have begun!', 'day', at(800, 1440, 2.2, pumpkin) + rows(pumpkin, 5, 5, 1900, 1450, 250, 0, 0.55)),
  ], at(800, 1060, 1.8, pumpkin)],
  ['Count the Clouds', '#c98a3a', cover('Count the\nClouds', 'day', many(cloud(), [[420, 720, 1.4], [1150, 640, 1.3], [840, 940, 1.6]])), [
    spread('One little cloud\nwent out to play.', 'Two more clouds\ndrifted that way.', 'day', at(800, 800, 2, cloud()) + many(cloud(), [[2080, 740, 1.6], [2750, 880, 1.6]])),
    spread('Three fluffy clouds,\nshaped like sheep.', 'Four quiet clouds,\nfast asleep.', 'day', many(cloud(), [[400, 700, 1.3], [1150, 760, 1.3], [780, 1030, 1.3]]) + rows(cloud('#f1ece4'), 4, 2, 2080, 720, 680, 300, 1.3)),
    spread('Five grey clouds,\nand down comes the rain.', 'No clouds at all now.\nLet’s count them again!', 'grey', k.rain(1500, 24) + many(cloud('#8798a5'), [[260, 620, 1], [760, 600, 1.1], [1260, 620, 1], [510, 820, 1], [1010, 820, 1]]) + at(2400, 740, 1.5, sun)),
  ], at(800, 900, 1.9, cloud())],
  ['Twelve Busy Bees', '#b8503a', cover('Twelve\nBusy Bees', 'morning', rows(bee, 12, 4, 280, 700, 345, 260, 1.1)), [
    spread('Two busy bees\nset off at dawn.', 'Four busy bees\nfly over the lawn.', 'morning', rows(bee, 2, 2, 500, 850, 600, 0, 1.7) + rows(bee, 4, 2, 2100, 760, 600, 320, 1.5) + flowers(3200)),
    spread('Six busy bees\nin the apple tree.', 'Eight busy bees.\nDid one wave at me?', 'day', at(800, 1440, 1.25, k.appleTree) + rows(bee, 6, 2, 330, 640, 940, 250, 1.2) + rows(bee, 8, 4, 1900, 740, 340, 320, 1.2)),
    spread('Ten busy bees\nwith the honey to bring.', 'Twelve busy bees,\nand not one sting!', 'peach', rows(bee, 10, 5, 230, 740, 285, 320, 1.05) + rows(bee, 12, 4, 1890, 660, 340, 260, 1.05) + flowers(3200)),
  ], at(800, 900, 3, bee)],
]);

const facts = told({ kind: 'Non-fiction', ages: '4-7' }, [
  ['How Snails Sleep', '#5f7a6e', cover('How Snails\nSleep', 'forest', at(260, 1500, 1.5, mushroom()) + at(860, 1470, 2, k.snail())), [
    spread('A snail carries its house\non its back.', 'When it wants to rest,\nit goes indoors.', 'forest', at(760, 1470, 2, k.snail()) + at(2400, 1470, 2, k.snail(true))),
    spread('Snails like the wet.\nRain makes it easy to slide.', 'In dry weather a snail\nsticks itself down and waits.', 'forest', k.rain(1500, 24) + at(760, 1470, 1.8, k.snail()) + at(2400, 1430, 1.5, tree('#6f9d78', '#87b38e')) + at(2412, 1280, 0.55, k.snail(true))),
    spread('It seals its door with slime,\nwhich dries like paper.', 'It can sleep for weeks.\nThen it rains, and out it comes.', 'forest', at(800, 1450, 2.4, k.snail(true)) + at(2350, 1470, 1.9, k.snail()) + at(2980, 1500, 1.1, mushroom('#e2a83b'))),
  ], at(800, 1060, 1.7, k.snail(true))],
  ['Diggers at Work', '#7a9a8c', cover('Diggers\nat Work', 'peach', at(640, 1450, 1.3, k.digger)), [
    spread('A digger has tracks,\nso it won’t sink in mud.', 'It has a long arm\nwith a bucket on the end.', 'peach', at(640, 1450, 1.3, k.digger) + at(2240, 1450, 1.3, k.digger)),
    spread('The driver sits in the cab\nand moves two levers.', 'The arm reaches out,\nbends, and scoops.', 'peach', at(700, 1450, 1.5, k.digger) + at(2150, 1450, 1.2, k.digger) + '<path d="M2500 1600 C2620 1290 3000 1290 3120 1600 Z" fill="#8a6243"/>'),
    spread('Diggers make holes\nfor houses to stand in.', 'When the hole is ready,\nthe builders begin.', 'day', at(560, 1430, 1.15, k.digger) + '<path d="M1040 1600 C1080 1480 1440 1480 1480 1600 Z" fill="#6b4a2f"/>' + at(2400, 1420, 1.6, house())),
  ], at(720, 1080, 0.85, k.digger)],
  ['Inside a Seed', '#5f7a6e', cover('Inside\na Seed', 'earth', at(800, 1150, 1, k.seed(3))), [
    spread('Inside a seed there is\na tiny plant, folded small.', 'It waits in the dark\nfor water and warmth.', 'earth', at(800, 1230, 2.2, k.seed(0)) + at(2400, 1180, 1.4, k.seed(0)) + at(2850, 640, 0.9, sun) + at(2050, 640, 1, cloud())),
    spread('First comes a root,\nreaching down for a drink.', 'Then comes a shoot,\npushing up for the light.', 'earth', at(800, 1120, 1.3, k.seed(1)) + at(2400, 1130, 1.3, k.seed(2))),
    spread('Then two leaves open\nand catch the sun.', 'One day it will make\nseeds of its own.', 'earth', at(800, 1130, 1.1, k.seed(3)) + at(300, 640, 0.8, sun) + many(flower('#e2a83b'), [[2000, 890, 3], [2400, 890, 3.6], [2800, 890, 3]])),
  ], at(800, 940, 1.4, k.seed(1))],
  ['Where Rivers Go', '#7a9a8c', cover('Where\nRivers Go', 'day', at(-790, 0, 1, k.river) + at(280, 1250, 0.9, pine()) + at(1330, 1300, 0.9, tree())), [
    spread('High in the hills,\nrain runs together.', 'It makes a stream,\nthin and quick.', 'day', k.rain(1400, 20) + at(700, 620, 1.3, cloud('#b9c6cc')) + at(1550, 720, 0.55, k.river) + many(pine(), [[2000, 1230, 0.8], [2960, 1260, 1]])),
    spread('Streams meet streams\nand make a river.', 'The river bends\nround fields and towns.', 'morning', at(-700, 0, 1, k.river) + at(250, 1300, 0.9, tree()) + at(900, 0, 1, k.river) + many(house(), [[2000, 1330, 0.7], [2960, 1360, 0.8]])),
    spread('Slower and wider,\nit comes to the sea.', 'The sun lifts some up,\nand it rains on the hills again.', 'sea', at(800, 1320, 1, boat) + at(2750, 640, 1, sun) + many(cloud(), [[2080, 660, 1.2], [2360, 800, 0.9]])),
  ], at(800, 960, 1.7, cloud())],
]);

/** The shelf, in order: the first book stands face-out on the top shelf until a visitor has read one. */
export const BOOKS: DemoBook[] = [...bedtime, ...moss, ...juniper, ...brass, ...captain, ...counting, ...facts];
