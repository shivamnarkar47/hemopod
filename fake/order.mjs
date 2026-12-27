// [INPUT]: none
// [OUTPUT]: provides service(n, project, name, options), needing(labels), projects(), inspect(row), began(row, events), ended(row, events)
// [POS]: containers with Compose labels for engine.mjs, and what they do once they run: become healthy or not, or end with an exit code
// [PROTOCOL]: Update this header on change, then check AGENTS.md

const CONDITION = { up: 'service_started', healthy: 'service_healthy', done: 'service_completed_successfully' };
/** What the list does not say about a row: its exit code, its health, and what happens after a start. */
const hidden = new WeakMap();

const label = (needs) => Object.entries(needs).map(([to, until]) => `${to}:${CONDITION[until]}:false`).join(',');

/**
 * A container of Compose service `name`. `needs` is { db: 'healthy', migrate: 'done', cache: 'up' }, `code` is how it ended last,
 * or null when it never ran. After a start it does `then`: { healthy: MS }, { unhealthy: MS } or { exit: CODE, after: MS }.
 */
export const service = (n, project, name, { needs = {}, up = false, code = 0, once = false, then = {} } = {}) => {
  const state = up ? 'running' : code === null ? 'created' : 'exited';
  const row = {
    Id: n.toString(16).padStart(64, 'a'), Names: [`/${project}-${name}-1`], Image: 'fake', State: state,
    Status: up ? 'Up 5 minutes' : code === null ? 'Created' : `Exited (${code}) 2 days ago`, Ports: [],
    Labels: {
      'com.docker.compose.project': project, 'com.docker.compose.service': name, 'com.docker.compose.container-number': '1',
      'com.docker.compose.oneoff': once ? 'True' : 'False', 'com.docker.compose.depends_on': label(needs), 'com.docker.compose.version': '5.1.4',
    },
  };
  const checked = 'healthy' in then || 'unhealthy' in then;
  if (up && checked) row.Status += ' (healthy)';
  hidden.set(row, { code: code ?? 0, then, health: checked ? (up ? 'healthy' : 'unhealthy') : null, timer: null });
  return row;
};

/** Two stopped projects for a look at "Start all". In "clinic" the migration fails. */
export const projects = () => [
  service(0x100, 'bank', 'db', { then: { healthy: 5000 } }),
  service(0x101, 'bank', 'migrate', { needs: { db: 'healthy' }, code: null, then: { exit: 0, after: 4000 } }),
  service(0x102, 'bank', 'api', { needs: { migrate: 'done', db: 'healthy' }, then: { healthy: 3000 } }),
  service(0x103, 'bank', 'web', { needs: { api: 'healthy' } }),
  service(0x104, 'bank', 'cache'),
  service(0x110, 'clinic', 'db', { then: { healthy: 1000 } }),
  service(0x111, 'clinic', 'migrate', { needs: { db: 'healthy' }, code: 1, then: { exit: 1, after: 2000 } }),
  service(0x112, 'clinic', 'api', { needs: { migrate: 'done' } }),
  service(0x113, 'clinic', 'worker', { needs: { migrate: 'done' } }),
  service(0x114, 'clinic', 'web', { needs: { api: 'up' } }),
];

const of = (row) => hidden.get(row) ?? { code: 0, then: {}, health: null, timer: null };

/** The part of GET /containers/ID/json that hemopod reads: state, health, config, mounts and restart policy. */
export const inspect = (row) => {
  const h = of(row);
  const up = row.State === 'running';
  return {
    Id: row.Id, Name: row.Names[0],
    State: {
      Status: row.State, Running: up, ExitCode: up ? 0 : h.code,
      ...(h.health ? {
        Health: {
          Status: h.health, FailingStreak: h.health === 'unhealthy' ? 1 : 0,
          Log: h.health === 'unhealthy'
            ? [{ Start: '2026-01-01T00:00:00Z', End: '2026-01-01T00:00:01Z', ExitCode: 1, Output: 'curl: (7) Failed to connect\n' }]
            : [],
        },
      } : {}),
    },
    Config: {
      Labels: row.Labels,
      Env: ['PATH=/usr/local/sbin:/usr/local/bin', 'APP_MODE=demo', 'DB_PASSWORD=hunter2'],
      Entrypoint: null,
      Cmd: ['node', 'server.js'],
    },
    HostConfig: { RestartPolicy: { Name: up ? 'unless-stopped' : 'no', MaximumRetryCount: 0 } },
    Mounts: [
      { Type: 'bind', Source: '/tmp/fake-data', Destination: '/data', RW: true, Mode: 'rw' },
      { Type: 'volume', Source: 'fake-volume', Destination: '/cache', RW: false, Mode: 'ro' },
    ],
  };
};

/** The engine started `row`. */
export const began = (row, events) => {
  const h = of(row);
  const name = row.Names[0].slice(1);
  events.push(`up ${name}`);
  clearTimeout(h.timer);
  if (h.health) { h.health = 'starting'; row.Status += ' (health: starting)'; }
  const [ms, act] = 'exit' in h.then
    ? [h.then.after, () => { h.code = h.then.exit; row.State = 'exited'; row.Status = `Exited (${h.code}) 1 second ago`; events.push(`exit ${name} ${h.code}`); }]
    : h.health ? [h.then.healthy ?? h.then.unhealthy, () => { h.health = 'healthy' in h.then ? 'healthy' : 'unhealthy'; row.Status = `Up 5 seconds (${h.health})`; events.push(`${h.health} ${name}`); }]
      : [0, null];
  if (act) h.timer = setTimeout(act, ms).unref();
};

/** The engine stopped `row`. */
export const ended = (row, events) => {
  const h = of(row);
  clearTimeout(h.timer);
  h.code = 0;
  events.push(`down ${row.Names[0].slice(1)}`);
};
