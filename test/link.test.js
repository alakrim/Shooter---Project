import test from 'node:test'
import assert from 'node:assert/strict'
import { line } from '../src/link.js'

// The app's side of the line, with a clock that only moves when it is told to.
function phone(t) {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.timers.enable({ apis: ['setInterval'] })
  const said = [],
    told = [],
    port = { postMessage: (text) => said.push(text) },
    on = Object.fromEntries(['net', 'door', 'knock', 'away', 'open', 'data', 'closed'].map((k) => [k, (v) => told.push(v === undefined ? k : [k, v])])),
    l = line(port, on)
  return {
    l, said, told,
    hear: (data) => port.onmessage({ data }),
    // Three seconds at a time, as the heart of the line beats.
    pass(ms) {
      for (let i = 0; i < ms; i += 3000) (now += 3000, t.mock.timers.tick(3000))
    },
    // The phone put the game to sleep: the clock went on, nothing else did.
    sleep: (ms) => (now += ms),
  }
}
const open = (t) => {
  const p = phone(t)
  p.l.host()
  for (const word of ['door 192.168.1.5:8080', 'knock', 'open']) p.hear(word)
  return p
}

test('a network of its own is announced before the door, and a phone that cannot says so', (t) => {
  const p = phone(t)
  p.l.build()
  assert.deepEqual(p.said, ['build'])
  p.hear('net {"name":"Android 12","key":"a b\\"c"}')
  p.hear('door 192.168.49.1:8080')
  assert.deepEqual(p.told, [['net', { name: 'Android 12', key: 'a b"c' }], ['door', '192.168.49.1:8080']])
  p.hear('stuck')
  assert.deepEqual(p.told.at(-1), ['closed', 'stuck'])
})

test('somebody who is really gone is missed after three quarters of a minute', (t) => {
  const p = open(t)
  p.pass(42000)
  assert.equal(p.l.state, 'open')
  p.pass(6000)
  assert.deepEqual(p.told.at(-1), ['closed', 'lost'])
})

test('somebody who takes a call is waited for', (t) => {
  const p = open(t)
  p.hear('data {"k":"here","aside":true}')
  p.pass(300000)
  assert.equal(p.l.state, 'open')
  // Back again, and then really gone.
  p.hear('data {"k":"here","aside":false}')
  p.pass(48000)
  assert.equal(p.l.state, 'closed')
})

test('whoever was asleep himself does not blame the other one', (t) => {
  const p = open(t)
  p.sleep(240000)
  p.pass(3000)
  assert.equal(p.l.state, 'open')
  p.hear('data {"k":"now","n":1}')
  assert.deepEqual(p.told.at(-1), ['data', { k: 'now', n: 1 }])
  p.pass(48000)
  assert.equal(p.l.state, 'closed')
})
