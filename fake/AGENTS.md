module: fake/
level: L2
parent: ../AGENTS.md
members:
  engine.mjs: Docker Engine API stand-in on a private named pipe, or a unix socket outside Windows; four containers, and modes for a stalled, slow, broken or refusing engine
  order.mjs: containers with Compose labels, their health and exit codes after a start; the projects bank and clinic of mode demo
  order_e2e.mjs: checks of "Start all" and "Stop all" that e2e.mjs runs
  e2e.mjs: runs the probe program against engine.mjs, one engine per case, all cases at the same time
protocol: Update this header on change, then check AGENTS.md
