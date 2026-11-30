/* The world's content, from Maomi's walkable Solar System (app/src/games/space/content.yaml at
   bhirbec/maomi 00482fb): the Sun, the planets, the Moon, two spacecraft and the world's settings.
   Not to scale: distances follow the square root of the real ones. Every texture and model sits in
   ./assets; credits.ts says whose they are. */

export type Body = {
  name: string;
  kind: string;
  texture: string;
  radius: number;
  /** From the Sun, or from `orbits` when set. */
  distance: number;
  /** Axial spin, rad/s; negative spins backwards. */
  spin: number;
  color: string;
  star?: boolean;
  ring?: { texture: string; inner: number; outer: number; tilt: number };
  orbits?: string;
  blurb: string;
  facts: string[];
};

const planets = import.meta.glob<string>('./assets/planets/*.webp', { eager: true, query: '?url', import: 'default' });
const tex = (name: string) => planets[`./assets/planets/${name}.webp`];

// A moon must come after the body it orbits.
export const BODIES: Body[] = [
  {
    name: 'Sun', kind: 'Star', texture: tex('sun'), radius: 12, distance: 0, spin: 0.03, color: '#ffd24a', star: true,
    blurb: 'The star at the heart of our Solar System — a giant ball of hot plasma that lights and warms every planet.',
    facts: [
      'Holds 99.86% of all the mass in the Solar System.',
      'Its energy comes from nuclear fusion — hydrogen fusing into helium in the core.',
      'Surface ~5,500°C; the core reaches ~15 million °C.',
      'Light takes about 8 minutes to travel from the Sun to Earth.',
    ],
  },
  {
    name: 'Mercury', kind: 'Terrestrial planet', texture: tex('mercury'), radius: 0.55, distance: 17, spin: 0.05, color: '#b0a08c',
    blurb: 'The smallest planet and the closest to the Sun — a cratered, airless world of extremes.',
    facts: [
      'Closest planet to the Sun (~58 million km).',
      'A year lasts just 88 Earth days.',
      'No real atmosphere, so it swings from ~430°C in daylight to ~-180°C at night.',
      'Diameter ~4,880 km — barely larger than our Moon.',
    ],
  },
  {
    name: 'Venus', kind: 'Terrestrial planet', texture: tex('venus'), radius: 1.3, distance: 23, spin: -0.02, color: '#d8b06a',
    blurb: "Earth's near-twin in size, but wrapped in a crushing, toxic atmosphere — the hottest planet of all.",
    facts: [
      'Hottest planet: ~465°C, hotter than Mercury, due to a runaway CO₂ greenhouse.',
      'Spins backwards, and so slowly that a Venus day is longer than its year.',
      'Its thick clouds are made of sulfuric acid.',
      'Diameter ~12,100 km — about 95% of Earth.',
    ],
  },
  {
    name: 'Earth', kind: 'Terrestrial planet', texture: tex('earth'), radius: 1.4, distance: 27, spin: 0.08, color: '#3f7bd8',
    blurb: 'Our home — the only place we know of with liquid water on its surface and life.',
    facts: [
      'The only planet known to support life.',
      '71% of its surface is covered by water.',
      'Has one large Moon, which drives the ocean tides.',
      'Diameter ~12,742 km; a year is 365.25 days.',
    ],
  },
  {
    name: 'Moon', kind: 'Moon', texture: tex('moon'), radius: 0.4, distance: 7, spin: 0.04, color: '#cfcfd6', orbits: 'Earth',
    blurb: "Earth's only natural satellite, and the only other world humans have ever walked on.",
    facts: [
      'The same side always faces Earth — its spin and orbit are locked together.',
      'Twelve people have walked on the Moon, all between 1969 and 1972.',
      'Its gravity pulls our oceans into the daily tides.',
      'It’s drifting away from Earth by about 3.8 cm every year.',
    ],
  },
  {
    name: 'Mars', kind: 'Terrestrial planet', texture: tex('mars'), radius: 0.75, distance: 33, spin: 0.078, color: '#c1552f',
    blurb: 'The Red Planet — a cold desert world that may once have had rivers and lakes.',
    facts: [
      'Its red colour comes from iron oxide (rust) in the soil.',
      'Home to Olympus Mons, the tallest volcano in the Solar System (~22 km).',
      'Has two tiny moons, Phobos and Deimos.',
      'A day is 24h 37m — very close to Earth’s.',
    ],
  },
  {
    name: 'Jupiter', kind: 'Gas giant', texture: tex('jupiter'), radius: 7, distance: 62, spin: 0.12, color: '#d8b48c',
    blurb: 'The giant of the Solar System — a swirling ball of gas so big all the other planets would fit inside it.',
    facts: [
      'The largest planet — over 1,300 Earths would fit inside.',
      'The Great Red Spot is a storm bigger than Earth, raging for centuries.',
      'Has 95+ known moons, including Ganymede, the largest moon in the Solar System.',
      'Spins fastest of all: a day is under 10 hours.',
    ],
  },
  {
    name: 'Saturn', kind: 'Gas giant', texture: tex('saturn'), radius: 6, distance: 84, spin: 0.11, color: '#e3d29a',
    ring: { texture: tex('saturn-ring'), inner: 7.6, outer: 13.2, tilt: 0.45 },
    blurb: 'The jewel of the Solar System, famous for its magnificent, wide rings of ice and rock.',
    facts: [
      'Its rings are made of countless chunks of ice and rock, from grains to house-sized.',
      'So light for its size it would float in water — its density is less than water’s.',
      'Has 140+ known moons, including Titan, which has a thick atmosphere.',
      'Diameter ~120,500 km — the second-largest planet.',
    ],
  },
  {
    name: 'Uranus', kind: 'Ice giant', texture: tex('uranus'), radius: 3.5, distance: 118, spin: 0.09, color: '#9fe0e0',
    blurb: 'A pale blue-green ice giant that rolls around the Sun tipped almost completely on its side.',
    facts: [
      'Rotates on its side — likely knocked over by a giant collision long ago.',
      'Its blue-green colour comes from methane gas in its atmosphere.',
      'Coldest planetary atmosphere in the Solar System (~-224°C).',
      'A year on Uranus lasts about 84 Earth years.',
    ],
  },
  {
    name: 'Neptune', kind: 'Ice giant', texture: tex('neptune'), radius: 3.4, distance: 148, spin: 0.09, color: '#3b5be0',
    blurb: 'The farthest planet — a deep-blue, storm-swept ice giant on the cold edge of the Solar System.',
    facts: [
      'The most distant planet (~4.5 billion km from the Sun).',
      'Has the fastest winds in the Solar System — over 2,000 km/h.',
      'Was the first planet found by math, from its pull on Uranus, before being seen.',
      'A year lasts about 165 Earth years.',
    ],
  },
];

export type Spacecraft = {
  /** Which model in ./assets/models. */
  model: 'satellite' | 'voyager';
  name: string;
  kind: string;
  /** Widest span, world units. */
  wide: number;
  interactRange: number;
  /** Circles this body, or stands at `at`. */
  orbits?: string;
  orbit?: { radius: number; speed: number; y: number };
  at?: [number, number, number];
  blurb: string;
  facts: string[];
};

export const SPACECRAFT: Spacecraft[] = [
  {
    model: 'satellite', name: 'Satellite', kind: 'Spacecraft', wide: 0.35, interactRange: 60,
    orbits: 'Earth', orbit: { radius: 2.6, speed: 0.5, y: 0.4 },
    blurb: 'A machine we launch into orbit to do a job — relay phone calls and TV, forecast the weather, or watch the planet below. Watch it circle the Earth.',
    facts: [
      'Thousands of working satellites are circling Earth right now.',
      'GPS satellites let your phone know exactly where you are.',
      'They fall around the Earth forever — moving sideways fast enough to keep missing it.',
      'The higher the orbit, the slower it circles.',
    ],
  },
  {
    model: 'voyager', name: 'Voyager 1', kind: 'Space probe', wide: 6, interactRange: 200, at: [-20, 8, -120],
    blurb: 'The most distant human-made object of all — a probe launched in 1977 that has now travelled beyond the planets into interstellar space.',
    facts: [
      'It is over 24 billion km from Earth and still going.',
      'Its radio signal, at the speed of light, now takes almost a day to reach us.',
      'It carries a Golden Record — sounds and pictures of Earth for any who might find it.',
      'Its power was a warm lump of plutonium; after ~47 years it is finally fading.',
    ],
  },
];

export const WORLD = {
  spawn: [0, 5, 28] as [number, number, number],
  walkSpeed: 11,
  far: 6000,
  sunLight: { color: 0xfff2d0, intensity: 1.6 },
};
