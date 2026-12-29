(() => {
    const trigger = document.getElementById('mobileMenuToggle');
    const drawer = document.getElementById('mobileSideMenu');
    const backdrop = document.getElementById('mobileDrawerBackdrop');
    const closeButton = document.getElementById('mobileDrawerClose');

    if (!trigger || !drawer || !backdrop || !closeButton) return;

    function focusElement(element) {
        if (!element) return;
        try {
            element.focus({ preventScroll: true });
        } catch {
            element.focus();
        }
    }

    function setDrawerOpen(isOpen, restoreFocus = true) {
        drawer.classList.toggle('is-open', isOpen);
        backdrop.classList.toggle('is-open', isOpen);
        drawer.setAttribute('aria-hidden', String(!isOpen));
        if (isOpen) drawer.removeAttribute('inert');
        else drawer.setAttribute('inert', '');
        trigger.setAttribute('aria-expanded', String(isOpen));
        trigger.setAttribute('aria-label', isOpen ? 'Fechar menu' : 'Abrir menu');
        document.body.classList.toggle('mobile-drawer-open', isOpen);

        if (isOpen) {
            window.requestAnimationFrame(() => focusElement(closeButton));
        } else if (restoreFocus) {
            focusElement(trigger);
        }
    }

    trigger.addEventListener('click', () => {
        setDrawerOpen(!drawer.classList.contains('is-open'));
    });
    closeButton.addEventListener('click', () => setDrawerOpen(false));
    backdrop.addEventListener('click', () => setDrawerOpen(false));

    drawer.addEventListener('click', event => {
        const tabButton = event.target.closest('[data-mobile-drawer-tab]');
        if (!tabButton) return;
        const tabId = tabButton.dataset.mobileDrawerTab;
        setDrawerOpen(false);
        if (typeof window.switchMainTab === 'function') window.switchMainTab(tabId);
    });

    document.addEventListener('keydown', event => {
        if (!drawer.classList.contains('is-open')) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            setDrawerOpen(false);
            return;
        }

        if (event.key !== 'Tab') return;
        const focusable = Array.from(drawer.querySelectorAll('a[href], button:not([disabled])'));
        if (!focusable.length) {
            event.preventDefault();
            focusElement(closeButton);
            return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            focusElement(last);
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            focusElement(first);
        }
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth >= 768 && drawer.classList.contains('is-open')) {
            setDrawerOpen(false, false);
        }
    });
})();
