<div align="center">

# CDN DayZ

**The community website for the CDN DayZ servers.**

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com)

**[www.cdndayz.com](https://www.cdndayz.com)**

</div>

Players use the site to find a server, get set up, read the rules and plan their next run. It is built for CDN and is not a template. CDN DayZ is an independent community and is not affiliated with Bohemia Interactive.

## What's on the site

| Page | What it does |
|---|---|
| `/` | Live servers, CDN announcements and official DayZ news |
| `/servers` | Server directory with PvE, PvP and Hardcore labels, filters, favorites, a server finder and joining steps. The Analytics tab shows population history |
| `/maps` | Guides and walkthroughs for nine maps, with an optional interactive map |
| `/new-player` | First steps for new players |
| `/planner` | Base planner with a 3D view, material estimates and share links |
| `/terje-wiki` | Terje Medicine guide with a symptom checker, and a BoomLay's Things reference |
| `/features` | Building systems and the mod list for each server |
| `/rules`, `/rules/building` | Community rules, building rules and FAQ |
| `/wipe-info` | Next wipe window, last wipe and what carries over |
| `/events` | Upcoming and past community events |
| `/pvp-scoreboard` | Kills, longest shots and playtime from server logs |
| `/dayz-error-codes` | Searchable error codes with fixes |
| `/store` | How to make a voluntary donation |
| `/legal/privacy`, `/legal/terms` | Privacy policy and terms |
| `/admin` | Staff editor for announcements and wipe dates |

`/faq`, `/map`, `/status` and `/wipes` redirect to their current pages.

## How it works

```text
Game servers ── live query (GameDig) ─────────────► /api/servers ──────────► Directory

GitHub Actions ── every 5 minutes ────────────────► /api/population/snapshot ─┐
Log parser on each game machine ─┬─ player counts ► /api/population/ingest ───┼─► Redis ─► Analytics
                                 └─ PvP events ───► /api/pvp/ingest ──────────┴─► Redis ─► Scoreboard
```

- **Server roster:** [`src/lib/servers.ts`](src/lib/servers.ts) is the single list of servers. It also decides which machine's key may report for each one.
- **Population:** the scheduled GitHub job queries every server. The log parser can send more accurate counts and takes priority when both exist. Missing readings stay missing and are never filled in.
- **Scoreboard:** the parser sends kills and connections. Game IDs are replaced with short codes before anything is published.
- [Private season replay](docs/season-replay.md) uses a separate queue and expiring counters for each signed-in player's story. The report covers privacy, cost estimates and the page contract.
- **Log parser:** a small Windows program in [`parser/`](parser/README.md). It only makes outgoing HTTPS requests, so the game machines need no open ports.

## Run it locally

You need Node.js 22.17 or newer.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open <http://localhost:3000>. Without Redis settings the site uses local files and memory, which is enough for most work.

> [!WARNING]
> Do not put the production Redis settings in `.env.local`, and do not open the scoreboard on a preview that shares them. The first scoreboard read moves older PvP history to a new storage format, and it should only happen on the live site.

### Settings

| Variable | Needed for |
|---|---|
| `ADMIN_PASSWORD` | Signing in at `/admin` |
| `CDN_SESSION_SECRET` | Signing the admin and Steam sessions. At least 32 random characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis storage. Required in production |
| `CRON_SECRET` | Letting the scheduled job save population snapshots |
| `PVP_INGEST_KEY_DAYZ_BOX`, `PVP_INGEST_KEY_FIVEM_BOX` | PvP events and private season summaries from each game machine |
| `POPULATION_INGEST_KEY_DAYZ_BOX`, `POPULATION_INGEST_KEY_FIVEM_BOX` | Player counts from each game machine. Optional |
| `POPULATION_LOGS_FROM` | Recording when log-based counts took over. Optional |
| `NEXT_PUBLIC_DISCORD_INVITE_URL`, `NEXT_PUBLIC_DISCORD_SUPPORT_CHANNEL_URL` | Discord links. Optional |

Every ingest key must be different. Never commit real values.

### Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

[CI](.github/workflows/ci.yml) runs the same checks on pull requests and on `main`. The parser has its own tests, described in [its README](parser/README.md).

## API

| Endpoint | Method | Access |
|---|---|---|
| `/api/servers` | GET | Public. Live status and player counts |
| `/api/server-mods` | GET | Public. Mods for each server |
| `/api/news` | GET | Public. Official DayZ news |
| `/api/news-ticker` | GET, PUT | Public to read, staff to change |
| `/api/wipe-dates` | GET, PUT | Public to read, staff to change |
| `/api/population/intelligence` | GET | Public. Analytics for one server and range |
| `/api/population/history/[serverId]` | GET | Public. Population readings |
| `/api/pvp/stats` | GET | Public. Scoreboard data |
| `/api/population/snapshot` | GET, POST | `CRON_SECRET` |
| `/api/population/ingest` | POST | Population key for that machine |
| `/api/pvp/ingest` | POST | PvP key for that machine |
| `/api/season/ingest` | POST | Scoped PvP key for that machine |
| `/api/steam/login`, `/api/steam/return` | GET | Steam sign-in and the trip back |
| `/api/steam/profile` | GET | Signed-in player's scoreboard stats |
| `/api/steam/visibility`, `/api/steam/logout` | POST | Signed-in player can hide from the scoreboard, or sign out |
| `/api/steam/season` | GET | Signed-in player's replay and available seasons |
| `/api/steam/erase-season` | POST | Signed-in player can erase one or all retained seasons |
| `/api/admin/auth` | GET, POST, DELETE | Staff sign-in status, sign-in and sign-out |

## Deployment

Vercel hosts the site. Before releasing:

1. Set the variables above for Production in Vercel.
2. Deploy the website before installing or upgrading the log parser, because its installer checks the keys against the live site.
3. Make sure the **Population Snapshot Collector** workflow is enabled in GitHub Actions. GitHub turns scheduled workflows off after a long quiet period.

Automatic deployments are switched off for the `review-cdn-community-tools` branch in [`vercel.json`](vercel.json).

## More documentation

- [Admin panel setup](ADMIN_SETUP.md)
- [Community tools: maps, planner and server finder](COMMUNITY_TOOLS.md)
- [Log parser overview](parser/README.md) and [step-by-step setup](parser/SETUP.md)
- [Population reporting from server logs](parser/POPULATION.md)

## Credits

- [Terje Medicine](https://github.com/TerjeBruoygard/TerjeMods) by Terje Bruoygard and contributors
- BoomLay's Things by BoomLay, under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
- Interactive maps by [XAM](https://dayz.xam.nu/)
- Server queries by [GameDig](https://github.com/gamedig/node-gamedig)

DayZ and Bohemia Interactive names and logos are trademarks of their respective owners.
