"""Reads a test log and prints what it found. Doesn't send anything."""
import sys
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
sys.path.insert(0, '.')
from parser import AdmParser, ServerCfg, FileState

p = AdmParser(ServerCfg('chernarus-hardcore', 'Test', '.'), FileState(path='x'))
events = []
with open('test-logs/DayZServer_x64_test.ADM', 'r', encoding='utf-8') as f:
    for ln in f:
        ev = p.parse_line(ln)
        if ev:
            events.append(ev)

print(f"Parsed {len(events)} events from real DayZ log")
print()
print(f"{'KIND':11s} {'WHO':15s} {'->':3s} {'TARGET':15s} {'WEAPON':22s} {'DIST':>10s}  HS")
print("-" * 90)
for ev in events:
    who = ev.get('killerName', ev.get('playerName', '-'))
    tgt = ev.get('victimName', '-')
    wpn = ev.get('weapon', '-') or '-'
    dist = ev.get('distance')
    dist_s = f"{dist:.1f}m" if isinstance(dist, (int, float)) else '-'
    hs = ev.get('headshot', '')
    print(f"{ev['kind']:11s} {who:15s} {'->':3s} {tgt:15s} {wpn:22s} {dist_s:>10s}  {hs}")

print()
kills = [e for e in events if e['kind'] == 'kill']
connects = [e for e in events if e['kind'] == 'connect']
disconnects = [e for e in events if e['kind'] == 'disconnect']
print(f"Summary: {len(kills)} kills, {len(connects)} connects, {len(disconnects)} disconnects")
if kills:
    longest = max(kills, key=lambda e: e.get('distance') or 0)
    print(f"Longest shot: {longest.get('distance', 0):.1f}m  by {longest['killerName']}  with {longest['weapon']}")
    headshots = sum(1 for k in kills if k.get('headshot'))
    print(f"Headshots: {headshots}/{len(kills)}")


class ClockTest(unittest.TestCase):
    def test_local_midnight_preserves_ids_and_headshot_window(self):
        lines = [
            'AdminLog started on 2026-01-01 at 23:59:00',
            '23:59:30 | Player "A" (id=a) is connected',
            '23:59:50 | Player "B" (id=b pos=<1>)[HP: 0] hit by Player "A" (id=a pos=<2>) into Head(0)',
            '00:00:20 | Player "B" (id=b pos=<1>) killed by Player "A" (id=a pos=<2>) with M4',
            '00:00:21 | Player "A" (id=a pos=<1>) killed by AI "C" (group=1 faction="F" pos=<2>) with AK',
            '00:00:22 | AI "C" (group=1 faction="F" pos=<2>) killed by Player "A" (id=a pos=<1>) with M4',
            '00:00:23 | Player "A" (id=a) has been disconnected',
        ]
        # What v0.2.0 made for these exact lines.
        ids = [
            '0b3bffcb4600947bfb0c9b3cc270a6a8dda5d69f',
            '30e92176a3a7b461725d1e1a997b5053341a710e',
            '66e412773f2cb48e695e9f823d1f4c5f9b04a1d5',
            '5a04acb1aefe4091bf14d8a1e59760d575efb4cd',
            '50ca7ff7f7b498ece3e051b497ee75be1663fd31',
        ]
        for minutes in (330, -480):
            class LocalTime(datetime):
                def timestamp(self):
                    zone = self.tzinfo or timezone(timedelta(minutes=minutes))
                    return datetime.timestamp(self.replace(tzinfo=zone))

            with self.subTest(minutes=minutes), patch('parser.datetime', LocalTime):
                parser = AdmParser(ServerCfg('namalsk', 'Test', '.'), FileState(path='x'))
                rows = [row for line in lines if (row := parser.parse_line(line))]
                self.assertEqual([e['id'] for e in rows], ids)
                self.assertEqual([e['ts'] for e in rows], [
                    1767312000000 + s * 1000 - minutes * 60000 for s in (-30, 20, 21, 22, 23)
                ])
                self.assertTrue(rows[1]['headshot'])
                self.assertFalse(parser.parse_line(lines[3].replace('00:00:20', '00:00:24'))['headshot'])


class NamedGroupTest(unittest.TestCase):
    def test_ai_in_a_named_group(self):
        p = AdmParser(ServerCfg('nasdara-pve', 'Test', '.'), FileState(path='x'))
        ai = 'AI "C"%s (group=38:"Kamar Zir" faction="Civilian" pos=<2>)'
        player = 'Player "A" (id=a pos=<1>)'
        rows = [p.parse_line(line) for line in (
            'AdminLog started on 2026-01-01 at 10:00:00',
            f'10:00:01 | {ai % ""}[HP: 0] hit by {player} into Head(0)',
            f'10:00:01 | {ai % " (DEAD)"} killed by {player} with AWP | Lilium from 256.175 meters',
            f'10:00:05 | {player}[HP: 0] hit by {ai % ""} into Head(0)',
            f'10:00:05 | {player} killed by {ai % ""} with AK from 20 meters',
        )]
        kill, death = rows[2], rows[4]
        self.assertEqual((kill['victimFaction'], kill['distance'], kill['headshot']), ('Civilian', 256.175, True))
        self.assertEqual((death['killerFaction'], death['victimId'], death['headshot']), ('Civilian', 'a', True))
        self.assertNotIn('Kamar Zir', str(rows))


if __name__ == '__main__':
    unittest.main()
