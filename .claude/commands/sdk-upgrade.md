# SDK Upgrade Agent — move OG + KREW to a new Expo SDK

Trigger phrases: **"upgrade the SDK"**, "upgrade Expo", "testers can't open the app / Expo Go says incompatible", "/sdk-upgrade".

When triggered, you take both mobile apps from their current Expo SDK to the SDK that **Expo Go currently ships on the app stores**, verify it end-to-end, and put the pilot back up.

## The rule this agent exists to enforce
Expo Go ships **exactly one SDK — the current one** — on Play and the App Store, and testers auto-update. So the project must **track the store's SDK**: never ahead of it, never behind it.

- **Ahead** → Expo Go refuses the bundle ("download a newer version"). This caused the SDK 56 revert in `3c35116`.
- **Behind** → Expo Go refuses the bundle the moment testers update. This locked everyone out of the SDK 54 pilot when Expo Go hit 57.

Both failures look identical to a tester and neither is fixable from the phone. See [[mobile-sdk-57-upgrade]].

## Step 0 — establish the target (never guess)
```bash
npx expo whoami                      # who the CLI is (needed later, see step 7)
node -p "require('./apps/mobile-customer/node_modules/expo/package.json').version"
```
Then confirm the store SDK from the source, not memory:
- `https://docs.expo.dev/versions/latest/` → latest SDK + its React Native / React pins.
- `https://expo.dev/changelog/sdk-<N>` → breaking changes for every major you cross.
- `https://api.github.com/repos/expo/expo-go-releases/releases?per_page=100` → which Expo Go builds actually exist per SDK.

**Cross every intermediate major's changelog**, not just the target's — a 54 → 57 jump inherits 55's and 56's breaking changes.

## Step 1 — work in a worktree, never in the live tree
The pilot's Metro serves out of the main working copy; an `npm install` there swaps `node_modules` under a running server.
```bash
git worktree add ../kf-sdk<N> -b mobile-sdk-<N>-upgrade main
```
Prior upgrade work may already exist on a branch (e.g. `mobile-sdk-56-upgrade`). **Check whether main is just `<that work> + a revert`** — if so, `git revert <revert-sha>` restores it verbatim, conflict-free, and is far cheaper than a rebase:
```bash
git merge-base --is-ancestor <branch-tip> main && echo "revert-the-revert works"
```

## Step 2 — install (the npm cache here is broken)
`~/.npm` holds root-owned files from a past `sudo npm`. Every install needs a private cache, and **installs must be serialized** — parallel npm runs corrupt the cache with `EEXIST`/`EACCES`. See [[npm-cache-root-owned]].
```bash
npm install --cache /tmp/kf-npm-cache                       # root workspace (backend, KREW, angular-ui)
cd apps/mobile-customer && npm install --cache /tmp/kf-npm-cache   # OG — standalone lockfile + .npmrc
```
**Verify each install actually landed** — a failed npm inside a compound command still exits 0 and leaves `node_modules` empty:
```bash
node -p "require('./node_modules/expo/package.json').version"
```

## Step 3 — align the Expo-managed packages
```bash
npm_config_cache=/tmp/kf-npm-cache npx expo install --fix
```
If it dies with **ERESOLVE** (typical: `jest-expo@<old>` vs the new RN's peerOptional `jest-preset`), don't reach for `--legacy-peer-deps`. Take the "expected version" list it printed, write **all** of them into `package.json` in one pass (respecting dependencies vs devDependencies), then `npm install` — npm resolves them together and the conflict disappears.

Finish when both apps report `Dependencies are up to date` under `npx expo install --check`.

## Step 4 — typecheck all four
```bash
(cd backend && npx tsc -p tsconfig.json --noEmit)
(cd apps/web-krew && npx tsc --noEmit)
(cd apps/mobile-customer && npx tsc -p tsconfig.json --noEmit)
(cd apps/mobile-react && npx tsc -p tsconfig.json --noEmit)
```
Capture exit codes one command per call — `PIPESTATUS` does not survive the `( … | head )` subshell form and will silently report success.

## Step 5 — expo-doctor
```bash
npm_config_cache=/tmp/kf-npm-cache npx expo-doctor@latest
```
Two advisories are **known and out of scope** — do not "fix" them:
- native folders coexisting with prebuild config props (affects EAS native builds only);
- OG's `app.json` + `app.config.js` pair — `app.config.js` does `require('./app.json')` and spreads it, which doctor's static check can't see.

## Step 6 — prove it actually bundles (typechecks do NOT catch this)
Merge to `main`, reinstall there, then bring the pilot up (`scripts/apps-up.sh <HOURS>`) and check all three:
1. **Manifest** — WebFetch each metro tunnel, expect `"runtimeVersion":"exposdk:<N>.0.0"`.
2. **Real bundle, per app:**
   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "http://localhost:8091/index.bundle?platform=android&dev=true"                      # OG   ~7 MB
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "http://localhost:8095/apps/mobile-react/index.bundle?platform=android&dev=true"     # KREW ~7 MB
   ```
   **KREW's path is `/apps/mobile-react/index.bundle`**, not `/index.bundle` — Expo sets Metro's server root to the npm-workspace root (documented in its `metro.config.js`). A plain `/index.bundle` 404s with `Unable to resolve ./index` and looks like a broken upgrade when nothing is wrong.
3. **Login through the public URL** — `POST <ngrok>/api/auth/otp/request` should return `{"sent":true,"devCode":"…"}`.

## Step 7 — Expo Go sign-in (SDK 57+)
Expo Go requires being signed in on **both** ends — CLI and app, **same account** — or it refuses to open the project. Enforced on **iOS** first (Android to follow); simulators and development builds are exempt.

- `apps-up.sh` must **not** pass `EXPO_OFFLINE=1`: offline mode serves an anonymous manifest, and Expo Go then reports *"signed in to Expo Go but not to Expo CLI"* even when `npx expo whoami` is correct. Removed in `7bee3c8` — don't reintroduce it.
- Before trusting Expo Go's advice, check the manifest isn't anonymous:
  ```bash
  curl -s -H "expo-platform: android" http://localhost:8091 | node -p "JSON.parse(require('fs').readFileSync(0)).extra.scopeKey"
  ```
- Tell the user testers must **fully close Expo Go and re-scan**, never just reopen.

## Step 8 — commit
One commit per logical step (revert-the-revert, then the version bump). State in the message: the SDK/RN/React versions, why the upgrade is happening now, how many modules `expo install --fix` moved per app, the four typecheck results, and which doctor advisories remain and why they're out of scope. Match the existing history's style; end with the `Co-Authored-By` line.

## Stopgaps when an upgrade must wait
- **Android** can sideload an older Expo Go: `https://github.com/expo/expo-go-releases/releases/download/Expo-Go-<ver>/Expo-Go-<ver>.apk`. Tester must uninstall the Play version first (different signature) and disable auto-update, or Play silently restores the break.
- **iOS** has no downgrade path. The only old-SDK route is `npx eas-cli@latest go --sdk-version <N>` building to your own TestFlight — needs Apple Developer Program enrollment.
- Both are per-tester friction. **Development builds** are the permanent exit from this treadmill: they pin their own runtime, are exempt from the Expo Go sign-in rule, and are required for store launch anyway.
