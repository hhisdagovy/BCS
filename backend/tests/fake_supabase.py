# harness-visible:2026-07-04T06:30:00Z
"""Minimal in-memory Supabase client for backend pytest (bcs_signals + briefing_desk)."""

from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone


class FakeResponse:
    def __init__(self, data=None, count=None):
        self.data = data if data is not None else []
        self.count = count


class FakeQuery:
    def __init__(self, store: dict, table_name: str):
        self.store = store
        self.table_name = table_name
        self._filters: list[tuple] = []
        self._order: tuple[str, bool] | None = None
        self._limit: int | None = None
        self._count_exact = False
        self._upsert_rows: list[dict] | None = None
        self._on_conflict: str | None = None
        self._update_data: dict | None = None
        self._delete = False

    def select(self, *args, **kwargs):
        if kwargs.get("count") == "exact":
            self._count_exact = True
        return self

    def eq(self, col, val):
        self._filters.append(("eq", col, val))
        return self

    def neq(self, col, val):
        self._filters.append(("neq", col, val))
        return self

    def gte(self, col, val):
        self._filters.append(("gte", col, val))
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def upsert(self, payload, on_conflict=None):
        self._upsert_rows = payload if isinstance(payload, list) else [payload]
        self._on_conflict = on_conflict
        return self

    def update(self, data):
        self._update_data = data
        return self

    def delete(self):
        self._delete = True
        return self

    def _rows(self) -> list[dict]:
        return self.store.setdefault(self.table_name, [])

    def _apply_filters(self, rows: list[dict]) -> list[dict]:
        out = rows
        for op, col, val in self._filters:
            if op == "eq":
                out = [r for r in out if r.get(col) == val]
            elif op == "neq":
                out = [r for r in out if r.get(col) != val]
            elif op == "gte":
                out = [r for r in out if str(r.get(col, "")) >= str(val)]
        return out

    def execute(self):
        rows = self._rows()

        if self._upsert_rows is not None:
            for incoming in self._upsert_rows:
                row = copy.deepcopy(incoming)
                if "id" not in row or not row["id"]:
                    row["id"] = str(uuid.uuid4())
                key = self._on_conflict
                replaced = False
                if key and key in row:
                    for i, existing in enumerate(rows):
                        if existing.get(key) == row[key]:
                            merged = {**existing, **row}
                            rows[i] = merged
                            replaced = True
                            break
                if not replaced:
                    rows.append(row)
            return FakeResponse(data=self._upsert_rows)

        matched = self._apply_filters(list(rows))

        if self._update_data is not None:
            updated = []
            for i, row in enumerate(rows):
                if row in matched or row in self._apply_filters([row]):
                    rows[i] = {**row, **self._update_data}
                    updated.append(rows[i])
            return FakeResponse(data=updated)

        if self._delete:
            keep = [r for r in rows if r not in matched]
            deleted = len(rows) - len(keep)
            self.store[self.table_name] = keep
            return FakeResponse(data=[], count=deleted)

        if self._order:
            col, desc = self._order
            matched.sort(key=lambda r: str(r.get(col, "")), reverse=desc)

        if self._limit is not None:
            matched = matched[: self._limit]

        if self._count_exact:
            return FakeResponse(data=[], count=len(matched))

        return FakeResponse(data=matched)


class FakeSupabase:
    def __init__(self):
        self._store: dict[str, list[dict]] = {}

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self._store, name)

    def seed_signal(self, **fields) -> dict:
        row = {
            "id": fields.pop("id", str(uuid.uuid4())),
            "status": "Open",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **fields,
        }
        self._store.setdefault("bcs_signals", []).append(row)
        return row