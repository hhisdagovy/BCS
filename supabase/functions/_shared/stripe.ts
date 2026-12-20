import { LIVE_TICKERS, normalizeLiveTicker, SIGNUM_TICKERS } from './tickers.ts'

export const ENTITLEMENT_STATUS = {
  ACTIVE: 'active',
  PENDING_CHANNEL_SELECTION: 'pending_channel_selection',
  PROVISIONING_FAILED: 'provisioning_failed',
  REVOKED: 'revoked'
} as const

export const PRODUCT_KEYS = {
  SINGLE_CHANNEL: 'single_channel',
  FULL_BUNDLE: 'full_bundle',
  // Oculus, every live engine. The entitlement plan it maps to is 'full',
  // the value the admin grant writes and the database check allows.
  OCULUS: 'oculus'
} as const

const KNOWN_PRODUCT_KEYS: string[] = Object.values(PRODUCT_KEYS)

const DEFAULT_BUNDLE_TICKERS = [...SIGNUM_TICKERS]
const OCULUS_TICKERS = [...LIVE_TICKERS]

export function normalizeEmail(value: unknown) {
  return String(value ?? '').trim().toLowerCase()
}

export function normalizeTicker(value: unknown) {
  // A purchase may only name a live engine. NVDA in checkout metadata
  // lands as pending channel selection instead of a shadow grant.
  return normalizeLiveTicker(value)
}

export function deriveProductKey({
  metadata = {},
  lineItems = []
}: {
  metadata?: Record<string, unknown>
  lineItems?: Array<Record<string, any>>
}) {
  const metadataProduct = String(
    metadata.product_key ?? metadata.productKey ?? metadata.plan ?? ''
  ).trim().toLowerCase()

  if (KNOWN_PRODUCT_KEYS.includes(metadataProduct)) {
    return metadataProduct
  }

  for (const item of lineItems) {
    const priceMetadata = item?.price?.metadata ?? {}
    const productMetadata = item?.price?.product?.metadata ?? {}
    const candidate = String(
      productMetadata.product_key
      ?? priceMetadata.product_key
      ?? productMetadata.plan
      ?? priceMetadata.plan
      ?? ''
    ).trim().toLowerCase()

    if (KNOWN_PRODUCT_KEYS.includes(candidate)) {
      return candidate
    }
  }

  return ''
}

export function mapEntitlements({
  productKey,
  ticker
}: {
  productKey: string
  ticker?: unknown
}) {
  if (productKey === PRODUCT_KEYS.FULL_BUNDLE) {
    return {
      plan: 'bundle',
      allowedTicker: '',
      allowedTickers: [...DEFAULT_BUNDLE_TICKERS],
      fulfillmentStatus: ENTITLEMENT_STATUS.ACTIVE,
      pendingChannelSelection: false
    }
  }

  if (productKey === PRODUCT_KEYS.OCULUS) {
    // Byte for byte the row admin writes for Oculus (admin-create-member):
    // plan 'full', the eleven live engines read from LIVE_TICKERS rather
    // than copied here, active at once, nothing to pick. A ticker riding
    // in Stripe metadata changes none of that.
    return {
      plan: 'full',
      allowedTicker: '',
      allowedTickers: [...OCULUS_TICKERS],
      fulfillmentStatus: ENTITLEMENT_STATUS.ACTIVE,
      pendingChannelSelection: false
    }
  }

  if (productKey === PRODUCT_KEYS.SINGLE_CHANNEL) {
    const normalizedTicker = normalizeTicker(ticker)
    return {
      plan: 'single',
      allowedTicker: normalizedTicker,
      allowedTickers: normalizedTicker ? [normalizedTicker] : [],
      fulfillmentStatus: normalizedTicker
        ? ENTITLEMENT_STATUS.ACTIVE
        : ENTITLEMENT_STATUS.PENDING_CHANNEL_SELECTION,
      pendingChannelSelection: !normalizedTicker
    }
  }

  throw new Error(`Unsupported product key: ${productKey}`)
}

