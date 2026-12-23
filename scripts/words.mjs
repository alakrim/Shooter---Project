// Every English sentence the game can show, and what es.js and pt.js lack.
//   node scripts/words.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { duties, mission, missions, ranks, sections, task } from '../src/campaign.js'
import { gear, weapons } from '../src/arsenal.js'
import { codex } from '../src/lore.js'
import { es } from '../src/words/es.js'
import { pt } from '../src/words/pt.js'
import { notes } from '../src/cellar/notes.js'
import { arms, called } from '../src/cellar/arms.js'
import { bottles } from '../src/cellar/trade.js'
import * as plan from '../src/cellar/plan.js'
import { maps } from '../src/cellar/kept.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')
const plain = (text) => text.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1')
const sources = readdirSync(root + 'src', { recursive: true })
  .map((f) => 'src/' + f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.js') && !f.startsWith('src/words'))

export function keys() {
  const out = new Map()
  const add = (key, from) => key && !out.has(key) && out.set(key, from)
  // Sentences written where they are used: t('…'), later('…') and the page.
  for (const file of sources)
    for (const m of read(file).matchAll(/(?<![\w.$])(?:t|later)\(\s*(?:'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)")/g)) add(plain(m[1] ?? m[2]), file)
  for (const m of read('index.html').matchAll(/data-t(?:-label)?="([^"]*)"/g)) add(m[1], 'index.html')
  // Sentences that live in data.
  for (const m of missions) (add(m.name, 'missions'), add(m.brief, 'missions'), add(task(m), 'tasks'))
  // The nights after the story, every kind of them.
  for (let n = 0; n < 16; n++) add(task(mission({ chapter: missions.length + n })), 'tasks')
  for (const r of ranks) add(r.name, 'ranks')
  for (const name of [...sections, ...duties]) add(name, 'company')
  for (const w of weapons) for (const k of [w.name, w.origin, w.detail]) add(k, 'arsenal')
  for (const g of gear) (add(g.name, 'kit'), add(g.detail, 'kit'))
  for (const e of codex) for (const k of [e.title, ...e.text]) add(k, 'papers')
  // Under the mill.
  for (const k of Object.values(notes).flat()) add(k, 'cellar notes')
  for (const [id, a] of Object.entries(arms)) (add(a.name, 'cellar arms'), add(called(id), 'cellar arms'))
  for (const b of Object.values(bottles)) (add(b.name, 'cellar bottles'), add(b.does, 'cellar bottles'))
  for (const id of plan.names) {
    plan.use(id)
    for (const r of plan.rooms) add(r.at, id)
  }
  plan.use(plan.names[0])
  for (const m of maps) add(m.name, 'cellar maps')
  // The rest of it is spread over what the rules offer and what the page says:
  // every string there that begins like a sentence is one.
  for (const f of ['game', 'hud', 'sim', 'trade', ...plan.names.map((id) => 'maps/' + id)])
    for (const m of read('src/cellar/' + f + '.js').replace(/\bname: '[^']*'/g, '').matchAll(/'((?:\\.|[^'\\\n])*)'/g)) if (/^[A-Z{][^<>]*[a-z]/.test(m[1])) add(plain(m[1]), 'cellar ' + f)
  return out
}

export const books = { es, pt }
const holes = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join()

export function check() {
  const used = keys()
  // The cellar may show a sentence that does not go through t() yet.
  const cellar = sources.filter((f) => f.startsWith('src/cellar/')).map((f) => plain(read(f))).join('\n')
  return Object.fromEntries(
    Object.entries(books).map(([id, book]) => [
      id,
      {
        missing: [...used.keys()].filter((k) => !Object.hasOwn(book, k)),
        empty: Object.keys(book).filter((k) => !book[k].trim()),
        holes: Object.keys(book).filter((k) => holes(k) !== holes(book[k])),
        unused: Object.keys(book).filter((k) => !used.has(k) && !cellar.includes(k)),
      },
    ]),
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const used = keys()
  console.log(used.size + ' sentences in use')
  for (const [id, found] of Object.entries(check()))
    for (const [kind, list] of Object.entries(found)) {
      if (!list.length) continue
      console.log('\n' + id + ', ' + kind + ': ' + list.length)
      for (const k of list) console.log('  ' + JSON.stringify(k) + (used.has(k) ? '  (' + used.get(k) + ')' : ''))
    }
}
