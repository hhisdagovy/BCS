import { CRM_TIME_ZONE_OPTIONS } from '../services/crm-data-service.js';

export function createEmailPanel(deps) {
    const {
        state,
        escapeHtml,
        formatDate,
        formatDateTime,
        isToday,
        normalizeWhitespace,
        truncate,
        titleCase,
        hasPermission,
        PERMISSIONS,
        getEmailWorkspaceMailboxes,
        getEmailWorkspaceSelectedMailbox,
        getPersonalMailboxSender,
        getSupportMailboxSender,
        normalizeMailboxKind,
        getMailboxSignatureDraft,
        setMailboxSignatureDraft,
        buildMailboxSignatureEditorSender,
        canUseSupportMailbox,
        renderEmailLink,
        getEmailSenderOptions,
        buildEmailTemplateControlsHtml,
        buildEmailComposeBodySection,
        sanitizeEmailPreviewHtml,
        buildEmailComposePreviewSrcdoc,
        formatMailboxSenderLabel,
        getAccessibleClientById,
        getEmailComposerLead,
        getValidSignatureSubpanel,
        normalizeEmailAddress
    } = deps;

function formatEmailThreadTimestamp(value) {
    const timestamp = normalizeWhitespace(value);

    if (!timestamp) {
        return '—';
    }

    return isToday(timestamp)
        ? formatDateTime(timestamp).split(',').slice(1).join(',').trim()
        : formatDate(timestamp);
}


function getMailboxSignaturePlaceholder(senderName = '') {
    return `Best regards,\n${normalizeWhitespace(senderName || state.session?.name || 'Your Name') || 'Your Name'}\nBlue Chip Signals`;
}


function normalizeSignatureModeValue(value = '') {
    const normalized = normalizeWhitespace(value).toLowerCase();

    if (normalized === 'template') {
        return 'template';
    }

    if (normalized === 'html_override') {
        return 'html_override';
    }

    return 'plain_text';
}


function createDefaultSignatureTemplate(senderName = '', senderEmail = '') {
    return {
        displayName: normalizeWhitespace(senderName || state.session?.name || ''),
        jobTitle: '',
        phone: '',
        email: normalizeWhitespace(senderEmail || state.session?.email || '').toLowerCase(),
        websiteUrl: '',
        headshotPath: '',
        headshotUrl: '',
        socialLinks: [],
        ctaImagePath: '',
        ctaImageUrl: '',
        ctaHeadline: '',
        ctaSubtext: '',
        ctaUrl: '',
        disclaimerText: ''
    };
}


function normalizeSignatureTemplateDraft(template = {}, senderName = '', senderEmail = '') {
    const base = createDefaultSignatureTemplate(senderName, senderEmail);
    const socialLinks = Array.isArray(template.socialLinks) ? template.socialLinks : [];

    return {
        ...base,
        displayName: normalizeWhitespace(template.displayName ?? base.displayName),
        jobTitle: normalizeWhitespace(template.jobTitle),
        phone: normalizeWhitespace(template.phone),
        email: normalizeWhitespace(template.email ?? base.email).toLowerCase(),
        websiteUrl: normalizeWhitespace(template.websiteUrl),
        headshotPath: normalizeWhitespace(template.headshotPath),
        headshotUrl: normalizeWhitespace(template.headshotUrl),
        socialLinks: socialLinks
            .map((entry) => ({
                network: normalizeWhitespace(entry?.network).toLowerCase(),
                url: normalizeWhitespace(entry?.url),
                label: normalizeWhitespace(entry?.label)
            }))
            .filter((entry) => entry.network || entry.url)
            .slice(0, 4),
        ctaImagePath: normalizeWhitespace(template.ctaImagePath),
        ctaImageUrl: normalizeWhitespace(template.ctaImageUrl),
        ctaHeadline: normalizeWhitespace(template.ctaHeadline),
        ctaSubtext: normalizeWhitespace(template.ctaSubtext),
        ctaUrl: normalizeWhitespace(template.ctaUrl),
        disclaimerText: String(template.disclaimerText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
    };
}


function getSignatureEditorInitialTab(sender, senderName = '', senderEmail = '') {
    const mode = normalizeSignatureModeValue(sender?.signatureMode);

    if (mode === 'html_override') {
        return 'html';
    }

    if (mode === 'plain_text' && !sender?.signatureTemplate?.headshotPath && !sender?.signatureTemplate?.ctaImagePath) {
        return 'preview';
    }

    return 'template';
}


function buildSignatureSocialRows(template) {
    const rows = Array.from({ length: 4 }, (_, index) => template.socialLinks[index] || {
        network: '',
        url: '',
        label: ''
    });

    return rows;
}


function getSignatureSocialNetworkOptions() {
    return [
        { value: '', label: 'No icon' },
        { value: 'linkedin', label: 'LinkedIn' },
        { value: 'facebook', label: 'Facebook' },
        { value: 'x', label: 'X / Twitter' },
        { value: 'telegram', label: 'Telegram' },
        { value: 'instagram', label: 'Instagram' },
        { value: 'youtube', label: 'YouTube' }
    ];
}


function getSignatureSocialIconMarkup(network = '') {
    const normalized = normalizeWhitespace(network).toLowerCase();

    if (normalized === 'linkedin') {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="2" y="2" width="20" height="20" rx="6" fill="#0A66C2"></rect>
                <circle cx="8" cy="8.15" r="1.45" fill="#ffffff"></circle>
                <rect x="6.7" y="10" width="2.6" height="7.2" rx="1.1" fill="#ffffff"></rect>
                <path d="M12 10h2.25v1.05c.45-.7 1.18-1.25 2.52-1.25 2 0 3.23 1.28 3.23 3.74v3.66h-2.62v-3.23c0-1.04-.38-1.75-1.31-1.75-.72 0-1.18.48-1.38.95-.08.18-.1.42-.1.67v3.36H12z" fill="#ffffff"></path>
            </svg>
        `;
    }

    if (normalized === 'facebook') {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="10" fill="#1877F2"></circle>
                <path d="M13.3 8.2h1.76V5.74c-.3-.04-1.3-.12-2.48-.12-2.46 0-4.14 1.5-4.14 4.26v2.38H5.7v2.78h2.74v7h3.34v-7h2.62l.42-2.78h-3.04v-2.1c0-.8.22-1.96 2.02-1.96z" fill="#ffffff"></path>
            </svg>
        `;
    }

    if (normalized === 'telegram') {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="10" fill="#24A1DE"></circle>
                <path d="M17.46 7.38 6.85 11.53c-.73.3-.72.7-.14.88l2.72.85 1.05 3.28c.13.37.06.52.45.52.3 0 .43-.14.6-.3l1.32-1.28 2.74 2.03c.5.28.86.14.99-.47l1.8-8.5c.2-.74-.28-1.08-.92-.79Zm-1.56 2.03-4.92 4.43-.19 2.02-.86-2.83 5.97-3.77c.26-.16.5-.07.3.15Z" fill="#ffffff"></path>
            </svg>
        `;
    }

    if (normalized === 'instagram') {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="2" y="2" width="20" height="20" rx="6" fill="#DD2A7B"></rect>
                <rect x="7" y="7" width="10" height="10" rx="3" fill="none" stroke="#ffffff" stroke-width="1.9"></rect>
                <circle cx="12" cy="12" r="2.5" fill="none" stroke="#ffffff" stroke-width="1.9"></circle>
                <circle cx="16.2" cy="7.9" r="1.1" fill="#ffffff"></circle>
            </svg>
        `;
    }

    if (normalized === 'youtube') {
        return `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="3" y="6" width="18" height="12" rx="4" fill="#FF0033"></rect>
                <path d="M10 9.2v5.6l4.9-2.8z" fill="#ffffff"></path>
            </svg>
        `;
    }

    return `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="2" y="2" width="20" height="20" rx="6" fill="#111111"></rect>
            <path d="M7.3 6.7h2.6l2.58 3.4 2.86-3.4h1.88l-3.9 4.61 4.59 6.01h-2.62l-2.95-3.87-3.25 3.87H7.2l4.35-5.16z" fill="#ffffff"></path>
        </svg>
    `;
}


function buildPlainTextSignatureFallback({ senderName = '', signatureMode = 'plain_text', signatureTemplate = {}, signatureHtmlOverride = '', signatureText = '' } = {}) {
    const resolvedMode = normalizeSignatureModeValue(signatureMode);

    if (resolvedMode === 'template') {
        const template = normalizeSignatureTemplateDraft(signatureTemplate, senderName);
        const lines = [
            template.displayName || normalizeWhitespace(senderName),
            template.jobTitle,
            template.phone ? `T: ${template.phone}` : '',
            template.email ? `E: ${template.email}` : '',
            template.websiteUrl ? `W: ${template.websiteUrl}` : '',
            template.disclaimerText ? `\n${template.disclaimerText}` : ''
        ].filter(Boolean);

        return lines.join('\n').trim() || getMailboxSignaturePlaceholder(senderName);
    }

    if (resolvedMode === 'html_override') {
        const stripped = String(signatureHtmlOverride ?? '')
            .replace(/<\s*br\s*\/?>/gi, '\n')
            .replace(/<\s*\/\s*(p|div|tr|li|table|tbody)\s*>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n')
            .split('\n')
            .map((line) => line.replace(/\s+/g, ' ').trim())
            .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
            .join('\n')
            .trim();

        return stripped || getMailboxSignaturePlaceholder(senderName);
    }

    return String(signatureText ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim() || getMailboxSignaturePlaceholder(senderName);
}


function sanitizeSignatureHtmlPreview(value = '') {
    let html = String(value ?? '').trim();

    if (!html) {
        return '';
    }

    html = html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|video|audio|svg|math|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
        .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|video|audio|svg|math|meta|link|base)\b[^>]*\/?>/gi, '')
        .replace(/\son[a-z-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

    return html;
}


function renderSignaturePreviewCard({ senderName = '', senderEmail = '', signatureMode = 'plain_text', signatureTemplate = {}, signatureHtmlOverride = '', signatureText = '' } = {}) {
    const resolvedMode = normalizeSignatureModeValue(signatureMode);
    const template = normalizeSignatureTemplateDraft(signatureTemplate, senderName, senderEmail);

    if (resolvedMode === 'html_override') {
        const sanitizedHtml = sanitizeSignatureHtmlPreview(signatureHtmlOverride);

        return sanitizedHtml
            ? `<div class="crm-signature-preview-card crm-signature-preview-card-html">${sanitizedHtml}</div>`
            : '<div class="crm-signature-preview-empty">Your custom HTML signature will preview here once you add markup.</div>';
    }

    if (resolvedMode === 'plain_text') {
        return `
            <div class="crm-signature-preview-card crm-signature-preview-card-plain">
                <pre>${escapeHtml(buildPlainTextSignatureFallback({
                    senderName,
                    signatureMode: resolvedMode,
                    signatureTemplate: template,
                    signatureHtmlOverride,
                    signatureText
                }))}</pre>
            </div>
        `;
    }

    const displayName = template.displayName || normalizeWhitespace(senderName) || 'Your Name';
    const websiteLabel = normalizeWhitespace(template.websiteUrl).replace(/^https?:\/\//i, '').replace(/\/$/, '');
    const headshotMarkup = template.headshotUrl
        ? `<img src="${escapeHtml(template.headshotUrl)}" alt="${escapeHtml(displayName)}">`
        : `<span>${escapeHtml((displayName || 'Y').charAt(0).toUpperCase())}</span>`;
    const socialLinks = buildSignatureSocialRows(template).filter((entry) => entry.network && entry.url);
    const disclaimerMarkup = template.disclaimerText
        ? `<div class="crm-signature-preview-disclaimer">${escapeHtml(template.disclaimerText)}</div>`
        : '';
    const contactRows = [
        template.phone ? { label: 'T', value: template.phone } : null,
        template.email ? { label: 'E', value: template.email } : null,
        websiteLabel ? { label: 'W', value: websiteLabel } : null
    ].filter(Boolean);
    const contactMarkup = contactRows.length ? `
        <div class="crm-signature-preview-copy crm-signature-preview-copy-contact">
            <div class="crm-signature-preview-contact">
                ${contactRows.map((row) => `
                    <div class="crm-signature-preview-contact-row">
                        <span class="crm-signature-preview-contact-label">${escapeHtml(row.label)}:</span>
                        <span class="crm-signature-preview-contact-value">${escapeHtml(row.value)}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    return `
        <div class="crm-signature-preview-card">
            <div class="crm-signature-preview-top">
                <div class="crm-signature-preview-primary">
                    <strong>${escapeHtml(displayName)}</strong>
                    <span>${escapeHtml(template.jobTitle || 'Your title')}</span>
                    ${socialLinks.length ? `
                        <div class="crm-signature-preview-social">
                            ${socialLinks.map((entry) => `
                                <a href="${escapeHtml(entry.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(entry.network)}">${getSignatureSocialIconMarkup(entry.network)}</a>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
                <div class="crm-signature-preview-avatar">${headshotMarkup}</div>
                ${contactMarkup}
            </div>
            ${(template.ctaHeadline || template.ctaSubtext || template.ctaImageUrl) ? `
                <div class="crm-signature-preview-banner ${template.ctaImageUrl ? 'has-image' : ''}">
                    ${template.ctaImageUrl ? `
                        <div class="crm-signature-preview-banner-media">
                            <img src="${escapeHtml(template.ctaImageUrl)}" alt="${escapeHtml(template.ctaHeadline || 'Banner image')}">
                        </div>
                    ` : ''}
                    <div class="crm-signature-preview-banner-copy">
                        ${template.ctaHeadline ? `<strong>${escapeHtml(template.ctaHeadline)}</strong>` : ''}
                        ${template.ctaSubtext ? `<span>${escapeHtml(template.ctaSubtext)}</span>` : ''}
                        ${template.ctaUrl ? `<em>${escapeHtml(normalizeWhitespace(template.ctaUrl).replace(/^https?:\/\//i, ''))}</em>` : ''}
                    </div>
                </div>
            ` : ''}
            ${disclaimerMarkup}
        </div>
    `;
}


function renderMailboxSignatureBuilder({ mailboxKind = 'personal', sender = null, senderName = '', senderEmail = '' } = {}) {
    const resolvedTemplate = normalizeSignatureTemplateDraft(sender?.signatureTemplate, senderName, senderEmail);
    const resolvedMode = normalizeSignatureModeValue(sender?.signatureMode || (sender?.signatureHtmlOverride ? 'html_override' : (sender?.signatureText ? 'plain_text' : 'template')));
    const activeTab = getSignatureEditorInitialTab(sender, senderName, senderEmail);
    const socialRows = buildSignatureSocialRows(resolvedTemplate);
    const networkOptions = getSignatureSocialNetworkOptions();
    const activeSubpanel = getValidSignatureSubpanel(state.expandedSignatureSubpanel);
    const previewButtonLabel = state.showSignaturePreview ? 'Hide preview' : 'Show preview';

    return `
        <div class="crm-signature-editor" data-mailbox-kind="${escapeHtml(mailboxKind)}">
            <input type="hidden" name="signatureMode" value="${escapeHtml(resolvedMode)}" data-signature-mode-input>
            <div class="crm-signature-editor-head">
                <div class="crm-signature-mode-pill" data-signature-mode-label>${escapeHtml(resolvedMode === 'html_override' ? 'Advanced HTML' : (resolvedMode === 'template' ? 'Template builder' : 'Plain text only'))}</div>
                <div class="crm-signature-tabs" role="tablist" aria-label="Email signature editor">
                    <button class="crm-signature-tab ${activeTab === 'template' ? 'is-active' : ''}" type="button" data-signature-tab-button data-signature-tab="template">Template</button>
                    <button class="crm-signature-tab ${activeTab === 'html' ? 'is-active' : ''}" type="button" data-signature-tab-button data-signature-tab="html">Advanced HTML</button>
                    <button class="crm-signature-tab ${activeTab === 'preview' ? 'is-active' : ''}" type="button" data-signature-tab-button data-signature-tab="preview">Plain Text Preview</button>
                </div>
            </div>

            <section class="crm-signature-panel ${activeTab === 'template' ? 'is-active' : ''}" data-signature-panel="template">
                <div class="crm-signature-template-toolbar">
                    <div class="crm-signature-group-tabs" role="tablist" aria-label="Template builder groups">
                        <button
                            class="crm-signature-group-tab ${activeSubpanel === 'identity' ? 'is-active' : ''}"
                            type="button"
                            data-signature-group-button
                            data-signature-group="identity"
                        >
                            Identity
                        </button>
                        <button
                            class="crm-signature-group-tab ${activeSubpanel === 'media' ? 'is-active' : ''}"
                            type="button"
                            data-signature-group-button
                            data-signature-group="media"
                        >
                            Media
                        </button>
                        <button
                            class="crm-signature-group-tab ${activeSubpanel === 'links' ? 'is-active' : ''}"
                            type="button"
                            data-signature-group-button
                            data-signature-group="links"
                        >
                            Links + CTA
                        </button>
                    </div>
                    <button
                        class="crm-button-ghost crm-signature-preview-toggle"
                        type="button"
                        data-signature-preview-toggle
                    >
                        <i class="fa-regular fa-eye"></i> ${escapeHtml(previewButtonLabel)}
                    </button>
                </div>

                <div class="crm-signature-template-shell ${state.showSignaturePreview ? '' : 'is-preview-hidden-mobile'}" data-signature-template-shell>
                    <div class="crm-signature-template-fields">
                        <section class="crm-signature-section-card ${activeSubpanel === 'identity' ? 'is-active-mobile' : ''}" data-signature-group-panel="identity">
                            <div class="crm-signature-section-head">
                                <div>
                                    <strong>Identity & contact</strong>
                                    <span>Core fields shown across the top row of the signature card.</span>
                                </div>
                            </div>
                            <div class="crm-signature-grid">
                                <label class="crm-settings-field">
                                    <span class="form-label">Display name</span>
                                    <input class="crm-input" name="signatureDisplayName" value="${escapeHtml(resolvedTemplate.displayName || senderName)}" placeholder="Your full name">
                                </label>
                                <label class="crm-settings-field">
                                    <span class="form-label">Job title</span>
                                    <input class="crm-input" name="signatureJobTitle" value="${escapeHtml(resolvedTemplate.jobTitle)}" placeholder="Sales Executive">
                                </label>
                                <label class="crm-settings-field">
                                    <span class="form-label">Phone</span>
                                    <input class="crm-input" name="signaturePhone" value="${escapeHtml(resolvedTemplate.phone)}" placeholder="+1 (555) 555-5555">
                                </label>
                                <label class="crm-settings-field">
                                    <span class="form-label">Email</span>
                                    <input class="crm-input" name="signatureEmail" value="${escapeHtml(resolvedTemplate.email || senderEmail)}" placeholder="you@bluechipsignals.online">
                                </label>
                                <label class="crm-settings-field crm-settings-field-full">
                                    <span class="form-label">Website URL</span>
                                    <input class="crm-input" name="signatureWebsiteUrl" value="${escapeHtml(resolvedTemplate.websiteUrl)}" placeholder="https://bluechipsignals.online">
                                </label>
                            </div>
                        </section>

                        <section class="crm-signature-section-card ${activeSubpanel === 'media' ? 'is-active-mobile' : ''}" data-signature-group-panel="media">
                            <div class="crm-signature-section-head">
                                <div>
                                    <strong>Media</strong>
                                    <span>Keep asset previews compact while still showing exactly what will be used.</span>
                                </div>
                            </div>
                            <div class="crm-signature-asset-grid">
                                ${renderSignatureAssetField({
                                    label: 'Headshot',
                                    inputName: 'signatureHeadshotUpload',
                                    hiddenName: 'signatureHeadshotPath',
                                    currentPath: resolvedTemplate.headshotPath,
                                    currentUrl: resolvedTemplate.headshotUrl,
                                    mailboxKind,
                                    assetKind: 'headshot'
                                })}
                                ${renderSignatureAssetField({
                                    label: 'CTA banner',
                                    inputName: 'signatureBannerUpload',
                                    hiddenName: 'signatureCtaImagePath',
                                    currentPath: resolvedTemplate.ctaImagePath,
                                    currentUrl: resolvedTemplate.ctaImageUrl,
                                    mailboxKind,
                                    assetKind: 'banner'
                                })}
                            </div>
                        </section>

                        <section class="crm-signature-section-card ${activeSubpanel === 'links' ? 'is-active-mobile' : ''}" data-signature-group-panel="links">
                            <div class="crm-signature-section-head">
                                <div>
                                    <strong>Social links, CTA & disclaimer</strong>
                                    <span>Fine-tune the lower card content without stretching the editor into one long column.</span>
                                </div>
                            </div>
                            <div class="crm-signature-grid">
                                ${socialRows.map((entry, index) => `
                                    <div class="crm-signature-social-row">
                                        <label class="crm-settings-field">
                                            <span class="form-label">Social ${index + 1}</span>
                                            <select class="crm-select" name="signatureSocialNetwork${index + 1}">
                                                ${networkOptions.map((option) => `
                                                    <option value="${escapeHtml(option.value)}" ${option.value === entry.network ? 'selected' : ''}>${escapeHtml(option.label)}</option>
                                                `).join('')}
                                            </select>
                                        </label>
                                        <label class="crm-settings-field">
                                            <span class="form-label">Link</span>
                                            <input class="crm-input" name="signatureSocialUrl${index + 1}" value="${escapeHtml(entry.url)}" placeholder="https://...">
                                        </label>
                                    </div>
                                `).join('')}
                                <label class="crm-settings-field">
                                    <span class="form-label">CTA headline</span>
                                    <input class="crm-input" name="signatureCtaHeadline" value="${escapeHtml(resolvedTemplate.ctaHeadline)}" placeholder="Book your health check">
                                </label>
                                <label class="crm-settings-field">
                                    <span class="form-label">CTA link</span>
                                    <input class="crm-input" name="signatureCtaUrl" value="${escapeHtml(resolvedTemplate.ctaUrl)}" placeholder="https://bluechipsignals.online/book">
                                </label>
                                <label class="crm-settings-field crm-settings-field-full">
                                    <span class="form-label">CTA subtext</span>
                                    <textarea class="crm-textarea crm-signature-mini-textarea" name="signatureCtaSubtext" placeholder="Short supporting copy for the banner card.">${escapeHtml(resolvedTemplate.ctaSubtext)}</textarea>
                                </label>
                                <label class="crm-settings-field crm-settings-field-full">
                                    <span class="form-label">Disclaimer</span>
                                    <textarea class="crm-textarea crm-signature-mini-textarea" name="signatureDisclaimerText" placeholder="Confidentiality or compliance note shown in fine print at the bottom of the signature.">${escapeHtml(resolvedTemplate.disclaimerText)}</textarea>
                                </label>
                            </div>
                        </section>
                    </div>

                    <div class="crm-signature-preview-shell crm-signature-preview-shell-template" data-signature-template-preview>
                        <div class="crm-signature-preview-head">
                            <strong>Live preview</strong>
                            <span>The CRM preview matches your theme; sent emails use an email-safe HTML version.</span>
                        </div>
                        <div data-signature-preview>${renderSignaturePreviewCard({
                            senderName,
                            senderEmail,
                            signatureMode: 'template',
                            signatureTemplate: resolvedTemplate,
                            signatureText: sender?.signatureText || ''
                        })}</div>
                    </div>
                </div>
            </section>

            <section class="crm-signature-panel ${activeTab === 'html' ? 'is-active' : ''}" data-signature-panel="html">
                <div class="crm-signature-html-shell">
                    <label class="crm-settings-field crm-settings-field-full">
                        <span class="form-label">Custom HTML signature</span>
                        <textarea class="crm-textarea crm-signature-html-textarea" name="signatureHtmlOverride" placeholder="<table>...</table>">${escapeHtml(sender?.signatureHtmlOverride || '')}</textarea>
                        <span class="panel-subtitle">We sanitize this HTML before sending. Keep it email-client friendly: tables, inline styles, links, and images only.</span>
                    </label>
                    <div class="crm-signature-preview-shell">
                        <div class="crm-signature-preview-head">
                            <strong>Sanitized preview</strong>
                            <span>The sent version strips unsafe tags, scripts, embeds, and external styles.</span>
                        </div>
                        <div data-signature-preview>${renderSignaturePreviewCard({
                            senderName,
                            senderEmail,
                            signatureMode: 'html_override',
                            signatureTemplate: resolvedTemplate,
                            signatureHtmlOverride: sender?.signatureHtmlOverride || '',
                            signatureText: sender?.signatureText || ''
                        })}</div>
                    </div>
                </div>
            </section>

            <section class="crm-signature-panel ${activeTab === 'preview' ? 'is-active' : ''}" data-signature-panel="preview">
                <div class="crm-signature-section-card crm-signature-section-card-plain">
                    <div class="crm-signature-preview-head">
                        <strong>Plain text fallback</strong>
                        <span>This version is used for text-only delivery and legacy email clients.</span>
                    </div>
                    <div class="crm-signature-plain-actions">
                        <button class="crm-button-ghost" type="button" data-signature-set-mode="plain_text">Use Plain Text Only</button>
                    </div>
                    <label class="crm-settings-field crm-settings-field-full">
                        <span class="form-label">Fallback signature text</span>
                        <textarea class="crm-textarea crm-signature-plain-textarea" name="signatureText" data-signature-plain-textarea>${escapeHtml(buildPlainTextSignatureFallback({
                            senderName,
                            signatureMode: resolvedMode,
                            signatureTemplate: resolvedTemplate,
                            signatureHtmlOverride: sender?.signatureHtmlOverride || '',
                            signatureText: sender?.signatureText || ''
                        }))}</textarea>
                        <span class="panel-subtitle">This text stays editable. If you choose “Use Plain Text Only,” this becomes the live signature.</span>
                    </label>
                </div>
            </section>
        </div>
    `;
}


function getSignatureAssetFeedbackKey(mailboxKind = 'personal', assetKind = 'headshot') {
    const normalizedMailboxKind = normalizeWhitespace(mailboxKind).toLowerCase() === 'support' ? 'support' : 'personal';
    const normalizedAssetKind = normalizeWhitespace(assetKind).toLowerCase() === 'banner' ? 'banner' : 'headshot';
    return `${normalizedMailboxKind}-${normalizedAssetKind}-asset-feedback`;
}


function renderSignatureAssetField({ label = '', inputName = '', hiddenName = '', currentPath = '', currentUrl = '', mailboxKind = 'personal', assetKind = 'headshot' } = {}) {
    return `
        <div class="crm-signature-asset-card crm-signature-asset-card-${escapeHtml(assetKind)}">
            <div class="crm-signature-asset-head">
                <strong>${escapeHtml(label)}</strong>
                <span>${currentPath ? 'Uploaded' : 'Optional'}</span>
            </div>
            <div class="crm-signature-asset-preview crm-signature-asset-preview-${escapeHtml(assetKind)} ${currentUrl ? 'has-image' : ''}" data-signature-asset-preview="${escapeHtml(assetKind)}">
                ${currentUrl ? `<img src="${escapeHtml(currentUrl)}" alt="${escapeHtml(label)}">` : '<span>No image selected</span>'}
            </div>
            <input type="hidden" name="${escapeHtml(hiddenName)}" value="${escapeHtml(currentPath)}" data-signature-asset-path="${escapeHtml(assetKind)}">
            <div class="crm-signature-asset-actions" data-inline-feedback-container="${escapeHtml(getSignatureAssetFeedbackKey(mailboxKind, assetKind))}">
                <label class="crm-button-secondary crm-signature-upload-button">
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" name="${escapeHtml(inputName)}" data-signature-upload="${escapeHtml(assetKind)}" data-mailbox-kind="${escapeHtml(mailboxKind)}">
                    <i class="fa-solid fa-cloud-arrow-up"></i> Upload
                </label>
                <button class="crm-button-ghost crm-signature-clear-button" type="button" data-signature-clear-asset="${escapeHtml(assetKind)}">Clear</button>
            </div>
        </div>
    `;
}


function collectSignatureTemplateFromForm(form, { senderName = '', senderEmail = '' } = {}) {
    const formData = new FormData(form);
    const socialLinks = Array.from({ length: 4 }, (_, index) => {
        const rowIndex = index + 1;
        return {
            network: normalizeWhitespace(formData.get(`signatureSocialNetwork${rowIndex}`)).toLowerCase(),
            url: normalizeWhitespace(formData.get(`signatureSocialUrl${rowIndex}`)),
            label: ''
        };
    }).filter((entry) => entry.network && entry.url);

    return normalizeSignatureTemplateDraft({
        displayName: formData.get('signatureDisplayName') || senderName,
        jobTitle: formData.get('signatureJobTitle'),
        phone: formData.get('signaturePhone'),
        email: formData.get('signatureEmail') || senderEmail,
        websiteUrl: formData.get('signatureWebsiteUrl'),
        headshotPath: formData.get('signatureHeadshotPath'),
        headshotUrl: form.querySelector('[data-signature-asset-preview="headshot"] img')?.getAttribute('src') || '',
        socialLinks,
        ctaImagePath: formData.get('signatureCtaImagePath'),
        ctaImageUrl: form.querySelector('[data-signature-asset-preview="banner"] img')?.getAttribute('src') || '',
        ctaHeadline: formData.get('signatureCtaHeadline'),
        ctaSubtext: formData.get('signatureCtaSubtext'),
        ctaUrl: formData.get('signatureCtaUrl'),
        disclaimerText: formData.get('signatureDisclaimerText')
    }, senderName, senderEmail);
}


function collectSignatureDraftFromForm(form) {
    const formData = new FormData(form);
    const senderName = normalizeWhitespace(formData.get('senderName')) || state.session?.name || '';
    const senderEmail = normalizeWhitespace(
        formData.get('signatureEmail')
        || formData.get('senderEmail')
        || formData.get('senderEmailDisplay')
        || state.session?.email
    ).toLowerCase();
    const signatureMode = normalizeSignatureModeValue(formData.get('signatureMode'));
    const signatureTemplate = collectSignatureTemplateFromForm(form, { senderName, senderEmail });
    const signatureHtmlOverride = String(formData.get('signatureHtmlOverride') ?? '');
    const signatureText = String(formData.get('signatureText') ?? '');

    return {
        senderName,
        senderEmail,
        signatureMode,
        signatureTemplate,
        signatureHtmlOverride,
        signatureText
    };
}


function getSignatureModeLabel(value = '') {
    const mode = normalizeSignatureModeValue(value);

    if (mode === 'template') {
        return 'Template builder';
    }

    if (mode === 'html_override') {
        return 'Advanced HTML';
    }

    return 'Plain text only';
}


function setSignatureEditorActiveTab(form, nextTab) {
    const normalizedTab = ['template', 'html', 'preview'].includes(nextTab) ? nextTab : 'template';

    form.querySelectorAll('[data-signature-tab-button]').forEach((button) => {
        button.classList.toggle('is-active', button.dataset.signatureTab === normalizedTab);
    });

    form.querySelectorAll('[data-signature-panel]').forEach((panel) => {
        panel.classList.toggle('is-active', panel.dataset.signaturePanel === normalizedTab);
    });
}


function setSignatureEditorActiveSubpanel(form, nextSubpanel) {
    if (!form) {
        return;
    }

    const normalizedSubpanel = getValidSignatureSubpanel(nextSubpanel);
    state.expandedSignatureSubpanel = normalizedSubpanel;

    form.querySelectorAll('[data-signature-group-button]').forEach((button) => {
        button.classList.toggle('is-active', button.dataset.signatureGroup === normalizedSubpanel);
    });

    form.querySelectorAll('[data-signature-group-panel]').forEach((panel) => {
        panel.classList.toggle('is-active-mobile', panel.dataset.signatureGroupPanel === normalizedSubpanel);
    });
}


function setSignaturePreviewVisibility(form, shouldShow) {
    if (!form) {
        return;
    }

    state.showSignaturePreview = Boolean(shouldShow);
    const templateShell = form.querySelector('[data-signature-template-shell]');

    if (templateShell) {
        templateShell.classList.toggle('is-preview-hidden-mobile', !state.showSignaturePreview);
    }

    form.querySelectorAll('[data-signature-preview-toggle]').forEach((button) => {
        button.innerHTML = `<i class="fa-regular fa-eye"></i> ${escapeHtml(state.showSignaturePreview ? 'Hide preview' : 'Show preview')}`;
    });
}


function updateSignatureEditorPreview(form, { preservePlainText = false } = {}) {
    if (!form) {
        return;
    }

    const draft = collectSignatureDraftFromForm(form);
    const editor = form.querySelector('.crm-signature-editor');
    setMailboxSignatureDraft(editor?.dataset.mailboxKind, draft);
    const previewMarkup = renderSignaturePreviewCard(draft);

    form.querySelectorAll('[data-signature-preview]').forEach((previewNode) => {
        previewNode.innerHTML = previewMarkup;
    });

    const modeLabel = form.querySelector('[data-signature-mode-label]');

    if (modeLabel) {
        modeLabel.textContent = getSignatureModeLabel(draft.signatureMode);
    }

    const plainTextArea = form.querySelector('[data-signature-plain-textarea]');

    if (plainTextArea && (!preservePlainText || draft.signatureMode !== 'plain_text')) {
        plainTextArea.value = buildPlainTextSignatureFallback(draft);
    }
}


function setSignatureEditorMode(form, mode, { activateTab = true } = {}) {
    const normalizedMode = normalizeSignatureModeValue(mode);
    const modeInput = form?.querySelector('[data-signature-mode-input]');

    if (modeInput) {
        modeInput.value = normalizedMode;
    }

    if (activateTab) {
        setSignatureEditorActiveTab(form, normalizedMode === 'html_override' ? 'html' : (normalizedMode === 'template' ? 'template' : 'preview'));
    }

    updateSignatureEditorPreview(form, { preservePlainText: normalizedMode === 'plain_text' });
}


function clearSignatureAsset(form, assetKind = 'headshot') {
    if (!form) {
        return;
    }

    const normalizedAssetKind = normalizeWhitespace(assetKind).toLowerCase() === 'banner' ? 'banner' : 'headshot';
    const assetLabel = normalizedAssetKind === 'banner' ? 'CTA banner' : 'Headshot';
    const mailboxKind = normalizeWhitespace(form.querySelector('.crm-signature-editor')?.dataset.mailboxKind).toLowerCase() === 'support' ? 'support' : 'personal';
    const hiddenInput = form.querySelector(`[data-signature-asset-path="${normalizedAssetKind}"]`);
    const previewContainer = form.querySelector(`[data-signature-asset-preview="${normalizedAssetKind}"]`);
    const assetCard = previewContainer?.closest('.crm-signature-asset-card');
    const assetStatusLabel = assetCard?.querySelector('.crm-signature-asset-head span');

    if (hiddenInput) {
        hiddenInput.value = '';
    }

    if (previewContainer) {
        setSignatureAssetPreview(previewContainer, '', assetLabel);
    }

    if (assetStatusLabel) {
        assetStatusLabel.textContent = 'Optional';
    }

    updateSignatureEditorPreview(form, { preservePlainText: normalizeSignatureModeValue(form.querySelector('[data-signature-mode-input]')?.value) === 'plain_text' });
    showInlineActionFeedback(getSignatureAssetFeedbackKey(mailboxKind, normalizedAssetKind), `${assetLabel} removed from this draft.`, 'success');
}


function setSignatureAssetPreview(previewContainer, imageUrl = '', altText = 'Signature image') {
    if (!previewContainer) {
        return;
    }

    const previousObjectUrl = normalizeWhitespace(previewContainer.dataset.objectUrl);

    if (previousObjectUrl && previousObjectUrl.startsWith('blob:') && previousObjectUrl !== imageUrl) {
        try {
            URL.revokeObjectURL(previousObjectUrl);
        } catch (_error) {
            // Ignore browser cleanup failures.
        }
    }

    if (imageUrl) {
        previewContainer.classList.add('has-image');
        previewContainer.dataset.objectUrl = imageUrl.startsWith('blob:') ? imageUrl : '';
        previewContainer.innerHTML = `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(altText)}">`;
        return;
    }

    previewContainer.classList.remove('has-image');
    previewContainer.dataset.objectUrl = '';
    previewContainer.innerHTML = '<span>No image selected</span>';
}


function buildEmailThreadLeadLabel(thread) {
    const leadId = normalizeWhitespace(thread?.leadId);

    if (!leadId) {
        return '';
    }

    const lead = getAccessibleClientById(leadId);
    return lead?.fullName || `Lead #${leadId}`;
}


function buildReplySubject(subject = '') {
    const normalizedSubject = normalizeWhitespace(subject);

    if (!normalizedSubject) {
        return 'Re: No subject';
    }

    return /^re:/i.test(normalizedSubject)
        ? normalizedSubject
        : `Re: ${normalizedSubject}`;
}


function normalizeEmailBodyForDisplay(value = '') {
    return String(value ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .trim();
}


function htmlToPlainTextForEmail(html = '') {
    const raw = String(html ?? '').trim();
    if (!raw) return '';
    return raw
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}


function sanitizeEmailBodyHtml(html = '') {
    let h = String(html ?? '').trim();
    if (!h) return '';
    h = h
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|video|audio|svg|math|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
        .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|video|audio|svg|math|meta|link|base)\b[^>]*\/?>/gi, '')
        .replace(/\son[a-z-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\shref\s*=\s*["']?\s*javascript:[^"'>\s]*/gi, ' href="#"');
    return h;
}


function splitEmailBodyForDisplay(value = '') {
    const normalizedBody = normalizeEmailBodyForDisplay(value);

    if (!normalizedBody) {
        return {
            body: '',
            quoted: ''
        };
    }

    const lines = normalizedBody.split('\n');
    const quoteStartIndex = lines.findIndex((line, index) => {
        const normalizedLine = line.trim();
        const nextLine = (lines[index + 1] || '').trim();

        if (!normalizedLine) {
            return false;
        }

        if (/^>/.test(normalizedLine)) {
            return true;
        }

        if (/^On .+ wrote:$/i.test(normalizedLine)) {
            return true;
        }

        if (/^From:\s/i.test(normalizedLine) && (/^Sent:\s/i.test(nextLine) || /^Date:\s/i.test(nextLine))) {
            return true;
        }

        return false;
    });

    if (quoteStartIndex <= 0) {
        return {
            body: normalizedBody,
            quoted: ''
        };
    }

    return {
        body: lines.slice(0, quoteStartIndex).join('\n').trim(),
        quoted: lines.slice(quoteStartIndex).join('\n').trim()
    };
}


function renderEmailMessageTextBlock(value = '', className = 'crm-email-message-body') {
    const normalizedValue = normalizeEmailBodyForDisplay(value);

    if (!normalizedValue) {
        return '';
    }

    return `<div class="${className}">${escapeHtml(normalizedValue)}</div>`;
}


function renderEmailThreadMessage(message) {
    const isIncoming = message.direction === 'incoming';
    const primaryLabel = isIncoming
        ? (message.senderName || message.senderEmail || 'Unknown sender')
        : (message.senderDisplayName || message.senderName || 'You');
    const secondaryLabel = isIncoming
        ? (message.senderEmail || 'No email')
        : (message.toEmail || 'No recipient');
    const avatarLabel = (primaryLabel || '?').charAt(0).toUpperCase();

    const plainText = normalizeEmailBodyForDisplay(message.bodyText || '');
    const rawHtml = message.bodyHtml || '';
    const hasPlain = plainText.length > 0;
    const hasHtml = Boolean(normalizeEmailBodyForDisplay(rawHtml).length);
    const snippet = normalizeEmailBodyForDisplay(message.snippet || '');

    let bubbleMarkup;
    if (hasPlain) {
        const { body, quoted } = splitEmailBodyForDisplay(message.bodyText || '');
        const bubbleBody = body || plainText || 'No content.';
        bubbleMarkup = renderEmailMessageTextBlock(bubbleBody)
            + (quoted ? `
                <div class="crm-email-message-quote">
                    <div class="crm-email-message-quote-label">Earlier in the thread</div>
                    ${renderEmailMessageTextBlock(quoted, 'crm-email-message-quote-copy')}
                </div>
            ` : '');
    } else if (hasHtml) {
        const sanitized = sanitizeEmailBodyHtml(rawHtml);
        const useHtml = sanitized && sanitized.trim().length > 20;
        if (useHtml) {
            bubbleMarkup = `<div class="crm-email-message-body crm-email-message-body--html">${sanitized}</div>`;
        } else {
            const plainFromHtml = htmlToPlainTextForEmail(rawHtml);
            const fallback = plainFromHtml || snippet || 'No content.';
            bubbleMarkup = renderEmailMessageTextBlock(fallback);
        }
    } else {
        const fallback = snippet || 'No content.';
        bubbleMarkup = renderEmailMessageTextBlock(fallback);
    }

    return `
        <div class="crm-email-message-row ${isIncoming ? 'incoming' : 'outgoing'}">
            <article class="crm-email-message-card ${isIncoming ? 'incoming' : 'outgoing'}">
                <div class="crm-email-message-head">
                    <div class="crm-email-message-person">
                        <span class="crm-email-message-avatar">${escapeHtml(avatarLabel)}</span>
                        <div>
                            <strong>${escapeHtml(primaryLabel)}</strong>
                            <div class="panel-subtitle">${escapeHtml(secondaryLabel)}</div>
                        </div>
                    </div>
                    <span>${escapeHtml(formatDateTime(message.receivedAt || message.sentAt || message.createdAt))}</span>
                </div>
                <div class="crm-email-message-bubble">
                    ${bubbleMarkup}
                </div>
            </article>
        </div>
    `;
}


function buildReplyRecipientList(thread, { includeAll = false } = {}) {
    const selectedMailbox = getEmailWorkspaceSelectedMailbox();
    const latestMessage = Array.isArray(thread?.messages) && thread.messages.length
        ? thread.messages[thread.messages.length - 1]
        : null;
    const participants = Array.isArray(latestMessage?.participants) && latestMessage.participants.length
        ? latestMessage.participants
        : (Array.isArray(thread?.participants) ? thread.participants : []);
    const mailboxEmail = normalizeEmailAddress(selectedMailbox?.senderEmail);
    const fromParticipants = participants.filter((participant) => participant.role === 'from' && participant.email !== mailboxEmail);
    const allToParticipants = participants.filter((participant) => participant.role === 'to' && participant.email !== mailboxEmail);
    const toParticipants = includeAll
        ? allToParticipants
        : (fromParticipants.length ? [] : allToParticipants);

    return dedupeStrings([
        ...fromParticipants.map((participant) => participant.email),
        ...toParticipants.map((participant) => participant.email)
    ].filter(Boolean)).join(', ');
}


function renderEmailWorkspacePage() {
    const mailboxes = getEmailWorkspaceMailboxes();
    const selectedMailbox = getEmailWorkspaceSelectedMailbox();
    const selectedThread = state.emailWorkspace.selectedThread;
    const isComposing = state.emailWorkspace.previewMode === 'compose';

    return `
        <div class="crm-email-page">
            <section class="crm-email-shell">
                <aside class="crm-email-rail">
                    <div class="crm-email-rail-card">
                        <div class="crm-email-rail-header">
                            <span class="crm-kicker"><i class="fa-solid fa-envelope-open-text"></i> Email</span>
                            <h1>Inbox</h1>
                            <p>Keep every mailbox conversation inside the CRM workspace.</p>
                        </div>

                        <button class="crm-button crm-email-compose-button" type="button" data-action="open-email-composer">
                            <i class="fa-solid fa-pen-to-square"></i> Compose
                        </button>

                        ${mailboxes.length ? `
                            <label class="crm-settings-field">
                                <span class="form-label">Mailbox</span>
                                <select class="crm-select" data-action="select-email-mailbox">
                                    ${mailboxes.map((mailbox) => `
                                        <option value="${escapeHtml(mailbox.id)}" ${selectedMailbox?.id === mailbox.id ? 'selected' : ''}>${escapeHtml(formatMailboxSenderLabel(mailbox, mailbox.kind === 'support' ? 'Support' : state.session?.name || 'Mailbox'))}</option>
                                    `).join('')}
                                </select>
                            </label>
                        ` : `
                            <div class="crm-admin-empty compact">
                                <div>Connect a mailbox in Settings to open the CRM inbox.</div>
                            </div>
                        `}

                        <div class="crm-email-folder-list">
                            ${[
                                ['INBOX', 'Inbox', 'fa-inbox'],
                                ['SENT', 'Sent', 'fa-paper-plane'],
                                ['ALL', 'All mail', 'fa-layer-group']
                            ].map(([value, label, icon]) => `
                                <button
                                    class="crm-email-folder-button ${state.emailWorkspace.selectedFolder === value ? 'active' : ''}"
                                    type="button"
                                    data-action="select-email-folder"
                                    data-folder="${value}"
                                >
                                    <span><i class="fa-solid ${icon}"></i> ${label}</span>
                                    ${value === 'INBOX' ? `<strong>${Number(state.emailWorkspace.threads.filter((thread) => Number(thread.unreadCount) > 0).length || 0)}</strong>` : ''}
                                </button>
                            `).join('')}
                        </div>

                        <div class="crm-email-sync-card">
                            <div>
                                <div class="crm-email-sync-label">Sync status</div>
                                <div class="crm-email-sync-copy">${escapeHtml(buildEmailSyncSummary(selectedMailbox))}</div>
                            </div>
                            <div class="crm-email-sync-actions">
                                <button class="crm-button-secondary" type="button" data-action="sync-email-mailbox" ${selectedMailbox && !state.emailWorkspace.isSyncing ? '' : 'disabled'}>
                                    <i class="fa-solid ${state.emailWorkspace.isSyncing ? 'fa-circle-notch fa-spin' : 'fa-rotate'}"></i> Refresh
                                </button>
                                <button class="crm-button-ghost crm-email-full-resync" type="button" data-action="sync-email-mailbox" data-force-full-resync="true" title="Re-fetch bodies for recent emails (fixes blank previews)" ${selectedMailbox && !state.emailWorkspace.isSyncing ? '' : 'disabled'}>
                                    <i class="fa-solid fa-wrench"></i> Repair
                                </button>
                            </div>
                        </div>

                        ${!mailboxes.length ? `
                            <button class="crm-button-ghost" type="button" data-action="jump-to-view" data-view="settings" data-settings-section="personal_mailbox" data-mailbox-kind="personal">
                                <i class="fa-solid fa-gear"></i> Open Settings
                            </button>
                        ` : ''}
                    </div>
                </aside>

                <section class="crm-email-list-pane">
                    <div class="crm-email-list-toolbar">
                        <div>
                            <h2>Conversations</h2>
                            <p>${escapeHtml(selectedMailbox ? `Viewing ${selectedMailbox.senderEmail}` : 'Choose a mailbox to start.')}</p>
                        </div>
                        <label class="crm-email-search">
                            <i class="fa-solid fa-magnifying-glass"></i>
                            <input
                                class="crm-input"
                                type="search"
                                id="crm-email-search"
                                placeholder="Search sender, subject, snippet..."
                                value="${escapeHtml(state.emailWorkspace.searchQuery)}"
                            >
                        </label>
                    </div>

                    ${state.emailWorkspace.isLoading ? `
                        <div class="crm-admin-empty compact">
                            <div><i class="fa-solid fa-circle-notch fa-spin"></i> Loading mailbox threads...</div>
                        </div>
                    ` : !selectedMailbox ? `
                        <div class="crm-admin-empty compact">
                            <div>No connected mailbox is available for this CRM session yet.</div>
                        </div>
                    ` : state.emailWorkspace.threads.length ? `
                        <div class="crm-email-thread-list">
                            ${state.emailWorkspace.threads.map((thread) => `
                                <article class="crm-email-thread-row ${state.emailWorkspace.selectedThreadId === thread.id && !isComposing ? 'active' : ''} ${Number(thread.unreadCount) > 0 ? 'is-unread' : ''}">
                                    <div class="crm-email-thread-actions">
                                        <button
                                            class="crm-email-thread-star ${thread.isStarred ? 'active' : ''}"
                                            type="button"
                                            data-action="toggle-email-thread-star"
                                            data-thread-id="${escapeHtml(thread.id)}"
                                            aria-label="${thread.isStarred ? 'Remove star from thread' : 'Star thread'}"
                                        >
                                            <i class="fa-solid fa-star"></i>
                                        </button>
                                        <button
                                            class="crm-email-thread-delete"
                                            type="button"
                                            data-action="delete-email-thread"
                                            data-thread-id="${escapeHtml(thread.id)}"
                                            aria-label="Delete conversation"
                                        >
                                            <i class="fa-solid fa-trash"></i>
                                        </button>
                                    </div>
                                    <button
                                        class="crm-email-thread-button"
                                        type="button"
                                        data-action="open-email-thread"
                                        data-thread-id="${escapeHtml(thread.id)}"
                                    >
                                        <div class="crm-email-thread-topline">
                                            <strong>${escapeHtml(thread.participantSummary || 'Unknown sender')}</strong>
                                            <span>${escapeHtml(formatEmailThreadTimestamp(thread.latestMessageAt))}</span>
                                        </div>
                                        <div class="crm-email-thread-subject-line">
                                            <span class="crm-email-thread-subject">${escapeHtml(thread.subject || 'No subject')}</span>
                                            ${thread.leadId ? `<span class="summary-chip">${escapeHtml(buildEmailThreadLeadLabel(thread))}</span>` : ''}
                                            ${Number(thread.unreadCount) > 0 ? `<span class="crm-email-unread-pill">${escapeHtml(thread.unreadCount)}</span>` : ''}
                                        </div>
                                        <div class="crm-email-thread-snippet">${escapeHtml(thread.snippet || 'No preview available yet.')}</div>
                                    </button>
                                </article>
                            `).join('')}
                        </div>
                    ` : `
                        <div class="crm-admin-empty compact">
                            <div>No conversations matched this folder yet. Sync the mailbox or start a new email.</div>
                        </div>
                    `}
                </section>

                <section class="crm-email-preview-pane ${isComposing ? 'is-compose' : ''}">
                    ${isComposing
                        ? renderEmailWorkspaceComposer()
                        : selectedThread
                            ? renderEmailThreadPreview(selectedThread)
                            : renderEmailWorkspaceEmptyPreview(selectedMailbox)}
                </section>
            </section>
        </div>
    `;
}


function buildEmailSyncSummary(selectedMailbox) {
    if (!selectedMailbox) {
        return 'No mailbox selected yet.';
    }

    const syncState = (
        Array.isArray(selectedMailbox.syncState) && selectedMailbox.syncState.length
            ? selectedMailbox.syncState
            : state.emailWorkspace.syncStatus.filter((entry) => entry.mailboxSenderId === selectedMailbox.id)
    ).filter((entry) => ['INBOX', 'SENT'].includes(entry.folder));

    if (!syncState.length) {
        return 'Mailbox connected. Run the first sync to pull inbox and sent mail.';
    }

    const latestEntry = [...syncState].sort((left, right) => Date.parse(right.lastSyncedAt || 0) - Date.parse(left.lastSyncedAt || 0))[0];

    if (latestEntry?.lastError) {
        return latestEntry.lastError;
    }

    return latestEntry?.lastSyncedAt
        ? `Last synced ${formatDateTime(latestEntry.lastSyncedAt)}`
        : 'Ready to sync';
}


function renderEmailWorkspaceEmptyPreview(selectedMailbox) {
    if (!selectedMailbox) {
        return `
            <div class="crm-email-empty-preview">
                <i class="fa-solid fa-envelope-circle-check"></i>
                <h2>Connect a mailbox</h2>
                <p>Once a mailbox is connected, incoming and outgoing email will appear here.</p>
            </div>
        `;
    }

    return `
        <div class="crm-email-empty-preview">
            <i class="fa-solid fa-comments"></i>
            <h2>Select a conversation</h2>
            <p>Choose a thread from the list to preview messages, reply, or open the linked lead.</p>
        </div>
    `;
}


function renderEmailThreadPreview(thread) {
    const leadLabel = buildEmailThreadLeadLabel(thread);

    return `
        <div class="crm-email-preview-card">
            <div class="crm-email-preview-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-comments"></i> Conversation</span>
                    <h2>${escapeHtml(thread.subject || 'No subject')}</h2>
                    <p>${escapeHtml(thread.participantSummary || 'Unknown sender')}</p>
                </div>
                <div class="crm-email-preview-actions">
                    <button class="crm-button-secondary" type="button" data-action="reply-email-thread">
                        <i class="fa-solid fa-reply"></i> Reply
                    </button>
                    <button class="crm-button-ghost" type="button" data-action="reply-all-email-thread">
                        <i class="fa-solid fa-reply-all"></i> Reply all
                    </button>
                    ${thread.leadId ? `
                        <button class="crm-button-ghost" type="button" data-action="open-lead-page" data-client-id="${escapeHtml(thread.leadId)}">
                            <i class="fa-solid fa-user-large"></i> ${escapeHtml(leadLabel)}
                        </button>
                    ` : ''}
                    <button class="crm-button-ghost crm-email-delete" type="button" data-action="delete-email-thread" data-thread-id="${escapeHtml(thread.id)}" title="Delete this conversation">
                        <i class="fa-solid fa-trash"></i> Delete
                    </button>
                </div>
            </div>

            <div class="crm-email-preview-meta">
                <span class="summary-chip">${escapeHtml(formatEmailThreadTimestamp(thread.latestMessageAt))}</span>
                <span class="summary-chip">${escapeHtml(titleCase(thread.lastMessageDirection || 'incoming'))}</span>
                <span class="summary-chip">${escapeHtml(titleCase(thread.lastMessageDisplayStatus || thread.lastMessageStatus || 'received'))}</span>
            </div>

            <div class="crm-email-message-stack">
                ${(thread.messages || []).map((message) => renderEmailThreadMessage(message)).join('')}
            </div>
        </div>
    `;
}


function renderEmailWorkspaceComposer() {
    const lead = getEmailComposerLead();
    const senderOptions = getEmailSenderOptions();
    const draft = {
        ...createDefaultEmailComposerState(),
        ...state.emailComposer,
        emailFormat: state.emailComposer.emailFormat === 'html' ? 'html' : 'plain',
        bodyHtml: String(state.emailComposer.bodyHtml ?? '')
    };
    const defaultSenderMode = resolveEmailComposerSenderMode(draft.senderMode, senderOptions);
    const leadEmail = normalizeEmailAddress(lead?.email);

    return `
        <div class="crm-email-compose-pane">
            <div class="crm-email-preview-head">
                <div>
                    <span class="crm-kicker"><i class="fa-solid fa-pen-to-square"></i> Compose</span>
                    <h2>${escapeHtml(draft.composeMode === 'reply-all' ? 'Reply all' : (draft.composeMode === 'reply' ? 'Reply' : 'New email'))}</h2>
                    <p>${escapeHtml(lead ? `Linked to ${lead.fullName || 'this lead'} while the recipient stays on ${leadEmail || 'the saved address'}.` : 'Send outbound email from your connected mailbox without leaving CRM.')}</p>
                </div>
                <button class="crm-button-ghost" type="button" data-action="close-email-compose">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            ${!senderOptions.length ? `
                <div class="crm-admin-empty compact">
                    <div>Connect your mailbox in Settings before sending CRM email.</div>
                </div>
                <div class="drawer-actions">
                    <button class="crm-button-secondary" type="button" data-action="jump-to-view" data-view="settings" data-settings-section="personal_mailbox" data-mailbox-kind="personal">
                        <i class="fa-solid fa-gear"></i> Open Settings
                    </button>
                </div>
            ` : `
                <form id="email-compose-form" class="crm-email-workspace-form">
                    <input type="hidden" name="leadId" value="${escapeHtml(draft.leadId || '')}">
                    <input type="hidden" name="threadId" value="${escapeHtml(draft.threadId || '')}">
                    <input type="hidden" name="inReplyTo" value="${escapeHtml(draft.inReplyTo || '')}">
                    <input type="hidden" name="references" value="${escapeHtml(draft.references || '')}">
                    <input type="hidden" name="composeMode" value="${escapeHtml(draft.composeMode || 'new')}">
                    <div class="form-grid">
                        <label class="form-field form-field-full">
                            <span class="form-label">To</span>
                            <input
                                class="crm-input"
                                name="recipientEmail"
                                type="text"
                                value="${escapeHtml(draft.recipientEmail || '')}"
                                placeholder="name@example.com, second@example.com"
                                autocomplete="off"
                                required
                            >
                            <span class="panel-subtitle">Use commas to send to multiple recipients.</span>
                        </label>
                        ${lead ? `
                            <div class="crm-email-drawer-note form-field-full">
                                Logged to this lead only while the recipient stays on <strong>${escapeHtml(leadEmail || 'the saved lead email')}</strong>.
                            </div>
                        ` : ''}
                        <label class="form-field">
                            <span class="form-label">From</span>
                            ${senderOptions.length > 1 ? `
                                <select class="crm-select" name="senderMode">
                                    ${senderOptions.map((option) => `
                                        <option value="${escapeHtml(option.value)}" ${option.value === defaultSenderMode ? 'selected' : ''}>${escapeHtml(option.label)}</option>
                                    `).join('')}
                                </select>
                            ` : `
                                <input type="hidden" name="senderMode" value="${escapeHtml(defaultSenderMode)}">
                                <input class="crm-input" value="${escapeHtml(senderOptions[0]?.label || 'Personal mailbox')}" readonly>
                            `}
                        </label>
                        ${buildEmailTemplateControlsHtml(state.emailTemplates)}
                        <label class="form-field form-field-full">
                            <span class="form-label">Subject</span>
                            <input
                                class="crm-input"
                                name="subject"
                                value="${escapeHtml(draft.subject || '')}"
                                placeholder="Follow-up from Blue Chip Signals"
                                maxlength="160"
                                required
                            >
                        </label>
                        ${buildEmailComposeBodySection(draft)}
                    </div>
                    <div class="drawer-actions">
                        <button class="crm-button" type="submit"><i class="fa-solid fa-paper-plane"></i> Send Email</button>
                        <button class="crm-button-ghost" type="button" data-action="close-email-compose">Cancel</button>
                    </div>
                </form>
            `}
        </div>
    `;
}


    return {
        formatEmailThreadTimestamp,
        getMailboxSignaturePlaceholder,
        normalizeSignatureModeValue,
        createDefaultSignatureTemplate,
        normalizeSignatureTemplateDraft,
        getSignatureEditorInitialTab,
        buildSignatureSocialRows,
        getSignatureSocialNetworkOptions,
        getSignatureSocialIconMarkup,
        buildPlainTextSignatureFallback,
        sanitizeSignatureHtmlPreview,
        renderSignaturePreviewCard,
        renderMailboxSignatureBuilder,
        getSignatureAssetFeedbackKey,
        renderSignatureAssetField,
        collectSignatureTemplateFromForm,
        collectSignatureDraftFromForm,
        getSignatureModeLabel,
        setSignatureEditorActiveTab,
        setSignatureEditorActiveSubpanel,
        setSignaturePreviewVisibility,
        updateSignatureEditorPreview,
        setSignatureEditorMode,
        clearSignatureAsset,
        setSignatureAssetPreview,
        buildEmailThreadLeadLabel,
        buildReplySubject,
        normalizeEmailBodyForDisplay,
        htmlToPlainTextForEmail,
        sanitizeEmailBodyHtml,
        splitEmailBodyForDisplay,
        renderEmailMessageTextBlock,
        renderEmailThreadMessage,
        buildReplyRecipientList,
        renderEmailWorkspacePage,
        buildEmailSyncSummary,
        renderEmailWorkspaceEmptyPreview,
        renderEmailThreadPreview,
        renderEmailWorkspaceComposer
    };
}
