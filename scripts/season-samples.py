"""Emit fake wire batches for the fixture generator. No server, credentials or external packages."""
from datetime import datetime, timezone
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "parser"))
from season_events import observe
from season_windows import add, flush

ME = "A" * 43 + "="
PLAYER = f'Player "Example" (id={ME} pos=<1,2,3>)'
DEAD = PLAYER.replace(" (id=", " (DEAD) (id=")
RIVAL = 'Player "Test" (id=' + "B" * 43 + '= pos=<7,8,9>)'
BOT = 'AI "Example Bot" (group=38:"Example Group" faction="Bandits" pos=<0>)'
STATS = "died. Stats> Water: 1683 Energy: 3691 Bleed sources: 0"


def session(start, i, tiny=False):
    events, state, windows = [], {}, {}
    duration = 387 if tiny else 4900 + (i * 1297) % 9700
    events.append((0, PLAYER + " is connected"))
    if not tiny:
        for n in range(1 + i % 6):
            target = RIVAL if (n + i) % 4 == 1 else BOT.replace("Bandits", ["Bandits", "Guards", "Civilian"][n % 3])
            zone = "Head" if (i + n) % 3 == 0 else "Torso"
            weapon = ["M24", "M24", "M4-A1", "AKM"][i % 4]
            metres = (i * 59 + n * 23) % 610 + 3.8
            ammo = {"M24": "Bullet_308Win", "M4-A1": "Bullet_556x45", "AKM": "Bullet_762x39"}[weapon]
            detail = f" with {weapon} from {metres} meters"
            at = 600 + n * 380
            events.append((at, f"{target}[HP: 0] hit by {PLAYER} into {zone}(0) for 72.3 damage ({ammo})" + detail))
            events.append((at, f"{target} killed by {PLAYER}" + detail))
            if target == RIVAL:
                events.append((at + 10, RIVAL + " is connected"))
        if i % 2 == 0:
            events.append((2880, f"{PLAYER}[HP: 12] hit by {BOT} into LeftLeg(3) for 36 damage (Bullet_762x39) with AKM"))
            events.extend([(2881, PLAYER + " is unconscious"), (2900, PLAYER + " regained consciousness")])
        if i % 3 == 0:
            events.extend([(3000, PLAYER + " placed Workbench Kit<123>"), (3020, PLAYER + " built Base on Fence with Shovel")])
        if i % 5 == 0:
            events.append((3080, PLAYER + " placed Bear Trap<123>"))
        incident = [
            [PLAYER + " hit by Wolf into RightFoot(2) for 20 damage (MeleeWolf)",
             DEAD + "[HP: 0] hit by Infected into Torso(1) for 1.7 damage (MeleeSoldierInfected)", DEAD + " " + STATS],
            [DEAD + " committed suicide", DEAD + " " + STATS],
            [DEAD + f" killed by {RIVAL} with M70 Tundra from 432.7 meters"],
            [DEAD + "[HP: 0] hit by Huffys Cocaine Bear T1 into Head(1) for 86 damage (MeleeBear)", DEAD + " " + STATS],
            [DEAD + " " + STATS.replace("1683", "0")],
            [DEAD + f" killed by {BOT} with KA-M from 84 meters"],
            [PLAYER + " is unconscious", PLAYER + " is choosing to respawn"],
            [DEAD + "[HP: 0] hit by FallDamageHealth for 70 damage (FallDamageHealth)", DEAD + " " + STATS],
            [], [], [],
        ][i % 11]
        if incident:
            events.extend((3160 + j, line) for j, line in enumerate(incident))
            events.append((3200, PLAYER + " is connected"))
        if i % 11 == 3:
            events.extend([(3221, DEAD + " " + STATS.replace("sources: 0", "sources: 2")),
                           (3250, PLAYER + " is connected")])
        if i % 4 != 3:
            events.extend((t, None) for t in range(300, duration, 300))
    events.append((duration, PLAYER + " has been disconnected"))
    summaries = []
    for delta, line in sorted(events, key=lambda event: event[0]):
        ts = start + delta * 1000
        observations = [(ME, "present", {})] if line is None else observe(state, "00:00:00 | " + line, ts)
        mine = [obs for obs in observations if obs[0] == ME]
        if mine:
            summaries.extend(add(windows, start - 120000, ts, mine))
    summaries.extend(flush(windows, start + 86400000))
    return {"serverId": "namalsk" if i % 4 != 3 else "sakhal", "events": summaries}


def samples(month, days):
    first = int(datetime(2026, month, 1, tzinfo=timezone.utc).timestamp()) * 1000
    return [session(first + (day * 24 + [3, 14, 20, 22, 16][i % 5]) * 3600000, i) for i, day in enumerate(days)]


print(json.dumps({
    "busy": samples(10, [1, 3, 5, 6, 7, 8, 10, 11, 15, 18, 20, 23, 24, 26, 29, 32, 33, 35, 37, 38, 39, 43]),
    "previous": samples(7, [1, 4, 8, 15, 19, 22, 45, 59, 81]),
    "new": [session(1794430800000, 0, True)],
}))
