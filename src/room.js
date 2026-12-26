import { whole } from './glass.js'
import { battleLine } from './lan.js'
import { line } from './link.js'
import { maps } from './cellar/kept.js'
import { $, button, dialog, el } from './ui.js'
import { t } from './words.js'

// Two people, each on a device of their own. One opens the door and reads out
// an address, the other opens it in any browser and knocks. The room stays
// open between two games, until one of them leaves.
//
//   host → guest   go { to, map, seed, size }, start, and whatever the game says
//   guest → host   ready, and whatever the game says
const version = typeof __VERSION__ === 'undefined' ? 'dev' : __VERSION__
let l = null,
  port = null,
  // Whether this phone can make a network of its own.
  builds = false,
  lead = false,
  games = null,
  // The game that is being played: { hear(what), lost() }.
  playing = null,
  // What came for a game that is still being fetched.
  early = []

// `games` is what the title screen can start: cellar(options), battle(options), home().
export function enable(channel, ways, own = false) {
  port = channel
  builds = own
  games = ways
}
export const inRoom = () => l?.state === 'open'
const modal = $('#modal')
const back = (text, action) => Object.assign(button(t(text), action, { kind: 'plain' }), { id: 'cancel' })
// Whichever way the dialog is closed, it has to mean something.
function ask(nodes, away) {
  dialog(...nodes)
  modal.oncancel = (e) => {
    e.preventDefault()
    away()
  }
}
function shut() {
  modal.oncancel = null
  if (modal.open) modal.close()
}

export function friend() {
  if (inRoom()) return lobby()
  ask(
    [
      el('h2', t('Play with a friend')),
      el('p', t('Two of you, each on your own screen, on the same Wi-Fi. No internet is needed, and the other one needs nothing but a browser.')),
      button(t('Open the door'), () => open(), { kind: 'primary' }),
      ...(builds ? [button(t('No Wi-Fi here'), alone)] : []),
      ...(port ? [button(t('Join somebody'), join)] : []),
      back('Back', shut),
    ],
    shut,
  )
}
function leave() {
  l?.close()
  l = null
  shut()
}
// The phone makes a Wi-Fi of its own for the two of them.
function alone() {
  ask(
    [
      el('h2', t('No Wi-Fi here')),
      el('p', t('Then this phone makes a small one of its own, just for the two of you. If Android asks about nearby devices, allow it. It is needed for this and nothing else.')),
      button(t('Make our own'), () => open(true), { kind: 'primary' }),
      back('Back', friend),
    ],
    friend,
  )
}
function open(own) {
  lead = true
  let at = '',
    net = null
  const read = () => {
    if (at && net) {
      const steps = el('ol', '', 'steps')
      for (const [text, ...what] of [
        [t('On the other device, join this Wi-Fi. It has no internet, so stay on it if the device complains.'), [t('Name'), net.name], [t('Password'), net.key]],
        [t('Then type this into its browser. You are asked before anybody is let in.'), ['', at]],
      ]) {
        const step = el('li', text)
        for (const [name, value] of what) {
          const row = el('p')
          if (name) row.append(el('span', name))
          row.append(el('b', value))
          step.append(row)
        }
        steps.append(step)
      }
      return ask([steps, back('Close the door', leave)], leave)
    }
    const head = el('h2', at || t('One moment…'))
    head.classList.toggle('address', !!at)
    ask([head, el('p', at && t('Type this into the browser of the other device: Edge, Chrome, whatever is on it. You are asked before anybody is let in.')), back('Close the door', leave)], leave)
  }
  read()
  l = line(port, {
    net: (what) => (net = what),
    door(address) {
      at = address
      read()
    },
    // He did not wait.
    away: read,
    knock() {
      ask([el('h2', t('Somebody is at the door')), button(t('Let them in'), () => l.admit(), { kind: 'primary' }), back('Not now', () => (l.refuse(), leave()))], () => (l.refuse(), leave()))
    },
    open: greet,
    data: hear,
    closed: gone,
  })
  own ? l.build() : l.host()
}
// From the app: there is no address bar, so it is asked for here.
function join() {
  const at = Object.assign(el('input'), { inputMode: 'decimal', placeholder: '192.168.1.23:8080', maxLength: 21, autocomplete: 'off' })
  at.setAttribute('aria-label', t('Address'))
  ask([el('h2', t('Join somebody')), el('p', t('The other one opens the door and reads out the address.')), at, button(t('Knock'), () => at.value.trim() && knock(at.value.trim().replace(/,/g, '.').replace(/^http:\/\//, '')), { kind: 'primary' }), back('Back', friend)], friend)
}
export function knock(address) {
  lead = false
  ask([el('h2', t('You have knocked')), el('p', t('Your friend has to let you in.')), back('Go away', leave)], leave)
  l = line(port, { open: greet, data: hear, closed: gone })
  l.join(address)
}
function gone(why) {
  l = null
  const was = playing
  playing = null
  if (was) return was.lost()
  const [head, text] = {
    busy: [t('Somebody else is in there'), t('Only two can meet in one room.')],
    wifi: [t('No Wi-Fi'), t('Join the Wi-Fi your friend is on, or turn on the hotspot of this phone and let the other device join that.')],
    stuck: [t('This phone would not do it'), t('Turn on the hotspot in the settings of the phone, let the other device join that, and then open the door.')],
  }[why] ?? [t('The door is shut'), t('Nobody opened, or the connection dropped. Check that both of you are on the same Wi-Fi.')]
  ask(
    [
      el('h2', head),
      el('p', text),
      ...(why === 'wifi' && builds ? [button(t('Make our own'), alone, { kind: 'primary' }), back('Back', shut)] : [button(t('Back'), shut, { kind: 'primary' })]),
    ],
    shut,
  )
}

// Two phones may have two different games on them. A browser always gets ours.
function greet() {
  l.send({ k: 'hello', v: version })
  lobby()
}
function strangers() {
  leave()
  ask([el('h2', t('Two different games')), el('p', t('Both of you need the same version of Ashline. This one is {n}.', { n: version })), button(t('Back'), shut, { kind: 'primary' })], shut)
}

// --- between two games -----------------------------------------------------------
function lobby() {
  playing = null
  if (!inRoom()) return
  if (!lead)
    // A browser keeps quiet until it has been touched, and a controller is no touch.
    return ask([el('h2', t('You are in')), el('p', t('Your friend chooses where the two of you go.')), ...(navigator.userActivation?.hasBeenActive === false ? [el('p', t('Touch the screen once, or there will be no sound.'), 'soft')] : []), ...whole(), back('Leave', leave)], leave)
  const places = el('div', '', 'places')
  places.append(...maps.map((m) => button(t(m.name), () => go({ to: 'cellar', map: m.id }))), button(t('The ridge, {n} against {n}', { n: games.size() }), () => go({ to: 'battle' })))
  ask(
    [
      el('h2', t('The two of you')),
      el('p', t('Where to?')),
      places,
      back('Leave', leave),
    ],
    leave,
  )
  modal.classList.add('lobby')
}
// Both hear the same word and get ready.
function go(what) {
  early = []
  l.send({ k: 'go', ...what })
  enter(what)
}
function enter(what) {
  shut()
  if (what.to === 'cellar') return games.cellar({ map: what.map, pair: pair() })
  if (what.to === 'battle') return battle()
}
function hear(what) {
  if (what.k === 'hello') return void (what.v !== version && strangers())
  if (what.k === 'go' && !lead) {
    playing = null
    early = []
    return enter(what)
  }
  if (what.k === 'left') return playing?.lost('left')
  if (playing) playing.hear(what)
  else early.push(what)
}
// What a game needs to know about the other one.
function pair() {
  const p = {
    lead,
    send: (what) => l?.send(what),
    get silence() { return l?.silence ?? 0 },
    get here() { return inRoom() },
    listen(game) {
      playing = game
      for (const what of early.splice(0)) game.hear(what)
    },
    // Out of the game, back to where both choose.
    done() {
      if (playing) l?.send({ k: 'left' })
      playing = null
      if (inRoom()) lobby()
    },
  }
  return p
}
async function battle() {
  const mine = pair()
  let their = false,
    own = false
  const { plan, size } = games.plan(),
    // Somebody who hears nothing gets no pictures he would have to catch up on,
    // only the last one, which says how it ended.
    b = battleLine((m) => (!lead || mine.silence < 4000 || m.state.winner !== -1) && mine.send({ k: 'battle', m }), lead ? plan : null, size)
  const began = (msg) => {
    shut()
    games.battle(msg, b, mine.done)
  }
  const both = () => lead && their && own && began(b.begin())
  mine.listen({
    hear(what) {
      if (what.k === 'ready') {
        their = true
        both()
      } else if (what.k === 'battle') {
        const first = b.hear(what.m)
        if (first) began(first)
      }
    },
    lost(why) {
      playing = null
      if (why === 'left' && inRoom()) games.quit()
      else b.lost('closed')
    },
  })
  ask([el('h2', t('Getting the field ready…')), back('Leave', leave)], leave)
  if (!(await games.field())) return leave()
  own = true
  mine.send({ k: 'ready' })
  both()
}
