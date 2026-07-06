"""Canonical hygiene score and grade helpers — keep in sync with assets/js/hygiene-score.js and supabase/functions/_shared/hygiene-score.ts."""

from __future__ import annotations


def compute_hygiene_score(critical: int, high: int, medium: int) -> int:
    raw = 100 - (critical * 15 + high * 7 + medium * 2)
    return max(0, min(100, int(raw)))


def grade_for(score: int | float) -> str:
    s = float(score)
    if s >= 97:
        return "A+"
    if s >= 93:
        return "A"
    if s >= 90:
        return "A-"
    if s >= 87:
        return "B+"
    if s >= 83:
        return "B"
    if s >= 80:
        return "B-"
    if s >= 70:
        return "C"
    if s >= 60:
        return "D"
    return "F"