# Deep Field

**Fly from a crater on the Moon to galaxies a billion light-years away, in a browser tab.**

Deep Field is a Solar System, a planetarium and a map of deep space in one. Every world, star and galaxy sits where measurements put it, for any date from 3000 BC to AD 5000. It draws with WebGPU, supports HDR screens, and calls no outside service while it runs.

The name comes from the Hubble Deep Field, the photograph that found thousands of galaxies in a patch of sky that looked empty.

![The Solar System, with the Milky Way behind it](docs/screenshots/solar-system.webp)

## Three views, one universe

### Solar System

The planets, 458 moons and nearly 4,900 asteroids and comets move along computed orbits. Fly through Saturn's rings, find the Apollo landing sites, follow the Voyagers, or switch to true scale and see how empty it all is.

| | |
|---|---|
| ![Saturn, its rings and moons](docs/screenshots/saturn.webp) | ![Earth from space](docs/screenshots/earth.webp) |

### Planetarium

The sky from any place on Earth, or from the surface of another world, at any time. It holds 870,000 stars, the constellations, and a Milky Way that sharpens as you zoom in, up to 32,768 pixels around the sky.

![The Milky Way over Greenwich](docs/screenshots/planetarium.webp)

### Deep Space

Leave the Milky Way and look back at it. There are 12,164 nebulae, clusters and galaxies to find, 915 of them with photographs from Hubble, ESO, NOIRLab and sky surveys. Another 35,600 galaxies show how matter is strung through space.

| | |
|---|---|
| ![The Milky Way from outside](docs/screenshots/milky-way.webp) | ![The Andromeda Galaxy](docs/screenshots/andromeda.webp) |
| ![The Orion Nebula](docs/screenshots/orion-nebula.webp) | ![The light theme, at Jupiter](docs/screenshots/light-theme.webp) |

## What else it does

- **Finds events.** Eclipses, transits, oppositions, close meetings and seasons for any year, each a click away from being watched.
- **Tells stories.** Twelve guided tours, from the rings of Saturn to the nearest galaxies.
- **Compares and measures.** Put worlds side by side, measure the distance between any two, or build a scale model of the Solar System.
- **Adapts.** Dark and light themes, layouts for phone, tablet and desktop, keyboard control, and picture quality that follows the device.
- **Rests.** A still picture is redrawn about ten times a second instead of at full speed, which spares the battery.
- **Says what it does not know.** Estimated and modelled values are tagged as such in the panels.

![Deep Field on a phone, in light and dark](docs/screenshots/phone.webp)

## Install and run

You need [Node.js](https://nodejs.org) 22.18 or later, and about 1 GB of free disk space.

```sh
git clone https://github.com/Shibly/deep-field.git
cd deep-field
npm install
npm run dev
```

Open <http://localhost:5173>. All maps, photographs and catalogues come with the repository, so there are no keys to set up and nothing more to download.

### Put it online

```sh
npm run build      # type check, then a static site in dist/
npm run preview    # serve dist/ on this computer
```

`dist/` is a plain static site of about 250 MB. Copy it to the root of any web host. Visitors load only the parts they look at.

### Browsers

Deep Field uses WebGPU where the browser has it and WebGL 2 elsewhere. Add `?renderer=webgl` to the address to force WebGL 2. Brighter-than-white light needs WebGPU and an HDR screen. If the picture stutters, choose a lower picture quality in Settings.

## Controls

| Input | Action |
|---|---|
| Drag, arrow keys | Turn |
| Wheel, pinch, `+` `-` | Zoom |
| Double-click, double-tap | Travel to what is under the pointer |
| `F` | Fly freely with `W` `A` `S` `D` |
| `Space` | Pause or resume time |
| `Home` | Back to the whole Solar System |
| `/` | Search |
| `H` | Hide the interface |
| `Esc` | Close, or leave a tour |

## How accurate is it?

Planet positions stay within 0.4 arcminutes between 1950 and 2050, as seen from the Sun. The tests compare them with samples from NASA's JPL Horizons that were kept out of the fitting, and fail if an error exceeds the figure the app shows.

Not everything is a measurement. The best known nebulae and galaxies are drawn larger than life until you zoom in, and their depth is invented. [docs/DATA.md](docs/DATA.md) lists every source, the measured accuracy and all known limits.

## For developers

Built with TypeScript, React, [three.js](https://threejs.org) and its shading language, Tailwind CSS and Vite.

```sh
npm test                           # positions, rotation, events and data checks
npx playwright install chromium    # once
npm run test:e2e                   # every feature, on WebGPU and on WebGL 2
```

The browser tests also fail on any console error or warning.

| Folder | Holds |
|---|---|
| `src/ephemeris` | Positions, rotation, events and time. No drawing, no interface, SI units throughout |
| `src/data` | Facts, sources, validation, search, tours and the browser's stored copy of the data |
| `src/engine` | Camera, scale modes, materials, texture streaming and quality levels |
| `src/ui` | React interface |
| `src/workers` | Small-body motion and the event finder, off the main thread |
| `tools` | Scripts that fetch the sources and turn them into the files in `public` |

## Credits and licences

Deep Field stands on open data from NASA, JPL, USGS, ESA, ESO, NOIRLab, the Sloan and DESI Legacy surveys, 2MASS, and the HYG, AT-HYG and OpenNGC catalogues. Each photograph shows its credit in the app.

These files keep their own licences, several of which are CC BY 4.0 or CC BY-SA 4.0. See [docs/DATA.md](docs/DATA.md#sources) before reusing them. The code has no licence yet, so ordinary copyright applies to it.
