module: fake/
level: L2
parent: ../AGENTS.md
members:
  engine.mjs: Docker Engine API stand-in on a private named pipe, or a unix socket outside Windows; four containers, and modes for a stalled, slow, broken or refusing engine
  e2e.mjs: runs the probe program against engine.mjs, one engine per case, all cases at the same time
protocol: Update this header on change, then check AGENTS.md
