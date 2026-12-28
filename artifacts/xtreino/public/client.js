import { paymentFetch, confirmPayment, paymentCompleted } from './js/payment-client.js';
import { clearEventAccessCache, eventAccessPlaceholder, hydrateEventAccessLinks } from './js/event-access-client.mjs';

// ==================== TOAST NOTIFICATION SYSTEM ====================
let confirmResolve = null;

function showToast(type, message, title = null, duration = 5000) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    const icons = {
        success: '✓',
        error: '✕',
        info: 'ℹ',
        warning: '⚠'
    };
    
    const titles = {
        success: 'Sucesso',
        error: 'Erro',
        info: 'Informação',
        warning: 'Atenção'
    };

    toast.innerHTML = `
        <div class="toast-icon">${icons[type] || 'ℹ'}</div>
        <div class="toast-content">
            ${title ? `<div class="toast-title">${title}</div>` : ''}
            <div class="toast-message">${message}</div>
        </div>
        <button class="toast-close" onclick="removeToast(this.parentElement)">
            <i class="fas fa-times"></i>
        </button>
    `;

    container.appendChild(toast);

    // Auto remove after duration
    if (duration > 0) {
        setTimeout(() => {
            removeToast(toast);
        }, duration);
    }

    return toast;
}

function removeToast(toast) {
    if (!toast) return;
    toast.classList.add('toast-exit');
    setTimeout(() => {
        if (toast.parentElement) {
            toast.parentElement.removeChild(toast);
        }
    }, 300);
}

// Replace alert() with toast
window.alert = function(message) {
    showToast('info', message, null, 4000);
};

// Elegant confirmation modal
function showConfirm(title, message, confirmText = 'Confirmar', cancelText = 'Cancelar') {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirmModal');
        const titleEl = document.getElementById('confirmTitle');
        const messageEl = document.getElementById('confirmMessage');
        const okBtn = document.getElementById('confirmOkBtn');
        
        if (!modal || !titleEl || !messageEl || !okBtn) {
            resolve(false);
            return;
        }

        titleEl.textContent = title || 'Confirmar';
        messageEl.textContent = message || '';
        okBtn.textContent = confirmText;
        
        confirmResolve = resolve;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    });
}

function closeConfirmModal() {
    const modal = document.getElementById('confirmModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    if (confirmResolve) {
        confirmResolve(false);
        confirmResolve = null;
    }
}

function handleConfirmOk() {
    closeConfirmModal();
    if (confirmResolve) {
        confirmResolve(true);
        confirmResolve = null;
    }
}

// Replace confirm() with elegant modal
window.confirm = function(message) {
    return showConfirm('Confirmar', message);
};

// Helper functions for different toast types
window.showSuccessToast = function(message, title = 'Sucesso') {
    showToast('success', message, title);
};

window.showErrorToast = function(message, title = 'Erro') {
    showToast('error', message, title);
};

window.showInfoToast = function(message, title = 'Informação') {
    showToast('info', message, title);
};

window.showWarningToast = function(message, title = 'Atenção') {
    showToast('warning', message, title);
};

// Client Area JavaScript
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signOut, browserLocalPersistence, setPersistence } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, collection, query, where, or, getDocs, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js';
import { createUserDocsStore, createUserDocsFirestoreAdapter } from './js/user-docs-store.mjs?v=customer-orders-query-isolation-2';
import { isDisplayableEventRegistration } from './js/customer-event-orders.mjs?v=customer-order-recovery-1';
import {
    createCampSeason8BannerButton,
    isCampSeason8BannerEligible,
} from './js/camp-season-8-banner.mjs?v=camp-season-8-confirmed-banner-v1';
import {
    getGeneralRankingPage,
    getGeneralRankingTeamPositionsByIds,
    getGeneralRankingTeamPositionsByNames,
    getGeneralRankingTop
} from './js/freefire-general-ranking-store.mjs?v=team-performance-profile-1';
import {
    accountRankingTeamId,
    buildGeneralRankingTeamProgress,
    getGeneralRankingTeamSessionStats,
    generalRankingTeamKey
} from './js/freefire-general-ranking.mjs?v=team-session-stats-1';

// Reuse global Firebase app/auth/db initialized in firebase.js
let app = null;
let auth = null;
let db = null;
let storage = null;
let generalRankingCursor = null;
let generalRankingRows = [];
let generalRankingHasMore = false;
let generalRankingLoading = false;
let generalRankingLastPoints = null;
let generalRankingLastRank = 0;
let teamPerformanceProfiles = [];
let teamPerformanceSessionCache = new Map();
let teamPerformanceSessionRequest = new Map();
let teamPerformanceProfileReturnFocus = null;
let teamPerformanceProfileRequestId = 0;

// Inicializar Firebase imediatamente
function initializeFirebase() {
  
  
  
  
  
  
  if (window.firebaseApp && window.firebaseAuth && window.firebaseDb) {
    app = window.firebaseApp;
    auth = window.firebaseAuth;
    db = window.firebaseDb;
    storage = getStorage(app);
    
    
    return true;
  }
  
  if (window.FIREBASE_CONFIG) {
    // Fallback: initialize here if global init hasn't run yet
    
    app = initializeApp(window.FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getFirestore(app);
    storage = getStorage(app);
    
    
    return true;
  }
  
  
  return false;
}

// Inicializar Firebase
const firebaseInitialized = initializeFirebase();

const userDocsAdapter = createUserDocsFirestoreAdapter({
    collection, query, where, or, getDocs, onSnapshot, getDb: () => db
});
const userDocsStore = createUserDocsStore({
    read: userDocsAdapter.read, watch: userDocsAdapter.watch
});
let _ordersLoadGeneration = 0;
let _ordersRenderTimer = null;
let _ordersLiveErrorCode = '';
let _pendingReconcilePromise = null;
let _pendingReconciledAt = 0;

// Ensure local persistence for auth session
if (auth && auth.setPersistence) {
  try { setPersistence(auth, browserLocalPersistence); } catch(_) {}
}

// Global variables
let currentUser = null;
let userProfile = null;
let appliedTokenCoupon = null;
let selectedTokensQty = 0;

// Initialize client area
document.addEventListener('DOMContentLoaded', async function() {
    // Garantir que o Storage está inicializado
    if (!storage && window.firebaseApp) {
        try {
            storage = getStorage(window.firebaseApp);
        } catch (error) {}
    }

    // Detectar retorno do Mercado Pago e salvar no sessionStorage ANTES de limpar a URL
    try {
        const _sp = new URLSearchParams(location.search);
        const _colStatus = _sp.get('collection_status');
        const _status    = _sp.get('status');
        const _extRef    = _sp.get('external_reference');
        const _approved  = _colStatus === 'approved' || _status === 'approved';
        if (_approved && _extRef) {
            // Salvar para processar após auth estar pronta (no onAuthStateChanged)
            sessionStorage.setItem('mp_pending_ref', _extRef);
            sessionStorage.setItem('mp_pending_status', 'approved');
            // Limpar URL para não reprocessar no reload
            history.replaceState({}, document.title, location.pathname);
        }
    } catch(_) {}

    await checkAuthState();
    setupEventListeners();
    // Se vier com ?tab=myTokens, abrir direto essa aba
    try{
        const sp = new URLSearchParams(location.search);
        const tab = sp.get('tab');
        if (tab === 'myTokens') {
            await switchTab('myTokens');
        }
    }catch(_){ }
});

// Check authentication state
async function checkAuthState() {
    
    
    if (!auth) {
        
        showLoginPrompt();
        return;
    }
    onAuthStateChanged(auth, async (user) => {
        if (userDocsStore.setUser(user)) {
            teamPerformanceSessionCache.clear();
            teamPerformanceSessionRequest.clear();
            pendingPaymentsGeneration += 1;
            if (pendingPaymentsExpiryTimer) clearTimeout(pendingPaymentsExpiryTimer);
            pendingPaymentsExpiryTimer = null;
            todayRegistrationsGeneration += 1;
            if (todayRegistrationsExpiryTimer) clearTimeout(todayRegistrationsExpiryTimer);
            todayRegistrationsExpiryTimer = null;
            const pendingSection = document.getElementById('pendingPaymentsSection');
            if (pendingSection) pendingSection.style.display = 'none';
            clearEventAccessCache();
            userDocsAdapter.reset();
            _stopOrdersAutoRefresh();
            _ordersLoadGeneration++;
            _ordersLiveErrorCode = '';
            _pendingReconcilePromise = null;
            _pendingReconciledAt = 0;
            allOrdersData = [];
            userProfile = null;
            const list = document.getElementById('allOrders');
            if (list) list.innerHTML = '<p class="text-gray-500 text-center">Carregando pedidos...</p>';
        }
        currentUser = user || null;
        if (user) {
            currentUser = user;
            
            await loadUserProfile();
            if (isOrdersVisible()) {
                _startOrdersAutoRefresh();
                await loadOrders();
            }
            await loadDashboard();
            await reconcilePendingPayments();

            // Processar retorno do Mercado Pago (tokens) — executar aqui onde auth é garantida
            try {
                const _mpRef    = sessionStorage.getItem('mp_pending_ref');
                const _mpStatus = sessionStorage.getItem('mp_pending_status');
                if (_mpRef && _mpStatus === 'approved') {
                    sessionStorage.removeItem('mp_pending_ref');
                    sessionStorage.removeItem('mp_pending_status');
                    await processSuccessfulPayment(_mpRef);
                    // Após creditar, abrir aba de tokens
                    try { await switchTab('tokens'); } catch(_) {}
                }
            } catch(_) {}
            // Verificar role de afiliado após carregar perfil (já é chamado no loadDashboard, mas garantir)
            await checkAffiliateRole();
            // Verificar novamente após um delay para garantir que o DOM está pronto
            setTimeout(async () => {
                await checkAffiliateRole();
            }, 500);
            // Hide login prompt if user is logged in
            hideLoginPrompt();
            scrollToRequestedTeamRanking();
        } else {
            
            // Show login prompt instead of redirecting
            showLoginPrompt();
        }
    });
}

function scrollToRequestedTeamRanking() {
    if (window.location.hash !== '#teamPerformanceCard') return;
    const target = document.getElementById('teamPerformanceCard');
    if (!target) return;
    window.setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
}

// Setup event listeners
function setupEventListeners() {
    // Tab navigation
    const dashTab = document.getElementById('dashboardTab');
    const ordersTab = document.getElementById('ordersTab');
    const productsTab = document.getElementById('productsTab');
    const tokensTab = document.getElementById('tokensTab');
    const associationsTab = document.getElementById('associationsTab');
    const profileTab = document.getElementById('profileTab');
    const affiliateTab = document.getElementById('affiliateTab');
    if (dashTab) dashTab.addEventListener('click', async () => await switchTab('dashboard'));
    if (ordersTab) ordersTab.addEventListener('click', async () => await switchTab('orders'));
    if (productsTab) productsTab.addEventListener('click', async () => await switchTab('products'));
    if (tokensTab) tokensTab.addEventListener('click', async () => await switchTab('tokens'));
    if (associationsTab) associationsTab.addEventListener('click', async () => await switchTab('associations'));
    if (profileTab) profileTab.addEventListener('click', async () => await switchTab('profile'));
    if (affiliateTab) affiliateTab.addEventListener('click', async () => await switchTab('affiliate'));

    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    // Profile form
    const profileForm = document.getElementById('profileForm');
    if (profileForm) profileForm.addEventListener('submit', saveProfile);

    const pendingPaymentsSection = document.getElementById('pendingPaymentsSection');
    if (pendingPaymentsSection) {
        pendingPaymentsSection.addEventListener('click', event => {
            const target = event.target?.closest?.('button');
            if (!target) return;
            if (target.matches('[data-refresh-pending-payments]')) {
                void loadPendingPayments();
                return;
            }
            if (target.matches('[data-resume-pix]')) {
                void resumePendingPix(target);
                return;
            }
            if (target.matches('[data-copy-pix-code]')) {
                void copyPendingPixCode(target);
            }
        });
    }
    const todayRegistrations = document.getElementById('todayRegistrations');
    if (todayRegistrations) {
        todayRegistrations.addEventListener('click', event => {
            const target = event.target?.closest?.('button');
            if (!target) return;
            if (target.matches('[data-resume-pix]')) {
                void resumePendingPix(target);
                return;
            }
            if (target.matches('[data-copy-pix-code]')) {
                void copyPendingPixCode(target);
            }
        });
    }
}

// Switch between tabs
async function switchTab(tabName) {
    // Hide all tab contents
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.add('hidden');
    });

    // Remove active class from all tabs
    document.querySelectorAll('.tab-button').forEach(button => {
        button.classList.remove('active', 'border-blue-500', 'text-blue-600');
        button.classList.add('border-transparent', 'text-gray-500');
    });

    // Show selected tab content.
    document.getElementById(tabName + 'Content').classList.remove('hidden');

    // Add active class to selected tab
    const activeTab = document.getElementById(tabName + 'Tab');
    activeTab.classList.add('active', 'border-blue-500', 'text-blue-600');
    activeTab.classList.remove('border-transparent', 'text-gray-500');

    // Para auto-refresh de pedidos ao trocar de aba
    _stopOrdersAutoRefresh();

    // Load tab-specific data
    switch(tabName) {
        case 'dashboard':
            loadDashboard();
            break;
        case 'orders':
            _startOrdersAutoRefresh();
            loadOrders();
            reconcilePendingPayments().catch(console.error);
            break;
        case 'products':
            loadProducts();
            break;
        case 'tokens':
            await loadMyTokens();
            break;
        case 'associations':
            await loadAssociationCredits();
            break;
        case 'profile':
            loadProfile();
            break;
        case 'affiliate':
            // Verificar novamente se é afiliado antes de carregar
            await checkAffiliateRole();
            await loadAffiliateData();
            break;
    }
}

// Load user profile
async function loadUserProfile() {
    try {
        // Verificar se o usuário está autenticado
        if (!currentUser || !currentUser.uid) {
            
            return;
        }
        
        
        
        // Usar o mesmo perfil do script.js para manter consistência
        if (window.currentUserProfile && window.currentUserProfile.uid === currentUser.uid) {
            userProfile = window.currentUserProfile;
            
        } else {
            // Fallback: carregar do Firestore se não estiver disponível no window
            const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
            if (userDoc.exists()) {
                userProfile = userDoc.data();
                // Sincronizar com window.currentUserProfile
                window.currentUserProfile = userProfile;
                
            } else {
                
                // Create default profile
                userProfile = {
                    name: currentUser.displayName || '',
                    email: currentUser.email,
                    phone: '',
                    nickname: '',
                    team: '',
                    age: '',
                    tokens: 0,
                    role: 'user',
                    level: 'Associado Treino'
                };
                await setDoc(doc(db, 'users', currentUser.uid), userProfile);
                // Sincronizar com window.currentUserProfile
                window.currentUserProfile = userProfile;
                
            }
        }
        
        // Atualizar mensagem de boas-vindas com primeiro nome
        const welcomeMessageElement = document.getElementById('welcomeMessage');
        if (welcomeMessageElement) {
            const fullName = userProfile.name || currentUser.email;
            const firstName = fullName.split(' ')[0]; // Pega apenas o primeiro nome
            welcomeMessageElement.textContent = `Bem-vindo à sua conta, ${firstName}!`;
        }
    } catch (error) {
        
    }
}

// Load dashboard
let pendingPaymentsGeneration = 0;
let pendingPaymentsExpiryTimer = null;
let todayRegistrationsExpiryTimer = null;
let todayRegistrationsGeneration = 0;
const PENDING_PIX_TTL_MS = 30 * 60 * 1000;

function pendingPaymentTimestampMillis(value) {
    if (value == null) return null;
    if (typeof value.toMillis === 'function') {
        const timestamp = value.toMillis();
        return Number.isFinite(timestamp) ? timestamp : null;
    }
    if (typeof value.toDate === 'function') {
        const date = value.toDate();
        const timestamp = date instanceof Date ? date.getTime() : NaN;
        return Number.isFinite(timestamp) ? timestamp : null;
    }
    if (value instanceof Date) {
        const timestamp = value.getTime();
        return Number.isFinite(timestamp) ? timestamp : null;
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'object') {
        const seconds = Number(value.seconds ?? value._seconds);
        if (Number.isFinite(seconds)) return seconds * 1000;
    }
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
}

function pendingPaymentExpiryMillis(data = {}) {
    for (const value of [data.pixExpiresAt, data.pix_expires_at, data.expiration_date]) {
        const timestamp = pendingPaymentTimestampMillis(value);
        if (timestamp != null) return timestamp;
    }

    // Older pending rows lack a saved Pix deadline. Their creation time is
    // the closest available estimate because booking writes precede Pix creation.
    for (const value of [data.pixCreatedAt, data.createdAt, data.timestamp]) {
        const timestamp = pendingPaymentTimestampMillis(value);
        if (timestamp != null) return timestamp + PENDING_PIX_TTL_MS;
    }
    return null;
}

function filterTodayRegistrations(registrationDocs = [], today, now = Date.now()) {
    const validStatuses = new Set(['paid', 'confirmed', 'approved', 'pending', 'lisagem_gratis']);
    return (Array.isArray(registrationDocs) ? registrationDocs : []).flatMap(row => {
        const data = row?.data && typeof row.data === 'object' ? row.data : row || {};
        const status = String(data.status || '').toLowerCase();
        if (String(data.date || '') < today || !validStatuses.has(status)) return [];
        if (status === 'pending') {
            const expiresAt = pendingPaymentExpiryMillis(data);
            if (expiresAt != null && expiresAt <= now) return [];
        }
        return [{ id: row?.id || '', ...data, status }];
    });
}

function scheduleTodayRegistrationsExpiryReload(registrations, userId) {
    if (todayRegistrationsExpiryTimer) clearTimeout(todayRegistrationsExpiryTimer);
    todayRegistrationsExpiryTimer = null;
    const nextExpiry = (Array.isArray(registrations) ? registrations : [])
        .filter(row => String(row?.status || '').toLowerCase() === 'pending')
        .map(pendingPaymentExpiryMillis)
        .filter(value => Number.isFinite(value) && value > Date.now())
        .reduce((earliest, value) => Math.min(earliest, value), Infinity);
    if (!Number.isFinite(nextExpiry)) return;

    const delay = Math.min(Math.max(0, nextExpiry - Date.now() + 50), 2_147_000_000);
    todayRegistrationsExpiryTimer = setTimeout(() => {
        todayRegistrationsExpiryTimer = null;
        if (currentUser?.uid === userId) void loadTodayRegistrations();
    }, delay);
}

function rankingLogoMarkup(team, size = 34) {
    const initials = String(team?.teamName || '?').trim().slice(0, 1).toLocaleUpperCase('pt-BR') || '?';
    const logo = String(team?.logoUrl || '').trim();
    let safeUrl = '';
    if (logo) {
        try {
            const parsed = new URL(logo, document.baseURI);
            if (parsed.protocol === 'https:' || parsed.origin === window.location.origin) safeUrl = parsed.href;
        } catch { /* Use the initials avatar when a saved logo URL is invalid. */ }
    }
    if (safeUrl) {
        return `<img src="${escapeHtml(safeUrl)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" style="width:${size}px;height:${size}px;flex:0 0 ${size}px;object-fit:contain;border-radius:8px;background:rgba(255,255,255,.08);padding:3px"><span aria-hidden="true" style="width:${size}px;height:${size}px;flex:0 0 ${size}px;display:none;place-items:center;border-radius:8px;background:rgba(7,183,180,.12);color:#42d4cc;font-size:12px;font-weight:900">${escapeHtml(initials)}</span>`;
    }
    return `<span aria-hidden="true" style="width:${size}px;height:${size}px;flex:0 0 ${size}px;display:grid;place-items:center;border-radius:8px;background:rgba(7,183,180,.12);color:#42d4cc;font-size:12px;font-weight:900">${escapeHtml(initials)}</span>`;
}

function generalRankingRowMarkup(team, rank, compact = false) {
    const teamName = escapeHtml(team?.teamName || 'Equipe');
    const points = Number(team?.totalPoints || 0).toLocaleString('pt-BR');
    const rankColor = rank === 1 ? '#8b6b00' : rank === 2 ? '#596579' : rank === 3 ? '#8b4f1f' : '#52615c';
    return `<div style="display:flex;align-items:center;gap:10px;padding:${compact ? '8px 9px' : '10px 8px'};border-bottom:1px solid rgba(20,36,33,.12)">
        <span style="min-width:34px;color:${rankColor};font-size:13px;font-weight:900">#${Number(rank) || '—'}</span>
        ${rankingLogoMarkup(team, compact ? 30 : 34)}
        <span style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#142421;font-size:${compact ? '11px' : '12px'};font-weight:750">${teamName}</span>
        <span style="white-space:nowrap;color:#087b72;font-size:12px;font-weight:900">${points} pts</span>
    </div>`;
}

async function loadGeneralRankingTopCard() {
    const container = document.getElementById('generalRankingTop');
    if (!container) return;
    if (!db || !currentUser) {
        container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">Entre na sua conta para ver o ranking.</p>';
        return;
    }
    try {
        const rows = await getGeneralRankingTop(db, 3);
        if (!rows.length) {
            container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">A base inicial do ranking ainda não foi importada.</p>';
            return;
        }
        container.innerHTML = rows.map(row => generalRankingRowMarkup(row, row.rank, true)).join('');
    } catch (error) {
        container.innerHTML = `<p style="color:#fca5a5;text-align:center;font-size:12px">Não foi possível carregar o ranking (${escapeHtml(error?.code || 'erro')}).</p>`;
    }
}

async function loadTeamRankingDashboard() {
    const container = document.getElementById('teamPerformanceRanking');
    if (!container) return;
    setupTeamPerformanceProfile();
    if (!currentUser?.uid || !db) {
        teamPerformanceProfiles = [];
        container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">Entre na sua conta para ver suas equipes no ranking.</p>';
        return;
    }
    teamPerformanceProfiles = [];
    const uid = currentUser.uid;
    container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">Carregando posição das suas equipes...</p>';
    try {
        const registrations = await fetchUserDocs('registrations', 200, true);
        if (uid !== currentUser?.uid) return;
        const byName = new Map();
        const byId = new Map();
        for (const row of registrations) {
            const data = row?.data || {};
            if (!isDisplayableEventRegistration(data)) continue;
            const eventType = String(data.eventType || '').toLowerCase();
            const title = String(data.title || '').toLowerCase();
            if (eventType.includes('solo') || title.includes('solo')) continue;
            const teamName = String(data.teamName || data.team || data.squadName || '').trim();
            const nameKey = generalRankingTeamKey(teamName);
            if (!nameKey) continue;
            const explicitRankingTeamId = String(data.rankingTeamId || data.teamId || '').trim();
            const rankingTeamId = String(
                explicitRankingTeamId || accountRankingTeamId(data.userId || uid, teamName),
            ).trim();
            const status = String(data.status || '').trim().toLowerCase();
            const canEditLogo = data.paidWithTokens === true ||
                ['paid', 'confirmed', 'approved'].includes(status);
            if (rankingTeamId) {
                const existing = byId.get(rankingTeamId);
                if (existing) existing.canEditLogo ||= canEditLogo;
                else byId.set(rankingTeamId, {
                    teamName,
                    nameKey,
                    hasExplicitRankingTeamId: Boolean(explicitRankingTeamId),
                    canEditLogo,
                });
            } else if (!byName.has(nameKey)) {
                byName.set(nameKey, { teamName, canEditLogo });
            } else {
                byName.get(nameKey).canEditLogo ||= canEditLogo;
            }
        }
        if (!byId.size && !byName.size) {
            container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">Não encontramos nomes de equipes nas suas compras elegíveis.</p>';
            return;
        }
        const [positionsById, positionsByName] = await Promise.all([
            getGeneralRankingTeamPositionsByIds(db, [...byId.keys()]),
            getGeneralRankingTeamPositionsByNames(db, [...new Set([
                ...byName.values(),
                ...[...byId.values()].map(team => team.teamName),
            ])]),
        ]);
        if (uid !== currentUser?.uid) return;
        const dashboardTeams = [
            ...[...byId].map(([rankingTeamId, item]) => {
                const legacy = positionsByName.get(item.nameKey);
                const team = positionsById.get(rankingTeamId) ||
                    (legacy && !legacy.rankingTeamId && !legacy.teamId ? legacy : null);
                return {
                    teamName: item.teamName,
                    team,
                    registeredTeamId: rankingTeamId,
                    hasExplicitRankingTeamId: item.hasExplicitRankingTeamId,
                    canEditLogo: item.canEditLogo,
                };
            }),
            ...[...byName].map(([nameKey, item]) => ({
                teamName: item.teamName,
                team: positionsByName.get(nameKey),
                registeredTeamId: '',
                hasExplicitRankingTeamId: false,
                canEditLogo: item.canEditLogo,
            })),
        ];
        teamPerformanceProfiles = dashboardTeams.map(({ teamName, team, registeredTeamId, canEditLogo }) => ({
            teamName,
            team,
            rankingTeamId: String(team?.rankingTeamId || team?.teamId || registeredTeamId).trim(),
            canEditLogo: Boolean(canEditLogo),
        }));
        container.innerHTML = teamPerformanceProfiles.map(({ teamName, team }, index) => {
            const rank = team?.rank ? `#${Number(team.rank).toLocaleString('pt-BR')}` : '—';
            const points = team ? Number(team.totalPoints || 0).toLocaleString('pt-BR') : 'Aguardando base';
            const details = team
                ? `${Number(team.wins || 0).toLocaleString('pt-BR')} Booyahs · ${Number(team.kills || 0).toLocaleString('pt-BR')} abates`
                : 'A equipe ainda não aparece na base importada.';
            return `<button type="button" class="team-performance-row" data-team-performance-index="${index}"
                aria-haspopup="dialog" aria-label="Ver desempenho de ${escapeHtml(teamName)}">
                ${rankingLogoMarkup({ ...team, teamName }, 36)}
                <span class="team-performance-row__main"><span class="team-performance-row__name">${escapeHtml(teamName)}</span><span class="team-performance-row__summary">${details}</span></span>
                <span class="team-performance-row__rank"><strong>${rank}</strong><small>${points === 'Aguardando base' ? points : `${points} pts`}</small></span>
                <span class="team-performance-row__open" aria-hidden="true">›</span>
            </button>`;
        }).join('');
    } catch (error) {
        teamPerformanceProfiles = [];
        container.innerHTML = `<p style="color:#fca5a5;text-align:center;font-size:12px">Não foi possível carregar a posição das equipes (${escapeHtml(error?.code || 'erro')}).</p>`;
    }
}

function setTeamPerformanceProfileStatus(message, state = '') {
    const status = document.getElementById('teamPerformanceProfileStatus');
    if (!status) return;
    status.textContent = message;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
}

function formatTeamPerformanceDate(date) {
    const [year, month, day] = String(date || '').split('-');
    return year && month && day ? `${day}/${month}/${year}` : String(date || '—');
}

function formatTeamPerformancePoints(value) {
    if (value === null || value === undefined || value === '') return '—';
    const points = Number(value);
    return Number.isFinite(points) && points >= 0
        ? Math.round(points).toLocaleString('pt-BR')
        : '—';
}

function formatTeamPerformanceAverage(value) {
    if (value === null || value === undefined || value === '') return '—';
    const average = Number(value);
    return Number.isFinite(average) && average >= 0
        ? new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(average)
        : '—';
}

function formatTeamPerformanceRecordSession(session) {
    if (!session) return 'Sem sessões salvas';
    const eventLabel = escapeHtml(session.eventLabel || 'Evento');
    const date = formatTeamPerformanceDate(session.date);
    const hour = escapeHtml(session.hour || '—');
    return `${eventLabel} · ${date} · ${hour}h`;
}

function formatTeamPerformanceChart(history, chartWidth = 640) {
    const values = history.map(session => Number(session.cumulativePoints || 0));
    const width = Math.max(320, chartWidth);
    const height = 220;
    const margin = { top: 20, right: 22, bottom: 38, left: 58 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const maximum = Math.max(50, Math.ceil(Math.max(...values, 0) / 50) * 50);
    const x = index => history.length === 1
        ? margin.left + plotWidth
        : margin.left + (index / (history.length - 1)) * plotWidth;
    const y = value => margin.top + plotHeight - (value / maximum) * plotHeight;
    const points = history.map((session, index) => ({
        session,
        x: x(index),
        y: y(Number(session.cumulativePoints || 0)),
    }));
    const line = points.map((point, index) =>
        `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`,
    ).join(' ');
    const bottom = margin.top + plotHeight;
    const area = points.length
        ? `${line} L${points.at(-1).x.toFixed(1)},${bottom} L${points[0].x.toFixed(1)},${bottom} Z`
        : '';
    const ticks = [0, maximum / 2, maximum];
    const grid = ticks.map(tick => {
        const yPosition = y(tick);
        return `<g class="team-performance-chart__tick"><line x1="${margin.left}" y1="${yPosition.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${yPosition.toFixed(1)}"></line><text x="${margin.left - 9}" y="${(yPosition + 4).toFixed(1)}" text-anchor="end">${formatTeamPerformancePoints(tick)}</text></g>`;
    }).join('');
    const labelIndexes = [...new Set([
        0,
        Math.floor((history.length - 1) / 2),
        history.length - 1,
    ])];
    const labels = labelIndexes.map(index => {
        const session = history[index];
        return `<text class="team-performance-chart__date" x="${x(index).toFixed(1)}" y="${height - 9}" text-anchor="${index === 0 ? 'start' : index === history.length - 1 ? 'end' : 'middle'}">${formatTeamPerformanceDate(session.date)} · ${session.hour}h</text>`;
    }).join('');
    const circles = points.map(({ session, x: xPosition, y: yPosition }) =>
        `<circle cx="${xPosition.toFixed(1)}" cy="${yPosition.toFixed(1)}" r="${history.length < 10 ? 4 : 2.7}"><title>${escapeHtml(`${formatTeamPerformanceDate(session.date)} às ${session.hour}h · ${session.eventLabel} · ${formatTeamPerformancePoints(session.cumulativePoints)} pontos acumulados`)}</title></circle>`,
    ).join('');
    return `<svg class="team-performance-chart__svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Evolução dos pontos acumulados em ${history.length} sessões">
        <text class="team-performance-chart__axis-title" x="8" y="14">PONTOS</text>
        ${grid}
        <path class="team-performance-chart__area" d="${area}"></path>
        <path class="team-performance-chart__line" d="${line}"></path>
        ${circles}
        ${labels}
    </svg>`;
}

function renderTeamPerformanceProfileBody(profile, progress) {
    const team = profile.team || {};
    const sessions = progress.sessions;
    const sessionStats = getGeneralRankingTeamSessionStats(sessions);
    const lastCumulative = sessions.at(-1)?.cumulativePoints ?? progress.baselinePoints;
    const profileBodyWidth = document.getElementById('teamPerformanceProfileBody')?.clientWidth || 680;
    const chartWidth = Math.max(280, profileBodyWidth - 32);
    const totalPoints = team.totalPoints ?? (
        sessions.length || progress.baselinePoints > 0 ? lastCumulative : null
    );
    const aggregateTotal = Number(profile.team?.totalPoints);
    const hasAggregateMismatch = Boolean(profile.team) &&
        Number.isSafeInteger(aggregateTotal) &&
        Number.isSafeInteger(Number(lastCumulative)) &&
        aggregateTotal !== Number(lastCumulative);
    const aggregateMismatch = hasAggregateMismatch
        ? `<p class="team-performance-history-warning">A base inicial e as sessões identificadas somam ${formatTeamPerformancePoints(lastCumulative)} pts, mas o Ranking Geral mostra ${formatTeamPerformancePoints(aggregateTotal)} pts. Pode haver resultados antigos sem detalhamento ou alguma sessão associada a outro ID.</p>`
        : '';
    const metric = (label, value, note = '') =>
        `<div class="team-performance-stat"><span>${label}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}</div>`;
    const averageSampleNote = sessions.length
        ? `Média de ${sessions.length} ${sessions.length === 1 ? 'sessão salva' : 'sessões salvas'}`
        : 'Sem sessões salvas';
    const chart = sessions.length
        ? `<div class="team-performance-chart">${formatTeamPerformanceChart(sessions, chartWidth)}<p>O acumulado parte da base inicial e soma as sessões salvas.</p></div>`
        : `<div class="team-performance-chart__empty">Ainda não há sessões pontuadas para montar a evolução deste time.</div>`;
    const history = sessions.length
        ? `<ol class="team-performance-history">${[...sessions].reverse().map(session => `
            <li class="team-performance-history__item">
                <div><strong>${escapeHtml(session.eventLabel)}</strong><span>${formatTeamPerformanceDate(session.date)} · ${escapeHtml(session.hour)}h</span></div>
                <div class="team-performance-history__values"><b>+${formatTeamPerformancePoints(session.points)} pts</b><small>${formatTeamPerformancePoints(session.wins)} Booyahs · ${formatTeamPerformancePoints(session.kills)} abates</small></div>
            </li>`).join('')}</ol>`
        : '<p class="team-performance-history__empty">As próximas sessões salvas aparecerão aqui.</p>';
    return `<div class="team-performance-profile-data">
        <section class="team-performance-metrics" aria-label="Resumo da equipe">
            ${metric('Posição atual', team.rank ? `#${formatTeamPerformancePoints(team.rank)}` : '—')}
            ${metric('Pontos totais', `${formatTeamPerformancePoints(totalPoints)} pts`)}
            ${metric('Booyahs', team.rank ? formatTeamPerformancePoints(team.wins ?? 0) : '—')}
            ${metric('Abates totais', team.rank ? formatTeamPerformancePoints(team.kills ?? 0) : '—')}
            ${metric('Média de pontos por treino', sessionStats.averagePoints === null ? '—' : `${formatTeamPerformanceAverage(sessionStats.averagePoints)} pts`, averageSampleNote)}
            ${metric('Média de abates por treino', formatTeamPerformanceAverage(sessionStats.averageKills), averageSampleNote)}
            ${metric('Recorde de pontos em um único treino', sessionStats.recordPoints ? `${formatTeamPerformancePoints(sessionStats.recordPoints.value)} pts` : '—', formatTeamPerformanceRecordSession(sessionStats.recordPoints?.session))}
            ${metric('Recorde de abates em um único treino', sessionStats.recordKills ? formatTeamPerformancePoints(sessionStats.recordKills.value) : '—', formatTeamPerformanceRecordSession(sessionStats.recordKills?.session))}
        </section>
        ${aggregateMismatch}
        <section class="team-performance-profile-section">
            <div class="team-performance-profile-section__heading"><h3>Evolução dos pontos</h3><span>${sessions.length} ${sessions.length === 1 ? 'sessão' : 'sessões'}</span></div>
            ${chart}
            <p class="team-performance-profile__footnote">Base inicial: ${formatTeamPerformancePoints(progress.baselinePoints)} pts. Ela guarda o total importado, não os resultados de cada partida anterior.</p>
        </section>
        <section class="team-performance-profile-section">
            <div class="team-performance-profile-section__heading"><h3>Sessões pontuadas</h3><span>${sessions.length}</span></div>
            ${history}
        </section>
    </div>`;
}

async function loadTeamPerformanceSessions(profile) {
    const user = auth?.currentUser;
    if (!user?.uid || !user.getIdToken) {
        throw new Error('Entre novamente na sua conta para ver o histórico.');
    }
    const teamId = String(profile?.rankingTeamId || '').trim();
    if (!teamId) {
        throw new Error('Não foi possível identificar esta equipe nas suas compras.');
    }
    const cacheKey = `${user.uid}:${teamId}`;
    const cached = teamPerformanceSessionCache.get(cacheKey);
    if (cached && Date.now() - cached.savedAt < 60_000) return cached.sessions;
    if (teamPerformanceSessionRequest.has(cacheKey)) {
        return teamPerformanceSessionRequest.get(cacheKey);
    }

    const request = (async () => {
        const token = await user.getIdToken();
        const params = new URLSearchParams({ teamId });
        const response = await fetch(`/api/freefire/team-sessions?${params}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
        });
        let payload = null;
        try {
            payload = await response.json();
        } catch {
            // Keep a safe fallback for non-JSON server and proxy errors.
        }
        if (!response.ok) {
            throw new Error(
                typeof payload?.error === 'string' && payload.error.trim()
                    ? payload.error
                    : `Não foi possível carregar o histórico (HTTP ${response.status}).`,
            );
        }
        if (!Array.isArray(payload?.sessions)) {
            throw new Error('O servidor retornou um histórico em formato inválido.');
        }
        teamPerformanceSessionCache.set(cacheKey, {
            sessions: payload.sessions,
            savedAt: Date.now(),
        });
        return payload.sessions;
    })().finally(() => {
        teamPerformanceSessionRequest.delete(cacheKey);
    });
    teamPerformanceSessionRequest.set(cacheKey, request);
    return request;
}

async function openTeamPerformanceProfile(index, trigger) {
    const profile = teamPerformanceProfiles[index];
    const dialog = document.getElementById('teamPerformanceProfileDialog');
    const body = document.getElementById('teamPerformanceProfileBody');
    const title = document.getElementById('teamPerformanceProfileTitle');
    const subtitle = document.getElementById('teamPerformanceProfileSubtitle');
    const logo = document.getElementById('teamPerformanceProfileLogo');
    if (!profile || !dialog || !body || !title || !subtitle || !logo || !currentUser?.uid) return;

    const requestedUserId = currentUser.uid;
    const requestId = ++teamPerformanceProfileRequestId;
    teamPerformanceProfileReturnFocus = trigger;
    title.textContent = profile.teamName;
    logo.dataset.teamPerformanceIndex = String(index);
    logo.disabled = !profile.canEditLogo;
    logo.setAttribute(
        'aria-label',
        profile.canEditLogo
            ? `Alterar logo de ${profile.teamName}`
            : `Logo de ${profile.teamName}; é necessária uma compra confirmada para alterar`,
    );
    logo.title = profile.canEditLogo
        ? 'Clique para alterar a logo'
        : 'Apenas equipes com compra confirmada podem alterar a logo';
    subtitle.textContent = profile.team?.rank
        ? `#${formatTeamPerformancePoints(profile.team.rank)} no Ranking Geral · ${formatTeamPerformancePoints(profile.team.totalPoints || 0)} pontos`
        : 'Aguardando dados de classificação; confira as sessões registradas abaixo.';
    logo.innerHTML = rankingLogoMarkup({
        ...profile.team,
        teamName: profile.teamName,
    }, 58);
    const profileLogoImage = logo.querySelector('img');
    if (profileLogoImage) {
        const markLoaded = () => profileLogoImage.classList.add('loaded');
        if (profileLogoImage.complete && profileLogoImage.naturalWidth > 0) markLoaded();
        else profileLogoImage.addEventListener('load', markLoaded, { once: true });
    }
    setTeamPerformanceProfileStatus('Carregando o histórico das sessões…', 'loading');
    body.innerHTML = '<div class="team-performance-profile__loading" aria-hidden="true"><span></span><span></span><span></span></div>';
    if (!dialog.open) dialog.showModal();

    try {
        const sessions = await loadTeamPerformanceSessions(profile);
        if (requestId !== teamPerformanceProfileRequestId || !dialog.open) return;
        if (currentUser?.uid !== requestedUserId) {
            dialog.close();
            return;
        }
        const progress = buildGeneralRankingTeamProgress({
            teamName: profile.teamName,
            rankingTeamId: profile.rankingTeamId,
            baselinePoints: profile.team?.baselinePoints,
        }, sessions);
        body.innerHTML = renderTeamPerformanceProfileBody(profile, progress);
        const status = document.getElementById('teamPerformanceProfileStatus');
        if (status) status.dataset.state = progress.sessions.length ? 'sessions' : 'empty';
        setTeamPerformanceProfileStatus(
            progress.sessions.length
                ? `${progress.sessions.length} treinos encontrados para esta equipe.`
                : 'Não há sessões salvas para esta equipe. O total exibido pode incluir a base inicial.',
            progress.sessions.length ? 'sessions' : 'empty',
        );
    } catch (error) {
        if (requestId !== teamPerformanceProfileRequestId || !dialog.open) return;
        if (currentUser?.uid !== requestedUserId) {
            dialog.close();
            return;
        }
        console.error('Não foi possível carregar a evolução da equipe:', error);
        setTeamPerformanceProfileStatus(
            error?.message || 'Não foi possível carregar as sessões desta equipe. Tente novamente.',
            'error',
        );
        body.innerHTML = '<p class="team-performance-history__empty">O histórico não foi carregado. Feche o perfil e tente novamente.</p>';
    }
}

function updateTeamPerformanceLogoViews(teamId, logoUrl) {
    let activeProfile = null;
    let activeIndex = -1;
    teamPerformanceProfiles = teamPerformanceProfiles.map((profile, index) => {
        if (profile.rankingTeamId !== teamId) return profile;
        const updated = {
            ...profile,
            team: {
                ...(profile.team || {}),
                teamName: profile.teamName,
                rankingTeamId: teamId,
                logoUrl,
                logoSource: 'custom',
                logoUpdatedAt: Date.now(),
            },
        };
        if (index === Number(document.getElementById('teamPerformanceProfileLogo')?.dataset.teamPerformanceIndex)) {
            activeProfile = updated;
            activeIndex = index;
        }
        return updated;
    });

    const logo = document.getElementById('teamPerformanceProfileLogo');
    if (activeProfile && logo) {
        logo.innerHTML = rankingLogoMarkup(activeProfile.team, 58);
        const image = logo.querySelector('img');
        if (image) image.addEventListener('load', () => image.classList.add('loaded'), { once: true });
        if (activeIndex >= 0) {
            logo.dataset.teamPerformanceIndex = String(activeIndex);
        }
    }

    const list = document.getElementById('teamPerformanceRanking');
    if (!list) return;
    teamPerformanceProfiles.forEach((profile, index) => {
        if (profile.rankingTeamId !== teamId) return;
        const row = list.querySelector(`[data-team-performance-index="${index}"]`);
        const main = row?.querySelector('.team-performance-row__main');
        if (!row || !main) return;
        Array.from(row.children)
            .filter(node => !node.classList.contains('team-performance-row__main') &&
                !node.classList.contains('team-performance-row__rank') &&
                !node.classList.contains('team-performance-row__open'))
            .forEach(node => node.remove());
        const logoMarkup = document.createElement('span');
        logoMarkup.innerHTML = rankingLogoMarkup({
            ...profile.team,
            teamName: profile.teamName,
        }, 36);
        while (logoMarkup.firstChild) row.insertBefore(logoMarkup.firstChild, main);
    });
}

async function saveTeamPerformanceLogo(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    const logo = document.getElementById('teamPerformanceProfileLogo');
    const profileIndex = Number(logo?.dataset.teamPerformanceIndex);
    const profile = Number.isInteger(profileIndex) ? teamPerformanceProfiles[profileIndex] : null;
    if (!file || !profile) {
        input.value = '';
        return;
    }

    const user = auth?.currentUser || currentUser;
    const teamId = String(profile.rankingTeamId || '').trim();
    const supportedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!profile.canEditLogo) {
        setTeamPerformanceProfileStatus(
            'É necessária uma compra confirmada desta equipe para trocar a logo.',
            'error',
        );
        input.value = '';
        return;
    }
    if (!storage || !user?.uid || !teamId) {
        setTeamPerformanceProfileStatus('Entre novamente na conta para alterar a logo.', 'error');
        input.value = '';
        return;
    }
    if (!supportedTypes.has(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
        setTeamPerformanceProfileStatus('Escolha uma imagem PNG, JPG ou WebP de até 5 MB.', 'error');
        input.value = '';
        return;
    }

    const extensionByType = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
    };
    const randomId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const storagePath = `profile-photos/${user.uid}/team-logos/${teamId}/${Date.now()}-${randomId}.${extensionByType[file.type]}`;
    const logoButton = document.getElementById('teamPerformanceProfileLogo');
    if (logoButton) logoButton.disabled = true;
    setTeamPerformanceProfileStatus('Enviando e atualizando a logo no Ranking Geral…', 'loading');

    try {
        const uploaded = await uploadBytes(ref(storage, storagePath), file, {
            contentType: file.type,
            customMetadata: { rankingTeamId: teamId },
        });
        const logoUrl = await getDownloadURL(uploaded.ref);
        const token = await user.getIdToken();
        const response = await fetch('/api/freefire/team-logo', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teamId, storagePath, logoUrl }),
            cache: 'no-store',
        });
        let payload = null;
        try {
            payload = await response.json();
        } catch {
            // The server response may be empty when a proxy fails.
        }
        if (!response.ok) {
            throw new Error(
                typeof payload?.error === 'string' && payload.error.trim()
                    ? payload.error
                    : `Não foi possível atualizar a logo (HTTP ${response.status}).`,
            );
        }
        if (payload?.teamId !== teamId || typeof payload.logoUrl !== 'string') {
            throw new Error('O servidor não confirmou a logo da equipe selecionada.');
        }

        updateTeamPerformanceLogoViews(teamId, payload.logoUrl);
        setTeamPerformanceProfileStatus(
            'Logo atualizada. O Ranking Geral já está usando a nova imagem.',
            'success',
        );
        void loadGeneralRankingTopCard();
    } catch (error) {
        console.error('Não foi possível atualizar a logo da equipe:', error);
        setTeamPerformanceProfileStatus(
            error?.message || 'Não foi possível atualizar a logo. Tente novamente.',
            'error',
        );
    } finally {
        if (logoButton) {
            logoButton.disabled = !teamPerformanceProfiles[profileIndex]?.canEditLogo;
        }
        input.value = '';
    }
}

function setupTeamPerformanceProfile() {
    const container = document.getElementById('teamPerformanceRanking');
    const dialog = document.getElementById('teamPerformanceProfileDialog');
    const closeButton = document.getElementById('teamPerformanceProfileClose');
    const logo = document.getElementById('teamPerformanceProfileLogo');
    const logoInput = document.getElementById('teamPerformanceLogoInput');
    if (!container || !dialog || !closeButton || !logo || !logoInput || container.dataset.profileClickBound) return;
    container.dataset.profileClickBound = 'true';
    container.addEventListener('click', event => {
        const trigger = event.target.closest('[data-team-performance-index]');
        if (!trigger) return;
        void openTeamPerformanceProfile(Number(trigger.dataset.teamPerformanceIndex), trigger);
    });
    logo.addEventListener('click', () => {
        if (logo.disabled) return;
        logoInput.click();
    });
    logoInput.addEventListener('change', event => void saveTeamPerformanceLogo(event));
    closeButton.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
        if (teamPerformanceProfileReturnFocus?.isConnected) teamPerformanceProfileReturnFocus.focus();
        teamPerformanceProfileReturnFocus = null;
    });
}

function renderGeneralRankingModalRows() {
    const container = document.getElementById('generalRankingRows');
    if (!container) return;
    if (!generalRankingRows.length) {
        container.innerHTML = '<p style="color:rgba(255,255,255,.55);text-align:center;font-size:12px">Nenhuma equipe carregada.</p>';
        return;
    }
    container.innerHTML = generalRankingRows
        .map(row => generalRankingRowMarkup(row, row.rank, false))
        .join('');
}

async function loadGeneralRankingModalPage(reset = false) {
    const status = document.getElementById('generalRankingStatus');
    const button = document.getElementById('loadMoreGeneralRanking');
    if (!db || !currentUser || generalRankingLoading) return;
    if (reset) {
        generalRankingRows = [];
        generalRankingCursor = null;
        generalRankingHasMore = false;
        generalRankingLastPoints = null;
        generalRankingLastRank = 0;
        renderGeneralRankingModalRows();
    }
    generalRankingLoading = true;
    if (status) status.textContent = 'Carregando equipes...';
    if (button) {
        button.disabled = true;
        button.textContent = 'Carregando...';
    }
    try {
        const page = await getGeneralRankingPage(db, {
            cursor: generalRankingCursor,
            pageSize: 50,
        });
        for (const team of page.rows) {
            const points = Number(team.totalPoints || 0);
            const indexRank = generalRankingRows.length + 1;
            const rank = generalRankingLastPoints === points
                ? generalRankingLastRank
                : indexRank;
            generalRankingRows.push({ ...team, rank });
            generalRankingLastPoints = points;
            generalRankingLastRank = rank;
        }
        generalRankingCursor = page.cursor;
        generalRankingHasMore = page.hasMore;
        renderGeneralRankingModalRows();
        if (status) status.textContent = generalRankingRows.length
            ? `${generalRankingRows.length.toLocaleString('pt-BR')} equipes carregadas.`
            : 'A base inicial do ranking ainda não foi importada.';
    } catch (error) {
        if (status) status.textContent = `Não foi possível carregar o ranking (${error?.code || error?.message || 'erro'}).`;
    } finally {
        generalRankingLoading = false;
        if (button) {
            button.hidden = !generalRankingHasMore;
            button.disabled = false;
            button.textContent = 'Carregar mais equipes';
        }
    }
}

function closeGeneralRankingModal() {
    const modal = document.getElementById('generalRankingModal');
    if (!modal) return;
    modal.hidden = true;
    modal.style.display = 'none';
    document.body.style.overflow = '';
    document.getElementById('openGeneralRanking')?.focus();
}

function setupGeneralRankingModal() {
    const modal = document.getElementById('generalRankingModal');
    const openButton = document.getElementById('openGeneralRanking');
    const closeButton = document.getElementById('closeGeneralRanking');
    const moreButton = document.getElementById('loadMoreGeneralRanking');
    if (!modal || !openButton || !closeButton || !moreButton) return;
    openButton.addEventListener('click', async () => {
        modal.hidden = false;
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        closeButton.focus();
        await loadGeneralRankingModalPage(true);
    });
    closeButton.addEventListener('click', closeGeneralRankingModal);
    modal.addEventListener('click', event => {
        if (event.target === modal) closeGeneralRankingModal();
    });
    moreButton.addEventListener('click', () => loadGeneralRankingModalPage(false));
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !modal.hidden) closeGeneralRankingModal();
    });
}

async function loadDashboard() {
    try {
        // Garantir que o userProfile seja carregado primeiro
        if (!userProfile && currentUser) {
            
            await loadUserProfile();
        }       
       
        // Verificar role de afiliado após carregar perfil
        await checkAffiliateRole();

        // Inscrições do dia (agenda de hoje)
        loadTodayRegistrations();
        void loadPendingPayments();
        
        // Load recent orders
        await loadRecentOrders();
        await Promise.all([
            loadTeamRankingDashboard(),
            loadGeneralRankingTopCard(),
        ]);
        
        // Load stats
        await loadStats();
    } catch (error) {
        
    }
}

// Inscrições do dia — mostra eventos agendados para hoje no dashboard
async function loadTodayRegistrations() {
    const container  = document.getElementById('todayRegistrations');
    const badge      = document.getElementById('todayRegsBadge');
    const dateLabel  = document.getElementById('todayRegsDateLabel');
    if (!container) return;

    // Data de hoje no fuso BR (UTC-3)
    const hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().split('T')[0];
    if (dateLabel) {
        const [, m, d] = hoje.split('-');
        dateLabel.textContent = `A partir de ${d}/${m}`;
    }

    if (!currentUser?.uid) {
        todayRegistrationsGeneration += 1;
        if (todayRegistrationsExpiryTimer) clearTimeout(todayRegistrationsExpiryTimer);
        todayRegistrationsExpiryTimer = null;
        container.innerHTML = '<p style="color:#9ca3af;text-align:center;font-size:13px;padding:4px 0">Faça login para ver suas inscrições.</p>';
        return;
    }

    const requestId = ++todayRegistrationsGeneration;
    const userId = currentUser.uid;
    try {
        const allRegs = await fetchUserDocs('registrations', 200, false);
        if (requestId !== todayRegistrationsGeneration || currentUser?.uid !== userId) return;
        const todayRegs = filterTodayRegistrations(allRegs, hoje);
        scheduleTodayRegistrationsExpiryReload(todayRegs, userId);

        // Ordenar por hora do schedule ("14h" → 14)
        const getHour = s => {
            const m2 = String(s || '').match(/(\d{1,2})\s*h/i);
            return m2 ? parseInt(m2[1], 10) : 99;
        };
        todayRegs.sort((a, b) => String(a.date).localeCompare(String(b.date)) || getHour(a.schedule) - getHour(b.schedule));

        if (badge) {
            badge.textContent = todayRegs.length;
            badge.style.display = todayRegs.length > 0 ? '' : 'none';
        }

        if (todayRegs.length === 0) {
            container.innerHTML = '<p style="color:#9ca3af;text-align:center;font-size:13px;padding:4px 0">Nenhuma inscrição nos próximos horários.</p>';
            return;
        }

        const eventIcons = {
            'xtreino-tokens': '🎮', 'modo-liga': '⚔️',
            'semanal-freitas': '🏆', 'camp-freitas': '🥇'
        };
        const statusInfo = {
            paid:           { label: 'Confirmado',   color: '#10b981', bg: '#d1fae5' },
            confirmed:      { label: 'Confirmado',   color: '#10b981', bg: '#d1fae5' },
            approved:       { label: 'Aprovado',     color: '#3b82f6', bg: '#dbeafe' },
            pending:        { label: 'Aguard. pag.', color: '#f59e0b', bg: '#fef3c7' },
            lisagem_gratis: { label: '🆓 Grátis',    color: '#07b7b4', bg: '#ccfbf1' },
        };

        const renderedPendingReferences = new Set();
        container.innerHTML = todayRegs.map(r => {
            const icon = eventIcons[r.eventType] || '🎮';
            const status = String(r.status || '').toLowerCase();
            const s    = statusInfo[status] || statusInfo.pending;
            const schedule = r.schedule || r.hour || '';
            const externalReference = String(r.external_reference || r.externalReference || '').trim();
            const canResumePayment = status === 'pending'
                && /^[a-zA-Z0-9_-]{1,160}$/.test(externalReference)
                && !renderedPendingReferences.has(externalReference);
            if (canResumePayment) renderedPendingReferences.add(externalReference);
            // Use only the letter explicitly saved from the customer's Modo Liga choice.
            const name = (r.title || r.eventType || r.teamName || 'Evento')
                .replace(/\s*[-–]\s*(Slot\s*\d+|Letra\s*[A-Za-z]|Vaga\s*#?\d+|Vaga\s*[A-Za-z]|Grupo\s+\d+\s*[•·]\s*Slot\s*\d+)$/i, '');
            const isModoLigaRegistration = Boolean(r.modoLigaSpecLetter)
                || Boolean(r.modoLigaSpecAvatar)
                || /modo[\s_-]*liga/i.test(`${r.eventType || ''} ${r.title || ''}`);
            const letterBadge = isModoLigaRegistration
                ? renderModoLigaLetterBadge(r.modoLigaSpecLetter, r.modoLigaSpecAvatar)
                : '';
            return `
            <article ${canResumePayment ? 'data-pending-payment-card' : ''} style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #f3f4f6;last-child:border-bottom:none;flex-wrap:wrap">
                <div style="width:38px;height:38px;background:linear-gradient(135deg,#ede9fe,#dbeafe);border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0">${icon}</div>
                <div style="flex:1;min-width:0">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0">
                        <div style="flex:1;min-width:0;font-size:13px;font-weight:800;color:#1f2937;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${name}</div>
                        ${letterBadge}
                    </div>
                    <div style="font-size:11px;color:#6b7280;margin-top:2px">${r.date !== hoje ? String(r.date).split('-').reverse().join('/') + ' &bull; ' : ''}${schedule}</div>
                    ${status !== 'pending' ? eventAccessPlaceholder(r.id) : ''}
                    ${canResumePayment ? `
                        <button type="button" data-resume-pix data-external-reference="${escapeHtml(externalReference)}"
                            style="display:block;margin-top:8px;border:0;border-radius:8px;padding:8px 10px;background:#07b7b4;color:#07111f;font-size:11px;font-weight:900;cursor:pointer">
                            <i class="fas fa-qrcode" style="margin-right:5px"></i>Ver QR Code Pix
                        </button>
                        <div data-pending-payment-result role="status" style="margin-top:8px"></div>
                    ` : ''}
                </div>
                <div style="flex-shrink:0">
                    <span style="font-size:10px;font-weight:700;color:${s.color};background:${s.bg};border-radius:6px;padding:3px 8px;white-space:nowrap">${s.label}</span>
                </div>
            </article>`;
        }).join('');
        await hydrateEventAccessLinks(container);
    } catch (err) {
        if (requestId !== todayRegistrationsGeneration || currentUser?.uid !== userId) return;
        container.innerHTML = '<p style="color:#9ca3af;text-align:center;font-size:13px;padding:4px 0">Erro ao carregar inscrições.</p>';
    }
}

function buildPendingPaymentGroups(registrationDocs = [], orderDocs = [], now = Date.now()) {
    const groups = new Map();
    const addRows = (rows, kind) => {
        for (const row of Array.isArray(rows) ? rows : []) {
            const data = row?.data && typeof row.data === 'object' ? row.data : row || {};
            if (String(data.status || '').toLowerCase() !== 'pending') continue;
            const expiresAt = pendingPaymentExpiryMillis(data);
            if (expiresAt != null && expiresAt <= now) continue;
            if (kind === 'product') {
                const orderType = `${data.type || ''} ${data.orderType || ''} ${data.productId || ''}`.toLowerCase();
                if (orderType.includes('token') || (typeof isTokenPurchaseOrder === 'function' && isTokenPurchaseOrder(row))) continue;
            }

            const externalReference = String(data.external_reference || data.externalReference || '').trim();
            if (!/^[a-zA-Z0-9_-]{1,160}$/.test(externalReference)) continue;
            let group = groups.get(externalReference);
            if (!group) {
                group = { externalReference, kind, items: [], expiresAt: null };
                groups.set(externalReference, group);
            }
            group.items.push({ id: row?.id || '', kind, data, expiresAt });
            if (expiresAt != null && (group.expiresAt == null || expiresAt < group.expiresAt)) {
                group.expiresAt = expiresAt;
            }
        }
    };

    addRows(registrationDocs, 'event');
    addRows(orderDocs, 'product');

    return [...groups.values()].map(group => {
        const labels = [...new Set(group.items.map(item => {
            const data = item.data;
            if (item.kind === 'product') {
                return data.productName || data.title || data.item || data.name || data.productId || 'Produto da loja';
            }
            const title = data.title || data.eventName || data.eventType || 'Treino';
            const dateValue = data.date || data.eventDate || '';
            const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(String(dateValue))
                ? String(dateValue).split('-').reverse().join('/') : String(dateValue || '');
            const schedule = data.schedule || data.hour || '';
            return [title, dateLabel, schedule].filter(Boolean).join(' · ');
        }))];
        return { ...group, labels };
    });
}

function schedulePendingPaymentsExpiryReload(groups, userId) {
    if (pendingPaymentsExpiryTimer) clearTimeout(pendingPaymentsExpiryTimer);
    pendingPaymentsExpiryTimer = null;
    const nextExpiry = (Array.isArray(groups) ? groups : [])
        .map(group => Number(group?.expiresAt))
        .filter(value => Number.isFinite(value) && value > Date.now())
        .reduce((earliest, value) => Math.min(earliest, value), Infinity);
    if (!Number.isFinite(nextExpiry)) return;

    const delay = Math.min(Math.max(0, nextExpiry - Date.now() + 50), 2_147_000_000);
    pendingPaymentsExpiryTimer = setTimeout(() => {
        pendingPaymentsExpiryTimer = null;
        if (currentUser?.uid === userId) void loadPendingPayments();
    }, delay);
}

async function loadPendingPayments() {
    const section = document.getElementById('pendingPaymentsSection');
    const container = document.getElementById('pendingPaymentsList');
    const count = document.getElementById('pendingPaymentsCount');
    if (pendingPaymentsExpiryTimer) clearTimeout(pendingPaymentsExpiryTimer);
    pendingPaymentsExpiryTimer = null;
    if (!section || !container) return;
    if (!currentUser?.uid) {
        section.style.display = 'none';
        return;
    }

    const requestId = ++pendingPaymentsGeneration;
    const userId = currentUser.uid;
    section.style.display = 'block';
    container.innerHTML = '<p style="color:rgba(255,255,255,0.45);text-align:center;font-size:13px"><i class="fas fa-spinner fa-spin" style="margin-right:6px"></i>Buscando pagamentos...</p>';

    const [registrationResult, orderResult] = await Promise.allSettled([
        fetchUserDocs('registrations', 200, false),
        fetchUserDocs('orders', 200, false),
    ]);
    if (requestId !== pendingPaymentsGeneration || currentUser?.uid !== userId) return;

    const registrations = registrationResult.status === 'fulfilled' ? registrationResult.value : [];
    const orders = orderResult.status === 'fulfilled' ? orderResult.value : [];
    if (registrationResult.status === 'rejected' && orderResult.status === 'rejected') {
        if (count) count.textContent = '!';
        container.innerHTML = `
            <div style="text-align:center;color:#fca5a5;font-size:13px">
                Não foi possível carregar os pagamentos pendentes.
                <button type="button" data-refresh-pending-payments style="display:block;margin:8px auto 0;color:#07b7b4;font-weight:800;background:transparent;border:0;cursor:pointer">Tentar novamente</button>
            </div>`;
        return;
    }

    const groups = buildPendingPaymentGroups(registrations, orders);
    if (!groups.length) {
        section.style.display = 'none';
        if (count) count.textContent = '0';
        return;
    }

    if (count) count.textContent = String(groups.length);
    schedulePendingPaymentsExpiryReload(groups, userId);
    const partialNotice = registrationResult.status === 'rejected' || orderResult.status === 'rejected'
        ? '<p style="font-size:11px;color:#fcd34d;margin-bottom:10px">A lista pode estar incompleta. Atualize para tentar novamente.</p>'
        : '';
    container.innerHTML = partialNotice + groups.map(group => {
        const title = group.labels[0] || (group.kind === 'product' ? 'Produto da loja' : 'Inscrição em treino');
        const extraLabels = group.labels.length > 1
            ? `<div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px">${group.labels.slice(1, 3).map(escapeHtml).join('<br>')}${group.labels.length > 3 ? `<br>+ ${group.labels.length - 3} item(ns)` : ''}</div>`
            : '';
        const reservationCount = group.kind === 'event' && group.items.length > 1
            ? ` · ${group.items.length} reservas no mesmo pagamento` : '';
        return `
            <article data-pending-payment-card style="padding:12px;margin-bottom:10px;background:#111827;border:1px solid rgba(250,204,21,0.18);border-radius:12px">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
                    <div style="min-width:0;flex:1">
                        <div style="font-size:13px;font-weight:800;color:#fff;overflow-wrap:anywhere">${escapeHtml(title)}</div>
                        <div style="font-size:11px;color:#facc15;margin-top:3px">Aguardando pagamento${reservationCount}</div>
                        ${extraLabels}
                    </div>
                    <button type="button" data-resume-pix data-external-reference="${escapeHtml(group.externalReference)}"
                        style="flex-shrink:0;border:0;border-radius:9px;padding:9px 12px;background:#07b7b4;color:#07111f;font-size:12px;font-weight:900;cursor:pointer">
                        <i class="fas fa-qrcode" style="margin-right:5px"></i>Retomar pagamento
                    </button>
                </div>
                <div data-pending-payment-result role="status" style="margin-top:10px"></div>
            </article>`;
    }).join('');
}

function renderPendingPixResult(container, data) {
    const qrCode = String(data.qr_code || '');
    const rawBase64 = String(data.qr_code_base64 || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').replace(/\s/g, '');
    const qrSource = /^[A-Za-z0-9+/=]+$/.test(rawBase64) ? `data:image/png;base64,${rawBase64}` : '';
    const cents = Number(data.amountCents);
    const amountLabel = Number.isFinite(cents)
        ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
        : '';
    const expiration = data.expiresAt && Number.isFinite(Date.parse(data.expiresAt))
        ? new Date(data.expiresAt).toLocaleString('pt-BR') : '';
    container.innerHTML = `
        <div style="padding:12px;background:#0b1220;border:1px solid rgba(7,183,180,0.28);border-radius:12px">
            <div style="font-size:12px;font-weight:800;color:#fff">${escapeHtml(data.description || data.title || 'Pagamento Pix')}</div>
            ${amountLabel ? `<div style="font-size:13px;font-weight:900;color:#07b7b4;margin-top:4px">${amountLabel}</div>` : ''}
            ${expiration ? `<div style="font-size:11px;color:rgba(255,255,255,0.55);margin-top:4px">Válido até ${escapeHtml(expiration)}</div>` : ''}
            ${qrSource ? `<img src="${qrSource}" alt="QR Code Pix" style="display:block;width:190px;height:190px;object-fit:contain;background:#fff;border-radius:10px;padding:8px;margin:12px auto">` : ''}
            ${qrCode ? `
                <label style="display:block;font-size:11px;color:rgba(255,255,255,0.6);margin:8px 0 4px">Pix copia e cola</label>
                <textarea data-pix-copy-code readonly rows="3" style="display:block;width:100%;box-sizing:border-box;border:1px solid rgba(255,255,255,0.14);border-radius:8px;background:#111827;color:#fff;padding:9px;font-size:11px;resize:vertical">${escapeHtml(qrCode)}</textarea>
                <button type="button" data-copy-pix-code style="display:block;width:100%;margin-top:8px;border:0;border-radius:8px;padding:10px;background:#ecd414;color:#172033;font-size:12px;font-weight:900;cursor:pointer"><i class="fas fa-copy" style="margin-right:5px"></i>Copiar código Pix</button>
            ` : '<p style="font-size:12px;color:#fcd34d;text-align:center">O código Pix não está disponível para este pagamento.</p>'}
        </div>`;
}

async function resumePendingPix(button) {
    const externalReference = String(button?.dataset?.externalReference || '');
    const card = button?.closest?.('[data-pending-payment-card]');
    const resultContainer = card?.querySelector?.('[data-pending-payment-result]');
    if (!/^[a-zA-Z0-9_-]{1,160}$/.test(externalReference) || !resultContainer) return;

    button.disabled = true;
    button.innerHTML = '<i class="fas fa-spinner fa-spin" style="margin-right:5px"></i>Consultando Pix...';
    resultContainer.innerHTML = '<p style="font-size:12px;color:rgba(255,255,255,0.6)">Verificando o pagamento existente. Nenhuma nova cobrança será criada.</p>';
    try {
        const response = await paymentFetch(currentUser, '/.netlify/functions/resume-pix-payment', {
            method: 'POST',
            body: JSON.stringify({ external_reference: externalReference }),
        });
        const data = await response.json().catch(() => ({}));

        if (data.status === 'paid') {
            resultContainer.innerHTML = '<p style="font-size:13px;font-weight:800;color:#6ee7b7">Pagamento confirmado. Atualizando sua conta...</p>';
            userDocsStore.invalidate();
            await Promise.all([loadPendingPayments(), loadTodayRegistrations()]);
            return;
        }
        if (!response.ok || data.status !== 'pending') {
            const message = data.message || data.error || 'Não foi possível recuperar um Pix ativo para este pedido.';
            resultContainer.innerHTML = `<p style="font-size:12px;color:#fcd34d">${escapeHtml(message)}</p>`;
            return;
        }
        renderPendingPixResult(resultContainer, data);
        button.innerHTML = '<i class="fas fa-rotate" style="margin-right:5px"></i>Atualizar pagamento';
    } catch (error) {
        resultContainer.innerHTML = `<p style="font-size:12px;color:#fca5a5">${escapeHtml(error?.message || 'Não foi possível consultar o Pix agora. Tente novamente.')}</p>`;
    } finally {
        if (button.isConnected) button.disabled = false;
    }
}

async function copyPendingPixCode(button) {
    const card = button?.closest?.('[data-pending-payment-card]');
    const field = card?.querySelector?.('[data-pix-copy-code]');
    const code = String(field?.value || '');
    if (!code) return;
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(code);
        } else {
            field.focus();
            field.select();
            if (!document.execCommand('copy')) throw new Error('Copie o código manualmente.');
        }
        button.innerHTML = '<i class="fas fa-check" style="margin-right:5px"></i>Pix copiado';
    } catch (error) {
        showToast('error', error?.message || 'Não foi possível copiar o Pix. Selecione o código e copie manualmente.', 'Copiar Pix');
    }
}

// Load recent orders
async function loadRecentOrders() {
    try {
        // Verificar se o usuário está autenticado
        if (!currentUser || !currentUser.uid) {
            
            displayRecentOrders([]);
            return;
        }
        
        // Incluir pagamentos confirmados, aprovados, gratuitos e feitos com tokens.
        const regsData = await fetchUserDocs('registrations', 10, true);
        const regEvents = regsData
            .filter(d => isDisplayableEventRegistration(d.data))
            .map(d => ({
                id: d.id,
                date: d.data.createdAt?.toDate?.() || new Date(),
                title: d.data.title || d.data.eventType || 'Reserva',
                status: d.data.status || 'paid',
                price: d.data.paidWithTokens ? 0 : (d.data.price || 0),
                eventDate: d.data.date || null,
                schedule: d.data.schedule || d.data.hour || d.data.time || '',
                eventType: d.data.eventType || '',
                paidWithTokens: d.data.paidWithTokens === true,
                tokensUsed: d.data.tokensUsed || d.data.tokenCost || 0,
                modoLigaSpecLetter: d.data.modoLigaSpecLetter || '',
                modoLigaSpecAvatar: d.data.modoLigaSpecAvatar || ''
            }));

        const merged = [...regEvents]
            .sort((a, b) => (b.date?.getTime?.() || 0) - (a.date?.getTime?.() || 0))
            .slice(0, 5);

        displayRecentOrders(merged);
    } catch (error) {
        
        const recentOrdersElement = document.getElementById('recentOrders');
        if (recentOrdersElement) {
            recentOrdersElement.innerHTML = '<p class="text-gray-500 text-center">Erro ao carregar pedidos</p>';
        }
    }
}

function renderModoLigaLetterBadge(letter, avatarSelection = '') {
    const normalized = String(letter || '').trim().toUpperCase();
    const baseStyle = 'display:inline-flex;align-items:center;justify-content:center;height:38px;flex-shrink:0;border:2px solid #67e8f9;border-radius:12px;background:linear-gradient(135deg,#0f766e,#0d9488);color:#fff;font-weight:900;line-height:1;box-shadow:0 0 0 3px rgba(20,184,166,.14),0 3px 8px rgba(15,118,110,.22)';
    if (/^[A-Z]$/.test(normalized)) {
        return `<span style="${baseStyle};width:38px;flex-basis:38px;font-size:18px" aria-label="Letra escolhida: ${normalized}" title="Letra ${normalized}">${normalized}</span>`;
    }
    const avatarNames = {
        'avatar:kelly': 'Kelly',
        'avatar:maxim': 'Maxim',
        'avatar:andrew': 'Andrew',
    };
    const avatarName = avatarNames[String(avatarSelection || '').trim().toLowerCase()];
    if (!avatarName) return '';
    return `<span style="${baseStyle};gap:6px;padding:0 10px;font-size:13px" aria-label="Avatar escolhido: ${avatarName}" title="Avatar ${avatarName}">👤 ${avatarName}</span>`;
}

// Display recent orders
function displayRecentOrders(orders) {
    const container = document.getElementById('recentOrders');
    
    if (orders.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center">Nenhum pedido encontrado</p>';
        return;
    }

    const ordersHTML = orders.map(order => {
        // Define o valor a ser exibido: se pago com tokens, mostra a quantidade; senão, mostra o valor monetário
        const valorDisplay = order.paidWithTokens
            ? `${order.tokensUsed} token${order.tokensUsed !== 1 ? 's' : ''}`
            : `R$ ${order.price?.toFixed(2) || '0,00'}`;
        const isModoLigaOrder = Boolean(order.modoLigaSpecLetter)
            || Boolean(order.modoLigaSpecAvatar)
            || /modo[\s_-]*liga/i.test(`${order.eventType || ''} ${order.title || ''}`);
        const letterBadge = isModoLigaOrder
            ? renderModoLigaLetterBadge(order.modoLigaSpecLetter, order.modoLigaSpecAvatar)
            : '';

        return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:11px 0;border-bottom:1px solid rgba(255,255,255,0.07)" class="last:border-b-0">
                <div style="min-width:0;flex:1">
                    <div style="display:flex;align-items:center;gap:10px">
                    <p style="font-size:13px;font-weight:700;color:#fff;margin:0">${order.title || 'Reserva'}</p>
                    ${letterBadge}
                    </div>
                    <p style="font-size:11px;color:rgba(255,255,255,0.45);margin:3px 0 0">${formatDate(order.date)}</p>
                </div>
                <div style="text-align:right;flex-shrink:0;margin-left:12px">
                    <p style="font-size:13px;font-weight:700;color:#ecd414;margin:0 0 4px">${valorDisplay}</p>
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(order.status, order)}">
                        ${getStatusText(order.status, order)}
                    </span>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = ordersHTML;
}

// Pagination variables
let currentPage = 1;
let currentProductsPage = 1;
let currentWhatsAppPage = 1;
const ordersPerPage = 5;
let allOrdersData = [];

// Load all orders with pagination
async function loadOrders() {
    const generation = ++_ordersLoadGeneration;
    const uid = currentUser?.uid;
    try {
        // Esta aba mostra somente inscrições em eventos. Não consulte pedidos
        // da loja aqui: uma falha naquela coleção não pode bloquear os eventos.
        const regsData = await fetchUserDocs('registrations', 200, true);
        if (generation !== _ordersLoadGeneration || uid !== currentUser?.uid) return;
        // Incluir eventos das registrations: tokens e pagamentos aprovados (paid/confirmed/approved)
        const mappedRegs = regsData
            .filter(d => isDisplayableEventRegistration(d.data))
            .map(d => ({
                id: d.id,
                source: 'registration', // <-- ADICIONADO
                date: d.data.createdAt?.toDate?.() || new Date(),
                title: d.data.title || d.data.eventType || 'Reserva',
                status: d.data.status || 'paid',
                price: d.data.paidWithTokens ? 0 : (d.data.price || 0),
                eventDate: d.data.date || null,
                schedule: d.data.schedule || d.data.hour || d.data.time || '',
                eventType: d.data.eventType || '',
                paidWithTokens: d.data.paidWithTokens === true,
                tokensUsed: d.data.tokensUsed || d.data.tokenCost || 0,
                teamName: d.data.teamName || d.data.team || d.data.name || '',
                teamLogoUrl: d.data.teamLogoUrl || d.data.logoOriginalUrl || '',
                teamLogoUploadedAtPurchase: d.data.teamLogoUploadedAtPurchase === true,
                email: d.data.email || null,
                contact: d.data.contact || d.data.phone || null,
                whatsappLink: d.data.whatsappLink || d.data.groupLink || d.data.group_link || null,
                modoLigaSpecLetter: d.data.modoLigaSpecLetter || '',
                modoLigaSpecAvatar: d.data.modoLigaSpecAvatar || ''
            }));
        

        allOrdersData = mappedRegs
          .sort((a,b)=> (b.date?.getTime?.()||0) - (a.date?.getTime?.()||0));
        await displayAllOrdersPaginated();
        const status = document.getElementById('ordersSyncStatus');
        if (status) {
            status.textContent = _ordersLiveErrorCode
                ? `Pedidos carregados. Atualização automática indisponível (${_ordersLiveErrorCode}); toque em “Atualizar pedidos”.`
                : 'Pedidos carregados. Atualização automática quando houver mudanças.';
        }
    } catch (error) {
        if (generation !== _ordersLoadGeneration || uid !== currentUser?.uid) return;
        const code = String(error?.code || '').replace(/^firestore\//, '');
        console.error('[Meus Pedidos] falha ao carregar inscrições', { code: code || 'unknown' });
        const list = document.getElementById('allOrders');
        if (list) list.innerHTML = '<p class="text-red-600 text-center">Não foi possível carregar seus pedidos. Use “Atualizar pedidos” para tentar novamente.</p>';
        const status = document.getElementById('ordersSyncStatus');
        if (status) status.textContent = code
            ? `Atualização indisponível (${code}). Tente novamente.`
            : 'Atualização indisponível. Tente novamente.';
    }
}

// Cache de downloadLinks dos produtos da loja (evita leituras repetidas do Firestore)
let _productLinksCache = null;

async function loadProductDownloadLinksCache() {
    if (_productLinksCache) return; // já carregado
    try {
        const fbReady = await waitForFirebase(6000);
        if (!fbReady || !window.firebaseDb) return;
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDocs(collection(window.firebaseDb, 'products'));
        _productLinksCache = {};
        snap.forEach(d => {
            const data = d.data();
            _productLinksCache[d.id] = {
                downloadLinks: data.downloadLinks || {},
                downloadLink:  data.downloadLink  || ''
            };
        });
    } catch (e) {
        // Quota esgotada ou erro de rede — cachear vazio para não tentar de novo
        _productLinksCache = _productLinksCache || {};
    }
}

// Load products (loja virtual items)
async function loadProducts() {
    try {
        // Garantir que o cache de links está pronto antes de renderizar os botões
        await loadProductDownloadLinksCache();
        const ordersData = await fetchUserDocs('orders', 200, true);
        const productsData = ordersData.map(d => ({
            id: d.id,
            date: d.data.createdAt?.toDate?.() || new Date(),
            title: d.data.title || d.data.item || 'Produto',
            status: d.data.status || 'pending',
            price: d.data.amount ?? d.data.total ?? 0,
            eventType: d.data.eventType || '',
            type: d.data.type || '',
            productId: d.data.productId || d.data.itemId || '',
            productCategory: d.data.productCategory || '',
            productOptions: d.data.productOptions || {},
            downloadLink: d.data.downloadLink || d.data.productOptions?.downloadLink || '',
            shippingStatus: d.data.shippingStatus || '',
            shirtShipped: d.data.shirtShipped || false,
            shippedAt: d.data.shippedAt || null,
            shipping: d.data.shipping || d.data.productOptions?.delivery || {},
            booyahConfirmed: d.data.booyahConfirmed || false,
            booyahConfirmedAt: d.data.booyahConfirmedAt || null
        }));

        // Filter only products (not events or tokens)
        const productsOnly = productsData.filter(order => {
            const title = (order.title || '').toLowerCase();
            const item = (order.item || '').toLowerCase();
            const eventType = (order.eventType || '').toLowerCase();
            const type = (order.type || '').toLowerCase();
            
            // Include if explicitly marked as digital product
            if (type === 'digital_product') return true;

            // Otherwise, exclude events/tokens and keep product-like titles
            return !title.includes('xtreino') && 
                   !title.includes('camp') && 
                   !title.includes('semanal') && 
                   !title.includes('modo liga') &&
                   !title.includes('tokens') &&
                   !item.includes('xtreino') && 
                   !item.includes('camp') && 
                   !item.includes('semanal') && 
                   !item.includes('modo liga') &&
                   !item.includes('tokens') &&
                   eventType !== 'xtreino-tokens';
        });

        displayAllProductsPaginated(productsOnly);
    } catch (error) {
        
        document.getElementById('allProducts').innerHTML = '<p class="text-gray-500 text-center">Erro ao carregar produtos</p>';
    }
}

async function displayAllOrdersPaginated() {
    const container = document.getElementById('allOrders');
    // Filtra apenas eventos (source === 'registration') e que estejam pagos/confirmados
    const allOrders = allOrdersData.filter(order => {
        // Se for um produto (source === 'order'), excluir
        if (order.source === 'order') return false;
        
        return isDisplayableEventRegistration(order);
    });
    
    if (allOrders.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center">Nenhum evento encontrado</p>';
        return;
    }

    // Agrupa por external_reference
    const groups = {};
    allOrders.forEach(order => {
        const groupKey = order.external_reference || `${order.eventDate}_${order.teamName}_${order.email}`;
        if (!groups[groupKey]) {
            groups[groupKey] = {
                externalRef: order.external_reference,
                date: order.date,
                eventDate: order.eventDate,
                teamName: order.teamName,
                email: order.email,
                contact: order.contact,
                price: order.price,
                tokensUsed: order.tokensUsed, // será substituído pela soma depois
                paidWithTokens: order.paidWithTokens,
                status: order.status,
                bannerTeams: new Map(),
                items: []
            };
        }
        groups[groupKey].items.push({
            schedule: order.schedule,
            hour: order.hour,
            whatsappLink: order.whatsappLink,
            eventType: order.eventType,
            title: order.title,
            id: order.id,
            tokensUsed: order.tokensUsed || 0,
            modoLigaSpecLetter: order.modoLigaSpecLetter || '',
            modoLigaSpecAvatar: order.modoLigaSpecAvatar || '',
            teamName: order.teamName || '',
            teamLogoUrl: order.teamLogoUrl || '',
            teamLogoUploadedAtPurchase: order.teamLogoUploadedAtPurchase === true,
        });
        if (isCampSeason8BannerEligible(order)) {
            const key = `${String(order.teamName || 'Equipe').toLocaleLowerCase('pt-BR')}\u0000${order.teamLogoUrl}`;
            if (!groups[groupKey].bannerTeams.has(key)) {
                groups[groupKey].bannerTeams.set(key, {
                    eventType: order.eventType,
                    title: order.title,
                    registrationId: order.id,
                    teamName: order.teamName || 'Equipe',
                    teamLogoUrl: order.teamLogoUrl,
                    teamLogoUploadedAtPurchase: true,
                });
            }
        }
    });

    // Calcula o total de tokens para cada grupo
    Object.values(groups).forEach(group => {
        if (group.paidWithTokens) {
            group.totalTokens = group.items.reduce((sum, item) => sum + (item.tokensUsed || 0), 0);
        } else {
            group.totalTokens = null; // não se aplica
        }
    });

    const groupedOrders = Object.values(groups).sort((a, b) => 
        (b.date?.getTime?.() || 0) - (a.date?.getTime?.() || 0)
    );

    // Paginação
    const totalPages = Math.ceil(groupedOrders.length / ordersPerPage);
    const startIndex = (currentPage - 1) * ordersPerPage;
    const endIndex = startIndex + ordersPerPage;
    const currentGroups = groupedOrders.slice(startIndex, endIndex);

    const ordersHTML = await Promise.all(currentGroups.map(async (group, groupIndex) => {
        const itemsHTML = await Promise.all(group.items.map(async item => {
            const whatsappButton = eventAccessPlaceholder(item.id);
            const hourDisplay = item.schedule ? (item.schedule.split(' - ')[1] || item.schedule) : (item.hour || '');
            const isModoLigaItem = Boolean(item.modoLigaSpecLetter)
                || Boolean(item.modoLigaSpecAvatar)
                || /modo[\s_-]*liga/i.test(`${item.eventType || ''} ${item.title || ''}`);
            const letter = isModoLigaItem
                ? String(item.modoLigaSpecLetter || '').trim().toUpperCase()
                : '';
            const letterBadge = renderModoLigaLetterBadge(letter, item.modoLigaSpecAvatar);
            return `
                <div class="border-t border-gray-200 pt-2 mt-2 first:border-t-0 first:pt-0 first:mt-0">
                    <div class="flex items-center justify-between">
                        <span class="flex items-center gap-2 text-sm font-medium text-gray-700">${hourDisplay}${letterBadge}</span>
                        ${whatsappButton}
                    </div>
                </div>
            `;
        }));

        const eventDateStr = group.eventDate ? new Date(group.eventDate + 'T00:00:00').toLocaleDateString('pt-BR') : '';

        return `
            <div class="bg-gray-50 rounded-lg p-4 mb-4">
                <div class="flex items-center justify-between mb-2">
                    <h4 class="font-medium text-gray-900">${group.teamName || 'Reserva'} • ${eventDateStr}</h4>
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(group.status, { eventType: 'xtreino-tokens' })}">
                        ${getStatusText(group.status, { eventType: 'xtreino-tokens' })}
                    </span>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-gray-600 mb-3">
                    <div>
                        <span class="font-medium">Contato:</span> ${group.email || group.contact || '-'}
                    </div>
                    <div>
                        <span class="font-medium">${group.paidWithTokens ? 'Consumo:' : 'Valor:'}</span> 
                        ${group.paidWithTokens 
                            ? `${group.totalTokens} token${group.totalTokens !== 1 ? 's' : ''}` 
                            : `R$ ${Number(group.price || 0).toFixed(2)}`}
                    </div>
                    <div>
                        <span class="font-medium">Data da compra:</span> ${formatDate(group.date)}
                    </div>
                </div>
                <div class="space-y-2">
                    ${itemsHTML.join('')}
                </div>
                ${group.bannerTeams.size
                    ? `<div class="mt-3 flex flex-wrap gap-2" data-camp-season-8-banner-group="${groupIndex}"></div>`
                    : ''}
            </div>
        `;
    }));

    const paginationHTML = generatePaginationHTML(currentPage, totalPages);
    container.innerHTML = ordersHTML.join('') + paginationHTML;
    currentGroups.forEach((group, groupIndex) => {
        if (!group.bannerTeams.size) return;
        const target = container.querySelector(`[data-camp-season-8-banner-group="${groupIndex}"]`);
        if (!target) return;
        for (const team of group.bannerTeams.values()) {
            const button = createCampSeason8BannerButton(team);
            if (button) target.appendChild(button);
        }
    });
    await hydrateEventAccessLinks(container);
}

// Generate pagination HTML
function generatePaginationHTML(currentPage, totalPages) {
    if (totalPages <= 1) return '';

    let paginationHTML = '<div class="flex justify-center items-center mt-6 space-x-2">';
    
    // Previous button
    if (currentPage > 1) {
        paginationHTML += `<button onclick="changePage(${currentPage - 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Anterior
        </button>`;
    }

    // Page numbers
    const maxVisiblePages = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
    
    if (endPage - startPage + 1 < maxVisiblePages) {
        startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
        if (i === currentPage) {
            paginationHTML += `<button class="px-3 py-2 text-sm font-medium text-white bg-blue-600 border border-blue-600 rounded-md">
                ${i}
            </button>`;
        } else {
            paginationHTML += `<button onclick="changePage(${i})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
                ${i}
            </button>`;
        }
    }

    // Next button
    if (currentPage < totalPages) {
        paginationHTML += `<button onclick="changePage(${currentPage + 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Próximo
        </button>`;
    }

    paginationHTML += '</div>';
    return paginationHTML;
}

// Display all products with pagination
function displayAllProductsPaginated(productsData) {
    const container = document.getElementById('allProducts');
    
    if (productsData.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center">Nenhum produto encontrado</p>';
        return;
    }

    // Calculate pagination
    const totalPages = Math.ceil(productsData.length / ordersPerPage);
    const startIndex = (currentProductsPage - 1) * ordersPerPage;
    const endIndex = startIndex + ordersPerPage;
    const currentProducts = productsData.slice(startIndex, endIndex);

    // Generate products HTML
    const productsHTML = currentProducts.map(product => `
        <div class="bg-gray-50 rounded-lg p-4 mb-4">
            <div class="flex items-center justify-between mb-2">
                <h4 class="font-medium text-gray-900">${product.title || 'Produto'}</h4>
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(product.status, product)}">
                    ${getStatusText(product.status, product)}
                </span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-gray-600">
                <div>
                    <span class="font-medium">Data:</span> ${formatDate(product.date)}
                </div>
                <div>
                    <span class="font-medium">Valor:</span> R$ ${product.price?.toFixed(2) || '0,00'}
                </div>
            </div>
            ${getProductActionButton(product)}
        </div>
    `).join('');

    // Generate pagination HTML for products
    const paginationHTML = generateProductsPaginationHTML(currentProductsPage, totalPages);

    container.innerHTML = productsHTML + paginationHTML;
}


// Generate pagination HTML for products
function generateProductsPaginationHTML(currentPage, totalPages) {
    if (totalPages <= 1) return '';

    let paginationHTML = '<div class="flex justify-center items-center mt-6 space-x-2">';
    
    // Previous button
    if (currentPage > 1) {
        paginationHTML += `<button onclick="changeProductsPage(${currentPage - 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Anterior
        </button>`;
    }

    // Page numbers
    const maxVisiblePages = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
    
    if (endPage - startPage + 1 < maxVisiblePages) {
        startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
        if (i === currentPage) {
            paginationHTML += `<button class="px-3 py-2 text-sm font-medium text-white bg-blue-600 border border-blue-600 rounded-md">
                ${i}
            </button>`;
        } else {
            paginationHTML += `<button onclick="changeProductsPage(${i})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
                ${i}
            </button>`;
        }
    }

    // Next button
    if (currentPage < totalPages) {
        paginationHTML += `<button onclick="changeProductsPage(${currentPage + 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Próximo
        </button>`;
    }

    paginationHTML += '</div>';
    return paginationHTML;
}

// Generate pagination HTML for WhatsApp links
function generateWhatsAppPaginationHTML(currentPage, totalPages) {
    if (totalPages <= 1) return '';

    let paginationHTML = '<div class="flex justify-center items-center mt-6 space-x-2">';
    
    // Previous button
    if (currentPage > 1) {
        paginationHTML += `<button onclick="changeWhatsAppPage(${currentPage - 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Anterior
        </button>`;
    }

    // Page numbers
    const maxVisiblePages = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
    
    if (endPage - startPage + 1 < maxVisiblePages) {
        startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
        if (i === currentPage) {
            paginationHTML += `<button class="px-3 py-2 text-sm font-medium text-white bg-blue-600 border border-blue-600 rounded-md">
                ${i}
            </button>`;
        } else {
            paginationHTML += `<button onclick="changeWhatsAppPage(${i})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
                ${i}
            </button>`;
        }
    }

    // Next button
    if (currentPage < totalPages) {
        paginationHTML += `<button onclick="changeWhatsAppPage(${currentPage + 1})" class="px-3 py-2 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
            Próximo
        </button>`;
    }

    paginationHTML += '</div>';
    return paginationHTML;
}


async function getWhatsAppLinkForOrder(order) {
    return '';
    try { // eslint-disable-line no-unreachable
        
        
        
        
        // Se o pedido já tem um link salvo e é válido, usar ele
        if (order.whatsappLink && order.whatsappLink.trim()) {
            
            return order.whatsappLink;
        }
        
        // Se não tem link salvo, tentar buscar usando a função getWhatsAppLink do script.js
        if (window.getWhatsAppLink) {
            
            try {
                const dynamicLink = await window.getWhatsAppLink(
                    order.eventType, 
                    order.schedule, 
                    order.eventDate || order.date || null
                );
                
                
                
                if (dynamicLink && dynamicLink.trim()) {
                    
                    return dynamicLink;
                }
            } catch (error) {
                
            }
        } else {
            
        }
        
        // Se ainda não tem link, tentar buscar diretamente no Firestore (fallback)
        try {
            
            const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            
            if (window.firebaseDb) {
                const whatsappLinksRef = collection(window.firebaseDb, 'whatsapp_links');
                // Normalizar parâmetros como no script.js
                // Aceitar `eventType` como objeto ou string (compatível com script.js)
                const rawTypeInput = (typeof order.eventType === 'object' && order.eventType !== null)
                    ? (order.eventType.eventType || order.eventType.type || order.eventType.key || order.eventType.label || order.eventType.name || '')
                    : order.eventType;

                const normalizeType = (t)=> String(t||'').toLowerCase().trim()
                    .replace(/\s+/g,'-')
                    .replace('modo liga','modo-liga')
                    .replace('semanal freitas','semanal-freitas')
                    .replace('camp','camp-freitas');

                const normalizeHour = (h)=>{
                    if (!h) return null;
                    const raw = (typeof h === 'object' && h !== null) ? (h.hour || h.schedule || JSON.stringify(h)) : h;
                    const s = String(raw).toLowerCase().trim();
                    const m = s.match(/(\d{1,2})/);
                    return m ? `${parseInt(m[1],10)}h` : s;
                };

                const type = normalizeType(rawTypeInput);
                const hour = normalizeHour(order.schedule || order.hour || null);
                
                
                
                // Buscar link específico para o horário
                if (hour) {
                    const specificQuery = query(
                        whatsappLinksRef,
                        where('eventType', '==', type),
                        where('schedule', '==', hour),
                        where('status', '==', 'active')
                    );
                    const specificSnapshot = await getDocs(specificQuery);
                    
                    if (!specificSnapshot.empty) {
                        const link = specificSnapshot.docs[0].data().link;
                        
                        return link;
                    }
                }
                
                // Buscar link geral para o evento (schedule = null ou "")
                for (const schedValue of [null, '']) {
                    const generalQuery = query(
                        whatsappLinksRef,
                        where('eventType', '==', type),
                        where('schedule', '==', schedValue),
                        where('status', '==', 'active')
                    );
                    const generalSnapshot = await getDocs(generalQuery);
                    
                    if (!generalSnapshot.empty) {
                        const link = generalSnapshot.docs[0].data().link;
                        
                        return link;
                    }
                }

                
            }
        } catch (error) {
            
        }
        
        // Se não houver link em nenhum lugar, retornar string vazia
        
        return '';
    } catch (error) {
        
        return '';
    }
}

function toBrazilISOString(dateStr) {
  const date = new Date(dateStr);

  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(date);

  const get = type => parts.find(p => p.type === type).value;

  return `${get('year')}-${get('month')}-${get('day')}T` +
         `${get('hour')}:${get('minute')}:${get('second')}-03:00`;
}

// Get appropriate action button for order (events only) - VERSÃO CORRIGIDA
async function getOrderActionButton(order) {
    
    
    // Verificar se é um evento (não produto da loja)
    const title = (order.title || '').toLowerCase();
    const item = (order.item || '').toLowerCase();
    const eventType = (order.eventType || '').toLowerCase();
    
    
    
    // Excluir produtos da loja virtual
    if (title.includes('planilhas') || 
        title.includes('sensibilidades') || 
        title.includes('imagens aéreas') || 
        title.includes('camisa') ||
        (title.includes('token') && eventType !== 'xtreino-tokens') ||
        item.includes('planilhas') || 
        item.includes('sensibilidades') || 
        item.includes('imagens aéreas') || 
        item.includes('camisa') ||
        (item.includes('token') && eventType !== 'xtreino-tokens')) {
        
        return '';
    }
    
    // Verificar se o pedido está confirmado
    if (!(order.status === 'paid' || order.status === 'confirmed' || order.status === 'approved')) {
        
        return '';
    }
    
    
    
    // Obter link do WhatsApp dinamicamente
    const whatsappLink = await getWhatsAppLinkForOrder(order);
    
    
    // Se não houver link, não exibe nada (nem botão, nem span)
    const hasLink = typeof whatsappLink === 'string' && whatsappLink.trim() && whatsappLink.startsWith('http');
    if (!hasLink) {
        
        return '';
    }
    
    // Calcular janela de disponibilidade (agora que sabemos que existe link)
    let isAvailable = false;
    let buttonText = 'Aguardando liberação';
    let buttonClass = 'text-gray-500 bg-gray-100 cursor-not-allowed';
    
    // Verificar se temos data do evento (OBRIGATÓRIO)
    const hasEventDate = order.eventDate && order.eventDate !== '' && order.eventDate !== 'undefined' && order.eventDate !== 'null';
    const scheduleStr = order.schedule || order.hour || '';
    
    
    
    
    // SE NÃO HOUVER DATA DO EVENTO, LINK SEMPRE INDISPONÍVEL
    if (!hasEventDate) {
        
        buttonText = 'Data do evento não disponível';
        buttonClass = 'text-gray-500 bg-gray-100 cursor-not-allowed';
        isAvailable = false;
    } 
    // Se tiver data do evento, calcular disponibilidade
    else {
             
        
        const eventDateTime = new Date(order.eventDate); 
        
        
        if (isNaN(eventDateTime.getTime())) {
            
            buttonText = 'Data/hora do evento inválida';
            buttonClass = 'text-gray-500 bg-gray-100 cursor-not-allowed';
            isAvailable = false;
        } else {          
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');

            const ymd = `${year}-${month}-${day}`;        
            const eventTime = order.eventDate;           
            
            // Disponibilidade: agora <= horário do evento
            if (ymd <= eventTime) {
                isAvailable = true;
                buttonText = 'Entrar no Grupo';
                buttonClass = 'text-green-700 bg-green-100 hover:bg-green-200';
                
            } else {
                // Já expirou - evento passou
                buttonText = 'Link Expirado (Evento já ocorreu)';
                buttonClass = 'text-gray-500 bg-gray-100 cursor-not-allowed';
                isAvailable = false;
                
            }
        }
    }
    
    // Debug final
    
    
    // Retorna o botão (ativo ou desabilitado) apenas se houver link
    return `
        <div class="mt-3 space-y-2">
            ${isAvailable && hasLink ? `
                <a href="${whatsappLink}" target="_blank" rel="noopener" class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md ${buttonClass}">
                    <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488"/>
                    </svg>
                    ${buttonText}
                </a>
            ` : (hasLink ? `
                <span class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md ${buttonClass}">
                    <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.488"/>
                    </svg>
                    ${buttonText}
                </span>
            ` : '')}
        </div>
    `;
}

// Função auxiliar para validar se uma string é uma data válida
function isValidDateString(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return false;
    
    // Tentar diferentes formatos
    const formats = [
        // DD/MM/YYYY
        /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
        // YYYY-MM-DD
        /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
        // DD-MM-YYYY
        /^(\d{1,2})-(\d{1,2})-(\d{4})$/
    ];
    
    for (const format of formats) {
        const match = dateStr.match(format);
        if (match) {
            let day, month, year;
            
            if (format === formats[0]) { // DD/MM/YYYY
                day = parseInt(match[1], 10);
                month = parseInt(match[2], 10) - 1;
                year = parseInt(match[3], 10);
            } else { // YYYY-MM-DD ou DD-MM-YYYY
                day = parseInt(match[3], 10);
                month = parseInt(match[2], 10) - 1;
                year = parseInt(match[1], 10);
            }
            
            // Verificar se é uma data válida
            const date = new Date(year, month, day);
            return date.getDate() === day && 
                   date.getMonth() === month && 
                   date.getFullYear() === year &&
                   !isNaN(date.getTime());
        }
    }
    
    return false;
}
// Get appropriate action button for product
function getProductActionButton(product) {
    const title = (product.title || '').toLowerCase();
    const item = (product.item || '').toLowerCase();
    const cat = (product.productCategory || '').toLowerCase();
    const isPaid = ['paid', 'confirmed', 'approved'].includes(product.status) || product.paidWithTokens === true;

    // Check if it's Sensibilidades
    if (cat === 'sensibilidade' || title.includes('sensibilidades') || title.includes('sensibilidade') || item.includes('sensibilidades') || item.includes('sensibilidade')) {
        if (!isPaid) {
            return `<div class="mt-3"><span class="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded">Aguardando confirmação do pagamento</span></div>`;
        }
        // Tentar obter o link já em memória (pedido, cache de produtos ou scheduleConfig)
        const platform = product.productOptions?.platform || '';
        const brand = product.productOptions?.brand || '';
        const linkKey = platform === 'android' && brand ? brand : platform;
        const cacheEntry = _productLinksCache?.[product.productId] || {};
        const cfgLinks = window.scheduleConfig?.[product.productId]?.downloadLinks || cacheEntry.downloadLinks || {};
        const cfgLink  = window.scheduleConfig?.[product.productId]?.downloadLink  || cacheEntry.downloadLink  || '';
        const directLink = product.downloadLink
            || product.productOptions?.downloadLink
            || cfgLinks[linkKey]
            || cfgLinks[platform]
            || cfgLink
            || '';
        const onclickFn = directLink
            ? `window.open(${JSON.stringify(directLink)},'_blank')`
            : `downloadSensibilidades('${product.id}')`;
        return `
            <div class="mt-3">
                <button onclick="${onclickFn.replace(/"/g,'&quot;')}" class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md text-blue-700 bg-blue-100 hover:bg-blue-200">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.703.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    Download
                </button>
        </div>
        `;
    }
    
    // Check if it's Imagens Aéreas (categoria 'aereas' ou por título)
    const isAereas = (product.productCategory === 'aereas') ||
                     title.includes('imagens') || title.includes('aéreas') ||
                     item.includes('imagens')  || item.includes('aéreas');
    if (isAereas) {
        if (!isPaid) {
            return `<div class="mt-3"><span class="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded">Aguardando confirmação do pagamento</span></div>`;
        }
        return `
            <div class="mt-3">
                <button onclick="openImagesSelect('${product.id}')" class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md text-orange-700 bg-orange-100 hover:bg-orange-200">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/>
                    </svg>
                    Selecionar Mapas
                </button>
            </div>
        `;
    }
    
    // Check if it's Planilhas de Análises
    if (title.includes('planilhas') || title.includes('análises') || item.includes('planilhas') || item.includes('análises')) {
        if (!isPaid) {
            return `<div class="mt-3"><span class="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded">Aguardando confirmação do pagamento</span></div>`;
        }
        return `
            <div class="mt-3">
                <button onclick="downloadPlanilhas('${product.id}')" class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md text-blue-700 bg-blue-100 hover:bg-blue-200">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    Download
                </button>
            </div>
        `;
    }

    // Produto digital genérico (categoria 'digital') com link de download
    const isDigital = cat === 'digital' || cat === 'servico' || cat === 'service';
    if (isDigital && (product.downloadLink || product.productOptions?.downloadLink)) {
        if (!isPaid) {
            return `<div class="mt-3"><span class="text-xs text-yellow-600 bg-yellow-50 px-2 py-1 rounded">Aguardando confirmação do pagamento</span></div>`;
        }
        return `
            <div class="mt-3">
                <button onclick="downloadProdutoDigital('${product.id}')" class="inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md text-green-700 bg-green-100 hover:bg-green-200">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    Download
                </button>
            </div>
        `;
    }
    
    // Check if it's Passe Booyah/Elite
    const _passeProductId = (product.productId || '').toLowerCase();
    if (title.includes('passe') || title.includes('booyah') || title.includes('elite') || item.includes('passe') || item.includes('booyah') || item.includes('elite') || _passeProductId.includes('passe') || _passeProductId.includes('booyah')) {
        const isConfirmed = product.booyahConfirmed || false;
        const statusText = isConfirmed ? 'Enviado' : 'Processando';
        const statusColor = isConfirmed ? 'text-green-700 bg-green-100' : 'text-yellow-700 bg-yellow-100';
        const _confirmedDate = product.booyahConfirmedAt
            ? (product.booyahConfirmedAt.toDate ? product.booyahConfirmedAt.toDate() : new Date(product.booyahConfirmedAt)).toLocaleDateString('pt-BR')
            : 'Data não disponível';
        
        return `
            <div class="mt-3">
                <div class="flex items-center justify-between">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor}">
                        ${statusText}
                    </span>
                    ${isConfirmed ? `
                        <span class="text-xs text-gray-500">
                            Enviado em: ${_confirmedDate}
                        </span>
                    ` : `
                        <span class="text-xs text-gray-500">
                            Aguardando confirmação
                        </span>
                    `}
                </div>
            </div>
        `;
    }
    
    // Camisa física - exibir status de envio (dados já coletados na compra)
    if (title.includes('camisa') || item.includes('camisa')) {
        const shipped = product.shippingStatus === 'shipped' || product.shirtShipped === true;
        const shippedAt = product.shippedAt || product.shirtShippedAt;
        const shipping = product.shipping || {};
        if (shipped) {
            return `
                <div class="mt-3">
                    <div class="flex items-center justify-between">
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium text-green-700 bg-green-100">
                            Enviado
                        </span>
                        <span class="text-xs text-gray-500">${shippedAt ? new Date(shippedAt).toLocaleDateString('pt-BR') : ''}</span>
                    </div>
                    ${shipping?.address ? `<p class="text-xs text-gray-500 mt-1">Para: ${shipping.name || ''} - ${shipping.address || ''}, ${shipping.number || ''} - ${shipping.district || ''} - ${shipping.city || ''}/${shipping.state || ''}</p>` : ''}
                </div>
            `;
        }
        return `
            <div class="mt-3">
                <div class="flex items-center justify-between">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium text-yellow-700 bg-yellow-100">
                        Aguardando envio
                    </span>
                    <span class="text-xs text-gray-500">Admin confirmará o envio</span>
                </div>
                ${shipping?.address 
                    ? `<p class=\"text-xs text-gray-500 mt-1\">Dados recebidos • ${shipping.name || ''} • ${shipping.address || ''}${shipping.shirtName ? ' • Nome na camisa: ' + shipping.shirtName : ''}</p>` 
                    : `<p class=\"text-xs text-gray-500 mt-1\">Dados de entrega serão confirmados pelo admin</p>`}
            </div>
        `;
    }

    return '';
}

// Download function for Planilhas de Análises — via Firestore (sem Netlify)
async function downloadPlanilhas(orderId) {
    try {
        const { doc, getDoc, collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const orderSnap = await getDoc(doc(window.firebaseDb, 'orders', orderId));
        let downloadLink = null;
        let productId = null;
        if (orderSnap.exists()) {
            const od = orderSnap.data();
            downloadLink = od.downloadLink || od.productOptions?.downloadLink || null;
            productId = od.productId || null;
        }
        if (!downloadLink && productId) {
            const prodSnap = await getDoc(doc(window.firebaseDb, 'products', productId));
            if (prodSnap.exists()) {
                downloadLink = prodSnap.data().downloadLink || null;
            }
        }
        if (!downloadLink) {
            const q = query(collection(window.firebaseDb, 'products'), where('category', '==', 'digital'));
            const snaps = await getDocs(q);
            if (!snaps.empty) downloadLink = snaps.docs[0].data().downloadLink || null;
        }
        if (downloadLink) {
            window.open(downloadLink, '_blank');
        } else {
            alert('Link de download não disponível. Entre em contato com o suporte.');
        }
    } catch (e) {
        alert('Erro ao obter link de download. Tente novamente.');
    }
}

// Download function for Sensibilidades — via Firestore (sem Netlify)
async function downloadSensibilidades(orderId) {
    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // 1. Buscar o pedido para obter plataforma/marca e link já salvo
        const orderSnap = await getDoc(doc(window.firebaseDb, 'orders', orderId));
        if (!orderSnap.exists()) {
            alert('Pedido não encontrado. Entre em contato com o suporte.');
            return;
        }
        const od = orderSnap.data();

        // 2. Tentar usar o link armazenado diretamente no pedido (salvo na compra)
        let downloadLink = od.downloadLink || od.productOptions?.downloadLink || null;

        // 3. Se não tiver link no pedido, buscar no produto via plataforma/marca
        if (!downloadLink && od.productId) {
            const prodSnap = await getDoc(doc(window.firebaseDb, 'products', od.productId));
            if (prodSnap.exists()) {
                const prodData = prodSnap.data();
                const platform = od.productOptions?.platform || '';
                const brand = od.productOptions?.brand || '';
                const dlLinks = prodData.downloadLinks || {};
                // Chave: marca (android) ou plataforma (pc/ios)
                const key = platform === 'android' && brand ? brand : platform;
                downloadLink = dlLinks[key] || dlLinks[platform] || prodData.downloadLink || null;
            }
        }

        if (downloadLink && downloadLink.startsWith('http')) {
            window.open(downloadLink, '_blank');
        } else {
            alert('Link de download não disponível. Entre em contato com o suporte.');
        }
    } catch (e) {
        alert('Erro ao obter link de download. Tente novamente.');
    }
}

// Download function for Imagens Aéreas (via proxy; baixa um por vez)
function downloadImagensAereas(orderId) {
    // Buscar lista de arquivos e baixar todos (ou poderia renderizar seleção)
    const listUrl = `/.netlify/functions/download?orderId=${encodeURIComponent(orderId)}&list=1`;
    fetch(listUrl)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(data => {
        const files = Array.isArray(data?.files) ? data.files : [];
        if (files.length === 0) {
          // fallback para primeiro arquivo
          window.location.href = `/.netlify/functions/download?orderId=${encodeURIComponent(orderId)}&i=0`;
          return;
        }
        // Abrir cada arquivo em nova aba (um por mapa comprado)
        files.forEach(f => {
          const url = `/.netlify/functions/download?orderId=${encodeURIComponent(orderId)}&i=${encodeURIComponent(f.index)}`;
          window.open(url, '_blank');
        });
      })
      .catch(() => {
        // fallback
        window.location.href = `/.netlify/functions/download?orderId=${encodeURIComponent(orderId)}&i=0`;
      });
}

// Modal de seleção de mapas — lê mapLinks direto do Firestore (sem Netlify)
const MAP_NAMES_CLIENT = {
    bermuda: 'Bermuda',
    purgatorio: 'Purgatório',
    solara: 'Solara',
    kalahari: 'Kalahari',
    novaTerra: 'Nova Terra'
};

function ensureImagesModal(){
    let modal = document.getElementById('imagesSelectModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'imagesSelectModal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-50 z-50 hidden items-center justify-center p-4';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl max-w-lg w-full p-6">
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-lg font-semibold text-gray-900">Selecionar Mapas</h3>
                <button id="imagesSelectClose" class="text-gray-500 hover:text-black text-xl">✕</button>
            </div>
            <div id="imagesSelectBody" class="space-y-2 max-h-72 overflow-auto"></div>
            <div class="mt-5 flex items-center justify-between">
                <button id="imagesSelectAll" class="px-3 py-2 rounded bg-gray-100 text-gray-700 text-sm">Selecionar todos</button>
                <div class="space-x-2">
                    <button id="imagesSelectCancel" class="px-3 py-2 rounded border text-sm">Cancelar</button>
                    <button id="imagesSelectConfirm" class="px-3 py-2 rounded bg-blue-600 text-white text-sm font-semibold">Baixar selecionados</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(modal);
    return modal;
}

async function openImagesSelect(orderId) {
    const modal = ensureImagesModal();
    const body = modal.querySelector('#imagesSelectBody');
    const close = () => { modal.classList.add('hidden'); modal.classList.remove('flex'); };

    body.innerHTML = '<p class="text-sm text-gray-500 text-center py-4"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando mapas...</p>';
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    try {
        // Buscar o pedido no Firestore para pegar o productId
        const { doc, getDoc, collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        let productId = null;
        let mapLinks = null;

        // Tentar pegar direto pela ordem
        const orderSnap = await getDoc(doc(window.firebaseDb, 'orders', orderId));
        if (orderSnap.exists()) {
            const od = orderSnap.data();
            productId = od.productId || od.itemId || null;
            // Se o próprio pedido já tem mapLinks (legado), usar
            if (od.mapLinks && typeof od.mapLinks === 'object') {
                mapLinks = od.mapLinks;
            }
        }

        // Se não tem mapLinks ainda, buscar do produto
        if (!mapLinks && productId) {
            const prodSnap = await getDoc(doc(window.firebaseDb, 'products', productId));
            if (prodSnap.exists()) {
                mapLinks = prodSnap.data().mapLinks || null;
            }
        }

        // Fallback: buscar o produto por nome (Imagens Aéreas) na coleção
        if (!mapLinks) {
            const prodQuery = query(collection(window.firebaseDb, 'products'),
                where('category', '==', 'aereas'));
            const prodSnap = await getDocs(prodQuery);
            if (!prodSnap.empty) {
                mapLinks = prodSnap.docs[0].data().mapLinks || null;
            }
        }

        // Normaliza chaves de mapa (compatibilidade legado: novaterra→novaTerra, alpina→solara)
        const _normalizeMapKey = k => {
            const m = { novaterra: 'novaTerra', alpina: 'solara' };
            return m[k] || k;
        };

        // Mapas que o cliente comprou (ordem.productOptions.maps)
        let purchasedKeys = null;
        if (orderSnap.exists()) {
            const opts = orderSnap.data().productOptions;
            if (Array.isArray(opts?.maps) && opts.maps.length > 0) {
                purchasedKeys = new Set(opts.maps.map(_normalizeMapKey));
            }
        }

        // Monta lista: deve ter link no produto E ter sido comprado (se tiver lista de compra)
        const availableMaps = Object.entries(MAP_NAMES_CLIENT)
            .filter(([key]) => {
                const hasLink = mapLinks && mapLinks[key] && mapLinks[key].trim() !== '';
                const wasPurchased = !purchasedKeys || purchasedKeys.has(key);
                return hasLink && wasPurchased;
            })
            .map(([key, name]) => ({ key, name, url: mapLinks[key] }));

        if (availableMaps.length === 0) {
            const reason = purchasedKeys
                ? 'Os mapas comprados ainda não tiveram os links configurados. Contate o suporte.'
                : 'Nenhum mapa disponível no momento. Contate o suporte.';
            body.innerHTML = `<p class="text-sm text-red-600 text-center py-4"><i class="fas fa-exclamation-triangle mr-2"></i>${reason}</p>`;
            return;
        }

        body.innerHTML = availableMaps.map(m => `
            <label class="flex items-center gap-3 p-3 border rounded-xl hover:bg-orange-50 cursor-pointer">
                <input type="checkbox" data-url="${m.url.replace(/"/g,'&quot;')}" data-name="${m.name}" class="w-4 h-4 accent-orange-500">
                <i class="fas fa-map-marker-alt text-orange-400"></i>
                <span class="text-sm font-medium text-gray-800">${m.name}</span>
            </label>`).join('');

        const btnAll    = modal.querySelector('#imagesSelectAll');
        const btnCancel = modal.querySelector('#imagesSelectCancel');
        const btnClose  = modal.querySelector('#imagesSelectClose');
        const btnConfirm = modal.querySelector('#imagesSelectConfirm');

        btnAll.onclick = () => body.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = true);
        btnCancel.onclick = close;
        btnClose.onclick  = close;

        btnConfirm.onclick = () => {
            const selected = Array.from(body.querySelectorAll('input[type="checkbox"]:checked'));
            if (selected.length === 0) { alert('Selecione pelo menos um mapa.'); return; }

            // Abrir primeiro imediatamente; restantes via fila
            const links = selected.map(cb => ({ url: cb.getAttribute('data-url'), name: cb.getAttribute('data-name') }));
            const first = links[0];
            const a = document.createElement('a');
            a.href = first.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.display = 'none';
            document.body.appendChild(a); a.click(); a.remove();

            if (links.length > 1) {
                window._mapLinksQueue = links.slice(1);
                _showMapQueueModal();
            }
            close();
        };

    } catch (err) {
        console.error('openImagesSelect erro:', err);
        body.innerHTML = `<p class="text-sm text-red-600 text-center py-4"><i class="fas fa-exclamation-triangle mr-2"></i>Falha ao carregar mapas.<br><span class="text-xs text-gray-400">${err.message || ''}</span></p>`;
    }
}

// Fila de mapas restantes
function _showMapQueueModal() {
    let modal = document.getElementById('_mapQueueModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = '_mapQueueModal';
        modal.className = 'fixed inset-0 bg-black bg-opacity-50 z-50 hidden items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-white rounded-2xl max-w-sm w-full p-6 text-center">
                <div class="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-3">
                    <i class="fas fa-map text-orange-500 text-lg"></i>
                </div>
                <h3 class="text-base font-semibold text-gray-900 mb-1">Baixar próximo mapa</h3>
                <p id="_mqInfo" class="text-sm text-gray-500 mb-4"></p>
                <div class="flex gap-2 justify-center">
                    <button id="_mqNext" class="px-4 py-2 bg-orange-500 text-white rounded-lg text-sm font-semibold hover:bg-orange-600">Abrir próximo</button>
                    <button id="_mqClose" class="px-4 py-2 border rounded-lg text-sm text-gray-600">Fechar</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
    }
    const info  = modal.querySelector('#_mqInfo');
    const btnNext  = modal.querySelector('#_mqNext');
    const btnClose = modal.querySelector('#_mqClose');
    const update = () => {
        const rem = Array.isArray(window._mapLinksQueue) ? window._mapLinksQueue.length : 0;
        info.textContent = rem > 0 ? `Restam ${rem} mapa(s). Clique para abrir o próximo.` : 'Todos os mapas foram abertos!';
        btnNext.disabled = rem === 0;
        btnNext.classList.toggle('opacity-40', rem === 0);
    };
    btnNext.onclick = () => {
        if (!window._mapLinksQueue || window._mapLinksQueue.length === 0) return;
        const item = window._mapLinksQueue.shift();
        const a = document.createElement('a');
        a.href = item.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.display = 'none';
        document.body.appendChild(a); a.click(); a.remove();
        update();
    };
    btnClose.onclick = () => { modal.classList.add('hidden'); modal.classList.remove('flex'); };
    update();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

// Mantidas por compatibilidade com código existente
function ensureImagesQueueModal() { return document.getElementById('_mapQueueModal') || { querySelector: () => null }; }
function showImagesQueueModal()   { _showMapQueueModal(); }

// Download function for produtos digitais genéricos — via Firestore
async function downloadProdutoDigital(orderId) {
    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const orderSnap = await getDoc(doc(window.firebaseDb, 'orders', orderId));
        let downloadLink = null;
        let productId = null;
        if (orderSnap.exists()) {
            const od = orderSnap.data();
            downloadLink = od.downloadLink || od.productOptions?.downloadLink || null;
            productId = od.productId || null;
        }
        if (!downloadLink && productId) {
            const prodSnap = await getDoc(doc(window.firebaseDb, 'products', productId));
            if (prodSnap.exists()) {
                downloadLink = prodSnap.data().downloadLink || null;
            }
        }
        if (downloadLink && downloadLink.startsWith('http')) {
            window.open(downloadLink, '_blank');
        } else {
            alert('Link de download não disponível. Entre em contato com o suporte.');
        }
    } catch (e) {
        alert('Erro ao obter link de download. Tente novamente.');
    }
}

// Expor funções de download no escopo global (para onclick do HTML)
try {
    window.downloadSensibilidades = downloadSensibilidades;
    window.downloadImagensAereas = downloadImagensAereas;
    window.downloadPlanilhas = downloadPlanilhas;
    window.downloadProdutoDigital = downloadProdutoDigital;
    window.openImagesSelect = openImagesSelect;
    window.showImagesQueueModal = showImagesQueueModal;
    window.openShippingModal = function(orderId){
        const modal = document.getElementById('shippingModal');
        if (!modal) return;
        document.getElementById('shippingOrderId').value = orderId || '';
        // Máscaras nos campos
        const cpfEl = document.getElementById('shipCpf');
        const cepEl = document.getElementById('shipCep');
        if (cpfEl) {
            cpfEl.removeEventListener('input', maskCPFHandler);
            cpfEl.addEventListener('input', maskCPFHandler);
        }
        if (cepEl) {
            cepEl.removeEventListener('input', maskCEPHandler);
            cepEl.addEventListener('input', maskCEPHandler);
        }
        // limpar mensagens
        const msg = document.getElementById('shippingMsg'); if (msg) { msg.textContent=''; msg.className='text-sm'; }
        // limpar campos
        ['shipName','shipCpf','shipCep','shipAddress','shipNumber','shipComplement','shipDistrict','shipCity','shipState'].forEach(id=>{
            const el = document.getElementById(id); if (el) el.value = '';
        });
        modal.classList.remove('hidden'); modal.classList.add('flex');
    };
    window.closeShippingModal = function(){
        const modal = document.getElementById('shippingModal');
        if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    };
    window.saveShippingDetails = async function(){
        try{
            // Validações
            const cpfRaw = document.getElementById('shipCpf').value.replace(/\D/g,'');
            if (cpfRaw.length !== 11 || !isValidCPF(cpfRaw)){
                const msg = document.getElementById('shippingMsg');
                if (msg){ msg.textContent='CPF inválido'; msg.className='text-sm text-red-600'; }
                return;
            }
            const cepRaw = document.getElementById('shipCep').value.replace(/\D/g,'');
            if (cepRaw.length !== 8){
                const msg = document.getElementById('shippingMsg');
                if (msg){ msg.textContent='CEP inválido (deve ter 8 dígitos)'; msg.className='text-sm text-red-600'; }
                return;
            }
            const address = document.getElementById('shipAddress').value.trim();
            const city = document.getElementById('shipCity').value.trim();
            const state = document.getElementById('shipState').value.trim();
            if (!address || !city || !state){
                const msg = document.getElementById('shippingMsg');
                if (msg){ msg.textContent='Preencha todos os campos obrigatórios (Endereço, Cidade, Estado)'; msg.className='text-sm text-red-600'; }
                return;
            }
            const orderId = document.getElementById('shippingOrderId').value;
            const shipping = {
                name: document.getElementById('shipName').value.trim(),
                shirtName: document.getElementById('shipShirtName')?.value?.trim() || '',
                cpf: cpfRaw,
                cep: cepRaw,
                address: address,
                number: document.getElementById('shipNumber').value.trim(),
                complement: document.getElementById('shipComplement').value.trim(),
                district: document.getElementById('shipDistrict').value.trim(),
                city: city,
                state: state,
            };
            const { doc, updateDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            await updateDoc(doc(collection(window.firebaseDb,'orders'), orderId), {
                shipping,
                shippingStatus: 'pending',
                shippingUpdatedAt: new Date()
            });
            const msg = document.getElementById('shippingMsg'); if (msg){ msg.textContent='Dados salvos!'; msg.className='text-sm text-green-600'; }
            setTimeout(()=>{ closeShippingModal(); }, 900);
            // recarregar produtos na aba
            loadProducts();
        }catch(e){
            const msg = document.getElementById('shippingMsg'); if (msg){ msg.textContent='Erro ao salvar.'; msg.className='text-sm text-red-600'; }
        }
    };
} catch (_) {}

// Funções de máscara e validação para envio de camisa
function maskCPF(v){
    v = v.replace(/\D/g,'');
    if (v.length <= 3) return v;
    if (v.length <= 6) return v.replace(/(\d{3})(\d)/,'$1.$2');
    if (v.length <= 9) return v.replace(/(\d{3})(\d{3})(\d)/,'$1.$2.$3');
    return v.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/,'$1.$2.$3-$4');
}
function maskCEP(v){
    v = v.replace(/\D/g,'');
    if (v.length > 5) v = v.replace(/(\d{5})(\d)/,'$1-$2');
    return v;
}
function isValidCPF(cpf){
    cpf = String(cpf).replace(/\D/g,'');
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i)) * (10 - i);
    let digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    if (parseInt(cpf.charAt(9)) !== digit) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i)) * (11 - i);
    digit = 11 - (sum % 11);
    if (digit >= 10) digit = 0;
    return parseInt(cpf.charAt(10)) === digit;
}
async function fetchAddressFromCEP(cep){
    try{
        const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
        const data = await res.json();
        if (data.erro) return;
        const addr = document.getElementById('shipAddress'); if (addr) addr.value = data.logradouro || '';
        const dist = document.getElementById('shipDistrict'); if (dist) dist.value = data.bairro || '';
        const city = document.getElementById('shipCity'); if (city) city.value = data.localidade || '';
        const state = document.getElementById('shipState'); if (state) state.value = data.uf || '';
    }catch(_){}
}
// Handlers para os eventos de máscara
const maskCPFHandler = (e) => { e.target.value = maskCPF(e.target.value); };
const maskCEPHandler = async (e) => {
    e.target.value = maskCEP(e.target.value);
    const cep = e.target.value.replace(/\D/g,'');
    if (cep.length === 8) await fetchAddressFromCEP(cep);
};

// Function to get product information from Firestore
async function getProductInfo(productId) {
    try {
        const { collection, doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const productDoc = await getDoc(doc(window.firebaseDb, 'products', productId));
        
        if (productDoc.exists()) {
            return productDoc.data();
        } else {
            
            return null;
        }
    } catch (error) {
        
        return null;
    }
}

// Load stats
async function loadStats() {
    try {
        // Verificar se o usuário está autenticado
        if (!currentUser || !currentUser.uid) {
            
            // Mostrar stats padrão se não autenticado
            const totalOrdersElement = document.getElementById('totalOrders');
            const totalSpentElement = document.getElementById('totalSpent');
            const availableTokensElement = document.getElementById('availableTokens');
            const myTokenBalanceElement = document.getElementById('myTokenBalance');
            
            if (totalOrdersElement) totalOrdersElement.textContent = '0';
            if (totalSpentElement) totalSpentElement.textContent = 'R$ 0,00';
            if (availableTokensElement) availableTokensElement.textContent = '0';
            if (myTokenBalanceElement) myTokenBalanceElement.textContent = '0';
            return;
        }
        
        const orders = await fetchUserDocs('orders', 200, false);
        const regs = await fetchUserDocs('registrations', 200, false);
        const regsPaidWithTokens = regs.filter(r => r.data.paidWithTokens === true);
        
        // Filtrar apenas pedidos pagos para o cálculo
        const paidOrders = orders.filter(o => {
            const status = (o.data.status || '').toLowerCase();
            return status === 'paid' || status === 'approved' || status === 'confirmed';
        });
        
        // Filtrar apenas registrations pagos (não pagos com tokens)
        const paidRegs = regs.filter(r => {
            const status = (r.data.status || '').toLowerCase();
            return (status === 'paid' || status === 'approved' || status === 'confirmed') && !r.data.paidWithTokens;
        });
        
        let totalOrders = paidOrders.length + regsPaidWithTokens.length;
        
        // Calcular valor gasto: orders pagos + registrations pagos (não com tokens)
        let totalSpent = paidOrders.reduce((sum, r) => sum + (r.data.total || r.data.amount || 0), 0);
        totalSpent += paidRegs.reduce((sum, r) => sum + (r.data.price || r.data.amount || r.data.total || 0), 0);

        

        const totalOrdersElement = document.getElementById('totalOrders');
        const totalSpentElement = document.getElementById('totalSpent');
        const availableTokensElement = document.getElementById('availableTokens');
        const myTokenBalanceElement = document.getElementById('myTokenBalance');
        
        if (totalOrdersElement) totalOrdersElement.textContent = totalOrders;
        if (totalSpentElement) totalSpentElement.textContent = `R$ ${totalSpent.toFixed(2)}`;
        if (availableTokensElement) availableTokensElement.textContent = userProfile?.tokens || 0;
        if (myTokenBalanceElement) myTokenBalanceElement.textContent = userProfile?.tokens || 0;
    } catch (error) {
        
    }
}

// Helper to fetch user docs handling different owner field names and rule variations
async function fetchUserDocs(colName, max = 50, sortDesc = false){
    if (userDocsStore.setUser(currentUser)) userDocsAdapter.reset();
    return userDocsStore.fetch(colName, max, sortDesc);
}

// Load profile
async function loadProfile() {
    // Garantir que o userProfile seja carregado primeiro
    if (!userProfile && currentUser) {
        await loadUserProfile();
    }
    
    if (userProfile) {
        // Preencher campos do formulário
        document.getElementById('profileName').value = userProfile.name || '';
        document.getElementById('profileEmail').value = userProfile.email || '';
        document.getElementById('profilePhone').value = userProfile.phone || '';
        document.getElementById('profileNickname').value = userProfile.nickname || '';
        document.getElementById('profileTeam').value = userProfile.team || '';
        document.getElementById('profileAge').value = userProfile.age || '';
        
        // Atualizar header do perfil
        const name = userProfile.name || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Usuário';
        document.getElementById('profileHeaderName').textContent = name;
        document.getElementById('profileHeaderEmail').textContent = userProfile.email || currentUser?.email || '-';
        
        // Foto de perfil ou iniciais
        const photoURL = userProfile.photoURL || userProfile.photoUrl || '';
        const avatarContainer = document.getElementById('profileAvatarContainer');
        const avatarImage = document.getElementById('profileAvatarImage');
        const initialsElement = document.getElementById('profileInitials');
        
        if (photoURL) {
            avatarImage.src = photoURL;
            avatarImage.classList.remove('hidden');
            initialsElement.classList.add('hidden');
        } else {
            const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'U';
            initialsElement.textContent = initials;
            avatarImage.classList.add('hidden');
            initialsElement.classList.remove('hidden');
        }
        
        // Tokens badge
        const tokens = userProfile.tokens || 0;
        document.getElementById('profileTokensBadge').textContent = `${tokens} Token${tokens !== 1 ? 's' : ''}`;
        
        // Role badge
        const role = userProfile.role || 'user';
        const roleNames = {
            'admin': 'Administrador',
            'gerente': 'Gerente',
            'vendedor': 'Vendedor',
            'socio': 'Sócio',
            'design': 'Designer',
            'user': 'Usuário'
        };
        const roleElement = document.getElementById('profileRoleBadge');
        if (roleElement) {
            roleElement.querySelector('span').textContent = roleNames[role.toLowerCase()] || 'Usuário';
        }
        
        // Carregar estatísticas
        await loadProfileStats();
    }
}

// Load profile statistics
async function loadProfileStats() {
    try {
        if (!currentUser || !currentUser.uid) return;
        
        // Buscar orders e registrations
        const orders = await fetchUserDocs('orders', 200, true);
        const registrations = await fetchUserDocs('registrations', 200, true);
        
        // Filtrar apenas pedidos pagos para o cálculo
        const paidOrders = orders.filter(o => {
            const status = (o.data.status || '').toLowerCase();
            return status === 'paid' || status === 'approved' || status === 'confirmed';
        });
        
        // Filtrar apenas registrations pagos (não pagos com tokens)
        const paidRegs = registrations.filter(r => {
            const status = (r.data.status || '').toLowerCase();
            return (status === 'paid' || status === 'approved' || status === 'confirmed') && !r.data.paidWithTokens;
        });
        
        // Calcular valor gasto: orders pagos + registrations pagos (não com tokens)
        let totalSpent = paidOrders.reduce((sum, o) => sum + (Number(o.data.total || o.data.amount || 0)), 0);
        totalSpent += paidRegs.reduce((sum, r) => sum + (Number(r.data.price || r.data.amount || r.data.total || 0)), 0);
        
        document.getElementById('profileTotalSpent').textContent = 
            totalSpent.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        
        // Eventos participados
        const eventsCount = registrations.filter(r => 
            r.data.status === 'paid' || r.data.status === 'confirmed' || r.data.paidWithTokens === true
        ).length;
        
        document.getElementById('profileEventsCount').textContent = eventsCount;
        
        // Membro desde
        const createdAt = userProfile.createdAt?.toDate?.() || 
                         userProfile.createdAt || 
                         currentUser.metadata?.creationTime;
        
        if (createdAt) {
            const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
            const formatted = date.toLocaleDateString('pt-BR', { 
                month: 'long', 
                year: 'numeric' 
            });
            document.getElementById('profileMemberSince').textContent = 
                formatted.charAt(0).toUpperCase() + formatted.slice(1);
        } else {
            document.getElementById('profileMemberSince').textContent = '-';
        }
    } catch (error) {
        
    }
}

// Reset profile form
function resetProfileForm() {
    if (userProfile) {
        document.getElementById('profileName').value = userProfile.name || '';
        document.getElementById('profilePhone').value = userProfile.phone || '';
        document.getElementById('profileNickname').value = userProfile.nickname || '';
        document.getElementById('profileTeam').value = userProfile.team || '';
        document.getElementById('profileAge').value = userProfile.age || '';
        document.getElementById('profilePhotoInputForm').value = '';
    }
}

// Handle photo upload
async function handlePhotoUpload(event) {
    // Verificar se storage está inicializado
    if (!storage) {
        
        alert('Erro: Storage não inicializado. Recarregue a página.');
        return;
    }
    const file = event.target.files[0];
    if (!file) return;
    
    // Validar tipo
    if (!file.type.startsWith('image/')) {
        alert('Por favor, selecione uma imagem válida');
        event.target.value = '';
        return;
    }
    
    if (!currentUser || !currentUser.uid) {
        alert('Você precisa estar logado para fazer upload de foto');
        return;
    }
    
    try {
        // Mostrar progresso
        const progressDiv = document.getElementById('photoUploadProgress');
        if (progressDiv) {
            progressDiv.classList.remove('hidden');
        }
        
        // Criar referência no Storage
        const storageRef = ref(storage, `profile-photos/${currentUser.uid}/${Date.now()}_${file.name}`);
        
        // Fazer upload
        const snapshot = await uploadBytes(storageRef, file);
        
        // Obter URL de download
        const downloadURL = await getDownloadURL(snapshot.ref);
        
        // Deletar foto antiga se existir (usar apenas o path, não a URL completa)
        if (userProfile.photoURL || userProfile.photoUrl) {
            try {
                const oldPhotoURL = userProfile.photoURL || userProfile.photoUrl;
                // Extrair o path do Storage da URL completa
                // Exemplo: https://firebasestorage.googleapis.com/v0/b/.../profile-photos/uid/file.jpg
                // Precisamos apenas: profile-photos/uid/file.jpg
                const urlParts = oldPhotoURL.split('/profile-photos/');
                if (urlParts.length > 1) {
                    const path = `profile-photos/${urlParts[1].split('?')[0]}`;
                    const oldPhotoRef = ref(storage, path);
                    await deleteObject(oldPhotoRef);
                }
            } catch (error) {
                // Ignorar erro se a foto antiga não existir
                
            }
        }
        
        // Atualizar perfil no Firestore
        await setDoc(doc(db, 'users', currentUser.uid), {
            photoURL: downloadURL,
            updatedAt: new Date()
        }, { merge: true });
        
        // Atualizar userProfile local
        userProfile.photoURL = downloadURL;
        
        // Atualizar avatar na tela
        const avatarImage = document.getElementById('profileAvatarImage');
        const initialsElement = document.getElementById('profileInitials');
        if (avatarImage && initialsElement) {
            avatarImage.src = downloadURL;
            avatarImage.classList.remove('hidden');
            initialsElement.classList.add('hidden');
        }
        
        // Esconder progresso
        if (progressDiv) {
            progressDiv.classList.add('hidden');
        }
        
        // Mostrar notificação de sucesso
        const notification = document.createElement('div');
        notification.className = 'fixed top-4 right-4 bg-green-500 text-white px-6 py-3 rounded-lg shadow-lg z-50 flex items-center space-x-2';
        notification.innerHTML = `
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
            </svg>
            <span>Foto de perfil atualizada com sucesso!</span>
        `;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.opacity = '0';
            notification.style.transition = 'opacity 0.3s';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
        
    } catch (error) {
        
        alert('Erro ao fazer upload da foto. Tente novamente.');
        
        // Esconder progresso
        const progressDiv = document.getElementById('photoUploadProgress');
        if (progressDiv) {
            progressDiv.classList.add('hidden');
        }
    }
    
    // Limpar input
    event.target.value = '';
}

// Tornar função acessível globalmente
window.handlePhotoUpload = handlePhotoUpload;

// Save profile
async function saveProfile(e) {
    e.preventDefault();
    
    try {
        // Verificar se o usuário está autenticado
        if (!currentUser || !currentUser.uid) {
            alert('Você precisa estar logado para atualizar o perfil');
            return;
        }
        
        const profileData = {
            name: document.getElementById('profileName').value,
            phone: document.getElementById('profilePhone').value,
            nickname: document.getElementById('profileNickname').value,
            team: document.getElementById('profileTeam').value,
            age: document.getElementById('profileAge').value,
            updatedAt: new Date()
        };

        await setDoc(doc(db, 'users', currentUser.uid), profileData, { merge: true });
        
        // Update userProfile
        userProfile = { ...userProfile, ...profileData };
        
        // Atualizar mensagem de boas-vindas após atualizar perfil
        const welcomeMessageElement = document.getElementById('welcomeMessage');
        if (welcomeMessageElement) {
            const fullName = profileData.name || currentUser.email;
            const firstName = fullName.split(' ')[0]; // Pega apenas o primeiro nome
            welcomeMessageElement.textContent = `Bem-vindo à sua conta, ${firstName}!`;
        }
        
        // Atualizar header do perfil
        const name = profileData.name || currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Usuário';
        document.getElementById('profileHeaderName').textContent = name;
        
        // Atualizar iniciais
        const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'U';
        document.getElementById('profileInitials').textContent = initials;
        
        // Mostrar feedback visual
        const submitBtn = e.target.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<svg class="w-5 h-5 mr-2 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg> Salvando...';
        submitBtn.disabled = true;
        
        setTimeout(() => {
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
            
            // Mostrar notificação de sucesso
            const notification = document.createElement('div');
            notification.className = 'fixed top-4 right-4 bg-green-500 text-white px-6 py-3 rounded-lg shadow-lg z-50 flex items-center space-x-2';
            notification.innerHTML = `
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
                </svg>
                <span>Perfil atualizado com sucesso!</span>
            `;
            document.body.appendChild(notification);
            
            setTimeout(() => {
                notification.style.opacity = '0';
                notification.style.transition = 'opacity 0.3s';
                setTimeout(() => notification.remove(), 300);
            }, 3000);
        }, 500);
    } catch (error) {
        
        alert('Erro ao salvar perfil. Tente novamente.');
    }
}

// Load tokens history (purchases)
async function loadTokensHistory() {
    try {
        const container = document.getElementById('tokensHistory');
        if (!container) return;
        
        // Buscar compras de tokens (orders com tipo 'tokens' ou descrição contendo 'token')
        const orders = await fetchUserDocs('orders', 50, true);
        const tokenOrders = orders.filter(o => 
            o.data.itemName?.toLowerCase().includes('token') || 
            o.data.type === 'tokens' ||
            o.data.description?.toLowerCase().includes('token') ||
            o.data.item?.toLowerCase().includes('token')
        );
        
        if (tokenOrders.length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center">Nenhuma compra de tokens encontrada</p>';
            return;
        }
        
        const historyHTML = tokenOrders.map(order => `
            <div class="flex items-center justify-between py-3 border-b border-gray-200 last:border-b-0">
                <div>
                    <p class="font-medium text-gray-900">${order.data.itemName || 'Compra de Tokens'}</p>
                    <p class="text-sm text-gray-500">${formatDate(order.data.createdAt?.toDate?.() || new Date())}</p>
                </div>
                <div class="text-right">
                    <p class="font-medium text-gray-900">R$ ${order.data.amount?.toFixed(2) || '0,00'}</p>
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(order.data.status, order.data)}">
                        ${getStatusText(order.data.status, order.data)}
                    </span>
                </div>
            </div>
        `).join('');
        
        container.innerHTML = historyHTML;
    } catch (error) {
        
        document.getElementById('tokensHistory').innerHTML = '<p class="text-gray-500 text-center">Erro ao carregar histórico</p>';
    }
}

// Load my tokens (balance)
async function loadMyTokens() {
    // Verificar se o usuário está autenticado
    if (!currentUser || !currentUser.uid) {
        
        // Mostrar 0 tokens se não autenticado
        const balanceElement = document.getElementById('myTokenBalance');
        if (balanceElement) {
            balanceElement.textContent = '0 Tokens';
        }
        return;
    }
    
    // Garantir que o userProfile seja carregado
    if (!userProfile) {
        
        await loadUserProfile();
    }
    
    // Verificar se há tokens não sincronizados
    // checkAndSyncTokens() removido para evitar reset do saldo
    
    if (userProfile) {
        const balanceElement = document.getElementById('myTokenBalance');
        if (balanceElement) {
            balanceElement.textContent = `${userProfile.tokens || 0} Tokens`;
        }
        
    } else {
        
    }
    
    // Carregar histórico de uso dos tokens
    loadTokenUsageHistory();
}

async function loadAssociationCredits() {
    const freitasBalance = document.getElementById('associationFreitasBalance');
    const ligaBalance = document.getElementById('associationLigaBalance');
    const historyContainer = document.getElementById('associationPurchaseHistory');
    if (!currentUser?.uid) {
        if (freitasBalance) freitasBalance.textContent = '0';
        if (ligaBalance) ligaBalance.textContent = '0';
        if (historyContainer) historyContainer.innerHTML = '<p class="text-sm text-gray-500">Entre na sua conta para ver suas vagas.</p>';
        return;
    }
    if (freitasBalance) freitasBalance.textContent = '…';
    if (ligaBalance) ligaBalance.textContent = '…';
    if (historyContainer) historyContainer.innerHTML = '<p class="text-sm text-gray-500">Carregando seu histórico…</p>';
    try {
        const idToken = await currentUser.getIdToken();
        const response = await fetch('/.netlify/functions/get-association-account', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ includeOrders: true }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Não foi possível carregar suas vagas agora.');
        const wallet = result.wallet || {};
        const balances = wallet.balances || {};
        if (freitasBalance) freitasBalance.textContent = String(Math.max(0, Number(balances['treino-freitas'] || 0)));
        if (ligaBalance) ligaBalance.textContent = String(Math.max(0, Number(balances['modo-liga'] || 0)));

        const sortedOrders = (Array.isArray(result.orders) ? result.orders : [])
            .slice()
            .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
        if (!historyContainer) return;
        if (!sortedOrders.length) {
            historyContainer.innerHTML = '<p class="text-sm text-gray-500">Nenhuma compra de plano registrada.</p>';
            return;
        }
        historyContainer.innerHTML = sortedOrders.slice(0, 20).map(order => {
            const data = order || {};
            const program = data.program === 'modo-liga' ? 'Modo Liga' : 'Treino Freitas';
            const date = data.createdAtMs ? new Date(data.createdAtMs) : null;
            const dateLabel = date && !Number.isNaN(date.getTime())
                ? date.toLocaleDateString('pt-BR')
                : 'Data não disponível';
            const amount = (Number(data.amountCents || 0) / 100).toLocaleString('pt-BR', {
                style: 'currency', currency: 'BRL',
            });
            return `<article class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4">
                <div><p class="font-bold text-gray-900">${escapeHtml(data.planName || 'Plano de associado')} · ${program}</p>
                    <p class="text-xs text-gray-500">${dateLabel} · ${Number(data.credits || 0)} vagas adicionadas</p></div>
                <p class="font-bold text-teal-700">${amount}</p>
            </article>`;
        }).join('');
    } catch (error) {
        console.error('[Associação] Falha ao carregar saldo:', error?.code || error?.name || 'unknown');
        if (freitasBalance) freitasBalance.textContent = '—';
        if (ligaBalance) ligaBalance.textContent = '—';
        if (historyContainer) historyContainer.innerHTML = '<p class="text-sm text-red-600">Não foi possível carregar suas vagas agora. Tente novamente.</p>';
    }
}

// Função checkAndSyncTokens removida para evitar reset do saldo de tokens
// Esta função estava causando o reset do saldo para o total de tokens comprados

// Load token usage history (eventos com tokens + compras na loja pagas com tokens)
async function loadTokenUsageHistory() {
    try {
        // Verificar se o usuário está autenticado
        if (!currentUser || !currentUser.uid) {
            
            return;
        }
        
        const container = document.getElementById('tokenUsageHistory');
        if (!container) return;
        
        // Buscar registros de uso em eventos (registrations)
        const registrations = await fetchUserDocs('registrations', 200, true);
        const tokenRegs = registrations
          .filter(r => r.data.paidWithTokens === true)
          .map(r => ({
            kind: 'evento',
            title: r.data.title || r.data.eventType || 'Evento',
            date: r.data.createdAt?.toDate?.() || new Date(),
            eventDate: r.data.date || '',
            schedule: r.data.schedule || r.data.hour || r.data.time || '',
            tokensUsed: r.data.tokensUsed || r.data.tokenCost || 1,
            status: r.data.status || 'confirmed'
          }));

        // Buscar compras na loja pagas com tokens (orders)
        const orders = await fetchUserDocs('orders', 200, true);
        const tokenOrders = orders
          .filter(o => o.data.paidWithTokens === true)
          .map(o => ({
            kind: 'produto',
            title: o.data.title || o.data.item || 'Produto',
            date: o.data.createdAt?.toDate?.() || new Date(),
            eventDate: '',
            schedule: '',
            tokensUsed: o.data.tokensUsed || 1,
            status: o.data.status || 'paid'
          }));

        const all = [...tokenRegs, ...tokenOrders]
          .sort((a,b)=> (b.date?.getTime?.()||0) - (a.date?.getTime?.()||0));

        if (all.length === 0) {
            container.innerHTML = `
                <div class="text-center py-8 text-gray-500">
                    <svg class="w-12 h-12 mx-auto mb-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path>
                    </svg>
                    <p>Nenhum uso de tokens encontrado</p>
                    <p class="text-sm mt-1">Seus usos de tokens aparecerão aqui</p>
                </div>
            `;
            return;
        }

        const historyHTML = all.map(usage => {
            const when = usage.date || new Date();
            const label = usage.kind === 'produto' ? 'Produto (loja)' : 'Evento';
            const statusColor = getStatusColor(usage.status, usage.kind==='evento' ? { eventType: 'xtreino-tokens' } : null);
            const statusText = getStatusText(usage.status, usage.kind==='evento' ? { eventType: 'xtreino-tokens' } : null);
            return `
                <div class="bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                    <div class="flex items-center justify-between">
                        <div class="flex items-center space-x-3">
                            <div class="w-10 h-10 bg-yellow-100 rounded-full flex items-center justify-center">
                                <svg class="w-5 h-5 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"></path>
                                </svg>
                            </div>
                            <div>
                                <h6 class="font-medium text-gray-900">${usage.title} • ${label}</h6>
                                <p class="text-sm text-gray-500">${formatDate(when)}</p>
                                ${usage.eventDate && usage.schedule ? `<p class="text-xs text-gray-400">${usage.eventDate} às ${usage.schedule}</p>` : ''}
                            </div>
                        </div>
                        <div class="text-right">
                            <div class="flex items-center space-x-2">
                                <span class="text-sm font-medium text-yellow-600">-${usage.tokensUsed} token${usage.tokensUsed > 1 ? 's' : ''}</span>
                                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor}">${statusText}</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
        
        container.innerHTML = historyHTML;
    } catch (error) {
        
        document.getElementById('tokenUsageHistory').innerHTML = `
            <div class="text-center py-8 text-gray-500">
                <p>Erro ao carregar histórico</p>
            </div>
        `;
    }
}

// Logout
async function logout() {
    try {
        await signOut(auth);
        // Show login prompt instead of redirecting
        showLoginPrompt();
    } catch (error) {
        
    }
}

// Show login prompt
function showLoginPrompt() {
    const mainContent = document.querySelector('.max-w-7xl');
    if (mainContent) {
        mainContent.innerHTML = `
            <div class="min-h-screen flex items-center justify-center">
                <div class="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
                    <div class="mb-6">
                        <svg class="w-16 h-16 mx-auto text-blue-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path>
                        </svg>
                        <h2 class="text-2xl font-bold text-gray-900 mb-2">Acesso Restrito</h2>
                        <p class="text-gray-600">Você precisa fazer login para acessar sua área de cliente.</p>
                    </div>
                    <div class="space-y-4">
                        <button onclick="window.location.href='index.html'" class="w-full bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors">
                            Ir para Login
                        </button>
                        <button onclick="window.location.href='index.html'" class="w-full border border-gray-300 text-gray-700 px-6 py-3 rounded-lg hover:bg-gray-50 transition-colors">
                            Voltar ao Site
                        </button>
                    </div>
                </div>
            </div>
        `;
    }
}

// ==================== SISTEMA DE AFILIADOS ====================

async function loadAffiliateData() {
    try {
        if (!currentUser || !currentUser.uid) {
            
            return;
        }

        // 1. Buscar role (para informações adicionais, mas não bloquear)
        const userRole = await getUserRole(currentUser.uid).catch(() => null);
        const hasAffiliateRole = userRole && (
            (userRole.role && String(userRole.role).toLowerCase().includes('afiliado')) ||
            userRole.affiliate === true ||
            ['active','pending','inactive'].includes(String(userRole.affiliateStatus || '').toLowerCase())
        );

        // 2. Sempre carregar vendas do afiliado (se houver)
        await Promise.all([
            loadAffiliateSales(),      // busca affiliate_sales por currentUser.uid
            loadAffiliateCommissions() // busca affiliate_commissions por currentUser.uid
        ]);

        // 3. Se existir ao menos uma venda OU o cargo autorizar, mostrar a aba
        const temVendas = (window.affiliateSales && window.affiliateSales.length > 0) || 
                         (window.affiliateCommissions && window.affiliateCommissions.length > 0);
        
        const mostrarAba = hasAffiliateRole || temVendas;

        const affiliateTab = document.getElementById('affiliateTab');
        if (!affiliateTab) return;

        if (!mostrarAba) {
            affiliateTab.classList.add('hidden');
            return;
        }

        // 4. Mostrar aba e preencher dados
        affiliateTab.classList.remove('hidden');

        // Gerar link de afiliado
        const affiliateLink = `${window.location.origin}?ref=${currentUser.uid}`;
        const linkInput = document.getElementById('affiliateLink');
        if (linkInput) linkInput.value = affiliateLink;

        // Pré-carregar dados PIX salvos
        try {
            const { doc: _doc, getDoc: _getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const uSnap = await _getDoc(_doc(db, 'users', currentUser.uid));
            if (uSnap.exists()) {
                const ud = uSnap.data();
                const pixKeyEl = document.getElementById('affiliatePixKey');
                const pixNameEl = document.getElementById('affiliatePixAccountName');
                if (pixKeyEl && ud.pixKey) pixKeyEl.value = ud.pixKey;
                if (pixNameEl && ud.pixAccountName) pixNameEl.value = ud.pixAccountName;
            }
        } catch (_) {}

        // Atualizar estatísticas
        updateAffiliateStats();

        // Carregar histórico de saques
        loadAffiliatePayoutsClient().catch(console.error);

        // Listeners
        const salesFilter = document.getElementById('affiliateSalesFilter');
        if (salesFilter) {
            salesFilter.addEventListener('change', () => {
                renderAffiliateSales(window.affiliateSales || []);
            });
        }
        const copyLinkBtn = document.getElementById('copyAffiliateLinkBtn');
        if (copyLinkBtn) {
            copyLinkBtn.addEventListener('click', copyAffiliateLink);
        }

        

    } catch (error) {
        
    }
}


// Carregar vendas do afiliado
async function loadAffiliateSales() {
    try {
        const { collection, query, where, getDocs, orderBy } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const salesRef = collection(db, 'affiliate_sales');
        const q = query(
            salesRef,
            where('affiliateId', '==', currentUser.uid)           
        );

        const snapshot = await getDocs(q);

        const sales = [];
        snapshot.forEach(doc => {
        const data = doc.data();
            sales.push({
            id: doc.id,
            ...data,
            createdAt: data.createdAt?.toDate() || new Date()
            });
        });

        sales.sort((a, b) => b.createdAt - a.createdAt);

        renderAffiliateSales(sales);
        window.affiliateSales = sales;
        
        // Atualizar estatísticas após carregar vendas
        updateAffiliateStats();
    } catch (error) {
        
        const tbody = document.getElementById('affiliateSalesTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-red-500">Erro ao carregar vendas</td></tr>';
        }
    }
}

// Retorna limiar de data para o filtro de período
function _getAffiliatePeriodFrom(filter) {
    const now = new Date();
    if (filter === 'today') {
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    if (filter === '7d')  { const d = new Date(now); d.setDate(d.getDate() - 7);  return d; }
    if (filter === '15d') { const d = new Date(now); d.setDate(d.getDate() - 15); return d; }
    if (filter === '30d') { const d = new Date(now); d.setDate(d.getDate() - 30); return d; }
    return null; // 'all' = sem filtro
}

// Renderizar vendas do afiliado
function renderAffiliateSales(sales) {
    const tbody = document.getElementById('affiliateSalesTableBody');
    if (!tbody) return;

    const filter = document.getElementById('affiliateSalesFilter')?.value || 'all';
    const from = _getAffiliatePeriodFrom(filter);
    const filteredSales = from ? sales.filter(s => s.createdAt >= from) : sales;

    if (filteredSales.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-gray-500">Nenhuma venda encontrada</td></tr>';
        return;
    }

    tbody.innerHTML = filteredSales.map(sale => {
        const date = sale.createdAt ? new Date(sale.createdAt).toLocaleDateString('pt-BR') : 'N/A';
        const statusBadge = sale.status === 'paid' 
            ? '<span class="px-2 py-1 bg-green-100 text-green-800 rounded text-xs">Paga</span>'
            : '<span class="px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-xs">Pendente</span>';

        // Identificar tipo de venda
        const saleTypeIcon = sale.saleType === 'event' ? '📅' : sale.saleType === 'product' ? '🛒' : '📦';
        const saleTypeText = sale.saleType === 'event' ? 'Evento' : sale.saleType === 'product' ? 'Produto' : 'N/A';

        // Link para detalhes do pedido/registro na área do cliente
        const orderLink = sale.orderId ? `client.html?tab=orders&highlightOrder=${encodeURIComponent(sale.orderId)}` : '';

        // Customer display (mailto se houver email)
        const customerDisplay = sale.customerEmail ? `<a href="mailto:${sale.customerEmail}" class="text-blue-600 underline">${sale.customerName || sale.customerEmail}</a>` : (sale.customerName || 'N/A');

        // Product display (link para pedido se houver orderId)
        const productDisplay = orderLink ? `<a href="${orderLink}" class="text-blue-700 font-medium underline" target="_blank" rel="noopener">${sale.productName || sale.productId || 'N/A'}</a>` : (sale.productName || sale.productId || 'N/A');

        // Valores clicáveis levam ao pedido (se houver)
        const saleValueDisplay = orderLink ? `<a href="${orderLink}" target="_blank" rel="noopener" class="text-gray-900">R$ ${(sale.saleValue || 0).toFixed(2)}</a>` : `R$ ${(sale.saleValue || 0).toFixed(2)}`;
        const commissionDisplay = orderLink ? `<a href="${orderLink}" target="_blank" rel="noopener" class="text-green-600">R$ ${(sale.commissionAmount || 0).toFixed(2)}</a>` : `<span class="text-green-600">R$ ${(sale.commissionAmount || 0).toFixed(2)}</span>`;

        return `
            <tr class="border-b border-gray-100 hover:bg-gray-50">
                <td class="px-4 py-3 text-sm">${date}</td>
                <td class="px-4 py-3 text-sm">${customerDisplay}</td>
                <td class="px-4 py-3 text-sm">
                    <div>${productDisplay}</div>
                    <div class="text-xs text-gray-500">${saleTypeIcon} ${saleTypeText}</div>
                </td>
                <td class="px-4 py-3 text-sm font-medium">${saleValueDisplay}</td>
                <td class="px-4 py-3 text-sm">${(sale.commissionRate || 0).toFixed(1)}%</td>
                <td class="px-4 py-3 text-sm font-medium">${commissionDisplay}</td>
                <td class="px-4 py-3 text-sm">${statusBadge}</td>
            </tr>
        `;
    }).join('');
}

// Carregar comissões do afiliado
async function loadAffiliateCommissions() {
    try {
        const { collection, query, where, getDocs, orderBy } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const commissionsRef = collection(db, 'affiliate_commissions');
        const q = query(
            commissionsRef,
            where('affiliateId', '==', currentUser.uid)           
        );
        const snapshot = await getDocs(q);

        const commissions = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            commissions.push({
                id: doc.id,
                ...data,
                createdAt: data.createdAt?.toDate() || new Date()
            });
        });

        commissions.sort((a, b) => b.createdAt - a.createdAt);

        renderAffiliateCommissions(commissions);
        window.affiliateCommissions = commissions;
    } catch (error) {
        
        const tbody = document.getElementById('affiliateCommissionsTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-8 text-center text-red-500">Erro ao carregar comissões</td></tr>';
        }
    }
}

// Renderizar comissões do afiliado
function renderAffiliateCommissions(commissions) {
    const tbody = document.getElementById('affiliateCommissionsTableBody');
    if (!tbody) return;

    if (commissions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="px-4 py-8 text-center text-gray-500">Nenhuma comissão encontrada</td></tr>';
        return;
    }

    tbody.innerHTML = commissions.map(comm => {
        const date = comm.createdAt ? new Date(comm.createdAt).toLocaleDateString('pt-BR') : 'N/A';
        const statusBadge = comm.status === 'paid' 
            ? '<span class="px-2 py-1 bg-green-100 text-green-800 rounded text-xs">Paga</span>'
            : '<span class="px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-xs">Pendente</span>';
        
        return `
            <tr class="border-b border-gray-100 hover:bg-gray-50">
                <td class="px-4 py-3 text-sm">${date}</td>
                <td class="px-4 py-3 text-sm font-medium">R$ ${(comm.amount || 0).toFixed(2)}</td>
                <td class="px-4 py-3 text-sm">${statusBadge}</td>
                <td class="px-4 py-3 text-sm">${comm.paymentMethod || 'N/A'}</td>
            </tr>
        `;
    }).join('');
}

// Atualizar estatísticas do afiliado (respeita filtro de período ativo)
function updateAffiliateStats() {
    const allSales = window.affiliateSales || [];
    const commissions = window.affiliateCommissions || [];

    // Aplicar mesmo filtro de período da tabela de vendas
    const filter = document.getElementById('affiliateSalesFilter')?.value || 'all';
    const from = _getAffiliatePeriodFrom(filter);
    const sales = from ? allSales.filter(s => s.createdAt >= from) : allSales;

    const totalSales = sales.length;
    const totalCommission = sales.reduce((sum, s) => sum + (s.commissionAmount || 0), 0);

    const pendingCommission = sales
        .filter(s => s.status === 'pending')
        .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);

    const paidCommission = sales
        .filter(s => s.status === 'paid')
        .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);

    // Comissões pagas do histórico (affiliate_commissions) — não filtradas por período
    const paidFromCommissions = commissions
        .filter(c => c.status === 'paid')
        .reduce((sum, c) => sum + (c.amount || 0), 0);

    const totalPaidCommission = paidCommission + paidFromCommissions;

    const totalSalesEl = document.getElementById('affiliateTotalSales');
    const totalCommissionEl = document.getElementById('affiliateTotalCommission');
    const pendingCommissionEl = document.getElementById('affiliatePendingCommission');
    const paidCommissionEl = document.getElementById('affiliatePaidCommission');

    if (totalSalesEl) totalSalesEl.textContent = totalSales;
    if (totalCommissionEl) totalCommissionEl.textContent = `R$ ${totalCommission.toFixed(2).replace('.', ',')}`;
    if (pendingCommissionEl) pendingCommissionEl.textContent = `R$ ${pendingCommission.toFixed(2).replace('.', ',')}`;
    if (paidCommissionEl) paidCommissionEl.textContent = `R$ ${totalPaidCommission.toFixed(2).replace('.', ',')}`;
}

// Copiar link de afiliado
async function copyAffiliateLink(event) {
    const linkInput = document.getElementById('affiliateLink');
    if (!linkInput) return;

    const link = linkInput.value;
    const button = event?.target?.closest('button') || document.getElementById('copyAffiliateLinkBtn');
    
    try {
        // Usar API moderna do Clipboard se disponível
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(link);
            // Mostrar feedback visual
            if (button) {
                const originalText = button.innerHTML;
                button.innerHTML = '<i class="fas fa-check mr-2"></i>Copiado!';
                button.classList.add('bg-green-600');
                button.classList.remove('bg-blue-600', 'hover:bg-blue-700');
                setTimeout(() => {
                    button.innerHTML = originalText;
                    button.classList.remove('bg-green-600');
                    button.classList.add('bg-blue-600', 'hover:bg-blue-700');
                }, 2000);
            } else {
                alert('Link copiado para a área de transferência!');
            }
        } else {
            // Fallback para navegadores antigos
            linkInput.select();
            linkInput.setSelectionRange(0, 99999);
            document.execCommand('copy');
            alert('Link copiado para a área de transferência!');
        }
    } catch (err) {
        
        // Fallback manual
        linkInput.select();
        linkInput.setSelectionRange(0, 99999);
        try {
            document.execCommand('copy');
            alert('Link copiado para a área de transferência!');
        } catch (e) {
            alert('Erro ao copiar link. Selecione e copie manualmente.');
        }
    }
}

// Obter role do usuário
async function getUserRole(uid) {
    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const userDoc = await getDoc(doc(db, 'users', uid));
        if (userDoc.exists()) {
            return userDoc.data();
        }
        return null;
    } catch (error) {
        
        return null;
    }
}

// Adicionar listener para filtro de período das vendas
document.addEventListener('DOMContentLoaded', () => {
    setupGeneralRankingModal();
    const salesFilter = document.getElementById('affiliateSalesFilter');
    if (salesFilter) {
        salesFilter.addEventListener('change', () => {
            if (window.affiliateSales) {
                renderAffiliateSales(window.affiliateSales);
                updateAffiliateStats();
            }
        });
    }
});

// Verificar se é afiliado ao carregar perfil
async function checkAffiliateRole() {
    try {
        // Aguardar um pouco para garantir que o DOM está pronto
        await new Promise(resolve => setTimeout(resolve, 100));
        
        if (!currentUser || !currentUser.uid) {
            
            return;
        }
        
        
        
        // Verificar se o elemento existe
        const affiliateTab = document.getElementById('affiliateTab');
        if (!affiliateTab) {
            
            // Tentar novamente após um delay
            setTimeout(() => checkAffiliateRole(), 500);
            return;
        }
        
        const userRole = await getUserRole(currentUser.uid);
        
        
        const roleLower = userRole?.role ? String(userRole.role).toLowerCase() : '';
        
        const isAff = (
            (roleLower && roleLower.includes('afiliado')) ||
            userRole?.affiliate === true ||
            ['active','pending','inactive'].includes(String(userRole?.affiliateStatus || '').toLowerCase())
        );
        if (isAff) {
            
            affiliateTab.classList.remove('hidden');
            if (affiliateTab.classList.contains('hidden')) {
                affiliateTab.classList.remove('hidden');
                affiliateTab.style.display = '';
            }
        } else {
            
            affiliateTab.classList.add('hidden');
        }
    } catch (error) {
        
        
    }
}

// Hide login prompt
function hideLoginPrompt() {
    // This function is called when user is logged in
    // The main content is already loaded by loadDashboard()
}

// Helper functions
function formatDate(date) {
    return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(date);
}

// Função para persistir perfil do usuário
async function persistUserProfile(profile) {
    try {
        const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
        const isNetlify = /netlify\.app$/i.test(location.hostname);
        
        
        
        if (window.firebaseReady && !isLocal && profile?.uid) {
            const { doc, setDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ref = doc(collection(db, 'users'), profile.uid);
            await setDoc(ref, profile, { merge: true });
            
        } else {
            localStorage.setItem('assoc_profile', JSON.stringify(profile));
            
        }
    } catch(error) {
        
        localStorage.setItem('assoc_profile', JSON.stringify(profile));
    }
}

function getStatusColor(status, orderData = null) {
    // Caso especial para XTreino Tokens - sempre amarelo se for token
    if (orderData) {
        const title = (orderData.title || '').toLowerCase();
        const item = (orderData.item || '').toLowerCase();
        const eventType = (orderData.eventType || '').toLowerCase();
        
        // Se for XTreino Tokens, sempre retornar amarelo
        if (title.includes('xtreino tokens') || item.includes('xtreino tokens') || eventType === 'xtreino-tokens') {
            return 'bg-yellow-100 text-yellow-800';
        }
        
        // Caso especial para Passe Booyah/Elite
        const _scPid = (orderData.productId || '').toLowerCase();
        if (title.includes('passe') || title.includes('booyah') || title.includes('elite') || item.includes('passe') || item.includes('booyah') || item.includes('elite') || _scPid.includes('passe') || _scPid.includes('booyah')) {
            if (orderData.booyahConfirmed) {
                return 'bg-green-100 text-green-800';
            } else {
                return 'bg-yellow-100 text-yellow-800';
            }
        }
    }
    
    switch(status) {
        case 'paid':
        case 'approved':
        case 'confirmed':
            return 'bg-green-100 text-green-800';
        case 'pending':
            return 'bg-yellow-100 text-yellow-800';
        case 'rejected':
        case 'failed':
            return 'bg-red-100 text-red-800';
        default:
            return 'bg-gray-100 text-gray-800';
    }
}

function getStatusText(status, orderData = null) {    
    // Caso especial para XTreino Tokens - verificar se é um token independente do status
    if (orderData) {
        const title = (orderData.title || '').toLowerCase();
        const item = (orderData.item || '').toLowerCase();
        const eventType = (orderData.eventType || '').toLowerCase();
        
        // Se for XTreino Tokens, sempre retornar "Token"
        if (title.includes('xtreino tokens') || item.includes('xtreino tokens') || eventType === 'xtreino-tokens') {
            return 'Token';
        }
        
        // Caso especial para Passe Booyah/Elite
        const _stPid = (orderData.productId || '').toLowerCase();
        if (title.includes('passe') || title.includes('booyah') || title.includes('elite') || item.includes('passe') || item.includes('booyah') || item.includes('elite') || _stPid.includes('passe') || _stPid.includes('booyah')) {
            if (orderData.booyahConfirmed) {
                return 'Enviado';
            } else {
                return 'Processando';
            }
        }
    }    
   
    switch(status) {
        case 'paid':
        case 'approved':
        case 'confirmed':
            return 'Pago';
        case 'pending':
            return 'Pendente';
        case 'rejected':
        case 'failed':
            return 'Rejeitado';       
        default:
            return 'Em análise';
    }
}


/**
 * Reconcilia pagamentos pendentes do usuário atual.
 * Varre todos os seus registrations e orders com status pending
 * e que tenham external_reference, e tenta confirmá-los via API.
 */
function isTokenPurchaseOrder(order) {
    const data = order?.data || order || {};
    return data.type === 'tokens_purchase'
        || String(data.title || '').toLowerCase().includes('token')
        || String(data.item || '').toLowerCase().includes('token');
}

async function confirmTokenPurchaseOnServer(externalReference) {
    const user = auth?.currentUser || currentUser;
    if (!user || typeof user.getIdToken !== 'function') {
        return { handled: true, status: 'auth_required' };
    }

    const idToken = await user.getIdToken();
    const response = await fetch('/.netlify/functions/confirm-token-purchase', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({ external_reference: externalReference })
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 404) return { handled: true, status: 'not_found' };
    if (!response.ok && data.status !== 'needs_review') {
        return { handled: true, status: 'unavailable', message: data.error };
    }

    if (data.status === 'credited' || data.status === 'already_credited') {
        const balance = Number(data.balance);
        if (Number.isFinite(balance)) {
            if (userProfile) userProfile.tokens = balance;
            if (window.currentUserProfile) window.currentUserProfile.tokens = balance;
            try {
                localStorage.setItem(
                    'assoc_profile',
                    JSON.stringify(window.currentUserProfile || userProfile)
                );
            } catch (_) {}
            const balanceEl = document.getElementById('myTokenBalance');
            if (balanceEl) balanceEl.textContent = `${balance} Tokens`;
            const availableEl = document.getElementById('availableTokens');
            if (availableEl) availableEl.textContent = balance;
            if (typeof updateHeaderTokenBadges === 'function') updateHeaderTokenBadges();
        }
    }

    return { handled: true, ...data };
}

async function reconcilePendingPayments() {
    if (!currentUser?.uid || _pendingReconcilePromise || Date.now() - _pendingReconciledAt < 60000) {
        return _pendingReconcilePromise;
    }
    _pendingReconciledAt = Date.now();
    const pending = performPendingPaymentReconciliation();
    _pendingReconcilePromise = pending;
    try { return await pending; }
    finally { if (_pendingReconcilePromise === pending) _pendingReconcilePromise = null; }
}

async function performPendingPaymentReconciliation() {
    if (!currentUser || !currentUser.uid) return;
    const uid = currentUser.uid;

    try {
        // Buscar registrations e orders pendentes do usuário
        const [registrations, orders] = await Promise.all([
            fetchUserDocs('registrations', 100, false).catch(() => []),
            fetchUserDocs('orders', 100, false).catch(() => [])
        ]);

        const pendingRegs = registrations.filter(r =>
            r.data.status === 'pending' && r.data.external_reference
        );
        const pendingOrders = orders.filter(o =>
            o.data.status === 'pending' && o.data.external_reference
        );

        const allRefs = [
            ...pendingRegs.map(r => r.data.external_reference),
            ...pendingOrders.map(o => o.data.external_reference)
        ];
        const uniqueRefs = [...new Set(allRefs)];
        if (uniqueRefs.length === 0) return;

        let confirmedAny = false;
        const needsReviewReferences = new Set();
        const collectNeedsReview = ({ reference }) => {
            if (reference) needsReviewReferences.add(reference);
        };
        for (const ref of uniqueRefs) {
            if (uid !== currentUser?.uid) return;
            try {
                const tokenOrder = pendingOrders.find(order =>
                    order.data.external_reference === ref && isTokenPurchaseOrder(order)
                );
                if (tokenOrder) {
                    confirmedAny = (await processSuccessfulPayment(ref, {
                        refresh: false,
                        onNeedsReview: collectNeedsReview
                    })) || confirmedAny;
                    continue;
                }

                confirmedAny = (await processSuccessfulPayment(ref, {
                    refresh: false,
                    onNeedsReview: collectNeedsReview
                })) || confirmedAny;
            } catch (_) { /* ignora erros por ref */ }
            await new Promise(r => setTimeout(r, 200));
        }

        if (needsReviewReferences.size > 0 && uid === currentUser?.uid) {
            const count = needsReviewReferences.size;
            showToast(
                'warning',
                `${count} compra${count === 1 ? '' : 's'} precisa${count === 1 ? '' : 'm'} de conferência manual. Nenhuma foi aprovada automaticamente.`,
                'Verificação necessária',
                9000
            );
        }

        if (!confirmedAny) return;
        if (uid !== currentUser?.uid) return;
        // Uma atualização após o lote, não uma nova consulta por pedido.
        const activeTab = document.querySelector('.tab-content:not(.hidden)')?.id;
        if (activeTab === 'ordersContent') {
            loadOrders();
        } else if (activeTab === 'dashboardContent') {
            loadDashboard();
        }

    } catch (_) { /* ignora */ }
}

async function processSuccessfulPayment(externalRef = null, { refresh = true, onNeedsReview = null } = {}) {
    const uid = currentUser?.uid;
    const extRef = externalRef || sessionStorage.getItem('lastExternalRef');
    
    if (!extRef) return;
    try {
        const result = await confirmPayment(auth?.currentUser || currentUser, extRef);
        if (uid !== currentUser?.uid) return false;
        if (!paymentCompleted(result)) {
            sessionStorage.setItem('lastExternalRef', extRef);
            if (result.status === 'needs_review') {
                if (typeof onNeedsReview === 'function') onNeedsReview({ reference: extRef, result });
                else showToast('warning', result.message || 'Solicite conferência deste pedido ao suporte.', 'Verificação necessária');
            }
            return;
        }
        clearEventAccessCache();
        userDocsStore.invalidate();
        if (Number.isFinite(Number(result.balance))) {
            if (userProfile) userProfile.tokens = Number(result.balance);
            if (window.currentUserProfile) window.currentUserProfile.tokens = Number(result.balance);
            const balanceEl = document.getElementById('myTokenBalance');
            if (balanceEl) balanceEl.textContent = `${result.balance} Tokens`;
        }
        sessionStorage.removeItem('lastExternalRef');
        sessionStorage.removeItem('mp_pending_ref');
        sessionStorage.removeItem('mp_pending_status');
        sessionStorage.removeItem('lastRegIds');
        localStorage.removeItem('_pendingPagamento');
        showToast('success', 'Pagamento confirmado no servidor. Seu pedido está disponível.', 'Compra confirmada');
        const active = document.querySelector('.tab-content:not(.hidden)')?.id;
        if (refresh && active === 'ordersContent') await loadOrders();
        if (refresh && active === 'productsContent') await loadProducts();
        if (refresh && active === 'dashboardContent') await loadDashboard();
        return true;
    } catch (error) {
        if (uid !== currentUser?.uid) return false;
        sessionStorage.setItem('lastExternalRef', extRef);
        showToast('info', error.message || 'Confirmação temporariamente indisponível.', 'Pagamento em confirmação');
        return;
    }

}

// Token purchase functions - expostas globalmente
window.openTokensPurchaseModal = function() {
    const modal = document.getElementById('tokensPurchaseModal');
    if (modal) modal.classList.remove('hidden');
    // reset resumo
    const summary = document.getElementById('tokensPurchaseSummary');
    if (summary) summary.classList.add('hidden');
    appliedTokenCoupon = null;
    const msg = document.getElementById('tokensCouponMsg'); if (msg){ msg.textContent = ''; msg.className = 'text-xs mt-1 text-gray-500'; }
  selectedTokensQty = 0;
  const buyBtn = document.getElementById('tokensBuyBtn');
  if (buyBtn){ buyBtn.disabled = true; buyBtn.textContent = 'Selecionar quantidade'; }
}

window.closeTokensPurchaseModal = function() {
    const modal = document.getElementById('tokensPurchaseModal');
    if (modal) modal.classList.add('hidden');
}

// Aplicar cupom na compra de tokens
window.applyTokenCoupon = async function(){
  try{
    const codeEl = document.getElementById('tokensCouponCode');
    const msgEl = document.getElementById('tokensCouponMsg');
    const code = (codeEl?.value || '').trim().toUpperCase();
    if (!code){ if(msgEl){ msgEl.textContent='Digite um código de cupom'; msgEl.className='text-xs mt-1 text-red-600'; } return; }
    const { collection, getDocs, query, where, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const couponsRef = collection(window.firebaseDb, 'coupons');
    const q = query(couponsRef, where('code','==', code), limit(1));
    const snap = await getDocs(q);
    if (snap.empty){ if(msgEl){ msgEl.textContent='Cupom não encontrado'; msgEl.className='text-xs mt-1 text-red-600'; } return; }
    const data = { id: snap.docs[0].id, ...snap.docs[0].data() };
    // validações
    if (!data.isActive){ msgEl.textContent='Cupom inativo'; msgEl.className='text-xs mt-1 text-red-600'; return; }
    if (data.expirationDate){ const exp = data.expirationDate.toDate ? data.expirationDate.toDate() : new Date(data.expirationDate); if (exp < new Date()){ msgEl.textContent='Cupom expirado'; msgEl.className='text-xs mt-1 text-red-600'; return; } }
    const usage = (data.usageType||'both').toLowerCase();
    if (!(usage==='both' || usage==='tokens' || usage==='store')){
      if(msgEl){ msgEl.textContent='Este cupom não é válido para compra de tokens'; msgEl.className='text-xs mt-1 text-red-600'; }
      return;
    }
    // salvar
    appliedTokenCoupon = {
      id: data.id,
      code: data.code,
      discountType: data.discountType,
      discountValue: Number(data.discountValue||0)
    };
    if (msgEl){ msgEl.textContent = `Cupom aplicado: ${data.code}`; msgEl.className='text-xs mt-1 text-green-600'; }
    // mostrar resumo com valores
    updateTokensPurchaseSummary();
  }catch(e){
    const msgEl = document.getElementById('tokensCouponMsg');
    if (msgEl){ msgEl.textContent='Erro ao aplicar cupom'; msgEl.className='text-xs mt-1 text-red-600'; }
  }
}

function updateTokensPurchaseSummary(quantity){
  // quantidade usada na UI é definida quando o usuário clica nos botões; como não temos o estado aqui,
  // apenas mostramos resumo vazio; o valor final será recalculado no momento da compra.
  const subtotalEl = document.getElementById('tokensSubtotal');
  const discountRow = document.getElementById('tokensDiscountRow');
  const discountEl = document.getElementById('tokensDiscount');
  const totalEl = document.getElementById('tokensTotal');
  const summary = document.getElementById('tokensPurchaseSummary');
  if (!summary) return;
  const base = typeof quantity === 'number' && quantity>0 ? quantity : selectedTokensQty || 0;
  const discount = appliedTokenCoupon ? (appliedTokenCoupon.discountType==='percentage' ? base*(appliedTokenCoupon.discountValue/100) : appliedTokenCoupon.discountValue) : 0;
  const total = Math.max(0, base - discount);
  if (subtotalEl) subtotalEl.textContent = base.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  if (discountRow) discountRow.style.display = appliedTokenCoupon ? '' : 'none';
  if (discountEl) discountEl.textContent = `- ${discount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}`;
  if (totalEl) totalEl.textContent = total.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  summary.classList.remove('hidden');
  const buyBtn = document.getElementById('tokensBuyBtn');
  if (buyBtn){
    const totalFmt = total.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    buyBtn.disabled = base <= 0;
    buyBtn.textContent = base > 0 ? `Comprar ${base} token${base>1?'s':''} por ${totalFmt}` : 'Selecionar quantidade';
  }
}

// Selecionar quantidade antes de comprar
window.setSelectedTokensQty = function(qty){
  selectedTokensQty = qty;
  updateTokensPurchaseSummary(qty);
}

window.purchaseTokens = async function(quantity) {
    try {
        if (!db) {
            initializeFirebase();
            if (!db) { alert('Erro: Firebase não foi inicializado. Recarregue a página.'); return; }
        }

        const baseQty = Number(quantity || selectedTokensQty || 0);
        if (!baseQty || baseQty <= 0) { alert('Selecione a quantidade de tokens'); return; }

        const user = auth?.currentUser;
        if (!user) { alert('Você precisa estar logado para comprar tokens'); return; }

        const idToken = await user.getIdToken();
        const response = await fetch('/.netlify/functions/create-token-preference', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`
            },
            body: JSON.stringify({
                quantity: baseQty,
                couponCode: appliedTokenCoupon?.code || null,
                affiliateCode: getActiveAffiliateCode() || null
            })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Não foi possível iniciar o pagamento.');

        if (!data || !data.init_point || !data.external_reference) {
            showToast('error', 'Erro ao iniciar pagamento. Tente novamente.', 'Erro');
            return;
        }

        closeTokensPurchaseModal();
        const _finalExtRef = data.external_reference;
        try { sessionStorage.setItem('lastCheckoutUrl', data.init_point); } catch(_) {}
        try { sessionStorage.setItem('lastExternalRef', _finalExtRef); } catch(_) {}
        // Redirecionar na mesma aba (evita popup bloqueado / card branco)
        window.location.href = data.init_point;
    } catch (error) {
        
        showToast('error', `Erro ao processar compra de tokens: ${error && error.message ? error.message : String(error)}`, 'Erro');
    }
}

const _AFF_KEY    = 'xf_affiliate_ref';
const _AFF_TS_KEY = 'xf_affiliate_ref_ts';
const _AFF_TTL    = 30 * 24 * 60 * 60 * 1000; // 30 dias

function getStoredAffiliateRef() {
    try {
        const ref = sessionStorage.getItem(_AFF_KEY) || localStorage.getItem(_AFF_KEY);
        if (!ref) return null;
        const tsStr = sessionStorage.getItem(_AFF_TS_KEY) || localStorage.getItem(_AFF_TS_KEY);
        const ts = tsStr ? parseInt(tsStr, 10) : null;
        if (ts && (Date.now() - ts) > _AFF_TTL) {
            try { localStorage.removeItem(_AFF_KEY); localStorage.removeItem(_AFF_TS_KEY); } catch(_) {}
            try { sessionStorage.removeItem(_AFF_KEY); sessionStorage.removeItem(_AFF_TS_KEY); } catch(_) {}
            return null;
        }
        return ref;
    } catch (_) { return null; }
}

function getActiveAffiliateCode(preferredAffiliateId = null) {
    if (preferredAffiliateId) return preferredAffiliateId;
    const storedRef = getStoredAffiliateRef();
    if (!storedRef) return null;
    const currentUid = window.currentUserProfile?.uid || window.firebaseAuth?.currentUser?.uid || null;
    if (currentUid && storedRef === currentUid) return null; // evita auto-comissão
    return storedRef;
}

// Funções de paginação expostas globalmente
window.changePage = async function(page) {
    currentPage = page;
    await displayAllOrdersPaginated();
};

window.changeProductsPage = function(page) {
    currentProductsPage = page;
    loadProducts();
};

window.changeWhatsAppPage = function(page) {
    currentWhatsAppPage = page;
    loadWhatsAppLinks(allOrdersData);
};

// Compra rápida de tokens (botões diretos) - exposta globalmente
window.purchaseTokensQuick = async function(quantity) {
    try {
        const currentUser = auth?.currentUser;
        if (!currentUser) {
            alert('Você precisa estar logado para comprar tokens');
            return;
        }
        const price = Number(quantity) * 1;
        const confirmMessage = `Confirmar compra de ${quantity} token${quantity > 1 ? 's' : ''} por R$ ${price.toFixed(2)}?`;
        if (!confirm(confirmMessage)) return;
        return window.purchaseTokens(quantity);
    } catch (error) {
        showToast('error', `Erro ao processar compra rápida: ${error && error.message ? error.message : String(error)}`, 'Erro');
    }
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

window.switchTab = switchTab;

// Atualizações por mudanças reais, sem reler o histórico a cada 45 segundos.
function isOrdersVisible() {
    const section = document.getElementById('ordersContent');
    return document.visibilityState === 'visible'
        && !!section && !section.classList.contains('hidden');
}

document.addEventListener('visibilitychange', () => {
    const dashboard = document.getElementById('dashboardContent');
    if (document.visibilityState === 'visible' && currentUser?.uid
        && dashboard && !dashboard.classList.contains('hidden')) {
        void loadTodayRegistrations();
    }
    if (!isOrdersVisible()) _stopOrdersAutoRefresh();
    else {
        _startOrdersAutoRefresh();
        loadOrders().catch(console.error);
    }
});

function _startOrdersAutoRefresh() {
    if (!isOrdersVisible() || !currentUser?.uid) return;
    _ordersLiveErrorCode = '';
    userDocsStore.startLive(() => {
        _ordersLiveErrorCode = '';
        clearTimeout(_ordersRenderTimer);
        _ordersRenderTimer = setTimeout(() => {
            if (isOrdersVisible()) loadOrders().catch(console.error);
        }, 150);
    }, error => {
        _ordersLiveErrorCode = String(error?.code || '').replace(/^firestore\//, '');
        console.warn('[Meus Pedidos] atualização automática falhou', {
            collection: 'registrations',
            code: _ordersLiveErrorCode || 'unknown'
        });
        const status = document.getElementById('ordersSyncStatus');
        if (status) status.textContent = _ordersLiveErrorCode
            ? `Atualização automática indisponível (${_ordersLiveErrorCode}). Clique em “Atualizar pedidos”.`
            : 'Não foi possível manter os pedidos atualizados. Clique em “Atualizar pedidos”.';
    }, ['registrations']);
}
function _stopOrdersAutoRefresh() {
    clearTimeout(_ordersRenderTimer);
    _ordersRenderTimer = null;
    userDocsStore.stopLive();
}

window.addEventListener('pagehide', _stopOrdersAutoRefresh);
window.addEventListener('pageshow', () => {
    if (isOrdersVisible()) _startOrdersAutoRefresh();
});
window.refreshMyOrders = async function() {
    const button = document.getElementById('refreshOrdersBtn');
    if (button) { button.disabled = true; button.textContent = 'Atualizando...'; }
    try {
        _stopOrdersAutoRefresh();
        userDocsStore.invalidate();
        _startOrdersAutoRefresh();
        await loadOrders();
        await reconcilePendingPayments();
    } finally {
        if (button) { button.disabled = false; button.textContent = 'Atualizar pedidos'; }
    }
};
// ============================================================
// SISTEMA DE SAQUES DE AFILIADOS
// ============================================================

async function saveAffiliatePix() {
    const pixKey = (document.getElementById('affiliatePixKey')?.value || '').trim();
    const pixAccountName = (document.getElementById('affiliatePixAccountName')?.value || '').trim();
    const statusEl = document.getElementById('affiliatePixStatus');
    const btn = document.getElementById('saveAffiliatePixBtn');

    if (!pixKey || !pixAccountName) {
        alert('Preencha a chave PIX e o nome do titular antes de salvar.');
        return;
    }
    try {
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Salvando...'; }
        const { doc: _doc, updateDoc: _updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await _updateDoc(_doc(db, 'users', currentUser.uid), {
            pixKey,
            pixAccountName,
            updatedAt: new Date()
        });
        if (statusEl) { statusEl.classList.remove('hidden'); setTimeout(() => statusEl.classList.add('hidden'), 3000); }
    } catch (err) {
        console.error('Erro ao salvar PIX:', err);
        alert('Erro ao salvar dados PIX. Tente novamente.');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save mr-1"></i>Salvar dados'; }
    }
}

async function requestAffiliatePayout() {
    const amountRaw = document.getElementById('affiliatePayoutAmount')?.value;
    const amount = parseFloat(amountRaw);
    const pixKey = (document.getElementById('affiliatePixKey')?.value || '').trim();
    const pixAccountName = (document.getElementById('affiliatePixAccountName')?.value || '').trim();
    const msgEl = document.getElementById('affiliatePayoutMsg');
    const btn = document.getElementById('affiliateRequestPayoutBtn');

    function showMsg(text, type) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = `text-sm mt-3 font-medium ${type === 'error' ? 'text-red-600' : 'text-green-600'}`;
    }

    if (!pixKey || !pixAccountName) {
        showMsg('Salve sua chave PIX e nome do titular antes de solicitar o saque.', 'error');
        return;
    }
    if (!amount || amount < 25) {
        showMsg('O valor mínimo para saque é R$ 25,00.', 'error');
        return;
    }

    // Verificar saldo total disponível (comissões paid + pending)
    const availableBalance = (window.affiliateSales || [])
        .filter(s => s.status === 'paid' || s.status === 'pending')
        .reduce((sum, s) => sum + (s.commissionAmount || s.amount || 0), 0);

    if (amount > availableBalance) {
        showMsg(`Saldo insuficiente. Disponível: R$ ${availableBalance.toFixed(2).replace('.', ',')}.`, 'error');
        return;
    }

    // Verificar se já existe saque pendente
    const jaTemPendente = (window._affiliatePayoutsCache || []).some(p => p.status === 'pending');
    if (jaTemPendente) {
        showMsg('Você já tem um saque pendente de aprovação. Aguarde o retorno do CEO.', 'error');
        return;
    }

    try {
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Enviando...'; }

        const { collection: _col, addDoc: _add, getDoc: _getDoc, doc: _doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Buscar nome do afiliado
        let affiliateName = currentUser.email;
        try {
            const uSnap = await _getDoc(_doc(db, 'users', currentUser.uid));
            if (uSnap.exists()) affiliateName = uSnap.data().name || uSnap.data().displayName || currentUser.email;
        } catch (_) {}

        await _add(_col(db, 'affiliate_payouts'), {
            affiliateId: currentUser.uid,
            affiliateName,
            affiliateEmail: currentUser.email,
            amount,
            pixKey,
            pixAccountName,
            method: 'PIX',
            status: 'pending',
            rejectionReason: null,
            createdAt: new Date(),
            processedAt: null,
            processedBy: null
        });

        showMsg('⏳ Solicitação enviada! Aguardando aprovação do CEO — não é aprovado automaticamente.', 'success');
        if (document.getElementById('affiliatePayoutAmount')) document.getElementById('affiliatePayoutAmount').value = '';
        await loadAffiliatePayoutsClient();
    } catch (err) {
        console.error('Erro ao solicitar saque:', err);
        showMsg('Erro ao enviar solicitação. Tente novamente.', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane mr-1"></i>Solicitar Saque'; }
    }
}

async function loadAffiliatePayoutsClient() {
    const tb = document.getElementById('affiliatePayoutsTableBody');
    if (!tb || !currentUser) return;
    try {
        const { collection: _col, query: _q, where: _w, getDocs: _get, orderBy: _ob } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await _get(_q(_col(db, 'affiliate_payouts'), _w('affiliateId', '==', currentUser.uid)));
        const payouts = [];
        snap.forEach(d => {
            const data = d.data();
            payouts.push({
                id: d.id,
                ...data,
                createdAt: data.createdAt?.toDate?.() || new Date(),
                processedAt: data.processedAt?.toDate?.() || null
            });
        });
        payouts.sort((a, b) => b.createdAt - a.createdAt);
        window._affiliatePayoutsCache = payouts;
        renderAffiliatePayoutsClient(payouts);
    } catch (err) {
        console.error('Erro ao carregar saques:', err);
        tb.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-red-500">Erro ao carregar histórico</td></tr>';
    }
}

function renderAffiliatePayoutsClient(payouts) {
    const tb = document.getElementById('affiliatePayoutsTableBody');
    if (!tb) return;
    if (payouts.length === 0) {
        tb.innerHTML = '<tr><td colspan="6" class="px-4 py-8 text-center text-gray-400">Nenhuma solicitação de saque encontrada</td></tr>';
        return;
    }
    tb.innerHTML = payouts.map(p => {
        const date = p.createdAt ? p.createdAt.toLocaleDateString('pt-BR') : '—';
        const statusBadge = p.status === 'approved'
            ? '<span class="px-2 py-0.5 bg-green-100 text-green-800 rounded-full text-xs font-medium">✅ Aprovado</span>'
            : p.status === 'rejected'
            ? '<span class="px-2 py-0.5 bg-red-100 text-red-800 rounded-full text-xs font-medium">❌ Recusado</span>'
            : '<span class="px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-full text-xs font-medium">⏳ Pendente</span>';
        const obs = p.status === 'rejected' && p.rejectionReason
            ? `<span class="text-red-600 text-xs">${p.rejectionReason}</span>`
            : (p.status === 'approved'
                ? `<span class="text-green-600 text-xs">Pago em ${p.processedAt ? p.processedAt.toLocaleDateString('pt-BR') : '—'}</span>`
                : '<span class="text-gray-400 text-xs">—</span>');
        return `<tr class="border-b border-gray-100 hover:bg-gray-50">
            <td class="px-4 py-3 text-sm">${date}</td>
            <td class="px-4 py-3 text-sm font-semibold text-green-700">R$ ${(p.amount || 0).toFixed(2).replace('.', ',')}</td>
            <td class="px-4 py-3 text-sm font-mono text-xs">${p.pixKey || '—'}</td>
            <td class="px-4 py-3 text-sm">${p.pixAccountName || '—'}</td>
            <td class="px-4 py-3">${statusBadge}</td>
            <td class="px-4 py-3">${obs}</td>
        </tr>`;
    }).join('');
}

window.saveAffiliatePix = saveAffiliatePix;
window.requestAffiliatePayout = requestAffiliatePayout;
window.loadAffiliatePayoutsClient = loadAffiliatePayoutsClient;
