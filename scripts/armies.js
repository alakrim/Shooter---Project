import { trialSeed } from './seeds.js'
import { advance, create, plan, step, sizes } from '../src/battle.js'
const trials = Number(process.argv[2] || 6)
const results = []
for (const size of sizes) {
  let wins = 0,
    contact = 0,
    lasting = 0,
    stalls = 0,
    screens = 0,
    relief = 0,
    reinforced = 0,
    shots = 0
  for (let i = 0; i < trials; i++) {
    const s = create(plan(), trialSeed(i), size)
    let first = 0
    while (s.winner === -1) {
      advance(s)
      for (const e of s.events)
        if (e.kind === 'shot') {
          first ||= s.tick
          shots++
        }
    }
    wins += +(s.winner === 0)
    contact += first * step
    lasting += s.tick * step
    stalls += +(s.tick >= 5400)
    screens += +s.command.screen
    relief += +(s.command.relief > 0)
    reinforced += +(s.command.reserve >= 0)
    for (const side of [0, 1]) {
      if (s.units.filter((u) => u.hp > 0 && u.side === side).length !== s.alive[side])
        throw Error('Incorrect survivors')
    }
  }
  results.push({
    size,
    trials,
    wins,
    contact: +(contact / trials).toFixed(1),
    seconds: +(lasting / trials).toFixed(1),
    stalls,
    screens,
    reinforced,
    relief,
    shots,
  })
  console.log(JSON.stringify(results.at(-1)))
}
