/**
 * Downloads the NASA photographs shown in the information panels and records their official titles.
 * Usage: node tools/fetch-images.ts      Needs cwebp and ffmpeg.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PICKS: Record<string, string[]> = {
  sun: ['GSFC_20171208_Archive_e001978', 'GSFC_20171208_Archive_e000963'], mercury: ['PIA16853', 'PIA15162'], venus: ['PIA23791', 'PIA00104'],
  earth: ['GSFC_20171208_Archive_e001386', 'GSFC_20171208_Archive_e001593'], moon: ['GSFC_20171208_Archive_e001861', 'as17-152-23272'],
  mars: ['PIA00407', 'PIA00300', 'PIA24921'], phobos: ['PIA10368'], deimos: ['PIA11826'], jupiter: ['PIA22946', 'PIA00022'], io: ['PIA02308', 'PIA00703'], europa: ['PIA19048', 'PIA01295'],
  ganymede: ['PIA24681', 'PIA00716'], callisto: ['PIA03456'], saturn: ['PIA17172', 'PIA14934'], titan: ['PIA07232', 'PIA02147'], enceladus: ['PIA07758', 'PIA06254'], mimas: ['PIA12570'], tethys: ['PIA07738'],
  dione: ['PIA07748'], rhea: ['PIA07763'], iapetus: ['PIA11690'], hyperion: ['PIA07740'], phoebe: ['PIA06064'], uranus: ['PIA18182', 'PIA00346'], miranda: ['PIA18185'], ariel: ['PIA01534'], umbriel: ['PIA00040'],
  titania: ['PIA00036'], oberon: ['PIA00034'], neptune: ['PIA01492', 'PIA00052'], triton: ['PIA00317'], pluto: ['PIA19857', 'PIA19952'], charon: ['PIA19968'], ceres: ['PIA21078', 'PIA19562'], vesta: ['PIA15678', 'PIA14778'],
  eros: ['PIA02467'], ida: ['PIA00069'], 'tempel-1': ['PIA02142'], pan: ['PIA21436'], prometheus: ['PIA12593'], bennu: ['PIA23555'],
  'dso:NGC 1952': ['GSFC_20171208_Archive_e002159'], 'dso:NGC 6523': ['GSFC_20171208_Archive_e001955'], 'dso:NGC 6611': ['PIA25433'], 'dso:NGC 6853': ['PIA14417'], 'dso:NGC 224': ['PIA04921', 'PIA08787'], 'dso:NGC 598': ['PIA11970'],
  'dso:NGC 1976': ['PIA01322'], 'dso:Mel022': ['PIA09263'], 'dso:NGC 5194': ['PIA04230'], 'dso:NGC 6720': ['GSFC_20171208_Archive_e001464'], 'dso:NGC 3031': ['PIA09579'], 'dso:NGC 3034': ['PIA13454'], 'dso:NGC 5236': ['GSFC_20171208_Archive_e001262'],
  'dso:NGC 4594': ['PIA15226'], 'dso:NGC 4258': ['GSFC_20171208_Archive_e001558'], 'dso:NGC 4486': ['PIA23122'], 'dso:NGC 5139': ['PIA10372'], 'dso:NGC 7293': ['PIA18164'], 'dso:NGC 3372': ['GSFC_20171208_Archive_e002075'],
  'dso:NGC 2237': ['PIA13126'], 'dso:NGC 6543': ['GSFC_20171208_Archive_e002155'], 'dso:NGC 7000': ['PIA13845'], 'dso:NGC 253': ['PIA13440'], 'dso:NGC 5128': ['PIA04624'], 'dso:NGC 6514': ['PIA07226'], 'dso:NGC 6656': ['PIA04202'], 'dso:NGC 2070': ['PIA23647'],
  'dso:NGC 104': ['GSFC_20171208_Archive_e000722'], 'dso:IC 434': ['PIA16008'], 'dso:NGC 6618': ['PIA23409'], 'dso:NGC 292': ['PIA13124'],
}
/** The archive lists this one without a title. */
/** Pictures published with a wide blank border. */
const CROP: Record<string, string> = { PIA07232: 'crop=312:624:117:34' }
const TITLES: Record<string, string> = { PIA01492: 'Neptune full disk view', PIA15162: 'Mercury globe from MESSENGER' }
const OUT = fileURLToPath(new URL('../public/images/', import.meta.url)), CACHE = fileURLToPath(new URL('./cache/images/', import.meta.url))
mkdirSync(OUT, { recursive: true }); mkdirSync(CACHE, { recursive: true })
const result: Record<string, { id: string; title: string; credit: string; w: number; h: number }[]> = {}

for (const [body, ids] of Object.entries(PICKS)) {
  const got = await Promise.all(ids.map(async (id) => {
    try {
      const meta = `${CACHE}${id}.json`
      if (!existsSync(meta)) {
        const j = await (await fetch(`https://images-api.nasa.gov/search?${new URLSearchParams({ nasa_id: id })}`, { signal: AbortSignal.timeout(25_000) })).json()
        const item = j.collection.items[0]
        if (!item) { console.log('MISSING', body, id); return null }
        const d = item.data[0]
        const pics = item.links.filter((l: { render?: string }) => l.render === 'image')
        const pic = pics.find((l: { href: string }) => /~medium/.test(l.href)) ?? pics.find((l: { href: string }) => /~large|~small/.test(l.href)) ?? pics[0]
        const buf = Buffer.from(await (await fetch(pic.href.replace('http:', 'https:'), { signal: AbortSignal.timeout(40_000) })).arrayBuffer())
        writeFileSync(`${CACHE}${id}.jpg`, buf)
        writeFileSync(meta, JSON.stringify({ title: d.title, credit: d.secondary_creator ?? d.photographer ?? `NASA/${d.center}` }))
      }
      const m = JSON.parse(readFileSync(meta, 'utf8'))
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${CACHE}${id}.jpg`, '-vf', `${CROP[id] ? `${CROP[id]},` : ''}scale='min(860,iw)':-2`, `${CACHE}${id}.png`])
      execFileSync('cwebp', ['-quiet', '-q', '80', `${CACHE}${id}.png`, '-o', `${OUT}${id}.webp`])
      const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', `${CACHE}${id}.png`]).toString().trim().split(',').map(Number)
      console.log(body, id, '|', m.title, '|', m.credit, w, h)
      return { id, title: TITLES[id] ?? m.title, credit: m.credit, w, h }
    } catch (e) { console.log('FAILED', body, id, String(e).slice(0, 120)); return null }
  }))
  result[body] = got.filter((x) => x !== null)
}
writeFileSync(new URL('../src/data/generated/images.json', import.meta.url), JSON.stringify(result, null, 1))
