"""Cuts Chiron GoRound TC Black into four files: the site's own words, then everyday characters by frequency.
Run again after changing any on-screen Chinese:  python3 scripts/subset-font.py <noto-sans-tc 900.css>
(The frequency order comes from the slice order in @fontsource/noto-sans-tc.)"""
import glob, re, sys
from fontTools.ttLib import TTFont
from fontTools import subset
files = 'node_modules/@fontsource/chiron-goround-tc/files/chiron-goround-tc-%s-900-normal.woff2'
src = files % 'chinese-traditional'
MARKS = '，。、！？：；「」（）…～·'  # full-width marks live in the package's numbered slices
have = set(TTFont(src).getBestCmap())
ui = {ord(c) for f in ['index.html', *glob.glob('src/*.js')] for c in open(f, encoding='utf8').read() if ord(c) > 0x2000} & have
blocks = []
for m in re.finditer(r"900-normal-(\d+)\.woff2\).*?unicode-range:\s*([^;}]+)", open(sys.argv[1]).read(), re.S):
    s = set()
    for part in m[2].split(','):
        a, _, b = part.strip()[2:].partition('-'); s |= set(range(int(a, 16), int(b or a, 16) + 1))
    blocks.append((int(m[1]), s))
order, seen = [], set(ui)
for _, s in sorted(blocks, key=lambda b: b[0]):
    for c in sorted(s & have - seen): order.append(c); seen.add(c)
order += sorted(c for c in have - seen if c > 0x2e7f)
cuts = {'ui': sorted(ui), 'a': order[:900], 'b': order[900:3000], 'c': order[3000:]}
css = ''
def ranges(cs):
    out, cs = [], sorted(cs); a = p = cs[0]
    for c in cs[1:] + [None]:
        if c != p + 1 if c else True: out.append(f'U+{a:X}' + (f'-{p:X}' if p > a else '')); a = c
        p = c
    return ','.join(out)
for name, cs in cuts.items():
    f = TTFont(src); o = subset.Options(); o.flavor = 'woff2'; o.layout_features = []; o.hinting = False
    s = subset.Subsetter(o); s.populate(unicodes=cs); s.subset(f); f.flavor = 'woff2'; f.save(f'src/fonts/goround-{name}.woff2')
    css += f"@font-face{{font-family:'Chiron GoRound TC';font-weight:900;font-display:swap;src:url(./fonts/goround-{name}.woff2) format('woff2');unicode-range:{ranges(cs)}}}\n"
left = {ord(c) for c in MARKS}
for path in sorted(glob.glob((files % 'chinese-traditional').replace('normal.woff2', 'normal-*.woff2')), key=lambda p: int(re.search(r'-(\d+)\.woff2', p)[1])):
    if not left: break
    f = TTFont(path); got = left & set(f.getBestCmap())
    if not got: continue
    left -= got; name = f'marks{len(css.splitlines()) - 3}'
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = []; o.hinting = False
    s = subset.Subsetter(o); s.populate(unicodes=got); s.subset(f); f.flavor = 'woff2'; f.save(f'src/fonts/goround-{name}.woff2')
    css += f"@font-face{{font-family:'Chiron GoRound TC';font-weight:900;font-display:swap;src:url(./fonts/goround-{name}.woff2) format('woff2');unicode-range:{ranges(got)}}}\n"
open('src/goround.css', 'w').write(css)
