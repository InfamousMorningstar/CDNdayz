# CDN DayZ PvP Parser

Lightweight Windows agent that tails DayZ server `.ADM` admin logs, parses
kill / connect / disconnect events, and ships them in batches to the CDN
website's `/api/pvp/ingest` endpoint. The website aggregates these into
the PvP scoreboard.

For optional server population reporting, see [Server intelligence](POPULATION.md).

From **v0.4.1**, the canonical ingest URL also enables a separate private
[season replay](../docs/season-replay.md). Keep the machine's own PvP key,
the existing state and both queues when upgrading. The season endpoint
won't accept the old shared key. Check `adm_clock` even without population
reporting. A site that hasn't upgraded yet will return 404 for seasons.
The parser keeps those summaries on disk and sends the scoreboard as usual.

```
[DayZ server box, Windows]                [cdndayz.com]
  *.ADM files                              POST /api/pvp/ingest
     |                                          ^
     v                                          |
  cdn-pvp-parser.exe  ---- HTTPS + key ---------'
     |
     v
  agent.log + disk queue (offline buffer)
```

---

## What the admin needs to do (5-minute install)

You will receive three files:

```
cdn-pvp-parser.exe
config.example.yaml
install-service.bat        (optional — to run as a Windows service)
nssm.exe                   (optional — bundled with install-service.bat)
```

### Step 1 — Put the files somewhere stable

Anywhere is fine, but a fixed path is best so the service points to the
same location forever. Recommended:

```
C:\CDN-PvP-Parser\
```

### Step 2 — Create `config.yaml`

Copy `config.example.yaml` to `config.yaml` in the same folder, then edit:

1. **`website.ingest_key`** — paste the secret you were given. Treat like
   a password.
2. **`servers`** — one entry per DayZ server hosted on this machine.
   - `id` must match exactly an id used on the CDN website
     (e.g. `namalsk`, `deerisle`). Ask if unsure.
   - `log_dir` is the folder containing `*.ADM` files (usually the DayZ
     server's `profiles` folder).

Example:

```yaml
servers:
  - id: namalsk
    name: "Namalsk"
    log_dir: 'C:\DayZServers\Namalsk\profiles'
```

### Step 3 — Verify the config and connection

Open PowerShell or CMD in the install folder and run:

```cmd
cdn-pvp-parser.exe test-config
```

You should see each server marked `[OK]` and a count of `.ADM` files found.

Then check the website is reachable and the key is correct:

```cmd
cdn-pvp-parser.exe ping
```

It checks every configured server on each feed and should report success for
all of them. 401 means the key is wrong, 403 means the key belongs to the
other machine, and 400 means the server `id` is wrong.

### Step 4 — Run it

Two options.

**Option A — Foreground (for testing):**

```cmd
cdn-pvp-parser.exe run
```

Leave the window open. You'll see one log line per batch shipped.
Press `Ctrl+C` to stop cleanly.

**Option B — Windows Service (production, auto-starts on boot):**

1. Make sure `nssm.exe` (win64 build from <https://nssm.cc/download>) is
   in the same folder as `install-service.bat`.
2. Right-click `install-service.bat` → **Run as administrator**.

The script tests the config and keys first and changes nothing if they fail.
The service is named `CDN-PvP-Parser`, starts on boot, and auto-restarts on
crash. It runs as its own restricted account (`NT SERVICE\CDN-PvP-Parser`):
read-only on this folder and the log folders, write access only to
`C:\ProgramData\CDN-PvP-Parser`. `config.yaml` then opens only for
administrators. To stop or remove later, run `uninstall-service.bat`
as administrator.

---

## What gets shipped to the website

For every kill in the `.ADM` logs:

| field         | example                              |
|---------------|--------------------------------------|
| `serverId`    | `namalsk`                            |
| `ts`          | unix epoch ms                        |
| `kind`        | `kill`                               |
| `killerName`  | `Bob`                                |
| `victimName`  | `Alice`                              |
| `weapon`      | `M4-A1`                              |
| `distance`    | `12.345` (meters)                    |
| `headshot`    | `true` / `false`                     |

Plus `connect` / `disconnect` events for playtime + online status.

Individual hit lines stay local. The scoreboard uses recent hits for
headshots. The separate `/api/season/ingest` feed sends per-player totals,
body-zone damage, ammo counts and selected records including deaths from
non-player causes. It has its own retry queue, with no player names.

---

## What the parser does NOT collect

- No chat messages
- No positional data (coordinates are dropped before shipping)
- No raw player IDs beyond what's needed to dedupe a player across renames
- No walking-distance estimate from five-minute samples

---

## Files created at runtime

By default these live under `C:\ProgramData\CDN-PvP-Parser\` (change in
config if you prefer):

| file              | purpose                                          |
|-------------------|--------------------------------------------------|
| `state.json`      | Byte offsets per `.ADM` file — survives restart  |
| `state.season.json` | Open season windows, short-lived evidence and unsent summaries |
| `queue.jsonl`     | Batches buffered while website was unreachable   |
| `queue.season.jsonl` | Undelivered season summaries until acknowledged or expired |
| `agent.log`       | Rotating log (5 MB × 5 generations)              |

If you ever want a clean re-ingest from scratch, stop the service, delete
`state.json`, then start it again. The website will dedupe any events it has
already seen, so re-shipping is safe. Keep the queue files: they hold events
that were never delivered.

---

## Upgrading from v0.2.0 or earlier

1. Stop the service **before** replacing `cdn-pvp-parser.exe`, ideally during a
   planned DayZ restart. Keep `state.json` and the queue files.
2. Put this machine's own key in `config.yaml` and check `adm_clock`. Older
   versions sent PvP times as if the log clock were UTC. Now they are converted,
   so a play session spanning the upgrade can show the wrong length once.
   Event IDs are unchanged, so nothing is counted twice.
3. Run `install-service.bat` as administrator again.

---

## Troubleshooting

| symptom                                              | what it means / fix                                      |
|------------------------------------------------------|----------------------------------------------------------|
| HTTP 401 in log or `ping`                            | The key doesn't match this machine's key on the website  |
| HTTP 403 in log or `ping`                            | That server belongs to the other machine's key. Its events wait in the queue; other servers carry on |
| `[namalsk] log_dir does not exist`                   | Wrong path in config, or DayZ hasn't created the profile dir yet |
| `Unknown serverId` HTTP 400                          | `id` in config doesn't match `src/lib/servers.ts`        |
| Service won't start                                  | Check `C:\ProgramData\CDN-PvP-Parser\service-stderr.log` |
| Times on the scoreboard are hours off                | `adm_clock` in config.yaml doesn't match the log clock   |
| Events show up but `headshot` is always false        | DayZ is logging hits in a non-standard format — open an issue with a sample line |
| Scoreboard is empty                                  | No events have been ingested yet for that period         |

---

## Building from source (developer only)

You only need this if you're modifying `parser.py`. The admin just gets the
prebuilt `.exe`.

```cmd
cd parser
build.bat
```

Output: `parser\dist\cdn-pvp-parser.exe`.

Requires Python 3.10+ on `PATH`. The script creates a local `.venv`,
installs deps, and runs PyInstaller.

---

## Website side (for the maintainer)

The agent POSTs to `/api/pvp/ingest` with header `X-Ingest-Key`. Set these
on Vercel:

| env var              | purpose                                          |
|----------------------|--------------------------------------------------|
| `PVP_INGEST_KEY_DAYZ_BOX`, `PVP_INGEST_KEY_FIVEM_BOX` | One key per machine, all different. Generate with `openssl rand -hex 32` |
| `PVP_INGEST_KEY`     | Old shared key, valid for every server. Delete it once both machines have their own and their queues are empty |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` | Already set for population store; reused |

The scoreboard page (`/pvp-scoreboard`) calls `/api/pvp/stats?period=...`
and shows an empty state when there are no events.

---

## Version

Run `cdn-pvp-parser.exe --version` to print the agent version.
