// [INPUT]: depends on node:net
// [OUTPUT]: provides startEngine(name, options) -> { pipe, host, calls, set, stop }, and a command line: node fake/engine.mjs NAME [MODE]
// [POS]: stand-in for the Docker engine on a private named pipe. e2e.mjs and manual window checks use it, so no real container is touched.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import net from 'node:net';
import { pathToFileURL } from 'node:url';

// ----------------------------------------------------------------------------
// Data
// ----------------------------------------------------------------------------

const id = (n) => n.toString(16).padStart(64, 'a');

const container = (n, project, name, state, ports = null) => ({
  Id: id(n), Names: [`/${name}`], Image: 'fake', State: state,
  Status: state === 'running' ? 'Up 5 minutes' : 'Exited (0) 2 days ago',
  Ports: ports, Labels: project ? { 'com.docker.compose.project': project } : null,
});

export const containers = () => [
  container(1, 'shop', 'shop-web', 'running', [{ PrivatePort: 80, PublicPort: 8080, Type: 'tcp' }]),
  container(2, 'shop', 'shop-db', 'running'),
  container(3, 'shop', 'shop-job', 'exited'),
  container(4, null, 'lonely', 'exited'),
];

/** One frame of a multiplexed log: stream 1 is stdout, 2 is stderr. */
export const frame = (stream, text) => {
  const body = Buffer.from(text);
  const head = Buffer.alloc(8);
  head[0] = stream;
  head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, body]);
};

const reply = (code, type, body) => {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return Buffer.concat([Buffer.from(`HTTP/1.0 ${code} X\r\nContent-Type: ${type}\r\n\r\n`), b]);
};
const json = (code, value) => reply(code, 'application/json', JSON.stringify(value));

// ----------------------------------------------------------------------------
// Server
// ----------------------------------------------------------------------------

/**
 * Modes: ok, stall (accepts and never answers), drip (answers 1 byte at a time, slowly), cut (stops in the middle
 * of the promised body), garbage, error (500), biglog (a first log reply over the limit), tty, stopfail.
 */
export async function startEngine(name, { mode = 'ok', stopMs = 0, log = () => {} } = {}) {
  const pipe = `\\\\.\\pipe\\${name}`;
  const state = { mode, stopMs, rows: containers(), calls: [], ticks: 0 };
  const open = new Set();

  const answer = async (method, url, sock) => {
    state.calls.push(`${method} ${url}`);
    if (method === 'POST') log(`${method} ${url}`);
    if (state.mode === 'stall') return;
    if (state.mode === 'garbage') return sock.end('\x00\x01 not http at all');
    if (state.mode === 'error') return sock.end(json(500, { message: 'the fake engine is unwell' }));
    const list = json(200, state.rows);
    if (state.mode === 'cut') {
      const body = Buffer.from(JSON.stringify(state.rows));
      return sock.end(Buffer.concat([Buffer.from(`HTTP/1.0 200 OK\r\nContent-Length: ${body.length}\r\n\r\n`), body.subarray(0, 50)]));
    }
    if (state.mode === 'drip') {
      for (const b of list) { if (sock.destroyed) return; sock.write(Buffer.from([b])); await new Promise((r) => setTimeout(r, 50)); }
      return sock.end();
    }
    if (url.startsWith('/containers/json')) return sock.end(list);

    const [, , cid, verb] = url.split('?')[0].split('/');
    const row = state.rows.find((c) => c.Id === cid);
    if (!row) return sock.end(json(404, { message: `No such container: ${cid.slice(0, 12)}` }));
    if (verb === 'logs') {
      const tail = Number(new URL(url, 'http://x').searchParams.get('tail'));
      if (state.mode === 'biglog' && tail > 100) return sock.end(reply(200, 'application/vnd.docker.multiplexed-stream', Buffer.alloc(9_000_000, 65)));
      if (state.mode === 'tty') return sock.end(reply(200, 'application/vnd.docker.raw-stream', '\x1b[32mgreen\x1b[0m\r\nplain\r\n'));
      state.ticks++;
      const lines = [];
      for (let i = 1; i <= Math.min(tail, 200); i++) lines.push(frame(1, `line ${i + state.ticks} of ${row.Names[0].slice(1)}\n`));
      lines.push(frame(2, 'a warning on '), frame(1, 'in between\n'), frame(2, 'stderr\n'));
      return sock.end(reply(200, 'application/vnd.docker.multiplexed-stream', Buffer.concat(lines)));
    }
    if (method !== 'POST') return sock.end(json(405, { message: 'method not allowed' }));
    if (state.mode === 'stopfail') return sock.end(json(500, { message: 'cannot stop container: permission denied' }));
    const want = verb === 'stop' ? 'exited' : 'running';
    if (verb !== 'restart' && row.State === want) return sock.end(Buffer.from('HTTP/1.0 304 Not Modified\r\n\r\n'));
    await new Promise((r) => setTimeout(r, state.stopMs));
    row.State = want;
    row.Status = want === 'running' ? 'Up 1 second' : 'Exited (0) 1 second ago';
    return sock.end(Buffer.from('HTTP/1.0 204 No Content\r\n\r\n'));
  };

  const server = net.createServer((sock) => {
    open.add(sock);
    sock.on('close', () => open.delete(sock));
    sock.on('error', () => {});
    let text = '';
    sock.on('data', (d) => {
      text += d;
      if (!text.includes('\r\n\r\n')) return;
      const [method, url] = text.split(' ');
      text = '';
      void answer(method, url, sock);
    });
  });
  await new Promise((ok, no) => server.once('error', no).listen(pipe, ok));
  return {
    pipe, state, calls: state.calls,
    host: `npipe:////./pipe/${name}`,
    stop: () => new Promise((ok) => { server.close(ok); for (const s of open) s.destroy(); }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name = 'dockview_fake', mode = 'ok'] = process.argv.slice(2);
  const e = await startEngine(name, { mode, stopMs: 3000, log: console.log });
  console.log(`DOCKER_HOST=${e.host} mode=${mode}`);
}
