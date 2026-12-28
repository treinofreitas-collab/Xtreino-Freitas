import { paymentFetch } from './payment-client.js';

const confirmedBannerUrl = new URL(
    '../assets/images/events/camp-season-8-confirmed.webp',
    import.meta.url,
).href;

export function isCampSeason8Event(...values) {
    const text = values
        .filter(Boolean)
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    return text.includes('camp-s8')
        || (text.includes('camp') && /\bseason[\s_-]*8\b/.test(text));
}

export function isCampSeason8BannerEligible(registration = {}) {
    const logoUrl = String(
        registration.teamLogoUrl
        || registration.logoOriginalUrl
        || '',
    ).trim();
    return isCampSeason8Event(
        registration.eventType,
        registration.title,
        registration.eventName,
        registration.eventTitle,
        registration.eventId,
        registration.urlSlug,
    )
        && registration.teamLogoUploadedAtPurchase === true
        && /^https?:\/\//i.test(logoUrl);
}

export function collectCampSeason8BannerTeams(registrations = []) {
    const teams = new Map();
    for (const registration of Array.isArray(registrations) ? registrations : []) {
        if (!isCampSeason8BannerEligible(registration)) continue;
        const teamName = String(registration.teamName || registration.team || 'Equipe').trim() || 'Equipe';
        const logoUrl = String(registration.teamLogoUrl || registration.logoOriginalUrl || '').trim();
        const key = `${teamName.toLocaleLowerCase('pt-BR')}\u0000${logoUrl}`;
        if (!teams.has(key)) teams.set(key, { teamName, logoUrl });
    }
    return [...teams.values()];
}

export function fitLogoWithinBox(imageWidth, imageHeight, box) {
    if (![imageWidth, imageHeight, box?.width, box?.height].every(value => Number.isFinite(value) && value > 0)) {
        throw new Error('As dimensões da logo não são válidas.');
    }
    const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
    const width = imageWidth * scale;
    const height = imageHeight * scale;
    return {
        x: box.x + (box.width - width) / 2,
        y: box.y + (box.height - height) / 2,
        width,
        height,
    };
}

function loadImage(source, crossOrigin = false) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        if (crossOrigin) image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Não foi possível carregar a logo da equipe.'));
        image.src = source;
    });
}

export async function downloadCampSeason8Banner(registration, documentRef = globalThis.document) {
    if (!isCampSeason8BannerEligible(registration)) {
        throw new Error('Este banner está disponível apenas para inscrições do Camp Season 8 com logo enviada na compra.');
    }

    const registrationId = String(registration.registrationId || registration.regId || registration.id || '').trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(registrationId)) {
        throw new Error('Não foi possível identificar esta inscrição.');
    }
    const response = await paymentFetch(
        globalThis.window?.firebaseAuth?.currentUser,
        '/.netlify/functions/camp-season-8-banner-logo',
        { method: 'POST', body: JSON.stringify({ registrationId }) },
    );
    if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Não foi possível carregar a logo da equipe.');
    }
    const logoObjectUrl = URL.createObjectURL(await response.blob());
    try {
        const [banner, logo] = await Promise.all([
            loadImage(confirmedBannerUrl),
            loadImage(logoObjectUrl),
        ]);
        const canvas = documentRef.createElement('canvas');
        canvas.width = banner.naturalWidth;
        canvas.height = banner.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Não foi possível preparar o banner neste navegador.');

        context.drawImage(banner, 0, 0);
        const logoRect = fitLogoWithinBox(logo.naturalWidth, logo.naturalHeight, {
            x: canvas.width * 0.17,
            y: canvas.height * 0.34,
            width: canvas.width * 0.66,
            height: canvas.height * 0.24,
        });
        context.drawImage(logo, logoRect.x, logoRect.y, logoRect.width, logoRect.height);

        const imageBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
        if (!imageBlob) throw new Error('Não foi possível gerar o banner personalizado.');

        const objectUrl = URL.createObjectURL(imageBlob);
        const link = documentRef.createElement('a');
        const safeName = String(registration.teamName || registration.team || 'Equipe')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 50) || 'Equipe';
        link.href = objectUrl;
        link.download = `Camp-Season-8-Confirmado-${safeName}.jpg`;
        documentRef.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    } finally {
        URL.revokeObjectURL(logoObjectUrl);
    }
}

export function createCampSeason8BannerButton(registration, documentRef = globalThis.document) {
    const registrationId = String(registration.registrationId || registration.regId || registration.id || '').trim();
    if (!isCampSeason8BannerEligible(registration) || !/^[A-Za-z0-9_-]{1,128}$/.test(registrationId)) return null;
    const button = documentRef.createElement('button');
    button.type = 'button';
    button.className = 'inline-flex items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-wait disabled:opacity-60';
    button.textContent = 'Baixar banner de confirmado';
    button.addEventListener('click', async () => {
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        const originalText = button.textContent;
        button.textContent = 'Preparando banner...';
        try {
            await downloadCampSeason8Banner(registration, documentRef);
            if (globalThis.window?.showSuccessToast) {
                globalThis.window.showSuccessToast('O banner personalizado foi baixado.', 'Banner pronto');
            }
        } catch (error) {
            if (globalThis.window?.showErrorToast) {
                globalThis.window.showErrorToast(error?.message || 'Não foi possível gerar o banner.', 'Banner');
            } else {
                globalThis.alert?.(error?.message || 'Não foi possível gerar o banner.');
            }
        } finally {
            button.disabled = false;
            button.removeAttribute('aria-busy');
            button.textContent = originalText;
        }
    });
    return button;
}

if (globalThis.window) {
    globalThis.window.createCampSeason8BannerButton = createCampSeason8BannerButton;
}
