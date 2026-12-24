// [INPUT]: depends on engine.mjs; a built probe.exe, path in argv[2]
// [OUTPUT]: provides end-to-end checks of the engine client over a real named pipe; exit 1 on any failure
// [POS]: run by `dev.ps1 e2e`. Every case has its own pipe, and all run at the same time.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { containers, startEngine } from './engine.mjs';

const exe = process.argv[2];
const web = containers()[0].Id;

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
  async 'no pipe means the engine is not running'() {
    const r = await probe('npipe:////./pipe/dockview_nobody_here');
    assert.equal(r.code, 1);
    assert.match(r.err, /engine is not running/);
  },
  async 'another DOCKER_HOST is refused'() {
    assert.match((await probe('tcp://10.0.0.1:2375')).err, /reads only npipe/);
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
    assert.equal((await probe('npipe:////./pipe/dockview_nobody_here', 'question')).out, '\n');
  },
  async 'twenty clients at once all get the list'(e) {
    const all = await Promise.all(Array.from({ length: 20 }, () => probe(e.host)));
    for (const r of all) assert.equal(r.out.split('\n').length, 5, r.err);
  },
};

const results = await Promise.all(Object.entries(cases).map(async ([name, run], i) => {
  const e = await startEngine(`dockview_e2e_${process.pid}_${i}`);
  try { await run(e); return [name, null]; } catch (err) { return [name, err]; } finally { await e.stop(); }
}));
for (const [name, err] of results) console.log(err ? `FAIL ${name}\n     ${err.message}` : `ok   ${name}`);
const failed = results.filter(([, err]) => err).length;
console.log(`e2e passed=${results.length - failed} failed=${failed}`);
process.exit(failed ? 1 : 0);
