import { advance, create, plan } from '../src/battle.js'

const results = []
let total = 0,
  time = 0
for (let i = 0; i < 18; i++) {
  const orders = plan()
  const formation = i % 3,
    seed = Math.floor(i / 3) * 451
  if (formation === 1) orders.forEach((v, j) => (v.x = j * 7 - 48))
  if (formation === 2) orders.forEach((v, j) => (v.x = j * 7 - 14))
  const s = create(orders, seed)
  const start = performance.now()
  while (s.winner === -1) advance(s)
  total += s.tick
  time += performance.now() - start
  results.push({
    seed,
    formation: ['default', 'left', 'center'][formation],
    seconds: Math.floor(s.tick / 30),
    winner: ['blue', 'red', 'draw'][s.winner],
    blue: s.alive[0],
    red: s.alive[1],
  })
}
console.table(results)
console.log(total, 'simulation ticks, mean CPU wall time per tick (ms)', (time / total).toFixed(3))
