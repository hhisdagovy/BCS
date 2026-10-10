/* Keep the modeled-return explanation independent of signal data loading. */
(() => {
    const trigger = document.getElementById('trModeledInfo');
    const disclosure = document.getElementById('trModeledDisclosure');
    if (!trigger || !disclosure) return;

    let closeTimer;
    let pointerType = 'mouse';
    let wasOpenOnPointerDown = false;
    const isOpen = () => disclosure.matches(':popover-open');
    const cancelClose = () => clearTimeout(closeTimer);
    const position = () => {
        if (!isOpen()) return;
        const anchor = trigger.getBoundingClientRect();
        const box = disclosure.getBoundingClientRect();
        const left = Math.max(16, Math.min(anchor.left, innerWidth - box.width - 16));
        const preferredTop = anchor.bottom + 8;
        const top = preferredTop + box.height <= innerHeight - 16
            ? preferredTop : Math.max(16, anchor.top - box.height - 8);
        disclosure.style.left = `${left}px`;
        disclosure.style.top = `${top}px`;
    };
    const show = () => {
        cancelClose();
        if (!isOpen()) disclosure.showPopover();
        position();
    };
    const closeSoon = () => {
        cancelClose();
        closeTimer = setTimeout(() => {
            if (!trigger.matches(':hover') && !disclosure.matches(':hover') &&
                !trigger.contains(document.activeElement) && !disclosure.contains(document.activeElement)) {
                disclosure.hidePopover();
            }
        }, 180);
    };

    trigger.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') show();
    });
    trigger.addEventListener('pointerdown', event => {
        pointerType = event.pointerType;
        wasOpenOnPointerDown = isOpen();
    });
    trigger.addEventListener('click', event => {
        if (event.detail > 0 && pointerType !== 'mouse' && wasOpenOnPointerDown) disclosure.hidePopover();
        else show();
    });
    trigger.addEventListener('focus', () => {
        if (trigger.matches(':focus-visible')) show();
    });
    trigger.addEventListener('pointerleave', closeSoon);
    trigger.addEventListener('blur', closeSoon);
    disclosure.addEventListener('pointerenter', cancelClose);
    disclosure.addEventListener('pointerleave', closeSoon);
    disclosure.addEventListener('focusin', cancelClose);
    disclosure.addEventListener('focusout', closeSoon);
    disclosure.addEventListener('toggle', () => {
        trigger.setAttribute('aria-expanded', String(isOpen()));
    });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, { passive: true, capture: true });
})();
