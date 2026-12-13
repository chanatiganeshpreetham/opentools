import type { HtmlToMdOptions } from './htmlToMarkdown'

/**
 * Expected output was written by hand from the CommonMark rules (not copied from turndown's output), then checked two
 * more ways: the Markdown is rendered back to HTML by `marked` (test) and by markdown-it-py (scripts/verify_html2md.py) and
 * the text of the result must equal the text of the source HTML.
 * how: 'cm' = follows directly from a CommonMark rule; 'conv' = a convention this tool chose (style options);
 * 'safety' = security behaviour; 'lossy' = Markdown cannot express it, the expected text is the closest plain form.
 */
export interface H2MFixture {
  name: string
  html: string
  md: string
  how: 'cm' | 'conv' | 'safety' | 'lossy'
  opts?: Partial<HtmlToMdOptions>
  /** Text equality round trip is skipped when the content is intentionally dropped. */
  noRoundTrip?: boolean
}

const f = (
  name: string,
  html: string,
  md: string,
  how: H2MFixture['how'] = 'cm',
  extra: Partial<H2MFixture> = {},
): H2MFixture => ({ name, html, md, how, ...extra })

export const FIXTURES: H2MFixture[] = [
  f('h1', '<h1>Title</h1>', '# Title\n'),
  f('h2', '<h2>Title</h2>', '## Title\n'),
  f('h3', '<h3>Title</h3>', '### Title\n'),
  f('h4', '<h4>Title</h4>', '#### Title\n'),
  f('h5', '<h5>Title</h5>', '##### Title\n'),
  f('h6', '<h6>Title</h6>', '###### Title\n'),
  f('heading with emphasis', '<h2>Hi <em>there</em></h2>', '## Hi *there*\n'),
  f('heading with link', '<h1><a href="https://e.com">Home</a></h1>', '# [Home](https://e.com)\n'),
  f('setext h1', '<h1>Title</h1>', 'Title\n=====\n', 'conv', { opts: { heading: 'setext' } }),
  f('setext h2', '<h2>Sub</h2>', 'Sub\n---\n', 'conv', { opts: { heading: 'setext' } }),
  f('two paragraphs', '<p>one</p><p>two</p>', 'one\n\ntwo\n'),
  f('whitespace collapses', '<p>a   b\n  c</p>', 'a b c\n'),
  f('line break', '<p>a<br>b</p>', 'a  \nb\n'),
  f('bold strong', '<p><strong>x</strong> and <b>y</b></p>', '**x** and **y**\n'),
  f('italic em', '<p><em>x</em> and <i>y</i></p>', '*x* and *y*\n'),
  f('bold italic', '<p><strong><em>x</em></strong></p>', '***x***\n'),
  f('space inside strong moves out', '<p>a<strong> x </strong>b</p>', 'a **x** b\n'),
  f('inline code', '<p>use <code>npm i</code> now</p>', 'use `npm i` now\n'),
  f('inline code with backtick', '<p><code>a`b</code></p>', '``a`b``\n'),
  f('code block', '<pre><code>line1\nline2</code></pre>', '```\nline1\nline2\n```\n'),
  f(
    'code block language',
    '<pre><code class="language-js">let a = 1;</code></pre>',
    '```js\nlet a = 1;\n```\n',
  ),
  f('code block keeps blank lines', '<pre><code>a\n\n\nb</code></pre>', '```\na\n\n\nb\n```\n'),
  f(
    'code block with markdown chars',
    '<pre><code># no *escape* _here_</code></pre>',
    '```\n# no *escape* _here_\n```\n',
  ),
  f('code block indented option', '<pre><code>a\nb</code></pre>', '    a\n    b\n', 'conv', {
    opts: { code: 'indented' },
  }),
  f(
    'code block containing fence',
    '<pre><code>```\nx\n```</code></pre>',
    '````\n```\nx\n```\n````\n',
  ),
  f('link', '<p><a href="https://e.com/a">site</a></p>', '[site](https://e.com/a)\n'),
  f(
    'link with title',
    '<p><a href="https://e.com" title="T">site</a></p>',
    '[site](https://e.com "T")\n',
  ),
  f(
    'link relative and anchor',
    '<p><a href="/a/b">x</a> <a href="#top">y</a></p>',
    '[x](/a/b) [y](#top)\n',
  ),
  f('mailto link', '<p><a href="mailto:a@b.c">mail</a></p>', '[mail](mailto:a@b.c)\n'),
  f('link text with brackets', '<p><a href="/u">a [b]</a></p>', '[a \\[b\\]](/u)\n'),
  f('link with space in address', '<p><a href="/a b">x</a></p>', '[x](/a%20b)\n', 'safety'),
  f(
    'javascript link keeps text only',
    '<p><a href="javascript:alert(1)">click</a></p>',
    'click\n',
    'safety',
    { noRoundTrip: false },
  ),
  f(
    'data link keeps text only',
    '<p><a href="data:text/html,x">click</a></p>',
    'click\n',
    'safety',
  ),
  f('image', '<p><img src="/p.png" alt="A pic"></p>', '![A pic](/p.png)\n'),
  f('image with title', '<p><img src="/p.png" alt="A" title="T"></p>', '![A](/p.png "T")\n'),
  f('image without alt', '<p><img src="/p.png"></p>', '![](/p.png)\n'),
  f('horizontal rule', '<p>a</p><hr><p>b</p>', 'a\n\n---\n\nb\n'),
  f('blockquote', '<blockquote><p>quote</p></blockquote>', '> quote\n'),
  f('blockquote two paragraphs', '<blockquote><p>a</p><p>b</p></blockquote>', '> a\n> \n> b\n'),
  f(
    'nested blockquote',
    '<blockquote><p>a</p><blockquote><p>b</p></blockquote></blockquote>',
    '> a\n> \n> > b\n',
  ),
  f('unordered list', '<ul><li>a</li><li>b</li></ul>', '- a\n- b\n'),
  f('unordered list star option', '<ul><li>a</li><li>b</li></ul>', '* a\n* b\n', 'conv', {
    opts: { bullet: '*' },
  }),
  f('unordered list plus option', '<ul><li>a</li></ul>', '+ a\n', 'conv', {
    opts: { bullet: '+' },
  }),
  f('ordered list', '<ol><li>a</li><li>b</li><li>c</li></ol>', '1. a\n2. b\n3. c\n'),
  f('ordered list start', '<ol start="3"><li>a</li><li>b</li></ol>', '3. a\n4. b\n'),
  f(
    'nested lists',
    '<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>',
    '- a\n  - b\n  - c\n- d\n',
  ),
  f(
    'ordered inside unordered',
    '<ul><li>a<ol><li>x</li><li>y</li></ol></li></ul>',
    '- a\n  1. x\n  2. y\n',
  ),
  f('list item with emphasis', '<ul><li><strong>a</strong>: b</li></ul>', '- **a**: b\n'),
  f('loose list item paragraphs', '<ul><li><p>a</p><p>b</p></li></ul>', '- a\n\n  b\n'),
  f(
    'table',
    '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
  ),
  f(
    'table without thead but th row',
    '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
  ),
  f(
    'table cell with emphasis',
    '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td><em>x</em></td></tr></tbody></table>',
    '| h |\n| --- |\n| *x* |\n',
  ),
  f(
    'table cell with pipe',
    '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>a|b</td></tr></tbody></table>',
    '| h |\n| --- |\n| a\\|b |\n',
  ),
  f(
    'table alignment',
    '<table><thead><tr><th align="left">l</th><th align="center">c</th><th align="right">r</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr></tbody></table>',
    '| l | c | r |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |\n',
  ),
  f('strikethrough del', '<p><del>x</del> <s>y</s></p>', '~~x~~ ~~y~~\n'),
  f(
    'task list',
    '<ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> todo</li></ul>',
    '- [x] done\n- [ ] todo\n',
  ),
  f('strikethrough off', '<p><del>x</del></p>', 'x\n', 'lossy', { opts: { gfm: false } }),
  f(
    'table off becomes text',
    '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    'a\n\nb\n\n1\n\n2\n',
    'lossy',
    { opts: { gfm: false } },
  ),
  f('div blocks', '<div>a</div><div>b</div>', 'a\n\nb\n'),
  f('span is transparent', '<p>a <span style="color:red">b</span> c</p>', 'a b c\n', 'lossy'),
  f(
    'entities decoded',
    '<p>Tom &amp; Jerry &copy; 2026 &nbsp;x</p>',
    'Tom & Jerry © 2026 \u00a0x\n',
  ),
  f(
    'literal angle text stays text',
    '<p>use &lt;b&gt; for bold</p>',
    'use \\<b> for bold\n',
    'safety',
  ),
  f(
    'script text as text stays text',
    '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    '\\<script>alert(1)\\</script>\n',
    'safety',
  ),
  f(
    'literal entity text',
    '<p>&amp;lt; is written like that</p>',
    '\\&lt; is written like that\n',
    'safety',
  ),
  f('asterisks escaped', '<p>*not em* and 2*3*4</p>', '\\*not em\\* and 2\\*3\\*4\n'),
  f('underscores escaped', '<p>a_b_c</p>', 'a\\_b\\_c\n'),
  f('hash at line start escaped', '<p># not a heading</p>', '\\# not a heading\n'),
  f('number dot escaped', '<p>1. not a list</p>', '1\\. not a list\n'),
  f('dash at line start escaped', '<p>- not a list</p>', '\\- not a list\n'),
  f('greater than at line start escaped', '<p>&gt; not a quote</p>', '\\> not a quote\n'),
  f('backslash escaped', '<p>a\\b</p>', 'a\\\\b\n'),
  f('square brackets escaped', '<p>[x](y)</p>', '\\[x\\](y)\n'),
  f('unicode kept', '<p>Ünï Привет Ελληνικά 日本語 😀</p>', 'Ünï Привет Ελληνικά 日本語 😀\n'),
  f('html comment dropped', '<p>a<!-- hidden -->b</p>', 'ab\n', 'lossy'),
  f('script dropped', '<p>a</p><script>alert(1)</script><p>b</p>', 'a\n\nb\n', 'safety', {
    noRoundTrip: true,
  }),
  f('style dropped', '<style>p{color:red}</style><p>a</p>', 'a\n', 'safety', { noRoundTrip: true }),
  f(
    'iframe and object dropped',
    '<p>a</p><iframe src="https://evil.example"></iframe><object data="x"></object><embed src="y">',
    'a\n',
    'safety',
    { noRoundTrip: true },
  ),
  f('event handler attribute ignored', '<p onclick="alert(1)">a</p>', 'a\n', 'safety'),
  f(
    'form controls dropped',
    '<p>Name: <input type="text" value="secret"></p>',
    'Name:\n',
    'lossy',
    { noRoundTrip: true },
  ),
  f(
    'full document with head',
    '<!doctype html><html><head><title>T</title><meta charset="utf-8"></head><body><h1>H</h1><p>b</p></body></html>',
    '# H\n\nb\n',
    'cm',
    { noRoundTrip: true },
  ),
  f(
    'mixed inline',
    '<p>a <em>b</em> <strong>c</strong> <code>d</code> <a href="/e">f</a></p>',
    'a *b* **c** `d` [f](/e)\n',
  ),
  f('empty emphasis dropped', '<p>a<em></em>b</p>', 'ab\n', 'lossy'),
  f('empty input', '', ''),
  f('only whitespace', '  \n ', ''),
  f('plain text without tags', 'just text', 'just text\n'),
  f('sup becomes text', '<p>x<sup>2</sup></p>', 'x2\n', 'lossy'),
  f('underline becomes text', '<p><u>x</u></p>', 'x\n', 'lossy'),
  f(
    'details flattened',
    '<details><summary>S</summary><p>body</p></details>',
    'S\n\nbody\n',
    'lossy',
  ),
  f('definition list', '<dl><dt>T</dt><dd>D</dd></dl>', 'T\n\nD\n', 'lossy'),
]
