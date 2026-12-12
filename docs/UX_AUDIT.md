# UX audit: can an ordinary person finish a job here faster than on iLovePDF, Smallpdf, PDF24 or TinyWow?

Date: 2026-12-12. Site audited: https://opentools.crasenimpharma.in (live). Reviewer role: senior UI/UX.
Scope: read-only. Browser-only tools were exercised with tiny generated files (two 1-page PDFs, one generated JPEG, one
corrupt "PDF" with a Unicode filename). No server-upload tool was run, nothing was entered into any credential field.
Nothing in the code or other docs was changed.

## 0. Method and limits of this audit

- Viewed at 360 px (Menu button layout), 768 px and 1280 px, light and dark (dark sampled on Split PDF at 360 px and by
  reading the CSS tokens; light sampled everywhere). Pages visited: Home, Merge PDF, Split PDF, Optimize PDF, PDF to
  images, Images to PDF, Compress images, Convert image format, Protect PDF, JSON formatter (seen by accident), About,
  Privacy, 404. Read `CLAUDE.md` section 9, `docs/SITE_UX.md`, `docs/ACCESSIBILITY.md` first.
- Flows completed end to end in the browser: Merge PDF (2 files to a downloadable result), Compress images (1 JPEG to a
  before/after table), Split PDF with a corrupt file (error state) and with a valid file (options state).
- NOT done: no screen-reader pass, no Firefox/Safari, no real phone, no network throttling, no PDF to images / Images to
  PDF / Convert / Protect / Unlock run to completion (Protect and Unlock upload, so they were only read). Downloaded
  output files were not opened.
- Competitor comparison is from general knowledge of how these products are commonly laid out (single-purpose landing
  pages per job, large "Select file" button, a visible "Merge/Split/Compress/Convert" row on the home page, a result
  page with "next step" cards). No competitor page was fetched or copied, and no usage numbers are claimed here. Any
  statement about what competitors do is a general pattern, not a measurement.
- Evidence is quoted from the live DOM text or described from screenshots. "At 360 px the page is 13,128 px tall" and
  "Recently used takes 700 px at 768 px" are measured values from my session; the Recently list reflects my own
  localStorage and will differ per visitor.
- Side note: the shared Browser pane tab I was first given (`seed`) was navigated by something else mid-audit
  (it jumped from Merge PDF to JSON formatter). I switched to my own tab and closed it afterwards.

## 1. Scorecard (1 = poor, 5 = excellent, relative to "easiest portal for non-technical users")

| Area | Score | One-line reason |
| --- | --- | --- |
| First-visit comprehension | 3 / 5 | Clear "Free, private online tools", but it says what the site IS, not what you can DO. No job-led entry point. |
| Home information architecture | 2 / 5 | 67 tools in alphabetical lists per category; Developer is 28 of them; no job shortcuts; the most common jobs are not named the way people search. |
| Search | 3.5 / 5 | Works, fast, synonyms partly handled (jpg, shrink, ocr). No "we do not have that" for pdf to word; substring noise ("word" matches "password"). |
| Path to a finished download (8 common jobs) | 3.5 / 5 | Local tools are 3 to 4 clicks, clean. Compress PDF does not exist under that name. Server tools carry heavy text. |
| Tool-page layout consistency | 3.5 / 5 | Shell is consistent and calm. Widths, copy volume and disclosure repetition vary; options are hidden until a file exists. |
| Copy and plain language | 2.5 / 5 | Many descriptions are jargon or paragraphs ("Structural optimization: recompresses content streams..."). Same text repeated 3 to 4 times on server tools. |
| Errors and recovery | 3 / 5 | Errors are readable and non-alarming. "Your original files were not changed" is the same line for every error and does not say what to do. |
| Progress, cancel, result and next step | 2.5 / 5 | Result is clear (Download button, size). No "what next" (compress after merge, split after...), related tools are the same three for every PDF tool. |
| Trust signals | 3 / 5 | Local badge and "Nothing is uploaded" are good. "Open source" has no link; About says licence holder is provisional and repo link is missing. |
| Navigation and footer | 3 / 5 | Header is minimal (Tools, Privacy, Theme). No category menu, no Help/FAQ, no About in header, footer is thin. |
| Favourites and recents | 3 / 5 | Present and private. Recents are full cards and push the catalogue down; no obvious "clear". |
| SEO-facing titles and headings | 3.5 / 5 | Unique `<title>` per tool and one `h1`. Titles use "free, private", not the keyword people type (compress, jpg). Home has no job headings. |
| Keyboard and screen-reader basics | 3.5 / 5 | Skip link, labels, focus returned, shortcuts. Not verified with a screen reader (the project says so itself). |
| Visual polish | 3.5 / 5 | Restrained, readable, good dark mode, decent contrast tokens. Weak hierarchy on Home (chips, hint text, count line, headings all similar weight). |
| **Overall for "easier than competitors"** | **3 / 5** | A tidy, honest, trustworthy tool library that is not yet a job-first portal. The engine is good; the front door is the gap. |

## 2. Top 20 issues, ranked by impact on ordinary users

Effort: S = under a day, M = 1 to 3 days, L = more than 3 days.

### 1. There is no "compress PDF" (the single most common PDF job) under that name
- Evidence: Home 1280 px, PDF section lists "Optimize PDF (lossless)", described as "Structural optimization: recompresses content streams and removes duplicate or unused objects. Images are never recompressed, so image-heavy PDFs may not shrink." Search "compress pdf" returns exactly one result, that tool. The tool page repeats that it "does not shrink images".
- Why it hurts: a user who wants a smaller PDF for an email will read "lossless", "structural", "content streams" and leave, or run it and get nothing. This is the number-one reason people open competitor sites.
- Fix: rename to "Compress PDF" (keep "lossless" as a sub-label: "Safe compression, no quality loss"), set honest expectations in one line ("Works best on PDFs made from Word or exports. Scans and photos may not shrink") and, in the result, say "Saved 38 percent" or "This file could not be made smaller". If a stronger image-recompress mode is later added, offer it as a second explicit choice.
- Effort: S for rename and copy; L for an actual image-recompress mode (separate licence review per `CLAUDE.md`).

### 2. Home is a catalogue, not a set of jobs; the top jobs are not above the fold
- Evidence: 1280 px: after the headline there are a 2-line paragraph, 2 trust facts, a search box with keyboard hint, 5 category chips, a checkbox and "67 tools" before the first tool card. 360 px: the first card appears about 950 px down; the page is 13,128 px tall (about 17 screens).
- Why it hurts: competitors put "Merge PDF, Split PDF, Compress PDF, PDF to JPG, JPG to PDF" as big tiles in the first screen. Here the user must understand the taxonomy first.
- Fix: add a "What do you want to do?" strip of 8 to 10 job tiles above the fold (see section 5). Keep the full catalogue below.
- Effort: M.

### 3. Tool names do not match the words people type
- Evidence: "PDF to images" (people say "PDF to JPG"), "Images to PDF" (say "JPG to PDF"), "Optimize PDF (lossless)", "Remove image metadata" (say "remove EXIF/GPS"), "Convert image format" (say "PNG to JPG"), "Extract text from PDF" (say "PDF to text/Word"), "Reorder PDF pages".
- Why it hurts: scanning a list for "JPG" finds nothing; search works, but many users scan first. It also hurts search-engine matching.
- Fix: keep the registry IDs, change display names and add a short subtitle: "PDF to JPG / PNG", "JPG, PNG to PDF", "Compress PDF", "Convert image (JPG, PNG, WebP)", "Remove photo location and camera data". Put the alternate names into `keywords` and the card subtitle.
- Effort: S.

### 4. Related tools are the same three for nearly every PDF tool and ignore the user's next step
- Evidence: Merge PDF, Split PDF, Optimize PDF, PDF to images, Protect PDF all show "Crop PDF, Delete PDF pages, Images to PDF" (alphabetical first three). Images to PDF shows "Crop PDF, Delete PDF pages, Merge PDF".
- Why it hurts: after merge, the natural next steps are Compress, Reorder, Add page numbers, Protect. The links are noise and train users to ignore the section.
- Fix: author 3 to 4 related IDs per tool in the registry (e.g. Merge: Reorder, Compress, Protect, Split). Place them in the result panel too (see issue 5).
- Effort: S to M (data entry, plus a test that every related ID exists).

### 5. The result screen is a dead end
- Evidence: Merge PDF result: green box "Done. 2 files merged into 2 pages." plus "Download tiny1-merged.pdf (745 B)" and "Process another file". Nothing else; the file is named after the first input; the page is otherwise empty until Limits.
- Why it hurts: competitors turn the result into a hub (Download, Save elsewhere, "Continue with: Compress / Split / Protect"). Here the user has to scroll to the footer and the related links are poor (issue 4). "Process another file" for a merge is also slightly off ("start again").
- Fix: result panel shows (a) result name that the user can read ("merged.pdf" or "Combined PDF"), (b) size and page count, (c) primary Download, (d) 3 contextual "Next" buttons, (e) "Start over". Offer "Download all as ZIP" wherever several files come out.
- Effort: M.

### 6. Server tools drown the user in repeated disclosure text
- Evidence: Protect PDF 1280 px: the same message appears four times (mode line "Your file is uploaded to the server and deleted after processing", a bordered card "Your PDF and password are uploaded..." (about 90 words), the Privacy and retention section (about 90 words again) and the description sentence). Optimize PDF repeats the "does not shrink images" caveat three times. The description of Protect is 45 words long and wraps over 4 lines.
- Why it hurts: long legal-sounding paragraphs on the tool page make a normal task look risky and slow; nobody reads them, and the one that matters ("this one uploads") is diluted.
- Fix: one short banner above the dropzone ("This tool uploads your file to our server. It is deleted right after you download it, and always within 30 minutes. [Details]"), put the full text behind "Details", and keep the full legal wording only on the Privacy page. Shorten tool descriptions to one sentence; put caveats in the help area under the tool.
- Effort: S.

### 7. Home lists 67 tools, 28 of which are developer utilities, with equal visual weight
- Evidence: category chips "Developer 28"; the card grid places the Developer section last (y about 4,855 px at 768 px) but gives HMAC, Unicode inspector, cron explainer the same card as Merge PDF. Sort is alphabetical within a section, not by usefulness, so "Crop PDF" is the first tile in PDF and "Merge PDF" is fourth.
- Why it hurts: for the target audience (office workers, students, small businesses), the dense developer list and alphabetical ordering make the portal feel like a developer toolbox.
- Fix: order tools by priority within a category (editorial list, not usage numbers), show the top 8 per category with "Show all 15" and render the full list only on the category page or on demand. Consider splitting Developer into "Developer" and "Calculators and converters" (loan, percentage, unit, date) so non-developers find them.
- Effort: M.

### 8. No visible category navigation or "help" in the header
- Evidence: header has only "Tools", "Privacy", "Theme (System)" and, at 360 px, a single "Menu" button. No PDF / Images / Convert menu, no "How it works", no FAQ.
- Why it hurts: from a tool page the only route to another job is the breadcrumb "All tools / PDF" (which goes to a filtered list) or going Home. Competitors offer a mega-menu per task family.
- Fix: header links: PDF tools, Image tools, Spreadsheet tools, Text and developer, Help. On mobile the Menu opens the same list. Make "Tools" mean "All tools".
- Effort: M.

### 9. "Open source" and "no sign-in" are claimed but the proof is missing
- Evidence: Home trust line "Open source (MIT), no sign-in", footer "Open source (MIT)". About page: copyright holder is "provisional: 'OpenTools contributors'", "The source repository link will be added here when a public repository exists". No link anywhere (script check: no link containing github or "source").
- Why it hurts: the claim cannot be checked, which is the opposite of a trust signal; an informed visitor will notice and distrust the other claims.
- Fix: either publish the repo and link it in the footer and About, or reword to "Free, no account" until it is public. Add a one-paragraph "Who runs this and why" (without inventing facts: owner to supply it).
- Effort: S (wording) / depends on release plan (link).

### 10. The first action on a tool page is not obvious on desktop and is a secondary-style button on mobile
- Evidence: dropzone has a dashed box, an upload icon, "Choose PDF files or drop them here" and an outline "Browse files" button (white, thin border). The only filled blue button on the page is the disabled-grey "Merge PDFs" below it. At 360 px "drop" wording remains although there is no drag and drop on phones.
- Why it hurts: the one step every user must take (choose a file) uses the weakest button style; competitors use a large primary "Select PDF files" button.
- Fix: make the Browse button primary and larger ("Select PDF files"); on touch devices change the sentence to "Tap to choose a PDF". Keep the whole zone clickable (already so).
- Effort: S.

### 11. Options appear only after a file is added, and the default option screen is heavy (Split PDF)
- Evidence: Split PDF with 1 file shows "How to split" with four radio options ("One PDF per range (1-3,5 gives two files)", "One PDF with the listed pages", "Every page as its own PDF", "Parts no larger than a size (for example for an email limit)") plus a free-text "Pages" field with the hint 'Page numbers start at 1. "8-" means page 8 to the end.' No page thumbnails.
- Why it hurts: the user has to learn range syntax; competitors let you click pages or give three big choices. Mistyping a range is the main failure.
- Fix: lead with three large choices ("Extract pages", "Split into single pages", "Split by file size"), show a thumbnail strip (pdf.js is already bundled) to click pages, and keep the text field as an advanced option. Same idea for Delete, Rotate and Reorder pages.
- Effort: L for thumbnails; S for relabelling.

### 12. Reordering files uses small Up and Down buttons only
- Evidence: Merge PDF with two files: rows with "Up", "Down", "Remove" buttons; no drag handles, no thumbnail of the PDF's first page (image tools do show a thumbnail).
- Why it hurts: with 5+ files, Up/Down is slow and users cannot tell files apart by name alone. Competitors support drag and drop reordering with previews.
- Fix: add drag handles (keep Up/Down for keyboard), first-page thumbnails for PDFs, and a "Sort by name" shortcut.
- Effort: M.

### 13. Error copy is generic and the recovery line is identical for every error
- Evidence: corrupt file with a Unicode name in Split PDF: "This PDF looks incomplete (it may have been cut off during download)." followed by "Your original files were not changed. Check the input and try again, or choose a different file." Good first sentence. The second line does not change per error, mentions "files" (plural) for a single file, and says "the input".
- Why it hurts: ordinary users do not know what "the input" is; the line reassures but does not help. Also the error box does not say how to open or repair the file.
- Fix: error = what happened + what to do next + (optional) another tool. e.g. "We could not open this PDF. It may be damaged or only partly downloaded. Try downloading it again, or choose a different file." Make the closing line contextual or drop it.
- Effort: S.

### 14. Search gives no explanation for missing capabilities and noisy matches
- Evidence: "pdf to word" returns Protect PDF and Unlock PDF (matching "word"/"password"); "word" returns 6 tools, four unrelated; "zip" returns Split spreadsheet; "resize" lists Crop PDF before Resize images.
- Why it hurts: the user concludes the site might do PDF to Word. Competitors win on such queries; at least say what you do not do.
- Fix: whole-word and prefix matching with weighted fields (name, then keywords, then description); add a "Not available yet: PDF to Word, Word to PDF, compress video... Try ..." note for known-missing popular tasks (a small hard-coded map, no invented data). Keep the existing empty state.
- Effort: S to M.

### 15. Mobile Home is long, and the chips and hint text eat the first screen
- Evidence: 360 px screenshot: heading, 4-line paragraph, 2 facts, search, a keyboard-shortcut hint ("Enter opens the first match; the Down arrow moves into the results."), then chips wrapping over 3 lines, checkbox, "67 tools", then Recently used. First tool card about 950 px down.
- Why it hurts: keyboard hint is irrelevant on a phone; chips and counts take a full screen. Phones are where many "I have a file" visitors arrive.
- Fix: hide the keyboard hint below the `md` breakpoint (or on touch); make the category chips a single horizontally scrolling row; move "Runs in your browser" into a small switch next to the count; show job tiles first (issue 2).
- Effort: S to M.

### 16. Trust and privacy are stated, but not in the user's first-visit language
- Evidence: "Local tools never upload your files" and "Each tool says whether it runs in your browser or on the server." The badge says "Local" or "Server". On the tool page: "Your files stay on this device. Nothing is uploaded." (also shown on text tools such as the JSON formatter, where "files" is the wrong word).
- Why it hurts: "Local" and "Server" are developer terms; "Local" next to a PDF reads as "stored here". The sentence for text tools talks about files.
- Fix: badge text "On your device" and "Uploads to our server" (icon kept); text tools say "Your text stays in this browser tab."; Home trust line: "Your files never leave your device for most tools. 3 tools upload briefly and say so." (the numbers come from the catalogue, not invented).
- Effort: S.

### 17. Tool page is thin above the fold and heavy below it
- Evidence: Merge PDF at 1280 px: title, one-line description, mode line, dropzone, a greyed button, then a "Limits" block (two bullets, one saying "Limits depend on your device memory; very large files may fail in the browser") and "Privacy and retention", which repeats "Runs entirely in your browser. Your files are not uploaded." (the third time on the same page).
- Why it hurts: the page has no "How to" (3 steps) or FAQ, so first-timers and SEO get nothing; instead it has repeated legal text. The skeleton "Loading tool..." box also shows for about a second on each visit.
- Fix: replace the repeated Privacy block with "How it works" (3 steps), 3 to 4 FAQs ("Is my file uploaded?", "Why is my PDF not smaller?") and one collapsed "Limits and privacy" accordion.
- Effort: M.

### 18. The "Processing mode: Local" line and the badge are visually the strongest element on every tool page
- Evidence: a full-width bordered strip with a pill on every page, including calculators and the JSON formatter where it says "Your files stay on this device".
- Why it hurts: it is good the first time; on the tenth tool it is chrome. For text and calculators it is irrelevant.
- Fix: keep the strip on file tools; on text tools show a small inline "Runs in your browser" tag in the title row.
- Effort: S.

### 19. Favourites and Recents push the catalogue down and have no obvious controls
- Evidence: Home at 768 px with 6 recents: the "Recently used" section is about 700 px tall and the PDF catalogue heading starts at y about 1,217 px. Recents use the full card (description, badge, star). Clear is only on the Privacy page ("Clear saved tool history").
- Why it hurts: returning users want a compact list; first-time users never see the benefit. Clearing history needs a visit to Privacy.
- Fix: compact one-line chips ("Merge PDF", "Rotate PDF") limited to 4, a "Clear" link beside the heading, and a Favourites row only when there is at least one favourite.
- Effort: S.

### 20. Footer and About do not help people decide to trust or return
- Evidence: footer: "Open source (MIT). Hosting has real costs; core features need no account or API key." plus Privacy, About and licences, Keyboard shortcuts. No contact or feedback link, no "Report a problem", no category links, no FAQ. About is mostly a table of libraries.
- Why it hurts: when something fails the user has nowhere to go; the library table is for developers.
- Fix: footer with 3 short columns (Tools, Help: FAQ and Report a problem, About: Privacy, Licences, Source). Move the library table to a collapsed "Licences" section on About and put a plain-language "Why this exists" paragraph first.
- Effort: S to M.

## 3. The eight common jobs: clicks and decisions (as built today)

Counted from the Home page for a visitor with a file ready. "Decisions" = choices that need thought, beyond choosing the file.

| Job | Find tool | Steps to download | Decisions | Notes |
| --- | --- | --- | --- | --- |
| Merge PDF | Search "merge" or scan PDF list (4th card) | choose files, optionally reorder, click "Merge N PDFs", click Download = 3 or 4 clicks (verified) | order only | Clean. Reorder is Up/Down only. Output name uses first input name. |
| Compress PDF | Search "compress" gives "Optimize PDF (lossless)" | choose file, click run, wait for upload, download | 0, but outcome is uncertain | Wrong name for the job; server upload; may not shrink anything (issue 1). |
| Split PDF | 14th PDF card or search | choose file, pick one of 4 modes, type page ranges, click Split, download | 2 plus range syntax | Highest cognitive load of the eight (issue 11). |
| PDF to JPG | search "jpg" returns two tools; the PDF one is called "PDF to images" | choose file, choose format (PNG/JPEG), run, download | format, maybe pages and quality | Name mismatch (issue 3). Not run to the end in this audit. |
| JPG to PDF | "Images to PDF" | choose images, order, "Create PDF", download | order | Fine. Not run to the end in this audit. |
| Compress image | "Compress images" | choose, set format and quality (default 75), click, download | quality slider and format (defaults are fine) | Verified: result table "17.8 KB to 7.8 KB" with Download. Good. |
| Convert image | "Convert image format" | choose, pick target format, click, download | target format | Title does not say "to JPG/PNG". Not run to the end. |
| Protect or Unlock PDF | PDF list (11th and 15th cards) | choose file, type password twice (Protect), several permission checkboxes, "Upload and protect", download | password, 4 permission toggles, Advanced | Longest page (about 4 times repeated disclosure); the permissions are decisions most users do not need (issue 6). Read only, not run. |

Observation: the local tools are not slow or complicated; the cost is in finding them and in extra text. A job-first Home would cut the "find" step to one click for all eight.

## 4. Quick wins under one day each

1. Rename display names (issue 3) and add the alternate wording to `keywords` and card subtitles.
2. Rename "Optimize PDF (lossless)" to "Compress PDF" and rewrite its description (issue 1).
3. Make "Browse files" a primary button; label "Select PDF files"; touch devices say "Tap to choose" (issue 10).
4. Hide the keyboard hint under the search box on small screens (issue 15).
5. Replace "Local/Server" badge text with "On your device / Uploads to our server" (issue 16).
6. Collapse the repeated server disclosure into one banner plus a "Details" toggle (issue 6).
7. Hand-pick 3 to 4 related tools per tool (issue 4).
8. Make Recents compact, limit to 4, add a Clear link (issue 19).
9. Replace the generic error recovery line with a specific one per error type (issue 13).
10. Fix "files" wording on text/calculator tools ("Your text stays in this browser tab") (issue 16).
11. Give the merged file a clear name ("merged.pdf") and show page count and size in the result.
12. Page titles: "Compress PDF online, free, no sign-up | OpenTools" style (keyword first), 60 characters max as today.
13. Either link the source repository or soften "Open source" (issue 9).
14. Add a "Not available yet" note to search for pdf to word, word to pdf, etc.

## 5. Proposed Home redesign (in words)

Goal: a first-time visitor sees what they can do and does it in one click; a returning visitor sees their own tools; the full catalogue is still there.

Above the fold (desktop and 360 px):
1. Header: logo, links PDF, Images, Spreadsheets, Text and developer, Help, theme toggle. Mobile: logo + Menu.
2. Hero, 2 lines max. Headline names the outcome: "Fix a PDF or image in seconds. Free, no sign-up." One sentence: "Most tools run in your browser, so your files never leave your device." No third sentence.
3. One search field with the example placeholder ("compress pdf, jpg to pdf, merge") and no keyboard hint on touch screens.
4. "Popular jobs" tile grid, 8 to 10 large tiles with a plain icon and a verb-first label: Merge PDF, Split PDF, Compress PDF, PDF to JPG, JPG to PDF, Compress image, Convert image, Protect PDF, Unlock PDF, Rotate PDF. The list is editorial (chosen by the maintainers), not usage data, and the heading should be "Common jobs", not "most popular", until real usage exists. Each tile carries a small "On your device" or "Uploads to our server" tag.
5. A thin trust row under the tiles: "No account", "No watermark", "Files stay on your device for 64 of 67 tools", "Source code" (only when a link exists).

Below the fold:
6. "Your tools" (only for returning visitors): up to 4 compact chips from Favourites and Recents with a Clear link.
7. "Browse by category": four large category cards (PDF, Images, Spreadsheets and data, Text and calculators and developer) each with the count and the top 4 tools listed; the category opens a dedicated page with the full alphabetical list and a filter. Developer tools sit last and are visibly secondary.
8. "Why OpenTools": three short columns (Private by design, Free without limits you notice, Honest about limits) linking to Privacy.
9. Footer (see issue 20).

Behaviour: search results replace the tiles inline; the "Runs in your browser" filter becomes a small toggle beside the result count; empty search suggests the three nearest tools and the "Not available yet" note.

What to avoid: carousels, testimonials, invented counts of users or files processed, promotional banners.

## 6. Proposed standard tool-page template

Same order on every tool; sections the tool does not need are omitted rather than shown empty.

1. Breadcrumb (All tools / Category).
2. Title row: `h1` with the job name ("Merge PDF"), favourite star, small mode tag ("On your device" or "Uploads to our server").
3. One-sentence description (max 20 words; no technical terms).
4. Server-tool banner (only for server tools): 2 sentences + "Details".
5. Workspace, always in 3 visible stages:
   - Stage 1 "Add your files": dropzone with a primary "Select ... files" button, accepted formats, size limit in the same line.
   - Stage 2 "Options" (only if needed): defaults pre-selected, advanced options collapsed. Primary action button has a verb and the count ("Merge 3 PDFs").
   - Stage 3 "Result": file name, before/after size or page count, primary Download, "Download all (ZIP)" when several, 3 contextual next-step buttons, "Start over".
6. Progress: percentage or "Step 2 of 3" text with a Cancel button for anything longer than 2 seconds; server tools show "Uploading", "Processing", "Preparing download".
7. "How it works" in 3 steps (collapsed on mobile).
8. FAQ with 3 to 4 questions specific to the tool.
9. "Limits and privacy" accordion (collapsed): the facts as a short list, one place only.
10. Related tools: 3 to 4 hand-picked links, each with a one-line reason ("Make it smaller before emailing").

Rules: one primary button per stage; errors appear next to the action that failed, include next steps, and keep focus on the message; no more than one disclosure per page; mobile has the Download action reachable without scrolling (already true).

## 7. Copy rewrites for the worst texts

Words are suggestions; the maintainers should check them against what the tools actually do.

| Where | Current | Proposed |
| --- | --- | --- |
| Optimize PDF name | "Optimize PDF (lossless)" | "Compress PDF" |
| Optimize PDF description | "Structural optimization: recompresses content streams and removes duplicate or unused objects. Images are never recompressed, so image-heavy PDFs may not shrink." | "Make a PDF smaller without losing quality. Works best on PDFs saved from Word or other apps; scans and photo-heavy files may stay about the same size." |
| Protect PDF description | "Adds a password that is required to open the PDF, using AES-256 encryption. Optional print, copy and edit restrictions are requests that some PDF programs ignore; only the open password protects the contents. A forgotten password cannot be recovered." | "Lock a PDF with a password. Anyone who opens it will need the password. We cannot recover it if you forget it." (move the print/copy caveat next to the permission toggles) |
| Unlock PDF description | "Saves a copy of a PDF without its password. You must know the current password; this tool cannot find, guess or recover passwords. Files that open without a password but have usage restrictions can be saved without those restrictions." | "Remove the password from a PDF you already have the password for. This tool cannot guess or recover passwords." |
| Server banner (Protect) | "Your PDF and password are uploaded ... [90 words]" | "This tool uploads your PDF and password to our server over an encrypted connection. They are deleted as soon as you download the result, and always within 30 minutes. We do not log them. [Details]" |
| Local mode line | "Your files stay on this device. Nothing is uploaded." | Files: "Your files stay on your device. Nothing is uploaded." Text tools: "Your text stays in this browser tab." |
| Home headline | "Free, private online tools" | "Fix a PDF or image in seconds. Free, no sign-up." |
| Home intro | "PDF, image, spreadsheet, text and developer tools. No account, no watermark. Each tool says whether it runs in your browser or on the server." | "Merge, split, compress and convert files. Most tools run in your browser, so your files stay on your device." |
| Search hint | "Press / to jump to search. Enter opens the first match; the Down arrow moves into the results." | Desktop only: "Tip: press / to search." Hidden on touch screens. |
| Dropzone | "Choose PDF files or drop them here" with "Browse files" | Desktop: "Drop PDF files here" + primary button "Select PDF files". Phone: button "Choose PDF files". |
| Merge helper | "Add two or more. You can reorder them below." | "Add at least two PDFs. Drag to change the order." |
| Merge result | "Done. 2 files merged into 2 pages." | "Your PDF is ready: 2 files combined, 2 pages." |
| Result secondary button | "Process another file" | "Start over" (or "Merge more files" per tool) |
| Generic recovery | "Your original files were not changed. Check the input and try again, or choose a different file." | Per error. Corrupt PDF: "We could not open this PDF. It may be damaged or only partly downloaded. Try downloading it again, or choose a different file." Too large: "This file is 140 MB; the limit is 100 MB. Try Compress PDF first." |
| Split option | "One PDF per range (1-3,5 gives two files)" | "Make a separate PDF for each range. Example: 1-3, 5 makes two files." |
| Split option | "Parts no larger than a size (for example for an email limit)" | "Split into parts of a maximum size (for example, to fit an email)." |
| Limits note | "Limits depend on your device memory; very large files may fail in the browser." | "Large files (over about 100 MB) may be slow or fail on phones and older computers." (only if that is measured; otherwise keep the existing wording) |
| Mode badge | "Local" / "Server" | "On your device" / "Uploads to our server" |
| Footer | "Open source (MIT). Hosting has real costs; core features need no account or API key." | "Free to use, no account needed. Open source (MIT licence)." plus a Source link when public. Keep the hosting-cost statement on About. |

## 8. What is already good and should be kept

- The overall tone: calm, restrained, readable; 16 px base text, good line length, clean white and blue palette, no pop-ups, ads or sign-up walls.
- Honest capability statements (lossless optimization, password caveats, AES-256 note, "cannot recover a forgotten password"). The wording needs trimming, but the honesty is a differentiator.
- Clear mode distinction with an icon and text (not only colour), and server uploads are never silent ("Nothing is uploaded until you press the button").
- Local processing for 64 of 67 tools; the Privacy page is generated from the catalogue and lists what is stored (three localStorage keys) and what is not done (no analytics, no third-party requests).
- Search works well on common words (jpg, merge, shrink, ocr, qr) and is URL-addressable (`?q=`); `/` shortcut and keyboard result walking.
- Whole-card hit targets, 44 px controls, visible focus, skip link, labelled controls, focus handling after routes and after "Process another file", reduced-motion support.
- Dark mode is polished and consistent (checked on Split PDF at 360 px: borders, error box, badge and dropzone all keep contrast) and respects the system setting.
- Image tools show a thumbnail and a before/after size table; compress keeps the original if the result would be bigger; EXIF removal is explained.
- No horizontal overflow at 360 px (`scrollWidth` 360 measured on Home); sticky bottom action bar on phones keeps Download reachable.
- Per-tool `<title>` and meta description, one `h1` per page, 404 page with search and a link back.
- Error tone: "Your original files were not changed" is reassuring and the first error sentence was specific for the corrupt PDF test.
- No invented statistics anywhere on the site, and the project's own docs list what has not been verified (screen-reader pass, Firefox/Safari).

## 9. Suggested order of work

1. Same-day copy and naming pass (quick wins 1 to 3, 5, 6, 9, 10, 13). No layout change; biggest comprehension gain per hour.
2. Job-tile strip on Home plus hand-picked related tools and a result "Next" row (issues 2, 4, 5).
3. Header category menu, compact Recents, mobile Home trimming (issues 8, 15, 19).
4. Tool-page template (issues 6, 17, 18) with How it works and FAQ.
5. Page-thumbnail interactions for Split, Delete, Rotate, Reorder, Merge (issues 11, 12). Largest effort; do last.
6. Run the planned screen-reader, Firefox/Safari and real-phone passes from `docs/ACCESSIBILITY.md` before claiming conformance; this audit did not do them.
7. After a few weeks of real use, review whether the "Common jobs" list matches how people actually use the site, but only if privacy-respecting measurement is added (the site currently has no analytics, by design), otherwise keep it editorial.
