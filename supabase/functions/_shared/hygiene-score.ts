/** Canonical hygiene score — keep in sync with agent_system/scanner/hygiene_score.py */

export function computeHygieneScore(critical: number, high: number, medium: number): number {
  const raw = 100 - (critical * 15 + high * 7 + medium * 2)
  return Math.max(0, Math.min(100, raw))
}

export function gradeForHygieneScore(score: number): string {
  if (score >= 97) return 'A+'
  if (score >= 93) return 'A'
  if (score >= 90) return 'A-'
  if (score >= 87) return 'B+'
  if (score >= 83) return 'B'
  if (score >= 80) return 'B-'
  if (score >= 70) return 'C'
  if (score >= 60) return 'D'
  return 'F'
}