<p align="center"><img src="icon/preview.png" width="128" alt="Hemopod icon: a red whale shaped like a drop of blood"></p>
<h1 align="center">Hemopod</h1>
<p align="center">See your Docker containers, and start or stop the engine, without Docker Desktop's window.<br>A native app for Windows and macOS, written in <a href="https://blood-lang.org">Blood</a>.</p>

![Splash](docs/splash.png)

## What it does

- Shows all containers grouped by Compose project, with the CPU and memory use of each.
- Shows CPU, memory and free disk space of the computer.
- Filters containers by search (`Ctrl+F` / `Cmd+F`) and quick status chips (All, Running, Stopped, Unhealthy, Restarting).
- Stops, starts or restarts a container from its tile, or a whole Compose project at once. Stop and restart ask first.
- Removes stopped containers safely (from the container page or "Remove stopped" on an unfolded Compose project), never forcing a delete and always keeping volumes.
- Opens one container: live log, Inspect tab (env with secret masking, mounts, labels, restart policy, entrypoint/cmd, health output), CPU and memory graphs, image, ports, and "Open shell" (`docker exec -it <id> sh` in your terminal).
- Starts and stops the Docker engine. On Windows this never opens Docker Desktop's window.
- Can start the engine silently when you sign in to Windows. This is an option in the setup.
- Checks GitHub Releases for newer versions automatically on startup (or via "Check for updates" on Home), downloads the OS installer over HTTPS, verifies its SHA-256 digest, and installs/restarts on Windows (or opens the verified `.dmg` on macOS).

"Start all" follows the start order of Compose: it waits until a database is healthy or a migration has ended before it starts what needs them. One-time jobs that already ended well do not run again. "Stop all" goes the other way round. "Restart all" stops in reverse order and starts again in Compose order. If you quit Hemopod while a project starts, the containers that still wait stay stopped.

Click a port of a container to open it in the browser; the port of a database or a broker is copied as an address instead. Ctrl+F (Cmd+F on macOS) searches containers on Home or log lines inside an open container. Inside the Log tab you can switch between Filter and Highlight modes, toggle Stderr only and Timestamps, load more lines (`500` → `2000` → `5000`), copy matches or all lines, and save the shown log to a timestamped file in Downloads.

"Clean up Docker", on the Disk card, shows what images, volumes and build cache take up. It clears the build cache, deletes images that no container uses, and deletes unused local volumes after you type `delete` to confirm. It never forces a delete.

On Windows and macOS, Hemopod keeps watching after you close its window: its icon stays in the notification area on Windows and the menu bar on macOS, and it tells you when a container crashes, runs out of memory, keeps restarting or turns unhealthy. Containers that you stop yourself are not reported. Turn this off in the icon's menu, or choose Quit Hemopod there to end it.

| Home | One container |
| --- | --- |
| ![Home](docs/home.png) | ![Container](docs/detail.png) |

## Docker Desktop and Hemopod

Hemopod replaces Docker Desktop's window, not its engine. Docker Desktop stays installed, and its license terms still apply.

| | Docker Desktop's window | Hemopod |
| --- | --- | --- |
| Memory of the window, 34 containers running¹ | about 800 MB, 4 processes | about 145 MB, 1 process |
| Memory once you close it | stays in the background until you quit Docker Desktop, which also stops the engine | about 40 MB on Windows while its icon keeps watching (the menu bar icon on macOS keeps watching too), none if you quit it or turn that off. The engine keeps running |
| Built with | Electron | native code, drawn with Direct3D 12 (Metal on macOS) |
| Start the engine at sign-in | yes, with its window processes | yes, with no window process (Windows only) |
| Containers by Compose project | yes | yes |
| Start, stop, restart, live log, CPU and memory | yes | yes |
| CPU, memory and disk of the whole computer | no | yes |
| Delete containers | yes | stopped containers only, never forced, keeps volumes |
| Images, volumes and builds | yes | shows their size, deletes unused images, unused local volumes (confirm by typing `delete`) and the build cache |
| Terminal and files inside a container | yes | "Open shell" launches `docker exec` in your terminal |
| Kubernetes, extensions, engine settings and updates | yes | no |
| Systems | Windows, macOS, Linux | Windows, macOS (Apple silicon) |

¹ Working set on one Windows 11 PC with Docker Desktop 4.77. The engine itself needs the same memory either way and is not counted. Your figures will differ.

On Windows, Hemopod starts the engine through a switch of Docker Desktop that Docker does not document (`--with-frontend=false`). A Docker Desktop update can change it. On macOS it runs `docker desktop start`, and Docker Desktop's own settings decide whether a window opens. For what Hemopod does not do, use Docker Desktop or the `docker` command.

## Install

### Windows

1. Download `setup.exe` from the [releases](https://github.com/shivamnarkar47/hemopod/releases).
2. Run it. It installs for your user only and needs no administrator rights.

The setup is not signed, so Windows SmartScreen can warn about an unknown publisher.

You need 64-bit Windows 10 (1809) or later, and Docker Desktop installed: Hemopod runs its engine, only without its window.

If you choose to start the engine at sign-in, turn off Docker Desktop's own start at sign-in in its settings.

Hemopod reads the engine at `\\.\pipe\docker_engine`. Set `DOCKER_HOST=npipe:////./pipe/NAME` to use another pipe.

### macOS

You need a Mac with Apple silicon, macOS 15 or later, and Docker Desktop.

1. Download `Hemopod-VERSION-macos-arm64.dmg` from the [releases](https://github.com/shivamnarkar47/hemopod/releases), open it, and drag Hemopod to Applications.
2. Open Hemopod. macOS blocks it, because Apple has not notarized it. Click Done.
3. Within an hour, open System Settings > Privacy & Security, scroll to Security, and click Open Anyway. Confirm with your password. macOS then remembers the choice.

[Apple's page](https://support.apple.com/guide/mac-help/mh40616/mac) describes this step and its risk. To check the download first, run `shasum -a 256 -c Hemopod-VERSION-macos-arm64.dmg.sha256` in the folder that holds both files.

The macOS version is new: it is tested automatically on macOS 15 against a fake engine, not yet with Docker Desktop on a real Mac.

Hemopod reads the engine at `~/.docker/run/docker.sock`, then `/var/run/docker.sock`. Set `DOCKER_HOST=unix:///PATH` to use another socket.

## Build

You need Blood 0.0.22, the MSVC linker with a Windows SDK, Node for the end-to-end checks, and Inno Setup 6 for the setup. `dev.ps1` runs `..\activate.ps1` if it exists, which can set the MSVC paths; without it, use a Visual Studio developer prompt.

```powershell
.\dev.ps1 check      # types
.\dev.ps1 test       # unit tests
.\dev.ps1 e2e        # end-to-end checks against a fake engine
.\dev.ps1 build hemopod.main -o hemopod.exe
.\dev.ps1 setup      # hemopod.exe and dist\setup.exe
```

On macOS you need Blood 0.0.22, Xcode Command Line Tools 16.3 or later, and Node. `./dev.sh` takes `check`, `test`, `e2e` and `build` in the same way; `./dev.sh dmg` builds the app and its disk image. GitHub Actions runs all of this on every push.

The website is also written in Blood. On Windows, `.\dev.ps1 site serve` builds it into `dist\site` and shows it at http://localhost:8080. The finished one is at https://shivamnarkar47.github.io/hemopod/.

## Release

Set the version in `package.blood` and `CURRENT` in `update.blood`, commit, and push a tag of the same name, such as `0.0.5`. GitHub Actions builds and checks both apps, adds `setup.exe` and the disk image to the release, and then publishes the website for it. To publish the website again without a release, run the workflow *Windows* by hand on `main`.

[AGENTS.md](AGENTS.md) maps the source files.

## License

[MIT](LICENSE)
