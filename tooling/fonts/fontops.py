import hashlib
import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

FONTTOOLS_PIN = "fonttools[woff]==4.64.0"


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def cmd_subset(payload):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.recalc_timestamp = False
    font = subset.load_font(payload["input"], opts)
    subsetter = subset.Subsetter(opts)
    subsetter.populate(unicodes=payload["unicodes"])
    subsetter.subset(font)
    subset.save_font(font, payload["output"], opts)


def axes(font):
    if "fvar" not in font:
        return None
    return [
        [a.axisTag, float(a.minValue), float(a.defaultValue), float(a.maxValue)]
        for a in font["fvar"].axes
    ]


def parse_checksums(path):
    entries = {}
    section = None
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped == "## TTF":
            section = "ttf"
        elif stripped == "## WOFF2":
            section = "woff2"
        elif re.fullmatch(r"[0-9a-f]{64}\s+\S+", stripped):
            digest, name = stripped.split()
            entries[name] = {"sha256": digest, "section": section}
    return entries


def cmd_verify(payload):
    failures = []
    report = {}

    src = TTFont(payload["source"])
    sub = TTFont(payload["subset"])
    codex = TTFont(payload["codex"])
    src_cmap = src.getBestCmap()
    sub_cmap = sub.getBestCmap()
    codex_cmap = codex.getBestCmap()

    ranges = []
    for entry in payload["textRanges"]:
        lo, hi = entry["from"], entry["to"]
        source_points = {cp for cp in range(lo, hi + 1) if cp in src_cmap}
        retained = {cp for cp in source_points if cp in sub_cmap}
        loss = sorted(source_points - retained)
        ranges.append(
            {
                "label": entry["label"],
                "source": len(source_points),
                "retained": len(retained),
                "lost": len(loss),
                "lostCodepoints": [f"U+{cp:04X}" for cp in loss],
            }
        )
        if loss:
            failures.append(f"Giphurs subset lost {len(loss)} codepoints in {entry['label']}")
    report["textRanges"] = ranges

    if axes(sub) != axes(src):
        failures.append(f"Giphurs subset axes changed: {axes(src)} -> {axes(sub)}")
    report["subsetAxes"] = axes(sub)

    name0_src = src["name"].getDebugName(0)
    name0_sub = sub["name"].getDebugName(0)
    name1_sub = sub["name"].getDebugName(1)
    name13_sub = sub["name"].getDebugName(13) or ""
    if name0_sub != name0_src:
        failures.append(f"Giphurs copyright name record changed: {name0_src!r} -> {name0_sub!r}")
    if name1_sub != "Giphurs":
        failures.append(f"Giphurs subset family name is {name1_sub!r}, expected 'Giphurs'")
    if "SIL Open Font License" not in name13_sub:
        failures.append("Giphurs subset lost the OFL 1.1 license name record (ID 13)")
    report["subsetName"] = {
        "copyright": name0_sub,
        "family": name1_sub,
        "license": name13_sub,
    }

    sub_tables = sorted(t for t in sub.keys() if t != "GlyphOrder")
    for table in ("GSUB", "GPOS", "gvar", "fvar", "STAT", "HVAR"):
        if table not in sub_tables:
            failures.append(f"Giphurs subset dropped required table {table}")
    report["subsetTables"] = sub_tables
    report["subsetGlyphs"] = sub["maxp"].numGlyphs
    report["sourceGlyphs"] = src["maxp"].numGlyphs

    checksums = parse_checksums(payload["checksumsPath"])
    report["codexChecksums"] = {}
    for name, path in (
        ("CodexMono.woff2", payload["codex"]),
        ("CodexMono.ttf", payload["codexTtf"]),
    ):
        actual = sha256(path)
        expected = checksums.get(name, {}).get("sha256")
        report["codexChecksums"][name] = {"expected": expected, "actual": actual}
        if expected is None or actual != expected:
            failures.append(f"{name} sha256 does not match vendor CHECKSUMS.md")

    codex_full = []
    for entry in payload["codeRequiredFull"]:
        lo, hi = entry["from"], entry["to"]
        missing = [f"U+{cp:04X}" for cp in range(lo, hi + 1) if cp not in codex_cmap]
        codex_full.append(
            {"label": entry["label"], "total": hi - lo + 1, "covered": hi - lo + 1 - len(missing)}
        )
        if missing:
            failures.append(f"CodexMono required range {entry['label']} missing {missing}")
    report["codexRequiredFull"] = codex_full

    for entry in payload["codeRequiredPoints"]:
        missing = [f"U+{cp:04X}" for cp in entry["points"] if cp not in codex_cmap]
        if missing:
            failures.append(f"CodexMono {entry['label']} missing {missing}")
    report["codexRequiredPoints"] = [
        {"label": e["label"], "count": len(e["points"])} for e in payload["codeRequiredPoints"]
    ]

    codex_report = []
    for entry in payload["codeReport"]:
        lo, hi = entry["from"], entry["to"]
        have = sum(1 for cp in range(lo, hi + 1) if cp in codex_cmap)
        codex_report.append({"label": entry["label"], "covered": f"{have}/{hi - lo + 1}"})
    report["codexReportOnly"] = codex_report

    name0_codex = codex["name"].getDebugName(0) or ""
    if "Monolex.AI" not in name0_codex:
        failures.append(f"CodexMono copyright record lost vendor attribution: {name0_codex!r}")
    if axes(codex) != [["wght", 100.0, 400.0, 800.0]]:
        failures.append(f"CodexMono axes unexpected: {axes(codex)}")
    report["codexName"] = {"copyright": name0_codex}
    report["codexAxes"] = axes(codex)

    report["files"] = {}
    for key in ("source", "subset", "codex", "codexTtf"):
        path = payload[key]
        report["files"][key] = {"path": str(path), "bytes": Path(path).stat().st_size}

    return {"ok": not failures, "failures": failures, "report": report}


def main():
    payload = json.loads(sys.stdin.read())
    try:
        if payload["command"] == "subset":
            cmd_subset(payload)
            print(json.dumps({"ok": True}))
        elif payload["command"] == "verify":
            result = cmd_verify(payload)
            print(json.dumps(result))
            if not result["ok"]:
                sys.exit(1)
        else:
            raise ValueError(f"unknown command {payload['command']!r}")
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
        sys.exit(1)


if __name__ == "__main__":
    main()
