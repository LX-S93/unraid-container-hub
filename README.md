# Container Hub for Unraid

A modern container view for Unraid 7 that replaces the list in the **Docker** tab – with the classic list one click away.

## Features

- **Status at a glance** – running containers, memory in use, available updates and a *Needs attention* list.
  Red only means a real problem: *unhealthy*, *restarting*, or autostart is on but the container is not running.
  Containers you stopped on purpose are simply faded out.
- **List view** – sortable table with CPU sparkline, memory against limit, network/IP, filters and bulk start/stop/restart/update/force update/remove, and *Force update* under each image tag – no Advanced view needed.
- **Own folders, no Folder View needed** – the *Folders* page creates, renames, sorts and deletes folders, sets their logo and an optional matching rule (regular expression) that pulls containers in automatically. Pick a folder (or create a new one) in the details panel, drag containers onto a folder header, or move all selected containers at once with *Move to folder …*. Folders are stored in `/boot/config/plugins/container.hub/folders.json`.
- **Taking over Folder View** – on the first start, existing Folder View folders (v1–v3) are copied once, including order, matching rules and logos (logos stored on the server are copied too). Folder View's own file is never changed, so you can uninstall Folder View afterwards. The *Folders* page can take the Folder View folders over again while its file still exists.
- **Network view** – one column per Docker network; containers that use `--network container:…` are shown under the container they depend on.
- **Details panel** – start/stop/restart/pause, WebUI, console, log window, edit, update or force update, remove (optionally with the image; volumes, appdata and template are kept), autostart switch, IPs/MACs, ports, volumes, live logs, and "restart together with dependent containers".
- **Why won't it start?** – the Logs tab shows Docker's error, the exit code in plain words, out-of-memory kills and the restart count, also for stopped containers and restart loops. Auto-refresh keeps the log on screen instead of closing it. If a container stops again right after starting, the panel opens on its log by itself.
- **Updates in the background** – an update opens in a small window you can minimize to a tab at the bottom of the screen and reopen any time, while you keep working. Further updates are queued and run one after the other. On Unraid 7.4 and newer, Unraid's own task tray is used instead.
- **Automatic logos** – containers without a logo get one from [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) or [selfh.st icons](https://github.com/selfhst/icons). Safe matches are applied automatically, uncertain ones (GitHub project avatar, WebUI favicon) wait for your OK. You can paste your own image address. Optionally the logo is written into the Unraid template, so the Docker tab and dashboard show it too.
- **Edit settings as text** – on Unraid's *Edit Container* / *Add Container* page, *Edit as text* (next to *Add another Path, Port, Variable …*, or *Edit as text* in the details panel) shows all variables, paths, ports, labels and devices as plain text in `docker run` style (`-e KEY=value`, `-v /mnt/host:/container`, `-p 8080:80`, `-l key=value`, `--device /dev/…`). Edit, add or delete lines, paste a `.env` file or load/save a `.txt`, check the changes and apply them to the form; Unraid's own *Apply* then recreates the container. Names, descriptions and hidden settings of existing entries are kept.
- **Animated folder icons** – on the Logos page, pick a logo for each folder (or a container) from a gallery of [hernandito's animated Docker folder icons](https://github.com/hernandito/unRAID-Docker-Folder-Animated-Icons---Alternate-Colors) – six colour collections, searchable. The icons are loaded from GitHub, not shipped with the plugin.

Everything uses Unraid's own Docker functions (start/stop, update window, console, autostart), so templates and settings stay compatible with the Docker tab.

Works well together with [Docker Toolkit](https://github.com/LX-S93/unraid-docker-toolkit) (memory limits, IPAM).

## Installation

Unraid 7.0 or newer. **Plugins › Install Plugin**:

```
https://raw.githubusercontent.com/LX-S93/unraid-container-hub/main/container.hub.plg
```

Open the **DOCKER** tab. *Classic view* in the title bar switches to Unraid's original list (it shows no Container Hub folders); *Container Hub* switches back. With tabbed page view enabled in Display Settings, both appear as tabs.

## Data

`/boot/config/plugins/container.hub/`

| | |
|---|---|
| `settings.json` | logo settings |
| `icons.json`, `icons/` | found and chosen logos |
| `backups/` | template backups (one per day, last 10) taken before a logo is written into a template |

Removing the plugin keeps this folder. Logos written into templates stay; *Remove* on the Logos page restores the previous template icon.

## Building

```
./pkg_build.sh 2026.11.06
```

## Credits

Logos come from the dashboard-icons (homarr-labs) and selfh.st icon collections; all logos remain property of their owners. The animated folder icons are by [hernandito](https://github.com/hernandito/unRAID-Docker-Folder-Animated-Icons---Alternate-Colors); Container Hub only links to them.

## License

MIT
