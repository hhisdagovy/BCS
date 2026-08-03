import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Kick off preconnects while auth scripts are still loading.
if (typeof document !== 'undefined') {
  for (const origin of ['https://esm.sh', '%%VITE_SUPABASE_URL%%'].filter(u => u && !u.includes('%%'))) {
    try {
      const h = new URL(origin).origin
      if (!document.querySelector(`link[rel="preconnect"][href="${h}"]`)) {
        const l = Object.assign(document.createElement('link'), { rel: 'preconnect', href: h, crossOrigin: 'anonymous' })
        document.head.appendChild(l)
      }
    } catch (_) {}
  }
}

let supabasePromise = null
let supabaseConfigPromise = null
const CRM_REMEMBER_KEY = 'bluechip_crm_remember_v1'
let persistSessionPreference = readRememberPreference()
const DEPLOY_SUPABASE_CONFIG = {
  url: '%%VITE_SUPABASE_URL%%',
  key: '%%VITE_SUPABASE_PUBLISHABLE_KEY%%'
}

export function getSupabase() {
  if (!supabasePromise) {
    supabasePromise = createSupabaseClient()
  }

  return supabasePromise
}

export function getSupabaseConfig() {
  if (!supabaseConfigPromise) {
    supabaseConfigPromise = loadSupabaseConfig()
  }

  return supabaseConfigPromise
}

export function getSupabaseRememberPreference() {
  return persistSessionPreference
}

export function setSupabaseRememberPreference(remember) {
  persistSessionPreference = remember === true

  try {
    localStorage.setItem(CRM_REMEMBER_KEY, persistSessionPreference ? '1' : '0')
  } catch (_error) {
    // Ignore storage write failures and fall back to in-memory preference.
  }
}

/**
 * Clear Supabase auth keys for a user-initiated logout.
 * - Remember-me on: clear localStorage + sessionStorage (shared browser login).
 * - Remember-me off: clear only this tab's sessionStorage so a remembered
 *   session in another tab / localStorage is not wiped.
 */
export function clearSupabaseAuthStorage({ all = false } = {}) {
  const clearStore = (storage) => {
    try {
      for (let i = storage.length - 1; i >= 0; i -= 1) {
        const key = storage.key(i)
        if (key && key.indexOf('sb-') === 0) storage.removeItem(key)
      }
    } catch (_error) {
      // Ignore storage cleanup failures.
    }
  }

  if (all || persistSessionPreference) {
    clearStore(localStorage)
    clearStore(sessionStorage)
    return
  }

  clearStore(sessionStorage)
}

async function createSupabaseClient() {
  const config = await getSupabaseConfig()

  if (!config.url || !config.key) {
    throw new Error('Missing Supabase browser configuration.')
  }

  return createClient(config.url, config.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: createSupabaseAuthStorage()
    }
  })
}

function createSupabaseAuthStorage() {
  return {
    getItem(key) {
      const primaryStorage = getPreferredStorage()
      const secondaryStorage = getFallbackStorage()

      return readStorageValue(primaryStorage, key) ?? readStorageValue(secondaryStorage, key) ?? null
    },
    setItem(key, value) {
      const primaryStorage = getPreferredStorage()

      // Write preferred store only. Never delete the other store here.
      // Old behavior removed secondary on every token refresh. When "remember me"
      // was off (or unset), preferred=sessionStorage, so refresh deleted the
      // localStorage session that other tabs still needed. Result: Tab B has
      // bluechip_logged_in + member nav chrome but getSession() is null → login.
      writeStorageValue(primaryStorage, key, value)

      // Remember-me on: keep sessionStorage clean so logout is one place.
      // Remember-me off: leave localStorage alone (other tabs / prior remember).
      if (persistSessionPreference) {
        removeStorageValue(sessionStorage, key)
      }
    },
    removeItem(key) {
      // Prefer scoped clear so a tab-local (sessionStorage) logout does not
      // erase a remembered localStorage session used by other tabs.
      if (persistSessionPreference) {
        removeStorageValue(localStorage, key)
        removeStorageValue(sessionStorage, key)
      } else {
        removeStorageValue(sessionStorage, key)
      }
    }
  }
}

function getPreferredStorage() {
  return persistSessionPreference ? localStorage : sessionStorage
}

function getFallbackStorage() {
  return persistSessionPreference ? sessionStorage : localStorage
}

function readStorageValue(storage, key) {
  try {
    return storage.getItem(key)
  } catch (_error) {
    return null
  }
}

function writeStorageValue(storage, key, value) {
  try {
    storage.setItem(key, value)
  } catch (_error) {
    // Ignore storage write failures and let Supabase continue in memory.
  }
}

function removeStorageValue(storage, key) {
  try {
    storage.removeItem(key)
  } catch (_error) {
    // Ignore storage cleanup failures.
  }
}

function readRememberPreference() {
  try {
    const raw = localStorage.getItem(CRM_REMEMBER_KEY)
    if (raw === '1') return true
    if (raw === '0') return false
    // Preference unset: if a Supabase auth token already lives in localStorage,
    // treat as remember-on so multi-tab keeps working after a silent refresh.
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key && key.indexOf('sb-') === 0 && key.indexOf('auth-token') !== -1) {
        return true
      }
    }
    return false
  } catch (_error) {
    return false
  }
}

async function loadSupabaseConfig() {
  const deployConfig = normalizeSupabaseConfig(DEPLOY_SUPABASE_CONFIG)

  if (deployConfig) {
    return deployConfig
  }

  const globalConfig = window.__CRM_SUPABASE_CONFIG__

  const runtimeConfig = normalizeSupabaseConfig(globalConfig)

  if (runtimeConfig) {
    return runtimeConfig
  }

  const envUrl = new URL('../../.env', import.meta.url)
  const response = await fetch(envUrl, { cache: 'no-store' })

  if (!response.ok) {
    throw new Error('Unable to load local Supabase env values for the CRM.')
  }

  const rawEnv = await response.text()
  const parsedEnv = parseEnv(rawEnv)

  return {
    url: parsedEnv.VITE_SUPABASE_URL || '',
    key: parsedEnv.VITE_SUPABASE_PUBLISHABLE_KEY || ''
  }
}

function normalizeSupabaseConfig(config) {
  const url = String(config?.url || '').trim()
  const key = String(config?.key || '').trim()

  if (!url || !key) {
    return null
  }

  if (url.includes('%%') || key.includes('%%')) {
    return null
  }

  return { url, key }
}

function parseEnv(rawEnv) {
  return rawEnv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .reduce((accumulator, line) => {
      const separatorIndex = line.indexOf('=')

      if (separatorIndex === -1) {
        return accumulator
      }

      const key = line.slice(0, separatorIndex).trim()
      const value = line.slice(separatorIndex + 1).trim()

      accumulator[key] = value
      return accumulator
    }, {})
}
