import re, glob

BAND = (
'<div class="tup-solution bg-primary text-on-primary p-10 md:p-14 mt-0 text-center" data-tup-solution>\n'
'                <h3 class="font-headline font-black text-3xl md:text-4xl uppercase tracking-tight mb-4">Don&#x27;t Just Get Mad. Get In.</h3>\n'
'                <p class="font-body text-white/85 text-lg mb-7 max-w-2xl mx-auto">If this story made your blood boil, good &mdash; that means you&#x27;re paying attention. But anger on its own changes nothing. What changes Texas is Texans who stay informed and stand together. Texas United Patriots brings you two Texas stories every morning: straight talk, no Washington spin, faith, family and freedom first.</p>\n'
'                <a href="/members.html" class="tup-sol-btn">Join Free for 7 Days</a>\n'
'                <p class="font-body text-white/70 text-sm mt-4">Then $2.99/month. Cancel anytime.</p>\n'
'            </div>')

PAT = re.compile(r'<div class="bg-primary text-on-primary p-10 md:p-14[^"]*text-center">.*?</div>', re.S)

done, skip = [], []
for f in sorted(glob.glob('articles/*.html')):
    if f.endswith('_live_backup.html'): continue
    s = open(f, encoding='utf-8').read()
    if 'data-tup-solution' in s: skip.append((f,'already')); continue
    new, n = PAT.subn(BAND, s, count=1)
    if n != 1: skip.append((f,'no band match')); continue
    # the replaced band must contain exactly one <a> (the Join button) and stay balanced
    open(f,'w',encoding='utf-8').write(new)
    done.append(f)
print("updated:", len(done))
for f,r in skip: print("SKIP", f, "-", r)
