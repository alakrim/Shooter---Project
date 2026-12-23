// Shared bits for pictures of the running game.
exports.go = (js) => `(() => { const g = window.cellarGame, s = g.s, p = s.p, c = g.controls, view = g.view;
  window.made ??= 5000;
  const put = (kind, x, z, yaw = 0, more = {}) => { const hp = more.hp ?? 100; const u = { id: ++window.made, kind, x, z, y: 0, yaw, hp, full: hp, state: 'hunt', t: 0, gone: 0, low: false, high: 0, speed: 0.8, pace: 0, seed: (window.made * 0.377) % 1, look: 0, cd: 0, calm: 9, wait: 0, vx: 0, vz: 0, wind: 0.4, limb: { head: hp * .55, armL: hp * .42, armR: hp * .42, legL: hp * .6, legR: hp * .6 }, ...more }; s.dead.push(u); return u };
  const look = (x, z, yaw, pitch = 0) => { Object.assign(p, { x, z, vx: 0, vz: 0 }); c.yaw = yaw; c.pitch = pitch; view.held.set = false; };
  const pull = (sec = 0.05) => { c.fire = true; g.pass(sec); c.fire = false; };
  const quiet = () => { s.queue.length = 0; s.until = 1e9; s.phase = 'quiet'; s.fear.next = s.fear.omen = 1e9; s.fear.search = s.fear.act = s.nine = null };
  const clean = () => { g.stopped = true; g.view.post.uGrain.value = 0.02; document.querySelector('#cellar').classList.add('away') };
  ${js} })()`
