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
print(f"seo_extras: {len(A)} articles · sitemap +{add.count('<url>')} · news-sitemap {len(fresh)} · feed {min(30, len(A))} · national +{len(pick)}")
