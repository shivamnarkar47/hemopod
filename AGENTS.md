project: hemopod - native Windows and macOS viewer for Docker containers, talking to the engine without Docker Desktop's window
stack: Blood 0.0.22 + ui + ui.app (D3D12, DirectWrite) + Docker Engine API over HTTP/1.0 on a named pipe; Node for the fake engine and for the local web server

data flow:
  Windows login: HKCU Run -> hemopod.exe --start-engine -> work.start_engine, no window
  window thread: main.blood -> model.update / model.apply -> view.draw
  background tasks: work.blood -> docker.blood -> wire.blood -> npipe.blood -> \\.\pipe\docker_engine, or on macOS usock.blood -> ~/.docker/run/docker.sock, then /var/run/docker.sock
  start, stop and restart of a project: model.update -> order.plan -> round.round_loop, which steps the plan (a restart stops in reverse order, then starts in Compose order), waits for health and jobs, and feeds round.crew_loop
  engine on and off: work.turn_loop -> desktop.blood -> Docker Desktop's backend, run without its window; on macOS `docker desktop start|stop --detach`
  this PC: work.pc_loop -> host.blood -> kernel32, or libSystem on macOS
  between them: channels only. Jobs go out (poke, watch, deeds, targets, turns, calls, chores, trips, saves, shells, updates), News comes back.
  disk cleanup: work.clean_loop -> disk.blood -> docker.blood; one read or one delete at a time
  saved log: model.SaveLog -> work.save_loop -> Downloads or home, with a timestamped name -> News.Saved and a hint with the path

directory:
  icon/: the app icon (large.svg, small.svg -> make.ps1 -> hemopod.ico, preview.png), embed.ps1, which puts it into the exe, and shape.mjs, which turns the whale into splash_shape.blood
  mac/: Hemopod.app and its disk image for macOS (Info.plist, icon.swift, bundle.sh), the install of Blood on a runner, and the launch check (smoke.sh, window.swift)
  .github/: macos.yml checks, builds and launches the app on every push; a tag that equals the version adds the disk image to its release; windows.yml does the same for Windows with setup.exe, then publishes the website
  win/: the install of Blood on a Windows runner (install-blood.ps1), and the check that the setup installs, opens and removes Hemopod (smoke.ps1; only on a runner)
  tray/: the icon in the notification area in C (win.c) and the menu bar icon in Objective-C (mac.m)
  fake/: stand-in Docker engine and the end-to-end checks that use it
  docs/: screenshots of README.md and of the website, taken against the fake engine
  site/: the website, a package of its own; main.blood writes index.html from page.blood (words and structure) and html.blood (escaping, coloured code), html_tests.blood tests them, serve.mjs shows the result on this PC, publish.sh puts it on the branch gh-pages
  site/whale/: the moving whale at the top of the website, a package that builds to WebAssembly; dev.ps1 copies splash_shape.blood into it
  site/public/: files that go out as they are; site.css, site.js, favicon.svg, fonts/ with their licenses

members:
  main.blood: window entry `hemopod.main`; forks the background tasks, moves News into the state every 100 ms, ends the tasks on close
  model.blood: view state and every rule that changes it; projects, open page, search and status chips, log or inspect tab, secret masking, open shell guard, actions and removals on one container or a project, question with fixed targets before a stop, restart or removal, log search and controls, graph samples; pure, no I/O
  view.blood: puts the window together; grows the page of a container from its tile, draws the question before a stop, restart or removal and the notice, lays the splash over all
  splash.blood: opening animation of 2.9 s; a drop falls, turns into the whale, its pulse and the name appear; click, Esc, Enter or Space ends it
  splash_shape.blood: outlines of drop and whale with matching points, and their triangles; made by icon/shape.mjs
  home.blood: home page; CPU, memory and disk of this PC, search and status chips, then the containers by project, with stop, start and restart on each tile and heading, and "Remove stopped" on an unfolded Compose project
  detail.blood: page of one container; its project, actions including removal of a stopped one and Open shell, CPU and memory graphs, and a lower panel with Log (searchable wrapped log with stderr, timestamps, tail, save and highlight controls) and Inspect (secret masking and health output) tabs
  parts.blood: spring scroller, graph, meter, buttons and toggles that the pages share
  board.blood: geometry of the home page as plain numbers; also gives view.blood the tile a page grows from
  theme.blood: colours, springs and text styles
  cleanup.blood: state and rules of the cleanup page; nothing chosen by itself, targets fixed when asked, one delete at a time, volumes need the word `delete` typed out; pure, no I/O
  cleanup_view.blood: draws that page, which grows from the Disk card, and its question
  disk.blood: what images, volumes and build cache take up, and the only code that deletes disk space; never force, never all, asks the engine again before each delete
  words.blood: percentages, sizes, short container names and ports as text
  work.blood: background loops; list every 2 s, open inspect and log every 1 s, measurements every 2 s, three runners for actions and removals, engine start and stop, saved logs, terminal shells
  host.blood: kernel32 or Mach readings of this computer; processors, memory, system drive
  order.blood: start, stop and restart order of a project from the Compose labels; jobs, health, time limits, cycles, who waits for whom, the start round carried by a restart; pure, no I/O
  round.blood: background side of order.blood; one loop for all projects on their way, including the second phase of a restart, three crew loops for their actions
  badge.blood: puts the icon and the black title bar on the window, and reads the animation setting of Windows; user32 and dwmapi; does nothing on macOS
  desktop.blood: on Windows launches Docker Desktop's backend with --with-frontend=false, and `docker desktop stop`; answers its docker-users question over \\.\pipe\errorReporter; on macOS finds the docker client and runs its `desktop` command; opens web addresses and interactive shells
  docker.blood: Engine API client; service Engine with a Live layer and a Canned test layer, LogSpec, list, inspect, act, remove of stopped containers without force, tail with tail and timestamps, meter, error wording
  links.blood: what a click on a published port opens in the browser or copies; pure
  seek.blood: the container search and status chips of the home page and the log search with stderr and highlight modes; pure
  logs.blood: log frame splitting, escape code removal, wrapping and safe timestamped file names
  wire.blood: one request over the local transport of the system; limits
  npipe.blood: kernel32 named pipe transport; one connection per request, with a time limit, a size limit and cancellation
  usock.blood: the same over a unix socket, for macOS
  tray.blood: the icon of tray/ for Blood; one instance per engine, menu, notifications
  resident.blood: what goes on beside the window; icon, notifications, whether a closed window ends the program
  menu.blood: lines of the icon's menu; pure
  alerts.blood: which ends of containers are worth a notification, and its words; pure
  events.blood: reads the engine's events every 2 s, or 4 s without a window
  settings.blood: settings.json in %LOCALAPPDATA%\hemopod
  update.blood: checks GitHub Releases for newer Hemopod versions, downloads and SHA-256-verifies the OS installer via curl and certutil/shasum, and launches it
  update_tests.blood: version, release JSON, trusted URL, digest parsing and temp path tests
  alerts_tests.blood: crash, stop, loop, gathering and repeat tests
  probe.blood: console entry `hemopod.probe.main`; list, logs ID [TAIL [1]], stats ID, start|stop|restart ID, all start|stop PROJECT, disk, and remove ID, drop cache|image|volume with DOCKER_HOST set
  board_tests.blood: column, section height and tile place tests
  desktop_tests.blood: client places, safe container ids and refusal wording tests
  host_tests.blood: one real reading of this computer, processor share tests
  docker_tests.blood: reply, log path, ordering, inspect decoding, measurement, error, DOCKER_HOST and safe removal tests on canned replies
  links_tests.blood: address, scheme, database port and IPv6 tests
  seek_tests.blood: search, status chip, port click, log copy, stderr and highlight tests
  logs_tests.blood: frame, cleaning, wrapping and file naming tests, random bytes included
  model_tests.blood: selection, question, action, removal, group action and removal, project stop, start and restart, measurement, log following and controls, saved logs, inspect state, open shell guard, secret keys, engine failure and splash clock tests
  order_tests.blood: labels, order, job, health, limit, cycle, stop and restart tests; random projects against a simulated engine
  cleanup_tests.blood: every rule between a click and a delete
  disk_tests.blood: both forms of /system/df, what counts as used, ids and names allowed in a path
  words_tests.blood: figure and name wording tests
  README.md: what hemopod is, how to install and build it, for people
  LICENSE: MIT

config:
  package.blood: package manifest, FFI symbol grants for kernel32 and ui
  package.lock: pinned hashes of the ui packages
  dev.ps1: runs `blood` with the MSVC and Windows SDK paths from ../activate.ps1; adds the `e2e`, `setup` and `site` commands
  dev.sh: the same for macOS, without `setup` and `site`; `dmg` makes dist/Hemopod-VERSION-macos-arm64.dmg
  setup.iss: Inno Setup 6 script; per-user install to %LOCALAPPDATA%\Programs\hemopod, Start menu entry, optional engine start at sign-in, uninstaller
  DOCKER_HOST: environment variable; npipe:////./pipe/NAME selects another engine pipe; on macOS unix:///PATH

commands:
  icon\make.ps1: renders the drawings to hemopod.ico
  node icon/shape.mjs: makes splash_shape.blood from large.svg
  .\dev.ps1 check | test | lint | e2e
  .\dev.ps1 build hemopod.main -o hemopod.exe
  .\dev.ps1 setup    builds hemopod.exe and dist\setup.exe
  .\dev.ps1 site [serve]    tests and builds the website into dist\site; serve shows it at http://localhost:8080
  node fake/engine.mjs NAME [MODE]: a fake engine to open the window against
  release: set the version in package.blood, push a tag of the same name; GitHub Actions builds both downloads and publishes the website
  website only: run the workflow Windows by hand on main
  blood guide | blood guide std | blood guide list: language, stdlib and topic reference

protocol: Update this header on change, then check AGENTS.md
