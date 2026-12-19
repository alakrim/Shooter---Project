import test from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { host } from '../server.js'
import { plan } from '../src/battle.js'
import WebSocket from 'ws'

test(
  'two clients share a battle, swap uniquely and cannot set their own health',
  { timeout: 8000 },
  async (t) => {
    const server = host().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'ws://127.0.0.1:' + server.address().port + '/battle'
    const a = new WebSocket(url),
      b = new WebSocket(url)
    t.after(() => {
      a.terminate()
      b.terminate()
      server.close()
    })
    const read = async (ws) => JSON.parse((await once(ws, 'message'))[0])
    await Promise.all([once(a, 'open'), once(b, 'open')])
    a.send(JSON.stringify({ host: plan() }))
    const { code } = await read(a)
    assert.match(code, /^[A-F0-9]{6}$/)
    b.send(JSON.stringify({ join: code }))
    const [first, second] = await Promise.all([read(a), read(b)])
    assert.notEqual(first.id, second.id)
    assert.deepEqual(first.state, second.state)
    a.send(JSON.stringify({ id: first.id, swap: true, hp: 9999 }))
    let msg = await read(a)
    while (msg.id === first.id) msg = await read(a)
    assert.notEqual(msg.id, second.id)
    assert.equal(msg.ally, second.id)
    assert.equal(msg.state.units[msg.id][3], 100)
    assert.ok(msg.cooldown > msg.state.tick)
    a.close()
    await once(b, 'close')
  },
)
