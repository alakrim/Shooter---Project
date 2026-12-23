// Furniture under a plain light: node stuff.cjs <out.png> <dir with things.bin, things.webp, things-n.jpg> <kind:turn:height,...>
const { chromium } = require('playwright')
const [out, dir, list] = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await b.newPage({ viewport: { width: 1000, height: 700 } })
  page.on('pageerror', (e) => console.log('[error]', e.message))
  page.on('console', (m) => /error/i.test(m.type()) && console.log(m.text().slice(0, 300)))
  await page.route(/cellar\/things(-n)?\.(bin|webp|jpg)/, (r) => r.fulfill({ path: dir + '/' + r.request().url().split('/').pop().split('?')[0] }))
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#334">' }))
  await page.goto('http://127.0.0.1:5173/blank')
  await page.evaluate(async (list) => {
    const T = await import('/node_modules/.vite/deps/three.js'),
      { loadThings } = await import('/src/cellar/things.js')
    const surfaces = {},
      t = await loadThings(surfaces),
      all = list.split(',').map((k) => k.split(':'))
    const n = all.length, cols = Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / cols), w = Math.floor(1000 / cols), h = Math.floor(700 / rows)
    const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    r.setSize(1000, 700)
    r.setClearColor(0x3a4048)
    r.toneMapping = T.ACESFilmicToneMapping
    r.setScissorTest(true)
    document.body.append(r.domElement)
    const made = {}
    const plain = (m, surf, thin) => (made[surf + thin] ??= (() => {
      const q = new T.MeshStandardMaterial({ map: surfaces[surf]?.map, roughness: surf === 'glass' ? 0.15 : 0.75, metalness: /steel|iron/.test(surf) ? 0.3 : 0, vertexColors: true, side: thin ? 2 : 0 })
      q.onBeforeCompile = (s) => { if (q.map) s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `vMapUv = uv / ${surf === 'sheet' ? '32000.0' : '1024.0'};`); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * 2.0;') }
      q.customProgramCacheKey = () => surf + thin
      return q
    })())
    all.forEach(([kind, turn = 0, lift = 0], i) => {
      const s = new T.Scene(), st = t.stock(kind, 1), k = t.kinds[kind]
      st.begin(); st.add(new T.Matrix4()); st.end()
      st.meshes.forEach((m, j) => { m.material = plain(m, k.parts[j].surf, k.parts[j].thin); s.add(m) })
      const lo = new T.Vector3(...k.lo), hi = new T.Vector3(...k.hi), mid = lo.clone().add(hi).multiplyScalar(0.5), size = hi.clone().sub(lo).length()
      const c = new T.PerspectiveCamera(32, w / h, 0.01, 60), a = (Number(turn) * Math.PI) / 180, e = 0.3 + Number(lift)
      c.position.set(mid.x + Math.sin(a) * Math.cos(e) * size * 1.95, mid.y + Math.sin(e) * size * 1.95, mid.z + Math.cos(a) * Math.cos(e) * size * 1.95)
      c.lookAt(mid)
      s.add(new T.HemisphereLight(0xcfe0ff, 0x665544, 2.2))
      const d = new T.DirectionalLight(0xfff0dd, 2.6)
      d.position.set(mid.x + Math.sin(a - 0.7) * 5, mid.y + 5, mid.z + Math.cos(a - 0.7) * 5); d.target.position.copy(mid)
      s.add(d, d.target)
      const x = (i % cols) * w, y = 700 - (Math.floor(i / cols) + 1) * h
      r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.render(s, c)
    })
  }, list)
  await page.screenshot({ path: out })
  await b.close()
})().catch((e) => { console.log('FAILED', e.message); process.exit(1) })
