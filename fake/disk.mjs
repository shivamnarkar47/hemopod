// [INPUT]: depends on nothing
// [OUTPUT]: provides diskOf(rows, big) -> { form, images, volumes, cache, answer(method, url, state) }, id(n)
// [POS]: images, volumes and build cache of the fake engine. Deletes change them for good, and it refuses what the real engine refuses. It also adds ImageID and Mounts to the containers.
// [PROTOCOL]: Update this header on change, then check AGENTS.md

const MB = 1048576;
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
/** Image ids and anonymous volume names are 64 hex digits. */
const hex = (n) => (n * 2654435761 % 4294967296).toString(16).padStart(8, '0').repeat(8);
export const id = (n) => `sha256:${hex(n)}`;

const image = (n, tags, mb, sharedMb, days, more = {}) => ({
  Id: id(n), ParentId: '', RepoTags: tags, RepoDigests: null, Created: now() - days * DAY, Size: Math.round(mb * MB), SharedSize: sharedMb * MB, Labels: null, Containers: 0, ...more,
});
const volume = (Name, mb, days, labels = null, more = {}) => ({
  Name, Driver: 'local', Scope: 'local', Mountpoint: `/var/lib/docker/volumes/${Name}/_data`, Options: null, Labels: labels,
  CreatedAt: new Date((now() - days * DAY) * 1000).toISOString().replace(/\.\d+/, ''), UsageData: { Size: mb * MB, RefCount: 0 }, ...more,
});
const step = (n, mb, more = {}) => ({ ID: `step${n}`, Type: 'regular', Description: 'mount / from exec', InUse: false, Shared: false, Size: mb * MB, UsageCount: 1, ...more });
const project = (name) => ({ 'com.docker.compose.project': name });
const anonymous = { 'com.docker.volume.anonymous': '' };

/**
 * `rows` are the containers. The first uses image 1 and volume "shop_data", the third, a stopped one, image 2 and volume "shop_jobs".
 * `form` is "new" (API 1.52 and later), "old" (up to 1.51) or "both" (1.52 without verbose).
 */
export function diskOf(rows, big) {
  rows.forEach((c, i) => {
    c.ImageID = id(i === 2 ? 2 : 1);
    c.Mounts = i === 0 ? [{ Type: 'volume', Name: 'shop_data' }] : i === 2 ? [{ Type: 'volume', Name: 'shop_jobs' }] : [{ Type: 'bind', Source: '/src' }];
  });
  const d = {
    form: 'new',
    images: [
      image(1, ['fake:latest'], 900, 300, 20), image(2, ['shop-job:1'], 700, 300, 40),
      image(3, ['postgres:15'], 440, 40, 210), image(4, ['node:20', 'node:20-slim'], 1100, 100, 90),
      image(5, ['<none>:<none>'], 800, 300, 12), image(6, null, 650, 300, 3),
    ],
    volumes: [
      volume('shop_data', 900, 200, project('shop')), volume('shop_jobs', 20, 200, project('shop')),
      volume('old-shop_data', 1700, 400, project('old-shop')), volume(hex(71), 48, 90, anonymous), volume(hex(72), 0, 30),
      volume('team-share', 0, 100, null, { Driver: 'nfs', UsageData: { Size: -1, RefCount: 0 } }),
    ],
    cache: [step(1, 1200), step(2, 3400), step(3, 600, { Shared: true }), step(4, 250, { InUse: true })],
  };
  if (big) {
    d.images.push(
      image(10, ['shop-web:2025-11'], 1310, 420, 48), image(11, ['shop-web:2025-10'], 1290, 420, 77), image(12, ['ghcr.io/example/geocoder-with-a-rather-long-name:2.14.0-debian'], 2350, 90, 130),
      image(13, ['jupyter/scipy:latest'], 4120, 80, 420), image(14, ['redis:7'], 130, 40, 260), image(15, ['hello-world:latest'], 0.01, 0, 1100),
      ...[20, 21, 22, 23, 24].map((n, i) => image(n, null, 780 + i * 35, 420, 5 + i * 9)),
    );
    d.volumes.push(
      volume('maps_tiles-cache', 5200, 160, project('maps')), volume('lab_minio-data', 860, 300, project('lab')), volume('pgdata-backup-before-upgrade', 2300, 35),
      ...Array.from({ length: 14 }, (_, i) => volume(hex(100 + i), (i * 37) % 90, 10 + i * 11, anonymous)),
    );
    d.cache.push(...Array.from({ length: 30 }, (_, i) => step(10 + i, 90 + i * 12)));
  }

  const userOfImage = (one) => rows.find((c) => c.ImageID === one);
  const userOfVolume = (name) => rows.find((c) => c.Mounts?.some((m) => m.Name === name));
  const sum = (all) => all.reduce((n, x) => n + Math.max(0, x), 0);
  const layers = () => sum(d.images.map((i) => i.Size - i.SharedSize)) + (d.images.length ? Math.max(...d.images.map((i) => i.SharedSize)) : 0);

  const usage = (url) => {
    for (const i of d.images) i.Containers = rows.filter((c) => c.ImageID === i.Id).length;
    for (const v of d.volumes) v.UsageData.RefCount = rows.filter((c) => c.Mounts?.some((m) => m.Name === v.Name)).length;
    const old = { LayersSize: layers(), Images: d.images, Containers: null, Volumes: d.volumes, BuildCache: d.cache };
    const part = (items, total, free) => ({ ActiveCount: 0, TotalCount: items.length, TotalSize: total, Reclaimable: free, ...(items.length && url.includes('verbose=1') ? { Items: items } : {}) });
    const fresh = {
      ImageUsage: part(d.images, layers(), 0), VolumeUsage: part(d.volumes, sum(d.volumes.map((v) => v.UsageData.Size)), 0), BuildCacheUsage: part(d.cache, sum(d.cache.map((c) => c.Size)), 0),
    };
    return d.form === 'old' ? old : d.form === 'both' ? { ...old, ...fresh } : fresh;
  };

  d.answer = async (method, url, state) => {
    const [path, query = ''] = url.split('?');
    const [, kind, name, tail] = path.split('/').map(decodeURIComponent);
    const no = (code, message) => ({ code, body: { message } });
    if (path === '/system/df') {
      await new Promise((r) => setTimeout(r, state.dfMs));
      return { code: 200, body: usage(url) };
    }
    if (path === '/build/prune' && method === 'POST') {
      await new Promise((r) => setTimeout(r, state.pruneMs));
      const all = /(^|&)all=(1|true)/.test(query);
      const gone = d.cache.filter((c) => !c.InUse && (all || !c.Shared));
      d.cache = d.cache.filter((c) => !gone.includes(c));
      return { code: 200, body: { CachesDeleted: gone.map((c) => c.ID), SpaceReclaimed: sum(gone.map((c) => c.Size)) } };
    }
    if (kind === 'images' && name === 'json') return { code: 200, body: d.images };
    if (kind === 'images' && name) {
      const one = d.images.find((i) => i.Id === name || i.RepoTags?.includes(name));
      if (!one) return no(404, `No such image: ${name}`);
      if (method === 'GET' && tail === 'json') {
        // Docker sends an RFC 3339 string here, not the Unix timestamp of /system/df.
        const { SharedSize: _, Containers: __, ...inspect } = one;
        return { code: 200, body: { ...inspect, Created: new Date(one.Created * 1000).toISOString() } };
      }
      if (method !== 'DELETE') return no(405, 'method not allowed');
      await new Promise((r) => setTimeout(r, state.pruneMs / 3));
      const force = /(^|&)force=(1|true)/.test(query);
      if (!force && one.RepoTags?.length > 1) return no(409, `conflict: unable to delete ${name.slice(7, 19)} (must be forced) - image is referenced in multiple repositories`);
      if (!force && userOfImage(one.Id)) return no(409, `conflict: unable to delete ${name.slice(7, 19)} (must be forced) - image is being used by container ${userOfImage(one.Id).Id.slice(0, 12)}`);
      if (one.stuck) return no(409, 'conflict: image has dependent child images');
      d.images.splice(d.images.indexOf(one), 1);
      return { code: 200, body: [{ Untagged: one.RepoTags?.[0] }, { Deleted: one.Id }] };
    }
    if (kind === 'volumes' && !name) return { code: 200, body: { Volumes: d.volumes, Warnings: null } };
    if (kind === 'volumes' && name) {
      const one = d.volumes.find((v) => v.Name === name);
      if (!one) return no(404, `get ${name}: no such volume`);
      if (method === 'GET') return { code: 200, body: { ...one, UsageData: undefined } };
      if (method !== 'DELETE') return no(405, 'method not allowed');
      await new Promise((r) => setTimeout(r, state.pruneMs / 3));
      if (userOfVolume(name)) return no(409, `remove ${name}: volume is in use - [${userOfVolume(name).Id}]`);
      d.volumes.splice(d.volumes.indexOf(one), 1);
      return { code: 204, body: {} };
    }
    return null;
  };
  return d;
}
