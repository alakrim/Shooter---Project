import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audio, reportMix } from '../src/sound.js'
import { Mud, spray } from '../src/mud.js'
import whispers from '../src/whispers.json' with { type: 'json' }
import cues from '../src/sounds.json' with { type: 'json' }

const player = { id: 3, x: 0, z: 0, yaw: 0, hp: 92, walking: false, suppression: 0, load: 0 }
test('mud responds to distance, camera direction and surviving cover while leaving the sight clear', () => {
  const shell = { x: 4, z: 0 }
  const near = spray(shell, player, 0, 45)
  const far = spray({ x: 13, z: 0 }, player, 0, 45)
  assert.ok(near.length > far.length)
  assert.ok(near.length > spray(shell, player, 0, 45, true).length)
  assert.deepEqual(spray({ x: 17, z: 0 }, player, 0, 45), [])
  const reversed = spray(shell, player, Math.PI, 45)
  assert.ok(near[0].x > 0.5 && reversed[0].x < 0.5)
  for (const d of [...near, ...reversed, ...far]) {
    assert.ok(Math.abs(d.x - 0.5) > d.size / 2 + 0.05)
    assert.ok(d.life > 0 && d.age < 0)
  }
})
test('overlapping splashes are bounded and clear on expiry or transfer', () => {
  const mud = Object.assign(Object.create(Mud.prototype), { drops: [], stamps: [] })
  const ctx = { save() {}, restore() {} }
  for (let i = 0; i < 20; i++) mud.burst({ x: 1, z: 0 }, player, 0, i)
  assert.equal(mud.drops.length, 32)
  mud.draw(ctx, 900, 450, 10, 90)
  assert.equal(mud.drops.length, 0)
  mud.burst({ x: 1, z: 0 }, player, 0, 4)
  mud.reset()
  assert.equal(mud.drops.length, 0)
})
test('solid cover muffles a gun report and a breach restores it', () => {
  const shot = { id: 25, x: 0, y: 1.55, z: -7 }
  const open = reportMix(shot, player, [])
  const blocked = reportMix(shot, player, [{ x: 0, z: -4, w: 4, d: 1, top: 2.6 }])
  assert.ok(blocked.hz < open.hz && blocked.gain < open.gain)
  assert.equal(open.delay, 7 / 343)
  assert.ok(blocked.mid && !open.mid)
  assert.ok(reportMix({ ...shot, z: -28 }, player, []).mid)
  assert.equal(reportMix({ ...shot, id: 3 }, player, []).delay, 0)
})
test('a direct hit at high health triggers a gasp and fast breathing that recovers, without stacking', () => {
  const calls = []
  const param = { setTargetAtTime() {} }
  const mix = {
    ...audio,
    active: true,
    ctx: { currentTime: 0 },
    bank: {},
    internal: new Set(),
    outside: { frequency: param },
    rain: [],
    warning: { gain: param },
    sample(...args) {
      calls.push(args)
    },
    voice() {},
  }
  const update = (tick) => {
    mix.ctx.currentTime = tick / 30
    mix.update({ tick }, player, 0)
  }
  const hit = { kind: 'hit', x: 0, z: 0, id: 3, by: 26, dead: false }
  mix.reset()
  update(1)
  mix.event({ ...hit, id: 4 }, player)
  assert.equal(mix.panic, 0)
  mix.event(hit, player)
  update(2)
  mix.event(hit, player)
  assert.equal(calls.filter(([id]) => id.startsWith('hurt')).length, 1)
  update(9)
  const gasp = calls.find(([id]) => id.startsWith('pant'))
  assert.ok(gasp[1] > 1 && gasp[3] > 1 && gasp[4])
  assert.ok(mix.breath - mix.ctx.currentTime < 1.17)
  update(150)
  assert.ok(calls.at(-1)[1] < gasp[1])
  update(240)
  assert.equal(mix.panic, 0)
  mix.event(hit, player)
  mix.reset()
  assert.equal(mix.panic, 0)
})
function checkCues(name, expectedRate, ranges) {
  const file = readFileSync(new URL('../src/' + name, import.meta.url))
  const header = file.indexOf(Buffer.from('vorbis'))
  assert.ok(header > 0)
  assert.equal(file[header + 10], 1)
  const rate = file.readUInt32LE(header + 11)
  assert.equal(rate, expectedRate)
  const end = file.lastIndexOf(Buffer.from('OggS'))
  const duration = Number(file.readBigUInt64LE(end + 6)) / rate
  let prev = 0
  for (const [offset, length] of ranges) {
    assert.ok(offset >= prev && length > 0)
    prev = offset + length
    assert.ok(prev <= duration)
  }
}
test('first-contact lines fit the mono whisper bank and have unique scripts', () => {
  assert.equal(whispers.length, 10)
  assert.equal(new Set(whispers.map(([text]) => text)).size, whispers.length)
  checkCues('whispers.ogg', 16000, whispers.map(([, offset, length]) => [offset, length]))
})
test('audio cue ranges stay separate and fit the bundled mono Vorbis stream', () => {
  checkCues('field.ogg', 32000, Object.values(cues))
  for (let r = 0; r < 5; r++) for (let j = 0; j < 3; j++) assert.ok(cues['fire' + r + j])
})
test('a frag has a smaller mud radius and a shorter report than artillery', () => {
  const shell = { kind: 'shell', x: 6, z: 0 }
  const frag = { ...shell, frag: true }
  assert.ok(spray(shell, player, 0, 9).length > spray(frag, player, 0, 9).length)
  assert.deepEqual(spray({ ...frag, x: 9 }, player, 0, 9), [])
  const samples = []
  const mix = {
    ...audio,
    active: true,
    ctx: { currentTime: 0 },
    voices: 0,
    bank: {},
    shock: 0,
    sample(...args) {
      samples.push(args)
    },
    voice() {},
  }
  mix.event(frag, player)
  assert.equal(samples.length, 1)
  const shock = mix.shock
  mix.event(shell, player)
  assert.ok(mix.shock > shock)
  assert.equal(samples.length, 3)
  assert.ok(samples[0][3] > samples[1][3])
  assert.equal(samples[1][5], 6 / 343)
  assert.ok(samples[2][5] > samples[1][5])
})

test('each clip has its own pouch and insertion sounds, including with faster handling', async () => {
  const { weapons, reloadTime } = await import('../src/arsenal.js')
  const weapon = weapons.findIndex((w) => w.reload === 'clip' && w.magazine === w.clip * 2)
  const w = weapons[weapon]
  const calls = []
  const param = { setTargetAtTime() {} }
  const mix = {
    ...audio, active: true, ctx: { currentTime: 0 }, bank: {}, internal: new Set(),
    outside: { frequency: param }, rain: [], warning: { gain: param },
    sample(id, volume, pan, rate, close) {
      if (close) calls.push(id)
    },
    voice() {},
  }
  mix.reset()
  const u = { ...player, weapon, handling: 1.15, ammo: 0 }
  const seconds = reloadTime(w, 0) / u.handling
  for (let tick = 0; tick / 30 < seconds; tick++) {
    mix.ctx.currentTime = tick / 30
    u.load = seconds - tick / 30
    mix.update({ tick }, u, 0)
  }
  assert.deepEqual(calls, ['gear1', 'bolt1', 'gear1', 'bolt1'])
})
