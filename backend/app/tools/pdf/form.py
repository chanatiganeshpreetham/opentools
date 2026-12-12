"""Parse the small multipart/form-data bodies of protect-pdf and unlock-pdf.

The whole body has already been read under the streamed size limit, so nothing is spooled to disk
outside the job directory. Exactly the expected fields are accepted, each at most once; client file
names are ignored. Error messages never include field values.
"""

from dataclasses import dataclass, field
from typing import Any

from python_multipart import MultipartParser
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import parse_options_header

from app.core.errors import UnsupportedFormatError, ValidationError

MAX_TEXT_FIELD_BYTES = 1024


@dataclass
class Form:
    fields: dict[str, bytes] = field(default_factory=dict)
    file: bytes = b""
    file_type: str | None = None


def parse_form(body: bytes, content_type: str | None, text_fields: frozenset[str]) -> Form:
    media, params = parse_options_header(content_type or "")
    boundary = params.get(b"boundary")
    if media.lower() != b"multipart/form-data" or not boundary:
        raise UnsupportedFormatError("Send the request as multipart/form-data.")

    form = Form()
    seen: set[str] = set()
    state: dict[str, Any] = {
        "name": "",
        "hdr": b"",
        "val": b"",
        "ctype": None,
        "buf": bytearray(),
        "bad": "",
    }

    def on_part_begin() -> None:
        state.update(name="", hdr=b"", val=b"", ctype=None, buf=bytearray())

    def on_header_field(data: bytes, start: int, end: int) -> None:
        state["hdr"] = bytes(state["hdr"]) + data[start:end]

    def on_header_value(data: bytes, start: int, end: int) -> None:
        state["val"] = bytes(state["val"]) + data[start:end]

    def on_header_end() -> None:
        hdr = bytes(state["hdr"]).lower()
        val = bytes(state["val"])
        if hdr == b"content-disposition":
            _, opts = parse_options_header(val)
            state["name"] = opts.get(b"name", b"").decode("utf-8", "replace")
        elif hdr == b"content-type":
            state["ctype"] = val.split(b";")[0].strip().lower().decode("latin-1")
        state["hdr"] = b""
        state["val"] = b""

    def on_part_data(data: bytes, start: int, end: int) -> None:
        buf = state["buf"]
        buf += data[start:end]
        if state["name"] != "file" and len(buf) > MAX_TEXT_FIELD_BYTES:
            state["bad"] = "A form field is too long."

    def on_part_end() -> None:
        name = str(state["name"])
        buf = state["buf"]
        if name in seen:
            state["bad"] = "A form field was sent more than once."
        elif name == "file":
            form.file = bytes(buf)
            form.file_type = state["ctype"]
        elif name in text_fields:
            form.fields[name] = bytes(buf)
        else:
            state["bad"] = "The request contains an unexpected form field."
        seen.add(name)

    parser = MultipartParser(
        boundary,
        {
            "on_part_begin": on_part_begin,
            "on_header_field": on_header_field,
            "on_header_value": on_header_value,
            "on_header_end": on_header_end,
            "on_part_data": on_part_data,
            "on_part_end": on_part_end,
        },
        max_header_count=8,
        max_header_size=1024,
    )
    try:
        parser.write(body)
        parser.finalize()
    except (MultipartParseError, ValueError):
        raise ValidationError("The request body is not valid form data.") from None
    if state["bad"]:
        raise ValidationError(str(state["bad"]))
    if "file" not in seen:
        raise ValidationError("No file was sent.")
    return form
