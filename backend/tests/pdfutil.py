"""Programmatically generated PDF fixtures (no real documents are ever committed)."""

import io

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject


def make_pdf(sizes: list[tuple[int, int]]) -> bytes:
    w = PdfWriter()
    for width, height in sizes:
        w.add_blank_page(width, height)
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def make_redundant_pdf(pages: int = 3, repeat: int = 4000) -> bytes:
    """Pages with large, uncompressed, repetitive content streams (lossless-compressible)."""
    w = PdfWriter()
    for i in range(pages):
        page = w.add_blank_page(200 + i, 300)
        stream = DecodedStreamObject()
        stream.set_data(b"0 0 m 100 100 l S\n" * repeat)
        page[NameObject("/Contents")] = w._add_object(stream)
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()


def make_encrypted_pdf() -> bytes:
    w = PdfWriter()
    w.add_blank_page(100, 100)
    w.encrypt("secret")
    buf = io.BytesIO()
    w.write(buf)
    return buf.getvalue()
