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
window.alert = function (message) {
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
window.confirm = function (message) {
    return showConfirm('Confirmar', message);
};

// Helper functions for different toast types
window.showSuccessToast = function (message, title = 'Sucesso') {
    showToast('success', message, title);
};

window.showErrorToast = function (message, title = 'Erro') {
    showToast('error', message, title);
};

window.showInfoToast = function (message, title = 'Informação') {
    showToast('info', message, title);
};

window.showWarningToast = function (message, title = 'Atenção') {
    showToast('warning', message, title);
};

const CAMP_SEMIFINAL_DATES = ['2024-11-22', '2024-11-23', '2025-11-22', '2025-11-23'];
const CAMP_FINAL_DATES = ['2024-11-28', '2025-11-28'];
const CAMP_SEMIFINAL_LINK_CACHE_TTL = 60000;
let campSemifinalLinksCache = { data: null, timestamp: 0 };

const AFFILIATE_REF_KEY = 'xf_affiliate_ref';
const AFFILIATE_REF_TS_KEY = 'xf_affiliate_ref_ts';
const AFFILIATE_REF_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

function captureAffiliateRefFromUrl() {
    try {
        const params = new URLSearchParams(window.location.search);
        const ref = params.get('ref');
        if (ref && typeof ref === 'string' && ref.trim().length >= 6) {
            storeAffiliateRef(ref.trim());          
        }
    } catch (error) {
        
    }
}

function storeAffiliateRef(ref) {
    try {
        localStorage.setItem(AFFILIATE_REF_KEY, ref);
        localStorage.setItem(AFFILIATE_REF_TS_KEY, Date.now().toString());
    } catch (_) { }
    try {
        sessionStorage.setItem(AFFILIATE_REF_KEY, ref);
        sessionStorage.setItem(AFFILIATE_REF_TS_KEY, Date.now().toString());
    } catch (_) { }
}

function clearStoredAffiliateRef() {
    try {
        localStorage.removeItem(AFFILIATE_REF_KEY);
        localStorage.removeItem(AFFILIATE_REF_TS_KEY);
    } catch (_) { }
    try {
        sessionStorage.removeItem(AFFILIATE_REF_KEY);
        sessionStorage.removeItem(AFFILIATE_REF_TS_KEY);
    } catch (_) { }
}

function getStoredAffiliateRef() {
    try {
        const ref = sessionStorage.getItem(AFFILIATE_REF_KEY) || localStorage.getItem(AFFILIATE_REF_KEY);
        if (!ref) return null;
        const tsStr = sessionStorage.getItem(AFFILIATE_REF_TS_KEY) || localStorage.getItem(AFFILIATE_REF_TS_KEY);
        const ts = tsStr ? parseInt(tsStr, 10) : null;
        if (ts && (Date.now() - ts) > AFFILIATE_REF_TTL_MS) {
            clearStoredAffiliateRef();
            return null;
        }
        return ref;
    } catch (_) {
        return null;
    }
}

function getActiveAffiliateCode(preferredAffiliateId = null) {
    if (preferredAffiliateId) return preferredAffiliateId;
    const storedRef = getStoredAffiliateRef();
    if (!storedRef) return null;
    const currentUid = window.currentUserProfile?.uid || window.firebaseAuth?.currentUser?.uid || null;
    if (currentUid && storedRef === currentUid) return null; // evita auto-comissão
    return storedRef;
}

// Função especializada para exibir erros de pagamento com tokens de forma elegante
function showTokenPaymentError(errorCode, errorMessage, details = null) {
    // Mapeamento de mensagens amigáveis para cada código de erro
    const friendlyMessages = {
        'ERR_TKN_001': 'Erro ao processar dados da reserva',
        'ERR_TKN_002': 'Saldo de tokens insuficiente',
        'ERR_TKN_003': 'Erro ao criar reservas',
        'ERR_TKN_004': 'Erro ao calcular valores',
        'ERR_TKN_005': 'Erro ao validar saldo',
        'ERR_TKN_006': 'Validação de pagamento falhou',
        'ERR_TKN_007': 'Erro ao processar pagamento',
        'ERR_TKN_008': 'Erro ao processar reservas',
        'ERR_TKN_009': 'Erro ao confirmar pagamento',
        'ERR_TKN_010': 'Erro crítico - contate o suporte',
        'ERR_TKN_011': 'Erro inesperado',
        'ERR_SPEND_001': 'Valor inválido',
        'ERR_SPEND_002': 'Saldo insuficiente',
        'ERR_SPEND_003': 'Erro ao acessar sua conta',
        'ERR_SPEND_004': 'Erro no cálculo',
        'ERR_SPEND_005': 'Erro ao salvar alterações'
    };

    const friendlyTitle = friendlyMessages[errorCode] || 'Erro no Pagamento';

    // Mensagem formatada de forma elegante
    let formattedMessage = errorMessage;
    if (details) {
        formattedMessage += `\n\n${details}`;
    }

    // Criar toast customizado com código de erro destacado
    const container = document.getElementById('toastContainer');
    if (!container) {
        // Fallback para alert se o container não existir
        alert(`${friendlyTitle}\n\n${formattedMessage}\n\nCódigo: ${errorCode}`);
        return;
    }

    const toast = document.createElement('div');
    toast.className = 'toast toast-error';

    toast.innerHTML = `
        <div class="toast-icon" style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);">
            <svg style="width: 20px; height: 20px;" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"></path>
            </svg>
        </div>
        <div class="toast-content" style="flex: 1;">
            <div class="toast-title" style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
                <span>${friendlyTitle}</span>
                <span style="background: rgba(239, 68, 68, 0.1); color: #dc2626; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; font-family: monospace;">
                    ${errorCode}
                </span>
            </div>
            <div class="toast-message" style="white-space: pre-line; line-height: 1.6;">
                ${formattedMessage}
            </div>
            ${details ? `
            <div style="margin-top: 8px; padding: 8px; background: rgba(239, 68, 68, 0.05); border-left: 3px solid #ef4444; border-radius: 4px; font-size: 12px; color: #7f1d1d;">
                ${details}
            </div>
            ` : ''}
        </div>
        <button class="toast-close" onclick="removeToast(this.parentElement)">
            <i class="fas fa-times"></i>
        </button>
    `;

    container.appendChild(toast);

    // Auto remove após 8 segundos (mais tempo para erros)
    setTimeout(() => {
        removeToast(toast);
    }, 8000);

    // Também logar no console para debug
    
    if (details) {
        
    }

    return toast;
}

// --- Auth (novo) ---
function validateEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
}

function validatePhone(phone) {
    const re = /^\(\d{2}\)\s\d{4,5}-\d{4}$/;
    return re.test(phone);
}

function validateAge(age) {
    const num = parseInt(age);
    return num >= 12 && num <= 100;
}

function formatPhone(input) {
    let value = input.value.replace(/\D/g, '');
    if (value.length <= 2) {
        input.value = value;
    } else if (value.length <= 6) {
        input.value = `(${value.slice(0, 2)}) ${value.slice(2)}`;
    } else if (value.length <= 10) {
        input.value = `(${value.slice(0, 2)}) ${value.slice(2, 6)}-${value.slice(6)}`;
    } else {
        input.value = `(${value.slice(0, 2)}) ${value.slice(2, 7)}-${value.slice(7, 11)}`;
    }
}

function openLoginModal() {
    const m = document.getElementById('loginModal');
    if (m) m.classList.remove('hidden');
}
function closeLoginModal() {
    const m = document.getElementById('loginModal');
    if (m) m.classList.add('hidden');
    if (!window.isLoggedIn) {
        const url = new URL(window.location.href);
        if (url.searchParams.has('marketplaceLogin')) {
            url.searchParams.delete('marketplaceLogin');
            window.history.replaceState({}, '', url);
        }
    }
}
function showAuthTab(tab) {
    const tabs = ['login', 'register', 'reset'];
    tabs.forEach(t => {
        const el = document.getElementById('auth' + t.charAt(0).toUpperCase() + t.slice(1));
        const btn = document.getElementById('tab' + t.charAt(0).toUpperCase() + t.slice(1));
        if (!el || !btn) return;
        if (t === tab) { el.classList.remove('hidden'); btn.classList.add('border-blue-matte'); btn.classList.remove('text-gray-500'); }
        else { el.classList.add('hidden'); btn.classList.remove('border-blue-matte'); btn.classList.add('text-gray-500'); }
    });
    const msg = document.getElementById('authMsg'); if (msg) msg.textContent = '';
}

async function loginWithGoogle() {
    try {
        if (!window.firebaseReady) { throw new Error('Firebase não inicializado'); }
        const { GoogleAuthProvider, signInWithPopup } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
        const provider = new GoogleAuthProvider();
        const res = await signInWithPopup(window.firebaseAuth, provider);
        onAuthLogged(res.user);
    } catch (e) { document.getElementById('authMsg').textContent = 'Erro no login Google.'; }
}


async function loginWithEmailPassword() {
    try {
        if (!window.firebaseReady) { throw new Error('Firebase não inicializado'); }
        const email = document.getElementById('authEmail').value.trim();
        const pass = document.getElementById('authPassword').value.trim();
        const { signInWithEmailAndPassword } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
        const res = await signInWithEmailAndPassword(window.firebaseAuth, email, pass);
        onAuthLogged(res.user);
    } catch (e) { document.getElementById('authMsg').textContent = 'Email ou senha inválidos.'; }
}

async function registerWithEmailPassword() {
    let profileSyncStatus = 'not-started';
    try {
        if (!window.firebaseReady) { throw new Error('Firebase não inicializado'); }
        const email = document.getElementById('regEmail').value.trim();
        const pass = document.getElementById('regPassword').value.trim();
        const name = document.getElementById('regName').value.trim();
        const phone = document.getElementById('regPhone').value.trim();
        const nickname = document.getElementById('regNickname').value.trim();
        const team = document.getElementById('regTeam').value.trim();
        const age = document.getElementById('regAge').value.trim();

        // Validações
        if (!email || !pass || !name || !phone || !nickname || !team || !age) {
            throw new Error('Todos os campos são obrigatórios');
        }
        if (!validateEmail(email)) {
            throw new Error('Email inválido');
        }
        if (pass.length < 6) {
            throw new Error('Senha deve ter pelo menos 6 caracteres');
        }
        if (!validatePhone(phone)) {
            throw new Error('Telefone inválido. Use o formato (11) 99999-9999');
        }
        if (!validateAge(age)) {
            throw new Error('Idade deve ser entre 12 e 100 anos');
        }

        window._registeringNewAccount = true;
        const { createUserWithEmailAndPassword, updateProfile } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
        const cred = await createUserWithEmailAndPassword(window.firebaseAuth, email, pass);
        try {
            await updateProfile(cred.user, { displayName: name });
        } catch (profileError) {
            console.warn('[Auth] Não foi possível atualizar o nome no Firebase Authentication:', profileError?.code || 'unknown');
        }

        const registrationData = {
            name,
            email: cred.user.email || email,
            phone,
            nickname,
            teamName: team,
            age,
            role: 'Usuario',
            level: 'Associado Treino',
            tokens: 0,
            createdAt: Date.now()
        };

        const syncResult = await saveUserProfileWithFallback(cred.user.uid, cred.user, registrationData);
        profileSyncStatus = syncResult.status;
        if (syncResult.status === 'failed') {
            console.error(
                '[Auth] Falha ao salvar o perfil completo e o perfil básico no Firestore:',
                syncResult.recoveryError?.code || syncResult.originalError?.code || 'unknown'
            );
        } else if (syncResult.status === 'recovered') {
            console.warn(
                '[Auth] Perfil básico salvo após falha no perfil completo:',
                syncResult.originalError?.code || 'unknown'
            );
        }

        onAuthLogged(cred.user);

        if (profileSyncStatus === 'recovered') {
            window.showWarningToast?.(
                'Sua conta foi criada, mas alguns dados complementares do cadastro podem precisar ser atualizados.',
                'Cadastro parcialmente sincronizado'
            );
        } else if (profileSyncStatus === 'failed') {
            window.showErrorToast?.(
                'Seu login foi criado, mas o perfil não foi sincronizado. O sistema tentará corrigir isso quando você entrar novamente.',
                'Perfil não sincronizado'
            );
        }
    } catch (e) { document.getElementById('authMsg').textContent = e.message || 'Não foi possível criar a conta.'; }
    finally { window._registeringNewAccount = false; }
}

async function sendPasswordReset() {
    try {
        if (!window.firebaseReady) { throw new Error('Firebase não inicializado'); }
        const email = document.getElementById('resetEmail').value.trim();
        const btn = document.getElementById('resetBtn');
        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            const alertEl = document.getElementById('resetAlert');
            if (alertEl) {
                alertEl.className = 'text-sm px-3 py-2 rounded-md bg-red-50 text-red-700 border border-red-200';
                alertEl.textContent = 'Digite um email válido.';
                alertEl.classList.remove('hidden');
            } else {
                document.getElementById('authMsg').textContent = 'Digite um email válido.';
            }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
        const { sendPasswordResetEmail } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
        await sendPasswordResetEmail(window.firebaseAuth, email);
        const alertEl = document.getElementById('resetAlert');
        if (alertEl) {
            alertEl.className = 'text-sm px-3 py-2 rounded-md bg-green-50 text-green-700 border border-green-200';
            alertEl.textContent = 'Pronto! Enviamos um link de recuperação para seu email.';
            alertEl.classList.remove('hidden');
        } else {
            document.getElementById('authMsg').textContent = 'Enviamos um link de recuperação para seu email. Confira também a caixa de spam.';
        }
        if (btn) { btn.textContent = 'Email enviado'; }
    } catch (e) {
        const msg = (e && e.code) ? String(e.code).replace('auth/', '').replaceAll('-', ' ') : 'Erro ao enviar recuperação.';
        const alertEl = document.getElementById('resetAlert');
        if (alertEl) {
            alertEl.className = 'text-sm px-3 py-2 rounded-md bg-red-50 text-red-700 border border-red-200';
            alertEl.textContent = msg;
            alertEl.classList.remove('hidden');
        } else {
            document.getElementById('authMsg').textContent = msg;
        }
    } finally {
        const btn = document.getElementById('resetBtn');
        if (btn) { btn.disabled = false; }
    }
}

function onAuthLogged(user) {
    const returnToMarketplace = new URLSearchParams(window.location.search).get('marketplaceLogin') === '1';
    // Atualiza lastLogin no Firestore
    try {
        if (window.firebaseReady && window.firebaseDb && user?.uid) {
            (async () => {
                const { doc, setDoc, collection, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
                const ref = doc(collection(window.firebaseDb, 'users'), user.uid);
                await setDoc(ref, { lastLogin: serverTimestamp(), email: user.email || null }, { merge: true });
            })().catch(() => { });
        }
    } catch (_) {/* noop */ }
    try {
        const name = user?.displayName || user?.email || 'Usuário';
        const welcome = document.getElementById('accWelcome');
        if (welcome) welcome.textContent = `Bem-vindo, ${name}!`;
    } catch (_) { }
    window.isLoggedIn = true;
    toggleAccountButtons(true);
    closeLoginModal();
    updateAdminLinkVisibility();
    if (returnToMarketplace) {
        const url = new URL(window.location.href);
        url.searchParams.delete('marketplaceLogin');
        window.history.replaceState({}, '', url);
        window.location.href = 'mercado-da-bala/';
        return;
    }
    // registra lastLogin
    try {
        if (window.firebaseReady && window.firebaseAuth?.currentUser) {
            import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js')
                .then(({ doc, setDoc, collection }) => {
                    const uid = window.firebaseAuth.currentUser.uid;
                    const ref = doc(collection(window.firebaseDb, 'users'), uid);
                    return setDoc(ref, { lastLogin: Date.now() }, { merge: true });
                }).catch(() => { });
        }
    } catch (_) { }
    // Redireciono para o admin se foi solicitado e o usuário tiver permissão
    if (window.postLoginRedirect === 'admin') {
        setTimeout(async () => {
            try {
                const uid = user?.uid || window.firebaseAuth?.currentUser?.uid;
                if (uid) {
                    await loadUserProfile(uid);
                    const role = (window.currentUserProfile?.role || '').toLowerCase();
                    if (['ceo', 'gerente', 'vendedor', 'design', 'socio', 'afiliado', 'staff',
                         'moderador', 'operador', 'suporte'].includes(role)) {
                        window.postLoginRedirect = null;
                        window.location.href = 'admin.html';
                        return;
                    }
                }
                showErrorToast('Acesso ao painel restrito (CEO, Gerente, Vendedor, Design, Sócio, Afiliado ou Staff).', 'Acesso Negado');
                window.postLoginRedirect = null;
            } catch (_) { window.postLoginRedirect = null; }
        }, 100);
    }
    // Redireciono para a aba de Meus Tokens se foi solicitado a partir do agendamento
    if (window.postLoginRedirect === 'myTokens') {
        window.postLoginRedirect = null;
        setTimeout(() => { window.location.href = 'client.html?tab=myTokens'; }, 100);
        return;
    }

    // Sincronização automática removida para evitar reset do saldo
    // setTimeout(async () => {
    //     try {
    //         // Só sincronizar se não há perfil local
    //         if (!window.currentUserProfile || !window.currentUserProfile.tokens) {
    //             await syncUserTokens();
    //         }
    //     } catch (error) {
    //         
    //     }
    // }, 1000);

    // Não abre automaticamente a área do cliente - só quando clicar em MINHA CONTA
    setTimeout(() => resumePendingFreeTrainingInvite(), 350);
}

function toggleAccountButtons(isLogged) {
    const loginDesk = document.getElementById('loginBtnDesktop');
    const accountSectionDesktop = document.getElementById('accountSectionDesktop');
    const loginMob = document.getElementById('loginBtnMobile');
    const accountBtnMobile = document.getElementById('accountBtnMobile');
    const profileAvatarMobile = document.getElementById('profileAvatarMobile');

    // Desktop
    if (loginDesk && accountSectionDesktop) {
        loginDesk.classList.toggle('hidden', isLogged);
        accountSectionDesktop.classList.toggle('hidden', !isLogged);
    }

    // Mobile - mostrar acesso à conta e avatar quando logado
    if (loginMob && profileAvatarMobile) {
        loginMob.classList.toggle('hidden', isLogged);
        profileAvatarMobile.classList.toggle('hidden', !isLogged);
    }

    if (accountBtnMobile) accountBtnMobile.classList.toggle('hidden', !isLogged);

    updateHeaderTokenBadges();
}

// Garantir estado inicial correto dos botões ao carregar a página
document.addEventListener('DOMContentLoaded', () => {
    try {
        const loginDesk = document.getElementById('loginBtnDesktop');
        const accDesk = document.getElementById('accountBtnDesktop');
        const loginMob = document.getElementById('loginBtnMobile');
        const accMob = document.getElementById('accountBtnMobile');
        if (accDesk) accDesk.classList.add('hidden');
        if (accMob) accMob.classList.add('hidden');
        if (profileAvatarMobile) profileAvatarMobile.classList.add('hidden');
        if (loginDesk) loginDesk.classList.remove('hidden');
        if (loginMob) loginMob.classList.remove('hidden');
        updateHeaderTokenBadges();
    } catch (_) { /* noop */ }
});

// Verificar se usuário é admin autorizado
async function checkAdminAccess() {
    

    if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) {
        
        return false;
    }

    const user = window.firebaseAuth.currentUser;
    const authorizedEmails = ['cleitondouglass@gmail.com', 'cleitondouglass123@hotmail.com', 'gilmariofreitas378@gmail.com', 'gilmariofreitas387@gmail.com'];

    

    // Verificar role no Firestore primeiro
    try {
        const uid = user.uid;
        
        

        const { doc, getDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDoc(doc(collection(window.firebaseDb, 'users'), uid));
        if (snap.exists()) {
            const userData = snap.data();
            const role = (userData.role || '').toLowerCase();
            
            

            // Para design e socio, permitir qualquer email (incluindo variações)
            const designVariations = ['design', 'designer', 'desgin', 'desgine'];
            const socioVariations = ['socio', 'sócio'];

            
            
            

            // Verificação adicional para socio com diferentes variações
            const isSocio = role === 'socio' || role === 'sócio' || role.includes('socio') || role.includes('sócio');
            

            if (designVariations.includes(role) || socioVariations.includes(role) || isSocio) {
                
                return true;
            }

            

            // Cargos sem whitelist adicional (segurança garantida pelo login do admin.html)
            if (['ceo', 'gerente', 'staff', 'moderador', 'operador', 'suporte', 'streamer'].includes(role)) {
                return true;
            }
            // Qualquer cargo admin reconhecido tem acesso ao botão
            if (['admin', 'vendedor'].includes(role)) {
                return true;
            }
        }
    } catch (error) {
        
    }

    
    return false;
}

// Mostrar/esconder link ADMIN baseado no acesso
async function updateAdminLinkVisibility() {
   
    const adminLink = document.getElementById('adminLink');
    const adminLinkMobile = document.getElementById('adminLinkMobile');
    if (!adminLink && !adminLinkMobile) {
        
        return;
    }

    const hasAccess = await checkAdminAccess();

    const toggle = (el, show) => {
        if (!el) return;
        if (show) el.classList.remove('hidden');
        else el.classList.add('hidden');
    };
    toggle(adminLink, hasAccess);
    toggle(adminLinkMobile, hasAccess);
    const adminLinkMobileExpanded = document.getElementById('adminLinkMobileExpanded');
    if (adminLinkMobileExpanded) {
        toggle(adminLinkMobileExpanded, hasAccess);
    }
   
}

function requestAdminAccess() {
    // Se já estiver logado, valida papel; senão, abre modal de login e marca redirecionamento
    if (!window.isLoggedIn) {
        window.postLoginRedirect = 'admin';
        openLoginModal();
        return;
    }
    (async () => {
        const hasAccess = await checkAdminAccess();
        if (hasAccess) {
            window.location.href = 'admin.html';
        } else {
            showErrorToast('Acesso ao painel restrito. Apenas administradores autorizados.', 'Acesso Negado');
        }
    })();
}

// Modal de conta removido - agora redireciona para client.html

async function logout() {
    try {
        if (window.firebaseReady) {
            const { signOut } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
            await signOut(window.firebaseAuth);
        }
    } catch (_) { }
    window.currentUserProfile = null;
    window.isLoggedIn = false;
    toggleAccountButtons(false);
    // Modal removido
}

// Funções do modal de conta removidas - agora usa client.html

// Função removida - agora usa client.html

// Função removida - agora usa client.html


// Todas as funções do modal de conta removidas - agora usa client.html
// Mobile menu toggle - Removido, menu agora é sempre visível
// Função mantida para compatibilidade mas não faz nada
function toggleMobileMenu() {
    // Menu mobile agora é sempre visível, não precisa de toggle
}

// Smooth scroll to sections
function scrollToSection(sectionId) {
    document.getElementById(sectionId).scrollIntoView({
        behavior: 'smooth'
    });
}

// Redireciona para a compra/aba Meus Tokens a partir do modal de reserva
function goToTokensFromSchedule() {
    // Se não estiver logado, abre login e, após login, direciona para client.html na aba Meus Tokens
    if (!window.isLoggedIn) {
        window.postLoginRedirect = 'myTokens';
        openLoginModal();
        return;
    }
    // Se já estiver logado, vai direto para a aba Meus Tokens
    window.location.href = 'client.html?tab=myTokens';
}

// Função para abrir modal de compra de tokens (compatibilidade)
function openTokensPurchaseModal() {
    // Redirecionar para a área do cliente na aba de tokens
    if (!window.isLoggedIn) {
        window.postLoginRedirect = 'myTokens';
        openLoginModal();
        return;
    }
    window.location.href = 'client.html?tab=myTokens';
}

// [login removed]

// [login removed]

// Email/senha
// [login removed]

// [login removed]

function showRegisterForm() {
    alert('Formulário de cadastro será implementado. Esta é uma demonstração da interface.');
}

// Alterna botões Login/Minha Conta conforme estado
function refreshAuthButtons() { /* removed */ }

// Abrir modal de cadastro direto (atalho)
function openRegisterModal() { /* removed */ }

// Submissão de cadastro: salva no perfil e persiste
async function submitRegister() { /* removed */ }

// Inicializa header conforme sessão prévia
window.addEventListener('load', () => {
    try {
        initShopCartHook();
        // Aguardar um pouco para garantir que o Firebase esteja carregado
        setTimeout(() => {
            updateAdminLinkVisibility();
        }, 1000);
    } catch (_) { }
});

// ---------------- Área de Associados: cargos, níveis, permissões e tokens ----------------
// Configuração centralizada acessível via window.AssocConfig
window.AssocConfig = {
    roles: {
        GERENTE: 'Gerente',
        CEO: 'Ceo',
        STAFF: 'Staff',
        VENDEDOR: 'Vendedor',
        AFILIADO: 'Afiliado'
    },
    levels: {},
    // Permissões por cargo
    permissionsByRole: {
        Gerente: {
            redeemTokens: true,
            purchaseItems: true,
            accessExclusive: true,
            manageSalesFlow: false
        },
        Ceo: {
            redeemTokens: true,
            purchaseItems: true,
            accessExclusive: true,
            manageSalesFlow: true
        },
        Staff: {
            redeemTokens: true,
            purchaseItems: true,
            accessExclusive: true,
            manageSalesFlow: false
        },
        Vendedor: {
            redeemTokens: false,
            purchaseItems: false,
            accessExclusive: false,
            manageSalesFlow: false,
            salesAndChat: true
        },
        Afiliado: {
            redeemTokens: false,
            purchaseItems: true,
            accessExclusive: false,
            manageSalesFlow: false,
            viewCommissions: true,
            viewSales: true
        }
    },
    // Regras de valor dos tokens (BRL -> tipo de vaga)
    tokenPricingBRL: [
        { amount: 1.00, benefit: '1 vaga XTreino Freitas', key: 'xtreino-tokens' },
        { amount: 3.00, benefit: '1 vaga XTreino Modo Liga', key: 'modo-liga' },
        { amount: 3.50, benefit: '1 vaga Semanal Freitas', key: 'semanal-freitas' },
        { amount: 5.00, benefit: '1 vaga Campeonato Freitas', key: 'camp-freitas' }
    ]
};

// Estado local do usuário autenticado (perfil minimalista)
window.currentUserProfile = null;
window.isLoggedIn = false;

// Verifica se há usuário logado ao carregar a página
document.addEventListener('DOMContentLoaded', function () {
    captureAffiliateRefFromUrl();
    // Aguarda o Firebase estar pronto
    const checkFirebaseReady = () => {
        if (window.firebaseReady) {
            checkAuthState();
            // Tenta sincronizar dados offline quando Firebase estiver pronto
            syncOfflineData();
            // Trata retorno do Mercado Pago e atualiza vagas
            try {
                const sp = new URLSearchParams(location.search);

                // Parâmetros reais enviados pelo Mercado Pago no redirect de volta
                const mpCollectionStatus = sp.get('collection_status'); // "approved" | "rejected" | "pending"
                const mpPaymentStatus    = sp.get('status');            // "approved" | "rejected" | "pending"
                const mpExternalRef      = sp.get('external_reference');
                const mpPreferenceId     = sp.get('preference_id') || sp.get('preference-id');

                const mpApproved = mpCollectionStatus === 'approved' || mpPaymentStatus === 'approved';
                const mpRejected = mpCollectionStatus === 'rejected'  || mpPaymentStatus === 'rejected';
                const mpPending  = mpCollectionStatus === 'pending'   || mpPaymentStatus === 'pending';

                // Evidência de pagamento pendente em sessão (usuário voltou sem passar pelos params do MP)
                // localStorage como fallback se sessionStorage foi limpo (aba fechada, outro dispositivo, etc.)
                const _lsRaw = (() => { try { return JSON.parse(localStorage.getItem('_pendingPagamento') || 'null'); } catch(_){return null;} })();
                const _lsRef = (_lsRaw && (Date.now() - (_lsRaw.ts||0)) < 7200000) ? _lsRaw.ref : null;
                const storedRef = sessionStorage.getItem('lastExternalRef') || _lsRef;

                if (mpApproved && mpExternalRef) {
                    // ✅ Retorno direto do MP com pagamento aprovado — processar imediatamente
                    history.replaceState({}, document.title, location.pathname);
                    if (mpExternalRef !== storedRef) {
                        try { sessionStorage.setItem('lastExternalRef', mpExternalRef); } catch (_) {}
                    }
                    processSuccessfulPayment(mpExternalRef);

                } else if (mpRejected && mpExternalRef) {
                    // ❌ Pagamento rejeitado
                    history.replaceState({}, document.title, location.pathname);
                    openPaymentConfirmModal('Pagamento Rejeitado', 'Seu pagamento foi rejeitado pelo Mercado Pago. Tente novamente ou use outro cartão.');

                } else if ((mpPending || mpPreferenceId) && (mpExternalRef || storedRef)) {
                    // ⏳ Pagamento pendente — verificar via Netlify function com polling
                    history.replaceState({}, document.title, location.pathname);
                    const refToCheck = mpExternalRef || storedRef;
                    if (refToCheck !== storedRef) {
                        try { sessionStorage.setItem('lastExternalRef', refToCheck); } catch (_) {}
                    }
                    checkPaymentStatus(mpPreferenceId || refToCheck);

                } else if (storedRef && !mpCollectionStatus && !mpPaymentStatus) {
                    // 🔄 Usuário voltou ao site manualmente (sem params do MP) mas havia uma sessão de pagamento
                    // Verificar via Netlify function se o pagamento foi aprovado
                    checkPaymentStatus(storedRef);

                } else if (!storedRef && !mpCollectionStatus && !mpPaymentStatus) {
                    // Sem evidência nenhuma — limpar e ignorar
                    sessionStorage.removeItem('lastExternalRef');
                    sessionStorage.removeItem('lastRegId');
                    sessionStorage.removeItem('lastRegIds');
                    sessionStorage.removeItem('lastRegInfo');
                }
            } catch (_) { }
        } else {
            setTimeout(checkFirebaseReady, 100);
        }
    };
    checkFirebaseReady();
});


// Função para sincronizar dados offline quando a conexão voltar
async function syncOfflineData() {
    try {
        if (!window.firebaseAuth?.currentUser) return;

        const uid = window.firebaseAuth.currentUser.uid;
        const localProfile = localStorage.getItem(`userProfile_${uid}`);

        if (localProfile && window.firebaseReady) {
            const profile = JSON.parse(localProfile);
            const { doc, setDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ref = doc(collection(window.firebaseDb, 'users'), uid);
            await setDoc(ref, profile, { merge: true });
            
        }
    } catch (e) {
        
    }
}

async function checkAuthState() {
    try {
        if (window.firebaseReady && window.firebaseAuth) {
            const { onAuthStateChanged } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
            onAuthStateChanged(window.firebaseAuth, (user) => {
                window.currentUser = user || null;
                if (user) {
                    // Usuário está logado
                    window.isLoggedIn = true;
                    toggleAccountButtons(true);
                    // Carrega perfil do usuário
                    loadUserProfile(user.uid);
                    updateAdminLinkVisibility();
                } else {
                    // Usuário não está logado
                    window.isLoggedIn = false;
                    window.currentUserProfile = null;
                    // Unsubscribe profile listener if exists
                    if (window._userProfileUnsubscribe && typeof window._userProfileUnsubscribe === 'function') {
                        try { window._userProfileUnsubscribe(); } catch (_) { }
                        window._userProfileUnsubscribe = null;
                    }
                    toggleAccountButtons(false);
                    updateAdminLinkVisibility();
                }
            });
        }
    } catch (e) {
        
    }
}

async function saveUserProfileRecord(uid, authUser, registrationData = {}) {
    if (!window.firebaseReady || !window.firebaseDb) {
        throw new Error('Firestore não está pronto para salvar o perfil.');
    }

    const [firestore, profileSync] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
        import('./js/user-profile-sync.mjs')
    ]);
    return profileSync.writeUserProfileRecord({
        uid,
        authUser,
        registrationData,
        db: window.firebaseDb,
        firestore
    });
}

async function saveUserProfileWithFallback(uid, authUser, registrationData = {}) {
    if (!window.firebaseReady || !window.firebaseDb) {
        return { status: 'failed', originalError: new Error('Firestore não está pronto para salvar o perfil.') };
    }

    try {
        const [firestore, profileSync] = await Promise.all([
            import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
            import('./js/user-profile-sync.mjs')
        ]);
        return await profileSync.writeUserProfileWithFallback({
            uid,
            authUser,
            registrationData,
            db: window.firebaseDb,
            firestore
        });
    } catch (error) {
        return { status: 'failed', originalError: error };
    }
}

function ensureMissingUserProfileRecord(uid, authUser, { allowDuringRegistration = false, registrationData = {} } = {}) {
    if (!uid || !authUser || authUser.uid !== uid) return Promise.resolve(false);
    if (window._registeringNewAccount && !allowDuringRegistration) return Promise.resolve(false);

    const attempts = window._userProfileSeedAttempts || (window._userProfileSeedAttempts = new Map());
    if (attempts.has(uid)) return attempts.get(uid);

    const attempt = saveUserProfileRecord(uid, authUser, registrationData)
        .then(() => true)
        .catch(error => {
            console.error('[Auth] Falha ao sincronizar perfil ausente no Firestore:', error?.code || 'unknown');
            return false;
        })
        .finally(() => {
            if (attempts.get(uid) === attempt) attempts.delete(uid);
        });

    attempts.set(uid, attempt);
    return attempt;
}

async function loadUserProfile(uid) {
    try {
        // Sempre priorizar Firestore: usar listener onSnapshot para receber atualizações em tempo real
        // Isso garante que créditos de tokens aplicados pelo webhook apareçam imediatamente
        if (window._userProfileUnsubscribe && typeof window._userProfileUnsubscribe === 'function') {
            try { window._userProfileUnsubscribe(); } catch (_) { }
            window._userProfileUnsubscribe = null;
        }
        if (window.firebaseReady) {
            const [firestore, profileSync] = await Promise.all([
                import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js'),
                import('./js/user-profile-sync.mjs')
            ]);
            const { doc, collection, onSnapshot } = firestore;
            const ref = doc(collection(window.firebaseDb, 'users'), uid);
            // onSnapshot will call immediately with current data and on further updates
            window._userProfileUnsubscribe = onSnapshot(ref, (snap) => {
                if (profileSync.hasUserProfileDocument(snap)) {
                    window.currentUserProfile = snap.data() || {};
                } else {
                    // Exibir um perfil básico e persistir um documento para que
                    // o usuário também apareça nas telas administrativas.
                    const authUser = window.firebaseAuth?.currentUser;
                    window.currentUserProfile = {
                        uid: uid,
                        email: authUser?.email || '',
                        name: authUser?.displayName || authUser?.email?.split('@')[0] || 'Usuário',
                        tokens: 0,
                        role: 'Usuario',
                        level: 'Associado Treino'
                    };

                    if (authUser?.uid === uid && !window._registeringNewAccount) {
                        ensureMissingUserProfileRecord(uid, authUser).then(saved => {
                            if (!saved && window.firebaseAuth?.currentUser?.uid === uid) {
                                window.showWarningToast?.(
                                    'Seu login está ativo, mas o perfil ainda não foi sincronizado. Atualize a página para tentar novamente.',
                                    'Perfil pendente'
                                );
                            }
                        });
                    }
                }
                updateHeaderTokenBadges();
            }, (err) => {
                console.error('[Auth] Não foi possível ler o perfil no Firestore:', err?.code || 'unknown');
            });
        } else {
            // Fallback: cria perfil básico se Firebase não estiver pronto (em memória)
            window.currentUserProfile = {
                uid: uid,
                email: window.firebaseAuth.currentUser?.email || '',
                name: window.firebaseAuth.currentUser?.displayName || 'Usuário',
                tokens: 0,
                role: 'Usuario',
                level: 'Associado Treino'
            };
            
        }
    } catch (e) {
        
        // Fallback final: perfil básico
        window.currentUserProfile = {
            uid: uid,
            email: window.firebaseAuth.currentUser.email,
            name: window.firebaseAuth.currentUser.displayName || 'Usuário',
            tokens: 0,
            role: 'Usuario',
            level: 'Associado Treino'
        };
    }
    updateHeaderTokenBadges();
}

// Atualiza o badge de tokens no header (desktop e mobile)
function updateHeaderTokenBadges() {
    try {
        const isLogged = !!(window.isLoggedIn && window.currentUserProfile);
        const bal = isLogged ? Math.round(getTokenBalance()) : 0;
        const d = document.getElementById('tokenBadgeDesktop');
        const m = document.getElementById('tokenBadgeMobile');
        if (d) { d.classList.toggle('hidden', !isLogged); d.textContent = `💎 ${bal}`; }
        if (m) { m.classList.toggle('hidden', !isLogged); m.textContent = `💎 ${bal}`; }

        // Atualizar foto de perfil no header
        updateHeaderProfilePhoto();
    } catch (_) { }
}

// Atualiza a foto de perfil no header
function updateHeaderProfilePhoto() {
    try {
        const isLogged = !!(window.isLoggedIn && window.currentUserProfile);
        const profile = window.currentUserProfile;

        if (!isLogged || !profile) {
            // Esconder seções de conta
            const accountSectionDesktop = document.getElementById('accountSectionDesktop');
            const accountBtnMobile = document.getElementById('accountBtnMobile');
            const profileAvatarMobile = document.getElementById('profileAvatarMobile');
            if (accountSectionDesktop) accountSectionDesktop.classList.add('hidden');
            if (accountBtnMobile) accountBtnMobile.classList.add('hidden');
            if (profileAvatarMobile) profileAvatarMobile.classList.add('hidden');
            return;
        }

        // Mostrar seções de conta no desktop e botão + avatar no mobile.
        const accountSectionDesktop = document.getElementById('accountSectionDesktop');
        const accountBtnMobile = document.getElementById('accountBtnMobile');
        const profileAvatarMobile = document.getElementById('profileAvatarMobile');
        if (accountSectionDesktop) accountSectionDesktop.classList.remove('hidden');
        if (accountBtnMobile) accountBtnMobile.classList.remove('hidden');
        if (profileAvatarMobile) profileAvatarMobile.classList.remove('hidden');

        // Garantir que o botão desktop também está visível
        const accountBtnDesktop = document.getElementById('accountBtnDesktop');
        if (accountBtnDesktop) accountBtnDesktop.classList.remove('hidden');

        // Obter nome para iniciais
        const name = profile.name || window.firebaseAuth?.currentUser?.displayName || window.firebaseAuth?.currentUser?.email?.split('@')[0] || 'Usuário';
        const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'U';

        // Obter foto de perfil
        const photoURL = profile.photoURL || profile.photoUrl || '';

        // Desktop
        const avatarImageDesktop = document.getElementById('profileAvatarImageDesktop');
        const avatarInitialsDesktop = document.getElementById('profileAvatarInitialsDesktop');
        if (avatarImageDesktop && avatarInitialsDesktop) {
            if (photoURL && photoURL.trim() !== '') {
                avatarImageDesktop.src = photoURL;
                avatarImageDesktop.onload = function () {
                    avatarImageDesktop.classList.remove('hidden');
                    avatarInitialsDesktop.classList.add('hidden');
                };
                avatarImageDesktop.onerror = function () {
                    // Se a imagem falhar ao carregar, mostrar iniciais
                    avatarInitialsDesktop.textContent = initials;
                    avatarImageDesktop.classList.add('hidden');
                    avatarInitialsDesktop.classList.remove('hidden');
                };
                // Se já estiver carregada
                if (avatarImageDesktop.complete && avatarImageDesktop.naturalHeight !== 0) {
                    avatarImageDesktop.classList.remove('hidden');
                    avatarInitialsDesktop.classList.add('hidden');
                }
            } else {
                avatarInitialsDesktop.textContent = initials;
                avatarImageDesktop.classList.add('hidden');
                avatarInitialsDesktop.classList.remove('hidden');
            }
        }

        // Mobile
        const avatarImageMobile = document.getElementById('profileAvatarImageMobile');
        const avatarInitialsMobile = document.getElementById('profileAvatarInitialsMobile');
        if (avatarImageMobile && avatarInitialsMobile) {
            if (photoURL && photoURL.trim() !== '') {
                avatarImageMobile.src = photoURL;
                avatarImageMobile.onload = function () {
                    avatarImageMobile.classList.remove('hidden');
                    avatarInitialsMobile.classList.add('hidden');
                };
                avatarImageMobile.onerror = function () {
                    // Se a imagem falhar ao carregar, mostrar iniciais
                    avatarInitialsMobile.textContent = initials;
                    avatarImageMobile.classList.add('hidden');
                    avatarInitialsMobile.classList.remove('hidden');
                };
                // Se já estiver carregada
                if (avatarImageMobile.complete && avatarImageMobile.naturalHeight !== 0) {
                    avatarImageMobile.classList.remove('hidden');
                    avatarInitialsMobile.classList.add('hidden');
                }
            } else {
                avatarInitialsMobile.textContent = initials;
                avatarImageMobile.classList.add('hidden');
                avatarInitialsMobile.classList.remove('hidden');
            }
        }
    } catch (error) {
        
    }
}

// Helpers de permissão
function hasPermission(permission) {
    const profile = window.currentUserProfile;
    if (!profile) return false;
    const role = profile.role || 'Vendedor';
    const perms = window.AssocConfig.permissionsByRole[role] || {};
    return !!perms[permission];
}

function updateUIForPermissions() {
    const isAdmin = hasPermission('admin_tokens');
    const adminPanel = document.getElementById('accTokensAdmin');
    const historyPanel = document.getElementById('accTokensHistory');

    if (adminPanel) {
        adminPanel.classList.toggle('hidden', !isAdmin);
    }
    if (historyPanel) {
        historyPanel.classList.toggle('hidden', !isAdmin);
        if (isAdmin) {
            loadTokenHistory();
        }
    }

    // Outras permissões podem ser aplicadas aqui
    const canViewSales = hasPermission('view_sales');
    const salesElements = document.querySelectorAll('[data-permission="view_sales"]');
    salesElements.forEach(el => el.style.display = canViewSales ? 'block' : 'none');
}

function loadTokenHistory() {
    const container = document.getElementById('tokenHistoryList');
    if (!container) return;

    if (!window.tokenHistory || window.tokenHistory.length === 0) {
        container.innerHTML = '<div class="text-gray-400">Nenhum histórico encontrado</div>';
        return;
    }

    const history = window.tokenHistory.slice(-10).reverse(); // Últimos 10, mais recentes primeiro
    container.innerHTML = history.map(log => {
        const date = new Date(log.timestamp).toLocaleString('pt-BR');
        const action = log.action === 'add' ? 'Adicionado' : 'Removido';
        const color = log.action === 'add' ? 'text-green-600' : 'text-red-600';
        return `<div class="flex justify-between ${color}">
            <span>${action} ${log.amount} token(s)</span>
            <span class="text-gray-400">${date}</span>
        </div>`;
    }).join('');
}

// Helpers de token (saldo simples em perfil.tokens, número decimal em BRL)
function getTokenBalance() {
    const balance = Number(window.currentUserProfile?.tokens || 0);
    console.log('🔍 Token balance check:', {
        profile: window.currentUserProfile,
        tokens: window.currentUserProfile?.tokens,
        balance
    });
    return balance;
}
// Validar se pode gastar tokens
function canSpendTokens(amountBRL) {
    try {
        // Verificar se usuário está autenticado e perfil carregado
        if (!window.firebaseAuth?.currentUser) return false;
        if (!window.currentUserProfile) return false;

        const balance = Number(window.currentUserProfile.tokens || 0);
        const amount = Number(amountBRL || 0);

        if (isNaN(amount) || amount <= 0) return false;
        if (isNaN(balance) || balance < 0) return false;

        const canSpend = balance >= amount;
        
        return canSpend;
    } catch (error) {
        
        return false;
    }
}

// Debitar tokens localmente (retorna novo saldo)
function spendTokensSync(amountBRL) {
    const amt = Number(amountBRL || 0);
    if (isNaN(amt) || amt <= 0) throw new Error('TOKEN_005');
    if (!window.currentUserProfile) throw new Error('AUTH_001');

    const currentBalance = Number(window.currentUserProfile.tokens || 0);
    if (currentBalance < amt) throw new Error('TOKEN_001');

    const newBalance = Number((currentBalance - amt).toFixed(2));
    if (newBalance < 0) throw new Error('TOKEN_005');

    window.currentUserProfile.tokens = newBalance;
    try { localStorage.setItem('assoc_profile', JSON.stringify(window.currentUserProfile)); } catch (_) { }
    
    return newBalance;
}


// Debitar tokens e persistir no Firestore (Versão Segura com Rollback)
async function spendTokens(amountBRL) {
    const amt = Number(amountBRL || 0);
    // Guarda o saldo original
    const originalBalance = Number(window.currentUserProfile?.tokens || 0);

    try {
        
        
        if (isNaN(amt) || amt <= 0) { showErrorToast('Valor inválido', 'TOKEN_005'); return false; }
        if (!window.firebaseAuth?.currentUser) { showErrorToast('Faça login novamente', 'AUTH_001'); return false; }
        
        // Verificação visual imediata
        if (!canSpendTokens(amt)) { showErrorToast('Saldo insuficiente', 'TOKEN_001'); return false; }

        // 1. Debita Localmente (Visual Rápido)
        const newBalance = spendTokensSync(amt);
        updateHeaderTokenBadges(); 

        // 2. Persiste no Banco
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const userRef = doc(window.firebaseDb, 'users', window.firebaseAuth.currentUser.uid);
        
        await updateDoc(userRef, { tokens: newBalance });
        
        return true;

    } catch (error) {
        
        
        // --- ROLLBACK (Devolve o token visualmente) ---
        
        if (window.currentUserProfile) {
            window.currentUserProfile.tokens = originalBalance;
            try { localStorage.setItem('assoc_profile', JSON.stringify(window.currentUserProfile)); } catch(_) {}
            updateHeaderTokenBadges(); 
        }
        // ----------------------------------------------

        alert('Erro de conexão ao usar seus tokens. Seu saldo foi restaurado. Por favor, tente novamente.');
        return false;
    }
}

function grantTokens(amountBRL) {
    const amt = Number(amountBRL || 0);
    window.currentUserProfile = window.currentUserProfile || {};
    window.currentUserProfile.tokens = Number(((window.currentUserProfile.tokens || 0) + amt).toFixed(2));
    persistUserProfile(window.currentUserProfile);
}

// Função para sincronizar tokens do usuário
async function syncUserTokens() {
    try {
        if (!window.firebaseAuth || !window.firebaseAuth.currentUser) return;

        const { doc, getDoc, setDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const userRef = doc(collection(window.firebaseDb, 'users'), window.firebaseAuth.currentUser.uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
            const userData = userSnap.data();
            const currentTokens = userData.tokens || 0;

            // Só atualizar se o perfil local não existe ou se os tokens do Firestore são significativamente maiores
            // (isso evita sobrescrever tokens que foram gastos recentemente)
            window.currentUserProfile = window.currentUserProfile || {};
            const localTokens = window.currentUserProfile.tokens || 0;

            if (localTokens === 0 || currentTokens > localTokens + 5) {
                window.currentUserProfile.tokens = currentTokens;
                
            }

            // Dar token inicial apenas se o usuário realmente não tem tokens (não é 0, mas undefined/null)
            if (window.currentUserProfile.tokens === undefined || window.currentUserProfile.tokens === null) {
                await setDoc(userRef, { tokens: 1 }, { merge: true });
                window.currentUserProfile.tokens = 1;
                
            }

            // Atualizar localStorage também
            localStorage.setItem('assoc_profile', JSON.stringify(window.currentUserProfile));

            

            // Atualizar interface
            renderClientArea();
            updateHeaderTokenBadges();
        }
    } catch (error) {
        
    }
}

// Persistência de perfil: Firestore quando possível; fallback localStorage
async function ensureUserProfile(user) {
    const baseProfile = {
        uid: user?.uid || null,
        name: user?.displayName || '',
        email: user?.email || '',
        phone: '',
        nickname: '',
        teamName: '',
        orgName: '',
        age: '',
        role: 'Usuario', // uma nova conta não recebe permissões de vendedor
        level: undefined,
        tokens: 0
    };
    try {
        const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
        const isNetlify = /netlify\.app$/i.test(location.hostname);
        // Sempre tentar Firestore quando disponível e com usuário logado
        if (window.firebaseReady && user?.uid) {
            const { doc, getDoc, setDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ref = doc(collection(window.firebaseDb, 'users'), user.uid);
            const snap = await getDoc(ref);
            if (!snap.exists()) {
                await setDoc(ref, baseProfile);
                window.currentUserProfile = baseProfile;
                
            } else {
                const data = snap.data();
                window.currentUserProfile = { ...baseProfile, ...data };
                
            }
        } else {
            // Sem Firebase: usa somente base em memória (não persiste em localStorage)
            window.currentUserProfile = baseProfile;
            
        }

        // Sincronização automática removida para evitar reset do saldo
        // if (window.firebaseReady && !isLocal && !isNetlify && user?.uid) {
        //     await syncUserTokens();
        // }
    } catch (err) {
        // Tratamento de erro com código padronizado
        if (err.message && err.message.includes('permission')) {
            logError('AUTH_005', 'AUTH_005');
        } else if (err.message && err.message.includes('network') || err.message && err.message.includes('fetch')) {
            logError('SYS_003', 'SYS_003');
        } else {
            logError(err, 'AUTH_005');
        }
        
        window.currentUserProfile = baseProfile;
    }
}

async function persistUserProfile(profile) {
    try {
        

        // Garantir UID presente
        if (!profile.uid && window.firebaseAuth && window.firebaseAuth.currentUser) {
            profile.uid = window.firebaseAuth.currentUser.uid;
        }
        // Normalizar tokens
        if (profile.tokens === undefined || profile.tokens === null) {
            profile.tokens = 0;
        }

        if (window.firebaseReady && profile?.uid) {
            const { doc, setDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ref = doc(collection(window.firebaseDb, 'users'), profile.uid);
            await setDoc(ref, profile, { merge: true });
            
        } else {
            
        }
    } catch (error) {
        // Tratamento de erro com código padronizado
        if (error.message && error.message.includes('permission')) {
            logError('SYS_004', 'SYS_004');
        } else {
            logError(error, 'SYS_005');
        }
        
    }
}

// Client Area Functions
function openClientArea() {
    document.getElementById('clientAreaModal').classList.remove('hidden');
    try { renderClientArea(); } catch (_) { }
    if (window.innerWidth <= 767) document.body.classList.add('modal-open-mobile');
}

function closeClientArea() { /* removed - client area não existe mais */ }

// Renderiza informações dinâmicas do cliente (nome, tokens, etc.)
function renderClientArea() {
    const p = window.currentUserProfile || {};
    const nameEl = document.querySelector('#clientAreaModal p.text-gray-300');
    if (nameEl) nameEl.textContent = `Bem-vindo, ${p.name || p.email || 'Usuário'}!`;
    // Overview: cards numéricos (usa saldo de tokens real)
    const overviewTokens = document.querySelector('#overviewTab .bg-blue-matte.bg-opacity-20:nth-child(3) h3');
    if (overviewTokens) overviewTokens.textContent = String(Math.round(getTokenBalance()));
    // Tokens Tab: saldo
    const tokensTab = document.querySelector('#tokensTab .bg-blue-matte.bg-opacity-20 h3');
    if (tokensTab) tokensTab.textContent = String(Math.round(getTokenBalance()));
    // Habilitar/Desabilitar botão de tokens no card
    const assocBtn = document.getElementById('assocTokensBtn');
    if (assocBtn) {
        const hasTokens = p && p.tokens && p.tokens > 0;
        assocBtn.disabled = !hasTokens;
        assocBtn.classList.toggle('opacity-60', !hasTokens);
        assocBtn.textContent = hasTokens ? 'USAR 1 TOKEN' : 'COMPRAR TOKENS';

        // Adicionar evento de clique se não existir
        if (!assocBtn.hasAttribute('data-listener-added')) {
            assocBtn.addEventListener('click', function () {
                if (hasTokens) {
                    openScheduleModal('xtreino-tokens');
                } else {
                    // Redirecionar para área do cliente para comprar tokens
                    window.location.href = 'client.html?tab=myTokens';
                }
            });
            assocBtn.setAttribute('data-listener-added', 'true');
        }
    }
}

function showClientTab(tabName) {
    // Hide all tabs
    document.querySelectorAll('.client-tab-content').forEach(tab => {
        tab.classList.add('hidden');
    });

    // Remove active class from all tab buttons
    document.querySelectorAll('.client-tab').forEach(btn => {
        btn.classList.remove('active', 'border-blue-matte', 'text-blue-matte');
        btn.classList.add('border-transparent', 'text-gray-400');
    });

    // Show selected tab
    document.getElementById(tabName + 'Tab').classList.remove('hidden');

    // Add active class to clicked button
    event.target.classList.add('active', 'border-blue-matte', 'text-blue-matte');
    event.target.classList.remove('border-transparent', 'text-gray-400');
    // atualizar dados dinâmicos ao trocar de aba
    if (tabName === 'overview' || tabName === 'tokens') {
        try { renderClientArea(); } catch (_) { }
    } else if (tabName === 'profile') {
        try { loadProfileData(); } catch (_) { }
    } else if (tabName === 'orders') {
        try { loadOrders(); } catch (_) { }
    } else if (tabName === 'products') {
        try { loadProducts(); } catch (_) { }
    }
}

function downloadFile(fileType) {
    // Direciona o usuário para a área de cliente, onde os downloads reais
    // consultam os pedidos e liberam arquivos via Netlify Function.
    try {
        const url = new URL('client.html', window.location.origin);
        url.searchParams.set('tab', 'products');
        window.location.href = url.toString();
    } catch (_) {
        window.location.href = 'client.html?tab=products';
    }
}

function viewOnline(contentType) {
    alert('Abrindo conteúdo online...\n\nEm uma implementação real, isso abriria uma nova aba com o conteúdo exclusivo.');
}

function scheduleTraining(trainingType) {
    const trainings = {
        'aim': { label: 'Aim Training', cost: 1.00 },
        'strategy': { label: 'Estratégia', cost: 2.00 },
        'mental': { label: 'Mentalidade', cost: 1.00 }
    };
    const t = trainings[trainingType];
    if (!t) return;
    if (!canSpendTokens(t.cost)) {
        showErrorToast(`Saldo insuficiente. Você precisa de ${t.cost.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em tokens.`, 'Saldo Insuficiente');
        return;
    }
    if (confirm(`Confirmar uso de ${t.cost.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em tokens para ${t.label}?`)) {
        spendTokens(t.cost);
        renderClientArea();
        showSuccessToast('Token resgatado! Nossa equipe entrará em contato para agendar.', 'Sucesso');
    }
}

function handleContactForm(event) {
    event.preventDefault();
    const form = event.target;
    // Honeypot simples: se preenchido, descarta
    const botField = form.querySelector('input[name="website"]');
    if (botField && botField.value) {
        form.reset();
        return;
    }
    const nome = form.querySelector('input[type="text"]').value;
    const email = form.querySelector('input[type="email"]').value;
    const assunto = form.querySelector('select').value;
    const mensagem = form.querySelector('textarea').value;

    // Se Firestore estiver configurado, salvar
    if (window.firebaseReady) {
        (async () => {
            try {
                const { collection, addDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
                await addDoc(collection(window.firebaseDb, 'contatos'), {
                    nome,
                    email,
                    assunto,
                    mensagem,
                    criadoEm: serverTimestamp()
                });
                showSuccessToast('Mensagem enviada com sucesso!', 'Sucesso');
                form.reset();
            } catch (err) {
                
                showErrorToast('Não foi possível enviar agora. Tente novamente mais tarde.', 'Erro');
            }
        })();
    } else {
        alert('Mensagem enviada com sucesso!\n\n(Offline: configure o Firebase para salvar no banco)');
        form.reset();
    }
}

// Purchase modal functions
let currentProduct = null;
let appliedCoupon = null;
let appliedScheduleCoupon = null;
let originalPrice = 0;
let scheduleOriginalTotal = 0;

async function waitForFirebase(maxMs = 8000) {
    const start = Date.now();
    while (!window.firebaseReady && Date.now() - start < maxMs) {
        await new Promise(r => setTimeout(r, 150));
    }
    return !!window.firebaseReady;
}

const products = {
    // 'passe-booyah': { name: 'Passe de Elite', price: 'R$ 11,00', description: 'Passe de Elite para desbloqueio de recompensas, trajes e itens no jogo' },
    // 'aim-training': { name: 'XTreino - Aim Training', price: 'R$ 49,90', description: 'Sessão de 2 horas de treinamento' },
    // 'estrategia': { name: 'XTreino - Estratégia', price: 'R$ 79,90', description: 'Sessão de 3 horas de treinamento' },
    // 'mentalidade': { name: 'XTreino - Mentalidade', price: 'R$ 39,90', description: 'Sessão de 1.5 horas de treinamento' },
    // 'camisa': { name: 'Camisa Oficial Org Freitas', price: 'R$ 89,90', description: 'Camisa de manga curta com design exclusivo da Org Freitas' },
    // 'planilhas': { name: 'Planilha de Análise de Times', price: 'R$ 19,00', description: 'Planilha para Coach e Analista com análise detalhada de jogadores' },
    // 'imagens': { name: 'Imagens Aéreas', price: 'R$ 2,00', description: 'Mapas do Free Fire com visão aérea para estudo de calls e estratégias' },
    // 'sensibilidades': { name: 'Sensibilidade no Free Fire', price: 'R$ 8,00', description: 'Passo a passo para configurar sensibilidade Android, PC e iOS' },
    // Eventos e Reservas (cupom ADMFALL = 5% off)
    'evt-xtreino-tokens': { name: 'XTreino Freitas', price: 'R$ 1,00', description: '1 token — 10 horários diários (14h-23h) — Misto | Squad | 2 quedas' },
    'evt-modo-liga': { name: 'XTreino Modo Liga', price: 'R$ 3,00', description: '4 horários (14h, 15h, 17h, 18h) — 15 slots — Transmissão ao vivo' },
    'evt-camp-freitas': { name: 'Campeonato Freitas Season¹', price: 'R$ 8,00', description: 'Horários: 19h - 20h - 21h - 22h - 23h — Modalidade: Misto | Squad | 2 quedas por fase — Premiação R$ 4.000,00 + Troféu. Funcionamento: Segunda a Sexta-feira. Promoção: R$ 8,00 (antes R$ 10,00).' },
    'evt-semanal-freitas': { name: 'Semanal Freitas', price: 'R$ 3,50', description: '3 fases (20h, 21h, 22h) — Premiação R$ 65,00 — Termina no mesmo dia' }
};

const imgMap = {
    // 'sensibilidades': { image: 'assets/images/products/SENSIBILIDADE ORG FREITAS FORMATO YOUTUBE.png' },
    // 'imagens': { image: 'assets/images/products/IMAGENS AÉREAS ORG FREITAS FORMATO YOUTUBE.png' },
    // 'planilhas': { image: 'assets/images/products/PLANILHAS ORG FREITAS FORMATO YOUTUBE.png' },
    // 'passe-booyah': { image: 'assets/images/products/PASSE ORG FREITAS FEED.png' },
    // 'camisa': { image: 'assets/images/products/MANTO ORG FREITAS FORMATO YOUTUBE.png' },

    // imagens dos eventos (JPGs no projeto)
    'evt-xtreino-gratuito': { image: 'assets/images/events/XTREINO TOKENS.jpeg' },
    'evt-modo-liga': { image: 'assets/images/events/Modo Liga.jpeg' },
    'evt-camp-freitas': { image: 'assets/images/events/CAMP.jpeg' },
    'evt-semanal-freitas': { image: 'assets/images/events/SEMANAL FREITAS.jpg' }
};

function openPurchaseModal(productId) {
    if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) {
        showToast('Faça login para comprar produtos.', 3000);
        openLoginModal();
        return;
    }
    showProductModal(productId);
}

function showProductModal(productId) {
    currentProduct = productId;
    const product = products[productId];
    if (!product) return;

    // Adicionar classe para esconder botões flutuantes no mobile
    document.body.classList.add('modal-open');
    const detailsMap = {
        'sensibilidades': {
            desc: '💚 SENSIBILIDADE NO FREE FIRE\n\n📱 ITEM: Sensibilidade ANDROID | PC | IOS\n\n📋 SOBRE O PRODUTO:\nPasso a passo de como configurar e ajustar a sensibilidade no Free Fire e no próprio dispositivo.\n\n✅ BENEFÍCIOS OFERECIDOS:\n• Precisão\n• Estabilidade\n• Cursor secreto\n\n🔧 DETALHES:\nAtualizações que se adaptam a cada temporada e vídeo explicativo de como usar.',
            options: null
        },
        'imagens': {
            desc: '💚 IMAGENS AÉREAS\n\n🗺️ ITEM: Mapas do Free Fire com visão aérea\n\n📋 SOBRE O PRODUTO:\nImagens aéreas dos seguintes Mapas: Bermuda | Purgatório | Kalahari | Nova Terra | Solara. Obtenha a visão aérea dos mais diversos locais do jogo em seus respectivos Mapas.\n\n✅ BENEFÍCIOS OFERECIDOS:\n• Visão privilegiada para estudo de calls\n• Formação de rush\n• Marcação e rotação\n• Conhecimento do local\n• Montagem de estratégias\n\n🔧 DETALHES:\nOferecemos até 5 Mapas para estudos, cada um com no mínimo 20 imagens aéreas.',
            options: ['Bermuda', 'Purgatório', 'Kalahari', 'Nova Terra', 'Solara']
        },
        'planilhas': {
            desc: '💚 PLANILHA DE ANÁLISE DE TIMES PARA COACH E ANALISTA\n\n📊 ITEM: Planilha para Coach e Analista\n\n📋 SOBRE O PRODUTO:\nPlanilha desenvolvida para estudo e aprimoramento de Times, com detalhes de cada player em suas respectivas partidas, bem como os mapas e Eventos jogados diariamente.\n\n✅ BENEFÍCIOS OFERECIDOS:\n• Cálculo de cada partida de até 8 integrantes\n• Pontuação total, abates, taxa de abates\n• Tempo de sobrevivência, média de sobrevivência\n• Assistências, danos e quedas jogadas no dia\n\n🔧 DETALHES:\nObserve o desempenho de até 4 titulares e + 4 reservas em cada partida. Destaque de top 3 e gráficos.',
            options: null
        },
        'passe-booyah': {
            desc: '💚 PASSE DE ELITE NO FREE FIRE\n\n🎮 ITEM: Passe de Elite\n\n📋 SOBRE O PRODUTO:\nPasse de Elite para desbloqueio de recompensas, trajes e itens no jogo.\n\n✅ BENEFÍCIOS OFERECIDOS:\n• Esteja à frente obtendo o Passe de Elite atual\n• Compra rápida e segura através do ID do player\n\n🔧 DETALHES:\nItem no seu correio em até 24h, oferecemos suporte.',
            options: null
        },
        'camisa': {
            desc: '💚 CAMISA OFICIAL ORG FREITAS\n\n👕 ITEM: Camisa Oficial Freitas\n\n📋 SOBRE O PRODUTO:\nCamisa de manga curta para homens e mulheres que veste super bem no corpo, com qualidade e conforto. A Camisa traz o Design exclusivo da Org Freitas, bem como sua logo.\n\n✅ BENEFÍCIOS OFERECIDOS:\n• Adicionamos o seu nome na Camisa\n• Tecido leve que proporciona sensação de frescor\n• Bom caimento e secagem rápida\n\n🔧 DETALHES:\nEntrega para todo Brasil. Temos todos os tamanhos.',
            options: ['P', 'M', 'G', 'GG']
        }
    };

    const details = detailsMap[productId] || { desc: product.description, options: null };
    document.getElementById('purchaseTitle').textContent = product.name;

    // Descrição — oculta até o usuário clicar em "Ver detalhes" (usa somente inline styles para evitar conflitos CSS/Tailwind)
    const descEl = document.getElementById('purchaseDescription');
    descEl.textContent = '';
    descEl.style.cssText = 'display:none!important';
    const _existDescBox = document.getElementById('productDescBox');
    if (_existDescBox) _existDescBox.remove();
    const fullDesc = (details.desc || '').trim();
    if (fullDesc) {
        const _descBox = document.createElement('div');
        _descBox.id = 'productDescBox';
        _descBox.style.cssText = 'margin-bottom:12px;margin-top:2px;';
        const _descText = document.createElement('div');
        _descText.style.cssText = 'display:none;white-space:pre-wrap;color:#374151;font-size:0.85rem;line-height:1.55;margin-top:8px;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;';
        _descText.textContent = fullDesc;
        _descBox.appendChild(_descText);
        const _btn = document.createElement('button');
        _btn.type = 'button';
        _btn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;color:#16a34a;font-size:0.85rem;font-weight:600;cursor:pointer;background:none;border:none;padding:3px 0;outline:none;';
        _btn.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;transition:transform 0.2s"></i> Ver detalhes do produto';
        let _open = false;
        _btn.addEventListener('click', function() {
            _open = !_open;
            _descText.style.display = _open ? 'block' : 'none';
            _btn.innerHTML = _open
                ? '<i class="fas fa-chevron-up" style="font-size:10px"></i> Ocultar detalhes'
                : '<i class="fas fa-chevron-down" style="font-size:10px"></i> Ver detalhes do produto';
        });
        _descBox.appendChild(_btn);
        const _purchaseForm = document.querySelector('#purchaseModal form');
        if (_purchaseForm) {
            _purchaseForm.parentNode.insertBefore(_descBox, _purchaseForm);
        } else {
            descEl.insertAdjacentElement('afterend', _descBox);
        }
    }

    document.getElementById('purchasePrice').textContent = product.price;
    const headerTitle = document.getElementById('purchaseHeaderTitle');
    if (headerTitle) headerTitle.textContent = product.name;
 

    const imgEl = document.getElementById('purchaseImage');
    if (imgEl) imgEl.src = imgMap[productId].image || '';   

    // opções dinâmicas
    const optContainer = document.getElementById('purchaseOptions');
    optContainer.innerHTML = '';
    // Opções para camisa (campos adicionais)
    if (productId === 'camisa' && details.options) {
        // Tamanho
        const sizeLabel = document.createElement('label');
        sizeLabel.className = 'block text-sm font-medium mb-2';
        sizeLabel.textContent = 'Tamanho';
        const sizeSelect = document.createElement('select');
        sizeSelect.id = 'shirtSize';
        sizeSelect.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black focus:border-blue-matte focus:outline-none';
        details.options.forEach(o => { const op = document.createElement('option'); op.value = o; op.textContent = o; sizeSelect.appendChild(op); });
        optContainer.appendChild(sizeLabel);
        optContainer.appendChild(sizeSelect);
        // Nome (opcional)
        const nameLabel = document.createElement('label'); nameLabel.className = 'block text-sm font-medium mb-2 mt-4'; nameLabel.textContent = 'Nome (camisa) — opcional';
        const nameInput = document.createElement('input'); nameInput.id = 'shirtName'; nameInput.type = 'text'; nameInput.placeholder = 'Ex.: FREITAS'; nameInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(nameLabel); optContainer.appendChild(nameInput);

        // Quantidade
        const qtyLabel = document.createElement('label'); qtyLabel.className = 'block text-sm font-medium mb-2 mt-4'; qtyLabel.textContent = 'Quantidade';
        const qtyInput = document.createElement('input'); qtyInput.id = 'shirtQty'; qtyInput.type = 'number'; qtyInput.min = '1'; qtyInput.value = '1'; qtyInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(qtyLabel); optContainer.appendChild(qtyInput);

        // Endereço de Entrega — campos separados + CPF
        const addrGrid = document.createElement('div'); addrGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-3 mt-4';
        const ruaDiv = document.createElement('div'); const ruaLabel = document.createElement('label'); ruaLabel.className = 'block text-sm font-medium mb-2'; ruaLabel.textContent = 'Rua'; const ruaInput = document.createElement('input'); ruaInput.id = 'addrRua'; ruaInput.type = 'text'; ruaInput.placeholder = 'Rua Exemplo'; ruaInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none'; ruaDiv.appendChild(ruaLabel); ruaDiv.appendChild(ruaInput);
        const numDiv = document.createElement('div'); const numLabel = document.createElement('label'); numLabel.className = 'block text-sm font-medium mb-2'; numLabel.textContent = 'Número'; const numInput = document.createElement('input'); numInput.id = 'addrNumero'; numInput.type = 'text'; numInput.placeholder = '123'; numInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none'; numDiv.appendChild(numLabel); numDiv.appendChild(numInput);
        addrGrid.appendChild(ruaDiv); addrGrid.appendChild(numDiv);
        optContainer.appendChild(addrGrid);

        const refLabel = document.createElement('label'); refLabel.className = 'block text-sm font-medium mb-2 mt-3'; refLabel.textContent = 'Ponto de referência (opcional)';
        const refInput = document.createElement('input'); refInput.id = 'addrReferencia'; refInput.type = 'text'; refInput.placeholder = 'Próximo à praça...'; refInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(refLabel); optContainer.appendChild(refInput);

        const cpfLabel = document.createElement('label'); cpfLabel.className = 'block text-sm font-medium mb-2 mt-3'; cpfLabel.textContent = 'CPF';
        const cpfInput = document.createElement('input'); cpfInput.id = 'customerCPF'; cpfInput.type = 'text'; cpfInput.placeholder = '000.000.000-00'; cpfInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(cpfLabel); optContainer.appendChild(cpfInput);

        // Observações
        const obsLabel = document.createElement('label'); obsLabel.className = 'block text-sm font-medium mb-2 mt-4'; obsLabel.textContent = 'Observações (opcional)';
        const obsInput = document.createElement('textarea'); obsInput.id = 'shirtNotes'; obsInput.rows = 2; obsInput.placeholder = 'Ex.: Ajustar modelagem, presente, etc.'; obsInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(obsLabel); optContainer.appendChild(obsInput);
    }

    // Opções para imagens: campo texto para mapas + quantidade
    if (productId === 'imagens') {
        // Seleção múltipla de mapas
        const hint = document.createElement('div'); hint.className = 'text-sm text-gray-600 mb-2'; hint.textContent = 'Selecione um ou mais mapas ou digite os nomes.';
        optContainer.appendChild(hint);
        const maps = ['Bermuda', 'Purgatório', 'Kalahari', 'Nova Terra', 'Solara'];
        const grid = document.createElement('div'); grid.className = 'grid grid-cols-2 gap-2 mb-3';
        maps.forEach(m => {
            const label = document.createElement('label'); label.className = 'flex items-center gap-2';
            const cb = document.createElement('input'); cb.type = 'checkbox'; cb.name = 'mapOption'; cb.value = m;
            const span = document.createElement('span'); span.className = 'text-sm'; span.textContent = m;
            label.appendChild(cb); label.appendChild(span); grid.appendChild(label);
        });
        optContainer.appendChild(grid);

        const mapsLabel = document.createElement('label');
        mapsLabel.className = 'block text-sm font-medium mb-2';
        mapsLabel.textContent = 'Ou digite os mapas (separe por vírgula)';
        const mapsInput = document.createElement('input');
        mapsInput.id = 'mapsNames';
        mapsInput.type = 'text';
        mapsInput.placeholder = 'Ex.: Bermuda, Kalahari';
        mapsInput.className = 'w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none';
        optContainer.appendChild(mapsLabel);
        optContainer.appendChild(mapsInput);

        const qtyWrap = document.createElement('div');
        qtyWrap.className = 'mt-3';
        qtyWrap.innerHTML = '<label class="block text-sm font-medium mb-2">Quantidade de mapas (1 a 5)</label><input id="mapsQty" type="number" min="1" max="5" value="1" class="w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black focus:border-blue-matte focus:outline-none">';
        optContainer.appendChild(qtyWrap);
    }

    // Campo de cupom apenas para eventos (ids iniciando com evt-), exceto Xtreino Tokens
    
    if (productId.startsWith('evt-') && productId !== 'evt-xtreino-gratuito') {
        
        const cupomWrap = document.createElement('div');
        cupomWrap.className = 'mt-3';
        cupomWrap.innerHTML = '<label class="block text-sm font-medium mb-2">Cupom de desconto</label><input id="couponCode" type="text" placeholder="ADMFALL" class="w-full bg-white border border-gray-300 rounded-lg px-4 py-3 text-black placeholder-gray-400 focus:border-blue-matte focus:outline-none">\n<p class="text-xs text-gray-500 mt-1">Use <strong>ADMFALL</strong> para 5% de desconto.</p>';
        optContainer.appendChild(cupomWrap);
    }

    // Preço inicial e atualização dinâmica
    updatePurchaseTotal(productId);
    const qtyEl = document.getElementById('mapsQty');
    if (qtyEl) qtyEl.addEventListener('input', () => updatePurchaseTotal(productId));
    const mapsNamesEl = document.getElementById('mapsNames');
    if (mapsNamesEl) mapsNamesEl.addEventListener('input', () => syncMapsQtyWithNames());
    const couponEl = document.getElementById('couponCode');
    if (couponEl) couponEl.addEventListener('input', () => updatePurchaseTotal(productId));

    document.getElementById('purchaseModal').classList.remove('hidden');
    if (window.innerWidth <= 767) document.body.classList.add('modal-open-mobile');
}

const LEGACY_AERIAL_PRICES = { 1: 2, 2: 4, 3: 5, 4: 6, 5: 7 };

function getAerialProductConfig(productId, providedConfig = null) {
    const scheduled = typeof scheduleConfig !== 'undefined' ? scheduleConfig[productId] : null;
    return {
        ...(products[productId] || {}),
        ...(scheduled || {}),
        ...(providedConfig || {})
    };
}

function getAerialPriceOptions(config) {
    if (!Array.isArray(config?.priceOptions)) return [];
    return config.priceOptions
        .map(option => ({
            label: String(option?.label || '').trim(),
            price: Number(option?.price)
        }))
        .filter(option => Number.isFinite(option.price) && option.price >= 0);
}

function getAerialPlanQuantity(label) {
    const text = String(label || '');
    const match = text.match(/^\s*(\d+)\b/) || text.match(/\b(\d+)\s*mapas?\b/i);
    const quantity = match ? Number(match[1]) : 0;
    return Number.isInteger(quantity) && quantity >= 1 && quantity <= 5 ? quantity : null;
}

function getAerialPrice(productId, quantity, providedConfig = null) {
    const count = Math.max(1, Math.min(5, Math.round(Number(quantity) || 1)));
    const config = getAerialProductConfig(productId, providedConfig);
    const options = getAerialPriceOptions(config);
    const matchingPlan = options.find(option => getAerialPlanQuantity(option.label) === count);
    if (matchingPlan) return matchingPlan.price;

    const defaultPrice = options[0]?.price ?? Number(config.price);
    if (Number.isFinite(defaultPrice) && defaultPrice >= 0) return defaultPrice * count;
    if (productId === 'imagens') return LEGACY_AERIAL_PRICES[count] || LEGACY_AERIAL_PRICES[1];
    return 0;
}

function formatAerialPrice(value) {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function getAerialPriceSummary(productId, providedConfig = null) {
    const options = getAerialPriceOptions(getAerialProductConfig(productId, providedConfig));
    if (options.some(option => getAerialPlanQuantity(option.label) !== null)) {
        return `Preços: ${options.map((option, index) =>
            `${option.label || `Plano ${index + 1}`} ${formatAerialPrice(option.price)}`
        ).join(' | ')}`;
    }
    if (options.length) return `Preço por mapa: ${formatAerialPrice(options[0].price)}`;
    if (productId === 'imagens') {
        return `Preços: ${Object.entries(LEGACY_AERIAL_PRICES)
            .map(([quantity, price]) => `${quantity} ${quantity === '1' ? 'mapa' : 'mapas'} ${formatAerialPrice(price)}`)
            .join(' | ')}`;
    }
    const config = getAerialProductConfig(productId, providedConfig);
    return `Preço por mapa: ${formatAerialPrice(config.price)}`;
}

function updatePurchaseTotal(productId) {
    let total = 0;
    if (productId === 'imagens') {
        const selectedCount = document.querySelectorAll('input[name="mapOption"]:checked').length;
        const qty = selectedCount || Math.max(1, Math.min(5, Number(document.getElementById('mapsQty')?.value || 1)));
        total = getAerialPrice(productId, qty);
    } else {
        const product = products[productId];
        total = Number((product.price || '0').replace(/[^0-9,]/g, '').replace(',', '.')) || 0;
    }

    // Armazenar preço original
    originalPrice = total;

    // Atualizar subtotal
    const subtotalEl = document.getElementById('purchaseSubtotal');
    if (subtotalEl) {
        subtotalEl.textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    // Se há cupom aplicado, recalcular com desconto
    if (appliedCoupon) {
        updatePriceWithCoupon();
    } else {
        // Sem cupom, mostrar preço original
        const priceEl = document.getElementById('purchasePrice');
        if (priceEl) {
            priceEl.textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        }

        // Esconder linha de desconto
        const discountRowEl = document.getElementById('discountRow');
        if (discountRowEl) {
            discountRowEl.classList.add('hidden');
        }
    }
}

function syncMapsQtyWithNames() {
    const names = (document.getElementById('mapsNames')?.value || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
    const qtyEl = document.getElementById('mapsQty');
    if (!qtyEl) return;
    if (names.length) qtyEl.value = Math.min(5, Math.max(1, names.length));
    updatePurchaseTotal('imagens');
}

function closePurchaseModal() {
    document.getElementById('purchaseModal').classList.add('hidden');
    currentProduct = null;
    appliedCoupon = null;
    originalPrice = 0;

    // Remover classe para mostrar botões flutuantes novamente
    document.body.classList.remove('modal-open');

    // Limpar campos de cupom
    const couponInput = document.getElementById('couponCodeInput');
    const couponMessage = document.getElementById('couponMessage');
    if (couponInput) {
        couponInput.value = '';
        couponInput.disabled = false;
    }
    if (couponMessage) {
        couponMessage.classList.add('hidden');
        couponMessage.textContent = '';
    }

    // Remover botão de remover cupom
    const removeBtn = document.getElementById('removeCouponBtn');
    if (removeBtn) {
        removeBtn.remove();
    }
    if (window.innerWidth <= 767) maybeClearMobileModalState();
}

// Pagar produto atual com Tokens
async function authenticatedPaymentFetch(url, options = {}) {
    const { paymentFetch } = await import('./js/payment-client.js');
    return paymentFetch(window.firebaseAuth?.currentUser, url, options);
}

async function payOrderWithTokens(reference, couponCode, expectedTotal) {
    const payload = { external_reference: reference, couponCode, unit_price: expectedTotal };
    sessionStorage.setItem('_pendingTokenPurchase', JSON.stringify(payload));
    const response = await authenticatedPaymentFetch('/.netlify/functions/pay-with-tokens', {
        method: 'POST', body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !['paid', 'already_paid'].includes(data.status)) {
        throw new Error(data.error || 'Não foi possível concluir. Confira Meus Pedidos antes de tentar novamente.');
    }
    sessionStorage.removeItem('_pendingTokenPurchase');
    if (window.currentUserProfile && Number.isFinite(Number(data.balance))) {
        window.currentUserProfile.tokens = Number(data.balance);
        localStorage.setItem('assoc_profile', JSON.stringify(window.currentUserProfile));
        updateHeaderTokenBadges();
    }
    return data;
}

async function payCurrentProductWithTokens() {
    try {
        if (!window.isLoggedIn) {
            closePurchaseModal();
            if (typeof openLoginModal === 'function') openLoginModal();
            alert('Faça login para pagar com tokens.');
            return;
        }
        const productId = currentProduct;
        const product = products[productId];
        if (!product) { alert('Produto inválido'); return; }

        // Calcular preço final (recalcular para imagens ao invés de confiar na UI)
        let total = 0;
        if (productId === 'imagens') {
            const selectedCount = document.querySelectorAll('input[name="mapOption"]:checked').length;
            const qty = selectedCount || Math.max(1, Math.min(5, Number(document.getElementById('mapsQty')?.value || 1)));
            total = getAerialPrice(productId, qty);
            
        } else {
            // Para outros produtos, ler do display
            const totalText = document.getElementById('purchasePrice')?.textContent || '0';
            total = Number(totalText.replace(/[^0-9,]/g, '').replace(',', '.')) || 0;
        }
        // saldo suficiente?
        if (!canSpendTokens(total)) {
            alert(`Saldo insuficiente. Você precisa de ${total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em tokens.`);
            return;
        }
        // Coletar opções
        let productOptions = {};
        if (productId === 'imagens') {
            const selected = Array.from(document.querySelectorAll('input[name="mapOption"]:checked')).map(i => i.value);
            const names = (document.getElementById('mapsNames')?.value || '')
                .split(',').map(s => s.trim()).filter(Boolean);
            productOptions.maps = selected.length ? selected : names;
            productOptions.quantity = productOptions.maps.length || 1;
        }
        if (productId === 'passe-booyah') {
            productOptions.playerId = document.getElementById('playerId')?.value || '';
        }
        if (productId === 'camisa') {
            const size = document.getElementById('shirtSize')?.value || 'M';
            const nameOnShirt = document.getElementById('shirtName')?.value || '';
            const nome = document.getElementById('addrNome')?.value || '';
            const cpf = document.getElementById('customerCPF')?.value || '';
            const cep = document.getElementById('addrCEP')?.value || '';
            const rua = document.getElementById('addrRua')?.value || '';
            const numero = document.getElementById('addrNumero')?.value || '';
            const complemento = document.getElementById('addrComplemento')?.value || '';
            const bairro = document.getElementById('addrBairro')?.value || '';
            const cidade = document.getElementById('addrCidade')?.value || '';
            const estado = document.getElementById('addrEstado')?.value || '';
            // valida CPF básico (mesmo formato do checkout normal)
            const cpfRegex = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/;
            if (!cpf || !cpfRegex.test(cpf)) { alert('CPF inválido. Use o formato 000.000.000-00.'); return; }
            productOptions.size = size;
            productOptions.name = nameOnShirt;
            productOptions.delivery = { nome, cpf, cep, address: rua, number: numero, complement: complemento, district: bairro, city: cidade, state: estado };
        }
        // O servidor debita e confirma o pedido na mesma transação.
        // Capturar código de afiliado ativo
        const _tokenAffCode = getActiveAffiliateCode(appliedCoupon?.affiliateId || null);
        console.log('[Afiliado DEBUG tokens] affiliateId do cupom:', appliedCoupon?.affiliateId, '| localStorage ref:', localStorage.getItem('xf_affiliate_ref'), '| _tokenAffCode:', _tokenAffCode);
        // Criar pedido pago
        const { addDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const orderData = {
            title: product.name,
            description: product.description,
            item: product.name,
            amount: total,
            total: total,
            quantity: 1,
            currency: 'BRL',
            status: 'pending',
            customer: window.firebaseAuth?.currentUser?.email || '',
            customerName: window.currentUserProfile?.name || '',
            buyerEmail: window.firebaseAuth?.currentUser?.email || '',
            phone: productOptions?.telefone || productOptions?.phone || window.currentUserProfile?.phone || '',
            userId: window.firebaseAuth?.currentUser?.uid,
            uid: window.firebaseAuth?.currentUser?.uid,
            productId: productId,
            productOptions: productOptions,
            affiliateCode: _tokenAffCode || null,
            shippingStatus: (productId === 'camisa') ? 'pending' : null,
            createdAt: new Date(),
            timestamp: Date.now(),
            type: 'digital_product'
        };
        const docRef = await addDoc(collection(window.firebaseDb, 'orders'), orderData);
        await payOrderWithTokens(`digital_${docRef.id}`, appliedCoupon?.code || null, total);
        closePurchaseModal();
        
        // Mostrar sucesso e redirecionar
        if (typeof openPaymentConfirmModal === 'function') {
            openPaymentConfirmModal('Pagamento confirmado', 'Seu pagamento em tokens foi aprovado. Confira em Minha Conta.');
        } else {
            showSuccessToast('Seu pagamento em tokens foi aprovado', 'Sucesso');
        }
        
        // Redirecionar para client.html na aba de pedidos após 4.5 segundos (tempo para sincronizar ambas as collections)
        setTimeout(() => {
            try {
                window.location.href = 'client.html?tab=orders';
            } catch (_) { }
        }, 4500);
        
    } catch (e) {
        
        showErrorToast('Erro ao pagar com tokens. Por favor, tente novamente.', 'Erro');
    }
}

// Ação do botão "Pagar com Tokens" do agendamento
function payScheduleWithTokens() {
    if (window._scheduleSubmitting) return;
    const tokenBtn = document.getElementById('schedPayTokens');
    if (tokenBtn && tokenBtn.disabled) return;
    submitSchedule({ preventDefault: () => { } }, true);
}

function payScheduleWithAssociationCredits() {
    if (window._scheduleSubmitting) return;
    const button = document.getElementById('schedPayAssociationCredits');
    if (button && (button.disabled || button.classList.contains('hidden'))) return;
    submitSchedule({ preventDefault: () => { } }, false, true);
}

// Função para aplicar cupom
async function applyCoupon() {
    const couponCode = document.getElementById('couponCodeInput')?.value?.trim().toUpperCase();
    const couponMessage = document.getElementById('couponMessage');

    if (!couponCode) {
        showCouponMessage('Digite um código de cupom', 'error');
        return;
    }

    if (!currentProduct) {
        showCouponMessage('Erro: produto não selecionado', 'error');
        return;
    }

    // Verificar se já existe um cupom aplicado
    if (appliedCoupon) {
        // Se é o mesmo cupom, não fazer nada
        if (appliedCoupon.code === couponCode) {
            showCouponMessage('Este cupom já está aplicado.', 'error');
            return;
        }
        // Se é um cupom diferente, substituir o anterior
        
    }

    try {
        // Aguardar Firebase ficar pronto
        const fbReady = await waitForFirebase(8000);
        if (!fbReady || !window.firebaseDb) {
            showCouponMessage('Erro de conexão. Recarregue a página e tente novamente.', 'error');
            return;
        }

        // Importar Firebase
        const { collection, getDocs, query, where, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Buscar cupom no Firestore
        const couponsRef = collection(window.firebaseDb, 'coupons');
        const q = query(couponsRef, where('code', '==', couponCode), limit(1));
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
                showErrorToast('Cupom não encontrado', 'COUPON_001');
            return;
        }

        const couponDoc = snapshot.docs[0];
        const coupon = { id: couponDoc.id, ...couponDoc.data() };

        // Validar cupom
        const validation = validateCoupon(coupon);
        if (!validation.valid) {
            const errorCode = validation.code || 'COUPON_006';
            showErrorToast(validation.message, errorCode);
            showCouponMessage(validation.message, 'error');
            return;
        }

        // Garantir que originalPrice está atualizado antes de aplicar o cupom
        // Recalcular o preço original para evitar desconto sobre desconto
        if (currentProduct) {
            // Recalcular o preço base sem desconto
            updatePurchaseTotal(currentProduct);
        }

        // Aplicar cupom
        appliedCoupon = coupon;
        updatePriceWithCoupon();
        showCouponMessage(`Cupom "${coupon.code}" aplicado! Desconto: ${getDiscountText(coupon)}`, 'success');

        // Limpar e desabilitar o campo de input após aplicar com sucesso
        const couponInput = document.getElementById('couponCodeInput');
        if (couponInput) {
            couponInput.value = coupon.code;
            couponInput.disabled = true;
        }

        // Mostrar botão para remover cupom
        updateCouponUI();

        

    } catch (error) {
        
        showErrorToast('Erro ao validar cupom. Tente novamente.', 'COUPON_006');
        showCouponMessage('Erro ao validar cupom. Tente novamente.', 'error');
    }
}

// Validar cupom
function validateCoupon(coupon) {
    // Verificar se está ativo
    if (!coupon.isActive) {
        return { valid: false, message: 'Cupom inativo', code: 'COUPON_003' };
    }

    // Verificar data de expiração
    if (coupon.expirationDate) {
        const expirationDate = coupon.expirationDate.toDate ? coupon.expirationDate.toDate() : new Date(coupon.expirationDate);
        if (expirationDate < new Date()) {
            return { valid: false, message: 'Cupom expirado', code: 'COUPON_002' };
        }
    }

    // Verificar tipo de uso do cupom
    const currentContext = getCurrentPurchaseContext();
    if (!isCouponValidForContext(coupon, currentContext)) {
        return { valid: false, message: 'Cupom não válido para este tipo de compra', code: 'COUPON_004' };
    }

    return { valid: true };
}

// Determinar contexto atual da compra
function getCurrentPurchaseContext() {
    // Verificar se estamos no modal de compra de produtos da loja
    const purchaseModal = document.getElementById('purchaseModal');
    if (purchaseModal && !purchaseModal.classList.contains('hidden')) {
        return 'store';
    }

    // Verificar se estamos no modal de agendamento de eventos
    const scheduleModal = document.getElementById('scheduleModal');
    if (scheduleModal && !scheduleModal.classList.contains('hidden')) {
        return 'events';
    }

    return 'unknown';
}

// Verificar se cupom é válido para o contexto atual
function isCouponValidForContext(coupon, context) {
    // Se o cupom pode ser usado em ambos os contextos
    if (coupon.usageType === 'both') return true;

    // Se o cupom é específico para eventos e estamos em contexto de eventos
    if (coupon.usageType === 'events' && context === 'events') return true;

    // Se o cupom é específico para loja e estamos em contexto de loja
    if (coupon.usageType === 'store' && context === 'store') return true;

    return false;
}

// Atualizar preço com cupom aplicado
function updatePriceWithCoupon() {
    if (!appliedCoupon) return;

    // Garantir que originalPrice está atualizado e representa o preço SEM desconto
    // Se originalPrice for 0 ou inválido, recalcular
    if (!originalPrice || originalPrice <= 0) {
        if (currentProduct) {
            updatePurchaseTotal(currentProduct);
        }
        // Se ainda assim não tiver preço, não pode aplicar desconto
        if (!originalPrice || originalPrice <= 0) {
            
            return;
        }
    }

    const subtotalEl = document.getElementById('purchaseSubtotal');
    const discountRowEl = document.getElementById('discountRow');
    const discountAmountEl = document.getElementById('discountAmount');
    const totalEl = document.getElementById('purchasePrice');

    if (!subtotalEl || !discountRowEl || !discountAmountEl || !totalEl) return;

    // Calcular desconto baseado SEMPRE no originalPrice (nunca no preço já descontado)
    let discountAmount = 0;
    if (appliedCoupon.discountType === 'percentage') {
        discountAmount = originalPrice * (appliedCoupon.discountValue / 100);
    } else {
        discountAmount = appliedCoupon.discountValue;
    }

    // Garantir que o desconto não seja maior que o preço
    discountAmount = Math.min(discountAmount, originalPrice);

    // Calcular preço final (sempre do originalPrice)
    const finalPrice = Math.max(0, originalPrice - discountAmount);

    // Atualizar elementos
    subtotalEl.textContent = originalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    discountAmountEl.textContent = `-${discountAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
    totalEl.textContent = finalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    // Mostrar linha de desconto
    discountRowEl.classList.remove('hidden');
}

// Mostrar mensagem de cupom
function showCouponMessage(message, type) {
    const couponMessage = document.getElementById('couponMessage');
    if (!couponMessage) return;

    couponMessage.textContent = message;
    couponMessage.classList.remove('hidden', 'text-green-600', 'text-red-600');

    if (type === 'success') {
        couponMessage.classList.add('text-green-600');
    } else if (type === 'error') {
        couponMessage.classList.add('text-red-600');
    }
}

// Remover cupom aplicado
function removeCoupon() {
    if (!appliedCoupon) return;

    const couponCode = appliedCoupon.code;
    appliedCoupon = null;

    // Recalcular preço sem desconto
    if (currentProduct) {
        updatePurchaseTotal(currentProduct);
    }

    // Limpar campo de input e reabilitar
    const couponInput = document.getElementById('couponCodeInput');
    if (couponInput) {
        couponInput.value = '';
        couponInput.disabled = false;
        couponInput.focus();
    }

    // Atualizar UI
    updateCouponUI();

    // Mostrar mensagem
    showCouponMessage(`Cupom "${couponCode}" removido`, 'success');

    
}

// Atualizar UI do cupom (mostrar/ocultar botão de remover)
function updateCouponUI() {
    const couponInput = document.getElementById('couponCodeInput');
    const couponContainer = couponInput?.parentElement;

    if (!couponContainer) return;

    // Verificar se já existe botão de remover
    let removeBtn = document.getElementById('removeCouponBtn');

    if (appliedCoupon) {
        // Se não existe, criar o botão
        if (!removeBtn) {
            removeBtn = document.createElement('button');
            removeBtn.id = 'removeCouponBtn';
            removeBtn.type = 'button';
            removeBtn.onclick = removeCoupon;
            removeBtn.className = 'px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold transition-colors';
            removeBtn.innerHTML = '<i class="fas fa-times mr-2"></i>Remover';
            // Adicionar na mesma div flex que contém o botão Aplicar
            const applyBtn = couponContainer.querySelector('button[onclick="applyCoupon()"]');
            if (applyBtn && applyBtn.parentElement) {
                applyBtn.parentElement.appendChild(removeBtn);
            } else {
                couponContainer.appendChild(removeBtn);
            }
        }
        removeBtn.style.display = '';
    } else {
        // Ocultar botão se não há cupom
        if (removeBtn) {
            removeBtn.style.display = 'none';
        }
    }
}

// Remover cupom aplicado
function removeCoupon() {
    if (!appliedCoupon) return;

    const couponCode = appliedCoupon.code;
    appliedCoupon = null;

    // Recalcular preço sem desconto
    if (currentProduct) {
        updatePurchaseTotal(currentProduct);
    }

    // Limpar campo de input e reabilitar
    const couponInput = document.getElementById('couponCodeInput');
    if (couponInput) {
        couponInput.value = '';
        couponInput.disabled = false;
        couponInput.focus();
    }

    // Atualizar UI
    updateCouponUI();

    // Mostrar mensagem
    showCouponMessage(`Cupom "${couponCode}" removido`, 'success');

    
}

// Atualizar UI do cupom (mostrar/ocultar botão de remover)
function updateCouponUI() {
    const couponInput = document.getElementById('couponCodeInput');
    const couponContainer = couponInput?.parentElement;

    if (!couponContainer) return;

    // Verificar se já existe botão de remover
    let removeBtn = document.getElementById('removeCouponBtn');

    if (appliedCoupon) {
        // Se não existe, criar o botão
        if (!removeBtn) {
            removeBtn = document.createElement('button');
            removeBtn.id = 'removeCouponBtn';
            removeBtn.type = 'button';
            removeBtn.onclick = removeCoupon;
            removeBtn.className = 'px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold transition-colors';
            removeBtn.innerHTML = '<i class="fas fa-times mr-2"></i>Remover';
            // Adicionar após o botão Aplicar ou campo de input
            const applyBtn = couponContainer.querySelector('button[onclick="applyCoupon()"]');
            if (applyBtn) {
                applyBtn.parentElement.appendChild(removeBtn);
            } else {
                couponContainer.appendChild(removeBtn);
            }
        }
        removeBtn.style.display = '';
    } else {
        // Ocultar botão se não há cupom
        if (removeBtn) {
            removeBtn.style.display = 'none';
        }
    }
}

// Obter texto do desconto
function getDiscountText(coupon) {
    if (coupon.discountType === 'percentage') {
        return `${coupon.discountValue}%`;
    } else {
        return `R$ ${coupon.discountValue.toFixed(2)}`;
    }
}


async function handlePurchase(event) {
    event.preventDefault();
    const product = products[currentProduct];
    if (!product) {
        showError('PRODUCT_001', 'PRODUCT_001');
        return;
    }

    // Calcular preço final (recalcular para imagens ao invés de confiar no UI)
    let totalNum = 0;
    if (currentProduct === 'imagens') {
        const selectedCount = document.querySelectorAll('input[name="mapOption"]:checked').length;
        const qty = selectedCount || Math.max(1, Math.min(5, Number(document.getElementById('mapsQty')?.value || 1)));
        totalNum = getAerialPrice(currentProduct, qty);
        
    } else {
        // Para outros produtos, ler do modal
        const totalText = document.getElementById('purchasePrice')?.textContent || '0';
        totalNum = Number(totalText.replace(/[^0-9,]/g, '').replace(',', '.')) || 0;
    }

    // Informações do cupom aplicado
    const activeAffiliateCode = getActiveAffiliateCode(appliedCoupon?.affiliateId || null);
    console.log('[Afiliado] activeAffiliateCode:', activeAffiliateCode ? '✓ ' + activeAffiliateCode.slice(-6) : 'null');
    const couponInfo = appliedCoupon ? {
        code: appliedCoupon.code,
        discountType: appliedCoupon.discountType,
        discountValue: appliedCoupon.discountValue,
        originalPrice: originalPrice,
        finalPrice: totalNum
    } : null;

    // validação específica para imagens (quantidade vs nomes)
    if (currentProduct === 'imagens') {
        const qty = Math.max(1, Math.min(5, Number(document.getElementById('mapsQty')?.value || 1)));
        const names = (document.getElementById('mapsNames')?.value || '')
            .split(',').map(s => s.trim()).filter(Boolean);
        if (names.length && names.length !== qty) {
            showError('PRODUCT_007', 'PRODUCT_007');
            return;
        }
    }

    // Coletar dados do formulário
    const formData = new FormData(event.target);
    const customerName = formData.get('name') || document.querySelector('#purchaseModal input[type="text"]')?.value || '';
    const customerEmail = formData.get('email') || document.querySelector('#purchaseModal input[type="email"]')?.value || '';

    // Coletar opções específicas do produto
    let productOptions = {};
    if (currentProduct === 'camisa') {
        const sizeSelect = document.querySelector('#purchaseModal select');
        productOptions.size = sizeSelect?.value || '';
    } else if (currentProduct === 'imagens') {
        const selected = Array.from(document.querySelectorAll('input[name="mapOption"]:checked')).map(i => i.value);
        productOptions.maps = selected;
        productOptions.quantity = selected.length || 1;
    } else if (currentProduct === 'camisa') {
        // Redundância para garantir campos camisa
        productOptions.size = document.getElementById('shirtSize')?.value || '';
        productOptions.color = document.getElementById('shirtColor')?.value || '';
        productOptions.name = document.getElementById('shirtName')?.value || '';
        productOptions.number = document.getElementById('shirtNumber')?.value || '';
        productOptions.quantity = Number(document.getElementById('shirtQty')?.value || 1);
        productOptions.deliveryAddress = document.getElementById('deliveryAddress')?.value || '';
        productOptions.notes = document.getElementById('shirtNotes')?.value || '';
    }

    // Pegar botão de submit para mostrar loading
    const submitBtn = event.target.querySelector('button[type="submit"]');
    const originalBtnText = submitBtn?.textContent || 'Finalizar (Mercado Pago)';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '⏳ Processando...';
    }

    try {
        // Validar preço final
        if (!totalNum || totalNum <= 0 || isNaN(totalNum)) {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalBtnText;
            }
            showError('PAYMENT_002', 'PAYMENT_002');
            
            return;
        }

        // Inicializar variáveis
        let docRef = null;
        let externalRef = `digital_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

        // Salvar order no Firestore ANTES de redirecionar
        if (window.firebaseDb) {
            try {
                const { addDoc, collection, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

                // Validação de formato de CPF para camisa (obrigatório no padrão 000.000.000-00)
                if (currentProduct === 'camisa') {
                    const cpfVal = (document.getElementById('customerCPF')?.value || '').trim();
                    const cpfRegex = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/;
                    if (!cpfVal || !cpfRegex.test(cpfVal)) {
                        if (submitBtn) {
                            submitBtn.disabled = false;
                            submitBtn.textContent = originalBtnText;
                        }
                        showError('PRODUCT_006', 'PRODUCT_006');
                        return;
                    }
                }

                const orderData = {
                    title: product.name,
                    description: product.description,
                    item: product.name,
                    amount: totalNum,
                    total: totalNum,
                    quantity: 1,
                    currency: 'BRL',
                    status: 'pending',
                    customer: customerEmail,
                    customerName: customerName,
                    buyerEmail: customerEmail,
                    phone: productOptions?.telefone || productOptions?.phone || window.currentUserProfile?.phone || '',
                    userId: window.firebaseAuth.currentUser?.uid,
                    uid: window.firebaseAuth.currentUser?.uid,
                    productId: currentProduct,
                    productOptions: productOptions,
                    createdAt: new Date(),
                    timestamp: Date.now(),
                    type: 'digital_product', // Marcar como produto digital
                    // Incluir affiliateId do cupom se houver
                    affiliateCode: activeAffiliateCode || null
                };

                
                docRef = await addDoc(collection(window.firebaseDb, 'orders'), orderData);
                // Salvar external_reference para o webhook
                externalRef = `digital_${docRef.id}`;
                await updateDoc(docRef, { external_reference: externalRef });
            } catch (firebaseError) {
                console.warn('Aviso: não foi possível salvar pedido no Firestore antes do pagamento. Continuando para o checkout.', firebaseError);
                // Continua com externalRef gerado acima — o webhook cria/atualiza o pedido após pagamento confirmado
            }
        }

        // Persistir affiliate code no sessionStorage antes do redirect ao MP (fallback para retorno)
        if (activeAffiliateCode) {
            try { sessionStorage.setItem('xf_pending_aff', activeAffiliateCode); } catch(_) {}
        }

        // Chamar function segura (Netlify) para criar Preference
        const _affBackParam = activeAffiliateCode ? `?ref=${encodeURIComponent(activeAffiliateCode)}` : '';
        const preferencePayload = {
            title: product.name || 'Produto',
            unit_price: Number(totalNum.toFixed(2)),
            currency_id: 'BRL',
            quantity: 1,
            back_url: `${window.location.origin}/${_affBackParam}`,
            coupon_info: couponInfo,
            external_reference: externalRef
        };

        

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 segundos timeout

        const response = await authenticatedPaymentFetch('/.netlify/functions/create-preference', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(preferencePayload),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (response.status === 404) {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalBtnText; }
            alert('⚠️ Pagamento via Mercado Pago não está disponível neste ambiente de desenvolvimento.\n\nO checkout funciona apenas na versão publicada do site (orgfreitas.com.br).');
            return;
        }

        if (!response.ok) {
            const errorText = await response.text();
            
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalBtnText;
            }
            if (String(errorText || '').includes('Missing MP_ACCESS_TOKEN')) {
                throw new Error('Integração com Mercado Pago não configurada. Entre em contato com o suporte.');
            }
            throw new Error(errorText || `Erro ao criar preferência (${response.status})`);
        }

        const data = await response.json();
        

        // Verificar se tem init_point ou sandbox_init_point
        const checkoutUrl = data.init_point || data.sandbox_init_point;
        if (!checkoutUrl) {
            
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalBtnText;
            }
            throw new Error('Não foi possível obter o link de pagamento. Verifique se o Mercado Pago está configurado corretamente.');
        }

        // Registrar uso do cupom se aplicado
        if (appliedCoupon) {
            try {
                const discountAmount = originalPrice - totalNum;
                await recordCouponUsage(
                    appliedCoupon.id,
                    appliedCoupon.code,
                    originalPrice,
                    discountAmount,
                    'store',
                    data.external_reference || externalRef,
                    {
                        productId: currentProduct,
                        name: product.name,
                        title: product.name,
                        item: product.name
                    }
                );
            } catch (couponError) {
                
                // Não falhar a compra por causa de erro no cupom
            }
        }

        closePurchaseModal();

        // Redireciona para o checkout do Mercado Pago
        try {
            sessionStorage.setItem('lastCheckoutUrl', checkoutUrl);
        } catch (_) { }
        
        try {
            window.open(checkoutUrl, '_blank');
            showToast('success', 'Checkout aberto em nova aba. Finalize o pagamento no Mercado Pago.', 'Checkout');
        } catch (openErr) {
            
            window.location.href = checkoutUrl;
        }
    } catch (error) {
        
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
        }
        // Tratar erros específicos
        if (error.message && error.message.includes('timeout')) {
            showToast('error', 'Conexão expirou. Verifique sua internet e tente novamente.', 'Timeout');
        } else if (error.message && (error.message.includes('preço') || error.message.includes('Preço'))) {
            showToast('error', 'Preço inválido. Tente novamente.', 'Erro no Pagamento');
        } else if (error.message && (error.message.includes('produto') || error.message.includes('Produto'))) {
            showToast('error', 'Produto inválido. Tente novamente.', 'Erro no Pagamento');
        } else if (error.message && (error.message.includes('link') || error.message.includes('Link'))) {
            showToast('error', 'Não foi possível obter o link de pagamento. Verifique sua conexão e tente novamente.', 'Erro no Pagamento');
        } else {
            showToast('error', error.message || 'Erro ao processar pagamento. Tente novamente.', 'Erro');
        }
    }
}

// Close modals when clicking outside
document.addEventListener('click', function (event) {
    const loginModal = document.getElementById('loginModal');
    const purchaseModal = document.getElementById('purchaseModal');
    const clientAreaModal = document.getElementById('clientAreaModal');
    const tokensModal = document.getElementById('tokensModal');
    const freeWhatsModal = document.getElementById('freeWhatsModal');
    const scheduleModal = document.getElementById('scheduleModal');

    // login modal removido
    if (event.target === purchaseModal) {
        closePurchaseModal();
    }
    // client area removida
    if (event.target === tokensModal) {
        closeTokensModal();
    }
    if (event.target === freeWhatsModal) {
        closeFreeWhatsModal();
    }
    if (event.target === scheduleModal) {
        closeScheduleModal();
    }
});

// Smooth scrolling for navigation links
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        const href = this.getAttribute('href');
        if (!href || href === '#') return;
        e.preventDefault();
        try {
            const target = document.querySelector(href);
            if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        } catch (_) {}
    });
});

// Carregar destaques do Firestore
async function loadHighlightsFromFirestore() {
    try {
        if (!window.firebaseDb) return;

        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const highlightsRef = collection(window.firebaseDb, 'highlights');
        const snapshot = await getDocs(highlightsRef);

        const highlights = {};
        snapshot.forEach(doc => {
            highlights[doc.id] = doc.data();
        });

        // Se não há destaques, usar os padrão
        if (Object.keys(highlights).length === 0) {
            highlights.highlight1 = {
                title: 'Modo Liga - Estratégia',
                subtitle: 'Treinos competitivos',
                description: 'Treinos competitivos com pontuação e ranking.',
                image: '',
                action: "openPurchaseModal('estrategia')",
                hasRedirect: false,
                redirectUrl: '',
                customLinkUrl: ''
            };
            highlights.highlight2 = {
                title: 'Campeonato Semanal',
                subtitle: 'Etapas semanais',
                description: 'Etapas semanais com premiações.',
                image: '',
                action: "openPurchaseModal('planilhas')",
                hasRedirect: false,
                redirectUrl: '',
                customLinkUrl: ''
            };
            highlights.highlight3 = {
                title: 'Camp de Fases',
                subtitle: 'Eliminatórias',
                description: 'Eliminatórias com melhores confrontos.',
                image: '',
                action: "openPurchaseModal('camp-fases')",
                hasRedirect: false,
                redirectUrl: '',
                customLinkUrl: ''
            };
        }

        // Renderizar destaques
        const track = document.getElementById('carouselTrack');
        if (!track) return;

        track.innerHTML = '';

        Object.keys(highlights).forEach(key => {
            const highlight = highlights[key];
            if (highlight && highlight.title) {
                const slide = document.createElement('div');
                slide.className = 'carousel-slide p-8 bg-white';

                // Criar imagem com ou sem link
                let imageHtml = '';
                if (highlight.image) {
                    if (highlight.hasRedirect && highlight.redirectUrl) {
                        imageHtml = `<a href="${highlight.redirectUrl}" target="_blank" rel="noopener noreferrer" class="block w-full h-full">
                            <img src="${highlight.image}" alt="${highlight.title}" class="w-full h-full object-cover hover:opacity-90 transition-opacity">
                        </a>`;
                    } else {
                        imageHtml = `<img src="${highlight.image}" alt="${highlight.title}" class="w-full h-full object-cover">`;
                    }
                } else {
                    imageHtml = '';
                }

                // Criar botão com ou sem link personalizado
                let buttonHtml = '';
                if (highlight.action === 'buy_tokens') {
                    buttonHtml = `<button onclick="openHeroTokensModal()" class="bg-blue-matte hover-blue-matte px-6 py-2 rounded-lg text-white font-semibold">Comprar Tokens</button>`;
                } else if (highlight.action === 'custom_link' && highlight.customLinkUrl) {
                    buttonHtml = `<a href="${highlight.customLinkUrl}" target="_blank" rel="noopener noreferrer" class="bg-blue-matte hover-blue-matte px-6 py-2 rounded-lg text-white font-semibold inline-block">Ver Mais</a>`;
                } else {
                    buttonHtml = `<button onclick="${highlight.action}" class="bg-blue-matte hover-blue-matte px-6 py-2 rounded-lg text-white font-semibold">Ver Mais</button>`;
                }

                slide.innerHTML = `
                    <div class="grid md:grid-cols-2 gap-6 items-center">
                        <div>
                            <h3 class="text-xl font-bold mb-2">${highlight.title}</h3>
                            ${highlight.subtitle ? `<p class="text-gray-500 mb-2">${highlight.subtitle}</p>` : ''}
                            <p class="text-gray-600 mb-4">${highlight.description}</p>
                            ${buttonHtml}
                        </div>
                        <div class="rounded-xl ${highlight.image ? '' : 'bg-blue-matte bg-opacity-20'} h-48 overflow-hidden flex items-center justify-center">
                            ${imageHtml}
                        </div>
                    </div>
                `;
                track.appendChild(slide);
            }
        });

        // Apply animations after rendering
        setTimeout(() => {
            reinitAnimations(track);
        }, 50);

        // Inicializar carousel
        initCarousel();
        const highlightImages = Array.from(track.querySelectorAll('img'));
        Promise.all(highlightImages.map(image => {
            if (image.complete) return Promise.resolve();
            return new Promise(resolve => {
                image.addEventListener('load', resolve, { once: true });
                image.addEventListener('error', resolve, { once: true });
            });
        })).then(() => {
            window._xtreinoHighlightsRendered = true;
            window.dispatchEvent(new Event('xtreino:highlights-rendered'));
        });

    } catch (error) {
        
    }
}

// Carousel — abordagem por scrollLeft (não depende de offsetWidth no init)
function initCarousel() {
    const viewport = document.getElementById('carouselViewport');
    const track    = document.getElementById('carouselTrack');
    const prev     = document.getElementById('carouselPrev');
    const next     = document.getElementById('carouselNext');
    if (!track || !prev || !next) return;

    // Remover listener anterior para evitar duplicatas
    if (window._carouselCleanup) window._carouselCleanup();

    const container = viewport || track.parentElement;
    let index = 0;
    let slideCount = track.children.length;
    let autoAdvanceInterval;

    function slideWidth() {
        return container.getBoundingClientRect().width || container.offsetWidth || 0;
    }

    function syncActiveSlideHeight() {
        if (!viewport) return;
        if (window.innerWidth > 767) {
            viewport.style.height = '';
            return;
        }
        const activeSlide = track.children[index];
        if (!activeSlide) return;
        const content = activeSlide.firstElementChild || activeSlide;
        const slideStyle = window.getComputedStyle(activeSlide);
        const verticalSpace =
            parseFloat(slideStyle.paddingTop) +
            parseFloat(slideStyle.paddingBottom) +
            parseFloat(slideStyle.borderTopWidth) +
            parseFloat(slideStyle.borderBottomWidth);
        const height = Math.ceil(content.getBoundingClientRect().height + verticalSpace);
        if (height > 0 && Math.abs((parseFloat(viewport.style.height) || 0) - height) > 1) {
            viewport.style.height = `${height}px`;
        }
    }

    function applyWidths() {
        const w = slideWidth();
        if (!w) return;
        Array.from(track.children).forEach(s => {
            s.style.width    = w + 'px';
            s.style.minWidth = w + 'px';
            s.style.flexShrink = '0';
        });
        slideCount = track.children.length;
    }

    function update() {
        const w = slideWidth();
        track.style.transform = `translateX(-${index * w}px)`;
        syncActiveSlideHeight();
    }

    function go(dir) {
        index = ((index + dir) % slideCount + slideCount) % slideCount;
        update();
    }

    function startAuto() { autoAdvanceInterval = setInterval(() => go(1), 8000); }
    function stopAuto()  { clearInterval(autoAdvanceInterval); }

    // Aguardar dois frames para garantir que o layout foi calculado
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            applyWidths();
            update();
            if (slideCount > 1) startAuto();
        });
    });

    const onResize = () => { applyWidths(); update(); };
    window.addEventListener('resize', onResize);
    const slideResizeObserver = typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(syncActiveSlideHeight)
        : null;
    if (slideResizeObserver) {
        Array.from(track.children).forEach(slide => {
            slideResizeObserver.observe(slide);
            if (slide.firstElementChild) slideResizeObserver.observe(slide.firstElementChild);
        });
    }

    const onPrev = () => { stopAuto(); go(-1); startAuto(); };
    const onNext = () => { stopAuto(); go(1);  startAuto(); };
    prev.addEventListener('click', onPrev);
    next.addEventListener('click', onNext);

    track.addEventListener('mouseenter', stopAuto);
    track.addEventListener('mouseleave', startAuto);

    // Swipe no mobile
    let tx = 0;
    const onTouchStart = e => { tx = e.changedTouches[0].screenX; };
    const onTouchEnd   = e => {
        const d = tx - e.changedTouches[0].screenX;
        if (Math.abs(d) > 50) { stopAuto(); go(d > 0 ? 1 : -1); startAuto(); }
    };
    track.addEventListener('touchstart', onTouchStart, { passive: true });
    track.addEventListener('touchend',   onTouchEnd,   { passive: true });

    // Limpeza para evitar listeners duplicados
    window._carouselCleanup = () => {
        stopAuto();
        window.removeEventListener('resize', onResize);
        if (slideResizeObserver) slideResizeObserver.disconnect();
        prev.removeEventListener('click', onPrev);
        next.removeEventListener('click', onNext);
        track.removeEventListener('touchstart', onTouchStart);
        track.removeEventListener('touchend',   onTouchEnd);
    };
}

// Carregar destaques quando o Firebase estiver pronto
if (window.firebaseReady) {
    loadHighlightsFromFirestore();
    loadNewsFromFirestore();
    loadProductsFromFirestore();

    // Initialize smooth animations
    initSmoothAnimations();
    initChat();
} else {
    window.addEventListener('load', () => {
        setTimeout(() => {
            loadHighlightsFromFirestore();
            loadNewsFromFirestore();
            loadProductsFromFirestore();
            initChat();
        }, 1000);
    });
}

// ===== Modal Comprar Tokens (Home/Destaques) =====
let heroAppliedCoupon = null;
let heroSelectedQty = 0;
function openHeroTokensModal() {
    const modal = document.getElementById('heroTokensModal');
    if (!modal) return;
    const msg = document.getElementById('heroTokensCouponMsg'); if (msg) { msg.textContent = ''; msg.className = 'text-xs text-gray-500'; }
    const input = document.getElementById('heroTokensCoupon'); if (input) input.value = '';
    heroAppliedCoupon = null; heroSelectedQty = 0; updateHeroTokensSummary();
    modal.classList.remove('hidden'); modal.classList.add('flex');
}
function closeHeroTokensModal() { const m = document.getElementById('heroTokensModal'); if (m) { m.classList.add('hidden'); m.classList.remove('flex'); } }
function heroSetTokensQty(qty) { heroSelectedQty = qty; updateHeroTokensSummary(); }
async function heroPurchaseTokens() {
    try {
        const user = window.firebaseAuth?.currentUser;
        if (!user) { openLoginModal(); return; }
        const qty = heroSelectedQty || 0; if (!qty) { alert('Selecione a quantidade'); return; }
        const idToken = await user.getIdToken();
        const response = await fetch('/.netlify/functions/create-token-preference', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`
            },
            body: JSON.stringify({
                quantity: qty,
                couponCode: heroAppliedCoupon?.code || null,
                affiliateCode: getActiveAffiliateCode() || null
            })
        });
        if (response.status === 404) { showToast('info', 'Checkout disponível apenas na versão publicada do site.', 'Dev'); return; }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Erro ao comunicar com Mercado Pago');
        if (data.init_point && data.external_reference) {
            try { sessionStorage.setItem('lastCheckoutUrl', data.init_point); } catch (_) { }
            try { sessionStorage.setItem('lastExternalRef', data.external_reference); } catch (_) { }
            closeHeroTokensModal();
            window.location.href = data.init_point;
        } else { showToast('error', 'Erro ao iniciar pagamento. Tente novamente.', 'Erro'); }
    } catch (e) {  showToast('error', `Erro ao comprar tokens: ${e && e.message ? e.message : String(e)}`, 'Erro'); }
}
function updateHeroTokensSummary() {
    const subtotalEl = document.getElementById('heroTokensSubtotal');
    const discountRow = document.getElementById('heroTokensDiscountRow');
    const discountEl = document.getElementById('heroTokensDiscount');
    const totalEl = document.getElementById('heroTokensTotal');
    const summary = document.getElementById('heroTokensSummary');
    const btn = document.getElementById('heroTokensBuyBtn');
    const base = heroSelectedQty || 0;
    const discount = heroAppliedCoupon ? (heroAppliedCoupon.discountType === 'percentage' ? base * (heroAppliedCoupon.discountValue / 100) : heroAppliedCoupon.discountValue) : 0;
    const total = Math.max(0, base - discount);
    if (subtotalEl) subtotalEl.textContent = base.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (discountRow) discountRow.style.display = heroAppliedCoupon ? '' : 'none';
    if (discountEl) discountEl.textContent = `- ${discount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
    if (totalEl) totalEl.textContent = total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (summary) summary.classList.remove('hidden');
    if (btn) { btn.disabled = base <= 0; btn.textContent = base > 0 ? `Comprar ${base} token${base > 1 ? 's' : ''} por ${total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : 'Selecionar quantidade'; }
}
// duplicate implementation removed (kept single correct implementation above)
async function heroApplyTokenCoupon() {
    const couponCode = document.getElementById('heroTokenCouponInput')?.value?.trim().toUpperCase();
    const couponMessage = document.getElementById('heroTokenCouponMessage');

    if (!couponCode) {
        showToast('error', 'Digite um código de cupom', 'Cupom');
        return;
    }

    if (heroAppliedCoupon && heroAppliedCoupon.code === couponCode) {
        showToast('error', 'Este cupom já está aplicado.', 'Cupom');
        return;
    }

    try {
        

        const { collection, getDocs, query, where, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        const couponsRef = collection(window.firebaseDb, 'coupons');
        const q = query(couponsRef, where('code', '==', couponCode), limit(1));
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
            showToast('error', 'Cupom não encontrado', 'Cupom');
            return;
        }

        const couponDoc = snapshot.docs[0];
        const coupon = { id: couponDoc.id, ...couponDoc.data() };

        // Validar cupom
        if (!coupon.isActive) {
            showToast('error', 'Cupom inativo', 'Cupom');
            return;
        }

        if (coupon.expirationDate) {
            const expirationDate = coupon.expirationDate.toDate ? coupon.expirationDate.toDate() : new Date(coupon.expirationDate);
            if (expirationDate < new Date()) {
                showToast('error', 'Cupom expirado', 'Cupom');
                return;
            }
        }

        const usageType = String(coupon.usageType || 'both').toLowerCase();
        if (
            !['both', 'store', 'tokens'].includes(usageType)
            || (coupon.context && coupon.context !== 'tokens' && coupon.context !== 'all')
        ) {
            showToast('error', 'Este cupom não é válido para compra de tokens', 'Cupom');
            return;
        }

        heroAppliedCoupon = coupon;
        updateHeroTokensSummary();
        showToast('success', `Cupom "${coupon.code}" aplicado! Desconto: ${coupon.discountType === 'percentage' ? coupon.discountValue + '%' : 'R$ ' + coupon.discountValue}`, 'Cupom');

        const couponInput = document.getElementById('heroTokenCouponInput');
        if (couponInput) {
            couponInput.value = coupon.code;
            couponInput.disabled = true;
        }

        

    } catch (error) {
        
        showToast('error', 'Erro ao validar cupom. Tente novamente.', 'Cupom');
    }
}
window.openHeroTokensModal = openHeroTokensModal;
window.closeHeroTokensModal = closeHeroTokensModal;
window.heroSetTokensQty = heroSetTokensQty;
window.heroApplyTokenCoupon = heroApplyTokenCoupon;
window.heroPurchaseTokens = heroPurchaseTokens;
// ==================== CHAT INTERNO ====================

// Chat sempre disponível 24 horas
function isBusinessHours() {
    // Chat sempre online
    return true;
}

// ===== Helpers de chat inteligente (sem APIs externas) =====
function stripDiacritics(s) { try { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) { return s; } }
function normalizeText(s) {
    const t = stripDiacritics(String(s || '').toLowerCase());
    return t.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function levenshtein(a, b) {
    a = String(a); b = String(b);
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) { m[0][j] = j; }
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + cost);
        }
    }
    return m[a.length][b.length];
}
function similarity(a, b) {
    const na = normalizeText(a), nb = normalizeText(b);
    if (!na || !nb) return 0;
    const maxLen = Math.max(na.length, nb.length);
    const dist = levenshtein(na, nb);
    return 1 - (dist / Math.max(1, maxLen));
}
const EVENT_SYNONYMS = {
    'modo-liga': ['modo liga', 'liga', 'modoliga', 'xtreino liga', 'liga freitas'],
    'semanal-freitas': ['semanal', 'semanal freitas', 'final semanal', 'final do semanal'],
    'camp-freitas': ['camp', 'campeonato', 'camp freitas', 'campeonato freitas'],
    'xtreino-tokens': ['xtreino', 'treino', 'freitas', 'xtreino freitas', 'token', 'tokens']
};
function detectEventType(text) {
    const n = normalizeText(text);
    for (const [key, list] of Object.entries(EVENT_SYNONYMS)) {
        if (list.some(s => n.includes(normalizeText(s)))) return key;
    }
    return null;
}
// Normaliza qualquer string de eventType para o tipo canônico (retrocompat com IDs do Firestore)
function normalizeEventType(t) {
    const s = String(t || '').toLowerCase().trim().replace(/[\s_]+/g, '-');
    if (s === 'modo-liga' || s === 'liga' || s === 'acesso' || s.includes('modo-liga')) return 'modo-liga';
    if (s === 'camp-freitas' || s === 'camp' || s.includes('camp-freitas') || s.includes('camp freitas')) return 'camp-freitas';
    if (s === 'semanal-freitas' || s === 'semanal' || s.includes('semanal')) return 'semanal-freitas';
    if (s.includes('xtreino') || s === 'xtreino-tokens') return 'xtreino-tokens';
    if (s === 'camp-final' || s === 'final' || s.includes('camp-final') || s.includes('camp final')) return 'camp-final';
    return s;
}
function isIntensivoFreitasSchedule(eventType, eventConfig = {}) {
    if (String(eventConfig.urlSlug || '').trim().toLowerCase() === 'intensivo') return true;
    return [eventConfig.name, eventConfig.label, eventConfig.title]
        .filter(Boolean)
        .some(value => {
            const normalized = String(value)
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, ' ')
                .trim();
            return normalized === 'intensivo freitas';
        });
}
function isIntensivoFreitasLockType(value) {
    const normalized = String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[\s_]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return normalized === 'intensivo' || normalized === 'intensivo-freitas';
}
function bookingLockEventTypes(eventType, eventConfig = {}) {
    const values = [
        eventType,
        eventConfig.eventType,
        eventConfig.name,
        eventConfig.label,
        eventConfig.title,
        eventConfig.modo
    ].filter(Boolean);
    const isModoLiga = values.some(value => {
        const type = String(value || '').toLowerCase().trim().replace(/[\s_]+/g, '-');
        return type === 'liga' || type === 'acesso' || type.includes('modo-liga');
    });
    const canonicalType = isModoLiga ? 'modo-liga' : (eventConfig.eventType || eventType);
    const isIntensivoFreitas = isIntensivoFreitasSchedule(eventType, eventConfig);
    const types = [eventType, canonicalType];
    if (isIntensivoFreitas) {
        types.push(eventConfig.name, eventConfig.label, eventConfig.title, 'intensivo-freitas', 'intensivo');
    }
    // O painel grava as travas do Treino Gratuito pelo nome do evento, não pelo ID.
    if (eventConfig.adminEventId === 'VZ12DUp0bGGrr9VX9Lsp') {
        types.push(eventConfig.name, eventConfig.label);
    }
    const isSoloLegacyEvent = String(eventConfig.urlSlug || '').trim().toLowerCase() === 'solo'
        && !eventConfig.eventType;
    if (isSoloLegacyEvent) {
        types.push(eventConfig.name, eventConfig.label, eventConfig.title);
    }
    return [...new Set(types.filter(Boolean))];
}
function bookingLockAppliesToEvent(lockData, eventType, eventConfig = {}) {
    const lockType = lockData?.eventType || lockData?.event_type || '';
    if (!lockType) return true;
    const eventTypes = bookingLockEventTypes(eventType, eventConfig);
    return eventTypes.includes(lockType)
        || (isIntensivoFreitasSchedule(eventType, eventConfig) && isIntensivoFreitasLockType(lockType))
        || (eventTypes.includes('modo-liga') && normalizeEventType(lockType) === 'modo-liga');
}
function matchesPermanentHourLock(lockData, eventType, eventConfig = {}) {
    if (!lockData || lockData.locked !== true) return false;
    return bookingLockAppliesToEvent(lockData, eventType, eventConfig);
}
function matchesExplicitlyUnlockedModoLigaHour(lockData, eventType, eventConfig = {}) {
    if (!lockData || lockData.locked !== false) return false;
    const rawLockType = lockData.eventType || lockData.event_type || '';
    if (!rawLockType) return false;
    const isModoLiga = [
        eventType,
        eventConfig.eventType,
        eventConfig.name,
        eventConfig.label,
        eventConfig.modo,
        eventConfig.adminEventId
    ].filter(Boolean).some(candidate => normalizeEventType(candidate) === 'modo-liga');
    return isModoLiga && normalizeEventType(rawLockType) === 'modo-liga';
}
function explicitlyUnlockedModoLigaHour(record, eventType, eventConfig = {}) {
    if (!matchesExplicitlyUnlockedModoLigaHour(record, eventType, eventConfig)) return null;
    const hour = parseInt(String(bookingLockHourValue(record)), 10);
    return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}
function bookingLockHourValue(record) {
    if (!record) return '';
    if (record.hour === 0) return 0;
    if (record.hour !== undefined && record.hour !== null && record.hour !== '') return record.hour;
    if (record.hh === 0) return 0;
    return record.hh ?? '';
}
function parseHourFromText(text) {
    const t = String(text || '').toLowerCase();
    const m1 = t.match(/\b(\d{1,2})\s*h\b/); if (m1) { const h = parseInt(m1[1], 10); if (h >= 0 && h <= 23) return `${h}h`; }
    const m2 = t.match(/\b(\d{1,2})\s*:\s*(\d{2})\b/); if (m2) { const h = parseInt(m2[1], 10); if (h >= 0 && h <= 23) return `${h}h`; }
    return null;
}
function parseDateFromText(text) {
    try {
        const n = normalizeText(text);
        const today = new Date();
        if (/\bhoje\b/.test(n)) return today.toISOString().slice(0, 10);
        if (/\bamanha\b/.test(n)) { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); }
        const m = n.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/);
        if (m) {
            const dd = parseInt(m[1], 10), MM = parseInt(m[2], 10), yyyy = m[3] ? parseInt(m[3], 10) : today.getFullYear();
            const y4 = yyyy < 100 ? 2000 + yyyy : yyyy;
            const ds = `${y4}-${String(MM).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
            const d = new Date(ds + 'T00:00:00'); if (!isNaN(d)) return ds;
        }
    } catch (_) { }
    return null;
}
let __faqKbCache = null;
async function loadFaqKb() {
    if (__faqKbCache !== null) return __faqKbCache;
    try {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDocs(collection(window.firebaseDb, 'faq_kb'));
        __faqKbCache = [];
        snap.forEach(d => { const data = d.data(); if (data?.q && data?.a) __faqKbCache.push({ q: String(data.q), a: String(data.a) }); });
        return __faqKbCache;
    } catch (_) { __faqKbCache = []; return __faqKbCache; }
}
async function smartChatAnswer(message) {
    const text = String(message || '');
    const ntext = normalizeText(text);
    // 1) FAQ KB por similaridade
    const kb = await loadFaqKb();
    let best = { score: 0, a: '' };
    for (const item of kb) {
        const s = similarity(ntext, item.q);
        if (s > best.score) best = { score: s, a: item.a };
    }
    if (best.score >= 0.72) return { answer: best.a, confidence: best.score };
    // 2) Intenções: preço / vagas / horários
    const ev = detectEventType(ntext);
    const hour = parseHourFromText(ntext);
    const date = parseDateFromText(ntext) || new Date().toISOString().slice(0, 10);
    const wantsPrice = /\b(preco|preço|valor|custa|quanto)\b/.test(ntext);
    const wantsVacancy = /\b(vaga|vagas|lotado|tem vaga|disponivel|disponível)\b/.test(ntext);
    const wantsHours = /\b(horario|horário|hora|horas|que horas)\b/.test(ntext);
    if (ev && (wantsPrice || wantsHours || wantsVacancy)) {
        // Horários: listar horários do evento
        if (wantsHours && !hour) {
            let slots = [];
            if (ev === 'modo-liga') slots = ['14h', '15h', '17h', '18h'];
            else if (ev === 'xtreino-tokens') slots = ['14h', '15h', '16h', '17h', '18h', '19h', '20h', '21h', '22h', '23h'];
            else if (ev === 'semanal-freitas') slots = ['20h', '21h', '22h'];
            else if (ev === 'camp-freitas') slots = ['19h', '20h', '21h', '22h', '23h'];
            return { answer: `⏰ Horários de ${scheduleConfig[ev]?.label || 'evento'}: ${slots.join(', ')}`, confidence: 0.9 };
        }
        // Preço: considerar preço por horário (ex.: 22h semanal = 7)
        if (wantsPrice) {
            const p = getEventPrice(ev, hour || '');
            return { answer: `💰 Valor de ${scheduleConfig[ev]?.label || 'Evento'}${hour ? ` (${hour})` : ''}: ${p.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, confidence: 0.9 };
        }
        // Vagas: usar checkSlotAvailability
        if (wantsVacancy && hour) {
            try {
                const scheduleStr = `${new Date(date + 'T00:00:00').toLocaleDateString('pt-BR', { weekday: 'long' })} - ${hour}`;
                const ok = await checkSlotAvailability(date, scheduleStr, ev);
                const cap = getEventCapacity(ev, hour, date);
                return { answer: ok ? `✅ Há vagas no ${hour} (${cap} no total) para ${scheduleConfig[ev]?.label || 'o evento'} em ${date.split('-').reverse().join('/')}.` : `❌ ${hour} está lotado para ${scheduleConfig[ev]?.label || 'o evento'} em ${date.split('-').reverse().join('/')}.`, confidence: 0.85 };
            } catch (_) { }
        }
    }
    // 3) Fallback leve: retorno vazio para usar canned
    return { answer: '', confidence: 0 };
}

// Inicializar chat
function initChat() {
    const chatToggle = document.getElementById('chatToggle');
    const chatWindow = document.getElementById('chatWindow');
    const chatClose = document.getElementById('chatClose');
    const chatInput = document.getElementById('chatInput');
    const chatSend = document.getElementById('chatSend');
    const onlineStatus = document.getElementById('onlineStatus');
    const offlineStatus = document.getElementById('offlineStatus');

    if (!chatToggle || !chatWindow) return;

    // Verificar horário de atendimento
    let isOnline = isBusinessHours();

    if (isOnline) {
        onlineStatus.classList.remove('hidden');
        offlineStatus.classList.add('hidden');
        const presence = document.getElementById('chatPresence');
        if (presence) presence.textContent = 'Online agora';
        chatInput.disabled = false;
        chatSend.disabled = false;
        chatInput.placeholder = 'Digite sua mensagem...';
    } else {
        onlineStatus.classList.add('hidden');
        offlineStatus.classList.remove('hidden');
        const presence = document.getElementById('chatPresence');
        if (presence) presence.textContent = 'Equipe offline';
        chatInput.disabled = true;
        chatSend.disabled = true;
        chatInput.placeholder = 'Fora do horário de atendimento';
    }

    // Toggle chat window
    chatToggle.addEventListener('click', () => {
        chatWindow.classList.toggle('hidden');
        const isOpen = !chatWindow.classList.contains('hidden');
        chatToggle.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
            chatInput.focus();
            // Carregar histórico quando abrir o chat
            loadChatHistory();
        }
    });

    // Fechar chat
    chatClose.addEventListener('click', () => {
        chatWindow.classList.add('hidden');
        chatToggle.setAttribute('aria-expanded', 'false');
    });

    // Enviar mensagem
    async function sendMessage() {
        const message = chatInput.value.trim();
        if (!message || !isOnline) return;
        const productCatalog = document.getElementById('chatProductCatalog');
        const shouldShowProductCatalog =
            productCatalog?.style.display !== 'none' &&
            /\b(preco|precos|valor|valores)\b/.test(normalizeText(message));

        function scrollProductCatalogIntoView() {
            const productCatalog = document.getElementById('chatProductCatalog');
            const messagePane = document.getElementById('chatMessages');
            if (!productCatalog || !messagePane) return;

            const paneRect = messagePane.getBoundingClientRect();
            const catalogRect = productCatalog.getBoundingClientRect();
            const catalogTop = messagePane.scrollTop + catalogRect.top - paneRect.top - messagePane.clientTop - 8;
            messagePane.scrollTo({ top: Math.max(0, catalogTop), behavior: 'smooth' });
        }

        // Adicionar mensagem do usuário
        addMessage(message, 'user');
        chatInput.value = '';

        // Tenta primeiro resposta inteligente
        try {
            const smart = await Promise.race([
                smartChatAnswer(message),
                new Promise(resolve => setTimeout(() => resolve(null), 1200))
            ]);
            if (smart && smart.answer) {
                showTypingIndicator();
                setTimeout(() => {
                    hideTypingIndicator();
                    addMessage(smart.answer, 'support');
                    if (shouldShowProductCatalog) scrollProductCatalogIntoView();
                }, 400);
                return;
            }
        } catch (_) { }

        // Respostas prontas (FAQ curto). Se não bater, encaminha para WhatsApp
        const textLower = message.toLowerCase();
        const whatsNumber = '5511949830454';
        const whatsLink = `https://wa.me/${whatsNumber}?text=${encodeURIComponent('Olá! Preciso de ajuda no site da PLATAFORMA FREITAS')}`;

        const canned = [
            // Valores e preços (prioridade alta)
            {
                match: ['valor', 'valores', 'preço', 'preços', 'quanto', 'custa', 'custo', 'precificar', 'orçamento', 'tabela', 'tabela de preços', 'preço dos', 'valor dos', 'quanto custa', 'quanto é', 'quanto sai', 'quanto fica', 'preço do', 'valor do', 'custo do', 'preço da', 'valor da', 'custo da', 'preço das', 'valor das', 'custo das', 'preço dos', 'valor dos', 'custo dos'],
                reply: 'Claro! Sensibilidade custa R$ 14,90, imagens aéreas começam em R$ 2,00, a planilha custa R$ 19,00 e o Passe de Elite custa R$ 8,00. A camisa oficial sai por R$ 119,90.\n\nNos eventos, os valores por vaga são: XTreino Freitas R$ 1,00, Modo Liga R$ 3,00, Campeonato Freitas R$ 8,00 e Semanal Freitas R$ 3,50.\n\nSe quiser, posso explicar algum deles.'
            },

            // Horários e funcionamento (prioridade alta)
            {
                match: ['horário', 'horários', 'hora', 'horas', 'que horas', 'funcionamento', 'atendimento', 'quando', 'disponível', 'disponibilidade', 'aberto', 'fechado', 'funciona', 'trabalha', 'atende', 'expediente', 'jornada', 'turno', 'período', 'tempo', 'schedule', 'time', 'hours', 'working', 'available', 'open', 'closed', 'business hours', 'operating hours'],
                reply: 'O chat fica disponível por aqui o tempo todo. Os horários dos treinos dependem do evento; você encontra a lista e as vagas na seção Eventos. Se preferir falar com a equipe, use o botão do WhatsApp.'
            },
            {
                match: ['online', 'disponível', 'atendendo', 'suporte'],
                reply: 'Estou por aqui para ajudar. Para falar diretamente com a equipe, toque no botão do WhatsApp; para conferir os treinos, veja a seção Eventos.'
            },

            // Tokens (prioridade alta)
            {
                match: ['token', 'tokens', 'comprar tokens', 'meus tokens', 'saldo', 'saldo de tokens', 'quantos tokens', 'tenho tokens', 'token balance', 'balance', 'crédito', 'créditos', 'moeda', 'moedas', 'pontos', 'pontuação', 'coin', 'coins', 'currency', 'wallet', 'carteira', 'dinheiro virtual', 'moeda virtual', 'comprar', 'adicionar tokens', 'recarregar', 'recarga', 'depositar', 'depósito', 'investir', 'investimento em tokens', 'token system', 'sistema de tokens', 'pagamento com token', 'pagar com token', 'usar token', 'gastar token', 'consumir token', 'token usado', 'tokens usados', 'token gasto', 'tokens gastos'],
                reply: 'Cada token custa R$ 1,00. Você pode usar seu saldo para pagar alguns eventos e acompanhar seus tokens em Minha Conta > Meus Tokens.'
            },

            // Preços e valores (prioridade baixa - só se não for horário ou token)
            {
                match: ['preço', 'preços', 'valor', 'valores', 'quanto', 'cust', 'custa', 'quanto custa', 'quanto é', 'quanto vale', 'cobrança', 'cobrar', 'pagar', 'pagamento', 'dinheiro', 'reais', 'r$', 'barato', 'caro', 'econômico', 'custo', 'gasto', 'investimento', 'vale a pena', 'compensa', 'financeiro', 'monetário', 'tarifa', 'taxa', 'valor total', 'preço final', 'desconto', 'promoção', 'oferta', 'liquidação', 'sale', 'price', 'cost', 'money', 'cheap', 'expensive', 'affordable'],
                reply: 'Claro! Sensibilidade custa R$ 14,90, imagens aéreas começam em R$ 2,00, a planilha custa R$ 19,00 e o Passe de Elite custa R$ 8,00. A camisa oficial sai por R$ 119,90.\n\nAs vagas de evento custam de R$ 1,00 a R$ 8,00, dependendo do treino. Quer saber o valor de algum evento específico?'
            },

            // Produtos digitais
            {
                match: ['sensibilidade', 'sensibilidades', 'sensis', 'configuração', 'config', 'configs', 'ajuste', 'ajustes', 'calibração', 'calibrar', 'mouse', 'teclado', 'dpi', 'fps', 'fps boost', 'otimização', 'otimizar', 'performance', 'rendimento', 'melhorar', 'melhoria', 'setup', 'settings', 'configurar', 'configurações', 'sens', 'sensibilidade do mouse', 'mouse sens', 'sens do mouse', 'sensibilidade da mira', 'mira', 'aim', 'apontar', 'apontamento', 'precisão', 'estabilidade', 'estável', 'controle', 'controlar', 'movimento', 'movimentação', 'crosshair', 'mira personalizada', 'personalizar', 'customizar', 'custom', 'personalização', 'personalizações', 'sensitivity', 'mouse sensitivity', 'aim sensitivity', 'game settings', 'jogo', 'gaming', 'gamer', 'free fire', 'ff', 'mobile', 'pc', 'android', 'ios', 'celular', 'computador', 'notebook', 'desktop', 'laptop', 'device', 'dispositivo', 'aparelho', 'equipamento', 'hardware', 'periférico', 'periféricos', 'mouse pad', 'mousepad', 'teclado mecânico', 'mechanical keyboard', 'gaming mouse', 'mouse gamer', 'teclado gamer', 'gaming keyboard', 'headset', 'fone', 'microfone', 'microphone', 'headphone', 'fone de ouvido', 'audio', 'som', 'sound', 'volume', 'vol', 'microfone', 'mic', 'micro', 'microfone gamer', 'gaming headset', 'headset gamer', 'fone gamer', 'gaming audio', 'audio gamer', 'som gamer', 'sound gamer', 'volume gamer', 'audio settings', 'configurações de áudio', 'configurações de som', 'configurações de audio', 'configurações de volume', 'configurações de microfone', 'configurações de mic', 'configurações de fone', 'configurações de headset', 'configurações de headphone', 'configurações de audio', 'configurações de som', 'configurações de volume', 'configurações de microfone', 'configurações de mic', 'configurações de fone', 'configurações de headset', 'configurações de headphone'],
                reply: 'A Sensibilidade para Free Fire custa R$ 14,90 e inclui configuração para PC, Android e iOS. Depois da compra, você encontra o produto em Minha Conta > Meus Produtos.'
            },
            {
                match: ['imagens aéreas', 'mapa', 'mapas', 'calls', 'bermuda', 'purgatório', 'kalahari', 'nova terra', 'solara'],
                reply: 'As imagens aéreas começam em R$ 2,00 por mapa. Temos Bermuda, Purgatório, Kalahari, Nova Terra e Solara. Depois da compra, elas ficam em Minha Conta > Meus Produtos.'
            },
            {
                match: ['planilha', 'planilhas', 'analise', 'análise', 'coach', 'analista'],
                reply: 'A Planilha de Análise custa R$ 19,00 e reúne dados e gráficos para coaches e analistas. Você pode baixar em Minha Conta > Meus Produtos.'
            },
            {
                match: ['passe', 'booyah', 'player id', 'id do jogador'],
                reply: 'O Passe de Elite custa R$ 8,00. Na compra, informe seu Player ID; depois da confirmação, a equipe valida e faz a entrega.'
            },
            {
                match: ['camisa', 'camiseta', 'roupa', 'física', 'entrega'],
                reply: 'A camisa oficial custa R$ 119,90 e é enviada para você. Na compra, escolha o tamanho e a cor e preencha o endereço de entrega.'
            },

            // Eventos e treinos
            {
                match: ['evento', 'eventos', 'treino', 'treinos', 'xtreino'],
                reply: 'Temos quatro opções: XTreino Freitas (R$ 1,00), Modo Liga (R$ 3,00), Campeonato Freitas (R$ 8,00) e Semanal Freitas (R$ 3,50). Na seção Eventos você vê os detalhes, horários e vagas para reservar.'
            },
            {
                match: ['modo liga', 'liga', 'competitivo'],
                reply: '🏆 XTREINO MODO LIGA\n\n💰 Valor: R$ 3,00\n⏰ Horários: 14h, 15h, 17h e 18h\n🎮 Modalidade: Misto | Squad | 2 quedas | 15 vagas\n🏅 Premiação: vaga em campeonato para o top da tabela\n\n🎯 Diferencial: transmissão ao vivo, cronograma e troféu.'
            },
            {
                match: ['camp freitas', 'camp', 'campeonato'],
                reply: '🏆 CAMPEONATO FREITAS\n\n💰 Valor: R$ 8,00 por vaga (promoção no site; de R$ 10,00)\n⏰ Horários: 19h, 20h, 21h, 22h e 23h\n🎮 Modalidade: Misto | Squad | 2 quedas por fase\n🏅 Premiação: R$ 4.000,00 + troféu\n\n🎯 Diferencial: transmissão ao vivo a partir das semifinais.'
            },
            {
                match: ['semanal', 'semanal freitas'],
                reply: '🏆 SEMANAL FREITAS\n\n💰 Valor: R$ 3,50 por vaga\n⏰ Horários: fases às 20h e 21h; final às 22h\n🎁 Bônus: vaga direta na final por R$ 7,00\n🎮 Modalidade: Misto | Squad | 2 quedas\n🏅 Premiação: R$ 65,00\n\n🎯 Diferencial: termina no mesmo dia e tem premiação em dinheiro.'
            },
            {
                match: ['xtreino freitas', 'xtreino', 'token', 'tokens', 'treino normal'],
                reply: '🎯 XTREINO FREITAS\n\n💰 Valor: R$ 1,00 por vaga (1 token)\n⏰ Horários: 14h às 23h\n🎮 Modalidade: Misto | Squad | 2 quedas\n🏅 Premiação: vaga em campeonato para o top da tabela\n\nTreino para equipes amadoras e profissionais, com tabela de pontuação, transmissão ao vivo e ranking.'
            },

            // Conta e pedidos
            {
                match: ['minha conta', 'conta', 'login', 'entrar', 'cadastro', 'registro'],
                reply: 'Você encontra Minha Conta no menu. Entre ou crie seu cadastro para consultar pedidos, tokens e downloads.'
            },
            {
                match: ['pedido', 'pedidos', 'compra', 'compras', 'histórico'],
                reply: 'Seus pedidos ficam em Minha Conta > Meus Pedidos. Por lá você acompanha o pagamento e encontra os links da reserva quando estiverem disponíveis.'
            },
            {
                match: ['download', 'baixar', 'meus produtos', 'produtos'],
                reply: 'Seus downloads ficam em Minha Conta > Meus Produtos. Lá você encontra sensibilidades, mapas e planilhas que comprou.'
            },

            // WhatsApp e grupos
            {
                match: ['whatsapp', 'grupo', 'link do grupo', 'id e senha', 'sala', 'discord'],
                reply: 'Quando a reserva estiver confirmada, os links da sala aparecem em Minha Conta > Meus Pedidos.'
            },
            {
                match: ['contato', 'falar', 'ajuda', 'suporte', 'problema'],
                reply: 'Claro, posso tentar ajudar por aqui. Se for algo sobre um pedido ou precisar falar com alguém da equipe, toque em Falar pelo WhatsApp.'
            },

            // Pagamento e cupons
            {
                match: ['pagamento', 'pagar', 'mercado pago', 'cartão', 'pix'],
                reply: 'Você pode pagar pelo Mercado Pago, com as opções disponíveis no checkout. Se aparecer algum erro, me conte o que aconteceu ou fale com a equipe pelo WhatsApp.'
            },
            {
                match: ['cupom', 'desconto', 'promoção', 'promo', 'código'],
                reply: 'Se você tiver um cupom, informe o código durante a compra. Alguns valem apenas para certos produtos ou eventos.'
            },

            // Informações gerais
            {
                match: ['freitas', 'mario', 'quem é', 'sobre', 'empresa'],
                reply: 'XTreino Freitas - Treinamentos e produtos para Free Fire. Mario Freitas e equipe especializada em estratégia e performance.'
            },
            {
                match: ['free fire', 'ff', 'jogo', 'gaming'],
                reply: 'Especialistas em Free Fire! Treinos, estratégias, sensibilidades, mapas e muito mais para melhorar sua performance.'
            },
            {
                match: ['obrigado', 'valeu', 'thanks', 'obg'],
                reply: 'Por nada! Se surgir outra dúvida, pode mandar por aqui.'
            },
            {
                match: ['oi', 'olá', 'hello', 'hi', 'bom dia', 'boa tarde', 'boa noite'],
                reply: 'Oi! Que bom ter você por aqui. Quer ajuda com algum produto, evento ou pedido?'
            }
        ];

        let matchedReply = '';

        // Sistema mais inteligente de matching
        for (const c of canned) {
            let matchFound = false;

            // Verificar matches exatos
            if (c.match.some(k => textLower.includes(k))) {
                matchFound = true;
            }

            // Verificar variações comuns
            if (!matchFound) {
                for (const keyword of c.match) {
                    // Variações com acentos
                    const variations = [
                        keyword,
                        keyword.replace('ç', 'c'),
                        keyword.replace('ã', 'a'),
                        keyword.replace('é', 'e'),
                        keyword.replace('í', 'i'),
                        keyword.replace('ó', 'o'),
                        keyword.replace('ú', 'u'),
                        keyword.replace('á', 'a'),
                        keyword.replace('ê', 'e'),
                        keyword.replace('ô', 'o'),
                        keyword.replace('â', 'a'),
                        keyword.replace('õ', 'o'),
                        keyword.replace('à', 'a'),
                        keyword.replace('è', 'e'),
                        keyword.replace('ì', 'i'),
                        keyword.replace('ò', 'o'),
                        keyword.replace('ù', 'u')
                    ];

                    if (variations.some(v => textLower.includes(v))) {
                        matchFound = true;
                        break;
                    }
                }
            }

            if (matchFound) {
                matchedReply = c.reply;
                break;
            }
        }

        if (!matchedReply) {
            // Tentar responder com base em palavras-chave genéricas
            if (textLower.includes('planilha') || textLower.includes('analise') || textLower.includes('analise') || textLower.includes('coach') || textLower.includes('analista')) {
                matchedReply = 'Planilhas de Análise: R$ 19,00. Para coaches e analistas. Inclui dados precisos e gráficos. Download em Minha Conta > Meus Produtos.';
            } else if (textLower.includes('mapa') || textLower.includes('call') || textLower.includes('bermuda') || textLower.includes('purgatorio') || textLower.includes('kalahari') || textLower.includes('solara') || textLower.includes('nova terra')) {
                matchedReply = 'Imagens Aéreas: R$ 2,00 por mapa. Escolha: Bermuda, Purgatório, Kalahari, Nova Terra, Solara. Baixe em Minha Conta > Meus Produtos.';
            } else if (textLower.includes('evento') || textLower.includes('treino') || textLower.includes('xtreino') || textLower.includes('liga') || textLower.includes('camp') || textLower.includes('semanal')) {
                matchedReply = '🎯 EVENTOS DISPONÍVEIS\n\n• XTREINO FREITAS — R$ 1,00 por vaga (1 token) | 14h–23h\n• XTREINO MODO LIGA — R$ 3,00 por vaga | 14h, 15h, 17h e 18h\n• CAMPEONATO FREITAS — R$ 8,00 por vaga (promoção no site; de R$ 10,00) | 19h–23h\n• SEMANAL FREITAS — R$ 3,50 por vaga | 20h, 21h e 22h\n\nConsulte a seção Eventos para ver os detalhes e reservar.';
            } else if (textLower.includes('conta') || textLower.includes('login') || textLower.includes('cadastro') || textLower.includes('registro')) {
                matchedReply = 'Acesse Minha Conta no menu. Faça login ou cadastre-se. Lá você vê pedidos, tokens, downloads e mais!';
            } else if (textLower.includes('download') || textLower.includes('baixar') || textLower.includes('produto')) {
                matchedReply = 'Downloads ficam em Minha Conta > Meus Produtos. Sensibilidades, mapas, planilhas - tudo lá!';
            } else if (textLower.includes('whatsapp') || textLower.includes('grupo') || textLower.includes('sala')) {
                matchedReply = 'Links de WhatsApp das salas aparecem em Minha Conta > Meus Pedidos quando seu pedido estiver confirmado.';
            } else if (textLower.includes('pagamento') || textLower.includes('pagar') || textLower.includes('mercado pago') || textLower.includes('cartao') || textLower.includes('pix')) {
                matchedReply = 'Aceitamos Mercado Pago (cartão, PIX, boleto). Pagamento seguro e rápido. Cupons de desconto disponíveis!';
            } else if (textLower.includes('cupom') || textLower.includes('desconto') || textLower.includes('promocao') || textLower.includes('promo')) {
                matchedReply = 'Cupons de desconto disponíveis! Digite o código na compra. Alguns são específicos para eventos ou loja.';
            } else {
                matchedReply = 'Não encontrei essa informação por aqui, mas a equipe pode ajudar. Toque em “Falar pelo WhatsApp” e conte o que você precisa.';
            }
        }

        // Mostrar indicador de digitação por um curto intervalo.
        showTypingIndicator();
        setTimeout(() => {
            hideTypingIndicator();
            addMessage(matchedReply, 'support');
            if (shouldShowProductCatalog) scrollProductCatalogIntoView();
        }, 650);
    }

    // Event listeners
    chatSend.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // Atualizar status a cada minuto
    setInterval(() => {
        const isOnlineNow = isBusinessHours();
        if (isOnlineNow !== isOnline) {
            isOnline = isOnlineNow;
            if (isOnline) {
                onlineStatus.classList.remove('hidden');
                offlineStatus.classList.add('hidden');
                const presence = document.getElementById('chatPresence');
                if (presence) presence.textContent = 'Online agora';
                chatInput.disabled = false;
                chatSend.disabled = false;
                chatInput.placeholder = 'Digite sua mensagem...';
            } else {
                onlineStatus.classList.add('hidden');
                offlineStatus.classList.remove('hidden');
                const presence = document.getElementById('chatPresence');
                if (presence) presence.textContent = 'Equipe offline';
                chatInput.disabled = true;
                chatSend.disabled = true;
                chatInput.placeholder = 'Fora do horário de atendimento';
            }
        }
    }, 60000);
}

// Mostrar indicador de "digitando..."
function showTypingIndicator() {
    const chatMessages = document.getElementById('chatMessages');
    const chatHistory = document.getElementById('chatHistory') || chatMessages;
    if (!chatMessages || !chatHistory) return;

    // Remover indicador anterior se existir
    const existingTyping = document.getElementById('typingIndicator');
    if (existingTyping) {
        existingTyping.remove();
    }

    const typingDiv = document.createElement('div');
    typingDiv.id = 'typingIndicator';
    typingDiv.className = 'flex items-center space-x-2 p-3 bg-gray-100 rounded-lg mb-2';
    typingDiv.innerHTML = `
        <div class="flex space-x-1">
            <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
            <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.1s"></div>
            <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
        </div>
        <span class="text-sm text-gray-500">Digitando...</span>
    `;

    chatHistory.appendChild(typingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Esconder indicador de "digitando..."
function hideTypingIndicator() {
    const typingIndicator = document.getElementById('typingIndicator');
    if (typingIndicator) {
        typingIndicator.remove();
    }
}

// Adicionar mensagem ao chat
function addMessage(text, sender) {
    const chatMessages = document.getElementById('chatMessages');
    const chatHistory = document.getElementById('chatHistory') || chatMessages;
    if (!chatMessages || !chatHistory) return;

    const messageDiv = document.createElement('div');
    const isUser = sender === 'user';
    const now = new Date();
    const time = now.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit'
    });

    messageDiv.className = `flex ${isUser ? 'justify-end' : 'justify-start'}`;
    const bubble = document.createElement('div');
    bubble.className = `chat-history-bubble${isUser ? ' chat-history-user' : ''}`;
    const messageText = document.createElement('p');
    messageText.className = 'chat-history-text';
    appendChatMessageContent(messageText, text);
    const timeLabel = document.createElement('span');
    timeLabel.className = 'chat-history-time';
    timeLabel.textContent = time;
    bubble.append(messageText, timeLabel);
    messageDiv.appendChild(bubble);

    chatHistory.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // Salvar mensagem no histórico
    saveMessageToHistory(text, sender, now.toISOString());
}

function appendChatMessageContent(container, value) {
    const text = String(value ?? '');
    const tokenPattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
    let cursor = 0;
    let match;

    while ((match = tokenPattern.exec(text)) !== null) {
        if (match.index > cursor) {
            container.appendChild(document.createTextNode(text.slice(cursor, match.index)));
        }

        if (match[1]) {
            const strong = document.createElement('strong');
            strong.textContent = match[1];
            container.appendChild(strong);
        } else {
            const link = document.createElement('a');
            link.href = match[3];
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.className = 'underline hover:no-underline';
            link.textContent = match[2];
            container.appendChild(link);
        }

        cursor = tokenPattern.lastIndex;
    }

    if (cursor < text.length) {
        container.appendChild(document.createTextNode(text.slice(cursor)));
    }
}

// Salvar mensagem no histórico (localStorage)
function saveMessageToHistory(text, sender, timestamp) {
    try {
        const history = getChatHistory();
        history.push({ text, sender, timestamp });
        // Manter apenas as últimas 100 mensagens
        if (history.length > 100) {
            history.shift();
        }
        localStorage.setItem('chatHistory', JSON.stringify(history));
    } catch (e) {
        
    }
}

function moveProductCatalogIntoChatHistory() {
    const catalog = document.getElementById('chatProductCatalog');
    const chatHistory = document.getElementById('chatHistory');
    if (!catalog || !chatHistory) return;

    catalog.style.display = 'block';
    chatHistory.appendChild(catalog);

    try {
        const history = getChatHistory().filter(item => item.type !== 'productCatalog');
        history.push({ type: 'productCatalog', timestamp: new Date().toISOString() });
        if (history.length > 100) history.shift();
        localStorage.setItem('chatHistory', JSON.stringify(history));
    } catch (_) {}
}

// Carregar histórico do chat
function loadChatHistory() {
    try {
        const history = getChatHistory();
        const chatMessages = document.getElementById('chatMessages');
        const chatHistory = document.getElementById('chatHistory') || chatMessages;
        if (!chatMessages || !chatHistory) return;
        const productCatalog = document.getElementById('chatProductCatalog');
        if (productCatalog && chatHistory.contains(productCatalog)) productCatalog.remove();

        // Restaure as mensagens e reposicione o catálogo no marcador salvo da conversa.
        chatHistory.innerHTML = '';

        // Adicionar todas as mensagens do histórico
        history.forEach(msg => {
            if (msg.type === 'productCatalog') {
                if (productCatalog) {
                    productCatalog.style.display = 'block';
                    chatHistory.appendChild(productCatalog);
                }
                return;
            }
            const messageDiv = document.createElement('div');
            const isUser = msg.sender === 'user';
            const date = new Date(msg.timestamp);
            const time = Number.isNaN(date.getTime()) ? 'Agora' : date.toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit'
            });

            messageDiv.className = `flex ${isUser ? 'justify-end' : 'justify-start'}`;
            const bubble = document.createElement('div');
            bubble.className = `chat-history-bubble${isUser ? ' chat-history-user' : ''}`;
            const messageText = document.createElement('p');
            messageText.className = 'chat-history-text';
            appendChatMessageContent(messageText, msg.text);
            const timeLabel = document.createElement('span');
            timeLabel.className = 'chat-history-time';
            timeLabel.textContent = time;
            bubble.append(messageText, timeLabel);
            messageDiv.appendChild(bubble);
            chatHistory.appendChild(messageDiv);
        });

        chatMessages.scrollTop = chatMessages.scrollHeight;
    } catch (e) {
        
    }
}

// Obter histórico do localStorage
function getChatHistory() {
    try {
        const stored = localStorage.getItem('chatHistory');
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        return [];
    }
}

// Limpar histórico do chat
function clearChatHistory() {
    showConfirm('Limpar Histórico', 'Deseja limpar todo o histórico de conversas? Esta ação não pode ser desfeita.', 'Limpar', 'Cancelar').then((confirmed) => {
        if (confirmed) {
            localStorage.removeItem('chatHistory');
            const chatHistory = document.getElementById('chatHistory');
            const chatMessages = document.getElementById('chatMessages');
            const productCatalog = document.getElementById('chatProductCatalog');
            if (productCatalog && chatHistory?.contains(productCatalog)) productCatalog.remove();
            if (chatHistory) {
                chatHistory.innerHTML = `
                    <div class="flex justify-start">
                        <div class="chat-history-bubble">
                            <p class="chat-history-text">Histórico limpo! Como posso ajudá-lo hoje?</p>
                            <span class="chat-history-time">Agora</span>
                        </div>
                    </div>
                `;
                if (productCatalog) {
                    productCatalog.style.display = 'none';
                    productCatalog.dataset.openedFromPrices = 'false';
                    chatHistory.after(productCatalog);
                }
            }
            if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
            showSuccessToast('Histórico limpo com sucesso!');
        }
    });
}

async function openChatProduct(productId) {
    const productAliases = {
        sensibilidades: ['sensibilidade'],
        imagens: ['imagem', 'mapa'],
        planilhas: ['planilha'],
        'passe-booyah': ['passe', 'booyah']
    };
    const normalize = value => String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const aliases = productAliases[productId] || [normalize(productId)];

    // Os produtos são administráveis no Firestore; carregue a versão ativa antes de abrir.
    try {
        await loadProductsFromFirestore();
    } catch (_) {}

    const match = Object.entries(scheduleConfig).find(([id, config]) => {
        if (!config?.isProduct) return false;
        const searchable = normalize(`${id} ${config.label || ''} ${config.category || ''}`);
        return id === productId || aliases.some(alias => searchable.includes(normalize(alias)));
    });

    if (match) {
        document.getElementById('chatWindow')?.classList.add('hidden');
        document.getElementById('chatToggle')?.setAttribute('aria-expanded', 'false');
        openScheduleModal(match[0]);
        return;
    }

    // Se o produto estiver desativado/removido, encaminha para a loja em vez de abrir outro item.
    if (typeof switchMainTab === 'function') switchMainTab('loja');
    showToast('Esse produto não está disponível para compra no momento.', 3500);
}
window.openChatProduct = openChatProduct;

// Abrir WhatsApp diretamente
function openWhatsAppDirect() {
    const whatsNumber = '5511949830454';
    const message = encodeURIComponent('Olá! Preciso de ajuda no site da PLATAFORMA FREITAS');
    const whatsLink = `https://wa.me/${whatsNumber}?text=${message}`;
    window.open(whatsLink, '_blank');
}

// Carregar notícias do Firestore
async function loadNewsFromFirestore() {
    try {
        if (!window.firebaseDb) return;

        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const newsRef = collection(window.firebaseDb, 'news');
        const snapshot = await getDocs(newsRef);

        const news = [];
        snapshot.forEach(doc => {
            news.push(doc.data());
        });

        // Ordenar por data (mais recente primeiro)
        news.sort((a, b) => new Date(b.date) - new Date(a.date));

        // Guardar lista global para o modal
        window._newsList = news;

        // Garantir modal de notícia no DOM
        ensureNewsModal();

        // Renderizar notícias
        const container = document.getElementById('newsContainer');
        if (!container) return;

        container.innerHTML = '';

        if (news.length === 0) {
            container.innerHTML = `
                <div class="col-span-full flex items-center justify-center py-12">
                    <p class="text-gray-500">Nenhuma notícia disponível no momento.</p>
                </div>
            `;
            return;
        }

        // Apply animations after rendering
        setTimeout(() => {
            reinitAnimations(container);
        }, 50);

        // função de truncar texto para o card
        const truncate = (txt, max = 160) => {
            try {
                const s = String(txt || '');
                if (s.length <= max) return s;
                return s.slice(0, max).trimEnd() + '…';
            } catch (_) { return ''; }
        };

        news.forEach((raw, idx) => {
            const newsItem = { ...raw };
            // Normalizar data (Timestamp do Firestore ou string)
            const asDate = newsItem.date?.toDate ? newsItem.date.toDate() : (newsItem.date ? new Date(newsItem.date) : new Date());
            // Normalizar imagem (aceita imageUrl ou image)
            newsItem.imageUrl = newsItem.imageUrl || newsItem.image || '';
            const newsCard = document.createElement('article');
            newsCard.className = 'bg-white rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-shadow duration-300 border border-gray-200';

            const date = asDate;
            const formattedDate = date.toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            });

            // Determinar ícone baseado no tipo de notícia
            let iconClass = 'fas fa-newspaper';
            let category = 'Notícia';

            if (newsItem.title.toLowerCase().includes('evento') || newsItem.title.toLowerCase().includes('treino')) {
                iconClass = 'fas fa-calendar-alt';
                category = 'Evento';
            } else if (newsItem.title.toLowerCase().includes('aviso') || newsItem.title.toLowerCase().includes('pausa')) {
                iconClass = 'fas fa-bell';
                category = 'Aviso';
            } else if (newsItem.title.toLowerCase().includes('confirmado') || newsItem.title.toLowerCase().includes('verificado')) {
                iconClass = 'fas fa-check-circle';
                category = 'Confirmado';
            }

            const hasImage = newsItem.imageUrl && typeof newsItem.imageUrl === 'string';
            const headerHtml = hasImage
                ? `<div class="h-48 overflow-hidden bg-gray-100"><img src="${newsItem.imageUrl}" alt="${newsItem.title}" class="w-full h-48 object-cover" loading="lazy" referrerpolicy="no-referrer" /></div>`
                : '';

            const contentPreview = truncate(newsItem.content, 180);
            newsCard.innerHTML = `
                ${headerHtml}
                <div class="p-6">
                    <div class="text-sm text-blue-matte mb-2">${category}</div>
                    <h3 class="text-xl font-bold mb-3 text-gray-800">${newsItem.title}</h3>
                    <p class="text-gray-600 mb-4">${contentPreview}</p>
                    <div class="flex items-center justify-between text-sm text-gray-500 mb-3">
                        <span>Por: ${newsItem.author}</span>
                        <span>${formattedDate}</span>
                    </div>
                </div>
            `;

            container.appendChild(newsCard);
        });

    } catch (error) {
        
        const container = document.getElementById('newsContainer');
        if (container) {
            container.innerHTML = `
                <div class="col-span-full flex items-center justify-center py-12">
                    <p class="text-red-500">Erro ao carregar notícias.</p>
                </div>
            `;
        }
    }
}

// Modal de notícias
function ensureNewsModal() {
    if (document.getElementById('newsModal')) return;
    const modal = document.createElement('div');
    modal.id = 'newsModal';
    modal.className = 'fixed inset-0 z-50 hidden';
    modal.innerHTML = `
        <div class="absolute inset-0 bg-black bg-opacity-60" onclick="closeNewsModal()"></div>
        <div class="relative max-w-3xl w-[92%] md:w-[800px] mx-auto my-8 bg-white rounded-2xl shadow-xl overflow-hidden">
            <div id="newsModalHeader"></div>
            <div class="p-6">
                <div class="text-sm text-blue-matte mb-2" id="newsModalCategory"></div>
                <h3 class="text-2xl font-bold mb-3 text-gray-800" id="newsModalTitle"></h3>
                <div class="text-sm text-gray-500 mb-4" id="newsModalMeta"></div>
                <div class="prose max-w-none text-gray-700" id="newsModalContent"></div>
                <div class="mt-6 flex justify-end">
                    <button class="px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50" onclick="closeNewsModal()">Fechar</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(modal);
    // Esc para fechar
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNewsModal(); });
}

window.openNewsModal = function (index) {
    const list = window._newsList || [];
    const item = list[index];
    if (!item) return;
    const date = item.date?.toDate ? item.date.toDate() : (item.date ? new Date(item.date) : new Date());
    const meta = `${item.author || ''} • ${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
    const img = item.imageUrl || item.image || '';
    // Abrir imagem completa no modal
    const header = img ? `<img src="${img}" alt="${item.title || ''}" class="w-full object-contain max-h-[70vh] bg-black" loading="lazy" referrerpolicy="no-referrer" />` : '';
    document.getElementById('newsModalHeader').innerHTML = header;
    document.getElementById('newsModalCategory').textContent = '';
    document.getElementById('newsModalTitle').textContent = item.title || '';
    document.getElementById('newsModalMeta').textContent = meta;
    document.getElementById('newsModalContent').textContent = item.content || '';
    document.getElementById('newsModal').classList.remove('hidden');
}

window.closeNewsModal = function () {
    const m = document.getElementById('newsModal');
    if (m) m.classList.add('hidden');
}

// Função para abrir modal do FAQ
window.openFAQModal = function (faqId) {
    const faqData = {
        'faq1': {
            title: 'Treinos Modo Liga',
            content: `
                <p>Os <strong>Treinos Modo Liga</strong> são compostos por <strong>2 quedas consecutivas</strong> (15 times) no formato competitivo.</p>
                <p>As partidas acontecem em <strong>salas Modo Liga</strong>, com visibilidade ativa, simulando o ambiente dos grandes campeonatos.</p>
                <p>O <strong>Top 1 de cada horário</strong> ganha vaga no <strong>Camp Freitas</strong> como premiação.</p>
                <p class="text-blue-600 font-medium">💡 <strong>Ideal para equipes que buscam treinar em formato profissional e conquistar espaço no cenário.</strong></p>
            `
        },
        'faq2': {
            title: 'Cancelamento de Inscrição',
            content: `
                <p>Após o pagamento, a inscrição não pode ser cancelada, pois o slot é reservado exclusivamente para sua equipe.</p>
                <p>Porém, se houver erro de horário, duplicidade ou imprevisto, entre em contato com o suporte antes do início da sala — analisamos caso a caso.</p>
                <p class="text-orange-600 font-medium">⚠ Sempre confirme o horário e nome da equipe antes de finalizar o pagamento.</p>
            `
        },
        'faq3': {
            title: 'Formas de Pagamento',
            content: `
                <p>Aceitamos:</p>
                <ul class="list-disc list-inside space-y-1 ml-4">
                    <li>Pix (instantâneo)</li>
                    <li>Pix Copia e Cola</li>
                    <li>Transferência bancária</li>
                    <li>PAYPAL (em casos específicos)</li>
                </ul>
                <p class="text-green-600 font-medium">⚡ Pagamentos confirmados garantem a vaga automaticamente.</p>
            `
        },
        'faq4': {
            title: 'Grupos das Salas',
            content: `
                <p>Assim que sua inscrição é confirmada, você recebe o link do grupo oficial (whatsapp), aqui mesmo no site. Vá em "meus pedidos" e clique em "acessar grupo de whatsapp"</p>
                <p>Lá serão enviadas as informações da sala (ID e senha) e as atualizações do cronograma.</p>
                <p class="text-blue-600 font-medium">💬 Fique atento — o ID e a Senha são enviados cerca de 5 minutos antes do início da partida.</p>
            `
        },
        'faq5': {
            title: 'Premiações',
            content: `
                <p>Sim! Em muitos horários, os Top 1 dos treinos recebem vagas gratuitas para os campeonatos ou bônus especiais.</p>
                <p>Além disso, os associados participam de premiações exclusivas e sorteios mensais.</p>
                <p class="text-yellow-600 font-medium">🎁 Treine, ganhe destaque e conquiste prêmios com a Org Freitas.</p>
            `
        },
        'faq6': {
            title: 'Benefícios de Associado',
            content: `
                <p>Os associados têm acesso a benefícios exclusivos, como:</p>
                <ul class="list-disc list-inside space-y-1 ml-4">
                    <li>Concorrer a campeonatos com vantagens</li>
                    <li>Concorrer a troféus e banners personalizados</li>
                    <li>Jogar até 10 horários por dia</li>
                    <li>Participar de ranking geral das melhores equipes do Mês</li>
                </ul>
                <p class="text-purple-600 font-medium">📢 Ser associado é ter prioridade e visibilidade dentro da comunidade Freitas.</p>
            `
        },
        'faq7': {
            title: 'Horários dos Treinos',
            content: `
                <p>Os treinos podem ser reservados em qualquer dia com horário disponível no site, inclusive aos sábados e domingos. No Modo Liga, também há o horário de 00h00.</p>
                <p>As vagas são limitadas e organizadas por horário.</p>
                <p class="text-blue-600 font-medium">💡 Compre suas vagas com antecedência e garanta seu espaço.</p>
            `
        },
        'faq8': {
            title: 'Resgate da Premiação',
            content: `
                <p>Após o resultado oficial ser divulgado, um representante da Org Freitas entrará em contato com o líder da equipe premiada via WhatsApp para confirmar os dados de pagamento.</p>
                <p>O prêmio é enviado diretamente ao responsável cadastrado na inscrição, dentro do prazo informado no regulamento.</p>
                <p class="text-green-600 font-medium">💬 Certifique-se de que o número de contato esteja correto no momento da inscrição para evitar atrasos no resgate.</p>
            `
        },
        'faq9': {
            title: 'Modalidade do Jogo',
            content: `
                <p>A modalidade é Misto, ou seja, permitimos jogadores de todas as plataformas (mobile, emulador e iPad).</p>
                <p class="text-blue-600 font-medium">💡 O foco é oferecer treinos equilibrados, acessíveis e competitivos para todos os estilos de jogo.</p>
            `
        }
    };

    const faq = faqData[faqId];
    if (faq) {
        document.getElementById('faqModalTitle').textContent = faq.title;
        document.getElementById('faqModalContent').innerHTML = faq.content;
        document.getElementById('faqModal').classList.remove('hidden');
    }
}

// Função para fechar modal do FAQ
window.closeFAQModal = function () {
    document.getElementById('faqModal').classList.add('hidden');
}

// ==================== SMOOTH ANIMATIONS SYSTEM ====================

// Initialize fade-in animations for cards
function initFadeInAnimations() {
    const cards = document.querySelectorAll('.product-card, .news-card, article');
    cards.forEach((card, index) => {
        card.classList.add('fade-in');
        if (index < 4) {
            card.classList.add(`fade-in-delay-${index + 1}`);
        }

        // Use Intersection Observer for better performance
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1 });

        observer.observe(card);
    });
}

// Initialize scroll reveal animations
function initScrollReveal() {
    const elements = document.querySelectorAll('section, h2, h3');
    elements.forEach(el => {
        el.classList.add('scroll-reveal');

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

        observer.observe(el);
    });
}

// Handle lazy loaded images
function initLazyImageAnimations() {
    const images = document.querySelectorAll('img[loading="lazy"]');
    images.forEach(img => {
        // Se a imagem já está carregada, marcar como loaded imediatamente
        if (img.complete && img.naturalHeight !== 0) {
            img.classList.add('loaded');
        } else {
            // Adicionar listeners para quando a imagem carregar
            const handleLoad = () => {
                img.classList.add('loaded');
            };

            img.addEventListener('load', handleLoad);
            img.addEventListener('error', handleLoad); // Mostrar mesmo se houver erro

            // Fallback: se a imagem já carregou mas o evento não disparou
            if (img.complete) {
                setTimeout(() => {
                    if (!img.classList.contains('loaded')) {
                        img.classList.add('loaded');
                    }
                }, 100);
            }
        }
    });
    // Garantir que imagens não fiquem invisíveis por muito tempo (fallback geral)
    setTimeout(() => {
        images.forEach(img => {
            if (!img.classList.contains('loaded')) {
                img.classList.add('loaded');
            }
        });
    }, 2000);

    // Também verificar todas as imagens sem loading="lazy" para garantir que apareçam
    const allImages = document.querySelectorAll('img:not([loading="lazy"])');
    allImages.forEach(img => {
        img.style.opacity = '1'; // Forçar visibilidade
    });
}

// Main initialization function
function initSmoothAnimations() {
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initFadeInAnimations();
            initScrollReveal();
            initLazyImageAnimations();
        });
    } else {
        // DOM already loaded
        setTimeout(() => {
            initFadeInAnimations();
            initScrollReveal();
            initLazyImageAnimations();
        }, 100);
    }
}

// Re-initialize animations when new content is loaded (e.g., news, products)
function reinitAnimations(container) {
    if (!container) return;
    const newCards = container.querySelectorAll('.product-card, .news-card, article, .min-w-full');
    newCards.forEach((card, index) => {
        card.classList.add('fade-in');
        if (index < 4) {
            card.classList.add(`fade-in-delay-${index + 1}`);
        }

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1 });

        observer.observe(card);
    });

    // Also handle images in the container
    const images = container.querySelectorAll('img');
    images.forEach(img => {
        if (img.hasAttribute('loading') && img.getAttribute('loading') === 'lazy') {
            // Imagens lazy
            if (img.complete && img.naturalHeight !== 0) {
                img.classList.add('loaded');
            } else {
                const handleLoad = () => {
                    img.classList.add('loaded');
                };
                img.addEventListener('load', handleLoad);
                img.addEventListener('error', handleLoad);

                // Fallback
                if (img.complete) {
                    setTimeout(() => {
                        if (!img.classList.contains('loaded')) {
                            img.classList.add('loaded');
                        }
                    }, 100);
                }
            }
        } else {
            // Imagens sem lazy - garantir que apareçam
            img.style.opacity = '1';
        }
    });
    // Fallback: forçar mostrar imagens no container após curto timeout
    setTimeout(() => {
        images.forEach(img => {
            if (!img.classList.contains('loaded')) img.classList.add('loaded');
            img.style.opacity = '1';
        });
    }, 1500);
}

// Make functions globally available
window.reinitAnimations = reinitAnimations;
window.initSmoothAnimations = initSmoothAnimations;

// --- Agendamento nativo (Firestore + Netlify Function) ---
const scheduleConfig =
{
    'modo-liga': { label: 'XTreino Modo Liga', price: 3.00, vagas: 15 },
    'camp-freitas': { label: 'Camp Freitas', price: 8.00, startDate: '2026-01-12', slots: ['19h', '20h', '21h', '22h', '23h'] },
    'camp-final': { label: 'Vaga Direto na Final', price: 100.00 },
    'semanal-freitas': { label: 'Semanal Freitas', price: 3.50 },
    'xtreino-tokens': { label: 'XTreino Tokens', price: 1.00 },
    // Produtos da loja virtual
    // 'sensibilidades': { label: 'Sensibilidade no Free Fire – PC / Android / iOS', price: 8.00, isProduct: true },
    // 'imagens': { label: 'Imagens Aéreas dos Mapas', price: 2.00, isProduct: true },
    // 'planilhas': { label: 'Planilha de Análise de Times', price: 19.00, isProduct: true },
    // 'passe-booyah': { label: 'Passe de Elite', price: 11.00, isProduct: true },
    // 'camisa': { label: 'Camisa Oficial Org Freitas', price: 89.90, isProduct: true }
};
const CAMP_SEASON_7_START_DATE = '2026-12-21';
const CAMP_SEASON_7_RESERVATION_START_DATE = '2027-01-04';
const CAMP_SEASON_8_START_DATE = '2027-01-25';

function isCampSeason7Name(value) {
    const name = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return name.includes('camp') && /\bseason\s*7\b/.test(name);
}

function isCampSeason7ScheduleConfig(config) {
    return config?.dateScopedEventLinks === true && isCampSeason7Name(config.label);
}

function isCampSeason8Name(value) {
    const name = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return name.includes('camp') && (/\bseason\s*8\b/.test(name) || name.includes('camp-s8'));
}

function isCampSeason8ScheduleConfig(config) {
    return String(config?.urlSlug || '').trim().replace(/^\/+/, '').toLowerCase() === 'camp-s8'
        || isCampSeason8Name(config?.label || config?.name || config?.title);
}

function campSeason7ModalLabel(value) {
    const [, month, day] = CAMP_SEASON_7_START_DATE.match(/^\d{4}-(\d{2})-(\d{2})$/) || [];
    if (!month || !day) return String(value || 'Evento');
    return String(value || 'Evento').replace(
        /(\bin[ií]cio\s*:?\s*)\d{1,2}\/\d{1,2}/i,
        (_, prefix) => `${prefix}${day}/${month}`,
    );
}

function getActiveScheduleConfig(eventType) {
    const modal = document.getElementById('scheduleModal');
    const requestedType = eventType || modal?.dataset?.eventType;
    const adminEventId = modal?.dataset?.adminEventId;
    const exactConfig = adminEventId ? scheduleConfig[adminEventId] : null;
    if (exactConfig && (!requestedType || requestedType === modal?.dataset?.eventType
        || requestedType === exactConfig.eventType || requestedType === adminEventId)) {
        return exactConfig;
    }
    return scheduleConfig[requestedType] || {};
}

function isSoloScheduleConfig(config) {
    return String(config?.urlSlug || '').trim().replace(/^\/+/, '').toLowerCase() === 'solo';
}

function updateScheduleParticipantLabels(isSoloPlayerEvent) {
    const section = document.getElementById('teamsSection');
    if (!section) return;
    const heading = section.querySelector('h4');
    const description = section.querySelector('p');
    const addButton = section.querySelector('button[onclick="addTeam()"]');
    if (heading) heading.textContent = isSoloPlayerEvent ? 'Dados do Jogador' : 'Dados do Time';
    if (description) {
        description.textContent = isSoloPlayerEvent
            ? 'Nick, e-mail e WhatsApp obrigatórios'
            : 'Logo opcional · demais campos obrigatórios';
    }
    if (addButton) {
        addButton.innerHTML = `<i class="fas fa-plus text-xs"></i> ${isSoloPlayerEvent ? 'Jogador' : 'Time'}`;
    }
}

function getActiveEventRegistrationMetadata() {
    const modal = document.getElementById('scheduleModal');
    const config = getActiveScheduleConfig(modal?.dataset?.eventType);
    if (!config.adminEventId) return {};
    return {
        adminEventId: config.adminEventId,
        ...(config.dateScopedEventLinks ? { eventLinkDateScoped: true } : {}),
    };
}

// Função para controlar a exibição da seleção de marcas Android
function handlePlatformChange() {
    const platformSelect = document.getElementById('platformSelect');
    const androidBrandContainer = document.getElementById('androidBrandContainer');
    const androidBrandSelect = document.getElementById('androidBrandSelect');

    if (platformSelect && androidBrandContainer && androidBrandSelect) {
        if (platformSelect.value === 'android') {
            androidBrandContainer.classList.remove('hidden');
            androidBrandSelect.required = true;
        } else {
            androidBrandContainer.classList.add('hidden');
            androidBrandSelect.required = false;
            androidBrandSelect.value = '';
        }
    }
}

// Função para adicionar opções específicas de cada produto
function addProductOptions(productId) {
    const form = document.getElementById('schedForm');
    let container = document.getElementById('productOptions');
    if (!container) {
        container = document.createElement('div');
        container.id = 'productOptions';
    }

    // Chamado somente para cfg.isProduct: deixar os dados do produto como item 1 do modal.
    container.className = '';
    container.innerHTML = '';
    const selectedTimeInput = form?.querySelector('#schedSelectedTime');
    if (form) {
        if (selectedTimeInput?.parentElement === form) {
            selectedTimeInput.after(container);
        } else {
            form.prepend(container);
        }
    }

    switch (productId) {
        case 'sensibilidades':
            // Sensibilidades com seleção de plataforma
            container.innerHTML = `
                <div class="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-100">
                    <div class="space-y-3 mb-5">
                        <label class="block text-sm font-medium text-gray-700">
                            <svg class="w-4 h-4 inline mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path>
                            </svg>
                            Escolha sua plataforma:
                        </label>
                        <select id="platformSelect" class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-gray-700" onchange="handlePlatformChange()">
                            <option value="">Selecione uma plataforma</option>
                            <option value="pc">🖥️ PC (Windows)</option>
                            <option value="android">📱 Android</option>
                            <option value="ios">🍎 iOS (iPhone/iPad)</option>
                        </select>
                        
                        <div id="androidBrandContainer" class="hidden">
                            <label class="block text-sm font-medium text-gray-700">
                                <svg class="w-4 h-4 inline mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"></path>
                                </svg>
                                Escolha a marca do seu dispositivo:
                            </label>
                            <select id="androidBrandSelect" class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-gray-700">
                                <option value="">Selecione a marca</option>
                                <option value="samsung">📱 Samsung</option>
                                <option value="motorola">📱 Motorola</option>
                                <option value="lg">📱 LG</option>
                                <option value="xiaomi">📱 Xiaomi</option>
                            </select>
                        </div>
                        
                        <p class="text-xs text-gray-500">O arquivo será personalizado para sua plataforma e dispositivo escolhidos</p>
                    </div>

                    <div class="flex items-center mb-4">
                        <div class="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center mr-3">
                            <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543-.826-2.37.37-2.37.996.608 2.296.07 2.572-1.065z"></path>
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
                            </svg>
                        </div>
                        <h4 class="text-lg font-semibold text-gray-800">Configuração Completa</h4>
                    </div>
                    <p class="text-gray-600 text-sm mb-4">Inclui: Sensibilidade otimizada, Pack de Otimização, Configuração Completa, Aprimoramento de Mira e Reação.</p>
                </div>
            `;
            break;

        case 'imagens':
            // Opções para imagens aéreas (checkboxes com IDs padronizados)
            container.innerHTML = `
                <div class="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-xl p-6 border border-blue-100">
                    <div class="flex items-center mb-4">
                        <div class="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center mr-3">
                            <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"></path>
                            </svg>
                        </div>
                        <h4 class="text-lg font-semibold text-gray-800">Selecionar Mapas</h4>
                    </div>
                    <div class="grid md:grid-cols-2 gap-4">
                        <label class="flex items-center gap-3 p-3 border rounded-lg bg-white"><input type="checkbox" name="mapOption" value="bermuda" class="w-4 h-4"> <span>Bermuda</span></label>
                        <label class="flex items-center gap-3 p-3 border rounded-lg bg-white"><input type="checkbox" name="mapOption" value="purgatorio" class="w-4 h-4"> <span>Purgatório</span></label>
                        <label class="flex items-center gap-3 p-3 border rounded-lg bg-white"><input type="checkbox" name="mapOption" value="kalahari" class="w-4 h-4"> <span>Kalahari</span></label>
                        <label class="flex items-center gap-3 p-3 border rounded-lg bg-white"><input type="checkbox" name="mapOption" value="solara" class="w-4 h-4"> <span>Solara</span></label>
                        <label class="flex items-center gap-3 p-3 border rounded-lg bg-white"><input type="checkbox" name="mapOption" value="novaterra" class="w-4 h-4"> <span>Nova Terra</span></label>
                        </div>
                    <div class="mt-4 bg-blue-100 rounded-lg p-3">
                        <div class="flex items-center">
                            <svg class="w-4 h-4 text-blue-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                            </svg>
                            <span class="text-sm text-blue-800 font-medium"><span id="aerialPricingSummary"></span> • Selecionados: <b id="mapsCount">0</b> • Total: <b id="mapsPrice">R$ 0,00</b></span>
                        </div>
                    </div>
                </div>
            `;
            // Atualizar contagem/preço conforme seleção
            (function () {
                const pricingSummary = document.getElementById('aerialPricingSummary');
                if (pricingSummary) pricingSummary.textContent = getAerialPriceSummary(productId);
                const update = () => {
                    const count = document.querySelectorAll('input[name="mapOption"]:checked').length;
                    const price = count ? getAerialPrice(productId, count) : 0;
                    const c = document.getElementById('mapsCount'); if (c) c.textContent = String(count);
                    const p = document.getElementById('mapsPrice'); if (p) p.textContent = formatAerialPrice(price);
                    updateProductPrice(productId);
                };
                document.querySelectorAll('input[name="mapOption"]').forEach(i => i.addEventListener('change', update));
                update();
            })();
            break;

        case 'planilhas':
            // Planilhas
            container.innerHTML = `
                <div class="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-6 border border-green-100">
                    <div class="flex items-center mb-4">
                        <div class="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center mr-3">
                            <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>
                            </svg>
                        </div>
                        <h4 class="text-lg font-semibold text-gray-800">Análises Profissionais</h4>
                    </div>
                    <p class="text-gray-600 text-sm">Para coachs e analistas: análises (kills, dano, tempo), gráficos, ajuste total e vídeo explicativo.</p>
                </div>
            `;
            break;

        case 'passe-booyah':
        case 'passe':
            // Opções para passe Booyah
            container.innerHTML = `
                <div class="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-6 border border-green-100">
                    <div class="flex items-center mb-4">
                        <div class="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center mr-3">
                            <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h1m4 0h1m-6 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                            </svg>
                        </div>
                        <h4 class="text-lg font-semibold text-gray-800">Informações do Jogo</h4>
                    </div>
                    <div>
                        <label class="block text-sm font-medium text-gray-700 mb-2">ID do Jogador (Free Fire)</label>
                        <input type="text" id="playerId" placeholder="Ex.: 123456789"
                               class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-green-500 focus:ring-2 focus:ring-green-200 focus:outline-none transition-colors">
                    </div>
                    <div class="mt-4 bg-green-100 rounded-lg p-3 flex items-center gap-2">
                        <svg class="w-4 h-4 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                        </svg>
                        <span class="text-sm text-green-800 font-medium">Entrega rápida! Não pedimos senha/email, apenas o ID.</span>
                    </div>
                </div>
            `;
            break;

        case 'camisa':
            // Opções para camisa
            container.innerHTML = `
                <div class="bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl p-6 border border-purple-100">
                    <div class="flex items-center mb-4">
                        <div class="w-10 h-10 bg-purple-500 rounded-lg flex items-center justify-center mr-3">
                            <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path>
                            </svg>
                        </div>
                        <h4 class="text-lg font-semibold text-gray-800">Informações da Camisa</h4>
                    </div>
                    
                    <div class="grid md:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Tamanho</label>
                            <select id="shirtSize" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                                <option value="P">P</option>
                                <option value="M" selected>M</option>
                                <option value="G">G</option>
                                <option value="GG">GG</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Nome na Camisa</label>
                            <input id="shirtName" type="text" placeholder="Ex.: FREITAS" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Nome Completo <span class="text-red-500">*</span></label>
                            <input id="addrNome" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">CPF <span class="text-red-500">*</span></label>
                            <input id="customerCPF" type="text" placeholder="000.000.000-00" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">CEP <span class="text-red-500">*</span></label>
                            <input id="addrCEP" type="text" placeholder="00000-000" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Endereço <span class="text-red-500">*</span></label>
                            <input id="addrRua" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Número <span class="text-red-500">*</span></label>
                            <input id="addrNumero" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Complemento</label>
                            <input id="addrComplemento" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Bairro <span class="text-red-500">*</span></label>
                            <input id="addrBairro" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Cidade <span class="text-red-500">*</span></label>
                            <input id="addrCidade" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Estado <span class="text-red-500">*</span></label>
                            <input id="addrEstado" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors" />
                        </div>
                    </div>
                    
                    <div class="mt-4 bg-purple-100 rounded-lg p-3">
                        <div class="flex items-center">
                            <svg class="w-4 h-4 text-purple-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                            </svg>
                            <span class="text-sm text-purple-800 font-medium">Produto físico - será enviado pelo correio</span>
                        </div>
                    </div>
                </div>
            `;
            break;

        default: {
            // Produtos criados pelo admin — detecta o tipo pelo dado salvo no Firestore
            const prodData = (window.scheduleConfig?.[productId]) || (typeof products !== 'undefined' && products[productId]) || {};
            const prodCat = (prodData.category || '').toLowerCase();
            const prodName = (prodData.name || prodData.label || '').toLowerCase();
            const isPasse = prodCat === 'passe' || prodName.includes('passe') || prodName.includes('pass booyah');
            const isFisico = prodCat === 'fisico' || prodCat === 'physical';
            const isAereas = prodCat === 'aereas';
            const isSensib = prodCat === 'sensibilidade';

            if (isSensib) {
                const dlLinks = prodData.downloadLinks || {};
                const hasPC  = !!(dlLinks.pc && dlLinks.pc.trim());
                const hasIOS = !!(dlLinks.ios && dlLinks.ios.trim());
                const hasLG  = !!(dlLinks.lg && dlLinks.lg.trim());
                const hasMoto= !!(dlLinks.motorola && dlLinks.motorola.trim());
                const hasSam = !!(dlLinks.samsung && dlLinks.samsung.trim());
                const hasXia = !!(dlLinks.xiaomi && dlLinks.xiaomi.trim());
                const hasAndroid = hasLG || hasMoto || hasSam || hasXia;
                const platforms = [];
                if (hasPC) platforms.push(`<option value="pc">🖥️ PC (Windows)</option>`);
                if (hasAndroid) platforms.push(`<option value="android">📱 Android</option>`);
                if (hasIOS) platforms.push(`<option value="ios">🍎 iOS (iPhone/iPad)</option>`);
                const androidBrands = [];
                if (hasLG)   androidBrands.push(`<option value="lg">LG</option>`);
                if (hasMoto) androidBrands.push(`<option value="motorola">Motorola</option>`);
                if (hasSam)  androidBrands.push(`<option value="samsung">Samsung</option>`);
                if (hasXia)  androidBrands.push(`<option value="xiaomi">Xiaomi / Realme</option>`);
                container.innerHTML = `
                    <div class="bg-gradient-to-r from-cyan-50 to-blue-50 rounded-xl p-6 border border-cyan-100">
                        <div class="flex items-center mb-4">
                            <div class="w-10 h-10 bg-cyan-500 rounded-lg flex items-center justify-center mr-3">
                                <i class="fas fa-sliders-h text-white"></i>
                            </div>
                            <h4 class="text-lg font-semibold text-gray-800">Configuração de Sensibilidade</h4>
                        </div>
                        <div class="space-y-3">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Plataforma <span class="text-red-500">*</span></label>
                                <select id="platformSelect" onchange="handlePlatformChange()"
                                        class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 focus:outline-none bg-white">
                                    <option value="">Selecione a plataforma</option>
                                    ${platforms.join('')}
                                </select>
                            </div>
                            <div id="androidBrandContainer" class="hidden">
                                <label class="block text-sm font-medium text-gray-700 mb-1">Marca do celular <span class="text-red-500">*</span></label>
                                <select id="androidBrandSelect"
                                        class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 focus:outline-none bg-white">
                                    <option value="">Selecione a marca</option>
                                    ${androidBrands.join('')}
                                </select>
                            </div>
                            <p class="text-xs text-gray-500">O link de download será liberado conforme sua plataforma e marca escolhidas.</p>
                        </div>
                    </div>`;
                break;
            }

            if (isAereas) {
                // Imagens Aéreas do admin — checkboxes com mapas disponíveis
                const mapDefs = [
                    { key: 'bermuda',   label: 'Bermuda' },
                    { key: 'purgatorio',label: 'Purgatório' },
                    { key: 'solara',    label: 'Solara' },
                    { key: 'kalahari',  label: 'Kalahari' },
                    { key: 'novaTerra', label: 'Nova Terra' }
                ];
                const ml = prodData.mapLinks || {};
                // Mostrar só mapas com link; se nenhum ainda, mostrar todos
                const displayMaps = mapDefs.filter(m => ml[m.key] && ml[m.key].trim() !== '');
                const mapsHtml = (displayMaps.length > 0 ? displayMaps : mapDefs)
                    .map(m => `<label class="flex items-center gap-3 p-3 border border-orange-200 rounded-xl bg-white hover:bg-orange-50 cursor-pointer">
                        <input type="checkbox" name="aereasMapOption" value="${m.key}" class="w-4 h-4 accent-orange-500">
                        <i class="fas fa-map-marker-alt text-orange-400 text-sm"></i>
                        <span class="text-sm font-medium text-gray-800">${m.label}</span>
                    </label>`).join('');
                container.innerHTML = `
                    <div class="bg-gradient-to-r from-orange-50 to-amber-50 rounded-xl p-6 border border-orange-100">
                        <div class="flex items-center mb-4">
                            <div class="w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center mr-3">
                                <i class="fas fa-map text-white"></i>
                            </div>
                            <h4 class="text-lg font-semibold text-gray-800">Selecionar Mapas</h4>
                        </div>
                        <div class="grid md:grid-cols-2 gap-3 mb-4">${mapsHtml}</div>
                        <div class="bg-orange-100 rounded-lg p-3">
                            <span class="text-sm text-orange-800 font-medium">
                                <span id="aereasPricingSummary"></span> • Selecionados: <b id="aereasCount">0</b> •
                                Total: <b id="aereasPrice">R$ 0,00</b>
                            </span>
                        </div>
                    </div>`;
                const updateAereasPrice = () => {
                    const n = document.querySelectorAll('input[name="aereasMapOption"]:checked').length;
                    const el = document.getElementById('aereasCount'); if (el) el.textContent = String(n);
                    const summary = document.getElementById('aereasPricingSummary');
                    if (summary) summary.textContent = getAerialPriceSummary(productId, prodData);
                    const ep = document.getElementById('aereasPrice');
                    if (ep) ep.textContent = formatAerialPrice(n ? getAerialPrice(productId, n, prodData) : 0);
                    updateProductPrice(productId);
                };
                document.querySelectorAll('input[name="aereasMapOption"]').forEach(i => i.addEventListener('change', updateAereasPrice));
                updateAereasPrice();
            } else if (isPasse) {
                container.innerHTML = `
                    <div class="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-6 border border-green-100">
                        <div class="flex items-center mb-4">
                            <div class="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center mr-3">
                                <i class="fas fa-gamepad text-white"></i>
                            </div>
                            <h4 class="text-lg font-semibold text-gray-800">Informações do Jogo</h4>
                        </div>
                        <div class="space-y-3">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Nick (Apelido no Free Fire) <span class="text-red-500">*</span></label>
                                <input type="text" id="gameNick" placeholder="Seu apelido no jogo"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-green-500 focus:ring-2 focus:ring-green-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">ID do Jogador (Free Fire) <span class="text-red-500">*</span></label>
                                <input type="text" id="gameId" placeholder="Ex.: 123456789"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-green-500 focus:ring-2 focus:ring-green-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Contato WhatsApp <span class="text-red-500">*</span></label>
                                <input type="tel" id="gameContact" placeholder="(XX) 9XXXX-XXXX"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-green-500 focus:ring-2 focus:ring-green-200 focus:outline-none transition-colors">
                            </div>
                        </div>
                        <div class="mt-4 bg-green-100 rounded-lg p-3 flex items-center gap-2">
                            <i class="fas fa-info-circle text-green-600 flex-shrink-0"></i>
                            <span class="text-sm text-green-800 font-medium">Não pedimos senha/email. Apenas Nick, ID e WhatsApp para entrega.</span>
                        </div>
                    </div>
                `;
            } else if (isFisico) {
                container.innerHTML = `
                    <div class="bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl p-6 border border-purple-100">
                        <div class="flex items-center mb-4">
                            <div class="w-10 h-10 bg-purple-500 rounded-lg flex items-center justify-center mr-3">
                                <i class="fas fa-box text-white"></i>
                            </div>
                            <h4 class="text-lg font-semibold text-gray-800">Dados para Entrega</h4>
                        </div>
                        <div class="grid md:grid-cols-2 gap-3">
                            <div class="md:col-span-2">
                                <label class="block text-sm font-medium text-gray-700 mb-1">Nome Completo <span class="text-red-500">*</span></label>
                                <input id="addrNome" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">CPF <span class="text-red-500">*</span></label>
                                <input id="customerCPF" type="text" placeholder="000.000.000-00" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Tamanho (se aplicável)</label>
                                <select id="prodTamanho" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                                    <option value="">Não se aplica</option>
                                    <option value="PP">PP</option>
                                    <option value="P">P</option>
                                    <option value="M">M</option>
                                    <option value="G">G</option>
                                    <option value="GG">GG</option>
                                    <option value="XGG">XGG</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">CEP <span class="text-red-500">*</span></label>
                                <input id="addrCEP" type="text" placeholder="00000-000" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Endereço (Rua) <span class="text-red-500">*</span></label>
                                <input id="addrRua" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Número <span class="text-red-500">*</span></label>
                                <input id="addrNumero" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Complemento</label>
                                <input id="addrComplemento" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Bairro <span class="text-red-500">*</span></label>
                                <input id="addrBairro" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Cidade <span class="text-red-500">*</span></label>
                                <input id="addrCidade" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Estado <span class="text-red-500">*</span></label>
                                <input id="addrEstado" type="text" class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none transition-colors">
                            </div>
                        </div>
                        <div class="mt-4 bg-purple-100 rounded-lg p-3 flex items-center gap-2">
                            <i class="fas fa-truck text-purple-600 flex-shrink-0"></i>
                            <span class="text-sm text-purple-800 font-medium">Produto físico — será enviado pelo correio após confirmação do pagamento.</span>
                        </div>
                    </div>
                `;
            } else {
                // Digital — coleta Nome, Email, Telefone
                container.innerHTML = `
                    <div class="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-100">
                        <div class="flex items-center gap-3 mb-4">
                            <div class="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center flex-shrink-0">
                                <i class="fas fa-download text-white"></i>
                            </div>
                            <h4 class="text-lg font-semibold text-gray-800">Dados para Recebimento</h4>
                        </div>
                        <div class="space-y-3">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Nome Completo <span class="text-red-500">*</span></label>
                                <input type="text" id="digitalNome" placeholder="Seu nome completo"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">E-mail <span class="text-red-500">*</span></label>
                                <input type="email" id="digitalEmail" placeholder="seu@email.com"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-colors">
                            </div>
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-1">Telefone / WhatsApp <span class="text-red-500">*</span></label>
                                <input type="tel" id="digitalTelefone" placeholder="(XX) 9XXXX-XXXX"
                                       class="w-full border border-gray-300 rounded-lg px-4 py-3 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none transition-colors">
                            </div>
                        </div>
                        <div class="mt-4 bg-blue-100 rounded-lg p-3 flex items-center gap-2">
                            <i class="fas fa-bolt text-blue-600 flex-shrink-0"></i>
                            <span class="text-sm text-blue-800 font-medium">O link de download será liberado automaticamente após a confirmação do pagamento.</span>
                        </div>
                    </div>
                `;
            }
            break;
        }
    }

    // Adicionar event listeners para atualizar preço dinamicamente
    if (productId === 'imagens') {
        const qtyInput = document.getElementById('mapsQty');
        const namesInput = document.getElementById('mapsNames');

        if (qtyInput) {
            qtyInput.addEventListener('input', () => updateProductPrice(productId));
        }
        if (namesInput) {
            namesInput.addEventListener('input', () => syncMapsQtyWithNames());
        }
    }
}

// Função para atualizar preço baseado nas opções
function updateProductPrice(productId) {
    const cfg = scheduleConfig[productId];
    if (!cfg) return;

    let finalPrice = cfg.price;

    if (productId === 'imagens' || String(cfg.category || '').toLowerCase() === 'aereas') {
        const optionName = productId === 'imagens' ? 'mapOption' : 'aereasMapOption';
        const selectedCount = document.querySelectorAll(`input[name="${optionName}"]:checked`).length;
        const typedCount = parseInt(document.getElementById('mapsQty')?.value || 1, 10);
        const qty = selectedCount || typedCount;
        finalPrice = getAerialPrice(productId, qty, cfg);
    }

    document.getElementById('schedPrice').textContent = finalPrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Função para sincronizar quantidade com nomes de mapas
function syncMapsQtyWithNames() {
    const namesInput = document.getElementById('mapsNames');
    const qtyInput = document.getElementById('mapsQty');

    if (namesInput && qtyInput) {
        const names = namesInput.value.split(',').map(s => s.trim()).filter(Boolean);
        if (names.length > 0) {
            qtyInput.value = names.length;
            updateProductPrice('imagens');
        }
    }
}

// Global variables for multiple reservations
let selectedTimes = [];
let teams = [];
let teamCounter = 0;
let selectedDates = [];

function stopScheduleAvailabilityListener() {
    const previousKey = window.__schedListenerKey;
    try { window.__schedUnsub?.(); } catch (_) { }
    window.__schedUnsub = null;
    window.__schedListenerKey = null;

    const resolveInitial = window.__schedResolveInitialOccupied;
    window.__schedResolveInitialOccupied = null;
    window.__schedInitialOccupiedPromise = null;
    window.__schedInitialOccupiedKey = null;
    if (resolveInitial) resolveInitial(null);

    if (previousKey && typeof scheduleCache !== 'undefined') {
        delete scheduleCache[previousKey];
    }
}

function openScheduleModal(eventType, options = {}) {
    if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) {
        showToast('Faça login para se inscrever em eventos.', 3000);
        openLoginModal();
        return;
    }
    const requestedAdminEventId = options && typeof options === 'object' ? options.adminEventId : null;
    const inferredAdminEventId = requestedAdminEventId
        || (scheduleConfig[eventType]?.adminEventId === eventType ? eventType : null);
    const cfg = (inferredAdminEventId && scheduleConfig[inferredAdminEventId]) || scheduleConfig[eventType];
    const modal = document.getElementById('scheduleModal');
    if (!cfg || !modal) return;
    const replacedPendingPix = prepareSchedulePixForNewCheckout();
    if (replacedPendingPix) {
        showToast(
            'info',
            'Você pode escolher outro evento ou horário. O Pix anterior continua ativo por até 30 minutos e pode ser retomado em Minha Conta.',
            'Pagamento anterior pendente',
            9000
        );
    }
    if (inferredAdminEventId && cfg.eventType) eventType = cfg.eventType;
    window.__schedRenderGeneration = (window.__schedRenderGeneration || 0) + 1;
    stopScheduleAvailabilityListener();

    // Pré-aquecer a Netlify Function para eliminar o cold start no pagamento
    // (dispara OPTIONS em background — o usuário ainda vai preencher o formulário)
    try {
        fetch('/.netlify/functions/create-preference', { method: 'OPTIONS' }).catch(() => {});
    } catch (_) {}

    // Reset global variables
    selectedTimes = [];
    updateSelectedTimeDisplay();
    teams = [];
    teamCounter = 0;

    modal.dataset.eventType = eventType;
    modal.dataset.adminEventId = inferredAdminEventId || '';
    const isSoloPlayerEvent = isSoloScheduleConfig(cfg);
    modal.dataset.soloPlayer = isSoloPlayerEvent ? '1' : '0';
    updateScheduleParticipantLabels(isSoloPlayerEvent);
    window._currentScheduleEventType = eventType;
    if (!modal.dataset.schedulePixChangeListeners) {
        const onSchedulePixSelectionEdit = (event) => {
            if (event.target?.closest?.('#pixPaymentModal')) return;
            handleSchedulePixSelectionChange();
        };
        modal.addEventListener('input', onSchedulePixSelectionEdit);
        modal.addEventListener('change', onSchedulePixSelectionEdit);
        modal.dataset.schedulePixChangeListeners = 'true';
    }
    document.getElementById('schedPrice').textContent = cfg.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('schedEventType').textContent = cfg.label;

    // Mostrar/ocultar seção de cupom conforme tipo de pagamento
    (function () {
        const couponSection = document.getElementById('scheduleCouponSection');
        if (couponSection) {
            // Esconde cupom: tokens, camisas/produtos físicos
            const isFisicoOrShirt = eventType === 'camisa'
                || (cfg.category === 'fisico' || cfg.category === 'physical');
            couponSection.style.display = (cfg.payWithToken || isFisicoOrShirt) ? 'none' : 'block';
        }
        if (cfg.payWithToken) {
            // Garante que nenhum cupom de agendamento fique aplicado
            try { window.appliedScheduleCoupon = null; } catch (_) { }
            const msg = document.getElementById('schedCouponMessage');
            if (msg) { msg.classList.add('hidden'); msg.textContent = ''; }
            const input = document.getElementById('schedCouponCodeInput');
            if (input) { input.value = ''; }
        }
    })();
    updateScheduleCouponUI();

    // A inscrição deste evento já traz o time confirmado; outros fluxos mantêm os campos atuais.
    const isFreeTeamRegistration = isFreeTrainingTeamEvent(inferredAdminEventId, cfg);
    const _teamsSectionEl = document.getElementById('teamsSection');
    if (_teamsSectionEl) _teamsSectionEl.style.display = isFreeTeamRegistration ? 'none' : '';
    if (isFreeTeamRegistration) {
        const teamsContainer = document.getElementById('teamsContainer');
        if (teamsContainer) teamsContainer.innerHTML = '';
        teams = [];
        teamCounter = 0;
    } else {
        addTeam();
    }

    // Sincronizar tokens do usuário antes de qualquer checagem
    try { if (typeof syncUserTokens === 'function') { syncUserTokens(); } } catch (_) { }

    // Ocultar botão de tokens (não usamos compra de tokens)
    const hideBuyTokens = document.getElementById('buyTokensBtn');
    if (hideBuyTokens) hideBuyTokens.classList.add('hidden');

    // O Pix da loja é independente do fluxo de reserva de horários.
    clearInterval(_storePixPollInterval);
    clearInterval(_storePixCountdownInterval);
    _storePixPollInterval = null;
    _storePixCountdownInterval = null;
    document.getElementById('productPixBtn')?.classList.add('hidden');
    document.getElementById('productPixPanel')?.classList.add('hidden');
    window._activeStoreProduct = null;
    window._storePixPayment = null;
    window._storePixFormSnapshot = null;
    setStorePixPaymentUi('idle');

    // Se for produto da loja, esconder seleção de data/hora e adicionar opções específicas
    if (cfg.isProduct) {
        // Mudar título do modal para "Finalizar Compra" (não é agendamento)
        const modalTitle = document.querySelector('#scheduleModal .schedule-modal-title');
        const modalSub   = document.querySelector('#scheduleModal .schedule-modal-sub');
        if (modalTitle) modalTitle.textContent = 'Finalizar Compra';
        if (modalSub)   modalSub.textContent   = cfg.label || 'Complete as informações do seu pedido';

        // Esconder TODAS as seções de data e horários para produtos
        const grid = document.querySelector('#scheduleModal .lg\\:grid-cols-2');
        const leftColumn = document.querySelector('#scheduleModal .lg\\:grid-cols-2 > div:first-child');
        if (leftColumn) {
            leftColumn.style.display = 'none';
        }
        // Expandir coluna direita para 100% quando produto (ex.: Sensibilidades)
        if (grid) {
            grid.classList.remove('lg:grid-cols-2');
            grid.classList.add('grid-cols-1');
        }

        // Ocultar seção "Detalhes do Evento" (Data/Horário) — desnecessária para produtos
        const schedEventDetailsSection = document.getElementById('schedEventDetailsSection');
        if (schedEventDetailsSection) schedEventDetailsSection.style.display = 'none';

        // Para produtos: reaproveitar o resumo como "Resumo do Pedido" (não esconder)
        const reservationsSummarySection = document.getElementById('reservationsSummarySection');
        if (reservationsSummarySection) {
            reservationsSummarySection.style.display = '';
            // Mudar título para "Resumo do Pedido"
            const rTitle = reservationsSummarySection.querySelector('h4');
            if (rTitle) rTitle.innerHTML = `<svg class="w-5 h-5 mr-2 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"></path></svg> Resumo do Pedido`;
            // Preencher conteúdo e preço
            const rSummary = document.getElementById('reservationsSummary');
            if (rSummary) rSummary.innerHTML = `<p class="text-gray-700 font-medium">${cfg.label || 'Produto'}</p>`;
            const totalPriceEl = document.getElementById('totalPrice');
            if (totalPriceEl) totalPriceEl.textContent = `R$ ${Number(cfg.price || 0).toFixed(2).replace('.', ',')}`;
            // Inicializar o total global para que o cupom funcione corretamente
            scheduleOriginalTotal = Number(cfg.price || 0);
        }

        const teamsSection = document.getElementById('teamsSection');
        if (teamsSection) {
            teamsSection.style.display = 'none';
        }

        // Alterar texto do botão para "Finalizar Compra" quando for produto
        const submitBtn = document.getElementById('schedSubmit');
        if (submitBtn) {
            submitBtn.textContent = '🛒 Finalizar Compra';
            submitBtn.type = 'button';
            submitBtn.style.display = 'none';
        }

        

        // Esconder botão "Comprar tokens"
        const buyTokensBtn = document.getElementById('buyTokensBtn');
        if (buyTokensBtn) buyTokensBtn.classList.add('hidden');

        // Mostrar botão "Pagar com Tokens" para produtos (exceto camisas/físicos)
        const _prodTokenBtn = document.getElementById('schedPayTokens');
        if (_prodTokenBtn) {
            const isProdFisico = eventType === 'camisa'
                || cfg.category === 'fisico'
                || cfg.category === 'physical';
            _prodTokenBtn.style.display = isProdFisico ? 'none' : '';
        }
        const productPixBtn = document.getElementById('productPixBtn');
        if (productPixBtn) {
            productPixBtn.classList.remove('hidden');
            productPixBtn.disabled = false;
        }
        window._activeStoreProduct = { productId: eventType, cfg };
        attachStorePixSelectionListeners(modal);
        setSchedulePaymentButtonOrder(false);

        // Adicionar opções específicas do produto
        addProductOptions(eventType);

        // Mostrar modal
        modal.classList.remove('hidden');
        const resetProductModalScroll = () => {
            modal.scrollTop = 0;
            modal.querySelectorAll('.overflow-y-auto').forEach(scrollArea => {
                scrollArea.scrollTop = 0;
            });
        };
        resetProductModalScroll();
        requestAnimationFrame(resetProductModalScroll);
        return;
    }

    setSchedulePaymentButtonOrder(true);

    // Restaurar título do modal para evento (reserva de horário)
    const _mTitle = document.querySelector('#scheduleModal .schedule-modal-title');
    const _mSub   = document.querySelector('#scheduleModal .schedule-modal-sub');
    if (_mTitle) _mTitle.textContent = 'Reservar Horário';
    if (_mSub)   _mSub.textContent   = 'Escolha a data e horário para seu evento';

    // Restaurar seção "Detalhes do Evento" (visível para eventos, oculta para produtos)
    const _schedDetails = document.getElementById('schedEventDetailsSection');
    if (_schedDetails) _schedDetails.style.display = '';

    // Para eventos, mostrar seleção de data/hora
    const leftColumn = document.querySelector('#scheduleModal .lg\\:grid-cols-2 > div:first-child');
    if (leftColumn) {
        leftColumn.style.display = 'block';
    }

    // Mostrar seções específicas para eventos
    const reservationsSummarySection = document.getElementById('reservationsSummarySection');
    if (reservationsSummarySection) {
        reservationsSummarySection.style.display = 'block';
    }

    const teamsSection = document.getElementById('teamsSection');
    if (teamsSection) {
        // Só o evento de treino gratuito por equipe usa o roster já confirmado.
        const _isFreeTeamEvt = (eventType === 'xtreino-tokens' || getActiveScheduleConfig(eventType).eventType === 'xtreino-tokens')
            && (cfg.price === 0 || cfg.isFree === true)
            || isFreeTrainingTeamEvent(modal.dataset.adminEventId, cfg);
        teamsSection.style.display = _isFreeTeamEvt ? 'none' : 'block';
    }

    // Restaurar texto original do botão para eventos
    const submitBtn = document.getElementById('schedSubmit');
    if (submitBtn) {
        submitBtn.type = 'submit';
        submitBtn.style.display = '';
        submitBtn.disabled = false;
        submitBtn.textContent = '✅ Gerar QR Code Pix';
    }

    // Detectar evento grátis e ajustar UI (sem pagamento, cupom ou tokens)
    {
        const _isFree = cfg.price === 0 || cfg.isFree === true;
        modal.dataset.isFree = _isFree ? '1' : '0';
        const _couponSec = document.getElementById('scheduleCouponSection');
        const _payTokenBtn = document.getElementById('schedPayTokens');
        const _priceEl = document.getElementById('schedPrice');
        if (_isFree) {
            if (_couponSec) _couponSec.style.display = 'none';
            if (_payTokenBtn) _payTokenBtn.style.display = 'none';
            if (submitBtn) submitBtn.textContent = '✅ Confirmar Inscrição Grátis';
            if (_priceEl) _priceEl.textContent = 'GRÁTIS';
        } else {
            if (_couponSec) _couponSec.style.display = '';
            if (_payTokenBtn) _payTokenBtn.style.display = '';
        }
    }

    // Se havia opções de produto (ex.: seleção de mapas), remover ao abrir um evento
    const prodOpts = document.getElementById('productOptions');
    if (prodOpts && prodOpts.parentNode) {
        prodOpts.parentNode.removeChild(prodOpts);
    }
    // Garantir grid em 2 colunas para eventos
    const gridEv = document.querySelector('#scheduleModal .grid');
    if (gridEv) {
        gridEv.classList.remove('grid-cols-1');
        if (!gridEv.classList.contains('lg:grid-cols-2')) gridEv.classList.add('lg:grid-cols-2');
    }

    // Garantir que o botão de tokens permaneça oculto
    const buyTokensBtn = document.getElementById('buyTokensBtn');
    if (buyTokensBtn) buyTokensBtn.classList.add('hidden');

    initScheduleDate();
    // Ajustar limites de data por tipo de evento
    (function () {
        const dateInput = document.getElementById('schedDate');
        if (!dateInput) return;
        const todayStr = window.BrasiliaTime.dateKey();
        const activeConfig = getActiveScheduleConfig(eventType);
        dateInput.removeAttribute('max');
        if (isCampSeason7ScheduleConfig(activeConfig) || isCampSeason8ScheduleConfig(activeConfig)) {
            const startDate = isCampSeason8ScheduleConfig(activeConfig)
                ? (activeConfig.startDate || CAMP_SEASON_8_START_DATE)
                : (activeConfig.startDate || CAMP_SEASON_7_RESERVATION_START_DATE);
            dateInput.min = startDate;
            dateInput.value = todayStr > startDate ? todayStr : startDate;
            updateSelectedDate();
        // Para camp-freitas, usar configurações específicas (semifinais têm prioridade)
        } else if (eventType === 'camp-freitas') {
            const cfg = activeConfig;
            // Prioridade: se há datas de semifinal, manter essas datas como opções mínimas
            const availableDates = CAMP_SEMIFINAL_DATES.filter(d => d >= todayStr);
            if (availableDates.length > 0) {
                dateInput.min = availableDates[0];
                dateInput.max = availableDates[availableDates.length - 1];
                dateInput.value = availableDates[0];
            } else if (cfg.startDate) {
                // Usar startDate da configuração quando não for semifinal
                dateInput.min = cfg.startDate;
                dateInput.value = cfg.startDate;
                // remover max para permitir agendamento ad infinitum
                try { dateInput.removeAttribute('max'); } catch (_) { }
            } else {
                // fallback: manter comportamento antigo (bloqueado)
                dateInput.min = CAMP_SEMIFINAL_DATES[0];
                dateInput.max = CAMP_SEMIFINAL_DATES[CAMP_SEMIFINAL_DATES.length - 1];
                dateInput.value = CAMP_SEMIFINAL_DATES[0];
            }
            updateSelectedDate();
        } else if (eventType === 'camp-final') {
            const availableDates = CAMP_FINAL_DATES.filter(d => d >= todayStr);
            if (availableDates.length > 0) {
                dateInput.min = availableDates[0];
                dateInput.max = availableDates[availableDates.length - 1];
                dateInput.value = availableDates[0];
            } else {
                dateInput.min = CAMP_FINAL_DATES[0];
                dateInput.max = CAMP_FINAL_DATES[CAMP_FINAL_DATES.length - 1];
                dateInput.value = CAMP_FINAL_DATES[0];
            }
            updateSelectedDate();
        } else {
            // Para outros eventos, permitir de hoje em diante
            dateInput.min = todayStr;
            dateInput.value = todayStr;
            dateInput.removeAttribute('max');
            updateSelectedDate();
        }
    })();
    // re-render quando a data mudar
    const dateInput = document.getElementById('schedDate');
    if (dateInput && !dateInput._schedBound) {
        dateInput.addEventListener('change', () => {
            updateSelectedDate();
            renderScheduleTimes();
        });
        dateInput._schedBound = true;
    }
    // Resetar datas múltiplas selecionadas ao abrir
    selectedDates = [];
    renderSelectedDatesList();
    // Inicializar calendário customizado com o mês atual (ou mês do evento para camp)
    (() => {
        const _inp = document.getElementById('schedDate');
        const _existingVal = _inp?.value;
        const _today = window.BrasiliaTime.dateKey();
        const [_todayYear, _todayMonth] = _today.split('-').map(Number);
        let _initYear, _initMonth;
        if (_existingVal && /^\d{4}-\d{2}-\d{2}$/.test(_existingVal)) {
            const [_ey, _em] = _existingVal.split('-').map(Number);
            _initYear = _ey; _initMonth = _em - 1;
        } else {
            _initYear = _todayYear; _initMonth = _todayMonth - 1;
            if (_inp) _inp.value = _today;
        }
        window._calState = { year: _initYear, month: _initMonth, lockedDates: new Set(), globalLocked: false };
        renderCustomCalendar(_initYear, _initMonth);
        loadLockedDatesForCalendar(eventType);
    })();
    renderScheduleTimes();
    // Preenche dados se logado
    try {
        if (window.isLoggedIn && window.currentUserProfile) {
            const p = window.currentUserProfile;
            const team = document.getElementById('schedTeam');
            const email = document.getElementById('schedEmail');
            const phone = document.getElementById('schedPhone');
            if (team) team.value = p.teamName || '';
            if (email) email.value = p.email || '';
            if (phone) phone.value = p.phone || '';
        }
    } catch (_) { }
    modal.classList.remove('hidden');

    // Ajustes para mobile
    if (window.innerWidth <= 767) {
        document.body.classList.add('modal-open-mobile');
        // Força o modal a ocupar toda a tela no mobile
        const modalContent = modal.querySelector('div');
        if (modalContent) {
            modalContent.style.height = '100vh';
            modalContent.style.maxHeight = '100vh';
            modalContent.style.overflowY = 'auto';
            modalContent.style.webkitOverflowScrolling = 'touch';
        }
    }

    const hint = document.getElementById('schedHint');
    if (hint) hint.textContent = cfg.label;

}
function closeScheduleModal() {
    const modal = document.getElementById('scheduleModal');
    if (modal) {
        modal.classList.add('hidden');
        clearInterval(_storePixPollInterval);
        clearInterval(_storePixCountdownInterval);
        _storePixPollInterval = null;
        _storePixCountdownInterval = null;
        // Remove estilos inline aplicados no mobile
        const modalContent = modal.querySelector('div');
        if (modalContent && window.innerWidth <= 767) {
            modalContent.style.height = '';
            modalContent.style.maxHeight = '';
            modalContent.style.overflowY = '';
            modalContent.style.webkitOverflowScrolling = '';
        }
        // Restaurar grid padrão (2 colunas) quando fechar o modal de produto
        const grid = document.querySelector('#scheduleModal .grid');
        if (grid) {
            grid.classList.remove('grid-cols-1');
            if (!grid.classList.contains('lg:grid-cols-2')) grid.classList.add('lg:grid-cols-2');
        }

        // Limpar times e resetar contador quando fechar o modal
        const teamsContainer = document.getElementById('teamsContainer');
        if (teamsContainer) {
            teamsContainer.innerHTML = '';
        }
        teams = [];
        teamCounter = 0;
        selectedTimes = [];
        updateSelectedTimeDisplay();
        selectedDates = [];
        appliedScheduleCoupon = null;
        scheduleOriginalTotal = 0;
        updateScheduleCouponUI();

        // Limpar resumo de reservas
        const summaryContainer = document.getElementById('reservationsSummary');
        if (summaryContainer) {
            summaryContainer.innerHTML = '<p class="text-gray-600">Nenhuma reserva selecionada</p>';
        }
        const totalPriceElement = document.getElementById('totalPrice');
        if (totalPriceElement) {
            totalPriceElement.textContent = 'R$ 0,00';
        }
    }
    window.__schedRenderGeneration = (window.__schedRenderGeneration || 0) + 1;
    stopScheduleAvailabilityListener();
    if (window.innerWidth <= 767) maybeClearMobileModalState();
}
// Renderizar lista de datas selecionadas para agendamento múltiplo
function renderSelectedDatesList() {
    const list = document.getElementById('selectedDatesList');
    if (!list) return;
    if (!selectedDates || selectedDates.length === 0) {
        list.innerHTML = '';
        updateReservationsSummary();
        return;
    }
    const fmt = (d) => {
        try {
            const [y, m, dd] = d.split('-').map(n => parseInt(n, 10));
            return window.BrasiliaTime.formatDate(d, { day: '2-digit', month: '2-digit', year: 'numeric', weekday: 'short' });
        } catch (_) { return d; }
    };
    list.innerHTML = selectedDates.map(d => (
        `<div class="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2">
            <span>${fmt(d)}</span>
            <button type="button" class="text-red-600 hover:text-red-800 text-xs" onclick="removeSelectedDate('${d}')">remover</button>
         </div>`
    )).join('');
    updateReservationsSummary();
}
function addSelectedDate() {
    const input = document.getElementById('schedDate');
    const modal = document.getElementById('scheduleModal');
    const eventType = modal?.dataset?.eventType || null;
    if (!input || !input.value) return;
    const date = input.value;
    if (!isValidScheduleDate(date, eventType)) {
        alert('Data inválida para este evento.');
        return;
    }
    if (isFreeTrainingTeamEvent(modal?.dataset?.adminEventId, getActiveScheduleConfig(eventType))) {
        selectedDates = [date];
        selectedTimes = [];
        updateSelectedTimeDisplay();
        updateReservationsSummary();
        renderSelectedDatesList();
        renderScheduleTimes();
        handleSchedulePixSelectionChange();
        return;
    }
    if (!selectedDates.includes(date)) {
        selectedDates.push(date);
        handleSchedulePixSelectionChange();
        renderSelectedDatesList();
        const s = window._calState;
        if (s) renderCustomCalendar(s.year, s.month);
    }
    // Scroll suave para "Escolha o Horário" após adicionar a data
    setTimeout(() => {
        const horarioEl = document.getElementById('schedTimes');
        if (horarioEl) horarioEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
}

function removeSelectedDate(dateStr) {
    selectedDates = selectedDates.filter(d => d !== dateStr);
    selectedTimes = selectedTimes.filter(item => item.date !== dateStr);
    updateSelectedTimeDisplay();
    handleSchedulePixSelectionChange();
    renderSelectedDatesList();
    updateReservationsSummary();
    const currentDate = document.getElementById('schedDate')?.value;
    if (currentDate === dateStr) renderScheduleTimes();
    const s = window._calState;
    if (s) renderCustomCalendar(s.year, s.month);
}

function clearSelectedDates() {
    selectedDates = [];
    selectedTimes = [];
    updateSelectedTimeDisplay();
    handleSchedulePixSelectionChange();
    renderSelectedDatesList();
    updateReservationsSummary();
    renderScheduleTimes();
    const s = window._calState;
    if (s) renderCustomCalendar(s.year, s.month);
}

function initScheduleDate() {
    const input = document.getElementById('schedDate');
    if (!input) return;
    const today = window.BrasiliaTime.dateKey();
    const [year, month] = today.split('-').map(Number);
    input.value = today;
    if (!window._calState) window._calState = { year, month: month - 1, lockedDates: new Set(), globalLocked: false };
    renderCustomCalendar(window._calState.year, window._calState.month);
}
function setSchedToday() {
    selectCalendarDate(window.BrasiliaTime.dateKey());
}
function setSchedTomorrow() {
    selectCalendarDate(window.BrasiliaTime.addDays(window.BrasiliaTime.dateKey(), 1));
}

// ===== CALENDÁRIO CUSTOMIZADO =====

// Horas padrão de cada evento — usadas para detectar "dia totalmente travado"
function _calEventHours(eventType) {
    const t = String(eventType || '').toLowerCase();
    if (t === 'xtreino-tokens')  return ['14','15','16','17','18','19','20','21','22','23'];
    if (normalizeEventType(t) === 'modo-liga') {
        return Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
    }
    if (t === 'semanal-freitas') return ['20','21','22'];
    if (t === 'camp-freitas')    return ['19','20','21','22','23'];
    // Eventos dinâmicos: usar slots do scheduleConfig
    if (typeof scheduleConfig !== 'undefined' && scheduleConfig[eventType]?.slots?.length > 0) {
        return scheduleConfig[eventType].slots.map(s => String(s).replace(/\D/g, ''));
    }
    return [];
}

function getBookingTimeSlots(eventType, eventConfig = {}, explicitlyUnlockedHours = []) {
    const isModoLiga = [eventType, eventConfig.eventType, eventConfig.label, eventConfig.modo]
        .some(value => normalizeEventType(value) === 'modo-liga');
    const hours = new Set(isModoLiga
        ? [0, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]
        : [14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    if (isModoLiga) {
        explicitlyUnlockedHours.forEach(value => {
            const hour = Number(value);
            if (Number.isInteger(hour) && hour >= 0 && hour <= 23) hours.add(hour);
        });
    }

    return [...hours].sort((left, right) => left - right).map(hour => ({
        value: `${hour}h`,
        label: hour === 0 ? '00h00' : `${String(hour).padStart(2, '0')}h`,
    }));
}

// Carrega travas do Firestore e re-renderiza o calendário (assíncrono, não bloqueia UI)
async function loadLockedDatesForCalendar(eventType) {
    const state = window._calState;
    if (!state || !window.firebaseDb || !eventType) return;
    try {
        const { collection, query, where, getDocs, doc, getDoc } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const eventConfig = getActiveScheduleConfig(eventType);
        const lockTypes = bookingLockEventTypes(eventType, eventConfig);
        const globalLockSnaps = await Promise.all(lockTypes.map(type =>
            getDoc(doc(window.firebaseDb, 'event_global_locks', type))
        ));
        if (globalLockSnaps.some(snap => snap.exists() && snap.data().locked === true)) {
            state.globalLocked = true;
            renderCustomCalendar(state.year, state.month);
            return;
        }
        state.globalLocked = false;
        // O calendário só oferece hoje e amanhã; não leia o histórico inteiro do evento.
        const todayStr = window.BrasiliaTime.dateKey();
        const tomorrowStr = window.BrasiliaTime.addDays(todayStr, 1);
        const ovSnap = await getDocs(query(
            collection(window.firebaseDb, 'schedule_overrides'),
            where('date', 'in', [todayStr, tomorrowStr])
        ));
        const defaultHours = _calEventHours(eventType);
        const lockedByDate = {};
        ovSnap.forEach(d => {
            const data = d.data();
            if (!bookingLockAppliesToEvent(data, eventType, eventConfig) || !data.locked || !data.date) return;
            const hh = String(bookingLockHourValue(data)).replace(/\D/g, '');
            if (!hh) return;
            if (!lockedByDate[data.date]) lockedByDate[data.date] = new Set();
            lockedByDate[data.date].add(hh);
        });
        const lockedDates = new Set();
        if (defaultHours.length > 0) {
            for (const [date, hours] of Object.entries(lockedByDate)) {
                if (defaultHours.every(h => hours.has(h))) lockedDates.add(date);
            }
        }
        state.lockedDates = lockedDates;
        renderCustomCalendar(state.year, state.month);
    } catch (e) {
        console.warn('[Cal] Erro ao carregar travas:', e);
    }
}

function renderCustomCalendar(year, month) {
    const container = document.getElementById('customCalendarContainer');
    if (!container) return;
    if (!window._calState) window._calState = {};
    window._calState.year  = year;
    window._calState.month = month;

    const modal      = document.getElementById('scheduleModal');
    const eventType  = modal?.dataset?.eventType || window._currentScheduleEventType || null;
    const todayStr   = window.BrasiliaTime.dateKey();
    const currentVal = document.getElementById('schedDate')?.value || '';
    const selDates   = (typeof selectedDates !== 'undefined') ? selectedDates : [];
    const lockedSet  = window._calState?.lockedDates || new Set();
    const globalLocked = !!window._calState?.globalLocked;

    // Apenas botões Hoje / Amanhã
    const tomStr     = window.BrasiliaTime.addDays(todayStr, 1);
    const todayOk    = !globalLocked && !lockedSet.has(todayStr) && isValidScheduleDate(todayStr, eventType);
    const tomorrowOk = !globalLocked && !lockedSet.has(tomStr) && isValidScheduleDate(tomStr, eventType);

    container.innerHTML = `
        <div class="flex gap-3">
            <button ${todayOk ? `onclick="selectCalendarDate('${todayStr}')"` : 'disabled'}
                    class="flex-1 py-3 text-sm font-bold rounded-xl border-2 transition-colors ${todayOk ? 'bg-blue-600 text-white hover:bg-blue-700 border-blue-600 cursor-pointer' : 'bg-gray-100 text-gray-300 border-gray-100 cursor-not-allowed'}">
                📅 Hoje
            </button>
            <button ${tomorrowOk ? `onclick="selectCalendarDate('${tomStr}')"` : 'disabled'}
                    class="flex-1 py-3 text-sm font-bold rounded-xl border-2 transition-colors ${tomorrowOk ? 'bg-white text-gray-700 hover:bg-gray-50 border-gray-300 cursor-pointer' : 'bg-gray-100 text-gray-300 border-gray-100 cursor-not-allowed'}">
                📅 Amanhã
            </button>
        </div>`;
}

function selectCalendarDate(dateStr) {
    if (!dateStr) return;
    const input = document.getElementById('schedDate');
    if (input) input.value = dateStr;
    handleSchedulePixSelectionChange();
    const [_y, _m] = dateStr.split('-').map(Number);
    if (window._calState) { window._calState.year = _y; window._calState.month = _m - 1; }
    updateSelectedDate();
    renderScheduleTimes();
    renderCustomCalendar(_y, _m - 1);
    // Scroll suave para "Escolha o Horário" ao clicar em um dia
    setTimeout(() => {
        const horarioEl = document.getElementById('horarioSection');
        if (horarioEl) horarioEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
}

function prevCalendarMonth() {
    const s = window._calState;
    if (!s) return;
    if (s.month === 0) { s.month = 11; s.year--; } else { s.month--; }
    renderCustomCalendar(s.year, s.month);
}

function nextCalendarMonth() {
    const s = window._calState;
    if (!s) return;
    if (s.month === 11) { s.month = 0; s.year++; } else { s.month++; }
    renderCustomCalendar(s.year, s.month);
}

// Função para atualizar a data selecionada
function updateSelectedDate() {
    const dateInput = document.getElementById('schedDate');
    const selectedDateDisplay = document.getElementById('schedSelectedDate');
    if (dateInput && selectedDateDisplay) {
        const raw = dateInput.value;
        selectedDateDisplay.textContent = window.BrasiliaTime.isValidDateKey(raw)
            ? window.BrasiliaTime.formatDate(raw, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            })
            : '--';
    }
}

function updateSelectedTimeDisplay() {
    const hiddenField = document.getElementById('schedSelectedTime');
    const displayField = document.getElementById('schedSelectedTimeDisplay');
    const selectedSchedules = selectedTimes.map(item => {
        const hour = item.schedule.split(' - ')[1] || item.schedule;
        return parseInt(hour, 10) === 0 ? '00h00' : hour;
    });
    if (hiddenField) hiddenField.value = selectedTimes.at(-1)?.schedule || '';
    if (displayField) displayField.textContent = selectedSchedules.length ? selectedSchedules.join(', ') : '—';
}
const scheduleCache = {};

function countOccupiedRegistrations(snapshot, day, date, eventType, validStatuses = new Set(['paid', 'confirmed', 'approved', 'lisagem_gratis'])) {
    const occupied = {};
    const parseHour = (record) => {
        const candidates = [
            record?.schedule, record?.hour, record?.time, record?.selectedTime,
            record?.slot, record?.scheduledTime, record?.hourString
        ];
        for (const value of candidates) {
            if (value == null || value === '') continue;
            const raw = String(value);
            const match = raw.match(/(\d{1,2})\s*h/)
                || raw.match(/(\d{1,2})\s*:\s*\d{2}/)
                || raw.match(/\b(\d{1,2})\b/);
            if (match) return parseInt(match[1], 10);
        }
        return null;
    };

    snapshot.forEach((doc) => {
        const record = doc.data();
        if (!validStatuses.has(record.status) || record.date !== date) return;
        if (eventType && record.eventType !== eventType) return;
        const hour = parseHour(record);
        if (hour == null || Number.isNaN(hour)) return;
        const key = `${day} - ${hour}h`;
        occupied[key] = (occupied[key] || 0) + 1;
    });
    return occupied;
}

// Capacidade de vagas por tipo de evento e horário (casos especiais)
function getEventCapacity(eventType, hourStr, dateStr) {
    const type = String(eventType || '').toLowerCase();
    const hour = String(hourStr || '').toLowerCase().replace(/\s/g, '');
    const dateIso = dateStr || (document.getElementById('schedDate')?.value || null);
    const activeConfig = getActiveScheduleConfig(eventType);

    // Modo liga / Acesso (mesmo formato de sala): 15
    if (type === 'modo-liga' || type === 'acesso') return 15;

    // Camp Final: apenas 2 vagas fixas
    if (type === 'camp-final') return 2;

    // Semanal Freitas 22h: capacidade 4
    if (type === 'semanal-freitas' && (hour === '22h' || hour.includes('22'))) return 4;

    // Camp Freitas SEMIFINAL: 22/11 e 23/11 às 17h - apenas 3 vagas
    if (type === 'camp-freitas' && !activeConfig.dateScopedEventLinks) {
        if (dateIso && CAMP_SEMIFINAL_DATES.includes(dateIso) && (hour === '17h' || hour.includes('17'))) {
            return 3; // Semifinal: apenas 3 vagas
        }
    }

    // Demais: 12
    return 12;
}

// Preço por tipo de evento e horário (casos especiais)
function getEventPrice(eventType, hourStr, dateStr) {
    const type = String(eventType || '').toLowerCase();
    const hour = String(hourStr || '').toLowerCase().replace(/\s/g, '');
    const dateIso = dateStr || (document.getElementById('schedDate')?.value || null);
    // Horário liberado gratuitamente pelo admin → preço zero
    if (dateIso) {
        const _freeMap = (window._freeHoursMap || {})[dateIso] || {};
        const _hourNum = parseInt(hour.replace(/\D/g, ''), 10);
        if (!isNaN(_hourNum) && _freeMap[_hourNum]) return 0;
    }
    // Semanal Freitas 22h: R$ 7,00 (vaga direto na final)
    if (type === 'semanal-freitas' && (hour === '22h' || hour.includes('22'))) return 7.00;
    if (type === 'camp-final') return 100.00;
    // Camp Freitas SEMIFINAL: 22/11 e 23/11 às 17h - R$ 60,00
    try {
        if (type === 'camp-freitas' && dateIso) {
            // Verificar se é semifinal primeiro (prioridade)
            if (CAMP_SEMIFINAL_DATES.includes(dateIso) && (hour === '17h' || hour.includes('17'))) {
                return 60.00; // Semifinal: R$ 60,00
            }
            // Camp Freitas PROMO: dias específicos (oitavas)
            const promos = {
                '2024-11-17': { price: 25.00, hours: ['21h', '22h'] }, // Dia 17/11: R$25,00 apenas 21h e 22h
                '2025-11-17': { price: 25.00, hours: ['21h', '22h'] }, // Dia 17/11/2025: R$25,00 apenas 21h e 22h
                '2025-11-13': { price: 20.00, hours: ['21h', '22h', '23h'] },
                '2025-11-14': { price: 20.00, hours: ['20h'] }
            };
            const promo = promos[dateIso];
            if (promo && promo.hours && promo.hours.includes(hour)) return promo.price;
        }
    } catch (_) { }
    // Padrão: usar preço do config
    const cfg = getActiveScheduleConfig(eventType);
    return Number(cfg.price || 0);
}

// Valida datas futuras; dias sem atendimento são controlados pelos bloqueios manuais de horários.
function isValidScheduleDate(dateStr, eventType) {
    if (!window.BrasiliaTime.isValidDateKey(dateStr)
        || dateStr < window.BrasiliaTime.dateKey()) return false;

    // Xtreino Tokens (gratuito): permite todos os dias da semana
    if (eventType === 'xtreino-tokens') {
        return true;
    }

    // Regras específicas por evento
    const activeConfig = getActiveScheduleConfig(eventType);
    if (isCampSeason7ScheduleConfig(activeConfig)) {
        return dateStr >= (activeConfig.startDate || CAMP_SEASON_7_RESERVATION_START_DATE);
    }
    if (isCampSeason8ScheduleConfig(activeConfig)) {
        return dateStr >= (activeConfig.startDate || CAMP_SEASON_8_START_DATE);
    }
    if (eventType === 'camp-freitas') {
        // Prioridade: manter suporte a semifinais já definidas
        const dateIso = dateStr || '';
        if (CAMP_SEMIFINAL_DATES.includes(dateIso)) {
            return true;
        }

        // Usar configuração em scheduleConfig quando disponível (promoção regular a partir de uma data)
        const cfg = activeConfig;
        if (cfg.startDate) {
            // aceitar datas a partir do startDate e somente em weekdays permitidos
            if (!window.BrasiliaTime.isValidDateKey(cfg.startDate)) {
                // fallback: não permitir
                return false;
            }
            if (dateStr < cfg.startDate) return false;
            return true;
        }

        // Se não há configuração, não permitir por padrão
        return false;
    } else if (eventType === 'camp-final') {
        const dateIso = dateStr || '';
        if (CAMP_FINAL_DATES.includes(dateIso)) {
            return true;
        }
        return false;
    }

    // Eventos recorrentes e dinâmicos aceitam qualquer dia futuro.
    return true;
}

async function renderScheduleTimes() {
    const timesWrap = document.getElementById('schedTimes');
    if (!timesWrap) return;

    const dateInput = document.getElementById('schedDate');
    if (!dateInput) return;
    const date = dateInput.value;
    const modal = document.getElementById('scheduleModal');
    const eventType = modal?.dataset?.eventType || window._currentScheduleEventType || null;
    const cfg = getActiveScheduleConfig(eventType);
    const eventConfig = cfg;
    const cacheKey = `${date}__${eventType || 'all'}`;
    const renderGeneration = (window.__schedRenderGeneration || 0) + 1;
    window.__schedRenderGeneration = renderGeneration;

    // Mostrar loader imediatamente — evita flash de todos os horários antes dos dados carregarem
    timesWrap.innerHTML = '<div class="text-center py-4 text-gray-400 text-sm"><i class="fas fa-spinner fa-spin mr-1"></i> Carregando horários...</div>';

    if (!isValidScheduleDate(date, eventType)) {
        stopScheduleAvailabilityListener();
        let msg = 'Esta data não está disponível para este evento.';
        if (eventType === 'xtreino-tokens') msg = 'Agendamentos não disponíveis em datas passadas.';
        else if (isCampSeason7ScheduleConfig(getActiveScheduleConfig(eventType))) msg = 'As vagas do Camp Season 7 estão disponíveis a partir de 04/01/2027.';
        else if (isCampSeason8ScheduleConfig(getActiveScheduleConfig(eventType))) msg = 'As vagas do Camp Season 8 estão disponíveis a partir de 25/01/2027.';
        else if (eventType === 'camp-freitas') msg = 'Camp Freitas (Semifinal) disponível somente em 22/11 e 23/11 às 17h.';
        else if (eventType === 'camp-final') msg = 'Vaga Direto na Final disponível apenas em 28/11 às 18h.';
        timesWrap.innerHTML = `<p class="text-red-500 text-center py-4">${msg}</p>`;
        return;
    }

    const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const day = dayNames[window.BrasiliaTime.weekday(date)];

    // Verificar trava geral do evento (event_global_locks)
    try {
        if (window.firebaseDb && eventType) {
            const { doc: _doc, getDoc: _getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const lockTypes = bookingLockEventTypes(eventType, eventConfig);
            const globalLockSnaps = await Promise.all(lockTypes.map(type =>
                _getDoc(_doc(window.firebaseDb, 'event_global_locks', type))
            ));
            if (renderGeneration !== window.__schedRenderGeneration) return;
            if (globalLockSnaps.some(snap => snap.exists() && snap.data().locked === true)) {
                stopScheduleAvailabilityListener();
                timesWrap.innerHTML = `<div class="text-center py-6">
                    <div class="inline-flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-5 py-4 font-bold text-base">
                        🔴 Este evento está temporariamente suspenso pelo administrador.<br>
                        <span class="font-normal text-sm">Novos horários serão liberados em breve.</span>
                    </div>
                </div>`;
                return;
            }
        }
    } catch(_) {}

    const now = Date.now();
    const isToday = date === window.BrasiliaTime.dateKey(now);
    const isModoLiga = [eventType, eventConfig.eventType, eventConfig.label, eventConfig.modo]
        .some(value => normalizeEventType(value) === 'modo-liga');
    let slots = getBookingTimeSlots(eventType, eventConfig);
    const availabilityCheckSlots = isModoLiga
        ? Array.from({ length: 24 }, (_, hour) => `${hour}h`)
        : slots.map(slot => slot.value);

    // Buscar horários travados E vagas ocupadas em PARALELO antes de renderizar qualquer botão
    let lockedHours = new Set();
    let occupied = {};
    let unavailableHours = new Set();
    try {
        const { collection, query, where, getDocs, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        if (renderGeneration !== window.__schedRenderGeneration) return;

        // Ocupação vem do servidor autenticado: o navegador não lê reservas de outras contas.
        window._freeHoursMap = window._freeHoursMap || {};
        window._freeHoursMap[date] = {};

        const _initHlCacheKey = `__hlCache_v2_${eventType || 'all'}`;
        const _initHlPromise = getDocsFromServer(collection(window.firebaseDb, 'event_hour_locks')).then(snap => {
            const hours = new Set();
            const explicitlyUnlockedHours = new Set();
            snap.forEach(d => {
                const data = d.data();
                const h = parseInt(String(bookingLockHourValue(data)), 10);
                if (!Number.isInteger(h) || h < 0 || h > 23) return;
                if (matchesPermanentHourLock(data, eventType, cfg)) hours.add(h);
                else {
                    const unlockedHour = explicitlyUnlockedModoLigaHour(data, eventType, cfg);
                    if (unlockedHour !== null) explicitlyUnlockedHours.add(unlockedHour);
                }
            });
            const lockState = { hours, explicitlyUnlockedHours, ts: Date.now() };
            window[_initHlCacheKey] = lockState;
            return lockState;
        });

        const [_initOvSnap, lockState, availabilitySnapshot] = await Promise.all([
            getDocsFromServer(query(collection(window.firebaseDb, 'schedule_overrides'), where('date', '==', date))),
            _initHlPromise,
            fetchScheduleAvailabilitySnapshot(date, eventType, availabilityCheckSlots)
        ]);
        if (renderGeneration !== window.__schedRenderGeneration) return;
        const explicitlyUnlockedHours = new Set(lockState.explicitlyUnlockedHours);
        if (_initOvSnap) {
            _initOvSnap.forEach(doc => {
                const unlockedHour = explicitlyUnlockedModoLigaHour(doc.data(), eventType, eventConfig);
                if (unlockedHour !== null) explicitlyUnlockedHours.add(unlockedHour);
            });
        }
        lockState.explicitlyUnlockedHours = explicitlyUnlockedHours;
        window[_initHlCacheKey] = lockState;
        slots = getBookingTimeSlots(
            eventType,
            eventConfig,
            Array.from(explicitlyUnlockedHours),
        );
        occupied = Object.fromEntries(slots.map(slot => {
            const hour = parseInt(slot.value, 10);
            const hourKey = String(hour).padStart(2, '0');
            if (availabilitySnapshot.availabilityByHour[hourKey] !== true) unavailableHours.add(hour);
            return [`${day} - ${hour}h`, availabilitySnapshot.occupiedByHour[hourKey]];
        }));
        scheduleCache[cacheKey] = occupied;
        window.__schedListenerKey = cacheKey;
        lockedHours = new Set(lockState.hours);
        if (_initOvSnap) {
            _initOvSnap.forEach(doc => {
                const ov = doc.data();
                if (ov.date !== date) return;
                const _ovHourM = String(bookingLockHourValue(ov)).match(/^(\d{1,2})/);
                const ovHour = _ovHourM ? parseInt(_ovHourM[1], 10) : NaN;
                if (isNaN(ovHour)) return;
                if (!bookingLockAppliesToEvent(ov, eventType, cfg)) return;
                if (ov.locked === true) lockedHours.add(ovHour);
                const extraOccupied = Number(ov.extraOccupied || 0);
                if (extraOccupied > 0) {
                    const key = `${day} - ${ovHour}h`;
                    occupied[key] = (occupied[key] || 0) + extraOccupied;
                }
                if (ov.freeUntil) {
                    const ft = new Date(ov.freeUntil).getTime();
                    if (ft > Date.now()) window._freeHoursMap[date][ovHour] = ov.freeUntil;
                }
            });
        }

    } catch(error) {
        console.warn('[Horários] Não foi possível carregar os horários:', error?.code || 'erro');
        if (renderGeneration === window.__schedRenderGeneration
            && document.getElementById('schedDate')?.value === date) {
            stopScheduleAvailabilityListener();
            timesWrap.innerHTML = '<div class="text-center py-4 text-red-600 text-sm">Não foi possível verificar as vagas agora. Tente novamente.<br><button type="button" class="mt-2 underline font-semibold" onclick="renderScheduleTimes()">Tentar novamente</button></div>';
        }
        return;
    }

    // ── Renderizar horários em uma única passagem (sem flash) ───────────────
    timesWrap.innerHTML = '';
    let hasVisibleSlot = false;

    for (const slot of slots) {
        const time = slot.value;
        const displayTime = slot.label;
        const schedule = `${day} - ${time}`;
        const hour = parseInt(time.replace('h', ''));
        const capacity = (cfg.vagas > 0 ? cfg.vagas : null) || getEventCapacity(eventType, time, date);

        // Horário já passou (hoje) — ocultar
        if (isToday) {
            if (window.BrasiliaTime.minutesUntil(date, hour, now) < 0) continue;
        }

        // Horário travado pelo admin — ocultar
        if (lockedHours.has(hour) || unavailableHours.has(hour)) continue;

        const taken = Math.min(occupied[schedule] || 0, capacity);
        const available = Math.max(0, capacity - taken);

        // Lotado — ocultar
        if (available === 0) continue;

        const btn = document.createElement('button');
        btn.className = 'slot-btn';
        btn.dataset.schedule = schedule;

        // Menos de 6 min para o horário (hoje) — mostrar desabilitado
        if (isToday) {
            const mins = window.BrasiliaTime.minutesUntil(date, hour, now);
            if (mins < 6) {
                btn.className = 'slot-btn bg-gray-300 text-gray-500 cursor-not-allowed';
                btn.disabled = true;
                btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs opacity-75 mt-0.5">Disponível em ${Math.ceil(mins)} min • ${taken}/${capacity}</span>`;
                btn.onclick = null;
                timesWrap.appendChild(btn);
                hasVisibleSlot = true;
                continue;
            }
        }

        // Verificar se este horário está liberado gratuitamente
        const _freeMap = (window._freeHoursMap || {})[date] || {};
        const _isFreeHour = !!_freeMap[hour];

        // Horário disponível — mostrar com vagas e barra de progresso
        const _pct = capacity > 0 ? Math.round((taken / capacity) * 100) : 0;
        if (_isFreeHour) {
            btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs font-bold mt-0.5" style="color:#16a34a">🆓 GRATUITO</span>`;
            btn.dataset.freeSlot = 'true';
        } else {
            btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs opacity-75 mt-0.5">✅ VAGA DISPONÍVEL</span>`;
        }
        btn.onclick = () => { selectTime(schedule, btn); };
        if (isTimeSelected(date, schedule)) {
            btn.classList.add('bg-blue-600', 'text-white');
            btn.classList.remove('bg-white', 'text-gray-700', 'border-gray-300');
        }
        timesWrap.appendChild(btn);
        hasVisibleSlot = true;
    }

    if (!hasVisibleSlot) {
        timesWrap.innerHTML = '<p class="text-center py-4 text-gray-500 text-sm">Nenhum horário disponível para esta data.</p>';
    }
}
function highlightSelectedSlot(selectedBtn, container) {
    Array.from(container.children).forEach(el => el.classList.remove('selected'));
    selectedBtn.classList.add('selected');
}
async function fetchOccupiedForDate(day, date, eventType) {
    try {
        const eventConfig = getActiveScheduleConfig(eventType);
        const lockState = window[`__hlCache_v2_${eventType || 'all'}`];
        const times = getBookingTimeSlots(
            eventType,
            eventConfig,
            Array.from(lockState?.explicitlyUnlockedHours || []),
        ).map(slot => slot.value);
        const snapshot = await fetchScheduleAvailabilitySnapshot(date, eventType, times);
        const map = {};
        for (const time of times) {
            const hour = parseInt(time, 10);
            const key = String(hour).padStart(2, '0');
            const scheduleKey = `${day} - ${hour}h`;
            map[scheduleKey] = snapshot.availabilityByHour[key] === true
                ? snapshot.occupiedByHour[key]
                : getEventCapacity(eventType, time, date);
        }
        return map;
    } catch (error) {
        console.warn('[Horários] Não foi possível atualizar as vagas:', error?.message || 'erro');
        return {};
    }
}

// Verifica disponibilidade por horário (capacidade por tipo de evento)
async function checkSlotAvailability(date, schedule, eventType) {
    try {
        const hourMatch = String(schedule || '').match(/(\d{1,2})/);
        if (!hourMatch) return false;
        const hourKey = String(parseInt(hourMatch[1], 10)).padStart(2, '0');
        const snapshot = await fetchScheduleAvailabilitySnapshot(date, eventType, [schedule]);
        return snapshot.availabilityByHour[hourKey] === true;
    } catch (error) {
        console.warn('[Disponibilidade] Não foi possível consultar o horário:', error?.message || 'erro');
        return false;
    }
}

function getAvailabilityFailureMessage(status, error = null) {
  if (error?.name === 'AbortError') {
    return 'A confirmação das vagas demorou mais que o esperado. Nenhuma cobrança foi iniciada. Tente novamente.';
  }
  if (error?.message === 'Faça login para concluir o pagamento.') {
    return 'Sua sessão não foi reconhecida. Entre novamente para reservar. Nenhuma cobrança foi iniciada.';
  }
  if (status === 401) {
    return 'Sua sessão não foi reconhecida. Entre novamente para reservar. Nenhuma cobrança foi iniciada.';
  }
  if (status === 403) {
    return 'Sua conta não está autorizada a fazer esta reserva. Nenhuma cobrança foi iniciada.';
  }
  if (status === 429) {
    return 'Muitas tentativas de consulta. Aguarde um pouco e tente novamente. Nenhuma cobrança foi iniciada.';
  }
  if (Number(status) >= 500) {
    return 'O serviço de confirmação de vagas está indisponível. Nenhuma cobrança foi iniciada. Tente novamente em alguns minutos.';
  }
  if (status === 0 || status == null) {
    return 'Não foi possível conectar ao serviço de confirmação de vagas. Nenhuma cobrança foi iniciada. Verifique sua conexão e tente novamente.';
  }
  return 'Não foi possível confirmar as vagas. Nenhuma cobrança foi iniciada. Tente novamente.';
}

// Verifica disponibilidade para múltiplos horários e times
async function checkMultipleSlotAvailability(date, selectedTimes, eventType, numberOfTeams, teamCandidates = [], options = {}) {
  const unavailable = (message = 'Não foi possível confirmar as vagas. Nenhuma cobrança foi iniciada. Tente novamente.') => ({
    available: false,
    reason: 'verification_failed',
    message
  });
  try {
    if (!date || !eventType || !Array.isArray(selectedTimes) || selectedTimes.length === 0) {
      return unavailable();
    }

    // Normalização defensiva da data
    const normalizedDate =
      typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? date
        : null;

    if (!normalizedDate) {
      
      return unavailable();
    }

    // Verificação no servidor, antes de criar reservas ou iniciar qualquer cobrança.
    const adminEventId = document.getElementById('scheduleModal')?.dataset?.adminEventId || null;
    const _ctrl = new AbortController();
    const _tid = setTimeout(() => _ctrl.abort(), 15000);
    let response;
    try {
      response = await authenticatedPaymentFetch('/.netlify/functions/check-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: normalizedDate,
          selectedTimes,
          eventType: eventType || null,
          numberOfTeams: Number(numberOfTeams || 1),
          teamCandidates: Array.isArray(teamCandidates) ? teamCandidates.map(team => ({
            name: String(team?.name || '').trim(),
            email: String(team?.email || '').trim().toLowerCase(),
            ...(adminEventId === FREE_TRAINING_TEAM_EVENT_ID && (team?.teamId || team?.id)
              ? { teamId: String(team.teamId || team.id) }
              : {})
          })) : [],
          adminEventId,
          ...(options?.availabilitySnapshot === true ? { availabilitySnapshot: true } : {})
        }),
        signal: _ctrl.signal
      });
    } finally {
      clearTimeout(_tid);
    }

    if (!response.ok) {
      const failure = await response.json().catch(() => null);
      if (response.status === 400 && typeof failure?.message === 'string' && failure.message.trim()) {
        return { available: false, message: failure.message };
      }
      return unavailable(getAvailabilityFailureMessage(response.status));
    }

    const result = await response.json();

    // Garantia mínima de contrato
    if (typeof result !== 'object' || result === null || typeof result.available !== 'boolean') {
      return unavailable('O servidor não confirmou a disponibilidade das vagas. Nenhuma cobrança foi iniciada. Tente novamente.');
    }

    if (!result.available) return result;

    const allocation = result.allocation;
    if (!allocation || typeof allocation !== 'object'
        || !allocation.slotCountsByHour || typeof allocation.slotCountsByHour !== 'object'
        || !allocation.maxSlotsByHour || typeof allocation.maxSlotsByHour !== 'object'
        || !Array.isArray(allocation.duplicateCounts)
        || allocation.duplicateCounts.length !== teamCandidates.length) {
      return unavailable('O servidor não confirmou todos os dados das vagas. Nenhuma cobrança foi iniciada. Tente novamente.');
    }

    const hourKeyFor = value => {
      const match = String(value || '').match(/(\d{1,2})(?:\s*h|\s*:|$)/i);
      return match ? String(parseInt(match[1], 10)).padStart(2, '0') : null;
    };
    const validCount = value => Number.isInteger(value) && value >= 0 && value <= 100000;
    const requestedHourKeys = [...new Set(selectedTimes.map(hourKeyFor))];
    if (requestedHourKeys.some(key => key == null
        || !validCount(allocation.slotCountsByHour[key])
        || !validCount(allocation.maxSlotsByHour[key])
        || allocation.duplicateCounts.some(counts =>
          !counts || typeof counts !== 'object' || !validCount(counts[key])))) {
      return unavailable('O servidor não confirmou todos os dados das vagas. Nenhuma cobrança foi iniciada. Tente novamente.');
    }

    return result;

  } catch (error) {
    // Sem confirmação válida, não liberar a compra.
    

    try {
      logError(
        typeof error?.message === 'string' ? error.message : 'CHECK_AVAILABILITY_ERROR',
        'EVENT_004'
      );
    } catch (_) {
      // logging não pode quebrar fluxo
    }

    return unavailable(getAvailabilityFailureMessage(0, error));
  }
}

async function fetchScheduleAvailabilitySnapshot(date, eventType, selectedTimes) {
    const result = await checkMultipleSlotAvailability(
        date, selectedTimes, eventType, 1, [], { availabilitySnapshot: true }
    );
    if (!result || result.reason === 'verification_failed') {
        throw new Error(result?.message || 'Não foi possível verificar as vagas agora.');
    }

    const availabilityByHour = result.availabilityByHour;
    const occupiedByHour = result.allocation?.occupiedByHour;
    const hourKeyFor = value => {
        const match = String(value || '').match(/(\d{1,2})(?:\s*h|\s*:|$)/i);
        return match ? String(parseInt(match[1], 10)).padStart(2, '0') : null;
    };
    if (!availabilityByHour || typeof availabilityByHour !== 'object'
        || !occupiedByHour || typeof occupiedByHour !== 'object') {
        throw new Error(result.message || 'O servidor não retornou a disponibilidade dos horários.');
    }
    for (const selectedTime of selectedTimes) {
        const key = hourKeyFor(selectedTime);
        if (!key || typeof availabilityByHour[key] !== 'boolean'
            || !Number.isInteger(occupiedByHour[key]) || occupiedByHour[key] < 0) {
            throw new Error('O servidor não retornou a disponibilidade completa dos horários.');
        }
    }
    return { availabilityByHour, occupiedByHour };
}


async function updateOccupiedAndRefreshButtons(day, date, eventType, container) {
    const normalizedDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (!normalizedDate) return;
    const eventConfig = getActiveScheduleConfig(eventType) || {};

    const cacheKey = `${normalizedDate}__${eventType || 'all'}`;
    const lastDate = window.__lastScheduleDate || null;
    if (lastDate !== normalizedDate) {
        Object.keys(scheduleCache).forEach(key => {
            if (!key.startsWith(`${normalizedDate}__`)) delete scheduleCache[key];
        });
        window.__lastScheduleDate = normalizedDate;
    }

    // ── Disparar as 3 queries em PARALELO ────────────────────────────────────
    const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    const _occupiedPromise = scheduleCache[cacheKey]
        ? Promise.resolve(scheduleCache[cacheKey])
        : fetchOccupiedForDate(day, normalizedDate, eventType).catch(() => ({}));

    const _ovPromise = getDocs(query(
        collection(window.firebaseDb, 'schedule_overrides'),
        where('date', '==', normalizedDate)
    )).catch(() => null);

    // event_hour_locks: cache global de 2 min (não muda com frequência)
    const _hlCacheKey = `__hlCache_v2_${eventType || 'all'}`;
    const _hlCache = window[_hlCacheKey];
    const _hlPromise = (_hlCache && Date.now() - _hlCache.ts < 120000)
        ? Promise.resolve(_hlCache.hours)
        : getDocs(collection(window.firebaseDb, 'event_hour_locks')).then(snap => {
            const hours = new Set();
            snap.forEach(doc => {
                const data = doc.data();
                if (!matchesPermanentHourLock(data, eventType, eventConfig)) return;
                const h = parseInt(String(bookingLockHourValue(data)), 10);
                if (!isNaN(h) && h >= 0 && h <= 23) hours.add(h);
            });
            window[_hlCacheKey] = { hours, ts: Date.now() };
            return hours;
        }).catch(() => new Set());

    const [registrationCounts, ovSnap, hlHours] = await Promise.all([_occupiedPromise, _ovPromise, _hlPromise]);
    if (window.__schedListenerKey !== cacheKey || document.getElementById('schedDate')?.value !== date) return;
    if (!scheduleCache[cacheKey]) scheduleCache[cacheKey] = registrationCounts;
    const occupied = { ...scheduleCache[cacheKey] };

    // Processar schedule_overrides
    const lockedHours = new Set(hlHours);
    window._freeHoursMap = window._freeHoursMap || {};
    window._freeHoursMap[normalizedDate] = window._freeHoursMap[normalizedDate] || {};
    if (ovSnap) {
        ovSnap.forEach(doc => {
            const ov = doc.data();
            if ((ov.date || '') !== normalizedDate) return;
            const _m = String(bookingLockHourValue(ov)).match(/^(\d{1,2})/);
            const ovHour = _m ? parseInt(_m[1], 10) : NaN;
            if (isNaN(ovHour)) return;
            if (!bookingLockAppliesToEvent(ov, eventType, eventConfig)) return;
            if (ov.locked === true) lockedHours.add(ovHour);
            const extraOccupied = Number(ov.extraOccupied || 0);
            if (extraOccupied > 0) {
                const key = `${day} - ${ovHour}h`;
                occupied[key] = (occupied[key] || 0) + extraOccupied;
            }
            if (ov.freeUntil) {
                const _ft = new Date(ov.freeUntil).getTime();
                if (_ft > Date.now()) {
                    window._freeHoursMap[normalizedDate][ovHour] = ov.freeUntil;
                } else {
                    delete window._freeHoursMap[normalizedDate][ovHour];
                }
            }
        });
    }

    const now = Date.now();
    const isToday = date === window.BrasiliaTime.dateKey(now);

    Array.from(container.children).forEach(btn => {
        const schedule = btn.dataset.schedule;
        if (!schedule) return; // Ignorar elementos que não são slots (ex: mensagem "Nenhum horário")
        const time = (schedule || '').split(' - ')[1] || '';
        const hour = parseInt(time.replace('h', ''));
        const displayTime = hour === 0 ? '00h00' : time;
        const capacity = (scheduleConfig[eventType]?.vagas > 0 ? scheduleConfig[eventType].vagas : null) || getEventCapacity(eventType, time);

        // Verificar se o horário está travado (prioridade máxima)
        const isLocked = lockedHours.has(hour);

        // Se estiver travado, forçar como lotado (taken = capacity)
        // Isso faz aparecer como (15/15) ou (capacidade/capacidade)
        const taken = isLocked ? capacity : (occupied[schedule] || 0);
        // Garantir que taken não ultrapasse a capacidade
        const takenClamped = Math.min(taken, capacity);
        const available = Math.max(0, capacity - takenClamped);

        // Verificar se o horário já está disponível (12 minutos antes do horário)
        let isTimeAvailable = true;
        let timeMessage = '';
        if (isToday) {
            const minutesUntilEvent = window.BrasiliaTime.minutesUntil(date, hour, now);

            if (minutesUntilEvent < 0) {
                // Horário já passou
                isTimeAvailable = false;
                timeMessage = 'Horário passou';
            } else if (minutesUntilEvent < 6) {
                // Ainda não passaram 6 minutos antes do horário
                isTimeAvailable = false;
                const minutesLeft = Math.ceil(minutesUntilEvent);
                timeMessage = `Disponível em ${minutesLeft} min`;
            }
        }

        // Verificar travamento primeiro (prioridade máxima)
        if (isLocked) {
            // Horário travado pelo admin - OCULTAR
            btn.style.display = 'none';
        } else if (available === 0) {
            // Horário lotado - OCULTAR
            btn.style.display = 'none';
        } else if (!isTimeAvailable && timeMessage === 'Horário passou') {
            // Horário já passou - OCULTAR
            btn.style.display = 'none';
        } else if (!isTimeAvailable) {
            // Menos de 12 min para o horário — mostrar desabilitado
            btn.className = 'slot-btn bg-gray-300 text-gray-500 cursor-not-allowed';
            btn.disabled = true;
            btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs opacity-75 mt-0.5">${timeMessage} • ${taken}/${capacity}</span>`;
            btn.onclick = null;
            btn.style.display = 'block'; // Garantir que está visível
        } else {
            // Horário disponível - mostrar vagas e % preenchido
            btn.className = 'slot-btn';
            btn.disabled = false;
            const _freeMapR = (window._freeHoursMap || {})[normalizedDate] || {};
            const _isFreeHourR = !!_freeMapR[hour];
            if (_isFreeHourR) {
                btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs font-bold mt-0.5" style="color:#16a34a">🆓 GRATUITO</span>`;
                btn.dataset.freeSlot = 'true';
            } else {
                btn.innerHTML = `<span class="font-semibold">${displayTime}</span><span class="block text-xs opacity-75 mt-0.5">✅ VAGA DISPONÍVEL</span>`;
                btn.dataset.freeSlot = '';
            }
            btn.onclick = () => {
                selectTime(schedule, btn);
            };
            btn.style.display = 'block'; // Garantir que está visível
            // Destaque se já estiver selecionado para esta data
            if (isTimeSelected(date, schedule)) {
                btn.classList.add('bg-blue-600', 'text-white');
                btn.classList.remove('bg-white', 'text-gray-700', 'border-gray-300');
            }
        }       
    });
}

// Function to add a new team
function addTeam() {
    teamCounter++;
    const teamId = `team_${teamCounter}`;
    const isSoloPlayerEvent = document.getElementById('scheduleModal')?.dataset?.soloPlayer === '1';
    const participantLabel = isSoloPlayerEvent ? 'Jogador' : 'Time';
    const nameLabel = isSoloPlayerEvent ? 'NICK DO JOGADOR' : 'NOME DO TIME';
    const namePlaceholder = isSoloPlayerEvent ? 'Ex: seu nick no jogo' : 'Ex: Team Freitas, xGamer123…';
    const logoField = isSoloPlayerEvent ? '' : `
        <label for="teamLogoInput_${teamId}" class="cursor-pointer flex-shrink-0 group" title="Clique para enviar a logo do time">
            <div id="teamLogoPreview_${teamId}" class="w-16 h-16 rounded-2xl bg-white border-2 border-dashed border-purple-300 flex flex-col items-center justify-center overflow-hidden hover:border-purple-500 transition-colors group-hover:bg-purple-50">
                <i class="fas fa-camera text-purple-300 text-lg group-hover:text-purple-500 transition-colors"></i>
                <span class="text-xs text-purple-300 group-hover:text-purple-500 mt-0.5 font-medium transition-colors">Logo</span>
            </div>
            <input type="file" id="teamLogoInput_${teamId}" accept="image/*" class="hidden" onchange="previewTeamLogo('${teamId}', this)">
            <p class="text-center text-xs text-gray-400 mt-1">Opcional</p>
        </label>`;
    const teamData = {
        id: teamId,
        name: '',
        email: '',
        phone: '',
        logoBase64: null,
        modoLigaSpecLetter: '',
        modoLigaSpecAvatar: '',
    };
    teams.push(teamData);

    const container = document.getElementById('teamsContainer');
    const teamDiv = document.createElement('div');
    teamDiv.id = teamId;
    teamDiv.className = 'bg-gray-50 rounded-xl border border-gray-200 overflow-hidden';
    teamDiv.innerHTML = `
        ${teamCounter > 1 ? `
        <div class="flex items-center justify-between px-4 py-2 bg-gray-100 border-b border-gray-200">
            <span class="text-xs font-bold text-gray-600">${participantLabel} ${teamCounter}</span>
            <button type="button" onclick="removeTeam('${teamId}')" class="text-red-500 hover:text-red-700 text-xs font-semibold flex items-center gap-1 transition-colors">
                <i class="fas fa-times"></i> Remover
            </button>
        </div>` : ''}
        <div class="p-4">
            <div class="flex items-start gap-3 mb-3">
                ${logoField}
                <div class="${isSoloPlayerEvent ? 'w-full' : 'flex-1'} space-y-2">
                    <div>
                        <label class="text-xs font-bold text-gray-500 mb-1 block uppercase tracking-wide">${nameLabel} <span class="text-red-500">*</span></label>
                        <input type="text" data-field="name" placeholder="${namePlaceholder}"
                               class="w-full bg-white border-2 border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold focus:border-purple-400 focus:outline-none transition-colors"
                               oninput="updateTeam('${teamId}', 'name', this.value)">
                    </div>
                </div>
            </div>
            ${isSoloPlayerEvent ? '' : `
            <div id="modoLigaSpecLetterWrap_${teamId}" class="hidden mb-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
                <p class="block text-xs font-bold text-teal-900">
                    Identificação da equipe no Modo Liga
                </p>
                <div id="modoLigaSpecLetterChoices_${teamId}" role="group" aria-label="Letras disponíveis para a logo"
                     class="mt-2 grid grid-cols-5 gap-2"></div>
                <p id="modoLigaSpecLetterHelp_${teamId}" class="mt-1 text-xs text-teal-800">
                    Ao enviar uma logo, escolha uma letra ou um avatar. Sem logo, essa escolha é opcional.
                </p>
            </div>`}
            <!-- Email + WhatsApp -->
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="text-xs font-bold text-gray-500 mb-1 block uppercase tracking-wide">E-mail <span class="text-red-500">*</span></label>
                    <input type="email" data-field="email" placeholder="seu@email.com"
                           class="w-full bg-white border-2 border-gray-200 rounded-xl px-3 py-2 text-xs focus:border-purple-400 focus:outline-none transition-colors"
                           oninput="updateTeam('${teamId}', 'email', this.value)">
                </div>
                <div>
                    <label class="text-xs font-bold text-gray-500 mb-1 block uppercase tracking-wide">WhatsApp <span class="text-red-500">*</span></label>
                    <input type="tel" data-field="phone" placeholder="(11) 99999-9999"
                           class="w-full bg-white border-2 border-gray-200 rounded-xl px-3 py-2 text-xs focus:border-purple-400 focus:outline-none transition-colors"
                           oninput="updateTeam('${teamId}', 'phone', this.value)">
                </div>
            </div>
        </div>
    `;
    container.appendChild(teamDiv);
    updateModoLigaSpecLetterPickers();
    updateReservationsSummary();
}

const MAX_TEAM_LOGO_FILE_BYTES = 10 * 1024 * 1024;

function previewTeamLogo(teamId, input) {
    const file = input.files[0];
    if (!file) return;
    if (file.size > MAX_TEAM_LOGO_FILE_BYTES) {
        alert('A logo deve ter no máximo 10 MB.');
        input.value = '';
        return;
    }
    const teamState = teams.find(team => team.id === teamId);
    if (teamState) teamState.logoPending = true;
    const reader = new FileReader();
    reader.onload = async (e) => {
        const preview = document.getElementById(`teamLogoPreview_${teamId}`);
        if (preview) preview.innerHTML = `<img src="${e.target.result}" class="w-full h-full object-cover">`;
        try {
            const logoDataUrl = isModoLigaBooking()
                ? await imageDataUrlToPng(e.target.result)
                : e.target.result;
            const currentTeam = teams.find(team => team.id === teamId);
            if (currentTeam) currentTeam.logoPending = false;
            updateTeam(teamId, 'logoBase64', logoDataUrl);
        } catch (error) {
            input.value = '';
            const currentTeam = teams.find(team => team.id === teamId);
            if (currentTeam) currentTeam.logoPending = false;
            if (preview) preview.innerHTML = '<i class="fas fa-camera text-purple-300 text-lg"></i><span class="text-xs text-purple-300 mt-0.5 font-medium">Logo</span>';
            updateTeam(teamId, 'logoBase64', null);
            alert(error.message || 'Não foi possível preparar a logo. Escolha outra imagem.');
        }
    };
    reader.onerror = () => {
        const currentTeam = teams.find(team => team.id === teamId);
        if (currentTeam) currentTeam.logoPending = false;
        input.value = '';
        updateTeam(teamId, 'logoBase64', null);
        alert('Não foi possível ler a logo. Tente selecionar o arquivo novamente.');
    };
    reader.readAsDataURL(file);
    updateModoLigaSpecLetterPickers();
}

function imageDataUrlToPng(dataUrl) {
    if (/^data:image\/png(?:;|,)/i.test(String(dataUrl || ''))) return Promise.resolve(dataUrl);
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            try {
                if (!image.naturalWidth || !image.naturalHeight) throw new Error('A imagem não tem dimensões válidas.');
                const canvas = document.createElement('canvas');
                canvas.width = image.naturalWidth;
                canvas.height = image.naturalHeight;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('O navegador não conseguiu preparar a logo.');
                context.drawImage(image, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            } catch (error) {
                reject(error);
            }
        };
        image.onerror = () => reject(new Error('Não foi possível ler essa imagem.'));
        image.src = String(dataUrl || '');
    });
}

// Redimensiona base64 data URL para thumbnail 128px JPEG — salvo no Firestore como fallback
async function _resizeLogoBase64(dataUrl, size = 128) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = size; canvas.height = size;
            const ctx = canvas.getContext('2d');
            const min = Math.min(img.width, img.height);
            const sx = (img.width - min) / 2, sy = (img.height - min) / 2;
            ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
    });
}

function getTeamLogoStoragePaths(teamName, eventType, userId, uploadedAtMs) {
    const rawEventFolder = String(eventType || 'evento').trim();
    const safeUserId = String(userId || '').trim();
    if (!rawEventFolder || rawEventFolder === '.' || rawEventFolder === '..' || /[\\/]/.test(rawEventFolder)
        || !safeUserId || safeUserId.length > 128 || safeUserId === '.' || safeUserId === '..'
        || /[\\/]/.test(safeUserId)) {
        throw new Error('Não foi possível identificar a pasta segura para salvar a logo.');
    }
    const sanitizedName = String(teamName || 'time').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const safeEventFolder = rawEventFolder.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'evento';
    const fileName = `${sanitizedName}_${uploadedAtMs}`;
    return {
        primary: `teams/${rawEventFolder}/logos/${fileName}`,
        userScoped: `profile-photos/${safeUserId}/team-logos/${safeEventFolder}/${fileName}`,
    };
}

function isTeamLogoPermissionDenied(error) {
    return error?.code === 'storage/unauthorized';
}

function getTeamLogoUploadErrorMessage(error) {
    const code = String(error?.code || '');
    if (code === 'storage/unauthenticated') return 'Sua sessão expirou. Entre novamente e tente enviar a logo.';
    if (code === 'storage/unauthorized') return 'O armazenamento recusou o envio da logo. Recarregue a página e tente novamente; se persistir, as permissões do Storage precisam ser verificadas.';
    if (code === 'storage/retry-limit-exceeded' || code === 'storage/canceled') {
        return 'A conexão foi interrompida durante o envio da logo. Verifique sua internet e tente novamente.';
    }
    if (code) return `Não foi possível salvar a logo original (${code}). Tente novamente antes de confirmar a inscrição.`;
    return error?.message || 'Não foi possível salvar a logo original. Tente novamente antes de confirmar a inscrição.';
}

async function uploadTeamLogo(base64DataUrl, teamName, eventType) {
    if (!base64DataUrl) return null;
    const userId = window.firebaseAuth?.currentUser?.uid;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente antes de enviar a logo.');
    if (!window.firebaseStorage) throw new Error('O armazenamento da logo não está pronto. Recarregue a página e tente enviar novamente.');
    try {
        const { ref, uploadString, getDownloadURL } = await import(
            'https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js'
        );
        const paths = getTeamLogoStoragePaths(teamName, eventType, userId, Date.now());
        let storageRef = ref(window.firebaseStorage, paths.primary);
        try {
            await uploadString(storageRef, base64DataUrl, 'data_url');
        } catch (primaryError) {
            if (!isTeamLogoPermissionDenied(primaryError)) throw primaryError;
            console.warn('[uploadTeamLogo] caminho do evento recusado; tentando a pasta do próprio usuário.');
            storageRef = ref(window.firebaseStorage, paths.userScoped);
            await uploadString(storageRef, base64DataUrl, 'data_url');
        }
        const url = await getDownloadURL(storageRef);
        if (!url) throw new Error('O Storage não retornou o link da logo enviada.');
        return url;
    } catch (err) {
        console.warn('[uploadTeamLogo] falha no envio da logo:', err?.code || err?.name || 'erro desconhecido');
        const uploadError = new Error(getTeamLogoUploadErrorMessage(err));
        if (err?.code) uploadError.code = err.code;
        throw uploadError;
    }
}

function readImageFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Não foi possível ler o arquivo da logo.'));
        reader.readAsDataURL(file);
    });
}

async function prepareAndUploadTeamProfileLogo(file, teamName) {
    if (!file) return { thumb: null, originalUrl: null };
    const [thumb, originalDataUrl] = await Promise.all([
        _resizeLogoParaBase64(file),
        readImageFileAsDataUrl(file),
    ]);
    if (!thumb || !originalDataUrl) throw new Error('Não foi possível preparar a logo.');
    const originalUrl = await uploadTeamLogo(originalDataUrl, teamName, 'profiles');
    if (!originalUrl) throw new Error('Não foi possível salvar a logo original. Tente novamente antes de criar o time.');
    return { thumb, originalUrl };
}
// Function to remove a team
function removeTeam(teamId) {
    teams = teams.filter(team => team.id !== teamId);
    const teamElement = document.getElementById(teamId);
    if (teamElement) {
        teamElement.remove();
    }
    updateModoLigaSpecLetterPickers();
    updateReservationsSummary();
}

// Function to update team data
function updateTeam(teamId, field, value) {
    const team = teams.find(t => t.id === teamId);
    if (team) {
        team[field] = value;
        if (field === 'logoBase64') updateModoLigaSpecLetterPickers();
        if (field === 'modoLigaSpecLetter') {
            team.modoLigaSpecAvatar = '';
            renderModoLigaSpecLetterButtons(window.__modoLigaSpecAvailableLetters || []);
        }
        if (field === 'modoLigaSpecAvatar') {
            team.modoLigaSpecLetter = '';
            renderModoLigaSpecLetterButtons(window.__modoLigaSpecAvailableLetters || []);
        }
    }
}

function isModoLigaBooking() {
    const modal = document.getElementById('scheduleModal');
    const eventType = modal?.dataset?.eventType || '';
    const config = getActiveScheduleConfig(eventType);
    const labels = [
        eventType,
        modal?.dataset?.adminEventId,
        config.eventType,
        config.label,
        config.modo,
        config.urlSlug,
        document.getElementById('schedEventType')?.textContent,
    ];
    return labels.some(value => {
        const text = String(value || '').trim().toLowerCase();
        return normalizeEventType(text) === 'modo-liga'
            || /(?:^|[^a-z])modo[\s_-]*liga(?:$|[^a-z])/.test(text)
            || /^liga(?:$|[-_\s])/.test(text);
    });
}

function modoLigaSpecHoursFromSelection() {
    const hours = selectedTimes.map(item => {
        const schedule = String(item.schedule || '');
        const match = schedule.match(/(\d{1,2})\s*h/i) || schedule.match(/(\d{1,2})\s*:/);
        if (!match) return '';
        return String(Number(match[1])).padStart(2, '0');
    });
    return [...new Set(hours.filter(Boolean))];
}

function modoLigaSpecSelectionGroups() {
    const groups = new Map();
    for (const item of selectedTimes) {
        const date = String(item.date || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return { groups: [], error: 'Selecione uma data válida para consultar as opções do SPEC.' };
        }
        const [year, month, day] = date.split('-').map(Number);
        if (new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== date) {
            return { groups: [], error: 'Selecione uma data válida para consultar as opções do SPEC.' };
        }
        const schedule = String(item.schedule || '');
        const match = schedule.match(/(\d{1,2})\s*h/i) || schedule.match(/(\d{1,2})\s*:/);
        if (!match) {
            return { groups: [], error: 'Selecione um horário válido para consultar as opções do SPEC.' };
        }
        const hour = String(Number(match[1])).padStart(2, '0');
        if (!groups.has(date)) groups.set(date, new Set());
        groups.get(date).add(hour);
    }
    return {
        groups: [...groups.entries()].map(([date, hours]) => ({ date, hours: [...hours] })),
        error: '',
    };
}

function hasModoLigaSpecLogo(team) {
    if (team?.logoBase64) return true;
    const input = document.getElementById(`teamLogoInput_${team?.id || ''}`);
    return Boolean(input?.files?.length);
}

const MODO_LIGA_SPEC_AVATARS = [
    { selection: 'avatar:kelly', name: 'Kelly', code: '902000007' },
    { selection: 'avatar:maxim', name: 'Maxim', code: '902000030' },
    { selection: 'avatar:andrew', name: 'Andrew', code: '902000006' },
];

function normalizeModoLigaSpecAvatar(value) {
    const selection = String(value || '').trim().toLowerCase();
    return MODO_LIGA_SPEC_AVATARS.some(avatar => avatar.selection === selection) ? selection : '';
}

function hasValidModoLigaSpecChoice(team) {
    const rawLetter = String(team?.modoLigaSpecLetter || '').trim().toUpperCase();
    const hasLetter = /^[A-Z]$/.test(rawLetter);
    const hasAvatar = Boolean(normalizeModoLigaSpecAvatar(team?.modoLigaSpecAvatar));
    return hasLetter !== hasAvatar;
}

function validateModoLigaSpecLogoSelections(teamList = teams) {
    if (!isModoLigaBooking()) return true;
    const missingChoice = (Array.isArray(teamList) ? teamList : [])
        .find(team => Boolean(team?.logoBase64) && !hasValidModoLigaSpecChoice(team));
    if (!missingChoice) return true;

    const message = 'Como você enviou uma logo, selecione uma letra ou um avatar antes de continuar.';
    const wrap = document.getElementById(`modoLigaSpecLetterWrap_${missingChoice.id || ''}`);
    const help = document.getElementById(`modoLigaSpecLetterHelp_${missingChoice.id || ''}`);
    if (help) {
        help.textContent = message;
        help.classList.remove('text-teal-800');
        help.classList.add('text-red-700');
    }
    wrap?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alert(message);
    return false;
}

async function updateModoLigaSpecLetterPickers() {
    const requestId = (window.__modoLigaSpecLettersRequestId || 0) + 1;
    window.__modoLigaSpecLettersRequestId = requestId;
    window.__modoLigaSpecAvailableLetters = [];
    window.__modoLigaSpecAvailableAvatars = [];
    const modeLiga = isModoLigaBooking();
    for (const team of teams) {
        const wrap = document.getElementById(`modoLigaSpecLetterWrap_${team.id}`);
        const choices = document.getElementById(`modoLigaSpecLetterChoices_${team.id}`);
        const help = document.getElementById(`modoLigaSpecLetterHelp_${team.id}`);
        if (!wrap || !choices) continue;
        team.modoLigaSpecOptionsReady = false;
        team.modoLigaSpecLoadError = '';
        choices.innerHTML = '';
        if (!modeLiga) {
            wrap.classList.add('hidden');
            team.modoLigaSpecLetter = '';
            team.modoLigaSpecAvatar = '';
            team.modoLigaAvatarPickerOpen = false;
            continue;
        }
        if (!hasModoLigaSpecLogo(team)) {
            wrap.classList.add('hidden');
            team.modoLigaSpecLetter = '';
            team.modoLigaSpecAvatar = '';
            team.modoLigaAvatarPickerOpen = false;
            continue;
        }
        wrap.classList.remove('hidden');
        if (help) help.textContent = 'Carregando letras e avatares cadastrados…';
    }
    renderModoLigaSpecLetterButtons([]);
    if (!modeLiga || !teams.some(hasModoLigaSpecLogo)) return;

    const selection = modoLigaSpecSelectionGroups();
    if (selection.error) {
        for (const team of teams) team.modoLigaSpecLoadError = selection.error;
        renderModoLigaSpecLetterButtons([]);
        return;
    }
    if (selection.groups.length === 0) {
        for (const team of teams) {
            if (team.modoLigaSpecLetter) team.modoLigaSpecLetter = '';
            if (team.modoLigaSpecAvatar) team.modoLigaSpecAvatar = '';
        }
        renderModoLigaSpecLetterButtons([]);
        return;
    }
    const supportedHours = new Set(['18', '19', '20', '21', '22', '23', '00', '01', '02']);
    if (selection.groups.some(group => group.hours.some(hour => !supportedHours.has(hour)))) {
        for (const team of teams) {
            team.modoLigaSpecLoadError = 'Letras e avatares SPEC estão disponíveis para 18h a 23h, 00h, 01h e 02h.';
        }
        renderModoLigaSpecLetterButtons([]);
        return;
    }

    try {
        const eventType = document.getElementById('scheduleModal')?.dataset?.eventType;
        const optionResults = await Promise.all(selection.groups.map(async group => {
            const response = await authenticatedPaymentFetch('/.netlify/functions/modo-liga-spec-letters', {
                method: 'POST',
                body: JSON.stringify({ eventType, date: group.date, hours: group.hours }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.message || 'Não foi possível consultar as opções do SPEC.');
            return result;
        }));
        if (requestId !== window.__modoLigaSpecLettersRequestId) return;
        const firstResult = optionResults[0] || {};
        const availableLettersByDate = optionResults.map(result => new Set(
            (Array.isArray(result.availableLetters) ? result.availableLetters : [])
                .map(letter => String(letter || '').trim().toUpperCase()),
        ));
        const availableLetters = (Array.isArray(firstResult.availableLetters) ? firstResult.availableLetters : [])
            .map(letter => String(letter || '').trim().toUpperCase())
            .filter((letter, index, letters) => /^[A-Z]$/.test(letter)
                && letters.indexOf(letter) === index
                && availableLettersByDate.every(lettersForDate => lettersForDate.has(letter)));
        const catalogAvatars = Array.isArray(firstResult.availableAvatars) ? firstResult.availableAvatars : [];
        const availableAvatars = catalogAvatars.map(item => {
            const known = MODO_LIGA_SPEC_AVATARS.find(avatar =>
                avatar.selection === normalizeModoLigaSpecAvatar(item?.selection)
                && avatar.code === String(item?.code || ''),
            );
            return known && optionResults.every(result =>
                (Array.isArray(result.availableAvatars) ? result.availableAvatars : [])
                    .some(available => available?.selection === known.selection && String(available?.code || '') === known.code),
            ) ? known : null;
        }).filter(Boolean);
        window.__modoLigaSpecAvailableLetters = availableLetters;
        window.__modoLigaSpecAvailableAvatars = availableAvatars;
        teams.forEach(team => { team.modoLigaSpecOptionsReady = true; });
        renderModoLigaSpecLetterButtons(availableLetters);
    } catch (error) {
        if (requestId !== window.__modoLigaSpecLettersRequestId) return;
        const message = error?.name === 'TypeError' && /fetch/i.test(error?.message || '')
            ? 'Não foi possível conectar ao servidor de opções. Atualize os horários e tente novamente.'
            : (error.message || 'Não foi possível verificar as opções do SPEC. Tente novamente.');
        for (const team of teams) {
            team.modoLigaSpecLoadError = message;
            team.modoLigaSpecOptionsReady = false;
        }
        renderModoLigaSpecLetterButtons([]);
    }
}

function renderModoLigaSpecLetterButtons(availableLetters) {
    const available = [...new Set((Array.isArray(availableLetters) ? availableLetters : [])
        .map(letter => String(letter || '').trim().toUpperCase())
        .filter(letter => /^[A-Z]$/.test(letter)))];
    const avatarList = Array.isArray(window.__modoLigaSpecAvailableAvatars)
        ? window.__modoLigaSpecAvailableAvatars
        : [];
    for (const team of teams) {
        const container = document.getElementById(`modoLigaSpecLetterChoices_${team.id}`);
        const help = document.getElementById(`modoLigaSpecLetterHelp_${team.id}`);
        if (!container) continue;
        help?.classList.remove('text-red-700');
        help?.classList.add('text-teal-800');

        const hasLogo = hasModoLigaSpecLogo(team);
        const wrap = document.getElementById(`modoLigaSpecLetterWrap_${team.id}`);
        wrap?.classList.toggle('hidden', !isModoLigaBooking() || !hasLogo);
        if (!hasLogo) {
            team.modoLigaSpecLetter = '';
            team.modoLigaSpecAvatar = '';
            team.modoLigaAvatarPickerOpen = false;
            container.innerHTML = '';
            continue;
        }
        const chosenByOthers = new Set(teams
            .filter(other => other.id !== team.id && other.modoLigaSpecLetter)
            .map(other => other.modoLigaSpecLetter));
        const choices = hasLogo
            ? available.filter(letter => !chosenByOthers.has(letter) || letter === team.modoLigaSpecLetter)
            : [];
        if (team.modoLigaSpecLetter && !choices.includes(team.modoLigaSpecLetter)) {
            team.modoLigaSpecLetter = '';
        }

        const letterButtons = choices.map(letter => {
            const selected = team.modoLigaSpecLetter === letter;
            const stateClasses = selected
                ? 'border-teal-700 bg-teal-700 text-white shadow-md'
                : 'border-gray-300 bg-white text-gray-800 hover:border-teal-600 hover:bg-teal-50';
            const action = selected ? 'Desmarcar' : 'Selecionar';
            return `<button type="button"
                class="flex aspect-square min-h-12 items-center justify-center rounded-xl border-2 text-lg font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${stateClasses}"
                aria-label="${action} letra ${letter}" aria-pressed="${selected}"
                onclick="updateModoLigaSpecLetter('${team.id}', '${letter}')">${letter}</button>`;
        }).join('');
        const avatarSelected = Boolean(team.modoLigaSpecAvatar);
        const avatarButtonClasses = avatarSelected
            ? 'border-teal-700 bg-teal-700 text-white shadow-md'
            : 'border-teal-300 bg-white text-teal-800 hover:border-teal-600 hover:bg-teal-50';
        const selectedAvatarsByOthers = new Set(teams
            .filter(other => other.id !== team.id && other.modoLigaSpecAvatar)
            .map(other => other.modoLigaSpecAvatar));
        const avatarChoicesForTeam = avatarList.filter(avatar =>
            !selectedAvatarsByOthers.has(avatar.selection)
            || avatar.selection === team.modoLigaSpecAvatar,
        );
        if (team.modoLigaSpecAvatar && !avatarChoicesForTeam.some(item => item.selection === team.modoLigaSpecAvatar)) {
            team.modoLigaSpecAvatar = '';
        }
        const isAvatarPickerOpen = Boolean(team.modoLigaAvatarPickerOpen);
        if (isAvatarPickerOpen) {
            const avatarButtons = MODO_LIGA_SPEC_AVATARS.map(avatar => {
                const isAvailable = avatarChoicesForTeam.some(item => item.selection === avatar.selection);
                const selected = team.modoLigaSpecAvatar === avatar.selection;
                const stateClasses = selected
                    ? 'border-teal-700 bg-teal-700 text-white shadow-md'
                    : (isAvailable
                        ? 'border-gray-300 bg-white text-gray-800 hover:border-teal-600 hover:bg-teal-50'
                        : 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400');
                return `<button type="button"
                    class="flex min-h-12 items-center justify-center rounded-xl border-2 px-2 py-2 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${stateClasses}"
                    aria-label="Selecionar avatar ${avatar.name}" aria-pressed="${selected}"
                    title="${isAvailable ? `Selecionar ${avatar.name}` : `${avatar.name} indisponível nos horários selecionados`}"
                    onclick="updateModoLigaSpecAvatar('${team.id}', '${avatar.selection}')"
                    ${!isAvailable ? 'disabled' : ''}>${avatar.name}</button>`;
            }).join('');
            container.innerHTML = `<div class="col-span-5 grid grid-cols-3 gap-2">
                ${avatarButtons}
                <button type="button" class="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    style="grid-column: 1 / -1; width: 100%;"
                    onclick="toggleModoLigaAvatarPicker('${team.id}')">Voltar para as letras</button>
            </div>`;
        } else {
            container.innerHTML = `${letterButtons}<button id="modoLigaNoLetter_${team.id}" type="button"
                class="col-span-5 flex min-h-11 items-center justify-center rounded-xl border-2 px-3 py-2 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${avatarButtonClasses}"
                aria-pressed="${Boolean(team.modoLigaAvatarPickerOpen || avatarSelected)}"
                aria-label="Escolher um avatar"
                onclick="toggleModoLigaAvatarPicker('${team.id}')">Escolher avatar</button>`;
            const avatarButton = document.getElementById(`modoLigaNoLetter_${team.id}`);
            if (avatarButton) avatarButton.disabled = !team.modoLigaSpecOptionsReady;
        }
        if (help) {
            if (team.modoLigaSpecLoadError) {
                help.textContent = team.modoLigaSpecLoadError;
            } else if (!team.modoLigaSpecOptionsReady) {
                help.textContent = modoLigaSpecHoursFromSelection().length
                    ? 'Consultando letras e avatares livres…'
                    : 'Selecione uma data e horário. Com logo, a escolha de letra ou avatar é obrigatória.';
            } else if (isAvatarPickerOpen && !avatarChoicesForTeam.length) {
                help.textContent = 'Não há avatares disponíveis em todos os horários selecionados.';
            } else if (isAvatarPickerOpen) {
                help.textContent = 'Escolha um avatar disponível em todos os horários selecionados.';
            } else if (!hasLogo) {
                help.textContent = 'Ao enviar uma logo, escolha uma letra ou um avatar.';
            } else if (choices.length) {
                help.textContent = 'Escolha uma letra ou um avatar. Essa escolha é obrigatória para continuar com a logo e vale para todos os horários.';
            } else if (available.length) {
                help.textContent = 'As letras livres já foram escolhidas por outro time. Selecione um avatar.';
            } else {
                help.textContent = 'Não há letras livres em comum. Selecione “Escolher avatar” para ver as opções.';
            }
        }
    }
}

function updateModoLigaSpecLetter(teamId, value) {
    const letter = String(value || '').trim().toUpperCase();
    const team = teams.find(item => item.id === teamId);
    if (!team) return;
    const available = window.__modoLigaSpecAvailableLetters || [];
    if (letter && !available.includes(letter)) return;
    if (letter && teams.some(item => item.id !== teamId && item.modoLigaSpecLetter === letter)) {
        alert(`A letra ${letter} já foi escolhida por outro time neste pedido.`);
        return;
    }
    team.modoLigaSpecLetter = team.modoLigaSpecLetter === letter ? '' : letter;
    team.modoLigaSpecAvatar = '';
    team.modoLigaAvatarPickerOpen = false;
    renderModoLigaSpecLetterButtons(available);
}

function toggleModoLigaAvatarPicker(teamId) {
    const team = teams.find(item => item.id === teamId);
    if (!team || !isModoLigaBooking()) return;
    team.modoLigaSpecLetter = '';
    team.modoLigaAvatarPickerOpen = !team.modoLigaAvatarPickerOpen;
    renderModoLigaSpecLetterButtons(window.__modoLigaSpecAvailableLetters || []);
}

function updateModoLigaSpecAvatar(teamId, selection) {
    const team = teams.find(item => item.id === teamId);
    if (!team) return;
    if (!selection) {
        team.modoLigaSpecAvatar = '';
        team.modoLigaAvatarPickerOpen = true;
        renderModoLigaSpecLetterButtons(window.__modoLigaSpecAvailableLetters || []);
        return;
    }
    const avatar = normalizeModoLigaSpecAvatar(selection);
    if (!avatar) return;
    const available = window.__modoLigaSpecAvailableAvatars || [];
    if (!available.some(item => item.selection === avatar)) return;
    if (teams.some(item => item.id !== teamId && item.modoLigaSpecAvatar === avatar)) {
        alert('Esse avatar já foi escolhido por outro time neste pedido.');
        return;
    }
    team.modoLigaSpecAvatar = team.modoLigaSpecAvatar === avatar ? '' : avatar;
    team.modoLigaSpecLetter = '';
    team.modoLigaAvatarPickerOpen = Boolean(team.modoLigaSpecAvatar);
    renderModoLigaSpecLetterButtons(window.__modoLigaSpecAvailableLetters || []);
}

async function updateReservationsSummary() {
    updateSelectedTimeDisplay();
    const summaryContainer = document.getElementById('reservationsSummary');
    const totalPriceElement = document.getElementById('totalPrice');

    if (selectedTimes.length === 0 || teams.length === 0) {
        summaryContainer.innerHTML = '<p class="text-gray-600">Nenhuma reserva selecionada</p>';
        totalPriceElement.textContent = 'R$ 0,00';
        scheduleOriginalTotal = 0;
        appliedScheduleCoupon = null;
        updateScheduleCouponUI();
        void refreshScheduleAssociationCredits();
        return;
    }

    const modal = document.getElementById('scheduleModal');
    const eventType = modal?.dataset?.eventType || 'modo-liga';
    const cfg = getActiveScheduleConfig(eventType);
    const isSoloPlayerEvent = isSoloScheduleConfig(cfg);

    // Agrupa horários por data
    const timesByDate = {};
    selectedTimes.forEach(item => {
        if (!timesByDate[item.date]) timesByDate[item.date] = [];
        timesByDate[item.date].push(item.schedule);
    });

    // Determina quais datas usar (selecionadas ou a data atual)
    const datesToUse = (selectedDates && selectedDates.length > 0)
        ? [...selectedDates]
        : [document.getElementById('schedDate')?.value].filter(Boolean);

    let summaryHTML = '';
    let computedTotal = 0;
    let availabilityWarning = '';

    // O resumo usa o snapshot já aberto, sem consultar o servidor a cada alteração
    // dos dados do time. A confirmação definitiva é feita ao enviar a reserva.
    if (eventType) {
            for (const d of datesToUse) {
                const times = timesByDate[d] || [];
                if (times.length === 0) continue;
                const occupied = scheduleCache[`${d}__${eventType}`];
                const insufficient = occupied && times.some(schedule => {
                    const hour = (schedule.split(' - ')[1] || '').trim();
                    const capacity = Number(cfg?.vagas) > 0 ? Number(cfg.vagas) : getEventCapacity(eventType, hour, d);
                    return (occupied[schedule] || 0) + teams.length > capacity;
                });
                if (insufficient) {
                    availabilityWarning = `
                        <div class="bg-red-50 border border-red-200 rounded-lg p-3 mb-3">
                            <div class="flex items-center">
                                <svg class="w-5 h-5 text-red-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"></path>
                                </svg>
                                <span class="text-red-700 font-medium">⚠️ Vagas insuficientes em ${d}!</span>
                            </div>
                            <p class="text-red-600 text-sm mt-1">${isSoloPlayerEvent ? 'Reduza o número de jogadores' : 'Reduza o número de times'} ou escolha outros horários.</p>
                        </div>
                    `;
                    break;
                }
            }
    }

    // Monta resumo e calcula total
    for (const d of datesToUse) {
        const times = timesByDate[d] || [];
        if (times.length === 0) continue;

        for (const schedule of times) {
            const hour = (schedule.split(' - ')[1] || '').trim();
            const pricePerReservation = getEventPrice(eventType, hour, d);
            const lineTotal = pricePerReservation * teams.length;
            computedTotal += lineTotal;

            const formattedDate = new Date(d + 'T00:00:00').toLocaleDateString('pt-BR');
            const displaySchedule = schedule.replace(/ - 0h$/, ' - 00h00');
            summaryHTML += `<div class="flex justify-between items-center py-1">
                <span class="text-gray-700">${displaySchedule} (${formattedDate}) × ${teams.length} ${isSoloPlayerEvent ? (teams.length === 1 ? 'jogador' : 'jogadores') : (teams.length === 1 ? 'time' : 'times')}</span>
                <span class="font-semibold">R$ ${(pricePerReservation * teams.length).toFixed(2)}</span>
            </div>`;
        }
    }

    summaryContainer.innerHTML = availabilityWarning + summaryHTML;

    scheduleOriginalTotal = Number(computedTotal || 0);
    totalPriceElement.textContent = `R$ ${scheduleOriginalTotal.toFixed(2)}`;

    if (appliedScheduleCoupon) {
        updateSchedulePriceWithCoupon();
    }
    void refreshScheduleAssociationCredits();
}

let associationCreditButtonGeneration = 0;
async function refreshScheduleAssociationCredits() {
    const button = document.getElementById('schedPayAssociationCredits');
    if (!button) return;
    const generation = ++associationCreditButtonGeneration;
    const modal = document.getElementById('scheduleModal');
    const eventType = modal?.dataset?.eventType || '';
    const adminEventId = modal?.dataset?.adminEventId || '';
    const eventLabel = scheduleConfig[adminEventId]?.label || '';
    const program = getAssociationPlanType(eventType, adminEventId, eventLabel);
    const reservationCount = Math.max(0, selectedTimes.length * (teams?.length || 0));
    const hasFreeSlot = selectedTimes.some(item => {
        const freeMap = (window._freeHoursMap || {})[item.date] || {};
        const match = String(item.schedule || '').match(/(\d{1,2})h/);
        const hour = match ? String(Number(match[1])).padStart(2, '0') : null;
        return hour != null && freeMap[hour] != null;
    });
    if (
        !program
        || !reservationCount
        || !window.firebaseAuth?.currentUser
        || appliedScheduleCoupon
        || hasFreeSlot
    ) {
        button.classList.add('hidden');
        button.classList.remove('flex');
        return;
    }
    let wallet = null;
    try {
        wallet = await getAssociationWallet();
    } catch (error) {
        if (generation === associationCreditButtonGeneration) {
            button.classList.add('hidden');
            button.classList.remove('flex');
        }
        console.warn('[Associação] Não foi possível verificar o saldo para esta reserva:', error?.code || error?.name || 'unknown');
        return;
    }
    if (generation !== associationCreditButtonGeneration) return;
    const balance = Math.max(0, Math.floor(Number(wallet?.balances?.[program] || 0)));
    if (balance < reservationCount) {
        button.classList.add('hidden');
        button.classList.remove('flex');
        return;
    }
    button.innerHTML = `<i class="fas fa-crown" aria-hidden="true"></i> Usar ${reservationCount} vaga${reservationCount === 1 ? '' : 's'} do plano (${balance} disponíveis)`;
    button.classList.remove('hidden');
    button.classList.add('flex');
}

function isTimeSelected(date, schedule) {
    return selectedTimes.some(item => item.date === date && item.schedule === schedule);
}
function selectTime(schedule, element) {
    const date = document.getElementById('schedDate').value;
    const index = selectedTimes.findIndex(item => item.date === date && item.schedule === schedule);
    const modal = document.getElementById('scheduleModal');
    const singleTeamBooking = isFreeTrainingTeamEvent(
        modal?.dataset?.adminEventId,
        getActiveScheduleConfig(modal?.dataset?.eventType || ''),
    );

    if (index !== -1) {
        // Remove
        selectedTimes.splice(index, 1);
        element.classList.remove('bg-blue-600', 'text-white');
        element.classList.add('bg-white', 'text-gray-700', 'border-gray-300');
    } else {
        if (singleTeamBooking && selectedTimes.length > 0) {
            selectedTimes = [];
            document.querySelectorAll('#scheduleModal .slot-btn.bg-blue-600').forEach(button => {
                button.classList.remove('bg-blue-600', 'text-white');
                button.classList.add('bg-white', 'text-gray-700', 'border-gray-300');
            });
        }
        // Adiciona
        selectedTimes.push({ date, schedule });
        element.classList.remove('bg-white', 'text-gray-700', 'border-gray-300');
        element.classList.add('bg-blue-600', 'text-white');
    }
    if (singleTeamBooking) {
        selectedDates = [date];
        renderSelectedDatesList();
    }
    handleSchedulePixSelectionChange();

    updateSelectedTimeDisplay();
    updateModoLigaSpecLetterPickers();

    updateReservationsSummary();

    // Atualiza o preço exibido nos detalhes do evento
    try {
        const modal = document.getElementById('scheduleModal');
        const eventType = modal?.dataset?.eventType || '';
        const dateStr = document.getElementById('schedDate')?.value || null;
        const priceEl = document.getElementById('schedPrice');
        if (priceEl) {
            const timesForCurrentDate = selectedTimes.filter(item => item.date === dateStr).map(item => item.schedule);
            if (timesForCurrentDate.length === 1) {
                const hour = (timesForCurrentDate[0].split(' - ')[1] || '').trim();
                const p = getEventPrice(eventType, hour, dateStr);
                priceEl.textContent = p.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            } else if (timesForCurrentDate.length === 0) {
                const cfg = scheduleConfig[eventType] || {};
                priceEl.textContent = Number(cfg.price || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
            } else {
                let min = Infinity;
                for (const t of timesForCurrentDate) {
                    const h = (t.split(' - ')[1] || '').trim();
                    const p = getEventPrice(eventType, h, dateStr);
                    if (p < min) min = p;
                }
                if (Number.isFinite(min)) {
                    priceEl.textContent = min.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                }
            }
        }
    } catch (_) { }

    // Atualizar botões de pagamento se houver slot free selecionado
    _updateFreeSlotPaymentUI();
}

// Atualiza os botões do passo 4 ao selecionar/deselecionar slot free liberado pelo admin
function setSchedulePaymentButtonOrder(paymentFirst) {
    const tokenButton = document.getElementById('schedPayTokens');
    const paymentButton = document.getElementById('schedSubmit');
    const container = paymentButton?.parentElement;
    if (!container || tokenButton?.parentElement !== container) return;

    const firstButton = paymentFirst ? paymentButton : tokenButton;
    const secondButton = paymentFirst ? tokenButton : paymentButton;
    container.insertBefore(firstButton, secondButton);
}

function _updateFreeSlotPaymentUI() {
    const modal = document.getElementById('scheduleModal');
    if (!modal) return;
    const eventType = modal.dataset?.eventType || '';
    const cfg = scheduleConfig[eventType] || {};
    const isFreeEvent = (cfg.price === 0 || cfg.isFree === true) && !cfg.isProduct;
    if (isFreeEvent) return; // evento naturalmente grátis — sem mudança

    const payTokensBtn = document.getElementById('schedPayTokens');
    const submitBtn    = document.getElementById('schedSubmit');
    if (!payTokensBtn || !submitBtn) return;

    // Verificar se algum horário selecionado é slot liberado manualmente pelo admin
    const anyFreeSelected = selectedTimes.some(item => {
        const freeMap = (window._freeHoursMap || {})[item.date] || {};
        const m = (item.schedule || '').match(/(\d{1,2})h/);
        const hh = m ? String(parseInt(m[1], 10)).padStart(2, '0') : null;
        return hh ? (freeMap[hh] != null) : false;
    });

    if (anyFreeSelected) {
        const basePrice = cfg.price || 0;
        // Total real: todos os slots selecionados ao preço integral (slots grátis também contam se pagar)
        const teamCount = Math.max(1, document.querySelectorAll('#teamsContainer > div').length || 1);
        const totalPagar = basePrice * selectedTimes.length * teamCount;
        const priceLabel = totalPagar > 0 ? `R$${totalPagar.toFixed(2).replace('.', ',')}` : '';

        // Botão "Jogar Grátis" (ocupa lugar do botão de tokens)
        payTokensBtn.className = 'w-full bg-white border-2 border-gray-300 hover:border-gray-400 text-gray-700 hover:bg-gray-50 py-3 px-4 rounded-xl font-bold transition-colors text-sm flex items-center justify-center gap-2';
        payTokensBtn.style.background = '';
        payTokensBtn.innerHTML = '🆓 Jogar Grátis';
        payTokensBtn.style.display = '';
        payTokensBtn.onclick = (e) => {
            e.preventDefault();
            window._freeSlotChoice = 'gratis';
            document.getElementById('schedSubmit')?.click();
        };

        // Botão "Pagar e Concorrer"
        submitBtn.style.background = 'linear-gradient(135deg,#07b7b4,#059669)';
        submitBtn.className = 'w-full text-white py-3.5 px-4 rounded-xl font-bold transition-all text-sm flex items-center justify-center gap-2 shadow-lg';
        submitBtn.innerHTML = `🏆 ${priceLabel ? `Pagar ${priceLabel} e ` : ''}Concorrer à Premiação`;
        submitBtn.onclick = () => { if (!window._freeSlotChoice) window._freeSlotChoice = 'pagar'; };
    } else {
        // Restaurar botões originais
        payTokensBtn.className = 'w-full bg-gradient-to-r from-yellow-400 to-yellow-500 hover:from-yellow-500 hover:to-yellow-600 text-yellow-900 py-3 px-4 rounded-xl font-bold transition-colors text-sm flex items-center justify-center gap-2';
        payTokensBtn.style.background = '';
        payTokensBtn.innerHTML = '💎 Pagar com Tokens da Plataforma';
        payTokensBtn.onclick = () => payScheduleWithTokens();

        submitBtn.className = 'w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white py-3.5 px-4 rounded-xl font-bold transition-all text-sm flex items-center justify-center gap-2 shadow-lg';
        submitBtn.style.background = '';
        submitBtn.innerHTML = '<i class="fas fa-qrcode text-xs"></i> Gerar QR Code Pix';
        submitBtn.onclick = null;
        window._freeSlotChoice = null;
    }
}

// Função para lidar com compra de produtos da loja
// Armazena falhas de checkout para diagnóstico (pode ser copiado pelo usuário)
function storeCheckoutFailure(info) {
    try {
        const existing = JSON.parse(sessionStorage.getItem('lastCheckoutFailure') || 'null');
        const out = { timestamp: Date.now(), ...info };
        // manter apenas o último registro
        sessionStorage.setItem('lastCheckoutFailure', JSON.stringify(out));
        
    } catch (e) {  }
}

// Helper to wrap fetch with timeout
async function fetchWithTimeout(url, opts = {}, ms = 15000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), ms);
    opts.signal = controller.signal;
    try {
        const r = await fetch(url, opts);
        clearTimeout(id);
        return r;
    } catch (err) {
        clearTimeout(id);
        throw err;
    }
}

// End helpers
const STORE_PIX_PENDING_KEY = 'xtreino_store_pix_pending';
let _storePixPollInterval = null;
let _storePixCountdownInterval = null;
window._storePixSubmitting = false;
window._storePixState = 'idle';
window._storePixPayment = null;
window._storePixPendingCache = null;
window._storePixFormSnapshot = null;

function getStorePixStorageKey() {
    const userId = window.firebaseAuth?.currentUser?.uid || 'anonymous';
    return `${STORE_PIX_PENDING_KEY}_${userId}`;
}

function persistStorePixPendingMap(pendingByReference) {
    const userId = window.firebaseAuth?.currentUser?.uid || 'anonymous';
    const saved = { version: 3, userId, pendingByReference };
    window._storePixPendingCache = saved;
    try {
        if (Object.keys(pendingByReference).length) {
            localStorage.setItem(getStorePixStorageKey(), JSON.stringify(saved));
        } else {
            localStorage.removeItem(getStorePixStorageKey());
        }
    } catch (_) { }
}

function getStorePixPendingMap() {
    const userId = window.firebaseAuth?.currentUser?.uid || 'anonymous';
    let saved = null;
    try {
        const raw = localStorage.getItem(getStorePixStorageKey());
        if (raw) saved = JSON.parse(raw);
    } catch (_) { }

    if (saved?.userId && saved.userId !== userId) saved = null;
    if (saved?.version === 3 && saved.pendingByReference && typeof saved.pendingByReference === 'object') {
        window._storePixPendingCache = saved;
        return saved.pendingByReference;
    }

    // Keep old unpaid checkouts, but never match them without a saved selection fingerprint.
    const legacyPending = saved?.version === 2 && saved.pendingByProduct
        ? Object.values(saved.pendingByProduct)
        : saved?.productId && saved?.externalReference
            ? [saved]
            : [];
    if (legacyPending.length) {
        const migrated = Object.fromEntries(legacyPending
            .filter(pending => pending?.externalReference)
            .map(pending => [String(pending.externalReference), {
                ...pending,
                selectionKey: pending.selectionKey || null,
            }]));
        persistStorePixPendingMap(migrated);
        return migrated;
    }

    const cached = window._storePixPendingCache?.userId === userId
        ? window._storePixPendingCache
        : null;
    if (cached?.version === 3 && cached.pendingByReference && typeof cached.pendingByReference === 'object') {
        return cached.pendingByReference;
    }
    if (cached?.version === 2 && cached.pendingByProduct && typeof cached.pendingByProduct === 'object') {
        const migrated = Object.fromEntries(Object.values(cached.pendingByProduct)
            .filter(pending => pending?.externalReference)
            .map(pending => [String(pending.externalReference), {
                ...pending,
                selectionKey: pending.selectionKey || null,
            }]));
        persistStorePixPendingMap(migrated);
        return migrated;
    }
    if (cached?.productId && cached?.externalReference) {
        const migrated = {
            [String(cached.externalReference)]: { ...cached, selectionKey: cached.selectionKey || null },
        };
        persistStorePixPendingMap(migrated);
        return migrated;
    }
    return {};
}

function getStorePixPending(productId, selectionKey) {
    if (productId === undefined || productId === null || !selectionKey) return null;
    return Object.values(getStorePixPendingMap()).find(pending =>
        String(pending?.productId || '') === String(productId)
        && pending?.selectionKey === selectionKey
    ) || null;
}

function getStorePixPendingByReference(externalReference) {
    if (!externalReference) return null;
    return Object.values(getStorePixPendingMap())
        .find(pending => pending?.externalReference === externalReference) || null;
}

function saveStorePixPending(pending) {
    const productId = String(pending?.productId || '').trim();
    const externalReference = String(pending?.externalReference || '').trim();
    if (!productId || !externalReference || !pending?.selectionKey) {
        throw new Error('Não foi possível identificar a seleção deste Pix.');
    }
    const userId = window.firebaseAuth?.currentUser?.uid || 'anonymous';
    const pendingByReference = { ...getStorePixPendingMap() };
    pendingByReference[externalReference] = { ...pending, productId, externalReference, userId };
    persistStorePixPendingMap(pendingByReference);
}

function clearStorePixPending(externalReference) {
    if (!externalReference) return;
    const pendingByReference = { ...getStorePixPendingMap() };
    const reference = String(externalReference);
    if (!pendingByReference[reference]) return;
    delete pendingByReference[reference];
    persistStorePixPendingMap(pendingByReference);
}

function stableStorePixValue(value) {
    if (Array.isArray(value)) return value.map(stableStorePixValue);
    if (!value || typeof value !== 'object') return value ?? null;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableStorePixValue(value[key])]));
}

async function buildStorePixSelectionKey(productId, productOptions, amount, coupon, customer) {
    if (!window.crypto?.subtle || typeof TextEncoder === 'undefined') {
        throw new Error('Não foi possível validar esta seleção com segurança. Atualize o navegador e tente novamente.');
    }
    const phoneDigits = String(customer?.phone || '').replace(/\D/g, '');
    const identity = {
        name: String(customer?.name || '').trim(),
        email: String(customer?.email || '').trim().toLowerCase(),
        phone: phoneDigits.startsWith('55') && [12, 13].includes(phoneDigits.length)
            ? phoneDigits.slice(2)
            : phoneDigits,
    };
    const data = JSON.stringify(stableStorePixValue({
        productId: String(productId),
        productOptions: productOptions || {},
        amountCents: Math.round(Number(amount) * 100),
        coupon: {
            id: coupon?.id || '',
            code: String(coupon?.code || '').trim().toUpperCase(),
            affiliateId: coupon?.affiliateId || '',
            discountType: coupon?.discountType || '',
            discountValue: Number(coupon?.discountValue) || 0,
        },
        customer: identity,
    }));
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function getStorePixFormSnapshot(productId) {
    const optionContainer = document.getElementById('productOptions');
    const controls = Array.from(optionContainer?.querySelectorAll('input,select,textarea') || []);
    for (const id of ['schedTeam', 'schedEmail', 'schedPhone', 'schedCouponCodeInput']) {
        const element = document.getElementById(id);
        if (element && !controls.includes(element)) controls.push(element);
    }
    const fields = controls
        .filter(element => !['button', 'submit', 'reset', 'hidden'].includes(String(element.type || '').toLowerCase()))
        .map(element => {
            const type = String(element.type || element.tagName || '').toLowerCase();
            const value = type === 'checkbox' || type === 'radio'
                ? { checked: Boolean(element.checked), value: element.checked ? String(element.value || '') : '' }
                : String(element.value || '').trim();
            return [String(element.id || element.name || ''), type, value];
        })
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const coupon = typeof appliedScheduleCoupon !== 'undefined' ? appliedScheduleCoupon : null;
    const prices = ['schedPrice', 'totalPrice', 'mapsPrice'].map(id =>
        [id, String(document.getElementById(id)?.textContent || '').trim()]
    );
    return JSON.stringify({
        productId: String(productId || ''),
        fields,
        coupon: coupon ? stableStorePixValue(coupon) : null,
        prices,
    });
}

function resetStorePixUiForSelectionChange(productId) {
    if (!window._storePixFormSnapshot) return false;
    if (getStorePixFormSnapshot(productId) === window._storePixFormSnapshot) return false;
    clearInterval(_storePixPollInterval);
    clearInterval(_storePixCountdownInterval);
    _storePixPollInterval = null;
    _storePixCountdownInterval = null;
    window._storePixPayment = null;
    window._storePixFormSnapshot = null;
    document.getElementById('productPixPanel')?.classList.add('hidden');
    document.getElementById('productPixNotice')?.classList.add('hidden');
    document.getElementById('productPixLoading')?.classList.add('hidden');
    document.getElementById('productPixContent')?.classList.add('hidden');
    document.getElementById('productPixConfirmed')?.classList.add('hidden');
    setStorePixPaymentUi('idle');
    return true;
}

function attachStorePixSelectionListeners(modal) {
    if (!modal || modal.dataset.storePixSelectionListeners) return;
    const handleSelectionEdit = event => {
        const target = event.target;
        if (!target?.matches?.('input,select,textarea') || target.closest?.('#productPixPanel')) return;
        const relevant = target.closest?.('#productOptions, #scheduleCouponSection')
            || ['schedTeam', 'schedEmail', 'schedPhone', 'schedCouponCodeInput'].includes(target.id);
        const active = window._activeStoreProduct;
        if (relevant && active?.productId) resetStorePixUiForSelectionChange(active.productId);
    };
    modal.addEventListener('input', handleSelectionEdit);
    modal.addEventListener('change', handleSelectionEdit);
    modal.dataset.storePixSelectionListeners = 'true';
}

function setStorePixPaymentUi(state) {
    window._storePixState = state;
    const pixButton = document.getElementById('productPixBtn');
    const tokensButton = document.getElementById('schedPayTokens');
    const submitButton = document.getElementById('schedSubmit');
    const locked = ['creating', 'pending', 'recovery', 'paid', 'review'].includes(state);

    if (pixButton) {
        pixButton.disabled = ['creating', 'pending', 'paid', 'review'].includes(state);
        pixButton.innerHTML = state === 'creating'
            ? '<i class="fas fa-spinner fa-spin text-xs"></i> Gerando QR Code Pix...'
            : state === 'pending'
                ? '<i class="fas fa-check text-xs"></i> Pix gerado — aguardando pagamento'
                : state === 'recovery'
                    ? '<i class="fas fa-rotate text-xs"></i> Retomar Pix pendente'
                    : state === 'paid'
                        ? '<i class="fas fa-check text-xs"></i> Compra confirmada'
                        : state === 'review'
                            ? '<i class="fas fa-clock text-xs"></i> Pagamento em conferência'
                            : '<i class="fas fa-qrcode text-xs"></i> Gerar QR Code Pix';
    }
    if (tokensButton) tokensButton.disabled = locked;
    if (submitButton) {
        submitButton.disabled = locked;
        if (state === 'pending') submitButton.textContent = 'Pix aguardando pagamento';
        else if (state === 'paid') submitButton.textContent = 'Pagamento confirmado';
        else if (state === 'review') submitButton.textContent = 'Pagamento em conferência';
        else if (!locked) submitButton.textContent = '🛒 Finalizar Compra';
    }
}

function showStorePixPanel(title, amount) {
    const panel = document.getElementById('productPixPanel');
    if (!panel) return;
    panel.classList.remove('hidden');
    const titleEl = document.getElementById('productPixTitle');
    if (titleEl) titleEl.textContent = title || 'Produto';
    const amountEl = document.getElementById('productPixAmount');
    if (amountEl && Number.isFinite(Number(amount))) {
        amountEl.textContent = `R$ ${Number(amount).toFixed(2).replace('.', ',')}`;
    }
}

function showStorePixNotice(message) {
    const notice = document.getElementById('productPixNotice');
    if (!notice) return;
    notice.textContent = message;
    notice.classList.remove('hidden');
}

function showStorePixRecovery(pending, cfg) {
    showStorePixPanel(cfg?.label || pending?.title, pending?.amount);
    document.getElementById('productPixLoading')?.classList.add('hidden');
    document.getElementById('productPixContent')?.classList.add('hidden');
    document.getElementById('productPixConfirmed')?.classList.add('hidden');
    showStorePixNotice('Há um Pix pendente para este produto. Clique em “Retomar Pix pendente” para verificar ou recuperar o QR Code. Não inicie outro pagamento enquanto este pedido estiver pendente.');
    setStorePixPaymentUi('recovery');
}

function showStorePixPaid(pending) {
    clearInterval(_storePixPollInterval);
    clearInterval(_storePixCountdownInterval);
    _storePixPollInterval = null;
    _storePixCountdownInterval = null;
    clearStorePixPending(pending?.externalReference);
    window._storePixPayment = { ...pending, status: 'paid' };
    showStorePixPanel(pending?.title, pending?.amount);
    document.getElementById('productPixNotice')?.classList.add('hidden');
    document.getElementById('productPixLoading')?.classList.add('hidden');
    document.getElementById('productPixContent')?.classList.add('hidden');
    document.getElementById('productPixConfirmed')?.classList.remove('hidden');
    setStorePixPaymentUi('paid');
}

async function checkStorePixStatus(externalReference) {
    try {
        const response = await authenticatedPaymentFetch('/.netlify/functions/confirm-purchase', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ external_reference: externalReference }),
        });
        const data = await response.json().catch(() => ({}));
        const pending = getStorePixPendingByReference(externalReference);
        if (data.status === 'paid' || data.status === 'already_paid') {
            showStorePixPaid(pending || { externalReference });
            return 'paid';
        }
        if (data.status === 'rejected' || data.status === 'cancelled') {
            clearInterval(_storePixPollInterval);
            clearInterval(_storePixCountdownInterval);
            _storePixPollInterval = null;
            _storePixCountdownInterval = null;
            clearStorePixPending(externalReference);
            window._storePixPayment = null;
            setStorePixPaymentUi('idle');
            showStorePixNotice('O Pix anterior foi recusado ou cancelado. Você pode gerar um novo QR Code.');
            return 'rejected';
        }
        if (data.status === 'needs_review' || response.status === 409) {
            clearInterval(_storePixPollInterval);
            clearInterval(_storePixCountdownInterval);
            _storePixPollInterval = null;
            _storePixCountdownInterval = null;
            document.getElementById('productPixLoading')?.classList.add('hidden');
            document.getElementById('productPixContent')?.classList.add('hidden');
            setStorePixPaymentUi('review');
            showStorePixNotice(data.message || 'Este pagamento precisa de conferência. Não gere outra cobrança para este pedido.');
            return 'review';
        }
        return response.ok ? 'pending' : 'unknown';
    } catch (_) {
        return 'unknown';
    }
}

function startStorePixPolling(pending) {
    clearInterval(_storePixPollInterval);
    const poll = () => checkStorePixStatus(pending.externalReference);
    poll();
    _storePixPollInterval = setInterval(poll, 5000);
}

function startStorePixCountdown(pending) {
    clearInterval(_storePixCountdownInterval);
    const countdown = document.getElementById('productPixCountdown');
    const expiry = Date.parse(pending.expiresAt || '');
    const expiresAt = Number.isFinite(expiry) ? expiry : Date.now() + (30 * 60 * 1000);
    const tick = async () => {
        const secondsLeft = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
        if (countdown) {
            countdown.textContent = secondsLeft
                ? `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`
                : 'Expirado';
        }
        if (secondsLeft > 0) return;
        clearInterval(_storePixCountdownInterval);
        _storePixCountdownInterval = null;
        const status = await checkStorePixStatus(pending.externalReference);
        if (status === 'pending') {
            clearInterval(_storePixPollInterval);
            _storePixPollInterval = null;
            clearStorePixPending(pending.externalReference);
            window._storePixPayment = null;
            setStorePixPaymentUi('idle');
            const statusText = document.getElementById('productPixStatus');
            if (statusText) statusText.textContent = 'QR Code expirado.';
            showStorePixNotice('Este QR Code Pix expirou e não foi aprovado. Você pode gerar um novo QR Code.');
        }
    };
    tick();
    _storePixCountdownInterval = setInterval(tick, 1000);
}

function showStorePixQRCode(pixData, pending, cfg) {
    const hasQr = Boolean(pixData?.qr_code && pixData?.qr_code_base64);
    showStorePixPanel(cfg?.label || pending?.title, pending?.amount);
    document.getElementById('productPixNotice')?.classList.add('hidden');
    document.getElementById('productPixLoading')?.classList.add('hidden');
    document.getElementById('productPixConfirmed')?.classList.add('hidden');
    document.getElementById('productPixContent')?.classList.toggle('hidden', !hasQr);
    const status = document.getElementById('productPixStatus');
    if (status) {
        status.textContent = hasQr
            ? 'Aguardando pagamento...'
            : 'O Mercado Pago não retornou o QR Code. Retome este Pix antes de iniciar outro pagamento.';
    }
    if (hasQr) {
        const image = document.getElementById('productPixQrImg');
        if (image) image.src = String(pixData.qr_code_base64).startsWith('data:')
            ? pixData.qr_code_base64
            : `data:image/png;base64,${pixData.qr_code_base64}`;
        const copyCode = document.getElementById('productPixCopyCode');
        if (copyCode) copyCode.value = pixData.qr_code;
    }
    const updatedPending = {
        ...pending,
        title: cfg?.label || pending?.title,
        expiresAt: pixData?.expiration_date || pending?.expiresAt || null,
    };
    saveStorePixPending(updatedPending);
    window._storePixPayment = { ...updatedPending, pixData };
    setStorePixPaymentUi('pending');
    startStorePixCountdown(updatedPending);
    startStorePixPolling(updatedPending);
}

async function createOrResumeStorePix(pending, cfg, formSnapshot) {
    setStorePixPaymentUi('creating');
    showStorePixPanel(cfg?.label || pending?.title, pending?.amount);
    document.getElementById('productPixNotice')?.classList.add('hidden');
    document.getElementById('productPixContent')?.classList.add('hidden');
    document.getElementById('productPixConfirmed')?.classList.add('hidden');
    document.getElementById('productPixLoading')?.classList.remove('hidden');
    document.getElementById('productPixLoading')?.classList.add('flex');
    const response = await authenticatedPaymentFetch('/.netlify/functions/create-pix-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            external_reference: pending.externalReference,
            unit_price: Number(pending.amount),
            couponCode: pending.couponCode || null,
        }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 409) {
            const status = await checkStorePixStatus(pending.externalReference);
            if (status === 'paid' || status === 'review') return;
        }
        throw new Error(data.error || data.message || 'Não foi possível gerar o QR Code Pix.');
    }
    if (!data.qr_code || !data.qr_code_base64) {
        throw new Error('O Mercado Pago não retornou o QR Code. Retome este Pix antes de iniciar outro pagamento.');
    }
    const updatedPending = {
        ...pending,
        expiresAt: data.expiration_date || pending.expiresAt || null,
    };
    const sameSelectionStillOpen = formSnapshot
        && window._activeStoreProduct?.productId === pending.productId
        && window._storePixFormSnapshot === formSnapshot
        && getStorePixFormSnapshot(pending.productId) === formSnapshot;
    if (!sameSelectionStillOpen) {
        saveStorePixPending(updatedPending);
        return false;
    }
    showStorePixQRCode(data, updatedPending, cfg);
    return true;
}

window.copyProductPixCode = function() {
    const input = document.getElementById('productPixCopyCode');
    if (!input?.value) return;
    const copyFallback = () => {
        input.select();
        input.setSelectionRange(0, 99999);
        try { document.execCommand('copy'); } catch (_) { }
    };
    if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(input.value).catch(copyFallback);
    } else {
        copyFallback();
    }
    showToast('success', 'Código Pix copiado.', 'Pix');
};

window.payProductWithPix = function() {
    const active = window._activeStoreProduct;
    if (!active?.productId || !active.cfg) {
        alert('Não foi possível identificar o produto. Feche e abra o pedido novamente.');
        return;
    }
    return handleProductPurchase(active.productId, active.cfg, 'pix');
};

async function handleProductPurchase(productId, cfg, paymentMethod = 'mercadopago') {
    const isProductPix = paymentMethod === 'pix';
    const productFormRoot = document.querySelector('#scheduleModal #schedForm')
        || document.getElementById('scheduleModal')
        || document;
    const getProductField = id => productFormRoot.querySelector(`#${id}`)
        || document.getElementById(id);
    let selectionKey = null;
    let formSnapshot = null;
    if (isProductPix) {
        if (window._storePixSubmitting) return;
        window._storePixSubmitting = true;
        setStorePixPaymentUi('creating');
    }
    try {
        // Coletar dados do formulário (apenas se existirem)
        const teamElement = document.getElementById('schedTeam');
        const emailElement = document.getElementById('schedEmail');
        const phoneElement = document.getElementById('schedPhone');

        const team = teamElement ? teamElement.value.trim() : '';
        const email = emailElement ? emailElement.value.trim() : '';
        const phone = phoneElement ? phoneElement.value.trim() : '';

        // Resolver dados a partir do perfil/autenticação quando os campos do formulário não existem
        const authUser = window.firebaseAuth?.currentUser || {};
        const profile = window.currentUserProfile || {};
        const resolvedName = team || profile.name || authUser.displayName || '';
        const resolvedEmail = email || authUser.email || profile.email || '';
        const resolvedPhone = phone || profile.phone || '';

        // Email não é mais obrigatório

        // Coletar opções específicas do produto
        let productOptions = {};
        let finalPrice = cfg.price;

        if (productId === 'sensibilidades') {
            const platform = document.getElementById('platformSelect').value;
            if (!platform) {
                alert('Por favor, selecione uma plataforma.');
                return;
            }
            productOptions.platform = platform;
            if (platform === 'android') {
                const brand = document.getElementById('androidBrandSelect').value;
                if (!brand) {
                    alert('Por favor, selecione a marca do seu dispositivo Android.');
                    return;
                }
                productOptions.brand = brand;
            }
        } else if ((window.scheduleConfig?.[productId]?.category || '').toLowerCase() === 'sensibilidade') {
            // Produto de sensibilidade criado pelo admin via Firestore
            const platform = document.getElementById('platformSelect')?.value || '';
            if (!platform) { alert('Por favor, selecione uma plataforma.'); return; }
            productOptions.platform = platform;
            if (platform === 'android') {
                const brand = document.getElementById('androidBrandSelect')?.value || '';
                if (!brand) { alert('Por favor, selecione a marca do celular.'); return; }
                productOptions.brand = brand;
            }
            // Selecionar o link correspondente para entregar automaticamente
            const dlLinks = window.scheduleConfig[productId].downloadLinks || {};
            const linkKey = platform === 'android' ? (productOptions.brand || '') : platform;
            finalPrice = cfg.price;
            productOptions.downloadLink = dlLinks[linkKey] || dlLinks[platform] || '';
        } else if (productId === 'imagens') {
            const selected = Array.from(document.querySelectorAll('input[name="mapOption"]:checked')).map(i => i.value);
            productOptions.maps = selected;
            productOptions.quantity = selected.length || Math.max(1, Number(document.getElementById('mapsQty')?.value || 1));
            finalPrice = getAerialPrice(productId, productOptions.quantity, cfg);
        } else if (productId === 'passe-booyah') {
            const playerId = document.getElementById('playerId')?.value || '';
            productOptions.playerId = playerId;
        } else if (productId === 'camisa') {
            const shirtSize = getProductField('shirtSize')?.value || 'M';
            const nameOnShirt = getProductField('shirtName')?.value || '';
            const nome = getProductField('addrNome')?.value || '';
            const cpf = getProductField('customerCPF')?.value || '';
            const cep = getProductField('addrCEP')?.value || '';
            const rua = getProductField('addrRua')?.value || '';
            const numero = getProductField('addrNumero')?.value || '';
            const complemento = getProductField('addrComplemento')?.value || '';
            const bairro = getProductField('addrBairro')?.value || '';
            const cidade = getProductField('addrCidade')?.value || '';
            const estado = getProductField('addrEstado')?.value || '';
            productOptions.size = shirtSize;
            productOptions.name = nameOnShirt;
            productOptions.delivery = {
                name: nome, cpf, cep, address: rua, number: numero,
                complement: complemento, district: bairro, city: cidade, state: estado
            };
        } else {
            // Produto genérico criado pelo admin — coleta dados conforme categoria
            const prodInfo = window.scheduleConfig?.[productId] || {};
            const prodCat = (prodInfo.category || '').toLowerCase();
            const prodName = (prodInfo.name || prodInfo.label || '').toLowerCase();
            const isPasse = prodCat === 'passe' || prodName.includes('passe');
            const isFisico = prodCat === 'fisico' || prodCat === 'physical';
            const isAereas = prodCat === 'aereas';

            if (isAereas) {
                const selectedMaps = Array.from(
                    document.querySelectorAll('input[name="aereasMapOption"]:checked')
                ).map(i => i.value);
                if (selectedMaps.length === 0) {
                    alert('Por favor, selecione pelo menos um mapa.');
                    return;
                }
                productOptions.maps = selectedMaps;
                productOptions.quantity = selectedMaps.length;
                finalPrice = getAerialPrice(productId, selectedMaps.length, prodInfo);
            } else if (isPasse) {
                productOptions.gameNick = document.getElementById('gameNick')?.value?.trim() || '';
                productOptions.gameId = document.getElementById('gameId')?.value?.trim() || '';
                productOptions.gameContact = document.getElementById('gameContact')?.value?.trim() || '';
            } else if (isFisico) {
                productOptions.delivery = {
                    name: getProductField('addrNome')?.value?.trim() || '',
                    cpf: getProductField('customerCPF')?.value?.trim() || '',
                    cep: getProductField('addrCEP')?.value?.trim() || '',
                    address: getProductField('addrRua')?.value?.trim() || '',
                    number: getProductField('addrNumero')?.value?.trim() || '',
                    complement: getProductField('addrComplemento')?.value?.trim() || '',
                    district: getProductField('addrBairro')?.value?.trim() || '',
                    city: getProductField('addrCidade')?.value?.trim() || '',
                    state: getProductField('addrEstado')?.value?.trim() || '',
                    size: getProductField('prodTamanho')?.value || ''
                };
            } else {
                // Digital
                productOptions.nome = document.getElementById('digitalNome')?.value?.trim() || '';
                productOptions.email = document.getElementById('digitalEmail')?.value?.trim() || '';
                productOptions.telefone = document.getElementById('digitalTelefone')?.value?.trim() || '';
            }
            // Salva o link de download direto no pedido para liberação automática
            if (prodInfo.downloadLink) {
                productOptions.downloadLink = prodInfo.downloadLink;
            }
        }

        // Aplicar cupom do modal de agendamento se houver
        let _prodCouponDiscount = 0;
        let _prodOriginalPrice = finalPrice;
        const _prodCoupon = (typeof appliedScheduleCoupon !== 'undefined' && appliedScheduleCoupon) ? appliedScheduleCoupon : null;
        if (_prodCoupon) {
            if (_prodCoupon.discountType === 'percentage') {
                _prodCouponDiscount = finalPrice * (_prodCoupon.discountValue / 100);
            } else {
                _prodCouponDiscount = _prodCoupon.discountValue || 0;
            }
            _prodCouponDiscount = Math.min(_prodCouponDiscount, finalPrice);
            finalPrice = Math.max(0, finalPrice - _prodCouponDiscount);
        }

        // Validar preço final
        if (!finalPrice || finalPrice <= 0 || isNaN(finalPrice)) {
            alert('Preço inválido. Por favor, verifique os dados do produto.');
            
            return;
        }

        if (isProductPix) {
            const productInfo = window.scheduleConfig?.[productId] || cfg || {};
            const productCategory = String(productInfo.category || '').toLowerCase();
            const isPhysicalProduct = productId === 'camisa'
                || productCategory === 'fisico'
                || productCategory === 'physical';
            if (isPhysicalProduct) {
                const delivery = productOptions.delivery || {};
                const requiredDelivery = [
                    { label: 'Nome completo', value: delivery.name, fieldId: 'addrNome' },
                    { label: 'CPF', value: delivery.cpf, fieldId: 'customerCPF' },
                    { label: 'CEP', value: delivery.cep, fieldId: 'addrCEP' },
                    { label: 'Endereço', value: delivery.address, fieldId: 'addrRua' },
                    { label: 'Número', value: delivery.number, fieldId: 'addrNumero' },
                    { label: 'Bairro', value: delivery.district, fieldId: 'addrBairro' },
                    { label: 'Cidade', value: delivery.city, fieldId: 'addrCidade' },
                    { label: 'Estado', value: delivery.state, fieldId: 'addrEstado' },
                ];
                const missingDelivery = requiredDelivery.filter(field => !String(field.value || '').trim());
                if (missingDelivery.length) {
                    const firstMissing = getProductField(missingDelivery[0].fieldId);
                    firstMissing?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                    firstMissing?.focus?.({ preventScroll: true });
                    alert(`Confira os campos de entrega: ${missingDelivery.map(field => field.label).join(', ')}.`);
                    return;
                }
            }
        }

        if (isProductPix) {
            formSnapshot = getStorePixFormSnapshot(productId);
            selectionKey = await buildStorePixSelectionKey(
                productId,
                productOptions,
                finalPrice,
                _prodCoupon,
                { name: resolvedName, email: resolvedEmail, phone: resolvedPhone },
            );
            window._storePixFormSnapshot = formSnapshot;

            const existingPix = getStorePixPending(productId, selectionKey);
            if (existingPix) {
                showStorePixRecovery(existingPix, cfg);
                const existingStatus = await checkStorePixStatus(existingPix.externalReference);
                if (existingStatus === 'paid' || existingStatus === 'review') return;
                if (existingStatus === 'unknown') {
                    showStorePixRecovery(existingPix, cfg);
                    showStorePixNotice('Não foi possível confirmar o status deste Pix. Retome este mesmo pedido; não inicie outra cobrança.');
                    return;
                }

                const existingExpiry = Date.parse(existingPix.expiresAt || '');
                if (existingStatus === 'pending' && Number.isFinite(existingExpiry) && Date.now() >= existingExpiry) {
                    clearStorePixPending(existingPix.externalReference);
                    window._storePixPayment = null;
                    setStorePixPaymentUi('idle');
                    showStorePixNotice('O QR Code anterior expirou e não foi aprovado. Vou gerar um novo Pix para esta seleção.');
                } else if (existingStatus === 'pending') {
                    await createOrResumeStorePix(existingPix, cfg, formSnapshot);
                    return;
                }
            }
        }

        // Inicializar variáveis
        let docRef = null;
        let externalRef = `digital_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

        // Salvar order no Firestore ANTES de redirecionar
        if (window.firebaseDb) {
            try {
                const { addDoc, collection, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

                const orderData = {
                    title: cfg.label,
                    description: cfg.label,
                    item: cfg.label,
                    amount: finalPrice,
                    total: finalPrice,
                    originalPrice: _prodOriginalPrice,
                    quantity: 1,
                    currency: 'BRL',
                    status: 'pending',
                    customer: resolvedEmail,
                    customerName: resolvedName,
                    buyerEmail: resolvedEmail,
                    userId: window.firebaseAuth.currentUser?.uid,
                    uid: window.firebaseAuth.currentUser?.uid,
                    phone: resolvedPhone,
                    productId: productId,
                    productOptions: productOptions,
                    downloadLink: cfg.downloadLink || productOptions.downloadLink || '',
                    productCategory: cfg.category || '',
                    couponId: _prodCoupon?.id || null,
                    couponCode: _prodCoupon?.code || null,
                    couponDiscount: _prodCouponDiscount || 0,
                    affiliateCode: _prodCoupon?.affiliateId || (typeof activeAffiliateCode !== 'undefined' ? activeAffiliateCode : null) || null,
                    createdAt: new Date(),
                    timestamp: Date.now(),
                    type: 'digital_product'
                };

                
                docRef = await addDoc(collection(window.firebaseDb, 'orders'), orderData);
                

                // Salvar external_reference para o webhook
                externalRef = `digital_${docRef.id}`;
                await updateDoc(docRef, { external_reference: externalRef });
                try { sessionStorage.setItem('lastExternalRef', externalRef); } catch (_) { }

            } catch (firebaseError) {
                
                // Continua com externalRef gerado acima
            }
        }

        if (!docRef) throw new Error('Pedido não salvo. Nenhuma cobrança foi iniciada. Tente novamente.');
        if (isProductPix) {
            const pending = {
                productId,
                externalReference: externalRef,
                amount: Number(finalPrice.toFixed(2)),
                couponCode: _prodCoupon?.code || null,
                selectionKey,
                title: cfg.label || 'Produto',
                userId: window.firebaseAuth.currentUser?.uid || 'anonymous',
                createdAt: Date.now(),
                expiresAt: null,
            };
            saveStorePixPending(pending);
            const qrDisplayed = await createOrResumeStorePix(pending, cfg, formSnapshot);
            if (qrDisplayed) {
                showToast('info', 'Pague pelo QR Code ou copie e cole o código Pix. O pagamento será confirmado nesta tela.', 'Pix');
            }
            return;
        }
        if (paymentMethod === 'tokens') {
            await payOrderWithTokens(externalRef, _prodCoupon?.code || null, finalPrice);
            closeScheduleModal();
            showToast('success', 'Pagamento com tokens confirmado. Confira Meus Produtos.', 'Compra confirmada');
            return;
        }
        // Chamar function segura (Netlify) para criar Preference
        const preferencePayload = {
            title: cfg.label || 'Produto',
            unit_price: Number(finalPrice.toFixed(2)),
            currency_id: 'BRL',
            quantity: 1,
            back_url: window.location.origin,
            external_reference: externalRef,
            couponCode: _prodCoupon?.code || null
        };

        
        let response;
        try {
            response = await authenticatedPaymentFetch('/.netlify/functions/create-preference', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(preferencePayload)
            });
        } catch (fetchErr) {
            
            storeCheckoutFailure({ location: 'product', payload: preferencePayload, errorMessage: String(fetchErr) });
            throw fetchErr;
        }

        if (response.status === 404) {
            storeCheckoutFailure({ location: 'product', payload: preferencePayload, responseStatus: 404 });
            alert('⚠️ Pagamento via Mercado Pago não está disponível neste ambiente de desenvolvimento.\n\nO checkout funciona apenas na versão publicada do site (orgfreitas.com.br).');
            return;
        }

        if (!response.ok) {
            const errorText = await response.text().catch(() => null);
            
            storeCheckoutFailure({ location: 'product', payload: preferencePayload, responseStatus: response.status, responseText: errorText });
            // Detect common server-side misconfiguration and show actionable message
            if (String(errorText || '').includes('Missing MP_ACCESS_TOKEN') || String(errorText || '').toLowerCase().includes('mercado pago')) {
                alert('Pagamento temporariamente indisponível: problema com a integração do Mercado Pago. Por favor, contate o suporte ou tente pagar via WhatsApp.');
            }
            throw new Error(errorText || 'Erro ao criar preferência de pagamento');
        }

        const data = await response.json().catch((e) => { return null; });
        

        // Verificar se tem init_point ou sandbox_init_point
        const checkoutUrl = data.init_point || data.sandbox_init_point;
        if (!checkoutUrl) {
            
            storeCheckoutFailure({ location: 'product', payload: preferencePayload, responseStatus: response.status, responseJson: data, errorMessage: 'No checkout URL in response' });
            throw new Error('Não foi possível obter o link de pagamento. Verifique se o Mercado Pago está configurado corretamente.');
        }

        closeScheduleModal();

        // Redireciona para o checkout do Mercado Pago
        try {
            sessionStorage.setItem('lastCheckoutUrl', checkoutUrl);
        } catch (_) { }
        try {
            window.open(checkoutUrl, '_blank');
            showToast('success', 'Checkout aberto em nova aba. Finalize o pagamento no Mercado Pago.', 'Checkout');
        } catch (openErr) {
            
            window.location.href = checkoutUrl;
        }
    } catch (error) {
        
        const errorMessage = error.message || 'Falha ao processar compra.';
        if (isProductPix) {
            const pending = selectionKey ? getStorePixPending(productId, selectionKey) : null;
            const sameSelectionStillOpen = formSnapshot
                && window._activeStoreProduct?.productId === productId
                && window._storePixFormSnapshot === formSnapshot
                && getStorePixFormSnapshot(productId) === formSnapshot;
            document.getElementById('productPixLoading')?.classList.add('hidden');
            if (sameSelectionStillOpen && pending) {
                showStorePixRecovery(pending, cfg);
                showStorePixNotice(`${errorMessage} Se este pedido já iniciou a cobrança, retome o mesmo Pix; não gere outra cobrança.`);
            } else if (sameSelectionStillOpen) {
                setStorePixPaymentUi('idle');
                alert(`Não foi possível gerar o Pix.\n\n${errorMessage}`);
            }
        } else {
            alert(`Falha ao processar compra.\n\n${errorMessage}\n\nPor favor, tente novamente ou entre em contato com o suporte.`);
        }
    } finally {
        if (isProductPix) {
            window._storePixSubmitting = false;
            const state = window._storePixState;
            if (!(selectionKey && getStorePixPending(productId, selectionKey)) && !['paid', 'review'].includes(state)) {
                setStorePixPaymentUi('idle');
            }
        }
    }
}

// Compra de produtos da loja usando Tokens (no modal de agendamento)
async function handleProductPurchaseWithTokens(productId, cfg) {
    return handleProductPurchase(productId, cfg, 'tokens');
}

function buildSchedulePixSelectionKey(rawEventType, dates, times, teamsData, adminEventId = '') {
    const teamsKey = (teamsData || [])
        .map(team => [
            String(team?.name || '').trim().toLowerCase(),
            String(team?.email || '').trim().toLowerCase(),
            String(team?.modoLigaSpecLetter || '').trim().toUpperCase(),
            String(team?.modoLigaSpecAvatar || '').trim().toLowerCase()
        ])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const selectedTimesKey = (times || [])
        .map(item => [String(item?.date || ''), String(item?.schedule || '')])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return JSON.stringify({
        eventType: String(rawEventType || '').trim().toLowerCase(),
        adminEventId: String(adminEventId || ''),
        userId: String(window.firebaseAuth?.currentUser?.uid || ''),
        dates: [...(dates || [])].map(String).sort(),
        times: selectedTimesKey,
        teams: teamsKey
    });
}

function getCurrentSchedulePixSelectionKey() {
    const modal = document.getElementById('scheduleModal');
    const rawEventType = modal?.dataset?.eventType || '';
    const date = document.getElementById('schedDate')?.value || '';
    const dates = Array.isArray(selectedDates) && selectedDates.length > 0
        ? [...selectedDates]
        : (date ? [date] : []);
    const teamsData = Array.from(document.querySelectorAll('#teamsContainer > div')).map(teamDiv => ({
        name: teamDiv.querySelector('input[data-field="name"], input[placeholder="Nome do time"]')?.value?.trim() || '',
        email: teamDiv.querySelector('input[data-field="email"], input[placeholder="Email"]')?.value?.trim() || '',
        phone: teamDiv.querySelector('input[data-field="phone"], input[placeholder="WhatsApp (11) 99999-9999"]')?.value?.trim() || '',
        modoLigaSpecLetter: teams.find(team => team.id === teamDiv.id)?.modoLigaSpecLetter || '',
        modoLigaSpecAvatar: teams.find(team => team.id === teamDiv.id)?.modoLigaSpecAvatar || ''
    }));
    if (
        teamsData.length === 0
        && (rawEventType === 'xtreino-tokens' || scheduleConfig[rawEventType]?.eventType === 'xtreino-tokens')
    ) {
        teamsData.push({
            name: _equipeAtual?.nome || window.currentUserProfile?.teamName || window.currentUserProfile?.name || '',
            email: _equipeAtual?.email || window.currentUserProfile?.email || '',
            phone: _equipeAtual?.phone || window.currentUserProfile?.phone || ''
        });
    }
    return buildSchedulePixSelectionKey(
        rawEventType,
        dates,
        Array.isArray(selectedTimes) ? selectedTimes : [],
        teamsData,
        modal?.dataset?.adminEventId || ''
    );
}

function getSchedulePixCheckoutMap() {
    if (!(window._schedulePixCheckoutsBySelection instanceof Map)) {
        window._schedulePixCheckoutsBySelection = new Map();
    }
    return window._schedulePixCheckoutsBySelection;
}

function getActiveSchedulePixCheckout(selectionKey) {
    if (!selectionKey) return null;
    const checkouts = getSchedulePixCheckoutMap();
    const checkout = checkouts.get(selectionKey);
    if (!checkout) return null;
    if (!Number.isFinite(checkout.expiresAt) || checkout.expiresAt <= Date.now()) {
        checkouts.delete(selectionKey);
        return null;
    }
    return checkout;
}

function rememberSchedulePixCheckout(selectionKey, externalReference, pixData, modalArgs = null) {
    if (!selectionKey) return;
    const expiry = Date.parse(pixData?.expiration_date);
    getSchedulePixCheckoutMap().set(selectionKey, {
        externalReference,
        pixData,
        modalArgs,
        expiresAt: Number.isFinite(expiry) ? expiry : Date.now() + 30 * 60 * 1000
    });
}

function forgetSchedulePixCheckout(externalReference) {
    if (!externalReference) return;
    const checkouts = getSchedulePixCheckoutMap();
    for (const [selectionKey, checkout] of checkouts.entries()) {
        if (checkout.externalReference === externalReference) checkouts.delete(selectionKey);
    }
}

function renderAndTrackExistingSchedulePix(checkout) {
    const args = Array.isArray(checkout?.modalArgs) ? checkout.modalArgs : [];
    const pixData = checkout?.pixData || args[0];
    const externalReference = checkout?.externalReference || args[2];
    const assignedSlotsData = Array.isArray(args[3]) ? args[3] : [];
    const cfg = args[4] || {};
    const finalPrice = args[5];
    renderSchedulePixFallback(pixData, cfg, finalPrice);
    if (externalReference) {
        startSchedulePixFallbackStatusChecks(externalReference, assignedSlotsData, cfg);
    }
}

function handleSchedulePixSelectionChange() {
    if (!window._schedulePixPending && !window._schedulePixPaid) return false;
    const previousKey = window._schedulePixSelectionKey;
    const selectionKey = getCurrentSchedulePixSelectionKey();
    if (!selectionKey || selectionKey === previousKey) return false;

    const existingCheckout = getActiveSchedulePixCheckout(selectionKey);
    const hadPendingPix = prepareSchedulePixForNewCheckout();
    if (existingCheckout) {
        window._schedulePixSelectionKey = selectionKey;
        window._schedulePixPending = true;
        window._schedulePixPaid = false;
        setSchedulePixCheckoutState('pending');
        if (Array.isArray(existingCheckout.modalArgs) && typeof window.openPixModal === 'function') {
            try {
                window.openPixModal(...existingCheckout.modalArgs);
            } catch (_) {
                renderAndTrackExistingSchedulePix(existingCheckout);
            }
        }
        showToast(
            'info',
            'Já existe um Pix ativo para esta seleção. Reabri o QR anterior para evitar uma cobrança duplicada.',
            'Pagamento pendente',
            9000
        );
        return true;
    }
    if (hadPendingPix) {
        showToast(
            'info',
            'A seleção foi alterada. O Pix anterior continua ativo por até 30 minutos e pode ser retomado em Minha Conta.',
            'Pagamento anterior pendente',
            9000
        );
    }
    return true;
}

async function submitSchedule(e, useTokens = false, useAssociationCredits = false) {
    e.preventDefault();
    if (window._scheduleSubmitting) return;
    if (window._schedulePixPending || window._schedulePixPaid) {
        const currentSelectionKey = getCurrentSchedulePixSelectionKey();
        if (currentSelectionKey && currentSelectionKey === window._schedulePixSelectionKey) {
            if (window._schedulePixPending) {
                document.getElementById('pixPaymentModal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                showToast('info', 'Este Pix já foi criado. Pague o QR exibido abaixo; não faça outra tentativa.', 'Pagamento', 9000);
            } else {
                showToast('info', 'Esta seleção já foi confirmada. Escolha outro horário para fazer uma nova inscrição.', 'Pagamento', 9000);
            }
            return;
        }
        handleSchedulePixSelectionChange();
        if (window._schedulePixPending || window._schedulePixPaid) return;
    }
    window._scheduleSubmitting = true;
    const submitBtn = document.getElementById('schedSubmit');
    const tokenBtn = document.getElementById('schedPayTokens');
    const associationCreditsBtn = document.getElementById('schedPayAssociationCredits');
    const oldText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Processando...'; }
    if (tokenBtn) tokenBtn.disabled = true;
    if (associationCreditsBtn) associationCreditsBtn.disabled = true;

    try {
        const modal = document.getElementById('scheduleModal');
        const rawEventType = modal?.dataset?.eventType || 'modo-liga';
        const normalizeType = (t) => {
            const normalized = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .toLowerCase().trim().replace(/[\s_]+/g, '-');
            return normalized === 'camp' ? 'camp-freitas' : normalized;
        };
        const normalizeHour = (h) => { if (!h) return null; const s = String(h).toLowerCase().trim(); const m = s.match(/(\d{1,2})/); return m ? `${parseInt(m[1], 10)}h` : s; };
        const eventType = normalizeType(rawEventType);
        const cfg = getActiveScheduleConfig(rawEventType);
        const isSoloPlayerEvent = isSoloScheduleConfig(cfg);
        const isFreeEvent = (cfg.price === 0 || cfg.isFree === true) && !cfg.isProduct;

        // Se for produto da loja, usar lógica de compra
        // Fallback: verificar também no objeto products para cobrir casos de race condition no carregamento do Firestore
        const isProductFlow = cfg.isProduct === true ||
            window.products?.[rawEventType]?.isProduct === true ||
            window.products?.[eventType]?.isProduct === true;
        if (isProductFlow) {
            const productCfg = cfg.isProduct ? cfg : (window.scheduleConfig?.[rawEventType] || window.scheduleConfig?.[eventType] || window.products?.[rawEventType] || window.products?.[eventType] || {});
            if (useTokens) {
                await handleProductPurchaseWithTokens(eventType, productCfg);
            } else {
                await handleProductPurchase(eventType, productCfg);
            }
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // --- FLUXO DE EVENTOS ---
        if (!window.isLoggedIn) {
            closeScheduleModal();
            if (typeof openLoginModal === 'function') openLoginModal();
            alert('Faça login para continuar a compra.');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // Validações básicas
        const date = document.getElementById('schedDate').value;
        const datesToUse = (selectedDates && selectedDates.length > 0) ? [...selectedDates] : [date];
        const isFreeTeamBooking = isFreeTrainingTeamEvent(modal?.dataset?.adminEventId, cfg);
        if (datesToUse.some(bookingDate => !isValidScheduleDate(bookingDate, rawEventType))) {
            const activeDateConfig = getActiveScheduleConfig(rawEventType);
            const isSeason7Date = isCampSeason7ScheduleConfig(activeDateConfig);
            alert(isSeason7Date
                ? 'A data selecionada não está disponível para este evento. As reservas do Camp Season 7 começam em 04/01/2027.'
                : 'A data selecionada não está disponível para este evento.');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // Horário obrigatório para TODOS os tipos de evento (incluindo gratuitos)
        if (selectedTimes.length === 0) {
            alert('Selecione pelo menos um horário.');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }
        if (isFreeTeamBooking && (
            datesToUse.length !== 1
            || selectedTimes.length !== 1
            || selectedTimes[0]?.date !== datesToUse[0]
        )) {
            alert('Escolha somente uma data e um horário para inscrever o time.');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // --- CAPTURAR DADOS DOS TIMES DIRETAMENTE DO DOM ---
        const teamElements = document.querySelectorAll('#teamsContainer > div');
        const teamsData = [];
        teamElements.forEach((teamDiv) => {
            const nameInput = teamDiv.querySelector('input[data-field="name"], input[placeholder="Nome do time"]');
            const emailInput = teamDiv.querySelector('input[data-field="email"], input[placeholder="Email"]');
            const phoneInput = teamDiv.querySelector('input[data-field="phone"], input[placeholder="WhatsApp (11) 99999-9999"]');
            const teamRecord = teams.find(t => t.id === teamDiv.id);

            if (nameInput && emailInput && phoneInput) {
                teamsData.push({
                    id: teamDiv.id,
                    name: nameInput.value.trim(),
                    email: emailInput.value.trim(),
                    phone: phoneInput.value.trim(),
                    logoBase64: teamRecord?.logoBase64 || null,
                    modoLigaSpecLetter: teamRecord?.modoLigaSpecLetter || '',
                    modoLigaSpecAvatar: teamRecord?.modoLigaSpecAvatar || ''
                });
            }
        });

        // Eventos de time (xtreino-tokens) vêm sem formulário DOM — usar dados do time confirmado
        const _isTeamEvt = rawEventType === 'xtreino-tokens'
            || scheduleConfig[rawEventType]?.eventType === 'xtreino-tokens'
            || isFreeTeamBooking;
        if (_isTeamEvt && teamsData.length === 0) {
            // Fallback em cascata: _equipeAtual → perfil do usuário → string vazia
            teamsData.push({
                name: _equipeAtual?.nome || window.currentUserProfile?.teamName || window.currentUserProfile?.name || '',
                email: _equipeAtual?.email || window.currentUserProfile?.email || '',
                phone: _equipeAtual?.phone || window.currentUserProfile?.phone || '',
                ...(isFreeTeamBooking ? {
                    id: _equipeAtual?.id || '',
                    memberUids: Array.isArray(_equipeAtual?.membrosUids) ? [..._equipeAtual.membrosUids] : [],
                    memberCount: getEquipeMemberCount(_equipeAtual),
                } : {}),
            });
        }

        if (isFreeTeamBooking) {
            const teamMemberCount = getEquipeMemberCount(_equipeAtual);
            if (
                !_equipeAtual
                || _equipeAtual.adminEventId !== modal.dataset.adminEventId
                || _equipeAtual.capitaoId !== window.firebaseAuth?.currentUser?.uid
                || teamMemberCount < FREE_TRAINING_TEAM_MIN_MEMBERS
                || teamMemberCount > FREE_TRAINING_TEAM_MAX_MEMBERS
                || teamsData.length !== 1
            ) {
                alert('Somente o capitão pode inscrever um time deste evento com 4 a 8 jogadores.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }
        }

        if (teamsData.length === 0) {
            alert(isSoloPlayerEvent ? 'Adicione pelo menos um jogador.' : 'Adicione pelo menos um time.');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        for (let team of teamsData) {
            if (!team.name || !team.email || !team.phone) {
                alert(isSoloPlayerEvent
                    ? 'Preencha o nick, e-mail e WhatsApp do jogador.'
                    : 'Preencha todos os dados dos times.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }
        }

        if (isModoLigaBooking() && !validateModoLigaSpecLogoSelections(teamsData)) {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            if (tokenBtn) tokenBtn.disabled = false;
            return;
        }

        // Fluxo de evento grátis: confirmar diretamente sem pagamento
        if (isFreeEvent) {
            await handleFreeEventRegistration(rawEventType, cfg, teamsData, datesToUse, selectedTimes);
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        const scheduleSelectionKey = buildSchedulePixSelectionKey(
            rawEventType,
            datesToUse,
            selectedTimes,
            teamsData,
            modal?.dataset?.adminEventId || ''
        );
        const existingSchedulePix = getActiveSchedulePixCheckout(scheduleSelectionKey);
        if (existingSchedulePix) {
            window._schedulePixSelectionKey = scheduleSelectionKey;
            window._schedulePixPending = true;
            window._schedulePixPaid = false;
            setSchedulePixCheckoutState('pending');
            if (Array.isArray(existingSchedulePix.modalArgs) && typeof window.openPixModal === 'function') {
                try {
                    window.openPixModal(...existingSchedulePix.modalArgs);
                } catch (_) {
                    renderAndTrackExistingSchedulePix(existingSchedulePix);
                }
            }
            document.getElementById('pixPaymentModal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast(
                'info',
                'Já existe um Pix ativo para esta seleção. Reabri o QR anterior para evitar uma cobrança duplicada.',
                'Pagamento pendente',
                9000
            );
            return;
        }

        // Agrupar horários por data
        const timesByDate = {};
        selectedTimes.forEach(item => {
            if (!timesByDate[item.date]) timesByDate[item.date] = [];
            timesByDate[item.date].push(item.schedule);
        });
        const availabilitySelection = {
            eventType: rawEventType, numberOfTeams: teamsData.length,
            timesByDate: Object.fromEntries(Object.entries(timesByDate).map(([d, times]) => [d, [...times]])),
            allocationByDate: {}
        };

        // ── DISPARAR TUDO EM PARALELO ─────────────────────────────────────────
        // 1) waitForFirebase começa AGORA (não espera os checks terminarem)
        const _fbReadyPromise = waitForFirebase(5000);

        // 2) Checks de disponibilidade para TODAS as datas em paralelo
        const _availPromises = datesToUse
            .filter(d => (timesByDate[d] || []).length > 0)
            .map(d => checkMultipleSlotAvailability(d, timesByDate[d], rawEventType, teamsData.length, teamsData)
                .then(result => ({ ...result, date: d }))
                .catch(() => ({
                    date: d,
                    available: false,
                    message: 'Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.'
                })));

        // O servidor acima já verifica travas globais, por horário e por data.
        // Não repetir essas leituras no navegador antes de cada pagamento.

        // 3) Anti-duplicação para campeonatos (em paralelo com o resto)
        const _isCampEvent = (cfg?.category === 'camp') ||
            rawEventType === 'camp-freitas' || rawEventType === 'camp-final' ||
            rawEventType.toLowerCase().startsWith('camp');
        const _campDupPromise = (_isCampEvent && teamsData.length > 0) ? (async () => {
            try {
                const { collection: _dc, query: _dq, where: _dw, getDocs: _ddg } =
                    await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
                const _existSnap = await _ddg(_dq(_dc(window.firebaseDb, 'registrations'), _dw('eventType', '==', rawEventType)));
                const _existNames = new Set();
                _existSnap.docs.forEach(_d => { const _tn = _d.data().teamName; if (_tn) _existNames.add(_tn.trim().toLowerCase().replace(/\s+/g, ' ')); });
                return _existNames;
            } catch (_) { return null; }
        })() : Promise.resolve(null);

        // ── AGUARDAR TUDO DE UMA VEZ ──────────────────────────────────────────
        const [availResults, campExistNames] = await Promise.all([
            Promise.all(_availPromises),
            _campDupPromise,
            _fbReadyPromise
        ]);

        // Processar disponibilidade
        for (const check of availResults) {
            if (!check.available) {
                alert(check.message || 'Não há vagas suficientes.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }
        }
        availabilitySelection.allocationByDate = Object.fromEntries(
            availResults.map(check => [check.date, check.allocation])
        );

        // Processar anti-duplicação camp
        if (campExistNames) {
            for (const _team of teamsData) {
                const _norm = (_team.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
                if (_norm && campExistNames.has(_norm)) {
                    alert(`Já existe uma equipe inscrita com esse nome nas fases iniciais: "${_team.name}"\n\nVerifique se sua equipe já está inscrita neste campeonato.`);
                    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                    return;
                }
            }
        }

        // Calcular total original
        // Usa rawEventType (ID original do Firestore, case-sensitive) para lookup correto no scheduleConfig
        let originalTotal = 0;
        for (const d of datesToUse) {
            const times = timesByDate[d] || [];
            for (const schedule of times) {
                const hour = (schedule.split(' - ')[1] || '').trim();
                const price = getEventPrice(rawEventType, hour, d);
                originalTotal += price * teamsData.length;
            }
        }

        // Aplicar cupom
        let finalPrice = originalTotal;
        let couponInfo = null;
        if (appliedScheduleCoupon) {
            let discount = 0;
            if (appliedScheduleCoupon.discountType === 'percentage') {
                discount = originalTotal * (appliedScheduleCoupon.discountValue / 100);
            } else {
                discount = appliedScheduleCoupon.discountValue;
            }
            finalPrice = Math.max(0, originalTotal - discount);
            couponInfo = {
                code: appliedScheduleCoupon.code,
                discountType: appliedScheduleCoupon.discountType,
                discountValue: appliedScheduleCoupon.discountValue,
                context: 'events'
            };
        }

        // Horário liberado pelo admin → verificar escolha feita nos botões do passo 4
        // Detectar se QUALQUER horário selecionado foi liberado gratuitamente (funciona com slots mistos também)
        const _anyFreeSlot = selectedTimes.some(item => {
            const freeMap = (window._freeHoursMap || {})[item.date] || {};
            const _m = (item.schedule || '').match(/(\d{1,2})h/);
            const _hh = _m ? parseInt(_m[1], 10) : null;
            return _hh !== null && freeMap[_hh] != null;
        });
        if (_anyFreeSlot && !isFreeEvent) {
            if (useAssociationCredits) {
                showToast('warning', 'As vagas de associado não podem ser combinadas com horários liberados gratuitamente.', 'Escolha outro pagamento');
                return;
            }
            const choice = window._freeSlotChoice;
            window._freeSlotChoice = null;
            if (choice === 'gratis') {
                // Jogar Grátis: separar slots gratuitos dos pagos
                const _isSlotFree = (item) => {
                    const _fm = (window._freeHoursMap || {})[item.date] || {};
                    const _mm = (item.schedule || '').match(/(\d{1,2})h/);
                    const _hnum = _mm ? parseInt(_mm[1], 10) : null;
                    return _hnum !== null && _fm[_hnum] != null;
                };
                const _freeTimes = selectedTimes.filter(_isSlotFree);
                const _paidTimes = selectedTimes.filter(t => !_isSlotFree(t));

                // Registrar apenas os slots gratuitos como lisagem_gratis
                if (_freeTimes.length > 0) {
                    await handleFreeEventRegistration(rawEventType, cfg, teamsData, datesToUse, _freeTimes, 'lisagem_gratis');
                }

                if (_paidTimes.length === 0) {
                    // Todos os slots eram gratuitos → concluído sem pagamento
                    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                    return;
                }

                // Ainda há slots pagos → continuar para MP apenas com eles
                selectedTimes.length = 0;
                _paidTimes.forEach(t => selectedTimes.push(t));
                finalPrice = 0;
                for (const _pt of _paidTimes) {
                    const _ph = (_pt.schedule.split(' - ')[1] || '').trim();
                    finalPrice += getEventPrice(rawEventType, _ph, _pt.date) * teamsData.length;
                }
                // continua fluxo de pagamento abaixo apenas para os slots pagos
            }
            if (choice === 'pagar') {
                // Pagar e Concorrer: adiciona ao finalPrice o valor dos slots liberados grátis
                for (const _item of selectedTimes) {
                    const _freeMap = (window._freeHoursMap || {})[_item.date] || {};
                    const _m2 = (_item.schedule || '').match(/(\d{1,2})h/);
                    const _hh2 = _m2 ? parseInt(_m2[1], 10) : null;
                    if (_hh2 !== null && _freeMap[_hh2] != null) {
                        finalPrice += (cfg.price || 0) * teamsData.length;
                    }
                }
                // continua o fluxo normal de pagamento abaixo com finalPrice corrigido
            } else if (finalPrice === 0) {
                // Nenhuma escolha capturada e sem pagamento pendente → overlay de segurança
                _showFreeSlotChoiceModal(rawEventType, cfg, teamsData, datesToUse, selectedTimes, submitBtn, oldText);
                return;
            }
            // Se choice === null mas finalPrice > 0 (slots mistos sem escolha), prossegue normalmente
        }

        const totalReservations = teamsData.length * selectedTimes.length; // selectedTimes já inclui a multiplicação por datas

        if (useAssociationCredits) {
            await useAssociationCreditsForEvent(
                rawEventType,
                totalReservations,
                teamsData,
                selectedTimes,
                datesToUse,
                availabilitySelection,
            );
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // Se for pagamento com tokens
        // if (useTokens || (cfg && cfg.payWithToken)) {
        //     // Passa os dados dos times para a função de tokens
        //     await useTokensForEvent(eventType, totalReservations, finalPrice, teamsData);
        //     if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
        //     return;
        // }


        // Se for pagamento com tokens
        if (useTokens || (cfg && cfg.payWithToken)) {
            // Reuse the successful checks from this submission, not a previous modal/cache.
            await useTokensForEvent(rawEventType, totalReservations, finalPrice, teamsData, selectedTimes, datesToUse, availabilitySelection);
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // --- SALVAR NO FIRESTORE ---
        let externalRef = `schedule_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        let regIds = [];
        let assignedSlotsData = [];
        let _prefFetchPromise = null; // requisição preparada; enviada após persistir as reservas

        try {
            // Firebase já foi aguardado em paralelo acima — verificação rápida
            if (!window.firebaseReady || !window.firebaseDb) throw new Error('Não foi possível conectar ao banco de dados. Verifique sua internet e tente novamente.');
            if (!window.firebaseAuth?.currentUser) {
                alert('Faça login para se inscrever no evento.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                if (typeof openLoginModal === 'function') openLoginModal();
                return;
            }

            const { collection, query, where, getDocs, addDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

            // ── Preparar _schedPairs e _sc (sem await, só leitura de memória) ──
            const mpIsLiga = (cfg.modo || '').toUpperCase().includes('LIGA');
            const mpVagas = cfg.vagas || 0;
            const mpGrupos = Math.max(1, cfg.grupos || 1);

            const _schedPairs = [];
            for (const d of datesToUse) {
                for (const schedule of (timesByDate[d] || [])) {
                    const hour = (schedule.split(' - ')[1] || '').trim();
                    _schedPairs.push({ d, schedule, hour, normalizedHour: normalizeHour(hour), price: getEventPrice(rawEventType, hour, d) });
                }
            }
            const _sc = {};
            for (const _d of datesToUse) {
                for (const _t of (timesByDate[_d] || [])) {
                    _sc[_t] = (_sc[_t] || 0) + teamsData.length;
                }
            }

            // Salvar os originais antes de alterar contadores de vagas. Um erro
            // no Storage não pode deixar a inscrição sem a logo enviada.
            const _teamLogoDataMap = await (async () => {
                const _map = {};
                await Promise.all(teamsData.map(async team => {
                    if (!isSoloPlayerEvent && team.logoBase64) {
                        const url = await uploadTeamLogo(team.logoBase64, team.name, rawEventType);
                        if (!url) throw new Error('Não foi possível salvar a logo original. Tente reenviar a imagem.');
                        const thumb = await _resizeLogoBase64(team.logoBase64);
                        _map[team.name] = { url, thumb };
                    }
                }));
                return _map;
            })();
            const [_slotAlloc, _wlArr] = await Promise.all([
                Object.keys(_sc).length > 0
                    ? allocateSlotsFromDB(rawEventType, _sc, datesToUse, availabilitySelection.allocationByDate)
                    : Promise.resolve({}),
                Promise.all(_schedPairs.map(p => getWhatsAppLink(rawEventType, p.normalizedHour, p.d).catch(() => null))),
            ]);
            const mpSlotCount = {};
            for (const [_k, _v] of Object.entries(_slotAlloc)) mpSlotCount[_k] = _v - 1;
            _schedPairs.forEach((p, i) => { p.whatsappLink = _wlArr[i]; });

            // ── Calcular slots (síncrono — preserva ordem) e montar payloads ──
            const _regPayloads = [];
            for (const p of _schedPairs) {
                for (const team of teamsData) {
                    mpSlotCount[p.schedule] = (mpSlotCount[p.schedule] || 0) + 1;
                    const slotNum = mpSlotCount[p.schedule];
                    const slotDisplay = computeSlotDisplay(slotNum, mpVagas, mpGrupos, mpIsLiga, rawEventType);
                    _regPayloads.push({
                        _meta: {
                            team: team.name,
                            teamLogoUrl: _teamLogoDataMap[team.name]?.url || null,
                            teamLogoUploadedAtPurchase: Boolean(_teamLogoDataMap[team.name]?.url),
                            slotNum,
                            slotDisplay,
                            schedule: p.schedule,
                            date: p.d,
                            whatsappLink: p.whatsappLink,
                            modoLigaSpecLetter: team.modoLigaSpecLetter || '',
                            modoLigaSpecAvatar: team.modoLigaSpecAvatar || '',
                        },
                        userId: window.firebaseAuth.currentUser.uid,
                        teamName: team.name,
                        teamLogoUrl: isSoloPlayerEvent ? null : (_teamLogoDataMap[team.name]?.url || _equipeAtual?.logoOriginalUrl || null),
                        teamLogoThumb: isSoloPlayerEvent ? null : (_teamLogoDataMap[team.name]?.thumb || _equipeAtual?.logoUrl || null),
                        teamLogoUploadedAtPurchase: Boolean(_teamLogoDataMap[team.name]?.url),
                        ...(isModoLigaBooking() && team.logoBase64
                            ? { modoLigaSpecLogoUploaded: true }
                            : {}),
                        ...(isModoLigaBooking() && team.logoBase64 && team.modoLigaSpecLetter
                            ? { modoLigaSpecLetter: team.modoLigaSpecLetter }
                            : {}),
                        ...(isModoLigaBooking() && team.modoLigaSpecAvatar
                            ? { modoLigaSpecAvatar: team.modoLigaSpecAvatar }
                            : {}),
                        teamId: _equipeAtual?.id || null,
                        membrosUids: _equipeAtual?.membrosUids || null,
                        email: team.email,
                        phone: team.phone,
                        schedule: p.schedule,
                        date: p.d,
                        eventType: rawEventType,
                        ...getActiveEventRegistrationMetadata(),
                        title: mpIsLiga ? `${cfg.label} - ${p.schedule}` : `${cfg.label} - ${slotDisplay || p.schedule}`,
                        price: p.price,
                        slot: mpIsLiga ? null : slotNum,
                        slotDisplay: slotDisplay,
                        status: 'pending',
                        createdAt: serverTimestamp(),
                        external_reference: externalRef,
                        groupLink: p.whatsappLink || null,
                        whatsappLink: p.whatsappLink || null,
                        hour: p.normalizedHour || null,
                        affiliateCode: getActiveAffiliateCode(appliedScheduleCoupon?.affiliateId || null)
                    });
                }
            }

            // Preparar create-preference; o servidor precisa das reservas já gravadas.
            {
                const _earlyAff = getActiveAffiliateCode(appliedScheduleCoupon?.affiliateId || null);
                if (_earlyAff) { try { sessionStorage.setItem('xf_pending_aff', _earlyAff); } catch (_) {} }
                const _earlyAffParam = _earlyAff ? `?ref=${encodeURIComponent(_earlyAff)}` : '';
                const _earlyHost = ['orgfreitas.com.br', 'www.orgfreitas.com.br'].includes(window.location.hostname)
                    ? window.location.origin : 'https://orgfreitas.com.br';
                const _earlyPrefPayload = {
                    title: `${cfg.label} - ${totalReservations} reserva(s)`,
                    unit_price: Number(finalPrice.toFixed(2)),
                    currency_id: 'BRL',
                    quantity: 1,
                    back_url: `${_earlyHost}/${_earlyAffParam}`,
                    coupon_info: couponInfo,
                    external_reference: externalRef,
                    forcePay: window._freeSlotForcePay === true,
                    multiple_reservations: {
                        teams: teamsData.map(t => t.name),
                        schedules: selectedTimes.map(item => item.schedule),
                        dates: datesToUse,
                        eventType: rawEventType
                    }
                };
                // Só enviar após as reservas serem persistidas; o servidor valida
                // o valor e gera o Pix a partir do checkout confiável.
                _prefFetchPromise = () => authenticatedPaymentFetch('/.netlify/functions/create-pix-payment', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(_earlyPrefPayload)
                });
            }

            // ── Gravar todas as registrations em paralelo (era sequencial) ──
            const _docRefs = await Promise.all(
                _regPayloads.map(payload => {
                    const { _meta, ...docData } = payload;
                    return addDoc(collection(window.firebaseDb, 'registrations'), docData);
                })
            );
            _docRefs.forEach((docRef, i) => {
                const m = _regPayloads[i]._meta;
                regIds.push(docRef.id);
                assignedSlotsData.push({
                    regId: docRef.id,
                    team: m.team,
                    teamLogoUrl: m.teamLogoUrl,
                    teamLogoUploadedAtPurchase: m.teamLogoUploadedAtPurchase,
                    slotNum: m.slotNum,
                    slotDisplay: m.slotDisplay,
                    schedule: m.schedule,
                    date: m.date,
                    whatsappLink: m.whatsappLink,
                    modoLigaSpecLetter: m.modoLigaSpecLetter,
                    modoLigaSpecAvatar: m.modoLigaSpecAvatar,
                });
            });

            if (regIds.length > 0) {
                try { sessionStorage.setItem('lastRegIds', JSON.stringify(regIds)); } catch (_) { }
                try { sessionStorage.setItem('lastRegId', regIds[0]); } catch (_) { }
                try { sessionStorage.setItem('lastExternalRef', externalRef); } catch (_) { }
                // localStorage como backup persistente (expira em 2h) para caso sessionStorage seja perdido
                try { localStorage.setItem('_pendingPagamento', JSON.stringify({ ref: externalRef, ts: Date.now() })); } catch (_) { }
            }

        } catch (dbError) {
            console.error('[submitSchedule] Erro ao salvar no Firestore:', dbError);
            const dbMsg = dbError?.message || String(dbError);
            if (dbMsg.includes('permission-denied') || dbMsg.includes('Missing or insufficient permissions')) {
                alert('Erro de permissão: faça login novamente e tente de novo.');
            } else if (dbMsg.includes('Faça login')) {
                alert(dbMsg);
            } else {
                alert(`Erro ao salvar reserva: ${dbMsg}\n\nTente recarregar a página e fazer login novamente.`);
            }
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
            return;
        }

        // --- CHAMAR MERCADO PAGO ---
        let _createdPixData = null;
        let _createdPixModalArgs = null;
        try {
            if (submitBtn) { submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin" style="margin-right:6px"></i>Aguarde...'; }
            if (typeof showToast === 'function') showToast('info', 'Gerando seu QR Code Pix...', 'Pagamento', 20000);

            // As reservas já foram gravadas; agora solicitar o checkout seguro.
            let resp;
            try {
                resp = await _prefFetchPromise();
            } catch (fetchErr) {
                alert('A resposta do pagamento não chegou. A cobrança pode ter sido criada. Não tente novamente agora; aguarde a confirmação ou fale com o suporte.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }

            if (resp.status === 404) {
                alert('⚠️ Pagamento via Mercado Pago não está disponível neste ambiente de desenvolvimento.\n\nO checkout funciona apenas na versão publicada do site.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }

            if (!resp.ok) {
                const errText = await resp.text().catch(() => '');
                if (errText.includes('Missing MP_ACCESS_TOKEN')) {
                    alert('Integração com Mercado Pago não configurada. Entre em contato com o suporte.');
                } else if (errText.includes('unit_price')) {
                    alert('Erro no valor do pagamento. Por favor, recarregue a página e tente novamente.');
                } else {
                    alert(`Não foi possível gerar o QR Code Pix (${resp.status}). ${errText ? errText.slice(0, 120) : 'Não tente pagar novamente até confirmar se houve cobrança.'}`);
                }
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }

            const data = await resp.json().catch(() => null);
            if (!data) {
                alert('Não foi possível ler a resposta do pagamento. Não tente novamente antes de confirmar se houve cobrança.');
                if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
                return;
            }

            if ((!data.qr_code || !data.qr_code_base64) && data.payment_status !== 'approved') {
                _createdPixData = data;
                window._schedulePixSelectionKey = scheduleSelectionKey;
                rememberSchedulePixCheckout(scheduleSelectionKey, externalRef, data);
                try { localStorage.setItem('pendingPaymentRefs', JSON.stringify([externalRef])); } catch (_) {}
                try { sessionStorage.setItem('lastExternalRef', externalRef); } catch (_) {}
                setSchedulePixCheckoutState('pending');
                renderSchedulePixFallback(data, cfg, finalPrice);
                startSchedulePixFallbackStatusChecks(externalRef, assignedSlotsData, cfg);
                document.getElementById('pixPaymentModal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                showToast('warning', 'A cobrança foi criada sem retornar o QR. Não gere outra; fale com o suporte para conferirem o pagamento.', 'Pagamento', 12000);
                return;
            }
            _createdPixData = data;

            // Salvar a referência e bloquear uma segunda tentativa antes de
            // atualizar qualquer interface: este pagamento já existe.
            try { localStorage.setItem('pendingPaymentRefs', JSON.stringify([externalRef])); } catch (_) {}
            try { sessionStorage.setItem('lastExternalRef', externalRef); } catch (_) {}
            window._schedulePixPending = data.payment_status !== 'approved';
            window._schedulePixPaid = data.payment_status === 'approved';
            window._schedulePixSelectionKey = scheduleSelectionKey;
            setSchedulePixCheckoutState(window._schedulePixPaid ? 'paid' : 'pending');

            const pixModalArgs = [
                data,
                Array.isArray(regIds) ? regIds : [],
                externalRef,
                (Array.isArray(assignedSlotsData) ? assignedSlotsData : []).map(slot => ({
                    ...slot,
                    schedule: slot.schedule,
                })),
                { ...(cfg && typeof cfg === 'object' ? cfg : {}), eventType: rawEventType },
                finalPrice,
            ];
            _createdPixModalArgs = pixModalArgs;
            if (window._schedulePixPending) {
                rememberSchedulePixCheckout(scheduleSelectionKey, externalRef, data, pixModalArgs);
            }
            // Renderizar o QR primeiro e no próprio formulário. A rotina de
            // polling não pode impedir o cliente de ver/copiar o Pix.
            renderSchedulePixFallback(data, cfg, finalPrice);
            try {
                window.openPixModal(...pixModalArgs);
            } catch (pixUiError) {
                console.error('Pix criado; falha ao iniciar o acompanhamento automático:', pixUiError);
                renderSchedulePixFallback(data, cfg, finalPrice);
                startSchedulePixFallbackStatusChecks(externalRef, assignedSlotsData, cfg);
            }

            const _evtCouponMP = appliedScheduleCoupon ? { ...appliedScheduleCoupon } : null;
            if (_evtCouponMP) {
                const discountAmtEvt = Math.max(0, originalTotal - finalPrice);
                void recordCouponUsage(
                    _evtCouponMP.id,
                    _evtCouponMP.code,
                    originalTotal,
                    discountAmtEvt,
                    'events',
                    externalRef,
                    { productId: rawEventType, name: cfg.label || rawEventType }
                ).catch(() => {});
            }
            document.getElementById('pixPaymentModal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = window._schedulePixPaid ? 'Pagamento confirmado' : 'Pix aguardando pagamento';
            }
            if (tokenBtn) tokenBtn.disabled = true;

        } catch (paymentError) {
            console.error('Erro pagamento evento:', paymentError);
            if (_createdPixData) {
                window._schedulePixPending = _createdPixData.payment_status !== 'approved';
                window._schedulePixPaid = _createdPixData.payment_status === 'approved';
                setSchedulePixCheckoutState(window._schedulePixPaid ? 'paid' : 'pending');
                renderSchedulePixFallback(_createdPixData, cfg, finalPrice);
                if (_createdPixModalArgs) {
                    try { window.openPixModal(..._createdPixModalArgs); } catch (pixUiError) {
                        console.error('Pix exibido; polling automático indisponível:', pixUiError);
                        startSchedulePixFallbackStatusChecks(externalRef, assignedSlotsData, cfg);
                    }
                }
                document.getElementById('pixPaymentModal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                showToast('success', 'O QR Code Pix está nesta tela. Não gere outra cobrança.', 'Pagamento', 9000);
            } else {
                alert('Não foi possível concluir a solicitação. Confirme se não existe uma cobrança pendente antes de tentar novamente.');
            }
            if (submitBtn && !_createdPixData) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
        }

    } catch (error) {
        
        alert('Ocorreu um erro inesperado. Atualize a página e tente novamente.');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
    } finally {
        window._scheduleSubmitting = false;
        const _tb = document.getElementById('schedPayTokens');
        if (_tb) _tb.disabled = Boolean(window._schedulePixPending || window._schedulePixPaid);
        const associationButton = document.getElementById('schedPayAssociationCredits');
        if (associationButton) {
            associationButton.disabled = Boolean(window._schedulePixPending || window._schedulePixPaid);
        }
    }
}

// ===== Helper: busca registrações por eventType (raw + normalizado) — uso admin only =====
// Regras do Firestore bloqueiam leitura de registrations de outros usuários para usuários normais
async function fetchRegsForSlotCount(rawEventType) {
    try {
        const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const regsRef = collection(window.firebaseDb, 'registrations');
        const normalizedType = String(rawEventType || '').toLowerCase().trim().replace(/\s+/g, '-');
        const promises = [getDocs(query(regsRef, where('eventType', '==', rawEventType)))];
        if (normalizedType !== rawEventType) {
            promises.push(getDocs(query(regsRef, where('eventType', '==', normalizedType))));
        }
        const snaps = await Promise.all(promises);
        const seen = new Set();
        const docs = [];
        snaps.forEach(snap => {
            snap.docs.forEach(d => {
                if (!seen.has(d.id)) { seen.add(d.id); docs.push(d); }
            });
        });
        return docs;
    } catch(_) { return []; }
}

// ===== Helper: aloca slots a partir do maior slot já no banco =====
// scheduleCounts: { "schedule_key": numSlotsNeeded }
// Retorna: { "schedule_key": firstSlotNumber } ou null se ambos os métodos falharem
// Nível 1: transação atômica via slotCounters
// Nível 2: fallback com seeding atômico — elimina race condition entre compradores simultâneos
async function allocateSlotsFromDB(rawEventType, scheduleCounts, targetDates = null, allocationByDate = null) {
    const { doc, runTransaction } =
        await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const counterRef = doc(window.firebaseDb, 'slotCounters', rawEventType);

    // Normaliza horário para chave canônica: "Domingo - 21h" → "21h", "21:00" → "21h"
    const _normH = s => {
        const str = String(s || '').trim();
        const mColon = str.match(/(\d{1,2}):(\d{2})/);
        if (mColon) return parseInt(mColon[1], 10) + 'h';
        const mH = str.match(/(\d{1,2})\s*h/i);
        if (mH) return parseInt(mH[1], 10) + 'h';
        return str;
    };

    const regSlotCount = {};
    if (Array.isArray(targetDates)) {
        if (!allocationByDate || typeof allocationByDate !== 'object') {
            throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
        }
        for (const date of targetDates) {
            const allocation = allocationByDate[date];
            if (!allocation) continue;
            const countsByHour = allocation.slotCountsByHour;
            if (!countsByHour || typeof countsByHour !== 'object') {
                throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
            }
            for (const [hourKey, rawCount] of Object.entries(countsByHour)) {
                const hour = Number(hourKey);
                const count = Number(rawCount);
                if (!Number.isInteger(hour) || hour < 0 || hour > 23
                    || !Number.isInteger(count) || count < 0) {
                    throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
                }
                const normKey = `${hour}h`;
                regSlotCount[normKey] = (regSlotCount[normKey] || 0) + count;
            }
        }
        for (const schedule of Object.keys(scheduleCounts)) {
            const normKey = _normH(schedule);
            if (regSlotCount[normKey] == null) regSlotCount[normKey] = 0;
        }
    }

    // Transação atômica: usa COUNT(regs) como base quando targetDates fornecido
    // Quando não há datas (modo legado), mantém max(counter, count) por segurança
    try {
        const startSlots = {};
        await runTransaction(window.firebaseDb, async (tx) => {
            const counterDoc = await tx.get(counterRef);
            const counts = counterDoc.exists() ? { ...counterDoc.data() } : {};
            for (const [sched, n] of Object.entries(scheduleCounts)) {
                const normKey     = _normH(sched);
                const fromCounter = Number(counts[normKey]) || Number(counts[sched]) || 0;
                const fromRegs    = Number(regSlotCount[normKey]) || 0;
                // targetDates: COUNT das regs filtradas por data é fonte de verdade
                // sem targetDates: max(counter, count) para compatibilidade
                const current     = targetDates ? fromRegs : Math.max(fromCounter, fromRegs);
                startSlots[sched] = current + 1;
                counts[normKey]   = current + n;
            }
            tx.set(counterRef, counts, { merge: true });
        });
        console.log('[SlotDB] startSlots:', JSON.stringify(startSlots));
        return startSlots;
    } catch (txErr) {
        console.warn('[SlotDB] Não foi possível alocar a vaga:', txErr.code || 'erro');
        throw new Error('Não foi possível reservar a vaga agora. Nenhuma cobrança foi iniciada. Tente novamente.');
    }
}

// ===== Helper: calcula o texto do slot (Slot N ou Grupo X • Slot Y) =====
function computeSlotDisplay(slotNumber, vagas, grupos, isLiga, eventType = '') {
    // Modo Liga: exibir letra (A, B, C...) em vez de número
    if (isLiga || String(eventType).toLowerCase() === 'modo-liga') {
        return `Letra ${String.fromCharCode(64 + slotNumber)}`;
    }
    const slotsPerGroup = grupos > 1 ? Math.ceil(vagas / grupos) : vagas;
    if (vagas > 0 && grupos > 1 && slotsPerGroup > 0) {
        const groupNum = Math.ceil(slotNumber / slotsPerGroup);
        const posInGroup = slotNumber - (groupNum - 1) * slotsPerGroup;
        return `Grupo ${groupNum} • Slot ${posInGroup}`;
    }
    return `Slot ${slotNumber}`;
}

// ===== EVENTO GRÁTIS: Inscrição direta com atribuição de slot =====
function _showFreeSlotChoiceModal(rawEventType, cfg, teamsData, datesToUse, selectedTimes, submitBtn, oldText) {
    const overlay = document.createElement('div');
    overlay.id = '_freeSlotChoiceOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';

    const basePrice = cfg.price || 0;
    const priceLabel = basePrice > 0 ? `R$${basePrice.toFixed(2).replace('.', ',')}` : '';

    overlay.innerHTML = `
        <div style="background:#1e293b;border-radius:20px;padding:24px;max-width:340px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.6)">
            <div style="text-align:center;margin-bottom:20px">
                <div style="font-size:28px;margin-bottom:8px">🎉</div>
                <div style="color:#ecd414;font-weight:900;font-size:15px;letter-spacing:0.5px;margin-bottom:6px">VAGA LIBERADA PELO ADMIN</div>
                <div style="color:rgba(255,255,255,0.55);font-size:12px">Como você quer participar deste horário?</div>
            </div>
            <button id="_freeChoiceGratis" style="width:100%;background:rgba(255,255,255,0.06);border:2px solid rgba(255,255,255,0.18);border-radius:14px;padding:16px 14px;text-align:left;cursor:pointer;margin-bottom:10px;display:block">
                <div style="color:#fff;font-size:14px;font-weight:800;margin-bottom:5px">🆓 Jogar Grátis</div>
                <div style="color:rgba(255,255,255,0.5);font-size:11px;line-height:1.5">Entra na sala sem custo.<br>Não concorre a prêmios do evento.</div>
            </button>
            ${basePrice > 0 ? `<button id="_freeChoicePagar" style="width:100%;background:linear-gradient(135deg,#07b7b4,#059669);border:2px solid transparent;border-radius:14px;padding:16px 14px;text-align:left;cursor:pointer;display:block">
                <div style="color:#fff;font-size:14px;font-weight:800;margin-bottom:5px">🏆 Pagar ${priceLabel} e Concorrer</div>
                <div style="color:rgba(255,255,255,0.8);font-size:11px;line-height:1.5">Paga a taxa normal do evento.<br>Concorre às premiações normalmente.</div>
            </button>` : ''}
            <button id="_freeChoiceCancel" style="width:100%;background:transparent;border:none;color:rgba(255,255,255,0.3);font-size:12px;padding:14px 0 0;cursor:pointer">Cancelar</button>
        </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('#_freeChoiceGratis')?.addEventListener('click', async () => {
        overlay.remove();
        await handleFreeEventRegistration(rawEventType, cfg, teamsData, datesToUse, selectedTimes, 'lisagem_gratis');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
    });

    overlay.querySelector('#_freeChoicePagar')?.addEventListener('click', () => {
        overlay.remove();
        window._freeSlotForcePay = true;
        const btn = submitBtn || document.getElementById('schedSubmitBtn');
        if (btn) btn.click();
    });

    overlay.querySelector('#_freeChoiceCancel')?.addEventListener('click', () => {
        overlay.remove();
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = oldText; }
    });
}

async function handleFreeEventRegistration(rawEventType, cfg, teamsData, datesToUse, selectedTimesArg, overrideStatus) {
    try {
        const scheduleModal = document.getElementById('scheduleModal');
        const isFreeTeamBooking = isFreeTrainingTeamEvent(scheduleModal?.dataset?.adminEventId, cfg);
        if (isModoLigaBooking() && !validateModoLigaSpecLogoSelections(teamsData)) return;
        if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) {
            closeScheduleModal();
            if (typeof openLoginModal === 'function') openLoginModal();
            alert('Faça login para se inscrever.');
            return;
        }

        // Segurança: nunca criar inscrição sem horário selecionado
        if (!selectedTimesArg || selectedTimesArg.length === 0) {
            alert('Selecione pelo menos um horário antes de confirmar.');
            return;
        }
        if (isFreeTeamBooking) {
            const memberCount = getEquipeMemberCount(_equipeAtual);
            if (
                datesToUse?.length !== 1
                || selectedTimesArg.length !== 1
                || selectedTimesArg[0]?.date !== datesToUse[0]
                || teamsData?.length !== 1
                || !_equipeAtual?.id
                || _equipeAtual.adminEventId !== scheduleModal.dataset.adminEventId
                || _equipeAtual.capitaoId !== window.firebaseAuth.currentUser.uid
                || memberCount < FREE_TRAINING_TEAM_MIN_MEMBERS
                || memberCount > FREE_TRAINING_TEAM_MAX_MEMBERS
                || !Array.isArray(_equipeAtual.membrosUids)
                || !_equipeAtual.membrosUids.includes(window.firebaseAuth.currentUser.uid)
            ) {
                alert('Não foi possível validar o time. Confirme que você é o capitão e que a equipe tem de 4 a 8 jogadores.');
                return;
            }
        }

        // Aguardar Firebase ficar pronto (até 3s — já deve estar pronto na hora do clique)
        await waitForFirebase(3000);
        if (!window.firebaseReady || !window.firebaseDb) throw new Error('Não foi possível conectar ao banco de dados. Verifique sua internet e tente novamente.');

        const { collection, addDoc, serverTimestamp, doc, getDoc, runTransaction } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        let bookingTeam = _equipeAtual;
        if (isFreeTeamBooking) {
            if (!bookingTeam?.id || teamsData?.[0]?.id !== bookingTeam.id) {
                throw new Error('O time selecionado não corresponde à equipe aberta.');
            }
            const teamSnap = await getDoc(doc(window.firebaseDb, 'teams', bookingTeam.id));
            if (!teamSnap.exists()) throw new Error('Esse time não existe mais.');
            bookingTeam = { id: teamSnap.id, ...teamSnap.data() };
            const teamUids = Array.isArray(bookingTeam.membrosUids) ? bookingTeam.membrosUids : [];
            const uniqueTeamUids = [...new Set(teamUids)];
            if (
                bookingTeam.adminEventId !== scheduleModal.dataset.adminEventId
                || bookingTeam.capitaoId !== window.firebaseAuth.currentUser.uid
                || uniqueTeamUids.length < FREE_TRAINING_TEAM_MIN_MEMBERS
                || uniqueTeamUids.length > FREE_TRAINING_TEAM_MAX_MEMBERS
                || !uniqueTeamUids.includes(window.firebaseAuth.currentUser.uid)
            ) {
                throw new Error('O time precisa ter de 4 a 8 jogadores e estar sob o seu comando.');
            }
            teamsData = [{
                ...teamsData[0],
                name: bookingTeam.nome || teamsData[0].name,
                email: bookingTeam.email || teamsData[0].email,
                phone: bookingTeam.phone || teamsData[0].phone,
            }];
        }

        const isLiga = (cfg.modo || '').toUpperCase().includes('LIGA');
        const vagas = cfg.vagas || 0;
        const grupos = Math.max(1, cfg.grupos || 1);
        const slotsPerGroup = grupos > 1 ? Math.ceil(vagas / grupos) : vagas;

        // scheduleSlotCount será pré-populado via transação atômica logo após construir timesByDate/dates
        const scheduleSlotCount = {};

        // Construir timesByDate a partir de selectedTimes
        const timesByDate = {};
        if (selectedTimesArg && selectedTimesArg.length > 0) {
            selectedTimesArg.forEach(item => {
                if (!timesByDate[item.date]) timesByDate[item.date] = [];
                timesByDate[item.date].push(item.schedule);
            });
        }

        const externalRef = `free_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        const assignedSlots = []; // { team, slot, schedule }

        const dates = datesToUse && datesToUse.length > 0 ? datesToUse : [Object.keys(timesByDate)[0] || new Date().toISOString().slice(0, 10)];

        // Eventos gratuitos também precisam confirmar vagas antes de criar inscrições.
        const allocationByDate = {};
        for (const date of dates) {
            const selectedSchedules = timesByDate[date] || [];
            const availability = await checkMultipleSlotAvailability(date, selectedSchedules, rawEventType, teamsData.length, teamsData);
            if (!availability.available) {
                const error = new Error(availability.message || 'Não foi possível confirmar as vagas.');
                if (availability.reason === 'duplicate_team') error.code = 'free-training-duplicate';
                throw error;
            }
            allocationByDate[date] = availability.allocation;
        }

        // Use o agregado do servidor para evitar leitura de inscrições de outros clientes.
        {
            const scheduleKeys = new Set();
            for (const _d of dates) {
                for (const _t of (timesByDate[_d] || ['—'])) {
                    scheduleKeys.add(_t !== '—' ? _t : cfg.label);
                }
            }
            if (vagas > 0 && scheduleKeys.size > 0) {
                for (const date of dates) {
                    const allocation = allocationByDate[date];
                    const maxSlotsByHour = allocation?.maxSlotsByHour;
                    if (!maxSlotsByHour || typeof maxSlotsByHour !== 'object') {
                        throw new Error('Não foi possível confirmar as vagas agora. Nenhuma inscrição foi criada. Tente novamente.');
                    }
                    for (const schedule of timesByDate[date] || []) {
                        const hourMatch = String(schedule).match(/(\d{1,2})(?:\s*h|\s*:|$)/i);
                        const hourKey = hourMatch
                            ? String(parseInt(hourMatch[1], 10)).padStart(2, '0')
                            : null;
                        const maxSlot = Number(hourKey == null ? NaN : maxSlotsByHour[hourKey]);
                        if (!Number.isInteger(maxSlot) || maxSlot < 0 || maxSlot > 9999) {
                            throw new Error('Não foi possível confirmar as vagas agora. Nenhuma inscrição foi criada. Tente novamente.');
                        }
                        scheduleSlotCount[schedule] = Math.max(scheduleSlotCount[schedule] || 0, maxSlot);
                    }
                }
            }
            // Inicializar chaves ausentes em 0 (slots começam em 1 no loop abaixo)
            for (const k of scheduleKeys) {
                if (scheduleSlotCount[k] == null) scheduleSlotCount[k] = 0;
            }
        }

        for (const d of dates) {
            const dayTimes = timesByDate[d] || ['—'];
            for (const schedule of dayTimes) {
                const schedKey = schedule !== '—' ? schedule : cfg.label;

                // Slot counter por horário
                if (!scheduleSlotCount[schedKey]) scheduleSlotCount[schedKey] = 0;

                // Verificar lotação por horário (se não é LIGA)
                if (!isLiga && vagas > 0 && scheduleSlotCount[schedKey] >= vagas) {
                    alert(`Horário ${schedKey} está lotado! Não há mais vagas disponíveis neste horário.`);
                    continue;
                }

                for (const team of teamsData) {
                    scheduleSlotCount[schedKey]++;
                    const slotNumber = scheduleSlotCount[schedKey];

                    if (!isLiga && vagas > 0 && slotNumber > vagas) {
                        throw new Error('Não há vagas suficientes para confirmar todas as reservas. Nenhuma vaga foi confirmada. Reabra a reserva e escolha outro horário.');
                    }

                    let slotDisplay = null;
                    if (!isLiga) {
                        if (rawEventType === 'modo-liga') {
                            slotDisplay = `Letra ${String.fromCharCode(64 + slotNumber)}`;
                        } else if (vagas > 0 && grupos > 1 && slotsPerGroup > 0) {
                            const groupNum = Math.ceil(slotNumber / slotsPerGroup);
                            const posInGroup = slotNumber - (groupNum - 1) * slotsPerGroup;
                            slotDisplay = `Grupo ${groupNum} • Slot ${posInGroup}`;
                        } else {
                            slotDisplay = `Slot ${slotNumber}`;
                        }
                    }

                    try {
                        const registrationData = {
                            userId: window.firebaseAuth.currentUser.uid,
                            teamName: team.name,
                            leaderName: window.currentUserProfile?.name || team.name,
                            // email sempre = email do usuário logado para fetchUserDocs encontrar em "Meus Pedidos"
                            email: window.firebaseAuth.currentUser.email,
                            teamEmail: team.email,   // email de contato do time (formulário)
                            phone: team.phone,
                            schedule: schedKey,
                            date: d,
                            eventType: rawEventType,
                            ...getActiveEventRegistrationMetadata(),
                            title: isLiga ? `${cfg.label} - ${schedKey}` : `${cfg.label} - ${slotDisplay}`,
                            ...(isModoLigaBooking() && team.logoBase64
                                ? { modoLigaSpecLogoUploaded: true }
                                : {}),
                            ...(isModoLigaBooking() && team.logoBase64 && team.modoLigaSpecLetter
                                ? { modoLigaSpecLetter: team.modoLigaSpecLetter }
                                : {}),
                            ...(isModoLigaBooking() && team.modoLigaSpecAvatar
                                ? { modoLigaSpecAvatar: team.modoLigaSpecAvatar }
                                : {}),
                            price: 0,
                            slot: slotNumber,
                            slotNumber: slotNumber,
                            slotDisplay: slotDisplay,
                            status: 'pending',
                            createdAt: serverTimestamp(),
                            external_reference: externalRef,
                            isFreeEvent: true,
                            freeParticipationStatus: overrideStatus || 'confirmed',
                            ...(isFreeTeamBooking ? {
                                teamId: bookingTeam.id,
                                teamMemberUids: [...new Set(bookingTeam.membrosUids)],
                                teamMemberCount: new Set(bookingTeam.membrosUids).size,
                            } : {}),
                            ...(overrideStatus === 'lisagem_gratis' ? { lisagemGratis: true } : {}),
                            isLiga,
                        };
                        if (isFreeTeamBooking) {
                            const hourMatch = String(schedKey).match(/(\d{1,2})(?:\s*h|\s*:|$)/i);
                            const hourKey = hourMatch
                                ? String(parseInt(hourMatch[1], 10)).padStart(2, '0')
                                : '';
                            if (!bookingTeam?.id || !hourKey) {
                                throw new Error('Não foi possível identificar o time ou horário para impedir uma inscrição duplicada.');
                            }
                            const registrationId = `free-training-team-${encodeURIComponent(bookingTeam.id)}-${d}-${hourKey}`;
                            const registrationRef = doc(window.firebaseDb, 'registrations', registrationId);
                            await runTransaction(window.firebaseDb, async transaction => {
                                const existing = await transaction.get(registrationRef);
                                if (existing.exists()) {
                                    const duplicateError = new Error('Este time já está inscrito neste horário do Treino Gratuito. Escolha outro horário.');
                                    duplicateError.code = 'free-training-duplicate';
                                    throw duplicateError;
                                }
                                transaction.set(registrationRef, registrationData);
                            });
                        } else {
                            await addDoc(collection(window.firebaseDb, 'registrations'), registrationData);
                        }
                    } catch (addErr) {
                        if (addErr?.code === 'free-training-duplicate') throw addErr;
                        const msg = addErr?.code === 'permission-denied'
                            ? `Permissão negada pelo banco de dados ao salvar inscrição grátis.\nCódigo: ${addErr.code}\nHorário: ${schedKey} | Data: ${d} | Tipo: ${rawEventType}`
                            : `Erro ao salvar inscrição: ${addErr?.message || addErr}`;
                        alert(msg);
                        throw addErr;
                    }

                    assignedSlots.push({
                        team: team.name,
                        slot: slotDisplay,
                        schedule: schedKey,
                        isLiga,
                        modoLigaSpecLetter: team.modoLigaSpecLetter || '',
                        modoLigaSpecAvatar: team.modoLigaSpecAvatar || '',
                    });
                }
            }
        }

        // Até as inscrições gratuitas são conferidas no servidor antes da liberação.
        await payOrderWithTokens(externalRef, null, 0);
        // Invalidar cache de ocupação para que a barra atualize na próxima abertura
        Object.keys(scheduleCache).forEach(k => delete scheduleCache[k]);

        // Buscar link do WhatsApp do grupo para exibir no modal
        let freeGroupLink = null;
        try {
            if (typeof getWhatsAppLink === 'function') {
                const firstSchedule = assignedSlots[0]?.schedule || null;
                const firstDate = datesToUse?.[0] || null;
                freeGroupLink = await getWhatsAppLink(rawEventType, firstSchedule, firstDate);
            }
        } catch (_) {}

        closeScheduleModal();
        showSlotConfirmationModal(assignedSlots, cfg.label, isLiga, rawEventType, null, externalRef);

    } catch (err) {
        console.error('Erro ao registrar inscrição gratuita:', err);
        alert(err?.code === 'free-training-duplicate'
            ? err.message
            : 'Erro ao confirmar inscrição. Tente novamente.');
    }
}

function playNotificationSound() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const gain = ctx.createGain();
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
        [880, 1100, 1320].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.connect(gain);
            osc.frequency.value = freq;
            osc.start(ctx.currentTime + i * 0.13);
            osc.stop(ctx.currentTime + i * 0.13 + 0.2);
        });
    } catch (_) {}
}

function showSlotConfirmationModal(slots, eventName, isLiga, eventId, groupLink, accessReference = null) {
    const existing = document.getElementById('slotConfirmModal');
    if (existing) existing.remove();
    playNotificationSound();
    const isModoLigaConfirmation = [eventId, eventName].some(value => {
        const text = String(value || '').trim().toLowerCase();
        return normalizeEventType(text) === 'modo-liga'
            || /modo[\s_-]*liga/.test(text)
            || /^liga(?:$|[-_\s])/.test(text);
    });
    const teamLabel = slot => String(slot.team || slot.teamName || slot.name || 'Seu time')
        .replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
    const escapeLabel = value => String(value).replace(/[&<>"']/g, character =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

    // Agrupar por horário
    const bySchedule = Object.create(null);
    slots.forEach(s => {
        const key = s.schedule || eventName;
        if (!bySchedule[key]) bySchedule[key] = [];
        bySchedule[key].push(s);
    });

    const schedules = Object.keys(bySchedule);

    const slotsHtml = schedules.map(sched => {
        const rows = bySchedule[sched].map(s => {
            const letter = isModoLigaConfirmation
                ? String(s.modoLigaSpecLetter || '').trim().toUpperCase()
                : '';
            const letterBadge = /^[A-Z]$/.test(letter)
                ? `<span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-base font-extrabold text-teal-800" aria-label="Letra ${letter}" title="Letra ${letter}">${letter}</span>`
                : '';
            const avatarSelection = isModoLigaConfirmation
                ? normalizeModoLigaSpecAvatar(s.modoLigaSpecAvatar)
                : '';
            const avatar = MODO_LIGA_SPEC_AVATARS.find(item => item.selection === avatarSelection);
            const avatarBadge = avatar
                ? `<span class="inline-flex shrink-0 items-center gap-1 rounded-lg border-2 border-cyan-300 bg-teal-700 px-2 py-1 text-xs font-extrabold text-white shadow-sm" aria-label="Avatar ${escapeLabel(avatar.name)}" title="Avatar ${escapeLabel(avatar.name)}">👤 ${escapeLabel(avatar.name)}</span>`
                : '';
            return `<div class="flex items-center gap-3 p-2 bg-green-50 border border-green-200 rounded-lg mb-1"><span class="text-xl">✅</span><div class="flex-1 font-semibold text-gray-800 text-sm">${teamLabel(s)}</div>${letterBadge || avatarBadge}</div>`;
        }).join('');
        return `<div class="p-3 bg-gray-50 border border-gray-200 rounded-xl"><div class="text-xs font-bold text-blue-600 uppercase mb-2 flex items-center justify-center gap-1 text-center">⏰ Horário: <span class="text-blue-800">${escapeLabel(sched)}</span></div>${rows}</div>`;
    }).join('');

    const div = document.createElement('div');
    div.id = 'slotConfirmModal';
    div.className = 'fixed inset-0 bg-black bg-opacity-60 z-[200] flex items-center justify-center p-4';
    div.innerHTML = `
        <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div class="text-center mb-5">
                <div class="text-5xl mb-2">🎉</div>
                <h3 class="text-xl font-bold text-gray-900">Vaga confirmada</h3>
                <p class="text-gray-500 text-sm mt-1">${escapeLabel(eventName)}</p>
            </div>
            <div class="space-y-3 mb-6">${slotsHtml}</div>
            <div class="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-700 mb-4 text-center">
                💡 Você receberá a lista de Slots junto com o ID E SENHA no GRUPO!
            </div>
            ${isCampSeason8Name(eventName) || isCampSeason8Name(eventId)
                ? '<div id="campSeason8BannerDownloads" class="mb-4 flex flex-col gap-2" aria-live="polite"></div>'
                : ''}
            <div class="flex flex-col gap-2">
                ${accessReference ? '<div id="confirmedEventAccessLinks" class="flex flex-col gap-2 p-3 rounded-xl bg-teal-50 border border-teal-200" role="status" aria-live="polite">Consultando os links dos horários confirmados...</div>' : ''}
                <button onclick="document.getElementById('slotConfirmModal').remove()"
                        class="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-bold text-base transition-colors">
                    OK, entendido! 👍
                </button>
            </div>
        </div>`;
    document.body.appendChild(div);
    const bannerActions = div.querySelector('#campSeason8BannerDownloads');
    const bannerTeams = new Map();
    if (bannerActions) {
        slots.forEach(slot => {
            if (slot.teamLogoUploadedAtPurchase !== true || !/^https?:\/\//i.test(String(slot.teamLogoUrl || ''))) return;
            const teamName = String(slot.team || slot.teamName || 'Equipe').trim() || 'Equipe';
            const logoUrl = String(slot.teamLogoUrl).trim();
            bannerTeams.set(`${teamName.toLocaleLowerCase('pt-BR')}\u0000${logoUrl}`, {
                teamName,
                teamLogoUrl: logoUrl,
                teamLogoUploadedAtPurchase: true,
                registrationId: slot.regId || slot.registrationId || slot.id || '',
                title: eventName,
                eventType: eventId,
            });
        });
        if (bannerTeams.size) {
            bannerActions.innerHTML = '<p class="text-center text-sm font-semibold text-gray-700">Seu banner personalizado está disponível:</p>';
            const attachBannerButtons = (attempt = 0) => {
                if (!bannerActions.isConnected) return;
                const createButton = window.createCampSeason8BannerButton;
                if (typeof createButton === 'function') {
                    for (const team of bannerTeams.values()) {
                        const button = createButton(team);
                        if (button) bannerActions.appendChild(button);
                    }
                } else if (attempt < 20) {
                    setTimeout(() => attachBannerButtons(attempt + 1), 50);
                } else {
                    bannerActions.textContent = 'Não foi possível preparar o banner agora. Você pode baixá-lo depois em Minha conta > Meus Pedidos.';
                }
            };
            attachBannerButtons();
        } else {
            bannerActions.remove();
        }
    }
    if (accessReference) {
        const target = div.querySelector('#confirmedEventAccessLinks');
        import('./js/event-access-client.mjs')
            .then(({ mountReferenceAccess }) => mountReferenceAccess(target, accessReference, {
                linkLabel: 'GRUPO DE ID E SENHA - XXH',
            }))
            .catch(() => {
                if (target?.isConnected) target.textContent = 'Sua vaga está confirmada. Consulte o link em Minha conta > Pedidos.';
            });
    }
}


function normalizeHour(h) {
    if (!h) return null;
    const s = String(h).toLowerCase().trim();
    const m = s.match(/(\d{1,2})/);
    return m ? `${parseInt(m[1], 10)}h` : s;
}

// XTreino Gratuito: abrir WhatsApp com mensagem
function openFreeWhatsModal() {
    const modal = document.getElementById('freeWhatsModal');
    const link = document.getElementById('freeWhatsLink');
    const number = '5581986103152'; // ajuste se necessário
    const message = 'Vim do site e quero uma vaga gratuita. Quais horários têm disponível?';
    if (link) link.href = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
    if (modal) modal.classList.remove('hidden');
    if (window.innerWidth <= 767) document.body.classList.add('modal-open-mobile');
}
function closeFreeWhatsModal() {
    const modal = document.getElementById('freeWhatsModal');
    if (modal) modal.classList.add('hidden');
    if (window.innerWidth <= 767) maybeClearMobileModalState();
}

// Modal confirmação
function openPaymentConfirmModal(title, msg, groupLink) {
    
    const m = document.getElementById('paymentConfirmModal');
    const t = document.getElementById('paymentConfirmTitle');
    const p = document.getElementById('paymentConfirmMsg');
    const g = document.getElementById('paymentGroupBtn');
    const payBtn = document.getElementById('paymentPayNowBtn');
    const acctBtn = document.getElementById('paymentGoAccountBtn');

    if (!m) {
        
        return;
    }

    if (t) t.textContent = title || 'Pagamento';
    if (p) p.textContent = msg || '';
    if (g) {
        if (groupLink) { g.href = groupLink; g.classList.remove('hidden'); }
        else { g.classList.add('hidden'); }
    }

    // Lógica dos botões conforme o estado
    const isProcessing = String(title || '').toLowerCase().includes('processamento') || String(title || '').toLowerCase().includes('pendente');
    const lastUrl = (() => { try { return sessionStorage.getItem('lastCheckoutUrl') || ''; } catch (_) { return ''; } })();

    if (payBtn) {
        if (isProcessing && lastUrl) {
            payBtn.classList.remove('hidden');
            payBtn.onclick = function () {
                const u = (() => { try { return sessionStorage.getItem('lastCheckoutUrl'); } catch (_) { return null; } })();
                if (u) { window.location.href = u; }
                else { alert('Link de pagamento indisponível. Volte ao produto para gerar um novo.'); }
            };
        } else {
            payBtn.classList.add('hidden');
            payBtn.onclick = null;
        }
    }
    if (acctBtn) {
        if (isProcessing) { acctBtn.classList.add('hidden'); } else { acctBtn.classList.remove('hidden'); }
    }
    // Garantir centralização: container precisa estar em display:flex
    m.classList.remove('hidden');
    m.classList.add('flex');
    
}
function closePaymentConfirmModal() {
    const m = document.getElementById('paymentConfirmModal');
    if (m) m.classList.add('hidden');
}

// Verificar status do pagamento via API do Mercado Pago
async function checkPaymentStatus(preferenceId) {
    const extRef = sessionStorage.getItem('lastExternalRef') || preferenceId;
    if (!extRef) return;

    sessionStorage.setItem('checkingPayment', 'true');

    // ── 1. FIRESTORE DIRETO (fonte principal) ──────────────────────────────
    // Webhook do MP já pode ter atualizado o status antes de chegarmos aqui.
    // Não depende do Netlify — funciona mesmo com créditos esgotados.
    if (window.firebaseDb) {
        try {
            const { collection, query: _q, where: _w, getDocs: _gd } =
                await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const _snap = await _gd(_q(
                collection(window.firebaseDb, 'registrations'),
                _w('external_reference', '==', extRef)
            ));
            if (!_snap.empty) {
                const statuses = _snap.docs.map(d => d.data().status);
                if (statuses.some(s => s === 'paid')) {
                    try { localStorage.removeItem('_pendingPagamento'); } catch(_) {}
                    processSuccessfulPayment(extRef);
                    return;
                }
                if (statuses.some(s => s === 'rejected')) {
                    try { localStorage.removeItem('_pendingPagamento'); } catch(_) {}
                    openPaymentConfirmModal('Pagamento Rejeitado', 'Seu pagamento foi rejeitado. Tente novamente ou use outro método de pagamento.');
                    return;
                }
            }
        } catch (_fErr) {
            console.warn('[checkPaymentStatus] Firestore check falhou:', _fErr?.message);
        }
    }

    // ── 2. NETLIFY (otimização — confirma antes do webhook chegar) ─────────
    // Se o Netlify estiver indisponível (créditos esgotados, timeout, etc.),
    // apenas agenda novo polling via Firestore — nunca interrompe o fluxo.
    try {
        const response = await authenticatedPaymentFetch('/.netlify/functions/confirm-purchase', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ external_reference: extRef }),
            signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
        });

        if (response.ok) {
            const data = await response.json();
            if (data.status === 'paid' || data.status === 'already_paid') {
                try { localStorage.removeItem('_pendingPagamento'); } catch(_) {}
                processSuccessfulPayment(extRef);
                return;
            } else if (data.status === 'rejected') {
                try { localStorage.removeItem('_pendingPagamento'); } catch(_) {}
                openPaymentConfirmModal('Pagamento Rejeitado', 'Seu pagamento foi rejeitado. Tente novamente ou use outro método de pagamento.');
                return;
            }
            // pending ou outro status → polling abaixo
        } else {
            // HTTP 4xx/5xx (ex: créditos Netlify esgotados) → silencioso, retry via Firestore
            console.warn('[checkPaymentStatus] Netlify retornou', response.status, '— continuando com polling Firestore');
        }
    } catch (_nErr) {
        // Erro de rede / timeout → silencioso, retry via Firestore
        console.warn('[checkPaymentStatus] Netlify indisponível:', _nErr?.message || _nErr);
    }

    // ── 3. POLLING — tentar novamente em 12s ──────────────────────────────
    // Continua enquanto o pagamento estiver pendente, independente do Netlify.
    setTimeout(() => checkPaymentStatus(preferenceId), 12000);
}

async function confirmTokenPurchaseWithBackend(externalReference) {
    const user = window.firebaseAuth?.currentUser;
    if (!user || typeof user.getIdToken !== 'function') {
        return { status: 'auth_required' };
    }

    try {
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
        if (response.status === 404) return { status: 'not_found' };
        if (!response.ok && data.status !== 'needs_review') {
            return { status: 'unavailable', message: data.error };
        }
        return data;
    } catch (_) {
        return { status: 'unavailable' };
    }
}

async function processSuccessfulPayment(externalRef = null) {
    const extRef = externalRef || sessionStorage.getItem('lastExternalRef');
    if (!extRef) return;
    // A URL de retorno é apenas um aviso. O servidor consulta o Mercado Pago.
    try {
        const { confirmPayment, paymentCompleted } = await import('./js/payment-client.js');
        const result = await confirmPayment(window.firebaseAuth?.currentUser, extRef);
        if (!paymentCompleted(result)) {
            sessionStorage.setItem('lastExternalRef', extRef);
            showToast(result.status === 'needs_review' ? 'warning' : 'info',
                result.message || 'Pagamento ainda em confirmação. O pedido só será liberado após a conferência do servidor.',
                'Confirmando pagamento', 8000);
            return;
        }
        if (result.status === 'credited' || result.status === 'already_credited') {
            if (window.currentUserProfile && Number.isFinite(Number(result.balance))) {
                window.currentUserProfile.tokens = Number(result.balance);
                updateHeaderTokenBadges();
            }
            sessionStorage.removeItem('lastExternalRef');
            showToast('success', 'Tokens creditados no saldo da sua conta.', 'Compra confirmada', 8000);
            return;
        }
        if (extRef.startsWith('digital_')) {
            sessionStorage.removeItem('lastExternalRef');
            localStorage.removeItem('_pendingPagamento');
            showToast('success', 'Pagamento confirmado. Confira seu pedido e os arquivos em Minha Conta.', 'Compra confirmada', 8000);
            return;
        }
    } catch (error) {
        sessionStorage.setItem('lastExternalRef', extRef);
        showToast('info', error.message || 'Não foi possível confirmar agora. Tente novamente.', 'Confirmando pagamento', 8000);
        return;
    }

    // Limpar sessão imediatamente para não reprocessar em futuras visitas
    try {
        sessionStorage.removeItem('lastExternalRef');
        sessionStorage.removeItem('lastRegId');
        sessionStorage.removeItem('lastRegIds');
    } catch (_) {}

    const { collection, query, where, getDocs, doc, updateDoc, addDoc, serverTimestamp, writeBatch } =
        await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    // ── PASSO 1: Ler registrations pelo external_reference (list é público) ──
    let snap;
    try {
        const regsRef = collection(window.firebaseDb, 'registrations');
        snap = await getDocs(query(regsRef, where('external_reference', '==', extRef)));
    } catch (readErr) {
        console.error('[processSuccessfulPayment] Erro ao ler registrations:', readErr);
        return;
    }

    // ── PASSO 1b: Se não há registrations, tentar atualizar pedido de produto ──
    if (!snap || snap.empty) {
        try {
            // Extrair o ID do pedido diretamente do external_reference (formato: "digital_<orderId>")
            // Isso evita uma query por external_reference que seria bloqueada pelas regras do Firestore
            let orderDoc = null;
            let orderData2 = null;
            const { getDoc: _getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

            if (extRef && extRef.startsWith('digital_')) {
                const orderId = extRef.replace('digital_', '');
                const snap2 = await _getDoc(doc(window.firebaseDb, 'orders', orderId));
                if (snap2.exists()) {
                    orderDoc = snap2;
                    orderData2 = snap2.data();
                }
            }

            // Fallback: buscar por external_reference + userId (query segura pelas regras)
            if (!orderDoc) {
                const currentUid2 = window.firebaseAuth?.currentUser?.uid;
                if (currentUid2) {
                    const ordersRef2 = collection(window.firebaseDb, 'orders');
                    const qSnap = await getDocs(query(ordersRef2,
                        where('external_reference', '==', extRef),
                        where('userId', '==', currentUid2)
                    ));
                    if (!qSnap.empty) {
                        orderDoc = qSnap.docs[0];
                        orderData2 = qSnap.docs[0].data();
                    }
                }
            }

            if (orderDoc && orderData2) {
                const isTokenOrder = orderData2.type === 'tokens_purchase'
                    || String(orderData2.title || '').toLowerCase().includes('token')
                    || String(orderData2.item || '').toLowerCase().includes('token');
                if (isTokenOrder) {
                    const result = await confirmTokenPurchaseWithBackend(extRef);
                    if (result.status === 'credited' || result.status === 'already_credited') {
                        const balance = Number(result.balance);
                        if (Number.isFinite(balance) && window.currentUserProfile) {
                            window.currentUserProfile.tokens = balance;
                            try {
                                localStorage.setItem('assoc_profile', JSON.stringify(window.currentUserProfile));
                            } catch (_) {}
                        }
                        if (typeof updateHeaderTokenBadges === 'function') updateHeaderTokenBadges();
                        if (typeof showToast === 'function') {
                            showToast(
                                'success',
                                `${result.quantity || orderData2.quantity || 0} tokens confirmados. Saldo: ${result.balance}`,
                                'Tokens creditados',
                                8000
                            );
                        }
                    } else if (result.status === 'pending' || result.status === 'unavailable' || result.status === 'auth_required') {
                        try { sessionStorage.setItem('lastExternalRef', extRef); } catch (_) {}
                        if (typeof showToast === 'function') {
                            showToast('info', 'O pagamento ainda está sendo confirmado. O saldo será atualizado automaticamente.', 'Pagamento em processamento', 8000);
                        }
                    } else if (result.status === 'needs_review') {
                        try { sessionStorage.setItem('lastExternalRef', extRef); } catch (_) {}
                        if (typeof showToast === 'function') {
                            showToast('warning', result.message || 'O pagamento precisa de conferência antes de liberar os tokens.', 'Verificação necessária', 9000);
                        }
                    } else if (result.status === 'not_found') {
                        if (typeof showToast === 'function') {
                            showToast('warning', 'Este pedido antigo não está vinculado ao checkout seguro. O saldo não foi alterado; entre em contato com o suporte.', 'Compra em verificação', 10000);
                        }
                    } else if (typeof showToast === 'function') {
                        try { sessionStorage.setItem('lastExternalRef', extRef); } catch (_) {}
                        showToast('info', 'Não foi possível confirmar o pagamento agora. Tente novamente em instantes.', 'Pagamento em processamento', 8000);
                    }
                    return;
                }

                // Registrar comissão e cupom ANTES de tentar atualizar status
                // Fallback: se a order não tem affiliateCode, tenta sessionStorage → localStorage
                const _orderAff = orderData2.affiliateCode
                    || sessionStorage.getItem('xf_pending_aff')
                    || getActiveAffiliateCode(null);
                if (_orderAff) { try { sessionStorage.removeItem('xf_pending_aff'); } catch(_) {} }
                if (orderData2.couponId && orderData2.couponCode) {
                    try {
                        await recordCouponUsage(
                            orderData2.couponId,
                            orderData2.couponCode,
                            orderData2.originalPrice || orderData2.amount || 0,
                            orderData2.couponDiscount || 0,
                            'store',
                            orderDoc.id,
                            { productId: orderData2.productId, name: orderData2.title }
                        );
                    } catch (_) {}
                }
                // Atualizar status do pedido
                if (orderData2.status !== 'paid') {
                    try {
                        await updateDoc(doc(window.firebaseDb, 'orders', orderDoc.id), {
                            status: 'paid',
                            paidAt: serverTimestamp()
                        });
                    } catch (updateErr) {
                        console.warn('[processSuccessfulPayment] Sem permissão para atualizar status (admin precisa aprovar manualmente):', updateErr?.code || updateErr?.message);
                        if (typeof showToast === 'function') {
                            showToast('success', 'Pagamento aprovado pelo Mercado Pago! Em breve seu produto estará disponível em Minha Conta → Meus Produtos.', 'Pagamento Aprovado ✅', 10000);
                        }
                        return;
                    }
                }
                // Notificar cliente
                if (typeof showToast === 'function') {
                    showToast('success', 'Pagamento confirmado! Acesse Minha Conta → Meus Produtos.', 'Pagamento Aprovado ✅');
                }
            }
        } catch (prodErr) {
            console.warn('[processSuccessfulPayment] Erro ao atualizar pedido de produto:', prodErr?.code || prodErr?.message);
            if (typeof showToast === 'function') {
                showToast('success', 'Pagamento aprovado! Em breve seu produto estará disponível em Meus Produtos.', 'Pagamento Aprovado ✅', 10000);
            }
        }
        return;
    }

    // ── PASSO 2: Coletar dados para o modal ──
    const assignedSlots = [];
    let regEventName = '', regIsLiga = false, regEventType = '', groupLink = null;
    const currentUid = window.firebaseAuth?.currentUser?.uid || null;

    snap.forEach(d => {
        const data = d.data();
        // Filtrar por userId se disponível (segurança extra no cliente)
        if (currentUid && data.userId && data.userId !== currentUid) return;
        if (!regEventType) {
            regEventType = data.eventType || '';
            regIsLiga    = data.isLiga || false;
            const _tParts = (data.title || '').split(' - ');
            regEventName = _tParts.length > 1
                ? _tParts.slice(0, -1).join(' - ')
                : (data.title || data.eventType || 'Evento');
        }
        assignedSlots.push({
            regId: d.id,
            team:     data.teamName || data.email || 'Time',
            slot:     data.slotDisplay || null,
            schedule: data.schedule || '',
            isLiga:   data.isLiga || false,
            modoLigaSpecLetter: data.modoLigaSpecLetter || '',
            modoLigaSpecAvatar: data.modoLigaSpecAvatar || '',
            teamLogoUrl: data.teamLogoUrl || data.logoOriginalUrl || null,
            teamLogoUploadedAtPurchase: data.teamLogoUploadedAtPurchase === true,
        });
        if (!groupLink && data.groupLink) groupLink = data.groupLink;
    });

    // ── PASSO 3: Exibir modal de confirmação imediatamente ──
    if (assignedSlots.length > 0 && typeof showSlotConfirmationModal === 'function') {
        try { Object.keys(scheduleCache).forEach(k => delete scheduleCache[k]); } catch (_) {}
        let paidGroupLink = groupLink;
        if (!paidGroupLink && typeof getWhatsAppLink === 'function') {
            try { paidGroupLink = await getWhatsAppLink(regEventType, assignedSlots[0]?.schedule || null, null); } catch (_) {}
        }
        setTimeout(() => {
            showSlotConfirmationModal(assignedSlots, regEventName, regIsLiga, regEventType, null, extRef);
        }, 400);
    }

    const specSync = result.modoLigaSpec || {};
    if (specSync.uploadedCount > 0) {
        showToast('success', 'Pagamento confirmado. A logo foi enviada automaticamente para Logos para SPEC nos horários comprados.', 'Compra confirmada');
    } else if (specSync.failedCount > 0 || specSync.conflictCount > 0) {
        showToast('warning', 'Pagamento confirmado, mas não foi possível concluir o envio automático da logo ao SPEC. A equipe poderá verificar a inscrição.', 'Logo em verificação', 9000);
    } else {
        showToast('success', 'Pagamento confirmado no servidor. Confira Meus Pedidos.', 'Compra confirmada');
    }
}

function closeTokensModal() {
    const modal = document.getElementById('tokensModal');
    if (modal) modal.classList.add('hidden');
    if (window.innerWidth <= 767) maybeClearMobileModalState();
}

async function useTokensForEvent(eventType, totalReservations, finalPrice, teamsData, selectedTimes, datesToUse, availabilitySelection = null) {
    // Capturar cupom IMEDIATAMENTE (appliedScheduleCoupon pode ser zerado por closeScheduleModal)
    const _capturedTokenCoupon = appliedScheduleCoupon ? { ...appliedScheduleCoupon, _origPrice: scheduleOriginalTotal || finalPrice } : null;

    // Verificar saldo (redundante, mas seguro)
    if (!canSpendTokens(finalPrice)) {
        showErrorToast('Saldo insuficiente', 'TOKEN_001');
        return;
    }

    // Construir timesByDate a partir de selectedTimes
    const timesByDate = {};
    selectedTimes.forEach(item => {
        if (!timesByDate[item.date]) timesByDate[item.date] = [];
        timesByDate[item.date].push(item.schedule);
    });

    // Direct calls still check availability. The normal submit has just checked it.
    let allocationByDate = availabilitySelection?.allocationByDate || null;
    const availabilityVerified = availabilitySelection?.eventType === eventType
        && availabilitySelection.numberOfTeams === teamsData.length
        && datesToUse.every(d => (timesByDate[d] || []).every(schedule =>
            availabilitySelection.timesByDate?.[d]?.includes(schedule)))
        && datesToUse.filter(d => (timesByDate[d] || []).length > 0)
            .every(d => allocationByDate?.[d]?.slotCountsByHour);
    if (!availabilityVerified) {
        const checks = await Promise.all(datesToUse.filter(d => (timesByDate[d] || []).length)
            .map(async d => ({
                ...(await checkMultipleSlotAvailability(d, timesByDate[d], eventType, teamsData.length, teamsData)),
                date: d,
            })));
        for (const check of checks) {
            if (!check.available) {
                showErrorToast(check.message || 'Horário indisponível', 'EVENT_001');
                return;
            }
        }
        allocationByDate = Object.fromEntries(checks.map(check => [check.date, check.allocation]));
    }

    // Criar reservas pendentes; débito e confirmação são uma única transação.
    const externalRef = `tokens_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    try {
        const { regIds, assignedSlots: assignedSlotsTokens } = await createRegistrationsForEvent(
            eventType, datesToUse, teamsData, timesByDate, externalRef, 'pending', appliedScheduleCoupon, allocationByDate
        );
        const tokenPaymentResult = await payOrderWithTokens(externalRef, _capturedTokenCoupon?.code || null, finalPrice);

        // Coupon reporting must not delay an already committed payment.
        if (_capturedTokenCoupon) {
            void (async () => { try {
                const origPriceTokens = scheduleOriginalTotal || (_capturedTokenCoupon._origPrice || finalPrice);
                const discountAmtTokens = Math.max(0, origPriceTokens - finalPrice);
                const cfgTokensLabel = (scheduleConfig[eventType] || {}).label || eventType;
                await recordCouponUsage(
                    _capturedTokenCoupon.id,
                    _capturedTokenCoupon.code,
                    origPriceTokens,
                    discountAmtTokens,
                    'events',
                    externalRef,
                    { productId: eventType, name: cfgTokensLabel }
                );
            } catch (error) { console.warn('[Cupom tokens] Falha no relatório:', error?.code || error?.message); } })();
        }

        closeScheduleModal();

        // Invalidar cache de ocupação para que a barra atualize na próxima abertura
        Object.keys(scheduleCache).forEach(k => delete scheduleCache[k]);

        const cfgTokens = scheduleConfig[eventType] || {};
        const isLigaTokens = cfgTokens.isLiga || false;

        if (typeof showSlotConfirmationModal === 'function' && assignedSlotsTokens.length > 0) {
            // Access links load independently inside the confirmation modal.
            showSlotConfirmationModal(assignedSlotsTokens, cfgTokens.label || eventType, isLigaTokens, eventType, null, externalRef);
        } else {
            showSuccessToast('Pagamento com tokens confirmado! Verifique seus pedidos.', 'Sucesso');
        }
        showModoLigaSpecStatusToast(tokenPaymentResult?.modoLigaSpec);
    } catch (error) {
        showErrorToast(error.message || 'Não foi possível concluir. Confira Meus Pedidos antes de tentar novamente.', 'ERRO');
    }
}

async function useAssociationCreditsForEvent(eventType, totalReservations, teamsData, selectedTimes, datesToUse, availabilitySelection = null) {
    if (appliedScheduleCoupon) {
        showToast('warning', 'Remova o cupom antes de pagar com vagas de associado.', 'Cupom aplicado');
        return;
    }
    const modal = document.getElementById('scheduleModal');
    const adminEventId = modal?.dataset?.adminEventId || '';
    const eventLabel = scheduleConfig[adminEventId]?.label || '';
    const program = getAssociationPlanType(eventType, adminEventId, eventLabel);
    if (!program) {
        showToast('error', 'Este plano não pode ser usado neste evento.', 'Vagas indisponíveis');
        return;
    }
    const wallet = await getAssociationWallet(true);
    const available = Math.max(0, Math.floor(Number(wallet?.balances?.[program] || 0)));
    if (!Number.isInteger(totalReservations) || totalReservations < 1 || available < totalReservations) {
        showToast('error', `Você precisa de ${totalReservations} vaga${totalReservations === 1 ? '' : 's'} e tem ${available} disponível${available === 1 ? '' : 'is'}.`, 'Saldo insuficiente');
        return;
    }

    const timesByDate = {};
    selectedTimes.forEach(item => {
        if (!timesByDate[item.date]) timesByDate[item.date] = [];
        timesByDate[item.date].push(item.schedule);
    });
    let allocationByDate = availabilitySelection?.allocationByDate || null;
    const availabilityVerified = availabilitySelection?.eventType === eventType
        && availabilitySelection.numberOfTeams === teamsData.length
        && datesToUse.filter(date => (timesByDate[date] || []).length).every(date => allocationByDate?.[date])
        && datesToUse.every(date => (timesByDate[date] || []).every(schedule =>
            availabilitySelection.timesByDate?.[date]?.includes(schedule)));
    if (!availabilityVerified) {
        const checks = await Promise.all(datesToUse.filter(date => (timesByDate[date] || []).length)
            .map(async date => ({
                ...(await checkMultipleSlotAvailability(date, timesByDate[date], eventType, teamsData.length, teamsData)),
                date,
            })));
        for (const check of checks) {
            if (!check.available) {
                showErrorToast(check.message || 'Não foi possível confirmar as vagas agora.', 'EVENT_001');
                return;
            }
        }
        allocationByDate = Object.fromEntries(checks.map(check => [check.date, check.allocation]));
    }

    const externalRef = `association_credits_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    try {
        const { assignedSlots } = await createRegistrationsForEvent(
            eventType,
            datesToUse,
            teamsData,
            timesByDate,
            externalRef,
            'pending',
            null,
            allocationByDate,
        );
        const response = await authenticatedPaymentFetch('/.netlify/functions/pay-with-association-credits', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ external_reference: externalRef }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !['paid', 'already_paid'].includes(result.status)) {
            throw new Error(result.error || 'Não foi possível concluir a reserva com suas vagas de associado.');
        }

        window._associationWalletCache = null;
        Object.keys(scheduleCache).forEach(key => delete scheduleCache[key]);
        closeScheduleModal();
        const cfg = getActiveScheduleConfig(eventType) || {};
        if (typeof showSlotConfirmationModal === 'function' && assignedSlots.length) {
            showSlotConfirmationModal(
                assignedSlots,
                cfg.label || (program === 'modo-liga' ? 'Modo Liga' : 'Treino Freitas'),
                program === 'modo-liga',
                eventType,
                null,
                externalRef,
            );
        } else {
            showToast('success', 'Reserva confirmada com vagas do seu plano de associado.', 'Vagas utilizadas');
        }
        showModoLigaSpecStatusToast(result.modoLigaSpec);
    } catch (error) {
        showToast('error', error?.message || 'Não foi possível concluir com as vagas de associado.', 'Reserva não concluída', 9000);
    }
}

async function loadCampSemifinalLinksFromFirestore() {
    if (!window.firebaseDb) return {};
    if (campSemifinalLinksCache.data && (Date.now() - campSemifinalLinksCache.timestamp) < CAMP_SEMIFINAL_LINK_CACHE_TTL) {
        return campSemifinalLinksCache.data;
    }
    try {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDocs(collection(window.firebaseDb, 'camp_semifinal_links'));
        const data = {};
        snap.forEach(doc => { data[doc.id] = doc.data(); });
        campSemifinalLinksCache = { data, timestamp: Date.now() };
        return data;
    } catch (error) {
        
        return campSemifinalLinksCache.data || {};
    }
}

async function getCampSemifinalLinkByDate(date) {
    if (!date) return null;
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (!normalized || !CAMP_SEMIFINAL_DATES.includes(normalized)) return null;
    const map = await loadCampSemifinalLinksFromFirestore();
    const entry = map[normalized];
    return entry?.link || entry?.url || null;
}

// Função para obter link do WhatsApp dinamicamente
async function getWhatsAppLink(eventType, schedule = null, date = null) {
    // ID/senha agora são enviados direto no site — WhatsApp links não são mais usados
    return null;
    try { // eslint-disable-line no-unreachable
        const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        

        const whatsappLinksRef = collection(window.firebaseDb, 'whatsapp_links');
        // Aceitar `eventType` como string ou objeto (compatibilidade com chamadas que passam cfg)
        const rawTypeInput = (typeof eventType === 'object' && eventType !== null) ? (eventType.eventType || eventType.type || eventType.key || eventType.label || '') : eventType;
        // Normalizar parâmetros
        const normalizeType = (t) => String(t || '').toLowerCase().trim()
            .replace(/\s+/g, '-')
            .replace('xtreino-tokens', 'xtreino-tokens')
            .replace('xtreino-gratuito', 'xtreino-gratuito')
            .replace('modo-liga', 'modo-liga')
            .replace('camp', 'camp-freitas');
        const normalizeHour = (h) => {
            if (!h) return null;
            const s = String(h).toLowerCase().trim();
            const m = s.match(/(\d{1,2})/);
            return m ? `${parseInt(m[1], 10)}h` : s;
        };
        const type = normalizeType(rawTypeInput);
        const hour = normalizeHour(schedule);
        

        // Aliases para compatibilidade com cadastros antigos
        const typeAliases = Array.from(new Set([
            type,
            type.replace('semanal-freitas', 'semanal'),
            type.replace('semanal-freitas', 'semanal freitas'),
            type.replace('camp-freitas', 'camp'),
            type.replace('camp-freitas', 'camp freitas'),
        ])).filter(Boolean);
        

        const generalScheduleAliases = [null, '', 'geral', 'general', 'todos', 'all'];

        const normalizedDate = (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) ? date : null;
        if (type === 'camp-freitas' && normalizedDate && CAMP_SEMIFINAL_DATES.includes(normalizedDate)) {
            
            const semifinalLink = await getCampSemifinalLinkByDate(normalizedDate);
            if (semifinalLink) {
                
                return semifinalLink;
            }
        }

        // Primeiro, tentar encontrar link específico para o horário (testando aliases)
        if (hour) {
            
            for (const t of typeAliases) {
                const specificQuery = query(
                    whatsappLinksRef,
                    where('eventType', '==', t),
                    where('schedule', '==', hour),
                    where('status', '==', 'active')
                );
                const specificSnapshot = await getDocs(specificQuery);
                if (!specificSnapshot.empty) {
                    const link = specificSnapshot.docs[0].data().link;
                    
                    return link;
                }
            }
            
        }

        // Se não encontrou específico, buscar link geral para o evento
        
        for (const t of typeAliases) {
            for (const sched of generalScheduleAliases) {
                const generalQuery = query(
                    whatsappLinksRef,
                    where('eventType', '==', t),
                    where('schedule', '==', sched),
                    where('status', '==', 'active')
                );
                const generalSnapshot = await getDocs(generalQuery);
                if (!generalSnapshot.empty) {
                    const link = generalSnapshot.docs[0].data().link;
                    
                    return link;
                }
            }
        }

        

        // Fallback: apenas retornar string vazia com log
        return '';

    } catch (error) {
        
        
        return '';
    }
}

// Expor função globalmente
window.getWhatsAppLink = getWhatsAppLink;


async function createRegistrationsForEvent(eventType, datesToUse, teamsData, timesByDate, externalRef, status = 'pending', couponInfo = null, allocationByDate = null) {
    if (isModoLigaBooking() && !validateModoLigaSpecLogoSelections(teamsData)) {
        throw new Error('Selecione uma letra ou um avatar para cada logo enviada no Modo Liga.');
    }
    const cfg = getActiveScheduleConfig(eventType);
    const isSoloPlayerEvent = isSoloScheduleConfig(cfg);
    const isLiga = (cfg.modo || '').toUpperCase().includes('LIGA');
    const vagas = cfg.vagas || 0;
    const grupos = Math.max(1, cfg.grupos || 1);
    const regIds = [];
    const assignedSlots = [];
    const pendingWrites = [];
    const { collection, addDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    const requiredDates = datesToUse.filter(date => (timesByDate[date] || []).length > 0);
    if (!allocationByDate || requiredDates.some(date => !allocationByDate[date])) {
        const checks = await Promise.all(requiredDates.map(async date => ({
            ...(await checkMultipleSlotAvailability(
                date,
                timesByDate[date],
                eventType,
                teamsData.length,
                teamsData,
            )),
            date,
        })));
        for (const check of checks) {
            if (!check.available) {
                throw new Error(check.message || 'Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
            }
        }
        allocationByDate = Object.fromEntries(checks.map(check => [check.date, check.allocation]));
    }

    const _dupExistMap = {};
    const seenDuplicateSnapshots = new Set();
    for (const date of requiredDates) {
        const allocation = allocationByDate[date];
        if (!Array.isArray(allocation.duplicateCounts)
            || allocation.duplicateCounts.length !== teamsData.length) {
            throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
        }
        for (const schedule of timesByDate[date] || []) {
            const hourMatch = String(schedule).match(/(\d{1,2})(?:\s*h|\s*:|$)/i);
            const hourKey = hourMatch
                ? String(parseInt(hourMatch[1], 10)).padStart(2, '0')
                : null;
            if (hourKey == null) {
                throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
            }
            teamsData.forEach((team, index) => {
                const teamEmail = (team.email || '').trim().toLowerCase();
                const teamBase = (team.name || '').trim()
                    .replace(/\s+[B-Z]$/i, '')
                    .toLowerCase().replace(/\s+/g, ' ');
                if (!teamEmail || !teamBase) return;
                const normalizedHour = normalizeHour(schedule) || '';
                const key = `${teamBase}|${teamEmail}|${normalizedHour}`;
                const snapshotKey = `${date}|${key}`;
                if (seenDuplicateSnapshots.has(snapshotKey)) return;
                seenDuplicateSnapshots.add(snapshotKey);
                const duplicateCount = Number(allocation.duplicateCounts[index]?.[hourKey]);
                if (!Number.isInteger(duplicateCount) || duplicateCount < 0) {
                    throw new Error('Não foi possível confirmar as vagas agora. Nenhuma cobrança foi iniciada. Tente novamente.');
                }
                _dupExistMap[key] = (_dupExistMap[key] || 0) + duplicateCount;
            });
        }
    }
    // Contador em memória para esta compra (evita conflito quando múltiplas datas compradas de uma vez)
    const _dupBatchCount = {};

    // Preparar contagem de slots por horário
    const _sc = {};
    for (const _d of datesToUse) {
        for (const _t of (timesByDate[_d] || [])) {
            _sc[_t] = (_sc[_t] || 0) + teamsData.length;
        }
    }

    // Enviar as logos originais antes de alocar vagas ou gravar inscrições.
    const _logoMap = await (async () => {
        const _map = {};
        await Promise.all(teamsData.map(async team => {
            if (!isSoloPlayerEvent && team.logoBase64) {
                const url = await uploadTeamLogo(team.logoBase64, team.name, eventType);
                if (!url) throw new Error('Não foi possível salvar a logo original. Tente reenviar a imagem.');
                const thumb = await _resizeLogoBase64(team.logoBase64);
                _map[team.name] = { url, thumb };
            }
        }));
        return _map;
    })();
    const _slotAlloc = Object.keys(_sc).length > 0
        ? await allocateSlotsFromDB(eventType, _sc, datesToUse, allocationByDate)
        : {};

    const slotCount = {};
    for (const [_k, _v] of Object.entries(_slotAlloc)) slotCount[_k] = _v - 1;

    for (const d of datesToUse) {
        const times = timesByDate[d] || [];
        for (let schedule of times) {
            const hour = (schedule.split(' - ')[1] || '').trim();
            const normalizedHour = normalizeHour(hour);
            const price = getEventPrice(eventType, hour, d);
            const whatsappLink = null; // Private access is resolved only after server confirmation.

            for (let team of teamsData) {
                slotCount[schedule] = (slotCount[schedule] || 0) + 1;
                const slotNum = slotCount[schedule];
                const slotDisplay = computeSlotDisplay(slotNum, vagas, grupos, isLiga, eventType);

                // Sufixo automático: mesmo nome + mesmo e-mail + mesmo horário → B, C, D...
                // (times em horários DIFERENTES podem usar o mesmo nome sem sufixo)
                const _teamEmail = (team.email || '').trim().toLowerCase();
                const _teamBase = (team.name || '').trim()
                    .replace(/\s+[B-Z]$/i, '').toLowerCase().replace(/\s+/g, ' ');
                const _dupKey = `${_teamBase}|${_teamEmail}|${normalizedHour || ''}`;
                const _dupTotal = (_dupExistMap[_dupKey] || 0) + (_dupBatchCount[_dupKey] || 0);
                const finalTeamName = _dupTotal > 0
                    ? `${team.name.trim()} ${String.fromCharCode(65 + _dupTotal)}`
                    : team.name;
                _dupBatchCount[_dupKey] = (_dupBatchCount[_dupKey] || 0) + 1;

                const _logoData = _logoMap[team.name];
                const teamLogoUrl = isSoloPlayerEvent ? null : (_logoData?.url || _equipeAtual?.logoOriginalUrl || null);
                const teamLogoThumb = isSoloPlayerEvent ? null : (_logoData?.thumb || _equipeAtual?.logoUrl || null);

                const payload = {
                    userId: window.firebaseAuth.currentUser.uid,
                    teamName: finalTeamName,
                    teamLogoUrl: teamLogoUrl,
                    teamLogoThumb: teamLogoThumb,
                    teamLogoUploadedAtPurchase: Boolean(_logoData?.url),
                    teamId: _equipeAtual?.id || null,
                    ...(isModoLigaBooking() && team.logoBase64
                        ? { modoLigaSpecLogoUploaded: true }
                        : {}),
                    ...(isModoLigaBooking() && team.logoBase64 && team.modoLigaSpecLetter
                        ? { modoLigaSpecLetter: team.modoLigaSpecLetter }
                        : {}),
                    ...(isModoLigaBooking() && team.modoLigaSpecAvatar
                        ? { modoLigaSpecAvatar: team.modoLigaSpecAvatar }
                        : {}),
                    membrosUids: _equipeAtual?.membrosUids || null,
                    leaderName: window.currentUserProfile?.name || team.name,
                    email: team.email,
                    phone: team.phone,
                    schedule: schedule,
                    date: d,
                    eventType: eventType,
                    ...getActiveEventRegistrationMetadata(),
                    title: isLiga ? `${cfg.label} - ${schedule}` : `${cfg.label} - ${slotDisplay || schedule}`,
                    price: price,
                    slot: slotNum,
                    slotNumber: slotNum,
                    slotDisplay: slotDisplay,
                    status: status,
                    createdAt: serverTimestamp(),
                    external_reference: externalRef,
                    groupLink: whatsappLink || null,
                    whatsappLink: whatsappLink || null,
                    hour: normalizedHour || null,
                    affiliateCode: getActiveAffiliateCode(couponInfo?.affiliateId || null),
                    // Dados de pagamento são gravados somente pelo servidor.
                };
                assignedSlots.push({
                    team: finalTeamName,
                    slot: slotDisplay,
                    schedule,
                    isLiga,
                    modoLigaSpecLetter: team.modoLigaSpecLetter || '',
                    modoLigaSpecAvatar: team.modoLigaSpecAvatar || '',
                    teamLogoUrl: _logoData?.url || null,
                    teamLogoUploadedAtPurchase: Boolean(_logoData?.url),
                });
                pendingWrites.push({ payload, affiliate: {
                    amount: price,
                    title: `${cfg.label} - ${schedule}`,
                    customer: team.email,
                    customerName: team.name
                } });
            }
        }
    }
    // Persist every pending reservation before requesting any debit.
    const refs = await Promise.all(pendingWrites.map(({ payload }) =>
        addDoc(collection(window.firebaseDb, 'registrations'), payload)));
    refs.forEach((ref, index) => {
        regIds.push(ref.id);
        assignedSlots[index].regId = ref.id;
    });
    return { regIds, assignedSlots };
}

// --- Edição de Perfil ---
function loadProfileData() {
    const p = window.currentUserProfile || {};
    document.getElementById('profileName').value = p.name || '';
    document.getElementById('profileEmail').value = p.email || '';
    document.getElementById('profilePhone').value = p.phone || '';
    document.getElementById('profileNickname').value = p.nickname || '';
    document.getElementById('profileTeam').value = p.teamName || '';
    document.getElementById('profileAge').value = p.age || '';
    document.getElementById('profileRole').value = p.role || 'Vendedor';
    document.getElementById('profileLevel').value = p.level || 'Associado Treino';
}

function updateProfile(event) {
    event.preventDefault();

    const profile = {
        ...window.currentUserProfile,
        name: document.getElementById('profileName').value.trim(),
        email: document.getElementById('profileEmail').value.trim(),
        phone: document.getElementById('profilePhone').value.trim(),
        nickname: document.getElementById('profileNickname').value.trim(),
        teamName: document.getElementById('profileTeam').value.trim(),
        age: document.getElementById('profileAge').value.trim()
        // role e level não são editáveis pelo usuário
    };

    // Validar campos obrigatórios
    if (!profile.name || !profile.email) {
        alert('Nome e email são obrigatórios.');
        return;
    }

    // Validações adicionais
    if (!validateEmail(profile.email)) {
        alert('Email inválido.');
        return;
    }
    if (profile.phone && !validatePhone(profile.phone)) {
        alert('Telefone inválido. Use o formato (11) 99999-9999');
        return;
    }
    if (profile.age && !validateAge(profile.age)) {
        alert('Idade deve ser entre 12 e 100 anos');
        return;
    }

    // Salvar no localStorage primeiro (sempre funciona)
    if (window.firebaseAuth?.currentUser) {
        localStorage.setItem(`userProfile_${window.firebaseAuth.currentUser.uid}`, JSON.stringify(profile));
    }

    // Tenta salvar no Firestore (pode falhar se offline)
    try {
        if (window.firebaseReady && window.firebaseAuth?.currentUser) {
            import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js')
                .then(({ doc, setDoc, collection }) => {
                    const ref = doc(collection(window.firebaseDb, 'users'), window.firebaseAuth.currentUser.uid);
                    return setDoc(ref, profile, { merge: true });
                })
                .then(() => {
                    
                })
                .catch((e) => {
                    
                });
        }
    } catch (e) {
        
    }

    // Atualizar perfil local
    window.currentUserProfile = profile;

    alert('Perfil atualizado com sucesso!');
}

// Top alert control (example trigger)
window.addEventListener('load', () => {
    const alertBar = document.getElementById('topAlert');
    if (!alertBar) return;
    // Lê configuração do Firestore: collection 'config', doc 'topAlert'
    (async () => {
        try {
            if (!window.firebaseReady) { alertBar.classList.add('hidden'); return; }
            const { doc, getDoc, collection, onSnapshot } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ref = doc(collection(window.firebaseDb, 'config'), 'topAlert');
            const apply = (data) => {
                const enabled = !!data?.enabled;
                const text = data?.text || '';
                if (enabled && text) {
                    alertBar.innerHTML = text;
                    alertBar.classList.remove('hidden');
                } else {
                    alertBar.classList.add('hidden');
                }
            };
            try {
                const snap = await getDoc(ref);
                if (snap.exists()) apply(snap.data()); else alertBar.classList.add('hidden');
            } catch (_) { alertBar.classList.add('hidden'); }
            try {
                onSnapshot(ref, (snap) => { if (snap.exists()) apply(snap.data()); });
            } catch (_) { }
        } catch (_) { /* fallback: manter oculto */ }
    })();
});

// Back to top logic
const backBtn = document.getElementById('backToTop');
if (backBtn) {
    window.addEventListener('scroll', () => {
        if (window.scrollY > 400) backBtn.classList.remove('hidden');
        else backBtn.classList.add('hidden');
    });
    backBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

// Mobile menu expandido - aparece ao rolar para baixo
let lastScrollY = 0;
const mobileMenuExpanded = document.getElementById('mobileMenuExpanded');
if (mobileMenuExpanded) {
    window.addEventListener('scroll', () => {
        const currentScrollY = window.scrollY;

        // Mostrar menu expandido quando rolar para baixo (scroll > 50px)
        if (currentScrollY > 50) {
            mobileMenuExpanded.classList.remove('hidden');
        } else {
            mobileMenuExpanded.classList.add('hidden');
        }

        lastScrollY = currentScrollY;
    }, { passive: true });
}

function maybeClearMobileModalState() {
    const anyOpen = [
        document.getElementById('loginModal'),
        document.getElementById('purchaseModal'),
        document.getElementById('clientAreaModal'),
        document.getElementById('tokensModal'),
        document.getElementById('freeWhatsModal'),
        document.getElementById('scheduleModal')
    ].some(el => el && !el.classList.contains('hidden'));
    if (!anyOpen) document.body.classList.remove('modal-open-mobile');
}

// Expor função de cupom globalmente
// Aplicar cupom no modal de agendamento
async function applyScheduleCoupon() {
    const couponCode = document.getElementById('schedCouponCodeInput')?.value?.trim().toUpperCase();
    const messageDiv = document.getElementById('schedCouponMessage');

    if (!couponCode) {
        showScheduleCouponMessage('Digite um código de cupom', 'error');
        return;
    }

    if (appliedScheduleCoupon) {
        showScheduleCouponMessage('Já existe um cupom aplicado. Remova-o antes de aplicar outro.', 'error');
        return;
    }

    if (!scheduleOriginalTotal || scheduleOriginalTotal <= 0) {
        // Para produtos da loja (sem horário), usar o preço do produto como total
        const modal = document.getElementById('scheduleModal');
        const rawType = modal?.dataset?.eventType || '';
        const cfgCheck = scheduleConfig[rawType] || {};
        if (cfgCheck.isProduct === true && cfgCheck.price > 0) {
            scheduleOriginalTotal = cfgCheck.price;
        } else {
            showScheduleCouponMessage('Selecione ao menos um horário antes de aplicar o cupom.', 'error');
            return;
        }
    }

    try {
        // Aguardar Firebase ficar pronto
        const fbReady = await waitForFirebase(8000);
        if (!fbReady || !window.firebaseDb) {
            showScheduleCouponMessage('Erro de conexão. Recarregue a página e tente novamente.', 'error');
            return;
        }

        // Importar Firebase
        const { collection, getDocs, query, where, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Buscar cupom no Firestore
        const couponsRef = collection(window.firebaseDb, 'coupons');
        const q = query(couponsRef, where('code', '==', couponCode), limit(1));
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
            showScheduleCouponMessage('Cupom não encontrado', 'error');
            return;
        }

        const couponDoc = snapshot.docs[0];
        const coupon = { id: couponDoc.id, ...couponDoc.data() };

        // Validar cupom para eventos
        const validation = validateScheduleCoupon(coupon);
        if (!validation.valid) {
            showScheduleCouponMessage(validation.message, 'error');
            return;
        }

        // Aplicar cupom
        appliedScheduleCoupon = coupon;
        updateSchedulePriceWithCoupon();
        showScheduleCouponMessage(`Cupom aplicado! Desconto: ${getDiscountText(coupon)}`, 'success');
        updateScheduleCouponUI();

        

    } catch (error) {
        
        showScheduleCouponMessage('Erro ao validar cupom. Tente novamente.', 'error');
    }
}

// Validar cupom para eventos
function validateScheduleCoupon(coupon) {
    // Verificar se está ativo
    if (!coupon.isActive) {
        return { valid: false, message: 'Cupom inativo' };
    }

    // Verificar data de expiração
    if (coupon.expirationDate) {
        const expirationDate = coupon.expirationDate.toDate ? coupon.expirationDate.toDate() : new Date(coupon.expirationDate);
        if (expirationDate < new Date()) {
            return { valid: false, message: 'Cupom expirado' };
        }
    }

    // Verificar se o cupom pode ser usado em eventos
    if (coupon.usageType === 'store') {
        return { valid: false, message: 'Cupom válido apenas para loja virtual' };
    }

    return { valid: true };
}

// Obter total atual do agendamento
function getCurrentScheduleTotal() {
    const totalElement = document.getElementById('totalPrice');
    if (!totalElement) return 0;

    const totalText = totalElement.textContent.replace('R$ ', '').replace(',', '.');
    return parseFloat(totalText) || 0;
}

// Atualizar preço do agendamento com cupom
function updateSchedulePriceWithCoupon() {
    if (!appliedScheduleCoupon) return;

    const totalElement = document.getElementById('totalPrice');
    if (!totalElement) return;

    const baseTotal = Number(scheduleOriginalTotal || 0);
    if (!baseTotal || baseTotal <= 0) return;

    let discountAmount = 0;
    if (appliedScheduleCoupon.discountType === 'percentage') {
        discountAmount = baseTotal * (appliedScheduleCoupon.discountValue / 100);
    } else {
        discountAmount = appliedScheduleCoupon.discountValue;
    }

    discountAmount = Math.min(discountAmount, baseTotal);
    const finalTotal = Math.max(0, baseTotal - discountAmount);

    // Mostrar preço original riscado + desconto + preço final
    const parent = totalElement.parentElement;
    if (parent) {
        // Remover linha de desconto anterior se existir
        const prev = parent.querySelector('#schedDiscountLine');
        if (prev) prev.remove();
        const origLine = document.createElement('div');
        origLine.id = 'schedDiscountLine';
        origLine.className = 'flex justify-between items-center text-sm text-gray-500 mb-1';
        origLine.innerHTML = `
            <span>Subtotal:</span>
            <span class="line-through">R$ ${baseTotal.toFixed(2).replace('.', ',')}</span>
        `;
        parent.insertBefore(origLine, totalElement.parentElement.querySelector('.flex.justify-between.items-center:last-child') || totalElement);
        // Adicionar linha de desconto
        const discLine = document.createElement('div');
        discLine.id = 'schedDiscountValue';
        discLine.className = 'flex justify-between items-center text-sm text-green-600 mb-2';
        const discLabel = appliedScheduleCoupon.discountType === 'percentage'
            ? `Desconto (${appliedScheduleCoupon.discountValue}%)`
            : `Desconto (${appliedScheduleCoupon.code})`;
        discLine.innerHTML = `<span>${discLabel}:</span><span>- R$ ${discountAmount.toFixed(2).replace('.', ',')}</span>`;
        // Verificar se já existe e remover antes de inserir
        const prevDisc = parent.querySelector('#schedDiscountValue');
        if (prevDisc) prevDisc.remove();
        parent.insertBefore(discLine, parent.querySelector('.flex.justify-between.items-center:last-child') || totalElement);
    }

    totalElement.textContent = `R$ ${finalTotal.toFixed(2).replace('.', ',')}`;
    totalElement.classList.add('text-green-700');
}

function removeScheduleCoupon() {
    if (!appliedScheduleCoupon) return;
    const removedCode = appliedScheduleCoupon.code;
    appliedScheduleCoupon = null;
    const totalElement = document.getElementById('totalPrice');
    if (totalElement) {
        const base = Number(scheduleOriginalTotal || 0);
        totalElement.textContent = `R$ ${base.toFixed(2).replace('.', ',')}`;
        totalElement.classList.remove('text-green-700');
        // Remover linhas de desconto inseridas ao aplicar o cupom
        const parent = totalElement.parentElement;
        if (parent) {
            const dl = parent.querySelector('#schedDiscountLine');
            const dv = parent.querySelector('#schedDiscountValue');
            if (dl) dl.remove();
            if (dv) dv.remove();
        }
    }
    updateScheduleCouponUI();
    showScheduleCouponMessage(`Cupom "${removedCode}" removido`, 'success');
}

function updateScheduleCouponUI() {
    const input = document.getElementById('schedCouponCodeInput');
    const applyBtn = document.getElementById('applyScheduleCouponBtn');
    const removeBtn = document.getElementById('removeScheduleCouponBtn');
    if (!input || !applyBtn || !removeBtn) return;

    if (appliedScheduleCoupon) {
        input.value = appliedScheduleCoupon.code;
        input.disabled = true;
        applyBtn.disabled = true;
        applyBtn.textContent = 'Aplicado';
        applyBtn.classList.add('opacity-60', 'cursor-not-allowed');
        removeBtn.classList.remove('hidden');
    } else {
        input.disabled = false;
        applyBtn.disabled = false;
        applyBtn.textContent = 'Aplicar';
        applyBtn.classList.remove('opacity-60', 'cursor-not-allowed');
        removeBtn.classList.add('hidden');
        input.value = '';
    }
}

// Mostrar mensagem de cupom no agendamento
function showScheduleCouponMessage(message, type) {
    const messageDiv = document.getElementById('schedCouponMessage');
    messageDiv.textContent = message;
    messageDiv.className = `text-sm ${type === 'success' ? 'text-green-600' : 'text-red-600'}`;
    messageDiv.classList.remove('hidden');

    setTimeout(() => {
        messageDiv.classList.add('hidden');
    }, 3000);
}

// Registrar uso de cupom
async function recordCouponUsage(couponId, couponCode, orderValue, discountAmount, context, orderId, productInfo = null) {
    try {
        const { collection, addDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Sanitizar: undefined → null (Firestore ignora undefined silenciosamente)
        const _s = v => (v === undefined ? null : v);

        const usageData = {
            couponId: _s(couponId),
            couponCode: _s(couponCode),
            customerEmail: window.currentUser?.email || window.firebaseAuth?.currentUser?.email || 'guest',
            customerName: window.currentUser?.displayName || window.firebaseAuth?.currentUser?.displayName || 'Cliente',
            orderValue: Number(orderValue) || 0,
            discountAmount: Number(discountAmount) || 0,
            finalValue: (Number(orderValue) || 0) - (Number(discountAmount) || 0),
            context: _s(context),
            orderId: _s(orderId),
            usedAt: new Date(),
            userId: _s(window.currentUser?.uid || window.firebaseAuth?.currentUser?.uid),
            // Informações do produto
            productId: _s(productInfo?.productId || productInfo?.id),
            productName: _s(productInfo?.name || productInfo?.title || productInfo?.item),
            discountPercentage: (Number(orderValue) > 0 ? ((Number(discountAmount) / Number(orderValue)) * 100).toFixed(2) : '0.00')
        };

        await addDoc(collection(window.firebaseDb, 'couponUsage'), usageData);

        // Atualizar contador de uso do cupom
        await updateCouponUsageCount(couponId);

        
    } catch (error) {
        
    }
}

// Atualizar contador de uso do cupom
async function updateCouponUsageCount(couponId) {
    try {
        const { doc, updateDoc, increment } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        const couponRef = doc(window.firebaseDb, 'coupons', couponId);
        await updateDoc(couponRef, {
            usageCount: increment(1)
        });

        
    } catch (error) {
        
    }
}

function setImageProducts(productId, product){
    if (imgMap[productId]) {               
            imgMap[productId].image = product.image;             
            
    } else {        
        imgMap[productId] = {                   
            image: product.image
        };
    }
    
}


function setScheduleConfig(productId, product) {
    const base = {
        label: product.name,
        price: Number(product.price) || 0,
        isProduct: true,
        description: product.description,
        details: product.details,
        benefits: product.benefits,
        image: product.image,
        category: product.category,
        downloadLink: product.downloadLink,
        downloadLinks: product.downloadLinks || {},
        priceOptions: Array.isArray(product.priceOptions)
            ? product.priceOptions
            : (scheduleConfig[productId]?.priceOptions || [])
    };
    if (scheduleConfig[productId]) {
        scheduleConfig[productId] = { ...scheduleConfig[productId], ...base,
            label: product.name || scheduleConfig[productId].label,
            price: Number(product.price) || scheduleConfig[productId].price
        };
    } else {
        scheduleConfig[productId] = base;
    }
}

function setProducts(productId, product) {
    const base = {
        name: product.name,
        price: Number(product.price) || 0,
        isProduct: true,
        description: product.description,
        details: product.details,
        benefits: product.benefits,
        image: product.image,
        category: product.category,
        downloadLink: product.downloadLink,
        priceOptions: Array.isArray(product.priceOptions)
            ? product.priceOptions
            : (products[productId]?.priceOptions || [])
    };
    if (products[productId]) {
        products[productId] = { ...products[productId], ...base,
            name: product.name || products[productId].name,
            price: Number(product.price) || products[productId].price
        };
    } else {
        products[productId] = base;
    }
}

async function loadProductsFromFirestore() {
    try {
        if (!window.firebaseDb) {
            
            return;
        }

        const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const productsRef = collection(window.firebaseDb, 'products');
        // Busca apenas produtos ativos (campo active = true)
        const q = query(productsRef, where('active', '==', true));
        const snapshot = await getDocs(q);

        const container = document.getElementById('productsContainer');
        if (!container) return;

        if (snapshot.empty) {
            container.innerHTML = '<p class="col-span-full text-center text-gray-500">Nenhum produto disponível no momento.</p>';
            return;
        }

        const normalizeProductOrderText = value => String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
        const getProductDisplayRank = (productId, product) => {
            const id = normalizeProductOrderText(productId);
            const name = normalizeProductOrderText(product.name || product.label);
            const category = normalizeProductOrderText(product.category);
            const searchable = `${id} ${name} ${category}`;
            if (searchable.includes('sensibilidade')) return 0;
            if (searchable.includes('passe') || searchable.includes('booyah')) return 1;
            if (searchable.includes('imagem') || searchable.includes('aerea')) return 2;
            if (searchable.includes('planilha')) return 3;
            if (searchable.includes('camisa') || searchable.includes('manto org')) return 4;
            return 5;
        };
        const orderedProducts = snapshot.docs
            .map((doc, originalIndex) => {
                const product = doc.data();
                return {
                    doc,
                    product,
                    originalIndex,
                    rank: getProductDisplayRank(doc.id, product)
                };
            })
            .sort((a, b) => a.rank - b.rank || a.originalIndex - b.originalIndex);

        let html = '';
        orderedProducts.forEach(({ doc, product }) => {
            const productId = doc.id;
 
            setScheduleConfig(productId, product);
            setProducts(productId, product);

            // Define badge (destaque) se existir
            let badgeHtml = '';
            if (product.badge) {
                const badgeColor = product.badgeColor || 'bg-yellow-400 text-black';
                badgeHtml = `<div class="absolute top-4 right-4 ${badgeColor} text-xs font-bold px-2 py-1 rounded">${product.badge}</div>`;
            }

            // Define ícone/indicador de categoria
            const catVal = (product.category || '').toLowerCase();
            const catLabel = catVal === 'fisico' || catVal === 'physical' ? 'Físico'
                : catVal === 'servico' || catVal === 'service' ? 'Serviço'
                : 'Digital';
            const categoryIcon = `<span class="text-sm text-gray-500">${catLabel}</span>`;

            // Imagem (usa imagem padrão se não houver)
            const imageUrl = product.image || 'assets/images/Logo - Xtreino Freitas.png';

            // Preço seguro
            const priceNum = Number(product.price) || 0;

            // Descrição completa — só exibida quando o cliente clicar em "Ver detalhes"
            const fullDesc = (product.description || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
            const detailsBtn = fullDesc ? `
                <button onclick="toggleProductDesc('${productId}',this)"
                    style="display:inline-flex;align-items:center;gap:5px;color:#16a34a;font-size:0.82rem;font-weight:600;cursor:pointer;background:none;border:1px solid #16a34a;border-radius:6px;padding:4px 10px;margin-bottom:10px;outline:none;">
                    <i class="fas fa-chevron-down" style="font-size:10px"></i> Ver detalhes
                </button>
                <div id="pdesc_${productId}" style="display:none;margin-bottom:10px;">
                    <div style="font-size:0.82rem;color:#374151;white-space:pre-wrap;line-height:1.55;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">${fullDesc}</div>
                </div>` : '';

            html += `
                <div class="product-card relative">
                    ${badgeHtml}
                    <div class="product-media">
                        <img src="${imageUrl}" alt="${product.name}" loading="eager">
                    </div>
                    <div class="product-title">${product.name}</div>
                    <div class="product-meta flex justify-between items-center mb-2">
                        <span class="text-2xl font-bold text-blue-matte">R$ ${priceNum.toFixed(2)}</span>
                        ${categoryIcon}
                    </div>
                    ${detailsBtn}
                    <button onclick="openScheduleModal('${productId}')" class="w-full btn-primary py-2 rounded-lg font-semibold transition-colors">
                        COMPRAR
                    </button>
                </div>
            `;
        });

        container.innerHTML = html;

        // Reaplica animações se necessário
        if (typeof reinitAnimations === 'function') {
            reinitAnimations(container);
        }

    } catch (error) {
        const container = document.getElementById('productsContainer');
        if (!container) return;
        const isPermission = error && (error.code === 'permission-denied' ||
            (error.message || '').toLowerCase().includes('permission'));
        if (isPermission) {
            // Regra do Firestore ainda não publicada ou token expirado — tentar de novo em 3s
            setTimeout(() => {
                const pc = document.getElementById('productsContainer');
                if (pc && (pc.children.length === 0 || pc.querySelector('.text-red-500'))) {
                    loadProductsFromFirestore();
                }
            }, 3000);
            container.innerHTML = '<p class="col-span-full text-center text-gray-400">Carregando produtos...</p>';
        } else {
            container.innerHTML = '<p class="col-span-full text-center text-red-500">Erro ao carregar produtos. Tente novamente mais tarde.</p>';
        }
    }
}

// Alternar exibição da descrição nos cards da loja
function toggleProductDesc(productId, btn) {
    const desc = document.getElementById('pdesc_' + productId);
    if (!desc) return;
    const isOpen = desc.style.display !== 'none';
    desc.style.display = isOpen ? 'none' : 'block';
    btn.innerHTML = isOpen
        ? '<i class="fas fa-chevron-down" style="font-size:10px"></i> Ver detalhes'
        : '<i class="fas fa-chevron-up" style="font-size:10px"></i> Ocultar detalhes';
}
window.toggleProductDesc = toggleProductDesc;

window.applyCoupon = applyCoupon;
window.applyScheduleCoupon = applyScheduleCoupon;
window.removeScheduleCoupon = removeScheduleCoupon;
window.recordCouponUsage = recordCouponUsage;
window.openScheduleModal = openScheduleModal;
window.openLoginModal = openLoginModal;
window.closeLoginModal = closeLoginModal;
window.openPurchaseModal = openPurchaseModal;
window.closePurchaseModal = closePurchaseModal;
//window.openTokensModal = openTokensModal;
window.closeTokensModal = closeTokensModal;
window.openFreeWhatsModal = openFreeWhatsModal;
window.closeFreeWhatsModal = closeFreeWhatsModal;
window.processSuccessfulPayment = processSuccessfulPayment;
window.getActiveAffiliateCode = getActiveAffiliateCode;

// Mapa de eventType → URL limpa do evento
const EVENT_URL_MAP = {
    'xtreino-tokens':  '/treinofreitas',
    'modo-liga':       '/modoliga',
    'semanal-freitas': '/semanal',
    'camp-freitas':    '/campeonato',
    'acesso':          '/acesso',
};
function _eventoUrl(eventType, docId, eventData) {
    if (String(docId || '') === FREE_TRAINING_TEAM_EVENT_ID) return '/gratuito';
    const urlSlug = String(eventData?.urlSlug || '').trim();
    if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(urlSlug)) return '/' + encodeURIComponent(urlSlug);
    // Eventos dinâmicos sempre usam seu documento exato, evitando abrir outro evento do mesmo tipo.
    if (docId) return 'evento.html?id=' + encodeURIComponent(docId);
    // Eventos estáticos: usar URL limpa do mapa
    if (EVENT_URL_MAP[eventType]) return EVENT_URL_MAP[eventType];
    // Fallback legacy
    return 'evento.html?event=' + encodeURIComponent(eventType || '');
}

// ==================== EVENTOS DINÂMICOS (adminEvents) ====================

const FREE_TRAINING_TEAM_EVENT_ID = 'VZ12DUp0bGGrr9VX9Lsp';
const FREE_TRAINING_TEAM_MIN_MEMBERS = 4;
const FREE_TRAINING_TEAM_MAX_MEMBERS = 8;

function isFreeTrainingTeamEvent(eventId, eventData = {}) {
    const hasPrice = Object.prototype.hasOwnProperty.call(eventData, 'price')
        || Object.prototype.hasOwnProperty.call(eventData, 'preco');
    const configuredPrice = eventData.price ?? eventData.preco;
    const isFree = eventData.isFree === true
        || eventData.entrada === 'GRÁTIS'
        || (hasPrice && Number(configuredPrice) === 0);
    return String(eventId || '') === FREE_TRAINING_TEAM_EVENT_ID && isFree;
}

function openFreeTrainingInviteWhenReady(adminEventId, inviteCode, attempt = 0) {
    const eventConfig = scheduleConfig[adminEventId];
    if (eventConfig) {
        if (isFreeTrainingTeamEvent(adminEventId, eventConfig)) {
            window.abrirModalEquipe?.(adminEventId, inviteCode);
        } else {
            window._pendingFreeTrainingTeamInvite = null;
            try { sessionStorage.removeItem('_pendingFreeTrainingTeamInvite'); } catch (_) {}
            showToast('error', 'Este evento não está disponível para inscrição gratuita por equipe.');
        }
        return;
    }
    if (attempt >= 60) {
        window._pendingFreeTrainingTeamInvite = null;
        try { sessionStorage.removeItem('_pendingFreeTrainingTeamInvite'); } catch (_) {}
        showToast('error', 'Não foi possível carregar o evento do convite. Atualize a página e tente novamente.');
        return;
    }
    setTimeout(() => openFreeTrainingInviteWhenReady(adminEventId, inviteCode, attempt + 1), 250);
}

async function loadDynamicEvents() {
    const grid = document.getElementById('dynamicEventsGrid');
    const fallback = document.getElementById('staticEventsGrid');
    if (!grid) return;

    const waitForFirebase = () => new Promise(resolve => {
        if (window.firebaseDb) { resolve(); return; }
        const t = setInterval(() => { if (window.firebaseDb) { clearInterval(t); resolve(); } }, 200);
        setTimeout(() => { clearInterval(t); resolve(); }, 8000);
    });
    await waitForFirebase();

    if (!window.firebaseDb) {
        grid.classList.add('hidden');
        if (fallback) { fallback.classList.remove('hidden'); fallback.classList.add('grid'); }
        return;
    }

    try {
        const { collection, query, where, getDocs, orderBy } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const colRef = collection(window.firebaseDb, 'adminEvents');
        let snap;
        snap = await getDocs(query(colRef, where('status', 'in', ['Aberto', 'Em breve'])));

        if (snap.empty) {
            grid.classList.add('hidden');
            if (fallback) { fallback.classList.remove('hidden'); fallback.classList.add('grid'); }
            return;
        }

        const placeholderImg = 'assets/images/events/CAMP.jpeg';
        const categoryLabels = { camp: 'CAMP', xtreino: 'XTREINO', diario: 'DIÁRIO' };

        // Modo Liga aparece primeiro na vitrine; os demais mantêm a ordem do painel.
        const docsSorted = [...snap.docs].sort((a, b) => {
            const eventDataA = a.data();
            const eventDataB = b.data();
            const isModoLiga = ev => [ev.eventType, ev.name]
                .some(value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').includes('modo liga'));
            const modoLigaPriority = Number(isModoLiga(eventDataB)) - Number(isModoLiga(eventDataA));
            if (modoLigaPriority !== 0) return modoLigaPriority;

            const oa = eventDataA.ordem != null ? eventDataA.ordem : 9999;
            const ob = eventDataB.ordem != null ? eventDataB.ordem : 9999;
            if (oa !== ob) return oa - ob;
            const ca = eventDataA.createdAt || '';
            const cb = eventDataB.createdAt || '';
            return cb > ca ? 1 : cb < ca ? -1 : 0;
        });

        const cards = docsSorted.map(d => {
            const ev = d.data();
            const isSeason7 = isCampSeason7Name(ev.name);
            const isSeason8 = isCampSeason8Name(ev.name) || ev.urlSlug === 'camp-s8';
            const displayName = isSeason7 ? campSeason7ModalLabel(ev.name) : (ev.name || 'Evento');
            const associationPlanType = getAssociationPlanType(ev.eventType, d.id, ev.name);
            const associationPlansButton = associationPlanType
                ? `<button type="button" onclick="openAssociationPlansModal('${associationPlanType}')" class="w-full flex items-center justify-center gap-2 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 py-2 rounded-lg font-semibold text-sm transition-colors">
                    <i class="fas fa-crown" aria-hidden="true"></i>Ver planos de associado
                </button>`
                : '';
            const _isFreeEv = !ev.preco || ev.entrada === 'GRÁTIS' || Number(ev.preco) === 0;
            // A inscrição com equipe de 4 a 8 jogadores vale somente para este evento grátis.
            const _isFreeTeamSignup = isFreeTrainingTeamEvent(d.id, ev);
            const _isLegacyFreeTeamEvent = !_isFreeTeamSignup && ev.eventType === 'xtreino-tokens' && _isFreeEv;
            const _isEquipeEvent = _isFreeTeamSignup || _isLegacyFreeTeamEvent;
            scheduleConfig[d.id] = {
                label: displayName,
                price: Number(ev.preco) || 0,
                payWithToken: ev.entrada === 'TOKENS',
                vagas: Number(ev.vagas) || 0,
                grupos: Number(ev.grupos) || 0,
                isFree: _isFreeEv,
                modo: (ev.modo || '').toUpperCase(),
                category: ev.category || '',
                regras: ev.regras || '',
                eventType: ev.eventType || '',
                urlSlug: ev.urlSlug || '',
                adminEventId: d.id,
                dateScopedEventLinks: isSeason7 || isSeason8,
                ...(isSeason7 ? { startDate: CAMP_SEASON_7_RESERVATION_START_DATE } : {}),
                ...(isSeason8 ? { startDate: CAMP_SEASON_8_START_DATE } : {}),
                slots: ['14h','15h','16h','17h','18h','19h','20h','21h','22h','23h'],
            };
            // Alias pelo tipo canônico para que overrides de schedule_overrides batem corretamente
            if (ev.eventType && ev.eventType !== d.id) {
                scheduleConfig[ev.eventType] = scheduleConfig[d.id];
            }
            const imgSrc = ev.imageUrl || placeholderImg;
            const preco = ev.preco ? `R$ ${Number(ev.preco).toFixed(2)}` : 'GRÁTIS';
            const catLabel = categoryLabels[ev.category] || ev.category || '';
            const descLines = ev.descricao ? ev.descricao.split('\n').slice(0, 3).map(l => `<div>${l}</div>`).join('') : '';
            const formatoStr = (ev.formato || '').toUpperCase();
            const modoStr = (ev.modo || '').toUpperCase();
            const tipoStr = (ev.tipo || '').toUpperCase();
            const _isEmBreve = ev.status === 'Em breve';
            const btnLabel = _isEquipeEvent ? 'INSCREVER TIME' : (ev.entrada === 'PAGO' && ev.preco ? `INSCREVER — ${preco}` : 'RESERVAR VAGA');
            const evTypeParaModal = ev.eventType || d.id;
            const btnOnclick = _isFreeTeamSignup
                ? `abrirModalEquipe('${d.id}')`
                : _isLegacyFreeTeamEvent
                    ? `abrirModalEquipe('${evTypeParaModal}')`
                : `openScheduleModal('${evTypeParaModal}', { adminEventId: '${d.id}' })`;
            const hasRegras = !!(ev.regras && ev.regras.trim());
            const btnHtml = _isEmBreve
                ? `<div class="flex flex-col gap-2">
                    <button disabled class="w-full py-2 rounded-lg font-semibold bg-gray-300 text-gray-500 cursor-not-allowed">EM BREVE</button>
                    <div class="flex gap-2">
                        <a href="${_eventoUrl(ev.eventType, d.id, ev)}" class="flex-1 text-center border border-gray-300 text-gray-400 py-2 rounded-lg font-semibold text-sm block pointer-events-none opacity-50">
                            <i class="fas fa-info-circle mr-1"></i>Ver Detalhes
                        </a>
                    </div>
                    ${associationPlansButton}
                </div>`
                : `<div class="flex flex-col gap-2">
                <button onclick="${btnOnclick}" class="w-full btn-primary py-2 rounded-lg font-semibold">${btnLabel}</button>
                <div class="flex gap-2">
                    <a href="${_eventoUrl(ev.eventType, d.id, ev)}" class="flex-1 text-center border border-gray-300 hover:border-orange-400 text-gray-600 hover:text-orange-600 py-2 rounded-lg font-semibold text-sm transition-colors block">
                        <i class="fas fa-info-circle mr-1"></i>Ver Detalhes
                    </a>
                    ${hasRegras ? `<button onclick="openEventRulesModal('${d.id}')" class="flex-1 border border-cyan-300 hover:border-cyan-500 text-cyan-700 hover:text-cyan-900 py-2 rounded-lg font-semibold text-sm transition-colors">
                        <i class="fas fa-scroll mr-1"></i>Ver Regras
                    </button>` : ''}
                </div>
                ${associationPlansButton}
            </div>`;

            const quedasStr = ev.quedas ? `${ev.quedas}x` : null;
            const mapasList = Array.isArray(ev.mapas) && ev.mapas.length ? ev.mapas.join(' • ') : null;
            const emBreveOverlay = _isEmBreve ? `
                <div style="position:absolute;inset:0;background:rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;z-index:2;">
                    <div style="background:#f59e0b;color:#000;font-weight:900;font-size:1rem;letter-spacing:0.1em;padding:0.4rem 1.2rem;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,0.4);">
                        ⏳ EM BREVE
                    </div>
                </div>` : '';
            return `<article class="product-card" data-category="${ev.category || ''}" data-event-id="${d.id}"${_isEmBreve ? ' style="opacity:0.75;filter:grayscale(35%);"' : ''}>
                <div class="px-1 pb-1 flex flex-wrap gap-1">
                    ${catLabel ? `<span class="inline-block bg-orange-500 text-white text-xs font-bold px-3 py-1 rounded">${catLabel}</span>` : ''}
                    ${formatoStr ? `<span class="inline-block bg-blue-600 text-white text-xs font-bold px-3 py-1 rounded">${formatoStr}</span>` : ''}
                    ${quedasStr ? `<span class="inline-block bg-purple-600 text-white text-xs font-bold px-3 py-1 rounded">${quedasStr} QUEDAS</span>` : ''}
                </div>
                <div class="product-media" style="position:relative;">
                    <img src="${imgSrc}" alt="${displayName}" loading="lazy" referrerpolicy="no-referrer" onerror="this.src='${placeholderImg}'">
                    ${emBreveOverlay}
                </div>
                <div class="product-title">${displayName}</div>
                <div class="product-desc">
                    <div class="space-y-1">
                        <div><strong>Entrada:</strong> ${preco}</div>
                        <div><strong>Vagas por horário:</strong> ${ev.vagas || '—'}</div>
                        <div><strong>Modalidade:</strong> ${tipoStr} | ${modoStr}${formatoStr ? ' | ' + formatoStr : ''}</div>
                        ${mapasList ? `<div><strong>Mapas:</strong> ${mapasList}</div>` : ''}
                        ${descLines ? `<div class="text-xs text-gray-500 mt-1">${descLines}</div>` : ''}
                    </div>
                </div>
                ${btnHtml}
            </article>`;
        });

        grid.innerHTML = cards.join('');
        grid.classList.add('grid');

    } catch (err) {
        console.error('Erro ao carregar eventos dinâmicos:', err);
        grid.classList.add('hidden');
        if (fallback) { fallback.classList.remove('hidden'); fallback.classList.add('grid'); }
    }
}

const ASSOCIATION_PLAN_CATALOG = Object.freeze({
    'treino-freitas': {
        title: 'Treino Freitas',
        plans: [
            { id: 'bronze', name: 'Bronze', spots: 10, price: 8.90 },
            { id: 'prata', name: 'Prata', spots: 25, price: 21.90 },
            { id: 'gold', name: 'Gold', spots: 50, price: 42.90 },
            { id: 'premium', name: 'Premium', spots: 80, price: 67.90 },
        ],
    },
    'modo-liga': {
        title: 'Modo Liga',
        plans: [
            { id: 'bronze', name: 'Bronze', spots: 5, price: 13.50 },
            { id: 'prata', name: 'Prata', spots: 10, price: 26.90 },
            { id: 'gold', name: 'Gold', spots: 20, price: 50.90 },
            { id: 'premium', name: 'Premium', spots: 30, price: 76.50 },
        ],
    },
});

const ASSOCIATION_BENEFITS_COPY = Object.freeze({
    'treino-freitas': {
        title: 'Benefícios do Treino Freitas',
        subtitle: 'Treine, destaque-se e aproveite benefícios exclusivos.',
        description: 'Ao se associar ao Treino Freitas, você pode:',
        items: [
            'Fique Top 1 e ganhe vaga em campeonato',
            'Receba prioridade em horários',
            'Montamos seu cronograma',
            'Ganhe um banner de associado',
        ],
    },
    'modo-liga': {
        title: 'Benefícios do Modo Liga',
        subtitle: 'Vantagens para você e sua equipe.',
        description: 'Ao se associar ao Modo Liga, sua equipe pode aproveitar vantagens especiais:',
        items: [
            'Banner personalizado com a foto dos jogadores',
            'Destaque nas transmissões oficiais da Freitas TV',
            'Participação no Modo Liga',
            'Prioridade na escolha de horários e eventos',
            'Mais visibilidade competitiva para sua equipe',
        ],
    },
});

function associationCurrency(value) {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function associationPlanSavings(program, plan) {
    const unitPrice = program === 'modo-liga' ? 3 : 1;
    const regularPrice = plan.spots * unitPrice;
    const amount = Math.max(0, regularPrice - plan.price);
    const percentage = regularPrice > 0
        ? Math.round((amount / regularPrice) * 1000) / 10
        : 0;
    return { amount, percentage };
}

async function getAssociationWallet(force = false) {
    const user = window.firebaseAuth?.currentUser;
    if (!user?.uid) return null;
    const cached = window._associationWalletCache;
    if (!force && cached?.uid === user.uid && Date.now() - cached.loadedAt < 10000) {
        return cached.data;
    }
    try {
        const response = await authenticatedPaymentFetch('/.netlify/functions/get-association-account', {
            method: 'POST',
            body: JSON.stringify({}),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Não foi possível consultar suas vagas de associado.');
        const data = result.wallet || { balances: {}, lots: {} };
        window._associationWalletCache = { uid: user.uid, loadedAt: Date.now(), data };
        return data;
    } catch (error) {
        console.warn('[Associação] Não foi possível atualizar o saldo:', error?.code || error?.name || 'unknown');
        return cached?.uid === user.uid ? cached.data : null;
    }
}

function getAssociationPlanType(...values) {
    const identifiers = values.map(value => String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''));

    const excluded = identifiers.some(identifier =>
        /(^|-)diario-solo($|-)/.test(identifier)
        || /(^|-)intensivo($|-)/.test(identifier)
        || /(^|-)f(?:w|x)c($|-)/.test(identifier)
        || /(^|-)fxw($|-)/.test(identifier)
        || /(^|-)fwx($|-)/.test(identifier)
        || identifier.includes('freitas-world-champions')
    );
    if (excluded) return null;

    const eventTypeAliases = new Map([
        ['modo-liga', 'modo-liga'],
        ['modo-liga-freitas', 'modo-liga'],
        ['treino-modo-liga', 'modo-liga'],
        ['liga', 'modo-liga'],
        ['acesso', 'modo-liga'],
        ['xtreino-tokens', 'treino-freitas'],
        ['treino-freitas', 'treino-freitas'],
        ['xtreino-freitas', 'treino-freitas'],
        ['xtreino', 'treino-freitas'],
    ]);
    // Names are considered only to exclude unrelated events; eligibility must
    // come from an exact event type or ID, never fuzzy text like "Freitas".
    for (const identifier of identifiers.slice(0, 2)) {
        const program = eventTypeAliases.get(identifier);
        if (program) return program;
    }
    return null;
}

function openAssociationPlansModal(planType) {
    const plan = ASSOCIATION_PLAN_CATALOG[planType];
    const modal = document.getElementById('associationPlansModal');
    const title = document.getElementById('associationPlansTitle');
    const subtitle = document.getElementById('associationPlansSubtitle');
    const content = document.getElementById('associationPlansContent');
    if (!plan || !modal || !content) return;

    if (title) title.textContent = `Planos de associado — ${plan.title}`;
    if (subtitle) subtitle.textContent = `Pacotes de vagas para ${plan.title}, com pagamento único.`;
    content.innerHTML = plan.plans.map((item, index) => {
        const savings = associationPlanSavings(planType, item);
        const discount = savings.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        return `
            <article class="association-plan-card${index === plan.plans.length - 1 ? ' association-plan-card-featured' : ''}">
            <div class="association-plan-card-top">
                <h4>${item.name}</h4>
                <div class="association-plan-badges">
                    <span class="association-plan-discount">${discount}% OFF</span>
                    ${index === plan.plans.length - 1 ? '<span class="association-plan-featured-badge">MAIS VANTAGENS</span>' : ''}
                </div>
            </div>
            <p class="association-plan-spots">${item.spots} vagas <span>para usar no evento</span></p>
            <p class="association-plan-price">${associationCurrency(item.price)}<span>compra única</span></p>
            <p class="association-plan-savings">Economize ${associationCurrency(savings.amount)}</p>
            ${ASSOCIATION_BENEFITS_COPY[planType] ? `
                <button type="button" class="association-plan-benefits" onclick="openAssociationBenefitsModal('${planType}', '${item.id}', this)">
                    <i class="fas fa-star" aria-hidden="true"></i> Ver benefícios
                </button>
            ` : `
                <button type="button" class="association-plan-buy" onclick="purchaseAssociationPlan('${planType}', '${item.id}', this)">
                    <i class="fas fa-qrcode" aria-hidden="true"></i> Comprar com Pix
                </button>
            `}
            </article>
        `;
    }).join('');
    void refreshAssociationPlansWallet(planType);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.querySelector('[data-association-plans-close]')?.focus();
}

async function refreshAssociationPlansWallet(planType) {
    const walletInfo = document.getElementById('associationPlansWallet');
    if (!walletInfo) return;
    const user = window.firebaseAuth?.currentUser;
    if (!user?.uid) {
        walletInfo.classList.add('hidden');
        return;
    }
    walletInfo.textContent = 'Consultando suas vagas de associado…';
    walletInfo.classList.remove('hidden');
    const wallet = await getAssociationWallet(true);
    if (!wallet) {
        walletInfo.textContent = '';
        walletInfo.classList.add('hidden');
        return;
    }
    const balance = Math.max(0, Number(wallet.balances?.[planType] || 0));
    const programName = planType === 'modo-liga' ? 'Modo Liga' : 'Treino Freitas';
    walletInfo.textContent = `${programName}: ${balance} ${balance === 1 ? 'vaga disponível' : 'vagas disponíveis'}.`;
}

function associationRequestIdKey(userId, program, planId) {
    return `association_pix_${userId}_${program}_${planId}`;
}

async function purchaseAssociationPlan(program, planId, button) {
    const user = window.firebaseAuth?.currentUser;
    if (!user?.uid) {
        closeAssociationBenefitsModal();
        closeAssociationPlansModal();
        if (typeof openLoginModal === 'function') openLoginModal();
        showToast('info', 'Entre na sua conta para comprar um plano de associado.', 'Faça login');
        return;
    }
    if (!ASSOCIATION_PLAN_CATALOG[program]?.plans.some(plan => plan.id === planId)) return;
    const originalButton = button?.innerHTML;
    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Gerando Pix…';
    }
    try {
        const storageKey = associationRequestIdKey(user.uid, program, planId);
        let requestId = localStorage.getItem(storageKey);
        if (!requestId) {
            requestId = window.crypto?.randomUUID?.()
                || `${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
            localStorage.setItem(storageKey, requestId);
        }
        const response = await authenticatedPaymentFetch('/.netlify/functions/create-association-pix', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ program, planId, requestId }),
        });
        if (response.status === 404) {
            throw new Error('A função de Pix não está disponível neste ambiente. A prévia do Replit não executa funções Netlify; use o site publicado pelo Netlify para gerar o Pix.');
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            if (response.status === 409 && /expirou|encerrado/i.test(data.error || '')) {
                localStorage.removeItem(storageKey);
            }
            throw new Error(data.error || 'Não foi possível gerar o Pix do plano.');
        }
        const plan = ASSOCIATION_PLAN_CATALOG[program];
        const selectedPlan = plan.plans.find(item => item.id === planId);
        closeAssociationBenefitsModal();
        closeAssociationPlansModal();
        if (data.payment_status !== 'approved' && (!data.qr_code || !data.qr_code_base64)) {
            throw new Error('O Mercado Pago não retornou o QR Code. Retome o Pix antes de iniciar outra compra.');
        }
        if (data.payment_status === 'approved') localStorage.removeItem(storageKey);
        window.openPixModal(
            data,
            [],
            data.external_reference,
            [],
            {
                label: `Associação ${plan.title} — ${selectedPlan.name}`,
                eventType: program === 'modo-liga' ? 'modo-liga' : 'xtreino-tokens',
                associationPurchase: true,
                associationProgram: program,
                associationCredits: selectedPlan.spots,
                associationRequestStorageKey: storageKey,
            },
            Number(data.amount ?? selectedPlan.price),
        );
    } catch (error) {
        showToast('error', error?.message || 'Não foi possível iniciar a compra. Tente novamente.', 'Pix da associação', 8000);
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalButton || '<i class="fas fa-qrcode" aria-hidden="true"></i> Comprar com Pix';
        }
    }
}

function closeAssociationPlansModal() {
    const modal = document.getElementById('associationPlansModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

let associationBenefitsReturnFocus = null;

function openAssociationBenefitsModal(program, planId, trigger) {
    const plan = ASSOCIATION_PLAN_CATALOG[program];
    const selectedPlan = plan?.plans.find(item => item.id === planId);
    const benefits = ASSOCIATION_BENEFITS_COPY[program];
    const modal = document.getElementById('associationBenefitsModal');
    const title = document.getElementById('associationBenefitsTitle');
    const subtitle = document.getElementById('associationBenefitsSubtitle');
    const description = document.getElementById('associationBenefitsDescription');
    const benefitsList = document.getElementById('associationBenefitsList');
    const summary = document.getElementById('associationBenefitsPlanSummary');
    const purchaseButton = document.getElementById('associationBenefitsPurchaseButton');
    if (!benefits || !selectedPlan || !modal || !title || !subtitle || !description || !benefitsList || !summary || !purchaseButton) return;

    title.textContent = benefits.title;
    subtitle.textContent = benefits.subtitle;
    description.textContent = benefits.description;
    benefitsList.innerHTML = benefits.items.map(benefit => `
        <li><i class="fas fa-check-circle" aria-hidden="true"></i><span>${benefit}</span></li>
    `).join('');
    const savings = associationPlanSavings(program, selectedPlan);
    const discount = savings.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    summary.textContent = `Plano ${selectedPlan.name} · ${selectedPlan.spots} vagas · ${associationCurrency(selectedPlan.price)} · ${discount}% de desconto · economia de ${associationCurrency(savings.amount)} · compra única`;
    purchaseButton.disabled = false;
    purchaseButton.innerHTML = '<i class="fas fa-qrcode" aria-hidden="true"></i> Comprar com Pix';
    purchaseButton.onclick = () => purchaseAssociationPlan(program, planId, purchaseButton);
    associationBenefitsReturnFocus = trigger || document.activeElement;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.querySelector('[data-association-benefits-close]')?.focus();
}

function closeAssociationBenefitsModal() {
    const modal = document.getElementById('associationBenefitsModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    associationBenefitsReturnFocus?.focus?.();
    associationBenefitsReturnFocus = null;
}

document.addEventListener('keydown', event => {
    const benefitsModal = document.getElementById('associationBenefitsModal');
    if (event.key === 'Escape' && benefitsModal && !benefitsModal.classList.contains('hidden')) {
        closeAssociationBenefitsModal();
        return;
    }
    const modal = document.getElementById('associationPlansModal');
    if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
        closeAssociationPlansModal();
    }
});

window.openAssociationPlansModal = openAssociationPlansModal;
window.closeAssociationPlansModal = closeAssociationPlansModal;
window.openAssociationBenefitsModal = openAssociationBenefitsModal;
window.closeAssociationBenefitsModal = closeAssociationBenefitsModal;
window.purchaseAssociationPlan = purchaseAssociationPlan;

(function openAssociationPlansFromUrl() {
    const planType = new URLSearchParams(window.location.search).get('associationPlans');
    if (!ASSOCIATION_PLAN_CATALOG[planType]) return;

    const openPlans = () => {
        openAssociationPlansModal(planType);
        try {
            const url = new URL(window.location.href);
            url.searchParams.delete('associationPlans');
            window.history.replaceState({}, '', url.toString());
        } catch (_) {}
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(openPlans, 0), { once: true });
    } else {
        setTimeout(openPlans, 0);
    }
})();

function openEventRulesModal(eventId) {
    const cfg = scheduleConfig[eventId];
    const regras = (cfg && cfg.regras) ? cfg.regras.trim() : '';
    if (!regras) return;
    const modal = document.getElementById('eventRulesModal');
    const titleEl = document.getElementById('eventRulesTitle');
    const bodyEl  = document.getElementById('eventRulesBody');
    if (!modal || !bodyEl) return;
    if (titleEl) titleEl.textContent = (cfg.label || 'Evento') + ' — Regras';
    bodyEl.innerHTML = regras.replace(/\n/g, '<br>');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}
function closeEventRulesModal() {
    const modal = document.getElementById('eventRulesModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
}
window.openEventRulesModal = openEventRulesModal;
window.closeEventRulesModal = closeEventRulesModal;

function filterEventsByCategory(cat) {
    const grid = document.getElementById('dynamicEventsGrid');
    if (!grid) return;
    const tabs = document.querySelectorAll('#eventSubTabs .event-sub-tab');
    tabs.forEach(t => t.classList.toggle('active', t.dataset.cat === cat));
    const cards = grid.querySelectorAll('article[data-category]');
    let visible = 0;
    cards.forEach(card => {
        const show = cat === 'all' || card.dataset.category === cat;
        card.style.display = show ? '' : 'none';
        if (show) visible++;
    });
    const empty = document.getElementById('eventsEmptyMsg');
    if (empty) empty.remove();
    if (visible === 0) {
        const msg = document.createElement('p');
        msg.id = 'eventsEmptyMsg';
        msg.className = 'col-span-full text-center text-gray-400 py-8';
        msg.textContent = 'Nenhum evento nesta categoria no momento.';
        grid.appendChild(msg);
    }
}

async function openEventPayment(eventId, eventName, preco) {
    const user = window.firebaseAuth?.currentUser;
    if (!user) {
        showToast('info', 'Faça login para se inscrever no evento.', 'Login necessário');
        if (typeof openLoginModal === 'function') openLoginModal();
        return;
    }

    const btn = event?.target;
    const originalText = btn ? btn.textContent : null;
    if (btn) { btn.disabled = true; btn.textContent = 'Aguarde...'; }

    try {
        const externalRef = `event_${eventId}_${user.uid}_${Date.now()}`;
        const payload = {
            title: eventName,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: Number(preco),
            userId: user.uid,
            customerEmail: user.email,
            external_reference: externalRef,
            type: 'event_registration',
            back_url: `${window.location.origin}/evento.html?id=${encodeURIComponent(eventId)}`
        };

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await authenticatedPaymentFetch('/.netlify/functions/create-preference', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (response.status === 404) {
            showToast('info', 'Checkout disponível apenas na versão publicada do site (orgfreitas.com.br).', 'Dev');
            return;
        }

        if (!response.ok) {
            const errText = await response.text();
            if (String(errText || '').includes('Missing MP_ACCESS_TOKEN')) {
                showToast('error', 'Integração com Mercado Pago não configurada. Contate o suporte.', 'Erro');
                return;
            }
            throw new Error(errText || `Erro ${response.status}`);
        }

        const data = await response.json();
        const checkoutUrl = data.init_point || data.sandbox_init_point;
        if (!checkoutUrl) throw new Error('Não foi possível obter o link de pagamento.');

        try { sessionStorage.setItem('lastCheckoutUrl', checkoutUrl); } catch (_) {}
        try {
            window.open(checkoutUrl, '_blank');
            showToast('success', 'Checkout aberto em nova aba. Finalize o pagamento no Mercado Pago.', 'Pagamento');
        } catch (_) {
            window.location.href = checkoutUrl;
        }
    } catch (err) {
        console.error('Erro ao criar preferência de pagamento:', err);
        if (err.name === 'AbortError') {
            showToast('error', 'Conexão expirou. Verifique sua internet e tente novamente.', 'Timeout');
        } else {
            showToast('error', err.message || 'Erro ao processar pagamento.', 'Erro');
        }
    } finally {
        if (btn) { btn.disabled = false; if (originalText) btn.textContent = originalText; }
    }
}

window.openEventPayment = openEventPayment;

// Auto-abrir modal de evento via ?openEvent=ID na URL
(function checkOpenEventParam() {
    const urlParams = new URLSearchParams(window.location.search);
    const openEventId = urlParams.get('openEvent');
    if (!openEventId) return;
    // fromTeam=1 → vem após confirmação de time, pula modal de equipe
    const fromTeam = urlParams.get('fromTeam') === '1';
    // Restaurar dados do time vindos do redirect de evento.html
    if (fromTeam) {
        try {
            const saved = sessionStorage.getItem('_equipeAtualPendente');
            if (saved) {
                _equipeAtual = JSON.parse(saved);
                sessionStorage.removeItem('_equipeAtualPendente');
            }
        } catch(_) {}
    }
    // Remove params da URL sem recarregar
    try {
        const url = new URL(window.location.href);
        url.searchParams.delete('openEvent');
        url.searchParams.delete('fromTeam');
        window.history.replaceState({}, '', url.toString());
    } catch (_) {}
    // Aguarda Firebase + auth + scheduleConfig estar disponível antes de abrir o modal.
    // Isso evita pedir login quando o usuário já está logado (auth demora ~1-2s para restaurar).
    const tryOpen = (attempts = 0) => {
        const ready = typeof openScheduleModal === 'function'
            && window.firebaseDb
            && typeof scheduleConfig !== 'undefined'
            && scheduleConfig[openEventId];
        // Dá tempo para o Firebase restaurar a sessão; no treino grátis, abre o login mais cedo.
        const specificFreeTeamEvent = isFreeTrainingTeamEvent(openEventId, scheduleConfig[openEventId] || {});
        const authReady = window.isLoggedIn || attempts > (specificFreeTeamEvent ? 12 : 40);
        if (ready && authReady) {
            if (typeof switchMainTab === 'function') switchMainTab('eventos');
            setTimeout(() => {
                if (isFreeTrainingTeamEvent(openEventId, scheduleConfig[openEventId]) && !fromTeam) {
                    window.abrirModalEquipe?.(openEventId);
                    return;
                }
                if (isFreeTrainingTeamEvent(openEventId, scheduleConfig[openEventId])) {
                    _equipeAdminEventId = openEventId;
                }
                openScheduleModal(openEventId, {
                    ...(fromTeam ? { skipTeam: true } : {}),
                    adminEventId: openEventId,
                });
            }, 200);
        } else if (attempts < 60) {
            setTimeout(() => tryOpen(attempts + 1), 250);
        }
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => tryOpen());
    } else {
        tryOpen();
    }
})();

// Inicializa eventos dinâmicos quando a página carrega
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadDynamicEvents);
} else {
    loadDynamicEvents();
}

// ===== PIX Payment Modal =====
let _pixPollingInterval = null;
let _pixCountdownInterval = null;
let _pixCancelFn = null;
let _pixConfirmFn = null;
let _pixVisibilityHandler = null;
let _pixFirestoreUnsubscribe = null;
let _pixStatusPollingGeneration = 0;
let associationPixModalReturnParent = null;

function restoreAssociationPixModal() {
    const modal = document.getElementById('pixPaymentModal');
    if (modal && associationPixModalReturnParent) {
        associationPixModalReturnParent.appendChild(modal);
    }
    associationPixModalReturnParent = null;
    modal?.classList.remove('association-pix-overlay');
    document.getElementById('pixCloseAssociationButton')?.classList.add('hidden');
}

function showAssociationPixModal(modal) {
    if (modal.closest('#scheduleModal')) {
        associationPixModalReturnParent = modal.parentElement;
        document.body.appendChild(modal);
    }
    modal.classList.add('association-pix-overlay');
    document.getElementById('pixCloseAssociationButton')?.classList.remove('hidden');
}

function loadSchedulePixFirestoreApi() {
    return import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
}

function clearSchedulePixStatusPolling() {
    _pixStatusPollingGeneration += 1;
    clearInterval(_pixPollingInterval);
    _pixPollingInterval = null;
    if (_pixVisibilityHandler) {
        document.removeEventListener?.('visibilitychange', _pixVisibilityHandler);
        _pixVisibilityHandler = null;
    }
    if (_pixFirestoreUnsubscribe) {
        _pixFirestoreUnsubscribe();
        _pixFirestoreUnsubscribe = null;
    }
}

function createFallbackSchedulePixConfirmation(assignedSlotsData, cfg, externalRef) {
    return async () => {
        clearSchedulePixStatusPolling();
        clearInterval(_pixCountdownInterval);
        _pixCountdownInterval = null;
        setSchedulePixCheckoutState('paid');
        try {
            if (showPaidScheduleConfirmation(assignedSlotsData, cfg, externalRef)) return;
        } catch (error) {
            console.error('Pagamento aprovado; não foi possível abrir a confirmação detalhada:', error);
        }
        document.getElementById('pixContent')?.classList.add('hidden');
        document.getElementById('pixConfirmed')?.classList.remove('hidden');
        const slotInfo = document.getElementById('pixSlotInfo');
        if (slotInfo) slotInfo.textContent = 'Pagamento aprovado. Confira sua inscrição em Meus Pedidos.';
    };
}

function startSchedulePixFallbackStatusChecks(externalRef, assignedSlotsData, cfg) {
    _pixConfirmFn = createFallbackSchedulePixConfirmation(assignedSlotsData, cfg, externalRef);
    return startSchedulePixStatusChecks(externalRef, _pixConfirmFn);
}

function startSchedulePixStatusChecks(externalRef, onPaid, confirmEndpoint = 'confirm-purchase') {
    clearSchedulePixStatusPolling();
    const generation = _pixStatusPollingGeneration;
    let requestInFlight = false;
    let recheckRequested = false;
    let firestoreWatchStarted = false;
    let firestoreWatchStarting = false;
    let paymentHandled = false;
    const confirmPaid = async () => {
        if (paymentHandled || generation !== _pixStatusPollingGeneration) return;
        paymentHandled = true;
        clearSchedulePixStatusPolling();
        if (typeof onPaid === 'function') await onPaid();
    };

    const startRegistrationWatcher = async () => {
        if (
            confirmEndpoint !== 'confirm-purchase'
            || firestoreWatchStarted
            || firestoreWatchStarting
            || !window.firebaseDb
            || !externalRef
        ) return;
        firestoreWatchStarting = true;
        try {
            const { collection, query, where, onSnapshot } = await loadSchedulePixFirestoreApi();
            if (generation !== _pixStatusPollingGeneration) return;
            const registrationsQuery = query(
                collection(window.firebaseDb, 'registrations'),
                where('external_reference', '==', externalRef)
            );
            const unsubscribe = onSnapshot(
                registrationsQuery,
                snapshot => {
                    if (generation !== _pixStatusPollingGeneration) return;
                    const registrationPaid = snapshot.docs.some(doc => doc.data()?.status === 'paid');
                    if (registrationPaid) void checkPixStatus();
                },
                error => {
                    if (generation === _pixStatusPollingGeneration) {
                        firestoreWatchStarted = false;
                        _pixFirestoreUnsubscribe = null;
                    }
                    console.warn('[schedule Pix] Firestore status listener failed:', error?.code || error?.name || 'unknown');
                }
            );
            if (generation !== _pixStatusPollingGeneration) {
                unsubscribe();
                return;
            }
            _pixFirestoreUnsubscribe = unsubscribe;
            firestoreWatchStarted = true;
        } catch (error) {
            console.warn('[schedule Pix] Firestore status listener unavailable:', error?.code || error?.name || 'unknown');
        } finally {
            firestoreWatchStarting = false;
        }
    };

    const checkPixStatus = async () => {
        if (generation !== _pixStatusPollingGeneration) return;
        void startRegistrationWatcher();
        if (requestInFlight) {
            recheckRequested = true;
            return;
        }
        requestInFlight = true;
        try {
            const response = await authenticatedPaymentFetch(`/.netlify/functions/${confirmEndpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ external_reference: externalRef }),
            });
            const data = await response.json().catch(() => ({}));
            if (generation !== _pixStatusPollingGeneration) return;
            if (data.status === 'needs_review') {
                const status = document.getElementById('pixStatusText');
                if (status) status.textContent = data.message
                    || 'Pagamento em conferência. A confirmação será atualizada automaticamente; não faça outro pagamento.';
                return;
            }
            if (!response.ok) {
                const status = document.getElementById('pixStatusText');
                if (status) status.textContent = 'Não foi possível consultar o Pix agora. Continuaremos verificando automaticamente.';
                return;
            }
            if (data.status === 'paid' || data.status === 'already_paid') {
                await confirmPaid();
            } else if (data.status === 'rejected' || data.status === 'cancelled') {
                clearSchedulePixStatusPolling();
                forgetSchedulePixCheckout(externalRef);
                window._schedulePixSelectionKey = null;
                const status = document.getElementById('pixStatusText');
                if (status) status.textContent = 'Pagamento recusado ou cancelado. Confira o status antes de gerar outra cobrança.';
                setSchedulePixCheckoutState('retry');
            } else if (data.status === 'pending') {
                const status = document.getElementById('pixStatusText');
                if (status) status.textContent = 'Aguardando seu pagamento';
            }
        } catch (_) {
            const status = document.getElementById('pixStatusText');
            if (status) status.textContent = 'Falha temporária ao consultar o Pix. Continuaremos verificando automaticamente; não faça outro pagamento.';
        } finally {
            requestInFlight = false;
            if (recheckRequested && generation === _pixStatusPollingGeneration) {
                recheckRequested = false;
                void checkPixStatus();
            }
        }
    };

    _pixVisibilityHandler = () => {
        if (!document.hidden) return checkPixStatus();
    };
    document.addEventListener?.('visibilitychange', _pixVisibilityHandler);
    _pixPollingInterval = setInterval(() => { void checkPixStatus(); }, 5000);
    return checkPixStatus();
}

function setSchedulePixCheckoutState(state) {
    const pending = state === 'pending';
    const paid = state === 'paid';
    window._schedulePixState = state;
    window._schedulePixPending = pending;
    window._schedulePixPaid = paid;

    const submitButton = document.getElementById('schedSubmit');
    const tokensButton = document.getElementById('schedPayTokens');
    if (submitButton) {
        submitButton.disabled = pending || paid;
        submitButton.textContent = pending
            ? 'Pix aguardando pagamento'
            : paid
                ? 'Pagamento confirmado'
                : 'Gerar novo QR Code Pix';
    }
    if (tokensButton) tokensButton.disabled = pending || paid;
}

function prepareSchedulePixForNewCheckout() {
    const hadPendingPix = Boolean(window._schedulePixPending);
    clearSchedulePixStatusPolling();
    clearInterval(_pixCountdownInterval);
    _pixPollingInterval = null;
    _pixCountdownInterval = null;
    _pixCancelFn = null;
    _pixConfirmFn = null;
    window._schedulePixSelectionKey = null;

    const pixModal = document.getElementById('pixPaymentModal');
    pixModal?.classList.add('hidden');
    pixModal?.classList.remove('flex');
    setSchedulePixCheckoutState('idle');
    return hadPendingPix;
}

function renderSchedulePixFallback(pixData, cfg, finalPrice) {
    const panel = document.getElementById('pixPaymentModal');
    if (!panel) return false;

    panel.classList.remove('hidden');
    panel.classList.add('flex');
    document.getElementById('pixLoading')?.classList.add('hidden');
    document.getElementById('pixContent')?.classList.remove('hidden');
    document.getElementById('pixConfirmed')?.classList.add('hidden');

    const label = document.getElementById('pixEventLabel');
    if (label) label.textContent = cfg?.label || 'Inscrição de Evento';
    const amount = document.getElementById('pixAmount');
    if (amount && Number.isFinite(Number(finalPrice))) {
        amount.textContent = `R$ ${Number(finalPrice).toFixed(2).replace('.', ',')}`;
    }

    const hasQr = Boolean(pixData?.qr_code_base64 && pixData?.qr_code);
    document.getElementById('pixQrSection')?.classList.toggle('hidden', !hasQr);
    document.getElementById('pixCopyLabel')?.classList.toggle('hidden', !pixData?.qr_code);
    document.getElementById('pixCopySection')?.classList.toggle('hidden', !pixData?.qr_code);
    const image = document.getElementById('pixQrImg');
    if (image && hasQr) {
        image.src = String(pixData.qr_code_base64).startsWith('data:')
            ? pixData.qr_code_base64
            : `data:image/png;base64,${pixData.qr_code_base64}`;
    }
    const copyField = document.getElementById('pixCopiaCola');
    if (copyField) copyField.value = pixData?.qr_code || '';

    const status = document.getElementById('pixStatusText');
    if (status) {
        status.textContent = hasQr
            ? 'Aguardando pagamento...'
            : 'O Mercado Pago não retornou o QR Code. Não tente gerar outra cobrança.';
    }
    return true;
}

function showModoLigaSpecStatusToast(summary) {
    if (summary?.avatarCount > 0 && summary?.uploadedCount === 0 && summary?.failedCount === 0) {
        showToast('success', 'O código do avatar foi reservado para os horários comprados.', 'Avatar selecionado');
    } else if (summary?.avatarCount > 0 && summary?.uploadedCount > 0) {
        showToast('success', 'A logo foi enviada ao SPEC pelo código do avatar escolhido.', 'Identificação confirmada');
    } else if (summary?.uploadedCount > 0) {
        showToast('success', 'A logo foi enviada automaticamente para Logos para SPEC nos horários comprados.', 'Logo enviada');
    } else if (summary?.failedCount > 0 || summary?.conflictCount > 0) {
        showToast('warning', 'O pagamento foi confirmado, mas o envio da logo ao SPEC ficou pendente para verificação da equipe.', 'Logo em verificação', 9000);
    }
}

function showPaidScheduleConfirmation(assignedSlotsData, cfg, externalRef) {
    if (typeof showSlotConfirmationModal !== 'function') return false;

    showSlotConfirmationModal(
        Array.isArray(assignedSlotsData) ? assignedSlotsData : [],
        cfg?.label || 'Evento',
        Boolean(cfg?.isLiga || cfg?.eventType === 'modo-liga'),
        cfg?.eventType || '',
        null,
        externalRef
    );
    const pixModal = document.getElementById('pixPaymentModal');
    pixModal?.classList.add('hidden');
    pixModal?.classList.remove('flex');
    closeScheduleModal();
    return true;
}

window.openPixModal = function(pixData, regIds, externalRef, assignedSlotsData, cfg, finalPrice) {
    let pixConfirmationHandled = false;
    const modal = document.getElementById('pixPaymentModal');
    if (!modal) throw new Error('A área do QR Pix não está disponível na tela de inscrição.');
    if (cfg?.associationPurchase) showAssociationPixModal(modal);

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.getElementById('pixLoading')?.classList.add('hidden');
    document.getElementById('pixContent')?.classList.remove('hidden');
    document.getElementById('pixConfirmed')?.classList.add('hidden');

    const label = (cfg && cfg.label) ? cfg.label : 'Evento';
    const eventLabelEl = document.getElementById('pixEventLabel');
    if (eventLabelEl) eventLabelEl.textContent = label;
    const amountStr = finalPrice != null ? `R$ ${Number(finalPrice).toFixed(2).replace('.', ',')}` : '';
    const amountEl = document.getElementById('pixAmount');
    if (amountEl) amountEl.textContent = amountStr;

    const hasPixCode = Boolean(pixData.qr_code_base64 && pixData.qr_code);
    document.getElementById('pixQrSection')?.classList.toggle('hidden', !hasPixCode);
    document.getElementById('pixCopyLabel')?.classList.toggle('hidden', !hasPixCode);
    document.getElementById('pixCopySection')?.classList.toggle('hidden', !hasPixCode);
    if (hasPixCode) {
        const pixImage = document.getElementById('pixQrImg');
        if (pixImage) {
            pixImage.src = String(pixData.qr_code_base64).startsWith('data:')
                ? pixData.qr_code_base64
                : 'data:image/png;base64,' + pixData.qr_code_base64;
        }
        const pixCopyField = document.getElementById('pixCopiaCola');
        if (pixCopyField) pixCopyField.value = pixData.qr_code;
    }
    const initialStatus = document.getElementById('pixStatusText');
    if (initialStatus) {
        initialStatus.textContent = pixData.payment_status === 'approved'
            ? 'Pagamento aprovado. Confirmando sua inscrição...'
            : 'Aguardando pagamento...';
    }

    const pixExpiry = pixData.expiration_date ? new Date(pixData.expiration_date).getTime() : NaN;
    let secondsLeft = Number.isFinite(pixExpiry)
        ? Math.max(0, Math.floor((pixExpiry - Date.now()) / 1000))
        : 29 * 60 + 59;
    clearInterval(_pixCountdownInterval);
    _pixCountdownInterval = setInterval(() => {
        if (secondsLeft <= 0) {
            clearInterval(_pixCountdownInterval);
            clearSchedulePixStatusPolling();
            forgetSchedulePixCheckout(externalRef);
            window._schedulePixSelectionKey = null;
            const cd = document.getElementById('pixCountdown');
            if (cd) cd.textContent = 'Expirado';
            const status = document.getElementById('pixStatusText');
            if (status) status.textContent = 'Este QR Code Pix expirou. Confira o status antes de gerar outra cobrança.';
            setSchedulePixCheckoutState('retry');
            return;
        }
        const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
        const s = String(secondsLeft % 60).padStart(2, '0');
        const cd = document.getElementById('pixCountdown');
        if (cd) cd.textContent = m + ':' + s;
        secondsLeft--;
    }, 1000);

    _pixCancelFn = async () => {
        clearSchedulePixStatusPolling();
        clearInterval(_pixCountdownInterval);
        // Não apagar as reservas: o cliente ainda pode concluir um pagamento Pix
        // que já iniciou, e o webhook deve conseguir confirmá-lo com segurança.
        const modal = document.getElementById('pixPaymentModal');
        if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
        restoreAssociationPixModal();
    };

    _pixConfirmFn = async (confirmationResult = null) => {
        if (pixConfirmationHandled) return;
        pixConfirmationHandled = true;
        clearSchedulePixStatusPolling();
        clearInterval(_pixCountdownInterval);
        forgetSchedulePixCheckout(externalRef);
        if (!cfg?.associationPurchase) setSchedulePixCheckoutState('paid');

        if (cfg?.associationPurchase) {
            const pixContentEl = document.getElementById('pixContent');
            const pixConfirmedEl = document.getElementById('pixConfirmed');
            if (pixContentEl) pixContentEl.classList.add('hidden');
            if (pixConfirmedEl) pixConfirmedEl.classList.remove('hidden');
            const slotInfoEl = document.getElementById('pixSlotInfo');
            const balance = Number(confirmationResult?.balance);
            if (slotInfoEl) {
                const programLabel = cfg.associationProgram === 'modo-liga' ? 'Modo Liga' : 'Treino Freitas';
                slotInfoEl.textContent = Number.isFinite(balance)
                    ? `Pagamento confirmado! Suas vagas de ${programLabel} foram adicionadas. Saldo disponível: ${balance}.`
                    : 'Pagamento confirmado! Suas vagas de associado foram adicionadas à sua conta.';
            }
            if (cfg.associationRequestStorageKey) {
                try { localStorage.removeItem(cfg.associationRequestStorageKey); } catch (_) {}
            }
            window._associationWalletCache = null;
            void refreshAssociationPlansWallet(cfg.associationProgram);
            showToast('success', 'Pagamento confirmado e vagas adicionadas à sua conta.', 'Associação liberada');
            return;
        }

        try {
            if (showPaidScheduleConfirmation(assignedSlotsData, cfg, externalRef)) {
                showModoLigaSpecStatusToast(confirmationResult?.modoLigaSpec);
                return;
            }
        } catch (confirmationError) {
            console.error('Pagamento confirmado, mas não foi possível abrir a confirmação da vaga:', confirmationError);
        }

        // A consulta autenticada já confirmou as reservas no servidor.
        const pixContentEl = document.getElementById('pixContent');
        const pixConfirmedEl = document.getElementById('pixConfirmed');
        if (pixContentEl) pixContentEl.classList.add('hidden');
        if (pixConfirmedEl) pixConfirmedEl.classList.remove('hidden');
        const slotInfoEl = document.getElementById('pixSlotInfo');
        if (slotInfoEl && assignedSlotsData && assignedSlotsData.length) {
            slotInfoEl.innerHTML = assignedSlotsData.map(function(s) {
                var _isModoLiga = (cfg?.eventType || '') === 'modo-liga';
                var _slotBadge;
                var _avatarSelection = _isModoLiga
                    ? normalizeModoLigaSpecAvatar(s.modoLigaSpecAvatar)
                    : '';
                var _avatar = MODO_LIGA_SPEC_AVATARS.find(item => item.selection === _avatarSelection);
                if (_isModoLiga) {
                    var _chosenLetter = String(s.modoLigaSpecLetter || '').trim().toUpperCase();
                    _slotBadge = /^[A-Z]$/.test(_chosenLetter) ? _chosenLetter : (_avatar ? '👤' : '✓');
                } else {
                    _slotBadge = s.slotNum || '✓';
                }
                var _slotLabel = _isModoLiga
                    ? (_avatar ? 'Avatar ' + _avatar.name : '')
                    : (s.slotNum ? 'Seu Slot é Slot ' + s.slotNum : (s.slotDisplay || ''));
                return '<div class="flex items-start gap-3 py-1 border-b border-green-100 last:border-0">' +
                    '<div class="w-8 h-8 rounded-full bg-green-600 text-white text-xs font-black flex items-center justify-center flex-shrink-0">' + _slotBadge + '</div>' +
                    '<div class="min-w-0">' +
                    '<p class="font-bold text-gray-800 text-sm truncate">' + (s.team || '—') + '</p>' +
                    '<p class="text-xs text-gray-500">' + (s.schedule || '') + (_slotLabel ? ' · ' + _slotLabel : '') + '</p>' +
                    (s.whatsappLink ? '<a href="' + s.whatsappLink + '" target="_blank" class="text-xs text-green-600 hover:underline flex items-center gap-1 mt-0.5"><i class="fab fa-whatsapp"></i> Entrar no grupo</a>' : '') +
                    '</div></div>';
            }).join('');
        } else if (slotInfoEl) {
            slotInfoEl.innerHTML = '<p class="text-green-700 text-sm text-center font-medium">Inscrição confirmada com sucesso!</p>';
        }
        showModoLigaSpecStatusToast(confirmationResult?.modoLigaSpec);

    };

    startSchedulePixStatusChecks(
        externalRef,
        _pixConfirmFn,
        cfg?.associationPurchase ? 'confirm-association-pix' : 'confirm-purchase',
    );
};

window.copyPixCode = function() {
    const input = document.getElementById('pixCopiaCola');
    if (!input) return;
    const val = input.value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).catch(function() { _pixFallbackCopy(input); });
    } else {
        _pixFallbackCopy(input);
    }
    const btn = input.nextElementSibling;
    if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-check mr-1"></i>Copiado!';
        btn.classList.add('bg-green-700');
        setTimeout(function() { btn.innerHTML = orig; btn.classList.remove('bg-green-700'); }, 2000);
    }
};

function _pixFallbackCopy(input) {
    input.select();
    input.setSelectionRange(0, 99999);
    try { document.execCommand('copy'); } catch (_) {}
}

window.cancelPixPayment = function() {
    if (confirm('Fechar o QR Code? O pagamento continua pendente e o Pix segue válido até expirar.')) {
        if (typeof _pixCancelFn === 'function') _pixCancelFn();
    }
};

window.closePixModal = function() {
    clearSchedulePixStatusPolling();
    clearInterval(_pixCountdownInterval);
    const modal = document.getElementById('pixPaymentModal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
    restoreAssociationPixModal();
    setSchedulePixCheckoutState('idle');
    closeScheduleModal();
};

// ==================== SISTEMA DE TIMES ====================
let _equipeAtual = null;
let _equipeListenerUnsubscribe = null;
let _equipeModo = 'criar';
let _equipeSlotInfo = null;
let _equipeAdminEventId = null;
window._pendingFreeTrainingTeamInvite = null;

function getEquipeMemberCount(time) {
    if (isFreeTrainingTeamEvent(time?.adminEventId, { isFree: true })) {
        return Array.isArray(time?.membrosUids) ? new Set(time.membrosUids).size : 0;
    }
    return (time?.membros || []).filter(member => member.role !== 'reserva').length;
}

// Verificar URL para convite automático na carga da página
(function verificarConviteUrl() {
    const params = new URLSearchParams(window.location.search);
    const convite = params.get('convite') || params.get('invite');
    if (!convite) return;
    const freeEventId = params.get('eventoGratuito') || '';
    if (freeEventId) {
        if (!isFreeTrainingTeamEvent(freeEventId, { isFree: true })) return;
        savePendingFreeTrainingInvite(freeEventId, convite);
        try {
            const url = new URL(window.location.href);
            url.searchParams.delete('convite');
            url.searchParams.delete('invite');
            url.searchParams.delete('eventoGratuito');
            window.history.replaceState({}, '', url.toString());
        } catch (_) {}
        const open = () => setTimeout(() => openFreeTrainingInviteWhenReady(freeEventId, convite), 1400);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open);
        else open();
        return;
    }
    // Remover o param da URL sem recarregar
    try {
        const url = new URL(window.location.href);
        url.searchParams.delete('convite');
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.toString());
    } catch (_) {}
    const abrir = () => setTimeout(() => abrirModalEquipe(null, convite), 1400);
    // DOMContentLoaded pode já ter disparado se script está no final do body
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', abrir);
    } else {
        abrir();
    }
})();

function savePendingFreeTrainingInvite(adminEventId, inviteCode) {
    if (!isFreeTrainingTeamEvent(adminEventId, { isFree: true }) || !inviteCode) return;
    const pending = {
        adminEventId,
        inviteCode: String(inviteCode).trim().toUpperCase(),
    };
    window._pendingFreeTrainingTeamInvite = pending;
    try {
        sessionStorage.setItem('_pendingFreeTrainingTeamInvite', JSON.stringify(pending));
    } catch (_) {}
}

function resumePendingFreeTrainingInvite() {
    if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) return;
    let pending = window._pendingFreeTrainingTeamInvite;
    if (!pending) {
        try { pending = JSON.parse(sessionStorage.getItem('_pendingFreeTrainingTeamInvite') || 'null'); }
        catch (_) { pending = null; }
    }
    if (!pending || !isFreeTrainingTeamEvent(pending.adminEventId, { isFree: true }) || !pending.inviteCode) return;
    window._pendingFreeTrainingTeamInvite = null;
    try { sessionStorage.removeItem('_pendingFreeTrainingTeamInvite'); } catch (_) {}
    setTimeout(() => openFreeTrainingInviteWhenReady(pending.adminEventId, pending.inviteCode), 250);
}

window.abrirModalEquipe = function(slotInfo, codigoPreenchido) {
    const requestedEventId = String(slotInfo || '');
    const isTargetFreeEvent = requestedEventId === FREE_TRAINING_TEAM_EVENT_ID
        && isFreeTrainingTeamEvent(requestedEventId, scheduleConfig[requestedEventId] || {});
    if (requestedEventId === FREE_TRAINING_TEAM_EVENT_ID && !isTargetFreeEvent) {
        showToast('error', 'Este evento não está disponível para inscrição gratuita por equipe.');
        return;
    }
    if (isTargetFreeEvent) {
        _equipeAdminEventId = requestedEventId;
        _equipeSlotInfo = requestedEventId;
        if (codigoPreenchido) savePendingFreeTrainingInvite(requestedEventId, codigoPreenchido);
    } else {
        _equipeAdminEventId = null;
        _equipeSlotInfo = slotInfo || null;
    }
    if (!window.isLoggedIn || !window.firebaseAuth?.currentUser) {
        showToast('warning', codigoPreenchido
            ? 'Faça login para aceitar o convite do time.'
            : 'Faça login para continuar com a equipe.');
        openLoginModal();
        return;
    }
    if (codigoPreenchido) {
        window._pendingFreeTrainingTeamInvite = null;
        try { sessionStorage.removeItem('_pendingFreeTrainingTeamInvite'); } catch (_) {}
    }
    const modal = document.getElementById('modalEquipe');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.classList.add('modal-open-mobile');

    if (codigoPreenchido) {
        irParaStep(1, 'entrar');
        const inp = document.getElementById('equipeCodigoInput');
        if (inp) { inp.value = codigoPreenchido.toUpperCase(); buscarPreviewTime(inp.value); }
    } else {
        irParaStep(0);
        _carregarTimeExistente();
    }
};

window.fecharModalEquipe = function() {
    const modal = document.getElementById('modalEquipe');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.body.classList.remove('modal-open-mobile');
    if (_equipeListenerUnsubscribe) { _equipeListenerUnsubscribe(); _equipeListenerUnsubscribe = null; }
};

window.irParaStep = function(step, modo) {
    if (modo) _equipeModo = modo;
    document.querySelectorAll('.equipe-step').forEach(el => el.classList.add('hidden'));
    // Atualizar dots
    document.querySelectorAll('.equipe-dot').forEach((dot, i) => {
        if (i === step) {
            dot.style.opacity = '1';
            dot.style.width = '1.25rem';
        } else {
            dot.style.opacity = '0.4';
            dot.style.width = '0.5rem';
        }
    });

    if (step === 0) {
        document.getElementById('equipeStep0').classList.remove('hidden');
        document.getElementById('equipeModalTitulo').textContent = 'Registro de Equipe';
    } else if (step === 1) {
        if (_equipeModo === 'criar') {
            document.getElementById('equipeStep1Criar').classList.remove('hidden');
            document.getElementById('equipeModalTitulo').textContent = 'Criar Novo Time';
        } else {
            document.getElementById('equipeStep1Entrar').classList.remove('hidden');
            document.getElementById('equipeModalTitulo').textContent = 'Entrar no Time';
        }
    } else if (step === 2) {
        document.getElementById('equipeStep2').classList.remove('hidden');
        document.getElementById('equipeModalTitulo').textContent = _equipeAtual?.nome || 'Seu Time';
    }
};

async function _carregarTimeExistente() {
    if (!window.currentUser) return;
    try {
        const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        const snap = await getDocs(query(collection(db, 'teams'), where('membrosUids', 'array-contains', window.currentUser.uid)));
        const matchingTeamDoc = _equipeAdminEventId
            ? snap.docs.find(docSnap => docSnap.data().adminEventId === _equipeAdminEventId)
            : snap.docs[0];
        if (matchingTeamDoc) {
            // Time encontrado → ir direto para o step 2 (sem passar pelo card de "time existente")
            const time = { id: matchingTeamDoc.id, ...matchingTeamDoc.data() };
            _equipeAtual = time;
            const ehCapitao = time.capitaoId === window.currentUser.uid;
            const codSection = document.getElementById('equipeCodigoSection');
            if (codSection) {
                codSection.classList.toggle('hidden', !ehCapitao);
                if (ehCapitao) {
                    const codDisplay = document.getElementById('equipeCodigoDisplay');
                    if (codDisplay) codDisplay.textContent = time.codigoConvite || '';
                }
            }
            _renderizarInfoTime(time);
            await _iniciarEscutaTime(time.id);
            irParaStep(2);
        }
    } catch (_) {}
}

function _mostrarTimeExistente(time) {
    const div = document.getElementById('equipeTimeExistente');
    if (!div) return;
    div.classList.remove('hidden');
    document.getElementById('equipeNomeExistente').textContent = time.nome;
    const titulares = getEquipeMemberCount(time);
    document.getElementById('equipeMembrosExistente').textContent = isFreeTrainingTeamEvent(time.adminEventId, { isFree: true })
        ? `${titulares}/8 jogadores`
        : `${titulares} de 4 titular${titulares !== 1 ? 'es' : ''} confirmado${titulares !== 1 ? 's' : ''}`;
    const badge = document.getElementById('equipeStatusBadge');
    if (time.status === 'completo') {
        badge.textContent = '✓ Completo';
        badge.className = 'text-xs font-bold px-2 py-1 rounded-full flex-shrink-0 bg-green-100 text-green-700';
    } else {
        badge.textContent = '⏳ Aguardando';
        badge.className = 'text-xs font-bold px-2 py-1 rounded-full flex-shrink-0 bg-yellow-100 text-yellow-700';
    }
    if (time.logoUrl) {
        const _elExist = document.getElementById('equipeLogoExistente');
        if (_elExist) { _elExist.style.background = 'transparent'; _elExist.innerHTML = `<img src="${time.logoUrl}" class="w-full h-full object-contain p-0.5">`; }
    }
    _equipeAtual = time;
}

window.usarTimeExistente = async function() {
    if (!_equipeAtual) return;
    const ehCapitao = _equipeAtual.capitaoId === window.currentUser?.uid;
    const codSection = document.getElementById('equipeCodigoSection');
    if (codSection) {
        codSection.classList.toggle('hidden', !ehCapitao);
        if (ehCapitao) document.getElementById('equipeCodigoDisplay').textContent = _equipeAtual.codigoConvite || '';
    }
    _renderizarInfoTime(_equipeAtual);
    await _iniciarEscutaTime(_equipeAtual.id);
    irParaStep(2);
};

window.previewLogoEquipe = function(input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const el = document.getElementById('equipeLogoPreview');
        if (el) el.innerHTML = `<img src="${e.target.result}" class="w-full h-full object-cover">`;
    };
    reader.readAsDataURL(file);
    // Atualizar contador de nome
    const nomeInput = document.getElementById('equipeNomeInput');
    if (nomeInput) nomeInput.dispatchEvent(new Event('input'));
};

// Contador de caracteres no nome do time
document.addEventListener('DOMContentLoaded', function() {
    const inp = document.getElementById('equipeNomeInput');
    if (inp) {
        inp.addEventListener('input', function() {
            const ct = document.getElementById('equipeNomeCount');
            if (ct) ct.textContent = this.value.length;
        });
    }
});

function _gerarCodigoUnico() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c = '';
    for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
    return c;
}

function _rankingTeamNameKey(teamName) {
    return String(teamName || '')
        .normalize('NFKC')
        .replace(/[\u200b-\u200f\uFEFF]/gu, '')
        .replace(/[Ɐɐ]/gu, 'a')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/&/g, ' e ')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('pt-BR');
}

function _rankingAccountTeamId(userId, teamName) {
    const nameKey = _rankingTeamNameKey(teamName);
    if (!userId || !nameKey) return '';
    const input = `${userId}\u0000${nameKey}`;
    let first = 2166136261;
    let second = 2246822519;
    for (let index = 0; index < input.length; index += 1) {
        const code = input.charCodeAt(index);
        first = Math.imul(first ^ code, 16777619);
        second = Math.imul(second ^ code, 3266489917);
    }
    return `account_${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}

function _rankingTeamDocumentId(teamName) {
    const key = _rankingTeamNameKey(teamName);
    return `team_${key.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/gu, '').slice(0, 110)}`;
}

window.confirmarCriarTime = async function() {
    const nome = document.getElementById('equipeNomeInput')?.value?.trim();
    const email = document.getElementById('equipeEmailInput')?.value?.trim();
    const phone = document.getElementById('equipePhoneInput')?.value?.trim();
    if (!nome) { showToast('warning', 'Digite o nome do time'); return; }
    if (!email) { showToast('warning', 'Digite o e-mail de contato do time'); return; }
    if (!phone) { showToast('warning', 'Digite o WhatsApp do time'); return; }
    if (!window.currentUser) { showToast('error', 'Você precisa estar logado para criar um time'); return; }

    const btn = document.getElementById('btnCriarTime');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Criando…';

    try {
        const { collection, doc, getDoc, setDoc, query, where, getDocs, serverTimestamp, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) throw new Error('Firebase não conectado');

        // Gerar código único (evitar colisão)
        let codigo = _gerarCodigoUnico();
        const existSnap = await getDocs(query(collection(db, 'teams'), where('codigoConvite', '==', codigo)));
        if (!existSnap.empty) codigo = _gerarCodigoUnico();

        const nomeUsuario = window.currentUserProfile?.name || window.currentUserProfile?.nickname || window.currentUser.displayName || 'Capitão';
        const teamRef = doc(collection(db, 'teams'));
        const membro = { uid: window.currentUser.uid, nome: nomeUsuario, role: 'capitao', fotoUrl: window.currentUser.photoURL || null, entradaEm: Date.now() };
        const accountRankingTeamId = _rankingAccountTeamId(window.currentUser.uid, nome);
        const legacyRankingSnapshot = await getDoc(doc(
            db,
            'freefire_general_ranking',
            _rankingTeamDocumentId(nome),
        ));
        const inheritedRankingTeamId = legacyRankingSnapshot.exists() &&
            legacyRankingSnapshot.data()?.rankingTeamId === accountRankingTeamId
            ? accountRankingTeamId
            : '';

        // Guarda a miniatura no perfil e o arquivo original no Storage.
        let logoBase64 = null;
        let logoOriginalUrl = null;
        const logoFile = document.getElementById('equipeLogo')?.files[0];
        if (logoFile) {
            const preparedLogo = await prepareAndUploadTeamProfileLogo(logoFile, nome);
            logoBase64 = preparedLogo.thumb;
            logoOriginalUrl = preparedLogo.originalUrl;
        }

        const teamData = {
            nome,
            email,
            phone,
            logoUrl: logoBase64,
            logoOriginalUrl,
            ...(_equipeAdminEventId
                ? {
                    adminEventId: _equipeAdminEventId,
                    ...(isFreeTrainingTeamEvent(_equipeAdminEventId, { isFree: true })
                        ? { maxMembers: FREE_TRAINING_TEAM_MAX_MEMBERS }
                        : {}),
                }
                : {}),
            capitaoId: window.currentUser.uid,
            capitaoNome: nomeUsuario,
            codigoConvite: codigo,
            membros: [membro],
            membrosUids: [window.currentUser.uid],
            ...(inheritedRankingTeamId ? { rankingTeamId: inheritedRankingTeamId } : {}),
            status: 'aguardando',
            criadoEm: serverTimestamp()
        };

        await setDoc(teamRef, teamData);
        _equipeAtual = { id: teamRef.id, ...teamData, membros: [membro] };

        // Mostrar sala de espera
        document.getElementById('equipeCodigoDisplay').textContent = codigo;
        document.getElementById('equipeCodigoSection').classList.remove('hidden');
        _renderizarInfoTime(_equipeAtual);
        await _iniciarEscutaTime(teamRef.id);
        irParaStep(2);
    } catch (e) {
        showToast('error', 'Erro ao criar time: ' + (e.message || e));
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Criar Time <i class="fas fa-arrow-right ml-1"></i>';
    }
};

window.equipeOnCodigoInput = function(valor) {
    if (valor.length === 6) {
        clearTimeout(window._equipeCodigoDebounce);
        window._equipeCodigoDebounce = setTimeout(() => buscarPreviewTime(valor), 400);
    } else {
        const el = document.getElementById('equipePreviewConvite');
        if (el) el.classList.add('hidden');
    }
};

window.buscarPreviewTime = async function(codigo) {
    if (!codigo || codigo.length < 6) return;
    try {
        const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        const snap = await getDocs(query(collection(db, 'teams'), where('codigoConvite', '==', codigo)));
        const preview = document.getElementById('equipePreviewConvite');
        if (snap.empty) { if (preview) preview.classList.add('hidden'); return; }
        const time = { id: snap.docs[0].id, ...snap.docs[0].data() };
        if (_equipeAdminEventId && time.adminEventId !== _equipeAdminEventId) {
            if (preview) preview.classList.add('hidden');
            return;
        }
        document.getElementById('equipeConviteNome').textContent = time.nome;
        const isFreeTeam = isFreeTrainingTeamEvent(time.adminEventId, { isFree: true });
        const count = getEquipeMemberCount(time);
        document.getElementById('equipeConviteMembros').textContent = isFreeTeam
            ? `${count}/${FREE_TRAINING_TEAM_MAX_MEMBERS} jogadores · ${count >= FREE_TRAINING_TEAM_MAX_MEMBERS ? 'Time cheio' : count >= FREE_TRAINING_TEAM_MIN_MEMBERS ? 'Pronto para reservar' : 'Aguardando jogadores'}`
            : `${count}/4 titulares · ${time.status === 'completo' ? 'Time completo' : 'Aguardando jogadores'}`;
        if (time.logoUrl) {
            const _elConv = document.getElementById('equipeConviteLogoPreview');
            if (_elConv) { _elConv.style.background = 'transparent'; _elConv.innerHTML = `<img src="${time.logoUrl}" class="w-full h-full object-contain rounded-lg p-0.5">`; }
        }
        if (preview) preview.classList.remove('hidden');
    } catch (_) {}
};

window.confirmarEntrarTime = async function() {
    const codigo = document.getElementById('equipeCodigoInput')?.value?.trim().toUpperCase();
    if (!codigo || codigo.length !== 6) { showToast('warning', 'Digite o código de 6 dígitos'); return; }
    if (!window.currentUser) { showToast('error', 'Você precisa estar logado'); return; }

    try {
        const { collection, query, where, getDocs, doc, updateDoc, arrayUnion, runTransaction } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) throw new Error('Firebase não conectado');

        const snap = await getDocs(query(collection(db, 'teams'), where('codigoConvite', '==', codigo)));
        if (snap.empty) { showToast('error', 'Código inválido. Verifique e tente novamente.'); return; }

        const timeDoc = snap.docs[0];
        const time = { id: timeDoc.id, ...timeDoc.data() };
        const isFreeTeam = isFreeTrainingTeamEvent(_equipeAdminEventId, { isFree: true });
        if (isFreeTeam && time.adminEventId !== _equipeAdminEventId) {
            showToast('error', 'Este convite não pertence ao treino gratuito selecionado.');
            return;
        }
        if (_equipeAdminEventId && time.adminEventId !== _equipeAdminEventId) {
            showToast('error', 'Este convite não pertence a este evento.');
            return;
        }

        // Já é membro → ir direto para a sala
        if ((time.membrosUids || []).includes(window.currentUser.uid)) {
            _equipeAtual = time;
            document.getElementById('equipeCodigoSection').classList.add('hidden');
            _renderizarInfoTime(time);
            await _iniciarEscutaTime(time.id);
            irParaStep(2);
            return;
        }

        const nomeUsuario = window.currentUserProfile?.name || window.currentUserProfile?.nickname || window.currentUser.displayName || 'Jogador';
        const novoMembro = {
            uid: window.currentUser.uid,
            nome: nomeUsuario,
            role: isFreeTeam ? 'jogador' : (getEquipeMemberCount(time) >= 4 ? 'reserva' : 'titular'),
            fotoUrl: window.currentUser.photoURL || null,
            entradaEm: Date.now(),
        };

        if (isFreeTeam) {
            const teamRef = doc(db, 'teams', time.id);
            _equipeAtual = await runTransaction(db, async transaction => {
                const latestSnap = await transaction.get(teamRef);
                if (!latestSnap.exists()) throw new Error('Esse time não existe mais.');
                const latest = { id: latestSnap.id, ...latestSnap.data() };
                if (latest.adminEventId !== _equipeAdminEventId) throw new Error('Este time pertence a outro evento.');
                const currentUids = Array.isArray(latest.membrosUids) ? latest.membrosUids : [];
                if (currentUids.includes(window.currentUser.uid)) return latest;
                if (currentUids.length >= FREE_TRAINING_TEAM_MAX_MEMBERS) {
                    throw new Error('O time já atingiu o limite de 8 jogadores.');
                }
                const nextUids = [...currentUids, window.currentUser.uid];
                const nextMembers = [...(Array.isArray(latest.membros) ? latest.membros : []), novoMembro];
                const nextStatus = nextUids.length >= FREE_TRAINING_TEAM_MIN_MEMBERS ? 'completo' : 'aguardando';
                transaction.update(teamRef, {
                    membros: nextMembers,
                    membrosUids: nextUids,
                    status: nextStatus,
                });
                return { ...latest, membros: nextMembers, membrosUids: nextUids, status: nextStatus };
            });
        } else {
            const titulares = getEquipeMemberCount(time);
            if ((time.membrosUids || []).length >= 6) { showToast('error', 'Time já está cheio'); return; }
            const novosTitulares = titulares + (novoMembro.role !== 'reserva' ? 1 : 0);
            await updateDoc(doc(db, 'teams', time.id), {
                membros: arrayUnion(novoMembro),
                membrosUids: arrayUnion(window.currentUser.uid),
                status: novosTitulares >= 4 ? 'completo' : 'aguardando'
            });
            _equipeAtual = { ...time };
        }
        document.getElementById('equipeCodigoSection').classList.add('hidden');
        await _iniciarEscutaTime(time.id);
        irParaStep(2);
        showToast('success', `Você entrou no time "${time.nome}"!`);
    } catch (e) {
        showToast('error', 'Erro ao entrar no time: ' + (e.message || e));
    }
};

function _renderizarInfoTime(time) {
    const nomeEl = document.getElementById('equipeTimeNomeDisplay');
    if (nomeEl) nomeEl.textContent = time.nome || '';
    if (time.logoUrl) {
        const logoEl = document.getElementById('equipeTimeLogo');
        if (logoEl) { logoEl.style.background = 'transparent'; logoEl.innerHTML = `<img src="${time.logoUrl}" class="w-full h-full object-contain p-0.5">`; }
    }
    const isCaptain = time.capitaoId === window.currentUser?.uid;
    const uploadControl = document.getElementById('btnAtualizarLogoTime');
    const uploadText = document.getElementById('equipeLogoOriginalButtonText');
    const uploadHelp = document.getElementById('equipeLogoOriginalHelp');
    if (uploadControl) uploadControl.classList.toggle('hidden', !isCaptain);
    if (uploadText) uploadText.textContent = time.logoOriginalUrl ? 'Atualizar logo original' : 'Enviar logo original';
    if (uploadHelp) {
        uploadHelp.classList.toggle('hidden', !isCaptain);
        uploadHelp.textContent = time.logoOriginalUrl
            ? 'Arquivo original salvo para downloads em alta qualidade.'
            : 'A miniatura antiga não pode ser ampliada com qualidade. Envie novamente o arquivo original.';
    }
}

window.atualizarLogoOriginalTime = async function(input) {
    const file = input?.files?.[0];
    if (!file) return;
    if (!_equipeAtual?.id || _equipeAtual.capitaoId !== window.currentUser?.uid) {
        showToast('error', 'Somente o capitão pode atualizar a logo do time.');
        if (input) input.value = '';
        return;
    }
    try {
        const preparedLogo = await prepareAndUploadTeamProfileLogo(file, _equipeAtual.nome);
        const { doc, updateDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) throw new Error('Firebase não conectado.');
        await updateDoc(doc(db, 'teams', _equipeAtual.id), {
            logoUrl: preparedLogo.thumb,
            logoOriginalUrl: preparedLogo.originalUrl,
            logoOriginalUpdatedAt: serverTimestamp(),
        });
        _equipeAtual = { ..._equipeAtual, logoUrl: preparedLogo.thumb, logoOriginalUrl: preparedLogo.originalUrl };
        _renderizarInfoTime(_equipeAtual);
        showToast('success', 'Logo original salva. O admin já poderá baixar o arquivo sem perda de qualidade.');
    } catch (error) {
        showToast('error', 'Não foi possível atualizar a logo: ' + (error.message || error));
    } finally {
        if (input) input.value = '';
    }
};

async function _iniciarEscutaTime(teamId) {
    if (_equipeListenerUnsubscribe) _equipeListenerUnsubscribe();
    try {
        const { doc, onSnapshot } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        _equipeListenerUnsubscribe = onSnapshot(doc(db, 'teams', teamId), (snap) => {
            if (!snap.exists()) return;
            const time = { id: snap.id, ...snap.data() };
            _equipeAtual = time;
            _renderizarMembrosTime(time);
            _renderizarInfoTime(time);
        });
    } catch (_) {}
}

function _renderizarMembrosTime(time) {
    const membros = time.membros || [];
    const isFreeTeam = isFreeTrainingTeamEvent(time.adminEventId, { isFree: true });
    const titulares = membros.filter(m => m.role !== 'reserva');
    const reservas = membros.filter(m => m.role === 'reserva');
    const ehCapitao = time.capitaoId === window.currentUser?.uid;

    const grid = document.getElementById('equipeMembrosGrid');
    if (!grid) return;
    grid.innerHTML = '';

    if (isFreeTeam) {
        const membersTitle = document.getElementById('equipeMembrosTitulo');
        if (membersTitle) membersTitle.textContent = 'Jogadores (4 a 8)';
        for (let i = 0; i < FREE_TRAINING_TEAM_MAX_MEMBERS; i++) {
            const member = membros[i];
            if (member) {
                const isCaptain = member.uid === time.capitaoId;
                const removeButton = ehCapitao && !isCaptain
                    ? `<button onclick="removerMembroTime('${member.uid}')" class="flex-shrink-0 w-5 h-5 rounded-full bg-red-100 hover:bg-red-200 text-red-500 flex items-center justify-center transition-colors" title="Remover jogador"><i class="fas fa-times text-xs"></i></button>`
                    : '';
                grid.innerHTML += `
                    <div class="equipe-membro-card preenchido">
                        <div class="equipe-avatar">${member.fotoUrl
                            ? `<img src="${member.fotoUrl}" class="w-full h-full object-cover">`
                            : `<span class="text-white font-black text-sm">${(member.nome || '?').charAt(0).toUpperCase()}</span>`}</div>
                        <div class="equipe-membro-info flex-1 min-w-0">
                            <p class="font-semibold text-gray-800 text-xs leading-tight truncate">${member.nome}</p>
                            <p class="text-xs mt-0.5 font-semibold ${isCaptain ? 'text-indigo-500' : 'text-sky-500'}">${isCaptain ? '★ Capitão' : 'Jogador'}</p>
                        </div>
                        ${removeButton}
                    </div>`;
            } else {
                grid.innerHTML += `
                    <div class="equipe-membro-card vazio">
                        <div class="equipe-avatar vazio"><i class="fas fa-user-plus text-gray-300 text-sm"></i></div>
                        <div class="equipe-membro-info">
                            <p class="text-xs text-gray-400 font-medium">Aguardando…</p>
                            <p class="text-xs text-gray-300">Jogador ${i + 1}</p>
                        </div>
                    </div>`;
            }
        }

        const reservasSection = document.getElementById('equipeReservasSection');
        reservasSection?.classList.add('hidden');
        const count = getEquipeMemberCount(time);
        const contEl = document.getElementById('equipeContadorMembros');
        if (contEl) contEl.textContent = `${count}/${FREE_TRAINING_TEAM_MAX_MEMBERS}`;
        const statusEl = document.getElementById('equipeStatusTexto');
        if (statusEl) {
            statusEl.textContent = count >= FREE_TRAINING_TEAM_MAX_MEMBERS
                ? 'Limite de 8 jogadores atingido'
                : count >= FREE_TRAINING_TEAM_MIN_MEMBERS
                    ? 'Mínimo atingido · já pode reservar'
                    : `Faltam ${FREE_TRAINING_TEAM_MIN_MEMBERS - count} jogador${FREE_TRAINING_TEAM_MIN_MEMBERS - count !== 1 ? 'es' : ''}`;
        }

        const inviteSection = document.getElementById('equipeCodigoSection');
        if (inviteSection) inviteSection.classList.toggle('hidden', !ehCapitao || count >= FREE_TRAINING_TEAM_MAX_MEMBERS);
        const aguardando = document.getElementById('equipeAguardandoInfo');
        const completo = document.getElementById('equipeCompletoInfo');
        const btnConfirmar = document.getElementById('btnConfirmarInscricao');
        if (count >= FREE_TRAINING_TEAM_MIN_MEMBERS) {
            aguardando?.classList.add('hidden');
            completo?.classList.remove('hidden');
            const completeBadge = completo?.querySelector('.inline-flex');
            if (completeBadge) completeBadge.innerHTML = '<i class="fas fa-check-circle text-green-500"></i>Equipe pronta para reservar';
            if (btnConfirmar) {
                btnConfirmar.style.display = ehCapitao ? '' : 'none';
                btnConfirmar.innerHTML = '<i class="fas fa-shield-alt mr-2"></i>Escolher horário';
            }
        } else {
            aguardando?.classList.remove('hidden');
            completo?.classList.add('hidden');
            if (btnConfirmar) btnConfirmar.style.display = 'none';
        }
        const btnApagar = document.getElementById('btnApagarTime');
        const btnSair = document.getElementById('btnSairTime');
        if (btnApagar) btnApagar.classList.toggle('hidden', !ehCapitao);
        if (btnSair) btnSair.classList.toggle('hidden', ehCapitao);
        return;
    }

    // Fluxo legado: 4 titulares e até 2 reservas.
    const legacyMembersTitle = document.getElementById('equipeMembrosTitulo');
    if (legacyMembersTitle) legacyMembersTitle.textContent = 'Titulares';
    const legacyCompleteBadge = document.querySelector('#equipeCompletoInfo .inline-flex');
    if (legacyCompleteBadge) legacyCompleteBadge.innerHTML = '<i class="fas fa-check-circle text-green-500"></i>Time Completo!';
    const legacyConfirmButton = document.getElementById('btnConfirmarInscricao');
    if (legacyConfirmButton) legacyConfirmButton.innerHTML = '<i class="fas fa-shield-alt mr-2"></i>Confirmar Inscrição do Time';
    for (let i = 0; i < 4; i++) {
        const m = titulares[i];
        if (m) {
            const isCapitao = m.role === 'capitao';
            // Capitão pode remover qualquer membro (exceto ele mesmo)
            const podeRemover = ehCapitao && !isCapitao;
            const btnRemover = podeRemover
                ? `<button onclick="removerMembroTime('${m.uid}')" class="flex-shrink-0 w-5 h-5 rounded-full bg-red-100 hover:bg-red-200 text-red-500 flex items-center justify-center transition-colors" title="Remover jogador"><i class="fas fa-times text-xs"></i></button>`
                : '';
            grid.innerHTML += `
            <div class="equipe-membro-card preenchido">
                <div class="equipe-avatar">
                    ${m.fotoUrl ? `<img src="${m.fotoUrl}" class="w-full h-full object-cover">` : `<span class="text-white font-black text-sm">${(m.nome || '?').charAt(0).toUpperCase()}</span>`}
                </div>
                <div class="equipe-membro-info flex-1 min-w-0">
                    <p class="font-semibold text-gray-800 text-xs leading-tight truncate">${m.nome}</p>
                    <p class="text-xs mt-0.5 font-semibold ${isCapitao ? 'text-indigo-500' : 'text-sky-500'}">${isCapitao ? '★ Capitão' : 'Titular'}</p>
                </div>
                ${btnRemover}
            </div>`;
        } else {
            grid.innerHTML += `
            <div class="equipe-membro-card vazio">
                <div class="equipe-avatar vazio">
                    <i class="fas fa-user-plus text-gray-300 text-sm"></i>
                </div>
                <div class="equipe-membro-info">
                    <p class="text-xs text-gray-400 font-medium">Aguardando…</p>
                    <p class="text-xs text-gray-300">Slot ${i + 1}</p>
                </div>
            </div>`;
        }
    }

    // Reservas (aparece quando os 4 titulares estiverem completos)
    const reservasSection = document.getElementById('equipeReservasSection');
    const reservasGrid = document.getElementById('equipeReservasGrid');
    if (titulares.length >= 4 && reservasSection) {
        reservasSection.classList.remove('hidden');
        if (reservasGrid) {
            reservasGrid.innerHTML = '';
            for (let i = 0; i < 2; i++) {
                const r = reservas[i];
                if (r) {
                    const btnRemoverR = ehCapitao
                        ? `<button onclick="removerMembroTime('${r.uid}')" class="flex-shrink-0 w-5 h-5 rounded-full bg-red-100 hover:bg-red-200 text-red-500 flex items-center justify-center transition-colors" title="Remover reserva"><i class="fas fa-times text-xs"></i></button>`
                        : '';
                    reservasGrid.innerHTML += `
                    <div class="equipe-membro-card preenchido reserva">
                        <div class="equipe-avatar reserva">
                            ${r.fotoUrl ? `<img src="${r.fotoUrl}" class="w-full h-full object-cover">` : `<span class="text-white font-black text-xs">${(r.nome || '?').charAt(0).toUpperCase()}</span>`}
                        </div>
                        <div class="equipe-membro-info flex-1 min-w-0">
                            <p class="font-semibold text-gray-800 text-xs leading-tight truncate">${r.nome}</p>
                            <p class="text-xs text-orange-500 font-semibold mt-0.5">Reserva</p>
                        </div>
                        ${btnRemoverR}
                    </div>`;
                } else {
                    reservasGrid.innerHTML += `
                    <div class="equipe-membro-card vazio">
                        <div class="equipe-avatar vazio">
                            <i class="fas fa-user-plus text-gray-300 text-xs"></i>
                        </div>
                        <div class="equipe-membro-info">
                            <p class="text-xs text-gray-400">Reserva ${i + 1}</p>
                            <p class="text-xs text-gray-300">Opcional</p>
                        </div>
                    </div>`;
                }
            }
        }
    }

    // Contador e status
    const count = titulares.length;
    const contEl = document.getElementById('equipeContadorMembros');
    if (contEl) contEl.textContent = `${count}/4`;
    const statusEl = document.getElementById('equipeStatusTexto');
    if (statusEl) statusEl.textContent = count >= 4 ? 'Time completo ✓' : `Faltam ${4 - count} jogador${4 - count !== 1 ? 'es' : ''}`;

    // Botão de confirmar (só capitão)
    const aguardando = document.getElementById('equipeAguardandoInfo');
    const completo = document.getElementById('equipeCompletoInfo');
    if (count >= 4) {
        if (aguardando) aguardando.classList.add('hidden');
        if (completo) completo.classList.remove('hidden');
        const btnConfirmar = document.getElementById('btnConfirmarInscricao');
        if (btnConfirmar) btnConfirmar.style.display = ehCapitao ? '' : 'none';
    } else {
        if (aguardando) aguardando.classList.remove('hidden');
        if (completo) completo.classList.add('hidden');
    }

    // Botões Sair/Apagar
    const btnApagar = document.getElementById('btnApagarTime');
    const btnSair = document.getElementById('btnSairTime');
    if (btnApagar) btnApagar.classList.toggle('hidden', !ehCapitao);
    if (btnSair) btnSair.classList.toggle('hidden', ehCapitao);
}

// ── Remover membro do time (capitão) ──
window.removerMembroTime = async function(uid) {
    if (!_equipeAtual || !window.currentUser) return;
    if (_equipeAtual.capitaoId !== window.currentUser.uid) return;
    if (!confirm('Remover este jogador do time?')) return;
    try {
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        const novosMembros = (_equipeAtual.membros || []).filter(m => m.uid !== uid);
        const novosUids = (_equipeAtual.membrosUids || []).filter(u => u !== uid);
        const titulares = novosMembros.filter(m => m.role !== 'reserva').length;
        await updateDoc(doc(db, 'teams', _equipeAtual.id), {
            membros: novosMembros,
            membrosUids: novosUids,
            status: titulares >= 4 ? 'completo' : 'aguardando'
        });
        showToast('success', 'Jogador removido do time');
    } catch (e) {
        showToast('error', 'Erro ao remover jogador: ' + (e.message || e));
    }
};

// ── Sair do time (membro convidado) ──
window.sairDoTime = async function() {
    if (!_equipeAtual || !window.currentUser) return;
    if (_equipeAtual.capitaoId === window.currentUser.uid) return; // capitão não sai, apaga
    if (!confirm(`Sair do time "${_equipeAtual.nome}"?`)) return;
    try {
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        const uid = window.currentUser.uid;
        const novosMembros = (_equipeAtual.membros || []).filter(m => m.uid !== uid);
        const novosUids = (_equipeAtual.membrosUids || []).filter(u => u !== uid);
        const titulares = novosMembros.filter(m => m.role !== 'reserva').length;
        await updateDoc(doc(db, 'teams', _equipeAtual.id), {
            membros: novosMembros,
            membrosUids: novosUids,
            status: titulares >= 4 ? 'completo' : 'aguardando'
        });
        _equipeAtual = null;
        if (_equipeListenerUnsubscribe) { _equipeListenerUnsubscribe(); _equipeListenerUnsubscribe = null; }
        fecharModalEquipe();
        showToast('success', 'Você saiu do time');
    } catch (e) {
        showToast('error', 'Erro ao sair do time: ' + (e.message || e));
    }
};

// ── Apagar time (capitão) ──
window.apagarTime = async function() {
    if (!_equipeAtual || !window.currentUser) return;
    if (_equipeAtual.capitaoId !== window.currentUser.uid) return;
    if (!confirm(`Apagar o time "${_equipeAtual.nome}" permanentemente? Esta ação não pode ser desfeita.`)) return;
    try {
        const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        if (!db) return;
        await deleteDoc(doc(db, 'teams', _equipeAtual.id));
        _equipeAtual = null;
        if (_equipeListenerUnsubscribe) { _equipeListenerUnsubscribe(); _equipeListenerUnsubscribe = null; }
        fecharModalEquipe();
        showToast('success', 'Time apagado com sucesso');
    } catch (e) {
        showToast('error', 'Erro ao apagar time: ' + (e.message || e));
    }
};

// Redimensiona logo para 128×128px e retorna data URL base64 (JPEG 0.7)
// Salvo direto no Firestore → todos os membros veem via listener em tempo real
async function _resizeLogoParaBase64(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const SIZE = 128;
                const canvas = document.createElement('canvas');
                canvas.width = SIZE; canvas.height = SIZE;
                const ctx = canvas.getContext('2d');
                // Corte quadrado centralizado
                const min = Math.min(img.width, img.height);
                const sx = (img.width - min) / 2;
                const sy = (img.height - min) / 2;
                ctx.drawImage(img, sx, sy, min, min, 0, 0, SIZE, SIZE);
                resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = () => resolve(null);
            img.src = e.target.result;
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
    });
}

window.copiarCodigo = function() {
    const codigo = document.getElementById('equipeCodigoDisplay')?.textContent?.trim();
    if (!codigo) return;
    const isFreeTeam = isFreeTrainingTeamEvent(_equipeAdminEventId, { isFree: true });
    const textToCopy = isFreeTeam ? buildFreeTrainingInviteUrl(codigo) : codigo;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(textToCopy)
            .then(() => showToast('success', isFreeTeam ? 'Link do convite copiado!' : `Código ${codigo} copiado!`))
            .catch(() => _copiarFallback(textToCopy, isFreeTeam ? 'Link do convite copiado!' : `Código ${codigo} copiado!`));
    } else { _copiarFallback(textToCopy, isFreeTeam ? 'Link do convite copiado!' : `Código ${codigo} copiado!`); }
};

function buildFreeTrainingInviteUrl(inviteCode) {
    const url = new URL('./', window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('eventoGratuito', FREE_TRAINING_TEAM_EVENT_ID);
    url.searchParams.set('convite', String(inviteCode || '').trim().toUpperCase());
    return url.toString();
}

function _copiarFallback(texto, mensagemSucesso = `Código ${texto} copiado!`) {
    const el = document.createElement('textarea');
    el.value = texto;
    Object.assign(el.style, { position: 'fixed', opacity: '0' });
    document.body.appendChild(el);
    el.select();
    try { document.execCommand('copy'); showToast('success', mensagemSucesso); } catch (_) {}
    document.body.removeChild(el);
}

window.compartilharConvite = function() {
    const codigo = document.getElementById('equipeCodigoDisplay')?.textContent?.trim();
    const nome = _equipeAtual?.nome || 'Meu Time';
    const base = window.location.origin + window.location.pathname;
    const link = isFreeTrainingTeamEvent(_equipeAdminEventId, { isFree: true })
        ? buildFreeTrainingInviteUrl(codigo)
        : `${base}?convite=${codigo}`;
    const msg = `🎮 *${nome}* — PLATAFORMA FREITAS\n\nEntrei no *TREINO GRATUITO* e preciso de você no Time!\n\n🔑 Código: *${codigo}*\n🔗 Entre aqui: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
};

window.confirmarInscricaoEquipe = function() {
    if (!_equipeAtual) { showToast('error', 'Nenhum time carregado'); return; }
    const isFreeTeam = isFreeTrainingTeamEvent(_equipeAdminEventId, { isFree: true });
    const memberCount = getEquipeMemberCount(_equipeAtual);
    if (isFreeTeam && _equipeAtual.adminEventId !== _equipeAdminEventId) {
        showToast('error', 'Este time não pertence ao treino gratuito.');
        return;
    }
    if (isFreeTeam && _equipeAtual.capitaoId !== window.currentUser?.uid) {
        showToast('error', 'Somente o capitão pode inscrever o time.');
        return;
    }
    if (isFreeTeam && (memberCount < FREE_TRAINING_TEAM_MIN_MEMBERS || memberCount > FREE_TRAINING_TEAM_MAX_MEMBERS)) {
        showToast('warning', 'O time precisa ter de 4 a 8 jogadores para reservar.');
        return;
    }
    if (!isFreeTeam && memberCount < 4) { showToast('warning', 'O time precisa de 4 titulares confirmados'); return; }
    fecharModalEquipe();
    showToast('success', `Time "${_equipeAtual.nome}" confirmado! Escolha o horário do treino.`);
    // Usar o evento dinâmico correto (_equipeSlotInfo) se disponível, senão fallback para xtreino-tokens
    const eventoId = isFreeTeam ? _equipeAdminEventId : (_equipeSlotInfo || 'xtreino-tokens');
    if (typeof openScheduleModal === 'function') {
        openScheduleModal(eventoId, {
            skipTeam: true,
            ...(isFreeTeam ? { adminEventId: _equipeAdminEventId } : {}),
        });
    }
};
