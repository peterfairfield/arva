"""Seed Machine, mine step: show what the wiki already says about a name.
Usage: python3 seed/mine.py "Name" [max]   (run from repo root)"""
import glob, re, sys
name, mx = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8
hits = []
for f in sorted(glob.glob('**/*.md', recursive=True)):
    if f.startswith(('README', 'seed/')): continue
    for s in re.split(r'(?<=[.!?])\s+|\n', open(f).read()):
        if name.lower() in s.lower(): hits.append((f, s.strip()))
print(f'{name}: {len(hits)} mentions in {len({f for f,_ in hits})} pages')
for f, s in hits[:mx]: print(f'  [{f}] {s[:260]}')
