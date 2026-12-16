#!/usr/bin/env python3
"""Build the offline game from the source shell and embedded assets."""
import base64
import json
from pathlib import Path

source = Path(__file__).resolve().parent
destination = source.parents[1] / "outputs" / "鞋窖值班室.html"

asset_names = ["scene", "ending-allow", "ending-shame", "ending-fish"]
asset_names.extend(f"portrait-{number:02}" for number in range(1, 13))
assets = {}
for name in [*asset_names, "fish"]:
    extension = "svg" if name == "fish" else "webp"
    mime = "image/svg+xml" if extension == "svg" else "image/webp"
    data = (source / "assets" / f"{name}.{extension}").read_bytes()
    if not data:
        raise ValueError(f"Empty asset: {name}")
    assets[name] = f"data:{mime};base64," + base64.b64encode(data).decode("ascii")

score_names = ["night-shift", "coda-protected", "coda-shamed", "coda-defected"]
score = {
    name: base64.b64encode((source / "assets" / f"{name}.flac").read_bytes()).decode("ascii")
    for name in score_names
}
deductions = json.loads((source / "deductions.json").read_text(encoding="utf-8"))
parts = {
    "CSS": "\n".join((source / name).read_text(encoding="utf-8") for name in ("style.css", "atmosphere.css", "duty.css")),
    "DEDUCTIONS": "window.SHOE_DEDUCTIONS = " + json.dumps(deductions, ensure_ascii=False) + ";",
    "ATMOSPHERE": (source / "atmosphere.js").read_text(encoding="utf-8"),
    "CASES": (source / "cases.js").read_text(encoding="utf-8"),
    "ASSETS": "window.SHOE_ART = Object.freeze(" + json.dumps(assets, separators=(",", ":")) + ");",
    "GAME": (source / "game.js").read_text(encoding="utf-8"),
    "SCORE": "window.SHOE_SCORE = Object.freeze(" + json.dumps(score, separators=(",", ":")) + ");",
}
document = (source / "shell.html").read_text(encoding="utf-8")
for name, text in parts.items():
    marker = f"/* INLINE_{name} */"
    if document.count(marker) != 1:
        raise RuntimeError(f"Missing or repeated build marker: {name}")
    document = document.replace(marker, text)

destination.parent.mkdir(exist_ok=True)
draft = destination.with_suffix(".html.tmp")
draft.write_text(document, encoding="utf-8")
draft.replace(destination)
print(destination, destination.stat().st_size)
