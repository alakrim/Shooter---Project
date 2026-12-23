import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import { host } from '../server.js'

// The computer and the phone keep the same room. Both are asked the same things.
const dir = mkdtempSync(join(tmpdir(), 'room-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const root = new URL('..', import.meta.url).pathname
const { JAVA_TOOL_OPTIONS, _JAVA_OPTIONS, ...env } = process.env
const java = { env }
const made = spawnSync('java', ['-m', 'jdk.compiler/com.sun.tools.javac.Main', '-d', dir, root + 'android/Room.java', root + 'test/RoomTest.java'], java)
mkdirSync(dir + '/page/cellar', { recursive: true })
writeFileSync(dir + '/page/index.html', '<!doctype html><head><title>x</title></head>')
writeFileSync(dir + '/page/cellar/big.bin', Buffer.alloc(300000, 7))

// Somebody who says things and remembers what he was told.
function talker(say) {
  const told = [],
    waits = []
  return {
    say,
    hear: (text) => (waits.length ? waits.shift()(text) : told.push(text)),
    next: () => (told.length ? Promise.resolve(told.shift()) : new Promise((r) => waits.push(r))),
    told,
  }
}
function phone(t) {
  const p = spawn('java', ['-cp', dir, 'game.ashline.ridge.RoomTest', dir + '/page'], { ...java, stdio: ['pipe', 'pipe', 'inherit'] })
  t.after(() => p.kill())
  const one = talker((word) => p.stdin.write(word + '\n'))
  let rest = ''
  p.stdout.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n')
    rest = lines.pop()
    for (const l of lines) one.hear(l)
  })
  return one
}
async function visitor(t, at, headers) {
  const ws = new WebSocket('ws://' + at + '/room', { headers })
  t.after(() => ws.terminate())
  const one = talker((word) => ws.send(word))
  ws.on('message', (m) => one.hear(m.toString()))
  ws.on('close', () => one.hear('[gone]'))
  ws.on('error', () => {})
  one.ws = ws
  await new Promise((r) => ws.on('open', r).on('close', r))
  return one
}
async function computer(t) {
  const server = host().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const one = await visitor(t, '127.0.0.1:' + server.address().port),
    { say, hear } = one
  // The page leaves out the word `data` once the line is open; so does this.
  let open = false
  one.ws.removeAllListeners('message')
  one.ws.on('message', (m) => {
    hear((open ? 'data ' : '') + m)
    if (m.toString() === 'open') open = true
  })
  one.say = (word) => (word === 'close' ? one.ws.close() : say(word.replace(/^data /, '')))
  return one
}
const get = (at, path, headers = {}) =>
  new Promise((done, fail) => {
    const [hostname, port] = at.split(':')
    http.get({ hostname, port, path, headers }, (r) => {
      const parts = []
      r.on('data', (d) => parts.push(d)).on('end', () => done({ status: r.statusCode, type: r.headers['content-type'], body: Buffer.concat(parts) }))
    }).on('error', fail)
  })

for (const [name, make] of [['computer', computer], ['phone', phone]]) {
  const skip = name === 'phone' && made.status !== 0 && 'no Java here'
  test('the ' + name + ' opens a door, asks, and carries every word in order', { timeout: 20000, skip }, async (t) => {
    const h = await make(t)
    h.say('host')
    const at = (await h.next()).replace('door ', '').replace(/^[\d.]+/, '127.0.0.1')
    assert.match(at, /^127\.0\.0\.1:\d+$/)
    // Strangers' pages may not knock.
    const bad = await visitor(t, at, { Origin: 'http://example.com' })
    assert.equal(await bad.next(), '[gone]')
    // Somebody who does not wait.
    const first = await visitor(t, at, { Origin: 'http://' + at })
    first.say('knock')
    assert.equal(await h.next(), 'knock')
    first.ws.close()
    assert.equal(await h.next(), 'away')
    // Somebody who is sent away.
    const second = await visitor(t, at)
    second.say('knock')
    assert.equal(await h.next(), 'knock')
    h.say('refuse')
    assert.equal(await second.next(), 'closed')
    second.ws.close()
    // The right one. The one after that finds the room full.
    const g = await visitor(t, at)
    g.say('knock')
    assert.equal(await h.next(), 'knock')
    const late = await visitor(t, at)
    late.say('knock')
    assert.equal(await late.next(), 'busy')
    h.say('admit')
    assert.equal(await g.next(), 'open')
    assert.equal(await h.next(), 'open')
    const later = await visitor(t, at)
    later.say('knock')
    assert.equal(await later.next(), 'busy')
    const long = 'ñ—' + 'x'.repeat(90000)
    for (let i = 0; i < 60; i++) {
      h.say('data {"a":' + i + '}' + (i % 9 ? '' : long))
      g.say('{"b":' + i + '}' + (i % 20 ? '' : long))
    }
    for (let i = 0; i < 60; i++) {
      assert.equal(await g.next(), '{"a":' + i + '}' + (i % 9 ? '' : long))
      assert.equal(await h.next(), 'data {"b":' + i + '}' + (i % 20 ? '' : long))
    }
    g.ws.close()
    if (name === 'phone') assert.equal(await h.next(), 'closed')
    else assert.equal(await h.next(), '[gone]')
  })
}

test('the phone hands out the game and nothing else', { timeout: 20000, skip: made.status !== 0 && 'no Java here' }, async (t) => {
  const h = phone(t)
  h.say('host')
  const at = (await h.next()).slice(5)
  const page = await get(at, '/?x=1')
  assert.equal(page.status, 200)
  assert.match(page.type, /text\/html/)
  assert.match(page.body.toString(), /<head><meta name="coop" content="guest">/)
  const many = await Promise.all(Array.from({ length: 12 }, () => get(at, '/cellar/big.bin')))
  for (const f of many) assert.ok(f.status === 200 && f.body.length === 300000 && f.body.every((b) => b === 7))
  for (const path of ['/../RoomTest.class', '/cellar/%2e%2e/index.html', '/cellar/', '/nothing.js', '//etc/passwd', '/cellar/big'])
    assert.equal((await get(at, path)).status, 404, path)
  // A page elsewhere that has made its own name point here.
  assert.equal((await get(at, '/', { Host: 'evil.example' })).status, 403)
})

test('two phones find each other by the address', { timeout: 20000, skip: made.status !== 0 && 'no Java here' }, async (t) => {
  const h = phone(t),
    g = phone(t),
    lost = phone(t)
  h.say('host')
  const at = (await h.next()).slice(5)
  lost.say('join 127.0.0.1:9')
  assert.equal(await lost.next(), 'closed')
  g.say('join ' + at)
  assert.equal(await h.next(), 'knock')
  h.say('admit')
  assert.equal(await h.next(), 'open')
  assert.equal(await g.next(), 'open')
  for (let i = 0; i < 200; i++) {
    h.say('data h' + i)
    g.say('data g' + 'é'.repeat(i * 9))
  }
  for (let i = 0; i < 200; i++) {
    assert.equal(await g.next(), 'data h' + i)
    assert.equal(await h.next(), 'data g' + 'é'.repeat(i * 9))
  }
  // What is said last still arrives.
  h.say('data bye')
  h.say('close')
  assert.equal(await g.next(), 'data bye')
  assert.equal(await g.next(), 'closed')
})
