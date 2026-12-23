import { plays } from './pad.js'
import { el } from './ui.js'

// One picture for two, for a projector or a television: the whole game twice
// on one page, one above the other. The upper half listens to whatever is in
// the hands of this device, the lower half to the other device (remote.js).
// Between them they talk like two devices do, only without a network.
//
// `what` is the game to play, `send` reaches the other device, `over` is told
// when the two of them are finished. Answers { hear(what), lost() }.
export function both({ what, send, over }) {
  const root = el('section')
  root.id = 'both'
  const seats = []
  const far = { a: [0, 0, 0, 0], b: [], taps: [], t: [0, 0], r: false, kind: 'glass', tell: (news) => send({ k: 'tell', ...news }) }
  const game = { ...what, one: 0 }
  let done = false,
    waited = false
  function end() {
    if (done) return
    done = true
    delete window.ashlineSeats
    release()
    // The halves put their things away before they are taken off the page.
    setTimeout(() => root.remove(), 60)
    over()
  }
  // The page around them has nothing to do with the buttons meanwhile.
  const release = plays({ live: () => true, press() {}, turn() {}, back: () => root.firstChild.contentWindow.ashlineBack?.() })
  window.ashlineSeats = {
    pads: () => navigator.getGamepads?.() ?? [],
    far,
    sit(n, seat) {
      seats[n] = seat
      if (!seats[0] || !seats[1]) return
      seats[1].wait()
      seats[0].enter(game)
    },
    say(n, text) {
      // The second one starts once the first has everything. Both need the same
      // files, and one of them asking is enough.
      if (!n && !waited && JSON.parse(text).k === 'ready') {
        waited = true
        seats[1].enter(game)
      }
      setTimeout(() => done || seats[1 - n]?.hear(text), 0)
    },
    over: end,
  }
  for (const n of [0, 1]) {
    const half = Object.assign(document.createElement('iframe'), { src: 'index.html#seat=' + n, allow: 'gamepad; autoplay; fullscreen' })
    root.append(half)
  }
  document.body.insertBefore(root, document.querySelector('#modal'))
  return {
    hear(m) {
      if (m.k !== 'pad') return
      far.taps.push(...m.b.filter((n) => !far.b.includes(n)))
      Object.assign(far, { a: m.a, b: m.b, r: m.r, kind: m.kind })
      far.t[0] += m.t[0]
      far.t[1] += m.t[1]
    },
    lost: end,
  }
}
