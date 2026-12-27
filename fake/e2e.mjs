// [INPUT]: depends on engine.mjs, order_e2e.mjs, disk_cases.mjs; node:assert/strict, node:child_process, node:fs, node:net; a built probe program, path in argv[2]
// [OUTPUT]: provides end-to-end checks of the engine client and safe container removal over a real named pipe or unix socket; exit 1 on any failure
// [POS]: run by `dev.ps1 e2e` and `dev.sh e2e`. Every case has its own engine, and all run at the same time.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import { containers, placeOf, startEngine } from './engine.mjs';
import { orderCases } from './order_e2e.mjs';
import { diskCases } from './disk_cases.mjs';

const exe = process.argv[2];
const web = containers()[0].Id;
const nobody = placeOf(`hemopod_nobody_${process.pid}`);

/** What an ended engine leaves outside Windows: a socket file with nobody behind it. A pipe just goes away. */
const abandon = () => new Promise((ok) => {
  if (process.platform === 'win32') return ok();
  const child = spawn(process.execPath, ['-e', "require('net').createServer().listen(process.argv[1], () => process.kill(process.pid, 'SIGKILL'))", nobody.place]);
  child.on('close', () => { assert.ok(fs.existsSync(nobody.place), 'no abandoned socket to test with'); ok(); });
});

/** Sends one raw HTTP/1.0 request to the fake engine, so that its own refusals are checked too. */
const raw = (place, req) => new Promise((ok, no) => {
  const s = net.connect(place, () => s.write(req));
  let out = '';
  s.on('data', (d) => (out += d));
  s.on('end', () => ok(out));
  s.on('error', no);
});

const probe = (host, ...args) => new Promise((ok) => {
  const t = Date.now();
  const p = spawn(exe, args, { env: { ...process.env, DOCKER_HOST: host } });
  let out = '', err = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (err += d));
  p.on('close', (code) => ok({ code, out, err: err.trim(), ms: Date.now() - t }));
});

const cases = {
  async 'list is grouped and sorted'(e) {
    const r = await probe(e.host);
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, 'shop\tshop-db\trunning\nshop\tshop-job\texited\nshop\tshop-web\trunning\nstandalone\tlonely\texited\n');
  },
  async 'nobody there means the engine is not running'() {
    for (const host of [placeOf('hemopod_never_there').host, nobody.host]) {
      const r = await probe(host);
      assert.equal(r.code, 1);
      assert.match(r.err, /engine is not running/);
    }
  },
  async 'another DOCKER_HOST is refused'() {
    assert.match((await probe('tcp://10.0.0.1:2375')).err, process.platform === 'win32' ? /reads only npipe/ : /reads only unix/);
  },
  async 'a stalled engine costs the time limit and no more'(e) {
    e.state.mode = 'stall';
    const r = await probe(e.host);
    assert.match(r.err, /did not answer within 10 s/);
    assert.ok(r.ms > 9500 && r.ms < 13000, `took ${r.ms} ms`);
  },
  async 'a dripping engine cannot stretch the time limit'(e) {
    e.state.mode = 'drip';
    const r = await probe(e.host);
    assert.match(r.err, /did not answer within 10 s/);
    assert.ok(r.ms < 13000, `took ${r.ms} ms`);
  },
  async 'a reply cut short is refused'(e) {
    e.state.mode = 'cut';
    assert.match((await probe(e.host)).err, /cut short at 50 of/);
  },
  async 'garbage is refused'(e) {
    e.state.mode = 'garbage';
    assert.match((await probe(e.host)).err, /Unexpected reply/);
  },
  async 'the engine\'s own error message is shown'(e) {
    e.state.mode = 'error';
    assert.match((await probe(e.host)).err, /the fake engine is unwell/);
  },
  async 'logs keep stream and order, and join split lines'(e) {
    const lines = (await probe(e.host, 'logs', web)).out.trimEnd().split('\n');
    assert.equal(lines.length, 202);
    assert.equal(lines[0], 'out\tline 2 of shop-web');
    assert.deepEqual(lines.slice(-2), ['out\tin between', 'err\ta warning on stderr']);
  },
  async 'measurements advance between two reads'(e) {
    const read = async () => (await probe(e.host, 'stats', web)).out.trim().split('\t').map(Number);
    const a = await read(), b = await read();
    assert.equal(a.length, 4);
    assert.ok(b[0] > a[0] && b[1] > a[1], `${a} then ${b}`);
    assert.ok(a[2] === 8 && a[3] > 50 * 1048576);
  },
  async 'a terminal log loses its escape codes'(e) {
    e.state.mode = 'tty';
    assert.equal((await probe(e.host, 'logs', web)).out, 'out\tgreen\nout\tplain\n');
  },
  async 'a log over the size limit falls back to fewer lines'(e) {
    e.state.mode = 'biglog';
    const r = await probe(e.host, 'logs', web);
    assert.equal(r.out.trimEnd().split('\n').length, 27, r.err);
    assert.equal(e.calls.length, 2);
  },
  async 'stop waits for a slow container, and a second stop succeeds'(e) {
    e.state.stopMs = 1500;
    const r = await probe(e.host, 'stop', web);
    assert.equal(r.out, 'done\n', r.err);
    assert.ok(r.ms >= 1500);
    assert.equal(e.state.rows[0].State, 'exited');
    assert.equal((await probe(e.host, 'stop', web)).out, 'done\n');
  },
  async 'a refused action says why'(e) {
    e.state.mode = 'stopfail';
    assert.match((await probe(e.host, 'restart', web)).err, /permission denied/);
  },
  async 'a vanished container says so'(e) {
    assert.match((await probe(e.host, 'start', 'gone')).err, /No such container: gone/);
  },
  async 'a stopped container is removed without force and volumes stay'(e) {
    const job = containers()[2].Id;
    assert.equal((await probe(e.host, 'remove', job)).out, 'done\n');
    assert.equal((await probe(e.host)).out.includes('shop-job'), false);
    assert.equal(e.state.rows.length, 3);
    assert.ok(e.calls.includes(`DELETE /containers/${job}`));
    assert.ok(e.calls.every((c) => !c.includes('force=')), 'no force was sent');
    assert.ok(e.calls.every((c) => !c.includes('v=1')), 'no volumes were deleted');
  },
  async 'the client refuses a running or vanished container before deleting'(e) {
    assert.equal((await probe(e.host, 'remove', web)).out, 'kept: it is not stopped\n');
    assert.equal((await probe(e.host, 'remove', 'gone')).out, 'kept: it is already gone\n');
    assert.equal(e.state.rows.length, 4);
    assert.ok(e.calls.every((c) => !c.startsWith('DELETE')), 'no delete was sent');
  },
  async 'the fake engine refuses a running container with 409 and rejects force'(e) {
    const del = `DELETE /containers/${web} HTTP/1.0\r\nHost: docker\r\nContent-Length: 0\r\n\r\n`;
    assert.match(await raw(e.place, del), /^HTTP\/1\.0 409 .*You cannot remove a running container/s);
    const forced = `DELETE /containers/${web}?force=1 HTTP/1.0\r\nHost: docker\r\nContent-Length: 0\r\n\r\n`;
    assert.match(await raw(e.place, forced), /^HTTP\/1\.0 400 .*force is not allowed/s);
    assert.equal(e.state.rows.length, 4);
  },
  async 'a log read takes its tail and can ask for timestamps'(e) {
    const plain = await probe(e.host, 'logs', web, '40');
    assert.equal(plain.code, 0, plain.err);
    assert.equal(plain.out.trimEnd().split('\n').length, 42);
    assert.equal(plain.out.split('\n')[0], 'out\tline 2 of shop-web');
    assert.ok(e.calls.includes(`GET /containers/${web}/logs?stdout=1&stderr=1&tail=40`));
    const timed = await probe(e.host, 'logs', web, '20', '1');
    assert.equal(timed.code, 0, timed.err);
    const stamped = timed.out.trimEnd().split('\n');
    assert.equal(stamped.length, 22);
    assert.match(stamped[0], /^out\t\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{9}Z line \d+ of shop-web$/);
    assert.match(stamped[stamped.length - 1], /^err\t\d{4}-\d\d-\d\dT/);
    assert.ok(e.calls.includes(`GET /containers/${web}/logs?stdout=1&stderr=1&tail=20&timestamps=1`));
  },
  async 'the group question is answered with Continue'(e) {
    e.state.question = { actions: ['Continue', 'Quit'], title: 'Group membership check', message: 'not a member', unhandled: false };
    assert.equal((await probe(e.host, 'question')).out, '\n');
    assert.deepEqual(e.state.answers, [{ action: 'Continue' }]);
  },
  async 'any other question is shown and left alone'(e) {
    e.state.question = { actions: ['Quit'], title: 'WSL failed', message: 'Update WSL.\n\nMore.' };
    assert.equal((await probe(e.host, 'question')).out, 'WSL failed. Update WSL.\n');
    assert.deepEqual(e.state.answers, []);
  },
  async 'no question reads as nothing'() {
    assert.equal((await probe(nobody.host, 'question')).out, '\n');
  },
  async 'twenty clients at once all get the list'(e) {
    const all = await Promise.all(Array.from({ length: 20 }, () => probe(e.host)));
    for (const r of all) assert.equal(r.out.split('\n').length, 5, r.err);
  },
  ...orderCases(probe),
  ...diskCases(probe),
};

await abandon();
// A dozen engines at a time keeps Windows named pipes and process spawns from crowding each other.
const all = Object.entries(cases);
const results = [];
for (let at = 0; at < all.length; at += 12) {
  const part = all.slice(at, at + 12).map(async ([name, run], j) => {
    const e = await startEngine(`hemopod_e2e_${process.pid}_${at + j}`);
    try { await run(e); return [name, null]; } catch (err) { return [name, err]; } finally { await e.stop(); }
  });
  results.push(...await Promise.all(part));
}
if (process.platform !== 'win32') fs.rmSync(nobody.place, { force: true });
for (const [name, err] of results) console.log(err ? `FAIL ${name}\n     ${err.message}` : `ok   ${name}`);
const failed = results.filter(([, err]) => err).length;
console.log(`e2e passed=${results.length - failed} failed=${failed}`);
process.exit(failed ? 1 : 0);
