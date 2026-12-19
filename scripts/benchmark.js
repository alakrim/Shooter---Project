import { trialSeed } from './seeds.js'
import { advance, create, plan, step } from '../src/battle.js'

const balance = process.argv.includes('--balance')
const results = []
const wins = [0, 0, 0],
  finishes = [0, 0, 0]
let total = 0,
  time = 0
for (let i = 0; i < (balance ? 96 : 18); i++) {
  const orders = plan()
  const formation = balance ? 0 : i % 3,
    seed = balance ? trialSeed(i) : Math.floor(i / 3) * 451
  if (formation === 1) orders.forEach((v, j) => (v.x = j * 7 - 48))
  if (formation === 2) orders.forEach((v, j) => (v.x = j * 7 - 14))
  const s = create(orders, seed)
  const start = performance.now()
  while (s.winner === -1) advance(s)
  total += s.tick
  time += performance.now() - start
  wins[s.winner]++
  finishes[!s.alive[0] || !s.alive[1] ? 0 : Math.max(...s.score) >= 100 ? 1 : 2]++
  results.push({
    seed,
    formation: ['default', 'left', 'center'][formation],
    seconds: Math.floor(s.tick * step),
    winner: ['blue', 'red', 'draw'][s.winner],
    blue: s.alive[0],
    red: s.alive[1],
  })
}
if (!balance) console.table(results)
console.table({
  matches: results.length,
  blue: wins[0],
  red: wins[1],
  draws: wins[2],
  elimination: finishes[0],
  objectives: finishes[1],
  timeout: finishes[2],
  meanSeconds: ((total * step) / results.length).toFixed(2),
})
console.log(total, 'simulation ticks, mean CPU wall time per tick (ms)', (time / total).toFixed(3))
