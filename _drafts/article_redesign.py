import re, glob, sys

ASIDE = (
'<aside class="tup-rail">\n'
'                    <div class="tup-join">\n'
'                        <span class="eyebrow">Texas United Patriots</span>\n'
'                        <h2>Texas news, told by Texans.</h2>\n'
'                        <p>Two new Texas stories every morning. Texas only &mdash; straight talk, no Washington spin.</p>\n'
'                        <ul>\n'
'                            <li>Two new stories every morning</li>\n'
'                            <li>Faith, family and freedom first</li>\n'
'                            <li>Members-only briefings</li>\n'
'                            <li>Cancel anytime</li>\n'
'                        </ul>\n'
'                        <a class="join-btn" href="/members.html">Join free for 7 days</a>\n'
'                        <p class="join-price">Then $2.99/month</p>\n'
'                        <a class="join-signin" href="/sign-in.html">Already a member? Sign in</a>\n'
'                    </div>\n'
'                </aside>\n'
'                ')

OPEN = '<div class="flex flex-col lg:flex-row gap-8">'

def inject_aside(html):
    i = html.find(OPEN)
    if i < 0: return None
    j = i + len(OPEN); depth = 1
    for m in re.finditer(r'<div\b|</div>', html[j:]):
        depth += 1 if m.group() == '<div' else -1
        if depth == 0:
            pos = j + m.start()
            return html[:pos] + ASIDE + html[pos:]
    return None

changed, skipped = [], []
for f in sorted([f for f in glob.glob('articles/*.html') if not f.endswith('_live_backup.html')]):
    s = open(f, encoding='utf-8').read()
    if 'tup-rail' in s: skipped.append((f,'already done')); continue
    out = inject_aside(s)
    if out is None: skipped.append((f,'no flex match')); continue
    out = out.replace(OPEN, '<div class="tup-reading '+OPEN[len('<div class="'):], 1)
    out = out.replace('<div class="lg:w-2/3">', '<div class="tup-main lg:w-2/3">', 1)
    if 'article.css' not in out:
        out = out.replace('</head>', '    <link rel="stylesheet" href="/article.css">\n</head>', 1)
    # balance check: equal <div and </div> count delta unchanged by our edits (aside adds 2 of each)
    if out.count('<div') - s.count('<div') != 1 or out.count('</div>') - s.count('</div>') != 1:
        skipped.append((f,'balance off')); continue
    open(f,'w',encoding='utf-8').write(out)
    changed.append(f)

print("changed:", len(changed))
for f,r in skipped: print("SKIP", f, "-", r)
