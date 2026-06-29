/**
 * Canonical hygiene score — keep in sync with agent_system/scanner/hygiene_score.py
 * and supabase/functions/_shared/hygiene-score.ts.
 */
(function (global) {
    'use strict';

    function computeHygieneScore(critical, high, medium) {
        var raw = 100 - (critical * 15 + high * 7 + medium * 2);
        return Math.max(0, Math.min(100, raw));
    }

    function gradeForHygieneScore(score) {
        var s = Number(score);
        if (s >= 97) return 'A+';
        if (s >= 93) return 'A';
        if (s >= 90) return 'A-';
        if (s >= 87) return 'B+';
        if (s >= 83) return 'B';
        if (s >= 80) return 'B-';
        if (s >= 70) return 'C';
        if (s >= 60) return 'D';
        return 'F';
    }

    global.computeHygieneScore = computeHygieneScore;
    global.gradeForHygieneScore = gradeForHygieneScore;
})(typeof window !== 'undefined' ? window : globalThis);