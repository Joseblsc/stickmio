# Stickmio

A native React Native for Vega (Kepler) media client, compatible with the Stremio addon protocol, built for **Amazon Fire TV** running **Vega OS 2.0**.

Stickmio connects directly to your Stremio account, addons, library, and watch history with a TV-first interface, progressive addon loading, and native W3C Media playback.

---

## Features

- **Stremio Account & Cloud Sync**:
  - Sign in via **QR link** (`link.stremio.com`), **Email & Password**, or **Guest Mode** (local storage).
  - Syncs installed addons, saved library items, and **Continue Watching** watch progress (`timeOffset`, `duration`, `video_id`) compatible with `stremio-core`.
- **TV-first Experience**:
  - Collapsible left TV navigation rail (`Inicio`, `Descubrir`, `Biblioteca`, `Addons`, `Ajustes`) that expands on D-pad focus.
  - Full-bleed fanart hero spotlight with title logos, IMDb ratings, and skeleton loading states.
  - Split-pane Detail view with season/episode thumbnails on the left and a progressive Streams panel with addon filter tabs, quality (`4K` / `1080p` / `720p` / `SD`), cached (`⚡`), file size, and seeder badges on the right.
  - Search & Discover screen with quick genre discovery (`Action`, `Sci-Fi`, `Comedy`, `Drama`, `Thriller`, `Animation`).
- **Fast Progressive Addon Loading & Caching**:
  - Streams and catalogs load concurrently per addon and render incrementally as each addon responds, with in-memory TTL caching and `AbortController` cancellation on navigation.
- **Native Vega OS Playback (`@amazon-devices/react-native-w3cmedia`)**:
  - Direct-first `VideoPlayer` playback with automatic `HEAD`-redirect resolution and browser `User-Agent` fallback on playback error or timeout.
  - In-player stream switcher, `"Probar siguiente stream"` error recovery, multi-track audio selector, and **OpenSubtitles v3** external SRT/VTT subtitles with sync offset (`±0.5s`) and configurable size/language.
  - **Debrid & Direct HTTP/HTTPS** out of the box, plus **optional LAN Stremio Streaming Server** support (`http://<lan-ip>:11470`) in **Ajustes** to play raw P2P `infoHash` torrent links without an on-device BitTorrent engine.

---

## Installation

### Prerequisites

- **Target Device**: Amazon Fire TV running **Vega OS 2.0+** (or the **Vega Simulator / Virtual Device**).
- **Development Tools**:
  - **Amazon Vega SDK 2.0+** with the `vega` CLI available in your `PATH`.
  - **Node.js `>= 20`** (if building from source).
  - **Windows users**: Install and run the Vega SDK and Node.js inside **WSL2** (Ubuntu).

---

### 1. Enable Developer Mode & Connect Your Fire TV

1. On your Fire TV, open **Settings → My Fire TV → About**.
2. Select your device name **7 times** until **Developer Options** appears.
3. Open **Developer Options** and enable **Developer Mode / Debugging**.
4. Connect your Fire TV to your computer (USB or over your local network) and confirm the Vega CLI detects it:

```bash
vega device list
```

---

### 2. Option A — Install a Pre-built `.vpkg` (Releases)

If you downloaded a pre-built `.vpkg` package from GitHub Releases, install and launch it with one command:

```bash
vega run-app /path/to/stickmio_armv7.vpkg com.stickmio.app.main
```

If multiple devices are connected, pass the serial shown by `vega device list`:

```bash
vega run-app /path/to/stickmio_armv7.vpkg com.stickmio.app.main --deviceId <DEVICE_SERIAL>
```

---

### 3. Option B — Build & Install from Source

1. **Clone the repository and install dependencies**:

```bash
git clone https://github.com/Joseblsc/stickmio.git
cd stickmio
npm install
```

2. **Build the Release `.vpkg`** (or use `npm run build:debug` for development):

```bash
npm run build:release
```

3. **Install and launch on your connected Fire TV**:

```bash
vega device install-app --directory . -b Release
vega device launch-app --appName com.stickmio.app.main
```

Alternatively, pass the generated `.vpkg` path directly to `vega run-app`:

```bash
vega run-app build/private/kepler/@amazon-devices/stickmio/0.1/vega/armv7/Release/@amazon-devices/stickmio_armv7.vpkg com.stickmio.app.main
```

#### Testing on the Vega Simulator / Virtual Device

```bash
npm run build:debug
vega device install-app --device Simulator --directory . -b Debug
vega device launch-app --device Simulator --appName com.stickmio.app.main
```

---

### 4. Updating or Uninstalling

- **Update**: Re-run `vega device install-app --directory . -b Release` (or `vega run-app ...`).
- **Uninstall**:

```bash
vega device uninstall-app --appName com.stickmio.app.main
```

---

### 5. First-Time App Setup

Launch **Stickmio** on your TV and sign in using the **QR code** (`link.stremio.com`), your **Stremio email & password**, or **Guest Mode**. Then configure your Debrid addons or optional local streaming server below.

---

## Streaming Setup (Debrid & P2P Torrents)

1. **Debrid / Direct HTTP Addons (Recommended)**:
   - Configure addons such as Torrentio, Comet, or TorBox with your Debrid API key in Stremio, then sync your account (or paste the `manifest.json` URL directly in **Addons**).
2. **Raw P2P Torrents via Stremio Streaming Server (Optional)**:
   - Vega OS does not include a built-in BitTorrent daemon. To play raw `infoHash` torrent links directly, run Stremio Desktop or `stremio-server` on your LAN (e.g., `http://192.168.1.50:11470`), enter that URL under **Ajustes → Servidor de Streaming Stremio**, and click **Guardar y probar**.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npx tsc --noEmit` | Run TypeScript typechecking |
| `npm run lint` | Run ESLint (`src`, `test`, `package.json`) with Kepler rules |
| `npm test` | Run Jest unit & component tests |
| `npm start` | Start Metro bundler |
| `npm run build:debug` | Build Vega OS Debug `.vpkg` |
| `npm run build:release` | Build Vega OS Release `.vpkg` |
| `npm run release` | Run `lint`, `test`, and `build:release` |
| `npm run validate:commit` | Validate a commit message file or `--text "..."` against Conventional Commits |

*(On Windows with Node/Vega CLI installed in WSL, prefix commands with `wsl bash -lc "cd /mnt/c/path/to/stickmio && <command>"`.)*

---

## Contributing & Conventional Commits

`main` is protected against direct pushes from non-admin contributors—open a **Pull Request** targeting `main`.

All PR titles and commit messages must follow **[Conventional Commits](https://www.conventionalcommits.org/)**:

```text
<type>(optional-scope): <short description>
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

Examples:

- `feat(player): add audio track switcher`
- `fix(detail): cancel stale stream fetches on episode change`
- `docs: update installation steps`
- `feat!: change saved settings schema` (or add `BREAKING CHANGE:` in the commit body)

**Enforcement**:
- **Locally**: `npm install` runs `prepare` to configure `core.hooksPath=.githooks`, enabling [`.githooks/commit-msg`](.githooks/commit-msg). You can also enable it manually with `git config core.hooksPath .githooks`.
- **In CI**: [`.github/workflows/ci.yml`](.github/workflows/ci.yml) validates PR titles, every commit in the PR, TypeScript (`tsc --noEmit`), ESLint (`npm run lint`), and Jest (`npm test`).

---

## Automated Releases

Every merge or push to `main` automatically runs [`.github/workflows/release.yml`](.github/workflows/release.yml) to compute the next Semantic Version, build a Release `.vpkg` using the Amazon Vega SDK (`2.0.15159`), push the `vX.Y.Z` tag, and publish a GitHub Release with `stickmio-vX.Y.Z-armv7.vpkg` attached.

Version bump rules (evaluated across commits since the last `v*` tag):

| Commit(s) since last tag | Bump | Example (`1.0.2` →) |
| :--- | :--- | :--- |
| Any `type!:` or `BREAKING CHANGE:` | **Major (`+1.0.0`)** | `2.0.0` |
| Any `feat:` / `feat(scope):` | **Minor (`+0.1.0`)** | `1.1.0` |
| Anything else (`fix:`, `docs:`, `chore:`, `refactor:`, etc.) | **Patch (`+0.0.1`)** | `1.0.3` |

*(Include `[skip release]` in a commit message if you need to push to `main` without publishing a new `.vpkg` release.)*

---

## Project Structure

```text
stickmio/
├── .githooks/
│   └── commit-msg            # Local Conventional Commits git hook
├── .github/workflows/
│   ├── ci.yml                # PR Conventional Commits, TypeScript, ESLint & Jest checks
│   └── release.yml           # Auto SemVer bump, Vega SDK .vpkg build & GitHub Release on main
├── scripts/
│   ├── releaseUtils.js       # Conventional Commit validator & SemVer bump helpers
│   ├── validate-commit-msg.js# CLI commit message / PR title validator
│   └── compute-next-version.js# Computes & applies next version/build-number in CI
├── app.json                  # KRL app registration name (com.stickmio.app.main)
├── index.js                  # Entry point registering App
├── manifest.toml             # Vega OS package manifest & services
├── package.json              # Scripts, React 19.2, RN 0.83, Kepler & W3C Media deps
├── jest.config.json          # Jest configuration & Kepler mocks
├── src/
│   ├── App.tsx               # Root shell, route state, TV back handling
│   ├── api/
│   │   ├── stremioApi.ts     # Stremio cloud API (auth, QR link, datastore, addons) & fetch helper
│   │   └── addonClient.ts    # Manifest, catalog, meta, progressive streams, torrent URL builder, subtitles
│   ├── components/
│   │   ├── FocusableButton.tsx
│   │   ├── GradientScrim.tsx # Pure-RN multi-stop gradient scrim
│   │   ├── PosterCard.tsx
│   │   ├── Sidebar.tsx       # Collapsible TV navigation rail
│   │   ├── StickmioIcons.tsx  # Pure-RN geometric icons & Stickmio logo mark
│   │   └── Tile.tsx          # Template component covered by test/Tile.spec.tsx
│   ├── context/
│   │   └── AppContext.tsx    # Session, addons, library, continue watching, settings state
│   ├── screens/
│   │   ├── AccountScreen.tsx # Account, streaming server URL setup, subtitle preferences
│   │   ├── AddonsScreen.tsx  # Install by manifest URL, enable/disable, remove
│   │   ├── DetailScreen.tsx  # Split-pane metadata, episodes, progressive stream list
│   │   ├── HomeScreen.tsx    # Hero spotlight, Continue Watching, catalog rows
│   │   ├── LibraryScreen.tsx # Filterable saved library grid
│   │   ├── LoginScreen.tsx   # QR link, email/password, guest login
│   │   ├── PlayerScreen.tsx  # W3C VideoPlayer, OSD, audio/subs/stream switcher modals
│   │   └── SearchScreen.tsx  # Cross-addon search & genre discovery
│   ├── storage/
│   │   └── storage.ts        # AsyncStorage persistence wrappers
│   ├── theme/
│   │   └── theme.ts          # Stremio palette + 1080p-baseline s()/fs() scaling helpers
│   ├── types/
│   │   └── stremio.ts        # Core Stremio, addon, stream, library & route types
│   └── utils/
│       ├── continueWatching.ts # stremio-core compatible progress & next-episode logic
│       ├── format.ts         # Time formatting, language names, stream metadata/badge parser
│       └── subtitleParser.ts # SRT & WebVTT parser and active cue lookup
└── test/
    ├── __mocks__/react-native-kepler.js
    ├── App.spec.tsx          # Unit tests for addon URLs, stream parsing, subtitles, progress
    ├── release.spec.ts       # Unit tests for Conventional Commits & SemVer bump logic
    └── Tile.spec.tsx         # Component test for Tile
```

---

## Legal notice

Stickmio is an independent, unofficial project. It is **not affiliated with, endorsed by, or sponsored by** Stremio, Smart Code Ltd., or Amazon. *Stremio* is a trademark of its respective owner and is mentioned only to describe protocol/account compatibility. Stickmio does not host, index, or distribute any media content; it only plays streams provided by third-party addons that the user installs and configures. Users are solely responsible for ensuring they have the right to access the content they play.
