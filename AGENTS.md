project: dockview - native Windows viewer for Docker containers, talking to the engine without Docker Desktop's window
stack: Blood 0.0.22 + ui + ui.app (D3D12, DirectWrite) + Docker Engine API over HTTP/1.0 on a named pipe; Node for the fake engine

data flow:
  window thread: main.blood -> model.update / model.apply -> view.draw
  background tasks: work.blood -> docker.blood -> npipe.blood -> \\.\pipe\docker_engine
  between them: channels only. Jobs go out (poke, watch, deeds), News comes back.

directory:
  fake/: stand-in Docker engine and the end-to-end checks that use it

members:
  main.blood: window entry `dockview.main`; forks the background tasks, moves News into the state every 100 ms, ends the tasks on close
  model.blood: view state and every rule that changes it; pure, no I/O
  view.blood: all drawing; container list, open container pane, wrapped log with its own scroll position
  work.blood: background loops; list every 2 s, open log every 1 s, three action runners
  docker.blood: Engine API client; service Engine with a live Pipe layer and a Canned test layer, list, act, tail, error wording
  logs.blood: log frame splitting, escape code removal, wrapping
  npipe.blood: kernel32 named pipe transport; one connection per request, with a time limit, a size limit and cancellation
  probe.blood: console entry `dockview.probe.main`; list, logs ID, start|stop|restart ID
  docker_tests.blood: reply, ordering, error and DOCKER_HOST tests on canned replies
  logs_tests.blood: frame, cleaning and wrapping tests, random bytes included
  model_tests.blood: selection, action, log following and engine failure tests

config:
  package.blood: package manifest, FFI symbol grants for kernel32 and ui
  package.lock: pinned hashes of the ui packages
  dev.ps1: runs `blood` with the MSVC and Windows SDK paths from ../activate.ps1; adds the `e2e` command
  DOCKER_HOST: environment variable; npipe:////./pipe/NAME selects another engine pipe

commands:
  .\dev.ps1 check | test | lint | e2e
  .\dev.ps1 build dockview.main -o dockview.exe
  node fake/engine.mjs NAME [MODE]: a fake engine to open the window against
  blood guide | blood guide std | blood guide list: language, stdlib and topic reference

protocol: Update this header on change, then check AGENTS.md
