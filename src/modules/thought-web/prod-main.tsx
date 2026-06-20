import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThoughtWebPage } from './ThoughtWebPage'
import { createSupabaseThoughtWebApi } from './services/graphApi'
import type { SupabaseClientLike } from './services/graphApi'
import './thoughtWeb.css'
import './prod-shell.css'

function setGateMessage(
  title: string,
  message: string,
  showLogin = false,
) {
  const spinner = document.getElementById('gate-spinner')
  const titleEl = document.getElementById('gate-title')
  const messageEl = document.getElementById('gate-msg')
  const loginEl = document.getElementById('gate-login')

  spinner?.classList.add('hidden')
  if (titleEl) titleEl.textContent = title
  if (messageEl) messageEl.textContent = message
  if (showLogin) loginEl?.classList.remove('hidden')
}

const SUPABASE_BROWSER_URL = '/src/lib/supabase-browser.js'
const AUTH_CHECK_URL = '/assets/js/supabase-auth-check.js'

async function loadHostModules() {
  const [supabaseModule, authModule] = await Promise.all([
    import(/* @vite-ignore */ SUPABASE_BROWSER_URL),
    import(/* @vite-ignore */ AUTH_CHECK_URL),
  ])

  return {
    getSupabase: supabaseModule.getSupabase as () => Promise<{
      auth: {
        getSession(): Promise<{ data: { session: { user: { id: string } } | null } }>
      }
    }>,
    isStaffUser: authModule.isStaffUser as (supabase: unknown) => Promise<boolean>,
  }
}

async function boot() {
  const gateEl = document.getElementById('auth-gate')
  const rootEl = document.getElementById('root')
  const navEl = document.getElementById('nav-placeholder')

  try {
    const { getSupabase, isStaffUser } = await loadHostModules()

    const supabase = await getSupabase()
    const { data: { session } } = await supabase.auth.getSession()

    if (!session) {
      setGateMessage(
        'Sign in required',
        'You need to be signed in as staff to view Connections.',
        true,
      )
      return
    }

    const staff = await isStaffUser(supabase)
    if (!staff) {
      setGateMessage(
        'Access denied',
        'Your account is not authorized for the Connections thought web.',
      )
      return
    }

    gateEl?.classList.add('hidden')
    navEl?.classList.remove('hidden')
    rootEl?.classList.remove('hidden')
    document.body.classList.add('thought-web-host')

    const graphApi = createSupabaseThoughtWebApi(async () => (
      supabase as unknown as SupabaseClientLike
    ))

    if (!rootEl) return

    createRoot(rootEl).render(
      <StrictMode>
        <ThoughtWebPage graphApi={graphApi} />
      </StrictMode>,
    )
  } catch (error) {
    console.error('[thought-web] boot failed', error)
    setGateMessage(
      'Something went wrong',
      'Could not verify access or load Connections. Try refreshing the page.',
    )
  }
}

void boot()
