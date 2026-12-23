"""Rebuild README.md's index from the pages. Run from the repo root: python3 .github/build_readme.py"""
import glob, os
NAMES = {'a': ('Adventures', 'Session logs and campaign recaps, in play order. Campaign order: [The Campaigns of Arva](/t/campaigns.md).'),
 'pc': ('Player Characters', 'Character sheets and backstories.'), 'p': ('People', 'NPCs.'),
 'f': ('Factions', 'Orders, churches, guilds, peoples.'), 'l': ('Locations', 'Cities, nations, regions.'),
 'g': ('Gods', 'Religion and cosmology.'), 't': ('Timelines', 'History of the setting.'),
 's': ('Stories and Songs', 'In-world fiction and songs.'), 'e': ('Events', 'Hooks and events.'),
 'i': ('Items', 'Treasure and loot.'),
 'x': ('Exile wiki', 'The Exile campaign\'s wiki in Palim, imported from Obsidian Portal: bestiary, peoples, places, spirits and NPCs. To be sorted into the other folders.'),
 'r': ('Rules', 'House rules, prestige classes, feats, affiliations. Published rules are linked to the SRD or named by book, not copied.'),
 'sb': ('Statblocks', ''), 'c': ('Cards', 'Cards and random-prompt tables.'), 'misc': ('Misc', 'Scraps, table talk, the old wiki.')}
CAMPAIGNS = {  # in play order; see t/campaigns.md
    'war_of_naming': 'The War of Naming (Knights of Mar Angor)', 'gathering_storm': 'The Gathering Storm (Messian)', 'valknut': 'Valknut (the North)',
    'third_watch': 'The Graveyard Shift (Selene): the Third Watch', 'knackers': 'The Knackers (Selene)',
    'exile': 'Exile (Palim)', 'kal_kthon': "Kal K'thon (the Forge City)",
    'alea_iacta_est': 'Alea Iacta Est (Palim): the Court of Glass'}
title = lambda f: open(f).readline().lstrip('# ').strip() or os.path.basename(f)
out = ['## Arva', '', "A D&D 3.5 homebrew campaign setting and the play group's records: characters, factions, places, gods, history and session logs. Split from the original \"Arva\" Google Doc, plus what survives of the old [arva.wetpaint.com wiki](/misc/old_wiki.md).", '', 'Interactive pages: [timeline](/site/timeline.html) and a draft [map you can draw on](/site/map.html).', '', '### Index', '']
for k, (t, d) in NAMES.items():
    if not os.path.isdir(k): continue
    out += [f'#### /{k} *{t}*', ''] + ([d, ''] if d else [])
    if k == 'a':
        for c in [c for c in CAMPAIGNS if os.path.isdir(f'a/{c}')] + sorted(set(os.listdir('a')) - set(CAMPAIGNS)):
            if not os.path.isdir(f'a/{c}'): continue
            out += [f'**{CAMPAIGNS.get(c, c)}**', '']
            out += [f' {n}. [{title(f)}](/{f})' for n, f in enumerate(sorted(glob.glob(f'a/{c}/*.md')), 1)] + ['']
        continue
    out += [x for _, x in sorted((title(f).lower(), f' * [{title(f)}](/{f})') for f in glob.glob(f'{k}/*.md'))] + ['']
out += ['### Contributing', '', 'Fork the repo, edit a page or add a new `.md` file in the right folder, and open a pull request. One topic per file. New session logs go in `a/<campaign>/` with a number prefix so they sort in play order. Then run `python3 .github/build_readme.py` to update this index.', '', "Please don't paste rulebook text or other people's copyrighted material: link to the [SRD](https://www.d20srd.org/) or name the source instead. Keep real-life details about players out.", '']
open('README.md', 'w').write('\n'.join(out))
