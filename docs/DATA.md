# Data, accuracy and limits

Everything shown is either measured, estimated or modelled, and the panels tag the last two. Sources and licences also appear in the app under Explore, Sources and accuracy.

## Sources

| Source | Used for | Licence |
|---|---|---|
| [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) | Samples that moon orbits, notable small bodies and spacecraft tracks are built from, and the check on planets | Public domain |
| [JPL Small-Body Database](https://ssd.jpl.nasa.gov/tools/sbdb_query.html) | Elements, sizes, spins and brightness of 4,880 asteroids, comets and dwarf planets | Public domain |
| [NAIF](https://naif.jpl.nasa.gov/naif/data_generic.html) `pck00011`, `gm_de440` | Radii, poles, rotation and gravity (IAU working group values, DE440) | Public domain |
| [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1 | Planets, Pluto, the Moon, rise and set, eclipses | MIT |
| [HYG Database 4.1](https://codeberg.org/astronexus/hyg) | 9,026 bright stars | CC BY-SA 4.0 |
| [AT-HYG 4.0](https://codeberg.org/astronexus/athyg) | 111,705 stars to magnitude 9 and 752,526 more to magnitude 11, from Tycho-2 and Gaia DR3 | CC BY-SA 4.0 |
| [2MASS Redshift Survey](https://doi.org/10.1088/0067-0049/199/2/26) (Huchra et al. 2012), through VizieR | 35,600 galaxies beyond the OpenNGC list | Free with citation |
| [OpenNGC](https://github.com/mattiaverga/OpenNGC) | 12,164 nebulae, clusters and galaxies | CC BY-SA 4.0 |
| [d3-celestial](https://github.com/ofrohn/d3-celestial) | Constellation lines | BSD 3-Clause |
| [Wikidata](https://www.wikidata.org/) | Distances of deep-sky objects | CC0 |
| [NASA Image Library](https://images.nasa.gov/) | Photographs; each shows its own credit | Public domain |
| [ESO](https://www.eso.org/public/images/), [ESA/Hubble](https://esahubble.org/images/), [NOIRLab](https://noirlab.edu/public/images/) | 232 photographs of nebulae, clusters and galaxies; each shows its own credit | CC BY 4.0 |
| [Sloan Digital Sky Survey](https://www.sdss.org/), [DESI Legacy Imaging Surveys](https://www.legacysurvey.org/) | 683 more galaxies and globular clusters | CC BY 4.0 |
| [Archivo](https://github.com/Omnibus-Type/Archivo) | Typeface | OFL 1.1 |

About thirty deep-sky distances come from individual papers instead. `tools/build-data.ts` names each one beside its value. Galaxies without a published distance use their redshift with a Hubble constant of 70 km/s/Mpc, and are tagged estimated.

### Maps

| Map | Source |
|---|---|
| Sun, Mercury, Venus, Earth, Moon, Mars, Jupiter, Saturn, Uranus, Neptune, Saturn's rings | [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0 |
| Io, Europa, Ganymede, Callisto, Titan, Enceladus, Tethys, Dione, Rhea, Iapetus, Triton, Pluto, Charon, Phobos, Vesta | [USGS Astrogeology](https://astrogeology.usgs.gov/search) mosaics from Voyager, Galileo, Cassini, New Horizons, Viking and Dawn |
| Mimas, Miranda, Ariel, Umbriel, Titania, Oberon, Deimos | [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) |
| Relief of the Moon, Mars, Mercury and Ceres | Elevation models from LOLA, MOLA, MESSENGER and Dawn |
| Milky Way | [NASA Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), drawn from ESA Gaia data. 4,096 pixels for the whole sky, up to 32,768 along the bright band |
| The Milky Way from outside | [The best Milky Way map, by Gaia](https://www.esa.int/ESA_Multimedia/Images/2025/01/The_best_Milky_Way_map_by_Gaia), ESA/Gaia/DPAC, Stefan Payne-Wardenaar, CC BY-SA 3.0 IGO |

## Frames, time and units

- Positions are metres in double precision, in the ecliptic and equinox of J2000, centred on the Sun. Moons are stored relative to their planet.
- The camera is always the origin of the drawn scene, so worlds stay steady at any distance. One scene unit is a million kilometres.
- The clock is UTC on the Gregorian calendar, carried back before 1582. Ephemerides are read in terrestrial time.
- Orbital elements refer to J2000. Each small body keeps the epoch JPL solved it for. Moon fits count days from J2000.
- Star positions are for J2000 and move with their measured proper motion.
- Stars fainter than magnitude 6.5 use Tycho-2 brightness, typically 0.08 magnitudes fainter than the visual scale used for the bright ones. They have no proper motion applied.

## How bodies move

| Bodies | Method |
|---|---|
| Planets, Pluto, the Moon | Astronomy Engine's truncated analytical series |
| 38 larger moons | Perturbed ellipses fitted to Horizons, with precession, forced eccentricity and resonance terms |
| 419 smaller moons | Yearly orbital elements, blended between samples |
| 28 notable small bodies | Tables of elements from Horizons, 1900 to 2100 |
| Other small bodies | The Kepler ellipse, parabola or hyperbola of their JPL elements, with no pull from planets |
| Voyagers, Pioneers, New Horizons | Horizons tracks joined by curves that match position and speed |

## Measured accuracy

Tests compare the app with Horizons samples that were not used in fitting, and fail if an error exceeds the figure the app shows.

Planets, largest angle seen from the Sun, in arcminutes:

| | 1950 to 2050 | 1000 BC to AD 3000 |
|---|---|---|
| Mercury | 0.3 | 2 |
| Venus | 0.2 | 5 |
| Earth | 0.2 | 2 |
| Mars | 0.2 | 3 |
| Jupiter | 0.2 | 7 |
| Saturn | 0.4 | 14 |
| Uranus | 0.4 | 6 |
| Neptune | 0.4 | 6 |
| Pluto | 0.2 | 36 |
| Moon, from Earth | 0.1 | 33 |

- **Larger moons, 1950 to 2050.** 32 of the 38 stay within 0.5 degrees of their true place around the planet. The others are Hyperion at 13 degrees, because its orbit is strongly disturbed, Himalia 4.1, Phoebe 2.6, Pandora 2.3, Prometheus 1.3 and Mimas 1.1.
- **Smaller moons.** Half stay within 1.3 degrees; the worst is 18.
- **Notable small bodies, 1900 to 2100.** Within 0.5 degrees, except Bennu at 1.8.
- **Sky from Earth.** Height and bearing match Astronomy Engine's own observer to 0.02 degrees.
- **Events.** Known eclipses and transits are found within three minutes.

The clock runs from 3000 BC to AD 5000. Outside the tested years the app says positions are extrapolated.

## Validation

`tools/build-data.ts` stops on any missing or impossible value. When the app loads, `src/data/validate.ts` checks the orbit of every small body again and leaves out any that is impossible. The unit tests run its full check on every body: radius, parent, gravity, orbit, and a density between ice foam and iron.

## Known limits

**Positions**
- No light travel time, aberration or refraction in what is drawn. Panels state light travel time separately.
- Ordinary asteroids and comets ignore the pull of planets, so they drift over decades.
- Cinematic and exploration scales enlarge worlds and shrink gaps. Directions stay true. Only true scale has real proportions, and the app always shows which is on.

**Surfaces**
- Solar System Scope tunes its maps for looks and fills unmapped patches with invented terrain. The panels say so. Moon maps leave unmapped ground plain and state the share.
- Single-filter mosaics are tinted by hand to approach what an eye would see. Io keeps enhanced colour. Triton's false colour is mostly removed. Neptune is the deep blue of Voyager's processed images; it is really closer to Uranus.
- Titan's surface was imaged in infrared through its haze.
- Unvisited bodies are smooth ellipsoids. Arrokoth and 67P are two joined ellipsoids. Arrokoth's colour follows its measured slope of 27 percent per 100 nm ([Grundy et al. 2020](https://arxiv.org/pdf/2002.06720)). Sedna, Gonggong and Quaoar use rounded slopes that were not checked against a paper.
- Ceres has relief but no colour map.

**Light**
- On an HDR screen, light above white follows the brightness of the scene but is not calibrated in nits. Photographs were printed for ordinary screens, so their brightest parts are raised by a curve fitted by eye.
- Exposure adapts to each scene. Sunlight at Neptune is really 900 times weaker than at Earth.
- Air scatters light once in the model. Twilight brightness is fitted by eye.
- The glow on an eclipsed Moon and the faint rings of Jupiter, Uranus and Neptune are brightened.
- The Sun's surface, flares, comet tails, dust storms, ring pieces and Mercury's temperatures are models or illustrations, not observations.

**Deep space**
- Photographs were placed with the coordinates their observatories publish. The sky's glow was subtracted, the edges were faded, and Sloan's strong colours were brought partway to grey. Many show light the eye cannot see.
- A photograph has no depth. Spiral galaxies are drawn as thin discs tilted to match their outline, and which edge is nearer is a guess. Nebulae get an invented depth that matches the photograph only when seen from Earth. Elliptical galaxies, globular clusters and planetary nebulae always face the viewer.
- Survey pictures with a missing piece were left out, and those that lacked a colour were turned to plain starlight.
- Objects without a freely licensed photograph are soft clouds or discs of the right place, size and tilt.
- The 35,600 distant galaxies stand where their redshift puts them, with a Hubble constant of 70 km/s/Mpc. Motions inside clusters stretch those clusters along the line of sight. Each borrows the photograph of a nearer galaxy with a similar outline, turned at random.
- The Milky Way from outside is an artist's map based on Gaia. No spacecraft has seen it.
- The best known nebulae and galaxies are drawn larger than life until the view closes in, because at true size most would be specks. Their places are exact. Settings has a switch.
- Objects with no known distance appear in the sky but not in Deep Space.

**Text**
- Panel facts, sky notes and tour captions were written from general knowledge. Tests check their key numbers against the data. They were not each traced to a publication.
- Mission status is current to December 2026.

## Rebuilding the data

Scripts in `tools` run with plain Node. Downloads land in `tools/cache`, which is not in git.

```sh
node tools/fetch-smallbodies.ts && node tools/fetch-horizons.ts && node tools/fetch-minor-moons.ts
node tools/fit-satellites.ts && node tools/build-minor-moons.ts && node tools/build-data.ts
node tools/build-textures.ts <raw maps> <ktx> <ktx lib folder>
node tools/build-stars.ts <athyg_40.csv.gz> && node tools/build-galaxies.ts <2mrs.tsv>
node tools/build-sky.ts sky <milkyway_2020_16k.exr> && node tools/build-sky.ts galaxy <gaia-face-on.jpg>
GAIN=<number printed by sky> node tools/build-sky.ts tiles <milkyway_2020_32k_gal.exr>
node tools/build-sky.ts ring <8k_saturn_ring_alpha.png>
node tools/build-photos.ts fetch && node tools/build-photos.ts make && node tools/build-photos.ts join
```
