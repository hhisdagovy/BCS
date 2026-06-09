import {
  handleOptionsRequest,
  jsonResponse,
  getSupabaseAdminClient,
  loadMailboxSenderWithSecret,
  buildTransport,
  buildEmailHtml,
  buildEmailText,
  type CrmProfile
} from '../_shared/crm-email.ts'

// Internal-only hygiene digest mailer.
// Called by the BCS automated hygiene pipeline via `supabase functions invoke hygiene-notify`.
// Uses the support mailbox to send a report breakdown to the founder.
// No user auth required — restricted to service role key callers only.

const SYSTEM_PROFILE: CrmProfile = {
  id: 'system',
  email: 'hamza@bluechipsignals.online',
  fullName: 'BCS System',
  role: 'admin',
  active: true
}

Deno.serve(async (req: Request) => {
  const optionsResponse = handleOptionsRequest(req)
  if (optionsResponse) return optionsResponse

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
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
      details
    } = body as Record<string, unknown>

    if (!date) {
      return jsonResponse({ error: 'date is required.' }, 400)
    }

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

    const supabase = getSupabaseAdminClient()
    const mailbox = await loadMailboxSenderWithSecret(supabase, SYSTEM_PROFILE, 'support')
    const transport = buildTransport(mailbox)
    const toEmail = Deno.env.get('HYGIENE_NOTIFY_EMAIL') || 'hamzahanifi20@gmail.com'

    const params: DigestParams = {
      dateStr, sectionsScanned, cleanSections, criticalCount, highCount, mediumCount,
      fixedCount, flaggedCount, prUrl, detailsText, hasFindings
    }

    await transport.sendMail({
      from: `"${mailbox.senderName}" <${mailbox.senderEmail}>`,
      to: toEmail,
      subject,
      text: buildEmailText({ senderName: mailbox.senderName, bodyText: buildDigestTextBody(params) }),
      html: buildEmailHtml({
        senderName: mailbox.senderName,
        bodyText: buildDigestTextBody(params),
        htmlBodyInner: buildDigestHtmlBody(params),
        signatureMode: mailbox.signatureMode,
        signatureTemplate: mailbox.signatureTemplate,
        signatureHtmlOverride: mailbox.signatureHtmlOverride,
        signatureText: mailbox.signatureText
      })
    })

    return jsonResponse({ ok: true, sent_to: toEmail, subject })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[hygiene-notify]', message)
    return jsonResponse({ error: message }, 500)
  }
})

// --- Types ---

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

// --- Plain-text body ---

function buildDigestTextBody(p: DigestParams): string {
  const lines: string[] = []
  lines.push(`BCS Code Hygiene Report — ${p.dateStr}`)
  lines.push('')

  if (p.hasFindings) {
    lines.push(`CRITICAL: ${p.criticalCount}  |  HIGH: ${p.highCount}  |  MEDIUM: ${p.mediumCount}`)
    lines.push(`Auto-fixed: ${p.fixedCount}  |  Flagged for manual action: ${p.flaggedCount}`)
    lines.push('')
    if (p.sectionsScanned.length) lines.push(`Sections scanned: ${p.sectionsScanned.join(', ')}`)
    if (p.cleanSections.length) lines.push(`Clean (no findings): ${p.cleanSections.join(', ')}`)
    if (p.prUrl) lines.push(`\nPR: ${p.prUrl}`)
    if (p.detailsText) {
      lines.push('')
      lines.push('--- Issue Breakdown ---')
      lines.push(p.detailsText)
    }
    lines.push('')
    lines.push('Full report: /Users/hamza/BCS/.claude/reports/')
  } else {
    lines.push('All sections scanned came back clean. No action required.')
    if (p.sectionsScanned.length) lines.push(`\nSections checked: ${p.sectionsScanned.join(', ')}`)
  }

  return lines.join('\n')
}

// --- HTML body ---

function buildDigestHtmlBody(p: DigestParams): string {
  const pill = (label: string, bg: string) =>
    `<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;background:${bg};margin-right:6px;">${esc(label)}</span>`

  const escapedDetails = p.detailsText
    ? `<p style="margin-top:20px;font-weight:700;font-size:14px;">Issue Breakdown</p>
       <pre style="background:#f1f5f9;padding:14px;border-radius:8px;font-size:12px;line-height:1.65;overflow:auto;white-space:pre-wrap;">${esc(p.detailsText)}</pre>`
    : ''

  if (!p.hasFindings) {
    return `
      <div style="font-family:Arial,sans-serif;color:#111827;line-height:1.65;">
        <p style="font-size:16px;font-weight:700;margin:0 0 12px;">BCS Code Hygiene — ${esc(p.dateStr)}</p>
        <p>${pill('ALL CLEAR', '#16a34a')} All sections scanned came back clean. No action required.</p>
        ${p.sectionsScanned.length ? `<p style="color:#6b7280;font-size:13px;margin-top:8px;">Sections checked: ${esc(p.sectionsScanned.join(', '))}</p>` : ''}
      </div>
    `.trim()
  }

  return `
    <div style="font-family:Arial,sans-serif;color:#111827;line-height:1.65;">
      <p style="font-size:16px;font-weight:700;margin:0 0 12px;">BCS Code Hygiene — ${esc(p.dateStr)}</p>
      <p>
        ${pill(`${p.criticalCount} CRITICAL`, '#dc2626')}
        ${pill(`${p.highCount} HIGH`, '#ea580c')}
        ${pill(`${p.mediumCount} MEDIUM`, '#ca8a04')}
      </p>
      <table style="border-collapse:collapse;margin:16px 0 0;font-size:14px;">
        <tr>
          <td style="padding:4px 20px 4px 0;color:#6b7280;">Auto-fixed</td>
          <td style="font-weight:700;">${p.fixedCount}</td>
        </tr>
        <tr>
          <td style="padding:4px 20px 4px 0;color:#6b7280;">Manual action needed</td>
          <td style="font-weight:700;color:${p.flaggedCount > 0 ? '#dc2626' : '#111827'};">${p.flaggedCount}</td>
        </tr>
        ${p.sectionsScanned.length ? `<tr><td style="padding:4px 20px 4px 0;color:#6b7280;">Sections scanned</td><td>${esc(p.sectionsScanned.join(', '))}</td></tr>` : ''}
        ${p.cleanSections.length ? `<tr><td style="padding:4px 20px 4px 0;color:#6b7280;">Clean</td><td style="color:#16a34a;">${esc(p.cleanSections.join(', '))}</td></tr>` : ''}
      </table>
      ${p.prUrl ? `<p style="margin-top:20px;"><a href="${esc(p.prUrl)}" style="display:inline-block;padding:9px 20px;background:#b3a17d;color:#fff;border-radius:6px;text-decoration:none;font-weight:700;font-size:14px;">Review PR on GitHub</a></p>` : ''}
      ${escapedDetails}
      <p style="margin-top:24px;font-size:12px;color:#9ca3af;">Full report: .claude/reports/ on your local machine</p>
    </div>
  `.trim()
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
