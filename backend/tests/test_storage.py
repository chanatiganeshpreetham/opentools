import os
from pathlib import Path

import pytest

from app.core.errors import LimitExceededError, NotFoundError, ValidationError
from app.storage.jobs import JobStorage


def test_job_ids_random_and_isolated(storage: JobStorage) -> None:
    a, b = storage.create_job(), storage.create_job()
    assert a != b and len(a) == 32
    assert (storage.root / a).is_dir()


def test_write_uses_random_name(storage: JobStorage) -> None:
    job = storage.create_job()
    p = storage.write_file(job, b"data", 10, ".pdf")
    assert p.parent == storage.root / job
    assert p.suffix == ".pdf" and p.read_bytes() == b"data"


@pytest.mark.parametrize("bad", ["../x", "..", "a/b", "z" * 32, "", "A" * 32, "../../etc"])
def test_path_traversal_job_ids_rejected(storage: JobStorage, bad: str) -> None:
    with pytest.raises(NotFoundError):
        storage.write_file(bad, b"x", 10)
    with pytest.raises(NotFoundError):
        storage.delete_job(bad)


def test_unknown_valid_job_id(storage: JobStorage) -> None:
    with pytest.raises(NotFoundError):
        storage.write_file("a" * 32, b"x", 10)


def test_size_cap(storage: JobStorage) -> None:
    job = storage.create_job()
    with pytest.raises(LimitExceededError):
        storage.write_file(job, b"x" * 11, 10)
    assert list((storage.root / job).iterdir()) == []


@pytest.mark.parametrize("suffix", ["pdf", "../x", ".a/b", ".toolongsuffixx", ".p d"])
def test_bad_suffix(storage: JobStorage, suffix: str) -> None:
    job = storage.create_job()
    with pytest.raises(ValidationError):
        storage.write_file(job, b"x", 10, suffix)


def test_delete_job(storage: JobStorage) -> None:
    job = storage.create_job()
    storage.write_file(job, b"x", 10)
    storage.delete_job(job)
    assert not (storage.root / job).exists()


def test_sweep_removes_expired_and_orphans(storage: JobStorage) -> None:
    old, new = storage.create_job(), storage.create_job()
    storage.write_file(old, b"x", 10)
    past = (storage.root / old).stat().st_mtime - 3600
    os.utime(storage.root / old, (past, past))
    assert storage.sweep() == 1
    assert not (storage.root / old).exists()
    assert (storage.root / new).exists()


def test_sweep_all_in_future(storage: JobStorage) -> None:
    storage.create_job()
    import time

    assert storage.sweep(now=time.time() + 4000) == 1


def test_sweep_ignores_files(storage: JobStorage) -> None:
    (storage.root / "stray.txt").write_text("x")
    assert storage.sweep(now=1e12) == 0


def test_startup_sweep_clears_prior_run(tmp_path: Path) -> None:
    s1 = JobStorage(tmp_path / "r", 1)
    job = s1.create_job()
    s2 = JobStorage(tmp_path / "r", 1)
    assert s2.sweep(now=1e12) == 1
    assert not (tmp_path / "r" / job).exists()


def test_writable(storage: JobStorage) -> None:
    assert storage.is_writable()
