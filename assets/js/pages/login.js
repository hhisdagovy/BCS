// Password toggle
        const togglePassword = document.getElementById('togglePassword');
        const passwordInput = document.getElementById('password');

        togglePassword.addEventListener('click', () => {
            const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
            passwordInput.setAttribute('type', type);
            // Swap the eye mark for its hidden twin; the mark carries its own
            // color, so this is a src swap, not a class toggle.
            const showing = type === 'text';
            togglePassword.setAttribute('src', '/assets/icons/' + (showing ? 'eye-hidden.svg' : 'eye.svg'));
        });

        // The dashboard origin serves this same page, and its root is the
        // dashboard. A logo that points at '/' there loops a signed-out
        // visitor straight back through the gate, so it goes home instead.
        if (window.location.hostname === 'dashboard.bcs.ad') {
            const logo = document.querySelector('.login-header-logo');
            if (logo) logo.href = 'https://bcs.ad/';
        }
