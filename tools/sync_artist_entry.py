"""Sync only the artist entry boards and wrappers from the Pen master."""
import json
import re

from sync_pen_pages import ROOT, SOURCE, build_manifest


def main(new=None):
    new = new or build_manifest()
    root = ROOT / "ip_actor_uniapp_x"
    pattern = re.compile(r"A(?:11|12[a-d]?|13|14|15|16)$")
    index = {surface: {row["code"]: row for row in new[surface] if pattern.fullmatch(row["code"])}
             for surface in ("web", "mobile")}
    assert all(len(rows) == 10 for rows in index.values())
    for path in (ROOT / "starhub-web/src/pen/manifest.json", root / "pen/manifest.json"):
        old = json.loads(path.read_text())
        for surface, rows in index.items():
            old[surface] = [x for x in old[surface] if x["code"] not in rows] + list(rows.values())
        path.write_text(json.dumps(old, ensure_ascii=False, indent=2) + "\n")
        if path.parent.parent == root:
            path.with_suffix(".js").write_text("export default " + json.dumps(old, ensure_ascii=False) + "\n")
    entries = {}
    for surface, rows in index.items():
        entries[surface] = {code: {"id": row["id"], "title": row["title"]} for code, row in rows.items()}
    (root / "pen/artistEntry.json").write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n")
    paths = root / "pages.json"
    pages = json.loads(paths.read_text())
    added = []
    for row in index["mobile"].values():
        page = "pages/" + row["path"] + "/index"
        target = root / (page + ".uvue")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(
            f'<template>\n  <ArtistEntry code="{row["code"]}" :opening-id="openingId" />\n</template>\n'
            '<script setup lang="uts">\nimport ArtistEntry from "../../components/ArtistEntry.uvue"\n</script>\n'
        )
        source = target.read_text().replace("</script>", "import {ref} from 'vue'\n"
            "import {onLoad} from '@dcloudio/uni-app'\nconst openingId=ref(0)\n"
            "onLoad(options=>{openingId.value=Number(options?.opening)||0})\n</script>")
        target.write_text(source)
        added.append({"path": page, "style": {"navigationBarTitleText": row["title"]}})
    replaces = {entry["path"] for entry in added}
    pages["pages"] = [p for p in pages["pages"] if p["path"] not in replaces] + added
    paths.write_text(json.dumps(pages, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
