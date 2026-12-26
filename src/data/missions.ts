export interface Mission {
  id: string
  name: string
  agency: string
  /** ISO date of launch. */
  launched: string
  ended?: string
  /** Bodies reached or aimed for, in order. */
  targets: { body: string; when: string; what: string }[]
  note: string
  /** Present when a trajectory is bundled and the craft can be followed in space. */
  probe?: string
}

const m = (id: string, name: string, agency: string, launched: string, ended: string | undefined, targets: [string, string, string][], note: string, probe?: string): Mission =>
  ({ id, name, agency, launched, ended, targets: targets.map(([body, when, what]) => ({ body, when, what })), note, probe })

export const MISSIONS: Mission[] = [
  m('luna-3', 'Luna 3', 'Soviet Union', '1959-10-04', '1959-10-22', [['moon', '1959-10-07', 'First pictures of the far side']], 'Developed its film on board and scanned it back by radio.'),
  m('mariner-2', 'Mariner 2', 'NASA', '1962-08-27', '1963-01-03', [['venus', '1962-12-14', 'First successful flyby of another planet']], 'Confirmed that Venus is extremely hot.'),
  m('mariner-4', 'Mariner 4', 'NASA', '1964-11-28', '1967-12-21', [['mars', '1965-07-15', 'First close pictures of Mars']], 'Its 21 pictures showed craters rather than canals.'),
  m('apollo-8', 'Apollo 8', 'NASA', '1968-12-21', '1968-12-27', [['moon', '1968-12-24', 'First crew to orbit the Moon']], 'Its crew took the Earthrise photograph.'),
  m('apollo-11', 'Apollo 11', 'NASA', '1969-07-16', '1969-07-24', [['moon', '1969-07-20', 'First crewed landing']], 'Returned 21.5 kg of rock and soil.'),
  m('apollo-17', 'Apollo 17', 'NASA', '1972-12-07', '1972-12-19', [['moon', '1972-12-11', 'Last crewed landing of the programme']], 'The only Apollo crew to include a geologist, Harrison Schmitt.'),
  m('venera-7', 'Venera 7', 'Soviet Union', '1970-08-17', '1970-12-15', [['venus', '1970-12-15', 'First landing on another planet to send data']], 'It survived on the ground for about 20 minutes.'),
  m('pioneer-10', 'Pioneer 10', 'NASA', '1972-03-03', '2003-01-23', [['jupiter', '1973-12-04', 'First flyby of Jupiter']], 'The first spacecraft to cross the asteroid belt.', 'pioneer-10'),
  m('pioneer-11', 'Pioneer 11', 'NASA', '1973-04-06', '1995-09-30', [['jupiter', '1974-12-03', 'Flyby'], ['saturn', '1979-09-01', 'First flyby of Saturn']], 'Tested the path through Saturn’s ring plane for the Voyagers.', 'pioneer-11'),
  m('mariner-10', 'Mariner 10', 'NASA', '1973-11-03', '1975-03-24', [['venus', '1974-02-05', 'Flyby'], ['mercury', '1974-03-29', 'First of three flybys']], 'The first craft to use one planet’s gravity to reach another.'),
  m('viking-1', 'Viking 1', 'NASA', '1975-08-20', '1982-11-13', [['mars', '1976-07-20', 'Landing at Chryse Planitia']], 'Its life experiments gave results that are still debated.'),
  m('voyager-1', 'Voyager 1', 'NASA', '1977-09-05', undefined, [['jupiter', '1979-03-05', 'Flyby'], ['saturn', '1980-11-12', 'Flyby'], ['titan', '1980-11-12', 'Close flyby']], 'The most distant object made by people. It entered interstellar space in August 2012.', 'voyager-1'),
  m('voyager-2', 'Voyager 2', 'NASA', '1977-08-20', undefined, [['jupiter', '1979-07-09', 'Flyby'], ['saturn', '1981-08-26', 'Flyby'], ['uranus', '1986-01-24', 'Only visit so far'], ['miranda', '1986-01-24', 'Close flyby'], ['neptune', '1989-08-25', 'Only visit so far'], ['triton', '1989-08-25', 'Flyby']], 'The only craft to have visited all four giant planets.', 'voyager-2'),
  m('giotto', 'Giotto', 'ESA', '1985-07-02', '1992-07-23', [['halley', '1986-03-14', 'Passed within 600 km of the nucleus']], 'Took the first close pictures of a comet’s nucleus.'),
  m('magellan', 'Magellan', 'NASA', '1989-05-04', '1994-10-13', [['venus', '1990-08-10', 'Radar mapping from orbit']], 'Mapped 98 percent of the surface through the clouds.'),
  m('galileo', 'Galileo', 'NASA', '1989-10-18', '2003-09-21', [['ida', '1993-08-28', 'Flyby, found its moon Dactyl'], ['jupiter', '1995-12-07', 'First orbiter and atmospheric probe'], ['io', '1999-10-11', 'Close flybys'], ['europa', '1996-12-19', 'Evidence of an ocean'], ['ganymede', '1996-06-27', 'Discovered its magnetic field'], ['callisto', '1996-11-04', 'Close flybys']], 'It was sent into Jupiter at the end to protect Europa from contamination.'),
  m('ulysses', 'Ulysses', 'ESA and NASA', '1990-10-06', '2009-06-30', [['sun', '1994-06-26', 'First passes over the Sun’s poles']], 'Used Jupiter’s gravity to leave the plane of the planets.'),
  m('soho', 'SOHO', 'ESA and NASA', '1995-12-02', undefined, [['sun', '1996-05-02', 'Continuous observation']], 'Has discovered more than 5,000 comets passing the Sun.'),
  m('near', 'NEAR Shoemaker', 'NASA', '1996-02-17', '2001-02-28', [['eros', '2000-02-14', 'First orbit of an asteroid']], 'It also made the first landing on one, although it was not designed to.'),
  m('cassini', 'Cassini–Huygens', 'NASA, ESA and ASI', '1997-10-15', '2017-09-15', [['saturn', '2004-07-01', 'Thirteen years in orbit'], ['titan', '2005-01-14', 'Huygens landing'], ['enceladus', '2005-07-14', 'Found the plumes'], ['iapetus', '2007-09-10', 'Close flyby'], ['phoebe', '2004-06-11', 'Flyby'], ['hyperion', '2005-09-26', 'Flyby'], ['rhea', '2005-11-26', 'Flyby'], ['dione', '2005-10-11', 'Flyby']], 'It ended in a planned dive into Saturn.'),
  m('stardust', 'Stardust', 'NASA', '1999-02-07', '2011-03-24', [['tempel-1', '2011-02-15', 'Second visit to the comet']], 'Earlier it brought dust from comet Wild 2 back to Earth.'),
  m('hayabusa', 'Hayabusa', 'JAXA', '2003-05-09', '2010-06-13', [['itokawa', '2005-09-12', 'First asteroid sample']], 'It limped home with a failing engine and still delivered its grains.'),
  m('spirit-opportunity', 'Spirit and Opportunity', 'NASA', '2003-06-10', '2018-06-10', [['mars', '2004-01-04', 'Twin rovers']], 'Built for 90 days. Opportunity lasted more than 14 years and drove 45 km.'),
  m('rosetta', 'Rosetta and Philae', 'ESA', '2004-03-02', '2016-09-30', [['churyumov-gerasimenko', '2014-08-06', 'First orbit of and landing on a comet']], 'Travelled with the comet through its closest approach to the Sun.'),
  m('messenger', 'MESSENGER', 'NASA', '2004-08-03', '2015-04-30', [['mercury', '2011-03-18', 'First orbiter of Mercury']], 'Found ice in permanently shadowed craters.'),
  m('deep-impact', 'Deep Impact', 'NASA', '2005-01-12', '2013-08-08', [['tempel-1', '2005-07-04', 'First deliberate impact on a comet']], 'The flash was brighter than expected because the dust was so fine.'),
  m('mro', 'Mars Reconnaissance Orbiter', 'NASA', '2005-08-12', undefined, [['mars', '2006-03-10', 'High-resolution mapping'], ['phobos', '2008-03-23', 'Colour images'], ['deimos', '2009-02-21', 'Colour images']], 'Its camera can see objects the size of a kitchen table from orbit.'),
  m('new-horizons', 'New Horizons', 'NASA', '2006-01-19', undefined, [['jupiter', '2007-02-28', 'Gravity assist'], ['pluto', '2015-07-14', 'First visit to Pluto'], ['charon', '2015-07-14', 'Flyby'], ['arrokoth', '2019-01-01', 'Most distant object visited']], 'It left Earth faster than any craft before it.', 'new-horizons'),
  m('dawn', 'Dawn', 'NASA', '2007-09-27', '2018-11-01', [['vesta', '2011-07-16', 'Fourteen months in orbit'], ['ceres', '2015-03-06', 'First orbit of a dwarf planet']], 'The first craft to orbit two bodies beyond Earth and the Moon.'),
  m('lro', 'Lunar Reconnaissance Orbiter', 'NASA', '2009-06-18', undefined, [['moon', '2009-06-23', 'Global mapping']], 'Its laser altimeter made the relief map used in this app.'),
  m('sdo', 'Solar Dynamics Observatory', 'NASA', '2010-02-11', undefined, [['sun', '2010-04-21', 'Images the whole Sun every 12 seconds or so']], 'Watches the Sun from orbit around Earth.'),
  m('juno', 'Juno', 'NASA', '2011-08-05', undefined, [['jupiter', '2016-07-05', 'Polar orbit'], ['ganymede', '2021-06-07', 'Close flyby'], ['europa', '2022-09-29', 'Close flyby'], ['io', '2023-12-30', 'Close flybys']], 'Measures Jupiter’s gravity and magnetism to see deep inside.'),
  m('curiosity', 'Curiosity', 'NASA', '2011-11-26', undefined, [['mars', '2012-08-06', 'Rover in Gale crater']], 'Found that Mars once had conditions suitable for microbes.'),
  m('maven', 'MAVEN', 'NASA', '2013-11-18', '2025-12-06', [['mars', '2014-09-22', 'Orbiter studying the upper atmosphere']], 'Measured how the solar wind strips the atmosphere away. Contact was lost in December 2025.'),
  m('hayabusa2', 'Hayabusa2', 'JAXA', '2014-12-03', undefined, [['ryugu', '2018-06-27', 'Two samples collected']], 'After dropping its samples to Earth in 2020 it set off for another asteroid.'),
  m('osiris-rex', 'OSIRIS-REx', 'NASA', '2016-09-08', undefined, [['bennu', '2018-12-03', 'Sample collected in October 2020'], ['apophis', '2029', 'Planned rendezvous as OSIRIS-APEX']], 'Delivered its sample on 24 September 2023, then set off for a second asteroid.'),
  m('parker', 'Parker Solar Probe', 'NASA', '2018-08-12', undefined, [['venus', '2018-10-03', 'First of seven gravity assists'], ['sun', '2024-12-24', 'Passed 6.1 million km above the surface']], 'The fastest object made by people, at 692,000 km/h.'),
  m('bepicolombo', 'BepiColombo', 'ESA and JAXA', '2018-10-20', undefined, [['mercury', '2026-11-21', 'Captured into orbit after six flybys']], 'Carries two orbiters, one European and one Japanese. Science is due to begin in 2027.'),
  m('change-4', 'Chang’e 4', 'CNSA', '2018-12-07', undefined, [['moon', '2019-01-03', 'First landing on the far side']], 'Talks to Earth through a relay satellite beyond the Moon.'),
  m('insight', 'InSight', 'NASA', '2018-05-05', '2022-12-21', [['mars', '2018-11-26', 'Seismometer on the surface']], 'Marsquakes revealed the size of the planet’s molten core.'),
  m('solar-orbiter', 'Solar Orbiter', 'ESA and NASA', '2020-02-10', undefined, [['sun', '2025-03-23', 'First clear images of the Sun’s south pole']], 'Gradually tilts its orbit to look down on the poles.'),
  m('perseverance', 'Perseverance and Ingenuity', 'NASA', '2020-07-30', undefined, [['mars', '2021-02-18', 'Rover in Jezero crater']], 'Ingenuity made 72 flights before damage to its rotor ended them in January 2024.'),
  m('lucy', 'Lucy', 'NASA', '2021-10-16', undefined, [['jupiter', '2027-08-12', 'Planned first visit to Jupiter’s Trojan asteroids']], 'Its route passes eight or more asteroids.'),
  m('dart', 'DART', 'NASA', '2021-11-24', '2022-09-26', [['didymos', '2022-09-26', 'Struck the moon Dimorphos']], 'The first test of changing an asteroid’s motion.'),
  m('juice', 'JUICE', 'ESA', '2023-04-14', undefined, [['jupiter', '2031-07', 'Planned arrival'], ['ganymede', '2034-12', 'Planned orbit, the first of a moon other than ours']], 'Will study the icy moons Ganymede, Callisto and Europa.'),
  m('psyche', 'Psyche', 'NASA', '2023-10-13', undefined, [['psyche', '2029-08', 'Planned arrival']], 'Flies to a metal-rich asteroid.'),
  m('change-6', 'Chang’e 6', 'CNSA', '2024-05-03', '2024-06-25', [['moon', '2024-06-01', 'First samples from the far side']], 'Returned 1.9 kg from the South Pole–Aitken basin.'),
  m('hera', 'Hera', 'ESA', '2024-10-07', undefined, [['mars', '2025-03-12', 'Gravity assist'], ['didymos', '2026-11', 'Arrived to study the DART impact']], 'Maps the crater left by DART and weighs Dimorphos.'),
  m('europa-clipper', 'Europa Clipper', 'NASA', '2024-10-14', undefined, [['europa', '2030-04', 'Planned arrival at Jupiter, then about 50 flybys']], 'The largest spacecraft NASA has built for a planetary mission.'),
  m('tianwen-2', 'Tianwen-2', 'CNSA', '2025-05-28', undefined, [['kamo-oalewa', '2026-07', 'Sampled a small asteroid that keeps pace with Earth']], 'Its first sample was collected in December 2026 and is due on Earth in late 2027.'),
  m('artemis-2', 'Artemis II', 'NASA and CSA', '2026-04-01', '2026-04-10', [['moon', '2026-04-06', 'First crew to fly around the Moon since 1972']], 'Its four astronauts travelled farther from Earth than anyone before them.'),
]
export const missionsTo = (body: string) => MISSIONS.filter((x) => x.targets.some((t) => t.body === body))
