"""Protect (add a password) and unlock (remove a password) PDFs with qpdf.

Flow: validate -> per-job directory -> classify the input -> run qpdf -> verify the output with
qpdf -> read -> delete the job directory (always). Passwords reach qpdf only through 0600 files in
the job directory (``@argsfile`` for --encrypt, ``--password-file`` for opening), never as
arguments, and the files are overwritten and removed as soon as qpdf is done. One password is tried
per request; this module never guesses. qpdf's own messages are classified internally and never
returned.
"""

import secrets
from dataclasses import dataclass
from pathlib import Path

from app.core.config import Settings
from app.core.errors import (
    AlreadyEncryptedError,
    LimitExceededError,
    NotEncryptedError,
    PasswordRequiredError,
    ProcessingError,
    UnsupportedEncryptionError,
    ValidationError,
    WrongPasswordError,
)
from app.storage.jobs import JobStorage
from app.tools.qpdf import Qpdf, shred
from app.validation.files import validate_upload

MAX_PROTECT_PASSWORD_BYTES = (
    127  # AES-256 (R6) uses at most 127 bytes; longer is rejected, never cut
)
MAX_UNLOCK_PASSWORD_BYTES = 256  # generous: other tools may have accepted longer ones
_DAMAGED = "The PDF could not be processed. It may be damaged."
_OK_CODES = (0, 3)  # qpdf: 0 = success, 3 = success with warnings


@dataclass(frozen=True)
class ProtectOptions:
    user_password: str
    owner_password: str | None = None
    allow_print: bool = True
    allow_copy: bool = True
    allow_modify: bool = True
    allow_annotate: bool = True


def decode_password(raw: bytes, *, max_bytes: int) -> str:
    """UTF-8 text without control characters (they cannot be passed safely in qpdf's files)."""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise ValidationError("The password must be valid UTF-8 text.") from None
    if len(raw) > max_bytes:
        raise ValidationError(f"The password is too long (at most {max_bytes} bytes).")
    if any(ord(c) < 0x20 or ord(c) == 0x7F for c in text):
        raise ValidationError("The password must not contain control or line-break characters.")
    return text


def check_protect_password(text: str) -> None:
    """Extra limits for a password written into qpdf's option file (see docs/ARCHITECTURE.md)."""
    if text != text.strip() or text[:1] in ("-", "@", "#"):
        raise ValidationError(
            "The password must not start with '-', '@' or '#', or start or end with a space."
        )


class PdfLockService:
    def __init__(self, settings: Settings, storage: JobStorage) -> None:
        self.settings = settings
        self.storage = storage

    # -- shared helpers -------------------------------------------------------------------------

    def _validated(self, pdf: bytes, declared_mime: str | None) -> None:
        validate_upload(
            filename=None,
            declared_mime=declared_mime,
            data=pdf,
            allowed=["pdf"],
            max_bytes=self.settings.max_upload_bytes,
        )
        # qpdf would silently rebuild a truncated file; refuse it instead (as the other tools do).
        if b"startxref" not in pdf[-2048:]:
            raise ProcessingError(_DAMAGED)

    def _qpdf(self, cwd: Path) -> Qpdf:
        return Qpdf(
            self.settings.qpdf_path,
            cwd,
            self.settings.job_timeout_seconds,
            self.settings.job_memory_mb,
            self.settings.max_upload_bytes * 4,
        )

    def _npages(self, q: Qpdf, path: Path, pwfile: Path | None = None) -> int:
        args = [f"--password-file={pwfile}"] if pwfile else []
        r = q.run([*args, "--show-npages", str(path)])
        text = r.stdout.strip()
        if r.code not in _OK_CODES or not text.isdigit() or "reconstruct" in r.stderr:
            raise ProcessingError(_DAMAGED)
        n = int(text)
        if n < 1:
            raise ProcessingError(_DAMAGED)
        if n > self.settings.max_pdf_pages:
            raise LimitExceededError(f"PDF has more than {self.settings.max_pdf_pages} pages.")
        return n

    # -- protect --------------------------------------------------------------------------------

    def protect(self, pdf: bytes, declared_mime: str | None, opts: ProtectOptions) -> bytes:
        self._validated(pdf, declared_mime)
        job = self.storage.create_job()
        secrets_made: list[Path] = []
        try:
            src = self.storage.write_file(job, pdf, self.settings.max_upload_bytes, suffix=".pdf")
            dst = self.storage.new_path(job, ".pdf")
            q = self._qpdf(self.storage.job_dir(job))

            if q.run(["--is-encrypted", str(src)]).code == 0:
                raise AlreadyEncryptedError(
                    "This PDF already has a password. Use Unlock PDF to remove it first, "
                    "then protect it again with a new one."
                )
            pages = self._npages(q, src)

            # A random owner password (never shown or stored) when none is given, so the
            # permission flags cannot be changed without the file being re-encrypted.
            owner = opts.owner_password or secrets.token_hex(16)
            argsfile = self.storage.write_secret(job, _encrypt_args(opts, owner, src, dst))
            secrets_made.append(argsfile)
            r = q.run([f"@{argsfile}"])
            shred(argsfile)
            if r.code not in _OK_CODES or not dst.exists() or "reconstruct" in r.stderr:
                raise ProcessingError(_DAMAGED)

            pwfile = self.storage.write_secret(job, opts.user_password.encode("utf-8"))
            secrets_made.append(pwfile)
            self._verify_protected(q, dst, pwfile, pages)
            shred(pwfile)
            return dst.read_bytes()
        finally:
            for s in secrets_made:
                shred(s)
            self.storage.delete_job(job)

    def _verify_protected(self, q: Qpdf, dst: Path, pwfile: Path, pages: int) -> None:
        bad = ProcessingError(
            "The password could not be applied safely, so no file was produced. "
            "Try a different password."
        )
        if q.run(["--is-encrypted", str(dst)]).code != 0:
            raise bad
        info = q.run([f"--password-file={pwfile}", "--show-encryption", str(dst)])
        low = info.stdout.lower()
        if info.code not in _OK_CODES or "r = 6" not in low or "aesv3" not in low:
            raise bad
        if q.run(["--show-npages", str(dst)]).code == 0:  # must NOT open without the password
            raise bad
        try:
            if self._npages(q, dst, pwfile) != pages:
                raise bad
        except ProcessingError:
            raise bad from None

    # -- unlock ---------------------------------------------------------------------------------

    def unlock(self, pdf: bytes, declared_mime: str | None, password: str) -> bytes:
        self._validated(pdf, declared_mime)
        job = self.storage.create_job()
        pwfile: Path | None = None
        try:
            src = self.storage.write_file(job, pdf, self.settings.max_upload_bytes, suffix=".pdf")
            dst = self.storage.new_path(job, ".pdf")
            q = self._qpdf(self.storage.job_dir(job))

            if q.run(["--is-encrypted", str(src)]).code != 0:
                chk = q.run(["--check", str(src)])
                if chk.code in _OK_CODES and "reconstruct" not in chk.stderr:
                    raise NotEncryptedError(
                        "This PDF has no password, so there is nothing to remove."
                    )
                raise ProcessingError(_DAMAGED)

            opts: list[str] = []
            if password:  # a blank password is qpdf's default attempt (owner-only files)
                pwfile = self.storage.write_secret(job, password.encode("utf-8"))
                opts = [f"--password-file={pwfile}"]
            r = q.run([*opts, "--decrypt", str(src), str(dst)])
            if r.code not in _OK_CODES or not dst.exists():
                self._classify_failure(r.stderr, blank=not password)
            if "reconstruct" in r.stderr:
                raise ProcessingError(_DAMAGED)

            bad = ProcessingError("The unlocked file failed verification, so no file was produced.")
            chk = q.run(["--check", str(dst)])
            enc = q.run(["--show-encryption", str(dst)])
            if chk.code not in _OK_CODES or "file is not encrypted" not in enc.stdout.lower():
                raise bad
            if self._npages(q, dst) != self._npages(q, src, pwfile):
                raise bad
            return dst.read_bytes()
        finally:
            if pwfile is not None:
                shred(pwfile)
            self.storage.delete_job(job)

    @staticmethod
    def _classify_failure(stderr: str, *, blank: bool) -> None:
        if "invalid password" in stderr:
            if blank:
                raise PasswordRequiredError("This PDF needs a password to open. Enter it above.")
            raise WrongPasswordError("That password did not open this PDF.")
        if "unsupported" in stderr or "pubsec" in stderr or "encryption filter" in stderr:
            raise UnsupportedEncryptionError(
                "This PDF uses certificate-based protection, which this tool does not support."
            )
        raise ProcessingError(_DAMAGED)


def _encrypt_args(opts: ProtectOptions, owner: str, src: Path, dst: Path) -> bytes:
    def yn(v: bool) -> str:
        return "y" if v else "n"

    lines = [
        "--encrypt",
        opts.user_password,
        owner,
        "256",
        f"--print={'full' if opts.allow_print else 'none'}",
        f"--extract={yn(opts.allow_copy)}",
        f"--assemble={yn(opts.allow_modify)}",
        f"--modify-other={yn(opts.allow_modify)}",
        f"--annotate={yn(opts.allow_annotate)}",
        f"--form={yn(opts.allow_annotate)}",
        "--",
        str(src),
        str(dst),
    ]
    return ("\n".join(lines) + "\n").encode("utf-8")
