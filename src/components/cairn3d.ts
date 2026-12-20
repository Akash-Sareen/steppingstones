// The 3D cairn. Loaded on demand so logging never waits for it.
// Stones are procedural (superellipse body, lobed outline) and stacked using contact heights
// computed from their own surface functions. The topple is a scripted ballistic animation,
// not a rigid-body physics solver. The scene redraws only when something changes.
import * as THREE from 'three'
import { EX, GREY } from '../lib/exercises'
import type { ExerciseId } from '../types'

export type StoneKind = ExerciseId | 'gem' | 'grey'
export interface StoneSpec {
  /** a stable number: it seeds the stone's shape */
  id: number
  kind: StoneKind
  /** points for that day, which set the thickness */
  points: number
  /** shown when the stone is tapped */
  tip?: string
}
export interface PileSpec { key: string; name: string; sub: string; stones: StoneSpec[] }
export type SceneData =
  | { mode: 'today'; stones: StoneSpec[] }
  | { mode: 'friends'; piles: PileSpec[] }
  | { mode: 'me'; gems: number }
export type SceneEvent = 'drop' | 'grow' | 'fall' | 'set' | 'tab'

interface Opts {
  reduced: boolean
  onTap: (s: StoneSpec | null) => void
}

const SHAPE: Record<StoneKind, { c: string; rx: number; rz: number; p: number; sq: number }> = {
  walk: { c: EX.walk.color, rx: EX.walk.rx, rz: EX.walk.rz, p: EX.walk.p, sq: 2 },
  pushups: { c: EX.pushups.color, rx: EX.pushups.rx, rz: EX.pushups.rz, p: EX.pushups.p, sq: 2.7 },
  plank: { c: EX.plank.color, rx: EX.plank.rx, rz: EX.plank.rz, p: EX.plank.p, sq: 3 },
  squats: { c: EX.squats.color, rx: EX.squats.rx, rz: EX.squats.rz, p: EX.squats.p, sq: 4.2 },
  grey: { c: GREY, rx: 0.8, rz: 0.7, p: 3, sq: 2.4 },
  gem: { c: '#0a9a9c', rx: 0.66, rz: 0.66, p: 0, sq: 2 },
}

const rnd = (s: number) => { const x = Math.sin(s * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

const NOISE = `varying vec3 vO;float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`

interface Form {
  spec: StoneSpec; h: number; rx: number; rz: number; p: number; rot: number; g: boolean
  R: (f: number) => number
  und: (x: number, z: number, s: number) => number
  at: (x: number, z: number, s: number) => number | null
}

export class Cairn3D {
  private rn: THREE.WebGLRenderer
  private sc = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(24, 1, 0.1, 80)
  private root = new THREE.Group()
  private sun = new THREE.DirectionalLight(0xffffff, 1)
  private hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
  private rim = new THREE.DirectionalLight(0xffffff, 1)
  private env: THREE.Texture
  private ground: THREE.Mesh
  private items: THREE.Mesh[] = []
  private labs: { e: HTMLElement; p: THREE.Vector3 }[] = []
  private az = -0.32
  private vw = { y: 1.5, d: 13, x: 0 }
  private tw: { t: number; d: number; fn: (u: number, dt: number) => void; done?: () => void }[] = []
  private raf = 0
  private lt = 0
  private dark = false
  private mode: SceneData['mode'] = 'today'
  private disposed = false
  private lastData: SceneData | null = null
  private ro: ResizeObserver
  private dn: { x: number; y: number; a: number; m: number } | null = null
  private size = { w: 0, h: 0 }

  constructor(private host: HTMLElement, private cv: HTMLCanvasElement, private labelsEl: HTMLElement, private o: Opts) {
    const rn = (this.rn = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true }))
    rn.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    rn.shadowMap.enabled = true
    rn.shadowMap.type = THREE.PCFShadowMap
    rn.toneMapping = THREE.ACESFilmicToneMapping
    this.sc.add(this.root)
    const sun = this.sun
    sun.position.set(-6, 6.2, 4.6)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 6.5, bottom: -3, near: 1, far: 22 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.02
    sun.target.position.set(0, 1.6, 0)
    this.rim.position.set(5, 3, -6)
    this.sc.add(sun, sun.target, this.hemi, this.rim)

    // a small studio of bright cards for reflections on the gem
    const es = new THREE.Scene()
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8a6f80, side: THREE.BackSide })))
    for (const [x, y, z, s, c] of [[-6, 5, 3, 4, 0xfff0d8], [5, 6, -3, 3, 0xffc8a8], [0, -6, 0, 7, 0x3a2240], [6, 1, 5, 1.6, 0xffffff]] as number[][]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2), side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      es.add(m)
    }
    this.env = new THREE.PMREMGenerator(rn).fromScene(es, 0.03).texture

    this.ground = new THREE.Mesh(new THREE.SphereGeometry(16, 96, 48, 0, 6.2832, 0, 0.6), this.rock('#6d3d55', 3, false, 0))
    this.ground.scale.y = 0.5
    this.ground.position.y = -8
    this.ground.receiveShadow = true
    this.sc.add(this.ground)

    cv.addEventListener('pointerdown', this.down)
    cv.addEventListener('pointermove', this.move)
    cv.addEventListener('pointercancel', () => (this.dn = null))
    cv.addEventListener('pointerup', this.up)
    cv.addEventListener('webglcontextlost', this.lost)
    this.ro = new ResizeObserver(() => this.kick())
    this.ro.observe(host)
  }

  onLost?: () => void
  private lost = (e: Event) => { e.preventDefault(); this.onLost?.() }

  dispose() {
    this.disposed = true
    this.ro.disconnect()
    cancelAnimationFrame(this.raf)
    this.cv.removeEventListener('pointerdown', this.down)
    this.cv.removeEventListener('pointermove', this.move)
    this.cv.removeEventListener('pointerup', this.up)
    this.cv.removeEventListener('webglcontextlost', this.lost)
    this.clear()
    this.ground.geometry.dispose()
    ;(this.ground.material as THREE.Material).dispose()
    this.env.dispose()
    this.rn.dispose()
  }

  // ------------------------------------------------------------- materials
  private rock(color: string, seed: number, vein: boolean, sp = 1) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.84 })
    m.onBeforeCompile = (s: any) => {
      s.uniforms.uS = { value: seed }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uS;' + NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 q=vO+uS*3.7;float br=n3(q*2.1)*.6+n3(q*5.)*.4;float sp=n3(q*42.);float fl=n3(q*23.+9.);
  diffuseColor.rgb*=.74+.5*br;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.9,.86),smoothstep(.8,.92,sp)*${sp ? '.5' : '0.'});diffuseColor.rgb*=1.-smoothstep(.76,.9,fl)*${sp ? '.4' : '.1'};
  ${vein ? 'float vv=abs(vO.y*1.3+vO.x*.34+(n3(q*2.6)-.5)*.34-.02);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.9,.84),smoothstep(.034,.012,vv)*.8);' : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float hb=n3(q*9.)*.02+n3(q*30.)*.006;vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec3 gr=sign(dt)*(dFdx(hb)*r1+dFdy(hb)*r2);normal=normalize(abs(dt)*normal-gr*.9);`)
    }
    m.customProgramCacheKey = () => 'rock' + vein + sp
    return m
  }

  private gemMat() {
    return new THREE.MeshPhysicalMaterial({
      color: 0x0a9a9c, roughness: 0.04, metalness: 0.35, envMap: this.env, envMapIntensity: 1.9, flatShading: true,
      emissive: 0x067f86, emissiveIntensity: this.dark ? 0.9 : 0.28, clearcoat: 1, clearcoatRoughness: 0.05,
    })
  }

  // ------------------------------------------------------------- stone shapes
  private form(spec: StoneSpec, scale = 1): Form {
    const id = spec.id
    const sh = SHAPE[spec.kind]
    const g = spec.kind === 'gem'
    const h = g ? 0.19 : 0.085 + (Math.min(100, spec.points) / 100) * 0.235
    const a = rnd(id + 0.1) * 6.28, b = rnd(id + 0.2) * 6.28, c = rnd(id + 0.3) * 6.28
    const rx = sh.rx * scale * (0.95 + rnd(id + 0.4) * 0.1)
    const rz = sh.rz * scale * (0.95 + rnd(id + 0.5) * 0.1)
    const p = g ? 0 : sh.p
    const rot = g ? 0.3 : rnd(id + 0.6) * 1.1 - 0.55
    const sq = sh.sq
    const R = (f: number) => {
      const C = Math.abs(Math.cos(f)) / rx, Z = Math.abs(Math.sin(f)) / rz
      return Math.pow(Math.pow(C, sq) + Math.pow(Z, sq), -1 / sq) * (1 + 0.045 * Math.cos(2 * f + a) + 0.04 * Math.cos(3 * f + b) + 0.018 * Math.cos(5 * f + c))
    }
    const und = (x: number, z: number, s: number) => 1 + 0.16 * Math.sin(x * 2.6 + a * s) * Math.cos(z * 2.9 + b) + 0.07 * Math.sin(x * 6 + c + z * 4 * s)
    const y = (x: number, z: number, s: number) => {
      if (g) { const r = Math.hypot(x, z); return r < rx * 0.5 ? s * h : r < rx ? s * h * (1 - ((r - rx * 0.5) / (rx * 0.5)) * 0.8) : null }
      const f = Math.atan2(z, x), u = Math.hypot(x, z) / R(f)
      return u >= 1 ? null : s * h * Math.pow(1 - Math.pow(u, p), 1 / p) * und(x, z, s)
    }
    const loc = (x: number, z: number): [number, number] => [x * Math.cos(rot) - z * Math.sin(rot), x * Math.sin(rot) + z * Math.cos(rot)]
    return { spec, h, rx, rz, p, R, und, rot, g, at: (x, z, s) => { const [l, m] = loc(x, z); return y(l, m, s) } }
  }

  private geo(f: Form) {
    const pos: number[] = [], nor: number[] = [], idx: number[] = []
    if (f.g) {
      const N = 8
      const ring = (r: number, y: number, o: number) => [...Array(N)].map((_, i) => { const t = ((i + o) / N) * Math.PI * 2; return [Math.cos(t) * r * f.rx, y, Math.sin(t) * r * f.rx] })
      const A = ring(0.56, f.h, 0), B = ring(1, f.h * 0.22, 0.5), C = ring(0.54, -f.h, 0)
      const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N
        tri([0, f.h, 0], A[j], A[i]); tri(A[i], A[j], B[i]); tri(A[j], B[j], B[i])
        tri(B[i], C[j], C[i]); tri(B[i], B[j], C[j]); tri([0, -f.h, 0], C[i], C[j])
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.computeVertexNormals()
      return g
    }
    const U = 72, V = 36
    const P = (i: number, j: number) => {
      const t = (i / U) * 6.28318530718, v = (j / V - 0.5) * Math.PI
      const C = Math.max(0, Math.cos(v)), s = Math.sin(v), E = 2 / f.p
      const r = f.R(t) * Math.pow(C, E), x = r * Math.cos(t), z = r * Math.sin(t)
      return [x, Math.sign(s) * f.h * Math.pow(Math.abs(s), E) * f.und(x, z, s < 0 ? -1 : 1), z]
    }
    for (let j = 0; j <= V; j++) {
      for (let i = 0; i <= U; i++) {
        pos.push(...P(i, j))
        if (j < 1 || j >= V) nor.push(0, j ? 1 : -1, 0)
        else {
          const l = P(i - 0.4, j), r = P(i + 0.4, j), d = P(i, j - 0.4), u = P(i, j + 0.4)
          const A = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], B = [u[0] - d[0], u[1] - d[1], u[2] - d[2]]
          const n = [B[1] * A[2] - B[2] * A[1], B[2] * A[0] - B[0] * A[2], B[0] * A[1] - B[1] * A[0]]
          const L = Math.hypot(n[0], n[1], n[2]) || 1
          nor.push(n[0] / L, n[1] / L, n[2] / L)
        }
        if (i < U && j < V) { const o = j * (U + 1) + i, q = o + U + 1; idx.push(o, q, o + 1, q, q + 1, o + 1) }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setIndex(idx)
    return g
  }

  private mesh(f: Form) {
    const spec = f.spec
    const m = new THREE.Mesh(this.geo(f), f.g ? this.gemMat() : this.rock(SHAPE[spec.kind].c, rnd(spec.id + 0.7) * 9, rnd(spec.id + 0.8) > 0.6))
    m.castShadow = m.receiveShadow = true
    m.rotation.y = f.rot
    m.userData = { f, spec, h: f.h, gem: f.g }
    return m
  }

  private gy = (x: number, z: number) => -8 + 0.5 * Math.sqrt(Math.max(0, 256 - x * x - z * z))

  /** Each stone rests where its underside first touches the stone below. */
  private stack(list: StoneSpec[], ox: number, s = 1) {
    let prev: Form | null = null, py = 0, px = ox, pz = 0
    return list.map((spec, i) => {
      const t = list.length > 1 ? i / Math.max(6, list.length - 1) : 0
      const f = this.form(spec, s * (1.12 - 0.34 * t))
      const x = ox + (rnd(spec.id + 0.9) - 0.5) * 0.16 * s
      const z = (rnd(spec.id + 1.1) - 0.5) * 0.12 * s
      let y = -99
      for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) {
        const X = x + a * 0.1 * s, Z = z + b * 0.1 * s
        const lo = f.at(X - x, Z - z, -1)
        if (lo == null) continue
        const up = prev ? prev.at(X - px, Z - pz, 1) : this.gy(X, Z)
        if (up == null) continue
        y = Math.max(y, (prev ? py + up : up) - lo)
      }
      y -= 0.012
      if (!prev) y -= 0.05
      prev = f; py = y; px = x; pz = z
      return { spec, f, x, y, z }
    })
  }

  // ------------------------------------------------------------- loop
  private kick = () => { if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.tick) }
  private tween(d: number, fn: (u: number, dt: number) => void, done?: () => void) {
    if (this.o.reduced || document.hidden) { fn(1, 0.016); done?.(); this.kick(); return }
    this.tw.push({ t: 0, d, fn, done })
    this.kick()
  }
  private tick = (t: number) => {
    this.raf = 0
    const dt = Math.min(0.05, (t - this.lt) / 1000 || 0.016)
    this.lt = t
    this.tw = this.tw.filter((w) => {
      w.t += dt
      const u = Math.min(1, w.t / w.d)
      w.fn(u, dt)
      if (u >= 1) w.done?.()
      return u < 1
    })
    this.draw()
    if (this.tw.length) this.kick()
  }

  private draw() {
    const W = this.host.clientWidth, H = this.host.clientHeight
    if (!W || !H) return
    if (this.size.w !== W || this.size.h !== H) {
      this.size = { w: W, h: H }
      this.rn.setSize(W, H, false)
      this.cam.aspect = W / H
      this.cam.updateProjectionMatrix()
    }
    const { az, vw } = this
    const el = 0.13, s = Math.sin(az), c = Math.cos(az), tx = -vw.x * c, tz = vw.x * s
    this.cam.position.set(tx + s * vw.d * Math.cos(el), vw.y + vw.d * Math.sin(el), tz + c * vw.d * Math.cos(el))
    this.cam.lookAt(tx, vw.y, tz)
    // the sun rides with the camera, so the pile keeps a lit and a shaded side while it is turned
    const A = az - 0.92
    this.sun.position.set(Math.sin(A) * 8, 7, Math.cos(A) * 8)
    this.rim.position.set(Math.sin(az + 2.5) * 8, 3.5, Math.cos(az + 2.5) * 8)
    this.rn.render(this.sc, this.cam)
    for (const l of this.labs) {
      const v = l.p.clone().project(this.cam)
      l.e.style.left = (v.x * 0.5 + 0.5) * W + 'px'
      l.e.style.top = (-v.y * 0.5 + 0.5) * H - 6 + 'px'
    }
  }

  private mood() {
    const d = this.dark
    this.sun.color.set(d ? 0xe6e2ff : 0xffe3bd); this.sun.intensity = d ? 3 : 4.2
    this.hemi.color.set(d ? 0xa79cc9 : 0xffd9c4); this.hemi.groundColor.set(d ? 0x1a1038 : 0x8a4660); this.hemi.intensity = d ? 1.7 : 1.9
    this.rim.color.set(d ? 0x8f7bff : 0xff9d7a); this.rim.intensity = d ? 2.2 : 2
    ;(this.ground.material as THREE.MeshStandardMaterial).color.set(d ? 0x33265a : 0x6f4560)
    this.rn.toneMappingExposure = d ? 1 : 0.95
  }

  private clear() {
    for (const m of this.items) { this.root.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose() }
    this.items = []
    this.labs = []
    this.labelsEl.replaceChildren()
  }

  private fit(h: number, wd: number, x: number, y: number) {
    const a = (this.host.clientWidth || 1) / (this.host.clientHeight || 1), t = Math.tan((12 * Math.PI) / 180)
    return { d: Math.max(h / 2 / t, wd / 2 / t / a), x, y }
  }

  private view(n: { d: number; x: number; y: number }, anim: boolean) {
    const o = { ...this.vw }
    if (!anim) { this.vw = { ...n }; return }
    this.tween(0.6, (u) => { u = 1 - Math.pow(1 - u, 3); this.vw = { d: o.d + (n.d - o.d) * u, x: o.x + (n.x - o.x) * u, y: o.y + (n.y - o.y) * u } })
  }

  private add(f: Form, x: number, y: number, z: number) {
    const m = this.mesh(f)
    m.position.set(x, y, z)
    this.root.add(m)
    this.items.push(m)
    return m
  }

  // ------------------------------------------------------------- public
  set(data: SceneData, ev: SceneEvent = 'set', dark = this.dark) {
    if (this.disposed) return
    this.dark = dark
    this.mood()
    if (ev === 'fall') { this.topple(); return }
    this.lastData = data
    const old = new Map(this.items.map((m) => [m.userData.spec.id as number, m.position.y]))
    this.tw = []
    this.clear()
    this.mode = data.mode

    if (data.mode === 'today') {
      const st = this.stack(data.stones, 0)
      st.forEach((s, i) => {
        const m = this.add(s.f, s.x, s.y, s.z)
        const last = i === st.length - 1
        if (last && ev === 'drop') {
          this.tween(0.75, (u) => {
            const a = 0.5
            m.position.y = u < a ? s.y + 2.6 * (1 - (u / a) ** 2) : s.y + 0.13 * Math.sin(((u - a) / (1 - a)) * Math.PI * 2) ** 2 * ((1 - u) / (1 - a))
            m.rotation.z = u < a ? 0.22 * (1 - u / a) : 0
          })
        } else if (last && ev === 'grow') {
          this.tween(0.35, (u) => m.scale.setScalar(1 + 0.07 * Math.sin(u * Math.PI)))
        } else if (ev !== 'tab' && ev !== 'set' && old.has(s.spec.id) && Math.abs(old.get(s.spec.id)! - s.y) > 0.002) {
          const o = old.get(s.spec.id)!
          this.tween(0.5, (u) => (m.position.y = o + (s.y - o) * u * u * (3 - 2 * u)))
        }
      })
      const tp = st.length ? st[st.length - 1].y + st[st.length - 1].f.h : 0.4
      const h = Math.max(3.2, tp + 1.25)
      this.view(this.fit(h, 3.9, 0.72, h / 2 - 0.62), ev !== 'tab' && ev !== 'set')
    } else if (data.mode === 'friends') {
      const n = data.piles.length
      let mx = 0
      data.piles.forEach((p, i) => {
        const ox = (i - (n - 1) / 2) * 1.72
        const st = this.stack(p.stones, ox, 0.7)
        st.forEach((s) => this.add(s.f, s.x, s.y, s.z))
        const y = st.length ? st[st.length - 1].y + st[st.length - 1].f.h : 0.1
        mx = Math.max(mx, y)
        const e = document.createElement('div')
        e.className = 'lab'
        e.textContent = p.name
        e.append(document.createElement('br'), p.sub)
        this.labelsEl.append(e)
        this.labs.push({ e, p: new THREE.Vector3(ox, y + 0.06, 0) })
      })
      this.az = 0
      this.view(this.fit(mx + 1.5, Math.max(7.1, n * 1.8), 0, (mx + 1.5) / 2 - 0.5), false)
    } else {
      for (let i = 0; i < 4; i++) {
        const f = this.form({ id: i + 60, kind: 'gem', points: 0 }, 1.05)
        const m = this.mesh(f)
        if (i >= data.gems) {
          ;(m.material as THREE.Material).dispose()
          m.material = new THREE.MeshStandardMaterial({ color: this.dark ? 0x8f7bc0 : 0x5a2f48, transparent: true, opacity: 0.35, flatShading: true })
          m.castShadow = false
        }
        m.scale.y = 1.5
        const x = (i - 1.5) * 1.62
        m.position.set(x, this.gy(x, 0) + f.h * 1.5 - 0.02, 0)
        m.rotation.y = 0.3 + i * 0.35
        this.root.add(m)
        this.items.push(m)
        if (i < data.gems && ev === 'tab') this.tween(0.7, (u) => (m.rotation.y = 0.3 + i * 0.35 + (1 - u) ** 3 * 2))
      }
      this.az = 0
      this.view(this.fit(2.7, 7, 0, 0.35), false)
    }
    this.kick()
  }

  /** Scripted topple: ballistic stones with ground contact. */
  private topple() {
    const list = this.items.slice()
    this.tw = []
    list.forEach((m, i) => {
      const a = rnd(i + 3) * 6.28, sp = 0.5 + i * 0.16
      const v = [Math.cos(a) * sp, 0.6 + rnd(i) * 1.2, Math.sin(a) * sp]
      const w = [(rnd(i + 5) - 0.5) * 7, 0, (rnd(i + 6) - 0.5) * 7]
      this.tween(1.5, (u, dt = 0.02) => {
        if (u >= 1) { m.visible = false; return }
        v[1] -= 9.8 * dt
        m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt
        m.rotation.x += w[0] * dt; m.rotation.z += w[2] * dt
        const fl = this.gy(m.position.x, m.position.z) + m.userData.h + 0.18 * Math.min(1, Math.abs(Math.sin(m.rotation.x)) + Math.abs(Math.sin(m.rotation.z)))
        if (m.position.y < fl) { m.position.y = fl; v[1] *= -0.28; v[0] *= 0.8; v[2] *= 0.8; w[0] *= 0.6; w[2] *= 0.6 }
        if (u > 0.72) m.scale.setScalar(Math.max(0.001, (1 - u) / 0.28))
      })
    })
    this.tween(1.52, () => {}, () => { this.clear(); this.view(this.fit(4.6, 3.6, 0.75, 1.35), true); this.kick() })
  }

  // ------------------------------------------------------------- pointer
  private down = (e: PointerEvent) => {
    this.dn = { x: e.clientX, y: e.clientY, a: this.az, m: 0 }
    try { this.cv.setPointerCapture(e.pointerId) } catch { /* not supported */ }
  }
  private move = (e: PointerEvent) => {
    const d = this.dn
    if (!d) return
    const dx = e.clientX - d.x
    d.m = Math.max(d.m, Math.abs(dx) + Math.abs(e.clientY - d.y))
    this.az = d.a - dx * 0.01
    if (this.mode !== 'today') this.az = Math.max(-0.5, Math.min(0.5, this.az))
    this.kick()
  }
  private up = (e: PointerEvent) => {
    const d = this.dn
    if (!d) return
    this.dn = null
    if (d.m >= 6 || this.mode !== 'today') return
    const b = this.cv.getBoundingClientRect()
    const r = new THREE.Raycaster()
    r.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam)
    const hit = r.intersectObjects(this.items)[0]
    for (const m of this.items) {
      const mat = m.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = m.userData.gem ? (this.dark ? 0.9 : 0.28) : 0
    }
    if (hit) {
      const spec = hit.object.userData.spec as StoneSpec
      if (spec.kind !== 'gem' && spec.kind !== 'grey') {
        const mat = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial
        mat.emissive.set(EX[spec.kind].color)
        mat.emissiveIntensity = 0.55
      }
      this.o.onTap(spec)
    } else this.o.onTap(null)
    this.kick()
  }

  redraw() { this.kick() }
  get data() { return this.lastData }
}
