/**
 * Load demo-data.js on demand for demo users only (user_metadata.is_demo).
 * Paying members never download the ~18 KB mock payload.
 */

let loadPromise = null;

export function ensureDemoData() {
    if (window.BCS_DEMO) {
        return Promise.resolve(window.BCS_DEMO);
    }
    if (!loadPromise) {
        loadPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/assets/js/demo-data.js';
            script.async = true;
            script.onload = () => {
                if (window.BCS_DEMO) {
                    resolve(window.BCS_DEMO);
                } else {
                    reject(new Error('demo-data.js loaded but window.BCS_DEMO is missing'));
                }
            };
            script.onerror = () => reject(new Error('Failed to load demo-data.js'));
            document.head.appendChild(script);
        });
    }
    return loadPromise;
}