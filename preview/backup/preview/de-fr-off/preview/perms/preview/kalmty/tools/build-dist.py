#!/usr/bin/env python3
"""يبني dist/ من المصدر بأمر واحد بدل النسخ اليدوي.

- بينسخ كل الملفات المتتبَّعة في git (نفس الشجرة، نفس المسارات) إلى dist/.
- بيشيل أي ملف قديم في dist/ مش موجود في المصدر.
- لو اتحدد --version بيحطّه في dist/sw.js (وإلا بيسيب نسخة المصدر زي ما هي).
- بيشغّل tools/build-offline-manifest.py جوّه dist/ عشان أرقام الأوفلاين تطابق الملفات.

    python3 tools/build-dist.py --version next-12091845   # بناء نسخة جديدة
    python3 tools/build-dist.py --check                   # يتأكد إن dist مطابق للمصدر، ويخرج 1 لو لأ
"""
import filecmp
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
SKIP_DIRS = {".git", "node_modules", "dist", "test-results", "playwright-report", ".venv", "__pycache__"}
# المانيفست بيتولّد من الملفات نفسها، فمش بنقارنه (بيتكتب في dist بعد النسخ).
SKIP_COMPARE = {"data/offline-manifest.json"}
VERSION_RE = re.compile(r"const VERSION = '[^']*'")


def tracked_files():
    out = subprocess.run(["git", "-C", ROOT, "ls-files"], check=True, capture_output=True, text=True).stdout
    return [line for line in out.splitlines() if line.strip() and not set(line.split("/")) & SKIP_DIRS]


def build(version=None):
    files = tracked_files()
    if not files:
        print("مفيش ملفات متتبَّعة في git")
        return 1
    written = 0
    for rel in files:
        src = os.path.join(ROOT, rel)
        dst = os.path.join(DIST, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if not (os.path.exists(dst) and filecmp.cmp(src, dst, shallow=False)):
            shutil.copy2(src, dst)
            written += 1
    # ملفات قديمة في dist مش في المصدر
    removed = 0
    keep = set(files)
    for base, dirs, names in os.walk(DIST):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in names:
            rel = os.path.relpath(os.path.join(base, name), DIST).replace(os.sep, "/")
            if rel not in keep:
                os.remove(os.path.join(base, name))
                removed += 1
    if version:
        sw = os.path.join(DIST, "sw.js")
        text = open(sw, encoding="utf-8").read()
        new = re.sub(r"const VERSION = '[^']*'", f"const VERSION = '{version}'", text, count=1)
        if new == text and f"'{version}'" not in text:
            print("تحذير: مفيش VERSION في sw.js")
        open(sw, "w", encoding="utf-8").write(new)
    manifest = os.path.join(DIST, "tools", "build-offline-manifest.py")
    if os.path.exists(manifest):
        subprocess.run([sys.executable, manifest], cwd=DIST, check=True, capture_output=True)
    got = re.search(r"const VERSION = '([^']+)'", open(os.path.join(DIST, "sw.js"), encoding="utf-8").read())
    print(f"dist اتبنى: {len(files)} ملف، اتكتب {written}، اتشال {removed}، النسخة {got.group(1) if got else '؟'}")
    return 0


def check():
    files = tracked_files()
    bad = []
    for rel in files:
        if rel in SKIP_COMPARE:
            continue
        src, dst = os.path.join(ROOT, rel), os.path.join(DIST, rel)
        if not os.path.exists(dst):
            bad.append(rel); continue
        if rel == "sw.js":
            a = VERSION_RE.sub("", open(src, encoding="utf-8").read())
            b = VERSION_RE.sub("", open(dst, encoding="utf-8").read())
            if a != b: bad.append(rel)
            continue
        if not filecmp.cmp(src, dst, shallow=False):
            bad.append(rel)
    if bad:
        print("dist مش مطابق للمصدر:")
        for rel in bad[:40]:
            print("  -", rel)
        print(f"إجمالي {len(bad)} ملف. شغّل: python3 tools/build-dist.py")
        return 1
    print(f"dist مطابق للمصدر ({len(files)} ملف)")
    return 0


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(check())
    ver = None
    if "--version" in sys.argv:
        i = sys.argv.index("--version")
        if i + 1 < len(sys.argv):
            ver = sys.argv[i + 1]
    sys.exit(build(ver))
