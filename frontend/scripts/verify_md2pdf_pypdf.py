"""Independent oracle for Markdown to PDF (dev only: pypdf, pypdfium2, markdown-it-py).

Input: the directory written by `OT_MD2PDF_DUMP=<dir> npx vitest run src/lib/pdf/md` (PDF files + meta.json).
For every PDF it checks, with libraries that share no code with the tool:
  1. pypdf: page count and page size equal the options, the file parses without warnings that mean damage;
  2. pypdf: extracted text (whitespace removed) equals the text the layout intended, page by page;
  3. markdown-it-py: the words of the Markdown source (rendered to text) appear in the PDF text in the same order;
  4. pypdf: every Noto font is a Type0/CIDFontType2 with an embedded FontFile2 and the Courier font is the standard font;
  5. pypdf: link annotations per page equal the intended addresses and their rectangles lie inside the page;
  6. pypdfium2: no character box lies outside the margins (0.5 pt tolerance sideways, 3 pt vertically for glyph overhang);
  7. pypdfium2: for every drawn text run the text found inside the intended rectangle equals the run (placement check).
Usage: python scripts/verify_md2pdf_pypdf.py <dir>
"""

from __future__ import annotations

import json
import re
import sys
import warnings
from html.parser import HTMLParser
from pathlib import Path

import pypdf
import pypdfium2 as pdfium
from markdown_it import MarkdownIt

PT_PER_MM = 72 / 25.4
SIZES = {"a4": (595.28, 841.89), "letter": (612.0, 792.0)}


class Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        self.parts.append(data + " ")


def words(s: str) -> list[str]:
    return [w for w in (re.sub(r"[^\w]", "", x) for x in s.split()) if w]


def source_words(md: str) -> list[str]:
    p = Text()
    p.feed(MarkdownIt("commonmark", {"html": False}).enable("table").enable("strikethrough").render(md))
    return words(" ".join(p.parts))


def check(d: Path, m: dict) -> list[str]:  # type: ignore[type-arg]
    bad: list[str] = []
    path = d / f"{m['name']}.pdf"
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        r = pypdf.PdfReader(str(path))
    if caught:
        bad.append(f"pypdf warnings: {[str(c.message) for c in caught][:2]}")
    if len(r.pages) != m["pages"]:
        bad.append(f"page count {len(r.pages)} != {m['pages']}")
    W, H = SIZES[m["page"]]
    margin = m["mm"] * PT_PER_MM
    got_pages = []
    for i, pg in enumerate(r.pages):
        w, h = float(pg.mediabox.width), float(pg.mediabox.height)
        if abs(w - W) > 0.01 or abs(h - H) > 0.01:
            bad.append(f"page {i} size {w}x{h}")
        got = "".join(pg.extract_text().split())
        want = "".join("".join(o["text"] for o in m["ops"][i]).split())
        got_pages.append(pg.extract_text())
        if got != want:
            k = next((j for j, (a, b) in enumerate(zip(got, want, strict=False)) if a != b), min(len(got), len(want)))
            bad.append(f"page {i} text differs near {k}: {got[k : k + 30]!r} vs {want[k : k + 30]!r}")
        annots = [a.get_object() for a in (pg.get("/Annots") or [])]
        uris = sorted(a["/A"]["/URI"] for a in annots if a.get("/Subtype") == "/Link")
        if uris != sorted(m["links"][i]):
            bad.append(f"page {i} links {uris} != {sorted(m['links'][i])}")
        for a in annots:
            x0, y0, x1, y1 = (float(v) for v in a["/Rect"])
            if x0 < 0 or y0 < 0 or x1 > W + 0.01 or y1 > H + 0.01 or x1 <= x0 or y1 <= y0:
                bad.append(f"page {i} link rect outside page {a['/Rect']}")
    # 3. the characters of the source text appear in the PDF text in the same order (wrapping may cut words, so the
    #    comparison is on letters and digits only; the PDF may add list markers, addresses and [Image: ...] notes)
    src = "".join(source_words(m["md"]))
    pdf = iter("".join(pdf_words := words(" ".join(got_pages))))
    pos = 0
    for pos, c in enumerate(src):  # noqa: B007
        if not any(c == x for x in pdf):
            bad.append(f"source text not found in order from character {pos} ({src[pos : pos + 20]!r})")
            break
    m["_src_chars"] = len(src)
    if not pdf_words:
        bad.append("no text extracted")
    # 4. fonts
    seen: set[str] = set()
    for pg in r.pages:
        for ref in (pg["/Resources"].get("/Font") or {}).values():
            f = ref.get_object()
            name = str(f["/BaseFont"])
            if name in seen:
                continue
            seen.add(name)
            if f["/Subtype"] == "/Type0":
                desc = f["/DescendantFonts"][0].get_object()
                fd = desc["/FontDescriptor"].get_object()
                if "/FontFile2" not in fd and "/FontFile3" not in fd:
                    bad.append(f"font {name} not embedded")
            elif "Courier" not in name:
                bad.append(f"unexpected font {name}")
    # 6 and 7: PDFium
    pdf = pdfium.PdfDocument(str(path))
    n_runs = n_ok = 0
    for i in range(len(pdf)):
        tp = pdf[i].get_textpage()
        for k in range(tp.count_chars()):
            ch = tp.get_text_range(k, 1)
            if not ch.strip():
                continue
            l, b, rr, t = tp.get_charbox(k)
            if l < margin - 0.5 or rr > W - margin + 0.5 or b < margin - 3 or t > H - margin + 3:
                bad.append(f"page {i} char {ch!r} box {l:.1f},{b:.1f},{rr:.1f},{t:.1f} outside margins")
                break
        # placement: PDFium's non-space characters, in order, are matched one to one with the characters of the runs the
        # layout meant to draw; the first and last character of each run must sit where the layout put them.
        boxes = []
        for k in range(tp.count_chars()):
            ch = tp.get_text_range(k, 1)
            if ch.strip():
                boxes.append((ch, tp.get_charbox(k)))
        want = [(c, o) for o in m["ops"][i] for c in o["text"] if c.strip()]
        if [c for c, _ in boxes] != [c for c, _ in want]:
            bad.append(f"page {i}: PDFium characters differ from the intended ones ({len(boxes)} vs {len(want)})")
            continue
        j = 0
        for o in m["ops"][i]:
            n = sum(1 for c in o["text"] if c.strip())
            if n == 0:
                continue
            n_runs += 1
            first, last = boxes[j][1], boxes[j + n - 1][1]
            j += n
            size = o["size"]
            lead = (len(o["text"]) - len(o["text"].lstrip())) * 0.6 * size if o["courier"] else 0.0
            ok_x0 = o["x"] + lead - 0.6 <= first[0] <= o["x"] + lead + 0.4 * size
            ok_x1 = o["x"] + o["w"] - 0.45 * size <= last[2] <= o["x"] + o["w"] + 0.6
            ok_y = abs((H - o["base"]) - first[1]) <= 0.5 * size  # bottom of the glyph box is near the baseline
            if ok_x0 and ok_x1 and ok_y:
                n_ok += 1
            else:
                bad.append(f"page {i} run {o['text'][:20]!r} at x={o['x']:.1f} base={o['base']:.1f}: first {first}, last {last}")
    m["_runs"] = (n_runs, n_ok)
    return bad


def main(dirname: str) -> int:
    d = Path(dirname)
    metas = json.loads((d / "meta.json").read_text(encoding="utf8"))
    fails = 0
    tot_runs = tot_ok = tot_pages = 0
    for m in metas:
        bad = check(d, m)
        runs, ok = m["_runs"]
        tot_runs += runs
        tot_ok += ok
        tot_pages += m["pages"]
        print(f"{'FAIL' if bad else 'ok  '} {m['name']}: {m['pages']} pages, {ok}/{runs} runs placed")
        for b in bad[:6]:
            print("     ", b)
        fails += bool(bad)
    print(f"{len(metas)} documents, {tot_pages} pages, {tot_ok}/{tot_runs} text runs found in their intended rectangle, {fails} documents failed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
