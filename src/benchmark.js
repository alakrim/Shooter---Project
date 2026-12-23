import { advance, step } from './battle.js'
import { sizes, drill, frameStats } from './drill.js'
import { benchmarkWorld } from './play.js'
import { version } from '../package.json'
import './benchmark.css'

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
async function copy(button, report) {
  const data = csv(report)
  try {
    await navigator.clipboard.writeText(data)
    button.textContent = 'COPIED'
  } catch {
    const box = document.createElement('textarea')
    box.value = data
    box.readOnly = true
    button.parentNode.after(box)
    box.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {}
    if (copied) {
      box.remove()
      button.textContent = 'COPIED'
    } else {
      button.textContent = 'SELECT CSV'
      button.onclick = () => box.select()
    }
  }
}

export function benchmark(hooks = {}) {
  const modal = $('#modal'),
    plan = $('#plan'),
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
    if (hooks.onRestore) hooks.onRestore()
    else plan.hidden = false
    live.hidden = true
    live.classList.remove('testing')
    modal.classList.remove('running')
  }
  function interrupt() {
    restore()
    panel('Test interrupted. Leave the window open and keep the same screen size while it runs.')
  }
  function panel(message = '') {
    modal.innerHTML =
      '<label>HARDWARE BENCHMARK / ASHLINE ' +
      version +
      '</label><h2>BENCHMARK</h2><p id="method"></p>' +
      '<div class="benchActions"><select id="size" aria-label="Soldiers per side"><option value="0">Full sweep · ~75 s</option>' +
      sizes.map((n) => '<option value="' + n + '">' + n + ' vs ' + n + '</option>').join('') +
      '</select><button class="primary" id="run">RUN TEST</button><button id="cancel">RETURN</button></div><div id="results"></div>'
    $('#method').textContent =
      message ||
      'Runs 5 to 50 soldiers per side at fixed resolution with full AI and a close shell blast. Each step warms up for 1.5 s and records 6 s. Keep phones in landscape.'
    $('#cancel').onclick = () => modal.close()
    $('#run').onclick = () => run(Number($('#size').value))
    modal.classList.toggle('has-results', !!saved)
    if (!saved) return
    $('#results').innerHTML =
      '<div class="benchActions"><span></span><button id="copy">COPY CSV</button></div><table><thead><tr><th>SIDE</th><th>FPS</th><th>P95 MS</th><th>&gt;33 MS</th><th>DRAWS</th><th>TRIS</th></tr></thead><tbody></tbody></table><small>Last run on this device · P95 is the frame time 95% of frames stayed under (lower is smoother).</small>'
    $('#results span').textContent =
      saved.device + ' · ' + saved.resolution + ' · ' + new Date(saved.date).toLocaleString()
    for (const r of saved.rows) {
      const row = $('#results tbody').insertRow()
      for (const value of [r.size, r.fps, r.p95, r.slow + '%', r.draws, Math.round(r.triangles / 1000) + 'k'])
        row.insertCell().textContent = value
      row.cells[1].style.setProperty('--fps', Math.min(100, (r.fps * 100) / 60) + '%')
    }
    $('#copy').onclick = (e) => copy(e.currentTarget, saved)
  }
  function run(size) {
    if (innerWidth < innerHeight) {
      $('#method').textContent = 'Rotate to landscape before starting the benchmark.'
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
    if (hooks.onStart) hooks.onStart()
    else plan.hidden = true
    live.hidden = false
    live.classList.add('testing')
    modal.classList.add('running')
    modal.innerHTML =
      '<section><label id="phase"></label><strong id="perf"></strong><progress max="1"></progress></section><button id="cancel">STOP</button>'
    $('#cancel').onclick = () => {
      restore()
      panel('Stopped early. Only completed sweeps are saved.')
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
      phase.textContent = 'WARMUP · ' + (index + 1) + ' / ' + queue.length
      perf.textContent = n + ' vs ' + n + ' · ' + report.resolution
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
              n + ' vs ' + n + ' · ' + ((1000 * times.length) / (now - begin)).toFixed(1) + ' FPS'
        } else if (now - started >= warmup && warmFrames >= 2) {
          begin = now
          startTick = s.tick
          phase.textContent = 'SAMPLING · ' + (index + 1) + ' / ' + queue.length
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
      modal.classList.remove('bench', 'has-results')
    },
    { once: true },
  )
  panel()
  modal.showModal()
}
