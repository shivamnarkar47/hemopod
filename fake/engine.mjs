// [INPUT]: depends on order.mjs; node:net, node:fs, node:os, node:path; disk.mjs
// [OUTPUT]: provides startEngine(name, options) -> { place, host, state, calls, stop }, placeOf(name) -> { place, host }, and a command line: node fake/engine.mjs NAME [MODE]
// [POS]: stand-in for the Docker engine on a private named pipe, or on a private unix socket outside Windows; logs honor tail and timestamps. e2e.mjs and manual window checks use it, so no real container is touched.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { began, ended, inspect, projects } from './order.mjs';
import { diskOf } from './disk.mjs';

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

/** Enough projects to scroll through, with every state a tile can show. Mode "demo" serves them. */
const crowd = () => {
  const plan = {
    shop: ['web', 'api', 'db', 'cache', 'search', 'queue', 'mailer', 'worker-1', 'worker-2', 'worker-3', 'payments', 'images', 'admin', 'metrics', '-seed', '-migrate'],
    maps: ['tiles', 'geocoder', 'router', 'db', 'ui', '-import', '-elevation', '-index'],
    lab: ['notebook', 'gpu-worker', 'minio', '-train', '-bench', '-old-notebook'],
  };
  const rows = [];
  for (const [project, names] of Object.entries(plan)) for (const n of names) {
    const up = !n.startsWith('-');
    const i = rows.length + 1;
    rows.push(container(i, project, `${project}-${n.replace(/^-/, '')}`, up ? 'running' : 'exited', up && i % 3 === 1 ? [{ PrivatePort: 80, PublicPort: 8000 + i, Type: 'tcp' }] : null));
  }
  rows[4].Status = 'Up 5 minutes (unhealthy)';
  rows[9].State = 'restarting';
  rows[17].State = 'paused';
  rows[2].Ports = ['0.0.0.0', '::'].map((IP) => ({ IP, PrivatePort: 5432, PublicPort: 5432, Type: 'tcp' }));
  return [...rows, container(90, null, 'registry', 'running', [{ PrivatePort: 5000, PublicPort: 5000, Type: 'tcp' }]), container(91, null, 'hello', 'exited'), ...projects()];
};

/** Each container keeps its own steady load, a little uneven, and its own amount of memory. */
const stats = (n, state) => {
  const now = Date.now() * 1e6;
  const load = ((n * 37) % 100) / 60;
  const wave = Math.sin(Date.now() / 3000 + n) * 0.4 * load * 1e9;
  return state === 'exited' ? {} : {
    cpu_stats: { cpu_usage: { total_usage: Math.round((now % 1e15) * load + wave) }, system_cpu_usage: (now % 1e15) * 8, online_cpus: 8 },
    memory_stats: { usage: Math.round((60 + (n * 131) % 900 + 20 * Math.sin(Date.now() / 5000 + n)) * 1048576), stats: { inactive_file: 10 * 1048576 } },
  };
};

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
  return Buffer.concat([Buffer.from(`HTTP/1.0 ${code} X\r\nContent-Type: ${type}\r\nDate: ${new Date().toUTCString()}\r\n\r\n`), b]);
};
const json = (code, value) => reply(code, 'application/json', JSON.stringify(value));

// ----------------------------------------------------------------------------
// Server
// ----------------------------------------------------------------------------

/** Where the engine called `name` listens, and the DOCKER_HOST that leads there. */
export const placeOf = (name) => {
  if (process.platform === 'win32') return { place: `\\\\.\\pipe\\${name}`, host: `npipe:////./pipe/${name}` };
  const place = path.join(os.tmpdir(), `${name}.sock`);
  return { place, host: `unix://${place}` };
};

/** Removes the socket file an ended engine left behind. One that still answers stays, and listen() then fails. */
const clear = (place) => new Promise((ok) => {
  if (process.platform === 'win32') return ok();
  const s = net.connect(place, () => { s.destroy(); ok(); });
  s.on('error', (e) => { if (e.code === 'ECONNREFUSED') fs.rmSync(place, { force: true }); ok(); });
});

/**
 * Modes: ok, stall (accepts and never answers), demo (many projects), drip (answers 1 byte at a time, slowly), cut (stops in the middle
 * of the promised body), garbage, error (500), slowdf (60 s for the disk use), biglog (a first log reply over the limit), tty, stopfail.
 */
export async function startEngine(name, { mode = 'ok', stopMs = 0, log = () => {} } = {}) {
  const { place, host } = placeOf(name);
  const state = { mode, stopMs, rows: mode === 'demo' ? crowd() : containers(), calls: [], events: [], happened: [], ticks: 0, question: null, answers: [], dfMs: mode === 'slowdf' ? 60000 : mode === 'demo' ? 2500 : 0, pruneMs: mode === 'demo' ? 2500 : 0 };
  state.disk = diskOf(state.rows, mode === 'demo');
  const open = new Set();

  const happen = (row, Action, more = {}) => state.happened.push({ Type: 'container', Action, Actor: { ID: row.Id, Attributes: { name: row.Names[0].slice(1), ...row.Labels, ...more } }, time: Math.floor(Date.now() / 1000) });

  const answer = async (method, url, sock, body) => {
    state.calls.push(`${method} ${url}`);
    if (method !== 'GET') log(`${method} ${url}`);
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
    const about = await state.disk.answer(method, url, state);
    if (about) return sock.end(json(about.code, about.body));
    if (url === '/_ping') return sock.end(reply(200, 'text/plain', 'OK'));
    if (url === '/error') return sock.end(json(200, state.question));
    if (url === '/action') { state.answers.push(JSON.parse(body)); return sock.end(reply(200, 'text/plain', '')); }

    if (url.startsWith('/events')) {
      const q = new URL(url, 'http://x').searchParams;
      const some = state.happened.filter((e) => e.time >= Number(q.get('since')) && e.time <= Number(q.get('until')));
      return sock.end(reply(200, 'application/json', some.map((e) => JSON.stringify(e) + '\n').join('')));
    }
    // Not of Docker: POST /fake/die/ID/CODE ends a container as a crash does.
    if (url.startsWith('/fake/die/')) {
      const [, , , whom, code] = url.split('/');
      const row = state.rows.find((c) => c.Id === whom);
      row.State = 'exited';
      row.Status = `Exited (${code}) 1 second ago`;
      happen(row, 'die', { exitCode: code });
      return sock.end(reply(200, 'text/plain', ''));
    }

    const [, , cid, verb] = url.split('?')[0].split('/');
    const row = state.rows.find((c) => c.Id === cid);
    if (!row) return sock.end(json(404, { message: `No such container: ${cid.slice(0, 12)}` }));
    if (verb === 'json') return sock.end(json(200, inspect(row)));
    if (verb === 'stats') return sock.end(json(200, stats(parseInt(cid.replace(/^a+/, ''), 16) || 0, row.State)));
    if (verb === 'logs') {
      const q = new URL(url, 'http://x').searchParams;
      const tail = Number(q.get('tail'));
      const timed = q.get('timestamps') === '1';
      const when = () => timed ? `${new Date().toISOString().replace(/\.\d{3}Z$/, '.000000000Z')} ` : '';
      if (state.mode === 'biglog' && tail > 100) return sock.end(reply(200, 'application/vnd.docker.multiplexed-stream', Buffer.alloc(9_000_000, 65)));
      if (state.mode === 'tty') return sock.end(reply(200, 'application/vnd.docker.raw-stream', '\x1b[32mgreen\x1b[0m\r\nplain\r\n'));
      state.ticks++;
      const lines = [];
      for (let i = 1; i <= Math.min(tail, 200); i++) lines.push(frame(1, `${when()}line ${i + state.ticks} of ${row.Names[0].slice(1)}\n`));
      lines.push(frame(2, `${when()}a warning on `), frame(1, 'in between\n'), frame(2, `${when()}stderr\n`));
      return sock.end(reply(200, 'application/vnd.docker.multiplexed-stream', Buffer.concat(lines)));
    }
    if (method === 'DELETE') {
      if (/[?&]force=(1|true)\b/.test(url)) return sock.end(json(400, { message: 'force is not allowed' }));
      if (row.State === 'running' || row.State === 'restarting' || row.State === 'paused' || row.State === 'removing') {
        return sock.end(json(409, { message: `You cannot remove a ${row.State} container. Stop the container before attempting removal.` }));
      }
      if (/[?&]v=(1|true)\b/.test(url)) return sock.end(json(400, { message: 'volumes must be kept' }));
      state.rows.splice(state.rows.indexOf(row), 1);
      happen(row, 'destroy');
      return sock.end(Buffer.from('HTTP/1.0 204 No Content\r\n\r\n'));
    }
    if (method !== 'POST') return sock.end(json(405, { message: 'method not allowed' }));
    if (state.mode === 'stopfail') return sock.end(json(500, { message: 'cannot stop container: permission denied' }));
    const want = verb === 'stop' ? 'exited' : 'running';
    if (verb !== 'restart' && row.State === want) return sock.end(Buffer.from('HTTP/1.0 304 Not Modified\r\n\r\n'));
    state.events.push(`${verb} ${row.Names[0].slice(1)}`);
    await new Promise((r) => setTimeout(r, state.stopMs));
    if (verb !== 'start' && row.State === 'running') { happen(row, 'kill', { signal: '15' }); happen(row, 'stop'); happen(row, 'die', { exitCode: '143' }); }
    row.State = want;
    row.Status = want === 'running' ? 'Up 1 second' : 'Exited (0) 1 second ago';
    (want === 'running' ? began : ended)(row, state.events);
    return sock.end(Buffer.from('HTTP/1.0 204 No Content\r\n\r\n'));
  };

  const server = net.createServer((sock) => {
    open.add(sock);
    sock.on('close', () => open.delete(sock));
    sock.on('error', () => {});
    let text = '';
    sock.on('data', (d) => {
      text += d;
      const end = text.indexOf('\r\n\r\n');
      if (end < 0 || text.length < end + 4 + Number(/content-length: (\d+)/i.exec(text)?.[1] ?? 0)) return;
      const [method, url] = text.split(' ');
      const body = text.slice(end + 4);
      text = '';
      void answer(method, url, sock, body);
    });
  });
  await clear(place);
  await new Promise((ok, no) => server.once('error', no).listen(place, ok));
  return {
    place, host, state, calls: state.calls,
    stop: () => new Promise((ok) => { server.close(ok); for (const s of open) s.destroy(); }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name = 'hemopod_fake', mode = 'ok'] = process.argv.slice(2);
  const e = await startEngine(name, { mode, stopMs: 3000, log: console.log });
  console.log(`DOCKER_HOST=${e.host} mode=${mode}`);
}
