// A line to one other device on the same network. Somebody opens a door, gets
// an address to read out, and decides who is let in; from then on either side
// can say things to the other and they arrive in order.
//
// The app has a small server of its own behind a message port (Room.java). A
// browser talks to whoever sent it the page: a phone, or `npm run host`.
//
//   us      host | join <address> | knock | admit | refuse | data <text>
//   them    door <address> | knock | away | open | data <text> | wifi | busy | closed
//
// Over a WebSocket the word `data` is left out once the line is open.
const here = 3000,
  patience = 45000

// `ports` answers with the app's message port, or nothing in a browser.
export function line(port, on) {
  let state = 'new',
    socket = null,
    beat = 0,
    heard = 0
  const l = {
    get state() { return state },
    // How long since the last word, in milliseconds.
    get silence() { return state === 'open' ? performance.now() - heard : 0 },
    host: () => begin('host'),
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
    if (port) {
      port.onmessage = null
      if (mine || why === 'lost') port.postMessage('close')
    } else {
      socket.onclose = socket.onmessage = null
      socket.close()
    }
    if (!mine) on.closed?.(why)
  }
  function open() {
    state = 'open'
    heard = performance.now()
    beat = setInterval(() => {
      l.send({ k: 'here' })
      if (l.silence > patience) end('lost')
    }, here)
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
      if (what && typeof what === 'object' && what.k !== 'here') on.data?.(what)
      return
    }
    if (text.startsWith('door ')) {
      state = 'door'
      on.door?.(text.slice(5))
    } else if (text === 'knock') on.knock?.()
    else if (text === 'away') on.away?.()
    else if (text === 'open') open()
    else if (['wifi', 'closed', 'busy'].includes(text)) end(text)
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
