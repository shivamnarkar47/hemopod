// [INPUT]: depends on a folder, path in argv[2]; the port in argv[3], 8080 without it
// [OUTPUT]: provides the folder at http://localhost:PORT, on this PC only
// [POS]: run by `dev.ps1 site serve`. Browsers load whale.wasm only over HTTP.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

const root = resolve(process.argv[2])
const port = Number(process.argv[3] ?? 8080)
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.txt': 'text/plain' }

createServer(async (q, r) => {
  try {
    const path = decodeURIComponent(new URL(q.url, 'http://localhost').pathname)
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path)
    if (!file.startsWith(root + sep)) throw new Error('outside')
    const body = await readFile(file)
    r.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
  } catch { r.writeHead(404).end('not found') }
}).listen(port, 'localhost', () => console.log(`http://localhost:${port}`))