project: dockview - native Windows viewer for Docker containers, talking to the engine without Docker Desktop's window
stack: Blood 0.0.22 + ui + ui.app (D3D12, DirectWrite) + Docker Engine API over HTTP/1.0 on a named pipe

data flow: main.blood -> docker.blood -> npipe.blood -> \\.\pipe\docker_engine

members:
  main.blood: window entry `dockview.main`; owns view state, loads the list synchronously at launch and on Refresh
  probe.blood: console entry `dockview.probe.main`; prints project, name and state per container
  docker.blood: Engine API client; service Engine with a live Pipe layer and a Canned test layer, reply decoding, fixed row and port order
  npipe.blood: kernel32 named pipe transport; one connection per request, bytes only
  docker_tests.blood: decoding, ordering and failure tests on canned replies

config:
  package.blood: package manifest, FFI symbol grants for kernel32 and ui
  package.lock: pinned hashes of the ui packages
  dev.ps1: runs `blood` with the MSVC and Windows SDK paths from ../activate.ps1

commands:
  .\dev.ps1 check | test | lint
  .\dev.ps1 build dockview.main -o dockview.exe
  blood guide | blood guide std | blood guide list: language, stdlib and topic reference

protocol: Update this header on change, then check AGENTS.md
