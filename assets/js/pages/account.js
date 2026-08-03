        /* ---- Tab switching with fade-up animation ---- */
        document.querySelectorAll('.acc-tab').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var target = btn.getAttribute('data-tab');

                /* Deactivate all tabs */
                document.querySelectorAll('.acc-tab').forEach(function (t) { t.classList.remove('active'); });
                btn.classList.add('active');

                /* Hide all panels */
                document.querySelectorAll('.acc-panel').forEach(function (p) {
                    p.classList.remove('active', 'is-visible');
                });

                /* Show target panel with animation */
                var panel = document.getElementById('panel-' + target);
                if (panel) {
                    panel.classList.add('active');
                    /* Trigger reflow then add is-visible */
                    requestAnimationFrame(function () {
                        requestAnimationFrame(function () {
                            panel.classList.add('is-visible');
                        });
                    });
                }
            });
        });

        /* Animate the initially active panel on page load */
        document.addEventListener('DOMContentLoaded', function () {
            var first = document.querySelector('.acc-panel.active');
            if (first) {
                requestAnimationFrame(function () {
                    requestAnimationFrame(function () {
                        first.classList.add('is-visible');
                    });
                });
            }
        });

        /* ---- Password eye toggle ---- */
        document.querySelectorAll('.eye-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var targetId = btn.getAttribute('data-target');
                var input = document.getElementById(targetId);
                if (!input) return;
                var isPassword = input.type === 'password';
                input.type = isPassword ? 'text' : 'password';
                var icon = btn.querySelector('i');
                if (icon) icon.className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
            });
        });
