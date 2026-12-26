// [INPUT]: depends on disk.mjs (id); the probe function of e2e.mjs
// [OUTPUT]: provides diskCases(probe): what hemopod asks and deletes when it cleans up, request by request
// [POS]: spread into the cases of e2e.mjs. Each case ends with a look at every request the engine got.
// [PROTOCOL]: Update this header on change, then check AGENTS.md
import assert from 'node:assert/strict';
import { id } from './disk.mjs';

const DF = 'GET /system/df?type=image&type=volume&type=build-cache&verbose=1';
const USERS = 'GET /containers/json?all=1';
const changes = (e) => e.calls.filter((c) => !c.startsWith('GET '));
const made = (e, name) => e.state.disk.volumes.find((v) => v.Name === name)?.CreatedAt;
const imageIds = (e) => e.state.disk.images.map((i) => i.Id);
const volumeNames = (e) => e.state.disk.volumes.map((v) => v.Name);

/** No request may force, clear everything, or name a thing a container uses. */
const tame = (e) => {
  for (const c of e.calls) assert.doesNotMatch(c, /force|[?&]all=(?!1$)|prune\?|POST \/(volumes|images|containers|system)\/prune/, c);
  for (const c of changes(e)) {
    assert.match(c, /^(DELETE \/images\/sha256:[0-9a-f]{64}|DELETE \/volumes\/[A-Za-z0-9][\w.-]*|POST \/build\/prune)$/);
    for (const used of [id(1), id(2), 'shop_data', 'shop_jobs']) assert.ok(!c.endsWith(`/${used}`), `${c} is in use`);
  }
};

const rows = (out, kind) => out.trim().split('\n').map((l) => l.split('\t')).filter((l) => l[0] === kind);

export const diskCases = (probe) => {
  const drop = (e, ...args) => probe(e.host, 'drop', ...args);
  const wrap = (cases) => Object.fromEntries(Object.entries(cases).map(([name, run]) => [`disk: ${name}`, async (e) => { await run(e); tame(e); }]));
  return wrap({
    async 'the old, the new and the mixed form read the same'(e) {
      const seen = [];
      for (const form of ['new', 'old', 'both']) { e.state.disk.form = form; const r = await probe(e.host, 'disk'); assert.equal(r.code, 0, r.err); seen.push(r.out); }
      assert.equal(seen[0], seen[1]);
      assert.equal(seen[0], seen[2]);
      assert.deepEqual(rows(seen[0], 'image').map((r) => r[1]), [id(4), id(3), id(5), id(6)]);
      assert.deepEqual(rows(seen[0], 'image').map((r) => r[4]), ['kept', 'free', 'free', 'free']);
      assert.deepEqual(rows(seen[0], 'volume').map((r) => r[2]), ['named', 'named', 'anonymous', 'anonymous']);
      assert.equal(rows(seen[0], 'volume').find((r) => r[1] === 'team-share')[4], 'kept');
      assert.equal(rows(seen[0], 'cache')[0][2], String(4600 * 1048576));
      assert.deepEqual(e.calls, [DF, USERS, DF, USERS, DF, USERS]);
    },
    async 'a scan may take longer than other requests'(e) {
      e.state.dfMs = 12000;
      const r = await probe(e.host, 'disk');
      assert.equal(r.code, 0, r.err);
      assert.ok(r.ms >= 12000);
    },
    async 'an image goes by its id after two questions'(e) {
      assert.equal((await drop(e, 'image', id(3), 'postgres:15')).out, 'done\n');
      assert.deepEqual(e.calls, [`GET /images/${id(3)}/json`, USERS, `DELETE /images/${id(3)}`]);
      assert.ok(!imageIds(e).includes(id(3)));
      assert.equal(imageIds(e).length, 5);
    },
    async 'an untagged image goes too'(e) {
      assert.equal((await drop(e, 'image', id(5), '')).out, 'done\n');
      assert.deepEqual(changes(e), [`DELETE /images/${id(5)}`]);
    },
    async 'an image in use stays, also when its container is stopped'(e) {
      assert.match((await drop(e, 'image', id(1), 'fake:latest')).out, /^kept: container .* uses it/);
      assert.match((await drop(e, 'image', id(2), 'shop-job:1')).out, /^kept: container shop-job uses it/);
      assert.deepEqual(changes(e), []);
    },
    async 'an image that a container took since stays'(e) {
      e.state.rows[3].ImageID = id(3);
      assert.match((await drop(e, 'image', id(3), 'postgres:15')).out, /^kept: container lonely uses it/);
      assert.deepEqual(changes(e), []);
    },
    async 'an image whose tags changed stays'(e) {
      e.state.disk.images.find((i) => i.Id === id(5)).RepoTags = ['keep-me:1'];
      assert.match((await drop(e, 'image', id(5), '')).out, /^kept: its tags changed/);
      e.state.disk.images.find((i) => i.Id === id(3)).RepoTags.push('mine:1');
      assert.match((await drop(e, 'image', id(3), 'postgres:15')).out, /^kept: its tags changed/);
      assert.deepEqual(changes(e), []);
    },
    async 'an image with several tags, a name or a short id is refused unasked'(e) {
      assert.match((await drop(e, 'image', id(4), 'node:20,node:20-slim')).out, /^kept: it has several tags/);
      for (const bad of ['postgres:15', id(3).slice(0, 19), `${id(3)}?force=1`]) assert.match((await drop(e, 'image', bad, 'postgres:15')).out, /^kept: its id/);
      assert.deepEqual(e.calls, []);
    },
    async 'the engine has the last word on an image'(e) {
      e.state.disk.images.find((i) => i.Id === id(3)).stuck = true;
      assert.equal((await drop(e, 'image', id(3), 'postgres:15')).out, 'kept: conflict: image has dependent child images\n');
      assert.deepEqual(changes(e), [`DELETE /images/${id(3)}`]);
      assert.ok(imageIds(e).includes(id(3)));
    },
    async 'a volume goes by its name after two questions'(e) {
      assert.equal((await drop(e, 'volume', 'old-shop_data', made(e, 'old-shop_data'))).out, 'done\n');
      assert.deepEqual(e.calls, ['GET /volumes/old-shop_data', USERS, 'DELETE /volumes/old-shop_data']);
      assert.ok(!volumeNames(e).includes('old-shop_data'));
      assert.equal(volumeNames(e).length, 5);
    },
    async 'a volume in use stays, also when its container is stopped'(e) {
      for (const [name, who] of [['shop_data', /container .* uses it/], ['shop_jobs', /container shop-job uses it/]]) assert.match((await drop(e, 'volume', name, made(e, name))).out, who);
      assert.deepEqual(changes(e), []);
    },
    async 'a volume that a container took since stays'(e) {
      e.state.rows[3].Mounts = [{ Type: 'volume', Name: 'old-shop_data' }];
      assert.match((await drop(e, 'volume', 'old-shop_data', made(e, 'old-shop_data'))).out, /^kept: container lonely uses it/);
      assert.deepEqual(changes(e), []);
    },
    async 'a volume made again under its old name stays'(e) {
      const before = made(e, 'old-shop_data');
      e.state.disk.volumes.find((v) => v.Name === 'old-shop_data').CreatedAt = '2026-01-02T03:04:05Z';
      assert.match((await drop(e, 'volume', 'old-shop_data', before)).out, /^kept: it is not the volume you chose/);
      assert.deepEqual(changes(e), []);
    },
    async 'a volume of another driver stays'(e) {
      assert.match((await drop(e, 'volume', 'team-share', made(e, 'team-share'))).out, /^kept: /);
      assert.deepEqual(changes(e), []);
    },
    async 'a volume name with a path or a query in it is refused unasked'(e) {
      for (const bad of ['prune', '../images/x', 'a?force=1', 'a/b', '.hidden', 'a b', 'a%2Fb']) {
        const r = await drop(e, 'volume', bad, 'x');
        if (bad === 'prune') assert.match(r.out, /^kept: .*no such volume/); else assert.match(r.out, /^kept: its name/);
      }
      assert.deepEqual(e.calls, ['GET /volumes/prune']);
    },
    async 'the build cache is cleared without all'(e) {
      assert.equal((await drop(e, 'cache')).out, `${4600 * 1048576}\n`);
      assert.deepEqual(e.calls, ['POST /build/prune']);
      assert.deepEqual(e.state.disk.cache.map((c) => c.ID), ['step3', 'step4']);
      assert.equal(imageIds(e).length + volumeNames(e).length, 12);
    },
    async 'a broken engine deletes nothing'(e) {
      for (const mode of ['garbage', 'error', 'cut']) {
        e.state.mode = mode;
        assert.match((await drop(e, 'image', id(3), 'postgres:15')).out, /^kept: /);
        assert.match((await drop(e, 'volume', 'old-shop_data', made(e, 'old-shop_data'))).out, /^kept: /);
      }
      assert.deepEqual(changes(e), []);
    },
    async 'drop without DOCKER_HOST does nothing'() {
      const r = await probe('', 'drop', 'cache-of-nobody');
      assert.match(r.err, /drop wants DOCKER_HOST/);
    },
  });
};
