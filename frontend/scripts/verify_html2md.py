"""Independent oracle for the HTML to Markdown tool.

Reads fixtures dumped by `OT_H2M_DUMP=<dir> npx vitest run src/lib/dev/htmlToMarkdown.test.ts` (source HTML and the Markdown the
tool produced), renders the Markdown with markdown-it-py (CommonMark + tables + strikethrough; a different engine from `marked`
and from turndown) and compares with the source HTML using only the Python standard library parser:
  1. the text (whitespace removed) must be equal, and
  2. for fixtures whose content is fully expressible in Markdown, the multiset of structural tags (headings, lists, quotes,
     code, links, emphasis, tables, images, rules) must be equal after canonicalising b/i/s/strike.
Usage: python scripts/verify_html2md.py <dir>
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

from markdown_it import MarkdownIt

CANON = {"b": "strong", "i": "em", "s": "del", "strike": "del"}
COUNT = {
    "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "code", "a", "strong", "em",
    "table", "tr", "th", "td", "del", "img", "hr",
}  # fmt: skip
SKIP_TEXT = {"script", "style", "head", "title"}


class Sig(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tags: Counter[str] = Counter()
        self.text: list[str] = []
        self.skip = 0
        self.in_pre = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in SKIP_TEXT:
            self.skip += 1
        t = CANON.get(tag, tag)
        if t == "code" and self.in_pre:
            return  # `<pre><code>` is one code block; markdown renders the same pair
        if t == "pre":
            self.in_pre = True
        if t in COUNT:
            self.tags[t] += 1

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        if tag in SKIP_TEXT:
            self.skip = max(0, self.skip - 1)
        if tag == "pre":
            self.in_pre = False

    def handle_data(self, data: str) -> None:
        if not self.skip:
            self.text.append(data)


def sig(html: str) -> tuple[str, Counter[str]]:
    p = Sig()
    p.feed(html)
    p.close()
    return "".join("".join(p.text).split()), p.tags


def main(d: str) -> int:
    rows = json.loads((Path(d) / "h2m.json").read_text(encoding="utf8"))
    md = MarkdownIt("commonmark").enable("table").enable("strikethrough")
    text_checked = text_bad = struct_checked = struct_bad = 0
    for r in rows:
        if r["noRoundTrip"]:
            continue
        back = md.render(r["md"])
        t_src, tags_src = sig(r["html"])
        t_back, tags_back = sig(back)
        text_checked += 1
        if 'type="checkbox"' in r["html"]:
            # markdown-it core has no task-list extension: it shows the literal [x] / [ ] marker
            t_back = t_back.replace("[x]", "").replace("[]", "")
        if t_src != t_back:
            text_bad += 1
            print(f"TEXT DIFF {r['name']}: {t_src!r} != {t_back!r}")
        if r["how"] in ("cm", "conv"):
            struct_checked += 1
            if tags_src != tags_back:
                struct_bad += 1
                print(f"STRUCT DIFF {r['name']}: {dict(tags_src)} != {dict(tags_back)}")
    print(
        f"fixtures {len(rows)}; text round trip {text_checked} checked, {text_bad} differ; "
        f"structure {struct_checked} checked, {struct_bad} differ (markdown-it-py)"
    )
    return 1 if text_bad or struct_bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
