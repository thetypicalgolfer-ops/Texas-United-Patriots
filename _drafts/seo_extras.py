# TUP search + AI extras (Bart, 2026-12-09: "an entire SEO and AI search audit… I want to be the number 1 news source
# for all Texans… and anything national as well fit us in"). Idempotent; the daily news job runs it after the builders.
#   1. sitemap.xml lists every article in _drafts/articles.json (the daily job never added its stories).
#   2. news-sitemap.xml: Google News sitemap, stories from the last 2 days.
#   3. feed.xml: RSS of the newest 30 stories (news readers, aggregators, AI tools), linked from every page.
#   4. "Keep Reading" block on every article: 3 related stories (same section first, then newest). Internal links.
#   5. WebSite schema on the homepage, so Google shows "Texas United Patriots" as the site name.
#   6. National page: an automatic "More National News" grid of every national story.
import datetime, glob, html, json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
SITE = "https://texasunitedpatriots.org"
E = html.escape
A = json.load(open("_drafts/articles.json"))
A = [a for a in A if os.path.exists(f"articles/{a['slug']}.html")]


def iso(d):
    return datetime.datetime.strptime(d, "%B %d, %Y").date()


def write(path, text):
    old = open(path).read() if os.path.exists(path) else None
    if old != text:
        open(path, "w").write(text)


# 1. sitemap: add any article that is missing (existing entries are left alone)
sm = open("sitemap.xml").read()
add = "".join(f"  <url><loc>{SITE}/articles/{a['slug']}.html</loc><lastmod>{iso(a['date']).isoformat()}</lastmod></url>\n"
              for a in A if f"{SITE}/articles/{a['slug']}.html<" not in sm)
write("sitemap.xml", sm.replace("</urlset>", add + "</urlset>") if add else sm)

# 2. Google News sitemap: only stories from the last two days belong in it
today = datetime.date.today()
fresh = [a for a in A if (today - iso(a["date"])).days <= 2]
news = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n' +
        "".join(f"  <url><loc>{SITE}/articles/{a['slug']}.html</loc><news:news><news:publication><news:name>Texas United Patriots"
                f"</news:name><news:language>en</news:language></news:publication><news:publication_date>{iso(a['date']).isoformat()}T06:00:00-06:00"
                f"</news:publication_date><news:title>{E(a['title'])}</news:title></news:news></url>\n" for a in fresh) + "</urlset>\n")
write("news-sitemap.xml", news)

# 3. RSS feed
def rfc(d):
    return datetime.datetime.combine(iso(d), datetime.time(12)).strftime("%a, %d %b %Y %H:%M:%S +0000")
feed = ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n'
        "<title>Texas United Patriots</title>\n<link>" + SITE + "/</link>\n"
        "<description>Texas news, told by Texans: the Legislature, the Second Amendment, the border, faith, schools and the national fights that reach Texas.</description>\n"
        "<language>en-us</language>\n" f'<atom:link href="{SITE}/feed.xml" rel="self" type="application/rss+xml"/>\n' +
        (f"<lastBuildDate>{rfc(A[0]['date'])}</lastBuildDate>\n" if A else "") +
        "".join(f"<item><title>{E(a['title'])}</title><link>{SITE}/articles/{a['slug']}.html</link>"
                f"<guid isPermaLink=\"true\">{SITE}/articles/{a['slug']}.html</guid><pubDate>{rfc(a['date'])}</pubDate>"
                f"<category>{E(a['label'])}</category><description>{E(a['dek'])}</description></item>\n" for a in A[:30]) +
        "</channel>\n</rss>\n")
write("feed.xml", feed)
RSS = f'<link rel="alternate" type="application/rss+xml" title="Texas United Patriots" href="{SITE}/feed.xml" />'
for f in glob.glob("*.html") + glob.glob("articles/*.html") + glob.glob("news/*.html"):
    s = open(f).read()
    if 'type="application/rss+xml"' not in s and "</head>" in s:
        write(f, s.replace("</head>", "    " + RSS + "\n</head>", 1))

# 3b. The installable app on every page (Bart, 2026-12-10: "make the site installable apps"): web app manifest,
#     icons, and /app.js (app mode, offline page, Get the App link). New daily stories inherit it from their template.
APP_HEAD = "\n".join([
    '<link rel="manifest" href="/manifest.webmanifest" />',
    '    <meta name="theme-color" content="#002868" />',
    '    <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />',
    '    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />',
    '    <meta name="mobile-web-app-capable" content="yes" />',
    '    <meta name="apple-mobile-web-app-capable" content="yes" />',
    '    <meta name="apple-mobile-web-app-title" content="TX Patriots" />',
    '    <script src="/app.js" defer data-tup-app></script>',
])
for f in glob.glob("*.html") + glob.glob("articles/*.html") + glob.glob("news/*.html"):
    if f.endswith("_live_backup.html") or f == "offline.html":
        continue
    s = open(f).read()
    if "data-tup-app" not in s and "</head>" in s:
        write(f, s.replace("</head>", "    " + APP_HEAD + "\n</head>", 1))

# 4. Keep Reading on every article (election/politician pieces only point at each other)
HOME_SKIP = set(re.search(r"SKIP = (\{.*?\})", open("_drafts/home_news.py").read(), re.S).group(1).replace("\n", " ").strip("{} ").replace('"', "").replace(" ", "").split(","))
def related(a):
    pool = [b for b in A if b["slug"] != a["slug"] and (a["slug"] in HOME_SKIP or b["slug"] not in HOME_SKIP)]
    same = [b for b in pool if b["label"] == a["label"]]
    rest = [b for b in pool if b not in same]
    return (same + rest)[:3]

def card(b):
    return (f'<a href="./{b["slug"]}.html" class="group block"><div class="overflow-hidden"><img src="../{b["img"].lstrip("./")}" alt="{E(b["alt"])}" '
            f'loading="lazy" class="w-full aspect-[16/10] object-cover group-hover:scale-[1.02] transition-transform duration-700"></div>'
            f'<span class="block mt-4 font-headline font-bold text-sm uppercase tracking-[0.18em] text-primary">{E(b["label"])}</span>'
            f'<h3 class="mt-1.5 font-body font-bold text-xl leading-snug text-on-surface group-hover:text-primary transition-colors">{E(b["title"])}</h3></a>')

# stories that live outside articles.json (the National page's DOJ pieces) get the national stories as their Keep Reading
known = {a["slug"] for a in A}
extra = [{"slug": os.path.basename(f)[:-5], "label": "National", "title": "", "dek": "", "date": "", "read": "", "img": "", "alt": ""}
         for f in sorted(glob.glob("articles/*.html")) if os.path.basename(f)[:-5] not in known
         and f"{SITE}/{f}<" in open("sitemap.xml").read()]
for a in A + extra:
    f = f"articles/{a['slug']}.html"
    s = open(f).read()
    s = re.sub(r"\n?\s*<!-- RELATED-START -->.*?<!-- RELATED-END -->", "", s, flags=re.S)
    block = ('\n            <!-- RELATED-START -->\n            <section aria-label="Keep reading" class="mt-16 mb-14 border-t-[3px] border-on-surface pt-8">'
             '<h2 class="font-headline font-black text-2xl md:text-3xl uppercase tracking-tight">Keep Reading</h2>'
             '<div class="mt-6 grid gap-8 sm:grid-cols-3">' + "".join(card(b) for b in related(a)) +
             '</div></section>\n            <!-- RELATED-END -->\n')
    for marker in ("            <!-- Full-Width Bottom CTA -->", '            <div class="text-center mt-12 mb-20">', "    </article>"):
        if marker in s:
            s = s.replace(marker, block + marker, 1)
            break
    write(f, s)

# 4b. Speed: the first photo on a page loads first (article heroes, news fronts, homepage)
def first_photo_first(f, pick):
    s = open(f).read()
    m = pick(s)
    if not m or "fetchpriority" in m.group(0):
        return
    tag = m.group(0).replace(' loading="lazy"', "").replace("<img ", '<img fetchpriority="high" ', 1)
    write(f, s[:m.start()] + tag + s[m.end():])
for f in glob.glob("articles/*.html"):
    first_photo_first(f, lambda s: re.search(r'<img\b[^>]*h-\[50vh\][^>]*>', s) or re.search(r'<img\b[^>]*>', s[s.find("<main"):] and s) )
for f in ["news.html", "national.html"] + glob.glob("news/*.html"):
    first_photo_first(f, lambda s: re.search(r'<img\b[^>]*>', s))

# 4c. Dates back on every story (Bart, 2026-12-09: "put the dates back on"; reverses the 2026-11-30 no-dates rule).
#     Always rewritten from the story list (or the page's own datePublished), so a page copied from a template
#     can never keep the template's date.
for f in glob.glob("articles/*.html"):
    s = open(f).read()
    slug = os.path.basename(f)[:-5]
    a = next((x for x in A if x["slug"] == slug), None)
    if a:
        d = iso(a["date"])
    else:
        m = re.search(r'"datePublished":\s*"(\d{4}-\d{2}-\d{2})', s)
        if not m:
            continue
        d = datetime.date.fromisoformat(m.group(1))
    tag = (f'<time data-pubdate datetime="{d.isoformat()}" class="font-headline font-bold text-lg uppercase tracking-wider '
           f'text-on-surface-variant">{d.strftime("%B")} {d.day}, {d.year}</time>\n                            <span data-pubdate-sep class="text-slate-300">|</span>\n                            ')
    s2 = re.sub(r'<time data-pubdate[^>]*>[^<]*</time>\s*<span data-pubdate-sep[^>]*>\|</span>\s*', "", s)
    s2, n = re.subn(r'<div class="flex (?:flex-wrap )?items-center gap-4 mb-10 border-b border-slate-200 pb-8">(\s*)(<span class="font-headline font-bold text-lg uppercase tracking-wider text-on-surface-variant">\d+ min read</span>)',
                    lambda m: '<div class="flex flex-wrap items-center gap-4 mb-10 border-b border-slate-200 pb-8">' + m.group(1) + tag + m.group(2), s2, count=1)
    if not n:
        print("no byline found:", f)
    # on phones the byline wraps after the read time: hide the divider that would start the second line
    s2 = re.sub(r'<span class="text-slate-300">\|</span>(\s*<span class="font-headline font-bold text-lg uppercase tracking-wider text-primary">)',
                r'<span class="hidden sm:inline text-slate-300">|</span>\1', s2, count=1)
    write(f, s2)

# 5. WebSite schema on the homepage (site name in Google results)
idx = open("index.html").read()
if "data-website-ld" not in idx:
    ws = {"@context": "https://schema.org", "@type": "WebSite", "name": "Texas United Patriots", "alternateName": ["TUP", "Texas United Patriots News"],
          "url": SITE + "/", "inLanguage": "en-US", "publisher": {"@type": "Organization", "name": "Texas United Patriots", "url": SITE + "/"}}
    idx = idx.replace("</head>", f'    <script type="application/ld+json" data-website-ld>{json.dumps(ws)}</script>\n</head>', 1)
    write("index.html", idx)

# 6. National page: every national story, newest first (the three hand-placed DOJ stories stay on top)
NAT = re.compile(r"supreme-court|washington|doj-|federal|congress|fort-hood|immigrant-households|white-house|scotus")
nat = open("national.html").read()
shown = set(re.findall(r'href="\./articles/([^"]+)\.html"', re.sub(r"<!-- NATIONAL-AUTO-START -->.*?<!-- NATIONAL-AUTO-END -->", "", nat, flags=re.S)))
pick = [a for a in A if (a["label"] == "National" or NAT.search(a["slug"])) and a["slug"] not in HOME_SKIP and a["slug"] not in shown]  # same election/politician list the homepage skips
nat = re.sub(r"\n?\s*<!-- NATIONAL-AUTO-START -->.*?<!-- NATIONAL-AUTO-END -->", "", nat, flags=re.S)
if pick:
    grid = ('\n            <!-- NATIONAL-AUTO-START -->\n            <section class="mt-14 border-t-[3px] border-on-surface pt-8"><h2 class="font-headline font-black text-2xl md:text-3xl uppercase tracking-tight">More National News</h2>'
            '<div class="mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">' +
            "".join(card(b).replace('href="./', 'href="./articles/').replace('src="../', 'src="./') for b in pick) +
            '</div></section>\n            <!-- NATIONAL-AUTO-END -->\n')
    marker = '            <div class="mt-14 border-t-2 border-on-surface pt-8 grid gap-6'
    assert marker in nat
    nat = nat.replace(marker, grid + marker, 1)
write("national.html", nat)
# 7. Phones get phone-size photos (Bart, 2026-12-09: "do the next speed step"). Each local .webp wider than 600 px
#     gets 480/800/1200-wide copies (<name>-w480.webp …, made with ffmpeg, which the daily job already uses), and
#     every <img> showing it gets srcset + sizes so a phone downloads only the size it needs.
import subprocess
WIDTHS = (480, 800, 1200)
def width_of(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return int(r.stdout.strip().split()[0])
    except Exception:
        return 0
_w = {}
def variants(name):
    """[(file, width), …] smallest first, including the original; [] if the photo is too small to bother."""
    if name in _w:
        return _w[name]
    src = name + ".webp"
    W = width_of(src) if os.path.exists(src) else 0
    out = []
    if W > 600:
        for w in WIDTHS:
            if w < W:
                v = f"{name}-w{w}.webp"
                if not os.path.exists(v):
                    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", f"scale={w}:-2", "-c:v", "libwebp", "-quality", "72", v], check=True)
                out.append((v, w))
        out.append((src, W))
    _w[name] = out
    return out
IMG = re.compile(r'<img\b[^>]*\bsrc="(\./|\.\./)?([A-Za-z0-9_-]+)\.webp"[^>]*>')
for f in glob.glob("*.html") + glob.glob("articles/*.html") + glob.glob("news/*.html"):
    s = open(f).read()
    def add_srcset(m):
        tag, pre, name = m.group(0), m.group(1) or "", m.group(2)
        if "srcset=" in tag or re.search(r"-w\d+$", name):
            return tag
        vs = variants(name)
        if not vs:
            return tag
        sizes = "100vw" if "h-[50vh]" in tag else "(min-width: 1024px) 50vw, 100vw"
        ss = ", ".join(f"{pre}{v} {w}w" for v, w in vs)
        return tag.replace("<img ", f'<img srcset="{ss}" sizes="{sizes}" ', 1)
    write(f, IMG.sub(add_srcset, s))

# 7. Article head tags every story should carry (Bart, 2026-12-09: "Make sure the two new news articles have all the
#    seo and ai on them"). Idempotent; only adds what is missing, so hand-made heads keep their own values.
#    article:published_time / modified_time / section, og:image:alt + size, full timestamps in the NewsArticle
#    schema, and titles short enough that Google and the share cards don't cut them off.
SUFFIX = " — Texas United Patriots"
for a in A:
    f = f"articles/{a['slug']}.html"
    s = open(f).read()
    head, sep, body = s.partition("</head>")
    ts = iso(a["date"]).isoformat() + "T06:00:00-06:00"
    sec = re.search(r'"articleSection": "([^"]+)"', head)
    sec = sec.group(1) if sec else a.get("label", "News").title()
    og = re.search(r'( *)<meta property="og:image" content="([^"]+)" />\n', head)
    if og:
        ind, extra = og.group(1), ""
        if 'og:image:alt' not in head and a.get("alt"):
            extra += f'{ind}<meta property="og:image:alt" content="{E(a["alt"])}" />\n'
        if 'og:image:width' not in head and og.group(2).endswith("_og.jpg"):
            extra += f'{ind}<meta property="og:image:width" content="1200" />\n{ind}<meta property="og:image:height" content="630" />\n'
        if 'article:published_time' not in head:
            extra += (f'{ind}<meta property="article:published_time" content="{ts}" />\n'
                      f'{ind}<meta property="article:modified_time" content="{ts}" />\n')
        if 'article:section' not in head:
            extra += f'{ind}<meta property="article:section" content="{E(sec)}" />\n'
        if extra:
            head = head.replace(og.group(0), og.group(0) + extra, 1)
    # schema dates: a bare day becomes the publish time (Google wants a timezone)
    head = re.sub(r'"(datePublished|dateModified)": "(\d{4}-\d\d-\d\d)"', lambda m: f'"{m.group(1)}": "{m.group(2)}T06:00:00-06:00"', head)
    # titles: the site name is already in og:site_name and the WebSite schema, so drop it where it would push
    # the title past 70 characters (search) and always from the share-card titles
    t = re.search(r"<title>(.*?)</title>", head)
    if t and t.group(1).endswith(SUFFIX) and len(html.unescape(t.group(1))) > 70:
        head = head.replace(t.group(0), f"<title>{t.group(1)[:-len(SUFFIX)]}</title>", 1)
    head = re.sub(r'(<meta (?:property="og|name="twitter):title" content="[^"]*?)' + re.escape(SUFFIX) + '"', r'\1"', head)
    write(f, head + sep + body)

print(f"seo_extras: {len(A)} articles · sitemap +{add.count('<url>')} · news-sitemap {len(fresh)} · feed {min(30, len(A))} · national +{len(pick)}")
