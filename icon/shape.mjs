// [INPUT]: depends on large.svg, the one place of the whale's outline
// [OUTPUT]: provides ../splash_shape.blood: the whale and a drop as outlines of N matching points, and the triangles that fill them
// [POS]: run by hand with `node icon/shape.mjs` after a change to the whale. The build uses the finished splash_shape.blood.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import { readFileSync, writeFileSync } from 'node:fs'

const N = 96
const at = name => new URL(name, import.meta.url)
const path = readFileSync(at('large.svg'), 'utf8').match(/<path d="(M[^"]*C[^"]*Z)"/)[1]
const nums = path.match(/-?[\d.]+/g).map(Number)

// ----------------------------------------------------------------------------
// The whale: every corner stays a point, the rest spreads by length
// ----------------------------------------------------------------------------

const bez = ([a, b, c, d], t) => [0, 1].map(k => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k])
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
let pen = [nums[0], nums[1]]
let segs = []
for (let i = 2; i < nums.length; i += 6) {
  const q = [pen, [nums[i], nums[i + 1]], [nums[i + 2], nums[i + 3]], [nums[i + 4], nums[i + 5]]]
  segs.push(q)
  pen = q[3]
}
// The notch of the tail is where the tip of the drop goes.
const first = segs.findIndex(q => q[0][0] === 213)
segs = [...segs.slice(first), ...segs.slice(0, first)]
const length = q => { let s = 0; for (let i = 0; i < 200; i++) s += dist(bez(q, i / 200), bez(q, (i + 1) / 200)); return s }
const lens = segs.map(length)
const total = lens.reduce((a, b) => a + b)
const counts = lens.map(l => Math.max(2, Math.round(l / total * N)))
counts[lens.indexOf(Math.max(...lens))] += N - counts.reduce((a, b) => a + b)
const whale = segs.flatMap((q, i) => Array.from({ length: counts[i] }, (_, j) => bez(q, j / counts[i])))

// ----------------------------------------------------------------------------
// The drop: the same share of the way round for each point, clockwise from the tip
// ----------------------------------------------------------------------------

const [cx, cy, r, tip] = [122, 146, 56, 136]
const touch = Math.acos(r / tip)
const fine = []
for (let i = 0; i <= 400; i++) {
  // A slim neck: the straight tangent, drawn in towards the axis.
  const edge = [cx + r * Math.sin(touch), cy - r * Math.cos(touch)]
  const t = i / 400
  fine.push([cx + (edge[0] - cx) * t ** 1.25, cy - tip + (edge[1] - cy + tip) * t])
}
for (let i = 1; i <= 800; i++) {
  const a = touch + (Math.PI - touch) * i / 800
  fine.push([cx + r * Math.sin(a), cy - r * Math.cos(a)])
}
for (let i = fine.length - 2; i >= 0; i--) fine.push([2 * cx - fine[i][0], fine[i][1]])
const run = [0]
for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + dist(fine[i], fine[i - 1]))
const way = [0]
for (let i = 1; i < N; i++) way.push(way[i - 1] + dist(whale[i], whale[i - 1]))
const round = way[N - 1] + dist(whale[N - 1], whale[0])
const drop = way.map(d => fine[run.findIndex(x => x >= d / round * run.at(-1))])

// ----------------------------------------------------------------------------
// Triangles of the whale, by ear clipping
// ----------------------------------------------------------------------------

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const left = whale.map((_, i) => i)
const tris = []
while (left.length > 2) {
  let best = -1, score = -1
  for (let i = 0; i < left.length; i++) {
    const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]]
    const [A, B, C] = [whale[a], whale[b], whale[c]]
    if (cross(A, B, C) <= 0) continue
    if (left.some(p => p !== a && p !== b && p !== c && cross(A, B, whale[p]) >= 0 && cross(B, C, whale[p]) >= 0 && cross(C, A, whale[p]) >= 0)) continue
    // The ear with the widest angles first keeps slivers out.
    const s = cross(A, B, C) / Math.max(dist(A, B), dist(B, C), dist(C, A)) ** 2
    if (s > score) { score = s; best = i }
  }
  if (best < 0) throw new Error('no ear left: the outline crosses itself')
  tris.push(left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length])
  left.splice(best, 1)
}

const list = (name, type, xs, word) => `pub const ${name}: [${type}; ${xs.length}] = [${xs.map(word).join(', ')}]`
const f = x => x.toFixed(2)
writeFileSync(at('../splash_shape.blood'), `// [INPUT]: depends on nothing
// [OUTPUT]: provides POINTS; WHALE_X, WHALE_Y, DROP_X, DROP_Y: two outlines whose points match one to one; TRIS: corners of the triangles that fill them
// [POS]: made by icon/shape.mjs from icon/large.svg. splash.blood draws the drop, the whale and every shape between.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
namespace hemopod.splash_shape

pub const POINTS: u64 = ${N}
${list('WHALE_X', 'f32', whale, p => f(p[0]))}
${list('WHALE_Y', 'f32', whale, p => f(p[1]))}
${list('DROP_X', 'f32', drop, p => f(p[0]))}
${list('DROP_Y', 'f32', drop, p => f(p[1]))}
${list('TRIS', 'u8', tris, String)}
`)
