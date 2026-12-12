"""Reference HTML for Markdown examples from markdown-it-py 3.0.0 (CommonMark + tables + strikethrough).

Usage (from frontend/, markdown-it-py installed in the dev venv; it is NOT a project dependency):
    python scripts/gen_markdown_fixtures.py   -> src/lib/dev/markdown.fixtures.json (committed)
The test normalises both sides through a DOM parser, so only structure and text are compared.
"""

import json
from pathlib import Path

from markdown_it import MarkdownIt

md = MarkdownIt("commonmark").enable(["table", "strikethrough"])
cases = [
    "# Title\n\nSome *emphasis*, **strong**, ***both*** and `code`.",
    "Setext\n======\n\nSub\n---",
    "## H2 ##\n### H3\n#### H4\n##### H5\n###### H6",
    "- a\n- b\n  - nested\n  - nested 2\n- c",
    "1. one\n2. two\n3. three",
    "3. start at three\n4. four",
    "> quote\n> continues\n>\n> > nested",
    "```js\nconst a = 1 < 2 && 3 > 2;\n```",
    "    indented code\n    second line",
    "Line one  \nLine two (hard break)\n\nNew paragraph",
    "---\n\n***\n\n___",
    "[link](https://example.com \"Title\") and <https://example.org/auto>",
    "![alt text](https://example.com/a.png)",
    "| a | b |\n|---|:-:|\n| 1 | 2 |\n| 3 | 4 |",
    "~~gone~~ and more",
    "Escapes: \\*not em\\* \\# \\[x\\] & < >",
    "Entities: &copy; &amp; &#35; &#x41;",
    "* * *\n\n+ plus list\n+ again",
    "Term with `inline `` code` and **bold *nested* inside**",
    "[ref link][1]\n\n[1]: https://example.com/ref \"Ref\"",
    "Text\n\n<div>raw *block*</div>\n\nmore",
    "- item\n\n  second paragraph in item\n- next",
    "a\\\nb",
    "Unicode: café 你好 \U0001f600 and `ü`",
    "1. a\n1. b\n1. c",
    "Hello<br>world and <b>bold</b> text",
    "Autolink-ish: <http://example.com> and <b>x</b>",
]
out = [{"md": c, "html": md.render(c)} for c in cases]
Path(__file__).resolve().parent.parent.joinpath("src/lib/dev/markdown.fixtures.json").write_text(json.dumps(out) + "\n")
print(len(out), "cases")
