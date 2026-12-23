// The plan as JSON for Blender: node plan.mjs [mill|quarry] > plan.json
import * as plan from '../../src/cellar/plan.js'
plan.use(process.argv[2] ?? 'mill')
const { rooms, ways, holes, gaps, sizes, props, spots, lamps, shaft, thick, bounds, lockers, tonics, hatches, phones } = plan
process.stdout.write(JSON.stringify({ map: plan.map.id, place: plan.stand(), pillars: plan.map.pillars ?? [], tracks: plan.map.tracks ?? [], cable: plan.map.cable ?? [], fall: !!plan.map.fall, moon: plan.map.moon ?? null, rooms, ways, holes, gaps, sizes, props, spots, lamps, shaft, thick, bounds, lockers, tonics, hatches, phones }))
