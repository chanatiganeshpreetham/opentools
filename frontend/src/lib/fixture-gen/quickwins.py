"""Generates the oracle fixtures for the quick-win tools from the Python standard library.

Run from the repository root:  python frontend/src/lib/fixture-gen/quickwins.py
The Python code here is written independently of the TypeScript it checks (different
algorithms where practical), so agreement between the two is meaningful evidence.
Needs only Python 3.9+ (zoneinfo, with the tzdata package on Windows).
"""
import base64
import binascii
import codecs
import csv
import datetime as dt
import importlib.metadata
import io
import json
import random
import re
import sqlite3
import unicodedata
import urllib.parse
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]


def save(rel: str, data: object) -> None:
    p = ROOT / rel
    p.write_text(json.dumps(data, ensure_ascii=False, indent=None, separators=(",", ":")) + "\n", encoding="utf-8")
    print(rel, p.stat().st_size)


# ------------------------------------------------------------------ text encodings
SAMPLES = ["Hello", "Hello, World!", "café", "日本語", "😀 emoji", "a\nb\tc", "ÿ", "~", " ", "The quick brown fox 0123456789", "Ω≈ç√∫", "\u0000\u007f"]
hexbin = [{"text": s, "hex": s.encode().hex(" "), "bin": " ".join(format(b, "08b") for b in s.encode()), "b2a": binascii.hexlify(s.encode()).decode()} for s in SAMPLES]

# ------------------------------------------------------------------ caesar / rot13
def py_caesar(s: str, k: int) -> str:
    low = "abcdefghijklmnopqrstuvwxyz"
    up = low.upper()
    table = str.maketrans(low + up, low[k:] + low[:k] + up[k:] + up[:k])
    return s.translate(table)

caesar = []
rnd = random.Random(1)
words = ["Hello, World!", "The quick brown fox jumps over the lazy dog.", "ABCxyz", "café ñ 123", "Zz Aa", "Attack at dawn!", "日本語 abc"]
for w in words:
    for k in range(0, 26):
        caesar.append([w, k, py_caesar(w, k)])
rot13 = [[w, codecs.encode(w, "rot13")] for w in words]

# ------------------------------------------------------------------ roman numerals
def py_roman(n: int) -> str:
    out = ""
    digits = [(n // 1000, "M", "", ""), ((n // 100) % 10, "C", "D", "M"), ((n // 10) % 10, "X", "L", "C"), (n % 10, "I", "V", "X")]
    for d, one, five, ten in digits:
        if one == "M":
            out += "M" * d
        elif d < 4:
            out += one * d
        elif d == 4:
            out += one + five
        elif d < 9:
            out += five + one * (d - 5)
        else:
            out += one + ten
    return out

roman = [py_roman(n) for n in range(1, 4000)]
roman_invalid = ["", "IIII", "VX", "IC", "IL", "XM", "MMMM", "VV", "LL", "DD", "IIX", "XXXX", "CCCC", "VIV", "IXI", "MCMM", "ABC", "I I", "XIIII", "LXXXX", "DM", "CMC", "MMMCMXCIXI"]
for bad in roman_invalid:
    if bad:
        assert bad not in roman

# ------------------------------------------------------------------ number to words (independent implementation)
UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENW = {2: "twenty", 3: "thirty", 4: "forty", 5: "fifty", 6: "sixty", 7: "seventy", 8: "eighty", 9: "ninety"}
BIGS = ["", " thousand", " million", " billion", " trillion", " quadrillion", " quintillion", " sextillion"]

def under_hundred(n: int) -> str:
    if n < 20:
        return UNITS[n]
    t, u = divmod(n, 10)
    return TENW[t] + ("-" + UNITS[u] if u else "")

def under_thousand(n: int, uk: bool, tail_and: bool) -> str:
    h, r = divmod(n, 100)
    if h == 0:
        return ("and " if uk and tail_and else "") + under_hundred(r)
    s = UNITS[h] + " hundred"
    if r:
        s += (" and " if uk else " ") + under_hundred(r)
    return s

def py_words(n: int, uk: bool = False) -> str:
    if n == 0:
        return "zero"
    if n < 0:
        return "minus " + py_words(-n, uk)
    chunks = []
    m = n
    while m:
        chunks.append(m % 1000)
        m //= 1000
    out = []
    for idx in range(len(chunks) - 1, -1, -1):
        c = chunks[idx]
        if c:
            out.append(under_thousand(c, uk, idx == 0 and len(chunks) > 1) + BIGS[idx])
    return " ".join(out)

IRR = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}

def py_ordinal(n: int, uk: bool = False) -> str:
    w = py_words(n, uk)
    m = re.match(r"^(.*?)([a-z]+)$", w)
    head, last = m.group(1), m.group(2)
    if last in IRR:
        last = IRR[last]
    elif last.endswith("y"):
        last = last[:-1] + "ieth"
    else:
        last += "th"
    return head + last

nums = list(range(0, 130)) + [199, 200, 201, 999, 1000, 1001, 1010, 1100, 1101, 1999, 2000, 2024, 10000, 12345, 100000, 100001, 101000, 999999, 1000000, 1000001, 1001000, 1100005, 1150000, 2000000000, 123456789, 1000000000000, 10**18, 10**21 - 1, 10**21, 90000000000000000000, 10**24 - 1]
words_cases = []
for n in nums:
    for neg in (False,) if n == 0 else (False, True):
        v = -n if neg else n
        words_cases.append({"n": str(v), "us": py_words(v), "uk": py_words(v, True), "ord": py_ordinal(v), "ordUk": py_ordinal(v, True)})

# ------------------------------------------------------------------ slug
SPECIAL = {"ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ð": "d", "þ": "th", "ł": "l", "ı": "i", "&": " and "}

def py_slug(s: str, sep: str = "-", ascii_only: bool = True) -> str:
    s = s.lower()
    for ch in "'’‘ʼ`´":
        s = s.replace(ch, "")
    if ascii_only:
        s = "".join(SPECIAL.get(c, c) for c in s)
        s = unicodedata.normalize("NFKD", s)
        s = "".join(c for c in s if not unicodedata.category(c).startswith("M"))
        parts = re.split(r"[^a-z0-9]+", s)
    else:
        s = unicodedata.normalize("NFKC", s)
        parts = [p for p in re.split(r"[^\w]+|_+", s)]
    return sep.join(p for p in parts if p)

slug_in = ["Hello World", "  Hello,   World!  ", "Crème Brûlée à la façon", "Straße & Maße", "Ærøskøbing Œuvre", "Don't Stop — it's 100% fun", "ＦＵＬＬ ｗｉｄｔｈ 123", "ﬁnancial ﬂow", "x²+y²", "Łódź Đà Nẵng Þór", "---a--b---", "snake_case and kebab-case", "Ça va?", "Tab\tand\nnewline", "2024-12-31 Report (final).pdf", "Ünïcödé", "Привет мир", "日本語"]
slugs = []
for s in slug_in:
    for sep in ("-", "_", ""):
        slugs.append({"in": s, "sep": sep, "ascii": py_slug(s, sep, True)})
slugs_unicode = [{"in": s, "sep": "-", "out": py_slug(s, "-", False)} for s in ["Привет мир", "日本語 テキスト", "Crème Brûlée", "Hello World 123", "½ cup – sugar", "ＦＵＬＬ ｗｉｄｔｈ"]]

# ------------------------------------------------------------------ escapes
esc_samples = ["plain", 'say "hi"', "back\\slash", "line1\nline2\r\nline3", "tab\there", "café 日本語 😀", "it's", "a,b;c", "", "\u0001\u001f", "x'y''z", "  spaces  ", "quote\"and,comma"]
json_cases = [{"in": s, "out": json.dumps(s, ensure_ascii=False)[1:-1], "ascii": json.dumps(s, ensure_ascii=True)[1:-1]} for s in esc_samples]
def py_csv(field: str, delim: str) -> str:
    buf = io.StringIO()
    csv.writer(buf, delimiter=delim, lineterminator="").writerow([field])
    return buf.getvalue()
csv_cases = []
for s in esc_samples:
    for d in (",", ";", "\t"):
        if s == "":
            continue  # csv.writer writes "" as a quoted pair for a lone empty field; excluded on purpose
        enc = py_csv(s, d)
        back = next(csv.reader(io.StringIO(enc, newline=""), delimiter=d))[0]
        assert back == s, (s, enc, back)
        csv_cases.append({"in": s, "delim": d, "out": enc})
sql_cases = []
con = sqlite3.connect(":memory:")
for s in esc_samples:
    if "\0" in s:
        continue
    lit = "'" + s.replace("'", "''") + "'"
    got = con.execute("SELECT " + lit).fetchone()[0]
    assert got == s
    sql_cases.append({"in": s, "out": lit})

# ------------------------------------------------------------------ lorem: mulberry32 in Python
def mulberry(seed: int):
    a = seed & 0xFFFFFFFF
    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt
rng = []
for seed in (0, 1, 42, 123456789, 4294967295):
    g = mulberry(seed)
    rng.append({"seed": seed, "values": [g() for _ in range(12)]})

# ------------------------------------------------------------------ morse (re-typed from ITU-R M.1677-1)
MORSE_TXT = """A .- B -... C -.-. D -.. E . F ..-. G --. H .... I .. J .--- K -.- L .-.. M -- N -. O --- P .--. Q --.- R .-. S ... T - U ..- V ...- W .-- X -..- Y -.-- Z --..
0 ----- 1 .---- 2 ..--- 3 ...-- 4 ....- 5 ..... 6 -.... 7 --... 8 ---.. 9 ----.
. .-.-.- , --..-- : ---... ? ..--.. ' .----. - -....- / -..-. ( -.--.- ) -.--.- " .-..-. @ .--.-. = -...-"""
tok = MORSE_TXT.split()
morse_table = dict(zip(tok[0::2], tok[1::2]))
assert len(morse_table) == 26 + 10 + 12
morse_cases = []
for s in ["SOS", "hello world", "Call 911.", "What's up?", "a/b (c) = d", 'say "x"', "me@example.com", "  spaced   out  "]:
    words_ = s.upper().split()
    morse_cases.append({"in": s, "out": " / ".join(" ".join(morse_table[c] for c in w) for w in words_)})

save("text/quickwin.fixtures.json", {
    "hexbin": hexbin, "caesar": caesar, "rot13": rot13, "roman": roman, "romanInvalid": roman_invalid,
    "words": words_cases, "slugs": slugs, "slugsUnicode": slugs_unicode, "json": json_cases, "csv": csv_cases,
    "sql": sql_cases, "rng": rng, "morseTable": morse_table, "morse": morse_cases,
})

# ------------------------------------------------------------------ money (Decimal / Fraction)
def cents(x: Decimal) -> Decimal:
    return x.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

def fmt(x: Decimal) -> str:
    return f"{x:,.2f}"

r = random.Random(7)
def rdec(lo, hi, places=2):
    return Decimal(r.randint(int(lo * 10**places), int(hi * 10**places))) / Decimal(10**places)

disc = []
for _ in range(300):
    price = rdec(0, 5000)
    pcts = [rdec(0, 100, r.choice([0, 1, 2])) for _ in range(r.choice([1, 1, 2]))]
    tax = r.choice([None, rdec(0, 30, 1), Decimal("20"), Decimal("8.875")])
    original = cents(price)
    cur = original
    steps = []
    for p in pcts:
        amt = cents(cur * p / 100)
        cur = cur - amt
        steps.append([str(p), fmt(amt), fmt(cur)])
    res = {"price": str(price), "pcts": [str(p) for p in pcts], "tax": None if tax is None else str(tax),
           "original": fmt(original), "steps": steps, "sale": fmt(cur), "saved": fmt(original - cur)}
    if tax is not None:
        t = cents(cur * tax / 100)
        res["taxAmt"] = fmt(t)
        res["total"] = fmt(cur + t)
    disc.append(res)
back = []
for _ in range(150):
    sale = rdec(0.01, 3000)
    p = rdec(0, 99.99)
    sale_c = cents(sale)
    orig = cents(sale_c / (1 - p / 100))
    back.append({"sale": str(sale), "pct": str(p), "original": fmt(orig), "saved": fmt(orig - sale_c)})

tips = []
for _ in range(300):
    bill = rdec(0, 2000)
    pct = rdec(0, 40, r.choice([0, 1]))
    n = r.choice([1, 2, 3, 4, 5, 6, 7, 8, 12, 17])
    b = cents(bill)
    tip = cents(b * pct / 100)
    total = b + tip
    total_c = int(total * 100)
    low, extra = divmod(total_c, n)
    tips.append({"bill": str(bill), "pct": str(pct), "n": n, "tip": fmt(tip), "total": fmt(total),
                 "share": fmt(Decimal(low) / 100), "high": None if extra == 0 else fmt(Decimal(low + 1) / 100), "extra": extra})

def band(v: Fraction) -> str:
    if v < 16: return "Underweight (severe thinness)"
    if v < 17: return "Underweight (moderate thinness)"
    if v < Fraction(37, 2): return "Underweight (mild thinness)"
    if v < 25: return "Normal range"
    if v < 30: return "Overweight (pre-obese)"
    if v < 35: return "Obesity class I"
    if v < 40: return "Obesity class II"
    return "Obesity class III"

def round1(f: Fraction) -> str:
    # exact half-up to 1 decimal using integers
    q = (f.numerator * 20 + f.denominator) // (2 * f.denominator)
    return f"{q // 10}.{q % 10}"

bmi = []
for _ in range(300):
    if r.random() < 0.5:
        kg = Fraction(r.randint(300, 2500), 10)
        cm = Fraction(r.randint(1000, 2200), 10)
        m = cm / 100
        v = kg / (m * m)
        bmi.append({"system": "metric", "weight": str(float(kg)), "height": str(float(cm)), "bmi": round1(v), "cat": band(v),
                    "lo": round1(Fraction(185, 10) * m * m), "hi": round1(25 * m * m), "unit": "kg"})
    else:
        lb = Fraction(r.randint(800, 5000), 10)
        ft = r.randint(3, 7)
        inch = Fraction(r.randint(0, 119), 10)
        kg = lb * Fraction(45359237, 100000000)
        m = (ft * 12 + inch) * Fraction(254, 10000)
        v = kg / (m * m)
        bmi.append({"system": "imperial", "weight": str(float(lb)), "feet": str(ft), "inches": str(float(inch)), "bmi": round1(v), "cat": band(v),
                    "lo": round1(Fraction(185, 10) * m * m / Fraction(45359237, 100000000)),
                    "hi": round1(25 * m * m / Fraction(45359237, 100000000)), "unit": "lb"})
# exact boundary cases: BMI exactly 18.5, 25, 30 at 2 m height => kg = 74, 100, 120
for kg, name in ((64, 16), (68, 17), (74, 18.5), (100, 25), (120, 30), (140, 35), (160, 40), (73.9, None)):
    v = Fraction(str(kg)) / 4
    bmi.append({"system": "metric", "weight": str(kg), "height": "200", "bmi": round1(v), "cat": band(v), "lo": round1(Fraction(185, 10) * 4), "hi": round1(Fraction(25 * 4)), "unit": "kg"})
save("dev/money.fixtures.json", {"discount": disc, "original": back, "tip": tips, "bmi": bmi})

# ------------------------------------------------------------------ time zones (zoneinfo)
UTC = ZoneInfo("UTC")
ZONES = ["America/New_York", "Europe/London", "Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Auckland", "America/Sao_Paulo", "Asia/Tokyo", "UTC", "Europe/Berlin", "America/Los_Angeles", "Pacific/Chatham", "Australia/Sydney", "Asia/Kathmandu", "Pacific/Apia"]
TARGETS = ["UTC", "America/New_York", "Asia/Kolkata", "Australia/Sydney", "Europe/London", "Asia/Kathmandu"]

def classify(naive: dt.datetime, zone: str):
    z = ZoneInfo(zone)
    a = naive.replace(tzinfo=z, fold=0)
    b = naive.replace(tzinfo=z, fold=1)
    ua = a.astimezone(UTC)
    ub = b.astimezone(UTC)
    if a.utcoffset() != b.utcoffset():
        # distinguish gap vs fold: in a fold both instants round-trip to the same wall time
        if ua.astimezone(z).replace(tzinfo=None) == naive and ub.astimezone(z).replace(tzinfo=None) == naive:
            return "ambiguous", sorted([ua, ub])
        return "gap", [ua]
    return "ok", [ua]

def transitions(zone: str, year: int):
    z = ZoneInfo(zone)
    t = dt.datetime(year, 1, 1, tzinfo=UTC)
    out = []
    prev = t.astimezone(z).utcoffset()
    end = dt.datetime(year + 1, 1, 1, tzinfo=UTC)
    while t < end:
        t2 = t + dt.timedelta(hours=1)
        off = t2.astimezone(z).utcoffset()
        if off != prev:
            out.append(t2.astimezone(z).replace(tzinfo=None))
            prev = off
        t = t2
    return out

def offtxt(d: dt.datetime) -> str:
    o = d.utcoffset()
    mins = int(o.total_seconds() // 60)
    s = "-" if mins < 0 else "+"
    mins = abs(mins)
    return f"{s}{mins // 60:02d}:{mins % 60:02d}"

tzcases = []
r2 = random.Random(11)
for zone in ZONES:
    walls = []
    for y in (2024, 2025, 2026):
        for tr in transitions(zone, y):
            for k in range(-8, 9):
                walls.append(tr + dt.timedelta(minutes=30 * k))
    for _ in range(25):
        walls.append(dt.datetime(2024, 1, 1) + dt.timedelta(minutes=15 * r2.randint(0, 4 * 24 * 900)))
    seen = set()
    for w in walls:
        w = w.replace(second=0, microsecond=0)
        if w in seen:
            continue
        seen.add(w)
        kind, ep = classify(w, zone)
        rows = []
        src = ep[0].astimezone(ZoneInfo(zone))
        for tz in TARGETS:
            loc = ep[0].astimezone(ZoneInfo(tz))
            rows.append([tz, loc.strftime("%Y-%m-%d %H:%M"), offtxt(loc), (loc.date() - src.date()).days])
        tzcases.append({"zone": zone, "date": w.strftime("%Y-%m-%d"), "time": w.strftime("%H:%M"), "kind": kind,
                        "epochs": [int(e.timestamp()) for e in ep], "rows": rows})
oks = [c for c in tzcases if c["kind"] == "ok"]
r2.shuffle(oks)
tzcases = [c for c in tzcases if c["kind"] != "ok"] + oks[:260]
print("tz cases", len(tzcases), {k: sum(1 for c in tzcases if c["kind"] == k) for k in ("ok", "ambiguous", "gap")})
save("dev/timezone.fixtures.json", {"tzdata": importlib.metadata.version("tzdata"), "targets": TARGETS, "cases": tzcases})

# ------------------------------------------------------------------ data URIs
r3 = random.Random(5)
datauri = []
SIGS = {"image/png": bytes.fromhex("89504e470d0a1a0a"), "image/jpeg": bytes.fromhex("ffd8ffe0"), "image/gif": b"GIF89a", "image/webp": b"RIFF\x10\x00\x00\x00WEBP", "image/bmp": b"BM" + bytes(24)}
for mime, sig in SIGS.items():
    for n in (0, 1, 2, 3, 4, 10, 57, 58, 59, 100, 255, 1000):
        raw = sig + bytes(r3.randrange(256) for _ in range(n))
        datauri.append({"mime": mime, "hex": raw.hex(), "b64": base64.b64encode(raw).decode(), "pct": urllib.parse.quote_from_bytes(raw, safe="")})
save("image/datauri.fixtures.json", {"cases": datauri})

# ------------------------------------------------------------------ mailto / sms encodings (urllib oracle)
enc_in = ["Hello World", "a&b=c", "100% sure", "line1\nline2", "café 日本語 😀", "plus+sign", "!'()*~._-", "semi;colon,comma", "#hash?q", "tab\there", "", "x y  z"]
def py_hf(s: str) -> str:
    s = s.replace("\r\n", "\n").replace("\r", "\n").replace("\n", "\r\n")
    return urllib.parse.quote(s, safe="!'()*")
save("qr/presets.fixtures.json", {"enc": [{"in": s, "out": py_hf(s)} for s in enc_in]})

# ------------------------------------------------------------------ PDF compare: LCS length by classic DP
def lcs_len(a, b):
    prev = [0] * (len(b) + 1)
    for x in a:
        cur = [0]
        for j, y in enumerate(b):
            cur.append(prev[j] + 1 if x == y else max(prev[j + 1], cur[j]))
        prev = cur
    return prev[-1]

r4 = random.Random(21)
vocab = ["alpha beta", "gamma", "Invoice 1001", "Total: 40.00", "delta epsilon zeta", "Page footer", "eta", "theta iota"]
lcs_cases = []
for _ in range(120):
    a = [r4.choice(vocab) + (" " + str(r4.randint(0, 3)) if r4.random() < 0.5 else "") for _ in range(r4.randint(0, 40))]
    b = list(a)
    for _ in range(r4.randint(0, 10)):
        op = r4.choice("ids")
        if op == "i" or not b:
            b.insert(r4.randint(0, len(b)), r4.choice(vocab) + " new")
        elif op == "d":
            b.pop(r4.randrange(len(b)))
        else:
            b[r4.randrange(len(b))] = r4.choice(vocab)
    pa = sorted(r4.randint(1, 5) for _ in a)
    pb = sorted(r4.randint(1, 5) for _ in b)
    lcs_cases.append({"a": a, "b": b, "pagesA": pa, "pagesB": pb, "lcs": lcs_len(a, b)})
save("pdf/compare.fixtures.json", {"lcs": lcs_cases})
