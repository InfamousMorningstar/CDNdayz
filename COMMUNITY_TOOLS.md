# CDN community tools

## Before deployment

- Set a different private `CDN_SESSION_SECRET` for each environment. Generate 48 random bytes with a secret manager. All instances in one environment must share it. Rotating it signs administrators out. Admin login also requires `ADMIN_PASSWORD`.
- Check `KV_REST_API_URL`, `KV_REST_API_TOKEN` and the parser keys (`PVP_INGEST_KEY_DAYZ_BOX`, `PVP_INGEST_KEY_FIVEM_BOX`). The existing PvP scoreboard uses Redis for its log history. News and wipe storage also check `KV_URL`. Never send test log events to a production store.
- Enter a confirmed wipe window and its UTC expiry through the admin editor. Earlier free-text windows without expiry stay hidden. Upcoming events require a scheduled start.

## What players see

- The directory uses the [DZSA query-port link format](https://playyourway.com.au/help/dayz-join-with-dzsa-launcher). DayZ Direct Connect copies the game's port. An unverified poll is excluded from population history. The finder prioritizes play style before matching climate and building preferences. Unknown building systems stay unassigned.
- The nine interactive maps load [XAM](https://dayz.xam.nu/current/) on demand in a third-party frame. No map tiles are copied. CDN-specific locations are not overlaid. The external link still works if a browser blocks the frame. Confirm the provider's terms for public use before launch.
- The symptom checker ranks overlapping clues in the [Terje Medicine](https://github.com/TerjeBruoygard/TerjeMods/tree/master/TerjeMedicine) guide. Server settings can change effects. This is a gameplay aid.
- The 8 by 8 grid supports four levels, except ground-only Vanilla fencing. The browser keeps one saved blueprint. Share links carry an encoded layout in the URL fragment. Replacing or clearing pieces can be undone for up to 50 edits. The 3D model is a sketch. It does not validate structural support, clipping or server placement rules.
- Wood estimates in `src/lib/blueprint.ts` use the [Vanilla fence](https://dayz.wiki.gg/wiki/Fence), [Expansion guide](https://guided.news/en/guides/dayz-expansion-base-building-guide-2/) and [BBP wood recipes](https://isdeadservers.com/guides/bbp/). Expansion figures come from an older guide. Compare them against current server configuration before treating them as exact. BBP prices include frames and the plank option. Kits, workbenches and tools are excluded.

## Checks

Use Node 22.17 or newer. Run `node --experimental-strip-types --test scripts/community.test.mjs` and `npm run build -- --webpack`. The tests disable remote storage inside their own process.
