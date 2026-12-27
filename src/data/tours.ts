import type { ScaleMode } from '../engine/scale.ts'
import type { Mode, Place, Settings } from '../state/store.ts'

/** What the camera, clock and layers do at one stop of a tour. Anything left out stays as it was. */
export interface Shot {
  /** Body, "body/place", star or deep-sky object to look at. Without it the whole system is shown. */
  at?: string
  /** For the whole system: how far out the picture reaches, in au. */
  wide?: number
  /** Distance in radii of the body, and camera angles in degrees. `turn` is measured from the sunlit side. */
  distance?: number
  pitch?: number
  turn?: number
  /** Height in degrees above the planet's own equator and rings, on the sunlit side. Replaces `pitch`. */
  tilt?: number
  /** Takes the clouds or haze away. */
  bare?: boolean
  /** Looks across the line to this second body, so both are in view. */
  beside?: string
  /** Looks from the direction of this body. */
  from?: string
  mode?: Mode
  scale?: ScaleMode
  date?: string
  /** Simulated seconds per second. Zero holds time still. */
  rate?: number
  layers?: Partial<Settings>
  /** What carries the marker, when it is not the thing looked at. */
  mark?: string | null
  /** For the night sky: where to stand and how wide to look, in degrees. */
  place?: Place
  fov?: number
}
export interface Stop { title: string; text: string; shot: Shot }
export interface Tour { id: string; name: string; /** Body or photograph that stands for it in the list. */ face: string; stops: Stop[] }

const HOUR = 3600, DAY = 86_400, WEEK = 604_800, MONTH = 2_629_746
const quiet: Partial<Settings> = { smallBodies: false, moonOrbits: false }

export const TOURS: Tour[] = [
  {
    id: 'planets', name: 'From the Sun to Neptune', face: 'neptune', stops: [
      { title: 'One star, eight planets', text: 'Everything here circles the Sun in the same direction and on nearly the same flat plane. We will go outward, one planet at a time.', shot: { wide: 32, scale: 'cinematic', rate: WEEK, pitch: 26 } },
      { title: 'The Sun', text: 'It holds 99.8 percent of all the mass in the Solar System. The dark spots are places where strong magnetic fields hold heat back. Some of them are wider than Earth.', shot: { at: 'sun', distance: 3.6, rate: HOUR } },
      { title: 'Mercury', text: 'The smallest planet and the fastest, once around in 88 days. With almost no air to hold warmth, its ground swings from about 430 °C by day to −173 °C at night.', shot: { at: 'mercury', distance: 3.6, rate: HOUR } },
      { title: 'Venus', text: 'Nearly the size of Earth, but under a crushing blanket of carbon dioxide. The ground is about 464 °C everywhere, day and night. It also spins backwards.', shot: { at: 'venus', distance: 3.6, rate: HOUR } },
      { title: 'Earth', text: 'The only place known to have life, and the only planet with oceans on its surface. City lights mark the night side.', shot: { at: 'earth', distance: 3.4, turn: 78, rate: 600 } },
      { title: 'Mars', text: 'A cold desert half as wide as Earth. The dark scar near the equator is Valles Marineris, a canyon system more than 4,000 km long.', shot: { at: 'mars/valles-marineris', rate: 60 } },
      { title: 'Jupiter', text: 'More than twice the mass of all the other planets together. It turns once in under ten hours, which stretches its clouds into bands.', shot: { at: 'jupiter', distance: 4.2, rate: 1800 } },
      { title: 'Saturn', text: 'Less dense than water, and circled by rings of nearly pure water ice. They span about 280,000 km and are typically only some 10 metres thick.', shot: { at: 'saturn', distance: 6, tilt: 18, rate: 1800 } },
      { title: 'Uranus', text: 'Something tipped it on its side, probably a great collision long ago. Each pole gets about 42 years of sunlight and then 42 of dark.', shot: { at: 'uranus', distance: 5, rate: 1800 } },
      { title: 'Neptune', text: 'Thirty times farther from the Sun than Earth, with the fastest winds measured on any planet, about 2,000 km/h. One trip around takes 165 years.', shot: { at: 'neptune', distance: 4.4, rate: 1800 } },
    ],
  },
  {
    id: 'jupiter-moons', name: 'The moons of Jupiter', face: 'io', stops: [
      { title: 'A small solar system', text: 'Jupiter has more than a hundred known moons. Four of them are worlds in their own right, bright enough to see from Earth with binoculars.', shot: { at: 'jupiter', distance: 20, pitch: 16, rate: 21_600, mark: null } },
      { title: 'Io', text: 'The most volcanic world known. Jupiter and the other moons squeeze it again and again, and that keeps its inside molten. The yellow is sulphur.', shot: { at: 'io', distance: 3.6, rate: 600 } },
      { title: 'Pele', text: 'A red ring more than 1,000 km wide, painted by sulphur falling from one volcano’s plume.', shot: { at: 'io/pele', date: '2026-12-28T11:00:00Z', rate: 1 } },
      { title: 'Europa', text: 'A smooth shell of ice, crossed by cracks. Beneath it there is very likely an ocean with more water than all of Earth’s. Europa Clipper is on its way to look closer.', shot: { at: 'europa', distance: 3.4, rate: 600 } },
      { title: 'Ganymede', text: 'The largest moon in the Solar System, wider than Mercury, and the only one known to make its own magnetic field.', shot: { at: 'ganymede', distance: 3.4, rate: 600 } },
      { title: 'Callisto', text: 'Its surface has hardly changed in four billion years. This is Valhalla, an old impact whose rings reach out 1,900 km from the centre.', shot: { at: 'callisto/valhalla', date: '2027-01-05T06:00:00Z', rate: 1 } },
      { title: 'A dance in step', text: 'Watch the inner three. For each trip Ganymede makes, Europa makes two and Io makes four. That rhythm keeps their orbits slightly stretched, which is what heats Io.', shot: { at: 'jupiter', distance: 24, pitch: 62, rate: 43_200, mark: null } },
    ],
  },
  {
    id: 'saturn-rings', name: 'The rings of Saturn', face: 'saturn', stops: [
      { title: 'A broad, thin sheet', text: 'The main rings are wide enough to fill most of the gap between Earth and the Moon. To be as thin for its width, a sheet of paper would have to be about 3 km across.', shot: { at: 'saturn', distance: 5.6, tilt: 26, rate: 600 } },
      { title: 'The Cassini Division', text: 'The dark gap is 4,800 km wide. A piece of ice at its inner edge would circle twice for each orbit of the moon Mimas, and that repeated pull cleared it.', shot: { at: 'saturn', distance: 3.9, tilt: 42, turn: 40, rate: 600 } },
      { title: 'Edge on', text: 'From the side they all but vanish. Earth passes through this plane about every 15 years. It last did so in March 2025.', shot: { at: 'saturn', distance: 5.4, tilt: 0.3, turn: 30, rate: 600 } },
      { title: 'Shadows', text: 'The rings darken the planet, and the planet darkens the rings. The sharp black edge is where the ring pieces pass into night, about two hours for a piece in the bright B ring.', shot: { at: 'saturn', distance: 5, tilt: 24, turn: 112, rate: 600 } },
      { title: 'Among the pieces', text: 'Up close the rings are countless lumps of ice, from grains to boulders the size of a house. Each is a tiny moon on its own orbit. The pieces here are an artist’s model based on measured sizes.', shot: { at: 'saturn-rings', distance: 26, pitch: 17, rate: 1 } },
      { title: 'Enceladus', text: 'This moon makes a ring of its own. Water from a hidden ocean sprays out through cracks at its south pole, freezes, and spreads into the faint outer E ring.', shot: { at: 'enceladus/tiger-stripes', rate: 1 } },
      { title: 'Not forever', text: 'Ring ice rains down onto Saturn all the time. At the measured rate the rings could be gone within a few hundred million years. How old they are is still argued over.', shot: { at: 'saturn', distance: 7, tilt: 12, turn: 60, rate: 600 } },
    ],
  },
  {
    id: 'pluto', name: 'Travel to Pluto', face: 'pluto', stops: [
      { title: 'Leaving Earth', text: 'New Horizons left on 19 January 2006, the fastest launch from Earth ever made. It passed the orbit of the Moon in nine hours. Apollo needed three days.', shot: { wide: 3, scale: 'cinematic', date: '2006-02-20', rate: WEEK, mark: 'new-horizons', layers: { smallNames: true, smallBodies: false } } },
      { title: 'A push from Jupiter', text: 'Thirteen months later it swung past Jupiter. The planet’s gravity added about 14,000 km/h and cut three years from the trip.', shot: { wide: 7, date: '2006-12-20', rate: WEEK, mark: 'new-horizons', layers: { smallNames: true, smallBodies: false } } },
      { title: 'The long quiet', text: 'Eight years of empty space followed. The craft slept for most of them and was woken for a check each year. Here one second is about four months.', shot: { wide: 34, date: '2008-01-01', rate: 4 * MONTH, mark: 'new-horizons', layers: { smallNames: true, smallBodies: false } } },
      { title: 'Pluto, 14 July 2015', text: 'After nine and a half years it passed 12,500 km above the surface, moving at about 50,000 km/h. The closest hours were over in a single day.', shot: { at: 'pluto', distance: 4, date: '2015-07-14T11:49:00Z', rate: 600 } },
      { title: 'Sputnik Planitia', text: 'The bright plain is a glacier of frozen nitrogen, slowly churning from below. It has no craters at all, so its surface must be young.', shot: { at: 'pluto/sputnik-planitia', rate: 1 } },
      { title: 'Two worlds, one centre', text: 'Charon is half as wide as Pluto. They always show each other the same face, and both circle a point in the empty space between them.', shot: { at: 'pluto', beside: 'charon', distance: 15, pitch: 14, rate: 43_200, mark: null } },
      { title: 'Farther on', text: 'On New Year’s Day 2019 it flew past Arrokoth, two lobes that touched gently more than four billion years ago. It is still the most distant thing ever visited.', shot: { at: 'arrokoth', distance: 5, turn: 14, pitch: 34, date: '2019-01-01T05:33:00Z', rate: 600 } },
    ],
  },
  {
    id: 'earth-moon', name: 'Earth and the Moon', face: 'moon', stops: [
      { title: 'How far apart they are', text: 'These are the real sizes and the real distance. Thirty Earths would fit in the gap. Light crosses it in 1.3 seconds.', shot: { at: 'earth', beside: 'moon', distance: 150, pitch: 8, scale: 'scientific', rate: HOUR, mark: null, layers: { ...quiet, moonOrbits: true } } },
      { title: 'A tilted planet', text: 'Earth leans by 23.4 degrees and keeps pointing the same way all year. In June the north leans toward the Sun, in December the south does. That is what makes seasons, not distance.', shot: { at: 'earth', distance: 4.4, turn: 90, pitch: 4, scale: 'cinematic', date: '2026-06-21T08:00:00Z', rate: HOUR, layers: { axes: true } } },
      { title: 'One face', text: 'The Moon turns once in the time it takes to go around us, so we always see the same side. This is that side, as it stands toward Earth.', shot: { at: 'moon', from: 'earth', distance: 3.8, date: '2026-07-29T14:00:00Z', rate: 1800 } },
      { title: 'The far side', text: 'Nobody had seen it until 1959. It has a thicker crust and almost none of the dark lava plains. In 2024 Chang’e 6 brought back the first samples of it.', shot: { at: 'moon/south-pole-aitken-basin', date: '2026-07-09T12:00:00Z', rate: 60 } },
      { title: 'Tranquility Base', text: 'Neil Armstrong and Buzz Aldrin landed here on 20 July 1969. Twelve people have walked on the Moon so far.', shot: { at: 'moon/tranquility-base', date: '2026-07-20T22:00:00Z', rate: 1 } },
      { title: 'A shadow on Earth', text: 'The Moon is 400 times narrower than the Sun and nearly 400 times closer, so now and then it hides it exactly. On 2 August 2027 its shadow crosses Spain and North Africa.', shot: { at: 'earth', from: 'sun', distance: 3, date: '2027-08-02T09:20:00Z', rate: 300 } },
      { title: 'Inside the shadow', text: 'Near Luxor that eclipse is total for more than six minutes. For that time the Sun’s faint outer air can be seen by eye.', shot: { mode: 'sky', at: 'sun', fov: 5, date: '2027-08-02T10:03:30Z', rate: 1, place: { body: 'earth', lat: 25.5, lon: 33.2, name: 'Near Luxor' } } },
    ],
  },
  {
    id: 'scale', name: 'How big it really is', face: 'earth', stops: [
      { title: 'This picture is not to scale', text: 'If it were, you would see nothing but the Sun. So planets are drawn far too large and the gaps between them are squeezed. Now watch what happens when we stop pretending.', shot: { wide: 32, scale: 'cinematic', rate: 0, layers: quiet } },
      { title: 'True scale', text: 'Nothing has been removed. The planets are all here at their real size and distance, too small to see. The lines only show where to look.', shot: { wide: 32, scale: 'scientific', rate: 0, layers: quiet } },
      { title: 'The Sun', text: 'Side by side, 109 Earths would reach across it. If it were a ball one metre wide, Earth would be a 9 mm bead a little over 100 metres away.', shot: { at: 'sun', distance: 4.2, scale: 'scientific', rate: 0, layers: quiet } },
      { title: 'Earth', text: 'Light from the Sun takes 8 minutes and 19 seconds to get here. An airliner at 900 km/h would need about 19 years.', shot: { at: 'earth', distance: 3.6, scale: 'scientific', rate: 60, layers: quiet } },
      { title: 'As far as people have gone', text: 'Nobody has travelled farther than just past the Moon. Every step beyond it so far has been taken by a machine.', shot: { at: 'earth', beside: 'moon', distance: 150, pitch: 8, scale: 'scientific', rate: 0, mark: 'moon', layers: { ...quiet, moonOrbits: true } } },
      { title: 'Jupiter', text: 'Eleven Earths would fit across it. Sunlight has been travelling for about 43 minutes when it arrives.', shot: { at: 'jupiter', distance: 4, scale: 'scientific', rate: 600, layers: quiet } },
      { title: 'Neptune', text: 'Sunlight takes a little over four hours. With the Sun as a one-metre ball, Neptune would be 36 mm wide and more than 3 km away.', shot: { at: 'neptune', distance: 9, turn: 140, scale: 'scientific', rate: 600, layers: quiet } },
      { title: 'Voyager 1', text: 'Launched in 1977, it is the farthest thing people have made. Late in 2026 its radio signals began to need a full day to reach us.', shot: { wide: 235, scale: 'scientific', date: '2026-12-27', rate: 0, mark: 'voyager-1', beside: 'voyager-1', pitch: 12, layers: { ...quiet, smallNames: true } } },
      { title: 'The next star', text: 'Proxima Centauri is 4.2 light-years away. At its present speed Voyager 1 would need more than 70,000 years to go as far.', shot: { mode: 'deep', at: 'star:70890', distance: 0.8 } },
    ],
  },
  {
    id: 'extremes', name: 'The most extreme planets', face: 'venus', stops: [
      { title: 'Hottest: Venus', text: 'About 464 °C on average. Mercury is closer to the Sun, but Venus has air ninety times heavier than ours that lets little heat escape. This is the ground beneath the clouds, mapped by radar.', shot: { at: 'venus/maat-mons', scale: 'cinematic', rate: 60, bare: true } },
      { title: 'Widest swing: Mercury', text: 'From about 430 °C at noon to −173 °C before dawn. The change is slow, because one day there, sunrise to sunrise, lasts 176 of ours.', shot: { at: 'mercury', distance: 3.4, turn: 75, rate: 21_600 } },
      { title: 'Largest: Jupiter', text: 'It would hold more than 1,300 Earths. It also has the shortest day of any planet, 9 hours and 56 minutes. The Great Red Spot alone is wider than Earth.', shot: { at: 'jupiter', distance: 3.4, rate: 1800 } },
      { title: 'Lightest for its size: Saturn', text: 'A cubic metre of it averages 687 kg. Water is 1,000. Given a big enough ocean, it would float.', shot: { at: 'saturn', distance: 5.6, tilt: 16, rate: 600 } },
      { title: 'Most tilted: Uranus', text: 'Its axis leans by 98 degrees, so it rolls along its orbit like a ball. The line shows the axis.', shot: { at: 'uranus', distance: 5, rate: 1800, layers: { axes: true } } },
      { title: 'Windiest: Neptune', text: 'Winds of about 2,000 km/h, faster than sound in our air. Where the energy comes from is not fully understood, since sunlight there is 900 times weaker than here.', shot: { at: 'neptune', distance: 3.6, rate: 1800 } },
      { title: 'Tallest: Olympus Mons', text: 'This volcano on Mars rises about 22 km above the plain around it, two and a half times the height of Everest above the sea. It is about 600 km across.', shot: { at: 'mars/olympus-mons', date: '2026-12-28T07:40:00Z', rate: 1 } },
    ],
  },
  {
    id: 'formation', name: 'How the planets formed', face: 'uranus', stops: [
      { title: 'The clue in the orbits', text: 'Every planet goes the same way around, on orbits within seven degrees of ours. They formed together, 4.6 billion years ago, inside one flat spinning disc of gas and dust.', shot: { wide: 32, pitch: 5, scale: 'cinematic', rate: 2 * WEEK, layers: quiet } },
      { title: 'Almost all of it fell in', text: 'A cloud of gas collapsed under its own weight, and most of it became the Sun. The planets were made from what was left, about one part in 750.', shot: { at: 'sun', distance: 4, rate: HOUR } },
      { title: 'Rock near the fire', text: 'Close in, only metal and rock could stay solid. Grains stuck, became boulders, then worlds. There was little of such material, so the inner planets are small.', shot: { wide: 1.9, pitch: 34, rate: DAY * 2, layers: quiet } },
      { title: 'The crash that made the Moon', text: 'Late in the building, something about the size of Mars most likely struck the young Earth. The Moon came together from the debris. Its rocks match Earth’s mantle closely.', shot: { at: 'moon', turn: 50, distance: 4, rate: 600 } },
      { title: 'Ice makes giants', text: 'Farther out it was cold enough for ice, and there was far more to build with. Jupiter grew quickly and swept up hydrogen and helium before the gas was gone, within a few million years.', shot: { at: 'jupiter', distance: 4.4, rate: 1800 } },
      { title: 'A planet that never was', text: 'Jupiter’s pull stirred up the ground next door, so nothing there could finish growing. All the asteroids together weigh about 3 percent of the Moon.', shot: { wide: 4.4, pitch: 38, rate: WEEK, layers: { smallBodies: true } } },
      { title: 'Neptune moved', text: 'The giants did not stay where they formed. As Neptune drifted outward it caught Pluto and many others in step with it, three of its orbits to two of theirs. They still keep that beat.', shot: { wide: 40, pitch: 40, rate: 12 * MONTH, mark: 'pluto', layers: { smallBodies: true } } },
      { title: 'Leftovers', text: 'Comets are pieces that never joined a planet, kept frozen since the start. That is why spacecraft visit them. This one is 67P, where Philae landed in 2014.', shot: { at: 'churyumov-gerasimenko', distance: 7, turn: 25, date: '2015-08-13', rate: 600 } },
    ],
  },
  {
    id: 'history', name: 'How people worked it out', face: 'jupiter', stops: [
      { title: '1609: orbits are not circles', text: 'Johannes Kepler fought with the path of Mars for years. It fitted only when he gave up circles for an ellipse, with the Sun off to one side. The marks show the closest and farthest points.', shot: { wide: 1.75, scale: 'cinematic', pitch: 62, date: '1609-06-01', rate: WEEK, mark: 'mars', layers: { orbitDetails: true, smallBodies: false } } },
      { title: '1610: moons around another planet', text: 'On 7 January Galileo saw three small stars beside Jupiter, two on one side and one on the other. They moved from night to night. Here is Jupiter on that evening, seen from Earth. Not everything circles us.', shot: { at: 'jupiter', from: 'earth', distance: 64, scale: 'scientific', date: '1610-01-07T17:30:00Z', rate: 7200, mark: null, layers: { ...quiet, planetOrbits: false } } },
      { title: '1610: Venus has phases', text: 'Late that year he saw Venus shrink from a full disc toward a crescent. That can only happen if it goes around the Sun. This is the view from Earth in December.', shot: { at: 'venus', from: 'earth', distance: 4.6, scale: 'cinematic', date: '1610-12-05T17:00:00Z', rate: DAY } },
      { title: '1676: light takes time', text: 'Ole Rømer noticed that eclipses of Io ran late when Jupiter was far from Earth. The light had farther to come. It was the first evidence that light has a speed.', shot: { at: 'jupiter', distance: 13, pitch: 5, turn: 24, date: '1676-11-09T12:00:00Z', rate: 7200, mark: 'io' } },
      { title: '1769: measuring the distance', text: 'On 3 June Venus crossed the face of the Sun. Observers from Tahiti to the Arctic timed it, among them James Cook’s crew. The small differences gave the distance to the Sun to within a few percent.', shot: { mode: 'sky', at: 'sun', fov: 1.1, date: '1769-06-03T20:30:00Z', rate: 600, place: { body: 'earth', lat: -17.5, lon: -149.5, name: 'Tahiti' } } },
      { title: '1781: a new planet', text: 'William Herschel was mapping stars from his garden in Bath when he found one that was a disc, and moved. Uranus doubled the size of the known Solar System.', shot: { at: 'uranus', distance: 5, date: '1781-03-13T21:00:00Z', rate: 1800 } },
      { title: '1846: found with a pencil', text: 'Uranus kept straying from its path. Urbain Le Verrier worked out where an unseen planet had to be. On 23 September Johann Galle pointed a telescope there and found Neptune within one degree.', shot: { wide: 36, pitch: 48, date: '1846-09-23T22:00:00Z', rate: WEEK, mark: 'neptune', layers: { smallBodies: false } } },
      { title: '1915: Mercury and Einstein', text: 'Mercury’s orbit turns by 43 arcseconds a century more than Newton’s laws allow. Einstein’s new theory of gravity gave exactly that number.', shot: { wide: 0.72, pitch: 58, date: '1915-11-18', rate: DAY, mark: 'mercury', layers: { orbitDetails: true, smallBodies: false } } },
      { title: '1930: Pluto', text: 'Clyde Tombaugh compared photographs taken nights apart until one faint dot jumped. Pluto was called a planet until 2006, when it turned out to be one of many.', shot: { wide: 42, pitch: 48, date: '1930-02-18T20:00:00Z', rate: MONTH, mark: 'pluto', layers: { smallBodies: true } } },
    ],
  },
  {
    id: 'landings', name: 'Where our machines have been', face: 'mars', stops: [
      { title: 'The Moon, 1969', text: 'Apollo 11 landed on the Sea of Tranquility on 20 July. The Sun was low that day, chosen so that shadows would show the rocks.', shot: { at: 'moon/tranquility-base', scale: 'cinematic', date: '1969-07-20T20:17:00Z', rate: 1 } },
      { title: 'Venus, 1975 to 1982', text: 'Soviet Venera landers sent back the only pictures from the ground. The toughest lasted 127 minutes in the heat. This is the radar map of the surface.', shot: { at: 'venus', distance: 3, rate: 1, date: '1982-03-01', bare: true } },
      { title: 'Neptune, 1989', text: 'Voyager 2 is still the only craft to have visited Uranus or Neptune. It skimmed past on 25 August, twelve years after launch.', shot: { at: 'neptune', distance: 3.6, turn: 70, date: '1989-08-25T04:00:00Z', rate: 600 } },
      { title: 'Titan, 2005', text: 'Huygens fell through orange haze for two and a half hours on 14 January and landed on a damp plain scattered with pebbles of ice. This is the ground beneath the haze. No landing has been made farther away.', shot: { at: 'titan/huygens-landing-site', date: '2005-01-14T12:43:00Z', rate: 1, layers: { atmospheres: false } } },
      { title: 'A comet, 2014', text: 'Rosetta flew beside comet 67P for two years. Its lander Philae bounced twice on 12 November before coming to rest under a cliff.', shot: { at: 'churyumov-gerasimenko', distance: 26, turn: 40, date: '2015-08-13', rate: 600 } },
      { title: 'Mars, 2021', text: 'Perseverance landed in Jezero, a crater that once held a lake. It has been filling tubes with rock for a later trip home. Its helicopter Ingenuity flew 72 times.', shot: { at: 'mars/jezero-crater', date: '2021-02-18T20:55:00Z', rate: 1 } },
      { title: 'Between the stars', text: 'Both Voyagers have left the bubble of the solar wind, in 2012 and 2018. Each carries a golden record with greetings in 55 languages.', shot: { wide: 235, pitch: 12, beside: 'voyager-1', date: '2026-12-27', rate: 0, mark: 'voyager-1', layers: { smallBodies: false, smallNames: true } } },
    ],
  },
  {
    id: 'beyond', name: 'From here to the next galaxy', face: 'photo:dso:NGC 1976', stops: [
      { title: 'The Sun is a star', text: 'Step back a few light-years and it becomes one point among many. The ring is ten light-years from it.', shot: { mode: 'deep', at: 'sun', distance: 9 } },
      { title: 'Sirius', text: 'The brightest star in our night sky, partly because it is close, 8.6 light-years. A white dwarf, the ember of a dead star, circles it.', shot: { mode: 'deep', at: 'star:32349', distance: 1.6 } },
      { title: 'The Pleiades', text: 'A family of stars about 440 light-years away, born together around 100 million years ago. When dinosaurs walked the Earth, these had only just lit.', shot: { mode: 'deep', at: 'dso:Mel022' } },
      { title: 'The Orion Nebula', text: 'A cloud where stars are forming now, about 1,350 light-years away and visible to the eye as a smudge in Orion’s sword. From Earth it looks as in this photograph. Its depth is a guess.', shot: { mode: 'deep', at: 'dso:NGC 1976' } },
      { title: 'The Milky Way', text: 'Our galaxy from outside, which nobody has seen. This is a model, with arms placed where young stars have been measured. The Sun is about 26,700 light-years from the centre.', shot: { mode: 'deep', at: 'dso:galaxy' } },
      { title: 'Andromeda', text: 'The nearest large galaxy, 2.5 million light-years away. The light arriving from it tonight set out before there were people. On a dark night you can see it with no telescope.', shot: { mode: 'deep', at: 'dso:NGC 224' } },
    ],
  },
  {
    id: 'galaxies', name: 'Out among the galaxies', face: 'photo:dso:NGC 5194', stops: [
      { title: 'The Large Magellanic Cloud', text: 'A small galaxy beside ours, about 160,000 light-years away. People in the southern hemisphere see it with no telescope. The brightest pink patch is the Tarantula Nebula, where very heavy stars are forming.', shot: { mode: 'deep', at: 'dso:ESO056-115' } },
      { title: 'The Whirlpool', text: 'A spiral like our own, seen from above. The pink knots are clouds where stars are being born, lined up along the arms. A smaller galaxy is passing and pulls on them.', shot: { mode: 'deep', at: 'dso:NGC 5194' } },
      { title: 'The Sombrero', text: 'We see this one almost from the side. The dark line is a ring of dust in front of a great ball of old stars.', shot: { mode: 'deep', at: 'dso:NGC 4594' } },
      { title: 'Virgo A', text: 'A giant ball of old stars in the middle of the Virgo Cluster. The black hole at its centre holds about 6.5 billion times the mass of the Sun. In 2019 it became the first ever to have its picture taken.', shot: { mode: 'deep', at: 'dso:NGC 4486' } },
      { title: 'The cosmic web', text: 'Every point is a galaxy whose distance has been measured from its redshift, about 43,000 in all. They gather in walls and threads with great gaps between. Dark matter holds this pattern together.', shot: { mode: 'deep', at: 'dso:galaxy', distance: 1.5e8 } },
    ],
  },
]
