import { random } from '../src/ground.js'
import { opening, operations } from '../src/command.js'

// The first LCG output for adjacent multiplicative seeds clusters badly.
// Round-robin operations so comparisons see each opening once per five games.
const rng = random(1066)
const seeds = []
export function trialSeed(i) {
  while (seeds.length <= i) {
    const seed = Math.floor(rng() * 2 ** 32)
    if (opening(random(seed)).index === seeds.length % operations.length) seeds.push(seed)
  }
  return seeds[i]
}
