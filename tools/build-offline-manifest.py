#!/usr/bin/env python3
"""يحسب أحجام عناصر الأوفلاين من الملفات نفسها ويكتبها في data/offline-manifest.json.

بيتشغّل وقت البناء (قبل النشر) عشان الأرقام اللي المستخدم شايفها تفضل مطابقة للملفات
اللي بتتنزّل فعلاً، ومحدش يكتب رقم بإيده.

    python3 tools/build-offline-manifest.py          # يحدّث المانيفست
    python3 tools/build-offline-manifest.py --check   # يتأكد بس، ويخرج 1 لو فيه فرق أو ملف ناقص
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "data", "offline-manifest.json")
# المانيفست نفسه جزء من الـshell، وحجمه بيتغير لما نكتبه — فبنستبعده عشان الرقم يبقى ثابت.
SKIP = {"data/offline-manifest.json"}


def main() -> int:
    check_only = "--check" in sys.argv
    with open(MANIFEST, encoding="utf-8") as fh:
        manifest = json.load(fh)

    missing_total = 0
    changed = 0
    print(f"{'item':9} {'declared':>10} {'real':>10}")
    for item in manifest.get("items", []):
        files = item.get("files") or []
        real = 0
        missing = []
        for rel in files:
            if rel in SKIP:
                continue
            path = os.path.join(ROOT, rel)
            if os.path.exists(path):
                real += os.path.getsize(path)
            else:
                missing.append(rel)
        if missing:
            missing_total += len(missing)
            print(f"  MISSING {item['id']}: {len(missing)} ملف، أولها {missing[0]}")
        declared = item.get("bytes")
        mark = "" if declared == real else "  <- اتحدّث"
        if declared != real:
            changed += 1
            item["bytes"] = real
        print(f"{item['id']:9} {declared:>10} {real:>10}{mark}")

    if missing_total:
        print(f"\nفيه {missing_total} ملف ناقص: الأرقام مش هتتكتب.")
        return 1
    if check_only:
        print("\nفرق" if changed else "\nكله مطابق")
        return 1 if changed else 0
    with open(MANIFEST, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"\nالمانيفست اتكتب. عناصر اتغيرت: {changed}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
