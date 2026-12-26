// A line to one other device on the same network. Somebody opens a door, gets
// an address to read out, and decides who is let in; from then on either side
// can say things to the other and they arrive in order.
//
// The app has a small server of its own behind a message port (Room.java). A
// browser talks to whoever sent it the page: a phone, or `npm run host`.
//
//   us      host | build | join <address> | knock | admit | refuse | data <text>
//   them    net <name and key> | door <address> | knock | away | open | data <text>
//           wifi | stuck | busy | closed
//
// Over a WebSocket the word `data` is left out once the line is open.
const here = 3000,
  patience = 45000,
  // Somebody who has another app in front, or is on the phone, comes back.
  longer = 600000
const hidden = () => !!globalThis.document?.hidden

// `ports` answers with the app's message port, or nothing in a browser.
export function line(port, on) {
  let state = 'new',
    socket = null,
    beat = 0,
    heard = 0,
    // When we last looked, and whether the other one has put the game aside.
    awake = 0,
    aside = false
  const l = {
    get state() { return state },
    // How long since the last word, in milliseconds.
    get silence() { return state === 'open' ? performance.now() - heard : 0 },
    host: () => begin('host'),
    // The phone makes a network of its own first.
    build: () => begin('build'),
    join: (address) => begin(port ? 'join ' + address : 'knock'),
    admit: () => say('admit'),
    refuse: () => say('refuse'),
    send(what) {
      if (state !== 'open') return
      const text = JSON.stringify(what)
      if (port) port.postMessage('data ' + text)
      else if (socket.readyState === 1) socket.send(text)
    },
    close: () => end('left', true),
  }
  const say = (word) => (port ? port.postMessage(word) : socket?.readyState === 1 && socket.send(word))
  function end(why, mine) {
    if (state === 'closed') return
    state = 'closed'
    clearInterval(beat)
    globalThis.document?.removeEventListener('visibilitychange', nod)
    if (port) {
      port.onmessage = null
      if (mine || why === 'lost') port.postMessage('close')
    } else {
      socket.onclose = socket.onmessage = null
      socket.close()
    }
    if (!mine) on.closed?.(why)
  }
  function nod() {
    const now = performance.now()
    // We were asleep ourselves: what was said meanwhile has yet to be read.
    if (now - awake > here * 3) heard = now
    awake = now
    l.send({ k: 'here', aside: hidden() })
    if (l.silence > (aside ? longer : patience)) end('lost')
  }
  function open() {
    state = 'open'
    heard = performance.now()
    awake = heard
    beat = setInterval(nod, here)
    globalThis.document?.addEventListener('visibilitychange', nod)
    on.open?.()
  }
  function hear(text) {
    if (state === 'open' && (!port || text.startsWith('data '))) {
      heard = performance.now()
      let what
      try {
        what = JSON.parse(port ? text.slice(5) : text)
      } catch {
        return end('closed')
      }
      if (!what || typeof what !== 'object') return
      if (what.k !== 'here') on.data?.(what)
      else if ('aside' in what) aside = !!what.aside
      return
    }
    if (text.startsWith('net ')) on.net?.(JSON.parse(text.slice(4)))
    else if (text.startsWith('door ')) {
      state = 'door'
      on.door?.(text.slice(5))
    } else if (text === 'knock') on.knock?.()
    else if (text === 'away') on.away?.()
    else if (text === 'open') open()
    else if (['wifi', 'stuck', 'closed', 'busy'].includes(text)) end(text)
  }
  function begin(word) {
    state = 'asking'
    if (port) {
      port.onmessage = (e) => hear(String(e.data))
      return port.postMessage(word)
    }
    socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room')
    socket.onopen = () => socket.send(word)
    socket.onmessage = (e) => hear(String(e.data))
    socket.onclose = () => end('closed')
  }
  return l
}
