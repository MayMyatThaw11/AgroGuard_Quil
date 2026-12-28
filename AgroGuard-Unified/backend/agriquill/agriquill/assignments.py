from __future__ import annotations

import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from .store import connect, now_iso


class Changed(ValueError):
    pass


@contextmanager
def _transaction() -> Iterator[sqlite3.Connection]:
    conn, lock = connect("assignments.sqlite")
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            "CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY,login TEXT UNIQUE,"
            "name TEXT NOT NULL,configured TEXT,farm TEXT,revision INTEGER NOT NULL)"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS changes (account TEXT,revision INTEGER,actor TEXT,"
            "reason TEXT,previous TEXT,farm TEXT,at TEXT,PRIMARY KEY(account,revision))"
        )
        yield conn


def _change(
    conn: sqlite3.Connection, row: sqlite3.Row, farm: str | None, actor: str, reason: str
) -> int:
    revision = row["revision"] + 1
    conn.execute("UPDATE accounts SET farm=?,revision=? WHERE id=?", (farm, revision, row["id"]))
    conn.execute(
        "INSERT INTO changes VALUES (?,?,?,?,?,?,?)",
        (row["id"], revision, actor, reason, row["farm"], farm, now_iso()),
    )
    return revision


def sync(roster: dict[str, str | None]) -> dict[str, dict[str, Any]]:
    with _transaction() as conn:
        active = {
            r["login"]: r for r in conn.execute("SELECT * FROM accounts WHERE login IS NOT NULL")
        }
        current = {name.casefold() for name in roster}
        for login, row in active.items():
            if login not in current:
                _change(conn, row, None, "configuration", "Farmer removed from roster")
                conn.execute("UPDATE accounts SET login=NULL WHERE id=?", (row["id"],))
        for name, farm in roster.items():
            login = name.casefold()
            row = active.get(login)
            if not row:
                conn.execute(
                    "INSERT INTO accounts VALUES (?,?,?,?,NULL,0)",
                    (str(uuid.uuid4()), login, name, farm),
                )
                row = conn.execute("SELECT * FROM accounts WHERE login=?", (login,)).fetchone()
                _change(conn, row, farm, "configuration", "Initial roster")
            elif row["configured"] != farm:
                conn.execute("UPDATE accounts SET configured=? WHERE id=?", (farm, row["id"]))
                _change(conn, row, farm, "configuration", "Roster assignment changed")
        return {
            r["login"]: dict(r)
            for r in conn.execute("SELECT * FROM accounts WHERE login IS NOT NULL")
        }


def assign(account: str, farm: str | None, revision: int, actor: str, reason: str) -> int:
    if not reason.strip():
        raise ValueError("a reason is required")
    with _transaction() as conn:
        row = conn.execute(
            "SELECT * FROM accounts WHERE id=? AND login IS NOT NULL", (account,)
        ).fetchone()
        if not row or row["revision"] != revision:
            raise Changed("assignment changed, refresh before editing")
        if row["farm"] == farm:
            raise Changed("the assignment is already current")
        return _change(conn, row, farm, actor, reason.strip())


def history(account: str) -> list[dict[str, Any]]:
    with _transaction() as conn:
        return [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM changes WHERE account=? ORDER BY revision DESC", (account,)
            )
        ]


@contextmanager
def authorize(account: str | None, revision: int | None) -> Iterator[None]:
    if revision is None:
        yield
        return
    with _transaction() as conn:
        row = conn.execute("SELECT farm,revision FROM accounts WHERE id=?", (account,)).fetchone()
        if not row or not row["farm"] or row["revision"] != revision:
            raise Changed("assignment changed, sign in again")
        yield
