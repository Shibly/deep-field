# Meridian

A Solar System and planetarium that runs in the browser. Planets, 458 moons and nearly 4,900 asteroids and comets move along computed orbits, from 9,000 stars down to landing sites on the Moon.

## Run it

Needs Node 22.18 or later.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # type check, then a static site in dist/
npm run preview    # serve dist/
```

`dist/` is a plain static site. It calls no outside service while running, and can sit on any web host.

The 3D view uses WebGPU where the browser has it and WebGL 2 elsewhere. Add `?renderer=webgl` to the address to force WebGL 2.

## Test it

```sh
npm test                               # positions, rotation, events, data checks
npx playwright install chromium        # once
npm run test:e2e                       # every feature, on WebGPU and on WebGL 2
```

The unit tests compare positions with samples from JPL Horizons that were kept out of the fitting. The browser tests also fail on any console error or warning.

## Controls

| | |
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

## Where things live

| Folder | Holds |
|---|---|
| `src/ephemeris` | Positions, rotation, events and time. No drawing, no interface, SI units throughout |
| `src/data` | Facts, sources, validation, search, tours and the browser's stored copy of the data |
| `src/engine` | Camera, scale modes, materials, texture streaming and quality levels |
| `src/ui` | React interface |
| `src/workers` | Small-body motion and the event finder, off the main thread |
| `tools` | Scripts that fetch the sources and turn them into the files in `public` |

[docs/DATA.md](docs/DATA.md) covers sources, licences, reference frames, measured accuracy and known limits.
