module: fake/
level: L2
parent: ../AGENTS.md
members:
  engine.mjs: Docker Engine API stand-in on a private named pipe, or a unix socket outside Windows; four containers, DELETE /containers/{id} for stopped ones only, log tail and timestamps, and modes for a stalled, slow, broken or refusing engine
  order.mjs: containers with Compose labels, their health and exit codes after a start, and sample inspect details (env, mounts, labels, restart policy, health log); the projects bank and clinic of mode demo
  order_e2e.mjs: checks of "Start all" and "Stop all" that e2e.mjs runs
  disk.mjs: images, volumes and build cache of that engine; deletes change them, and it refuses what the real one refuses
  disk_cases.mjs: cases of e2e.mjs for the disk cleanup, checked request by request
  e2e.mjs: runs the probe program and raw requests against engine.mjs, one engine per case, a dozen cases at a time
protocol: Update this header on change, then check AGENTS.md
