# AGENTS.md — Working Guide for AI Agents

This file documents the architecture, platform constraints, known tooling pitfalls, and conventions for working on **VegaStremio** (`vega-os-stremio`).

---

## 1. Environment & Verification Commands

- **OS & Toolchain**: The workspace may be opened on Windows while `node`, `npm`, `npx`, `eslint`, `jest`, and `react-native build-vega` are installed inside **WSL**.
  - If `npm` is not found in PowerShell, run commands via WSL:
    ```powershell
    wsl bash -lc "cd /mnt/c/path/to/vega-os-stremio && <command>"
    ```
- **Required Checks After Any Code Change**:
  1. TypeScript: `npx tsc --noEmit` (must exit `0`)
  2. Lint: `npm run lint` (must exit `0`, `0` errors)
  3. Tests: `npm test` (all Jest suites must pass)

---

## 2. Platform & Dependency Constraints

- **Target Runtime**: Amazon **Vega OS 2.0** TV (`manifest.toml`, `app.json` → `com.vegastremio.app.main`).
- **Core Packages**:
  - `@amazon-devices/react-native-kepler ~4.0.0` (`TVFocusGuideView`, `useTVEventHandler`, `useKeplerAppStateManager`)
  - `@amazon-devices/react-native-w3cmedia ~2.3.0` (`VideoPlayer`, `KeplerVideoSurfaceView`, `AudioTrack`)
  - `@amazon-devices/react-native-async-storage__async-storage ~2.1.0`
  - `react 19.2.0`, `react-native 0.83.0`
- **No Unlinked Native UI Libraries**: Do **not** install or import `react-native-linear-gradient`, `react-native-svg`, vector icon packs, or third-party native modules unless explicitly asked and supported by the Vega build. Build gradients and icons with pure React Native `<View>` primitives (see `src/components/GradientScrim.tsx` and `src/components/StremioIcons.tsx`).

---

## 3. Known ESLint & Kepler SDK Pitfalls

1. **NEVER spread props onto `<FlatList>`**:
   - `@amazon-devices/eslint-plugin-kepler`'s `@amazon-devices/kepler/flat-list` rule crashes with `TypeError: Cannot read properties of undefined (reading 'name')` if a `<FlatList>` contains a JSX spread attribute (`{...props}`).
   - Always pass all five performance props **explicitly** on every `<FlatList>`:
     ```tsx
     initialNumToRender={8}
     maxToRenderPerBatch={8}
     windowSize={5}
     updateCellsBatchingPeriod={50}
     removeClippedSubviews={false}
     ```
2. **Avoid DOM-only globals in TypeScript signatures**:
   - `RequestInit` triggers ESLint `no-undef` (`src/api/stremioApi.ts`). Use `FetchRequestOptions` and `AbortSignalLike` from `src/api/stremioApi.ts` instead.
3. **Accessibility & Styling Rules**:
   - `@amazon-devices/eslint-plugin-kepler` checks `role`, `aria-label`, and `accessibilityHint` on `Pressable` / `TextInput`, and `aria-label` on `Image`. Include them on all interactive elements and media images.
   - Keep static styles in `StyleSheet.create` (`react-native/no-inline-styles`).

---

## 4. UI, TV Focus & Layout Conventions

- **Design Language**: Follow the official Stremio TV / Stremio Web aesthetic defined in `src/theme/theme.ts`:
  - Deep midnight indigo background `#0C0B13` (`COLORS.bg`), elevated surfaces `#151324` / `#1F1C33`, Stremio purple `#7B5BF5` (`COLORS.accent`), IMDb gold `#F5C518` (`COLORS.gold`), emerald cached badge `#22B365` (`COLORS.emerald`), crisp white TV focus ring (`#FFFFFF`).
- **Scaling**: Always scale dimensions with `s(px)` and font sizes with `fs(px)` from `src/theme/theme.ts` (1920×1080 TV baseline).
- **D-Pad Focus**:
  - Group horizontal rows, action bars, and modal actions in `<TVFocusGuideView autoFocus>`.
  - `Sidebar` (`src/components/Sidebar.tsx`) is a collapsible left rail (`s(88)` collapsed, `s(248)` when any nav item has focus, protected with `trapFocusLeft`).
  - Provide `hasTVPreferredFocus` thoughtfully for initial landing focus on each screen/modal.
- **Resilient Remote Artwork**:
  - Remote `meta.logo` and `addon.manifest.logo` URLs can occasionally 404 or fail to decode. Always attach an `onError` handler that falls back to the text title or monogram.

---

## 5. Stremio Protocol, Performance & Playback Rules

### Addon & API Layer (`src/api/addonClient.ts`, `src/api/stremioApi.ts`)
- **Query Strings on Addon URLs**: Always construct addon endpoints with `buildAddonResourceUrl(transportUrl, resourcePath)` so query parameters (used by some self-hosted/Debrid addons) are preserved after `/manifest.json` is stripped.
- **Progressive Loading & Cancellation**:
  - Never block the UI on `Promise.allSettled` across all addons when loading streams or home catalogs. Use `fetchStreamsProgressive` (which invokes `onAddonComplete` as each addon settles) and pass an `AbortController.signal` so switching episodes or navigating back cancels in-flight requests.
  - Keep `DetailScreen.tsx` free of double-fetch loops: derive a single `targetVideoId` (`null` while waiting for series metadata) so streams load once per selection.
  - Leverage the in-memory TTL caches (`catalogCache`, `metaCache`, `streamCache`) and keep `clearAddonCaches()` available when refreshing.
- **Torrent / Stream Parsing**:
  - Keep `isDirectHttpStream(stream)` **strictly HTTP/HTTPS only** — `test/App.spec.tsx` asserts that `infoHash`, `magnet:`, and `ytId` return `false`.
  - Support P2P `infoHash` streams only via `buildTorrentServerStreamUrl(stream, settings.streamingServerUrl)` inside `parseAddonStreams`, which targets a user-configured LAN Stremio Streaming Server (`/<infoHash>/<fileIdx>`).

### Video Playback (`src/screens/PlayerScreen.tsx`)
- **Never Pre-fetch Video Streams with `GET Range: bytes=0-1`**:
  - React Native's `whatwg-fetch` / XHR does not reliably abort body buffering after headers and some Debrid/CDN/Cloudflare endpoints block or hang on `GET` probes.
  - Load `activeStream.url` **directly** into `VideoPlayer` with `player.autoplay = true` and `player.setSurfaceHandle(surfaceHandle)`.
- **Playback Lifecycle & Recovery**:
  - Do not call `player.play()` synchronously immediately after setting `src`; trigger `player.play()` in `loadedmetadata` and `canplay` if `player.paused && !userPausedRef.current`.
  - Clear `buffering` on `canplay`, `playing`, `playbackstarted`, or once `currentTime > 0.25`.
  - On `error` or a `12s` startup watchdog timeout, run `HEAD`-only redirect/diagnostic probing (`probeStreamWithHead`) and retry once with the resolved URL and a standard browser `User-Agent` via `setSrcWithCustomHeaders` before surfacing the error card (which offers `Probar siguiente stream`, `Reintentar`, and `Volver a los enlaces`).
  - Throttle React state updates in `syncClock` (quarter-second buckets for `currentTime`, `>0.5s` delta for `duration`) to avoid 4Hz+ full-screen re-renders during playback.
  - Always call `saveWatchProgress` on pause, app backgrounding, exit, and `ended`.

---

## 6. Testing Guardrails

- **Preserve Existing Template Tests**: Keep `src/components/Tile.tsx` and `test/Tile.spec.tsx` intact unless explicitly asked to remove them.
- **Kepler Mock**: `jest.config.json` maps `@amazon-devices/react-native-kepler` to `test/__mocks__/react-native-kepler.js`. If you import new symbols from `@amazon-devices/react-native-kepler` in code imported by tests, add corresponding stubs to `test/__mocks__/react-native-kepler.js`.
- **Unit Tests**: Add or update coverage in `test/App.spec.tsx` (or `test/release.spec.ts` for release tooling) whenever changing URL builders, stream parsers, subtitle parsing, Continue Watching, or SemVer/commit-validation logic.

---

## 7. Git, Conventional Commits & Automated Releases

- **Conventional Commits Required**: Every commit message and PR title must follow `<type>(<optional-scope>): <description>` (allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`).
  - Local enforcement: `.githooks/commit-msg` (activated via `npm install` `prepare` script / `git config core.hooksPath .githooks`) calls `scripts/validate-commit-msg.js`.
  - CI enforcement: `.github/workflows/ci.yml` validates PR titles and every commit on PRs targeting `main`.
- **SemVer & Automated `.vpkg` Releases (`.github/workflows/release.yml`)**:
  - Every push/merge to `main` (unless `HEAD` already has a `v*` tag or the commit message contains `[skip release]`) triggers a release build:
    - Breaking change (`!:` or `BREAKING CHANGE:` body) → `+1.0.0` (Major)
    - `feat` → `+0.1.0` (Minor)
    - Anything else (`fix`, `docs`, `chore`, `refactor`, etc.) → `+0.0.1` (Patch)
  - `scripts/compute-next-version.js --apply` updates `manifest.toml` (`version` + `build-number`) and `package.json` (`version`) inside the CI workspace before running `npm run build:release` with Vega SDK `2.0.15159`.
  - The workflow pushes an annotated `vX.Y.Z` tag and creates a GitHub Release with `vegastremio-vX.Y.Z-armv7.vpkg` attached — it intentionally does **not** push bump commits back to `main`, avoiding conflicts with `main` branch protection.
- **Branch Protection**: `main` on GitHub requires Pull Requests with 1 approval for non-admins (`enforce_admins: false`), and disables force-pushes and branch deletion. Never force-push `main`.
