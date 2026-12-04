# Two new TUP articles from the day's hottest conservative stories (Bart, 2026-12-04). Same template as build_nov30_articles.py.
# the byline shows the read time and the staff line only. Each article is a JSON file in _drafts/nov30/
# (slug, label, read, img, alt, title, dek, desc, lead, body [[h2, text]], sources [[name, url]], faq [[q, a]]).
# seo_pass.py adds the schema, the Quick Answers block and the FAQ schema afterwards.
import glob, html, json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
E = lambda t: html.escape(t, quote=True)
SRC = "texas-democrats-filed-a-wave-of-gun-bills-on-day-one"
TPL = open(os.path.join(ROOT, "articles", f"{SRC}.html")).read()
OLD_T = re.search(r"<title>(.*?) — Texas United Patriots</title>", TPL).group(1)
OLD_D = re.search(r'<meta name="description" content="([^"]*)"', TPL).group(1)
OLD_IMG = re.search(r'<img alt="[^"]*" class="w-full h-\[50vh\] object-cover" src="\.\./[^"]+"/>', TPL).group(0)
TPL = re.sub(r'\s*<script type="application/ld\+json" data-seo>.*?</script>', "", TPL, flags=re.S)
for p in sorted(glob.glob(os.path.join(ROOT, "_drafts", "dec04", "*.json"))):
    a = json.load(open(p))
    for k in ("title", "desc", "alt", "lead"):
        a[k] = a[k].strip()
    s = TPL.replace(OLD_T, E(a["title"])).replace(OLD_D, E(a["desc"]))
    s = s.replace(f"{SRC}.html", f"{a['slug']}.html").replace(f"{SRC}_og.jpg", f"{a['img']}_og.jpg")
    s = s.replace(OLD_IMG, f'<img alt="{E(a["alt"])}" class="w-full h-[50vh] object-cover" src="../{a["img"]}.webp"/>')
    s = s.replace('uppercase px-3 py-1 mb-6">Second Amendment</span>', f'uppercase px-3 py-1 mb-6">{E(a["label"])}</span>')
    s = re.sub(r'(text-on-surface-variant">)\d+ min read(</span>)', rf'\g<1>{int(a["read"])} min read\2', s, count=1)
    body = f'                            <p class="font-body text-xl leading-relaxed text-on-surface mb-6 italic">{E(a["lead"])}</p>\n'
    for h, t in a["body"]:
        body += f'                            <h2 class="font-headline font-black text-2xl uppercase tracking-tight mt-12 mb-4">{E(h)}</h2>\n'
        for para in [x for x in t.split("\n\n") if x.strip()]:
            body += f'                            <p class="font-body text-xl leading-relaxed text-on-surface-variant mb-6">{E(para.strip())}</p>\n'
    body += '                            <p class="font-headline font-bold text-lg uppercase tracking-wider text-on-surface-variant/70 mt-10">Sources: ' + " · ".join(
        f'<a class="text-primary underline" href="{E(u)}" rel="noopener" target="_blank">{E(n)}</a>' for n, u in a["sources"]) + "</p>\n"
    m = re.search(r'(<div class="prose prose-lg max-w-none">\n)(.*?)(</div>\n\n                    </div>\n                </div>)', s, re.S)
    assert m, a["slug"]
    s = s[:m.start(2)] + body + s[m.end(2):]
    assert SRC not in s and OLD_T not in s and "It took less than a week" not in s, a["slug"]
    assert os.path.exists(os.path.join(ROOT, a["img"] + ".webp")) and os.path.exists(os.path.join(ROOT, a["img"] + "_og.jpg")), a["img"]
    open(os.path.join(ROOT, "articles", f"{a['slug']}.html"), "w").write(s)
    print("wrote", a["slug"], len((a["lead"] + " " + " ".join(t for _, t in a["body"])).split()), "words")
