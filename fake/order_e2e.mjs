// [INPUT]: depends on order.mjs
// [OUTPUT]: provides orderCases(probe): checks of "Start all" and "Stop all" on the requests that reach the engine
// [POS]: part of e2e.mjs, which runs them beside its own cases
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import assert from 'node:assert/strict';
import { service } from './order.mjs';

const later = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Asserts that these events came in this order, whatever came between them. */
const inOrder = (events, ...want) => {
  const at = want.map((w) => events.indexOf(w));
  at.forEach((n, i) => assert.ok(n >= 0 && (i === 0 || n > at[i - 1]), `"${want[i]}" out of place in: ${events.join(', ')}`));
};
const none = (events, pattern) => assert.deepEqual(events.filter((x) => pattern.test(x)), []);

/** A project whose api needs a healthy database and a finished migration. */
const shop = ({ db = { healthy: 1200 }, migrate = { exit: 0, after: 700 }, last = null } = {}) => [
  service(1, 'p', 'api', { needs: { migrate: 'done', db: 'healthy' } }),
  service(2, 'p', 'cache'),
  service(3, 'p', 'db', { then: db }),
  service(4, 'p', 'migrate', { needs: { db: 'healthy' }, code: last, then: migrate }),
  service(5, 'p', 'tool', { needs: { db: 'up' }, once: true }),
  service(6, 'p', 'web', { needs: { api: 'up' } }),
  service(7, 'q', 'alone'),
];

export const orderCases = (probe) => ({
  async 'start all follows the dependencies, health and jobs'(e) {
    e.state.rows = shop();
    const r = await probe(e.host, 'all', 'start', 'p');
    assert.equal(r.code, 0, r.err);
    inOrder(e.state.events, 'start p-db-1', 'healthy p-db-1', 'start p-migrate-1', 'exit p-migrate-1 0', 'start p-api-1', 'up p-api-1', 'start p-web-1');
    // Nothing holds the cache back, compose run's container stays down, and so does the other project.
    inOrder(e.state.events, 'start p-cache-1', 'healthy p-db-1');
    none(e.state.events, /tool|alone/);
    assert.match(r.out, /^p-web-1 waiting for api$/m);
    assert.doesNotMatch(r.out, /notice/);
  },
  async 'a job that ended well is not run again'(e) {
    e.state.rows = shop({ last: 0 });
    await probe(e.host, 'all', 'start', 'p');
    inOrder(e.state.events, 'healthy p-db-1', 'start p-api-1', 'start p-web-1');
    none(e.state.events, /migrate/);
  },
  async 'a failed job keeps back what needs it, with one line'(e) {
    e.state.rows = shop({ migrate: { exit: 3, after: 300 }, last: 3 });
    const r = await probe(e.host, 'all', 'start', 'p');
    inOrder(e.state.events, 'start p-migrate-1', 'exit p-migrate-1 3');
    none(e.state.events, /start p-(api|web)/);
    assert.deepEqual(r.out.match(/^notice .*$/gm), ['notice p: api and web were not started, because migrate ended with exit code 3']);
  },
  async 'an unhealthy database keeps back the job and all behind it'(e) {
    e.state.rows = shop({ db: { unhealthy: 400 } });
    const r = await probe(e.host, 'all', 'start', 'p');
    none(e.state.events, /start p-(api|web|migrate)/);
    assert.deepEqual(r.out.match(/^notice .*$/gm), ['notice p: api, migrate and web were not started, because db is unhealthy']);
  },
  async 'one container started by itself starts alone'(e) {
    e.state.rows = shop();
    assert.equal((await probe(e.host, 'start', e.state.rows[0].Id)).out, 'done\n');
    assert.deepEqual(e.state.events, ['start p-api-1', 'up p-api-1']);
  },
  async 'stop all goes from the dependents to the dependencies, and skips what went down meanwhile'(e) {
    e.state.stopMs = 600;
    e.state.rows = [
      service(1, 'p', 'api', { needs: { db: 'healthy', cache: 'up' }, up: true }), service(2, 'p', 'cache', { up: true }),
      service(3, 'p', 'db', { up: true, then: { healthy: 1 } }), service(4, 'p', 'web', { needs: { api: 'up' }, up: true }),
    ];
    const run = probe(e.host, 'all', 'stop', 'p');
    while (!e.state.events.includes('stop p-api-1')) await later(20);
    e.state.rows[1].State = 'exited';
    assert.equal((await run).code, 0);
    inOrder(e.state.events, 'stop p-web-1', 'down p-web-1', 'stop p-api-1', 'down p-api-1', 'stop p-db-1', 'down p-db-1');
    none(e.state.events, /cache/);
  },
  async 'a project that waits does not hold up a single container'(e) {
    e.state.rows = shop({ db: { healthy: 3000 } });
    const r = await probe(e.host, 'all', 'start', 'p', 'start', e.state.rows[6].Id, '500');
    assert.equal(r.code, 0, r.err);
    inOrder(e.state.events, 'up p-db-1', 'up q-alone-1', 'healthy p-db-1', 'start p-api-1');
  },
  async 'a database the user stops ends the wait for it'(e) {
    e.state.rows = shop({ db: { healthy: 60000 } });
    const r = await probe(e.host, 'all', 'start', 'p', 'stop', e.state.rows[2].Id, '1200');
    none(e.state.events, /start p-(api|web|migrate)/);
    assert.deepEqual(r.out.match(/^notice .*$/gm), ['notice p: api, migrate and web were not started, because db was stopped']);
  },
  async 'an engine that goes away ends the start with one line'(e) {
    e.state.rows = shop({ db: { healthy: 60000 } });
    const run = probe(e.host, 'all', 'start', 'p');
    while (!e.state.events.includes('up p-db-1')) await later(20);
    await later(700);
    await e.stop();
    const r = await run;
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(r.out.match(/^notice .*$/gm), ['notice p: the start was given up, because the Docker engine is not running']);
  },
  async 'closing the app ends the wait at once'(e) {
    e.state.rows = shop({ db: { healthy: 60000 } });
    const r = await probe(e.host, 'all', 'start', 'p', 'quit', '-', '1000');
    assert.equal(r.code, 0, r.err);
    assert.ok(r.ms < 4000, `took ${r.ms} ms`);
    none(e.state.events, /start p-(api|web|migrate)/);
  },
  async 'a big project starts whole, in layers'(e) {
    const names = Array.from({ length: 60 }, (_, i) => `s${i}`);
    e.state.rows = names.map((name, i) => service(i + 1, 'p', name, { needs: i < 6 ? {} : { [names[i - 6]]: 'up' } }));
    assert.equal((await probe(e.host, 'all', 'start', 'p')).code, 0);
    assert.equal(e.state.events.filter((x) => x.startsWith('start ')).length, 60);
    for (let i = 6; i < 60; i++) inOrder(e.state.events, `up p-s${i - 6}-1`, `start p-s${i}-1`);
  },
});
