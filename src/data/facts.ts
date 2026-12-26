/**
 * Curated descriptions. Numbers that can be derived (mass, density, gravity, escape velocity, orbit,
 * tilt, rotation) are computed elsewhere from JPL data and are deliberately not repeated here.
 * Temperatures and compositions follow NASA's planetary fact sheets and mission results.
 */
export type Basis = 'measured' | 'estimated' | 'modelled'

export interface Facts {
  /** What it is, in a few words. */
  type: string
  intro: string
  /** Kelvin. A single number is a mean. */
  temperature?: { mean?: number; min?: number; max?: number; at?: string; basis?: Basis }
  /** Share by volume, percent, largest first. */
  atmosphere?: { gases: [name: string, percent: number][]; pressurePa?: number; note?: string; basis?: Basis }
  surface?: string
  facts: string[]
  formation?: string
  habitability?: string
  /** How our picture of it changed, oldest first. */
  history?: [when: string, what: string][]
  /** What this app's image or model of it leaves out. */
  caveat?: string
}

export const FACTS: Record<string, Facts> = {
  sun: {
    type: 'G-type main-sequence star',
    intro: 'The Sun holds 99.8 percent of all the mass in the Solar System. Hydrogen fusing to helium in its core supplies nearly all the light and heat its planets receive.',
    temperature: { mean: 5772, at: 'visible surface' },
    atmosphere: { gases: [['Hydrogen', 92.1], ['Helium', 7.8], ['Everything else', 0.1]], note: 'by number of atoms, visible surface' },
    surface: 'Plasma with no solid surface. The visible layer, the photosphere, is a few hundred kilometres deep.',
    facts: [
      'Its core reaches about 15 million °C in standard solar models.',
      'Light needs about 8 minutes 19 seconds to reach Earth, but energy made in the core takes tens of thousands of years or more to work its way out.',
      'The equator turns once in about 25 days and the poles in about 34, because the Sun is not solid.',
      'Sunspots are darker only by contrast. They sit near 3,500 °C and mark strong magnetic fields.',
      'The corona is more than a million degrees, far hotter than the surface below it. Why is still being worked out.',
    ],
    formation: 'It formed about 4.6 billion years ago when part of a cold cloud of gas and dust collapsed. What did not fall into the star settled into a disc, and the planets grew from it.',
    history: [['1610', 'Galileo Galilei, Thomas Harriot and others record sunspots through telescopes.'], ['1868', 'Helium is found in the Sun’s spectrum before it is known on Earth.'], ['1939', 'Hans Bethe explains how fusion powers stars.'], ['2021', 'Parker Solar Probe becomes the first spacecraft to enter the corona.']],
    caveat: 'Granules, spots, flares and prominences here are computed to look and behave like the real ones. They do not show today’s Sun.',
  },
  mercury: {
    type: 'Rocky planet',
    intro: 'The smallest planet and the closest to the Sun, Mercury is a cratered world wrapped around an iron core that fills about 85 percent of its radius.',
    temperature: { min: 100, mean: 440, max: 700 },
    atmosphere: { gases: [['Oxygen', 42], ['Sodium', 29], ['Hydrogen', 22], ['Helium', 6], ['Potassium and others', 1]], pressurePa: 5e-10, note: 'an exosphere so thin its atoms rarely meet', basis: 'estimated' },
    surface: 'Silicate rock with little iron and unusually high sulphur, darkened by carbon.',
    facts: [
      'It turns three times for every two trips around the Sun, so one sunrise to the next takes 176 Earth days, two Mercury years.',
      'The day side can melt lead while the night side falls to −173 °C, the widest swing of any planet.',
      'Craters near the poles never see sunlight and hold water ice.',
      'Its orbit slowly turns by 43 arcseconds a century more than Newton’s laws allow. General relativity explains the difference.',
    ],
    formation: 'The oversized core may be what was left after a giant collision stripped away much of the original mantle. MESSENGER’s chemistry makes the simplest version of that story hard to defend.',
    history: [['1639', 'Giovanni Zupi sees that Mercury has phases.'], ['1965', 'Radar shows it turns in 59 days and is not locked to the Sun.'], ['1974', 'Mariner 10 makes the first of three flybys.'], ['2011', 'MESSENGER becomes the first spacecraft to orbit it.']],
  },
  venus: {
    type: 'Rocky planet',
    intro: 'Almost Earth’s twin in size, Venus hides under clouds of sulphuric acid. A runaway greenhouse effect makes it the hottest planet.',
    temperature: { mean: 737 },
    atmosphere: { gases: [['Carbon dioxide', 96.5], ['Nitrogen', 3.5]], pressurePa: 9.2e6 },
    surface: 'Basaltic plains, highlands and more than a thousand volcanoes.',
    facts: [
      'It turns backwards, and so slowly that a rotation (243 Earth days) outlasts its year (225).',
      'Pressure at the surface equals that about 900 metres deep in Earth’s ocean.',
      'Its cloud tops circle the planet in about four days, some sixty times faster than the ground turns.',
      'Radar images from Magellan show a volcanic vent changing shape between 1991 orbits, evidence of recent eruptions.',
    ],
    formation: 'Venus and Earth probably started alike. Closer to the Sun, Venus lost its water, and with no oceans to lock carbon away in rock, carbon dioxide built up in the air.',
    habitability: 'The surface is far too hot for any known life. Conditions about 50 km up are mild in temperature and pressure, but extremely dry and acidic.',
    history: [['1610', 'Galileo sees its phases, strong evidence that planets circle the Sun.'], ['1761', 'Observers worldwide time its transit to measure the Solar System.'], ['1970', 'Venera 7 makes the first landing on another planet to send back data.'], ['1990', 'Magellan begins mapping 98 percent of the surface by radar.']],
    caveat: 'Turn off clouds and atmosphere in Settings to see the radar map of the ground. Its colour is assigned, based on Venera’s photographs.',
  },
  earth: {
    type: 'Rocky planet',
    intro: 'The only place known to have life, and the only planet with stable oceans on its surface. Water covers 71 percent of it.',
    temperature: { min: 184, mean: 288, max: 330 },
    atmosphere: { gases: [['Nitrogen', 78.08], ['Oxygen', 20.95], ['Argon', 0.93], ['Carbon dioxide', 0.04]], pressurePa: 101325, note: 'dry air' },
    surface: 'Ocean basins of basalt and continents of granite-like rock, renewed by plate tectonics.',
    facts: [
      'It is the densest planet in the Solar System.',
      'Its spin is slowing as the Moon raises tides, which lengthens the day by about 2 milliseconds a century.',
      'A field made in the liquid outer core deflects most of the solar wind.',
      'The tilt of its axis, not its distance from the Sun, causes the seasons. It is closest to the Sun in early January.',
    ],
    formation: 'Earth grew from colliding bodies over tens of millions of years. The last great impact, with a body about the size of Mars, most likely made the Moon.',
    habitability: 'Life appeared at least 3.5 billion years ago. Liquid water, a protective magnetic field, a steady climate and recycling of carbon through the crust have kept it habitable since.',
    history: [['about 240 BC', 'Eratosthenes estimates its circumference from shadows.'], ['1543', 'Copernicus publishes a system with Earth circling the Sun.'], ['1968', 'Apollo 8 photographs Earth rising over the Moon.']],
    caveat: 'Clouds come from one satellite composite and do not show today’s weather.',
  },
  moon: {
    type: 'Rocky moon',
    intro: 'Earth’s only natural satellite, and the only other world people have walked on.',
    temperature: { min: 95, mean: 250, max: 390, at: 'equator' },
    surface: 'Bright anorthosite highlands and dark plains of ancient basalt, all covered in dust and broken rock.',
    facts: [
      'It keeps one face toward Earth, but slow rocking lets us see 59 percent of the surface over time.',
      'Laser beams bounced off reflectors left by Apollo show it moving away by 3.8 cm a year.',
      'Permanently shadowed craters near the poles hold water ice.',
      'The far side has a thicker crust and almost none of the dark plains seen on the near side.',
    ],
    formation: 'The leading idea is that a Mars-sized body struck the young Earth about 4.5 billion years ago and the debris gathered into the Moon.',
    history: [['1609', 'Harriot and Galileo draw it through telescopes.'], ['1959', 'Luna 3 returns the first pictures of the far side.'], ['1969', 'Apollo 11 lands on 20 July. Six landings return 382 kg of samples by 1972.'], ['2019', 'Chang’e 4 makes the first landing on the far side.']],
  },
  mars: {
    type: 'Rocky planet',
    intro: 'A cold desert with the largest volcano and one of the longest canyon systems known, Mars once had rivers, lakes and perhaps an ocean.',
    temperature: { min: 130, mean: 208, max: 293 },
    atmosphere: { gases: [['Carbon dioxide', 95], ['Nitrogen', 2.8], ['Argon', 2], ['Oxygen and others', 0.2]], pressurePa: 610 },
    surface: 'Basalt covered in dust that iron oxide turns red, with polar caps of water ice and frozen carbon dioxide.',
    facts: [
      'Olympus Mons rises about 22 km above the surrounding plain, two and a half times the height of Everest above the sea.',
      'Valles Marineris runs more than 4,000 km and reaches 7 km deep.',
      'Every few years dust storms grow to cover the whole planet.',
      'Sunsets on Mars are blue, because fine dust scatters blue light forward.',
    ],
    formation: 'Mars formed quickly and stayed small, perhaps because Jupiter’s wandering thinned out the material around it. Its magnetic field faded about four billion years ago, and most of its air has since been lost to space.',
    habitability: 'Curiosity found that Gale crater once held a lake with the chemistry life needs. No sign of life, past or present, has been confirmed.',
    history: [['1609', 'Kepler uses Tycho Brahe’s records of Mars to show that orbits are ellipses.'], ['1877', 'Asaph Hall discovers Phobos and Deimos.'], ['1965', 'Mariner 4 returns the first close pictures.'], ['1976', 'Viking 1 lands and works for six years.'], ['2021', 'Ingenuity makes the first powered flight on another planet.']],
  },
  phobos: {
    type: 'Irregular moon', intro: 'Phobos circles Mars three times a day, closer to its planet than any other known moon.',
    temperature: { min: 161, max: 269 }, surface: 'Very dark rock under a thick blanket of dust.',
    facts: ['It falls about 2 metres closer to Mars each century and will break apart or crash in roughly 50 million years.', 'From the Martian surface it rises in the west and sets in the east.', 'Stickney crater is 9 km wide, nearly half the moon’s average diameter.'],
    formation: 'It may be a captured asteroid or debris from a giant impact on Mars. The question is open.',
  },
  deimos: {
    type: 'Irregular moon', intro: 'The smaller and more distant of the two Martian moons, smoothed by a deep layer of dust.',
    temperature: { mean: 233, basis: 'estimated' }, surface: 'Dark, carbon-poor rock buried in loose dust.',
    facts: ['Seen from Mars it looks like a very bright star that takes about 2.7 days to cross the sky.', 'Escape velocity is about 20 km/h. A person could nearly jump off.'],
  },
  jupiter: {
    type: 'Gas giant',
    intro: 'The largest planet has more than twice the mass of all the others together. Its stripes are clouds of ammonia driven by winds that alternate east and west.',
    temperature: { mean: 165, at: 'where pressure is 1 bar' },
    atmosphere: { gases: [['Hydrogen', 89.8], ['Helium', 10.2]], note: 'with traces of methane, ammonia and water' },
    surface: 'No solid surface. Hydrogen thickens with depth until it conducts like a metal.',
    facts: [
      'The Great Red Spot is a storm wider than Earth. It has shrunk for more than a century.',
      'It turns once in under ten hours, faster than any other planet, which flattens it noticeably.',
      'Juno found the core to be dilute, with heavy elements mixed far out into the planet.',
      'Its magnetic field is about 20,000 times stronger than Earth’s in total, and its radiation belts can disable spacecraft.',
    ],
    formation: 'Jupiter probably formed first, building a core of rock and ice within a few million years and then sweeping up gas before it dispersed.',
    history: [['1610', 'Galileo finds four moons, the first seen to circle another planet.'], ['1676', 'Ole Rømer uses eclipses of Io to show that light has a finite speed.'], ['1973', 'Pioneer 10 makes the first flyby.'], ['1994', 'Fragments of comet Shoemaker–Levy 9 strike the planet.'], ['1995', 'Galileo enters orbit and drops a probe into the clouds.'], ['2016', 'Juno enters a polar orbit.']],
    caveat: 'Cloud motion is illustrative. The map is a real mosaic, but the Great Red Spot drifts in longitude and may not be exactly where it is shown.',
  },
  io: {
    type: 'Volcanic moon', intro: 'The most volcanically active world known. Tides from Jupiter and its neighbouring moons keep its inside molten.',
    temperature: { min: 90, mean: 110, max: 130 }, atmosphere: { gases: [['Sulphur dioxide', 90], ['Sulphur monoxide and others', 10]], note: 'very thin and patchy', basis: 'estimated' },
    surface: 'Silicate rock coated in sulphur and sulphur dioxide frost. Lava can exceed 1,300 °C.',
    facts: ['It has more than 400 active volcanoes, and some plumes rise 400 km.', 'No impact craters have been found, because lava buries them quickly.', 'For every orbit of Ganymede, Europa makes two and Io makes four.'],
  },
  europa: {
    type: 'Icy moon', intro: 'Beneath a shell of ice, Europa very likely hides a salty ocean with more water than all of Earth’s.',
    temperature: { mean: 102, max: 125, min: 50 }, atmosphere: { gases: [['Oxygen', 100]], note: 'a trace, about a trillionth of Earth’s pressure' },
    surface: 'Water ice crossed by reddish cracks, with salts from below.',
    facts: ['It is one of the smoothest solid bodies known, with few craters and little relief.', 'The ice may be 15 to 25 km thick and the ocean 60 to 150 km deep.', 'Galileo’s magnetometer gave the strongest evidence for the ocean.'],
    habitability: 'An ocean touching a rocky floor, with energy from tides and chemistry from the irradiated surface, makes it one of the best places to look for life. None has been found.',
  },
  ganymede: {
    type: 'Icy moon', intro: 'The largest moon in the Solar System, bigger than Mercury, and the only one known to make its own magnetic field.',
    temperature: { min: 70, mean: 110, max: 152 }, atmosphere: { gases: [['Oxygen', 100]], note: 'a trace' }, surface: 'Water ice and rock, with old dark regions cut by younger bright grooves.',
    facts: ['Hubble watched its aurorae rock less than expected, a sign of a salty ocean under the ice.', 'It is larger than Mercury but has less than half the mass.', 'Juno passed within 1,038 km in June 2021.'],
    habitability: 'Its ocean is probably sandwiched between layers of ice, away from rock, which makes it less promising than Europa’s.',
  },
  callisto: {
    type: 'Icy moon', intro: 'One of the most heavily cratered surfaces known, almost unchanged for four billion years.',
    temperature: { min: 80, mean: 134, max: 165 }, atmosphere: { gases: [['Carbon dioxide', 100]], note: 'a trace' }, surface: 'Dark mixture of ice, rock and dust with bright frost on crater rims.',
    facts: ['The Valhalla impact basin has rings reaching 3,800 km across.', 'Its interior never fully separated into rock and ice.', 'It orbits outside Jupiter’s main radiation belts.'],
  },
  saturn: {
    type: 'Gas giant',
    intro: 'Rings of nearly pure water ice, wide enough to fill most of the gap between Earth and the Moon, circle a planet less dense than water.',
    temperature: { mean: 134, at: 'where pressure is 1 bar' }, atmosphere: { gases: [['Hydrogen', 96.3], ['Helium', 3.25], ['Methane', 0.45]] },
    surface: 'No solid surface. Ammonia haze mutes the bands below.',
    facts: [
      'The main rings are about 280,000 km across but typically only about 10 metres thick.',
      'A six-sided jet stream surrounds the north pole. Each side is longer than Earth is wide.',
      'The Cassini Division, 4,800 km wide, is cleared where particles would circle twice for each orbit of Mimas.',
      'Ripples in the rings let scientists time the planet’s deep rotation at 10 hours 33 minutes 38 seconds.',
    ],
    formation: 'The planet formed like Jupiter, but with less gas. The rings may be the remains of a moon that came too close. Some evidence suggests they are only a few hundred million years old, and that is still argued.',
    history: [['1610', 'Galileo sees “ears” on Saturn and cannot explain them.'], ['1655', 'Christiaan Huygens finds Titan and soon recognises the ring.'], ['1675', 'Giovanni Cassini finds the gap named after him.'], ['1859', 'James Clerk Maxwell proves the rings must be countless separate particles.'], ['2004', 'Cassini begins 13 years in orbit.']],
  },
  titan: {
    type: 'Icy moon with an atmosphere', intro: 'The only moon with a thick atmosphere and the only other world with rain, rivers and seas, though here they are methane and ethane.',
    temperature: { mean: 94 }, atmosphere: { gases: [['Nitrogen', 94.2], ['Methane', 5.65], ['Hydrogen', 0.1]], pressurePa: 146700 }, surface: 'Water ice as hard as rock, dunes of organic grains and polar seas of liquid methane.',
    facts: ['Air is so dense and gravity so weak that a person with strapped-on wings could fly.', 'Kraken Mare, its largest sea, is bigger than the Caspian.', 'Huygens landed on 14 January 2005, still the most distant landing ever made.'],
    habitability: 'Its chemistry may resemble Earth’s before life. A water ocean probably lies deep below. Dragonfly, a nuclear-powered rotorcraft, is being built to explore it.',
    caveat: 'Haze hides the ground in visible light. Turn off atmospheres in Settings to see Cassini’s infrared map.',
  },
  enceladus: {
    type: 'Icy moon', intro: 'A small bright moon that sprays its hidden ocean into space through cracks at the south pole.',
    temperature: { min: 33, mean: 75, max: 145 }, atmosphere: { gases: [['Water vapour', 91], ['Nitrogen', 4], ['Carbon dioxide', 3.2], ['Methane', 1.7]], note: 'local plume' }, surface: 'Fresh water ice, the most reflective surface in the Solar System.',
    facts: ['Its plumes feed Saturn’s wide, faint E ring.', 'Cassini flew through the spray and found salt, silica, hydrogen, organic molecules and phosphorus.', 'Its global ocean lies under ice about 20 to 25 km thick on average.'],
    habitability: 'Liquid water, warm rock, chemical energy and all the elements life uses appear to be present. It is among the strongest candidates beyond Earth.',
  },
  mimas: { type: 'Icy moon', intro: 'A small icy moon marked by a crater a third of its own width.', temperature: { mean: 64 }, surface: 'Heavily cratered water ice.', facts: ['The impact that made Herschel crater nearly shattered it.', 'Tiny changes in its orbit suggest a young ocean under 20 to 30 km of ice.'] },
  tethys: { type: 'Icy moon', intro: 'Almost pure water ice, scarred by a vast crater and a canyon that wraps most of the way around.', temperature: { mean: 86 }, surface: 'Bright water ice.', facts: ['Its density is slightly less than water’s, so it can contain very little rock.', 'Odysseus crater is 445 km across, two fifths of the moon’s width.', 'Two small moons, Telesto and Calypso, share its orbit.'] },
  dione: { type: 'Icy moon', intro: 'Bright ice cliffs, first seen as wispy streaks, cross the trailing side of this cratered moon.', temperature: { mean: 87 }, surface: 'Water ice over a rocky core.', facts: ['The cliffs are fractures hundreds of metres high.', 'Gravity measurements hint at an ocean about 100 km down.'] },
  rhea: { type: 'Icy moon', intro: 'Saturn’s second largest moon, a cold and ancient ball of ice and rock.', temperature: { min: 53, max: 99 }, surface: 'Cratered water ice.', facts: ['Cassini detected an extremely thin atmosphere of oxygen and carbon dioxide.', 'It is about three quarters ice and one quarter rock.'] },
  hyperion: { type: 'Irregular moon', intro: 'A spongy, tumbling moon with no fixed axis and no predictable day.', temperature: { mean: 93 }, surface: 'Porous water ice with dark material on crater floors.', facts: ['More than 40 percent of it is empty space.', 'Its rotation is chaotic. Even its orientation months ahead cannot be forecast.'], caveat: 'Because its spin is chaotic, the rotation shown is only a stand-in.' },
  iapetus: { type: 'Icy moon', intro: 'One side is as dark as asphalt and the other as bright as snow.', temperature: { min: 90, max: 130 }, surface: 'Water ice, coated on the leading side by dark dust from Phoebe’s ring.', facts: ['A ridge up to 20 km high runs along much of its equator.', 'Dust darkens the leading side, the darker ice warms and evaporates, and frost settles on the bright side.', 'Cassini found it in 1671 and noticed he could see it only on one side of Saturn.'] },
  phoebe: { type: 'Irregular moon', intro: 'A captured wanderer from the outer Solar System that circles Saturn backwards.', temperature: { mean: 73 }, surface: 'Dark, carbon-rich material over ice.', facts: ['Dust knocked from it forms an enormous, nearly invisible ring.', 'It takes about 18 months to complete one orbit.'] },
  uranus: {
    type: 'Ice giant', intro: 'Tipped on its side, Uranus rolls around the Sun with each pole in turn facing decades of daylight and decades of dark.',
    temperature: { mean: 76, min: 49, at: 'where pressure is 1 bar' }, atmosphere: { gases: [['Hydrogen', 82.5], ['Helium', 15.2], ['Methane', 2.3]] }, surface: 'No solid surface. Hydrogen and helium over a hot, dense fluid of water, methane and ammonia.',
    facts: ['It has the coldest atmosphere measured on any planet, down to 49 K.', 'Unlike the other giants it gives off barely more heat than it receives.', 'Its magnetic field is tilted 59 degrees from its spin axis and does not pass through the centre.', 'Methane absorbs red light and leaves the pale blue-green colour.'],
    formation: 'It probably formed closer to the Sun and moved outward. One or more giant impacts are the usual explanation for its tilt.',
    history: [['1781', 'William Herschel discovers it, the first planet found with a telescope.'], ['1977', 'Its rings are discovered when they briefly block a star.'], ['1986', 'Voyager 2 makes the only visit so far.']],
  },
  miranda: { type: 'Icy moon', intro: 'A patchwork world with ridges, grooves and some of the tallest cliffs known.', temperature: { mean: 60 }, surface: 'Water ice and rock.', facts: ['Verona Rupes may be up to 20 km high.', 'Its jumbled look was probably caused by past tidal heating.'] },
  ariel: { type: 'Icy moon', intro: 'The brightest of Uranus’s large moons, cut by long fault valleys.', temperature: { mean: 60 }, surface: 'Water ice with carbon dioxide frost.', facts: ['Its valleys look partly filled by icy lava.', 'It seems to have the youngest surface of the five large moons.'] },
  umbriel: { type: 'Icy moon', intro: 'The darkest of Uranus’s large moons, with one bright ring on the floor of Wunda crater.', temperature: { mean: 75 }, surface: 'Dark, cratered ice.', facts: ['It reflects only about half as much light as Ariel.'] },
  titania: { type: 'Icy moon', intro: 'Uranus’s largest moon, crossed by canyons up to 1,500 km long.', temperature: { mean: 70 }, surface: 'Ice and rock in roughly equal parts, with some carbon dioxide frost.', facts: ['Like Oberon, it takes its name from A Midsummer Night’s Dream.', 'An ocean may survive between its core and its ice.'] },
  oberon: { type: 'Icy moon', intro: 'The outermost large moon of Uranus, old and heavily cratered.', temperature: { mean: 75 }, surface: 'Ice and rock with dark patches on crater floors.', facts: ['A mountain about 11 km high was seen on its edge by Voyager 2.', 'It was found by William Herschel in 1787, on the same night as Titania.'] },
  neptune: {
    type: 'Ice giant', intro: 'The most distant planet has the fastest winds measured, driven by heat from inside.',
    temperature: { mean: 72, at: 'where pressure is 1 bar' }, atmosphere: { gases: [['Hydrogen', 80], ['Helium', 19], ['Methane', 1.5]] }, surface: 'No solid surface. A deep, hot fluid of water, methane and ammonia lies under the gas.',
    facts: ['Winds reach about 2,000 km/h.', 'It was found by mathematics. Its pull on Uranus told astronomers where to point the telescope.', 'It finished its first full orbit since discovery in 2011.', 'It radiates more than twice the energy it receives from the Sun.'],
    formation: 'Neptune likely formed much nearer the Sun and drifted outward, scattering and capturing icy bodies on the way.',
    history: [['1612', 'Galileo records it as a star.'], ['1846', 'Johann Galle finds it within one degree of Le Verrier’s prediction.'], ['1989', 'Voyager 2 flies past, finding dark storms and geysers on Triton.']],
    caveat: 'This map keeps the deep blue of Voyager’s enhanced images. Reprocessed data show the true colour is paler, close to that of Uranus. The dark storm it shows had vanished by 1994.',
  },
  triton: { type: 'Icy moon', intro: 'The only large moon that orbits backwards, Triton was almost certainly captured from the Kuiper Belt.', temperature: { mean: 38 }, atmosphere: { gases: [['Nitrogen', 99.9], ['Methane', 0.1]], pressurePa: 1.4 }, surface: 'Nitrogen ice over water ice, with a texture like cantaloupe skin.', facts: ['Voyager 2 saw geysers throwing dark dust 8 km high.', 'Tides are drawing it inward. In about 3.6 billion years it will be torn apart.', 'It is slightly larger than Pluto and built of similar material.'], caveat: 'Voyager 2 saw about two thirds of the surface. The rest is left blank.' },
  nereid: { type: 'Irregular moon', intro: 'Nereid follows one of the most stretched orbits of any moon.', surface: 'Water ice, neutral grey.', facts: ['Its distance from Neptune varies from 1.4 to 9.7 million km.', 'Gerard Kuiper discovered it in 1949.'] },
  proteus: { type: 'Irregular moon', intro: 'About as large as a body can be without gravity pulling it round.', surface: 'Very dark ice and rock.', facts: ['It is bigger than Nereid but was missed until Voyager 2, because it hides in Neptune’s glare.'] },
  pluto: {
    type: 'Dwarf planet', intro: 'A small world with glaciers of nitrogen, mountains of water ice and a blue haze, bound to a moon half its own width.',
    temperature: { min: 33, mean: 44, max: 55 }, atmosphere: { gases: [['Nitrogen', 99], ['Methane', 0.5], ['Carbon monoxide', 0.05]], pressurePa: 1, note: 'thin, changing with the seasons' }, surface: 'Nitrogen, methane and carbon monoxide ices over water ice, stained by red organic compounds.',
    facts: ['Sputnik Planitia, the left half of its bright “heart”, is a nitrogen glacier with no craters, so it is geologically young.', 'Pluto and Charon always face each other and circle a point in the space between them.', 'For 20 years of each 248-year orbit it is closer to the Sun than Neptune. They cannot collide, because Neptune circles three times for every two orbits of Pluto.'],
    formation: 'Pluto formed in the outer disc and was pushed into its present orbit as Neptune moved outward. Charon was probably made by a collision.',
    history: [['1930', 'Clyde Tombaugh finds it at Lowell Observatory. Venetia Burney, aged 11, suggests the name.'], ['1978', 'James Christy discovers Charon.'], ['2006', 'The International Astronomical Union defines dwarf planets and places Pluto among them.'], ['2015', 'New Horizons flies past on 14 July.']],
    caveat: 'New Horizons did not map the far south, which was in darkness. It is left blank.',
  },
  charon: { type: 'Icy moon', intro: 'Half as wide as Pluto, Charon is so large for a moon that the pair is often called a double world.', temperature: { mean: 53 }, surface: 'Water ice with ammonia, and a red cap at the north pole.', facts: ['The red cap is made from methane that escapes Pluto, freezes at Charon’s pole and is changed by sunlight.', 'A belt of canyons deeper than the Grand Canyon runs around its middle.'] },
  ceres: { type: 'Dwarf planet', intro: 'The largest object in the asteroid belt and the only dwarf planet in the inner Solar System.', temperature: { mean: 168, max: 235 }, surface: 'Clay, carbonates, salts and ice.', facts: ['It holds about a third of the asteroid belt’s total mass.', 'Bright spots in Occator crater are salts left by brine that rose from below.', 'Ahuna Mons is a lone mountain about 4 km high, built from salty, muddy ice.'], history: [['1801', 'Giuseppe Piazzi discovers it on New Year’s Day.'], ['2015', 'Dawn becomes the first spacecraft to orbit a dwarf planet.']], habitability: 'Pockets of brine may remain underground. Whether they were ever habitable is unknown.', caveat: 'Relief is from Dawn’s elevation map. No global colour map is bundled, so the surface shows an even grey.' },
  eris: { type: 'Dwarf planet', intro: 'Slightly smaller than Pluto but heavier, Eris set off the debate that led to the definition of a planet.', temperature: { mean: 42, basis: 'estimated' }, surface: 'Bright methane and nitrogen frost.', facts: ['Its orbit carries it nearly 98 AU from the Sun.', 'It has one known moon, Dysnomia.', 'Its size was measured when it passed in front of a star in 2010.'], history: [['2005', 'Mike Brown, Chad Trujillo and David Rabinowitz announce it.']] },
  haumea: { type: 'Dwarf planet', intro: 'Spinning once in under four hours has stretched Haumea into an egg shape.', temperature: { mean: 50, basis: 'estimated' }, surface: 'Crystalline water ice.', facts: ['A ring was found around it in 2017.', 'It has two moons, Hiʻiaka and Namaka.', 'A family of icy fragments on similar orbits points to an ancient collision.'], caveat: 'The shape follows star occultation measurements. Its surface has never been seen in detail.' },
  makemake: { type: 'Dwarf planet', intro: 'One of the brightest objects in the Kuiper Belt, coated in frozen methane.', temperature: { mean: 40, basis: 'estimated' }, surface: 'Methane ice, reddened by sunlight.', facts: ['It has one known moon, seen by Hubble in 2015.', 'Its discovery in 2005 helped bring about the dwarf planet category.'] },
  vesta: { type: 'Protoplanet', intro: 'The second most massive body in the asteroid belt, with an iron core and a crust of old lava.', temperature: { min: 85, max: 270 }, surface: 'Basalt.', facts: ['About one in sixteen meteorites that fall on Earth came from it.', 'Rheasilvia, a crater at its south pole, is 500 km wide with a peak more than 20 km high.', 'It is the brightest asteroid and can just be seen without a telescope.'], history: [['1807', 'Heinrich Olbers discovers it.'], ['2011', 'Dawn begins 14 months in orbit.']] },
  pallas: { type: 'Asteroid', intro: 'The third most massive asteroid, on an orbit steeply tilted to the belt.', surface: 'Carbon-rich rock with hydrated minerals.', facts: ['Its tilted path makes collisions with it unusually violent, and its surface is covered in large craters.'] },
  juno: { type: 'Asteroid', intro: 'The third asteroid ever found, and one of the largest made of stony material.', surface: 'Silicate rock.', facts: ['Karl Harding discovered it in 1804.'] },
  hygiea: { type: 'Asteroid', intro: 'The fourth largest asteroid, and nearly round.', surface: 'Dark, carbon-rich rock.', facts: ['If its shape proves to be set by its own gravity it could qualify as a dwarf planet.'] },
  psyche: { type: 'Metal-rich asteroid', intro: 'An asteroid thought to contain far more metal than most.', surface: 'A mixture of metal and rock, details unknown.', facts: ['It may be part of the core of a shattered protoplanet, but its density suggests a good deal of rock or empty space as well.', 'NASA’s Psyche spacecraft is due to arrive in 2029.'] },
  ida: { type: 'Asteroid', intro: 'The first asteroid found to have a moon.', surface: 'Silicate rock.', facts: ['Galileo discovered tiny Dactyl beside it in 1993.'] },
  eros: { type: 'Near-Earth asteroid', intro: 'The first asteroid to be orbited, and the first to be landed on.', surface: 'Silicate rock with a deep layer of rubble.', facts: ['NEAR Shoemaker settled on it on 12 February 2001.', 'It measures 34 by 11 by 11 km.'] },
  bennu: { type: 'Near-Earth asteroid', intro: 'A loose pile of rubble that returned the largest asteroid sample yet brought to Earth.', surface: 'Boulders of dark, water-altered rock.', facts: ['OSIRIS-REx delivered 121.6 grams of it in September 2023.', 'The samples contain amino acids, all five of the bases used in DNA and RNA, and salts left by ancient brine.', 'NASA puts the total chance of an impact up to the year 2300 at about 1 in 1,750.'] },
  ryugu: { type: 'Near-Earth asteroid', intro: 'A spinning-top-shaped rubble pile sampled by Hayabusa2.', surface: 'Very dark carbon-rich rock.', facts: ['The returned 5.4 grams include amino acids and uracil.', 'Hayabusa2 made an artificial crater to collect material from below the surface.'] },
  itokawa: { type: 'Near-Earth asteroid', intro: 'The source of the first asteroid grains brought back to Earth.', surface: 'Silicate rubble.', facts: ['Hayabusa returned more than 1,500 tiny grains in 2010.', 'It looks like two bodies in gentle contact.'] },
  apophis: { type: 'Near-Earth asteroid', intro: 'It will pass closer than many satellites on 13 April 2029, near enough to see without a telescope.', surface: 'Silicate rock.', facts: ['It will miss Earth’s surface by about 32,000 km.', 'Radar in 2021 ruled out any impact for at least a century.', 'The encounter will bend its path, which is why its orbit here changes sharply that day.'] },
  didymos: { type: 'Near-Earth binary asteroid', intro: 'The target of the first test of deflecting an asteroid.', surface: 'Silicate rock.', facts: ['DART struck its moon Dimorphos on 26 September 2022 and shortened its orbit by about 33 minutes.'] },
  phaethon: { type: 'Near-Earth asteroid', intro: 'The parent of the Geminid meteor shower, which passes closer to the Sun than Mercury does.', surface: 'Blue-tinted, carbon-rich rock.', facts: ['It heats to more than 700 °C near the Sun and grows a short tail of sodium.'] },
  chiron: { type: 'Centaur', intro: 'Part asteroid, part comet, Chiron moves between Saturn and Uranus.', facts: ['It grows a faint coma from time to time.', 'Star occultations show rings or shells of material around it.'] },
  chariklo: { type: 'Centaur', intro: 'The first small body found to have rings.', facts: ['Its two narrow rings were discovered when it passed in front of a star in 2013.'] },
  quaoar: { type: 'Kuiper Belt object', intro: 'A likely dwarf planet with rings farther out than theory says they should survive.', facts: ['Its rings were announced in 2023.', 'It has a moon named Weywot.'] },
  sedna: { type: 'Detached object', intro: 'Sedna spends almost all of its 11,000-year orbit far beyond the Kuiper Belt.', facts: ['It never comes closer than 76 AU and swings out to about a thousand.', 'What pulled it onto this path is unknown. A passing star is one idea.', 'It reaches its closest point in 2076.'] },
  orcus: { type: 'Kuiper Belt object', intro: 'Orcus keeps the same rhythm with Neptune as Pluto does, but always on the opposite side of its orbit.', facts: ['It has a large moon named Vanth.'] },
  gonggong: { type: 'Scattered-disc object', intro: 'A red, slowly turning world on a long, tilted orbit.', facts: ['Its name was chosen by a public vote in 2019. Its moon is Xiangliu.'] },
  arrokoth: { type: 'Kuiper Belt object', intro: 'The most distant object ever visited, two lobes that met gently more than four billion years ago.', surface: 'Red, organic-rich ice with methanol.', facts: ['New Horizons passed it on 1 January 2019.', 'Its lack of damage supports the idea that such bodies form from softly collapsing clouds of pebbles.'], history: [['2014', 'Found by Hubble during a search for a target beyond Pluto.']] },
  halley: { type: 'Comet', intro: 'The first comet whose return was predicted, seen from Earth every 74 to 79 years.', surface: 'Dark dust and rock over water ice.', facts: ['Records of it go back to at least 240 BC in China.', 'It appears in the Bayeux Tapestry, after its visit in 1066.', 'It will next be closest to the Sun on 28 July 2061.', 'Its dust makes the Eta Aquariid and Orionid meteor showers.'], history: [['1705', 'Edmond Halley works out that comets seen in 1531, 1607 and 1682 are one, and predicts its return.'], ['1986', 'Giotto passes within 600 km of the nucleus.']] },
  'churyumov-gerasimenko': { type: 'Comet', intro: 'The two-lobed comet that Rosetta followed around the Sun for two years.', surface: 'Dark organic dust over ice.', facts: ['Philae made the first landing on a comet on 12 November 2014.', 'Rosetta found the amino acid glycine and phosphorus in its coma.', 'Its water has three times as much deuterium as Earth’s oceans.'] },
  encke: { type: 'Comet', intro: 'It returns every 3.3 years, the shortest period of any bright comet.', facts: ['It is linked to the Taurid meteor shower.'] },
  'tempel-1': { type: 'Comet', intro: 'The first comet to be struck on purpose.', facts: ['Deep Impact fired a 370 kg copper-tipped block into it on 4 July 2005.', 'Stardust returned to photograph the scar in 2011.'] },
}
