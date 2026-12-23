"""Turn an ADM line into observations. Only labels from the shared lists can leave here."""
import hashlib
import json
from pathlib import Path
import re

LABELS = json.loads(Path(__file__).with_name("season-labels.json").read_text(encoding="utf-8"))
ACTOR = re.compile(
    r'(?:Player "[^"]+"(?: \(DEAD\))? \(id=(?P<id>[A-Za-z0-9_-]{43}=)(?: pos=<[^>]*>)?\)'
    r'|AI "(?P<bot>[^"]+)"(?: \(DEAD\))? \(group=(?P<group>\d+)(?::"[^"]*")? '
    r'faction="(?P<faction>[^"]+)" pos=<[^>]*>\))'
    r'(?: *\[HP: (?P<hp>-?\d+(?:\.\d+)?)\])?(?: |$)')
HIT = re.compile(
    r'(?:into (?P<zone>[\w-]+)(?:\(\d+\))? *)?'
    r'(?:for (?P<damage>\d+(?:\.\d+)?) damage(?: \((?P<ammo>[^()]*)\))? *)?'
    r'(?:with (?P<weapon>.+?))?(?: *from (?P<distance>\d+(?:\.\d+)?) meters)?')
STATS = re.compile(r'(?:died|(?P<drowned>drowned))\.(?: Stats> Water: (-?[\d.]+) Energy: (-?[\d.]+) Bleed sources: (\d+))?')
HIT_MS = 30_000
KO_MS = 600_000
INFECTED = re.compile(r"(?!.*Sasquatch)(?:Zmb[MF]_|Infected|.*Zombie(?:_|$))")


def label(kind, value):
    return value if value in LABELS[kind] else "other"


def token(value):
    return hashlib.sha256(value.encode()).hexdigest()[:32]


def actor_key(actor):
    return token(actor["id"] or f'ai:{actor["group"]}:{actor["faction"]}:{actor["bot"]}')


def prune(state: dict, now_ms: int) -> None:
    for key, entry in list(state.items()):
        hits = [h for h in entry.get("hits", []) if h["at"] >= now_ms - HIT_MS]
        if hits:
            entry["hits"] = hits
        else:
            entry.pop("hits", None)
        for field, age in (("dead", 60_000), ("ko", KO_MS), ("drowning", HIT_MS)):
            if entry.get(field, 0) < now_ms - age:
                entry.pop(field, None)
        if "dead" not in entry:
            entry.pop("credited", None)
        if not entry:
            del state[key]


def environment(name):
    if INFECTED.match(name):
        return {"cause": "infected"}
    if name in ("FallDamageHealth", "FallDamage"):
        return {"cause": "fall"}
    if name in ("ExpansionBarbedWire", "BarbedWire"):
        return {"cause": "barbedWire"}
    if name.startswith("ZmbM_Sasquatch"):
        name = "Sasquatch"
    if name in LABELS["animals"] or name.startswith("Animal_"):
        return {"cause": "animal", "animal": label("animals", name)}
    return {"cause": "unknown"}


def stats_cause(match):
    if match["drowned"]:
        return "drowning"
    if match[2]:
        try:
            water, energy, bleed = map(float, match.group(2, 3, 4))
        except ValueError:
            return "unknown"
        clues = [name for name, yes in (("dehydration", water <= 0), ("starvation", energy <= 0),
                                       ("bleeding", bleed > 0)) if yes]
        if len(clues) == 1:
            return clues[0]
    return "unknown"


def with_assist(facts, hits, killer):
    for hit in reversed(hits):
        other = hit["facts"]
        if hit["by"] != killer and other["cause"] != "unknown":
            facts["assist"] = other["cause"]
            if "animal" in other:
                facts["assistAnimal"] = other["animal"]
            break
    return facts


def due_deaths(state: dict, pending: dict, now: int, line: str = ""):
    """A kill and its plain stats can arrive in either order. Never buffer raw lines."""
    boundary = ACTOR.match(line[11:]) if line.endswith(("is connected", "disconnected")) else None
    for player, (at, facts) in list(pending.items()):
        if now - at > 2000 or (boundary and boundary["id"] == player):
            del pending[player]
            state[token(player)] = {"dead": at}
            yield at, (player, "death", facts)


def observe(state: dict, line: str, ts: int, pending=None) -> list[tuple[str, str, dict]]:
    if len(line) > 4096 or not re.match(r"^\d\d:\d\d:\d\d \| ", line):
        return []
    text = line[11:].rstrip()
    subject = ACTOR.match(text)
    if not subject:
        return []
    player = subject["id"]
    key = actor_key(subject)
    body = text[subject.end():]
    if player and body in ("is connected", "has been disconnected", "is disconnected", "disconnected"):
        state.pop(key, None)
        return [(player, "connect" if body == "is connected" else "disconnect", {})]

    entry = state.get(key, {})
    hits = [h for h in entry.get("hits", []) if 0 <= ts - h["at"] <= HIT_MS]
    dead = "dead" in entry and 0 <= ts - entry["dead"] <= 60_000
    down = "ko" in entry and 0 <= ts - entry["ko"] <= KO_MS

    def death(facts):
        if dead:
            return []
        if pending is not None:
            if facts["evidence"] != "explicit":
                pending.setdefault(player, [ts, facts])
                return []
            pending.pop(player, None)
        state[key] = {"dead": ts}
        return [(player, "death", facts)]

    if player:
        if body == "is unconscious":
            if down or dead:
                return []
            state[key] = dict(entry, ko=ts)
            return [(player, "ko", {})]
        if body == "regained consciousness":
            entry.pop("ko", None)
            return [(player, "recover", {})] if down else []
        if body == "is choosing to respawn":
            return death(dict(cause="respawn", evidence="explicit")) if down else []
        if body == "committed suicide":
            return death(dict(cause="suicide", evidence="explicit"))
        stats = STATS.fullmatch(body)
        if stats:
            # A fatal hit wins even if another damage line landed in the same second.
            hit = next((h for h in reversed(hits) if h["fatal"]), hits[-1] if hits else None)
            if hit and hit["facts"]["cause"] != "unknown" and not stats["drowned"]:
                facts = dict(hit["facts"], evidence="fatalHit" if hit["fatal"] else "recentHit")
                return death(with_assist(facts, hits, hit["by"]))
            cause = "drowning" if 0 <= ts - entry.get("drowning", 0) <= HIT_MS else stats_cause(stats)
            return death(dict(cause=cause, evidence="unknown" if cause == "unknown" else "stats"))
        if body == "has drowned while unconscious":
            # They're still alive here and it repeats every tick. It only tells us why, if they do die.
            state[key] = dict(entry, drowning=ts)
            return []
        item = re.fullmatch(r"(placed|built) ([^<]+?)(?:<.*| on .+| with .+)?", body)
        if item:
            return [(player, item[1], {"item": label("items", item[2].strip())})]

    killed = body.startswith("killed by ")
    if not killed and not body.startswith("hit by "):
        return []
    tail = body[10 if killed else 7:]
    attacker = ACTOR.match(tail)
    if attacker:
        by = actor_key(attacker)
        shooter = attacker["id"]
        facts = {"cause": "player"} if shooter else dict(cause="ai", faction=label("factions", attacker["faction"]))
        tail = tail[attacker.end():]
    else:
        if not player or tail.startswith(('AI "', 'Player "')) or "(id=" in tail or "pos=<" in tail:
            return []
        if killed:
            # Killed outright by a zombie, animal or grenade. This is the only line we get.
            facts = environment(tail)
            facts["evidence"] = "unknown" if facts["cause"] == "unknown" else "explicit"
            return death(with_assist(facts, hits, token(tail)))
        parts = re.split(r" (?=into |for )", tail, maxsplit=1)
        if len(parts) != 2:
            return []
        facts = environment(parts[0])
        by, shooter, tail = token(parts[0]), None, parts[1]
    # A player ID in the weapon part means someone put log text in their name.
    detail = None if "(id=" in tail or "pos=<" in tail else HIT.fullmatch(tail)
    if not detail or not (player or shooter):
        return []
    if detail["weapon"]:
        facts["weapon"] = label("weapons", detail["weapon"].strip("()"))
    if detail["distance"] and float(detail["distance"]) <= 10000:
        distance = float(detail["distance"])
        # Don't round a near miss up over the 300 m style cutoff.
        facts["distance"] = min(299.9, round(distance, 1)) if distance < 300 else round(distance, 1)
    if killed:
        # The death can already be counted from its stats line. The killer still gets the kill, once.
        if dead and entry.get("credited"):
            return []
        match = next((h["facts"] for h in reversed(hits) if h["by"] == by), {})
        facts = {**match, **facts, "evidence": "explicit"}
        if player and player == shooter:
            return death(dict(facts, cause="suicide"))
        result = death(with_assist(facts, hits, by)) if player else []
        if player:
            state[key] = dict(dead=entry["dead"] if dead else ts, credited=True)
        else:
            state.pop(key, None)
        if shooter:
            kill = dict(target="player" if player else "ai", weapon=facts.get("weapon", "other"),
                        headshot=match.get("zone") in ("Head", "Brain"))
            if "distance" in facts:
                kill["distance"] = facts["distance"]
            if not player:
                kill["faction"] = label("factions", subject["faction"])
            result.append((shooter, "kill", kill))
        return result

    if not detail["zone"] and not detail["damage"]:
        return []
    damage = float(detail["damage"] or 0)
    if damage > 100000 or (detail["damage"] is not None and damage == 0):
        return []
    facts["zone"] = label("zones", detail["zone"])
    if detail["ammo"]:
        facts["ammo"] = label("ammo", detail["ammo"])
    hit = dict(at=ts, by=by, facts=facts, fatal=subject["hp"] is not None and float(subject["hp"]) <= 0)
    state[key] = dict(entry, hits=hits[-15:] + [hit])
    if not damage:
        return []
    value = dict(zone=facts["zone"], damage=damage, ammo=facts.get("ammo", "other"))
    result = [(player, "taken", value)] if player else []
    if shooter and player != shooter:
        result.append((shooter, "dealt", value))
    return result
