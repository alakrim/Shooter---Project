// The Ashline Company's war: a roster that lives between battles, a
// quartermaster, a depot of recruits and a chain of missions on the ridge.
// Pure data in, data out. The menus save the returned state as JSON.
import { random } from './ground.js'
import { weapons, weapon, weaponIndex, gear } from './arsenal.js'
import { objectives } from './navigation.js'
import { muster, planFor, settle as man } from './orders.js'
import { later, t } from './words.js'

export const version = 1
export const sections = ['1st Section', '2nd Section', '3rd Section', '4th Section', '5th Section']
export const duties = ['Rifleman', 'Assault', 'Gunner', 'Marksman', 'Medic']
export const ranks = [
  { name: 'Private', short: 'Pte', xp: 0 },
  { name: 'Lance Corporal', short: 'L/Cpl', xp: 60 },
  { name: 'Corporal', short: 'Cpl', xp: 150 },
  { name: 'Sergeant', short: 'Sgt', xp: 300 },
  { name: 'Staff Sergeant', short: 'S/Sgt', xp: 500 },
  { name: 'Sergeant Major', short: 'SM', xp: 800 },
]
const limits = { aim: 1.35, nerve: 1.45, handling: 1.3, pace: 1.12, maxHp: 135 }

// Story operations. Enemy strength is a ratio of the troops you deploy, so a
// small company meets a patrol and a big one meets the whole detachment. No
// two in a row are fought the same way: `mode` and `place` are the kinds of
// battle described in orders.js. Briefings carry the mystery; the fighting
// stays an ordinary war.
export const missions = [
  {
    id: 'first',
    name: 'First Light',
    brief:
      'We relieved a regular infantry battalion at dawn, and they barely stopped to hand over the trench maps before marching south. The Germans noticed. They will come for the flag behind the trench before it gets light. Put a man at every door.',
    mode: 'hold',
    ratio: 1.2,
    tier: 0,
    reward: 160,
    time: 150,
  },
  {
    id: 'crates',
    name: 'The Quarry Crates',
    brief:
      'Sappers digging drainage in the western quarry uncovered half a dozen lead-sealed boxes stencilled in Russian lettering. The Bureau is sending a wagon up the sunken road at first light, and German riflemen started shelling the lip of the pit twenty minutes ago. Until the wagon comes the quarry is yours to keep.',
    mode: 'hold',
    place: 'A',
    ratio: 1,
    tier: 0,
    reward: 190,
    time: 180,
  },
  {
    id: 'relay',
    name: 'The Relay',
    brief:
      'The signalman at the crest has been logging a strange hum since midnight, on a band none of our sets transmit on. Spotters just saw German wire-layers crawling up the far slope toward the station. They think nobody has noticed. Take the relay before they reach the switchboard.',
    mode: 'take',
    place: 'B',
    ratio: 0.9,
    tier: 1,
    reward: 230,
    time: 240,
  },
  {
    id: 'lights',
    name: 'Lights at the Mill',
    brief:
      'Night sentries keep seeing pale lamplight behind the boarded windows of the mill, even when the whole ridge is dead quiet. Whoever moved in there has a machine gun on the road, so do not use the road. Go round, go quietly, and find out who they are.',
    mode: 'take',
    place: 'C',
    ratio: 0.85,
    tier: 1,
    reward: 270,
    time: 270,
  },
  {
    id: 'nordlicht',
    name: 'Nordlicht',
    brief:
      'The tired line regiment opposite pulled out during the rain, and a picked German unit calling itself Nordlicht took over its trench. They have scoped rifles and fresh light machine guns. Tonight they want our flag. Their own will be guarded by the men they can spare.',
    mode: 'bases',
    ratio: 0.85,
    tier: 2,
    reward: 310,
    time: 360,
  },
  {
    id: 'russian',
    name: 'The Russian',
    brief:
      'Just before stand-to a Russian captain from the disbanded brigades crawled through our wire with a folded survey of Black Ridge and asked for the Bureau by name. He is in the dugout under our flag. Nordlicht noticed an hour later that he was gone, and this time it is sending everyone.',
    mode: 'hold',
    ratio: 1.4,
    tier: 2,
    reward: 350,
    time: 210,
  },
  {
    id: 'counterstroke',
    name: 'Counterstroke',
    brief:
      'Nordlicht is throwing its whole detachment at the ridge at once: storm sections, scoped rifles, heavy guns along the parapet. It will attack and defend in the same hour, and so must we. Whoever loses his flag tonight loses the ridge.',
    mode: 'bases',
    ratio: 1,
    tier: 3,
    reward: 400,
    time: 360,
  },
  {
    id: 'ridge',
    name: 'Black Ridge',
    brief:
      'Orders came straight from the Bureau with a fresh seal. It wants the mill cellar opened, and the only key hangs in Nordlicht’s command post. Everyone they have left is dug in around it. Go and get the key. What is in the cellar is a question for tomorrow night.',
    mode: 'raid',
    ratio: 0.9,
    tier: 3,
    reward: 500,
    time: 300,
  },
]
// Once the story is done the war goes on, a little harder each time.
const nights = [
  ['bases', null, 1.2, 360],
  ['hold', 'C', 1.2, 210],
  ['raid', null, 0.9, 300],
  ['hold', null, 1.6, 210],
  ['take', 'B', 1.1, 240],
  ['bases', null, 1.3, 360],
  ['hold', 'A', 1.1, 210],
  ['take', 'C', 1.1, 270],
]
export function mission(c) {
  if (c.chapter < missions.length) return missions[c.chapter]
  const n = c.chapter - missions.length + 1
  const [mode, place, ratio, time] = nights[(n - 1) % nights.length]
  return {
    id: 'hold' + n,
    name: 'Holding Action ' + n,
    brief: nightBrief,
    mode,
    place: place ?? undefined,
    ratio: Math.min(ratio * 1.35, ratio * (1 + n * 0.02)),
    tier: 3,
    reward: 300 + n * 20,
    time,
  }
}
// Missions are saved by their English names and translated where shown.
export function missionName(name) {
  const n = /^Holding Action (\d+)$/.exec(name)?.[1]
  return n ? t('Holding Action {n}', { n }) : t(name)
}
export const nightBrief = later('More enemy sections moved up into the northern trench before dawn and are feeling out the chalk again. Another night, another line to hold.')
// What has to be done, in one line.
export function task(m) {
  const site = objectives.find((o) => o.name === m.place)?.site.toLowerCase()
  return {
    hold: 'Keep ' + (site ? 'the ' + site : 'our flag') + ' until first light',
    take: 'Take the ' + site + ' before first light',
    bases: 'Take their flag, and keep ours',
    raid: 'Lower the flag at their command post',
  }[m.mode]
}

const first = [
  'Albert', 'Arthur', 'Émile', 'Henri', 'Louis', 'Thomas', 'William', 'Jules', 'Pierre', 'George',
  'Lucien', 'Walter', 'Marcel', 'Fred', 'Jean', 'Harold', 'Gaston', 'Percy', 'René', 'Samuel',
  'Victor', 'Edward', 'Charles', 'Ernest', 'Joseph', 'Alfred', 'Maurice', 'Stanley', 'Paul', 'Daniel',
]
const last = [
  'Moreau', 'Hughes', 'Dubois', 'Carter', 'Lefèvre', 'Walsh', 'Girard', 'Price', 'Bonnet', 'Fletcher',
  'Mercier', 'Doyle', 'Lambert', 'Turner', 'Fontaine', 'Riley', 'Rousseau', 'Barker', 'Vincent', 'Owens',
  'Faure', 'Kemp', 'Garnier', 'Shaw', 'Chevalier', 'Baines', 'Blanc', 'Holt', 'Masson', 'Pryce',
]
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n
const pick = (r, list) => list[Math.floor(r() * list.length)]

function recruit(c, r, quality = 0.5, veteran = false) {
  const vary = (spread) => round(1 + (r() - 0.5) * spread + (quality - 0.5) * spread * 0.5)
  const id = c.next++
  return {
    id,
    name: pick(r, first) + ' ' + pick(r, last),
    weapon: 'lebel',
    medic: false,
    xp: veteran ? ranks[2].xp : 0,
    rank: veteran ? 2 : 0,
    battles: 0,
    kills: 0,
    aim: veteran ? round(1.1 + r() * 0.06) : vary(0.16),
    nerve: veteran ? round(1.12 + r() * 0.1) : vary(0.2),
    handling: veteran ? round(1.05 + r() * 0.05) : vary(0.1),
    pace: round(1 + (r() - 0.5) * 0.08),
    maxHp: veteran ? 108 : 100,
    helmet: veteran,
    armour: false,
    pouch: false,
    canister: false,
    status: 'fit',
    out: 0,
  }
}

// A new company: five riflemen with the oldest rifles in the depot.
export function newCampaign(seed = Math.floor(Math.random() * 2 ** 31)) {
  const c = {
    version,
    seed,
    chapter: 0,
    battles: 0,
    money: 150,
    next: 1,
    roster: [],
    fallen: [],
    armoury: {},
    recruits: [],
    log: [],
    plan: null,
  }
  const r = random(seed)
  for (let i = 0; i < 5; i++) c.roster.push(recruit(c, r, 0.4))
  c.recruits = depot(c)
  return c
}
const rng = (c, salt) => random((c.seed ^ Math.imul(c.battles + 1, 2654435761) ^ salt) >>> 0)

// Fresh volunteers after every battle. Later on, a corporal back from
// hospital or a legionnaire between contracts may ask to join, at a price.
export function depot(c) {
  const r = rng(c, 0x5eed)
  const list = []
  const count = 3 + Math.min(2, Math.floor(c.chapter / 2))
  for (let i = 0; i < count; i++) {
    const quality = r()
    const soldier = recruit(c, r, quality)
    soldier.price = Math.round(45 + quality * 50 + c.chapter * 4)
    list.push(soldier)
  }
  if (c.chapter >= 2 && r() < 0.35 + c.chapter * 0.05) {
    const veteran = recruit(c, r, 0.8, true)
    veteran.price = 160 + Math.round(r() * 60)
    list.push(veteran)
  }
  return list
}
export const fit = (c) => c.roster.filter((s) => s.status === 'fit')
export const rankOf = (xp) => ranks.reduce((best, rank, i) => (xp >= rank.xp ? i : best), 0)
export const dutyOf = (s) => {
  if (s.medic) return 4
  const w = weapon(s.weapon)
  return w.id === 'trenchgun' ? 1 : [0, 1, 2, 3, 0][w.model]
}
// Weapons the quartermaster can get hold of at this point in the war.
export function stock(c) {
  const tier = Math.min(3, Math.floor(c.chapter / 2) + 1)
  return weapons.filter((w) => w.tier <= tier && w.price > 0)
}

export function buyWeapon(c, id) {
  const w = weapon(id)
  if (w.id !== id || c.money < w.price || !stock(c).includes(w)) return false
  c.money -= w.price
  c.armoury[id] = (c.armoury[id] ?? 0) + 1
  return true
}
// Hand a gun from the armoury to a soldier. Their old one goes back on the rack.
export function equip(c, soldierId, id) {
  const s = c.roster.find((v) => v.id === soldierId)
  if (!s || !c.armoury[id] || s.weapon === id) return false
  c.armoury[id]--
  if (!c.armoury[id]) delete c.armoury[id]
  c.armoury[s.weapon] = (c.armoury[s.weapon] ?? 0) + 1
  s.weapon = id
  if (s.medic && !bearer(id)) s.medic = false
  return true
}
export function buyGear(c, soldierId, id) {
  const s = c.roster.find((v) => v.id === soldierId),
    item = gear.find((g) => g.id === id)
  if (!s || !item || s[id] || c.money < item.price) return false
  c.money -= item.price
  s[id] = true
  return true
}
// Only men with a rifle or carbine can carry the stretcher bag.
const bearer = (id) => dutyOf({ weapon: id }) === 0
export function toggleMedic(c, soldierId) {
  const s = c.roster.find((v) => v.id === soldierId)
  if (!s || (!s.medic && !bearer(s.weapon))) return false
  s.medic = !s.medic
  return true
}
export function hire(c, recruitId) {
  const i = c.recruits.findIndex((v) => v.id === recruitId)
  if (i < 0 || c.money < c.recruits[i].price || c.roster.length >= 40) return false
  const [s] = c.recruits.splice(i, 1)
  c.money -= s.price
  delete s.price
  c.roster.push(s)
  return true
}
export function dismiss(c, soldierId) {
  const i = c.roster.findIndex((v) => v.id === soldierId)
  if (i < 0 || c.roster.length <= 1) return false
  const [s] = c.roster.splice(i, 1)
  c.armoury[s.weapon] = (c.armoury[s.weapon] ?? 0) + 1
  return true
}

// How a company is split between the five squads of a plan, for every ten
// men: rifles, raiders, guns, marksmen, reserve.
const shares = {
  bases: [3, 3, 2, 1, 1],
  raid: [3, 3, 1, 1, 2],
  take: [3, 3, 1, 1, 2],
  hold: [2, 2, 3, 2, 1],
}
// Too few for that, and they go in one or two groups.
const few = { bases: [1, 2], raid: [1, 0], take: [1, 0], hold: [2] }
function sectionFor(mode, duty, filled, i, n) {
  if (n <= 7) return few[mode][Math.floor((i * few[mode].length) / n)]
  const room = shares[mode].map((v, k) => (v / 10) * n - filled[k])
  // A man goes where his trade is needed, a rifleman wherever there is room.
  if (duty && room[duty] > 0) return duty
  return room.indexOf(Math.max(...room))
}
const drill = ['Pairs', 'File', 'Line', 'Pairs', 'Line']
// Everyone who keeps a flag gets a loophole or a door, the rest a place in
// the line. The player then moves anyone anywhere.
function seat(plan, place) {
  man(
    plan.orders.map((order, k) => ({ ...order, slots: Object.values(plan.posts).filter((p) => p.squad === k) })),
    place ?? null,
  )
  return plan
}
export function defaultPlan(c) {
  const m = mission(c)
  const orders = planFor[m.mode](25, m.place).map(({ slots, ...order }) => order)
  const posts = {},
    filled = [0, 0, 0, 0, 0]
  const men = fit(c).filter((s) => !s.reserve)
  const trained = [...men].sort((a, b) => Number(!!dutyOf(b)) - Number(!!dutyOf(a)))
  trained.forEach((s, i) => {
    const k = sectionFor(m.mode, dutyOf(s), filled, i, men.length)
    posts[s.id] = { squad: k, i: filled[k]++ }
  })
  for (const p of Object.values(posts)) {
    Object.assign(p, muster(orders[p.squad], filled[p.squad], drill[p.squad], m.place)[p.i])
    delete p.i
  }
  return seat({ mission: m.id, orders, posts }, m.place)
}
// Keep the plan in step with the war: a new mission starts from a clean map,
// new soldiers join the emptiest section, the dead and wounded drop out.
export function currentPlan(c) {
  const m = mission(c)
  const plan = c.plan?.mission === m.id ? c.plan : defaultPlan(c)
  const ready = new Set(fit(c).map((s) => s.id))
  for (const id of Object.keys(plan.posts)) if (!ready.has(Number(id))) delete plan.posts[id]
  const men = fit(c).filter((s) => !s.reserve)
  let joined = false
  for (const s of men) {
    if (plan.posts[s.id]) continue
    const filled = [0, 0, 0, 0, 0]
    for (const p of Object.values(plan.posts)) filled[p.squad]++
    const used = men.length <= 7 ? few[m.mode].reduce((a, b) => (filled[b] < filled[a] ? b : a)) : sectionFor(m.mode, dutyOf(s), filled, 0, men.length)
    plan.posts[s.id] = { squad: used, ...muster(plan.orders[used], filled[used] + 1, drill[used], m.place).at(-1) }
    joined = true
  }
  if (joined) seat(plan, m.place)
  c.plan = plan
  return plan
}
export const deployed = (c) => {
  const plan = currentPlan(c)
  return fit(c).filter((s) => plan.posts[s.id])
}

// The battle setup the simulation expects (see battle.js muster).
export function setup(c) {
  const plan = currentPlan(c)
  const m = mission(c)
  const blue = plan.orders.map((order) => ({ order, members: [] }))
  for (const s of deployed(c)) {
    const p = plan.posts[s.id]
    blue[p.squad].members.push({
      ref: s.id,
      name: s.name,
      role: dutyOf(s),
      weapon: weaponIndex(s.weapon),
      dx: p.dx,
      dz: p.dz,
      watch: p.watch,
      hand: p.hand,
      order: p.order,
      aim: s.aim,
      nerve: s.nerve,
      handling: s.handling,
      pace: s.pace,
      maxHp: s.maxHp,
      helmet: s.helmet,
      armour: s.armour,
      frag: s.pouch ? 2 : 1,
      smoke: s.canister ? 2 : 1,
    })
  }
  const count = blue.reduce((n, q) => n + q.members.length, 0)
  return {
    blue,
    mode: m.mode,
    place: m.place,
    enemy: {
      count: Math.max(4, Math.min(50, Math.round(count * m.ratio))),
      tier: m.tier,
    },
    limits: { time: m.time ?? 180 },
    mission: { id: m.id, name: m.name, chapter: c.chapter },
  }
}

// After the battle: pay, casualties, experience and promotions. Returns a
// summary for the debrief and mutates the campaign.
export function settle(c, s) {
  const m = mission(c)
  const r = rng(c, 0xdead)
  const won = s.winner === 0
  const mine = s.units.filter((u) => u.side === 0 && u.ref !== undefined)
  const foes = s.units.filter((u) => u.side === 1 && !u.hp)
  const medics = mine.some((u) => u.hp > 0 && u.role === 4)
  const flags = s.flags.filter((f) => f.owner === 0).length
  // A retreat earns bounties only; a lost fight still pays a little upkeep.
  const pay = {
    base: s.retreat ? 0 : Math.round(m.reward * (won ? 1 : s.winner === 2 ? 0.6 : 0.35)),
    kills: foes.length * 6,
    flags: s.retreat ? 0 : flags * 15,
  }
  pay.total = pay.base + pay.kills + pay.flags
  c.money += pay.total
  const report = { won, winner: s.winner, mission: m.name, pay, soldiers: [], fallen: [], wounded: [] }
  for (const u of mine) {
    const v = c.roster.find((x) => x.id === u.ref)
    if (!v) continue
    v.battles++
    v.kills += u.kills
    const accuracy = u.shots ? u.hits / u.shots : 0
    const fought = u.shots > 0 || u.kills > 0 || u.healed > 0 || u.flagTime > 5
    const xp = Math.round(
      (!fought ? 0 : u.hp > 0 ? 12 : 4) +
        u.kills * 14 +
        u.dealt * 0.06 +
        u.healed * 0.25 +
        Math.min(30, u.flagTime * 0.4) +
        (won ? 10 : 0),
    )
    const entry = { id: v.id, name: v.name, xp, kills: u.kills, accuracy, boosts: [], promoted: '' }
    if (u.hp > 0) {
      // Small gains earned in the field, never beyond what a man can be.
      const boost = (key, amount, label) => {
        const before = v[key]
        v[key] = round(Math.min(limits[key], v[key] + amount))
        if (v[key] > before) entry.boosts.push(label)
      }
      if (u.kills || accuracy > 0.25)
        boost('aim', 0.006 * Math.min(4, u.kills) + (accuracy > 0.25 ? 0.01 : 0), later('Aim'))
      if (fought) boost('nerve', 0.012, later('Nerve'))
      if (u.shots >= 15) boost('handling', 0.01, later('Handling'))
      if (u.flagTime > 20) boost('pace', 0.006, later('Pace'))
      v.xp += xp
      const rank = rankOf(v.xp)
      if (rank > v.rank) {
        v.rank = rank
        boost('aim', 0.02, '')
        boost('nerve', 0.03, '')
        boost('maxHp', 4, later('Health'))
        entry.promoted = ranks[rank].name
      }
      report.soldiers.push(entry)
    } else {
      // Not everyone who falls is dead. The stretcher bearers find some,
      // more often when a medic lives and the field is ours.
      const chance = 0.4 + (medics ? 0.2 : 0) + (won ? 0.15 : 0)
      if (r() < chance) {
        v.status = 'wounded'
        v.out = 1
        v.xp += Math.round(xp / 2)
        report.wounded.push(entry)
      } else {
        v.status = 'dead'
        report.fallen.push(entry)
      }
    }
  }
  // The wounded who sat this one out are back.
  for (const v of c.roster)
    if (v.status === 'wounded' && !mine.some((u) => u.ref === v.id) && --v.out <= 0) v.status = 'fit'
  for (const v of c.roster.filter((x) => x.status === 'dead'))
    c.fallen.push({ name: v.name, rank: v.rank, kills: v.kills, battles: v.battles, mission: m.name })
  c.roster = c.roster.filter((x) => x.status !== 'dead')
  c.log.push({ mission: m.name, won, mode: m.mode, winner: s.winner, pay: pay.total, lost: report.fallen.length })
  c.battles++
  if (won) c.chapter++
  // The depot never lets the company die out entirely.
  if (!fit(c).length && c.money < 60) {
    const r2 = rng(c, 0xd090)
    for (let i = 0; i < 3; i++) c.roster.push(recruit(c, r2, 0.3))
    report.replacements = 3
  }
  c.recruits = depot(c)
  return report
}

export const objectiveNames = objectives.map((o) => o.name + ' ' + o.site)
export function valid(c) {
  return (
    c &&
    c.version === version &&
    Array.isArray(c.roster) &&
    Number.isFinite(c.money) &&
    Number.isInteger(c.chapter) &&
    c.roster.every((s) => Number.isInteger(s.id) && weapons.some((w) => w.id === s.weapon))
  )
}
