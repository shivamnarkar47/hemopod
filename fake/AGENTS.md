module: fake/
level: L2
parent: ../AGENTS.md
members:
  engine.mjs: Docker Engine API stand-in on a private named pipe, or a unix socket outside Windows; four containers, and modes for a stalled, slow, broken or refusing engine
  disk.mjs: images, volumes and build cache of that engine; deletes change them, and it refuses what the real one refuses
  disk_cases.mjs: cases of e2e.mjs for the disk cleanup, checked request by request
  e2e.mjs: runs the probe program against engine.mjs, one engine per case, all cases at the same time
protocol: Update this header on change, then check AGENTS.md
