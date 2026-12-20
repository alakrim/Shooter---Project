// The Ashline Company's war: a roster that lives between battles, a
// quartermaster, a depot of recruits and a chain of missions on the ridge.
// Pure data in, data out. The menus save the returned state as JSON.
import { random } from './ground.js'
import { weapons, weapon, weaponIndex, gear } from './arsenal.js'
import { objectives } from './navigation.js'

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
// What each Unusual can do on the field. The battle reads the id.
export const gifts = {
  ironhide: { name: 'Ironhide', detail: 'Rounds flatten on the skin. Takes half damage and never flinches.' },
  farsight: { name: 'Farsight', detail: 'Sees through mist and smoke twice as far as anyone else.' },
  shade: { name: 'Shade', detail: 'Cannot be made out beyond nine metres unless firing.' },
  mender: { name: 'Mender', detail: 'Wounds close near them. Heals anyone within seven metres.' },
  bugle: { name: 'Rally', detail: 'Their voice steadies a line. Nearby allies shake off fire and aim better.' },
  bell: { name: 'Bellringer', detail: 'Rings the dead awake. Only the Concord has them.' },
}
const limits = { aim: 1.35, nerve: 1.45, handling: 1.3, pace: 1.12, maxHp: 135 }

// Story operations. Enemy strength is a ratio of the troops you deploy, so a
// small company meets a small patrol and a big one meets the whole brigade.
export const missions = [
  {
    id: 'quiet',
    name: 'The Quiet',
    brief:
      'Three weeks since the guns stopped at dawn and the dead got up. Brigade has gone silent. A Concord patrol is probing the ridge. Hold the line, take the flags if you can, and bring the boys home.',
    ratio: 1,
    tier: 0,
    risen: 0,
    reward: 110,
    time: 180,
  },
  {
    id: 'lazarus',
    name: 'Lazarus Ground',
    brief:
      'No man’s land is full of bodies that were not there yesterday. Some of them are ours. Move quietly: a rifle shot carries forty metres and the Lazars follow sound. Do not walk upright past the dead.',
    ratio: 1.1,
    tier: 0,
    risen: 5,
    lying: 5,
    reward: 130,
    time: 200,
  },
  {
    id: 'relay',
    name: 'The Relay',
    brief:
      'Concord engineers are stringing wire to the old relay. Their sergeant does not fall down when he is shot. Intelligence calls him an Unusual. Our men call him the Ironhide. Aim for the head or use something heavier.',
    ratio: 1.2,
    tier: 1,
    risen: 6,
    lying: 6,
    gifts: ['ironhide'],
    reward: 160,
    time: 210,
  },
  {
    id: 'bell',
    name: 'Bell over the Quarry',
    brief:
      'Every night the same bell rings from the Concord trench and every morning there are more Lazars on the wire. Find the Bellringer. While they live, the dead keep coming.',
    ratio: 1.25,
    tier: 1,
    risen: 10,
    lying: 7,
    gifts: ['bell'],
    reward: 190,
    time: 220,
  },
  {
    id: 'mill',
    name: 'The Mill Road',
    brief:
      'The Concord have Unusuals of their own now: one sees through fog, one cannot be seen at all. Keep your sections together and trust the man beside you over your own eyes.',
    ratio: 1.3,
    tier: 2,
    risen: 8,
    lying: 5,
    gifts: ['farsight', 'shade'],
    reward: 220,
    time: 220,
  },
  {
    id: 'columns',
    name: 'Night of Columns',
    brief:
      'The bells rang until two in the morning. Whatever is in the Concord trench is sending the dead ahead of its riflemen. Dig in, pick your lanes, and do not run out of rounds.',
    ratio: 1.3,
    tier: 2,
    risen: 16,
    lying: 6,
    gifts: ['bell', 'ironhide'],
    reward: 260,
    time: 240,
  },
  {
    id: 'answer',
    name: 'The Concord’s Answer',
    brief:
      'Their whole company is coming, led by Unusuals who make men brave. Machine guns, trench raiders, marksmen. If we hold the ridge today, we hold it for good.',
    ratio: 1.35,
    tier: 3,
    risen: 8,
    lying: 4,
    gifts: ['bugle', 'ironhide', 'farsight'],
    reward: 300,
    time: 240,
  },
  {
    id: 'ridge',
    name: 'Black Ridge',
    brief:
      'The last push. Every bell they have, every Unusual they have, every man. Take all three flags and the Concord breaks. Lose, and there is no one behind us.',
    ratio: 1.4,
    tier: 3,
    risen: 14,
    lying: 8,
    gifts: ['bell', 'shade', 'ironhide', 'mender'],
    reward: 400,
    time: 260,
  },
]
// Once the story is done the war goes on, a little harder each time.
export function mission(c) {
  if (c.chapter < missions.length) return missions[c.chapter]
  const n = c.chapter - missions.length + 1
  const pool = ['ironhide', 'farsight', 'shade', 'bell', 'bugle', 'mender']
  return {
    id: 'hold' + n,
    name: 'Holding Action ' + n,
    brief:
      'The ridge is ours, so the Concord and the dead keep coming back for it. Another night, another line to hold.',
    ratio: Math.min(1.8, 1.35 + n * 0.05),
    tier: 3,
    risen: Math.min(24, 10 + n * 2),
    lying: 8,
    gifts: pool.slice(0, Math.min(pool.length, 2 + Math.floor(n / 2))),
    reward: 300 + n * 20,
    time: 240,
  }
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

function recruit(c, r, quality = 0.5, gift = '') {
  const vary = (spread) => round(1 + (r() - 0.5) * spread + (quality - 0.5) * spread * 0.5)
  const id = c.next++
  return {
    id,
    name: pick(r, first) + ' ' + pick(r, last),
    weapon: 'lebel',
    medic: false,
    xp: 0,
    rank: 0,
    battles: 0,
    kills: 0,
    aim: gift ? round(1.12 + r() * 0.06) : vary(0.16),
    nerve: gift ? round(1.15 + r() * 0.1) : vary(0.2),
    handling: vary(0.1),
    pace: round(1 + (r() - 0.5) * 0.08),
    maxHp: gift === 'ironhide' ? 130 : gift ? 120 : 100,
    gift,
    helmet: false,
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

// Fresh volunteers after every battle. Later in the war, Unusuals come
// looking for work, at a price.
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
    const gift = pick(r, ['ironhide', 'farsight', 'shade', 'mender', 'bugle'])
    const unusual = recruit(c, r, 0.8, gift)
    unusual.price = 240 + Math.round(r() * 80)
    list.push(unusual)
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

// Default deployment: every fit soldier in a section by duty, along the
// home trench, in a loose line. The player then moves anyone anywhere.
const homes = [
  { x: -30, z: 40 },
  { x: -10, z: 40 },
  { x: 10, z: 44 },
  { x: 30, z: 40 },
  { x: 0, z: 47 },
]
export function defaultPlan(c) {
  const orders = homes.map((h) => ({ ...h }))
  const posts = {}
  const filled = [0, 0, 0, 0, 0]
  for (const s of fit(c)) {
    const duty = dutyOf(s)
    // Small companies fight as one section; bigger ones split by duty.
    const squad = fit(c).length <= 6 ? 0 : duty
    const i = filled[squad]++
    posts[s.id] = { squad, dx: ((i % 6) - 2.5) * 1.8, dz: Math.floor(i / 6) * 2.2 }
  }
  return { orders, posts }
}
// Keep the plan in step with the roster: new soldiers join the first
// section, the dead and wounded drop out.
export function currentPlan(c) {
  const plan = c.plan ?? defaultPlan(c)
  const ready = new Set(fit(c).map((s) => s.id))
  for (const id of Object.keys(plan.posts)) if (!ready.has(Number(id))) delete plan.posts[id]
  for (const s of fit(c))
    if (!plan.posts[s.id] && !s.reserve) {
      const taken = Object.values(plan.posts).filter((p) => p.squad === 0).length
      plan.posts[s.id] = { squad: 0, dx: ((taken % 6) - 2.5) * 1.8, dz: 2.2 + Math.floor(taken / 6) * 2.2 }
    }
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
      aim: s.aim,
      nerve: s.nerve,
      handling: s.handling,
      pace: s.pace,
      maxHp: s.maxHp,
      gift: s.gift,
      helmet: s.helmet,
      armour: s.armour,
      frag: s.pouch ? 2 : 1,
      smoke: s.canister ? 2 : 1,
    })
  }
  const count = blue.reduce((n, q) => n + q.members.length, 0)
  return {
    blue,
    enemy: {
      count: Math.max(4, Math.min(50, Math.round(count * m.ratio))),
      tier: m.tier,
      gifts: m.gifts ?? [],
      risen: m.risen ?? 0,
      lying: m.lying ?? 0,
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
  const medics = mine.some((u) => u.hp > 0 && (u.role === 4 || u.gift === 'mender'))
  const flags = s.flags.filter((f) => f.owner === 0).length
  const soldiers = foes.filter((u) => u.kind !== 'risen').length,
    dead = foes.length - soldiers
  // A retreat earns bounties only; a lost fight still pays a little upkeep.
  const pay = {
    base: s.retreat ? 0 : Math.round(m.reward * (won ? 1 : s.winner === 2 ? 0.6 : 0.35)),
    kills: soldiers * 6 + dead * 3,
    flags: flags * 15,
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
      if (u.kills || accuracy > 0.25) boost('aim', 0.006 * Math.min(4, u.kills) + (accuracy > 0.25 ? 0.01 : 0), 'Aim')
      if (fought) boost('nerve', 0.012, 'Nerve')
      if (u.shots >= 15) boost('handling', 0.01, 'Handling')
      if (u.flagTime > 20) boost('pace', 0.006, 'Pace')
      v.xp += xp
      const rank = rankOf(v.xp)
      if (rank > v.rank) {
        v.rank = rank
        boost('aim', 0.02, '')
        boost('nerve', 0.03, '')
        boost('maxHp', 4, 'Health')
        entry.promoted = ranks[rank].name
      }
      report.soldiers.push(entry)
    } else {
      // Not everyone who falls is dead. The stretcher bearers find some,
      // more often when a medic lives and the field is ours.
      const chance = 0.3 + (medics ? 0.2 : 0) + (won ? 0.15 : 0)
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
  c.log.push({ mission: m.name, won, pay: pay.total, lost: report.fallen.length })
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
