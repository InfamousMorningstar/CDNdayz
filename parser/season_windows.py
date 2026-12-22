"""One sparse summary per player, ADM header, reporting quarter-hour and credited UTC day."""
from datetime import datetime, timezone

HOUR = 3600000
DAY = 24 * HOUR
WINDOW = HOUR // 4
RESPAWN = 10 * 60000  # a connect after this long away is a new session
COUNTS = {"present": "samples", "placed": "placements", "built": "builds", "ko": "knockouts",
          "recover": "recoveries", "death": "deaths"}


def bounds(ts):
    """Wipe to wipe: January, April, July, October. Match season-calendar.ts."""
    date = datetime.fromtimestamp(ts / 1000, timezone.utc)
    index = date.year * 12 + date.month - 1
    start = index - index % 3

    def month(n):
        year, offset = divmod(n, 12)
        return int(datetime(year, offset + 1, 1, tzinfo=timezone.utc).timestamp()) * 1000

    return month(start), month(start + 3 + 13)


def increment(row, key, name, amount=1):
    values = row.setdefault(key, {})
    values[name] = round(values.get(name, 0) + amount, 2)


def record(row, field, facts, score):
    if field not in row or score(facts) > score(row[field]):
        row[field] = facts


def flush(state, now):
    rows = state.get("rows", {})
    ready = []
    # A slow writer can finish a line after its window was posted. Remember
    # the progress of recent windows so the tail has a disjoint receipt.
    closed = state.setdefault("closed", {})
    for key in list(rows):
        if rows[key]["bucket"] + WINDOW + 30000 <= now:
            row = rows.pop(key)
            ready.append(row)
            closed[key] = row["through"]
    for key in list(closed):
        if int(key.split(":", 1)[0]) + HOUR < now:
            del closed[key]
    sessions = state.get("sessions", {})
    for player, session in list(sessions.items()):
        if now - session["start"] > DAY:
            del sessions[player]
    return ready


def add(state, source, ts, observations):
    bucket = ts // WINDOW * WINDOW
    ready = []
    if bucket != state.get("bucket"):
        ready = flush(state, ts)
        state["bucket"] = bucket
    rows = state.setdefault("rows", {})
    sessions = state.setdefault("sessions", {})
    season, _ = bounds(ts)

    def summary(player, at):
        key = f"{bucket}:{at // DAY}:{player}"
        if key not in rows:
            after = state.get("closed", {}).get(key, 0)
            rows[key] = dict(playerId=player, source=source, bucket=bucket, ts=at, last=at,
                             after=after, through=after)
        row = rows[key]
        row["through"] += 1
        row["ts"] = min(row["ts"], at)
        row["last"] = max(row["last"], at)
        return row

    for player, kind, facts in observations:
        session = sessions.get(player)
        if session and (not 0 <= ts - session["start"] <= DAY or
                        (kind == "connect" and ("life" in session or ts - session["last"] > RESPAWN))):
            sessions.pop(player)
            session = None
        if kind == "disconnect" and not session:
            continue
        row = summary(player, ts)
        if session:
            # Credit the gap only when the next observation arrives. The reporting
            # bucket stays put, even for the piece on the other side of midnight.
            cursor = session["last"]
            while cursor < ts:
                end = min(ts, (cursor // HOUR + 1) * HOUR)
                credit = summary(player, cursor)
                credit["last"] = max(credit["last"], end - 1000)
                increment(credit, "hours", str(cursor // HOUR % 24), (end - cursor) // 1000)
                cursor = end
            session["last"] = max(ts, session["last"])
            if session["part"] < season:
                session.update(part=season, kills=0, deaths=0)
                increment(row, "counts", "sessions")

        if kind in ("connect", "kill", "death", "ko", "recover", "placed", "built"):
            first = row.setdefault("first", {})
            first[kind] = min(ts, first.get(kind, ts))
        if kind in COUNTS:
            increment(row, "counts", COUNTS[kind])
        if session and kind == "ko":
            session["ko"] = ts
        if session and kind == "recover" and "ko" in session:
            elapsed = max(0, ts - max(session.pop("ko"), season)) // 1000
            record(row, "longestRecovery", dict(at=ts, seconds=elapsed), lambda r: r["seconds"])
        if kind == "connect":
            # DayZ logs another connect on respawn, without a disconnect.
            if not session:
                session = sessions[player] = dict(start=ts, last=ts, part=ts, kills=0, deaths=0)
                increment(row, "counts", "sessions")
            session["life"] = ts
        elif kind == "disconnect":
            sessions.pop(player)
            result = dict(at=ts, seconds=(ts - session["part"]) // 1000,
                          kills=session["kills"], deaths=session["deaths"])
            increment(row, "counts", "finished")
            record(row, "longestSession", result, lambda r: r["seconds"])
            record(row, "best", result, lambda r: (r["kills"], -r["deaths"], r["seconds"]))
        elif kind in ("placed", "built"):
            increment(row, kind, facts["item"])
        elif kind in ("taken", "dealt"):
            amount = round(facts["damage"], 2)
            if amount:
                increment(row, kind, facts["zone"], amount)
            increment(row, "ammo" + kind.title(), facts["ammo"])
        elif kind == "death":
            if session:
                session["deaths"] += 1
                session.pop("ko", None)
                birth = session.pop("life", None)
                if birth is not None:
                    life = dict(at=ts, seconds=max(0, ts - max(birth, season)) // 1000)
                    record(row, "longestLife", life, lambda r: r["seconds"])
                    record(row, "shortestLife", life, lambda r: -r["seconds"])
            cause = facts["cause"]
            increment(row, "causes", cause)
            if "animal" in facts:
                increment(row, "animals", facts["animal"])
            if "assist" in facts:
                increment(row, "assists", facts["assist"])
            record(row.setdefault("examples", {}), cause, dict(at=ts, **facts),
                   lambda r: ("assist" in r, r.get("distance", -1)))
        elif kind == "kill":
            record(row, "firstKill", dict(at=ts, **facts), lambda r: -r["at"])
            if session:
                session["kills"] += 1
            increment(row, "counts", facts["target"] + "Kills")
            if facts["headshot"]:
                increment(row, "counts", "headshots")
            if "faction" in facts:
                increment(row, "factions", facts["faction"])
            weapon = row.setdefault("weapons", {}).setdefault(facts["weapon"], {"kills": 0})
            weapon["kills"] += 1
            if "distance" in facts:
                distance = facts["distance"]
                if distance >= 300:
                    increment(row, "counts", "distantKills")
                weapon["longest"] = max(distance, weapon.get("longest", 0))
                record(row, "shot", dict(at=ts, **facts), lambda r: r["distance"])
    return ready
