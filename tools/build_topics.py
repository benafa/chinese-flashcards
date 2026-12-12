# Builds topics.js from tools/topics_src.py and lists any clips that still need audio.
# Usage: python3 tools/build_topics.py [clips.json]
import hashlib, json, re, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from topics_src import TOPICS

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(root)
s = open("lessons.js", encoding="utf8").read()
d = json.loads(s[s.index("{"):s.rindex("}") + 1])
t = open("index.html", encoding="utf8").read()

# Every word card, the same way the page builds them
W = [z for z, *_ in re.findall(r'\["([^"]+)","([^"]+)","([^"]+)",(\d+)\]', t[t.index("const WORDS"):t.index("const SENTENCES")])]
have, units = set(W), {int(n) for *_, n in re.findall(r'\["([^"]+)","([^"]+)","([^"]+)",(\d+)\]', t[t.index("const WORDS"):t.index("const SENTENCES")])}
for u in d["units"]:
    if u["n"] < 1 or u["n"] in units:
        continue
    for sec in u["sections"]:
        if sec["title"].startswith("Words"):
            for b in sec["blocks"]:
                for r in b.get("rows", []):
                    z = r["items"][0]["zh"]
                    if any(n["k"] == "English" for n in r["note"]) and z not in have:
                        have.add(z); W.append(z)
for z, *_ in d["extraWords"]:
    if z not in have:
        have.add(z); W.append(z)

placed = [z for tp in TOPICS for _, ws in tp["groups"] for z in ws]
missing = [z for z in W if z not in placed]
unknown = [z for z in placed if z not in have]
dupes = sorted({z for z in placed if placed.count(z) > 1})
print("words", len(W), "placed", len(placed), "missing", missing, "unknown", unknown, "dupes", dupes)

clip = lambda zh: hashlib.sha1(zh.encode()).hexdigest()[:10]
clips, out = {}, []
for tp in TOPICS:
    pats = [{"py": p[0], "zh": p[1], "en": p[2], "pat": p[3] if len(p) > 3 else "", "a": clip(p[1])} for p in tp["patterns"]]
    quiz = [{"q": q, "zh": z, "py": py, "a": clip(z)} for q, z, py in tp["quiz"]]
    for x in pats + quiz:
        clips[x["a"]] = re.sub(r"(\d{4})年", lambda m: "".join("零一二三四五六七八九"[int(c)] for c in m.group(1)) + "年", x["zh"])
    out.append({"id": tp["id"], "title": tp["title"], "blurb": tp["blurb"], "patterns": pats, "tips": tp["tips"],
                "groups": [{"name": n, "words": ws} for n, ws in tp["groups"]], "quiz": quiz})
open("topics.js", "w", encoding="utf8").write("window.TOPICS=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
need = {k: v for k, v in clips.items() if not os.path.exists(f"audio-study/m/{k}.mp3")}
print("clips", len(clips), "need audio", len(need))
if len(sys.argv) > 1:
    json.dump(need, open(sys.argv[1], "w"), ensure_ascii=False)
