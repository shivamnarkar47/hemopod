<p align="center"><img src="icon/preview.png" width="128" alt="Hemopod icon: a red whale shaped like a drop of blood"></p>
<h1 align="center">Hemopod</h1>
<p align="center">See your Docker containers, and start or stop the engine, without Docker Desktop's window.<br>A native Windows app written in <a href="https://blood-lang.org">Blood</a>.</p>

![Splash](docs/splash.png)

## What it does

- Shows all containers grouped by Compose project, with the CPU and memory use of each.
- Shows CPU, memory and free disk space of the PC.
- Opens one container: live log, graphs, image, ports. Start, stop and restart; stop and restart ask first.
- Starts and stops the Docker engine without opening Docker Desktop's window.
- Can start the engine silently when you sign in to Windows. This is an option in the setup.

It does not delete containers, images or volumes.

| Home | One container |
| --- | --- |
| ![Home](docs/home.png) | ![Container](docs/detail.png) |

## Install

1. Download `setup.exe` from the [releases](https://github.com/shivamnarkar47/hemopod/releases).
2. Run it. It installs for your user only and needs no administrator rights.

The setup is not signed, so Windows SmartScreen can warn about an unknown publisher.

You need 64-bit Windows 10 (1809) or later, and Docker Desktop installed: Hemopod runs its engine, only without its window.

If you choose to start the engine at sign-in, turn off Docker Desktop's own start at sign-in in its settings.

Hemopod reads the engine at `\\.\pipe\docker_engine`. Set `DOCKER_HOST=npipe:////./pipe/NAME` to use another pipe.

## Build

You need Blood 0.0.22, the MSVC linker with a Windows SDK, Node for the end-to-end checks, and Inno Setup 6 for the setup. `dev.ps1` runs `..\activate.ps1` if it exists, which can set the MSVC paths; without it, use a Visual Studio developer prompt.

```powershell
.\dev.ps1 check      # types
.\dev.ps1 test       # unit tests
.\dev.ps1 e2e        # end-to-end checks against a fake engine
.\dev.ps1 build hemopod.main -o hemopod.exe
.\dev.ps1 setup      # hemopod.exe and dist\setup.exe
```

[AGENTS.md](AGENTS.md) maps the source files.
