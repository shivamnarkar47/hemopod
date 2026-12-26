// [INPUT]: depends on whale.wasm (whale_frame, blood_alloc, memory); the markup of page.blood
// [OUTPUT]: provides the tabs, the download for the system of the visitor, the copy button and the moving whale. Without it the page is complete and still.
// [POS]: the glue between the page and the browser. The whale itself is drawn by whale/whale.blood.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
document.documentElement.classList.add('js')

// The system of the visitor, by the name of its tab, or '' when Hemopod does not run there.
const system = (() => {
  const name = navigator.userAgentData?.platform || navigator.platform || ''
  if (/^Win/.test(name)) return 'Windows'
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  if (/^mac/i.test(name) && navigator.maxTouchPoints < 2) return 'macOS'
  return ''
})()
document.querySelector('.elsewhere').hidden = system !== ''

for (const list of document.querySelectorAll('[role=tablist]')) {
  const all = [...list.children]
  const pick = tab => all.forEach(t => {
    const on = t === tab
    t.setAttribute('aria-selected', on)
    t.tabIndex = on ? 0 : -1
    document.getElementById(t.getAttribute('aria-controls')).toggleAttribute('data-on', on)
  })
  list.addEventListener('click', e => { const t = e.target.closest('[role=tab]'); if (t) pick(t) })
  list.addEventListener('keydown', e => {
    const i = all.indexOf(document.activeElement)
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const t = all[(to + all.length) % all.length]
    pick(t)
    t.focus()
  })
  // The download and the steps for this system come first.
  const own = all.find(t => t.textContent === system)
  if (own) pick(own)
}

for (const b of document.querySelectorAll('[data-copy]')) {
  const word = b.querySelector('.copy')
  let timer
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); word.textContent = 'copied' } catch { word.textContent = 'failed' }
    clearTimeout(timer)
    timer = setTimeout(() => { word.textContent = 'copy' }, 1600)
  })
}

async function whale(button) {
  const reply = await fetch('./whale.wasm')
  if (!reply.ok) throw new Error(`whale.wasm: ${reply.status}`)
  const { instance: { exports: blood } } = await WebAssembly.instantiate(await reply.arrayBuffer())
  blood.__wasm_call_ctors?.()
  const canvas = button.querySelector('canvas')
  const { width, height } = canvas
  const size = width * height * 4
  const at = blood.blood_alloc(size, 16) >>> 0
  if (!at) throw new Error('no memory for the whale')
  const ink = canvas.getContext('2d')
  const paint = t => {
    if (!blood.whale_frame(t, at, size)) throw new Error('the picture does not fit')
    // The memory can grow, which moves it: look at it anew each time.
    ink.putImageData(new ImageData(new Uint8ClampedArray(blood.memory.buffer, at, size), width, height), 0, 0)
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let start = performance.now(), seen = true, last = 0, next = 0
  const tick = now => {
    next = 0
    if (now - last > 30) { last = now; paint(still.matches ? 3 : Math.max(0, now - start) / 1000) }
    if (seen && !still.matches) next = requestAnimationFrame(tick)
  }
  const wake = () => { if (!next) next = requestAnimationFrame(tick) }
  button.addEventListener('click', () => { start = performance.now(); wake() })
  still.addEventListener('change', () => { last = 0; wake() })
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake() }).observe(button)
  paint(still.matches ? 3 : 0)
  button.dataset.live = ''
  wake()
}
// The drawing below the canvas stays when this fails.
whale(document.querySelector('.whale')).catch(e => console.warn(e))