"""Synthetic ADM lines. No website, server or real player data."""
import json
import unittest
from collections import Counter
from pathlib import Path

from season_events import observe, prune


A, B = "A" * 43 + "=", "-_" + "B" * 41 + "="
PLAYER = f'Player "Private" (id={A} pos=<1212.3, 345.6, 789>)'
DEAD = PLAYER.replace(" (id=", " (DEAD) (id=")
OTHER = f'Player "Somebody" (id={B} pos=<12>)'
AI = 'AI "Robot" (group=38:"Secret group" faction="Civilian" pos=<34>)'
STATS = "died. Stats> Water: 1683.78 Energy: 3691.63 Bleed sources: 0"


def read(state, time, body):
    h, m, s = map(int, time.split(":"))
    return observe(state, f"{time} | {body}\r\n", ((h * 60 + m) * 60 + s) * 1000)


class SeasonEventsTest(unittest.TestCase):
    def test_weaponless_kills_and_unrecognised_mods(self):
        state = {}
        self.assertEqual(read(state, "01:00:00", f"{AI} killed by {OTHER}"), [
            (B, "kill", dict(target="ai", weapon="other", faction="Civilian", headshot=False))])
        read(state, "01:00:01", f"{PLAYER} hit by Animal_Private into Head(0) for 7 damage (Unknown)")
        result = read(state, "01:00:02", f"{DEAD} {STATS}")[0][2]
        self.assertEqual(result["animal"], "other")
        self.assertNotIn("Private", str(result))

    def test_harmless_hit_and_just_short_of_distant(self):
        state = {}
        read(state, "01:00:00", f"{PLAYER}[HP: 100] hit by Wolf into Head(0) for 0 damage (MeleeWolf)")
        event = read(state, "01:00:01", f"{DEAD} died. Stats> Water: 0 Energy: 20 Bleed sources: 0")
        self.assertEqual(event[0][2]["cause"], "dehydration")
        kill = read(state, "01:00:02", f"{AI} killed by {OTHER} with AK from 299.96 meters")
        self.assertLess(kill[0][2]["distance"], 300)

    def test_fatal_infected_and_wolf_assist_across_scans(self):
        state = {}
        wolf = f"{PLAYER}[HP: 1.7] hit by Wolf into RightFoot(2) for 20 damage (MeleeWolf)"
        infected = (f"{DEAD}[HP: 0] hit by Infected into Torso(1) "
                    "for 1.7 damage (MeleeSoldierInfected)")
        self.assertEqual(read(state, "06:16:58", wolf), [
            (A, "taken", dict(zone="RightFoot", damage=20, ammo="MeleeWolf"))])
        read(state, "06:16:58", infected)
        state = json.loads(json.dumps(state))
        self.assertEqual(read(state, "06:16:59", f"{DEAD} {STATS}"), [
            (A, "death", dict(cause="infected", evidence="fatalHit", zone="Torso",
                              ammo="MeleeSoldierInfected", assist="animal", assistAnimal="Wolf"))])

    def test_suicide_stats_and_new_life(self):
        state = {}
        self.assertEqual(read(state, "06:24:13", f"{DEAD} committed suicide"), [
            (A, "death", dict(cause="suicide", evidence="explicit"))])
        self.assertEqual(read(state, "06:24:25", f"{DEAD} {STATS}"), [])
        self.assertEqual(read(state, "06:24:26", f"{PLAYER} is connected"), [(A, "connect", {})])
        self.assertEqual(read(state, "06:24:27", f"{DEAD} {STATS}"), [
            (A, "death", dict(cause="unknown", evidence="unknown"))])

    def test_respawn_requires_current_unconsciousness(self):
        state = {}
        ko = f"{PLAYER} is unconscious"
        respawn = f"{PLAYER} is choosing to respawn"
        self.assertEqual(read(state, "01:01:01", ko), [(A, "ko", {})])
        self.assertEqual(read(state, "01:01:02", f"{PLAYER} regained consciousness"), [(A, "recover", {})])
        self.assertEqual(read(state, "01:01:03", respawn), [])
        read(state, "01:01:04", ko)
        self.assertEqual(read(state, "01:01:05", respawn), [
            (A, "death", dict(cause="respawn", evidence="explicit"))])
        self.assertEqual(read(state, "01:01:06", f"{DEAD} {STATS}"), [])
        self.assertEqual(read(state, "01:01:07", f"{DEAD} has been disconnected"), [(A, "disconnect", {})])
        self.assertEqual(read(state, "01:01:08", respawn), [])

    def test_environmental_sources_and_fall_without_body_zone(self):
        for source, cause, animal in [
            ("ZmbM_Sasquatch_Normal: ZmbM_SasquatchMaleBase", "animal", "Sasquatch"),
            ("Huffys Cocaine Bear T1", "animal", "Huffys Cocaine Bear T1"),
            ("ExpansionBarbedWire", "barbedWire", None), ("FallDamageHealth", "fall", None),
        ]:
            with self.subTest(source=source):
                state = {}
                read(state, "01:01:01", f"{PLAYER}[HP: 5] hit by {source} for 10 damage (MeleeWolf)")
                facts = read(state, "01:01:05", f"{DEAD} {STATS}")[0][2]
                self.assertEqual((facts["cause"], facts.get("animal"), facts["evidence"]),
                                 (cause, animal, "recentHit"))

    def test_stats_ambiguous_or_missing_clues_and_stale_hits(self):
        for stats, cause in [
            (STATS.replace("1683.78", "0"), "dehydration"),
            (STATS.replace("3691.63", "0.0"), "starvation"),
            (STATS.replace("sources: 0", "sources: 2"), "bleeding"),
            ("died. Stats> Water: 0 Energy: 0 Bleed sources: 0", "unknown"),
            (STATS, "unknown"), ("died.", "unknown"),
        ]:
            with self.subTest(stats=stats):
                state = {}
                read(state, "01:01:01", f"{PLAYER}[HP: 1] hit by Wolf into Head(0) for 20 damage (MeleeWolf)")
                self.assertEqual(read(state, "01:02:01", f"{DEAD} {stats}"), [
                    (A, "death", dict(cause=cause, evidence="unknown" if cause == "unknown" else "stats"))])

    def test_pvp_both_perspectives_and_no_double_death(self):
        state = {}
        hit = f"{DEAD}[HP: 0] hit by {OTHER} into Head(0) for 20 damage (Bullet_308Win) with M24 from 45.678 meters"
        damage = dict(zone="Head", damage=20, ammo="Bullet_308Win")
        self.assertCountEqual(read(state, "01:01:01", hit), [(A, "taken", damage), (B, "dealt", damage)])
        state = json.loads(json.dumps(state))
        kill = f"{DEAD} killed by {OTHER} with M24 from 45.678 meters"
        self.assertCountEqual(read(state, "01:01:02", kill), [
            (A, "death", dict(cause="player", evidence="explicit", weapon="M24",
                              ammo="Bullet_308Win", distance=45.7, zone="Head")),
            (B, "kill", dict(target="player", weapon="M24", headshot=True, distance=45.7))])
        self.assertEqual(read(state, "01:01:03", f"{DEAD} {STATS}"), [])

    def test_ai_targets_disambiguated_in_same_named_group(self):
        state = {}
        read(state, "01:01:01", f"{AI} hit by {OTHER} into Head(0)")
        second = AI.replace("Robot", "Another")
        first_kill = f"{AI} killed by {OTHER} with AWP | Lilium from 256.175 meters"
        self.assertFalse(read(state, "01:01:02", first_kill.replace(AI, second))[0][2]["headshot"])
        self.assertEqual(read(json.loads(json.dumps(state)), "01:01:03", first_kill), [
            (B, "kill", dict(target="ai", weapon="AWP | Lilium", headshot=True, faction="Civilian", distance=256.2))])
        self.assertEqual(read(state, "01:01:04", f"{DEAD} killed by {AI} with AK"), [
            (A, "death", dict(cause="ai", evidence="explicit", weapon="AK", faction="Civilian"))])

    def test_last_matching_hit_and_session_boundary(self):
        for end in ["is connected", "has been disconnected", f"hit by {OTHER} into Torso(3)"]:
            state = {}
            read(state, "01:01:01", f"{PLAYER} hit by {OTHER} into Head(0)")
            read(state, "01:01:02", f"{PLAYER} {end}")
            rows = read(state, "01:01:03", f"{DEAD} killed by {OTHER} with M4")
            self.assertFalse(next(f["headshot"] for _, kind, f in rows if kind == "kill"))

    def test_no_identifiers_or_uncontrolled_text_in_facts_or_state(self):
        state = {}
        steam = "76561198000000001"
        for bad in [PLAYER.replace(A, steam), PLAYER.replace(A, A[:-1]), f'Chat("Private"): {PLAYER}']:
            self.assertEqual(read(state, "01:01:01", f"{bad} is connected"), [])
        self.assertEqual(read(state, "01:01:01", f"{PLAYER} is connecting"), [])
        hit = f'{PLAYER}[HP: 2] hit by {AI.replace("Civilian", steam)} into Secret(2) for 1 damage (Private) with Secret'
        self.assertEqual(read(state, "01:01:02", hit), [
            (A, "taken", dict(zone="other", damage=1, ammo="other"))])
        for token in [A, B, "Private", "1212.3", "Secret", steam, "Robot"]:
            self.assertNotIn(token, json.dumps(state))
        self.assertEqual(read(state, "01:01:03", f"{DEAD} {STATS}"), [
            (A, "death", dict(cause="ai", evidence="recentHit", zone="other",
                              ammo="other", weapon="other", faction="other"))])
        self.assertEqual(read(state, "01:01:04", f"{OTHER} placed Workbench Kit<Secret>"), [
            (B, "placed", dict(item="Workbench Kit"))])
        self.assertEqual(read(state, "01:01:05", f"{OTHER} built Base on Fence with Shovel"), [
            (B, "built", dict(item="Base"))])
        self.assertEqual(read(state, "01:01:06", f"{OTHER} placed Private<1234>"), [
            (B, "placed", dict(item="other"))])

    def test_invalid_amounts_and_expiry(self):
        state = {}
        for damage in ["100001", "-1", "nan", "1e999"]:
            self.assertEqual(read(state, "01:01:01", f"{PLAYER} hit by Wolf into Head(0) for {damage} damage (MeleeWolf)"), [])
        kill = f"{AI} killed by {OTHER} with AK from 10001 meters"
        self.assertNotIn("distance", read(state, "01:01:02", kill)[0][2])
        read(state, "01:01:02", f"{PLAYER} is unconscious")
        prune(state, 7_200_000)
        self.assertEqual(state, {})

    def test_supplied_adm_fixtures(self):
        rows = []
        for name in ["DayZServer_x64_test.ADM", "DayZServer_x64_ai_test.ADM"]:
            state = {}
            for line in (Path(__file__).parent / "test-logs" / name).read_text(encoding="utf-8").splitlines():
                if " | " in line:
                    rows.extend(read(state, *line.split(" | ", 1)))
        counts = Counter(kind for _, kind, _ in rows)
        self.assertEqual((counts["death"], counts["kill"], counts["dealt"], counts["taken"]), (11, 8, 10, 13))
        self.assertEqual(sum(f.get("headshot", False) for _, _, f in rows), 3)
        self.assertFalse(any("other" in f.values() for _, _, f in rows))


if __name__ == "__main__":
    unittest.main()
