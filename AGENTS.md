project: hemopod - native Windows viewer for Docker containers, talking to the engine without Docker Desktop's window
stack: Blood 0.0.22 + ui + ui.app (D3D12, DirectWrite) + Docker Engine API over HTTP/1.0 on a named pipe; Node for the fake engine

data flow:
  Windows login: HKCU Run -> hemopod.exe --start-engine -> work.start_engine, no window
  window thread: main.blood -> model.update / model.apply -> view.draw
  background tasks: work.blood -> docker.blood -> npipe.blood -> \\.\pipe\docker_engine
  engine on and off: work.turn_loop -> desktop.blood -> Docker Desktop's backend, run without its window
  this PC: work.pc_loop -> host.blood -> kernel32
  between them: channels only. Jobs go out (poke, watch, deeds, targets, turns), News comes back.

directory:
  icon/: the app icon (large.svg, small.svg -> make.ps1 -> hemopod.ico, preview.png) and embed.ps1, which puts it into the exe
  fake/: stand-in Docker engine and the end-to-end checks that use it

members:
  main.blood: window entry `hemopod.main`; forks the background tasks, moves News into the state every 100 ms, ends the tasks on close
  model.blood: view state and every rule that changes it; projects, open page, question before a stop, graph samples; pure, no I/O
  view.blood: puts the window together; grows the page of a container from its tile, draws the question and the notice
  home.blood: home page; CPU, memory and disk of this PC, then the containers by project
  detail.blood: page of one container; its project, actions, CPU and memory graphs, wrapped log
  parts.blood: spring scroller, graph, meter and button that the pages share
  board.blood: geometry of the home page as plain numbers; also gives view.blood the tile a page grows from
  theme.blood: colours, springs and text styles
  words.blood: percentages, sizes, short container names and ports as text
  work.blood: background loops; list every 2 s, open log every 1 s, measurements every 2 s, three action runners, engine start and stop
  host.blood: kernel32 readings of this PC; processors, memory, system drive
  badge.blood: puts the icon of the program on its window, through user32
  desktop.blood: launches Docker Desktop's backend with --with-frontend=false, and `docker desktop stop`; answers its docker-users question over \\.\pipe\errorReporter
  docker.blood: Engine API client; service Engine with a live Pipe layer and a Canned test layer, list, act, tail, meter, error wording
  logs.blood: log frame splitting, escape code removal, wrapping
  npipe.blood: kernel32 named pipe transport; one connection per request, with a time limit, a size limit and cancellation
  probe.blood: console entry `hemopod.probe.main`; list, logs ID, stats ID, start|stop|restart ID
  board_tests.blood: column, section height and tile place tests
  docker_tests.blood: reply, ordering, measurement, error and DOCKER_HOST tests on canned replies
  logs_tests.blood: frame, cleaning and wrapping tests, random bytes included
  model_tests.blood: selection, question, action, project, measurement, log following and engine failure tests
  words_tests.blood: figure and name wording tests

config:
  package.blood: package manifest, FFI symbol grants for kernel32 and ui
  package.lock: pinned hashes of the ui packages
  dev.ps1: runs `blood` with the MSVC and Windows SDK paths from ../activate.ps1; adds the `e2e` and `setup` commands
  setup.iss: Inno Setup 6 script; per-user install to %LOCALAPPDATA%\Programs\hemopod, Start menu entry, optional engine start at sign-in, uninstaller
  DOCKER_HOST: environment variable; npipe:////./pipe/NAME selects another engine pipe

commands:
  icon\make.ps1: renders the drawings to hemopod.ico
  .\dev.ps1 check | test | lint | e2e
  .\dev.ps1 build hemopod.main -o hemopod.exe
  .\dev.ps1 setup    builds hemopod.exe and dist\setup.exe
  node fake/engine.mjs NAME [MODE]: a fake engine to open the window against
  blood guide | blood guide std | blood guide list: language, stdlib and topic reference

protocol: Update this header on change, then check AGENTS.md
