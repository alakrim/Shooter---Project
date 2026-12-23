// The plan as JSON for Blender: node plan.mjs > plan.json
import * as plan from '../../src/cellar/plan.js'
const { rooms, ways, holes, gaps, sizes, props, spots, racks, lamps, shaft, thick } = plan
process.stdout.write(JSON.stringify({ rooms, ways, holes, gaps, sizes, props, spots, racks, lamps, shaft, thick }))
