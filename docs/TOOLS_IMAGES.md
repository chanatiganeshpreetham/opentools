# Image tools (Phase 3)

All five tools run **entirely in the browser**. No image is uploaded and no backend route was added.
Code: `frontend/src/lib/image/`, UI: `frontend/src/tools/image/`.

| Tool id | What it does |
| --- | --- |
| `compress-image` | Re-encodes to JPEG/WebP at a chosen quality; optional "longest side" cap. PNG stays lossless. Keeps the original if the result is not smaller (same format only). |
| `resize-image` | Exact pixels (aspect ratio kept or not), percentage, or fit-inside-a-box (no upscaling unless allowed). |
| `crop-image` | Numeric crop rectangle with live overlay preview and centred aspect-ratio presets. |
| `convert-image` | JPEG / PNG / WebP output from JPEG, PNG, WebP or GIF (first frame). |
| `remove-image-metadata` | Byte-level, lossless removal of metadata for JPEG, PNG, WebP. |

All tools accept several files (crop: one) and offer per-file download plus a ZIP. A failing file does not stop
the rest of the batch.

## Processing-location decision
Canvas decoding/encoding is reliable for these operations, so the Pillow backend fallback listed in the roadmap
was **not** built. Pillow was therefore not added and needs no licence review. Revisit if a future tool needs
formats or colour handling the browser cannot provide (CMYK output, 16-bit, TIFF, HEIC, animated output).

## Behaviour and guarantees
- **Metadata removal does not re-encode.** Segments/chunks are dropped; compressed pixel data is copied
  byte-for-byte (tested). Removed: EXIF (camera, dates, GPS), XMP, IPTC/Photoshop, comments, PNG text/time
  chunks, MPF/thumbnail extensions, unknown APP segments. Kept: ICC profile, JFIF/Adobe markers, PNG
  gamma/pHYs/sRGB chunks. The EXIF **orientation** is kept as a 26-byte orientation-only tag by default (so
  sideways phone photos still display upright); the user can drop it. The tool reports what it removed.
- **Re-encoding tools (compress/resize/crop/convert) drop all metadata** because canvas output carries none.
  EXIF orientation is applied to the pixels while decoding, so output is upright.
- **Transparency:** kept for PNG/WebP; flattened onto white for JPEG.
- **Downscaling** uses repeated halving with high-quality smoothing for better results on large reductions.
- **Animated GIF/WebP:** only the first frame is used (documented in the UI).
- **Colour:** canvas works in sRGB; wide-gamut/CMYK images are converted by the browser and an embedded ICC
  profile is not carried over on re-encode.

## Limits and safety
- Input header is read **before decoding**; images over 100 megapixels are refused (decompression-bomb guard),
  as are zero-size headers. Output over 100 MP or 32 767 px per side is refused.
- Browser file limits are the shared ones in `src/lib/pdf/limits.ts` (100 MB per file, 300 MB total, 50 files).
  They protect the tab; they are not a security boundary since processing is local.
- Output names are sanitised and de-duplicated in ZIPs.

## Tests (see PROJECT_STATUS.md for results)
- Vitest: metadata stripping per format (every removed/kept item, CRCs, RIFF size, VP8X flags, idempotence,
  truncated/malformed input), resize/crop math, header parsing, pixel-limit guard, naming.
- Playwright (desktop + mobile): output decoded in the browser and checked for exact dimensions, pixel colours,
  transparency vs white, WebP/JPEG signatures, crop contents, metadata absence in output bytes, batch ZIP with a
  corrupt file, non-image rejection, 30000×30000 header refusal, and that no non-GET network request is made.

## Known limitations / not verified
- Only Chromium (Playwright) was tested. Firefox and Safari were not; WebP encoding is unsupported in some
  browsers and the tool then shows an error asking for another format.
- Compression ratios were not measured on a representative corpus; none are claimed.
- No Web Worker: large images briefly block the tab. No HEIC/TIFF/AVIF/BMP/SVG support.
- Memory use for near-100 MP images on low-RAM devices was not tested.
- Metadata removal tested on synthetic files; not yet on a corpus of real camera/editor output.
- Manual accessibility audit not done (Phase 6).

## Batch C additions (2026-12-12, browser, nothing uploaded)
- **Rotate and flip image**: lossless pixel permutation (`src/lib/image/orient.ts`) tested against Pillow `transpose` on 300
  random images. EXIF orientation is applied first. Saving as JPEG or WebP re-encodes (lossy); PNG keeps every pixel. Images over
  40 megapixels are refused (the pixels are held as RGBA in memory).
- **Favicon and ICO maker**: renders 16-512 px PNGs with the browser canvas and writes `favicon.ico` (16, 32, 48, PNG-compressed
  entries; Windows Vista and later) plus a head snippet, in one ZIP. The ICO writer reproduces Pillow-written ICO files byte for
  byte except the colour-planes field. Scaling quality is the browser's; check small sizes of detailed logos by eye.
- **Image watermark**: text (drawn with a font from the user's device) or a logo picture, nine positions or tiled, opacity, size and
  margin; JPEG and WebP outputs are re-encoded (lossy), PNG stays exact; metadata and animation are dropped. The blend is exact
  integer arithmetic (straight-alpha source-over, halves up) and matches a Python Fraction oracle on 80 cases; a browser test
  confirms that pixels outside the mark are unchanged. A watermark deters casual reuse only.
- **EXIF viewer**: own reader of the TIFF block of JPEG, PNG and WebP files (both byte orders, IFD0, Exif, GPS, thumbnail IFD).
  Never throws on damaged data and marks truncated blocks. Not decoded: maker notes, UserComment, opaque byte fields. GPS is shown
  as text and a warning; no map is loaded. Verified against 40 Pillow-written files and against Remove image metadata (nothing left).
- **Colour palette**: dominant colours by median cut refined with nearest-colour averaging on at most 60,000 evenly spaced pixels;
  transparent pixels ignored; shares are of counted pixels; WCAG 2.x contrast against white and black. Deterministic.

## Image to Base64 and SVG to PNG (2026-12-12): IMPLEMENTED locally, awaiting review

- **Image to Base64 / data URI** (`image-to-base64`, `lib/image/dataUri.ts`): both directions. The type is read from the file's
  magic bytes (PNG, JPEG, GIF, WebP, BMP, ICO, AVIF, SVG), never the name; a wrong declared type in pasted text is corrected with
  a warning. Accepts data URIs (Base64 or percent-encoded), CSS `url()`, `<img>` and Markdown wrappers. Limit 20 MB. Oracle:
  Python `base64` and `urllib.parse.quote_from_bytes`, 60 cases. SVG is only previewed through `<img>`.
- **SVG to PNG** (`svg-to-png`, `lib/image/svg.ts`): the SVG is drawn through an `<img>` Blob onto a canvas, so scripts never
  run and the browser blocks outside loads. Before drawing: DOCTYPE entities, `xml-stylesheet`, `foreignObject`, `@import` and any
  reference to outside files or addresses are refused; scripts and `on*` handlers are removed; root width/height/viewBox are
  normalised. Limits: 5 MB SVG, 16384 px per side, 36 megapixels. Fonts not installed are substituted; rendering differs slightly
  between browsers. Tests: 17 unit cases and Playwright checks of the downloaded PNG's size and pixels, a script that does not
  run, and no request to a tracker URL.
