"""Authoritative tool registry. Tools are registered statically; nothing is imported dynamically."""

from app.core.errors import NotFoundError
from app.registry.models import (
    Availability,
    Category,
    ProcessingMode,
    ToolDefinition,
    ToolLimits,
)


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolDefinition] = {}

    def register(self, tool: ToolDefinition) -> None:
        if tool.id in self._tools:
            raise ValueError(f"duplicate tool id: {tool.id}")
        self._tools[tool.id] = tool

    def list(self) -> list[ToolDefinition]:
        return sorted(self._tools.values(), key=lambda t: (t.category.value, t.id))

    def get(self, tool_id: str) -> ToolDefinition:
        try:
            return self._tools[tool_id]
        except KeyError:
            raise NotFoundError("Tool not found.") from None


_LOCAL = "Runs entirely in your browser. Your files are not uploaded."
_PDF_LIMIT = ToolLimits(
    max_file_mb=100,
    max_files=None,
    notes="Limits depend on your device memory; very large files may fail in the browser.",
)


def _pdf_tool(
    tool_id: str,
    name: str,
    description: str,
    *,
    multi_file: bool = False,
    inputs: list[str] | None = None,
    outputs: list[str] | None = None,
    keywords: list[str] | None = None,
    limits: ToolLimits | None = None,
    docs_ref: str = "docs/TOOLS_PDF.md",
) -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name=name,
        category=Category.PDF,
        description=description,
        input_formats=inputs or ["application/pdf"],
        output_formats=outputs or ["application/pdf"],
        processing_mode=ProcessingMode.BROWSER,
        limits=limits or _PDF_LIMIT,
        multi_file=multi_file,
        privacy=_LOCAL,
        availability=Availability.AVAILABLE,
        docs_ref=docs_ref,
        keywords=keywords or [],
    )


_IMAGE_LIMIT = ToolLimits(
    max_file_mb=100,
    max_files=50,
    notes="Up to 100 megapixels per image. Limits depend on your device memory.",
)
_IMAGES = ["image/jpeg", "image/png", "image/webp", "image/gif"]


def _image_tool(
    tool_id: str,
    name: str,
    description: str,
    *,
    multi_file: bool = True,
    inputs: list[str] | None = None,
    outputs: list[str] | None = None,
    keywords: list[str] | None = None,
) -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name=name,
        category=Category.IMAGE,
        description=description,
        input_formats=inputs or _IMAGES,
        output_formats=outputs or ["image/jpeg", "image/png", "image/webp"],
        processing_mode=ProcessingMode.BROWSER,
        limits=_IMAGE_LIMIT,
        multi_file=multi_file,
        privacy=_LOCAL,
        availability=Availability.AVAILABLE,
        docs_ref="docs/TOOLS_IMAGES.md",
        keywords=keywords or [],
    )


_TEXT_LIMIT = ToolLimits(
    max_file_mb=10,
    max_files=1,
    notes="Text up to about 5 million characters; limited by your device memory.",
)


def _dev_tool(
    tool_id: str,
    name: str,
    description: str,
    *,
    inputs: list[str],
    outputs: list[str],
    limits: ToolLimits | None = None,
    keywords: list[str] | None = None,
    category: Category = Category.DEVELOPER,
    docs_ref: str = "docs/TOOLS_DEVELOPER.md",
    multi_file: bool = False,
) -> ToolDefinition:
    return ToolDefinition(
        id=tool_id,
        name=name,
        category=category,
        description=description,
        input_formats=inputs,
        output_formats=outputs,
        processing_mode=ProcessingMode.BROWSER,
        limits=limits or _TEXT_LIMIT,
        multi_file=multi_file,
        privacy=_LOCAL,
        availability=Availability.AVAILABLE,
        docs_ref=docs_ref,
        keywords=keywords or [],
    )


_SHEET_LIMIT = ToolLimits(
    max_file_mb=25,
    max_files=20,
    notes="Up to 200,000 rows, 100 columns and 20 sheets; limited by your device memory.",
)


def _data_tools() -> list[ToolDefinition]:
    xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    def t(
        tool_id: str,
        name: str,
        description: str,
        inputs: list[str],
        outputs: list[str],
        keywords: list[str],
        multi_file: bool = False,
    ) -> ToolDefinition:
        return _dev_tool(
            tool_id,
            name,
            description,
            inputs=inputs,
            outputs=outputs,
            keywords=keywords,
            limits=_SHEET_LIMIT,
            category=Category.DATA,
            docs_ref="docs/TOOLS_DATA.md",
            multi_file=multi_file,
        )

    return [
        t(
            "xlsx-to-csv",
            "Excel to CSV",
            "Convert an .xlsx workbook to CSV, one sheet or all sheets, in your browser.",
            [xlsx],
            ["text/csv", "application/zip"],
            ["xlsx", "excel", "spreadsheet", "export", "sheet"],
        ),
        t(
            "csv-to-xlsx",
            "CSV to Excel",
            "Convert CSV or TSV files to an .xlsx workbook without altering your values.",
            ["text/csv", "text/tab-separated-values"],
            [xlsx],
            ["xlsx", "excel", "spreadsheet", "import", "tsv"],
            multi_file=True,
        ),
        t(
            "remove-duplicates",
            "Remove duplicate rows",
            "Remove duplicate rows from a CSV or Excel sheet, by whole row or chosen columns.",
            ["text/csv", xlsx],
            ["text/csv", xlsx],
            ["dedupe", "duplicates", "unique", "csv", "excel", "clean"],
        ),
        t(
            "merge-spreadsheets",
            "Merge spreadsheets",
            "Stack several CSV or Excel files into one, matching columns by name or position.",
            ["text/csv", xlsx],
            ["text/csv", xlsx],
            ["merge", "combine", "append", "join", "csv", "excel", "stack"],
            multi_file=True,
        ),
        t(
            "split-spreadsheet",
            "Split spreadsheet",
            "Split a CSV or Excel sheet into files by row count or by a column's values.",
            ["text/csv", xlsx],
            ["text/csv", xlsx, "application/zip"],
            ["split", "divide", "chunk", "csv", "excel", "zip"],
        ),
        t(
            "clean-spreadsheet",
            "Clean spreadsheet",
            "Trim spaces, remove empty rows or columns, change case, find and replace, rename.",
            ["text/csv", xlsx],
            ["text/csv", xlsx],
            ["clean", "trim", "whitespace", "find replace", "rename columns", "csv", "excel"],
        ),
        t(
            "sort-filter-spreadsheet",
            "Sort and filter spreadsheet",
            "Sort a CSV or Excel sheet by a column and keep only rows matching a condition.",
            ["text/csv", xlsx],
            ["text/csv", xlsx],
            ["sort", "filter", "order", "csv", "excel", "natural sort"],
        ),
        t(
            "compare-spreadsheets",
            "Compare spreadsheets",
            "Find added and removed rows and changed cells between two files, by key column.",
            ["text/csv", xlsx],
            ["text/csv", xlsx],
            ["compare", "diff", "difference", "changes", "csv", "excel", "reconcile"],
            multi_file=True,
        ),
    ]


def _text_tools() -> list[ToolDefinition]:
    def t(
        tool_id: str,
        name: str,
        description: str,
        keywords: list[str],
        limits: ToolLimits | None = None,
    ) -> ToolDefinition:
        return _dev_tool(
            tool_id,
            name,
            description,
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=keywords,
            limits=limits,
            docs_ref="docs/TOOLS_TEXT.md",
        )

    return [
        t(
            "text-case-converter",
            "Case converter",
            "Change text to UPPER, lower, Title or Sentence case, or to camelCase and snake_case.",
            ["uppercase", "lowercase", "title case", "camelcase", "snake case", "kebab case"],
        ),
        t(
            "word-counter",
            "Word and character counter",
            "Count words, characters, sentences, paragraphs and lines, and estimate reading time.",
            ["character count", "word count", "reading time", "length", "bytes"],
        ),
        t(
            "line-tools",
            "Line tools: sort, dedupe, number",
            "Sort, shuffle, de-duplicate, trim, number, join or split the lines of a text.",
            ["sort lines", "remove duplicates", "unique lines", "shuffle", "alphabetize"],
        ),
        t(
            "find-replace",
            "Find and replace",
            "Find and replace text, with optional regular expressions and whole-word matching.",
            ["search", "substitute", "regex replace", "bulk replace"],
        ),
        t(
            "regex-tester",
            "Regex tester",
            "Test a JavaScript regular expression with highlighted matches and groups.",
            ["regular expression", "regexp", "pattern", "match", "groups"],
        ),
    ]


LOCK_TOOLS_NOTICE = (
    "Server processing. Your PDF and password are uploaded to the OpenTools server (over an "
    "encrypted connection) because the work is done by qpdf on the server. Files and passwords "
    "are used only for this request and are not kept; the temporary working folder is deleted as "
    "soon as the result is sent (or after an error), and a safety sweep removes anything left "
    "over within 30 minutes by default. Passwords and file contents are not logged. Nothing is "
    "sent to third-party services. Browser-only tools on this site never upload files."
)


_NUM_LIMIT = ToolLimits(
    max_file_mb=None,
    max_files=None,
    notes="Runs on small inputs; nothing is uploaded, so limits come from your device.",
)


def _quick_win_tools() -> list[ToolDefinition]:
    """Small browser-only utilities (images, PDF comparison, calculators, converters)."""

    def dev(
        tool_id: str,
        name: str,
        description: str,
        keywords: list[str],
        *,
        inputs: list[str] | None = None,
        limits: ToolLimits | None = None,
    ) -> ToolDefinition:
        return _dev_tool(
            tool_id,
            name,
            description,
            inputs=inputs if inputs is not None else ["text/plain"],
            outputs=["text/plain"],
            limits=limits or _NUM_LIMIT,
            keywords=keywords,
        )

    return [
        ToolDefinition(
            id="image-to-base64",
            name="Image to Base64 / data URI",
            category=Category.IMAGE,
            description=(
                "Turn an image into Base64 text or a data URI for CSS, HTML or Markdown, "
                "or turn Base64 text back into an image you can download."
            ),
            input_formats=[*_IMAGES, "image/bmp", "image/avif", "image/svg+xml", "text/plain"],
            output_formats=["text/plain", *_IMAGES, "image/svg+xml"],
            processing_mode=ProcessingMode.BROWSER,
            limits=ToolLimits(
                max_file_mb=20,
                max_files=1,
                notes="Base64 text is about one third larger than the image.",
            ),
            multi_file=False,
            privacy=_LOCAL,
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_IMAGES.md",
            keywords=["base64", "data uri", "data url", "inline image", "embed image", "encode"],
        ),
        ToolDefinition(
            id="svg-to-png",
            name="SVG to PNG",
            category=Category.IMAGE,
            description=(
                "Draw an SVG as a PNG at the size you choose, with a transparent, white or "
                "coloured background. Scripts in the SVG never run and files that point to "
                "outside addresses are refused."
            ),
            input_formats=["image/svg+xml", "text/plain"],
            output_formats=["image/png"],
            processing_mode=ProcessingMode.BROWSER,
            limits=ToolLimits(
                max_file_mb=5,
                max_files=1,
                notes="Up to 16384 pixels per side and 36 million pixels in total.",
            ),
            multi_file=False,
            privacy=_LOCAL,
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_IMAGES.md",
            keywords=["svg", "png", "rasterize", "vector to png", "convert svg", "export svg"],
        ),
        ToolDefinition(
            id="compare-pdfs",
            name="Compare two PDFs",
            category=Category.PDF,
            description=(
                "Find the text differences between two PDFs, line by line, with the page of "
                "each change. Compares text only: not images, fonts or layout, and scanned "
                "PDFs have no text to compare."
            ),
            input_formats=["application/pdf"],
            output_formats=["text/plain"],
            processing_mode=ProcessingMode.BROWSER,
            limits=ToolLimits(
                max_file_mb=100,
                max_files=2,
                notes=(
                    "Limits depend on your device memory. Up to 2000 changed lines are "
                    "compared at once."
                ),
            ),
            multi_file=True,
            privacy=_LOCAL,
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_PDF.md",
            keywords=["compare pdf", "pdf diff", "difference", "changes", "redline", "contract"],
        ),
        dev(
            "timezone-converter",
            "Time zone converter",
            "Convert a date and time between time zones, with daylight saving shown "
            "and warnings when a local time does not exist or happens twice.",
            ["time zone", "timezone", "world clock", "meeting planner", "dst", "utc", "gmt"],
            inputs=[],
        ),
        dev(
            "bmi-calculator",
            "BMI calculator",
            "Work out body mass index in metric or imperial units and see the WHO adult "
            "category. A screening number, not medical advice.",
            ["body mass index", "weight", "height", "health", "who"],
            inputs=[],
        ),
        dev(
            "discount-calculator",
            "Discount and sale price calculator",
            "Find a sale price after one or two percentage discounts and optional tax, "
            "or work back to the original price.",
            ["sale", "percent off", "price", "markdown", "vat", "tax", "coupon"],
            inputs=[],
        ),
        dev(
            "tip-calculator",
            "Tip and split bill calculator",
            "Add a tip to a bill and split the total between people, to the cent, "
            "so the shares add up exactly.",
            ["tip", "gratuity", "split bill", "restaurant", "share"],
            inputs=[],
        ),
        dev(
            "text-hex-binary",
            "Text to hex and binary",
            "Convert text to hexadecimal or binary bytes (UTF-8) and back.",
            ["hex", "hexadecimal", "binary", "bytes", "utf-8", "ascii", "encode"],
        ),
        dev(
            "morse-code",
            "Morse code translator",
            "Translate text to international Morse code and back, using the ITU table.",
            ["morse", "dots and dashes", "sos", "telegraph", "itu"],
        ),
        dev(
            "caesar-cipher",
            "Caesar cipher and ROT13",
            "Shift letters by any amount (ROT13 included) to encode or decode a message. "
            "A puzzle, not encryption.",
            ["rot13", "caesar", "shift cipher", "cipher", "decode"],
        ),
        dev(
            "roman-numerals",
            "Roman numeral converter",
            "Convert numbers from 1 to 3999 to Roman numerals and back, "
            "with strict standard-form checking.",
            ["roman", "numerals", "mcmxciv", "xiv"],
        ),
        dev(
            "number-to-words",
            "Number to words",
            "Write a whole number in English words, as a cardinal or ordinal, "
            "in American or British style.",
            ["number to text", "spell number", "cheque", "ordinal", "cardinal"],
        ),
        dev(
            "slug-generator",
            "Slug generator",
            "Turn titles into clean URL slugs: accents removed, spaces and symbols "
            "replaced with hyphens, optional length limit.",
            ["slug", "url slug", "permalink", "kebab", "seo url", "friendly url"],
        ),
        dev(
            "string-escape",
            "String escape and unescape",
            "Escape or unescape text for JSON, JavaScript, CSV fields and SQL text "
            "literals (formatting only).",
            ["escape", "unescape", "backslash", "quote", "json string", "csv field", "sql"],
        ),
        dev(
            "lorem-ipsum",
            "Lorem ipsum generator",
            "Generate repeatable placeholder text by paragraphs, sentences or words; "
            "the same seed always gives the same text.",
            ["lorem", "placeholder", "dummy text", "filler", "mock text"],
            inputs=[],
        ),
    ]


def build_default_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(
        _pdf_tool(
            "merge-pdf",
            "Merge PDF",
            "Combine several PDFs into one, in the order you choose.",
            multi_file=True,
            keywords=["combine", "join", "append", "concatenate"],
        )
    )
    registry.register(
        _pdf_tool(
            "split-pdf",
            "Split PDF",
            "Extract page ranges (like 1-3, 5, 8-10) or split into parts under a size limit.",
            outputs=["application/pdf", "application/zip"],
            keywords=["extract pages", "separate", "divide", "split by size", "email limit"],
        )
    )
    registry.register(
        _pdf_tool(
            "rotate-pdf",
            "Rotate PDF",
            "Rotate all or selected pages by 90, 180 or 270 degrees.",
            keywords=["turn", "orientation", "landscape", "portrait"],
        )
    )
    registry.register(
        _pdf_tool(
            "organize-pdf",
            "Organize PDF pages",
            "See every page as a picture. Drag pages into a new order, turn, copy or delete them, "
            "add blank pages, or drop in several PDFs to combine them in one view.",
            multi_file=True,
            keywords=[
                "reorder",
                "rearrange",
                "sort",
                "rotate",
                "delete",
                "remove",
                "extract",
                "duplicate pages",
                "merge",
                "combine",
                "thumbnails",
                "organise pages",
                "page order",
            ],
            limits=ToolLimits(
                max_file_mb=100,
                max_files=20,
                notes=(
                    "Up to 500 pages in total. Limits depend on your device memory; "
                    "very large files may fail in the browser."
                ),
            ),
        )
    )
    registry.register(
        _pdf_tool(
            "fill-pdf-form",
            "Fill PDF form",
            "Type into the fields of a fillable PDF form, tick boxes and choose from lists, then "
            "download it still fillable or flattened. Your file is never uploaded.",
            keywords=[
                "fill pdf",
                "pdf form",
                "fillable form",
                "form filler",
                "fill out pdf",
                "complete pdf form",
                "flatten pdf",
                "acroform",
                "checkbox",
                "fill and sign",
            ],
            limits=ToolLimits(
                max_file_mb=100,
                max_files=1,
                notes=(
                    "Standard (AcroForm) fields only: XFA-only forms and password-protected "
                    "files are refused. Scripts in a form are never run. Limits depend on "
                    "your device memory."
                ),
            ),
            docs_ref="docs/TOOLS_PDF_FORMS_ANNOTATE.md",
        )
    )
    registry.register(
        _pdf_tool(
            "edit-pdf",
            "Edit PDF",
            "Add text, images, shapes, highlights, drawings and your signature on top of a "
            "PDF page. It does not change the existing text underneath. "
            "Your file is never uploaded.",
            keywords=[
                "edit pdf",
                "annotate pdf",
                "add text to pdf",
                "write on pdf",
                "type on pdf",
                "highlight pdf",
                "draw on pdf",
                "sign pdf",
                "signature",
                "whiteout",
                "markup",
                "add image to pdf",
            ],
            limits=ToolLimits(
                max_file_mb=100,
                max_files=1,
                notes=(
                    "Added items become part of the page; they cannot be moved later in "
                    "another viewer. Limits depend on your device memory."
                ),
            ),
            docs_ref="docs/TOOLS_PDF_FORMS_ANNOTATE.md",
        )
    )
    registry.register(
        _pdf_tool(
            "sign-pdf",
            "Sign PDF",
            "Draw, type or upload your signature and place it on a PDF. This is a picture of "
            "your signature, not a certificate-based digital signature.",
            keywords=[
                "sign pdf",
                "esign",
                "signature",
                "sign document",
                "add signature to pdf",
                "initials",
            ],
            limits=ToolLimits(
                max_file_mb=100,
                max_files=1,
                notes=(
                    "A picture of your signature is added to the page. Not a digital certificate."
                ),
            ),
            docs_ref="docs/TOOLS_PDF_FORMS_ANNOTATE.md",
        )
    )
    registry.register(
        _pdf_tool(
            "reorder-pdf",
            "Reorder PDF pages",
            "Set a new page order.",
            keywords=["rearrange", "sort pages", "move pages"],
        )
    )
    registry.register(
        _pdf_tool(
            "delete-pdf-pages",
            "Delete PDF pages",
            "Remove selected pages from a PDF.",
            keywords=["remove pages", "extract"],
        )
    )
    registry.register(
        _pdf_tool(
            "pdf-to-images",
            "PDF to JPG / PNG",
            "Turn each page of a PDF into a JPG or PNG picture.",
            outputs=["image/png", "image/jpeg", "application/zip"],
            keywords=[
                "pdf to png",
                "pdf to jpg",
                "pdf to jpeg",
                "pdf to image",
                "pdf to images",
                "pdf to picture",
                "convert pdf",
                "render",
            ],
        )
    )
    registry.register(
        _pdf_tool(
            "pdf-extract-text",
            "Extract text from PDF",
            "Copy the selectable text out of a PDF as a .txt file; scanned pages are detected.",
            outputs=["text/plain"],
            keywords=["pdf to text", "pdf to txt", "copy text", "scanned", "ocr"],
        )
    )
    registry.register(
        _pdf_tool(
            "pdf-page-numbers",
            "Add page numbers to PDF",
            "Stamp page numbers on a PDF: choose the position, format and starting number.",
            keywords=["number pages", "pagination", "footer", "page x of y"],
        )
    )
    registry.register(
        _pdf_tool(
            "pdf-metadata",
            "PDF metadata",
            "See and edit a PDF's title, author and keywords, or remove all metadata.",
            keywords=["properties", "author", "title", "privacy", "strip", "exif", "xmp"],
        )
    )
    registry.register(
        _pdf_tool(
            "images-to-pdf",
            "JPG / PNG to PDF",
            "Put one or more pictures (JPG, PNG or WebP) into a single PDF.",
            multi_file=True,
            inputs=["image/jpeg", "image/png", "image/webp"],
            keywords=[
                "jpg to pdf",
                "jpeg to pdf",
                "png to pdf",
                "image to pdf",
                "images to pdf",
                "photo to pdf",
                "picture to pdf",
            ],
        )
    )
    registry.register(
        _dev_tool(
            "json-formatter",
            "JSON Formatter & Validator",
            "Validate, pretty-print, minify and sort JSON, with error locations.",
            inputs=["application/json"],
            outputs=["application/json"],
            keywords=["json pretty print", "json validator", "beautify", "minify", "lint"],
        )
    )
    registry.register(
        _dev_tool(
            "json-to-csv",
            "JSON to CSV",
            "Convert an array of JSON objects to CSV, flattening nested objects.",
            inputs=["application/json"],
            outputs=["text/csv"],
            keywords=["json to excel", "flatten", "export"],
        )
    )
    registry.register(
        _dev_tool(
            "csv-to-json",
            "CSV to JSON",
            "Convert CSV or TSV to JSON with optional type detection.",
            inputs=["text/csv", "text/tab-separated-values"],
            outputs=["application/json"],
            keywords=["excel to json", "tsv", "parse csv"],
        )
    )
    registry.register(
        _dev_tool(
            "base64",
            "Base64 encode & decode",
            "Encode text to Base64 or decode Base64, including the URL-safe form.",
            inputs=["text/plain"],
            outputs=["text/plain", "application/octet-stream"],
            keywords=["encode", "decode", "base 64", "base64url"],
        )
    )
    registry.register(
        _dev_tool(
            "url-encode",
            "URL encode & decode",
            "Percent-encode or decode text, URLs and form data.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["percent encoding", "urlencode", "urldecode", "query string"],
        )
    )
    registry.register(
        _dev_tool(
            "uuid-generator",
            "UUID generator",
            "Generate random (v4) or time-ordered (v7) UUIDs.",
            inputs=[],
            outputs=["text/plain"],
            keywords=["guid", "unique id", "uuid4", "uuid7", "random id"],
        )
    )
    registry.register(
        _dev_tool(
            "hmac-generator",
            "HMAC generator",
            "Calculate an HMAC (SHA-256, 384 or 512) from a message and a secret key.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["hmac", "signature", "sha256", "keyed hash", "webhook"],
        )
    )
    registry.register(
        _dev_tool(
            "number-base-converter",
            "Number base converter",
            "Convert whole numbers between binary, octal, decimal, hex and any base up to 36.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["binary", "hex", "decimal", "octal", "radix", "twos complement"],
        )
    )
    registry.register(
        _dev_tool(
            "password-generator",
            "Password generator",
            "Generate random passwords in your browser with the character sets you choose.",
            inputs=[],
            outputs=["text/plain"],
            keywords=["random", "secure", "strong", "passphrase", "generate"],
        )
    )
    registry.register(
        _dev_tool(
            "cron-explainer",
            "Cron expression explainer",
            "Explain a 5-field cron expression in plain English and list its next run times.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["cron", "crontab", "schedule", "next run", "job"],
        )
    )
    registry.register(
        _dev_tool(
            "unit-converter",
            "Unit converter",
            "Convert length, mass, volume, temperature, data size and more, with exact arithmetic.",
            inputs=[],
            outputs=["text/plain"],
            keywords=[
                "length",
                "weight",
                "temperature",
                "celsius",
                "fahrenheit",
                "bytes",
                "inches",
                "miles",
            ],
        )
    )
    registry.register(
        _dev_tool(
            "percentage-calculator",
            "Percentage calculator",
            "X% of Y, percent change, increase and decrease, with exact arithmetic.",
            inputs=[],
            outputs=["text/plain"],
            keywords=["percent", "percentage", "discount", "markup", "change", "increase"],
        )
    )
    registry.register(
        _dev_tool(
            "date-calculator",
            "Date calculator",
            "Days between dates, add or subtract time, age and business days.",
            inputs=[],
            outputs=["text/plain"],
            keywords=[
                "date difference",
                "days between",
                "age",
                "business days",
                "add days",
                "weekday",
            ],
        )
    )
    registry.register(
        _dev_tool(
            "html-to-markdown",
            "HTML to Markdown",
            (
                "Convert pasted HTML or an .html file to Markdown. Scripts, styles and "
                "embedded pages are removed, and notes say what Markdown could not keep."
            ),
            inputs=["text/html"],
            outputs=["text/markdown"],
            keywords=["html", "markdown", "md", "convert", "turndown", "web page", "table"],
            docs_ref="docs/TOOLS_TEXT.md",
        )
    )
    registry.register(
        _pdf_tool(
            "markdown-to-pdf",
            "Markdown to PDF",
            (
                "Turn Markdown into a PDF with real, selectable text: headings, lists, links, "
                "quotes, code and simple tables. Images and HTML are not supported."
            ),
            inputs=["text/markdown"],
            outputs=["application/pdf"],
            keywords=["markdown", "md", "pdf", "document", "readme", "notes", "text to pdf"],
            limits=ToolLimits(
                max_file_mb=2,
                max_files=1,
                notes=(
                    "Up to 500,000 characters and 1,000 pages. "
                    "Latin, Greek, Cyrillic and Vietnamese text only."
                ),
            ),
            docs_ref="docs/TOOLS_TEXT.md",
        )
    )
    registry.register(
        _dev_tool(
            "markdown-preview",
            "Markdown preview",
            "Write Markdown, see a safe live preview, and copy or download the HTML.",
            inputs=["text/markdown"],
            outputs=["text/html"],
            keywords=["markdown", "md", "html", "preview", "readme"],
        )
    )
    registry.register(
        _pdf_tool(
            "crop-pdf",
            "Crop PDF",
            "Cut margins off PDF pages by changing the visible area, in mm, inches or points.",
            keywords=["trim", "margins", "cut", "resize page"],
        )
    )
    registry.register(
        _image_tool(
            "rotate-flip-image",
            "Rotate and flip image",
            "Rotate by 90, 180 or 270 degrees and mirror an image.",
            multi_file=False,
            keywords=["rotate", "flip", "mirror", "turn", "sideways", "orientation"],
        )
    )
    registry.register(
        _image_tool(
            "favicon-maker",
            "Favicon and ICO maker",
            "Make favicon.ico and PNG icons for a website from one picture.",
            multi_file=False,
            outputs=["application/zip", "image/x-icon"],
            keywords=["favicon", "ico", "icon", "apple touch icon", "website icon"],
        )
    )
    registry.register(
        _dev_tool(
            "json-path-query",
            "JSON path query",
            "Pull values out of JSON with JSONPath and see where each one was found.",
            inputs=["application/json"],
            outputs=["text/plain"],
            keywords=["jsonpath", "query", "extract", "select", "jq"],
        )
    )
    registry.register(
        _dev_tool(
            "json-diff-patch",
            "JSON diff and patch",
            "Compare two JSON documents as an RFC 6902 patch, or apply a patch.",
            inputs=["application/json"],
            outputs=["text/plain"],
            keywords=["json diff", "json patch", "compare json", "rfc 6902"],
        )
    )
    registry.register(
        _dev_tool(
            "csv-statistics",
            "CSV statistics",
            "Count, sum, mean, median, quartiles and spread for every column of a CSV file.",
            inputs=["text/csv"],
            outputs=["text/plain"],
            keywords=["csv", "statistics", "summary", "average", "mean", "median", "describe"],
        )
    )
    registry.register(
        _dev_tool(
            "html-entities",
            "HTML entities encoder and decoder",
            "Convert text to and from HTML character references such as &amp; and &#x1F600;.",
            inputs=["text/plain", "text/html"],
            outputs=["text/plain"],
            keywords=["html", "entities", "escape", "unescape", "amp", "character reference"],
        )
    )
    registry.register(
        _dev_tool(
            "unicode-inspector",
            "Unicode inspector",
            "See code points, categories, UTF-8 and UTF-16 bytes and escapes for any text.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=[
                "unicode",
                "code point",
                "utf-8",
                "utf-16",
                "emoji",
                "normalize",
                "nfc",
                "grapheme",
            ],
        )
    )
    registry.register(
        _dev_tool(
            "file-checksum",
            "File checksum verifier",
            "Check a downloaded file against its published SHA-256, SHA-512 or SHA-1 checksum.",
            inputs=["application/octet-stream"],
            outputs=["text/plain"],
            keywords=["checksum", "verify download", "sha256sum", "integrity", "hash file"],
        )
    )
    registry.register(
        _pdf_tool(
            "pdf-watermark",
            "PDF watermark",
            "Stamp text such as DRAFT across PDF pages with adjustable opacity and angle.",
            keywords=["watermark", "stamp", "draft", "confidential", "overlay text"],
        )
    )
    registry.register(
        _dev_tool(
            "loan-calculator",
            "Loan and EMI calculator",
            "Monthly payment, total interest and a payment schedule for a loan, as CSV too.",
            inputs=[],
            outputs=["text/plain"],
            keywords=[
                "loan",
                "emi",
                "mortgage",
                "amortisation",
                "payment",
                "interest",
                "repayment",
            ],
        )
    )
    registry.register(
        _image_tool(
            "watermark-image",
            "Image watermark",
            "Add a text or logo watermark to photos, with position, size and opacity.",
            keywords=["watermark", "logo", "copyright", "stamp", "photo"],
        )
    )
    registry.register(
        _image_tool(
            "exif-viewer",
            "EXIF viewer",
            "See camera, date and GPS information stored in a photo.",
            multi_file=False,
            keywords=["exif", "metadata", "gps", "camera", "photo info"],
        )
    )
    registry.register(
        _image_tool(
            "image-palette",
            "Colour palette from image",
            "Find the dominant colours of a picture as HEX codes with a contrast check.",
            multi_file=False,
            keywords=["palette", "dominant colors", "hex", "colour picker", "contrast"],
        )
    )
    registry.register(
        _dev_tool(
            "hash-generator",
            "Hash generator",
            "Calculate SHA-256 (and SHA-1, SHA-384, SHA-512) of text or a file.",
            inputs=["text/plain", "application/octet-stream"],
            outputs=["text/plain"],
            limits=ToolLimits(
                max_file_mb=100,
                max_files=1,
                notes="Files are read into memory; very large files may fail in the browser.",
            ),
            keywords=["sha256", "sha-256", "sha1", "sha512", "checksum", "digest"],
        )
    )
    registry.register(
        _dev_tool(
            "text-diff",
            "Text diff checker",
            "Compare two texts line by line and export a unified diff.",
            inputs=["text/plain"],
            outputs=["text/x-diff"],
            keywords=["compare text", "difference", "diff", "patch", "unified"],
        )
    )
    registry.register(
        _dev_tool(
            "jwt-decoder",
            "JWT decoder",
            "Decode a JSON Web Token and optionally check its signature with a key you supply.",
            inputs=["text/plain"],
            outputs=["application/json"],
            keywords=["json web token", "bearer token", "jws", "hs256", "rs256", "claims"],
            limits=ToolLimits(
                max_file_mb=None,
                max_files=1,
                notes="Decoding does not prove a token is genuine; only a signature check with the "
                "right key does. Supports HS, RS, PS and ES algorithms (256/384/512).",
            ),
        )
    )
    registry.register(
        _dev_tool(
            "timestamp-converter",
            "Unix timestamp converter",
            "Convert Unix time and ISO 8601 dates, in UTC or any IANA time zone.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["epoch", "unix time", "iso 8601", "date", "time zone", "utc"],
            limits=ToolLimits(
                max_file_mb=None,
                max_files=1,
                notes="Seconds, milliseconds, microseconds and nanoseconds are auto-detected by "
                "digit count; override if wrong. Dates must be within years -271821 to 275760.",
            ),
        )
    )
    registry.register(
        _dev_tool(
            "color-converter",
            "Colour converter and contrast checker",
            "Convert between HEX, RGB, HSL, HWB and OKLCH, and check WCAG contrast.",
            inputs=["text/plain"],
            outputs=["text/plain"],
            keywords=["color", "hex", "rgb", "hsl", "oklch", "wcag", "contrast", "accessibility"],
            limits=ToolLimits(
                max_file_mb=None,
                max_files=1,
                notes="Colours outside the sRGB gamut are clipped in HEX/RGB/HSL/HWB and flagged. "
                "Colour names are not supported.",
            ),
        )
    )
    registry.register(
        _dev_tool(
            "qr-generator",
            "QR code generator",
            "Make a QR code for a link, text, Wi-Fi network, contact card, email, phone number, "
            "SMS or map location; download it as SVG or PNG.",
            inputs=["text/plain"],
            outputs=["image/svg+xml", "image/png"],
            keywords=["qr", "qrcode", "barcode", "wifi", "link", "scan"],
            limits=ToolLimits(
                max_file_mb=None,
                max_files=1,
                notes="Up to 2,953 bytes of text (fewer with stronger error correction).",
            ),
        )
    )
    registry.register(
        _dev_tool(
            "qr-reader",
            "QR code reader",
            "Read the text in a QR code from an image file. Nothing is uploaded.",
            inputs=["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"],
            outputs=["text/plain"],
            keywords=["qr", "qrcode", "scan", "decode", "read", "barcode"],
            limits=ToolLimits(
                max_file_mb=30,
                max_files=1,
                notes="Reads one code per image. Camera scanning is not available.",
            ),
        )
    )
    registry.register(
        _dev_tool(
            "data-format-converter",
            "JSON, YAML, TOML and XML converter",
            "Convert between JSON, YAML, TOML and XML with checks that the data is unchanged.",
            inputs=["application/json", "application/yaml", "application/toml", "application/xml"],
            outputs=["application/json", "application/yaml", "application/toml", "application/xml"],
            keywords=[
                "yaml to json",
                "json to yaml",
                "toml",
                "xml to json",
                "json to xml",
                "config",
            ],
        )
    )
    for text_tool in _text_tools():
        registry.register(text_tool)
    for data_tool in _data_tools():
        registry.register(data_tool)
    registry.register(
        _image_tool(
            "compress-image",
            "Compress images",
            "Make JPEG, PNG or WebP images smaller.",
            keywords=["reduce size", "shrink", "jpg", "jpeg", "png", "webp", "optimize image"],
        )
    )
    registry.register(
        _image_tool(
            "resize-image",
            "Resize images",
            "Change image size by pixels or percentage.",
            keywords=["scale", "dimensions", "thumbnail", "jpg", "png", "pixels"],
        )
    )
    registry.register(
        _image_tool(
            "crop-image",
            "Crop image",
            "Cut an image to a chosen area.",
            multi_file=False,
            keywords=["cut", "trim", "jpg", "png"],
        )
    )
    registry.register(
        _image_tool(
            "convert-image",
            "Convert image (JPG, PNG, WebP)",
            "Change a picture to JPG, PNG or WebP.",
            keywords=[
                "jpg to png",
                "png to jpg",
                "jpeg to png",
                "png to jpeg",
                "webp to jpg",
                "webp to png",
                "jpg",
                "jpeg",
                "png",
                "webp",
                "change format",
                "convert image format",
            ],
        )
    )
    registry.register(
        _image_tool(
            "remove-image-metadata",
            "Remove image metadata",
            "Strip EXIF, GPS location and other hidden data without re-encoding.",
            inputs=["image/jpeg", "image/png", "image/webp"],
            outputs=["image/jpeg", "image/png", "image/webp"],
            keywords=["exif", "gps", "strip", "privacy", "location"],
        )
    )
    registry.register(
        ToolDefinition(
            id="optimize-pdf",
            name="Compress PDF",
            category=Category.PDF,
            description=(
                "Make a PDF smaller without losing quality. Photo-heavy or scanned files may "
                "stay about the same size."
            ),
            input_formats=["application/pdf"],
            output_formats=["application/pdf"],
            processing_mode=ProcessingMode.BACKEND,
            limits=ToolLimits(
                max_file_mb=50,
                max_files=1,
                notes="Up to 1000 pages. Encrypted PDFs are rejected: use Unlock PDF first.",
            ),
            privacy=(
                "The file is uploaded to the server, processed in an isolated process and deleted "
                "immediately afterwards (at the latest within the retention period, "
                "30 minutes by default). "
                "Nothing is sent to third-party services."
            ),
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_PDF.md",
            keywords=[
                "compress pdf",
                "reduce pdf size",
                "make pdf smaller",
                "shrink pdf",
                "optimize pdf",
                "optimise pdf",
                "lossless",
                "email size",
            ],
        )
    )
    registry.register(
        ToolDefinition(
            id="protect-pdf",
            name="Protect PDF",
            category=Category.PDF,
            description=(
                "Lock a PDF with a password. Anyone who opens it will need the password; "
                "we cannot recover it if you forget it."
            ),
            input_formats=["application/pdf"],
            output_formats=["application/pdf"],
            processing_mode=ProcessingMode.BACKEND,
            limits=ToolLimits(
                max_file_mb=50,
                max_files=1,
                notes=(
                    "Up to 1000 pages. Password up to 127 bytes. PDFs that already have a "
                    "password must be unlocked first. Very old PDF viewers may not open AES-256."
                ),
            ),
            privacy=LOCK_TOOLS_NOTICE,
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_PDF.md",
            keywords=["password protect pdf", "encrypt pdf", "lock pdf", "add password to pdf"],
        )
    )
    registry.register(
        ToolDefinition(
            id="unlock-pdf",
            name="Unlock PDF",
            category=Category.PDF,
            description=(
                "Remove the password from a PDF you already have the password for. "
                "This tool cannot guess or recover passwords."
            ),
            input_formats=["application/pdf"],
            output_formats=["application/pdf"],
            processing_mode=ProcessingMode.BACKEND,
            limits=ToolLimits(
                max_file_mb=50,
                max_files=1,
                notes=(
                    "Up to 1000 pages. One password attempt per request; repeated wrong passwords "
                    "are temporarily blocked. Certificate-encrypted PDFs are not supported. "
                    "Digital signatures become invalid."
                ),
            ),
            privacy=LOCK_TOOLS_NOTICE,
            availability=Availability.AVAILABLE,
            docs_ref="docs/TOOLS_PDF.md",
            keywords=["remove pdf password", "decrypt pdf", "unlock pdf", "unprotect pdf"],
        )
    )
    for tool in _quick_win_tools():
        registry.register(tool)
    return registry
