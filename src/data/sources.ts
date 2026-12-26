export interface Source { name: string; url: string; used: string; licence: string; licenceUrl?: string }

const BY = 'https://creativecommons.org/licenses/by/4.0/', SA = 'https://creativecommons.org/licenses/by-sa/4.0/'

/** Everything the app is built from. The licences marked BY ask for this credit to be visible. */
export const SOURCES: { title: string; items: Source[] }[] = [
  { title: 'Where things are', items: [
    { name: 'JPL Horizons', url: 'https://ssd.jpl.nasa.gov/horizons/', used: 'Moons, spacecraft, notable asteroids and comets, and the check on every planet', licence: 'Public domain' },
    { name: 'JPL Small-Body Database', url: 'https://ssd.jpl.nasa.gov/tools/sbdb_query.html', used: 'Orbits, sizes and spins of asteroids and comets', licence: 'Public domain' },
    { name: 'NAIF planetary constants', url: 'https://naif.jpl.nasa.gov/naif/data_generic.html', used: 'Sizes, poles, rotation and gravity', licence: 'Public domain' },
    { name: 'Astronomy Engine', url: 'https://github.com/cosinekitty/astronomy', used: 'Planets, the Moon and eclipses', licence: 'MIT' },
  ] },
  { title: 'What they look like', items: [
    { name: 'Solar System Scope', url: 'https://www.solarsystemscope.com/textures/', used: 'Sun, planets, Moon and Saturn’s rings', licence: 'CC BY 4.0', licenceUrl: BY },
    { name: 'USGS Astrogeology', url: 'https://astrogeology.usgs.gov/search', used: 'Large moons, Pluto, Vesta and the relief of Mercury and Ceres', licence: 'Public domain' },
    { name: 'NASA 3D Resources', url: 'https://github.com/nasa/NASA-3D-Resources', used: 'Mimas, Deimos and the moons of Uranus', licence: 'Public domain' },
    { name: 'NASA Deep Star Maps 2020', url: 'https://svs.gsfc.nasa.gov/4851', used: 'The Milky Way, drawn from ESA Gaia measurements', licence: 'Public domain' },
    { name: 'NASA Image Library', url: 'https://images.nasa.gov/', used: 'Photographs, each with its own credit', licence: 'Public domain' },
  ] },
  { title: 'Beyond the Solar System', items: [
    { name: 'HYG Database', url: 'https://codeberg.org/astronexus/hyg', used: 'Stars', licence: 'CC BY-SA 4.0', licenceUrl: SA },
    { name: 'OpenNGC', url: 'https://github.com/mattiaverga/OpenNGC', used: 'Nebulae, clusters and galaxies', licence: 'CC BY-SA 4.0', licenceUrl: SA },
    { name: 'd3-celestial', url: 'https://github.com/ofrohn/d3-celestial', used: 'Constellation lines', licence: 'BSD 3-Clause' },
    { name: 'Wikidata', url: 'https://www.wikidata.org/', used: 'Distances of deep-sky objects', licence: 'CC0' },
  ] },
]

/** What the picture gets wrong or fills in, in plain words. */
export const LIMITS: string[] = [
  'The planet maps are tuned for looks, and blank patches in them were filled with invented terrain. Moons and small worlds leave unmapped areas plain.',
  'Bodies no spacecraft has visited are smooth shapes in a plain colour.',
  'Many maps were taken in grey or through filters, then tinted to match what an eye would see.',
  'The Sun’s surface, comet tails, dust storms and the pieces of Saturn’s rings are illustrations.',
  'Brightness adapts to each scene. In reality sunlight at Neptune is 900 times weaker than at Earth.',
  'Outside the tested years positions still follow the same laws, but errors grow and have not been measured.',
]
