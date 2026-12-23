import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newCampaign,
  setup,
  settle,
  buyWeapon,
  equip,
  hire,
  buyGear,
  toggleMedic,
  stock,
  fit,
  dutyOf,
  mission,
  missions,
  currentPlan,
  valid,
  ranks,
} from '../src/campaign.js'
import { create, advance } from '../src/battle.js'
import { weapons } from '../src/arsenal.js'

function fight(c, ticks = 9000) {
  const s = create(setup(c), 1234 + c.battles)
  while (s.winner < 0 && s.tick < ticks) advance(s)
  return s
}

test('a new company is five riflemen with old rifles and a little money', () => {
  const c = newCampaign(7)
  assert.equal(c.roster.length, 5)
  assert.ok(c.roster.every((s) => s.weapon === 'lebel' && s.status === 'fit' && s.rank === 0))
  assert.ok(c.money > 0 && c.money < 250)
  assert.ok(c.recruits.length >= 3)
  assert.ok(valid(JSON.parse(JSON.stringify(c))))
})

test('the quartermaster sells by tier, equips from the armoury and keeps the old rifle', () => {
  const c = newCampaign(3)
  c.money = 1000
  const early = stock(c)
  assert.ok(!early.some((w) => w.tier > 1))
  const smg = early.find((w) => w.id === 'trenchgun')
  assert.ok(buyWeapon(c, smg.id))
  assert.equal(c.money, 1000 - smg.price)
  const s = c.roster[0]
  assert.ok(equip(c, s.id, smg.id))
  assert.equal(s.weapon, smg.id)
  assert.equal(c.armoury.lebel, 1)
  assert.equal(dutyOf(s), 1)
  assert.ok(!toggleMedic(c, s.id), 'no medic with a trench gun')
  assert.ok(toggleMedic(c, c.roster[1].id))
  assert.equal(dutyOf(c.roster[1]), 4)
  assert.ok(buyGear(c, s.id, 'helmet'))
  assert.ok(!buyGear(c, s.id, 'helmet'), 'one helmet each')
  const before = c.roster.length
  assert.ok(hire(c, c.recruits[0].id))
  assert.equal(c.roster.length, before + 1)
})

test('a campaign battle fields exactly the deployed soldiers against a scaled enemy', () => {
  const c = newCampaign(11)
  c.chapter = 3
  const plan = currentPlan(c)
  const id = c.roster[2].id
  plan.posts[id] = { squad: 3, dx: -4, dz: 2 }
  const spec = setup(c)
  assert.equal(spec.blue.reduce((n, q) => n + q.members.length, 0), 5)
  assert.equal(spec.enemy.count, Math.round(5 * mission(c).ratio))
  const s = create(spec, 5)
  assert.equal(s.counts[0], 5)
  const placed = s.units.find((u) => u.ref === id)
  assert.equal(placed.squad, 3)
  assert.ok(Math.abs(placed.x - (plan.orders[3].x - 4)) < 0.01)
  assert.equal(s.counts[1], spec.enemy.count)
  assert.ok(s.units.every((u) => u.side === 0 || u.ref === undefined))
})

test('settling a battle pays, promotes survivors a little and buries or patches the fallen', () => {
  const c = newCampaign(21)
  for (let i = 0; i < 4; i++) hire(Object.assign(c, { money: 999 }), c.recruits[0]?.id)
  const startMoney = (c.money = 100)
  const before = new Map(c.roster.map((s) => [s.id, { ...s }]))
  const s = fight(c)
  const report = settle(c, s)
  assert.equal(report.pay.total, c.money - startMoney)
  assert.ok(report.pay.total > 0)
  assert.equal(c.battles, 1)
  assert.equal(c.chapter, s.winner === 0 ? 1 : 0)
  for (const entry of report.soldiers) {
    const v = c.roster.find((x) => x.id === entry.id),
      was = before.get(entry.id)
    assert.ok(v.xp > was.xp)
    assert.ok(v.nerve >= was.nerve && v.aim >= was.aim && v.aim <= 1.35)
  }
  const fallen = report.fallen.length + report.wounded.length
  assert.equal(fallen + report.soldiers.length, s.counts[0])
  for (const w of report.wounded) assert.equal(c.roster.find((x) => x.id === w.id).status, 'wounded')
  for (const f of report.fallen) assert.ok(!c.roster.some((x) => x.id === f.id))
  assert.equal(c.fallen.length, report.fallen.length)
  assert.ok(valid(JSON.parse(JSON.stringify(c))))
})

test('veterans rise through the ranks, and stats stay within human limits', () => {
  const c = newCampaign(4)
  const vet = c.roster[0]
  for (let i = 0; i < 40; i++) {
    const s = create(setup(c), 90 + i)
    const u = s.units.find((v) => v.ref === vet.id)
    for (const v of s.units) if (v.side === 1) v.hp = 0
    Object.assign(u, { kills: 4, shots: 30, hits: 12, dealt: 400, flagTime: 40 })
    s.winner = 0
    for (const v of c.roster) v.status = 'fit'
    settle(c, s)
    if (!c.roster.includes(vet)) break
  }
  assert.equal(vet.rank, ranks.length - 1)
  assert.ok(vet.aim <= 1.35 && vet.aim > 1.2)
  assert.ok(vet.nerve <= 1.45 && vet.maxHp <= 135 && vet.maxHp > 100)
})

test('the story escalates and never strands an empty company', () => {
  for (let i = 1; i < missions.length; i++) {
    assert.ok(missions[i].tier >= missions[i - 1].tier)
    // No two nights in a row are won the same way.
    assert.notEqual(missions[i].mode + missions[i].place, missions[i - 1].mode + missions[i - 1].place)
  }
  assert.equal(new Set(missions.map((m) => m.mode)).size, 4)
  const c = newCampaign(9)
  c.chapter = missions.length + 3
  assert.match(mission(c).name, /Holding Action/)
  const s = create(setup(c), 3)
  for (const u of s.units) if (u.side === 0) u.hp = 0
  s.winner = 1
  c.money = 0
  const report = settle(c, s)
  assert.ok(fit(c).length > 0 || c.roster.some((v) => v.status === 'wounded'))
  assert.ok(report.replacements || c.roster.length)
  assert.ok(weapons.length >= 16)
})

test('running away at once earns nothing and teaches nothing', () => {
  const c = newCampaign(31)
  const before = c.money,
    nerve = c.roster.map((v) => v.nerve)
  const s = create(setup(c), 8)
  s.winner = 1
  s.retreat = true
  const report = settle(c, s)
  assert.equal(c.money, before)
  assert.equal(report.pay.total, 0)
  for (const e of report.soldiers) assert.equal(e.xp, 0)
  assert.ok(c.roster.every((v, i) => v.xp === 0 && v.nerve === nerve[i]))
})
