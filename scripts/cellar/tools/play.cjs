// Plays the zombies mode in the real page: node play.cjs <out prefix> <script.js>
const { chromium } = require('playwright')
const path = require('path')
const [out, file] = process.argv.slice(2)
;(async () => {
  const todo = file ? require(path.resolve(file)) : { steps: [] }
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await b.newPage({ viewport: { width: todo.w ?? 800, height: todo.h ?? 400 }, hasTouch: true, isMobile: true, deviceScaleFactor: todo.scale ?? 1 })
  page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver|vite/.test(t)) console.log('[page]', t.slice(0, 300)) })
  page.on('pageerror', (e) => console.log('[error]', e.message, (e.stack ?? '').split('\n').slice(1, 4).join(' | ')))
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForSelector('#menu .way')
  let n = 0
  const pic = async () => { await page.screenshot({ path: out + '-' + n + '.png' }); console.log('picture', n++) }
  if (todo.title) await pic()
  const t0 = Date.now()
  await page.click('#menu [data-way=dead] .way'); await page.waitForTimeout(400); await page.click('#menu [data-way=dead] .primary')
  await page.waitForFunction(() => document.querySelector('#below button.primary') && !document.querySelector('#below button.primary').disabled, null, { timeout: 60000 })
  console.log('loaded', Date.now() - t0, 'ms')
  if (todo.begin) await page.evaluate(todo.begin)
  if (todo.before) { await page.waitForTimeout(700); await pic() }
  if (!todo.stay) {
    await page.click('#below button.primary')
    await page.waitForFunction(() => window.cellarGame.phase === 'live', null, { timeout: 20000 })
    for (const st of todo.steps) {
      if (typeof st === 'number') await page.waitForTimeout(st)
      else if (st === 'pic') await pic()
      else if (typeof st === 'function') await st(page)
      else { const v = await page.evaluate(st); if (v !== undefined && v !== null) console.log(JSON.stringify(v)) }
    }
  }
  await b.close()
})().catch((e) => { console.log('FAILED', e.message); process.exit(1) })
