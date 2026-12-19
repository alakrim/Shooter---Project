import { advance } from '../src/battle.js'
import { drill, sizes } from '../src/drill.js'

// Match the six-second recorded window of the renderer test. No browser,
// draw calls or audio here. Keep heavy ticks such as an artillery breach.
const runs = 5
function sample(size) {
  const { s, controls } = drill(size)
  for (let i = 0; i < 45; i++) advance(s, controls)
  const ticks = []
  for (let i = 0; i < 180; i++) {
    const start = performance.now()
    advance(s, controls)
    ticks.push(performance.now() - start)
  }
  return ticks
}
for (const size of sizes) sample(size)
const data = sizes.map(() => [])
for (let iteration = 0; iteration < runs; iteration++) {
  for (let i = 0; i < sizes.length; i++) {
    const index = (i + 3 * iteration) % sizes.length
    data[index].push(...sample(sizes[index]))
  }
}
const results = data.map((ticks, i) => {
  ticks.sort((a, b) => a - b)
  const at = (q) => +ticks[Math.ceil(ticks.length * q) - 1].toFixed(3)
  return {
    perSide: sizes[i],
    ticks: ticks.length,
    mean: +(ticks.reduce((a, b) => a + b) / ticks.length).toFixed(3),
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
  }
})
if (process.argv.includes('--json')) console.log(JSON.stringify(results))
else {
  console.log('Simulation only, milliseconds per 30 Hz tick, ' + process.version)
  console.table(results)
}
