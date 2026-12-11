#!/usr/bin/env python3
"""Send a Texas United Patriots breaking-news alert to every subscribed phone (Bart, 2026-12-10: "add alerts").

  python3 _drafts/send_alert.py --title "BREAKING: ..." --body "One or two sentences." --url /articles/<slug>.html --yes

Without --yes it only shows what would be sent. --only <endpoint> sends to one phone (tests). The send key lives in
~/.config/jarvis/tup-push.key (0600, never in git). The daily news job sends its own alert for the lead story; use
this for big news between those. JARVIS sends only on Bart's word.
"""
import argparse, json, os, sys, urllib.request

SITE = "https://texasunitedpatriots.org"
KEY = os.path.expanduser("~/.config/jarvis/tup-push.key")

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("--title", required=True, help="the alert's headline (up to ~110 characters)")
ap.add_argument("--body", default="", help="one or two sentences (up to ~220 characters)")
ap.add_argument("--url", default="/", help="page the alert opens, e.g. /articles/<slug>.html")
ap.add_argument("--image", default="", help="optional https://texasunitedpatriots.org/... picture (Android shows it)")
ap.add_argument("--tag", default="tup-breaking", help="alerts with the same tag replace each other on the phone")
ap.add_argument("--only", default="", help="send to this one push endpoint only (testing)")
ap.add_argument("--yes", action="store_true", help="actually send")
o = ap.parse_args()

msg = {"action": "send", "title": o.title, "body": o.body, "url": o.url, "tag": o.tag}
if o.image: msg["image"] = o.image
if o.only: msg["only"] = o.only
print(json.dumps({k: v for k, v in msg.items() if k != "action"}, indent=1, ensure_ascii=False))
if not o.yes:
    print("\nNot sent (preview). Add --yes to send" + (" to that one phone." if o.only else " to every subscribed phone."))
    sys.exit(0)
if not os.path.exists(KEY):
    sys.exit(f"No send key at {KEY}")
req = urllib.request.Request(f"{SITE}/api/push", data=json.dumps(msg).encode(), headers={
    "Content-Type": "application/json", "User-Agent": "TUP-alert/1.0", "x-push-key": open(KEY).read().strip()})
try:
    j = json.loads(urllib.request.urlopen(req, timeout=120).read().decode())
except urllib.error.HTTPError as e:
    sys.exit(f"FAILED: HTTP {e.code} {e.read().decode()[:200]}")
print(f"\nSENT to {j.get('sent', 0)} of {j.get('total', 0)} phone(s); removed {j.get('removed', 0)} that turned alerts off; {j.get('failed', 0)} failed.")
