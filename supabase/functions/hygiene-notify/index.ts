// hygiene-notify — Internal pipeline mailer for BCS automated code hygiene.
// Sends a founder-facing digest after each hygiene scan that produces findings.
// Uses Resend (RESEND_API_KEY) — no CRM mailbox dependency.
// Called by the BCS hygiene pipeline. No user auth required.

// Uses HYGIENE_FROM_EMAIL if set, otherwise falls back to FULFILLMENT_FROM_EMAIL
// (reusing the same verified Resend sender as stripe-checkout-fulfillment).
// Set HYGIENE_FROM_EMAIL in Supabase Edge Function Secrets to override.
function getFromEmail(): string {
  return (
    Deno.env.get('HYGIENE_FROM_EMAIL') ||
    Deno.env.get('FULFILLMENT_FROM_EMAIL') ||
    'support@bluechipsignals.online'
  )
}
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  // Reject callers that don't present the service role key — anon key is not sufficient.
  const _expectedKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const _callerKey = (req.headers.get('Authorization') ?? '').replace('Bearer ', '').trim()
  if (!_expectedKey || _callerKey !== _expectedKey) {
    return jsonResponse({ error: 'Forbidden.' }, 403)
  }

  try {
    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    if (!resendApiKey) return jsonResponse({ error: 'RESEND_API_KEY not configured.' }, 500)

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return jsonResponse({ error: 'Request body must be valid JSON.' }, 400)
    }

    const {
      date,
      sections_scanned,
      clean_sections,
      critical,
      high,
      medium,
      fixed,
      flagged,
      pr_url,
      details,
    } = body as Record<string, unknown>

    if (!date) return jsonResponse({ error: 'date is required.' }, 400)

    const dateStr = String(date)
    const criticalCount = Number(critical ?? 0)
    const highCount = Number(high ?? 0)
    const mediumCount = Number(medium ?? 0)
    const fixedCount = Number(fixed ?? 0)
    const flaggedCount = Number(flagged ?? 0)
    const sectionsScanned = Array.isArray(sections_scanned) ? sections_scanned.map(String) : []
    const cleanSections = Array.isArray(clean_sections) ? clean_sections.map(String) : []
    const detailsText = String(details ?? '').trim()
    const prUrl = String(pr_url ?? '').trim()
    const hasFindings = criticalCount + highCount + mediumCount > 0

    const statusEmoji = criticalCount > 0 ? '🔴' : highCount > 0 ? '🟠' : mediumCount > 0 ? '🟡' : '🟢'
    const subject = hasFindings
      ? `${statusEmoji} BCS Hygiene — ${criticalCount}C / ${highCount}H / ${mediumCount}M — ${dateStr}`
      : `🟢 BCS Hygiene — All Clear — ${dateStr}`

    const toEmail = Deno.env.get('HYGIENE_NOTIFY_EMAIL') || 'hamzahanifi20@gmail.com'

    const params: DigestParams = {
      dateStr, sectionsScanned, cleanSections, criticalCount, highCount, mediumCount,
      fixedCount, flaggedCount, prUrl, detailsText, hasFindings,
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: getFromEmail(),
        to: [toEmail],
        subject,
        text: buildTextBody(params),
        html: buildHtmlBody(params),
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`Resend error ${response.status}: ${errText}`)
    }

    return jsonResponse({ ok: true, sent_to: toEmail, subject })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[hygiene-notify]', message)
    return jsonResponse({ error: message }, 500)
  }
})

// ─── Types ────────────────────────────────────────────────────────────────────

type DigestParams = {
  dateStr: string
  sectionsScanned: string[]
  cleanSections: string[]
  criticalCount: number
  highCount: number
  mediumCount: number
  fixedCount: number
  flaggedCount: number
  prUrl: string
  detailsText: string
  hasFindings: boolean
}

// ─── Plain-text body ──────────────────────────────────────────────────────────

function buildTextBody(p: DigestParams): string {
  const lines: string[] = []

  if (!p.hasFindings) {
    lines.push(`Hey Hamza,`)
    lines.push(``)
    lines.push(`Quick update from your automated code review — everything looks clean today.`)
    if (p.sectionsScanned.length) {
      lines.push(``)
      lines.push(`I went through ${p.sectionsScanned.join(', ')} and didn't find anything worth flagging. No action needed on your end.`)
    }
    lines.push(``)
    lines.push(`Talk soon,`)
    lines.push(`BCS Assistant`)
    return lines.join('\n')
  }

  const urgency = p.criticalCount > 0
    ? `There are ${p.criticalCount} critical issue${p.criticalCount > 1 ? 's' : ''} that need your attention today.`
    : p.highCount > 0
    ? `Nothing on fire, but there ${p.highCount === 1 ? 'is 1 high-priority item' : `are ${p.highCount} high-priority items`} worth reviewing soon.`
    : `Nothing urgent — ${p.mediumCount} medium-priority item${p.mediumCount > 1 ? 's' : ''} to look at when you get a chance.`

  lines.push(`Hey Hamza,`)
  lines.push(``)
  lines.push(`I just finished the automated code review for ${p.dateStr}. ${urgency}`)
  lines.push(``)

  if (p.sectionsScanned.length) lines.push(`Sections reviewed: ${p.sectionsScanned.join(', ')}`)
  if (p.cleanSections.length) lines.push(`All clear: ${p.cleanSections.join(', ')}`)
  lines.push(``)

  lines.push(`Here's the breakdown:`)
  if (p.criticalCount) lines.push(`  • ${p.criticalCount} critical — needs immediate action`)
  if (p.highCount) lines.push(`  • ${p.highCount} high — review soon`)
  if (p.mediumCount) lines.push(`  • ${p.mediumCount} medium — low urgency, good to close`)

  if (p.fixedCount || p.flaggedCount) {
    lines.push(``)
    if (p.fixedCount) lines.push(`I went ahead and auto-fixed ${p.fixedCount} of the straightforward ones.`)
    if (p.flaggedCount) lines.push(`${p.flaggedCount} item${p.flaggedCount > 1 ? 's need' : ' needs'} your eyes — flagged in the PR.`)
  }

  if (p.prUrl) {
    lines.push(``)
    lines.push(`PR ready for your review: ${p.prUrl}`)
  }

  if (p.detailsText) {
    lines.push(``)
    lines.push(`─── Issue Details ───`)
    lines.push(p.detailsText)
  }

  lines.push(``)
  lines.push(`Full report is in .claude/reports/ on your machine.`)
  lines.push(``)
  lines.push(`Talk soon,`)
  lines.push(`BCS Assistant`)

  return lines.join('\n')
}

// ─── HTML body ────────────────────────────────────────────────────────────────

function buildHtmlBody(p: DigestParams): string {
  const e = (v: unknown) =>
    String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const wrap = (inner: string) => `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 16px;">
        <tr><td align="center">
          <table width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.08);">
            <tr>
              <td style="background:#080B0F;padding:24px 32px;border-radius:12px 12px 0 0;">
                <p style="margin:0;font-size:13px;color:#b3a17d;letter-spacing:1.5px;text-transform:uppercase;font-weight:600;">Blue Chip Signals</p>
                <p style="margin:6px 0 0;font-size:20px;color:#ffffff;font-weight:700;">Code Health Report</p>
                <p style="margin:4px 0 0;font-size:13px;color:#6b7280;">${e(p.dateStr)}</p>
              </td>
            </tr>
            <tr><td style="padding:32px;">${inner}</td></tr>
            <tr>
              <td style="padding:20px 32px;border-top:1px solid #f0f0f0;">
                <p style="margin:0;font-size:12px;color:#9ca3af;">BCS automated hygiene pipeline &mdash; full report in <code style="background:#f4f5f7;padding:2px 6px;border-radius:4px;font-size:11px;">.claude/reports/</code> on your machine.</p>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </body>
    </html>
  `.trim()

  if (!p.hasFindings) {
    const inner = `
      <p style="margin:0 0 16px;font-size:24px;">🟢</p>
      <p style="margin:0 0 8px;font-size:18px;font-weight:700;color:#111827;">All clear, Hamza.</p>
      <p style="margin:0 0 20px;font-size:15px;color:#374151;line-height:1.6;">
        I went through ${p.sectionsScanned.length ? e(p.sectionsScanned.join(', ')) : 'the scheduled sections'} today and didn't find anything worth flagging. No action needed on your end.
      </p>
      <p style="margin:0;font-size:14px;color:#6b7280;">The codebase is looking healthy. I'll check back in on the next scheduled run.</p>
    `
    return wrap(inner)
  }

  const urgency = p.criticalCount > 0
    ? { emoji: '🔴', headline: `${p.criticalCount} critical issue${p.criticalCount > 1 ? 's' : ''} need your attention`, color: '#dc2626', sub: `These should be reviewed today.` }
    : p.highCount > 0
    ? { emoji: '🟠', headline: `${p.highCount} high-priority item${p.highCount > 1 ? 's' : ''} flagged`, color: '#ea580c', sub: `Nothing on fire, but worth a look soon.` }
    : { emoji: '🟡', headline: `${p.mediumCount} medium-priority item${p.mediumCount > 1 ? 's' : ''} flagged`, color: '#ca8a04', sub: `Low urgency — close when you get a chance.` }

  const badge = (label: string, bg: string) =>
    `<span style="display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;background:${bg};margin-right:6px;">${e(label)}</span>`

  const prBlock = p.prUrl ? `
    <tr><td style="padding-top:24px;">
      <a href="${e(p.prUrl)}" style="display:inline-block;padding:12px 24px;background:#080B0F;color:#b3a17d;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px;border:1px solid #b3a17d;">
        Review PR on GitHub &rarr;
      </a>
    </td></tr>
  ` : ''

  const detailsBlock = p.detailsText ? `
    <tr><td style="padding-top:24px;">
      <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#111827;">Issue Breakdown</p>
      <pre style="margin:0;background:#f8f9fa;padding:16px;border-radius:8px;font-size:12px;line-height:1.7;overflow:auto;white-space:pre-wrap;color:#374151;border:1px solid #e5e7eb;">${e(p.detailsText)}</pre>
    </td></tr>
  ` : ''

  const statsRows = [
    p.criticalCount ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">Critical</td><td style="padding:6px 0;font-weight:700;color:#dc2626;">${p.criticalCount}</td></tr>` : '',
    p.highCount ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">High</td><td style="padding:6px 0;font-weight:700;color:#ea580c;">${p.highCount}</td></tr>` : '',
    p.mediumCount ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">Medium</td><td style="padding:6px 0;font-weight:700;color:#ca8a04;">${p.mediumCount}</td></tr>` : '',
    p.fixedCount ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">Auto-fixed</td><td style="padding:6px 0;font-weight:700;color:#16a34a;">${p.fixedCount}</td></tr>` : '',
    p.flaggedCount ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">Needs your action</td><td style="padding:6px 0;font-weight:700;color:#dc2626;">${p.flaggedCount}</td></tr>` : '',
    p.sectionsScanned.length ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">Sections reviewed</td><td style="padding:6px 0;font-size:14px;">${e(p.sectionsScanned.join(', '))}</td></tr>` : '',
    p.cleanSections.length ? `<tr><td style="padding:6px 0;color:#6b7280;font-size:14px;">All clear</td><td style="padding:6px 0;font-size:14px;color:#16a34a;">${e(p.cleanSections.join(', '))}</td></tr>` : '',
  ].filter(Boolean).join('\n')

  const fixNote = p.fixedCount || p.flaggedCount ? `
    <p style="margin:20px 0 0;font-size:14px;color:#374151;line-height:1.6;">
      ${p.fixedCount ? `I went ahead and auto-fixed ${p.fixedCount} of the straightforward ones. ` : ''}${p.flaggedCount ? `${p.flaggedCount} item${p.flaggedCount > 1 ? 's need' : ' needs'} your eyes — details in the PR.` : ''}
    </p>
  ` : ''

  const inner = `
    <p style="margin:0 0 4px;font-size:24px;">${urgency.emoji}</p>
    <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${e(urgency.headline)}</p>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">${e(urgency.sub)}</p>

    <div style="margin-bottom:8px;">
      ${p.criticalCount ? badge(`${p.criticalCount} CRITICAL`, '#dc2626') : ''}
      ${p.highCount ? badge(`${p.highCount} HIGH`, '#ea580c') : ''}
      ${p.mediumCount ? badge(`${p.mediumCount} MEDIUM`, '#ca8a04') : ''}
    </div>

    <table style="border-collapse:collapse;margin:20px 0 0;width:100%;">
      ${statsRows}
    </table>

    ${fixNote}

    <table style="width:100%;">
      ${prBlock}
      ${detailsBlock}
    </table>
  `

  return wrap(inner)
}
