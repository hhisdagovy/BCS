/**
 * Sets `bluechip_is_admin` and syncs the shared member menu after the dual staff check.
 * Loaded dynamically from nav-component.js so every internal page exposes the same staff destinations.
 */
import { getSupabase } from '/src/lib/supabase-browser.js';
import { isStaffUser } from '/assets/js/supabase-member-access.js';

export async function syncStaffAdminNav() {
    try {
        const supabase = await getSupabase();
        const { data: sess } = await supabase.auth.getSession();
        if (!sess?.session) {
            try {
                localStorage.removeItem('bluechip_is_admin');
            } catch (_) {}
            if (typeof window.BCSUpdateMemberMenu === 'function') {
                window.BCSUpdateMemberMenu({ showAdmin: false, showBeta: false });
            }
            return;
        }
        const staff = await isStaffUser(supabase);
        if (staff) {
            try {
                localStorage.setItem('bluechip_is_admin', '1');
            } catch (_) {}
            if (typeof window.BCSUpdateMemberMenu === 'function') {
                window.BCSUpdateMemberMenu({ showAdmin: true, showBeta: true });
            }
            window.dispatchEvent(new Event('adminConfirmed'));
        } else {
            try {
                localStorage.removeItem('bluechip_is_admin');
            } catch (_) {}
            if (typeof window.BCSUpdateMemberMenu === 'function') {
                window.BCSUpdateMemberMenu({ showAdmin: false, showBeta: false });
            }
        }
    } catch (e) {
        console.warn('syncStaffAdminNav:', e?.message || e);
        try {
            localStorage.removeItem('bluechip_is_admin');
        } catch (_) {}
        if (typeof window.BCSUpdateMemberMenu === 'function') {
            window.BCSUpdateMemberMenu({ showAdmin: false, showBeta: false });
        }
    }
}
