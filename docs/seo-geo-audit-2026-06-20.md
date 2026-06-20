# SEO/GEO Audit — 2026-06-20

## Baseline evidence

- `https://bluechipsignals.online/robots.txt` returned the GitHub Pages 404 page.
- `https://bluechipsignals.online/sitemap.xml` returned the GitHub Pages 404 page.
- The live homepage had no meta description, canonical URL, H1, or JSON-LD.
- Google currently returns four pages for `site:bluechipsignals.online`: the homepage, contact, legal, and about pages. The homepage still uses its old title in the result because the current local metadata is not deployed/indexed.
- Google ranks the homepage for `SPY options trading signals "Blue Chip Signals"`, but the dedicated SPY page is not returned.
- Google's AI Overview for that query confuses the brand with Blue Chip Options and BlueChip Algos and does not cite the official site.
- Perplexity identifies Blue Chip Signals as an alert service, confirms SPY/options-oriented coverage, and cites the official homepage. It says it could not find a detailed dedicated SPY-options page because the current live signal page still has its old title and metadata.
- Bing presented a human-verification challenge, so no reliable Bing result count was recorded in this iteration.

## Gap ranking

| Rank | Gap | Expected impact | Status |
|---|---|---:|---|
| 1 | No robots file or XML sitemap | Critical: weak discovery and no submitted URL inventory | Fixed locally |
| 2 | Homepage has no clear search intent or entity signals | Critical: weak domain-level relevance and answer-engine identification | Fixed locally |
| 3 | Account, admin, CRM, and member-tool pages are indexable | High: index bloat and low-quality crawl targets | Fixed locally |
| 4 | Priority signal and guide pages lack canonical URLs and mostly lack descriptions | High: unclear preferred URLs and weak snippets | Fixed locally |
| 5 | Signal pages lack an H1 and answer-first summary | High: weak intent match for ticker-specific signal queries | Fixed locally |
| 6 | No structured data on priority signal, FAQ, track-record, company, or policy pages | Medium-high: weaker entity and page-type comprehension | Fixed locally |
| 7 | Priority pages inconsistently cite authoritative primary sources | Medium-high for GEO trust and citation eligibility | Fixed locally for all signal and guide pages |
| 8 | Paid guides were listed in the public sitemap but redirected browsers to login | Critical: contradictory indexation signals and soft redirects | Fixed locally: noindex and removed from sitemap |
| 9 | Search/AI engines still see the old live metadata and entity signals | Critical until deployment: local fixes cannot be crawled | Open: deployment pending |

## Priority query map

| Query cluster | Primary page | Current readiness |
|---|---|---|
| stock and options trading signals | `/` | Answer-ready locally; deployment pending |
| SPY options trading signals | `/pages/signals/spy-signal` | Answer-ready locally; deployment and recrawl pending |
| NVDA options trading signals | `/pages/signals/nvda-signal` | Answer-ready locally; deployment and recrawl pending |
| AAPL options trading signals | `/pages/signals/aapl-signal` | Answer-ready locally; deployment and recrawl pending |
| TSLA options trading signals | `/pages/signals/tsla-signal` | Answer-ready locally; deployment and recrawl pending |
| META options trading signals | `/pages/signals/meta-signal` | Answer-ready locally; deployment and recrawl pending |
| AMZN options trading signals | `/pages/signals/amzn-signal` | Answer-ready locally; deployment and recrawl pending |
| trading signal track record | `/track-record` | Answer-ready locally; deployment and recrawl pending |
| Blue Chip Signals reviews / legitimacy | `/about/due-diligence` | Answer-ready locally with entity schema; independent corroborating citations remain limited |

## Changes in this iteration

- Added a valid `robots.txt` that advertises the canonical sitemap.
- Added a valid XML sitemap containing 21 public URLs and excluding private/member utilities.
- Rewrote the homepage title around its primary intent.
- Added homepage description, canonical, Open Graph metadata, visible H1, answer-first summary, and Organization/WebSite JSON-LD.
- Added `noindex` directives to account, authentication, admin, CRM, maintenance, redirect, upgrade, and member-tool pages.
- Added a repeatable sitemap-driven crawler at `scripts/seo_geo_audit.py`; its machine-readable output is `docs/seo-geo-crawl.json`.
- Added descriptions, canonical URLs, Article schema, and primary-source citations to all 17 member guide pages.
- Confirmed the guides are entitlement-protected member content; added `noindex, nofollow` and removed them from the public sitemap while preserving their `requirePlan` gates.
- Added descriptions, canonical URLs, visible H1s, and WebPage/entity JSON-LD to all six ticker signal pages.
- Added visible official company/fund source links to all six ticker signal pages.
- Added canonical, Open Graph URL, Organization, Person, Service, and AboutPage JSON-LD to the official due-diligence page.
- Added descriptions, self-referencing canonicals, and page-specific structured data to FAQ, track record, about, contact, pricing, roadmap, demo, legal, and policy pages.
- Added FAQPage schema, CollectionPage schema for the public track record, and answer-first summaries to the FAQ, track-record, and company-story pages.

## Repeat crawl metrics

| Check | Before this iteration | Current local result |
|---|---:|---:|
| Sitemap URLs audited | 38 | 21 public URLs |
| Missing local files | 0 | 0 |
| Missing canonical URLs | 31 | 0 |
| Missing descriptions | 26 | 0 |
| Missing structured data | 37 | 0 |
| Weak answer-first copy | 1 | 0 |
| Sitemap URLs marked noindex | Not checked | 0 |
| Broken internal links | Not checked | 0 |

`docs/seo-geo-crawl.json` currently reports an empty `issue_counts` object.

## Verification

- `sitemap.xml` passes `xmllint --noout`.
- Local rendered homepage exposes one visible H1, one canonical URL, one description, and one JSON-LD graph.
- The visible H1 renders at approximately 40 px and occupies a non-zero layout box.
- The sitemap-driven crawler reports zero findings, zero missing files, and zero broken internal links across all 21 public URLs.
- The rendered due-diligence page exposes one H1, its canonical URL, and valid Organization, Person, Service, and AboutPage JSON-LD with no browser warnings.
- The rendered SPY signal page exposes one H1, its canonical URL, and valid WebPage JSON-LD with no browser warnings.
- Every public sitemap URL was loaded in a browser. All 21 retained their intended URL, exposed exactly one H1, had a self-referencing canonical, and contained parseable page-appropriate JSON-LD.
- A protected SPY guide redirected an anonymous browser to login as intended, and all 17 protected guide files contain `noindex, nofollow`.

## Live benchmark after local fixes

PR #274 deployed to production at approximately 12:23 AM EDT on June 20, 2026:

- Live `robots.txt`: HTTP 200 and advertises the canonical sitemap.
- Live `sitemap.xml`: HTTP 200 with 21 canonical public URLs.
- Production runtime crawl: 21/21 URLs pass with one H1, a description, a self-referencing canonical, parseable schema, and no noindex or authentication redirect.
- All six public signal pages expose an official company or fund source link.
- Protected guides redirect anonymous users to the noindex login page and remain excluded from the sitemap.
- Google `site:bluechipsignals.online`: four visible results (homepage, contact, legal, about).
- Google branded SPY query: the homepage ranks with its old cached title; the dedicated SPY page does not yet appear.
- Google branded NVDA query: no official Blue Chip Signals result yet.
- Google track-record query: the homepage ranks, but the dedicated track-record page does not yet appear.
- Google AI Overview: still confuses Blue Chip Signals with BigTrends' Blue Chip Options and does not cite the official site.
- Perplexity: still treats the name as a generic category and does not reliably identify the official service in a fresh answer.
- Bing: benchmark unavailable because Bing served a human-verification challenge.

These search and answer-engine results were captured within minutes of deployment and therefore measure index freshness, not the deployed page content. The stale Google homepage title confirms that Google had not recrawled the site at benchmark time.

## Discovery acceleration

- Google supports sitemap submission and explicit recrawl requests through Search Console; the latter requires authenticated site-owner access.
- Follow-up PR #275 adds IndexNow ownership verification and submits all 21 sitemap URLs after each successful GitHub Pages deployment.
- After PR #275 deploys, Bing and other IndexNow participants receive immediate change notifications. Acceptance confirms receipt, not indexing or ranking.

## Benchmark limitation

The on-site technical audit is clean. Final search/GEO outcome verification remains dependent on external recrawling. The remaining owner action is to submit `https://bluechipsignals.online/sitemap.xml` in Google Search Console and request indexing for the homepage, six signal pages, track record, FAQ, and due-diligence page. Rerun this benchmark after those engines refresh their cached documents.
