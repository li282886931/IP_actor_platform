"""Inventory Pen boards and verify route mappings without exporting sample data."""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "deliverables/锐音场统一原型/锐音场-统一设计主稿.pen"
CODE = re.compile(r"^([A-Z]+\d+[a-zA-Z0-9]*)\s+(.+)")


def board_state(code):
    if re.search(r"F\d+$", code):
        return "附件状态"
    if re.search(r"V\d+$", code):
        return "语音状态"
    if code.endswith("D"):
        return "展开状态"
    if code[-1:].islower():
        return "页面变体"
    return "主页面"


def inventory(document, web, mobile, mobile_paths, mobile_root=None):
    rows = []
    for section, platform, manifest in zip(document["children"], ("web", "mobile"), (web, mobile), strict=True):
        lookup = {entry["code"]: entry for entry in manifest}
        seen = set()
        for frame in section["children"]:
            match = CODE.match(frame["name"]) if frame["type"] == "frame" else None
            if not match:
                if frame["type"] == "frame":
                    rows.append(dict(platform=platform, code="", title=frame["name"], node_id=frame["id"],
                        width=frame["width"], height=frame["height"], state="共享组件", route="", identity="—",
                        visual="待逐状态验收", interaction="待逐状态验收"))
                continue
            code, title = match.groups()
            if code in seen:
                raise ValueError(f"Duplicate Pen board: {platform}/{code}")
            seen.add(code)
            entry = lookup.get(code, {})
            route = "/workbench/" + code if platform == "web" else "pages/" + entry.get("path", "") + "/index"
            identity = "匹配"
            if any(entry.get(key) != value for key, value in (("id", frame["id"]), ("title", title),
                   ("width", frame["width"]), ("height", frame["height"]))):
                identity = "清单不一致"
            if platform == "mobile" and (route not in mobile_paths or (mobile_root and
                    not (mobile_root / (route + ".uvue")).is_file())):
                identity = "缺少注册入口"
            rows.append(dict(platform=platform, code=code, title=title, node_id=frame["id"],
                width=frame["width"], height=frame["height"], state=board_state(code), route=route, identity=identity,
                visual="待逐页验收", interaction="待逐页验收"))
        if set(lookup) - seen:
            raise ValueError(f"Orphan manifest codes in {platform}: {sorted(set(lookup)-seen)}")
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path)
    args = parser.parse_args()
    master = MASTER.read_bytes()
    web = json.loads((ROOT / "starhub-web/src/pen/manifest.json").read_text())
    mobile = json.loads((ROOT / "ip_actor_uniapp_x/pen/manifest.json").read_text())
    pages = json.loads((ROOT / "ip_actor_uniapp_x/pages.json").read_text())["pages"]
    rows = inventory(json.loads(master), web["web"], mobile["mobile"], {row["path"] for row in pages},
                     ROOT / "ip_actor_uniapp_x")
    if args.csv:
        with args.csv.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    digest = hashlib.sha256(master).hexdigest()
    print(json.dumps({"source_sha256": digest, "manifest_hashes_match": all(m["sha256"] == digest for m in (web, mobile)),
                      "coded": dict(Counter(r["platform"] for r in rows if r["code"])),
                      "components": sum(not r["code"] for r in rows),
                      "mismatches": [(r["platform"], r["code"], r["identity"]) for r in rows if r["identity"] not in {"—", "匹配"}]},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
