# Daily news: publish the day's two stories (Bart, 2026-12-04: "every single day… create 2 new articles… run A",
# i.e. publish automatically, no review). A headless Claude session researches and writes
# _drafts/daily/<date>/1-<slug>.json (the lead story) and 2-<slug>.json, plus each <slug>.webp / <slug>_og.jpg.
# This script is the gate: it checks both stories against hard rules, and only if every check passes does it build
# the pages, refresh the news lists and the homepage Breaking band, commit, push, confirm live and ping IndexNow.
#   python3 _drafts/daily_publish.py --date 2026-12-05 --validate-only   # the writer runs this until it passes
#   python3 _drafts/daily_publish.py --date 2026-12-05 --indexnow-key-file <path>   # the scheduled job runs this
# Same article shape as build_nov30_articles.py: slug, label, read, img, alt, title, dek, desc, lead,
# body [[h2, text]], sources [[name, url]], faq [[q, a]].
import argparse, glob, hashlib, html, json, os, re, subprocess, sys, threading, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
SITE = "https://texasunitedpatriots.org"
E = lambda t: html.escape(t, quote=True)
NEWS_LABELS = {"Second Amendment", "Election Integrity", "Faith & Values", "Education", "Higher Education", "Parental Rights",
               "Campus Watch", "Texas History", "Analysis", "Opinion", "Take Action", "National", "Energy & Economy",
               "State Sovereignty", "Border Security", "Back the Blue"}
# Never the only support for a fact (Infowars lost a $1.4B defamation case; these are fine for spotting a topic).
LOW_RELIABILITY = {"infowars.com", "banned.video", "thegatewaypundit.com", "naturalnews.com", "zerohedge.com"}
PHOTO_LICENSES = ("CC0", "Public domain", "CC BY", "CC BY-SA", "U.S. government")
BANNED = [(r"\bvote (for|against)\b", "tells readers how to vote"), (r"\bre-?elect\b", "campaign language"),
          (r"\b(stolen|rigged) election\b|\belection was (stolen|rigged)\b", "unproven stolen-election claim"),
          (r"\bdonate to (his|her|their) campaign\b", "campaign fundraising"), (r"lorem ipsum|\bTODO\b|\[citation", "unfinished text")]
SRC = "texas-democrats-filed-a-wave-of-gun-bills-on-day-one"  # page template, as in build_nov30_articles.py


def words(a):
    return len((a["lead"] + " " + " ".join(t for _, t in a["body"])).split())


def dims(p):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip()
    return tuple(int(x) for x in out.split(",")) if re.fullmatch(r"\d+,\d+", out) else None


def md5(p):
    return hashlib.md5(open(p, "rb").read()).hexdigest()


_PAGES = {}
PAGE_LIMIT = 45  # seconds per source page, start to finish (2026-12-10: a server trickling bytes hung the checker past the writer's limit)


def _fetch(url, out):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36",
                                                   "Accept": "text/html,application/xhtml+xml"})
        out.append(urllib.request.urlopen(req, timeout=20).read(3_000_000))
    except Exception:
        pass


def page_text(url):
    """A source page as plain lowercase text, fetched once per run ('' if the site won't serve it in PAGE_LIMIT s)."""
    if url not in _PAGES:
        out = []
        t = threading.Thread(target=_fetch, args=(url, out), daemon=True)  # daemon: a stuck fetch never holds up the exit
        t.start(); t.join(PAGE_LIMIT)
        raw = out[0].decode("utf-8", "ignore") if out else ""
        raw = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", raw)
        _PAGES[url] = norm(html.unescape(re.sub(r"<[^>]+>", " ", raw)))
    return _PAGES[url]


def norm(t):
    t = t.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"').replace("\u2014", "-").replace("\u2013", "-")
    return re.sub(r"\s+", " ", t).strip().lower()


def unverified_quotes(a):
    """Every direct quote must appear word for word on one of the story's own fact sources.
    A quote with an ellipsis is checked piece by piece."""
    text = norm(" ".join([a["lead"]] + [t for _, t in a["body"]]))
    quotes = [q for q in re.findall(r'"([^"]{12,})"', text)]
    if not quotes:
        return []
    pages = [page_text(u) for n, u in a["sources"] if not n.startswith("Photo:")]
    bad = []
    for q in quotes:
        parts = [p.strip(" .,;:") for p in re.split(r"\.\.\.|\u2026", q) if len(p.strip(" .,;:")) >= 8]
        if not all(any(p in pg for pg in pages if pg) for p in parts):
            bad.append(q[:70])
    if bad and not any(pages):
        return [f"none of its sources could be read to check its quotes ({', '.join(b[:40] for b in bad)}); add a source that can be read"]
    return [f'quote not found word for word in its listed sources: "{b}"' for b in bad]


# Words that start capitalized phrases without being a person's name (places, institutions, the movement itself).
NOT_NAMES = set("""a an the and or of for in on at to by with from this that these those it its his her their our we you
texas texans texan united patriots america american americans states state u.s us federal national senate house
supreme court courts congress legislature republicans republican democrats democratic democrat president governor
lieutenant attorney general secretary department justice judge senator senators representative rep sen gov chief
county city school schools district university college act law bill initiative amendment constitution party
god god's january february march april may june july august september october november december monday tuesday
wednesday thursday friday saturday sunday north south east west new old san santa fort el la los las st saint
washington austin houston dallas antonio paso worth arlington plano lubbock waco""".split())


def unsourced_names(a):
    """Every person named in the story must appear in at least one of its fact sources (catches a claim
    pinned on someone the sources never mention). A 'name' is two or three capitalized words in a row."""
    text = " ".join([a["lead"]] + [t for _, t in a["body"]])
    pages = [page_text(u) for n, u in a["sources"] if not n.startswith("Photo:")]
    if not any(pages):
        return []  # nothing readable; unverified_quotes reports that case
    bad = []
    for m in re.finditer(r"(?<![.!?]\s)(?<!^)\b([A-Z][a-z]+(?:\s[A-Z]\.)?(?:\s[A-Z][a-z'\-]+){1,3})\b", text):
        words_ = [w for w in re.split(r"\s", m.group(1)) if not re.fullmatch(r"[A-Z]\.", w)]
        if any(w.lower().rstrip("'s") in NOT_NAMES for w in words_):
            continue
        last = words_[-1].lower()
        if not any(last in pg for pg in pages if pg) and m.group(1) not in bad:
            bad.append(m.group(1))
    return [f"names someone its sources never mention: {', '.join(bad[:6])}"] if bad else []


def validate(paths):
    errs, existing = [], json.load(open("_drafts/articles.json"))
    taken = {x["slug"] for x in existing}
    site_images = {}  # md5 -> every picture with that content (a story's own file must not hide a copy)
    for p in glob.glob("*.webp"):
        site_images.setdefault(md5(p), []).append(p)
    if len(paths) != 2:
        return [f"need exactly 2 story files, found {len(paths)}"], []
    arts = []
    for p in paths:
        name = os.path.basename(p)
        try:
            a = json.load(open(p))
        except Exception as ex:
            errs.append(f"{name}: not valid JSON ({ex})"); continue
        arts.append(a)
        miss = [k for k in ("slug", "label", "read", "img", "alt", "title", "dek", "desc", "lead", "body", "sources", "faq") if not a.get(k)]
        if miss:
            errs.append(f"{name}: missing {', '.join(miss)}"); continue
        s = a["slug"]
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", s) or len(s) > 90: errs.append(f"{name}: bad slug '{s}'")
        if not name.endswith(f"-{s}.json"): errs.append(f"{name}: file name must be 1-{s}.json or 2-{s}.json")
        if s in taken or os.path.exists(f"articles/{s}.html"): errs.append(f"{name}: slug already published")
        if a["img"] != s: errs.append(f"{name}: img must equal the slug")
        if a["label"] not in NEWS_LABELS: errs.append(f"{name}: label '{a['label']}' not one of {sorted(NEWS_LABELS)}")
        for k, lo, hi in (("title", 25, 120), ("dek", 60, 260), ("desc", 80, 200), ("alt", 10, 160), ("lead", 60, 420)):
            if not lo <= len(a[k].strip()) <= hi: errs.append(f"{name}: {k} is {len(a[k].strip())} chars, needs {lo}-{hi}")
        if not (isinstance(a["read"], int) and 2 <= a["read"] <= 10): errs.append(f"{name}: read must be a whole number of minutes, 2-10")
        body = a["body"]
        if not (isinstance(body, list) and 3 <= len(body) <= 7 and all(isinstance(x, list) and len(x) == 2 and x[0].strip() and x[1].strip() for x in body)):
            errs.append(f"{name}: body must be 3-7 [heading, text] pairs"); continue
        n = words(a)
        if not 350 <= n <= 1200: errs.append(f"{name}: {n} words, needs 350-1200")
        text = " ".join([a["title"], a["dek"], a["lead"]] + [h + " " + t for h, t in body] + [q + " " + x for q, x in a["faq"]])
        for rx, why in BANNED:
            if re.search(rx, text, re.I): errs.append(f"{name}: {why} ('{re.search(rx, text, re.I).group(0)}')")
        src = a["sources"]
        if not all(isinstance(x, list) and len(x) == 2 and x[1].startswith("https://") for x in src):
            errs.append(f"{name}: every source must be [name, https URL]"); continue
        photo = [x for x in src if x[0].startswith("Photo:")]
        facts = [x for x in src if not x[0].startswith("Photo:")]
        solid = [x for x in facts if urllib.parse.urlparse(x[1]).hostname.removeprefix("www.") not in LOW_RELIABILITY]
        if len(solid) < 2: errs.append(f"{name}: needs at least 2 fact sources outside {sorted(LOW_RELIABILITY)}")
        if len(photo) != 1 or not any(l.lower() in photo[0][0].lower() for l in PHOTO_LICENSES):
            errs.append(f"{name}: needs exactly one 'Photo: <author>, <license>, via <site>' source with a license in {PHOTO_LICENSES}")
        elif not re.search(r"(commons\.wikimedia\.org|\.gov|\.mil)(/|$)", photo[0][1]):
            errs.append(f"{name}: photo credit must link to its Wikimedia Commons or government page")
        errs += [f"{name}: {e}" for e in unverified_quotes(a)]
        errs += [f"{name}: {e}" for e in unsourced_names(a)]
        if not (isinstance(a["faq"], list) and 2 <= len(a["faq"]) <= 3 and all(len(x) == 2 and x[0].strip() and x[1].strip() for x in a["faq"])):
            errs.append(f"{name}: faq must be 2-3 [question, answer] pairs")
        for f, want in ((f"{s}.webp", (1600, 900)), (f"{s}_og.jpg", (1200, 630))):
            if not os.path.exists(f): errs.append(f"{name}: image {f} missing"); continue
            if dims(f) != want: errs.append(f"{name}: {f} is {dims(f)}, needs {want}")
            if os.path.getsize(f) > 700_000: errs.append(f"{name}: {f} is over 700 KB")
        if os.path.exists(f"{s}.webp"):
            dup = [x for x in site_images.get(md5(f"{s}.webp"), []) if x != f"{s}.webp"]
            if dup: errs.append(f"{name}: picture is a copy of {dup[0]}")
    if len(arts) == 2 and all(isinstance(x, dict) for x in arts):
        if arts[0].get("slug") == arts[1].get("slug"): errs.append("both stories have the same slug")
        if arts[0].get("img") and os.path.exists(f"{arts[0]['img']}.webp") and os.path.exists(f"{arts[1].get('img')}.webp") \
                and md5(f"{arts[0]['img']}.webp") == md5(f"{arts[1]['img']}.webp"):
            errs.append("both stories use the same picture")
    return errs, arts


BUILDING = re.compile(r"\b(buildings?|courthouse|court house|capitol|city hall|headquarters|pentagon|white house|supreme court of|facade|skyline|office tower|statehouse)\b", re.I)
PEOPLE = re.compile(r"\b(people|crowds?|m[ae]n|wom[ae]n|agents?|officers?|soldiers?|troops|famil(?:y|ies)|voters?|protesters?|marchers?|justices|judges?|workers?|deput(?:y|ies)|students?|parents?|veterans?|texans?|migrants?|refugees?|rally)\b", re.I)


def building_photos(arts):
    """Bart, 2026-12-25: "I hate buildings". The picture shows the story's subject, never the place where it was decided."""
    return [f"{a['slug']}: the picture is a building ('{a['alt'].strip()}'); use one of the story's real subject (people, action, the thing itself)"
            for a in arts if a.get("alt") and BUILDING.search(a["alt"]) and not PEOPLE.search(a["alt"])]


def build_page(a):
    tpl = open(f"articles/{SRC}.html").read()
    old_t = re.search(r"<title>(.*?)(?: — Texas United Patriots)?</title>", tpl).group(1)  # suffix was dropped from titles 2026-12-09 (69f3566); stay tolerant either way
    old_d = re.search(r'<meta name="description" content="([^"]*)"', tpl).group(1)
    old_img = re.search(r'<img [^>]*?alt="[^"]*" class="w-full h-\[50vh\] object-cover" src="\.\./[^"]+"/>', tpl).group(0)  # seo_extras adds srcset/sizes/fetchpriority
    old_label = re.search(r'uppercase px-3 py-1 mb-6">([^<]+)</span>', tpl).group(1)
    tpl = re.sub(r'\s*<script type="application/ld\+json" data-seo>.*?</script>', "", tpl, flags=re.S)
    s = tpl.replace(old_t, E(a["title"].strip())).replace(old_d, E(a["desc"].strip()))
    s = s.replace(f"{SRC}.html", f"{a['slug']}.html").replace(f"{SRC}_og.jpg", f"{a['img']}_og.jpg")
    s = s.replace(old_img, f'<img alt="{E(a["alt"].strip())}" class="w-full h-[50vh] object-cover" src="../{a["img"]}.webp"/>')
    # the share preview must describe this story's photo, not the template's (2026-12-25: 31 pages said "Come and Take It flag")
    s = re.sub(r'(<meta (?:property|name)="(?:og|twitter):image:alt" content=")[^"]*(")', lambda m: m.group(1) + E(a["alt"].strip()) + m.group(2), s)
    s = s.replace(f'uppercase px-3 py-1 mb-6">{old_label}</span>', f'uppercase px-3 py-1 mb-6">{E(a["label"])}</span>', 1)
    s = re.sub(r'(text-on-surface-variant">)\d+ min read(</span>)', rf'\g<1>{int(a["read"])} min read\2', s, count=1)
    body = f'                            <p class="font-body text-xl leading-relaxed text-on-surface mb-6 italic">{E(a["lead"].strip())}</p>\n'
    for h, t in a["body"]:
        body += f'                            <h2 class="font-headline font-black text-2xl uppercase tracking-tight mt-12 mb-4">{E(h)}</h2>\n'
        for para in [x for x in t.split("\n\n") if x.strip()]:
            body += f'                            <p class="font-body text-xl leading-relaxed text-on-surface-variant mb-6">{E(para.strip())}</p>\n'
    body += '                            <p class="font-headline font-bold text-lg uppercase tracking-wider text-on-surface-variant/70 mt-10">Sources: ' + " · ".join(
        f'<a class="text-primary underline" href="{E(u)}" rel="noopener" target="_blank">{E(n)}</a>' for n, u in a["sources"]) + "</p>\n"
    m = re.search(r'(<div class="prose prose-lg max-w-none">\n)(.*?)(</div>\n\n                    </div>\n                </div>)', s, re.S)
    assert m, "article template changed: prose block not found"
    s = s[:m.start(2)] + body + s[m.end(2):]
    assert SRC not in s and old_t not in s, "template text leaked into " + a["slug"]
    open(f"articles/{a['slug']}.html", "w").write(s)


def breaking_band(a1, a2, day):
    when = time.strftime("%B %-d, %Y", time.strptime(day, "%Y-%m-%d"))
    return f'''        <!-- BREAKING-START -->
        <section class="tup-breaking" aria-label="Breaking stories">
            <div class="container mx-auto px-6 md:px-12">
                <div class="bk-head"><span class="bk-pill"><span class="bk-dot" aria-hidden="true"></span>Breaking</span><span class="bk-date">{when}</span></div>
                <div class="bk-grid">
                    <a class="bk-main" href="./articles/{a1["slug"]}.html">
                        <img src="./{a1["img"]}.webp" alt="{E(a1["alt"].strip())}" width="1600" height="900" loading="lazy" />
                        <div>
                            <span class="bk-kick">{E(a1["label"])}</span>
                            <h2>{E(a1["title"].strip())}</h2>
                            <p>{E(a1["dek"].strip())}</p>
                            <span class="bk-go">Read the story &rarr;</span>
                        </div>
                    </a>
                    <a class="bk-side" href="./articles/{a2["slug"]}.html">
                        <img src="./{a2["img"]}.webp" alt="{E(a2["alt"].strip())}" width="1600" height="900" loading="lazy" />
                        <div>
                            <span class="bk-kick">{E(a2["label"])}</span>
                            <h3>{E(a2["title"].strip())}</h3>
                            <span class="bk-go">Read the story &rarr;</span>
                        </div>
                    </a>
                </div>
            </div>
        </section>
        <!-- BREAKING-END -->'''


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(f"{' '.join(cmd)} failed: {(r.stderr or r.stdout)[-400:]}")
    return r.stdout


def get(url):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "TUP-daily/1.0"}), timeout=20).status
    except Exception:
        return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", required=True)
    ap.add_argument("--validate-only", action="store_true")
    ap.add_argument("--no-push", action="store_true")
    ap.add_argument("--indexnow-key-file")
    ap.add_argument("--push-key-file")  # breaking-news alert for the lead story (2026-12-10); see api/push.js
    ap.add_argument("--by", default="the TUP daily news job")  # who published, for the commit message; the cloud backup
                                                                # passes "the TUP cloud backup" so the Deck can tell (2026-12-12)
    o = ap.parse_args()
    paths = sorted(glob.glob(f"_drafts/daily/{o.date}/[12]-*.json"))
    errs, arts = validate(paths)
    if o.validate_only:  # only the writer is stopped by this one; a missed picture never costs the day its stories
        errs += building_photos(arts)
    if errs:
        print("FAILED: " + "; ".join(errs)); sys.exit(1)
    if o.validate_only:
        print("VALID: " + " | ".join(a["title"] for a in arts)); return
    a1, a2 = arts
    when = time.strftime("%B %-d, %Y", time.strptime(o.date, "%Y-%m-%d"))
    for a in arts:
        build_page(a)
    A = json.load(open("_drafts/articles.json"))
    A = [{"slug": a["slug"], "label": a["label"], "title": a["title"].strip(), "dek": a["dek"].strip(), "date": when,
          "read": str(a["read"]), "img": a["img"] + ".webp", "alt": a["alt"].strip()} for a in arts] + A
    open("_drafts/articles.json", "w").write(json.dumps(A, indent=1, ensure_ascii=False))
    sp = open("_drafts/seo_pass.py").read()
    ins = "".join(f' {json.dumps(a["slug"])}: [\n' + ",\n".join(f"  ({json.dumps(q, ensure_ascii=False)}, {json.dumps(x, ensure_ascii=False)})" for q, x in a["faq"]) + "],\n" for a in arts)
    assert "FAQ = {\n" in sp
    open("_drafts/seo_pass.py", "w").write(sp.replace("FAQ = {\n", "FAQ = {\n" + ins, 1))
    for script in ("seo_pass.py", "news_build.py", "home_news.py", "seo_extras.py"):
        run([sys.executable, f"_drafts/{script}"])
    idx = open("index.html").read()
    m = re.search(r"        <!-- BREAKING-START -->.*?<!-- BREAKING-END -->", idx, re.S)
    assert m, "Breaking band markers missing from index.html"
    open("index.html", "w").write(idx[:m.start()] + breaking_band(a1, a2, o.date) + idx[m.end():])
    run([sys.executable, "_drafts/seo_extras.py"])   # again: the Breaking band photos need their phone sizes too (2026-12-09)
    # After the build: the pages must be whole, and nothing outside the expected files may have changed.
    problems = []
    for a in arts:
        s = open(f"articles/{a['slug']}.html").read()
        tags = re.findall(r'<script type="application/ld\+json" data-seo>(.*?)</script>', s, re.S)
        if len(tags) != 1: problems.append(f"{a['slug']}: {len(tags)} data-seo blocks")
        else:
            try: json.loads(tags[0])
            except Exception: problems.append(f"{a['slug']}: JSON-LD does not parse")
        if E(a["title"].strip()) not in s: problems.append(f"{a['slug']}: title missing from page")
    idx = open("index.html").read()
    band = idx[idx.find("<!-- BREAKING-START -->"):idx.find("<!-- BREAKING-END -->")]
    if a1["slug"] not in band or a2["slug"] not in band: problems.append("Breaking band does not show both stories")
    for f in ["index.html", "news.html"] + glob.glob("news/*.html"):
        if re.search(r'src="(\./|\.\./)"', open(f).read()): problems.append(f"{f}: empty picture box")
    allowed = re.compile(r"^(articles/.+\.html|news\.html|news/.+\.html|index\.html|national\.html|sitemap\.xml|news-sitemap\.xml|feed\.xml|robots\.txt|llms\.txt|_drafts/articles\.json|_drafts/seo_pass\.py|_drafts/daily/.+|[a-z0-9-]+(\.webp|_og\.jpg))$")
    # Only news files go out. The site-wide builders sweep every page, so a page edited by hand since their last run
    # (2026-12-12: the back-end rebuild c144cf5 left members-admin.html without the tags seo_extras.py puts on every
    # page) comes back changed. That page is not part of the news: it is put back exactly as it is on main and named
    # on the result line, never a reason to skip the day (three finished days were refused that morning).
    kept_out = []
    entries = run(["git", "status", "--porcelain", "-z", "-uall"]).split("\0")
    for e in entries:
        if len(e) < 4 or e[2] != " " or allowed.match(e[3:]): continue
        f = e[3:]
        if e.startswith("??"): os.remove(f)
        else: run(["git", "checkout", "-q", "HEAD", "--", f])
        kept_out.append(f)
    changed = [l[3:] for l in run(["git", "status", "--porcelain", "-uall"]).splitlines()]
    bad = [f for f in changed if not allowed.match(f)]
    if bad: problems.append("unexpected files changed: " + ", ".join(bad[:8]))  # only if putting one back failed
    kept = f"; left as on main (not news): {', '.join(kept_out[:6])}" if kept_out else ""
    for a in arts:
        if f"articles/{a['slug']}.html" not in changed: problems.append(f"{a['slug']}: page was not written")
    if problems:
        print("FAILED: " + "; ".join(problems)); sys.exit(1)
    if o.no_push:
        print("BUILT (not pushed): " + a1["title"] + " | " + a2["title"] + kept); return
    run(["git", "add", "--"] + changed)
    run(["git", "-c", "user.name=thetypicalgolfer-ops", "-c", "user.email=thetypicalgolfer@gmail.com", "commit", "-q", "-m",
         f"News (daily): {a1['title'].strip()} / {a2['title'].strip()}\n\nPublished automatically by {o.by} (Bart, 2026-12-04)."])
    sha = run(["git", "rev-parse", "--short", "HEAD"]).strip()
    run(["git", "push", "-q", "origin", "HEAD:main"])
    live = False
    for _ in range(24):  # up to 6 minutes for Vercel
        time.sleep(15)
        try:
            home = urllib.request.urlopen(urllib.request.Request(f"{SITE}/?cb={time.time()}", headers={"User-Agent": "TUP-daily/1.0"}), timeout=20).read().decode()
        except Exception:
            continue
        if a1["slug"] in home and all(get(f"{SITE}/articles/{a['slug']}.html") == 200 for a in arts):
            live = True; break
    urls = [f"{SITE}/", f"{SITE}/news.html"] + [f"{SITE}/articles/{a['slug']}.html" for a in arts]
    if live and o.indexnow_key_file and os.path.exists(o.indexnow_key_file):
        key = open(o.indexnow_key_file).read().strip()
        body = json.dumps({"host": "texasunitedpatriots.org", "key": key, "keyLocation": f"{SITE}/{key}.txt", "urlList": urls}).encode()
        try:
            urllib.request.urlopen(urllib.request.Request("https://api.indexnow.org/indexnow", data=body, headers={"Content-Type": "application/json"}), timeout=20)
        except Exception:
            pass
    # Alert every subscribed phone about the lead story (Bart, 2026-12-10: "add alerts that's most important"). Only
    # once the story is live, and an alert problem never fails the publish: it's reported on the result line.
    alert = ""
    if live and o.push_key_file and os.path.exists(o.push_key_file):
        try:
            body = json.dumps({"action": "send", "title": a1["title"].strip(), "body": a1["dek"].strip(), "url": f"/articles/{a1['slug']}.html",
                               "tag": f"tup-daily-{o.date}", "image": f"{SITE}/{a1['img']}_og.jpg"}).encode()
            req = urllib.request.Request(f"{SITE}/api/push", data=body, headers={"Content-Type": "application/json", "User-Agent": "TUP-daily/1.0",
                                                                                 "x-push-key": open(o.push_key_file).read().strip()})
            j = json.loads(urllib.request.urlopen(req, timeout=120).read().decode())
            alert = f"; alert sent to {j.get('sent', 0)} phone(s)" + (f", {j['failed']} failed" if j.get("failed") else "")
        except Exception as e:
            alert = f"; alert NOT sent ({type(e).__name__}: {str(e)[:80]})"
    print(f"PUBLISHED {sha}: {a1['title'].strip()} | {a2['title'].strip()}; live: {'yes' if live else 'NOT CONFIRMED'}{alert}{kept}")
    if not live: sys.exit(2)


if __name__ == "__main__":
    main()
