import { advance, step } from './battle.js'
import { sizes, drill, frameStats } from './drill.js'
import { benchmarkWorld } from './play.js'
import { button, el } from './ui.js'
import { version } from '../package.json'

const key = 'ashline.benchmark.' + version
const warmup = 1500,
  measure = 6000
const $ = (q) => document.querySelector(q)
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved?.rows) && saved.rows.length) return saved
  } catch {}
}
let saved = load()
function csv(report) {
  const title = [
    'version',
    'device',
    'date',
    'resolution',
    'per_side',
    'fps',
    'p95_ms',
    'over_33ms_percent',
    'frames',
    'duration_ms',
    'draw_calls',
    'triangles',
    'simulation_ticks',
  ]
  return [
    title,
    ...report.rows.map((r) => [
      version,
      report.device,
      report.date,
      report.resolution,
      r.size,
      r.fps,
      r.p95,
      r.slow,
      r.frames,
      r.ms,
      r.draws,
      r.triangles,
      r.ticks,
    ]),
  ]
    .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    .join('\n')
}
async function copy(key, report) {
  const data = csv(report)
  try {
    await navigator.clipboard.writeText(data)
    key.textContent = 'Copied'
  } catch {
    const box = document.createElement('textarea')
    box.value = data
    box.readOnly = true
    key.parentNode.after(box)
    box.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {}
    if (copied) {
      box.remove()
      key.textContent = 'Copied'
    } else {
      key.textContent = 'Select it all'
      key.onclick = () => box.select()
    }
  }
}

export function benchmark(done = () => {}) {
  const modal = $('#modal'),
    live = $('#live')
  let frame = 0,
    world,
    scale,
    report
  function restore() {
    cancelAnimationFrame(frame)
    window.removeEventListener('blur', interrupt)
    window.removeEventListener('resize', interrupt)
    document.removeEventListener('visibilitychange', interrupt)
    if (world) {
      world.scale = scale
      world.reset()
      world.resize()
      world = null
    }
    live.hidden = true
    live.classList.remove('testing')
    modal.classList.remove('running')
  }
  function interrupt() {
    restore()
    panel('Interrupted. Keep the same screen size and stay in the app.')
  }
  function panel(message = '') {
    const size = el('select')
    size.setAttribute('aria-label', 'Soldiers per side')
    for (const n of [0, ...sizes]) size.append(Object.assign(el('option', n ? n + ' against ' + n : 'Every size, 75 s'), { value: n }))
    const go = el('div', '', 'pick')
    go.append(size, Object.assign(button('Start', () => run(Number(size.value))), { id: 'run' }))
    const nodes = [
      el('h2', 'Speed test'),
      Object.assign(
        el('p', message || 'Runs real battles from 5 to 50 men a side and counts the frames. Keep the phone on its side and leave it alone until it is done.'),
        { id: 'method' },
      ),
      go,
    ]
    if (saved) {
      const table = el('table')
      table.innerHTML = '<thead><tr><th>Men a side</th><th>Frames a second</th><th>Slowest 5%, ms</th><th>Draw calls</th><th>Triangles</th></tr></thead><tbody></tbody>'
      for (const r of saved.rows) {
        const row = table.tBodies[0].insertRow()
        for (const value of [r.size, r.fps, r.p95, r.draws, Math.round(r.triangles / 1000) + 'k']) row.insertCell().textContent = value
      }
      const share = button('Copy the numbers', () => copy(share, saved))
      const box = el('div')
      box.append(share)
      nodes.push(el('p', saved.device + ', ' + saved.resolution + ', ' + new Date(saved.date).toLocaleString(), 'soft'), table, box)
    }
    nodes.push(button('Done', () => modal.close(), { kind: 'primary' }))
    modal.replaceChildren(...nodes)
  }
  function run(size) {
    if (innerWidth < innerHeight) {
      $('#method').textContent = 'Turn the phone on its side first.'
      return
    }
    world = benchmarkWorld()
    if (!world) return
    scale = world.scale
    world.scale = 1
    world.resize()
    const view = $('#view')
    report = {
      device: window.ashlineDevice || 'Browser · ' + navigator.platform,
      date: new Date().toISOString(),
      resolution: view.width + '×' + view.height,
      rows: [],
    }
    for (const id of ['title', 'hub', 'table']) $('#' + id).hidden = true
    live.hidden = false
    live.classList.add('testing')
    modal.classList.add('running')
    modal.innerHTML =
      '<p id="phase"></p><h3 id="perf"></h3><progress max="1"></progress><button id="cancel">Stop</button>'
    $('#cancel').onclick = () => {
      restore()
      panel('Stopped. Only complete tests are saved.')
    }
    window.addEventListener('blur', interrupt)
    window.addEventListener('resize', interrupt)
    document.addEventListener('visibilitychange', interrupt)
    const queue = size ? [size] : sizes
    function stage(index) {
      const n = queue[index]
      world.reset()
      const { s, player, input, controls } = drill(n)
      const times = []
      let last,
        started,
        warmFrames = 0,
        blast = false,
        begin,
        startTick,
        acc = 0,
        draws = 0,
        tris = 0
      const phase = $('#phase'),
        perf = $('#perf'),
        progress = $('.running progress')
      phase.textContent = 'Warming up, ' + (index + 1) + ' of ' + queue.length
      perf.textContent = n + ' against ' + n
      function draw() {
        if (!modal.open) return
        if (world.renderer.getContext().isContextLost()) {
          restore()
          panel('Graphics interrupted. Reopen the game before testing.')
          return
        }
        const now = performance.now()
        started ??= now
        const elapsed = now - (last ?? now)
        last = now
        if (begin != null) {
          times.push(elapsed)
          draws += world.renderer.info.render.calls
          tris += world.renderer.info.render.triangles
          if (now - begin >= measure) {
            report.rows.push({
              size: n,
              ...frameStats(times),
              draws: Math.round(draws / times.length),
              triangles: Math.round(tris / times.length),
              ticks: s.tick - startTick,
            })
            if (index + 1 < queue.length) {
              stage(index + 1)
              return
            }
            restore()
            saved = report
            let message = 'Test complete. Saved locally on this device.'
            try {
              localStorage.setItem(key, JSON.stringify(report))
            } catch {
              message = 'Test complete. Local storage unavailable. Copy your results now.'
            }
            panel(message)
            return
          }
          if (times.length % 5 === 1)
            perf.textContent =
              n + ' against ' + n + ', ' + ((1000 * times.length) / (now - begin)).toFixed(1) + ' frames a second'
        } else if (now - started >= warmup && warmFrames >= 2) {
          begin = now
          startTick = s.tick
          phase.textContent = 'Measuring, ' + (index + 1) + ' of ' + queue.length
        }
        warmFrames++
        progress.value = (index + Math.min(1, (now - started) / (warmup + measure))) / queue.length
        const dt = Math.min(0.2, elapsed / 1000)
        acc += dt
        while (acc >= step) {
          advance(s, controls)
          for (const e of s.events) world.event(e, player, s.obstacles)
          acc -= step
        }
        // The live shell can land out of sight. Exercise the same close
        // explosion during every sample without changing simulation outcomes.
        if (begin != null && !blast && now - begin >= 1000) {
          world.event({ kind: 'shell', x: -3, z: 6, breached: [] }, player)
          blast = true
        }
        world.render(s, player, input, dt)
        frame = requestAnimationFrame(draw)
      }
      frame = requestAnimationFrame(draw)
    }
    stage(0)
  }
  modal.classList.add('bench')
  modal.addEventListener(
    'close',
    () => {
      restore()
      modal.classList.remove('bench', 'running')
      done()
    },
    { once: true },
  )
  panel()
  modal.showModal()
}
