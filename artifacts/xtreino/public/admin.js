// ==================== TOAST NOTIFICATION SYSTEM ====================
let confirmResolve = null;
const CAMP_SEMIFINAL_DATES = ['2024-11-22','2024-11-23','2025-11-22','2025-11-23'];
const CAMP_FINAL_DATES = ['2024-11-28','2025-11-28'];
let campSemifinalLinks = {};
let campSemifinalLinksLoaded = false;
let cachedAdminEventNameMap = null;
let currentAdminRoleUnsubscribe = null;
let sellerTrainingState = null;
let sellerTrainingRulesObserver = null;
let currentAdminRoleGeneration = 0;

const adminReportCache = window.AdminReadControl.createReadCache();
async function readAdminReportCollection(name) {
    const uid = window.firebaseAuth?.currentUser?.uid;
    if (!uid) throw new Error('Entre novamente no painel administrativo.');
    adminReportCache.setScope(uid);
    return adminReportCache.read(name, async () => {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        return getDocs(collection(window.firebaseDb, name));
    });
}
window.invalidateAdminReports = () => {
    adminReportCache.clear();
    cachedAdminEventNameMap = null;
};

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
            console.error('❌ Um ou mais elementos do modal não encontrados!');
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
    
    
    if (!confirmResolve) {
        console.error('  ❌ confirmResolve é null! Cancelando...');
        closeConfirmModal();
        return;
    }
    
    
    const resolve = confirmResolve;
    confirmResolve = null; // Limpar ANTES de resolver
    const modal = document.getElementById('confirmModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    resolve(true); // Resolver após limpar
    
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

// Admin RBAC and dashboards - Enhanced Security
(async function(){
  // Security: Check if running in admin context
  if (!window.location.pathname.includes('admin.html') && !window.location.pathname.includes('admin')) {
    console.warn('Admin script loaded outside admin context');
    return;
  }

  // Wait firebase
  const waitReady = () => new Promise(res => {
    const tick = () => {
      if (window.firebaseReady && window.firebaseDb && window.firebaseAuth) {
        
        res();
      } else {
        console.log('⏳ Aguardando inicialização do Firebase...', {
          firebaseReady: window.firebaseReady,
          firebaseDb: !!window.firebaseDb,
          firebaseAuth: !!window.firebaseAuth
        });
        setTimeout(tick, 100);
      }
    };
    tick();
  });
  await waitReady();

  const { onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
  const { collection, getDocs, doc, updateDoc, query, where, orderBy, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

  // Security: Admin email whitelist (configure these)
  const ADMIN_EMAILS = [
    'cleitondouglass@gmail.com',
    'cleitondouglass123@hotmail.com',
    'gilmariofreitas378@gmail.com',
    'gilmariofreitas387@gmail.com',
    'flavetyr@gmail.com'
  ];

  // Security: Session timeout (30 minutes)
  const SESSION_TIMEOUT = 30 * 60 * 1000;
  let sessionTimer = null;

  const authGate = document.getElementById('authGate');
  const dashboard = document.getElementById('dashboard');
  const roleBadge = document.getElementById('roleBadge');
  const loginError = document.getElementById('loginError');
  const loginInfo = document.getElementById('loginInfo');

  // Security: Check if user is authorized admin
  async function isAuthorizedAdmin(user) {
    if (!user || !user.email) return false;    
  
    // Check user role in Firestore
    try {
      
      const userDoc = await getDoc(doc(window.firebaseDb, 'users', user.uid));
      if (!userDoc.exists()) {       
        
        // Criar documento do usuário automaticamente
        const { setDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const userData = {
          email: user.email,
          displayName: user.displayName || user.email.split('@')[0],
          role: 'socio', // Definir como socio por padrão
          createdAt: new Date(),
          lastLogin: Date.now()
        };
        
        await setDoc(doc(window.firebaseDb, 'users', user.uid), userData);
        
        
        // Agora tentar novamente
        const newUserDoc = await getDoc(doc(window.firebaseDb, 'users', user.uid));
        if (!newUserDoc.exists()) {
          
          return false;
        }
        
        const newUserData = newUserDoc.data();
        const role = (newUserData.role || '').toLowerCase();
        
        
        if (role === 'socio' || role === 'sócio' || role === 'ceo') {
          
          return true;
        }
        
        return false;
      }
      
      const userData = userDoc.data();
      const role = (userData.role || '').toLowerCase();
      
      
      
      
      // Para socio, permitir acesso total
      if (role === 'socio' || role === 'sócio' || role === 'ceo') {
        
        return true;
      }
      
      const isAuthorized = ['admin', 'staff', 'gerente', 'vendedor', 'design', 'designer', 'desgin',
                            'moderador', 'operador', 'suporte', 'streamer'].includes(role);
      return isAuthorized;
    } catch (error) {
      console.error('❌ Erro ao verificar cargo:', error);
      return false;
    }
  }

  // Security: Session management
  function startSessionTimer() {
    if (sessionTimer) clearTimeout(sessionTimer);
    sessionTimer = setTimeout(() => {
      
      logout();
    }, SESSION_TIMEOUT);
  }

  function resetSessionTimer() {
    startSessionTimer();
  }

  // Security: Enhanced logout
  async function logout() {
    try {
      await signOut(window.firebaseAuth);
      sessionStorage.removeItem('adminSession');
      localStorage.removeItem('adminSession');
      if (sessionTimer) clearTimeout(sessionTimer);
      showAuthGate();
    } catch (error) {
      console.error('Logout error:', error);
    }
  }

  // Security: Show login form
  function showAuthGate() {
    authGate.classList.remove('hidden');
    dashboard.classList.add('hidden');
    document.body.style.overflow = 'auto';
  }

  // Security: Show dashboard
  function showDashboard(userRole) {
    const normalizedRole = String(userRole || '').toLowerCase().trim();
    window._sellerTrainingComplete = null;
    window._sellerTrainingInitialRoute = normalizedRole === 'vendedor';
    sellerTrainingState = null;
    window.adminRoleLower = normalizedRole;
    authGate.classList.add('hidden');
    // Aplicar permissões ANTES de exibir o dashboard — evita flash de conteúdo não autorizado
    window.visibilityApplied = false;
    window.lastAppliedRole = null;
    controlSectionVisibility(normalizedRole);
    dashboard.classList.remove('hidden');
    setView(normalizedRole);
    startSessionTimer();
  }
  
  // Expor showDashboard globalmente imediatamente
  window.showDashboard = showDashboard;

  // ===== MATRIZ DE PERMISSÕES POR CARGO =====
  const ROLE_SECTIONS = {
    // CEO: tudo liberado
    ceo: ['sectionKPIs','sectionFilters','sectionCharts','sectionUsers','sectionOrders',
          'sectionTokenStats','sectionUsersManagement','sectionTokens','sectionCoupons',
          'sectionCouponUsage','sectionAffiliates','sectionAffiliateSales','sectionAffiliatePayouts',
          'sectionSellerCentral',
          'sectionPasseBooyah','sectionHighlights','sectionNews',
          'sectionProducts','sectionEvents','sectionMarketReports','sectionShirtOrders',
          'sectionSchedules','sectionEventLinks','sectionAdminHistory','sectionResetData','sectionRoomCreation','sectionFreefireScoring','sectionSpecLogos',
          'sectionRanking'],
    // SOCIO: tudo, somente visualização (sem reset)
    socio: ['sectionKPIs','sectionFilters','sectionCharts','sectionUsers','sectionOrders',
            'sectionTokenStats','sectionUsersManagement','sectionTokens','sectionCoupons',
            'sectionCouponUsage','sectionAffiliates','sectionAffiliateSales','sectionAffiliatePayouts',
            'sectionPasseBooyah','sectionHighlights','sectionNews',
          'sectionProducts','sectionEvents','sectionShirtOrders',
            'sectionSchedules','sectionEventLinks','sectionAdminHistory','sectionFreefireScoring','sectionSpecLogos',
            'sectionRanking'],
    // GERENTE: tudo, EXCETO aba principal completa (KPIs, filtros, gráficos, pedidos, tokenStats)
    gerente: ['sectionUsers','sectionUsersManagement',
              'sectionTokens','sectionCoupons','sectionCouponUsage',
              'sectionSellerCentral','sectionPasseBooyah',
              'sectionHighlights','sectionNews','sectionProducts','sectionEvents',
              'sectionShirtOrders','sectionSchedules','sectionEventLinks',
              'sectionAdminHistory','sectionRoomCreation','sectionFreefireScoring','sectionSpecLogos',
              'sectionRanking'],
    // DESIGNER: apenas conteúdo (destaques, notícias, produtos, eventos) — sem camisas, sem horários
    designer: ['sectionHighlights','sectionNews','sectionProducts','sectionEvents'],
    // VENDEDOR: somente a Central de Vendedores
    vendedor: ['sectionSellerCentral','sectionSellerTraining'],
    // ADMIN: placar do Free Fire e ferramentas do Ranking
    admin: ['sectionFreefireScoring','sectionRanking'],
    // STAFF: eventos e criação manual de salas
    staff: ['sectionEvents','sectionRoomCreation'],
    // MODERADOR: igual ao staff
    moderador: ['sectionEvents','sectionRoomCreation'],
    // OPERADOR: mesmo acesso do vendedor (sem aba principal)
    operador: ['sectionUsers','sectionUsersManagement',
               'sectionTokens','sectionCoupons','sectionCouponUsage','sectionAffiliates',
               'sectionAffiliateSales','sectionAffiliatePayouts','sectionPasseBooyah','sectionShirtOrders','sectionSpecLogos',
               'sectionProducts'],
    // SUPORTE: tokens, camisas
    suporte: ['sectionTokens','sectionShirtOrders'],
    // STREAMER: somente download de logos SPEC
    streamer: ['sectionSpecLogos'],
    // Aliases
    'sócio': null, // tratado abaixo
    'desgin': null,
    'design': null,
  };
  window.ROLE_SECTIONS = ROLE_SECTIONS;

  const ALL_SECTIONS = ['sectionKPIs','sectionFilters','sectionCharts','sectionUsers','sectionOrders',
    'sectionTokenStats','sectionUsersManagement','sectionTokens','sectionCoupons','sectionCouponUsage',
    'sectionAffiliates','sectionAffiliateSales','sectionAffiliatePayouts','sectionAffiliatePanel','sectionSellerCentral','sectionSellerTraining','sectionPasseBooyah',
    'sectionHighlights','sectionNews','sectionProducts','sectionEvents','sectionShirtOrders',
    'sectionMarketReports',
    'sectionSchedules','sectionEventLinks','sectionAdminHistory','sectionResetData','sectionRoomCreation','sectionFreefireScoring','sectionSpecLogos',
    'sectionRanking',
  ];

  // Control section visibility based on role
  function controlSectionVisibility(userRole) {
    const role = (userRole || '').toLowerCase().trim();

    if (window.lastAppliedRole === role && window.visibilityApplied && role !== 'admin') return;
    window.lastAppliedRole = role;
    window.visibilityApplied = true;
    
    // Resolve aliases
    const resolvedRole = (role === 'sócio') ? 'socio'
      : (role === 'desgin' || role === 'design') ? 'designer'
      : role;

    // Ocultar todas as seções primeiro
    ALL_SECTIONS.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    const trainingAwardSection = document.getElementById('sectionPremiacaoTreino');
    if (trainingAwardSection) {
      const hideTrainingAward = ['admin', 'streamer'].includes(resolvedRole);
      trainingAwardSection.hidden = hideTrainingAward;
      trainingAwardSection.setAttribute('aria-hidden', String(hideTrainingAward));
      if (hideTrainingAward) {
        trainingAwardSection.style.setProperty('display', 'none', 'important');
      } else {
        trainingAwardSection.style.removeProperty('display');
      }
    }

    // Determinar seções permitidas para o cargo
    const allowed = ROLE_SECTIONS[resolvedRole] || [];

    // Mostrar seções permitidas
    // Usar display='' (remove override inline) para que Tailwind/CSS natural seja respeitado
    // Seções grid ficam como grid, seções block ficam como block
    window._adminAllowedSections = allowed.slice();
    allowed.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = '';
        el.classList.remove('hidden');
      }
    });

    // Atualizar sidebar: ocultar links sem permissão (usa adminNav)
    document.querySelectorAll('.sidebar-link[onclick*="adminNav"]').forEach(btn => {
      const match = btn.getAttribute('onclick').match(/adminNav\s*\(\s*['"][^'"]*['"]\s*,\s*['"](\w+)['"]/);
      if (match) {
        const sectionId = match[1];
        const hasAccess = allowed.includes(sectionId);
        const li = btn.closest('li');
        if (li) li.style.display = hasAccess ? '' : 'none';
      }
    });
    const refreshRoleButton = document.getElementById('btnRefreshRole');
    if (refreshRoleButton) refreshRoleButton.style.display = resolvedRole === 'admin' ? 'none' : '';

    // sectionKPIs: controla via classe no <html> (CSS !important — imune a qualquer override)
    if (['ceo','socio'].includes(resolvedRole)) {
      document.documentElement.classList.add('kpis-enabled');
    } else {
      document.documentElement.classList.remove('kpis-enabled');
    }

    // Ocultar labels de categoria quando todos os itens estão escondidos
    document.querySelectorAll('.sidebar-section-label').forEach(label => {
      const ul = label.nextElementSibling;
      if (ul && ul.classList.contains('sidebar-menu')) {
        const hasVisible = Array.from(ul.querySelectorAll('li')).some(li => li.style.display !== 'none');
        label.style.display = hasVisible ? '' : 'none';
      }
    });

    // A primeira tela depende do cargo e da rota solicitada. Admins começam em
    // Conteúdo > Horários; os demais cargos começam no primeiro menu permitido.
    const pageNames = ['principal', 'usuarios', 'financeiro', 'conteudo', 'operacoes', 'campeonato'];
    const hashPage = (window.location.hash || '').replace(/^#/, '').trim();
    const validHashPage = pageNames.includes(hashPage);
    const sectionForButton = (button) => {
      const match = button?.getAttribute('onclick')?.match(/adminNav\s*\(\s*['"][^'"]*['"]\s*,\s*['"](\w+)['"]/);
      return match?.[1] || null;
    };
    const pageForSection = (sectionId) => pageNames.find(page => {
      const pageElement = document.getElementById('page-' + page);
      const sectionElement = document.getElementById(sectionId);
      return pageElement && sectionElement && pageElement.contains(sectionElement);
    }) || (sectionId === 'sectionAffiliatePanel' ? 'financeiro' : null);
    const permittedLinks = Array.from(document.querySelectorAll('.sidebar-link[data-page]'))
      .map(button => ({ button, page: button.dataset.page, sectionId: sectionForButton(button) }))
      .filter(item => item.sectionId && allowed.includes(item.sectionId)
        && item.button.closest('li')?.style.display !== 'none');

    let selectedSection = window._activeAdminSection;
    let selectedPage = window._activeAdminPage;
    const selectedPageElement = selectedPage && document.getElementById('page-' + selectedPage);
    const selectedSectionElement = selectedSection && document.getElementById(selectedSection);
    const selectedMatchesRoute = !validHashPage
      || (selectedPage === hashPage && selectedPageElement?.contains(selectedSectionElement));

    if (resolvedRole === 'afiliado') {
      selectedSection = 'sectionAffiliatePanel';
    } else if (resolvedRole === 'vendedor' && window._sellerTrainingComplete !== true) {
      selectedSection = 'sectionSellerTraining';
      selectedPage = 'financeiro';
      selectedPage = 'financeiro';
    } else if (!allowed.includes(selectedSection) || !selectedMatchesRoute) {
      const scheduleLink = permittedLinks.find(item => item.sectionId === 'sectionSchedules');
      const requestedPageLink = validHashPage
        ? permittedLinks.find(item => item.page === hashPage)
        : null;
      const contentScheduleLink = permittedLinks.find(item =>
        item.page === 'conteudo' && item.sectionId === 'sectionSchedules');
      const fallback = (!validHashPage || hashPage === 'conteudo')
        ? (contentScheduleLink || scheduleLink || requestedPageLink || permittedLinks[0])
        : (requestedPageLink || permittedLinks[0]);
      selectedSection = fallback?.sectionId || allowed[0] || null;
      selectedPage = fallback?.page || pageForSection(selectedSection) || 'conteudo';
    }

    if (selectedSection && selectedPage) {
      window._activeAdminSection = selectedSection;
      window._activeAdminPage = selectedPage;
      window._adminActiveSections = window._adminActiveSections || {};
      window._adminActiveSections[selectedPage] = selectedSection;
      // Se a rota solicitada não é permitida para este cargo, encaminhar para
      // a primeira seção autorizada em vez de mostrar uma página vazia.
      if (validHashPage && selectedPage !== hashPage) {
        try {
          history.replaceState(null, '', `${location.pathname}${location.search}#${selectedPage}`);
        } catch (_) {}
      }
    }

    // Para compatibilidade - manter variáveis antigas
    const sectionKPIs = document.getElementById('sectionKPIs');
    const sectionFilters = document.getElementById('sectionFilters');
    const sectionCharts = document.getElementById('sectionCharts');
    const sectionUsers = document.getElementById('sectionUsers');
    const sectionTokenStats = document.getElementById('sectionTokenStats');
    const sectionUsersManagement = document.getElementById('sectionUsersManagement');
    const sectionTokens = document.getElementById('sectionTokens');
    const sectionCoupons = document.getElementById('sectionCoupons');
    const sectionCouponUsage = document.getElementById('sectionCouponUsage');
    const sectionAffiliates = document.getElementById('sectionAffiliates');
    const sectionAffiliateSales = document.getElementById('sectionAffiliateSales');
    const sectionPasseBooyah = document.getElementById('sectionPasseBooyah');
    const sectionHighlights = document.getElementById('sectionHighlights');
    const sectionNews = document.getElementById('sectionNews');
    const sectionProducts = document.getElementById('sectionProducts');
    const sectionEventsSection = document.getElementById('sectionEvents');
    const sectionSchedules = document.getElementById('sectionSchedules');
    const sectionAdminHistory = document.getElementById('sectionAdminHistory');
    const sectionAffiliatePanel = document.getElementById('sectionAffiliatePanel');
    
    // Afiliado: Apenas painel de afiliado (mantido para compatibilidade)
    if (role === 'afiliado') {
      ALL_SECTIONS.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
      const panel = document.getElementById('sectionAffiliatePanel');
      if (panel) { panel.style.display = 'block'; panel.classList.remove('hidden'); }
    }
  }
  // ===== SEÇÕES EDITÁVEIS POR CARGO =====
  // null = readonly total | [] = todas as seções visíveis | [...] = seções específicas
  const ROLE_EDIT_SECTIONS = {
    ceo:      null,   // edição total
    socio:    [],     // somente leitura
    gerente:  null,   // edição total nas seções visíveis
    vendedor: ['#sectionSellerCentral','#sectionSellerTraining','#adminSidebarToggle','#btnRefreshRole','#btnLogout'],
    designer: ['#sectionHighlights','#sectionNews','#sectionProducts','#sectionEvents'],
    staff:    ['#sectionEvents','#sectionRoomCreation','#lobbitoRoomsModal'],
    moderador:['#sectionEvents','#sectionRoomCreation','#lobbitoRoomsModal'],
    operador: ['#sectionUsers','#sectionUsersManagement',
               '#sectionTokens','#sectionCoupons','#sectionCouponUsage','#sectionAffiliates',
               '#sectionAffiliateSales','#sectionPasseBooyah','#sectionShirtOrders',
               '#sectionProducts','#sectionSpecLogos'],
    suporte:  ['#sectionTokens','#sectionShirtOrders'],
    streamer: ['#sectionSpecLogos', '.sidebar-link', '#btnLogout'],
    admin:    ['#sectionFreefireScoring','#sectionRanking','.sidebar-link','#adminSidebarToggle','#btnLogout'],
  };

  function controlEditPermissions(userRole) {
    const role = (userRole || '').toLowerCase()
      .replace('sócio','socio').replace('desgin','designer').replace('design','designer');

    const allEditable = [
      ...document.querySelectorAll('input, textarea, select'),
      ...document.querySelectorAll('button'),
      ...document.querySelectorAll('.edit-btn,.save-btn,.delete-btn,.add-btn,[class*="btn"]'),
      ...document.querySelectorAll('[contenteditable="true"]'),
    ];

    const editSections = ROLE_EDIT_SECTIONS[role];

    if (editSections === null) {
      // Acesso total
      allEditable.forEach(el => {
        if (!el.hasAttribute('data-temp-disabled')) {
          el.disabled = false; el.readOnly = false;
          el.style.pointerEvents = 'auto'; el.style.opacity = '1';
        }
      });
      return;
    }

    if (editSections.length === 0) {
      // Somente leitura total (SOCIO)
      allEditable.forEach(el => {
        el.disabled = true; el.readOnly = true;
        el.style.pointerEvents = 'none'; el.style.opacity = '0.5';
      });
      return;
    }

    // Edição limitada a seções específicas
    const selectorStr = editSections.join(',');
    allEditable.forEach(el => {
      const inAllowed = el.closest(selectorStr);
      if (inAllowed && !el.hasAttribute('data-temp-disabled')) {
        el.disabled = false; el.readOnly = false;
        el.style.pointerEvents = 'auto'; el.style.opacity = '1';
      } else {
        el.disabled = true; el.readOnly = true;
        el.style.pointerEvents = 'none'; el.style.opacity = '0.5';
      }
    });
  }

  // Security: Show login error
  function showLoginError(message) {
    loginError.textContent = message;
    loginError.classList.remove('hidden');
    setTimeout(() => {
      loginError.classList.add('hidden');
    }, 5000);
  }

  function showLoginInfo(message) {
    if (!loginInfo) return;
    loginInfo.textContent = message;
    loginInfo.classList.remove('hidden');
    setTimeout(() => {
      loginInfo.classList.add('hidden');
    }, 7000);
  }

  // Forgot password handler
  const forgotBtn = document.getElementById('btnForgotPassword');
  if (forgotBtn) {
    forgotBtn.addEventListener('click', async () => {
      try {
        const emailInput = document.getElementById('adminEmail');
        const email = (emailInput?.value || '').trim();
        if (!email) {
          showLoginError('Informe seu email para redefinir a senha.');
          return;
        }
        await sendPasswordResetEmail(window.firebaseAuth, email);
        showLoginInfo('Enviamos um email com o link para redefinir sua senha.');
      } catch (err) {
        console.error('Erro ao enviar reset de senha:', err);
        const msg = (err && err.code) ? String(err.code) : 'Falha ao enviar email de redefinição.';
        showLoginError(msg.replace('auth/', '').replaceAll('-', ' '));
      }
    });
  }

  function setView(authRole){
    const role = String(authRole || '').toLowerCase().trim();
    window.adminRoleLower = role;
    roleBadge.textContent = `Permissão: ${authRole||'desconhecida'}`;

    // Aplicar visibilidade imediatamente (solução definitiva — sem esperar 1500ms)
    window.visibilityApplied = false;
    controlSectionVisibility(role);

    // Reaplicar permissões de edição após DOM estabilizar
    setTimeout(() => {
      window.visibilityApplied = false;
      controlSectionVisibility(role);
      controlEditPermissions(role);
    }, 800);
  }

  // Variáveis de paginação
  let usuariosData = [];
  let usuariosPage = 1;
  const usuariosPerPage = 5;
  
  let tokensData = [];
  let tokensPage = 1;
  const tokensPerPage = 3;
  
  let tokenUsageData = [];
  let tokenUsagePage = 1;
  const tokenUsagePerPage = 3;
  
  let confirmedOrdersData = [];
  let confirmedOrdersPage = 1;
  const confirmedOrdersPerPage = 10;
  let confirmedOrdersSearchTerm = '';

  // Função para carregar usuários do Firestore
  async function carregarUsuarios() {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;

    try {
      // Verificar se Firebase está inicializado
      if (!window.firebaseDb) {
        console.error('❌ Firebase não inicializado - carregarUsuarios');
        return;
      }
      
      
      // Buscar usuários no Firestore
      const usersRef = collection(window.firebaseDb, 'users');
      const snapshot = await getDocs(usersRef);
      
      
      // Armazenar todos os dados
      usuariosData = [];
      snapshot.forEach(doc => {
        usuariosData.push({
          id: doc.id,
          ...doc.data()
        });
      });
      
      // Atualizar contador
      document.getElementById('usersCount').textContent = `${usuariosData.length} usuários`;
      
      // Mostrar primeira página
      mostrarUsuariosPagina(1);
      
    } catch (error) {
      console.error('Erro ao carregar usuários:', error);
      tbody.innerHTML = '<tr><td colspan="2" class="py-6 text-center text-red-500">Erro ao carregar usuários</td></tr>';
    }
  }

  // Função para mostrar usuários da página específica
  function mostrarUsuariosPagina(pagina) {
    const tbody = document.getElementById('usersTableBody');
    const startIndex = (pagina - 1) * usuariosPerPage;
    const endIndex = startIndex + usuariosPerPage;
    const usuariosPagina = usuariosData.slice(startIndex, endIndex);
    
    // Limpar tabela
    tbody.innerHTML = '';
    
    // Adicionar usuários da página
    usuariosPagina.forEach(user => {
      const row = document.createElement('tr');
      row.className = 'border-b border-gray-100 hover:bg-gray-50';
      
      row.innerHTML = `
        <td class="py-2 px-2">${user.email || 'Email não informado'}</td>
        <td class="py-2 px-2">
          <select class="role-select border border-gray-300 rounded px-2 py-1 text-xs" data-uid="${user.id}">
            <option value="Ceo" ${(user.role||'').toLowerCase() === 'ceo' ? 'selected' : ''}>CEO – Acesso Total</option>
            <option value="Socio" ${(user.role||'').toLowerCase() === 'socio' ? 'selected' : ''}>SOCIO – Visualização Total</option>
            <option value="Gerente" ${(user.role||'').toLowerCase() === 'gerente' ? 'selected' : ''}>Gerente – Sem Dashboard/Pagamentos</option>
            <option value="Vendedor" ${(user.role||'').toLowerCase() === 'vendedor' ? 'selected' : ''}>Vendedor – Central de Vendedores</option>
            <option value="Designer" ${['designer','design','desgin'].includes((user.role||'').toLowerCase()) ? 'selected' : ''}>Designer – Produtos/Eventos/Conteúdo</option>
            <option value="Staff" ${['staff','admin'].includes((user.role||'').toLowerCase()) ? 'selected' : ''}>Staff – Eventos</option>
          </select>
        </td>
      `;
      
      tbody.appendChild(row);
    });
    
    // Atualizar informações de paginação
    const totalPages = Math.ceil(usuariosData.length / usuariosPerPage);
    document.getElementById('usersPageInfo').textContent = `Página ${pagina} de ${totalPages}`;
    
    // Gerar botões de paginação
    gerarBotoesPaginacao('usersPagination', pagina, totalPages, (p) => mostrarUsuariosPagina(p));
    
    // Adicionar event listener para mudanças de role
    tbody.addEventListener('change', alterarRole);
  }

  // Função para gerar botões de paginação
  function gerarBotoesPaginacao(containerId, paginaAtual, totalPaginas, callback) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    
    if (totalPaginas <= 1) return;
    
    // Botão anterior
    if (paginaAtual > 1) {
      const prevBtn = document.createElement('button');
      prevBtn.textContent = '«';
      prevBtn.className = 'px-2 py-1 text-xs bg-gray-200 hover:bg-gray-300 rounded';
      prevBtn.onclick = () => callback(paginaAtual - 1);
      container.appendChild(prevBtn);
    }
    
    // Números das páginas
    const startPage = Math.max(1, paginaAtual - 2);
    const endPage = Math.min(totalPaginas, paginaAtual + 2);
    
    for (let i = startPage; i <= endPage; i++) {
      const pageBtn = document.createElement('button');
      pageBtn.textContent = i;
      pageBtn.className = `px-2 py-1 text-xs rounded ${i === paginaAtual ? 'bg-blue-500 text-white' : 'bg-gray-200 hover:bg-gray-300'}`;
      pageBtn.onclick = () => callback(i);
      container.appendChild(pageBtn);
    }
    
    // Botão próximo
    if (paginaAtual < totalPaginas) {
      const nextBtn = document.createElement('button');
      nextBtn.textContent = '»';
      nextBtn.className = 'px-2 py-1 text-xs bg-gray-200 hover:bg-gray-300 rounded';
      nextBtn.onclick = () => callback(paginaAtual + 1);
      container.appendChild(nextBtn);
    }
  }
  // Função para alterar role do usuário
  async function alterarRole(event) {
    if (!event.target.classList.contains('role-select')) return;
    
    const select = event.target;
    const uid = select.getAttribute('data-uid');
    const novoRole = select.value;
    const email = select.closest('tr').querySelector('td:first-child').textContent;
    
    // Desabilitar select durante a operação
    select.disabled = true;
    select.style.opacity = '0.6';
    select.setAttribute('data-temp-disabled', 'true');
    
    try {
      // Atualizar no Firestore
      const userRef = doc(window.firebaseDb, 'users', uid);
      await updateDoc(userRef, { role: novoRole });
      
      // Mostrar sucesso
      alert(`Role de ${email} alterado para ${novoRole} com sucesso!`);
      
    } catch (error) {
      console.error('Erro ao alterar role:', error);
      alert('Erro ao alterar role. Tente novamente.');
      
      // Reverter select para valor anterior
      select.value = select.getAttribute('data-original-value') || 'Vendedor';
    } finally {
      // Reabilitar select
      select.disabled = false;
      select.style.opacity = '1';
      select.removeAttribute('data-temp-disabled');
    }
  }

  // Função para carregar dados de tokens
  async function carregarDadosTokens() {
    try {
      // Verificar se Firebase está inicializado
      if (!window.firebaseDb) {
        console.error('❌ Firebase não inicializado - carregarDadosTokens');
        return;
      }
      
      // 
      // Buscar pedidos de tokens
      const ordersRef = collection(window.firebaseDb, 'orders');
      const ordersSnapshot = await getDocs(ordersRef);
      // 
      
      tokensData = [];
      ordersSnapshot.forEach(doc => {
        const order = doc.data();
        const status = String(order.status || '').toLowerCase();
        const descriptorRaw = order.description || order.item || order.itemName || order.title || '';
        const descriptor = String(descriptorRaw).toLowerCase();
        // Log detalhado removido
        // Considera tokens se houver menção a "token" em qualquer campo descritivo
        if (descriptor.includes('token')) {
          // Apenas pedidos pagos/confirmados entram nas compras
          if (['paid','approved','confirmed'].includes(status)) {
            const originalDate = order.createdAt ? (order.createdAt.seconds ? new Date(order.createdAt.seconds * 1000) : new Date(order.createdAt)) : new Date(order.timestamp || 0);
            // Tenta extrair quantidade de tokens do texto
            const m = String(descriptorRaw).match(/(\d+)\s*token/i);
            const tokenQty = m ? parseInt(m[1]) : (order.tokens || 1);
            tokensData.push({
              id: doc.id,
              cliente: order.customer || order.customerName || order.buyerEmail || 'Cliente não informado',
              pacote: order.item || order.itemName || order.title || 'Pacote de Tokens',
              tokens: tokenQty,
              valor: order.amount || order.total || 0,
              data: originalDate.toLocaleDateString('pt-BR'),
              originalDate: originalDate
            });
          }
        }
      });
      
      // Ordenar por data (mais recentes primeiro) - usar timestamp original
      tokensData.sort((a, b) => {
        const dateA = a.originalDate || new Date(0);
        const dateB = b.originalDate || new Date(0);
        return dateB - dateA;
      });
      
      // Elementos legados podem não existir mais — usar null guard
      const _tcEl = document.getElementById('tokensCount');
      const _tpEl = document.getElementById('totalTokensPurchased');
      if (_tcEl) _tcEl.textContent = `${tokensData.length} compras`;
      if (_tpEl) _tpEl.textContent = tokensData.length;

      // Mostrar primeira página apenas se tabela existir
      if (document.getElementById('tokensTbody')) mostrarTokensPagina(1);
      
    } catch (error) {
      console.error('Erro ao carregar dados de tokens:', error);
    }
  }

  // Função para mostrar tokens da página específica
  function mostrarTokensPagina(pagina) {
    const tbody = document.getElementById('tokensTbody');
    if (!tbody) return;
    const startIndex = (pagina - 1) * tokensPerPage;
    const endIndex = startIndex + tokensPerPage;
    const tokensPagina = tokensData.slice(startIndex, endIndex);
    
    // Limpar tabela
    tbody.innerHTML = '';
    
    // Adicionar tokens da página
    tokensPagina.forEach(token => {
      const row = document.createElement('tr');
      row.className = 'border-b border-gray-100 hover:bg-gray-50';
      
      row.innerHTML = `
        <td class="py-1 px-1 text-xs">${token.cliente}</td>
        <td class="py-1 px-1 text-xs">${token.pacote}</td>
        <td class="py-1 px-1 text-xs">${token.tokens}</td>
        <td class="py-1 px-1 text-xs">${token.valor}</td>
        <td class="py-1 px-1 text-xs">${token.data}</td>
      `;
      
      tbody.appendChild(row);
    });
    
    // Atualizar informações de paginação
    const totalPages = Math.ceil(tokensData.length / tokensPerPage);
    document.getElementById('tokensPageInfo').textContent = `Página ${pagina} de ${totalPages}`;
    
    // Gerar botões de paginação
    gerarBotoesPaginacao('tokensPurchasesPagination', pagina, totalPages, (p) => mostrarTokensPagina(p));
  }

  // Função para carregar dados de uso de tokens
  async function carregarDadosUsoTokens() {
    try {
      // Verificar se Firebase está inicializado
      if (!window.firebaseDb) {
        console.error('❌ Firebase não inicializado - carregarDadosUsoTokens');
        return;
      }
      
      // Buscar registros de uso de tokens
      const registrationsRef = collection(window.firebaseDb, 'registrations');
      const registrationsSnapshot = await getDocs(registrationsRef);
      
      tokenUsageData = [];
      registrationsSnapshot.forEach(doc => {
        const reg = doc.data();
        if (reg.paidWithTokens) {
          const originalDate = reg.createdAt ? (reg.createdAt.seconds ? new Date(reg.createdAt.seconds * 1000) : new Date(reg.createdAt)) : new Date(0);
          tokenUsageData.push({
            id: doc.id,
            cliente: reg.email || 'Cliente não informado',
            evento: resolveEventName(reg.eventType, reg.title || 'Evento'),
            tokens: reg.tokensUsed || '1',
            data: originalDate.toLocaleString('pt-BR'),
            originalDate: originalDate
          });
        }
      });
      
      // Ordenar por data (mais recentes primeiro) - usar timestamp original
      tokenUsageData.sort((a, b) => {
        const dateA = a.originalDate || new Date(0);
        const dateB = b.originalDate || new Date(0);
        return dateB - dateA;
      });
      
      const _tuEl = document.getElementById('totalTokensUsed');
      if (_tuEl) _tuEl.textContent = tokenUsageData.length;

      if (document.getElementById('tokenUsageTbody')) mostrarUsoTokensPagina(1);
      
    } catch (error) {
      console.error('Erro ao carregar dados de uso de tokens:', error);
    }
  }

  // Função para mostrar uso de tokens da página específica
  function mostrarUsoTokensPagina(pagina) {
    const tbody = document.getElementById('tokenUsageTbody');
    if (!tbody) return;
    const startIndex = (pagina - 1) * tokenUsagePerPage;
    const endIndex = startIndex + tokenUsagePerPage;
    const tokenUsagePagina = tokenUsageData.slice(startIndex, endIndex);
    
    // Limpar tabela
    tbody.innerHTML = '';
    
    // Adicionar uso de tokens da página
    tokenUsagePagina.forEach(usage => {
      const row = document.createElement('tr');
      row.className = 'border-b border-gray-100 hover:bg-gray-50';
      
      row.innerHTML = `
        <td class="py-1 px-1 text-xs">${usage.cliente}</td>
        <td class="py-1 px-1 text-xs">${usage.evento}</td>
        <td class="py-1 px-1 text-xs">${usage.tokens}</td>
        <td class="py-1 px-1 text-xs">${usage.data}</td>
      `;
      
      tbody.appendChild(row);
    });
    
    // Atualizar informações de paginação
    const totalPages = Math.ceil(tokenUsageData.length / tokenUsagePerPage);
    
    // Gerar botões de paginação
    gerarBotoesPaginacao('tokenUsagePagination', pagina, totalPages, (p) => mostrarUsoTokensPagina(p));
  }

  // Função para carregar pedidos confirmados
  async function carregarPedidosConfirmados() {
    try {
      // Verificar se Firebase está inicializado
      if (!window.firebaseDb) {
        console.error('❌ Firebase não inicializado - carregarPedidosConfirmados');
        return;
      }
      const searchInput = document.getElementById('confirmedSearch');
      if (searchInput && searchInput.dataset.confirmedSearchBound !== 'true') {
        searchInput.dataset.confirmedSearchBound = 'true';
        searchInput.addEventListener('input', () => {
          confirmedOrdersSearchTerm = searchInput.value || '';
          confirmedOrdersPage = 1;
          mostrarPedidosConfirmadosPagina(1);
        });
      }

      // Reutiliza o cache atual da coleção; a busca abaixo é somente em memória.
      const [ordersSnapshot, eventNameMap] = await Promise.all([
        readAdminReportCollection('orders'),
        loadAdminEventNameMap(),
      ]);

      confirmedOrdersData = [];
      ordersSnapshot.forEach(doc => {
        const order = doc.data() || {};
        if (!['paid', 'approved', 'confirmed'].includes(String(order.status || '').toLowerCase())) return;
        confirmedOrdersData.push(normalizeConfirmedOrder(order, doc.id, eventNameMap));
      });
      
      // Ordenar por data (mais recentes primeiro)
      confirmedOrdersData.sort((a, b) => {
        return (b.originalDate?.getTime() || 0) - (a.originalDate?.getTime() || 0);
      });

      // Mostrar primeira página
      mostrarPedidosConfirmadosPagina(1);
      
    } catch (error) {
      console.error('Erro ao carregar pedidos confirmados:', error);
      const tbody = document.getElementById('confirmedTbody');
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="5" class="confirmed-state confirmed-state-error">Não foi possível carregar os pedidos confirmados. Atualize o painel para tentar novamente.</td></tr>';
      }
    }
  }
  window.reloadConfirmedOrders = () => carregarPedidosConfirmados();

  function normalizeConfirmedOrder(order, id, eventNameMap = null) {
    const firstText = (...values) => values
      .map(value => String(value ?? '').trim())
      .find(value => value && value !== '[object Object]') || '';
    const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
    const isPhone = value => {
      const text = String(value ?? '').trim();
      const digits = text.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15 && /^[+\d().\s-]+$/.test(text);
    };
    const customerField = firstText(order.customer);
    const eventOrder = String(order.type || '').toLowerCase() === 'event' || Boolean(order.eventType);
    const email = firstText(
      isEmail(order.buyerEmail) ? order.buyerEmail : '',
      isEmail(order.customerEmail) ? order.customerEmail : '',
      isEmail(order.userEmail) ? order.userEmail : '',
      isEmail(order.email) ? order.email : '',
      isEmail(order.contact) ? order.contact : '',
      isEmail(order.productOptions?.email) ? order.productOptions.email : '',
      isEmail(customerField) ? customerField : '',
    );
    const phone = firstText(
      isPhone(order.customerPhone) ? order.customerPhone : '',
      isPhone(order.buyerPhone) ? order.buyerPhone : '',
      isPhone(order.phone) ? order.phone : '',
      isPhone(order.phoneNumber) ? order.phoneNumber : '',
      isPhone(order.productOptions?.telefone) ? order.productOptions.telefone : '',
      isPhone(order.productOptions?.phone) ? order.productOptions.phone : '',
      isPhone(order.contact) ? order.contact : '',
      isPhone(customerField) ? customerField : '',
    );
    const customerName = firstText(
      !isEmail(order.buyerName) && !isPhone(order.buyerName) ? order.buyerName : '',
      !isEmail(order.customerFullName) && !isPhone(order.customerFullName) ? order.customerFullName : '',
      !isEmail(order.name) && !isPhone(order.name) ? order.name : '',
      !isEmail(order.userName) && !isPhone(order.userName) ? order.userName : '',
      !eventOrder && !isEmail(order.customerName) && !isPhone(order.customerName) ? order.customerName : '',
      !isEmail(customerField) && !isPhone(customerField) ? customerField : '',
    );
    const team = firstText(order.teamName, order.team, order.squadName, eventOrder ? order.customerName : '');
    const eventType = firstText(order.eventType);
    const eventCategory = eventOrder ? resolveAdminEventName(order, eventNameMap) : '';
    const eventSchedule = eventOrder
      ? [
          formatAdminEventDate(order.eventDate || order.date),
          order.schedule || order.hour,
        ].filter(Boolean).join(' · ')
      : '';
    const item = firstText(
      order.itemName,
      order.item,
      order.title,
      order.productName,
      eventCategory,
    );
    const rawAmount = order.amount ?? order.total ?? order.price
      ?? (order.amountCents != null ? Number(order.amountCents) / 100 : null);
    const parsedAmount = rawAmount == null || rawAmount === '' ? null : Number(rawAmount);
    const originalDate = parseConfirmedOrderDate(order.createdAt ?? order.paidAt ?? order.approvedAt ?? order.timestamp);

    return {
      id,
      customerName,
      email,
      phone,
      team,
      eventCategory,
      eventSchedule,
      item: item || 'Item não informado',
      amount: Number.isFinite(parsedAmount) ? parsedAmount : null,
      originalDate,
    };
  }

  function parseConfirmedOrderDate(value) {
    if (!value) return null;
    let date;
    if (typeof value.toDate === 'function') date = value.toDate();
    else if (value instanceof Date) date = value;
    else if (Number.isFinite(value.seconds)) date = new Date(value.seconds * 1000);
    else if (typeof value === 'number') date = new Date(value < 1e12 ? value * 1000 : value);
    else date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  // Função para mostrar pedidos confirmados da página específica
  function mostrarPedidosConfirmadosPagina(pagina) {
    const tbody = document.getElementById('confirmedTbody');
    if (!tbody) return;

    const query = confirmedOrdersSearchTerm.trim().toLocaleLowerCase('pt-BR');
    const filteredOrders = query
      ? confirmedOrdersData.filter(pedido => [
          pedido.customerName, pedido.email, pedido.phone, pedido.team, pedido.item,
        ].some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(query)))
      : confirmedOrdersData;
    const totalPages = Math.max(1, Math.ceil(filteredOrders.length / confirmedOrdersPerPage));
    const currentPage = Math.min(Math.max(1, Number(pagina) || 1), totalPages);
    confirmedOrdersPage = currentPage;
    const startIndex = (currentPage - 1) * confirmedOrdersPerPage;
    const endIndex = startIndex + confirmedOrdersPerPage;
    const pedidosPagina = filteredOrders.slice(startIndex, endIndex);
    
    // Limpar tabela
    tbody.innerHTML = '';

    const count = document.getElementById('confirmedCount');
    if (count) {
      count.textContent = query
        ? `${filteredOrders.length} de ${confirmedOrdersData.length} pedidos`
        : `${confirmedOrdersData.length} pedidos`;
    }

    // Adicionar pedidos da página
    if (!pedidosPagina.length) {
      const message = query ? 'Nenhum pedido corresponde à busca.' : 'Nenhum pedido confirmado encontrado.';
      tbody.innerHTML = `<tr><td colspan="5" class="confirmed-state">${message}</td></tr>`;
    }
    pedidosPagina.forEach(pedido => {
      const row = document.createElement('tr');
      row.className = 'confirmed-order-row';
      const purchaseDate = pedido.originalDate
        ? pedido.originalDate.toLocaleDateString('pt-BR', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            timeZone: 'America/Sao_Paulo',
          })
        : null;
      const purchaseTime = pedido.originalDate
        ? pedido.originalDate.toLocaleTimeString('pt-BR', {
            hour: '2-digit', minute: '2-digit', hour12: false,
            timeZone: 'America/Sao_Paulo',
          })
        : null;
      const purchaseDateMarkup = purchaseDate
        ? `<span class="confirmed-date-day">${escapePendingHtml(purchaseDate)}</span><span class="confirmed-date-time">${escapePendingHtml(purchaseTime)}</span>`
        : '<span class="confirmed-date-missing">Data não informada</span>';
      const contact = pedido.phone
        ? [
            `<span class="confirmed-phone"><i class="fas fa-phone" aria-hidden="true"></i>${escapePendingHtml(pedido.phone)}</span>`,
            pedido.email ? `<span class="confirmed-secondary">E-mail: ${escapePendingHtml(pedido.email)}</span>` : '',
          ].join('')
        : pedido.email
          ? [
              `<span class="confirmed-primary">${escapePendingHtml(pedido.email)}</span>`,
              '<span class="confirmed-secondary confirmed-contact-fallback">E-mail alternativo · sem celular informado</span>',
            ].join('')
          : '<span class="confirmed-secondary">Contato não informado</span>';
      const itemDetails = [
        pedido.eventCategory
          ? `<span class="confirmed-primary">${escapePendingHtml(pedido.eventCategory)}</span>`
          : '',
        pedido.eventCategory && pedido.item
          && pedido.item.trim().toLocaleLowerCase('pt-BR') !== pedido.eventCategory.trim().toLocaleLowerCase('pt-BR')
          ? `<span class="confirmed-secondary">${escapePendingHtml(pedido.item)}</span>`
          : !pedido.eventCategory
            ? `<span class="confirmed-primary">${escapePendingHtml(pedido.item)}</span>`
            : '',
        pedido.eventSchedule ? `<span class="confirmed-secondary">${escapePendingHtml(pedido.eventSchedule)}</span>` : '',
        pedido.team ? `<span class="confirmed-secondary">Time: ${escapePendingHtml(pedido.team)}</span>` : '',
      ].join('');
      row.innerHTML = `
        <td data-label="Cliente"><span class="confirmed-primary ${pedido.customerName ? '' : 'confirmed-empty-name'}">${escapePendingHtml(pedido.customerName || 'Nome não informado')}</span></td>
        <td data-label="Contato"><div class="confirmed-cell-stack">${contact}</div></td>
        <td data-label="Produto / evento"><div class="confirmed-cell-stack">${itemDetails}</div></td>
        <td data-label="Valor" class="confirmed-amount">${pedido.amount == null ? '—' : escapePendingHtml(brl(pedido.amount))}</td>
        <td data-label="Data da compra" class="confirmed-date">${purchaseDateMarkup}</td>
      `;
      
      tbody.appendChild(row);
    });
    
    // Atualizar informações de paginação
    const pageInfo = document.getElementById('confirmedPageInfo');
    if (pageInfo) pageInfo.textContent = `Página ${currentPage} de ${totalPages} · ${confirmedOrdersPerPage} por página`;
    
    // Gerar botões de paginação
    gerarBotoesPaginacao('confirmedPagination', currentPage, totalPages, (p) => mostrarPedidosConfirmadosPagina(p));
  }

  window.upsertConfirmedOrder = (id, order) => {
    if (!order || !['paid', 'approved', 'confirmed'].includes(String(order.status || '').toLowerCase())) return false;
    const normalized = normalizeConfirmedOrder(order, id, cachedAdminEventNameMap);
    const existingIndex = confirmedOrdersData.findIndex(pedido => pedido.id === id);
    if (existingIndex >= 0) confirmedOrdersData[existingIndex] = normalized;
    else confirmedOrdersData.push(normalized);
    confirmedOrdersData.sort((a, b) => (b.originalDate?.getTime() || 0) - (a.originalDate?.getTime() || 0));
    mostrarPedidosConfirmadosPagina(1);
    return true;
  };

  // Submissão manual de equipe/cadastro rápido (confirma vaga sem pagamento)
  let _isSavingTeam = false;
  // Busca userId de um cliente pelo e-mail na coleção 'users'
  async function resolveUserIdByEmail(email) {
    if (!email || !window.firebaseDb) return null;
    try {
      const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const snap = await getDocs(query(
        collection(window.firebaseDb, 'users'),
        where('email', '==', email.toLowerCase().trim())
      ));
      if (!snap.empty) return snap.docs[0].id;
      // Tenta também pelo campo 'uid'
      const snap2 = await getDocs(query(
        collection(window.firebaseDb, 'users'),
        where('uid', '==', email.toLowerCase().trim())
      ));
      return snap2.empty ? null : snap2.docs[0].id;
    } catch (_) { return null; }
  }
  window.resolveUserIdByEmail = resolveUserIdByEmail;

  function setAddTeamSectionHidden(sectionId, hidden) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    section.classList.toggle('hidden', hidden);
    section.querySelectorAll('input, textarea, select').forEach(field => {
      field.disabled = hidden;
    });
  }

  function syncAddTeamTypeForm(selectedType) {
    const isModoLiga = isAddModoLigaEvent();
    const isManualPaid = isModoLiga && selectedType === 'manual';
    const manualLabel = document.getElementById('addManualPaidLabel');
    const manualInput = document.getElementById('addPaidManual');
    const options = document.getElementById('addPaidTypeOptions');
    const contactInput = document.getElementById('addContact');
    const specHelp = document.getElementById('addModoLigaSpecHelp');
    const subtitle = document.getElementById('addModalSubtitle');
    const submitButton = document.getElementById('addTeamSaveBtn');

    manualLabel?.classList.toggle('hidden', !isModoLiga);
    if (manualInput) manualInput.disabled = !isModoLiga;
    options?.classList.toggle('grid-cols-2', !isModoLiga);
    options?.classList.toggle('grid-cols-1', isModoLiga);
    options?.classList.toggle('sm:grid-cols-3', isModoLiga);

    if (contactInput) {
      contactInput.required = !isManualPaid;
      contactInput.disabled = isManualPaid;
    }
    setAddTeamSectionHidden('addContactField', isManualPaid);
    setAddTeamSectionHidden('addClientAccountSection', isManualPaid);
    setAddTeamSectionHidden('addOptionalFieldsSection', isManualPaid);
    if (specHelp) {
      specHelp.textContent = 'Escolha uma letra ou avatar se for enviar a logo. A logo é opcional; sem ela, a reserva será salva sem identificação SPEC.';
    }
    const specStatus = document.getElementById('addModoLigaSpecStatus');
    if (specStatus && addModoLigaSpecOptionsReady) {
      const lettersCount = [...addModoLigaSpecAvailable].filter(value => /^[A-Z]$/.test(value)).length;
      const avatarsCount = [...addModoLigaSpecAvailable].filter(value => value.startsWith('avatar:')).length;
      const rawHour = String(document.getElementById('addHour')?.value || '').trim();
      const hourMatch = rawHour.match(/(\d{1,2})/);
      const hour = hourMatch ? `${String(Number(hourMatch[1])).padStart(2, '0')}H` : '';
      specStatus.textContent = `${lettersCount} letra(s) e ${avatarsCount} avatar(es) disponíveis${hour ? ` para ${hour}` : ''}.`;
    }

    if (subtitle) {
      subtitle.textContent = isManualPaid
        ? 'Cadastro rápido de vaga paga manualmente'
        : 'Preenchimento manual de vaga';
    }
    if (submitButton) {
      submitButton.innerHTML = isManualPaid
        ? '<i class="fas fa-check"></i> Confirmar Pago Manual'
        : '<i class="fas fa-check"></i> Salvar';
    }
  }

  // Toggle visual e campos do tipo de vaga.
  window.selectAddPaidType = function(type) {
    const selectedType = type === 'free'
      ? 'free'
      : type === 'manual' && isAddModoLigaEvent()
        ? 'manual'
        : 'paid';
    const choices = [
      {
        type: 'paid',
        labelId: 'addPaidLabel',
        dotId: 'addDotPago',
        inputId: 'addPaidPago',
        activeLabel: 'flex items-center gap-2 border-2 border-green-500 bg-green-50 rounded-xl px-4 py-3 cursor-pointer transition-all',
        activeDot: 'w-4 h-4 rounded-full border-2 border-green-500 bg-green-500 flex items-center justify-center flex-shrink-0',
      },
      {
        type: 'free',
        labelId: 'addFreeLabel',
        dotId: 'addDotGratis',
        inputId: 'addPaidGratis',
        activeLabel: 'flex items-center gap-2 border-2 border-orange-400 bg-orange-50 rounded-xl px-4 py-3 cursor-pointer transition-all',
        activeDot: 'w-4 h-4 rounded-full border-2 border-orange-400 bg-orange-400 flex items-center justify-center flex-shrink-0',
      },
      {
        type: 'manual',
        labelId: 'addManualPaidLabel',
        dotId: 'addDotManualPaid',
        inputId: 'addPaidManual',
        activeLabel: 'flex items-center gap-2 border-2 border-teal-500 bg-teal-50 rounded-xl px-4 py-3 cursor-pointer transition-all',
        activeDot: 'w-4 h-4 rounded-full border-2 border-teal-500 bg-teal-500 flex items-center justify-center flex-shrink-0',
      },
    ];

    choices.forEach(choice => {
      const label = document.getElementById(choice.labelId);
      const dot = document.getElementById(choice.dotId);
      const input = document.getElementById(choice.inputId);
      const isSelected = choice.type === selectedType;
      if (label) {
        label.className = isSelected
          ? choice.activeLabel
          : 'flex items-center gap-2 border-2 border-gray-200 bg-white rounded-xl px-4 py-3 cursor-pointer transition-all';
      }
      if (dot) {
        dot.className = isSelected
          ? choice.activeDot
          : 'w-4 h-4 rounded-full border-2 border-gray-300 flex items-center justify-center flex-shrink-0';
        dot.innerHTML = isSelected ? '<div class="w-2 h-2 rounded-full bg-white"></div>' : '';
      }
      if (input) input.checked = isSelected;
    });

    syncAddTeamTypeForm(selectedType);
  };

  // Verificação ao sair do campo de e-mail — mostra se o usuário existe
  async function onAddEmailBlur() {
    const emailEl = document.getElementById('addEmail');
    const statusEl = document.getElementById('addEmailStatus');
    if (!emailEl || !statusEl) return;
    const email = emailEl.value.trim();
    if (!email) { statusEl.textContent = ''; return; }
    statusEl.textContent = 'Verificando...';
    statusEl.className = 'text-xs mt-1 text-gray-400';
    const uid = await resolveUserIdByEmail(email);
    if (uid) {
      statusEl.textContent = '✅ Usuário encontrado — a reserva será vinculada à conta dele.';
      statusEl.className = 'text-xs mt-1 text-green-600';
    } else {
      statusEl.textContent = '⚠️ E-mail não encontrado. A vaga será salva sem vínculo com uma conta.';
      statusEl.className = 'text-xs mt-1 text-yellow-600';
    }
  }
  window.onAddEmailBlur = onAddEmailBlur;

  const ADD_MODO_LIGA_AVATARS = new Set(['avatar:kelly', 'avatar:maxim', 'avatar:andrew']);
  let addModoLigaEventContext = null;
  let addModoLigaSpecAvailable = new Set();
  let addModoLigaSpecOptionsReady = false;
  let addModoLigaSpecSelected = '';
  let addModoLigaSpecRequestId = 0;
  let addModoLigaSpecPreviewUrl = '';
  let addModoLigaSpecLogoFile = null;
  let addModoLigaSpecModulePromise;
  let addModoLigaLastTextFieldId = 'addTeamName';

  function restoreAddModoLigaTextFieldFocus() {
    const form = document.getElementById('formAddTeam');
    let field = document.getElementById(addModoLigaLastTextFieldId);
    if (!field || !form?.contains(field) || field.disabled || field.readOnly) {
      field = document.getElementById('addTeamName');
    }
    if (!field || field.disabled || field.readOnly) return;
    try {
      field.focus({ preventScroll: true });
    } catch (_) {
      field.focus();
    }
  }

  function getAdminSpecLogoModule() {
    if (!addModoLigaSpecModulePromise) {
      addModoLigaSpecModulePromise = import('./js/admin-spec-logos.mjs?v=modo-liga-spec-seller-letter-avatar-4');
    }
    return addModoLigaSpecModulePromise;
  }

  function isAddModoLigaEvent() {
    const eventEl = document.getElementById('boardEventType');
    const option = eventEl?.selectedOptions?.[0];
    const candidates = [
      addModoLigaEventContext?.canonicalEventType,
      addModoLigaEventContext?.rawEventType,
      addModoLigaEventContext?.eventName,
      addModoLigaEventContext?.selectedEventType,
      eventEl?.value,
      option?.dataset?.canonicalType,
      option?.dataset?.rawEventType,
      option?.textContent,
    ];
    return candidates.some(value => {
      const normalized = canonicalType(String(value || ''));
      return normalized === 'modo-liga' || /modo[\s_-]*liga|(^|\W)liga($|\W)/i.test(String(value || ''));
    });
  }

  function isManualModoLigaAdd() {
    return isAddModoLigaEvent()
      && document.querySelector('input[name="addPaidType"]:checked')?.value === 'manual';
  }

  function resetAddModoLigaSpecControls() {
    addModoLigaSpecAvailable = new Set();
    addModoLigaSpecOptionsReady = false;
    addModoLigaSpecSelected = '';
    addModoLigaSpecLogoFile = null;
    const fileInput = document.getElementById('addModoLigaSpecLogo');
    const section = document.getElementById('addModoLigaSpecSection');
    const status = document.getElementById('addModoLigaSpecStatus');
    const letters = document.getElementById('addModoLigaSpecLetters');
    const avatars = document.getElementById('addModoLigaSpecAvatars');
    const selection = document.getElementById('addModoLigaSpecSelection');
    const code = document.getElementById('addModoLigaSpecCode');
    const dropZone = document.getElementById('addModoLigaSpecDropZone');
    if (fileInput) {
      fileInput.value = '';
      fileInput.required = false;
    }
    dropZone?.classList.remove('border-teal-500', 'bg-teal-50', 'ring-2', 'ring-teal-100');
    if (section) section.classList.toggle('hidden', !isAddModoLigaEvent());
    if (status) {
      status.textContent = isAddModoLigaEvent()
        ? 'Consultando letras e avatares disponíveis para este horário…'
        : '';
      status.className = 'mt-3 text-xs text-slate-600';
    }
    if (letters) letters.innerHTML = '';
    if (avatars) avatars.innerHTML = '';
    if (selection) selection.textContent = 'Nenhuma opção selecionada';
    if (code) code.textContent = '';
    clearAddModoLigaSpecLogoPreview();
  }

  function clearAddModoLigaSpecLogoPreview() {
    if (addModoLigaSpecPreviewUrl) URL.revokeObjectURL(addModoLigaSpecPreviewUrl);
    addModoLigaSpecPreviewUrl = '';
    const wrap = document.getElementById('addModoLigaSpecLogoPreviewWrap');
    const image = document.getElementById('addModoLigaSpecLogoPreview');
    const name = document.getElementById('addModoLigaSpecLogoName');
    if (image) image.removeAttribute('src');
    if (name) name.textContent = '';
    if (wrap) {
      wrap.classList.add('hidden');
      wrap.classList.remove('flex');
    }
  }

  function handleAddModoLigaSpecLogoFile(file) {
    const fileInput = document.getElementById('addModoLigaSpecLogo');
    const status = document.getElementById('addModoLigaSpecStatus');
    clearAddModoLigaSpecLogoPreview();
    addModoLigaSpecLogoFile = null;
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '') || file.size > 10 * 1024 * 1024) {
      if (status) {
        status.textContent = 'Escolha PNG, JPG ou WebP com até 10 MB.';
        status.className = 'mt-3 text-xs font-medium text-red-700';
      }
      if (fileInput) fileInput.value = '';
      restoreAddModoLigaTextFieldFocus();
      return;
    }
    addModoLigaSpecLogoFile = file;
    addModoLigaSpecPreviewUrl = URL.createObjectURL(file);
    const image = document.getElementById('addModoLigaSpecLogoPreview');
    const name = document.getElementById('addModoLigaSpecLogoName');
    const wrap = document.getElementById('addModoLigaSpecLogoPreviewWrap');
    if (image) image.src = addModoLigaSpecPreviewUrl;
    if (name) name.textContent = file.name;
    if (wrap) {
      wrap.classList.remove('hidden');
      wrap.classList.add('flex');
    }
    restoreAddModoLigaTextFieldFocus();
  }

  async function updateAddModoLigaSpecSelection(selection) {
    const value = String(selection || '').trim().toUpperCase().startsWith('AVATAR:')
      ? String(selection).trim().toLowerCase()
      : String(selection || '').trim().toUpperCase();
    if (!addModoLigaSpecAvailable.has(value)) return;
    addModoLigaSpecSelected = value;
    const module = await getAdminSpecLogoModule();
    const label = module.specLogoLabelForSelection(value);
    const specCode = module.specLogoCodeForSelection(value);
    const selectionEl = document.getElementById('addModoLigaSpecSelection');
    const codeEl = document.getElementById('addModoLigaSpecCode');
    if (selectionEl) selectionEl.textContent = label || value;
    if (codeEl) codeEl.textContent = specCode;
    document.querySelectorAll('[data-add-modo-liga-spec-selection]').forEach(button => {
      const selected = button.dataset.addModoLigaSpecSelection === value;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('border-teal-700', selected);
      button.classList.toggle('bg-teal-700', selected);
      button.classList.toggle('text-white', selected);
      button.classList.toggle('border-slate-300', !selected);
      button.classList.toggle('bg-white', !selected);
      button.classList.toggle('text-slate-800', !selected);
    });
  }

  async function requestAddModoLigaSpecOptions() {
    const section = document.getElementById('addModoLigaSpecSection');
    const status = document.getElementById('addModoLigaSpecStatus');
    const lettersEl = document.getElementById('addModoLigaSpecLetters');
    const avatarsEl = document.getElementById('addModoLigaSpecAvatars');
    const fileInput = document.getElementById('addModoLigaSpecLogo');
    if (!isAddModoLigaEvent()) {
      section?.classList.add('hidden');
      if (fileInput) fileInput.required = false;
      return { availableLetters: [], availableAvatars: [], hours: [] };
    }

    const requestId = ++addModoLigaSpecRequestId;
    addModoLigaSpecOptionsReady = false;
    section?.classList.remove('hidden');
    if (fileInput) fileInput.required = false;
    if (status) {
      status.textContent = 'Consultando letras e avatares disponíveis para este horário…';
      status.className = 'mt-3 text-xs text-slate-600';
    }
    if (lettersEl) lettersEl.innerHTML = '';
    if (avatarsEl) avatarsEl.innerHTML = '';

    try {
      const hourInput = document.getElementById('addHour');
      const rawHour = String(hourInput?.value || '').trim();
      const hourMatch = rawHour.match(/(\d{1,2})(?=\s*(?:h|:|$))/i);
      if (!hourMatch) throw new Error('Não consegui identificar o horário da vaga. Feche e abra o formulário novamente.');
      const hour = String(Number(hourMatch[1])).padStart(2, '0');
      const user = window.firebaseAuth?.currentUser;
      if (!user) throw new Error('Sua sessão expirou. Entre novamente no painel.');
      const eventEl = document.getElementById('boardEventType');
      const option = eventEl?.selectedOptions?.[0];
      const eventType = option?.dataset?.rawEventType || option?.dataset?.canonicalType || eventEl?.value || option?.textContent || '';
      const date = String(document.getElementById('boardDate')?.value || '').trim();
      if (!date) throw new Error('Selecione uma data antes de consultar as opções do SPEC.');
      const token = await user.getIdToken();
      const response = await fetch('/.netlify/functions/modo-liga-spec-letters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ eventType, hours: [hour], date }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Não foi possível consultar as opções do SPEC.');
      if (requestId !== addModoLigaSpecRequestId) return null;

      const module = await getAdminSpecLogoModule();
      const availableLetters = [...new Set((Array.isArray(result.availableLetters) ? result.availableLetters : [])
        .map(letter => String(letter || '').trim().toUpperCase())
        .filter(letter => /^[A-Z]$/.test(letter)))];
      const availableAvatars = (Array.isArray(result.availableAvatars) ? result.availableAvatars : [])
        .map(item => ({
          selection: String(item?.selection || '').trim().toLowerCase(),
          code: String(item?.code || '').trim(),
        }))
        .filter(item => ADD_MODO_LIGA_AVATARS.has(item.selection)
          && module.specLogoCodeForSelection(item.selection) === item.code);
      addModoLigaSpecAvailable = new Set([
        ...availableLetters,
        ...availableAvatars.map(avatar => avatar.selection),
      ]);
      addModoLigaSpecOptionsReady = true;

      if (lettersEl) {
        lettersEl.innerHTML = availableLetters.length
          ? availableLetters.map(letter => `
              <button type="button" data-add-modo-liga-spec-selection="${letter}" aria-pressed="false"
                class="flex aspect-square min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-base font-extrabold text-slate-800 transition hover:border-teal-600 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                ${letter}
              </button>
            `).join('')
          : '<p class="col-span-full rounded-lg bg-white p-3 text-xs text-slate-500">Nenhuma letra disponível neste horário.</p>';
      }
      if (avatarsEl) {
        avatarsEl.innerHTML = availableAvatars.length
          ? availableAvatars.map(avatar => {
              const label = module.specLogoLabelForSelection(avatar.selection);
              return `
                <button type="button" data-add-modo-liga-spec-selection="${avatar.selection}" aria-pressed="false"
                  class="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-800 transition hover:border-teal-600 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                  <span>${label}</span><span class="font-mono text-xs text-slate-500">${avatar.code}</span>
                </button>
              `;
            }).join('')
          : '<p class="col-span-full rounded-lg bg-white p-3 text-xs text-slate-500">Nenhum avatar disponível neste horário.</p>';
      }
      if (status) {
        status.textContent = `${availableLetters.length} letra(s) e ${availableAvatars.length} avatar(es) disponíveis para ${hour}H.`;
        status.className = 'mt-3 text-xs font-medium text-teal-800';
      }
      if (addModoLigaSpecSelected && !addModoLigaSpecAvailable.has(addModoLigaSpecSelected)) {
        addModoLigaSpecSelected = '';
        const selectionEl = document.getElementById('addModoLigaSpecSelection');
        const codeEl = document.getElementById('addModoLigaSpecCode');
        if (selectionEl) selectionEl.textContent = 'A opção escolhida não está mais disponível. Selecione outra.';
        if (codeEl) codeEl.textContent = '';
      } else if (addModoLigaSpecSelected) {
        await updateAddModoLigaSpecSelection(addModoLigaSpecSelected);
      }
      return { availableLetters, availableAvatars, hours: Array.isArray(result.hours) ? result.hours : [hour] };
    } catch (error) {
      if (requestId === addModoLigaSpecRequestId) {
        addModoLigaSpecAvailable = new Set();
        if (status) {
          status.textContent = error?.message || 'Não foi possível consultar as opções do SPEC.';
          status.className = 'mt-3 text-xs font-medium text-red-700';
        }
        if (lettersEl) lettersEl.innerHTML = '';
        if (avatarsEl) avatarsEl.innerHTML = '';
      }
      return { error };
    }
  }

  function bindAddModoLigaSpecControls() {
    const form = document.getElementById('formAddTeam');
    if (form && !form.dataset.textFieldFocusBound) {
      form.dataset.textFieldFocusBound = 'true';
      form.addEventListener('focusin', event => {
        const target = event.target;
        if (target instanceof HTMLInputElement
          && target.type !== 'file'
          && target.type !== 'hidden') {
          addModoLigaLastTextFieldId = target.id || 'addTeamName';
        } else if (target instanceof HTMLTextAreaElement) {
          addModoLigaLastTextFieldId = target.id || 'addTeamName';
        }
      });
    }

    const choices = document.getElementById('addModoLigaSpecChoices');
    if (choices && !choices.dataset.bound) {
      choices.dataset.bound = 'true';
      choices.addEventListener('click', event => {
        const button = event.target.closest('[data-add-modo-liga-spec-selection]');
        if (button) void updateAddModoLigaSpecSelection(button.dataset.addModoLigaSpecSelection);
      });
    }
    const refresh = document.getElementById('addModoLigaSpecRefresh');
    if (refresh && !refresh.dataset.bound) {
      refresh.dataset.bound = 'true';
      refresh.addEventListener('click', () => void requestAddModoLigaSpecOptions());
    }
    const fileInput = document.getElementById('addModoLigaSpecLogo');
    if (fileInput && !fileInput.dataset.bound) {
      fileInput.dataset.bound = 'true';
      fileInput.addEventListener('change', () => handleAddModoLigaSpecLogoFile(fileInput.files?.[0] || null));

      const dropZone = document.getElementById('addModoLigaSpecDropZone');
      if (dropZone && !dropZone.dataset.bound) {
        dropZone.dataset.bound = 'true';
        const clearDragStyle = () => dropZone.classList.remove(
          'border-teal-500',
          'bg-teal-50',
          'ring-2',
          'ring-teal-100',
        );
        const hasFiles = event => Array.from(event.dataTransfer?.types || []).some(type =>
          String(type).toLowerCase() === 'files',
        ) || Boolean(event.dataTransfer?.files?.length);

        dropZone.addEventListener('dragenter', event => {
          if (!isManualModoLigaAdd() || !hasFiles(event)) return;
          event.preventDefault();
          dropZone.classList.add('border-teal-500', 'bg-teal-50', 'ring-2', 'ring-teal-100');
        });
        dropZone.addEventListener('dragover', event => {
          if (!isManualModoLigaAdd() || !hasFiles(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          dropZone.classList.add('border-teal-500', 'bg-teal-50', 'ring-2', 'ring-teal-100');
        });
        dropZone.addEventListener('dragleave', event => {
          if (!dropZone.contains(event.relatedTarget)) clearDragStyle();
        });
        dropZone.addEventListener('drop', event => {
          if (!isManualModoLigaAdd()) return;
          event.preventDefault();
          clearDragStyle();
          const file = event.dataTransfer?.files?.[0];
          if (!file) return;
          try {
            const transfer = new DataTransfer();
            transfer.items.add(file);
            fileInput.files = transfer.files;
          } catch (_) {
            // Keep the file in memory for browsers that reject DataTransfer assignment.
          }
          handleAddModoLigaSpecLogoFile(file);
        });
      }
    }
  }

  async function submitAddTeam(e){
    e?.preventDefault();
    if (_isSavingTeam) return;

    const hourEl = document.getElementById('addHour');
    const teamEl = document.getElementById('addTeamName');
    const contactEl = document.getElementById('addContact');
    const emailEl = document.getElementById('addEmail');
    const personEl = document.getElementById('addPerson');
    const notesEl = document.getElementById('addNotes');
    const msgEl = document.getElementById('addTeamMsg');
    const modal = document.getElementById('modalAddTeam');
    const submitBtn = document.getElementById('addTeamSaveBtn');
    const originalBtnHtml = submitBtn?.innerHTML || '<i class="fas fa-check"></i> Salvar';
    let specLogoModule = null;
    let uploadedSpecLogo = null;
    let registrationRef = null;
    let registrationSaved = false;

    _isSavingTeam = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Salvando...';
    }
    if (msgEl) {
      msgEl.textContent = '';
      msgEl.className = 'text-sm text-gray-500 flex-1 mr-3';
    }

    try {
      const dateEl = document.getElementById('boardDate');
      const typeEl = document.getElementById('boardEventType');
      const rawHour = String(hourEl?.value || '').trim();
      const schedule = rawHour.replace(/^(\d{1,2}):(\d{2})$/, (_, hour) => `${hour}h`);
      const teamName = String(teamEl?.value || '').trim();
      const date = String(dateEl?.value || '').trim();
      const selectedOption = typeEl?.options?.[typeEl?.selectedIndex];
      const eventType = (
        selectedOption?.dataset?.canonicalType
        || canonicalType(typeEl?.value)
        || typeEl?.value
        || ''
      ).trim();
      const isModoLiga = isAddModoLigaEvent();
      const paidTypeEl = document.querySelector('input[name="addPaidType"]:checked');
      const isManualPaid = isModoLiga && paidTypeEl?.value === 'manual';
      const contact = isManualPaid ? '' : String(contactEl?.value || '').trim();
      const clientEmail = isManualPaid ? '' : String(emailEl?.value || '').trim().toLowerCase();
      const person = isManualPaid ? '' : String(personEl?.value || '').trim();
      const notes = isManualPaid ? '' : String(notesEl?.value || '').trim();

      if (!teamName || (!isManualPaid && !contact)) {
        throw new Error(isManualPaid ? 'Informe o nome do time.' : 'Informe o nome do time e um contato.');
      }
      if (!eventType) throw new Error('Selecione o tipo de evento antes de adicionar o time.');
      if (!schedule || schedule === '—') throw new Error('Selecione o horário antes de adicionar o time.');
      if (!date) throw new Error('Selecione uma data antes de adicionar o time.');

      let specSelection = '';
      let specLogoFile = null;
      let specHour = '';
      if (isModoLiga) {
        specLogoFile = addModoLigaSpecLogoFile
          || document.getElementById('addModoLigaSpecLogo')?.files?.[0]
          || null;
        if (specLogoFile) {
          specSelection = addModoLigaSpecSelected;
           if (!specSelection) {
             throw new Error('Escolha uma letra ou avatar disponível para vincular à logo.');
           }
          const latestOptions = await requestAddModoLigaSpecOptions();
          if (latestOptions?.error) throw latestOptions.error;
          if (!addModoLigaSpecAvailable.has(specSelection)) {
             throw new Error('A letra ou avatar selecionado acabou de ficar indisponível. Atualize as opções e escolha outro.');
          }
          specHour = String(latestOptions?.hours?.[0] || '').replace(/H$/i, '');
          if (!specHour) throw new Error('Não consegui confirmar o horário SPEC desta vaga.');
        }
      }

      // Resolve o userId real do cliente pelo e-mail, sem bloquear o cadastro
      // quando o e-mail não corresponde a uma conta existente.
      let clientUserId = null;
      if (clientEmail) clientUserId = await resolveUserIdByEmail(clientEmail);

      const isFreeSlot = !isManualPaid && (paidTypeEl?.value || 'paid') === 'free';
      const firestore = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const registrations = firestore.collection(window.firebaseDb, 'registrations');

      const normalizeHour = value => {
        const text = String(value || '').trim();
        const match = text.match(/(\d{1,2}):(\d{2})/) || text.match(/(\d{1,2})\s*h/i);
        return match ? `${parseInt(match[1], 10)}h` : text;
      };
      const rawEventId = String(selectedOption?.dataset?.rawEventId || typeEl?.value || '').trim();
      const eventName = String(selectedOption?.textContent || '').trim();
      let rawEventType = String(selectedOption?.dataset?.rawEventType || rawEventId).trim();
      if (rawEventId) {
        try {
          const eventSnapshot = await firestore.getDoc(
            firestore.doc(window.firebaseDb, 'adminEvents', rawEventId),
          );
          if (eventSnapshot.exists() && eventSnapshot.data().eventType) {
            rawEventType = eventSnapshot.data().eventType;
          }
        } catch (error) {
          console.warn('[Admin] Não foi possível ler o tipo bruto do evento; usando a opção selecionada.', error?.code || 'erro');
        }
      }

      let nextSlot = Math.floor(Date.now() / 1000);
      let nextSlotDisplay = null;
      try {
        const registrationsSnapshot = await firestore.getDocs(firestore.query(
          registrations,
          firestore.where('eventType', '==', rawEventType || eventType),
          firestore.where('date', '==', date),
        ));
        let count = 0;
        const normalizedSchedule = normalizeHour(schedule);
        registrationsSnapshot.forEach(snapshot => {
          const registration = snapshot.data();
          if (registration.status === 'pending') return;
          if (normalizeHour(registration.schedule || registration.hour || '') === normalizedSchedule) count += 1;
        });
        nextSlot = count + 1;
        const isLiga = String(rawEventType || '').toLowerCase().includes('liga');
        nextSlotDisplay = isLiga ? `Vaga ${String.fromCharCode(64 + nextSlot)}` : `Vaga #${nextSlot}`;
      } catch (error) {
        console.warn('[Admin] Não foi possível calcular a posição do time; será usada uma posição temporária.', error?.code || 'erro');
      }

      const payload = {
        teamName,
        contact: contact || null,
        email: clientEmail || null,
        person: person || null,
        notes: notes || null,
        date,
        schedule,
        eventType: rawEventType || eventType,
        adminEventId: rawEventId || null,
        eventName: eventName || null,
        status: 'confirmed',
        userId: clientUserId || null,
        addedManually: true,
        freeSlot: isFreeSlot,
        listingType: isFreeSlot ? 'free' : 'paid',
        ...(isManualPaid ? { manualPaid: true } : {}),
        slot: nextSlot,
        slotNumber: nextSlot,
        slotDisplay: nextSlotDisplay,
      };

      registrationRef = firestore.doc(registrations);
      if (isModoLiga && specLogoFile) {
        specLogoModule = await getAdminSpecLogoModule();
        if (msgEl) {
          msgEl.textContent = 'Preparando e enviando a logo ao SPEC…';
          msgEl.className = 'text-sm text-teal-700 flex-1 mr-3';
        }
        uploadedSpecLogo = await specLogoModule.saveManualModoLigaLogoToSpec(specLogoFile, {
          hour: specHour,
          selection: specSelection,
          registrationId: registrationRef.id,
          teamName,
          onProgress: message => {
            if (msgEl) msgEl.textContent = message;
          },
        });
        payload.modoLigaSpecSelection = uploadedSpecLogo.selection;
        payload.modoLigaSpecLetter = uploadedSpecLogo.letter || null;
        payload.modoLigaSpecAvatar = uploadedSpecLogo.avatar || null;
        payload.modoLigaSpecCode = uploadedSpecLogo.code;
        payload.modoLigaSpecHour = uploadedSpecLogo.hour;
        payload.modoLigaSpecStoragePath = uploadedSpecLogo.path;
        payload.modoLigaSpecStatus = 'uploaded';
        payload.modoLigaSpecAssignedAt = Date.now();
        payload.teamLogoUrl = uploadedSpecLogo.downloadUrl;
        payload.logoOriginalUrl = uploadedSpecLogo.downloadUrl;
      }

      await firestore.setDoc(registrationRef, {
        ...payload,
        createdAt: firestore.serverTimestamp(),
      });
      registrationSaved = true;

      const feedbackMessage = isManualPaid
        ? uploadedSpecLogo
          ? `Pago manual cadastrado; logo vinculada a ${specLogoModule?.specLogoLabelForSelection?.(uploadedSpecLogo.selection) || 'uma opção SPEC'}.`
          : 'Pago manual cadastrado sem logo; nenhuma identificação SPEC foi vinculada.'
        : clientUserId
        ? 'Time adicionado e reserva vinculada à conta do cliente.'
        : clientEmail
          ? 'Time adicionado. O e-mail informado não foi encontrado; a reserva ficou sem vínculo com uma conta.'
          : isModoLiga && uploadedSpecLogo
            ? `Time adicionado e logo salva no SPEC como ${uploadedSpecLogo.code}.png (${uploadedSpecLogo.hour}H).`
            : isModoLiga
              ? 'Time adicionado sem logo; nenhuma identificação SPEC foi vinculada.'
            : 'Time adicionado com sucesso!';

      if (teamEl) teamEl.value = '';
      if (contactEl) contactEl.value = '';
      if (emailEl) emailEl.value = '';
      if (personEl) personEl.value = '';
      if (notesEl) notesEl.value = '';
      const emailStatus = document.getElementById('addEmailStatus');
      if (emailStatus) emailStatus.textContent = '';
      const specFileInput = document.getElementById('addModoLigaSpecLogo');
      if (specFileInput) specFileInput.value = '';
      resetAddModoLigaSpecControls();
      modal?.classList.add('hidden');
      showToast('success', feedbackMessage, 'Time adicionado');

      try { await loadBoard(); } catch (error) {
        console.warn('[Admin] O time foi salvo, mas o quadro não atualizou automaticamente.', error?.code || 'erro');
      }
      try { await loadPending(true); } catch (error) {
        console.warn('[Admin] O time foi salvo, mas a lista de inscrições não atualizou automaticamente.', error?.code || 'erro');
      }
    } catch (error) {
      if (uploadedSpecLogo && specLogoModule && registrationRef && !registrationSaved) {
        try {
          await specLogoModule.removeManualModoLigaLogoFromSpec({
            hour: uploadedSpecLogo.hour,
            selection: uploadedSpecLogo.selection,
            registrationId: registrationRef.id,
          });
        } catch (cleanupError) {
          console.error('[Admin] Não foi possível desfazer a logo SPEC após a falha do cadastro.', {
            code: cleanupError?.code,
            message: cleanupError?.message,
          });
        }
      }
      const errorMessage = error?.code === 'permission-denied'
        ? 'O Firebase recusou o salvamento por falta de permissão para este perfil.'
        : (error?.message || 'Não foi possível salvar o time. Tente novamente.');
      if (msgEl) {
        msgEl.textContent = errorMessage;
        msgEl.className = 'text-sm text-red-600 flex-1 mr-3';
      }
      console.error('[Admin] Falha ao adicionar time manualmente:', {
        code: error?.code,
        message: error?.message,
        error,
      });
      showToast('error', errorMessage, 'Falha ao salvar');
    } finally {
      _isSavingTeam = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    }
  }
  // Expor submitAddTeam globalmente
  window.submitAddTeam = submitAddTeam;
  
  onAuthStateChanged(window.firebaseAuth, async (user) => {
    const roleGeneration = ++currentAdminRoleGeneration;
    currentAdminRoleUnsubscribe?.();
    currentAdminRoleUnsubscribe = null;
    if (window.adminDataUid !== (user?.uid || null)) {
      window.adminDataUid = user?.uid || null;
      window.adminDataReady = false;
      window._adminPages = { initialized: new Set(), pending: new Map(), loadedAt: new Map() };
      window._adminSections = { initialized: new Set(), pending: new Map(), loadedAt: new Map() };
      window._adminUsersSnapshot = null;
      window._activeAdminPage = null;
      window._activeAdminSection = null;
      window._adminActiveSections = {};
      stopCouponUsage();
      resetAffiliateSalesCache();
      resetAffiliatePayoutsCache();
    }
    adminReportCache.setScope(user?.uid || null);
    if (!user){
      window.adminRoleLower = '';
      window.visibilityApplied = false;
      window.lastAppliedRole = null;
      window.adminDataReady = false;
      window._adminPages?.initialized.clear();
      window._adminPages?.loadedAt.clear();
      window._adminSections?.initialized.clear();
      window._adminSections?.loadedAt.clear();
      window._adminUsersSnapshot = null;
      stopCouponUsage();
      window.dispatchEvent(new Event('admin:pagechange'));
      authGate.classList.remove('hidden');
      dashboard.classList.add('hidden');
      return;
    }
    // fetch role
    const uid = user.uid;
    let role = 'Vendedor';
    let roleRef = null;
    let onSnapshotRole = null;
    try{
      const { doc, getDoc, collection, onSnapshot } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      roleRef = doc(collection(window.firebaseDb,'users'), uid);
      onSnapshotRole = onSnapshot;
      const snap = await getDoc(roleRef);
      if (snap.exists()) role = (snap.data().role)||'Vendedor';
      else roleRef = null;
    }catch(e){
      roleRef = null;
      onSnapshotRole = null;
    }

    if (roleGeneration !== currentAdminRoleGeneration) return;
    const roleLower = String(role || '').toLowerCase().trim();
    const authorizedRoles = ['admin','ceo','gerente','vendedor','design','designer','desgin','socio','sócio','afiliado','staff','streamer','moderador','operador','suporte'];
    if (!authorizedRoles.includes(roleLower)){
      window.adminRoleLower = '';
      authGate.classList.remove('hidden');
      dashboard.classList.add('hidden');
      return;
    window._sellerTrainingComplete = null;
    window._sellerTrainingInitialRoute = roleLower === 'vendedor';
    sellerTrainingState = null;
    }
    window.adminRoleLower = roleLower;
    authGate.classList.add('hidden');
    // Aplicar permissões ANTES de exibir o dashboard — evita flash de conteúdo não autorizado
    window.visibilityApplied = false;
    controlSectionVisibility(roleLower);
    dashboard.classList.remove('hidden');
    if (roleLower === 'admin') {
      window._pendingSection = 'sectionFreefireScoring';
      const scoringLink = document.querySelector('.sidebar-link[onclick*="sectionFreefireScoring"]');
      if (typeof window.adminNav === 'function') {
        window.adminNav('operacoes', 'sectionFreefireScoring', scoringLink);
      } else {
        window.location.hash = 'operacoes';
        window.dispatchEvent(new Event('hashchange'));
      }
    }
    
    const isManager = ['ceo','gerente'].includes(roleLower);
    const isCeo = roleLower==='ceo';
    const isSocio = roleLower==='socio' || roleLower==='ceo';
    const isAffiliate = roleLower==='afiliado';
    const isStaff = roleLower==='staff';
    const canViewAll = ['ceo','gerente','socio'].includes(roleLower);
    // Garantir que a sessão conheça o papel atual (corrige bloqueio de CEO)
    try {
      const sess = JSON.parse(sessionStorage.getItem('adminSession')||'{}');
      sessionStorage.setItem('adminSession', JSON.stringify({
        ...sess,
        role: roleLower,
        uid: sess.uid || user.uid,
        email: sess.email || user.email,
        timestamp: Date.now()
      }));
    } catch(_) {}

    // Keep the active session in sync if a CEO or Gerente changes this user's role.
    if (roleRef && onSnapshotRole) {
      currentAdminRoleUnsubscribe = onSnapshotRole(roleRef, snapshot => {
        if (roleGeneration !== currentAdminRoleGeneration || !snapshot.exists()) return;
        const nextRole = String(snapshot.data().role || '').toLowerCase().trim();
        if (!authorizedRoles.includes(nextRole)) {
          currentAdminRoleUnsubscribe?.();
          currentAdminRoleUnsubscribe = null;
          window.adminRoleLower = '';
          void logout();
          return;
        }
        if (nextRole === window.adminRoleLower) return;

        window.adminRoleLower = nextRole;
        window.visibilityApplied = false;
        window.lastAppliedRole = null;
        try {
          const sess = JSON.parse(sessionStorage.getItem('adminSession') || '{}');
          sessionStorage.setItem('adminSession', JSON.stringify({
            ...sess,
            role: nextRole,
            uid: sess.uid || user.uid,
            email: sess.email || user.email,
            timestamp: Date.now()
          }));
        } catch (_) {}

        controlSectionVisibility(nextRole);
        setView(nextRole);
        if (nextRole === 'admin') {
          window.adminNav(
            'operacoes',
            'sectionFreefireScoring',
            document.querySelector('.sidebar-link[onclick*="sectionFreefireScoring"]')
          );
          showToast('info', 'Seu acesso inclui o Placar Free Fire e o Ranking.', 'Permissão atualizada');
        } else if (window._activeAdminPage && window._activeAdminSection) {
          const targetLink = Array.from(document.querySelectorAll('.sidebar-link[data-page]')).find(link =>
            link.dataset.page === window._activeAdminPage
            && link.getAttribute('onclick')?.includes(window._activeAdminSection)
          );
          window.adminNav(window._activeAdminPage, window._activeAdminSection, targetLink || null);
          showToast('info', 'Seu cargo foi atualizado.', 'Permissão atualizada');
        }
      }, error => {
        console.warn('[Admin] Não foi possível sincronizar o cargo atual.', error?.code || 'erro');
      });
    }
    // Atualiza badge de papel na UI
    try{
      const badge = document.getElementById('roleBadge');
      if (badge){
        badge.textContent = `Permissões: ${roleLower.toUpperCase()}`;
      }
    }catch(_){ }
    
    // Other pages load only after navigation, not merely because their DOM exists.
    
    // Se for staff, configurar interface restrita
    if (isStaff) {
      // Forçar evento para xtreino-tokens e desabilitar seleção
      const typeEl = document.getElementById('boardEventType');
      if (typeEl) {
        typeEl.value = 'xtreino-tokens';
        typeEl.disabled = true;
        typeEl.style.opacity = '0.6';
        typeEl.style.cursor = 'not-allowed';
      }
      
      // Ocultar botão "Destravar tudo do dia"
      const btnClearLocks = document.getElementById('btnClearLocks');
      if (btnClearLocks) {
        btnClearLocks.style.display = 'none';
      }
      
    }
    
    // Controla visibilidade conforme o papel - REMOVIDO para evitar conflito com controlSectionVisibility
    // A visibilidade agora é controlada exclusivamente pela função controlSectionVisibility

    // bind filtros e export
    const btnApply = document.getElementById('btnApplyFilter');
    if (btnApply) btnApply.onclick = applyFilter;
    const btnOrd = document.getElementById('btnExportOrdersCsv');
    if (btnOrd) btnOrd.onclick = exportOrdersCsv;
    const btnSch = document.getElementById('btnExportSchedulesCsv');
    if (btnSch) btnSch.onclick = exportSchedulesCsv;
    const boardDate = document.getElementById('boardDate');
    if (boardDate && !boardDate.value) boardDate.value = window.BrasiliaTime.dateKey();
    const btnLoadBoard = document.getElementById('btnLoadBoard');
    if (btnLoadBoard) btnLoadBoard.onclick = loadBoard;
    const formAddTeam = document.getElementById('formAddTeam');
    if (formAddTeam) formAddTeam.onsubmit = submitAddTeam;
    bindAddModoLigaSpecControls();

    // Inicializa período como "hoje" (sincroniza com botão Hoje ativo por padrão)
    parsePeriodFromValue('today');
    window.loadPrincipalAdminData = async (sectionId = window._activeAdminSection) => {
      if (sectionId === 'sectionKPIs') {
        await loadKpis();
      } else if (sectionId === 'sectionCharts') {
        // Os gráficos de vendas vivem no detalhamento diário/mensal e são
        // carregados somente quando o administrador abre a análise.
      } else if (sectionId === 'sectionUsers') {
        await renderActiveUsers();
      } else if (sectionId === 'sectionOrders') {
        await loadRecentOrders();
      } else if (sectionId === 'sectionTokenStats') {
        if (canViewAll) {
          await loadTokensData();
          await carregarPedidosConfirmados();
        }
        await loadPending(canViewAll);
      }
    };
    window.adminDataReady = true;
    const requestedPage = (window.location.hash || '').replace(/^#/, '').trim();
    const activePage = document.getElementById('page-' + requestedPage)
      ? requestedPage
      : (window._activeAdminPage || 'conteudo');
    const activeSection = window._pendingSection
      || window._adminActiveSections?.[activePage]
      || (window._activeAdminPage === activePage ? window._activeAdminSection : null);
    await window.loadPageData(activePage, activeSection);
    
    // APLICAR CONTROLE DE VISIBILIDADE APÓS CARREGAMENTO DE TODOS OS DADOS
    // Usar um delay maior e garantir que seja a última chamada
    setTimeout(() => {
      const finalRole = (roleLower || '').toLowerCase().trim();
      
      // Resetar flag para permitir reaplicação se necessário
      window.visibilityApplied = false;
      controlSectionVisibility(finalRole);
      try { renderTokensSectionPager(); } catch(_) {}
      // Garantir que a visibilidade não seja alterada depois
      window.lastAppliedRole = finalRole;
    }, 300); // Re-aplicar após DOM estabilizar (dados já foram carregados acima)
  });

  // ---- Relatórios ----
  let charts = {};
  let period = { from: null, to: null };
  // Tipo de filtro: 'all' | 'events' | 'products'
  let activeFilterType = 'all';

  // Bind filtros de período (pill buttons) e tipo
  try {
    // Period pill buttons
    document.querySelectorAll('.period-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        document.querySelectorAll('.period-btn').forEach(b => {
          b.classList.remove('bg-blue-600','text-white','shadow-sm','active-period');
          b.classList.add('bg-gray-100','text-gray-600');
        });
        btn.classList.add('bg-blue-600','text-white','shadow-sm','active-period');
        btn.classList.remove('bg-gray-100','text-gray-600');
        const p = btn.dataset.period;
        const customRange = document.getElementById('customDateRange');
        if (customRange) customRange.classList.toggle('hidden', p !== 'custom');
        if (p !== 'custom') { parsePeriodFromValue(p); await loadReports(); }
      });
    });
    // Apply button for custom range
    const btnApply = document.getElementById('btnApplyFilter');
    if (btnApply) btnApply.addEventListener('click', applyFilter);
    // Type filter buttons
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        document.querySelectorAll('.type-btn').forEach(b => {
          b.classList.remove('bg-gray-800','text-white','shadow-sm','active-type');
          b.classList.add('bg-gray-100','text-gray-600');
        });
        btn.classList.add('bg-gray-800','text-white','shadow-sm','active-type');
        btn.classList.remove('bg-gray-100','text-gray-600');
        activeFilterType = btn.dataset.type || 'all';
        await loadReports();
      });
    });
  } catch(_){}

  // Mapa de IDs de evento → nome legível
  const EVENT_NAMES_MAP = {
    'xtreino-tokens': 'XTreino Freitas',
    'xtreino': 'XTreino Freitas',
    'modo-liga': 'XTreino Modo Liga',
    'semanal-freitas': 'Semanal Freitas',
    'semanal': 'Semanal Freitas',
    'camp-freitas': 'Campeonato Freitas',
    'camp': 'Campeonato Freitas'
  };

  function normalizeAdminEventKey(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, '-');
  }

  function formatAdminEventDate(value) {
    if (typeof value === 'string') {
      const dateOnly = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    }
    const date = value?.toDate
      ? value.toDate()
      : value instanceof Date
        ? value
        : Number.isFinite(value?.seconds)
          ? new Date(value.seconds * 1000)
          : value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : '';
  }

  function resolveAdminEventName(record, eventNameMap = null) {
    const data = record && typeof record === 'object' ? record : {};
    const names = eventNameMap || cachedAdminEventNameMap;
    const keys = [data.adminEventId, data.eventId, data.urlSlug, data.eventType, data.event_type];
    for (const key of keys) {
      const name = names?.get(normalizeAdminEventKey(key));
      if (name) return name;
    }
    const eventType = data.eventType || data.event_type || '';
    const eventTypeKey = normalizeAdminEventKey(eventType);
    const fallback = [
      data.eventName, data.eventTitle, data.title, data.itemName, data.item, eventType,
    ].map(value => String(value ?? '').replace(/\s*\(\d+ reserva\(s\)\)\s*$/i, '').trim()).find(value => {
      if (!value) return false;
      const key = normalizeAdminEventKey(value);
      return key !== eventTypeKey && !['venda', 'venda-de-produtos', 'evento', 'reserva', 'reserva-de-evento'].includes(key);
    });
    const knownName = EVENT_NAMES_MAP[eventTypeKey];
    return fallback || knownName || eventType || 'Evento';
  }

  function formatAdminEventPurchaseLabel(record, eventNameMap = null) {
    const data = record && typeof record === 'object' ? record : {};
    const rawDate = data.eventDate || data.date || '';
    const dateLabel = formatAdminEventDate(rawDate);
    const schedule = data.schedule || data.hour || '';
    const detail = [dateLabel, schedule].filter(Boolean).join(' · ');
    return `${resolveAdminEventName(data, eventNameMap)}${detail ? ` — ${detail}` : ''}`;
  }

  async function loadAdminEventNameMap() {
    try {
      const snapshot = await readAdminReportCollection('adminEvents');
      const names = new Map();
      const namesByType = new Map();
      const ambiguousTypes = new Set();
      snapshot.forEach(doc => {
        const event = doc.data() || {};
        const name = String(event.name || event.title || event.eventName || '').trim();
        if (!name) return;
        [doc.id, event.urlSlug, event.slug].forEach(alias => {
          const key = normalizeAdminEventKey(alias);
          if (key) names.set(key, name);
        });
        const typeKey = normalizeAdminEventKey(event.eventType || event.event_type);
        if (typeKey) {
          if (namesByType.has(typeKey) && namesByType.get(typeKey) !== name) ambiguousTypes.add(typeKey);
          else namesByType.set(typeKey, name);
        }
      });
      namesByType.forEach((name, key) => {
        if (!ambiguousTypes.has(key) && !names.has(key)) names.set(key, name);
      });
      cachedAdminEventNameMap = names;
      return names;
    } catch (error) {
      console.warn('Não foi possível carregar os nomes dos eventos cadastrados.', error);
      return cachedAdminEventNameMap || new Map();
    }
  }

  function resolveEventName(eventType, fallback) {
    if (!eventType) return fallback || 'Evento';
    const key = String(eventType).toLowerCase().trim();
    return EVENT_NAMES_MAP[key] || fallback || eventType;
  }

  // Unifica reservas e pedidos. O ranking pode incluir os recibos de evento
  // para faturamento, sem fazer uma consulta Firestore adicional.
  async function fetchUnifiedOrders(options = {}) {
    const includeEventOrders = options.includeEventOrders === true;
    const items = [];
    const seenExternalRefs = new Set();
    try {
      const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

      // 1. Eventos vêm de registrations (fonte primária para eventos)
      try {
        const regs = await readAdminReportCollection('registrations');
        regs.forEach(d => {
          const r = d.data();
          const ts = (r.createdAt?.toDate ? r.createdAt.toDate() : (r.timestamp ? new Date(r.timestamp) : new Date()));
          const extRef = r.external_reference || r.externalRef || null;
          if (extRef) seenExternalRefs.add(extRef);
          items.push({
            ts,
            amount: Number(r.price || 0),
            item: resolveEventName(r.eventType, r.title || 'Reserva'),
            customer: (r.email || '-'),
            status: (r.status || ''),
            paymentMethod: (r.paidWithTokens ? 'tokens' : 'mercado_pago'),
            source: 'registrations',
            docId: d.id,
            externalRef: extRef,
            quantity: Math.max(1, Math.floor(Number(r.quantity) || 1)),
            tokensUsed: Number(r.tokensUsed) || 0,
            isFreeEvent: r.isFreeEvent === true || r.status === 'lisagem_gratis',
            verifiedOnServer: r.verifiedOnServer === true,
            schedule: r.schedule || null,
            teamName: r.teamName || null
          });
        });
      } catch (_) {}

      // 2. Produtos digitais, tokens e camisas vêm de orders (tipo não-evento)
      // Eventos que criam order também (via processSuccessfulPayment) são ignorados
      // pela deduplicação por external_reference
      try {
        const ords = await readAdminReportCollection('orders');
        ords.forEach(d => {
          const o = d.data();
          const type = (o.type || '').toLowerCase();
          const extRef = o.external_reference || o.externalRef || d.id.replace(/^event_/, '');
          if (type === 'event') {
            // Esses documentos têm o total efetivamente conciliado pelo servidor.
            // O ranking os usa para faturamento; o volume continua vindo de cada reserva.
            if (includeEventOrders) {
              const ts = (o.createdAt?.toDate ? o.createdAt.toDate() : (o.timestamp ? new Date(o.timestamp) : new Date()));
              items.push({
                ts,
                amount: Number(o.amount || o.total || 0),
                item: resolveEventName(o.eventType, o.title || o.item || 'Evento'),
                customer: (o.customer || o.customerName || '-'),
                status: (o.status || ''),
                paymentMethod: (o.paidWithTokens ? 'tokens' : 'mercado_pago'),
                source: 'event-orders',
                docId: d.id,
                externalRef: extRef,
                quantity: Math.max(1, Math.floor(Number(o.quantity) || 1)),
                verifiedOnServer: o.verifiedOnServer === true,
                tokensUsed: Number(o.tokensUsed) || 0
              });
            }
            return;
          }
          // Pular orders com external_reference já visto em registrations
          if (seenExternalRefs.has(extRef)) return;
          const ts = (o.createdAt?.toDate ? o.createdAt.toDate() : (o.timestamp ? new Date(o.timestamp) : new Date()));
          const rawItem = o.title || o.item || o.description || 'Produto';
          items.push({
            ts,
            amount: Number(o.amount || o.total || 0),
            item: rawItem,
            customer: (o.customer || o.buyerEmail || o.customerName || '-'),
            status: (o.status || ''),
            paymentMethod: (o.paidWithTokens ? 'tokens' : 'mercado_pago'),
            source: 'orders',
            docId: d.id,
            externalRef: extRef,
            quantity: Math.max(1, Math.floor(Number(o.quantity) || 1)),
            tokensUsed: Number(o.tokensUsed) || 0,
            isFreeEvent: o.isFreeEvent === true,
            verifiedOnServer: o.verifiedOnServer === true,
            productId: o.productId || null
          });
        });
      } catch (_) {}

    } catch (_) {}

    // Aplicar filtro de tipo
    if (typeof activeFilterType !== 'undefined') {
      if (activeFilterType === 'events')   return items.filter(i => i.source === 'registrations' || i.source === 'event-orders');
      if (activeFilterType === 'products') return items.filter(i => i.source === 'orders');
    }
    return items;
  }

  async function loadReports(){
    try{
      const activeSection = window._activeAdminSection;
      if (activeSection === 'sectionFilters') {
        // Os filtros só atualizam o estado. Os gráficos/KPIs consultam o banco
        // quando o administrador abrir a seção correspondente.
        for (const id of ['sectionKPIs', 'sectionCharts', 'sectionUsers', 'sectionOrders', 'sectionTokenStats']) {
          window._adminSections?.initialized.delete(id);
          window._adminSections?.loadedAt.delete(id);
        }
        return;
      }
      if (activeSection === 'sectionKPIs') {
        await loadKpis().catch(()=>{});
      } else if (activeSection === 'sectionCharts') {
        await window.loadPrincipalAdminData?.('sectionCharts');
      } else if (activeSection === 'sectionUsers') {
        await renderActiveUsers().catch(()=>{});
      } else if (activeSection === 'sectionOrders') {
        await loadRecentOrders().catch(()=>{});
      } else if (activeSection === 'sectionTokenStats') {
        await window.loadPrincipalAdminData?.('sectionTokenStats');
      }
    }catch(e){ console.error('Erro ao carregar relatórios', e); }
  }

  // ===== Paginação de salto entre seções (1 2 3 4 ›) no card de Tokens =====
  const TOKENS_JUMP_SECTIONS = [
    'sectionCoupons',
    'sectionCouponUsage',
    'sectionPasseBooyah',
    'sectionHighlights',
    'sectionNews',
    'sectionProducts',
    'sectionShirtOrders',
    'sectionSchedules',
    'sectionResetData'
  ];
  let tokensJumpPage = 0; // índice de página do paginador de seções
  const tokensJumpPerPage = 5;

  function scrollToSectionId(id){
    try{
      const el = document.getElementById(id);
      if (!el) return;
      // Nunca reexibir seções ocultas por controle de cargo
      // (apenas rolar se já estiver visível)
      if (el.style && el.style.display === 'none') return;
      el.scrollIntoView({ behavior:'smooth', block:'start' });
    }catch(_){ }
  }

  function renderTokensSectionPager(pageIndex){
    const container = document.getElementById('tokensJumpPagination');
    if (!container) return;
    if (typeof pageIndex === 'number') tokensJumpPage = pageIndex;
    container.innerHTML = '';

    const start = tokensJumpPage * tokensJumpPerPage;
    const end = Math.min(start + tokensJumpPerPage, TOKENS_JUMP_SECTIONS.length);
    const totalPages = Math.ceil(TOKENS_JUMP_SECTIONS.length / tokensJumpPerPage) || 1;

    // Botões numéricos 1..N do grupo atual
    for (let i = start; i < end; i++) {
      const btn = document.createElement('button');
      btn.textContent = String((i - start) + 1);
      btn.className = `px-2 py-1 text-xs rounded cursor-pointer ${i===start? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`;
      btn.addEventListener('click', () => scrollToSectionId(TOKENS_JUMP_SECTIONS[i]));
      container.appendChild(btn);
    }

    // Botão próximo ›
    if (tokensJumpPage < totalPages - 1) {
      const next = document.createElement('button');
      next.textContent = '›';
      next.className = 'px-2 py-1 text-xs rounded bg-gray-200 text-gray-700 hover:bg-gray-300';
      next.addEventListener('click', () => renderTokensSectionPager(tokensJumpPage + 1));
      container.appendChild(next);
    }
  }

  // Funções para gerenciar tokens
  // Feed global de tokens reutilizado pelo modal (evita re-fetch ao trocar filtro)
  let _tokensFullFeed = null;

  async function loadTokensData() {
    try {
      const { collection: col, getDocs: gd } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const feed = []; // { tipo: 'purchase'|'manual'|'usage', ts, qty, user, desc }

      // 1) Tokens comprados (orders com "token" no item/description, status paid)
      let totalComprados = 0;
      try {
        const ordSnap = await readAdminReportCollection('orders');
        ordSnap.forEach(d => {
          const o = d.data();
          const txt = (o.description || o.item || '').toLowerCase();
          if (!txt.includes('token') && !txt.includes('xtreino')) return;
          const status = (o.status || '').toLowerCase();
          const isPaid = status === 'paid' || status === 'approved' || status === 'confirmed';
          if (!isPaid) return;
          const m = (o.description || o.item || '').match(/(\d+)\s*token/i);
          const qty = m ? parseInt(m[1]) : 1;
          totalComprados += qty;
          const ts = o.createdAt?.toDate ? o.createdAt.toDate() : new Date(o.timestamp || 0);
          feed.push({ tipo: 'purchase', ts, qty, user: o.customer || o.buyerEmail || o.customerEmail || '-', desc: o.item || o.description || 'Tokens' });
        });
      } catch(_) {}

      // 2) Tokens adicionados manualmente pelo admin (adminHistory action=add_tokens)
      let totalManual = 0;
      try {
        const histSnap = await readAdminReportCollection('adminHistory');
        histSnap.forEach(d => {
          const h = d.data();
          if ((h.action || '') !== 'add_tokens') return;
          const m = String(h.details || '').match(/Adicionou\s+(\d+)\s+tokens?\s+para\s+(.+)/i);
          if (!m) return;
          const qty = parseInt(m[1]);
          const user = m[2] || '-';
          totalManual += qty;
          const ts = h.timestamp?.toDate ? h.timestamp.toDate() : new Date(h.createdAt || h.ts || 0);
          feed.push({ tipo: 'manual', ts, qty, user, desc: `Adição manual por ${h.adminName || 'admin'}` });
        });
      } catch(_) {}

      // 3) Tokens usados em eventos (registrations com paidWithTokens=true)
      let totalUsados = 0;
      try {
        const regSnap = await readAdminReportCollection('registrations');
        regSnap.forEach(d => {
          const r = d.data();
          if (!r.paidWithTokens) return;
          const evt = (r.eventType || '').toLowerCase();
          let qty = 1;
          if (evt.includes('modo-liga') || evt.includes('modo liga')) qty = 3;
          else if (evt.includes('semanal')) qty = 3;
          else if (evt.includes('camp')) qty = 5;
          totalUsados += qty;
          const ts = r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.timestamp || 0);
          feed.push({ tipo: 'usage', ts, qty: -qty, user: r.email || '-', desc: resolveEventName(r.eventType, r.title || 'Evento') });
        });
      } catch(_) {}

      // Ordenar feed por data desc
      feed.sort((a, b) => b.ts - a.ts);
      _tokensFullFeed = { feed, totalComprados, totalManual, totalUsados };

      // Atualizar cards do painel
      const saldo = totalComprados + totalManual - totalUsados;
      const el = id => document.getElementById(id);
      if (el('statsTokensPurchased')) el('statsTokensPurchased').textContent = totalComprados;
      if (el('statsTokensManual'))    el('statsTokensManual').textContent    = totalManual;
      if (el('statsTokensUsed'))      el('statsTokensUsed').textContent      = totalUsados;
      if (el('statsTokensBalance'))   el('statsTokensBalance').textContent   = `${saldo} tokens`;

      // Atividade recente no card (últimas 6 entradas)
      const actEl = el('tokensRecentActivity');
      if (actEl) {
        const recent = feed.slice(0, 6);
        if (recent.length === 0) {
          actEl.innerHTML = '<div class="text-gray-400 text-center py-3 italic">Sem atividade registrada.</div>';
        } else {
          actEl.innerHTML = recent.map(e => {
            const icoMap = { purchase: '🛒', manual: '✋', usage: '⚡' };
            const clrMap = { purchase: 'text-green-700', manual: 'text-blue-600', usage: 'text-orange-600' };
            const sign   = e.tipo === 'usage' ? '' : '+';
            const qty    = e.tipo === 'usage' ? Math.abs(e.qty) : e.qty;
            return `
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span>${icoMap[e.tipo]}</span>
                  <span class="truncate text-gray-600">${e.user}</span>
                </div>
                <span class="font-bold shrink-0 ${clrMap[e.tipo]}">${sign}${qty}t</span>
              </div>`;
          }).join('');
        }
      }

    } catch(err) {
      console.error('Erro ao carregar tokens:', err);
    }
  }

  // Abre o modal de histórico completo de tokens
  async function openTokensModal() {
    const modal   = document.getElementById('tokensFullModal');
    const listEl  = document.getElementById('tokensFullList');
    if (!modal || !window.firebaseDb) return;

    modal.classList.remove('hidden');
    if (listEl) listEl.innerHTML = '<div class="text-center py-8 text-gray-400"><i class="fas fa-spinner fa-spin text-xl mb-2 block"></i>Carregando...</div>';

    // Sempre refaz o fetch ao abrir (dados frescos)
    _tokensFullFeed = null;
    await loadTokensData();

    if (!_tokensFullFeed) {
      if (listEl) listEl.innerHTML = '<div class="text-center py-8 text-red-400">Erro ao carregar dados.</div>';
      return;
    }

    const { totalComprados, totalManual, totalUsados } = _tokensFullFeed;
    const saldo = totalComprados + totalManual - totalUsados;
    const el = id => document.getElementById(id);
    if (el('modalTokensPurchased')) el('modalTokensPurchased').textContent = totalComprados;
    if (el('modalTokensManual'))    el('modalTokensManual').textContent    = totalManual;
    if (el('modalTokensUsed'))      el('modalTokensUsed').textContent      = totalUsados;
    if (el('modalTokensBalance'))   el('modalTokensBalance').textContent   = saldo;

    filterTokensFeed('all');
  }
  window.openTokensModal = openTokensModal;

  // Filtra e renderiza o feed no modal
  function filterTokensFeed(filter) {
    const listEl = document.getElementById('tokensFullList');
    if (!listEl || !_tokensFullFeed) return;

    // Atualizar tabs
    document.querySelectorAll('.tokens-tab').forEach(btn => {
      const active = btn.dataset.filter === filter;
      btn.classList.toggle('text-blue-600',  active);
      btn.classList.toggle('border-blue-500', active);
      btn.classList.toggle('border-b-2',      active);
      btn.classList.toggle('text-gray-500',  !active);
      btn.classList.toggle('border-transparent', !active);
    });

    const { feed } = _tokensFullFeed;
    const items = filter === 'all' ? feed : feed.filter(e => e.tipo === filter);

    if (items.length === 0) {
      listEl.innerHTML = '<div class="text-center py-10 text-gray-400"><i class="fas fa-inbox text-3xl mb-3 block opacity-40"></i>Sem registros para este filtro.</div>';
      return;
    }

    const tipoConfig = {
      purchase: { icon: '🛒', label: 'Compra',  bg: 'bg-green-100',  txt: 'text-green-700',  sign: '+' },
      manual:   { icon: '✋', label: 'Manual',  bg: 'bg-blue-100',   txt: 'text-blue-700',   sign: '+' },
      usage:    { icon: '⚡', label: 'Uso',     bg: 'bg-orange-100', txt: 'text-orange-700', sign: '-' },
    };

    listEl.innerHTML = items.map(e => {
      const c   = tipoConfig[e.tipo];
      const qty = Math.abs(e.qty);
      const dt  = e.ts.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
      return `
        <div class="flex items-center gap-3 py-2.5 px-3 rounded-xl ${c.bg} bg-opacity-50 hover:bg-opacity-80 transition-colors">
          <div class="w-9 h-9 ${c.bg} rounded-lg flex items-center justify-center text-lg shrink-0">${c.icon}</div>
          <div class="flex-1 min-w-0">
            <div class="font-semibold text-gray-800 text-xs truncate">${e.user}</div>
            <div class="text-xs text-gray-500 truncate">${e.desc}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="font-bold ${c.txt}">${c.sign}${qty}t</div>
            <div class="text-xs text-gray-400">${dt}</div>
          </div>
        </div>`;
    }).join('');
  }
  window.filterTokensFeed = filterTokensFeed;

  function extractTokenQuantity(item) {
    const match = item.match(/(\d+)\s*Token/i);
    return match ? parseInt(match[1]) : 1;
  }

  function getTokenCountForEvent(eventType) {
    // Todos os eventos usam 1 token
    return 1;
  }

  function brl(n){ try {return n.toLocaleString('pt-BR', {style:'currency',currency:'BRL'})} catch(_) {return `R$ ${Number(n||0).toFixed(2)}`;} }

  async function loadSalesCollection(period, collectionName) {
    const uid = window.firebaseAuth?.currentUser?.uid;
    if (!uid) throw new Error('Entre novamente no painel administrativo.');
    adminReportCache.setScope(uid);
    const rangeKey = `${period.start.toISOString()}:${period.end.toISOString()}`;

    return adminReportCache.read(`sales-range:${rangeKey}:${collectionName}`, async () => {
      const { collection, query, where, getDocsFromServer } =
        await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const salesQuery = query(
        collection(window.firebaseDb, collectionName),
        where('createdAt', '>=', period.start),
        where('createdAt', '<', period.end)
      );
      return getDocsFromServer(salesQuery);
    });
  }

  async function loadAssociationSalesCollection(period) {
    const user = window.firebaseAuth?.currentUser;
    if (!user?.uid) throw new Error('Entre novamente no painel administrativo.');
    adminReportCache.setScope(user.uid);
    const rangeKey = `${period.start.toISOString()}:${period.end.toISOString()}`;

    return adminReportCache.read(`sales-range:${rangeKey}:association_orders`, async () => {
      const token = await user.getIdToken();
      const response = await fetch('/.netlify/functions/admin-association-sales', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          start: period.start.toISOString(),
          end: period.end.toISOString(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar as vendas de associados.');
      const docs = (Array.isArray(result.orders) ? result.orders : []).map(order => ({
        id: order.id,
        data: () => ({
          ...order,
          createdAt: new Date(Number(order.createdAtMs)),
          externalReference: order.id,
          paymentMethod: 'mercado_pago',
          verifiedOnServer: true,
          status: 'paid',
        }),
      }));
      return { docs, forEach: callback => docs.forEach(callback) };
    });
  }

  const lazySalesKpiValues = { today: null, month: null, receivable: null };

  function setSalesKpiValue(key, value) {
    lazySalesKpiValues[key] = Number(value) || 0;
    const elementId = {
      today: 'kpiToday',
      month: 'kpiMonth',
      receivable: 'kpiReceivable',
    }[key];
    const element = elementId ? document.getElementById(elementId) : null;
    if (element) element.textContent = brl(lazySalesKpiValues[key]);
  }

  async function loadKpis(){
    // KPIs financeiros só para CEO e sócio
    const _roleLower = (window.adminRoleLower || '').toLowerCase().trim();
    if (!['ceo','socio'].includes(_roleLower)) return;

    const kpiTodayEl  = document.getElementById('kpiToday');
    const kpiMonthEl  = document.getElementById('kpiMonth');
    const kpiRecEl    = document.getElementById('kpiReceivable');
    const kpiActiveEl = document.getElementById('kpiActiveUsers');
    if (!kpiTodayEl || !kpiMonthEl || !kpiRecEl) return;

    kpiTodayEl.textContent = lazySalesKpiValues.today === null ? '—' : brl(lazySalesKpiValues.today);
    kpiMonthEl.textContent = lazySalesKpiValues.month === null ? '—' : brl(lazySalesKpiValues.month);
    kpiRecEl.textContent = lazySalesKpiValues.receivable === null ? '—' : brl(lazySalesKpiValues.receivable);

    if (kpiActiveEl){
      const roleLower = (window.adminRoleLower||'').toLowerCase();
      if (roleLower==='ceo' || roleLower==='gerente' || roleLower==='socio'){
        try{
          const { collection, query, where, getCountFromServer } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
          const thirtyDaysAgo = Date.now() - 30*24*60*60*1000;
          const usersCount = await getCountFromServer(query(collection(window.firebaseDb,'users'), where('lastLogin', '>=', thirtyDaysAgo)));
          kpiActiveEl.textContent = String(usersCount.data().count);
        }catch(_){ kpiActiveEl.textContent = '—'; }
      } else {
        kpiActiveEl.textContent = '—';
      }
    }
  }

  function getMonthSalesPeriod(date) {
    const start = new Date(date.getFullYear(), date.getMonth(), 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
    const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
    const label = start.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return { start, end, key, label: label.charAt(0).toUpperCase() + label.slice(1) };
  }

  function getSalesDayPeriod(dateKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey))) return null;
    const start = new Date(`${dateKey}T00:00:00`);
    if (!Number.isFinite(start.getTime())) return null;
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const date = new Date(`${dateKey}T12:00:00`);
    return {
      start,
      end,
      key: dateKey,
      label: date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
    };
  }

  function shiftMonthSalesDate(selected, offset, now = new Date()) {
    const shifted = new Date(selected.getFullYear(), selected.getMonth() + offset, 1);
    const current = new Date(now.getFullYear(), now.getMonth(), 1);
    return shifted > current ? current : shifted;
  }

  function collectMonthSalesRows(registrationsSnap, ordersSnap, period, associationOrdersSnap = null) {
    const paidStatuses = new Set(['paid', 'approved', 'confirmed']);
    const rows = [];

    function addSale(data, amountValue, source, docId, linkedCategoryName = '') {
      if (data.verifiedOnServer !== true || data.isFreeEvent === true) return;
      const status = String(data.status || '').toLowerCase();
      if (!paidStatuses.has(status)) return;
      const rawDate = data.createdAt ?? data.timestamp;
      let date;
      try {
        date = rawDate?.toDate ? rawDate.toDate() : new Date(rawDate);
      } catch (_) {
        return;
      }
      if (!(date instanceof Date) || !Number.isFinite(date.getTime()) ||
          date < period.start || date >= period.end) return;
      const rawMethod = String(data.paymentMethod || data.payment_method || data.paymentType || data.payment_type || '').toLowerCase();
      const isTokenPayment = data.paidWithTokens === true || rawMethod.includes('token');
      const amount = isTokenPayment
        ? Number(data.tokensUsed || data.tokenCost || 0)
        : Number(amountValue);
      if (!Number.isFinite(amount) || amount <= 0) return;
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const externalRef = String(data.external_reference || data.externalRef || data.externalReference || '').trim();
      const isEvent = source === 'registrations' || source === 'event-orders';
      const item = isEvent
        ? formatAdminEventPurchaseLabel(data)
        : String(data.itemName || data.item || data.title || data.productName || data.description || 'Produto').trim();
      const categoryName = isEvent
        ? linkedCategoryName || resolveAdminEventName(data)
        : String(data.itemName || data.item || data.title || data.productName || data.description || 'Produto').trim();
      const paymentMethod = isTokenPayment
        ? 'tokens'
        : String(data.paymentMethod || data.payment_method || data.paymentType || data.payment_type || 'mercado_pago').trim();
      rows.push({
        date,
        dateKey,
        amount,
        source,
        transactionKey: externalRef || `${source}:${docId}`,
        kind: isEvent ? 'event' : 'product',
        item: item || (isEvent ? 'Evento' : 'Produto'),
        categoryName: categoryName || (isEvent ? 'Evento' : 'Produto'),
        eventType: String(data.eventType || data.event_type || '').trim(),
        eventDate: data.eventDate || data.date || '',
        quantity: source === 'event-orders' ? 0 : Math.max(1, Math.floor(Number(data.quantity) || 1)),
        teamName: String(data.teamName || data.team || data.squadName || '').trim(),
        paymentMethod,
        schedule: String(data.schedule || data.hour || '').trim(),
      });
    }

    registrationsSnap?.forEach(doc => {
      const registration = doc.data() || {};
      addSale(registration, registration.price, 'registrations', doc.id);
    });
    const seenEventReceiptRefs = new Set();
    ordersSnap?.forEach(doc => {
      const receipt = doc.data() || {};
      if (String(receipt.type || '').toLowerCase() !== 'event'
          || !paidStatuses.has(String(receipt.status || '').toLowerCase())
          || receipt.verifiedOnServer !== true || receipt.isFreeEvent === true) return;
      const reference = String(receipt.external_reference || receipt.externalRef || receipt.externalReference || '').trim();
      const transactionKey = reference || `event-orders:${doc.id}`;
      if (seenEventReceiptRefs.has(transactionKey)) return;
      seenEventReceiptRefs.add(transactionKey);
      const linked = reference && rows.find(
        row => row.source === 'registrations' && row.transactionKey === reference,
      );
      if (reference) {
        rows.forEach(row => {
          if (row.source === 'registrations' && row.transactionKey === reference) row.amount = 0;
        });
      }
      addSale({
        ...receipt,
        externalReference: reference,
        verifiedOnServer: true,
      }, receipt.amount ?? receipt.total, 'event-orders', doc.id, linked?.categoryName);
    });
    const associationRefs = new Set();
    associationOrdersSnap?.forEach(doc => {
      const order = doc.data() || {};
      const verifiedAssociation = order.verifiedOnServer === true
        || Boolean(String(order.paymentId || '').trim());
      if (String(order.status || '').toLowerCase() !== 'paid' || !verifiedAssociation) return;
      const reference = String(order.externalReference || doc.id || '').trim();
      if (!reference || associationRefs.has(reference)) return;
      associationRefs.add(reference);
      const amountCents = Number(order.amountCents);
      if (!Number.isInteger(amountCents) || amountCents <= 0) return;
      const program = String(order.programLabel || 'Plano de associado').trim();
      addSale({
        ...order,
        itemName: `${program} — Plano ${String(order.planName || 'Associado').trim()}`,
        externalReference: reference,
        paymentMethod: 'mercado_pago',
        verifiedOnServer: true,
      }, amountCents / 100, 'association_orders', doc.id);
    });
    ordersSnap?.forEach(doc => {
      const order = doc.data() || {};
      if (String(order.type || '').toLowerCase() === 'event') return;
      const reference = String(order.external_reference || order.externalRef || order.externalReference || '').trim();
      if (reference && associationRefs.has(reference)) return;
      addSale(order, order.amount ?? order.total, 'orders', doc.id);
    });
    return rows;
  }

  function buildMonthSalesSummary(registrationsSnap, ordersSnap, period, associationOrdersSnap = null) {
    const byDay = new Map();
    collectMonthSalesRows(registrationsSnap, ordersSnap, period, associationOrdersSnap).forEach(row => {
      const existing = byDay.get(row.dateKey) || { date: row.date, amount: 0, transactionKeys: new Set() };
      existing.amount += row.amount;
      existing.transactionKeys.add(row.transactionKey);
      byDay.set(row.dateKey, existing);
    });

    const entries = [...byDay.values()]
      .sort((a, b) => b.date - a.date)
      .map(entry => ({
        label: entry.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
        dateKey: `${entry.date.getFullYear()}-${String(entry.date.getMonth() + 1).padStart(2, '0')}-${String(entry.date.getDate()).padStart(2, '0')}`,
        amount: entry.amount,
        saleCount: entry.transactionKeys.size,
      }));
    return { entries, total: entries.reduce((sum, entry) => sum + entry.amount, 0) };
  }

  function buildMonthSalesDetailFromRows(rows, eventNameMap = null) {
    const transactions = new Map();
    const categories = new Map();
    const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, amount: 0, sales: new Set() }));

    rows.forEach(row => {
      const transaction = transactions.get(row.transactionKey) || {
        key: row.transactionKey,
        date: row.date,
        amount: 0,
        paymentMethods: new Set(),
        lines: [],
      };
      transaction.amount += row.amount;
      if (row.date < transaction.date) transaction.date = row.date;
      transaction.paymentMethods.add(row.paymentMethod);
      transaction.lines.push(row);
      transactions.set(row.transactionKey, transaction);

      const hour = row.date.getHours();
      hourly[hour].amount += row.amount;
      hourly[hour].sales.add(row.transactionKey);

      const resolvedItem = row.kind === 'event'
        ? resolveAdminEventName({ eventType: row.eventType, eventName: row.categoryName, title: row.categoryName }, eventNameMap)
        : row.categoryName;
      const categoryKey = `${row.kind}:${resolvedItem}`;
      const category = categories.get(categoryKey) || {
        kind: row.kind,
        name: resolvedItem,
        amount: 0,
        quantity: 0,
        transactionKeys: new Set(),
      };
      category.amount += row.amount;
      category.quantity += row.quantity;
      category.transactionKeys.add(row.transactionKey);
      categories.set(categoryKey, category);
    });

    const transactionRows = [...transactions.values()].sort((a, b) => b.date - a.date);
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    const transactionsCount = transactionRows.length;
    const categoriesList = [...categories.values()]
      .map(category => ({ ...category, saleCount: category.transactionKeys.size }))
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'pt-BR'));
    return {
      rows,
      transactions: transactionRows,
      categories: categoriesList,
      hourly,
      total,
      transactionsCount,
      averageTicket: transactionsCount ? total / transactionsCount : 0,
    };
  }

  function buildMonthSalesSupplementaryData(registrationsSnap, ordersSnap, period, eventNameMap = null, associationOrdersSnap = null) {
    const paidStatuses = new Set(['paid', 'approved', 'confirmed']);
    const paymentRows = [];
    const productRows = [];
    const verifiedEventRefs = new Set();
    const registrationRefs = new Set();
    const seenProductOrderRefs = new Set();

    const getRecord = (data, source, docId, amountValue) => {
      const status = String(data.status || '').toLowerCase();
      if (!paidStatuses.has(status) || data.isFreeEvent === true) return null;
      const rawDate = data.createdAt ?? data.timestamp;
      let date;
      try {
        date = rawDate?.toDate ? rawDate.toDate() : new Date(rawDate);
      } catch (_) {
        return null;
      }
      if (!(date instanceof Date) || !Number.isFinite(date.getTime()) ||
          date < period.start || date >= period.end) return null;
      const isAssociation = source === 'association_orders';
      const isEvent = source === 'registrations' || source === 'event-orders';
      const rawMethod = String(data.paymentMethod || data.payment_method || data.paymentType || data.payment_type || '').toLowerCase();
      const method = data.paidWithTokens === true || rawMethod.includes('token') ? 'tokens' : 'pix';
      const verified = data.verifiedOnServer === true
        || (isAssociation && status === 'paid' && Boolean(String(data.paymentId || '').trim()));
      const value = method === 'tokens'
        ? Number(data.tokensUsed || data.tokenCost || 0)
        : Number(amountValue);
      if (!Number.isFinite(value) || value <= 0) return null;
      const reference = String(data.external_reference || data.externalRef || data.externalReference || '').trim();
      const transactionKey = reference || `${source}:${docId}`;
      const name = isEvent
        ? resolveAdminEventName(data, eventNameMap)
        : isAssociation
          ? `${String(data.programLabel || 'Plano de associado').trim()} — Plano ${String(data.planName || 'Associado').trim()}`
          : normalizeProductName(data.itemName || data.item || data.title || data.productName || data.description || 'Produto');
      const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return {
        date,
        dateKey,
        hour: date.getHours(),
        source,
        method,
        value,
        verified,
        reference,
        transactionKey,
        name: name || (isEvent ? 'Evento' : 'Produto'),
        kind: isEvent ? 'event' : 'product',
        quantity: Math.max(1, Math.floor(Number(data.quantity) || 1)),
      };
    };

    const addPaymentRow = record => {
      if (!record?.verified) return;
      paymentRows.push({
        date: record.date,
        dateKey: record.dateKey,
        hour: record.hour,
        method: record.method,
        value: record.value,
        transactionKey: record.transactionKey,
      });
    };
    const addProductRow = (record, { quantity = record?.quantity || 0, revenue = false, unreconciled = 0 } = {}) => {
      if (!record) return;
      productRows.push({
        dateKey: record.dateKey,
        name: record.name,
        kind: record.kind,
        quantity,
        pixAmount: revenue && record.verified && record.method === 'pix' ? record.value : 0,
        tokenCount: revenue && record.verified && record.method === 'tokens' ? record.value : 0,
        unreconciled,
        transactionKey: record.transactionKey,
      });
    };

    const associationOrderRefs = new Set();
    associationOrdersSnap?.forEach(doc => {
      const data = doc.data() || {};
      const verifiedAssociation = data.verifiedOnServer === true
        || Boolean(String(data.paymentId || '').trim());
      if (String(data.status || '').toLowerCase() !== 'paid' || !verifiedAssociation) return;
      const amountCents = Number(data.amountCents);
      if (!Number.isInteger(amountCents) || amountCents <= 0) return;
      const reference = String(data.externalReference || doc.id || '').trim();
      if (!reference || associationOrderRefs.has(reference)) return;
      associationOrderRefs.add(reference);
      const record = getRecord({
        ...data,
        externalReference: reference,
        paymentMethod: 'mercado_pago',
        verifiedOnServer: true,
      }, 'association_orders', doc.id, amountCents / 100);
      if (!record) return;
      addPaymentRow(record);
      addProductRow(record, { quantity: 1, revenue: true });
    });

    // Recibos de evento são a fonte financeira preferencial; a inscrição
    // correspondente continua fornecendo a quantidade de vagas vendidas.
    const registrationNames = new Map();
    registrationsSnap?.forEach(doc => {
      const data = doc.data() || {};
      const reference = String(data.external_reference || data.externalRef || '').trim();
      if (reference) registrationNames.set(reference, resolveAdminEventName(data, eventNameMap));
    });
    ordersSnap?.forEach(doc => {
      const data = doc.data() || {};
      if (String(data.type || '').toLowerCase() !== 'event') return;
      const record = getRecord(data, 'event-orders', doc.id, data.amount ?? data.total);
      if (!record?.verified) return;
      if (record.reference) verifiedEventRefs.add(record.reference);
      record.name = registrationNames.get(record.reference) || record.name;
      addPaymentRow(record);
      addProductRow(record, { quantity: 0, revenue: true });
    });

    registrationsSnap?.forEach(doc => {
      const data = doc.data() || {};
      const reference = String(data.external_reference || data.externalRef || '').trim();
      if (reference && associationOrderRefs.has(reference)) return;
      if (reference) registrationRefs.add(reference);
      const record = getRecord(data, 'registrations', doc.id, data.price);
      if (!record) return;
      const hasVerifiedReceipt = record.reference && verifiedEventRefs.has(record.reference);
      const fallbackTokenPayment = !hasVerifiedReceipt
        && record.method === 'tokens'
        && record.verified
        && record.value > 0;
      const fallbackPixPayment = !hasVerifiedReceipt
        && record.method === 'pix'
        && record.verified
        && record.value > 0;
      if (!hasVerifiedReceipt && (fallbackTokenPayment || fallbackPixPayment)) addPaymentRow(record);
      addProductRow(record, {
        quantity: record.quantity,
        revenue: fallbackTokenPayment || fallbackPixPayment,
        unreconciled: record.verified && hasVerifiedReceipt ? 0 : (record.verified ? 0 : record.quantity),
      });
    });

    ordersSnap?.forEach(doc => {
      const data = doc.data() || {};
      if (String(data.type || '').toLowerCase() === 'event') return;
      const record = getRecord(data, 'orders', doc.id, data.amount ?? data.total);
      if (!record) return;
      if (record.reference && associationOrderRefs.has(record.reference)) return;
      if ((record.reference && registrationRefs.has(record.reference))
          || (record.reference && seenProductOrderRefs.has(record.reference))) return;
      if (record.reference) seenProductOrderRefs.add(record.reference);
      addPaymentRow(record);
      addProductRow(record, {
        quantity: record.quantity,
        revenue: record.verified,
        unreconciled: record.verified ? 0 : record.quantity,
      });
    });

    return { paymentRows, productRows };
  }

  function buildMonthSalesTopProducts(productRows, dateKey = null) {
    const products = new Map();
    productRows.forEach(row => {
      if (dateKey && row.dateKey !== dateKey) return;
      const entry = products.get(row.name) || {
        name: row.name,
        kind: row.kind,
        quantity: 0,
        pixAmount: 0,
        tokenCount: 0,
        unreconciled: 0,
        transactions: new Set(),
      };
      entry.quantity += row.quantity;
      entry.pixAmount += row.pixAmount;
      entry.tokenCount += row.tokenCount;
      entry.unreconciled += row.unreconciled;
      if (row.quantity || row.pixAmount || row.tokenCount) entry.transactions.add(row.transactionKey);
      products.set(row.name, entry);
    });
    return [...products.values()]
      .filter(product => product.quantity > 0 || product.pixAmount > 0 || product.tokenCount > 0)
      .map(product => ({ ...product, transactions: product.transactions.size }))
      .sort((a, b) => b.quantity - a.quantity || b.pixAmount - a.pixAmount || b.tokenCount - a.tokenCount)
      .slice(0, 5);
  }

  function buildMonthSalesDayDetail(registrationsSnap, ordersSnap, period, dateKey, eventNameMap = null, associationOrdersSnap = null) {
    const rows = collectMonthSalesRows(registrationsSnap, ordersSnap, period, associationOrdersSnap)
      .filter(row => row.dateKey === dateKey)
      .sort((a, b) => b.date - a.date);
    return {
      ...buildMonthSalesDetailFromRows(rows, eventNameMap),
      ...buildMonthSalesSupplementaryData(registrationsSnap, ordersSnap, period, eventNameMap, associationOrdersSnap),
      dateKey,
      scope: 'day',
    };
  }

  function buildMonthSalesPeriodDetail(registrationsSnap, ordersSnap, period, eventNameMap = null, associationOrdersSnap = null) {
    const rows = collectMonthSalesRows(registrationsSnap, ordersSnap, period, associationOrdersSnap)
      .sort((a, b) => b.date - a.date);
    const detail = buildMonthSalesDetailFromRows(rows, eventNameMap);
    const dailyByKey = new Map();
    rows.forEach(row => {
      dailyByKey.set(row.dateKey, (dailyByKey.get(row.dateKey) || 0) + row.amount);
    });
    const year = period.start.getFullYear();
    const month = period.start.getMonth();
    const dayCount = new Date(year, month + 1, 0).getDate();
    const daily = Array.from({ length: dayCount }, (_, index) => {
      const date = new Date(year, month, index + 1, 12);
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
      return {
        dateKey,
        day: index + 1,
        label: String(index + 1).padStart(2, '0'),
        amount: dailyByKey.get(dateKey) || 0,
        date,
      };
    });
    return {
      ...detail,
      ...buildMonthSalesSupplementaryData(registrationsSnap, ordersSnap, period, eventNameMap, associationOrdersSnap),
      scope: 'month',
      periodLabel: period.label,
      periodMonth: period.start.getMonth() + 1,
      daily,
    };
  }

  let selectedMonthSalesDate = null;
  let monthSalesRequestVersion = 0;

  async function loadSalesDataForPeriod(period) {
    const [registrationsSnap, ordersSnap, associationOrdersSnap] = await Promise.all([
      loadSalesCollection(period, 'registrations'),
      loadSalesCollection(period, 'orders'),
      loadAssociationSalesCollection(period),
    ]);
    return {
      ...buildMonthSalesSummary(registrationsSnap, ordersSnap, period, associationOrdersSnap),
      registrationsSnap,
      ordersSnap,
      associationOrdersSnap,
      period,
    };
  }

  function loadMonthSalesData(date) {
    return loadSalesDataForPeriod(getMonthSalesPeriod(date));
  }

  function calculateMonthReceivable(registrationsSnap, ordersSnap) {
    let total = 0;
    ordersSnap?.forEach(doc => {
      const order = doc.data() || {};
      if (String(order.type || '').toLowerCase() === 'event' || order.paidWithTokens) return;
      if (String(order.status || '').toLowerCase() === 'pending') {
        total += Number(order.amount ?? order.total ?? 0) || 0;
      }
    });
    registrationsSnap?.forEach(doc => {
      const registration = doc.data() || {};
      if (registration.paidWithTokens) return;
      if (String(registration.status || '').toLowerCase() === 'pending') {
        total += Number(registration.price || 0) || 0;
      }
    });
    return total;
  }

  function updateMonthSalesNavigation() {
    if (!selectedMonthSalesDate) return;
    const period = getMonthSalesPeriod(selectedMonthSalesDate);
    const currentPeriod = getMonthSalesPeriod(new Date());
    const titleEl = document.getElementById('monthSalesTitle');
    const nextButton = document.getElementById('monthSalesNextBtn');
    const currentButton = document.getElementById('monthSalesCurrentBtn');
    if (titleEl) titleEl.textContent = period.label;
    if (nextButton) nextButton.disabled = period.key === currentPeriod.key;
    if (currentButton) currentButton.hidden = period.key === currentPeriod.key;
  }

  async function renderSelectedMonthSales() {
    const listEl = document.getElementById('monthSalesList');
    const totalEl = document.getElementById('monthSalesTotal');
    if (!selectedMonthSalesDate || !listEl) return;
    const requestVersion = ++monthSalesRequestVersion;
    const period = getMonthSalesPeriod(selectedMonthSalesDate);
    const headingEl = document.getElementById('monthSalesHeading');
    const subtitleEl = document.getElementById('monthSalesSubtitle');
    const navigationEl = document.getElementById('monthSalesNavigation');
    const totalCardEl = document.getElementById('monthSalesTotalCard');
    if (headingEl) headingEl.textContent = 'Faturamento por dia';
    if (subtitleEl) subtitleEl.textContent = 'Vendas confirmadas no período selecionado';
    if (navigationEl) navigationEl.hidden = false;
    if (totalCardEl) totalCardEl.hidden = false;
    updateMonthSalesNavigation();
    if (totalEl) totalEl.textContent = '—';
    listEl.innerHTML = '<div class="month-sales-empty"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>Carregando vendas...</span></div>';

    try {
      const summary = await loadMonthSalesData(selectedMonthSalesDate);
      if (requestVersion !== monthSalesRequestVersion ||
          document.getElementById('monthSalesModal')?.hidden) return;
      if (totalEl) totalEl.textContent = brl(summary.total);
      if (period.key === getMonthSalesPeriod(new Date()).key) {
        setSalesKpiValue('month', summary.total);
        setSalesKpiValue(
          'receivable',
          calculateMonthReceivable(summary.registrationsSnap, summary.ordersSnap),
        );
      }
      if (summary.entries.length === 0) {
        listEl.innerHTML = `<div class="month-sales-empty">Nenhuma venda confirmada em ${period.label}.</div>`;
        return;
      }
      listEl.innerHTML = summary.entries.map(entry => `
        <button type="button" class="month-sales-row" onclick="openMonthSalesDay('${entry.dateKey}')"
                aria-label="Ver detalhes de ${entry.label}: ${entry.saleCount} vendas, ${brl(entry.amount)}">
          <span><span><i class="fas fa-calendar-day" aria-hidden="true"></i>${entry.label}<small class="month-sales-row-count">${entry.saleCount} ${entry.saleCount === 1 ? 'venda' : 'vendas'}</small></span></span>
          <strong>${brl(entry.amount)}<i class="fas fa-chevron-right month-sales-row-arrow" aria-hidden="true"></i></strong>
        </button>
      `).join('');
    } catch (_) {
      if (requestVersion !== monthSalesRequestVersion) return;
      if (totalEl) totalEl.textContent = '—';
      listEl.innerHTML = '<div class="month-sales-empty month-sales-error">Não foi possível carregar este período. Verifique a conexão e tente novamente.</div>';
    }
  }

  function renderMonthSalesDayDetail(detail, dayKey, eventNameMap = null, { showBack = true } = {}) {
    const isMonth = detail.scope === 'month';
    const date = new Date(`${dayKey}T12:00:00`);
    const dateLabel = isMonth
      ? detail.periodLabel
      : Number.isNaN(date.getTime())
        ? dayKey
        : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const periodMonthLabel = String(detail.periodMonth || '').padStart(2, '0');
    const chart = { width: 820, height: 238, left: 78, right: 16, top: 18, bottom: 34 };
    chart.plotWidth = chart.width - chart.left - chart.right;
    chart.plotHeight = chart.height - chart.top - chart.bottom;
    const chartItems = isMonth
      ? detail.daily.map(day => ({ key: day.day, label: day.label, amount: day.amount, date: day.date }))
      : detail.hourly.map(hour => ({ key: hour.hour, label: `${String(hour.hour).padStart(2, '0')}h`, amount: hour.amount }));
    const maxChartAmount = Math.max(0, ...chartItems.map(item => item.amount));
    const safeMax = Math.max(1, maxChartAmount);
    const magnitude = 10 ** Math.floor(Math.log10(safeMax));
    const normalizedMax = safeMax / magnitude;
    const axisStep = normalizedMax <= 1 ? 1 : normalizedMax <= 2 ? 2 : normalizedMax <= 5 ? 5 : 10;
    const axisMax = axisStep * magnitude;
    const axisLabel = value => value >= 1000
      ? `R$ ${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
      : `R$ ${value.toLocaleString('pt-BR', {
          maximumFractionDigits: Number.isInteger(value) ? (value < 10 ? 2 : 0) : 2,
        })}`;
    const gridMarkup = Array.from({ length: 5 }, (_, index) => {
      const value = axisMax * index / 4;
      const y = chart.top + chart.plotHeight - (chart.plotHeight * index / 4);
      return `<g class="month-sales-chart-tick">
        <line x1="${chart.left}" y1="${y}" x2="${chart.width - chart.right}" y2="${y}"></line>
        <text x="${chart.left - 10}" y="${y + 4}" text-anchor="end">${escapePendingHtml(axisLabel(value))}</text>
      </g>`;
    }).join('');
    const cellWidth = chart.plotWidth / chartItems.length;
    const barWidth = Math.min(isMonth ? 16 : 19, cellWidth * 0.66);
    const barsMarkup = chartItems.map((item, index) => {
      const barHeight = maxChartAmount ? (item.amount / axisMax) * chart.plotHeight : 0;
      const x = chart.left + index * cellWidth + (cellWidth - barWidth) / 2;
      const y = chart.top + chart.plotHeight - barHeight;
      const itemLabel = isMonth
        ? `${String(item.key).padStart(2, '0')}/${periodMonthLabel}`
        : item.label;
      const isPeak = item.amount > 0 && item.amount === maxChartAmount;
      return `<g class="month-sales-hour-mark${isPeak ? ' is-peak' : ''}" tabindex="0" aria-label="${itemLabel}: ${brl(item.amount)}">
        <title>${itemLabel} · ${brl(item.amount)}</title>
        ${item.amount > 0 ? `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="5"></rect>` : ''}
      </g>`;
    }).join('');
    const chartLabelIndices = chartItems.flatMap((item, index) => {
      if (!isMonth) return item.key % 3 === 0 ? [index] : [];
      return item.key === 1 || item.key % 5 === 0 || index === chartItems.length - 1 ? [index] : [];
    });
    const hourLabels = chartLabelIndices.map(index => {
      const item = chartItems[index];
      const x = chart.left + index * cellWidth + cellWidth / 2;
      return `<text class="month-sales-chart-hour-label" x="${x}" y="${chart.height - 8}" text-anchor="middle">${item.label}</text>`;
    }).join('');
    const peakItem = chartItems.find(item => item.amount === maxChartAmount && item.amount > 0);
    const peakLabel = peakItem
      ? isMonth
        ? `em ${String(peakItem.key).padStart(2, '0')}/${periodMonthLabel}`
        : `às ${peakItem.label}`
      : '';
    const hourlyMarkup = `<div class="month-sales-chart-summary">
        <span>${isMonth ? 'Faturamento por dia' : 'Faturamento por hora'}</span>
        ${peakItem ? `<span class="month-sales-chart-peak"><i class="fas fa-arrow-up" aria-hidden="true"></i> ${isMonth ? 'Maior faturamento' : 'Pico'} ${peakLabel}<b>${brl(peakItem.amount)}</b></span>` : `<span class="month-sales-chart-peak">Sem vendas neste ${isMonth ? 'mês' : 'dia'}</span>`}
      </div>
      <div class="month-sales-hour-scroll">
        <svg class="month-sales-hour-svg" viewBox="0 0 ${chart.width} ${chart.height}" role="group" aria-label="${isMonth ? `Faturamento por dia em ${dateLabel}` : 'Faturamento por hora, das 00h às 23h'}">
          <defs><linearGradient id="monthSalesBarGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60a5fa"></stop><stop offset="100%" stop-color="#2563eb"></stop></linearGradient></defs>
          ${gridMarkup}
          <line class="month-sales-chart-baseline" x1="${chart.left}" y1="${chart.top + chart.plotHeight}" x2="${chart.width - chart.right}" y2="${chart.top + chart.plotHeight}"></line>
          ${barsMarkup}
          ${hourLabels}
        </svg>
      </div>`;
    const scopedPaymentRows = (detail.paymentRows || []).filter(row => isMonth || row.dateKey === dayKey);
    const paymentChartItems = chartItems.map(item => {
      const itemRows = scopedPaymentRows.filter(row => isMonth
        ? Number(row.dateKey.slice(-2)) === item.key
        : row.hour === item.key);
      return {
        ...item,
        pix: itemRows.filter(row => row.method === 'pix').reduce((sum, row) => sum + row.value, 0),
        tokens: itemRows.filter(row => row.method === 'tokens').reduce((sum, row) => sum + row.value, 0),
      };
    });
    const paymentTotals = {
      pix: scopedPaymentRows.filter(row => row.method === 'pix').reduce((sum, row) => sum + row.value, 0),
      tokens: scopedPaymentRows.filter(row => row.method === 'tokens').reduce((sum, row) => sum + row.value, 0),
      pixSales: new Set(scopedPaymentRows.filter(row => row.method === 'pix').map(row => row.transactionKey)).size,
      tokenSales: new Set(scopedPaymentRows.filter(row => row.method === 'tokens').map(row => row.transactionKey)).size,
    };
    const paymentMethodSales = paymentTotals.pixSales + paymentTotals.tokenSales;
    const pixShare = paymentMethodSales ? paymentTotals.pixSales / paymentMethodSales * 100 : 0;
    const paymentMethodsMarkup = isMonth
      ? `<section class="month-sales-detail-section">
          <h4>FORMAS DE PAGAMENTO</h4>
          <p class="month-sales-detail-note">Distribuição das vendas confirmadas no mês por método.</p>
          <div class="month-sales-methods">
            <div class="month-sales-method-donut${paymentMethodSales ? '' : ' is-empty'}" style="--pix-share:${pixShare.toFixed(1)}%" role="img" aria-label="PIX: ${paymentTotals.pixSales} vendas; tokens: ${paymentTotals.tokenSales} vendas">
              <div><strong>${paymentMethodSales}</strong><span>${paymentMethodSales === 1 ? 'venda' : 'vendas'}</span></div>
            </div>
            <div class="month-sales-method-legend">
              <div class="month-sales-method-row">
                <span class="month-sales-method-swatch is-pix" aria-hidden="true"></span>
                <div><strong>MP / PIX</strong><small>${paymentTotals.pixSales} ${paymentTotals.pixSales === 1 ? 'venda' : 'vendas'} · ${pixShare.toFixed(1).replace('.', ',')}%</small></div>
                <b>${brl(paymentTotals.pix)}</b>
              </div>
              <div class="month-sales-method-row">
                <span class="month-sales-method-swatch is-tokens" aria-hidden="true"></span>
                <div><strong>Tokens</strong><small>${paymentTotals.tokenSales} ${paymentTotals.tokenSales === 1 ? 'venda' : 'vendas'} · ${(100 - pixShare).toFixed(1).replace('.', ',')}%</small></div>
                <b>${paymentTotals.tokens.toLocaleString('pt-BR')} tokens</b>
              </div>
            </div>
          </div>
        </section>`
      : '';
    const renderPaymentSeries = (method, title, unitLabel, valueFormatter) => {
      const values = paymentChartItems.map(item => item[method]);
      const maximum = Math.max(0, ...values);
      const svg = { width: 820, height: 210, left: 72, right: 18, top: 18, bottom: 34 };
      const plotWidth = svg.width - svg.left - svg.right;
      const plotHeight = svg.height - svg.top - svg.bottom;
      const cell = plotWidth / paymentChartItems.length;
      const bar = Math.min(24, cell * 0.62);
      const axisFormatter = method === 'pix'
        ? value => `R$ ${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`
        : value => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      const grid = maximum ? [0.25, 0.5, 0.75, 1].map(fraction => {
        const y = svg.top + plotHeight - plotHeight * fraction;
        return `<g class="month-sales-payment-tick">
          <line class="month-sales-payment-gridline" x1="${svg.left}" y1="${y}" x2="${svg.width - svg.right}" y2="${y}"></line>
          <text x="${svg.left - 9}" y="${y + 4}" text-anchor="end">${axisFormatter(maximum * fraction)}</text>
        </g>`;
      }).join('') : '';
      const marks = paymentChartItems.map((item, index) => {
        const value = item[method];
        const height = maximum ? value / maximum * plotHeight : 0;
        const x = svg.left + index * cell + (cell - bar) / 2;
        const y = svg.top + plotHeight - height;
        const isPeak = maximum > 0 && value === maximum;
        const label = isMonth
          ? `${String(item.key).padStart(2, '0')}/${periodMonthLabel}`
          : item.label;
        return `<g class="month-sales-payment-mark is-${method}${isPeak ? ' is-peak' : ''}" tabindex="0" aria-label="${label}: ${valueFormatter(value)}">
          <title>${label} · ${valueFormatter(value)}</title>
          ${value > 0 ? `<rect x="${x}" y="${y}" width="${bar}" height="${height}" rx="4"></rect>` : ''}
          ${isPeak ? `<text class="month-sales-payment-peak-label" x="${x + bar / 2}" y="${Math.max(svg.top + 11, y - 6)}" text-anchor="middle">${valueFormatter(value)}</text>` : ''}
        </g>`;
      }).join('');
      const labels = chartLabelIndices.map(index => {
        const item = paymentChartItems[index];
        const x = svg.left + index * cell + cell / 2;
        return `<text class="month-sales-chart-hour-label" x="${x}" y="${svg.height - 7}" text-anchor="middle">${item.label}</text>`;
      }).join('');
      const total = paymentTotals[method];
      const saleCount = paymentTotals[method === 'pix' ? 'pixSales' : 'tokenSales'];
      const emptyMessage = method === 'pix'
        ? 'Sem recebimentos MP / PIX neste período'
        : 'Nenhum token debitado neste período';
      return `<div class="month-sales-payment-card">
        <div class="month-sales-payment-header">
          <div><strong>${title}</strong><span>${saleCount} ${saleCount === 1 ? 'venda' : 'vendas'} · ${unitLabel} · passe o cursor sobre as barras para ver valores</span></div>
          <b>${valueFormatter(total)}</b>
        </div>
        <div class="month-sales-payment-chart-scroll">
          <svg class="month-sales-payment-svg" viewBox="0 0 ${svg.width} ${svg.height}" role="group" aria-label="${title} por ${isMonth ? 'dia' : 'horário'} em ${escapePendingHtml(dateLabel)}; eixo vertical em ${unitLabel}">
            ${grid}
            <line class="month-sales-chart-baseline" x1="${svg.left}" y1="${svg.top + plotHeight}" x2="${svg.width - svg.right}" y2="${svg.top + plotHeight}"></line>
            <text class="month-sales-payment-axis-zero" x="${svg.left - 9}" y="${svg.top + plotHeight + 4}" text-anchor="end">${method === 'pix' ? 'R$ 0' : '0'}</text>
            ${marks}
            ${labels}
            ${!maximum ? `<text class="month-sales-payment-empty" x="${svg.left + plotWidth / 2}" y="${svg.top + plotHeight / 2}" text-anchor="middle">${emptyMessage}</text>` : ''}
          </svg>
        </div>
      </div>`;
    };
    const paymentChartMarkup = `<section class="month-sales-detail-section">
        <h4>VENDAS PIX E TOKENS</h4>
        <p class="month-sales-detail-note">Somente pagamentos confirmados e conciliados pelo servidor.</p>
        <div class="month-sales-payment-grid">
          ${renderPaymentSeries('pix', 'MP / PIX', 'valor recebido', brl)}
          ${renderPaymentSeries('tokens', 'Tokens usados', 'tokens debitados', value => `${value.toLocaleString('pt-BR')} tokens`)}
        </div>
      </section>`;
    const monthPaymentMethodsMarkup = paymentMethodsMarkup;
    const topProducts = buildMonthSalesTopProducts(detail.productRows || [], isMonth ? null : dayKey);
    const maxTopProductQuantity = Math.max(1, ...topProducts.map(product => product.quantity));
    const topProductsMarkup = `<section class="month-sales-detail-section">
        <h4>TOP PRODUTOS</h4>
        <p class="month-sales-detail-note">Ordenado por vagas e unidades pagas; vendas não conciliadas aparecem identificadas.</p>
        ${topProducts.length ? `<ol class="month-sales-top-products">${topProducts.map((product, index) => {
          const quantityLabel = product.kind === 'event'
            ? `${product.quantity} ${product.quantity === 1 ? 'reserva' : 'reservas'}`
            : `${product.quantity} ${product.quantity === 1 ? 'unidade' : 'unidades'}`;
          const barWidth = Math.max(0, Math.min(100, product.quantity / maxTopProductQuantity * 100));
          const amounts = [
            product.pixAmount > 0 ? `PIX ${brl(product.pixAmount)}` : '',
            product.tokenCount > 0 ? `${product.tokenCount.toLocaleString('pt-BR')} tokens` : '',
            product.unreconciled > 0 ? `${product.unreconciled} sem conciliação` : '',
          ].filter(Boolean).join(' · ');
          return `<li class="month-sales-top-product">
            <span class="month-sales-top-product-rank">${index + 1}</span>
            <span class="month-sales-top-product-content">
              <span class="month-sales-top-product-name">${escapePendingHtml(product.name)}<small>${quantityLabel}${amounts ? ` · ${amounts}` : ''}</small></span>
              <span class="month-sales-top-product-track" aria-hidden="true"><span style="width:${barWidth.toFixed(1)}%"></span></span>
            </span>
            <span class="month-sales-top-product-count">${product.transactions} ${product.transactions === 1 ? 'venda' : 'vendas'}</span>
          </li>`;
        }).join('')}</ol>` : '<div class="month-sales-category-empty">Nenhuma venda paga encontrada neste período.</div>'}
      </section>`;
    const renderCategory = (kind, title) => {
      const entries = detail.categories.filter(category => category.kind === kind);
      return `<section class="month-sales-detail-section">
        <h4>${title}</h4>
        ${entries.length ? entries.map(entry => `
          <div class="month-sales-category-row">
            <div class="min-w-0">
              <div class="month-sales-category-name">${escapePendingHtml(entry.name)}</div>
              <div class="month-sales-category-meta">${entry.saleCount} ${entry.saleCount === 1 ? 'venda' : 'vendas'} · ${entry.quantity} ${entry.quantity === 1 ? 'item' : 'itens'}</div>
            </div>
            <strong class="month-sales-category-amount">${brl(entry.amount)}</strong>
          </div>`).join('') : '<div class="month-sales-category-empty">Nenhuma venda nesta categoria.</div>'}
      </section>`;
    };
    const transactionMarkup = detail.transactions.map(transaction => {
      const lines = transaction.lines.map(line => {
        const itemLabel = line.kind === 'event'
          ? formatAdminEventPurchaseLabel({
              eventType: line.eventType,
              eventName: line.categoryName,
              title: line.categoryName,
              eventDate: line.eventDate,
              date: line.eventDate,
              schedule: line.schedule,
            }, eventNameMap)
          : line.item;
        const details = [
          line.teamName ? `Time: ${line.teamName}` : '',
          line.quantity > 1 ? `${line.quantity} itens` : '1 item',
        ].filter(Boolean).join(' · ');
        return `<div>${escapePendingHtml(itemLabel)}${details ? `<span class="month-sales-transaction-meta"> · ${escapePendingHtml(details)}</span>` : ''}</div>`;
      }).join('');
      const paymentLabel = [...transaction.paymentMethods].filter(Boolean).join(', ') || 'Pagamento online';
      const timeLabel = transaction.date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const transactionDateLabel = isMonth
        ? `${transaction.date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ${timeLabel}`
        : timeLabel;
      return `<article class="month-sales-transaction">
        <div class="min-w-0">
          <div class="month-sales-transaction-name"><span class="month-sales-kind">${transaction.lines[0]?.kind === 'event' ? 'Evento' : 'Produto'}</span>${transactionDateLabel}</div>
          <div class="month-sales-transaction-meta">${lines}<div>Pagamento: ${escapePendingHtml(paymentLabel)}</div></div>
        </div>
        <strong class="month-sales-transaction-amount">${brl(transaction.amount)}</strong>
      </article>`;
    }).join('');
    const backButton = showBack
      ? `<button type="button" class="month-sales-back" onclick="showMonthSalesDays()">
          <i class="fas fa-arrow-left" aria-hidden="true"></i> Voltar aos dias
        </button>`
      : '';

    return `<div class="month-sales-day-details">
      ${backButton}
      <div class="month-sales-day-kpis">
        <div class="month-sales-day-kpi"><div class="month-sales-day-kpi-label">Faturamento confirmado</div><div class="month-sales-day-kpi-value">${brl(detail.total)}</div></div>
        <div class="month-sales-day-kpi"><div class="month-sales-day-kpi-label">Quantidade de vendas</div><div class="month-sales-day-kpi-value">${detail.transactionsCount}</div></div>
        <div class="month-sales-day-kpi"><div class="month-sales-day-kpi-label">Ticket médio</div><div class="month-sales-day-kpi-value">${brl(detail.averageTicket)}</div></div>
      </div>
      <section class="month-sales-detail-section">
        <h4>${isMonth ? 'Faturamento ao longo do mês' : 'Vendas por horário'}</h4>
        <p class="month-sales-detail-note">${escapePendingHtml(dateLabel)} · valores confirmados ${isMonth ? 'em cada dia' : 'em cada horário'}</p>
        ${hourlyMarkup}
      </section>
      ${paymentChartMarkup}
      ${monthPaymentMethodsMarkup}
      ${topProductsMarkup}
      <div class="month-sales-category-grid">
        ${renderCategory('event', 'Eventos')}
        ${renderCategory('product', 'Produtos')}
      </div>
      <section class="month-sales-detail-section">
        <h4>Vendas detalhadas</h4>
        <p class="month-sales-detail-note">${detail.transactionsCount} transações confirmadas · pendentes e canceladas não entram neste resumo.</p>
        <div class="month-sales-transaction-list">${transactionMarkup || `<div class="month-sales-category-empty">Nenhuma venda confirmada neste ${isMonth ? 'mês' : 'dia'}.</div>`}</div>
      </section>
    </div>`;
  }

  async function openMonthSalesDay(dateKey) {
    const listEl = document.getElementById('monthSalesList');
    if (!selectedMonthSalesDate || !listEl || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey))) return;
    const date = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(date.getTime()) || getMonthSalesPeriod(date).key !== getMonthSalesPeriod(selectedMonthSalesDate).key) return;
    const requestVersion = ++monthSalesRequestVersion;
    const headingEl = document.getElementById('monthSalesHeading');
    const subtitleEl = document.getElementById('monthSalesSubtitle');
    const navigationEl = document.getElementById('monthSalesNavigation');
    const totalCardEl = document.getElementById('monthSalesTotalCard');
    if (headingEl) {
      headingEl.textContent = `Detalhes de ${date.toLocaleDateString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
      })}`;
    }
    if (subtitleEl) subtitleEl.textContent = 'Vendas e indicadores do dia selecionado';
    if (navigationEl) navigationEl.hidden = true;
    if (totalCardEl) totalCardEl.hidden = true;
    listEl.innerHTML = '<div class="month-sales-empty"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>Carregando detalhes do dia...</span></div>';

    try {
      const [monthData, eventNameMap] = await Promise.all([
        loadMonthSalesData(date),
        loadAdminEventNameMap(),
      ]);
      if (requestVersion !== monthSalesRequestVersion ||
          document.getElementById('monthSalesModal')?.hidden) return;
      const detail = buildMonthSalesDayDetail(
        monthData.registrationsSnap,
        monthData.ordersSnap,
        monthData.period,
        dateKey,
        eventNameMap,
        monthData.associationOrdersSnap,
      );
      listEl.innerHTML = renderMonthSalesDayDetail(detail, dateKey, eventNameMap);
    } catch (_) {
      if (requestVersion !== monthSalesRequestVersion) return;
      listEl.innerHTML = `<div class="month-sales-empty month-sales-error">
        <button type="button" class="month-sales-back" onclick="showMonthSalesDays()"><i class="fas fa-arrow-left" aria-hidden="true"></i> Voltar aos dias</button>
        Não foi possível carregar as vendas de ${escapePendingHtml(dateKey)}. Tente novamente.
      </div>`;
    }
  }

  async function openTodaySalesDetail() {
    const modal = document.getElementById('monthSalesModal');
    if (!modal || !window.firebaseDb) return;
    const now = new Date();
    const fallbackDateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayKey = window.BrasiliaTime?.dateKey?.() || fallbackDateKey;
    const dayPeriod = getSalesDayPeriod(todayKey);
    const listEl = document.getElementById('monthSalesList');
    if (!dayPeriod || !listEl) return;
    const requestVersion = ++monthSalesRequestVersion;
    const date = new Date(`${todayKey}T12:00:00`);
    const headingEl = document.getElementById('monthSalesHeading');
    const subtitleEl = document.getElementById('monthSalesSubtitle');
    const navigationEl = document.getElementById('monthSalesNavigation');
    const totalCardEl = document.getElementById('monthSalesTotalCard');
    modal.hidden = false;
    if (headingEl) headingEl.textContent = `Detalhes de ${date.toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    })}`;
    if (subtitleEl) subtitleEl.textContent = 'Vendas e indicadores de hoje';
    if (navigationEl) navigationEl.hidden = true;
    if (totalCardEl) totalCardEl.hidden = true;
    listEl.innerHTML = '<div class="month-sales-empty"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>Carregando vendas de hoje...</span></div>';

    try {
      const [dayData, eventNameMap] = await Promise.all([
        loadSalesDataForPeriod(dayPeriod),
        loadAdminEventNameMap(),
      ]);
      if (requestVersion !== monthSalesRequestVersion ||
          document.getElementById('monthSalesModal')?.hidden) return;
      const detail = buildMonthSalesDayDetail(
        dayData.registrationsSnap,
        dayData.ordersSnap,
        dayPeriod,
        todayKey,
        eventNameMap,
        dayData.associationOrdersSnap,
      );
      setSalesKpiValue('today', detail.total);
      listEl.innerHTML = renderMonthSalesDayDetail(detail, todayKey, eventNameMap, { showBack: false });
    } catch (_) {
      if (requestVersion !== monthSalesRequestVersion) return;
      listEl.innerHTML = '<div class="month-sales-empty month-sales-error">Não foi possível carregar as vendas de hoje. Verifique a conexão e tente novamente.</div>';
    }
  }

  async function openMonthSalesPeriodDetail() {
    if (!selectedMonthSalesDate) return;
    const listEl = document.getElementById('monthSalesList');
    if (!listEl) return;
    const requestVersion = ++monthSalesRequestVersion;
    const period = getMonthSalesPeriod(selectedMonthSalesDate);
    const headingEl = document.getElementById('monthSalesHeading');
    const subtitleEl = document.getElementById('monthSalesSubtitle');
    const navigationEl = document.getElementById('monthSalesNavigation');
    const totalCardEl = document.getElementById('monthSalesTotalCard');
    if (headingEl) headingEl.textContent = `Detalhes de ${period.label}`;
    if (subtitleEl) subtitleEl.textContent = 'Vendas e indicadores do mês inteiro';
    if (navigationEl) navigationEl.hidden = true;
    if (totalCardEl) totalCardEl.hidden = true;
    listEl.innerHTML = '<div class="month-sales-empty"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>Carregando detalhes do mês...</span></div>';

    try {
      const [monthData, eventNameMap] = await Promise.all([
        loadMonthSalesData(selectedMonthSalesDate),
        loadAdminEventNameMap(),
      ]);
      if (requestVersion !== monthSalesRequestVersion ||
          document.getElementById('monthSalesModal')?.hidden) return;
      const detail = buildMonthSalesPeriodDetail(
        monthData.registrationsSnap,
        monthData.ordersSnap,
        monthData.period,
        eventNameMap,
        monthData.associationOrdersSnap,
      );
      const firstDayKey = `${period.start.getFullYear()}-${String(period.start.getMonth() + 1).padStart(2, '0')}-01`;
      listEl.innerHTML = renderMonthSalesDayDetail(detail, firstDayKey, eventNameMap);
    } catch (_) {
      if (requestVersion !== monthSalesRequestVersion) return;
      listEl.innerHTML = `<div class="month-sales-empty month-sales-error">
        <button type="button" class="month-sales-back" onclick="showMonthSalesDays()"><i class="fas fa-arrow-left" aria-hidden="true"></i> Voltar aos dias</button>
        Não foi possível carregar os detalhes de ${escapePendingHtml(period.label)}. Tente novamente.
      </div>`;
    }
  }

  function showMonthSalesDays() {
    void renderSelectedMonthSales();
  }

  function openMonthSalesModal() {
    const modal = document.getElementById('monthSalesModal');
    if (!modal || !window.firebaseDb) return;
    const now = new Date();
    selectedMonthSalesDate = new Date(now.getFullYear(), now.getMonth(), 1);
    modal.hidden = false;
    void renderSelectedMonthSales();
  }

  function closeMonthSalesModal() {
    const modal = document.getElementById('monthSalesModal');
    if (modal) modal.hidden = true;
    monthSalesRequestVersion++;
  }

  function changeMonthSales(offset) {
    if (!selectedMonthSalesDate) {
      const now = new Date();
      selectedMonthSalesDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    selectedMonthSalesDate = shiftMonthSalesDate(selectedMonthSalesDate, Number(offset) || 0);
    void renderSelectedMonthSales();
  }

  function showCurrentMonthSales() {
    const now = new Date();
    selectedMonthSalesDate = new Date(now.getFullYear(), now.getMonth(), 1);
    void renderSelectedMonthSales();
  }

  window.openMonthSalesModal = openMonthSalesModal;
  window.closeMonthSalesModal = closeMonthSalesModal;
  window.changeMonthSales = changeMonthSales;
  window.showCurrentMonthSales = showCurrentMonthSales;
  window.openTodaySalesDetail = openTodaySalesDetail;
  window.openMonthSalesDay = openMonthSalesDay;
  window.openMonthSalesPeriodDetail = openMonthSalesPeriodDetail;
  window.showMonthSalesDays = showMonthSalesDays;

  async function renderSalesChart(){
    const canvas = document.getElementById('salesChart');
    if (!canvas) return;
    const all = await fetchUnifiedOrders();
    const today = new Date(); today.setHours(0,0,0,0);
    const start = period.from ? new Date(period.from) : new Date(today.getTime() - 29*24*60*60*1000);
    const end = period.to ? new Date(period.to) : today;
    const days = [];
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cur <= endDay){ days.push(new Date(cur)); cur.setDate(cur.getDate()+1); }
    const labels = days.map(d=>d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));

    const mpRevMap = Object.fromEntries(labels.map(l=>[l,0]));
    const tkRevMap = Object.fromEntries(labels.map(l=>[l,0]));
    const seenRefs = new Set();

    all.forEach(o => {
      const ts = o.ts;
      if (period.from && ts < period.from) return;
      if (period.to && ts > period.to) return;
      const status = (o.status||'').toLowerCase();
      if (status !== 'paid' && status !== 'confirmed' && status !== 'approved') return;
      const ref = o.externalRef || o.docId || 'no-ref';
      if (seenRefs.has(ref)) return;
      seenRefs.add(ref);
      const label = ts.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      if (o.paymentMethod === 'tokens') {
        if (tkRevMap[label] !== undefined) tkRevMap[label] += Number(o.amount || 0);
      } else {
        if (mpRevMap[label] !== undefined) mpRevMap[label] += Number(o.amount || 0);
      }
    });

    const mpData = labels.map(l=>mpRevMap[l]);
    const tkData = labels.map(l=>tkRevMap[l]);

    try { if (charts.sales) { charts.sales.destroy(); } } catch(_){}
    try { const ex = typeof Chart !== 'undefined' && Chart.getChart && Chart.getChart(canvas); if (ex) ex.destroy(); } catch(_){}

    const ctx = canvas.getContext('2d');
    const gradBlue = ctx.createLinearGradient(0, 0, 0, canvas.offsetHeight || 280);
    gradBlue.addColorStop(0, 'rgba(59,130,246,0.35)');
    gradBlue.addColorStop(1, 'rgba(59,130,246,0.02)');
    const gradOrange = ctx.createLinearGradient(0, 0, 0, canvas.offsetHeight || 280);
    gradOrange.addColorStop(0, 'rgba(251,146,60,0.35)');
    gradOrange.addColorStop(1, 'rgba(251,146,60,0.02)');

    charts.sales = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'MP / PIX (R$)',
            data: mpData,
            borderColor: '#3b82f6',
            backgroundColor: gradBlue,
            borderWidth: 2.5,
            tension: 0.45,
            fill: true,
            pointBackgroundColor: '#3b82f6',
            pointRadius: 3,
            pointHoverRadius: 6,
            pointBorderColor: '#fff',
            pointBorderWidth: 2
          },
          {
            label: 'Tokens (R$)',
            data: tkData,
            borderColor: '#fb923c',
            backgroundColor: gradOrange,
            borderWidth: 2.5,
            tension: 0.45,
            fill: true,
            pointBackgroundColor: '#fb923c',
            pointRadius: 3,
            pointHoverRadius: 6,
            pointBorderColor: '#fff',
            pointBorderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 600, easing: 'easeInOutQuart' },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(15,23,42,0.92)',
            titleFont: { size: 12, weight: 'bold' },
            bodyFont: { size: 12 },
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              label: ctx => `${ctx.dataset.label}: R$ ${ctx.parsed.y.toFixed(2).replace('.',',')}`,
              footer: items => {
                const total = items.reduce((s,i)=>s+i.parsed.y,0);
                return total > 0 ? `Total: R$ ${total.toFixed(2).replace('.',',')}` : '';
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#94a3b8', font: { size: 10 }, maxRotation: 45, minRotation: 45 }
          },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148,163,184,0.15)' },
            ticks: {
              color: '#94a3b8',
              font: { size: 10 },
              callback: v => 'R$' + (v >= 1000 ? (v/1000).toFixed(1)+'k' : v.toFixed(0))
            },
            border: { display: false }
          }
        }
      }
    });

    try {
      const title = document.getElementById('salesChartTitle');
      const fmt = d => d.toLocaleDateString('pt-BR', {day:'2-digit',month:'2-digit'});
      if (title) title.textContent = `📈 Vendas — ${fmt(start)} a ${fmt(end)}`;
    } catch(_){}
  }

  // Função para normalizar nomes de produtos
  function normalizeProductName(name) {
    if (!name || name === 'undefined' || name === 'Item' || name === 'Pedido') {
      return 'Produto Diverso';
    }
    
    const normalized = String(name).trim();
    const lc = normalized.toLowerCase();

    // Verificar primeiro se é um ID de evento conhecido
    const fromEventMap = EVENT_NAMES_MAP[lc];
    if (fromEventMap) return fromEventMap;
    
    // Normalizar tokens
    if (lc.includes('token')) {
      const match = normalized.match(/(\d+)\s*token/i);
      if (match) {
        return `${match[1]} Token${Number(match[1]) > 1 ? 's' : ''} XTreino`;
      }
      if (lc.includes('undefined')) {
        return 'Token XTreino';
      }
      return normalized.replace(/undefined/gi, '').trim() || 'Token XTreino';
    }
    
    // Normalizar eventos/treinos
    if (lc.includes('modo liga') || lc.includes('modo-liga')) {
      return 'XTreino Modo Liga';
    }
    if (lc.includes('semanal')) {
      return 'Semanal Freitas';
    }
    if (lc.includes('camp') || lc.includes('campeonato')) {
      return 'Campeonato Freitas';
    }
    if (lc.includes('xtreino')) {
      return 'XTreino Freitas';
    }
    if (lc.includes('reserva') || lc.includes('treino')) {
      return 'Reserva de Evento';
    }
    
    // Normalizar sensibilidades
    if (lc.includes('sensibilidade')) {
      return 'Sensibilidade Free Fire';
    }
    
    // Normalizar imagens aéreas
    if (lc.includes('imag') && (lc.includes('aér') || lc.includes('aer') || lc.includes('mapa'))) {
      return 'Imagens Aéreas';
    }

    // Limpar "undefined" de qualquer nome
    return normalized.replace(/undefined/gi, '').trim() || 'Produto Diverso';
  }

  async function renderTopProducts(){
    const container = document.getElementById('topProductsChart');
    if (!container) return;
    const all = await fetchUnifiedOrders({ includeEventOrders: true });
    const countableStatuses = new Set(['paid', 'confirmed', 'approved']);
    const products = new Map();
    const verifiedPaidEventRefs = new Set(all
      .filter(order => order.source === 'event-orders'
        && order.verifiedOnServer === true
        && ['mercado_pago', 'tokens'].includes(order.paymentMethod)
        && countableStatuses.has(String(order.status || '').toLowerCase())
        && Math.max(Number(order.amount) || 0, Number(order.tokensUsed) || 0) > 0)
      .map(order => order.externalRef)
      .filter(Boolean));

    const getProduct = (order, isEvent) => {
      const name = normalizeProductName(order.item || 'Produto Diverso');
      if (!products.has(name)) {
        products.set(name, { name, quantity: 0, revenue: 0, unreconciled: 0, isEvent: false });
      }
      const product = products.get(name);
      if (isEvent) product.isEvent = true;
      return product;
    };

    all.forEach(order => {
      const status = String(order.status || '').toLowerCase();
      const amount = Number(order.amount) || 0;

      if (order.source === 'event-orders') {
        if (order.verifiedOnServer === true
          && ['mercado_pago', 'tokens'].includes(order.paymentMethod)
          && countableStatuses.has(status)
          && Math.max(amount, Number(order.tokensUsed) || 0) > 0) {
          const product = getProduct(order, true);
          product.revenue += Math.max(amount, Number(order.tokensUsed) || 0);
        }
        return;
      }

      if (order.source !== 'registrations' && order.source !== 'orders') return;
      if (!countableStatuses.has(status)) return;

      const isEvent = order.source === 'registrations';
      const product = getProduct(order, isEvent);
      const quantity = Math.max(1, Math.floor(Number(order.quantity) || 1));
      const paymentValue = Math.max(amount, Number(order.tokensUsed) || 0);
      if (order.isFreeEvent === true || paymentValue <= 0) return;
      product.quantity += quantity;

      if (isEvent) {
        // Registros tokenizados legados podem não ter um documento separado em
        // orders; tokensUsed é o valor efetivamente debitado pelo servidor.
        if (order.paymentMethod === 'tokens'
          && order.verifiedOnServer === true
          && Number(order.tokensUsed) > 0
          && !verifiedPaidEventRefs.has(order.externalRef)) {
          product.revenue += Number(order.tokensUsed);
          return;
        }
        if (!verifiedPaidEventRefs.has(order.externalRef)) product.unreconciled += quantity;
      } else if (order.verifiedOnServer === true
        && ['mercado_pago', 'tokens'].includes(order.paymentMethod)) {
        product.revenue += paymentValue;
      } else {
        product.unreconciled += quantity;
      }
    });

    // Volume é contado por reserva/unidade. Faturamento usa somente totais
    // conciliados no servidor (MP/PIX ou tokens); vagas gratuitas ficam fora.
    const entries = Array.from(products.values())
      .filter(product => product.quantity > 0 || product.revenue > 0)
      .sort((a, b) => b.revenue - a.revenue || b.quantity - a.quantity)
      .slice(0, 5);
    
    try { if (charts.top) charts.top.destroy(); } catch(_){}
    charts.top = null;

    if (!entries.length) {
      container.innerHTML = '<div class="chart-empty-state" role="status"><strong>Nenhuma reserva ou venda confirmada encontrada</strong><span>O ranking aparecerá quando houver atividade confirmada.</span></div>';
      return;
    }

    const maxRevenue = Math.max(0, ...entries.map(entry => Number(entry.revenue) || 0));
    container.innerHTML = `<ol class="top-products-list" aria-label="Produtos ordenados pelo faturamento">${entries.map((entry, index) => {
      const name = escapePendingHtml(entry.name);
      const revenue = Number(entry.revenue) || 0;
      const quantity = Number(entry.quantity) || 0;
      const width = maxRevenue > 0 ? Math.max(0, Math.min(100, revenue / maxRevenue * 100)) : 0;
      const rank = String(index + 1).padStart(2, '0');
      const quantityLabel = entry.isEvent
        ? `${quantity} reserva${quantity === 1 ? '' : 's'}`
        : `${quantity} unidade${quantity === 1 ? '' : 's'}`;
      const reconciliationLabel = entry.unreconciled > 0
        ? `<span class="top-product-unreconciled">${entry.unreconciled} sem pagamento conciliado</span>`
        : '';
      return `<li class="top-product-item" role="listitem">
        <div class="top-product-heading">
          <div class="top-product-label">
            <span class="top-product-rank" aria-hidden="true">${rank}</span>
            <span class="top-product-name" title="${name}">${name}</span>
          </div>
          <strong class="top-product-revenue">${currencyBRL(revenue)}</strong>
        </div>
        <div class="top-product-track" aria-hidden="true"><span class="top-product-track-fill${index === 0 ? ' is-top' : ''}" style="width:${width.toFixed(2)}%"></span></div>
        <div class="top-product-footer"><span>${quantityLabel}</span>${reconciliationLabel}</div>
      </li>`;
    }).join('')}</ol>`;
  }

  // Renderizar gráfico de formas de pagamento
  async function renderPaymentMethodsChart(){
    const canvas = document.getElementById('paymentMethodsChart');
    if (!canvas) return;
    const all = await fetchUnifiedOrders();

    const paymentMap = {
      mercado_pago: { count: 0, revenue: 0, label: 'MP / PIX' },
      tokens:       { count: 0, revenue: 0, label: 'Tokens' }
    };
    const seenRefs = new Set();
    all.forEach(o => {
      const status = (o.status||'').toLowerCase();
      if (status !== 'paid' && status !== 'confirmed' && status !== 'approved') return;
      if (period.from && o.ts < period.from) return;
      if (period.to && o.ts > period.to) return;
      const ref = o.externalRef || o.docId || 'no-ref';
      if (seenRefs.has(ref)) return;
      seenRefs.add(ref);
      const key = o.paymentMethod === 'tokens' ? 'tokens' : 'mercado_pago';
      paymentMap[key].count++;
      paymentMap[key].revenue += Number(o.amount || 0);
    });

    const entries = Object.values(paymentMap);
    const labels   = entries.map(p => p.label);
    const countData   = entries.map(p => p.count);
    const revenueData = entries.map(p => p.revenue);
    const total = countData.reduce((s,v)=>s+v,0);

    try { if (charts.payment) { charts.payment.destroy(); } } catch(_){}

    const centerPlugin = {
      id: 'centerText',
      afterDraw(chart) {
        const { ctx, chartArea: { left, top, right, bottom } } = chart;
        const cx = (left + right) / 2, cy = (top + bottom) / 2;
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 22px Inter,sans-serif';
        ctx.fillStyle = '#1e293b';
        ctx.fillText(String(total), cx, cy - 10);
        ctx.font = '11px Inter,sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('transações', cx, cy + 12);
        ctx.restore();
      }
    };

    charts.payment = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      plugins: [centerPlugin],
      data: {
        labels,
        datasets: [{
          data: countData,
          backgroundColor: ['#3b82f6', '#fb923c'],
          borderColor: ['#2563eb', '#ea580c'],
          borderWidth: 3,
          hoverOffset: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        animation: { animateRotate: true, duration: 700, easing: 'easeInOutQuart' },
        plugins: {
          legend: {
            display: true,
            position: 'bottom',
            labels: {
              font: { size: 12, weight: '600' },
              padding: 18,
              usePointStyle: true,
              pointStyleWidth: 10,
              generateLabels: chart => {
                return labels.map((lbl, i) => ({
                  text: `${lbl} — ${countData[i]} (R$ ${revenueData[i].toFixed(2).replace('.',',')})`,
                  fillStyle: ['#3b82f6','#fb923c'][i],
                  strokeStyle: ['#2563eb','#ea580c'][i],
                  lineWidth: 2,
                  pointStyle: 'circle',
                  hidden: false,
                  index: i
                }));
              }
            }
          },
          tooltip: {
            backgroundColor: 'rgba(15,23,42,0.92)',
            bodyFont: { size: 12 },
            padding: 12,
            cornerRadius: 10,
            callbacks: {
              label: ctx => {
                const i = ctx.dataIndex;
                const pct = total > 0 ? ((countData[i]/total)*100).toFixed(1) : '0.0';
                return [`${countData[i]} transações (${pct}%)`, `R$ ${revenueData[i].toFixed(2).replace('.',',')}`];
              }
            }
          }
        }
      }
    });
  }

  // Atualiza todos os componentes do dashboard
  async function refreshDashboard(){
    window.invalidateAdminReports();
    try {
      await window.loadPrincipalAdminData?.(window._activeAdminSection);
    } catch (_) {}
  }

  async function loadRecentOrders(){
    const tbody = document.getElementById('ordersTbody');
    const count = document.getElementById('ordersCount');
    if (!tbody) return;
    tbody.innerHTML = '';
    const items = [];
    const eventNameMap = await loadAdminEventNameMap();
    
    // Orders - apenas pedidos com dados completos
    try {
    const snap = await getDocs(collection(window.firebaseDb,'orders'));
      snap.forEach(d=>{ 
        const o = d.data(); 
        const ts = new Date(o.createdAt||o.timestamp||0); 
        if (period.from && ts < period.from) return; 
        if (period.to && ts > period.to) return; 
        
        // Só adiciona se tiver dados essenciais
        const client = o.customer || o.buyerEmail || '';
        const isEvent = String(o.type || '').toLowerCase() === 'event' || Boolean(o.eventType);
        const item = isEvent ? formatAdminEventPurchaseLabel(o, eventNameMap) : o.item || o.productName || '';
        const value = Number(o.amount || o.total || 0);
        const status = o.status || '—';
        
        if (client && item && value > 0) {
          items.push({ 
            ts, 
            client, 
            item, 
            value, 
            status,
            id: d.id 
          }); 
        }
      });
    } catch(e) { console.error('Erro ao carregar orders:', e); }
    
    // Registrations pagas - apenas com dados completos
    try{
      const regsSnap = await getDocs(collection(window.firebaseDb,'registrations'));
      regsSnap.forEach(d=>{ 
        const r = d.data(); 
        const status = (r.status || '').toLowerCase(); 
        if (status !== 'paid') return; 
        
        const ts = (r.createdAt?.toDate ? r.createdAt.toDate() : (r.timestamp ? new Date(r.timestamp) : new Date())); 
        if (period.from && ts < period.from) return; 
        if (period.to && ts > period.to) return; 
        
        // Só adiciona se tiver dados essenciais
        const client = r.email || '';
        const item = formatAdminEventPurchaseLabel(r, eventNameMap);
        const value = Number(r.price || 0);
        
        if (client && item && value > 0) {
          items.push({ 
            ts, 
            client, 
            item, 
            value, 
            status: 'paid',
            id: d.id 
          }); 
        }
      });
    } catch(e) { console.error('Erro ao carregar registrations:', e); }
    
    // ordenar por data desc e renderizar
    items.sort((a,b)=> b.ts - a.ts);
    
    // Limitar a 20 pedidos mais recentes
    const recentItems = items.slice(0, 20);
    
    recentItems.forEach((row, index) => { 
      const tr = document.createElement('tr'); 
      tr.innerHTML = `
        <td class="py-2 font-mono text-xs">${row.id ? row.id.substring(0, 6) : index + 1}</td>
        <td class="py-2">${row.client}</td>
        <td class="py-2">${row.item}</td>
        <td class="py-2 font-semibold">${brl(row.value)}</td>
        <td class="py-2">
          <span class="px-2 py-1 rounded-full text-xs font-semibold ${row.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}">
            ${row.status}
          </span>
        </td>
      `; 
      tbody.appendChild(tr); 
    });
    
    if (count) count.textContent = `${recentItems.length} pedidos`;
  }
  // Pedidos pendentes carregados em páginas para evitar ler e renderizar todo o histórico de uma vez.
  const PENDING_PAGE_SIZE = 10;
  const PENDING_FETCH_BATCH_SIZE = 10;
  let pendingPaginationState = null;

  function getPendingTotalPages(totalCount, pageSize = PENDING_PAGE_SIZE) {
    return Math.max(1, Math.ceil(Number(totalCount || 0) / pageSize));
  }

  function createPendingPaginationState(roleKey, isManager) {
    return {
      roleKey,
      isManager,
      page: 1,
      pageSize: PENDING_PAGE_SIZE,
      counts: null,
      countAttempted: false,
      totalPages: null,
      pages: new Map(),
      streams: {
        orders: { cursor: null, buffer: [], fetched: 0, exhausted: false },
        registrations: { cursor: null, buffer: [], fetched: 0, exhausted: false },
      },
      loading: false,
    };
  }

  function pendingDate(value) {
    const date = value?.toDate ? value.toDate() : value instanceof Date ? value : value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  function escapePendingHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
  }

  function normalizePendingRecord(source, docSnapshot, eventNameMap = null) {
    const data = docSnapshot.data();
    const email = data.buyerEmail || data.email || (String(data.customer || '').includes('@') ? data.customer : '');
    const customer = data.customerName || data.name || (String(data.customer || '').includes('@') ? '' : data.customer) || email || 'Cliente não informado';
    const isEvent = source === 'registration'
      || String(data.type || '').toLowerCase() === 'event'
      || Boolean(data.eventType || data.adminEventId);
    const eventCategory = isEvent ? resolveAdminEventName(data, eventNameMap) : '';
    const storedItem = source === 'registration'
      ? data.title || data.eventTitle || ''
      : data.itemName || data.item || data.title || data.productName || '';
    const itemMatchesType = storedItem
      && normalizeAdminEventKey(storedItem) === normalizeAdminEventKey(data.eventType);
    const item = isEvent
      ? (storedItem && !itemMatchesType ? storedItem : eventCategory)
      : storedItem || 'Pedido';

    return {
      id: docSnapshot.id,
      source,
      customer,
      email,
      phone: data.phone || data.contact || '',
      team: data.teamName || data.team || data.squadName || '',
      eventCategory,
      item,
      amount: Number(source === 'registration' ? data.price || 0 : data.amount ?? data.total ?? data.price ?? 0),
      createdAt: pendingDate(data.createdAt || data.timestamp),
    };
  }

  function comparePendingRecordsNewestFirst(left, right) {
    const leftTime = left.createdAt?.getTime?.() ?? Number.NEGATIVE_INFINITY;
    const rightTime = right.createdAt?.getTime?.() ?? Number.NEGATIVE_INFINITY;
    if (leftTime !== rightTime) return rightTime - leftTime;
    return String(left.id).localeCompare(String(right.id));
  }

  function renderPendingRecord(row) {
    const sourceLabel = row.eventCategory || (row.source === 'registration' ? 'Reserva' : 'Pedido');
    const dateLabel = row.createdAt ? row.createdAt.toLocaleString('pt-BR') : 'Data não informada';
    const customerDetails = [
      row.email && row.email !== row.customer ? row.email : '',
      row.phone,
      row.team ? `Time: ${row.team}` : '',
    ].filter(Boolean).join(' · ');

    return `<tr>
      <td data-label="Cliente">
        <div class="pending-customer">
          <strong>${escapePendingHtml(row.customer)}</strong>
          ${customerDetails ? `<span>${escapePendingHtml(customerDetails)}</span>` : ''}
        </div>
      </td>
      <td data-label="Item">
        <div class="pending-item">
          <span class="pending-kind">${sourceLabel}</span>
          <span>${escapePendingHtml(row.item)}</span>
        </div>
      </td>
      <td data-label="Valor" class="pending-amount">${escapePendingHtml(brl(row.amount))}</td>
      <td data-label="Data da compra" class="pending-date">${escapePendingHtml(dateLabel)}</td>
      <td data-label="Ações">
        <div class="pending-actions">
          <button type="button" data-pending-action="approve" data-source="${row.source}" data-id="${escapePendingHtml(row.id)}" class="pending-approve">Confirmar</button>
          <button type="button" data-pending-action="remove" data-source="${row.source}" data-id="${escapePendingHtml(row.id)}" class="pending-remove">Remover</button>
        </div>
      </td>
    </tr>`;
  }

  function updatePendingPaginationControls(state, hasMore) {
    const pageInfo = document.getElementById('pendingPageInfo');
    const previous = document.getElementById('pendingPrevious');
    const next = document.getElementById('pendingNext');
    if (pageInfo) pageInfo.textContent = state.totalPages
      ? `Página ${state.page} de ${state.totalPages}`
      : `Página ${state.page}`;
    if (previous) previous.disabled = state.loading || state.page <= 1;
    if (next) next.disabled = state.loading || (state.totalPages ? state.page >= state.totalPages : !hasMore);
  }

  function bindPendingActions(tbody) {
    if (tbody.dataset.pendingActionsBound === 'true') return;
    tbody.dataset.pendingActionsBound = 'true';
    tbody.addEventListener('click', async event => {
      const button = event.target.closest('[data-pending-action]');
      if (!button || !tbody.contains(button)) return;
      const action = button.dataset.pendingAction;
      const source = button.dataset.source;
      const id = button.dataset.id;
      const isManager = pendingPaginationState?.isManager;
      if (!id || !['order', 'registration'].includes(source)) return;
      if (action === 'remove' && !window.confirm('Remover este pedido pendente?')) return;

      button.disabled = true;
      try {
        const {
          collection, doc, setDoc, deleteDoc, getDoc, addDoc, serverTimestamp,
        } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const collectionName = source === 'registration' ? 'registrations' : 'orders';
        const recordRef = doc(collection(window.firebaseDb, collectionName), id);
        if (action === 'approve' && source === 'order') {
          await setDoc(recordRef, { status: 'paid', updatedAt: Date.now() }, { merge: true });
        } else if (action === 'approve' && source === 'registration') {
          await setDoc(recordRef, { status: 'paid', paidAt: Date.now() }, { merge: true });
          const snapshot = await getDoc(recordRef);
          if (snapshot.exists()) {
            const record = snapshot.data();
            await addDoc(collection(window.firebaseDb, 'orders'), {
              type: 'event',
              eventType: record.eventType || '',
              adminEventId: record.adminEventId || null,
              eventDate: record.date || record.eventDate || '',
              schedule: record.schedule || record.hour || '',
              itemName: record.title || record.eventType || 'Reserva',
              amount: Number(record.price || 0),
              customerName: record.email || '-',
              ownerId: record.userId || null,
              status: 'paid',
              createdAt: serverTimestamp(),
            });
          }
        } else if (action === 'remove') {
          await deleteDoc(recordRef);
        } else {
          return;
        }

        await refreshDashboard();
        pendingPaginationState = createPendingPaginationState(
          `${isManager ? 'all' : 'own'}:${window.firebaseAuth?.currentUser?.uid || ''}`,
          isManager
        );
        await loadPending(isManager);
      } catch (error) {
        console.error('Falha ao atualizar pedido pendente:', error);
        window.alert('Não foi possível concluir a ação. Atualize a lista e tente novamente.');
        button.disabled = false;
      }
    });
  }

  async function loadPending(isManager, { reset = false } = {}) {
    const tbody = document.getElementById('pendingTbody');
    const countEl = document.getElementById('pendingCount');
    if (!tbody) return;

    const uid = window.firebaseAuth?.currentUser?.uid || '';
    const roleKey = `${isManager ? 'all' : 'own'}:${uid}`;
    if (reset || !pendingPaginationState || pendingPaginationState.roleKey !== roleKey) {
      pendingPaginationState = createPendingPaginationState(roleKey, isManager);
    }
    const state = pendingPaginationState;
    const page = state.page;
    bindPendingActions(tbody);
    state.loading = true;
    tbody.innerHTML = '<tr><td colspan="5" class="pending-state"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Carregando esta página...</td></tr>';
    updatePendingPaginationControls(state, false);

    let firestore;
    try {
      firestore = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    } catch (error) {
      state.loading = false;
      tbody.innerHTML = '<tr><td colspan="5" class="pending-state pending-state-error">Não foi possível conectar ao Firestore. Atualize para tentar novamente.</td></tr>';
      updatePendingPaginationControls(state, false);
      console.error('Falha ao carregar o Firestore para a lista de pedidos pendentes:', error);
      return;
    }
    if (pendingPaginationState !== state || state.page !== page) return;
    const { collection, getDocs, getCountFromServer, query, where, orderBy, limit, startAfter } = firestore;
    const orderClauses = [where('status', '==', 'pending')];
    const registrationClauses = [where('status', '==', 'pending')];
    if (!isManager && uid) {
      orderClauses.push(where('ownerId', '==', uid));
      registrationClauses.push(where('userId', '==', uid));
    }

    if (!state.countAttempted) {
      state.countAttempted = true;
      const [ordersCountResult, registrationsCountResult] = await Promise.allSettled([
        getCountFromServer(query(collection(window.firebaseDb, 'orders'), ...orderClauses)),
        getCountFromServer(query(collection(window.firebaseDb, 'registrations'), ...registrationClauses)),
      ]);
      if (ordersCountResult.status === 'fulfilled' && registrationsCountResult.status === 'fulfilled') {
        state.counts = {
          orders: ordersCountResult.value.data().count,
          registrations: registrationsCountResult.value.data().count,
        };
        state.totalPages = getPendingTotalPages(
          state.counts.orders + state.counts.registrations,
          state.pageSize
        );
        if (state.counts.orders === 0) state.streams.orders.exhausted = true;
        if (state.counts.registrations === 0) state.streams.registrations.exhausted = true;
      } else {
        console.warn('Não foi possível obter a contagem de pedidos pendentes.', {
          orders: ordersCountResult.status,
          registrations: registrationsCountResult.status,
        });
      }
    }
    if (pendingPaginationState !== state || state.page !== page) return;

    if (countEl) {
      countEl.textContent = state.counts
        ? `${state.counts.orders + state.counts.registrations} pendentes`
        : 'Contagem indisponível';
    }

    let pageData = state.pages.get(page);
    if (!pageData) {
      try {
        const sources = [
          { collectionName: 'orders', source: 'order', clauses: orderClauses },
          { collectionName: 'registrations', source: 'registration', clauses: registrationClauses },
        ];
        const eventNameMap = await loadAdminEventNameMap();
        const fetchNextBatch = async ({ collectionName, source, clauses }) => {
          const stream = state.streams[collectionName];
          if (stream.exhausted) return;
          const totalCount = state.counts?.[collectionName];
          const remainingCount = Number.isFinite(totalCount) ? totalCount - stream.fetched : null;
          if (remainingCount !== null && remainingCount <= 0) {
            stream.exhausted = true;
            return;
          }
          const batchLimit = remainingCount === null
            ? PENDING_FETCH_BATCH_SIZE
            : Math.min(PENDING_FETCH_BATCH_SIZE, remainingCount);
          const constraints = [...clauses];
          if (stream.cursor) constraints.push(startAfter(stream.cursor));
          constraints.push(orderBy('createdAt', 'desc'));
          constraints.push(limit(batchLimit));
          const snapshot = await getDocs(query(collection(window.firebaseDb, collectionName), ...constraints));
          const docs = snapshot.docs || [];
          if (docs.length) {
            stream.cursor = docs[docs.length - 1];
            stream.fetched += docs.length;
            stream.buffer.push(...docs.map(docSnapshot => normalizePendingRecord(source, docSnapshot, eventNameMap)));
          }
          stream.exhausted = docs.length < batchLimit ||
            (Number.isFinite(totalCount) && stream.fetched >= totalCount);
        };

        const records = [];
        while (records.length < state.pageSize) {
          await Promise.all(sources.map(source => {
            const stream = state.streams[source.collectionName];
            return !stream.buffer.length && !stream.exhausted
              ? fetchNextBatch(source)
              : Promise.resolve();
          }));
          const next = sources
            .map(source => ({
              source,
              stream: state.streams[source.collectionName],
              record: state.streams[source.collectionName].buffer[0],
            }))
            .filter(candidate => candidate.record)
            .sort((left, right) => comparePendingRecordsNewestFirst(left.record, right.record))[0];
          if (!next) break;
          next.stream.buffer.shift();
          records.push(next.record);
        }
        pageData = {
          records,
          hasMore: sources.some(({ collectionName }) => {
            const stream = state.streams[collectionName];
            return stream.buffer.length > 0 || !stream.exhausted;
          }),
        };
        if (pendingPaginationState !== state || state.page !== page) return;
        state.pages.set(page, pageData);
      } catch (error) {
        if (pendingPaginationState !== state || state.page !== page) return;
        state.loading = false;
        const message = error?.code === 'failed-precondition'
          ? 'O Firestore precisa ativar o índice de ordenação para esta lista. Depois da ativação, use “Atualizar”.'
          : 'Não foi possível carregar os pedidos pendentes. Use “Atualizar” para tentar de novo.';
        tbody.innerHTML = `<tr><td colspan="5" class="pending-state pending-state-error">${message}</td></tr>`;
        if (countEl && !state.counts) countEl.textContent = 'Contagem indisponível';
        updatePendingPaginationControls(state, false);
        console.error('Erro ao carregar a página de pedidos pendentes:', {
          code: error?.code,
          message: error?.message,
          error,
        });
        return;
      }
    }

    state.loading = false;
    if (countEl) {
      countEl.textContent = state.counts
        ? `${state.counts.orders + state.counts.registrations} pendentes`
        : 'Contagem indisponível';
    }
    if (!pageData.records.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="pending-state">Nenhum pedido pendente nesta página.</td></tr>';
    } else {
      tbody.innerHTML = pageData.records.map(renderPendingRecord).join('');
    }
    updatePendingPaginationControls(state, pageData.hasMore);
  }

  window.changePendingPage = direction => {
    const state = pendingPaginationState;
    if (!state || state.loading) return;
    const targetPage = state.page + Number(direction);
    if (targetPage < 1 || (state.totalPages && targetPage > state.totalPages)) return;
    const currentPageData = state.pages.get(state.page);
    if (targetPage > state.page && !state.totalPages && !currentPageData?.hasMore) return;
    state.page = targetPage;
    void loadPending(state.isManager);
  };

  window.refreshPendingOrders = () => {
    const isManager = pendingPaginationState?.isManager ??
      ['ceo', 'gerente', 'socio'].includes((window.adminRoleLower || '').toLowerCase());
    return loadPending(isManager, { reset: true });
  };

  async function loadRecentSchedules(){
    const tbody = document.getElementById('schedulesTbody');
    const count = document.getElementById('schedulesCount');
    if (!tbody) return;
    tbody.innerHTML = '';
    const snap = await getDocs(collection(window.firebaseDb,'schedules'));
    let i=1; let total=0; snap.forEach(d=>{ const s=d.data(); const ts=new Date(s.createdAt||s.timestamp||s.date||0); if (period.from&&ts<period.from) return; if (period.to&&ts>period.to) return; total++; const tr=document.createElement('tr'); tr.innerHTML=`<td class="py-2">${i++}</td><td class="py-2">${s.eventType||''}</td><td class="py-2">${s.date||''}</td><td class="py-2">${s.hour||''}</td><td class="py-2">${s.name||s.email||''}</td>`; tbody.appendChild(tr); });
    if (count) count.textContent = `${total} inscrições`;
  }
  function parsePeriodFromValue(v){
    const now = new Date();
    if (v==='today'){ period.from = new Date(now.getFullYear(), now.getMonth(), now.getDate()); period.to = null; }
    else if (v==='7d'){ const d=new Date(now.getFullYear(), now.getMonth(), now.getDate()); d.setDate(d.getDate()-7); period.from = d; period.to = null; }
    else if (v==='30d'){ const d=new Date(now.getFullYear(), now.getMonth(), now.getDate()); d.setDate(d.getDate()-30); period.from = d; period.to = null; }
    else if (v==='mes'){ period.from = new Date(now.getFullYear(), now.getMonth(), 1); period.to = null; }
    else { period.from = null; period.to = null; }
  }
  function parsePeriod(){
    const fromEl = document.getElementById('dateFrom');
    const toEl   = document.getElementById('dateTo');
    period.from = fromEl?.value ? new Date(fromEl.value) : null;
    period.to   = toEl?.value  ? new Date(toEl.value)   : null;
  }
  async function applyFilter(){ parsePeriod(); await loadReports(); }

  async function exportOrdersCsv(){
    const all = await fetchUnifiedOrders();
    const rows = [['data','cliente','item','valor','status']];
    all.forEach(o=>{ const ts=o.ts; if (period.from&&ts<period.from) return; if (period.to&&ts>period.to) return; rows.push([ts.toISOString(), o.customer||'', o.item||'', String(o.amount||0), o.status||'']); });
    downloadCsv('vendas.csv', rows);
  }

  async function exportSchedulesCsv(){
    const regs = await getDocs(collection(window.firebaseDb,'registrations'));
    const rows = [['id','data','evento','dia','hora','cliente']];
    regs.forEach(d=>{ const r=d.data(); const ts=(r.createdAt?.toDate ? r.createdAt.toDate() : (r.timestamp? new Date(r.timestamp) : new Date())); if (period.from&&ts<period.from) return; if (period.to&&ts>period.to) return; const schedule=String(r.schedule||''); const m=schedule.match(/(\d{1,2})h/); const hora=m?`${m[1]}h`:schedule; rows.push([d.id, ts.toISOString(), r.eventType||r.title||'Reserva', r.date||'', hora, r.email||'']); });
    downloadCsv('inscricoes.csv', rows);
  }

  // Bind botão reconciliar
  (function(){
    const btn = document.getElementById('btnReconcile');
    if (btn && !btn._bound){
      btn.addEventListener('click', ()=> reconcilePayments());
      btn._bound = true;
    }
  })();

  // Reconciliar pagamentos (24h) pelo external_reference
  async function reconcilePayments(){
    try{
      const { collection, getDocs, query, where, doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const since = Date.now() - 24*60*60*1000;
      let checked = 0, approved = 0, ordersChecked = 0, ordersApproved = 0, tokensCredited = 0;
      // 1) Registrations pendentes
      const regsRef = collection(window.firebaseDb,'registrations');
      const regSnap = await getDocs(query(regsRef, where('status','==','pending')));
      for (const d of regSnap.docs){
        const r = d.data();
        const ts = r.createdAt?.toDate?.()?.getTime?.() || r.timestamp || 0;
        if ((r.external_reference || r.external_reference) && ts >= since){
          checked++;
          {
            const { confirmPayment } = await import('./js/payment-client.js');
            const data = await confirmPayment(window.firebaseAuth.currentUser, r.external_reference);
            const st = String(data?.status||'').toLowerCase();
            if (['paid','already_paid'].includes(st)){
              approved++;
            }
          }
        }
      }
      // 2) Orders pendentes (tokens/produtos)
      const ordersRef = collection(window.firebaseDb,'orders');
      const ordSnap = await getDocs(query(ordersRef, where('status','in',['pending','approved','']) ));
      for (const d of ordSnap.docs){
        const o = d.data();
        const ts = o.createdAt?.toDate?.()?.getTime?.() || o.timestamp || 0;
        if ((o.external_reference || o.preference_id) && ts >= since){
          ordersChecked++;
          {
            const { confirmPayment } = await import('./js/payment-client.js');
            const data = await confirmPayment(window.firebaseAuth.currentUser, o.external_reference || d.id);
            const st = String(data?.status||'').toLowerCase();
            if (['paid','already_paid','credited','already_credited'].includes(st)){
              ordersApproved++;
              // O saldo já foi creditado pelo servidor com proteção contra duplicidade.
              if (st === 'credited') tokensCredited += Number(data.quantity || 0);
            }
          }
        }
      }
      alert(`Reconciliados:\nInscrições → verificados ${checked}, confirmados ${approved}\nPedidos → verificados ${ordersChecked}, confirmados ${ordersApproved}\nTokens creditados: ${tokensCredited}`);
    }catch(e){
      console.error('Reconcile error', e);
      alert('Falha ao reconciliar pagamentos.');
    }
  }

  function downloadCsv(filename, rows){
    const csv = rows.map(r=>r.map(v => '"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');
    const blob = new Blob([csv], { type:'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function renderPopularHours(){
    const canvas = document.getElementById('popularHoursChart');
    if (!canvas) return;
    const regs = await getDocs(collection(window.firebaseDb,'registrations'));
    const hours = ['14','15','16','17','18','19','20','21','22','23'];
    const map = Object.fromEntries(hours.map(h=>[h,0]));
    regs.forEach(d=>{ const r=d.data(); if ((r.status||'').toLowerCase()!=='paid') return; const schedule=String(r.schedule||''); const m=schedule.match(/(\d{1,2})h/); const h=(m?m[1]:schedule).toString().padStart(2,'0'); if (map[h]!==undefined) map[h]++; });
    const data = hours.map(h=>map[h]);
    try { if (charts.hours) { charts.hours.destroy(); } } catch(_){ }
    charts.hours = new Chart(canvas.getContext('2d'), { type:'bar', data:{ labels: hours.map(h=>`${h}h`), datasets:[{label:'Agendamentos', data, backgroundColor:'#34d399'}] }, options:{plugins:{legend:{display:false}}} });
  }

  // ===== HELPER FUNCTIONS PARA loadBoard =====
  
  // Mapa de tipos de eventos e suas variações
  function getEventTypeConfig() {
    return {
      canonical: {
        'modo-liga': (s) => s === 'liga' || s === 'acesso' || s === 'modo-liga' || s.includes('modo liga') || s.includes('modo-liga'),
        'camp-final': (s) => s === 'camp-final' || s.includes('camp final') || s.includes('vaga direto') || s.includes('camp-final'),
        'camp-freitas': (s) => s === 'camp' || s === 'camp-freitas' || s.includes('camp freitas') || s.includes('camp-freitas'),
        'semanal-freitas': (s) => s === 'semanal' || s === 'semanal-freitas' || s.includes('semanal freitas') || s.includes('semanal-freitas'),
        'xtreino-tokens': (s) => s.includes('xtreino') || s === 'xtreino-tokens'
      },
      aliases: {
        'modo-liga': ['modo-liga','liga','modo liga','acesso'],
        'camp-freitas': ['camp-freitas','camp','camp freitas'],
        'camp-final': ['camp-final','camp final','final','vaga direto','vaga final'],
        'semanal-freitas': ['semanal-freitas','semanal','semanal freitas'],
        'xtreino-tokens': ['xtreino-tokens','xtreino','xtreino tokens']
      }
    };
  }

  // Normaliza tipo de evento para forma canônica
  function canonicalType(t) {
    const s = String(t||'').toLowerCase();
    const config = getEventTypeConfig();
    for (const [canonical, matcher] of Object.entries(config.canonical)) {
      if (matcher(s)) return canonical;
    }
    return t;
  }

  // Resolve aliases para um tipo de evento
  function resolveAliases(t) {
    const canon = canonicalType(t);
    const config = getEventTypeConfig();
    const base = config.aliases[canon] ? [...config.aliases[canon]] : [canon];
    base.push(null, '');
    return Array.from(new Set(base.filter(v => v !== undefined)));
  }

  // Retorna capacidade por horário
  function getCapacityForHour(eventType, hour, isCampFinalDate, isCampSemifinalDate) {
    const ev = String(eventType||'').toLowerCase();
    const hourNum = parseInt(String(hour||'').match(/(\d{1,2})/)?.[1] || 0, 10);
    
    if (ev === 'liga' || ev === 'acesso' || ev.includes('modo-liga') || ev.includes('modo liga') || ev.includes('acesso')) return 15;
    if (ev.includes('camp-final') || canonicalType(eventType) === 'camp-final') {
      if (isCampFinalDate && hourNum === 18) return 2;
      return 2;
    }
    if (ev.includes('semanal') && hourNum === 22) return 4;
    if (ev.includes('camp') && isCampSemifinalDate && hourNum === 17) return 3;
    return 12;
  }

  // Retorna horários padrão para tipo de evento
  function getDefaultHoursForEvent(eventType, isCampFinalDate) {
    return ['00:00','01:00','02:00','03:00','04:00','05:00','06:00','07:00','08:00','09:00',
            '10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00',
            '20:00','21:00','22:00','23:00'];
  }

  function scheduleOverrideHourValue(record) {
    if (!record) return '';
    if (record.hour === 0) return 0;
    if (record.hour !== undefined && record.hour !== null && record.hour !== '') return record.hour;
    if (record.hh === 0) return 0;
    return record.hh ?? '';
  }

  // Carrega eventos dinâmicos (adminEvents) no dropdown do board de horários
  async function loadDynamicEventsIntoBoard() {
    const typeEl = document.getElementById('boardEventType');
    if (!typeEl || !window.firebaseDb) return;
    try {
      const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const snap = await getDocs(query(
        collection(window.firebaseDb, 'adminEvents'),
        where('status', '==', 'Aberto')
      ));
      // Substituir TODAS as opções — apenas eventos do painel Criar/Gerenciar
      typeEl.innerHTML = '';
      if (snap.empty) {
        typeEl.innerHTML = '<option value="">Nenhum evento ativo</option>';
        return;
      }
      snap.forEach(d => {
        const ev = d.data();
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = ev.name || d.id;
        // Tipo canônico: preferir campo eventType; se vazio, derivar do nome do evento; fallback: doc ID
        // CRÍTICO: 'XTreino Freitas' → canonicalType → 'xtreino-tokens' (mesmo valor que o booking flow salva em r.eventType)
        const canon = canonicalType(ev.eventType || ev.name || d.id);
        opt.dataset.canonicalType = canon;
        opt.dataset.rawEventId = d.id;
        // evFieldType = tipo canônico que o booking flow usa ao salvar em r.eventType
        opt.dataset.evFieldType = canon;
        // rawEventType = valor exato que o MP/tokens usa como chave no slotCounters e em r.eventType
        // CRÍTICO: espelha `rawEventType = ev.eventType || d.id` do script.js
        opt.dataset.rawEventType = ev.eventType || d.id;
        const urlSlug = String(ev.urlSlug || '').trim().replace(/^\/+/, '').toLowerCase();
        if (urlSlug === 'solo') {
          opt.dataset.urlSlug = 'solo';
          const configuredCapacity = Math.floor(Number(ev.vagas) || 0);
          opt.dataset.capacity = String(configuredCapacity > 0 ? configuredCapacity : 48);
        }
        typeEl.appendChild(opt);
      });
    } catch (err) {
      console.warn('Erro ao carregar eventos dinâmicos no board:', err);
      typeEl.innerHTML = '<option value="">Erro ao carregar</option>';
    }
  }
  window.loadDynamicEventsIntoBoard = loadDynamicEventsIntoBoard;

  // Busca registrations pelo dia
  // evFieldType = valor real do campo eventType no doc adminEvents (ex: 'xtreino-tokens')
  // CRÍTICO: igual ao fetchOccupiedForDate do script.js — query por campo único sem composite index
  // date e status são filtrados em JS depois, evitando necessidade de índice composto no Firestore
  let boardIndexUnavailable = false;
  async function fetchRegistrationsByDate(date, evFieldType, ovEventType = null, rawEventId = null, eventName = '', rawEventType = null) {
    try {
      const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const regs = collection(window.firebaseDb, 'registrations');
      const validStatuses = new Set(['paid', 'confirmed', 'approved', 'lisagem_gratis']);
      // Coletar todos os valores distintos de eventType que podem estar salvos nas registrations
      const typesToQuery = [...new Set([evFieldType, ovEventType, rawEventId, rawEventType].filter(Boolean))];
      if (!date || typesToQuery.length === 0) return {};

      // Filtro simples por data: reduz leituras ao dia selecionado sem exigir índice composto.
      let snap;
      try {
        snap = await getDocs(boardIndexUnavailable
          ? query(regs, where('date', '==', date))
          : query(regs, where('date', '==', date), where('eventType', 'in', typesToQuery)));
      } catch (error) {
        if (!String(error?.code || '').includes('failed-precondition')) throw error;
        boardIndexUnavailable = true;
        console.warn('[Admin] Índice do quadro ainda não disponível; usando consulta diária compatível.');
        snap = await getDocs(query(regs, where('date', '==', date)));
      }

      const map = {};
      snap.forEach(d => {
        const r = d.data();
        if (!typesToQuery.includes(r.eventType)) return;
        if (!validStatuses.has(r.status)) return; // filtrar por status em JS
        if (!registrationMatchesManageEvent(r, ovEventType || evFieldType, rawEventId, evFieldType, eventName)) return;

        const raw = String(r.schedule || r.hour || '').toLowerCase();
        const m = raw.match(/(\d{1,2})/);
        if (!m) return;

        const hh = String(parseInt(m[1], 10)).padStart(2, '0');
        const key = `${hh}:00`;
        map[key] = (map[key] || 0) + 1;
      });

      return map;
    } catch (e) {
      console.error('Erro ao buscar registrations:', e);
      throw e; // Keep the last known occupancy on refresh failures, never show false zeroes.
    }
  }

  // Busca e normaliza horário em string
  function extractHour(hourStr) {
    const match = String(hourStr || '').match(/(\d{1,2})/);
    if (!match) return null;
    return String(parseInt(match[1], 10)).padStart(2, '0');
  }

  // Busca overrides (travas e ocupações extras)
  async function fetchScheduleOverrides(date, eventType, rawEventId = null) {
    const overrides = {};
    try {
      const { collection: c, query: q, where: w, getDocsFromServer: g } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const ovRef = c(window.firebaseDb, 'schedule_overrides');
      if (!date) return overrides;

      // Uma única consulta diária cobre aliases e documentos legados,
      // sem reler os mesmos overrides para cada variante do tipo.
      const allSnap = await g(q(ovRef, w('date', '==', date)));
      const canonEvent = canonicalType(eventType);
      const aliases = new Set(resolveAliases(eventType).filter(Boolean));
      if (rawEventId) aliases.add(rawEventId);

      allSnap.forEach(d => {
        const raw = d.data() || {};
        const rawEt = raw.eventType || raw.event_type || '';
        const matchesCanon = rawEt && canonicalType(rawEt) === canonEvent;
        const matchesAlias = rawEt && aliases.has(rawEt);
        const matchesRawId = rawEventId && rawEt === rawEventId;
        const hasNoType = !rawEt;
        if (!matchesCanon && !matchesAlias && !matchesRawId && !hasNoType) return;

        const hh = extractHour(scheduleOverrideHourValue(raw));
        if (hh === null) return;
        const k = `${hh}:00`;
        const agg = overrides[k] || { lockedAny: false, extraOccupied: 0 };
        agg.lockedAny = agg.lockedAny || (raw.locked === true);
        if (raw.extraOccupied) agg.extraOccupied += Number(raw.extraOccupied || 0);
        if (raw.freeUntil) agg.freeUntil = raw.freeUntil;
        overrides[k] = agg;
      });
    } catch (e) {
      console.error('Erro ao buscar schedule_overrides:', e);
      throw e;
    }
    
    return overrides;
  }

  function permanentLockMatchesEvent(data, eventType, rawEventType = null, rawEventId = null) {
    const lockEventType = data?.eventType || data?.event_type || '';
    if (!lockEventType) return true; // Compatibilidade com travas legadas sem tipo, que o servidor trata como globais.
    const targetCanonical = canonicalType(eventType);
    const candidates = [eventType, rawEventType, rawEventId, ...resolveAliases(eventType)].filter(Boolean);
    return candidates.some(candidate =>
      String(candidate) === String(lockEventType)
      || canonicalType(candidate) === targetCanonical && canonicalType(lockEventType) === targetCanonical
    );
  }

  function permanentLockHour(data) {
    return parseInt(String(scheduleOverrideHourValue(data)).match(/^(\d+)/)?.[1] || '', 10);
  }

  async function fetchPermanentLockDocs(eventType, rawEventType = null, rawEventId = null) {
    const { collection, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const snap = await getDocsFromServer(collection(window.firebaseDb, 'event_hour_locks'));
    return snap.docs.filter(d => permanentLockMatchesEvent(d.data(), eventType, rawEventType, rawEventId));
  }

  async function fetchPermanentLockedHours(eventType, rawEventType = null, rawEventId = null) {
    const lockedHours = new Set();
    const docs = await fetchPermanentLockDocs(eventType, rawEventType, rawEventId);
    docs.forEach(d => {
      const data = d.data();
      const hour = permanentLockHour(data);
      if (data.locked === true && !isNaN(hour)) lockedHours.add(hour);
    });
    return lockedHours;
  }

  // Filtra horários por role (staff vê apenas 14h-18h)
  function filterEntriesByRole(entries) {
    if (window.adminRoleLower !== 'staff') return entries;
    return entries.filter(hour => {
      const hourNum = parseInt(String(hour).replace(/\D/g,'')) || 0;
      return hourNum >= 14 && hourNum <= 18;
    });
  }

  // Aplica travas fixas do Modo Liga
  function applyFixedModoLigaLocks(overrides, eventType) {
    if (canonicalType(eventType) !== 'modo-liga') return overrides;
    const fixed = { ...overrides };
    ['16:00', '17:00'].forEach(hour => {
      if (!fixed[hour]) {
        fixed[hour] = { lockedAny: true, extraOccupied: 0 };
      } else {
        fixed[hour].lockedAny = true;
      }
    });
    return fixed;
  }

  // Renderiza linha da tabela
  function createBoardTableRow(hour, capacity, occupied, overrides, eventType, permLockedHours) {
    const tr = document.createElement('tr');
    const ovData = overrides[hour] || {};
    const isFixedLock = false;
    const locked = isFixedLock ? true : !!(ovData.lockedAny === undefined ? ovData.locked : ovData.lockedAny);
    const isStaff = window.adminRoleLower === 'staff';

    // Trava permanente deste horário
    const hNum = parseInt(String(hour).match(/^(\d+)/)?.[1] || '', 10);
    const permLocked = !!(permLockedHours && permLockedHours.has(hNum));
    
    const remaining = Math.max(0, capacity - occupied);
    const occupiedText = remaining === 0 ? 'Lotado' : `Restam ${remaining}`;

    // Badge de trava permanente na coluna hora
    const permBadge = permLocked ? ' <span class="text-[10px] font-bold text-red-600 bg-red-100 rounded px-1">∞ FIXO</span>' : '';

    const lockButton = isStaff ? '' : `<button class="px-2 py-1 ${locked?'bg-red-600 text-white':'bg-yellow-400 text-black'} rounded text-xs" data-toggle-lock="${hour}">${locked?'Destravar':'Travar'}</button>`;
    const permLockButton = isStaff ? '' : `<button class="px-2 py-1 ${permLocked?'bg-purple-700 text-white':'bg-gray-400 text-white'} rounded text-xs font-bold" data-toggle-perm-lock="${hour}" title="${permLocked?'Remover trava permanente deste horário':'Travar este horário permanentemente (todas as datas)'}">∞ ${permLocked?'Destrav. Fixo':'Fixar'}</button>`;

    // Botão "Liberar Grátis": verde se ativo (freeUntil no futuro), cinza se inativo
    const nowTs = Date.now();
    const freeUntilTs = ovData.freeUntil ? new Date(ovData.freeUntil).getTime() : 0;
    const isFreeActive = freeUntilTs > nowTs;
    const freeButton = isStaff ? '' : `<button class="px-2 py-1 ${isFreeActive ? 'bg-green-600 text-white' : 'bg-slate-300 text-slate-800'} rounded text-xs font-bold" data-toggle-free="${hour}" title="${isFreeActive ? 'Cancelar gratuidade deste horário' : 'Liberar este horário como gratuito até o início'}">${isFreeActive ? '🟢 Grátis' : '🆓 Liberar'}</button>`;

    tr.innerHTML = `<td class="py-2">${hour}${permBadge}${isFreeActive ? ' <span class="text-[10px] font-bold text-green-700 bg-green-100 rounded px-1">GRÁTIS</span>' : ''}</td><td class="py-2" data-board-count="${hour}" data-board-cap="${capacity}" data-board-occ="${occupied}">${occupiedText}</td><td class="py-2 flex flex-wrap gap-1">
      <button class="px-2 py-1 bg-blue-600 text-white rounded text-xs" data-add-hour="${hour}">Adicionar</button>
      <button class="px-2 py-1 bg-gray-200 text-gray-800 rounded text-xs" data-manage-hour="${hour}">Gerenciar</button>
      <button class="px-2 py-1 bg-emerald-600 text-white rounded text-xs" data-export-hour="${hour}">Exportar</button>
      ${lockButton}
      ${permLockButton}
      ${freeButton}
    </td>`;
    
    return tr;
  }

  // Busca todos os overrides para um horário (consolidado)
  async function findAllOverridesForHour(date, eventType, hh, rawEventId = null) {
    const { collection: c, query: q, where: w, getDocsFromServer: g } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const ovRef = c(window.firebaseDb, 'schedule_overrides');
    const variants = resolveAliases(eventType);
    const canon = canonicalType(eventType);
    if (rawEventId && rawEventId !== eventType && !variants.includes(rawEventId)) variants.push(rawEventId);

    // Uma leitura atual da data encontra também horas numéricas e aliases legados.
    const snap = await g(q(ovRef, w('date', '==', date)));
    const matches = [];
    snap.forEach(d => {
      const raw = d.data() || {};
      if (extractHour(scheduleOverrideHourValue(raw)) !== hh) return;
      const rawEt = raw.eventType || raw.event_type || '';
      const matchesCanon = rawEt && canonicalType(rawEt) === canon;
      const matchesAlias = rawEt && variants.includes(rawEt);
      const matchesRawId = rawEventId && rawEt === rawEventId;
      if (rawEt && !matchesCanon && !matchesAlias && !matchesRawId) return;
      matches.push(d);
    });
    return matches;
  }

  // Carrega quadro de horários por data/evento
  async function loadCampSemifinalLinks(force = false) {
    try{
      if (!window.firebaseDb) return {};
      if (campSemifinalLinksLoaded && !force) return campSemifinalLinks;
      const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const ref = collection(window.firebaseDb, 'camp_semifinal_links');
      const snap = await getDocs(ref);
      campSemifinalLinks = {};
      snap.forEach(doc => {
        const data = doc.data() || {};
        campSemifinalLinks[doc.id] = data;
      });
      campSemifinalLinksLoaded = true;
      return campSemifinalLinks;
    }catch(error){
      console.error('❌ Erro ao carregar links das semifinais do Camp:', error);
      return campSemifinalLinks;
    }
  }

  function renderCampSemifinalLinksPanel(selectedDate = null) {
    const panel = document.getElementById('campSemifinalLinksPanel');
    const list = document.getElementById('campSemifinalLinksList');
    if (!panel || !list) return;
    const normalizedDate = (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) ? selectedDate : null;
    const year = normalizedDate ? normalizedDate.slice(0,4) : null;
    const relevantDates = year ? CAMP_SEMIFINAL_DATES.filter(d => d.startsWith(year)) : [];

    if (!normalizedDate || !relevantDates.includes(normalizedDate)) {
      panel.classList.add('hidden');
      list.innerHTML = '';
      return;
    }

    panel.classList.remove('hidden');
    list.innerHTML = '';

    relevantDates.forEach((dateValue, index) => {
      const linkData = campSemifinalLinks[dateValue] || {};
      const linkValue = linkData.link || '';
      const fmt = new Date(`${dateValue}T00:00:00`);
      const dateLabel = fmt.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric' });
      const suffix = index === 0 ? '(Link 1)' : '(Link 2)';
      const card = document.createElement('div');
      card.className = 'bg-white border border-red-200 rounded-lg p-4 shadow-sm';
      const escapedValue = linkValue ? linkValue.replace(/"/g,'&quot;') : '';
      card.innerHTML = `
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-sm font-semibold text-red-700">${dateLabel} • 17h ${suffix}</p>
            <p class="text-xs text-gray-500">Cole o link do grupo onde enviará ID e senha da sala.</p>
          </div>
        </div>
        <div class="mt-3 space-y-2">
          <input data-camp-link-input="${dateValue}" type="url" value="${escapedValue}" placeholder="https://chat.whatsapp.com/..." class="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300" />
          <div class="flex items-center gap-2">
            <button data-save-camp-link="${dateValue}" class="px-3 py-2 bg-red-600 text-white rounded text-xs font-semibold hover:bg-red-700">Salvar link</button>
            <span id="campSemifinalStatus-${dateValue}" class="text-xs ${linkValue ? 'text-green-700' : 'text-gray-500'}">
              ${linkValue ? 'Link ativo' : 'Nenhum link cadastrado'}
            </span>
          </div>
        </div>
      `;
      list.appendChild(card);
    });
  }

  async function saveCampSemifinalLink(dateValue) {
    try{
      if (!window.firebaseDb) {
        showNotification('Firebase não inicializado ainda', 'error');
        return;
      }
      const input = document.querySelector(`[data-camp-link-input="${dateValue}"]`);
      if (!input) return;
      const link = input.value.trim();
      const { doc, setDoc, collection, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const ref = doc(collection(window.firebaseDb, 'camp_semifinal_links'), dateValue);
      await setDoc(ref, {
        date: dateValue,
        hour: '17h',
        link,
        status: link ? 'active' : 'inactive',
        updatedAt: serverTimestamp()
      }, { merge: true });
      showNotification('Link atualizado com sucesso!', 'success');
      await loadCampSemifinalLinks(true);
      renderCampSemifinalLinksPanel(dateValue);
    }catch(error){
      console.error('❌ Erro ao salvar link da semifinal do Camp:', error);
      showNotification('Erro ao salvar link da semifinal', 'error');
    }
  }

  (function(){
    const panel = document.getElementById('campSemifinalLinksPanel');
    if (panel) {
      panel.addEventListener('click', async (event)=>{
        const btn = event.target.closest('[data-save-camp-link]');
        if (!btn) return;
        const dateValue = btn.getAttribute('data-save-camp-link');
        await saveCampSemifinalLink(dateValue);
      });
    }
    const refreshBtn = document.getElementById('campSemifinalLinksRefresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async ()=>{
        await loadCampSemifinalLinks(true);
        const dateValue = document.getElementById('boardDate')?.value || null;
        renderCampSemifinalLinksPanel(dateValue);
      });
    }
  })();

  let _isLoadingBoard = false;
  let _boardPoller = null;
  const syncBoardVisibility = () => _boardPoller?.sync();
  document.addEventListener('visibilitychange', syncBoardVisibility);
  window.addEventListener('admin:pagechange', syncBoardVisibility);
  window.addEventListener('admin:sectionchange', syncBoardVisibility);
  const boardVisibilityObserver = new MutationObserver(syncBoardVisibility);
  for (const id of ['page-conteudo', 'sectionSchedules', 'dashboard']) {
    const element = document.getElementById(id);
    if (element) boardVisibilityObserver.observe(element, { attributes: true, attributeFilter: ['class', 'style'] });
  }
  async function loadBoard(){
    if (_isLoadingBoard) return;
    _boardPoller?.stop();
    _boardPoller = null;
    _isLoadingBoard = true;
    const loadButton = document.getElementById('btnLoadBoard');
    if (loadButton) {
      loadButton.disabled = true;
      loadButton.textContent = 'Carregando...';
    }
    const loadingTbody = document.getElementById('boardTbody');
    if (loadingTbody) {
      loadingTbody.innerHTML = '<tr><td class="py-3 text-gray-500" colspan="3"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando horários...</td></tr>';
    }
    try {
      // Validação de elementos DOM
      const dateEl = document.getElementById('boardDate');
      const typeEl = document.getElementById('boardEventType');
      const tbody = document.getElementById('boardTbody');
      if (!dateEl || !typeEl || !tbody) {
        console.warn('Elementos DOM não encontrados para loadBoard');
        return;
      }

      const date = dateEl.value;
      const eventType = typeEl.value;
      
      // Validação de data
      if (!date) {
        renderCampSemifinalLinksPanel(null);
        tbody.innerHTML = '';
        return
      }

      const selectedOpt = typeEl.options[typeEl.selectedIndex];
      const ovEventType = selectedOpt?.dataset?.canonicalType || canonicalType(eventType);
      // rawEvType espelha exatamente ev.eventType || d.id — o mesmo que script.js usa para verificar
      // disponibilidade (rawEventType). Usar isso nas travas garante que o match sempre funciona.
      const rawEvType = selectedOpt?.dataset?.rawEventType || ovEventType;
      const rawEventId = selectedOpt?.dataset?.rawEventId || eventType;
      const eventName = String(selectedOpt?.textContent || '').trim();
      // evFieldType = valor bruto do campo eventType do adminEvents doc (é o que o booking flow salva em r.eventType)
      const evFieldType = selectedOpt?.dataset?.evFieldType || rawEventId;
      const isCampSemifinalDate = CAMP_SEMIFINAL_DATES.includes(date);
      const isCampFinalDate = CAMP_FINAL_DATES.includes(date);
      const soloCapacity = selectedOpt?.dataset?.urlSlug === 'solo'
        ? Math.max(1, Math.floor(Number(selectedOpt.dataset.capacity) || 48))
        : null;
      const capacityForHour = hour => soloCapacity
        || getCapacityForHour(ovEventType, hour, isCampFinalDate, isCampSemifinalDate);

      // ===== Configuração de UI por role =====
      const btnClearLocks = document.getElementById('btnClearLocks');
      if (window.adminRoleLower === 'staff') {
        if (btnClearLocks) btnClearLocks.style.display = 'none';
        if (typeEl) {
          typeEl.value = 'xtreino-tokens';
          typeEl.disabled = true;
        }
      } else {
        if (typeEl) typeEl.disabled = false;
        if (btnClearLocks) btnClearLocks.style.display = '';
      }

      // ===== Carregar dados de semifinal =====
      if (ovEventType === 'camp-freitas') {
        await loadCampSemifinalLinks();
        renderCampSemifinalLinksPanel(date);
      } else {
        renderCampSemifinalLinksPanel(null);
      }

      // ===== Bind do botão de destravar tudo do dia =====
      bindClearLocksButton(btnClearLocks, date, rawEvType);

      // ===== Bind do botão Travar dia inteiro =====
      const btnLockAllDay = document.getElementById('btnLockAllDay');
      if (btnLockAllDay && window.adminRoleLower !== 'staff') {
        btnLockAllDay.style.display = '';
        const newBtnLock = btnLockAllDay.cloneNode(true);
        btnLockAllDay.parentNode.replaceChild(newBtnLock, btnLockAllDay);
        newBtnLock.addEventListener('click', () => handleLockAllDay(date, rawEvType));
      } else if (btnLockAllDay) {
        btnLockAllDay.style.display = 'none';
      }

      // ===== Bind e status do botão Trava Geral =====
      const btnGlobalLock = document.getElementById('btnGlobalLock');
      if (btnGlobalLock && window.adminRoleLower !== 'staff') {
        await loadGlobalLockStatus(rawEvType);
        const newBtnGlobal = btnGlobalLock.cloneNode(true);
        // copiar dataset
        newBtnGlobal.dataset.globalLocked = btnGlobalLock.dataset.globalLocked;
        newBtnGlobal.textContent = btnGlobalLock.textContent;
        newBtnGlobal.className = btnGlobalLock.className;
        btnGlobalLock.parentNode.replaceChild(newBtnGlobal, btnGlobalLock);
        newBtnGlobal.addEventListener('click', () => handleGlobalLock(rawEvType));
      } else if (btnGlobalLock) {
        btnGlobalLock.style.display = 'none';
      }

      // ===== Determinar horários e capacidade =====
      const defaultHours = getDefaultHoursForEvent(eventType, isCampFinalDate);
      
      if (defaultHours.length === 0) {
        tbody.innerHTML = '';
        return;
      }

      // Inscrições, ajustes e travas permanentes são independentes: buscar em paralelo.
      const [occupancyMap, overridesMap, permLockedHours] = await Promise.all([
        fetchRegistrationsByDate(date, evFieldType, ovEventType, rawEventId, eventName, rawEvType),
        fetchScheduleOverrides(date, ovEventType, rawEventId),
        fetchPermanentLockedHours(ovEventType, rawEvType, rawEventId)
      ]);
      
      // Aplicar travas fixas do Modo Liga
      //overridesMap = applyFixedModoLigaLocks(overridesMap, ovEventType);

      // Mesclar overrides no mapa de ocupação
      const mergedMap = {};
      defaultHours.forEach(hour => {
        const occupied = occupancyMap[hour] || 0;
        const cap = capacityForHour(hour);
        let final = occupied;
        
        const ovData = overridesMap[hour];
        if (ovData?.extraOccupied) {
          final += ovData.extraOccupied;
        }
        if (ovData?.lockedAny) {
          final = cap;
        }
        
        mergedMap[hour] = final;
      });

      // ===== Filtrar horários por role =====
      let entries = [...defaultHours].sort((a, b) => {
        const na = parseInt(String(a).replace(/\D/g,'')) || 0;
        const nb = parseInt(String(b).replace(/\D/g,'')) || 0;
        return na - nb;
      });
      entries = filterEntriesByRole(entries);

      // ===== Renderizar tabela =====
      tbody.innerHTML = '';
      
      if (entries.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td class="py-2" colspan="3">Sem horários disponíveis para esta data/evento.</td>';
        tbody.appendChild(tr);
        return;
      }

      entries.forEach(hour => {
        const cap = capacityForHour(hour);
        const occupied = mergedMap[hour] || 0;
        const tr = createBoardTableRow(hour, cap, occupied, overridesMap, ovEventType, permLockedHours);
        tbody.appendChild(tr);
      });

      // ===== Bind dos botões de ação =====
      bindBoardTableActions(tbody, date, eventType, ovEventType, rawEventId, evFieldType, rawEvType, eventName);

      // Keep automatic updates while this page is visible; refresh immediately on return.
      const _liveDate = date, _liveField = evFieldType, _liveOv = ovEventType, _liveRaw = rawEventId, _liveName = eventName, _liveRawType = rawEvType;
      const liveUid = window.firebaseAuth.currentUser?.uid;
      _boardPoller = window.AdminReadControl.createVisiblePoller({
        isVisible: () => {
          const section = document.getElementById('sectionSchedules');
          return document.visibilityState !== 'hidden'
            && liveUid === window.firebaseAuth.currentUser?.uid
              && window._activeAdminSection === 'sectionSchedules'
            && !document.getElementById('dashboard')?.classList.contains('hidden')
            && !!section?.getClientRects().length;
        },
        read: () => fetchRegistrationsByDate(_liveDate, _liveField, _liveOv, _liveRaw, _liveName, _liveRawType),
        apply: freshOcc => {
          document.querySelectorAll('[data-board-count]').forEach(td => {
            const h = td.dataset.boardCount;
            const cap = parseInt(td.dataset.boardCap || '0', 10);
            const override = overridesMap[h];
            const occ = override?.lockedAny ? cap
              : (freshOcc[h] || 0) + Number(override?.extraOccupied || 0);
            const rem = Math.max(0, cap - occ);
            const newText = rem === 0 ? 'Lotado' : `Restam ${rem}`;
            if (td.textContent !== newText) {
              td.textContent = newText;
              td.style.transition = 'color 0.5s';
              td.style.color = '#2563eb';
              setTimeout(() => { td.style.color = ''; }, 2000);
            }
          });
        },
        onError: error => console.warn('[Admin] Não foi possível atualizar as vagas; mantendo a última contagem.', error?.code || 'erro'),
      });
      _boardPoller.start();

    } catch (e) {
      console.error('❌ Erro em loadBoard:', e.message || e);
      const errorTbody = document.getElementById('boardTbody');
      if (errorTbody) {
        errorTbody.innerHTML = '<tr><td class="py-3 text-red-600" colspan="3">Não foi possível confirmar os horários e as travas agora. Clique em Carregar para tentar novamente.</td></tr>';
      }
    } finally {
      _isLoadingBoard = false;
      if (loadButton) {
        loadButton.disabled = false;
        loadButton.textContent = 'Carregar';
      }
    }
  }

  // Binda ações dos botões da tabela
  function bindBoardTableActions(tbody, date, eventType, ovEventType, rawEventId = null, evFieldType = null, rawEventType = null, eventName = '') {
    // Remover listeners antigos para evitar duplicação
    if (!tbody || !tbody.parentNode) return;
    const newTbody = tbody.cloneNode(true);
    tbody.parentNode.replaceChild(newTbody, tbody);
    
    newTbody.addEventListener('click', async (e) => {
      try {
        const btnAdd = e.target.closest('[data-add-hour]');
        const btnManage = e.target.closest('[data-manage-hour]');
        const btnToggle = e.target.closest('[data-toggle-lock]');
        const btnExport = e.target.closest('[data-export-hour]');

        if (btnAdd) {
          const h = btnAdd.getAttribute('data-add-hour');
          const modal = document.getElementById('modalAddTeam');
          const hourInput = document.getElementById('addHour');
          addModoLigaEventContext = {
            selectedEventType: eventType,
            canonicalEventType: ovEventType,
            rawEventType: rawEventType || evFieldType,
            eventName,
          };
          const isModoLigaAdd = isAddModoLigaEvent();
          if (hourInput) hourInput.value = h;
          // Limpar campos do form
          ['addTeamName','addContact','addEmail','addPerson','addNotes'].forEach(id => {
            const el = document.getElementById(id); if (el) el.value = '';
          });
          const statusEl = document.getElementById('addEmailStatus');
          if (statusEl) statusEl.textContent = '';
          const msgEl = document.getElementById('addTeamMsg');
          if (msgEl) msgEl.textContent = '';
          resetAddModoLigaSpecControls();
          if (modal) modal.classList.remove('hidden');
          if (typeof window.selectAddPaidType === 'function') {
            window.selectAddPaidType(isModoLigaAdd ? 'manual' : 'paid');
          }
          if (isModoLigaAdd) void requestAddModoLigaSpecOptions();
        } 
        else if (btnManage) {
          const h = btnManage.getAttribute('data-manage-hour');
          openManageHourModal(date, ovEventType, h, rawEventId, evFieldType, eventName);
        } 
        else if (btnExport) {
          const h = btnExport.getAttribute('data-export-hour');
          try {
            const text = await buildExportList(date, ovEventType, h, eventName);
            let copied = false;
            if (navigator.clipboard?.writeText) {
              try {
                await navigator.clipboard.writeText(text);
                copied = true;
              } catch (_) {}
            }
            if (!copied) {
              const textarea = document.createElement('textarea');
              textarea.value = text;
              textarea.setAttribute('readonly', '');
              textarea.style.position = 'fixed';
              textarea.style.left = '-9999px';
              textarea.style.top = '0';
              document.body.appendChild(textarea);
              textarea.focus();
              textarea.select();
              try { copied = document.execCommand('copy'); } catch (_) {}
              textarea.remove();
            }
            if (!copied) {
              showToast('error', 'Não foi possível copiar a lista automaticamente. Tente novamente.', 'Falha ao copiar');
              return;
            }
            showToast('success', 'Lista copiada para a área de transferência.', 'Exportar');
          } catch (err) {
            console.error('Falha ao gerar lista:', err);
            alert(err?.message || 'Falha ao gerar a lista. Verifique a conexão e tente novamente.');
          }
        } 
        else if (btnToggle) {
          const h = btnToggle.getAttribute('data-toggle-lock');
          await handleToggleLock(h, date, eventType, ovEventType, rawEventId);
        }
        const btnPermLock = e.target.closest('[data-toggle-perm-lock]');
        if (btnPermLock) {
          const h = btnPermLock.getAttribute('data-toggle-perm-lock');
          await handleTogglePermanentLock(h, ovEventType, rawEventType, rawEventId);
        }
        const btnFree = e.target.closest('[data-toggle-free]');
        if (btnFree) {
          const h = btnFree.getAttribute('data-toggle-free');
          await handleToggleFree(h, date, ovEventType, rawEventId);
        }
      } catch (e) {
        console.error('Erro ao processar ação da tabela:', e);
      }
    });
  }

  async function handleToggleFree(hour, date, ovEventType, rawEventId = null) {
    const hh = extractHour(hour);
    if (!hh) { showToast('error', 'Horário inválido.', 'Erro'); return; }

    try {
      const { collection: c, query: q, where: w, getDocs: g, doc, addDoc, updateDoc, deleteField, serverTimestamp } =
        await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

      const ovRef = c(window.firebaseDb, 'schedule_overrides');
      const snap = await g(q(ovRef, w('date', '==', date), w('eventType', '==', ovEventType), w('hour', '==', hh)));

      const nowTs = Date.now();
      let existingFreeUntil = null;
      let existingDocId = null;

      snap.forEach(d => {
        const ft = d.data().freeUntil;
        if (ft) { existingFreeUntil = new Date(ft).getTime(); existingDocId = d.id; }
      });

      const isFreeActive = existingFreeUntil && existingFreeUntil > nowTs;

      if (isFreeActive) {
        const ok = await showConfirm('Cancelar Gratuidade', `Cancelar a liberação gratuita do horário ${hh}h? O horário voltará ao preço normal.`, 'Cancelar Gratuidade', 'Manter Grátis');
        if (!ok) return;
        if (existingDocId) {
          await updateDoc(doc(window.firebaseDb, 'schedule_overrides', existingDocId), { freeUntil: deleteField() });
        }
        showToast('info', `Horário ${hh}h voltou ao preço normal.`, 'Gratuidade Cancelada');
      } else {
        // Calcular freeUntil = hoje às hh:00 (hora do evento)
        const [ano, mes, dia] = date.split('-').map(Number);
        const horaNum = parseInt(hh, 10);
        const freeUntil = new Date(ano, mes - 1, dia, horaNum, 0, 0).toISOString();

        const ok = await showConfirm('Liberar Grátis', `Liberar o horário ${hh}h de ${date} como GRATUITO até o início?\n\nClientes verão "🆓 GRÁTIS" e não pagarão nada.`, 'Liberar Grátis', 'Cancelar');
        if (!ok) return;

        if (existingDocId) {
          await updateDoc(doc(window.firebaseDb, 'schedule_overrides', existingDocId), { freeUntil });
        } else {
          await addDoc(ovRef, { date, eventType: ovEventType, hour: hh, hh, locked: false, freeUntil, updatedAt: serverTimestamp() });
        }
        showToast('success', `Horário ${hh}h liberado gratuitamente até o início!`, 'Grátis Ativado 🆓');
      }
      await loadBoard();
    } catch (err) {
      console.error('[handleToggleFree]', err);
      showToast('error', 'Erro ao alterar gratuidade: ' + (err.message || err), 'Erro');
    }
  }

  // Trava permanente de horário individual (sem data)
  async function handleTogglePermanentLock(hour, ovEventType, rawEventType = null, rawEventId = null) {
    const hNum = parseInt(String(hour).match(/^(\d+)/)?.[1] || '', 10);
    console.log('[Fixar] chamado', { hour, hNum, ovEventType });
    if (isNaN(hNum)) { showToast('error','Horário inválido.','Erro'); return; }
    try {
      const { doc, setDoc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const matchingDocs = await fetchPermanentLockDocs(ovEventType, rawEventType, rawEventId);
      const hourDocs = matchingDocs.filter(d => permanentLockHour(d.data()) === hNum);
      const lockedDocs = hourDocs.filter(d => d.data()?.locked === true);
      const isCurrentlyLocked = lockedDocs.length > 0;
      const hasUnscopedLock = lockedDocs.some(d => !(d.data()?.eventType || d.data()?.event_type));
      console.log('[Fixar] estado atual:', { hour: hNum, isCurrentlyLocked, matchedDocs: hourDocs.length });
      const msg = isCurrentlyLocked
        ? hasUnscopedLock
          ? `⚠️ A trava de ${hNum}h não está associada a um evento específico e pode afetar outros eventos. Destravá-la poderá liberar esse horário globalmente. Deseja continuar?`
          : `🔓 Destravar o horário ${hNum}h de "${ovEventType}" em TODAS as datas?`
        : `🔒 Travar o horário ${hNum}h de "${ovEventType}" em TODAS as datas permanentemente?\n\nOs clientes não poderão reservar este horário em nenhuma data até você destravar.`;
      const ok = await showConfirm('Confirmar', msg);
      console.log('[Fixar] confirmação:', ok);
      if (!ok) return;
      if (isCurrentlyLocked) {
        await Promise.all(lockedDocs.map(d =>
          updateDoc(doc(window.firebaseDb, 'event_hour_locks', d.id), { locked: false, updatedAt: Date.now() })
        ));
      } else {
        const existingScopedDoc = hourDocs.find(d => d.data()?.eventType || d.data()?.event_type);
        const docId = existingScopedDoc?.id || `${ovEventType}__${hNum}`;
        const previous = existingScopedDoc?.data() || {};
        await setDoc(doc(window.firebaseDb, 'event_hour_locks', docId), {
          ...previous,
          eventType: previous.eventType || ovEventType,
          hour: String(hNum),
          locked: true,
          updatedAt: Date.now()
        }, { merge: true });
      }
      showToast('success', isCurrentlyLocked ? `Horário ${hNum}h destravado em todas as datas.` : `Horário ${hNum}h travado permanentemente em todas as datas.`, isCurrentlyLocked ? 'Destravado' : 'Fixado');
      await loadBoard();
    } catch(err) {
      console.error('[Fixar] ERRO:', err);
      const msg = 'Falha ao fixar horário: ' + (err.message || String(err));
      showToast('error', msg, 'Erro');
      alert('❌ ' + msg + '\n\nAbra o console do navegador (F12) para mais detalhes.');
    }
  }

  // Handler para toggle de travamento de horário
  async function handleToggleLock(hour, date, eventType, ovEventType, rawEventId = null) {
    
    const isFixedLock = false // (canonicalType(eventType) === 'modo-liga' && (hour === '16:00' || hour === '17:00'));
    
    
    if (isFixedLock) {
      // Verificar estado atual (se "Destravar" está visível)
      const btn = document.querySelector(`[data-toggle-lock="${hour}"]`);
      const isCurrentlyLocked = btn?.textContent.trim() === 'Destravar';
      
      
      if (isCurrentlyLocked) {
        const userConfirmed = await confirm(`⚠️ ATENÇÃO: Este horário (${hour}) está configurado como fixo travado para o Modo Liga.\n\nDeseja realmente destravar?`);
        
        if (!userConfirmed) {          
          return;
        }
      }
    }

    try {
      const hh = extractHour(hour);
      
      if (!hh) {
        alert('Erro: horário inválido');
        return;
      }      

      const docsArr = await findAllOverridesForHour(date, ovEventType, hh, rawEventId);       
      if (docsArr.length > 0) {        
        // Verificar estado atual
        const anyLocked = docsArr.some(d => d.data()?.locked === true);
        const newLocked = !anyLocked;
        
        // Atualizar em batch
        const { writeBatch, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const batch = writeBatch(window.firebaseDb);
        
        docsArr.forEach(d => {
          const ref = doc(window.firebaseDb, 'schedule_overrides', d.id);
          
          batch.update(ref, { locked: newLocked, eventType: ovEventType, hour: hh, hh });
        });
        
        await batch.commit();
        
      } else {
        
        // Criar novo documento
        const { addDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const ovRef = collection(window.firebaseDb, 'schedule_overrides');
        const newDoc = await addDoc(ovRef, { 
          date, 
          eventType: ovEventType, 
          hour: hh, 
          hh, 
          locked: true, 
          extraOccupied: 0, 
          createdAt: Date.now() 
        });
        
      }

      await loadBoard();
      
    } catch (e) {
      console.error('❌ Erro ao alternar trava:', e);
      console.error('📋 Stack:', e.stack);
      alert('Falha ao alternar trava do horário.\n\nErro: ' + (e.message || 'Desconhecido'));
    }
  }



  function bindClearLocksButton(btn, date, ovEventType) {
    if (!btn || window.adminRoleLower === 'staff') return;

    // Remover listener anterior se existir (permite rebinding quando evento muda)
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);    
    
    newBtn.addEventListener('click', async () => {
        try {
            const canon = canonicalType(ovEventType);
            const variants = resolveAliases(ovEventType);                     
            
            const userConfirmed = await confirm(`Destravar todas as travas e zerar ocupações extras de ${date} (${ovEventType})?`);
            
            if (!userConfirmed) {                
                return;
            }

            const { collection, query, where, getDocs, doc, writeBatch } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const ovRef = collection(window.firebaseDb, 'schedule_overrides');
            const updates = [];

            // Query 1: Buscar por variantes canônicas/aliases            
            for (const v of variants) {
                if (!v) continue;
                try {
                    const snap = await getDocs(query(ovRef, where('date', '==', date), where('eventType', '==', v)));
                    
                    snap.forEach(d => {
                        const data = d.data();

                        updates.push({ 
                            ref: doc(window.firebaseDb, 'schedule_overrides', d.id), 
                            data: { locked: false, extraOccupied: 0, eventType: canon } 
                        });
                    });
                } catch (e) {
                    console.warn(`  ⚠️  Erro na variante "${v}":`, e.message);
                }
            }

            // Query 2: Fallback - apenas documentos que AINDA não têm eventType ou que combinam com aliases            
            try {
                const snapAll = await getDocs(query(ovRef, where('date', '==', date)));               
                
                snapAll.forEach(d => {
                    // Pular se já foi adicionado na Query 1
                    if (updates.some(u => u.ref._key.path.segments[1] === d.id)) {                        
                        return;
                    }
                    
                    const raw = d.data();
                    const docFamily = canonicalType(raw.eventType || raw.event_type || '');                    
                    
                    // Incluir APENAS se:
                    // 1. Não tem eventType (docs antigos) OU
                    // 2. O eventType corresponde ao canonicalType do evento selecionado
                    if (!docFamily) {                        
                        updates.push({ 
                            ref: doc(window.firebaseDb, 'schedule_overrides', d.id), 
                            data: { locked: false, extraOccupied: 0, eventType: canon } 
                        });
                    } else if (docFamily === canon) {                        
                        updates.push({ 
                            ref: doc(window.firebaseDb, 'schedule_overrides', d.id), 
                            data: { locked: false, extraOccupied: 0, eventType: canon } 
                        });
                    } 
                });
            } catch (e) {
                console.warn('❌ Erro no fallback:', e.message);
            }            
            
            if (updates.length === 0) {                
                showToast('info', 'Nenhuma trava encontrada para este dia', 'Info');
                return;
            }

            // Commit em chunks de 400 (limite do Firestore é 500)
            const CHUNK_SIZE = 400;
            for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
                const chunk = updates.slice(i, i + CHUNK_SIZE);
                const batch = writeBatch(window.firebaseDb);
                chunk.forEach(u => {
                    batch.update(u.ref, u.data);
                });
                const chunkNum = Math.floor(i / CHUNK_SIZE) + 1;
                const totalChunks = Math.ceil(updates.length / CHUNK_SIZE);                
                await batch.commit();
            }            
            
            showToast('success', `trava(s) removida(s) e ocupações zeradas`, 'Sucesso');
            await loadBoard();
        } catch (error) {            
            showToast('error', `Falha ao destravar tudo: ${error.message}`, 'Erro');
        }
    });
  }

  // ── Travar dia inteiro ─────────────────────────────────────────────────────
  async function handleLockAllDay(date, ovEventType) {
    if (!date || !ovEventType) { showToast('error','Selecione evento e data antes de travar.','Erro'); return; }
    const ok = await confirm(`🔒 Travar TODOS os horários de ${date} para "${ovEventType}"?\nOs clientes não conseguirão reservar nenhum horário deste dia.`);
    if (!ok) return;
    try {
      const { collection, query, where, getDocs, doc, addDoc, writeBatch } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const defaultHours = getDefaultHoursForEvent(ovEventType, false);
      const ovRef = collection(window.firebaseDb, 'schedule_overrides');
      // Usar ovEventType diretamente (já é ev.eventType || d.id — mesmo valor que script.js usa)
      const evType = ovEventType;

      // Buscar docs existentes para o dia DESTE evento (filtrar em JS por eventType para
      // não sobrescrever travas de outros eventos no mesmo dia)
      const existing = {};
      const snap = await getDocs(query(ovRef, where('date','==',date)));
      snap.forEach(d => {
        const r = d.data();
        const docEv = r.eventType || '';
        // Só reutilizar doc que já pertence ao mesmo evento
        if (docEv && docEv !== evType && canonicalType(docEv) !== canonicalType(evType)) return;
        const h = String(r.hour || r.hh || '').replace(/\D/g,'');
        if (h) existing[h] = d.id;
      });

      const batch = writeBatch(window.firebaseDb);
      const toCreate = [];

      defaultHours.forEach(hour => {
        const hh = extractHour(hour);
        if (!hh) return;
        const hStr = String(parseInt(hh, 10));
        if (existing[hStr] || existing[hh]) {
          const id = existing[hStr] || existing[hh];
          batch.update(doc(window.firebaseDb,'schedule_overrides',id), { locked: true, eventType: evType, hour: hStr, hh: hStr });
        } else {
          toCreate.push({ date, eventType: evType, hour: hStr, hh: hStr, locked: true, extraOccupied: 0, createdAt: Date.now() });
        }
      });

      await batch.commit();
      for (const d of toCreate) await addDoc(ovRef, d);

      showToast('success',`Todos os horários de ${date} foram travados.`,'Travado');
      await loadBoard();
    } catch (err) {
      console.error(err);
      showToast('error','Falha ao travar o dia: ' + (err.message||err),'Erro');
    }
  }

  // ── Trava geral (permanente até destravar) ──────────────────────────────────
  async function loadGlobalLockStatus(ovEventType) {
    const btn = document.getElementById('btnGlobalLock');
    if (!btn || window.adminRoleLower === 'staff') { if (btn) btn.style.display = 'none'; return; }
    btn.style.display = '';
    if (!window.firebaseDb || !ovEventType) { btn.textContent = '🔒 Trava Geral'; return; }
    try {
      const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const snap = await getDoc(doc(window.firebaseDb, 'event_global_locks', ovEventType));
      const isLocked = snap.exists() && snap.data().locked === true;
      btn.textContent = isLocked ? '🔴 Destavar Geral (travado)' : '🔒 Travar Geral';
      btn.className = `px-3 py-2 rounded font-semibold text-white ${isLocked ? 'bg-red-700' : 'bg-gray-700 hover:bg-gray-900'}`;
      btn.dataset.globalLocked = isLocked ? '1' : '0';
    } catch(e) {
      btn.textContent = '🔒 Travar Geral';
    }
  }

  async function handleGlobalLock(ovEventType) {
    const btn = document.getElementById('btnGlobalLock');
    const isCurrentlyLocked = btn?.dataset.globalLocked === '1';
    const action = isCurrentlyLocked ? 'DESTRAVAR' : 'TRAVAR';
    const msg = isCurrentlyLocked
      ? `🔓 Destravar o evento "${ovEventType}" permanentemente?\nOs clientes voltarão a ver os horários normalmente.`
      : `🔒 TRAVAR GERAL o evento "${ovEventType}"?\n\nIsso bloqueia TODOS os horários em TODAS as datas até você destravar manualmente.`;
    const ok = await confirm(msg);
    if (!ok) return;
    try {
      const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      await setDoc(doc(window.firebaseDb,'event_global_locks',ovEventType), {
        locked: !isCurrentlyLocked,
        eventType: ovEventType,
        updatedAt: Date.now()
      });
      showToast('success', isCurrentlyLocked ? 'Evento destravado globalmente.' : 'Evento travado globalmente em todos os horários.', isCurrentlyLocked ? 'Destravado' : 'Travado');
      await loadGlobalLockStatus(ovEventType);
      await loadBoard();
    } catch(err) {
      console.error(err);
      showToast('error','Falha na trava geral: ' + (err.message||err),'Erro');
    }
  }

  // Troca a aba ativa no modal de gerenciar horário
  window.switchManageHourTab = function(tab) {
    const confirmedList = document.getElementById('manageHourListConfirmed');
    const pendingList   = document.getElementById('manageHourListPending');
    const tabConfirmed  = document.getElementById('mhTabConfirmed');
    const tabPending    = document.getElementById('mhTabPending');
    if (!confirmedList || !pendingList) return;

    if (tab === 'confirmed') {
      confirmedList.classList.remove('hidden');
      pendingList.classList.add('hidden');
      tabConfirmed.className = 'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-all border-green-500 bg-green-50 text-green-700';
      tabPending.className   = 'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-all border-gray-200 bg-white text-gray-500';
    } else {
      confirmedList.classList.add('hidden');
      pendingList.classList.remove('hidden');
      tabPending.className   = 'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-all border-yellow-400 bg-yellow-50 text-yellow-700';
      tabConfirmed.className = 'flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border-2 transition-all border-gray-200 bg-white text-gray-500';
    }
  };

  function bindManageHourActions(listConfirmed, listPending, handler) {
    // These lists persist between modal openings: replace, don't accumulate.
    if (listConfirmed) listConfirmed.onclick = handler;
    if (listPending) listPending.onclick = handler;
  }

  function registrationMatchesManageEvent(registration, eventType, rawEventId = null, evFieldType = null, eventName = '') {
    const normalize = value => String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, ' ');
    const normalizeEventName = value => normalize(value)
      .replace(/^(?:x\s*[- ]?\s*treino|treino)\s+/, '')
      .replace(/\s*[-–—]\s*/g, ' - ')
      .trim();
    const registrationTypeValues = [registration?.eventType, registration?.event_type].map(normalize).filter(Boolean);
    const registrationTypes = registrationTypeValues.map(type => normalize(canonicalType(type)));
    const expectedTypes = [eventType, evFieldType].map(type => normalize(canonicalType(type))).filter(Boolean);
    const eventId = normalize(rawEventId);
    const registrationIds = [
      registration?.adminEventId,
      registration?.admin_event_id,
      registration?.eventId,
      registration?.event_id,
    ].map(normalize).filter(Boolean);
    if (eventId && registrationIds.length) return registrationIds.includes(eventId);

    const selectedName = normalizeEventName(eventName);
    if (selectedName) {
      const registrationNames = [
        registration?.eventName,
        registration?.eventTitle,
        registration?.title,
        registration?.itemName,
        registration?.item,
      ].map(normalizeEventName).filter(Boolean);
      if (registrationNames.some(name => name === selectedName || name.startsWith(`${selectedName} -`))) {
        return true;
      }
    }

    if (eventId && registrationTypeValues.includes(eventId)) return true;
    if (eventId && !expectedTypes.includes(eventId)) return false;
    return expectedTypes.some(type => registrationTypes.includes(type));
  }

  async function openManageHourModal(date, eventType, hour, rawEventId = null, evFieldType = null, eventName = ''){
    const title         = document.getElementById('manageHourTitle');
    const listConfirmed = document.getElementById('manageHourListConfirmed');
    const listPending   = document.getElementById('manageHourListPending');
    const modal         = document.getElementById('modalManageHour');
    try{
      if (!listConfirmed || !modal) return;

      // Salvar contexto para uso pelo botão SPEC
      window._currentManageHour = { date, eventType, hour, rawEventId, eventName };

      // Mostrar botão SPEC apenas para Modo Liga
      const specFooter = document.getElementById('specFooter');
      if (specFooter) {
        const _evL = String(eventType||'').toLowerCase() + String(rawEventId||'').toLowerCase();
        const _isLiga = _evL.includes('liga') || _evL.includes('modo');
        specFooter.classList.toggle('hidden', !_isLiga);
      }

      if (title) title.textContent = `Gerenciar ${hour} — ${date}`;

      // Reset: mostrar aba "Confirmados" por padrão
      const loadingHtml = '<div class="text-sm text-gray-500 py-4 text-center"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando inscrições...</div>';
      listConfirmed.innerHTML = loadingHtml;
      if (listPending) listPending.innerHTML = loadingHtml;
      switchManageHourTab('confirmed');
      modal.classList.remove('hidden');

      const { collection, query, where, getDocs, doc, getDoc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const regs = collection(window.firebaseDb,'registrations');
      // Consultar somente a data selecionada; tipo, status e horário seguem sendo
      // filtrados localmente para preservar aliases sem exigir índice composto.
      const _validManageStatuses = new Set(['paid','confirmed','approved','pending','lisagem_gratis']);
      const registrationsForDate = await getDocs(query(regs, where('date', '==', date)));
      const _filteredByDate = [];
      registrationsForDate.forEach(d => {
        const r = d.data();
        if (r.date === date && _validManageStatuses.has(r.status)) {
          _filteredByDate.push(d);
        }
      });
      // Criar objeto snap compatível com código abaixo
      const snap = { forEach: cb => _filteredByDate.forEach(cb) };

      listConfirmed.innerHTML = '';
      if (listPending) listPending.innerHTML = '';

      const rawIdLower = String(rawEventId||'').toLowerCase();
      const normalizeHour = (s)=>{ const m = String(s||'').match(/(\d{1,2})/); return m? String(parseInt(m[1],10)).padStart(2,'0') : null; };
      const targetHH = normalizeHour(hour);
      const normalizedModoLigaValue = value =>
        String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const isModoLigaRegistration = registration => {
        const existingDetection = [
          registration?.eventType,
          eventType,
          rawEventId,
          eventName,
        ].some(value => normalizedModoLigaValue(value).includes('modoliga'));
        if (String(window.adminRoleLower || '').toLowerCase().trim() !== 'gerente') {
          return existingDetection;
        }

        // Registros antigos de gerentes podem guardar o nome/ID do evento em
        // campos alternativos, embora o evento selecionado seja Modo Liga.
        return existingDetection || [
          registration?.eventName,
          registration?.eventId,
          registration?.eventTitle,
          registration?.trainingType,
        ].some(value => normalizedModoLigaValue(value).includes('modoliga'));
      };

      // Reprocessar logos SPEC pendentes de pagamentos já aprovados ao abrir o
      // gerenciamento do horário. O endpoint valida o checkout e é idempotente.
      const specRetryReferences = Array.from(new Set(_filteredByDate
        .filter(d => {
          const registration = d.data();
          const syncStatus = String(registration.modoLigaSpecStatus || '').toLowerCase();
          const registrationHour = normalizeHour(registration.schedule || '')
            || normalizeHour(registration.hour || '');
          return registration.status === 'paid'
            && isModoLigaRegistration(registration)
            && Boolean(registration.external_reference)
            && Boolean(registration.modoLigaSpecLetter || registration.modoLigaSpecAvatar)
            && syncStatus !== 'uploaded'
            && syncStatus !== 'conflict'
            && registrationMatchesManageEvent(registration, eventType, rawEventId, evFieldType, eventName)
            && (!targetHH || registrationHour === targetHH);
        })
        .map(d => String(d.data().external_reference).trim())
        .filter(Boolean)));
      let specLogoUploadCount = 0;
      let specLogoRetryFailed = false;
      if (specRetryReferences.length && window.firebaseAuth?.currentUser) {
        try {
          const { confirmPayment } = await import('./js/payment-client.js');
          for (const reference of specRetryReferences) {
            try {
              const result = await confirmPayment(window.firebaseAuth.currentUser, reference);
              specLogoUploadCount += Number(result?.modoLigaSpec?.uploadedCount) || 0;
              specLogoRetryFailed ||= (Number(result?.modoLigaSpec?.failedCount) || 0) > 0;
            } catch {
              specLogoRetryFailed = true;
            }
          }
        } catch {
          specLogoRetryFailed = true;
        }
      }
      if (specLogoUploadCount > 0) {
        const latestRegistrations = await getDocs(query(regs, where('date', '==', date)));
        _filteredByDate.length = 0;
        latestRegistrations.forEach(d => {
          const registration = d.data();
          if (registration.date === date && _validManageStatuses.has(registration.status)) {
            _filteredByDate.push(d);
          }
        });
        try {
          const specLogos = await import('./js/admin-spec-logos.mjs?v=modo-liga-spec-seller-letter-avatar-4');
          await specLogos.openSpecLogosAdmin();
        } catch {
          // A falha ao atualizar a galeria não deve impedir a abertura do horário.
        }
        showToast(
          'success',
          `${specLogoUploadCount} logo(s) SPEC sincronizada(s); a lista foi atualizada.`,
          'Logo SPEC recuperada',
        );
      } else if (specLogoRetryFailed) {
        showToast(
          'warning',
          'Não foi possível reenviar uma logo SPEC automaticamente. Use “LETRA SPEC” para vincular a logo manualmente.',
          'Sincronização SPEC',
        );
      }

      let countConfirmed = 0, countPending = 0;

      let modoLigaExportLetterByRegistration = new Map();
      const linkedTeamProfiles = new Map();

      // Função auxiliar para criar uma linha de time
      // posIdx: índice posicional (1-based) dentro do grupo ordenado — igual ao "ver detalhes > Inscritos"
      const makeRow = (d, r, isPending, isFreeManual, posIdx) => {
        const linkedTeamProfile = r.teamId
          ? linkedTeamProfiles.get(String(r.teamId))
          : null;
        const rawAdminLogoUrl = r.teamLogoUrl
          || r.teamLogoThumb
          || linkedTeamProfile?.logoUrl
          || linkedTeamProfile?.logoOriginalUrl
          || null;
        const _adminLogoUrl = rawAdminLogoUrl
          ? String(rawAdminLogoUrl).trim().replace(/[&<>"']/g, char => ({
              '&': '&amp;',
              '<': '&lt;',
              '>': '&gt;',
              '"': '&quot;',
              "'": '&#39;',
            })[char])
          : null;
        const _isLigaRow = isModoLigaRegistration(r);
        const canEditModoLigaLogo = _isLigaRow
          && !isPending
          && !_adminLogoUrl
          && ['ceo', 'gerente'].includes(String(window.adminRoleLower || '').toLowerCase().trim());
        const logoPlaceholder = _adminLogoUrl
          ? `<img src="${_adminLogoUrl}" class="w-7 h-7 rounded object-cover flex-shrink-0" alt="Logo do time">`
          : `<div class="w-7 h-7 rounded bg-gray-100 flex items-center justify-center text-gray-400 flex-shrink-0 text-xs">${(r.teamName||'?').charAt(0).toUpperCase()}</div>`;
        const logoHtml = _adminLogoUrl
          ? logoPlaceholder
          : canEditModoLigaLogo
            ? `<div class="relative h-8 w-8 flex-shrink-0">
                 ${logoPlaceholder}
                 <button type="button" data-upload-spec-logo title="Enviar logo para este time"
                   aria-label="Enviar logo para este time"
                   class="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-white bg-teal-600 text-white shadow hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
                   <i class="fas fa-pencil-alt text-[10px]" aria-hidden="true"></i>
                 </button>
                 <input type="file" data-upload-spec-logo-input accept="image/png,image/jpeg,image/webp" class="hidden">
               </div>`
            : logoPlaceholder;
        const isLisagemGratis = r.status === 'lisagem_gratis';
        const statusBadge = isLisagemGratis
          ? '<span class="text-xs bg-slate-100 text-slate-600 border border-slate-300 rounded px-1.5 py-0.5 font-bold">🆓 LISAGEM GRÁTIS</span>'
          : isFreeManual
          ? '<span class="text-xs bg-orange-100 text-orange-700 border border-orange-300 rounded px-1.5 py-0.5">🎁 Grátis</span>'
          : isPending
            ? '<span class="text-xs bg-yellow-100 text-yellow-700 border border-yellow-300 rounded px-1.5 py-0.5">⏳ Pendente</span>'
            : '<span class="text-xs bg-green-100 text-green-700 border border-green-300 rounded px-1.5 py-0.5">✓ Pago</span>';
        const _mgEmail = r.email || r.clientEmail || '';
        const _mgPhone = r.contact || r.phone || '';
        // Modo Liga: mantém a letra SPEC atribuída; sem atribuição, mostra a posição atual.
        const _storedSpecLetter = String(r.modoLigaSpecLetter || '').trim().toUpperCase();
        const _storedSpecAvatar = String(r.modoLigaSpecAvatar || '').trim().toLowerCase();
        const _specAvatarNames = {
          'avatar:kelly': 'Kelly',
          'avatar:maxim': 'Maxim',
          'avatar:andrew': 'Andrew',
        };
        const _specAvatarName = _specAvatarNames[_storedSpecAvatar] || '';
        const _hasCurrentSpecAvatar = _isLigaRow && Boolean(_specAvatarName);
        const _storedSpecHour = normalizeHour(r.modoLigaSpecHour || '');
        const _hasCurrentSpecLetter = _isLigaRow
          && /^[A-Z]$/.test(_storedSpecLetter)
          && (!_storedSpecHour || _storedSpecHour === targetHH);
        const _exportAssignedLetter = _isLigaRow
          ? (modoLigaExportLetterByRegistration.get(d.id) || '')
          : '';
        const slotBadgeLabel = _isLigaRow
          ? (_hasCurrentSpecAvatar ? `👤 ${_specAvatarName}` : (_hasCurrentSpecLetter ? _storedSpecLetter : (_exportAssignedLetter || (posIdx ? String.fromCharCode(64 + posIdx) : ''))))
          : `#${posIdx}`;
        const slotBadge = posIdx != null
          ? `<span class="text-xs font-bold ${_hasCurrentSpecAvatar ? 'text-teal-800 bg-teal-50 border-teal-200' : 'text-orange-600 bg-orange-50 border-orange-200'} border rounded px-1.5 py-0.5 flex-shrink-0">${slotBadgeLabel}</span>`
          : '';
        const editSlotButton = _hasCurrentSpecAvatar
          ? `<span class="px-2.5 py-1 bg-teal-50 border border-teal-200 text-teal-700 rounded-lg text-xs font-medium">👤 Avatar escolhido</span>`
          : `<button class="px-2.5 py-1 bg-orange-50 border border-orange-200 text-orange-600 rounded-lg text-xs hover:bg-orange-500 hover:text-white transition-colors font-medium"
                    data-edit-slot-reg-id="${d.id}" data-edit-slot-current="${posIdx || ''}"
                    data-edit-slot-current-letter="${_hasCurrentSpecLetter ? _storedSpecLetter : (_isLigaRow ? (_exportAssignedLetter || (posIdx ? String.fromCharCode(64 + posIdx) : '')) : '')}"
                    title="${_isLigaRow ? 'Atribuir letra e cadastrar logo no SPEC para este horário' : 'Editar número da vaga'}">${_isLigaRow ? '🔠 LETRA SPEC' : '✏️ Editar vaga'}</button>`;
        // Botão de verificar pagamento — só para pendentes com external_reference
        const extRef = r.external_reference || null;
        const verifyBtn = isPending
          ? `<button class="flex-shrink-0 px-2 py-1 bg-blue-50 border border-blue-200 text-blue-600 rounded-lg text-xs hover:bg-blue-600 hover:text-white transition-colors font-medium"
                    data-verify-reg-id="${d.id}" data-ext-ref="${extRef || ''}" title="Consultar Mercado Pago e confirmar automaticamente">
               🔍 Verificar
             </button>`
          : '';
        const row = document.createElement('div');
        const isLisagemGratisRow = r.status === 'lisagem_gratis';
        row.className = 'flex items-center justify-between gap-3 p-2.5 rounded-lg border ' + (isLisagemGratisRow ? 'border-slate-200 bg-slate-50' : isPending ? 'border-yellow-200 bg-yellow-50' : 'border-green-100 bg-green-50/40');
        row.innerHTML = `
          <div class="flex items-center gap-2 min-w-0">
            ${logoHtml}
            <div class="min-w-0">
              <div class="font-semibold text-sm flex items-center flex-wrap gap-1">
                ${slotBadge}
                <span class="truncate">${r.teamName||_mgEmail||'-'}</span>
                ${statusBadge}
              </div>
              ${_mgPhone ? `<div class="text-gray-500 text-xs">📞 ${_mgPhone}</div>` : ''}
              ${_mgEmail ? `<div class="text-gray-400 text-xs truncate">✉️ ${_mgEmail}</div>` : ''}
              ${extRef ? `<div class="text-gray-300 text-xs font-mono truncate">${extRef}</div>` : ''}
            </div>
          </div>
          <div class="flex flex-col gap-1 flex-shrink-0">
            ${verifyBtn}
            <button class="px-2.5 py-1 bg-purple-50 border border-purple-200 text-purple-700 rounded-lg text-xs hover:bg-purple-600 hover:text-white transition-colors font-medium"
                    data-download-team-logo title="Baixar a logo original enviada pelo cliente">
              <i class="fas fa-download"></i> Logo
            </button>
            ${editSlotButton}
            <button class="px-2.5 py-1 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs hover:bg-red-600 hover:text-white transition-colors" data-remove-reg-id="${d.id}">Remover</button>
          </div>`;
        const logoDownloadBtn = row.querySelector('[data-download-team-logo]');
        if (logoDownloadBtn) {
          logoDownloadBtn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            downloadOriginalTeamLogo({
              ...r,
              id: d.id,
              _modoLigaLogoDownload: isModoLigaRegistration(r),
            }, logoDownloadBtn);
          });
        }
        const uploadSpecLogoButton = row.querySelector('[data-upload-spec-logo]');
        const uploadSpecLogoInput = row.querySelector('[data-upload-spec-logo-input]');
        if (uploadSpecLogoButton && uploadSpecLogoInput) {
          uploadSpecLogoButton.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            uploadSpecLogoInput.click();
          });
          uploadSpecLogoInput.addEventListener('change', async () => {
            const file = uploadSpecLogoInput.files?.[0];
            uploadSpecLogoInput.value = '';
            if (!file) return;

            const originalButtonHtml = uploadSpecLogoButton.innerHTML;
            uploadSpecLogoButton.disabled = true;
            uploadSpecLogoButton.innerHTML = '<i class="fas fa-spinner fa-spin text-[10px]" aria-hidden="true"></i>';
            try {
              if (!['18', '19', '20', '21', '22', '23', '00', '01', '02'].includes(targetHH)) {
                throw new Error('O envio de logos SPEC está disponível para os horários 18h a 23h, 00h, 01h e 02h.');
              }
              if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
                throw new Error('Envie a logo em PNG, JPG ou WebP.');
              }
              if (file.size > 10 * 1024 * 1024) {
                throw new Error('A logo do time ultrapassa o limite de 10 MB.');
              }

              const currentUser = window.firebaseAuth?.currentUser;
              if (!currentUser) throw new Error('Entre novamente no painel para enviar a logo.');
              const token = await currentUser.getIdToken();
              const availabilityResponse = await fetch('/.netlify/functions/modo-liga-spec-letters', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  eventType: eventType || rawEventId || eventName || 'modo-liga',
                  hours: [targetHH],
                  date,
                }),
              });
              const availability = await availabilityResponse.json().catch(() => ({}));
              if (!availabilityResponse.ok) {
                throw new Error(availability.message || 'Não foi possível consultar as opções SPEC deste horário.');
              }

              const specLogos = await import('./js/admin-spec-logos.mjs?v=modo-liga-spec-seller-letter-avatar-4');
              const availableSelections = [
                ...(Array.isArray(availability.availableLetters) ? availability.availableLetters : []),
                ...(Array.isArray(availability.availableAvatars)
                  ? availability.availableAvatars.map(avatar => avatar?.selection)
                  : []),
              ].map(value => specLogos.normalizeModoLigaSpecSelection(value)).filter(Boolean);
              const previousSelection = specLogos.normalizeModoLigaSpecSelection(
                r.modoLigaSpecSelection || r.modoLigaSpecLetter || r.modoLigaSpecAvatar || '',
              );
              const previousSelectionHour = normalizeHour(r.modoLigaSpecHour || '')
                || normalizeHour(r.schedule || '')
                || normalizeHour(r.hour || '');
              const sameHourPreviousSelection = previousSelection
                && previousSelectionHour === targetHH
                ? previousSelection
                : '';
              // Se a inscrição já reservou um código mas ficou sem logo, permita
              // recuperar somente esse mesmo código, nunca tomar outro horário.
              const selectionChoices = sameHourPreviousSelection
                ? [sameHourPreviousSelection]
                : [...new Set(availableSelections)];
              if (!selectionChoices.length) {
                throw new Error('Não há letras ou avatares livres neste horário para vincular a logo.');
              }

              const choiceList = selectionChoices
                .map(selection => `${specLogos.specLogoLabelForSelection(selection)} (${selection})`)
                .join('\n');
              const typedSelection = window.prompt(
                `Escolha uma letra ou avatar SPEC livre para ${targetHH}H:\n\n${choiceList}\n\nDigite a letra ou o código do avatar:`,
                sameHourPreviousSelection || '',
              );
              if (typedSelection === null) return;
              const typedValue = typedSelection.trim().toLowerCase();
              const selection = specLogos.normalizeModoLigaSpecSelection(typedValue)
                || selectionChoices.find(value => (
                  specLogos.specLogoLabelForSelection(value).toLowerCase() === typedValue
                  || specLogos.specLogoLabelForSelection(value).replace(/^avatar /i, '').toLowerCase() === typedValue
                ))
                || '';
              if (!selection || !selectionChoices.includes(selection)) {
                throw new Error('Escolha uma das opções disponíveis listadas na janela.');
              }

              const uploadResult = await specLogos.saveManualModoLigaLogoToSpec(file, {
                hour: targetHH,
                selection,
                registrationId: d.id,
                teamName: r.teamName || r.name || '',
                previousSelection: sameHourPreviousSelection,
                allowReplaceOwnedLogo: Boolean(sameHourPreviousSelection),
                onProgress: message => {
                  uploadSpecLogoButton.title = message;
                },
              });
              if (uploadResult.cancelled) return;

              const { doc: firestoreDoc, updateDoc } =
                await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
              try {
                await updateDoc(firestoreDoc(window.firebaseDb, 'registrations', d.id), {
                  modoLigaSpecSelection: uploadResult.selection,
                  modoLigaSpecLetter: uploadResult.letter || null,
                  modoLigaSpecAvatar: uploadResult.avatar || null,
                  modoLigaSpecCode: uploadResult.code,
                  modoLigaSpecHour: uploadResult.hour,
                  modoLigaSpecStoragePath: uploadResult.path,
                  modoLigaSpecStatus: 'uploaded',
                  modoLigaSpecAssignedAt: Date.now(),
                  teamLogoUrl: uploadResult.downloadUrl,
                  logoOriginalUrl: uploadResult.downloadUrl,
                });
              } catch (writeError) {
                if (!uploadResult.replacedExistingOwnedFile) {
                  try {
                    await specLogos.removeManualModoLigaLogoFromSpec({
                      hour: uploadResult.hour,
                      selection: uploadResult.selection,
                      registrationId: d.id,
                    });
                  } catch (cleanupError) {
                    console.error('[Modo Liga] Não foi possível limpar a logo após falha ao atualizar a inscrição.', cleanupError);
                  }
                }
                throw writeError;
              }
              showToast(
                'success',
                `Logo vinculada ao time e ao código ${uploadResult.code} para ${targetHH}H. A vaga e o pagamento foram mantidos.`,
                'Logo adicionada',
              );
              openManageHourModal(date, eventType, hour, rawEventId, evFieldType, eventName);
            } catch (error) {
              showToast('error', error.message || 'Não foi possível enviar a logo deste time.', 'Erro na logo');
            } finally {
              uploadSpecLogoButton.disabled = false;
              uploadSpecLogoButton.innerHTML = originalButtonHtml;
              uploadSpecLogoButton.removeAttribute('title');
            }
          });
        }
        return row;
      };

      // Coletar e filtrar registros antes de ordenar
      const _matchedDocs = [];
      snap.forEach(d=>{
        const r = d.data();
        if (!_validManageStatuses.has(r.status)) return;
        // Eventos dinâmicos podem ter o ID do adminEvents na inscrição; aceitar também o ID exato.
        if (!registrationMatchesManageEvent(r, eventType, rawEventId, evFieldType, eventName)) return;
        const schedStr = String(r.schedule||'');
        const hourStr  = String(r.hour||'');
        const regHH    = normalizeHour(schedStr) || normalizeHour(hourStr);
        if (targetHH && !regHH) return;
        if (targetHH && regHH && targetHH !== regHH) return;
        _matchedDocs.push(d);
      });

      const teamIdsNeedingLogo = [...new Set(_matchedDocs
        .map(d => d.data())
        .filter(registration => registration.teamId
          && !registration.teamLogoUrl
          && !registration.teamLogoThumb)
        .map(registration => String(registration.teamId).trim())
        .filter(Boolean))];
      if (teamIdsNeedingLogo.length) {
        await Promise.all(teamIdsNeedingLogo.map(async teamId => {
          try {
            const teamSnap = await getDoc(doc(window.firebaseDb, 'teams', teamId));
            if (teamSnap.exists()) linkedTeamProfiles.set(teamId, teamSnap.data() || {});
          } catch (error) {
            console.warn('[Gerenciar] Não foi possível carregar o perfil vinculado para mostrar o logo do time.', error);
          }
        }));
      }

      // Ordenar por tempo de chegada (createdAt) — posição sequencial global, igual ao painel bônus
      // Fallback: slotNumber quando createdAt ausente
      _matchedDocs.sort((a, b) => {
        const ra = a.data(), rb = b.data();
        const ta = ra.createdAt?.seconds ?? null;
        const tb = rb.createdAt?.seconds ?? null;
        if (ta !== null && tb !== null) return ta - tb;
        const sa = ra.slot != null ? Number(ra.slot) : (ra.slotNumber != null ? Number(ra.slotNumber) : null);
        const sb = rb.slot != null ? Number(rb.slot) : (rb.slotNumber != null ? Number(rb.slotNumber) : null);
        if (sa !== null && sb !== null) return sa - sb;
        if (sa !== null) return -1;
        if (sb !== null) return 1;
        return 0;
      });

      // Separar confirmados e pendentes antes de numerar — pendentes não ocupam slot
      const _confirmedDocs = _matchedDocs.filter(d => d.data().status !== 'pending');
      const _pendingDocs   = _matchedDocs.filter(d => d.data().status === 'pending');

      const modoLigaConfirmedDocs = _confirmedDocs.filter(d => {
        const registration = d.data();
        return isModoLigaRegistration(registration)
          && ['paid', 'confirmed', 'lisagem_gratis'].includes(String(registration.status || '').toLowerCase());
      });
      if (modoLigaConfirmedDocs.length) {
        try {
          const { buildModoLigaExportAssignments } = await import(
            './js/admin-modo-liga-export.mjs?v=modo-liga-avatar-export-1'
          );
          const exportTeams = modoLigaConfirmedDocs.map(d => {
            const registration = d.data();
            return {
              id: d.id,
              name: registration.teamName || registration.name || registration.email || 'Time',
              specLetter: registration.modoLigaSpecLetter || '',
            };
          });
          modoLigaExportLetterByRegistration = new Map(
            buildModoLigaExportAssignments(exportTeams)
              .filter(entry => entry.registration?.id)
              .map(entry => [entry.registration.id, entry.idx]),
          );
        } catch (error) {
          console.error('[Gerenciar Modo Liga] Não foi possível calcular as letras da exportação.', error);
        }
      }

      // Confirmados recebem posição sequencial real (1, 2, 3...)
      _confirmedDocs.forEach((d, idx) => {
        const r = d.data();
        const isFreeManual = r.freeSlot === true || r.listingType === 'free' || r.origem === 'bonus';
        const row = makeRow(d, r, false, isFreeManual, idx + 1);
        countConfirmed++;
        listConfirmed.appendChild(row);
      });

      // Pendentes aparecem sem número de slot (posIdx = null)
      _pendingDocs.forEach(d => {
        const r = d.data();
        const isFreeManual = r.freeSlot === true || r.listingType === 'free' || r.origem === 'bonus';
        const row = makeRow(d, r, true, isFreeManual, null);
        countPending++;
        if (listPending) listPending.appendChild(row);
      });

      // Atualizar contadores nas abas
      const elCC = document.getElementById('mhCountConfirmed');
      const elCP = document.getElementById('mhCountPending');
      if (elCC) elCC.textContent = countConfirmed;
      if (elCP) elCP.textContent = countPending;

      // Mensagens de vazio
      if (countConfirmed === 0) listConfirmed.innerHTML = '<div class="text-sm text-gray-400 py-6 text-center">Nenhum time confirmado neste horário.</div>';
      if (listPending && countPending === 0) listPending.innerHTML = '<div class="text-sm text-gray-400 py-6 text-center">Nenhum time aguardando pagamento.</div>';

      // Abre na aba com mais relevância: se só há pendentes, abre na aba pendentes
      if (countConfirmed === 0 && countPending > 0) switchManageHourTab('pending');

      // Delegação de eventos para botões "Remover", "✏️ Vaga" e "🔍 Verificar" em ambas as listas
      const handleListClick = async (e) => {
        // ── Editar número da vaga ─────────────────────────────────────
        const editBtn = e.target.closest('[data-edit-slot-reg-id]');
        if (editBtn) {
          const regId    = editBtn.getAttribute('data-edit-slot-reg-id');
          const current  = editBtn.getAttribute('data-edit-slot-current') || '';
          const registrationDoc = _matchedDocs.find(item => item.id === regId);
          const registration = registrationDoc?.data?.() || {};
          const isModoLiga = isModoLigaRegistration(registration);
          if (isModoLiga) {
            if (registration.status === 'pending') {
              showToast('warning', 'Confirme o pagamento antes de vincular a logo ao SPEC.', 'Vaga pendente');
              return;
            }
            const currentLetter = editBtn.getAttribute('data-edit-slot-current-letter') || '';
            const typedLetter = window.prompt(
              `Letra SPEC desta vaga (A–Z) para ${targetHH}H:`,
              currentLetter,
            );
            if (typedLetter === null || typedLetter.trim() === '') return;

            const originalButtonText = editBtn.textContent;
            editBtn.disabled = true;
            editBtn.textContent = 'Preparando logo…';
            try {
              const specLogos = await import('./js/admin-spec-logos.mjs?v=modo-liga-spec-seller-letter-avatar-4');
              const letter = specLogos.normalizeModoLigaSpecLetter(typedLetter);
              if (!letter) {
                window.alert('Letra inválida. Use uma letra de A a Z.');
                return;
              }
              if (!['18', '19', '20', '21', '22', '23', '00', '01', '02'].includes(targetHH)) {
                throw new Error('O horário selecionado não é válido para as logos Modo Liga.');
              }

              const currentUser = window.firebaseAuth?.currentUser;
              if (!currentUser) throw new Error('Entre novamente no painel para acessar a logo original.');
              const token = await currentUser.getIdToken();
              showToast('info', `Buscando a logo original no servidor para ${targetHH}H • ${letter}…`, 'Logo SPEC');
              const response = await fetch(
                `/api/spec-logos/registrations/${encodeURIComponent(regId)}/original`,
                { headers: { Authorization: `Bearer ${token}` } },
              );
              if (!response.ok) {
                let payload = null;
                try { payload = await response.json(); } catch { payload = null; }
                throw new Error(payload?.error || `Não foi possível baixar a logo original (HTTP ${response.status}).`);
              }
              const sourceBlob = await response.blob();
              const supportedMimeTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
              let mimeType = String(sourceBlob.type || '').split(';')[0].trim().toLowerCase();
              if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
              if (!supportedMimeTypes.has(mimeType)) {
                throw new Error('O servidor não retornou uma logo original PNG, JPG ou WebP.');
              }
              const logoFile = new File(
                [sourceBlob],
                `logo-${regId}.${mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg'}`,
                { type: mimeType },
              );

              const result = await specLogos.saveRegistrationLogoToSpec(logoFile, {
                hour: targetHH,
                letter,
                registrationId: regId,
                teamName: registration.teamName || registration.name || '',
                previousLetter: registration.modoLigaSpecLetter || '',
                previousHour: registration.modoLigaSpecHour || targetHH,
                keepOriginalBackground: true,
                onProgress: message => {
                  editBtn.title = message;
                  editBtn.textContent = /baixando|carregando/i.test(message)
                    ? 'Carregando IA…'
                    : /fundo original|mantendo/i.test(message)
                      ? 'Mantendo fundo…'
                      : /removendo/i.test(message)
                      ? 'Removendo fundo…'
                      : /preparando/i.test(message)
                        ? 'Preparando logo…'
                        : 'Salvando logo…';
                },
              });
              if (result.cancelled) return;

              const { doc: firestoreDoc, updateDoc } =
                await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
              await updateDoc(firestoreDoc(window.firebaseDb, 'registrations', regId), {
                modoLigaSpecLetter: letter,
                modoLigaSpecHour: targetHH,
                modoLigaSpecAssignedAt: Date.now(),
              });

              const cleanupMessage = result.removedOldMapping
                ? ' A logo SPEC anterior desta inscrição também foi removida.'
                : '';
              showToast(
                'success',
                `Logo salva para ${targetHH}H • letra ${letter} • código ${result.code}, mantendo o fundo original. A vaga numérica foi mantida.${cleanupMessage}`,
                'Logo vinculada ao SPEC',
              );
              openManageHourModal(date, eventType, hour, rawEventId, evFieldType, eventName);
            } catch (err) {
              showToast('error', err.message || 'Não foi possível vincular a logo ao SPEC.', 'Erro na logo SPEC');
            } finally {
              editBtn.disabled = false;
              editBtn.textContent = originalButtonText;
              editBtn.removeAttribute('title');
            }
            return;
          }

          const novoStr  = window.prompt(`Novo número para a vaga (atual: #${current}):`, current);
          if (!novoStr || novoStr.trim() === '') return;
          const novoNum  = parseInt(novoStr.trim(), 10);
          if (isNaN(novoNum) || novoNum < 1) { alert('Número inválido.'); return; }
          try {
            const { doc: _doc, updateDoc: _upd } =
              await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const newDisplay = `Vaga #${novoNum}`;
            await _upd(_doc(window.firebaseDb, 'registrations', regId), {
              slot:        novoNum,
              slotNumber:  novoNum,
              slotDisplay: newDisplay,
            });
            showToast('success', `✅ Vaga atualizada para #${novoNum}`, 'Vaga editada');
            openManageHourModal(date, eventType, hour, rawEventId, evFieldType, eventName);
          } catch (err) {
            showToast('error', 'Erro ao editar vaga: ' + (err.message || err), 'Erro');
          }
          return;
        }

        // ── Remover ──────────────────────────────────────────────────
        const removeBtn = e.target.closest('[data-remove-reg-id]');
        if (removeBtn) {
          const id = removeBtn.getAttribute('data-remove-reg-id');
          try{
            await deleteDoc(doc(collection(window.firebaseDb,'registrations'), id));
            removeBtn.closest('.flex')?.remove();
            const inConfirmed = !!removeBtn.closest('#manageHourListConfirmed');
            if (inConfirmed) { countConfirmed--; if (elCC) elCC.textContent = Math.max(0, countConfirmed); }
            else             { countPending--;   if (elCP) elCP.textContent = Math.max(0, countPending);   }
            try{ await loadBoard(); }catch(_){ }
          }catch(_){ alert('Falha ao remover.'); }
          return;
        }

        // ── Verificar Pagamento ───────────────────────────────────────
        const verifyBtn = e.target.closest('[data-verify-reg-id]');
        if (!verifyBtn || verifyBtn.disabled) return;
        const regId = verifyBtn.getAttribute('data-verify-reg-id');
        const extRef = verifyBtn.getAttribute('data-ext-ref') || '';
        if (!extRef) {
          showToast('warning', 'Esta inscrição não tem external_reference — confirme manualmente no Mercado Pago.', 'Atenção');
          return;
        }

        const origHtml = verifyBtn.innerHTML;
        verifyBtn.disabled = true;
        verifyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

        try {
          const { confirmPayment } = await import('./js/payment-client.js');
          const data = await confirmPayment(window.firebaseAuth.currentUser, extRef);

          if (data.status === 'paid' || data.status === 'already_paid') {
            showToast('success', '✅ Pagamento confirmado! Status atualizado para Pago.', 'Confirmado');
            // Reabrir o modal atualizado
            try{ await loadBoard(); }catch(_){}
            openManageHourModal(date, eventType, hour, rawEventId, evFieldType, eventName);
          } else if (data.status === 'pending') {
            showToast('warning', '⏳ Pagamento ainda pendente no Mercado Pago.', 'Pendente');
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = origHtml;
          } else if (data.status === 'rejected') {
            showToast('error', '❌ Pagamento rejeitado pelo Mercado Pago.', 'Rejeitado');
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = origHtml;
          } else if (data.status === 'needs_review') {
            showToast(
              'warning',
              data.message || 'O pagamento precisa de uma conferência manual antes de liberar a vaga.',
              'Conferência necessária'
            );
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = origHtml;
          } else {
            showToast('warning', `Status desconhecido: "${data.status}". Verifique no painel do Mercado Pago.`, 'Atenção');
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = origHtml;
          }
        } catch (err) {
          console.error('[Verificar pagamento] Erro:', err);
          showToast('error', 'Erro ao consultar o Mercado Pago: ' + (err.message || err), 'Erro');
          verifyBtn.disabled = false;
          verifyBtn.innerHTML = origHtml;
        }
      };
      bindManageHourActions(listConfirmed, listPending, handleListClick);

    }catch(e){
      console.error('openManageHourModal error', e);
      const errorHtml = '<div class="text-sm text-red-600 py-4 text-center">Não foi possível carregar as inscrições. Feche e tente novamente.</div>';
      if (listConfirmed) listConfirmed.innerHTML = errorHtml;
      if (listPending) listPending.innerHTML = errorHtml;
    }
  }

  // Usuários ativos nos últimos 30 dias (baseado em lastLogin em users)
  async function renderActiveUsers(){
    try{
      const { collection, query, where, getCountFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
      const thirtyDaysAgo = Date.now() - 30*24*60*60*1000;
      const snap = await getCountFromServer(query(collection(window.firebaseDb,'users'), where('lastLogin', '>=', thirtyDaysAgo)));
          const kpiActiveEl = document.getElementById('kpiActiveUsers');
          if (kpiActiveEl) kpiActiveEl.textContent = String(snap.data().count);
    }catch(e){  }
  }

  // [removido duplicado]
})();

function formatStandardSlotExport(hour, slots) {
  const boldDigits = value => {
    const digits = Array.from('𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗');
    return String(value).replace(/\d/g, digit => digits[Number(digit)]);
  };
  const header = `ㅤ:::  𝑿𝑻𝑹𝑬𝑰𝑵𝑶 𝑭𝑹𝑬𝑰𝑻𝑨𝑺 » ${hour}H :::`;
  const instructions = [
    '➺🆔 𝑬 𝑺𝑬𝑵𝑯𝑨 𝟏𝟎 𝑴𝑰𝑵𝑼𝑻𝑶𝑺 𝑨𝑵𝑻𝑬𝑺',
    '➺🏷️𝑹𝑬𝑮𝑹𝑨𝑺 𝑵𝑨 𝑫𝑬𝑺𝑪𝑹𝑰𝑪̧𝑨̃𝑶!'
  ];
  const lines = slots.map(slot => {
    const num = boldDigits(String(slot.idx).padStart(2, '0'));
    return `   ⃟🩵 𝑺𝑳𝑶𝑻 ${num}: ${slot.team || ''}`;
  });

  return [
    header,
    '',
    ...instructions,
    '',
    ...lines,
    '',
    '「🧑🏻‍🏫」𝑪𝑶𝑨𝑪𝑯: ',
    '',
    '⎾‣⏌FREITAS TV | @Xtreino_freitas'
  ].join('\n');
}

// ===== Exportação de lista por horário =====
async function buildExportList(date, eventType, hour, eventName = ''){
  const hh = String(hour).match(/(\d{1,2})/)?.[1] || '';
  const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
  const regs = collection(window.firebaseDb,'registrations');
  const snap = await getDocs(query(regs, where('date','==', date)));
  // Normalização robusta do tipo de evento para casar variações (ex.: 'XTREINO MODO LIGA', 'modo-liga', 'modoLiga')
  const normalize = (s)=> String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const evLower = normalize(eventType);
  const normalizeHour = (s)=>{ const m = String(s||'').match(/(\d{1,2})/); return m ? String(parseInt(m[1],10)).padStart(2,'0') : null; };
  const matchesModoLigaExportEventType = evLower.includes('liga') || evLower.includes('acesso')
    ? (await import('./js/admin-modo-liga-export.mjs?v=modo-liga-avatar-export-1')).matchesModoLigaExportEventType
    : null;
  const teams = [];
  snap.forEach(d=>{
    const r = d.data();
    // Aplicar filtro por tipo de evento com sinônimos
    const rType = normalize(r.eventType);
    if (evLower){
      if (matchesModoLigaExportEventType) {
        if (!matchesModoLigaExportEventType(eventType, r.eventType)) return;
      } else if (evLower.includes('semanal')) { if (!rType.includes('semanal')) return; }
      else if (evLower.includes('camp')) { if (!rType.includes('camp')) return; }
      else if (evLower.includes('xtreino') || evLower.includes('tokens')) {
        if (!(rType.includes('xtreino') || rType.includes('tokens'))) return;
      } else {
        // docId ou tipo desconhecido — correspondência exata para não misturar eventos
        if (rType !== evLower) return;
      }
    }
    const regHH = normalizeHour(r.schedule) || normalizeHour(r.hour);
    if (regHH !== hh) return;
    const st = String(r.status||'').toLowerCase();
    if (!['paid','confirmed','lisagem_gratis'].includes(st)) return;
    const name = r.teamName || r.name || r.email || 'Time';
    const slotNum = r.slot != null ? Number(r.slot) : (r.slotNumber != null ? Number(r.slotNumber) : null);
    teams.push({
      name,
      slot: slotNum,
      createdAt: r.createdAt?.toDate?.() || new Date(0),
      specLetter: r.modoLigaSpecLetter || '',
      modoLigaSpecAvatar: r.modoLigaSpecAvatar || '',
    });
  });
  // Ordenar por createdAt (chegada) — slotNumber como fallback
  teams.sort((a, b) => {
    const ta = a.createdAt?.getTime?.() || 0;
    const tb = b.createdAt?.getTime?.() || 0;
    if (ta > 0 && tb > 0) return ta - tb;
    if (a.slot !== null && b.slot !== null) return a.slot - b.slot;
    if (a.slot !== null) return -1;
    if (b.slot !== null) return 1;
    return 0;
  });
  // Definir capacidade por tipo (modo liga = 15; demais = 12)
  const type = String(eventType||'').toLowerCase();
  const capacity = type.includes('liga') ? 15 : 12;
  const slots = [];
  for (let i=1;i<=capacity;i++){
    const t = teams[i-1]?.name || '';
    slots.push({ idx: i, team: t });
  }
  if (isCampSeason8EventName(eventName)) {
    const { formatCampSeason8Export } = await import('./js/camp-season-8-export.mjs?v=season-8-export-v1');
    return formatCampSeason8Export(date, hh, slots);
  }
  const dd = date.split('-');
  const dateBr = dd.length===3 ? `${dd[2]}/${dd[1]}` : date;
  const H = hh;
  if (type.includes('semanal')){
    const header = `░𝐒𝐄𝐌𝐀𝐍𝐀𝐋 𝐅𝐑𝐄𝐈𝐓𝐀𝐒//𝟏ª𝐅𝐀𝐒𝐄 ${H}𝐇░`;
    const rules = `\n\n🆔 𝐄 𝐒𝐄𝐍𝐇𝐀 𝟏𝟎 𝐌𝐈𝐍𝐔𝐓𝐎𝐒 𝐀𝐍𝐓𝐄𝐒\n📋𝐑𝐄𝐆𝐑𝐀𝐒 𝐍𝐀 𝐃𝐄𝐒𝐂𝐑𝐈ÇÃ𝐎\n`;
    const lines = slots.map((s,idx)=>{
      const prefix = (idx%2===0) ? '╭⊱💚⊱╮' : '╰⊱💚⊱╯';
      const num = String(s.idx).padStart(2,'0');
      return `${prefix}𝑺𝑳𝑶𝑻 ${num}: ${s.team}`;
    }).join('\n\n');
    const footer = `\n\n|🛡️|𝐂𝐋𝐀𝐒𝐒𝐈𝐅𝐈𝐂𝐀𝐌 𝟒 𝐄𝐐𝐔𝐈𝐏𝐄𝐒 𝐃𝐈𝐑𝐄𝐓𝐎 𝐏𝐑𝐀 𝐅𝐈𝐍𝐀𝐋 𝐇𝐎𝐉𝐄!\n\n𝐁𝐎𝐀 𝐒𝐎𝐑𝐓𝐄 𝐀 𝐓𝐎𝐃𝐎𝐒!`;
    return `${header}\n${rules}\n${lines}\n${footer}`;
  } else if (type.includes('camp')){
    const header = `𝐂𝐀𝐌𝐏𝐄𝐎𝐍𝐀𝐓𝐎 𝐅𝐑𝐄𝐈𝐓𝐀𝐒| 2ª𝐅𝐀𝐒𝐄 ${H}𝐇 \n\n🗓️ 𝐃𝐀𝐓𝐀 : ${dateBr}\n🆔 𝐄 𝐒𝐄𝐍𝐇𝐀 𝟏𝟎 𝐌𝐈𝐍𝐔𝐓𝐎𝐒 𝐀𝐍𝐓𝐄𝐒\n📋𝐑𝐄𝐆𝐑𝐀𝐒 𝐍𝐀 𝐃𝐄𝐒𝐂𝐑𝐈ÇÃ𝐎\n`;
    const lines = slots.map((s,idx)=>{
      const num = String(s.idx).padStart(2,'0');
      if (idx===0) return `╔❤️╗𝑺𝑳𝑶𝑻 ${num}: ${s.team}`;
      if (idx===slots.length-1) return `╚❤️╝𝑺𝑳𝑶𝑻 ${num}: ${s.team}`;
      return `╟❤️╢𝑺𝑳𝑶𝑻 ${num}: ${s.team}`;
    }).join('\n\n');
    const footer = `\n\n🛡️•𝑪𝑳𝑨𝑺𝑺𝑰𝐅𝐈𝐂𝐀𝐌 𝟔 𝑬𝑸𝑼𝐈𝐏𝐄𝐒 𝑷𝑹𝑨 𝑷𝑹𝑶́𝑿𝐈𝐌𝐀 𝑭𝐀𝐒𝐄!\n\n𝐁𝐎𝐀 𝐒𝐎𝐑𝐓𝐄 𝐀 𝐓𝐎𝐃𝐎𝐒!`;
    return `${header}\n${lines}\n${footer}`;
  } else if (type.includes('liga')) {
    const { formatModoLigaExport } = await import('./js/admin-modo-liga-export.mjs?v=modo-liga-avatar-export-1');
    return formatModoLigaExport(H, teams);
  } else {
    // XTreino normal (padrão)
    return formatStandardSlotExport(H, slots);
  }
}

// Admin logic: Auth gate, roles, Firestore reads, Chart.js rendering

async function ensureFirebase(maxWaitMs = 5000) {
    const start = Date.now();
    while (!window.firebaseReady && Date.now() - start < maxWaitMs) {
        await new Promise(r => setTimeout(r, 150));
    }
    return !!window.firebaseReady;
}

function currencyBRL(value) {
    return (value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
async function fetchRole(uid) {
    const { doc, getDoc, collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    // 1) tentativa direta por docId == uid
    const ref = doc(collection(window.firebaseDb,'users'), uid);
    let snap = await getDoc(ref);
    if (snap.exists()) return { role: (snap.data().role || 'Usuario') };
    // 2) fallback: procurar por campo uid
    try{
        const q = query(collection(window.firebaseDb,'users'), where('uid','==', uid));
        const res = await getDocs(q);
        let found = null;
        res.forEach(d=>{ if (!found) found = d.data(); });
        if (found) return { role: (found.role || 'Usuario') };
    }catch(_){ }
    return { role: 'Usuario' };
}

function can(role, permission) {
    const matrix = {
        admin: ['view_all', 'manage_products', 'edit_content'],
        manager: ['view_all', 'manage_products'],
        editor: ['edit_content'],
        viewer: []
    };
    return (matrix[role?.role] || []).includes(permission);
}

async function loadKPIs() {
    const { collection, query, where, orderBy, limit, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const ordersCol = collection(window.firebaseDb, 'orders');

    

    // Today sales (sum) - apenas pedidos pagos
    const today = new Date();
    today.setHours(0,0,0,0);
    const qToday = query(ordersCol, where('createdAt', '>=', today));
    const todaySnap = await getDocsFromServer(qToday);
    let sumToday = 0;
    todaySnap.forEach(d => {
        const data = d.data();
        const status = (data.status || '').toLowerCase();
        if (status === 'paid' || status === 'approved' || status === 'confirmed') {
            sumToday += Number(data.amount || 0);
        }
    });
    document.getElementById('kpiToday').textContent = currencyBRL(sumToday);
    

    // Month sales - apenas pedidos pagos
    const firstMonth = new Date();
    firstMonth.setDate(1); firstMonth.setHours(0,0,0,0);
    const qMonth = query(ordersCol, where('createdAt', '>=', firstMonth));
    const monthSnap = await getDocsFromServer(qMonth);
    let sumMonth = 0, receivable = 0;
    monthSnap.forEach(d => {
        const data = d.data();
        const val = Number(data.amount || 0);
        const status = (data.status || '').toLowerCase();
        
        // Apenas pedidos pagos para o total do mês
        if (status === 'paid' || status === 'approved' || status === 'confirmed') {
            sumMonth += val;
        }
        
        // Pedidos pendentes para receber
        if (status === 'pending') {
            receivable += val;
        }
    });
    document.getElementById('kpiMonth').textContent = currencyBRL(sumMonth);
    document.getElementById('kpiReceivable').textContent = currencyBRL(receivable);
    
}

async function loadCharts() {
    const { collection, query, orderBy, limit, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const ordersCol = collection(window.firebaseDb, 'orders');
    const q = query(ordersCol, orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocsFromServer(q);

    const byDay = new Map();
    const top = new Map();
    snap.forEach(d => {
        const data = d.data();
        const day = (data.createdAt?.toDate ? data.createdAt.toDate() : new Date()).toISOString().slice(0,10);
        byDay.set(day, (byDay.get(day) || 0) + Number(data.amount || 0));
        const name = data.itemName || 'Produto';
        top.set(name, (top.get(name) || 0) + Number(data.amount || 0));
    });

    const labels = Array.from(byDay.keys()).sort();
    const values = labels.map(k => byDay.get(k));

    const topEntries = Array.from(top.entries()).sort((a,b) => b[1]-a[1]).slice(0,5);
    const topLabels = topEntries.map(e => e[0]);
    const topValues = topEntries.map(e => e[1]);

    const salesCtx = document.getElementById('salesChart');
    new Chart(salesCtx, {
        type: 'line',
        data: { labels, datasets: [{ label: 'Vendas (R$)', data: values, borderColor: '#4a90e2', backgroundColor: 'rgba(74,144,226,0.15)', tension: 0.3 }] },
        options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });

    const topCtx = document.getElementById('topProductsChart');
    new Chart(topCtx, {
        type: 'bar',
        data: { labels: topLabels, datasets: [{ label: 'Faturamento', data: topValues, backgroundColor: '#4a90e2' }] },
        options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
}

// ===== SISTEMA DE FILTROS PARA HORÁRIOS MAIS PROCURADOS =====

// Variável global para armazenar o gráfico
let popularHoursChart = null;

// Lista fixa de tipos de eventos com nomes amigáveis
const EVENTOS_CONHECIDOS = [
    { id: 'xtreino-tokens',   label: 'XTreino Freitas'     },
    { id: 'modo-liga',        label: 'XTreino Modo Liga'   },
    { id: 'semanal-freitas',  label: 'Semanal Freitas'     },
    { id: 'camp-freitas',     label: 'Campeonato Freitas'  },
];

// Popula o select de evento com a lista fixa
function loadEventOptions() {
    const eventFilter = document.getElementById('eventFilter');
    if (!eventFilter) return;
    eventFilter.innerHTML = '<option value="">Todos os eventos</option>';
    EVENTOS_CONHECIDOS.forEach(({ id, label }) => {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = label;
        eventFilter.appendChild(option);
    });
}

// Mapeia nome do dia (PT) → código para filtro
const _ptDayMap = {
    'segunda': 'monday', 'terca': 'tuesday', 'terça': 'tuesday',
    'quarta': 'wednesday', 'quinta': 'thursday', 'sexta': 'friday',
    'sabado': 'saturday', 'sábado': 'saturday', 'domingo': 'sunday'
};

// Extrai o horário numérico de um campo schedule (ex: "Segunda - 21h" → "21h")
function extrairHorario(schedule) {
    if (!schedule) return null;
    const m = String(schedule).match(/(\d{1,2})h/i);
    return m ? m[1] + 'h' : null;
}

// Extrai o dia da semana (código EN) do campo schedule (ex: "Segunda - 21h" → "monday")
function extrairDiaDaSchedule(schedule) {
    if (!schedule) return null;
    const parte = String(schedule).split('-')[0].trim().toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // remove acentos
    return _ptDayMap[parte] || null;
}

// Obtém o código do dia da semana a partir de uma string de data YYYY-MM-DD (fuso Brasília)
function getDayOfWeekFromDateStr(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [y, mo, d] = dateStr.split('-').map(Number);
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    // Usar Date.UTC para evitar conversão de fuso — queremos o dia calendário da data
    return days[new Date(y, mo - 1, d).getDay()];
}

// Função para carregar dados de horários com filtros
async function loadPopularHoursData(dayFilter = '', eventFilter = '') {
    try {
        if (!window.firebaseDb) {
            console.warn('Firebase não inicializado ainda');
            return { labels: [], data: [], error: true };
        }
        
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await readAdminReportCollection('registrations');
        
        const hourCounts = new Map();
        
        snap.forEach(doc => {
            const data = doc.data();
            
            // Filtrar por status (apenas confirmados/pagos)
            if (!['paid', 'confirmed', 'approved'].includes(data.status)) return;
            
            // Filtrar por evento se especificado
            if (eventFilter && data.eventType !== eventFilter) return;
            
            // Filtrar por dia da semana:
            // 1ª tentativa: extrair do campo schedule (mais confiável)
            // 2ª tentativa: extrair da data da inscrição
            if (dayFilter) {
                const diaSchedule = extrairDiaDaSchedule(data.schedule);
                const diaDate    = getDayOfWeekFromDateStr(data.date);
                const dia = diaSchedule || diaDate;
                if (dia !== dayFilter) return;
            }
            
            // Extrair apenas o horário numérico (ex: "21h") ignorando o dia embutido
            const horario = extrairHorario(data.schedule || data.hour || '');
            if (!horario) return; // schedule inválido (sem dígito de hora)
            
            hourCounts.set(horario, (hourCounts.get(horario) || 0) + 1);
        });
        
        // Converter para arrays ordenados pelo número da hora
        const entries = Array.from(hourCounts.entries());
        entries.sort((a, b) => parseInt(a[0]) - parseInt(b[0]));
        
        return {
            labels: entries.map(([h]) => h),
            data: entries.map(([, c]) => c),
            error: false
        };
    } catch (error) {
        console.error('Erro ao carregar dados de horários:', error);
        return { labels: [], data: [], error: true };
    }
}

// Função para renderizar o gráfico de horários mais procurados
async function renderPopularHours() {
    try {
        const dayFilter = document.getElementById('dayFilter')?.value || '';
        const eventFilter = document.getElementById('eventFilter')?.value || '';
        
        const chartData = await loadPopularHoursData(dayFilter, eventFilter);
        const canvas = document.getElementById('popularHoursChart');
        const canvasWrap = document.getElementById('popularHoursCanvasWrap');
        const emptyState = document.getElementById('popularHoursEmpty');
        const errorState = document.getElementById('popularHoursError');
        const insight = document.getElementById('popularHoursInsight');
        const peak = document.getElementById('popularHoursPeak');
        
        if (!canvas) return;
        
        // Destruir gráfico existente se houver
        if (popularHoursChart) {
            popularHoursChart.destroy();
            popularHoursChart = null;
        }

        const labels = Array.isArray(chartData?.labels) ? chartData.labels : [];
        const values = Array.isArray(chartData?.data) ? chartData.data.map(value => Number(value) || 0) : [];
        const hasData = labels.length > 0 && values.some(value => value > 0);

        if (!hasData) {
            if (canvasWrap) canvasWrap.style.display = 'none';
            const hasError = Boolean(chartData?.error);
            if (emptyState) emptyState.style.display = hasError ? 'none' : 'flex';
            if (errorState) errorState.style.display = hasError ? 'flex' : 'none';
            if (insight) insight.style.display = 'none';
            return;
        }

        if (canvasWrap) canvasWrap.style.display = '';
        if (emptyState) emptyState.style.display = 'none';
        if (errorState) errorState.style.display = 'none';

        const maxValue = Math.max(...values);
        const peakIndex = values.indexOf(maxValue);
        const peakLabel = labels[peakIndex];
        if (peak && insight) {
            peak.textContent = `${peakLabel} · ${maxValue.toLocaleString('pt-BR')} ${maxValue === 1 ? 'reserva' : 'reservas'}`;
            insight.style.display = 'flex';
        }

        const valueLabelsPlugin = {
            id: 'popularHoursValueLabels',
            afterDatasetsDraw(chart) {
                const meta = chart.getDatasetMeta(0);
                const ctx = chart.ctx;
                ctx.save();
                ctx.fillStyle = '#334155';
                ctx.font = '600 11px Inter, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                meta.data.forEach((bar, index) => {
                    const position = bar.getProps(['x', 'y'], true);
                    ctx.fillText(String(values[index]), position.x, position.y - 6);
                });
                ctx.restore();
            }
        };
        const stepSize = maxValue <= 15 ? 2 : Math.max(1, Math.ceil(maxValue / 6));
        const suggestedMax = maxValue + Math.max(2, stepSize);

        popularHoursChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Reservas confirmadas',
                    data: values,
                    backgroundColor: values.map(value => value === maxValue ? '#f97316' : '#3b82f6'),
                    borderRadius: 7,
                    borderSkipped: false,
                    maxBarThickness: 42
                }]
            },
            plugins: [valueLabelsPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 350 },
                layout: { padding: { top: 18, right: 8, bottom: 2, left: 2 } },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        displayColors: false,
                        backgroundColor: 'rgba(15,23,42,0.94)',
                        titleColor: '#e2e8f0',
                        bodyColor: '#fff',
                        padding: 11,
                        cornerRadius: 9,
                        callbacks: {
                            label(context) {
                                const count = Number(context.parsed.y) || 0;
                                return `${count.toLocaleString('pt-BR')} ${count === 1 ? 'reserva confirmada' : 'reservas confirmadas'}`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        suggestedMax,
                        ticks: {
                            stepSize,
                            color: '#8492a6',
                            font: { size: 10 },
                            padding: 7
                        },
                        grid: { color: 'rgba(148,163,184,0.18)' },
                        border: { display: false }
                    },
                    x: {
                        grid: { display: false },
                        ticks: {
                            maxRotation: 0,
                            color: '#5e718a',
                            font: { size: 10, weight: '600' },
                            padding: 7
                        },
                        border: { display: false }
                    }
                }
            }
        });
    } catch (error) {
        console.error('Erro ao renderizar gráfico de horários:', error);
        const canvasWrap = document.getElementById('popularHoursCanvasWrap');
        const emptyState = document.getElementById('popularHoursEmpty');
        const errorState = document.getElementById('popularHoursError');
        const insight = document.getElementById('popularHoursInsight');
        if (canvasWrap) canvasWrap.style.display = 'none';
        if (emptyState) emptyState.style.display = 'none';
        if (errorState) errorState.style.display = 'flex';
        if (insight) insight.style.display = 'none';
    }
}

// Função para configurar event listeners dos filtros
function setupPopularHoursFilters() {
    const dayFilter = document.getElementById('dayFilter');
    const eventFilter = document.getElementById('eventFilter');
    const resetBtn = document.getElementById('resetFiltersBtn');
    const retryBtn = document.getElementById('retryPopularHoursBtn');
    
    if (dayFilter) {
        dayFilter.addEventListener('change', renderPopularHours);
    }
    
    if (eventFilter) {
        eventFilter.addEventListener('change', renderPopularHours);
    }
    
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            if (dayFilter) dayFilter.value = '';
            if (eventFilter) eventFilter.value = '';
            renderPopularHours();
        });
    }

    if (retryBtn) {
        retryBtn.addEventListener('click', renderPopularHours);
    }
}
// ===== FIM DO SISTEMA DE FILTROS =====

async function loadTables(canManageProducts) {
    const { collection, query, orderBy, limit, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    // Orders
    const ordersCol = collection(window.firebaseDb, 'orders');
    const qOrders = query(ordersCol, orderBy('createdAt', 'desc'), limit(20));
    const snapOrders = await getDocsFromServer(qOrders);
    const ordersTbody = document.getElementById('ordersTbody');
    if (!ordersTbody) return; // card não existe nesta visão
    ordersTbody.innerHTML = '';
    let count = 0;
    snapOrders.forEach(docu => {
        const o = docu.data();
        const tr = document.createElement('tr');
        tr.innerHTML = `<td class="py-2">${docu.id.slice(0,6)}</td>
        <td class="py-2">${o.customerName || '-'}</td>
        <td class="py-2">${o.itemName || '-'}</td>
        <td class="py-2">${currencyBRL(Number(o.amount||0))}</td>
        <td class="py-2">${o.status || '-'}</td>`;
        ordersTbody.appendChild(tr);
        count++;
    });
    const ordersCountEl = document.getElementById('ordersCount');
    if (ordersCountEl) ordersCountEl.textContent = `${count} pedidos`;

    // Products
    const productsTbody = document.getElementById('productsTbody');
    if (productsTbody) {
        const productsCol = collection(window.firebaseDb, 'products');
        const qProd = query(productsCol, orderBy('name'), limit(50));
        const snapProd = await getDocsFromServer(qProd);
        productsTbody.innerHTML = '';
        snapProd.forEach(docu => {
            const p = docu.data();
            const canEdit = canManageProducts;
            const tr = document.createElement('tr');
            tr.innerHTML = `<td class="py-2">${p.name || '-'}</td>
            <td class="py-2">${currencyBRL(Number(p.price||0))}</td>
            <td class="py-2">${p.type || '-'}</td>
            <td class="py-2 space-x-2">${canEdit ? '<button data-id="'+docu.id+'" class="text-blue-600">Editar</button>' : '<span class="text-gray-400">-</span>'}</td>`;
            productsTbody.appendChild(tr);
        });
    }
}

async function upsertUserProfile(user) {
    const { doc, setDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    try {
        await setDoc(doc(window.firebaseDb, 'users', user.uid), {
            uid: user.uid,
            email: user.email || null,
            displayName: user.displayName || null,
            photoURL: user.photoURL || null,
            lastLoginAt: serverTimestamp()
        }, { merge: true });
    } catch (e) {
        console.error('user profile upsert error', e);
    }
}

async function loadUsersAndRoles(currentRole) {
    const roleStr = String(currentRole || '').toLowerCase();
    const canEditRoles = ['ceo', 'gerente'].includes(roleStr); // CEO e Gerente podem editar
    const isCeo = roleStr==='ceo';
    const isGerente = roleStr==='gerente';
    const { collection, getDocsFromServer, doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const usersCol = collection(window.firebaseDb, 'users');
    const snapUsers = await getDocsFromServer(usersCol);

    const tbody = document.getElementById('usersTbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    snapUsers.forEach(u => {
        const data = u.data();
        const role = (data.role || 'Vendedor');
        const tr = document.createElement('tr');
        // Gerar opções baseado na hierarquia de permissões
        let roleOptions = '';
        if (isCeo) {
            // CEO pode atribuir qualquer cargo
            roleOptions = `
                <option value="Vendedor" ${role==='Vendedor'?'selected':''}>Vendedor</option>
                <option value="Gerente" ${role==='Gerente'?'selected':''}>Gerente</option>
                <option value="Design" ${role==='Design'?'selected':''}>Design</option>
                <option value="streamer" ${String(role).toLowerCase()==='streamer'?'selected':''}>Streamer</option>
                <option value="Admin" ${role==='Admin'?'selected':''}>Admin</option>
                <option value="Sócio" ${role==='Sócio'?'selected':''}>Sócio</option>
                <option value="Ceo" ${role==='Ceo'?'selected':''}>Ceo</option>
            `;
        } else if (isGerente) {
            // Gerente pode atribuir apenas Vendedor
            roleOptions = `
                <option value="Vendedor" ${role==='Vendedor'?'selected':''}>Vendedor</option>
            `;
        } else {
            // Outros não podem alterar cargo
            roleOptions = `<option value="${role}" selected>${role}</option>`;
        }
        
        const selectHtml = `<select class="border border-gray-300 rounded px-2 py-1" data-uid="${u.id}" ${canEditRoles ? '' : 'disabled'}>
            ${roleOptions}
        </select>`;
        tr.innerHTML = `<td class="py-2">${data.email||'-'}</td>
        <td class="py-2">${u.id}</td>
        <td class="py-2">${selectHtml}</td>
        <td class="py-2">${canEditRoles ? '<button class="text-blue-600" data-save-role="'+u.id+'">Salvar</button>' : '<span class="text-gray-400">-</span>'}</td>`;
        tbody.appendChild(tr);
    });

    if (canEditRoles) {
        tbody.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-save-role]');
            if (!btn) return;
            const uid = btn.getAttribute('data-save-role');
            const sel = tbody.querySelector(`select[data-uid="${uid}"]`);
            if (!sel) return;
            try {
                await setDoc(doc(window.firebaseDb, 'users', uid), { role: sel.value }, { merge: true });
                btn.textContent = 'Salvo';
                setTimeout(() => btn.textContent = 'Salvar', 1200);
            } catch (err) {
                alert('Erro ao salvar role');
            }
        }, { once: true });
    }
}

async function main() {
    const ok = await ensureFirebase();
    const gate = document.getElementById('authGate');
    const dash = document.getElementById('dashboard');
    const emailForm = document.getElementById('emailLoginForm');
    const btnLogout = document.getElementById('btnLogout');
    const nameEl = document.getElementById('adminUserName');
    const initialsEl = document.getElementById('adminUserInitials');
    const roleBadge = document.getElementById('roleBadge');

    gate.classList.add('hidden');
    dash.classList.add('hidden');

    if (!ok) {
        gate.classList.remove('hidden');
        return;
    }

    const { onAuthStateChanged, signInWithEmailAndPassword, signOut } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');

    if (emailForm && !emailForm.dataset.listenerAttached) {
        emailForm.dataset.listenerAttached = '1';
        emailForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('adminEmail').value;
            const password = document.getElementById('adminPassword').value;
            const errEl = document.getElementById('loginError');
            try {
                await signInWithEmailAndPassword(window.firebaseAuth, email, password);
            } catch (err) {
                if (errEl) { errEl.textContent = 'E-mail ou senha inválidos.'; errEl.classList.remove('hidden'); }
            }
        });
    }

    btnLogout?.addEventListener('click', async () => {
        try { await signOut(window.firebaseAuth); } catch {}
    });

    onAuthStateChanged(window.firebaseAuth, async (user) => {
        if (!user) {
            gate.classList.remove('hidden');
            dash.classList.add('hidden');
            return;
        }
        const userName = user.displayName || user.email || 'Usuário';
        if (nameEl) nameEl.textContent = userName;
        
        // Buscar foto de perfil do Firestore
        let photoURL = user.photoURL || '';
        try {
            const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const userDoc = await getDoc(doc(window.firebaseDb, 'users', user.uid));
            if (userDoc.exists()) {
                const userData = userDoc.data();
                photoURL = userData.photoURL || userData.photoUrl || photoURL;
            }
        } catch (err) {
            console.error('Erro ao buscar foto de perfil:', err);
        }
        
        // Atualizar avatar do admin (foto ou iniciais)
        const photoEl = document.getElementById('adminUserPhoto');
        if (initialsEl) {
            const initials = userName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'A';
            initialsEl.textContent = initials;
        }
        
        if (photoEl) {
            if (photoURL) {
                photoEl.src = photoURL;
                photoEl.onload = function() {
                    photoEl.classList.remove('hidden');
                    if (initialsEl) initialsEl.classList.add('hidden');
                };
                photoEl.onerror = function() {
                    photoEl.classList.add('hidden');
                    if (initialsEl) initialsEl.classList.remove('hidden');
                };
                // Verificar se já está carregado
                if (photoEl.complete && photoEl.naturalHeight > 0) {
                    photoEl.classList.remove('hidden');
                    if (initialsEl) initialsEl.classList.add('hidden');
                }
            } else {
                photoEl.classList.add('hidden');
                if (initialsEl) initialsEl.classList.remove('hidden');
            }
        }
        
        let role = { role: 'viewer' };
        try {
            role = await fetchRole(user.uid);
        } catch {}
        roleBadge.textContent = `Permissões: ${role.role || 'viewer'}`;

        // Mostra o dashboard imediatamente, independentemente de erros posteriores
        gate.classList.add('hidden');
        dash.classList.remove('hidden');

        // Data loading is owned by loadPageData after the role has been resolved.
        try { await upsertUserProfile(user); } catch {}
        // try { await loadConfirmedOrders(); } catch (e) { console.error('Confirmed orders error', e); } // Desabilitado - usando nova função com paginação
    });
}

// Função para carregar pedidos confirmados
async function loadConfirmedOrders() {
    if (typeof window.reloadConfirmedOrders === 'function') {
        return window.reloadConfirmedOrders();
    }
    console.warn('A lista atualizada de pedidos confirmados ainda não foi inicializada.');
}

// Função para carregar pedidos pendentes
async function loadPendingOrders() {
    if (typeof window.refreshPendingOrders === 'function') {
        return window.refreshPendingOrders();
    }
    console.warn('A lista paginada de pedidos pendentes ainda não foi inicializada.');
}

// Função para aprovar pedido
async function approveOrder(orderId) {
    try {
        const { doc, getDoc, updateDoc, collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const orderRef = doc(window.firebaseDb, 'orders', orderId);
        const orderSnap = await getDoc(orderRef);
        const orderData = orderSnap.exists() ? orderSnap.data() : {};

        // Montar patch base
        const patch = { status: 'approved', approvedAt: Date.now() };

        // Aprovar um pagamento não significa que o Passe Booyah foi enviado.

        await updateDoc(orderRef, patch);

        // Atualizar também registrations com o mesmo external_reference (eventos)
        if (orderData.external_reference) {
            try {
                const regsRef = collection(window.firebaseDb, 'registrations');
                const regsSnap = await getDocs(query(regsRef, where('external_reference', '==', orderData.external_reference)));
                const { writeBatch } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
                const batch = writeBatch(window.firebaseDb);
                regsSnap.forEach(d => batch.update(d.ref, { status: 'approved', approvedAt: Date.now() }));
                if (!regsSnap.empty) await batch.commit();
            } catch (_) {}
        }

        alert('Pedido aprovado com sucesso!');
        await loadPendingOrders();
        const updatedOrder = { ...orderData, ...patch };
        if (typeof window.upsertConfirmedOrder === 'function') {
            window.upsertConfirmedOrder(orderId, updatedOrder);
        } else {
            await loadConfirmedOrders();
        }
    } catch (error) {
        console.error('Erro ao aprovar pedido:', error);
        alert('Erro ao aprovar pedido');
    }
}
// Função para dar tokens a um usuário
async function giveTokensToUser(userEmail, tokenAmount) {
    try {
        const { collection, getDocs, query, where, doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        
        // Buscar usuário por email
        const usersRef = collection(window.firebaseDb, 'users');
        const q = query(usersRef, where('email', '==', userEmail));
        const snapshot = await getDocs(q);
        
        if (snapshot.empty) {
            alert('Usuário não encontrado com este email');
            return;
        }
        
        const userDoc = snapshot.docs[0];
        const userData = userDoc.data();
        const currentTokens = userData.tokens || 0;
        const newTokens = currentTokens + tokenAmount;
        
        // Atualizar tokens do usuário
        await updateDoc(doc(window.firebaseDb, 'users', userDoc.id), {
            tokens: newTokens
        });
        
        alert(`✅ ${tokenAmount} token(s) adicionado(s) ao usuário ${userEmail}. Novo saldo: ${newTokens} tokens`);
        
    } catch (error) {
        console.error('Erro ao dar tokens:', error);
        alert('Erro ao dar tokens ao usuário');
    }
}


// ===== GERENCIAMENTO DE DESTAQUES =====

let highlightsData = {};
let highlightCounter = 1;

// ===== GERENCIAMENTO DE NOTÍCIAS =====

let newsData = {};
let newsCounter = 1;

// Carregar destaques do Firestore
async function loadHighlights() {
    try {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const highlightsRef = collection(window.firebaseDb, 'highlights');
        const snapshot = await getDocs(highlightsRef);
        
        highlightsData = {};
        snapshot.forEach(doc => {
            highlightsData[doc.id] = doc.data();
        });
        
        // Se não existem destaques, criar os padrão
        if (Object.keys(highlightsData).length === 0) {
            highlightsData = {
                highlight1: {
                    title: 'Modo Liga - Estratégia',
                    subtitle: 'Treinos competitivos',
                    description: 'Treinos competitivos com pontuação e ranking.',
                    image: '',
                    action: "openPurchaseModal('estrategia')",
                    hasRedirect: false,
                    redirectUrl: ''
                },
                highlight2: {
                    title: 'Campeonato Semanal',
                    subtitle: 'Etapas semanais',
                    description: 'Etapas semanais com premiações.',
                    image: '',
                    action: "openPurchaseModal('planilhas')",
                    hasRedirect: false,
                    redirectUrl: ''
                },
                highlight3: {
                    title: 'Camp de Fases',
                    subtitle: 'Eliminatórias',
                    description: 'Eliminatórias com melhores confrontos.',
                    image: '',
                    action: "openPurchaseModal('camp-fases')",
                    hasRedirect: false,
                    redirectUrl: ''
                }
            };
            
            // Salvar destaques padrão
            const { setDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            for (const [id, data] of Object.entries(highlightsData)) {
                await setDoc(doc(window.firebaseDb, 'highlights', id), data);
            }
        }
        
        // Atualizar preview
        updateHighlightsPreview(highlightsData);
        
        return highlightsData;
    } catch (error) {
        console.error('Erro ao carregar destaques:', error);
        return {};
    }
}

// Atualizar preview dos destaques
function updateHighlightsPreview(highlights) {
    const preview = document.getElementById('highlightsPreview');
    if (!preview) return;
    
    preview.innerHTML = '';
    
    Object.keys(highlights).forEach((key, index) => {
        const highlight = highlights[key];
        if (highlight) {
            const div = document.createElement('div');
            div.className = 'border border-gray-200 rounded-lg p-3';
            div.innerHTML = `
                <div class="flex items-center justify-between mb-2">
                    <h4 class="font-semibold text-sm">Destaque ${index + 1}</h4>
                    <span class="text-xs text-gray-500">${highlight.title}</span>
                </div>
                <p class="text-xs text-gray-600 mb-1">${highlight.subtitle}</p>
                <p class="text-xs text-gray-500">${highlight.description}</p>
                ${highlight.hasRedirect ? `<p class="text-xs text-blue-600 mt-1"><i class="fas fa-link mr-1"></i>Redireciona para: ${highlight.redirectUrl}</p>` : ''}
            `;
            preview.appendChild(div);
        }
    });
}

// Abrir modal de edição
function openHighlightsModal() {
    const modal = document.getElementById('modalHighlights');
    if (!modal) return;
    
    modal.classList.remove('hidden');
    
    // Carregar dados atuais e renderizar formulários
    loadHighlights().then(() => {
        renderHighlightsForm();
    });
}

// Renderizar formulário de destaques
function renderHighlightsForm() {
    const container = document.getElementById('highlightsContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    Object.keys(highlightsData).forEach((key, index) => {
        const highlight = highlightsData[key];
        const highlightDiv = createHighlightForm(key, highlight, index + 1);
        container.appendChild(highlightDiv);
    });
}

// Criar formulário para um destaque
function createHighlightForm(key, highlight, index) {
    const div = document.createElement('div');
    div.className = 'border border-gray-200 rounded-lg p-4';
    div.innerHTML = `
        <div class="flex items-center justify-between mb-4">
            <h4 class="font-semibold text-lg">Destaque ${index}</h4>
            <button onclick="removeHighlight('${key}')" class="px-3 py-1 bg-red-600 text-white rounded text-sm hover:bg-red-700">
                <i class="fas fa-trash mr-1"></i>Remover
            </button>
        </div>
        <div class="grid md:grid-cols-2 gap-4">
            <div>
                <label class="block text-sm font-medium mb-2">Título</label>
                <input id="${key}Title" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Ex: Modo Liga - Estratégia" value="${highlight.title || ''}">
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">Subtítulo</label>
                <input id="${key}Subtitle" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Ex: Treinos competitivos" value="${highlight.subtitle || ''}">
            </div>
            <div class="md:col-span-2">
                <label class="block text-sm font-medium mb-2">Descrição</label>
                <textarea id="${key}Description" class="w-full border border-gray-300 rounded-lg px-3 py-2" rows="2" placeholder="Ex: Treinos competitivos com pontuação e ranking.">${highlight.description || ''}</textarea>
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">URL da Imagem</label>
                <input id="${key}Image" type="url" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="https://exemplo.com/imagem.jpg" value="${highlight.image || ''}">
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">Ação do Botão</label>
                <select id="${key}Action" class="w-full border border-gray-300 rounded-lg px-3 py-2" onchange="toggleCustomLinkField('${key}')">
                    <option value="openPurchaseModal('estrategia')" ${highlight.action === "openPurchaseModal('estrategia')" ? 'selected' : ''}>Abrir Modal de Compra</option>
                    <option value="buy_tokens" ${highlight.action === 'buy_tokens' ? 'selected' : ''}>Abrir Modal de Tokens</option>
                    <option value="scrollToSection('xtreinos')" ${highlight.action === "scrollToSection('xtreinos')" ? 'selected' : ''}>Ir para XTreinos</option>
                    <option value="scrollToSection('loja')" ${highlight.action === "scrollToSection('loja')" ? 'selected' : ''}>Ir para Loja</option>
                    <option value="openScheduleModal('modo-liga')" ${highlight.action === "openScheduleModal('modo-liga')" ? 'selected' : ''}>Abrir Agendamento</option>
                    <option value="openScheduleModal('semanal-freitas')" ${highlight.action === "openScheduleModal('semanal-freitas')" ? 'selected' : ''}>Abrir Agendamento Semanal</option>
                    <option value="openScheduleModal('camp-freitas')" ${highlight.action === "openScheduleModal('camp-freitas')" ? 'selected' : ''}>Abrir Agendamento Camp</option>
                    <option value="custom_link" ${highlight.action === "custom_link" ? 'selected' : ''}>Ir para Link</option>
                </select>
            </div>
            <div id="${key}CustomLinkField" class="mt-3 ${highlight.action === 'custom_link' ? '' : 'hidden'}">
                <label class="block text-sm font-medium mb-2">URL do Link</label>
                <input id="${key}CustomLinkUrl" type="url" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="https://exemplo.com" value="${highlight.customLinkUrl || ''}">
            </div>
            <div class="md:col-span-2">
                <div class="flex items-center gap-3">
                    <label class="flex items-center">
                        <input id="${key}HasRedirect" type="checkbox" class="mr-2" ${highlight.hasRedirect ? 'checked' : ''} onchange="toggleRedirectField('${key}')">
                        <span class="text-sm font-medium">Imagem com link de redirecionamento</span>
                    </label>
                </div>
                <div id="${key}RedirectField" class="mt-3 ${highlight.hasRedirect ? '' : 'hidden'}">
                    <label class="block text-sm font-medium mb-2">URL de Redirecionamento</label>
                    <input id="${key}RedirectUrl" type="url" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="https://exemplo.com" value="${highlight.redirectUrl || ''}">
                </div>
            </div>
        </div>
    `;
    return div;
}

// Fechar modal
function closeHighlightsModal() {
    const modal = document.getElementById('modalHighlights');
    if (modal) modal.classList.add('hidden');
}

// Adicionar novo destaque
function addHighlight() {
    const newKey = `highlight${Date.now()}`;
    const newHighlight = {
        title: '',
        subtitle: '',
        description: '',
        image: '',
        action: "openPurchaseModal('estrategia')",
        hasRedirect: false,
        redirectUrl: ''
    };
    
    highlightsData[newKey] = newHighlight;
    renderHighlightsForm();
}

// Remover destaque
function removeHighlight(key) {
    if (Object.keys(highlightsData).length <= 1) {
        alert('❌ Deve haver pelo menos um destaque!');
        return;
    }
    
    if (confirm('Tem certeza que deseja remover este destaque?')) {
        delete highlightsData[key];
        renderHighlightsForm();
    }
}

// Toggle campo de redirecionamento
function toggleRedirectField(key) {
    const checkbox = document.getElementById(`${key}HasRedirect`);
    const field = document.getElementById(`${key}RedirectField`);
    
    if (checkbox.checked) {
        field.classList.remove('hidden');
    } else {
        field.classList.add('hidden');
    }
}

// Toggle campo de link personalizado
function toggleCustomLinkField(key) {
    const select = document.getElementById(`${key}Action`);
    const field = document.getElementById(`${key}CustomLinkField`);
    
    if (select.value === 'custom_link') {
        field.classList.remove('hidden');
    } else {
        field.classList.add('hidden');
    }
}

// Salvar destaques
async function saveHighlights() {
    try {
        // Coletar dados dos formulários
        const highlights = {};
        
        Object.keys(highlightsData).forEach(key => {
            const title = document.getElementById(`${key}Title`)?.value.trim();
            const subtitle = document.getElementById(`${key}Subtitle`)?.value.trim();
            const description = document.getElementById(`${key}Description`)?.value.trim();
            const image = document.getElementById(`${key}Image`)?.value.trim();
            const action = document.getElementById(`${key}Action`)?.value;
            const hasRedirect = document.getElementById(`${key}HasRedirect`)?.checked || false;
            const redirectUrl = document.getElementById(`${key}RedirectUrl`)?.value.trim() || '';
            const customLinkUrl = document.getElementById(`${key}CustomLinkUrl`)?.value.trim() || '';
            
            if (title) { // Só salvar se tiver título
                highlights[key] = {
                    title,
                    subtitle,
                    description,
                    image,
                    action,
                    hasRedirect,
                    redirectUrl,
                    customLinkUrl,
                    updatedAt: new Date().toISOString()
                };
            }
        });
        
        // Limpar coleção atual
        const { collection, getDocs, deleteDoc, setDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const highlightsRef = collection(window.firebaseDb, 'highlights');
        const snapshot = await getDocs(highlightsRef);
        snapshot.forEach(doc => {
            deleteDoc(doc.ref);
        });
        
        // Salvar novos destaques
        for (const [id, data] of Object.entries(highlights)) {
            await setDoc(doc(window.firebaseDb, 'highlights', id), data);
        }
        
        // Atualizar dados locais
        highlightsData = highlights;
        
        // Atualizar preview
        updateHighlightsPreview(highlights);
        
        // Fechar modal
        closeHighlightsModal();
        
        alert('✅ Destaques salvos com sucesso!');
        
    } catch (error) {
        console.error('Erro ao salvar destaques:', error);
        alert('❌ Erro ao salvar destaques');
    }
}
// Tornar funções globais
window.approveOrder = approveOrder;
window.openHighlightsModal = openHighlightsModal;
window.closeHighlightsModal = closeHighlightsModal;
window.saveHighlights = saveHighlights;
window.addHighlight = addHighlight;
window.removeHighlight = removeHighlight;
window.toggleRedirectField = toggleRedirectField;
window.toggleCustomLinkField = toggleCustomLinkField;

// ===== FUNÇÕES DE NOTÍCIAS =====

// Carregar notícias do Firestore
async function loadNews() {
    try {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const newsRef = collection(window.firebaseDb, 'news');
        const snapshot = await getDocs(newsRef);
        
        newsData = {};
        snapshot.forEach(doc => {
            newsData[doc.id] = doc.data();
        });
        
        // Se não existem notícias, criar as padrão
        if (Object.keys(newsData).length === 0) {
            newsData = {
                news1: {
                    title: 'Evento: Treinos Modo Liga Especial',
                    content: 'Vagas limitadas às 19h e 21h. Garanta sua inscrição.',
                    image: '',
                    date: new Date().toISOString(),
                    author: 'Equipe XTreino'
                },
                news2: {
                    title: 'Pausa em feriado',
                    content: 'Sem atividades nos dias 24 e 25. Retorno do semanal na semana seguinte.',
                    image: '',
                    date: new Date().toISOString(),
                    author: 'Equipe XTreino'
                },
                news3: {
                    title: 'Convidado verificado no próximo camp',
                    content: 'Participação especial em nosso campeonato de fases.',
                    image: '',
                    date: new Date().toISOString(),
                    author: 'Equipe XTreino'
                }
            };
            
            // Salvar notícias padrão
            const { setDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            for (const [id, data] of Object.entries(newsData)) {
                await setDoc(doc(window.firebaseDb, 'news', id), data);
            }
        }
        
        // Atualizar preview
        updateNewsPreview(newsData);
        
        return newsData;
    } catch (error) {
        console.error('Erro ao carregar notícias:', error);
        return {};
    }
}

// Atualizar preview das notícias
function updateNewsPreview(news) {
    const preview = document.getElementById('newsPreview');
    if (!preview) return;
    
    preview.innerHTML = '';
    
    Object.keys(news).forEach((key, index) => {
        const newsItem = news[key];
        if (newsItem) {
            const div = document.createElement('div');
            div.className = 'border border-gray-200 rounded-lg p-3';
            div.innerHTML = `
                <div class="flex items-center justify-between mb-2">
                    <h4 class="font-semibold text-sm">Notícia ${index + 1}</h4>
                    <span class="text-xs text-gray-500">${newsItem.title}</span>
                </div>
                <p class="text-xs text-gray-600 mb-1">${newsItem.content}</p>
                <p class="text-xs text-gray-500">Por: ${newsItem.author}</p>
            `;
            preview.appendChild(div);
        }
    });
}

// Abrir modal de edição de notícias
function openNewsModal() {
    const modal = document.getElementById('modalNews');
    if (!modal) return;
    
    modal.classList.remove('hidden');
    
    // Carregar dados atuais e renderizar formulários
    loadNews().then(() => {
        renderNewsForm();
    });
}

// Renderizar formulário de notícias
function renderNewsForm() {
    const container = document.getElementById('newsContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    Object.keys(newsData).forEach((key, index) => {
        const newsItem = newsData[key];
        const newsDiv = createNewsForm(key, newsItem, index + 1);
        container.appendChild(newsDiv);
    });
}

// Criar formulário para uma notícia
function createNewsForm(key, newsItem, index) {
    const div = document.createElement('div');
    div.className = 'border border-gray-200 rounded-lg p-4';
    div.innerHTML = `
        <div class="flex items-center justify-between mb-4">
            <h4 class="font-semibold text-lg">Notícia ${index}</h4>
            <button onclick="removeNews('${key}')" class="px-3 py-1 bg-red-600 text-white rounded text-sm hover:bg-red-700">
                <i class="fas fa-trash mr-1"></i>Remover
            </button>
        </div>
        <div class="grid md:grid-cols-2 gap-4">
            <div>
                <label class="block text-sm font-medium mb-2">Título</label>
                <input id="${key}Title" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Ex: Novo Sistema de Tokens" value="${newsItem.title || ''}">
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">Autor</label>
                <input id="${key}Author" type="text" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Ex: Equipe XTreino" value="${newsItem.author || ''}">
            </div>
            <div class="md:col-span-2">
                <label class="block text-sm font-medium mb-2">Conteúdo</label>
                <textarea id="${key}Content" class="w-full border border-gray-300 rounded-lg px-3 py-2" rows="3" placeholder="Ex: Agora você pode comprar tokens e usar para participar dos XTreinos!">${newsItem.content || ''}</textarea>
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">URL da Imagem</label>
                <input id="${key}Image" type="url" class="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="https://exemplo.com/imagem.jpg" value="${newsItem.image || ''}">
            </div>
            <div>
                <label class="block text-sm font-medium mb-2">Data</label>
                <input id="${key}Date" type="datetime-local" class="w-full border border-gray-300 rounded-lg px-3 py-2" value="${newsItem.date ? new Date(newsItem.date).toISOString().slice(0, 16) : ''}">
            </div>
        </div>
    `;
    return div;
}

// Fechar modal de notícias
function closeNewsModal() {
    const modal = document.getElementById('modalNews');
    if (modal) modal.classList.add('hidden');
}

// Adicionar nova notícia
function addNews() {
    const newKey = `news${Date.now()}`;
    const newNews = {
        title: '',
        content: '',
        image: '',
        date: new Date().toISOString(),
        author: 'Equipe XTreino'
    };
    
    newsData[newKey] = newNews;
    renderNewsForm();
}

// Remover notícia
function removeNews(key) {
    if (Object.keys(newsData).length <= 1) {
        alert('❌ Deve haver pelo menos uma notícia!');
        return;
    }
    
    if (confirm('Tem certeza que deseja remover esta notícia?')) {
        delete newsData[key];
        renderNewsForm();
    }
}

// Salvar notícias
async function saveNews() {
    try {
        // Coletar dados dos formulários
        const news = {};
        
        Object.keys(newsData).forEach(key => {
            const title = document.getElementById(`${key}Title`)?.value.trim();
            const content = document.getElementById(`${key}Content`)?.value.trim();
            const image = document.getElementById(`${key}Image`)?.value.trim();
            const author = document.getElementById(`${key}Author`)?.value.trim();
            const date = document.getElementById(`${key}Date`)?.value;
            
            if (title && content) { // Só salvar se tiver título e conteúdo
                news[key] = {
                    title,
                    content,
                    image,
                    author: author || 'Equipe XTreino',
                    date: date ? new Date(date).toISOString() : new Date().toISOString(),
                    updatedAt: new Date().toISOString()
                };
            }
        });
        
        // Limpar coleção atual
        const { collection, getDocs, deleteDoc, setDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const newsRef = collection(window.firebaseDb, 'news');
        const snapshot = await getDocs(newsRef);
        snapshot.forEach(doc => {
            deleteDoc(doc.ref);
        });
        
        // Salvar novas notícias
        for (const [id, data] of Object.entries(news)) {
            await setDoc(doc(window.firebaseDb, 'news', id), data);
        }
        
        // Atualizar dados locais
        newsData = news;
        
        // Atualizar preview
        updateNewsPreview(news);
        
        // Fechar modal
        closeNewsModal();
        
        alert('✅ Notícias salvas com sucesso!');
        
    } catch (error) {
        console.error('Erro ao salvar notícias:', error);
        alert('❌ Erro ao salvar notícias');
    }
}

// Tornar funções globais
window.openNewsModal = openNewsModal;
window.closeNewsModal = closeNewsModal;
window.saveNews = saveNews;
window.addNews = addNews;
window.removeNews = removeNews;

// Carregar destaques quando o admin estiver pronto
window.addEventListener('load', () => {
    setTimeout(() => {
        if (window.firebaseDb && document.getElementById('highlightsPreview')) {
            loadHighlights();
        }
        if (window.firebaseDb && document.getElementById('newsPreview')) {
            loadNews();
        }
    }, 2000);
});

  // Security: Enhanced authentication system
  async function initAuth() {
    // Check for existing session
    const savedSession = sessionStorage.getItem('adminSession');
    if (savedSession) {
      try {
        const sessionData = JSON.parse(savedSession);
        const SESSION_TIMEOUT_LOCAL = 30 * 60 * 1000; // 30 minutes
        if (Date.now() - sessionData.timestamp < SESSION_TIMEOUT_LOCAL) {
          // Session still valid, check with Firebase
          const user = window.firebaseAuth?.currentUser;
          if (user && await isAuthorizedAdmin(user)) {
            // Buscar role do Firestore, não usar user.role que pode não existir
            try {
              const { doc, getDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
              const userRef = doc(collection(window.firebaseDb, 'users'), user.uid);
              const userSnap = await getDoc(userRef);
              const userRole = userSnap.exists() ? (userSnap.data().role || 'admin') : 'admin';
              showDashboard(userRole);
            } catch (err) {
              console.error('Erro ao buscar role:', err);
              showDashboard('admin');
            }
            return;
          }
        }
      } catch (error) {
        console.error('Session validation error:', error);
      }
      // Clear invalid session
      sessionStorage.removeItem('adminSession');
    }

    // Show login form
    showAuthGate();
  }

  // Security: Enhanced login handler
  async function handleLogin(email, password) {
    try {
      
      const { signInWithEmailAndPassword: signIn, signOut: signOutFn } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');
      const { doc: docRef, getDoc: getDocFn } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            
      const userCredential = await signIn(window.firebaseAuth, email, password);
      const user = userCredential.user;     

      // Check if user is authorized
      if (!user || !user.email) {
        await signOutFn(window.firebaseAuth);
        showLoginError('Erro ao fazer login.');
        return;
      }

      const userDoc = await getDocFn(docRef(window.firebaseDb, 'users', user.uid));     
      
      if (!userDoc.exists()) {              
        // Criar documento do usuário automaticamente
        const { setDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const userData = {
          email: user.email,
          displayName: user.displayName || user.email.split('@')[0],
          role: 'socio', // Definir como socio por padrão
          createdAt: new Date(),
          lastLogin: Date.now()
        };
        
        await setDoc(docRef(window.firebaseDb, 'users', user.uid), userData);       
        
        // Agora tentar novamente
        const newUserDoc = await getDocFn(docRef(window.firebaseDb, 'users', user.uid));
        if (!newUserDoc.exists()) {
          await signOutFn(window.firebaseAuth);
          showLoginError('Erro ao criar documento do usuário.');
          return;
        }
        
        const newUserData = newUserDoc.data();
        const role = (newUserData.role || '').toLowerCase().trim();        
        
        // Continuar com o processo de login
        const authorizedRoles = ['admin', 'ceo', 'gerente', 'vendedor', 'design', 'designer', 'desgin',
                                 'socio', 'sócio', 'staff', 'moderador', 'operador', 'suporte', 'streamer'];
        const isAuthorized = authorizedRoles.includes(role);
        
        if (!isAuthorized) {
          await signOutFn(window.firebaseAuth);
          showLoginError('Acesso negado. Você não tem permissão para acessar o painel administrativo.');
          return;
        }
        
        // Todos os cargos autorizados acedem ao dashboard
        const sessionData = {
          uid: user.uid,
          email: user.email,
          role: role,
          timestamp: Date.now()
        };
        sessionStorage.setItem('adminSession', JSON.stringify(sessionData));

        const authGate = document.getElementById('authGate');
        const dashboard = document.getElementById('dashboard');
        if (authGate && dashboard) {
          authGate.classList.add('hidden');
          // Aplicar permissões ANTES de exibir — evita flash de conteúdo não autorizado
          if (typeof controlSectionVisibility === 'function') {
            window.visibilityApplied = false;
            controlSectionVisibility((role||'').toLowerCase().trim());
          }
          dashboard.classList.remove('hidden');
          setTimeout(() => {
            if (typeof setView === 'function') setView(role);
            if (typeof startSessionTimer === 'function') startSessionTimer();
          }, 100);
        }
        return;
      }
      
      const userData = userDoc.data();
      const role = (userData.role || '').toLowerCase();
      
      // Limpar espaços em branco e caracteres especiais do cargo
      const cleanRole = role.trim();     
      
      // Check if role is authorized (including variations and typos)
      const authorizedRoles = ['admin', 'ceo', 'gerente', 'vendedor', 'design', 'designer', 'desgin',
                               'socio', 'sócio', 'staff', 'moderador', 'operador', 'suporte', 'streamer'];
      const isAuthorized = authorizedRoles.includes(cleanRole);
            
      if (!isAuthorized) {        
        await signOutFn(window.firebaseAuth);
        showLoginError('Acesso negado. Você não tem permissão para acessar o painel administrativo.');
        return;
      }      
    
      // Gerente/design/socio/ceo não precisam estar na whitelist - apenas precisam ter o role correto
      if (['admin', 'vendedor'].includes(cleanRole)) {
        
        const ADMIN_EMAILS = [
          'cleitondouglass@gmail.com',
          'cleitondouglass123@hotmail.com',
          'gilmariofreitas378@gmail.com',
          'gilmariofreitas387@gmail.com',
          'flavetyr@gmail.com',
          'admin@xtreino.dev'
        ];                
        
        if (!ADMIN_EMAILS.includes(user.email.toLowerCase())) {
          
          await signOutFn(window.firebaseAuth);
          showLoginError('Acesso negado. Email não autorizado para administração.');
          return;
        }               
      } 

      const sessionData = {
        uid: user.uid,
        email: user.email,
        role: cleanRole,
        timestamp: Date.now()
      };
      sessionStorage.setItem('adminSession', JSON.stringify(sessionData));     

      // Show dashboard      
      if (typeof showDashboard === 'function') {        
        showDashboard(role);
      } else {
        
        // Fallback: mostrar dashboard manualmente
        const authGate = document.getElementById('authGate');
        const dashboard = document.getElementById('dashboard');       
        
        if (authGate && dashboard) {
          authGate.classList.add('hidden');
          // Aplicar permissões ANTES de exibir — evita flash de conteúdo não autorizado
          if (typeof controlSectionVisibility === 'function') {
            window.visibilityApplied = false;
            controlSectionVisibility(cleanRole);
          }
          dashboard.classList.remove('hidden');          
          
          if (typeof setView === 'function') {
            setView(cleanRole);
          }
          if (typeof startSessionTimer === 'function') {
            startSessionTimer();
          }
        } else {
          console.error('❌ Elementos authGate ou dashboard não encontrados');
        }
      }
      
    } catch (error) {
      console.error('Login error:', error);
      let errorMessage = 'Erro ao fazer login.';
      
      if (error.code === 'auth/user-not-found') {
        errorMessage = 'Usuário não encontrado.';
      } else if (error.code === 'auth/wrong-password') {
        errorMessage = 'Senha incorreta.';
      } else if (error.code === 'auth/invalid-email') {
        errorMessage = 'Email inválido.';
      } else if (error.code === 'auth/too-many-requests') {
        errorMessage = 'Muitas tentativas. Tente novamente mais tarde.';
      }

      showLoginError(errorMessage);
    }
  }

  // Security: Setup event listeners
  function setupEventListeners() {
    // Login form
    const loginForm = document.getElementById('emailLoginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('adminEmail').value;
        const password = document.getElementById('adminPassword').value;
        
        if (!email || !password) {
          showLoginError('Por favor, preencha todos os campos.');
          return;
        }
        
        await handleLogin(email, password);
      });
    }

    // Logout button
    const logoutBtn = document.getElementById('btnLogout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', logout);
    }

    // Reset session timer on user activity
    document.addEventListener('click', resetSessionTimer);
    document.addEventListener('keypress', resetSessionTimer);
    document.addEventListener('scroll', resetSessionTimer);
  }

  // Session timer fallbacks (no-op to avoid runtime errors)
  function startSessionTimer() {}
  function resetSessionTimer() {}

  // Auth gate helper (fallback)
  function showAuthGate() {
    try {
      const authGate = document.getElementById('authGate');
      const dashboard = document.getElementById('dashboard');
      if (authGate) authGate.classList.remove('hidden');
      if (dashboard) dashboard.classList.add('hidden');
    } catch(_) { /* noop */ }
  }

  // Basic login error renderer (fallback-safe)
  function showLoginError(message) {
    try {
      const box = document.getElementById('loginError');
      if (box) {
        box.textContent = message || 'Erro ao fazer login';
        box.classList.remove('hidden');
      } else {
        console.error('Login error:', message);
      }
    } catch (e) {
      console.error('Login error (fallback):', message, e);
    }
  }

  // Logout handler
  async function logout() {
    try {
      if (window.firebaseAuth && typeof window.firebaseAuth.signOut === 'function') {
        await window.firebaseAuth.signOut();
      }
      sessionStorage.removeItem('adminSession');
      location.reload();
    } catch (e) {
      console.error('Logout error:', e);
    }
  }
  // Initialize admin panel
  async function initAdmin() {
    try {
      setupEventListeners();
      await initAuth();
      // Hidden pages must not launch their own startup queries.
      
    } catch (error) {
      console.error('Admin initialization error:', error);
      showLoginError('Erro ao inicializar o painel administrativo.');
    }
  }

  // Start admin panel
  initAdmin();
  
  // Configurar filtros de usuários quando o DOM estiver pronto
  document.addEventListener('DOMContentLoaded', () => {
    setupUserFilters();
    try { setupRoleGuards(); } catch (_) {}
    // Configurar filtros de cupons quando DOM estiver pronto
    setupCouponUsageFilters();
  });

// ==================== FUNÇÕES DE USUÁRIOS ====================

// Variáveis para usuários
let allUsers = [];
let filteredUsers = [];
let usersCurrentPage = 1;
const usersPerPage = 10;
let currentUserFilter = 'all'; // 'all', '30days', '7days', '1day'

// Carregar usuários do Firestore
async function loadUsers() {
  try {
    
    const { collection, getDocs, query, orderBy, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    // 1) Carrega usuários
    const usersRef = collection(window.firebaseDb, 'users');
    const snapshot = await getDocs(usersRef);
    
    allUsers = [];
    snapshot.forEach(doc => {
      const userData = doc.data();
      // Normaliza lastLogin para milissegundos
      let lastLoginMs = null;
      const ll = userData.lastLogin;
      if (ll) {
        if (typeof ll.toMillis === 'function') {
          lastLoginMs = ll.toMillis();
        } else if (typeof ll === 'number') {
          lastLoginMs = ll;
        } else if (typeof ll === 'object' && typeof ll.seconds === 'number') {
          lastLoginMs = ll.seconds * 1000;
        }
      }
      allUsers.push({
        id: doc.id,
        email: userData.email || 'N/A',
        role: userData.role || 'Usuário',
        lastLogin: lastLoginMs,
        name: userData.name || userData.email || 'Usuário',
        createdAt: userData.createdAt || null
      });
    });

    // 2) Usa atividade recente de pedidos como fallback de "último login"
    
    const ordersRef = collection(window.firebaseDb, 'orders');
    // Pega os mais recentes para manter leve
    const ordersSnap = await getDocs(query(ordersRef, orderBy('createdAt', 'desc'), limit(500)));
    const emailToLastActivity = new Map();
    ordersSnap.forEach(orderDoc => {
      const o = orderDoc.data() || {};
      const email = o.buyerEmail || o.customerEmail || o.customer || o.email;
      if (!email) return;
      let ts = null;
      const paid = o.paidAt || o.approvedAt || o.confirmedAt;
      const created = o.createdAt;
      const normalize = (v) => {
        if (!v) return null;
        if (typeof v.toMillis === 'function') return v.toMillis();
        if (typeof v === 'number') return v;
        if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
        return null;
      };
      ts = normalize(paid) || normalize(created);
      if (!ts) return;
      const prev = emailToLastActivity.get(email) || 0;
      if (ts > prev) emailToLastActivity.set(email, ts);
    });

    // 3) Mescla atividade aos usuários sem lastLogin
    allUsers = allUsers.map(u => {
      if (!u.lastLogin && emailToLastActivity.has(u.email)) {
        return { ...u, lastLogin: emailToLastActivity.get(u.email) };
      }
      return u;
    });
    
    
    applyUserFilter();
    updateUsersStats();
    displayUsers();
  } catch (error) {
    console.error('❌ Erro ao carregar usuários:', error);
  }
}

// Aplicar filtro de usuários
function applyUserFilter() {
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;
  const sevenDays = 7 * oneDay;
  const thirtyDays = 30 * oneDay;
  
  filteredUsers = allUsers.filter(user => {
    if (currentUserFilter === 'all') return true;
    
    if (!user.lastLogin || isNaN(user.lastLogin)) return false;
    
    const lastLoginTime = user.lastLogin;
    const timeDiff = now - lastLoginTime;
    
    switch (currentUserFilter) {
      case '1day':
        return timeDiff <= oneDay;
      case '7days':
        return timeDiff <= sevenDays;
      case '30days':
        return timeDiff <= thirtyDays;
      default:
        return true;
    }
  });
  
  usersCurrentPage = 1; // Reset para primeira página
}

// Atualizar estatísticas de usuários
function updateUsersStats() {
  const totalUsers = allUsers.length;
  const now = Date.now();
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  
  const activeUsers = allUsers.filter(user => {
    if (!user.lastLogin) return false;
    return (now - user.lastLogin) <= thirtyDays;
  }).length;
  
  const inactiveUsers = totalUsers - activeUsers;
  
  document.getElementById('totalUsers').textContent = totalUsers;
  document.getElementById('activeUsers').textContent = activeUsers;
  document.getElementById('inactiveUsers').textContent = inactiveUsers;
}

// Exibir usuários na tabela
function displayUsers() {
  const tbody = document.getElementById('recentUsersTableBody') || document.getElementById('usersTableBody');
  if (!tbody) return;
  
  const startIndex = (usersCurrentPage - 1) * usersPerPage;
  const endIndex = startIndex + usersPerPage;
  const pageUsers = filteredUsers.slice(startIndex, endIndex);
  
  if (pageUsers.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" class="py-6 text-center text-gray-500">
          ${currentUserFilter === 'all' ? 'Nenhum usuário encontrado' : 'Nenhum usuário ativo neste período'}
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = pageUsers.map(user => {
      const lastLoginText = (user.lastLogin && !isNaN(user.lastLogin)) ? 
        new Date(user.lastLogin).toLocaleString('pt-BR') : 'Nunca';
      
      const statusClass = (user.lastLogin && !isNaN(user.lastLogin) && (Date.now() - user.lastLogin) <= (30 * 24 * 60 * 60 * 1000)) ? 
        'text-green-600' : 'text-orange-600';
      const statusText = (user.lastLogin && !isNaN(user.lastLogin) && (Date.now() - user.lastLogin) <= (30 * 24 * 60 * 60 * 1000)) ? 
        'Ativo' : 'Inativo';
      
      return `
        <tr class="border-b border-gray-100">
          <td class="py-2 px-2 text-gray-900">${user.email}</td>
          <td class="py-2 px-2 text-gray-600">${user.role}</td>
          <td class="py-2 px-2 text-gray-600">${lastLoginText}</td>
          <td class="py-2 px-2 ${statusClass}">${statusText}</td>
        </tr>
      `;
    }).join('');
  }
  
  updateUsersPagination();
  updateUsersCount();
}

// Atualizar paginação de usuários
function updateUsersPagination() {
  const paginationDiv = document.getElementById('usersPagination');
  if (!paginationDiv) return;
  
  const totalPages = Math.ceil(filteredUsers.length / usersPerPage);
  
  if (totalPages <= 1) {
    paginationDiv.innerHTML = '';
    return;
  }
  
  let paginationHTML = '';
  
  // Botão anterior
  if (usersCurrentPage > 1) {
    paginationHTML += `<button onclick="changeUsersPage(${usersCurrentPage - 1})" class="px-2 py-1 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300">‹</button>`;
  }
  
  // Páginas
  for (let i = 1; i <= totalPages; i++) {
    if (i === usersCurrentPage) {
      paginationHTML += `<button class="px-2 py-1 bg-blue-matte text-white rounded text-xs">${i}</button>`;
    } else {
      paginationHTML += `<button onclick="changeUsersPage(${i})" class="px-2 py-1 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300">${i}</button>`;
    }
  }
  
  // Botão próximo
  if (usersCurrentPage < totalPages) {
    paginationHTML += `<button onclick="changeUsersPage(${usersCurrentPage + 1})" class="px-2 py-1 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300">›</button>`;
  }
  
  paginationDiv.innerHTML = paginationHTML;
}

// Mudar página de usuários
function changeUsersPage(page) {
  usersCurrentPage = page;
  displayUsers();
}

// Atualizar contador de usuários
function updateUsersCount() {
  const usersCount = document.getElementById('usersCount');
  const usersPageInfo = document.getElementById('usersPageInfo');
  
  if (usersCount) {
    usersCount.textContent = `${filteredUsers.length} usuários`;
  }
  
  if (usersPageInfo) {
    const totalPages = Math.ceil(filteredUsers.length / usersPerPage);
    usersPageInfo.textContent = `Página ${usersCurrentPage} de ${totalPages}`;
  }
}
// Configurar filtros de usuários
function setupUserFilters() {
  const filterButtons = [
    { id: 'filterAllUsers', filter: 'all' },
    { id: 'filterActive30Days', filter: '30days' },
    { id: 'filterActive7Days', filter: '7days' },
    { id: 'filterActive1Day', filter: '1day' }
  ];
  
  filterButtons.forEach(({ id, filter }) => {
    const button = document.getElementById(id);
    if (button) {
      button.addEventListener('click', () => {
        // Atualizar botões ativos
        filterButtons.forEach(({ id: btnId }) => {
          const btn = document.getElementById(btnId);
          if (btn) {
            btn.className = btn.className.replace('bg-blue-matte text-white', 'bg-gray-200 text-gray-700');
          }
        });
        
        // Ativar botão atual
        button.className = button.className.replace('bg-gray-200 text-gray-700', 'bg-blue-matte text-white');
        
        // Aplicar filtro
        currentUserFilter = filter;
        applyUserFilter();
        displayUsers();
      });
    }
  });
}

// Expor funções globalmente
window.changeUsersPage = changeUsersPage;

// Popular-hours data and filters are initialized by the principal page loader.

// ==================== RESTRIÇÕES DE PAPÉIS ====================

function getCurrentAdminRole() {
  // Usa o papel mais confiável disponível no momento
  try {
    const fromWindow = (window.adminRoleLower || '').toString();
    if (fromWindow) return fromWindow;
  } catch(_) {}
  try {
    const session = JSON.parse(sessionStorage.getItem('adminSession') || '{}');
    if (session && session.role) return String(session.role);
  } catch(_) {}
  return undefined;
}

function normalizePermissionsRole(role) {
  const normalized = String(role || 'user').trim().toLowerCase();
  if (['usuario', 'usuário', 'associado', 'associado treino', 'cliente'].includes(normalized)) {
    return 'user';
  }
  if (['designer', 'desgin'].includes(normalized)) return 'design';
  if (normalized === 'sócio') return 'socio';
  return normalized;
}

const MANAGER_PERMISSION_ASSIGNABLE_ROLES = ['vendedor', 'admin', 'streamer'];
const MANAGER_PERMISSION_EDITABLE_CURRENT_ROLES = ['user', ...MANAGER_PERMISSION_ASSIGNABLE_ROLES];

function canManagerEditPermissionsTarget(userRole) {
  return MANAGER_PERMISSION_EDITABLE_CURRENT_ROLES.includes(normalizePermissionsRole(userRole));
}

function canAssignRole(targetRole) {
  const role = normalizePermissionsRole(getCurrentAdminRole());
  const target = normalizePermissionsRole(targetRole);
  
  // CEO: pode atribuir qualquer cargo
  if (role === 'ceo') return true;
  
  // Gerente: pode atribuir apenas Vendedor, Admin ou Streamer
  if (role === 'gerente') {
    return MANAGER_PERMISSION_ASSIGNABLE_ROLES.includes(target);
  }
  
  // Outros cargos: não podem alterar funções de ninguém
  return false;
}

function setupRoleGuards() {
  const tables = [document.getElementById('usersTableBody'), document.getElementById('recentUsersTableBody')].filter(Boolean);
  tables.forEach((tbl) => {
    tbl.addEventListener('change', (e) => {
      const el = e.target;
      if (el && el.tagName === 'SELECT') {
        const newVal = el.value;
        if (!canAssignRole(newVal)) {
          e.preventDefault();
          // Reverter seleção
          const prev = el.getAttribute('data-prev') || '';
          if (prev) el.value = prev;
          alert('Gerente só pode atribuir Vendedor, Admin ou Streamer.');
        } else {
          el.setAttribute('data-prev', newVal);
        }
      }
    });
  });
}

// Variáveis globais para filtros
let currentActiveFilter = 'all';
// allUsers já declarado na linha 3471

// Funções para gerenciar usuários (NOVA - para tabelas separadas)
let newTablesUsers = []; // Variável separada para as novas tabelas
let permissionsUsers = []; // Variável separada para a tabela de permissões
let filteredActiveUsers = []; // Usuários filtrados para a tabela de ativos
let activeUsersCurrentPage = 1; // Página atual da tabela de usuários ativos
const activeUsersPerPage = 10; // 10 usuários por página

async function loadUsersForTables(sharedSnapshot = null) {
  try {
    const { getDocs, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const usersSnapshot = sharedSnapshot || await getDocs(collection(window.firebaseDb, 'users'));
    const users = [];
    
    usersSnapshot.forEach(doc => {
      const userData = doc.data();
      users.push({
        id: doc.id,
        email: userData.email || 'N/A',
        role: userData.role || 'user',
        lastLogin: userData.lastLogin || null,
        createdAt: userData.createdAt || null
      });
    });
    
    // Armazenar usuários separadamente para cada tabela
    newTablesUsers = users; // Para Usuários Ativos
    permissionsUsers = users; // Para Usuários & Permissões (sempre todos os usuários)
    
    // Resetar paginação ao carregar
    activeUsersCurrentPage = 1;
    
    // Renderizar apenas a tabela de usuários ativos
    // A tabela de permissões é gerenciada separadamente por loadPermissionsUsers()
    renderActiveUsersTable(newTablesUsers); // Pode ser filtrado
    updateActiveUsersStats(newTablesUsers);
    
    // Adicionar event listeners para filtros (apenas para Usuários Ativos)
    setupFilterEventListeners();
  } catch (error) {
    console.error('Erro ao carregar usuários:', error);
  }
}

function setupFilterEventListeners() {
  const filterAll = document.getElementById('filterAllUsers');
  const filter30 = document.getElementById('filterActive30Days');
  const filter7 = document.getElementById('filterActive7Days');
  const filter1 = document.getElementById('filterActive1Day');
  
  if (filterAll) filterAll.onclick = () => filterActiveUsers('all');
  if (filter30) filter30.onclick = () => filterActiveUsers('30');
  if (filter7) filter7.onclick = () => filterActiveUsers('7');
  if (filter1) filter1.onclick = () => filterActiveUsers('1');
}

// Esta função não é mais usada - foi substituída por renderPermissionsTable
// Mantida apenas para compatibilidade, mas não deve ser chamada
function renderUsersTable(users) {
  
  // Não fazer nada - a tabela de permissões é gerenciada separadamente
}

function renderActiveUsersTable(users) {
  const tbody = document.getElementById('activeUsersTableBody');
  if (!tbody) return;
  
  // Salvar usuários filtrados
  filteredActiveUsers = users;
  
  // Calcular paginação
  const totalPages = Math.ceil(users.length / activeUsersPerPage);
  const startIndex = (activeUsersCurrentPage - 1) * activeUsersPerPage;
  const endIndex = startIndex + activeUsersPerPage;
  const pageUsers = users.slice(startIndex, endIndex);
  
  if (pageUsers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="py-6 text-center text-gray-500">Nenhum usuário encontrado</td></tr>';
    updateActiveUsersPagination(totalPages);
    updateActiveUsersCount();
    return;
  }
  
  tbody.innerHTML = pageUsers.map(user => {
    let lastLogin = 'Nunca';
    let isActive = false;
    
    if (user.lastLogin) {
      try {
        // Tentar diferentes formatos de data
        let date;
        if (user.lastLogin.seconds) {
          // Firestore Timestamp
          date = new Date(user.lastLogin.seconds * 1000);
        } else if (user.lastLogin.toDate) {
          // Firestore Timestamp com método toDate()
          date = user.lastLogin.toDate();
        } else if (typeof user.lastLogin === 'string') {
          // String ISO
          date = new Date(user.lastLogin);
        } else if (typeof user.lastLogin === 'number') {
          // Timestamp em milissegundos
          date = new Date(user.lastLogin);
        } else {
          date = new Date(user.lastLogin);
        }
        
        if (!isNaN(date.getTime())) {
          lastLogin = date.toLocaleDateString('pt-BR');
          isActive = (Date.now() - date.getTime()) <= (30 * 24 * 60 * 60 * 1000);
        }
      } catch (error) {
        console.error('Erro ao processar data de login:', error);
        lastLogin = 'Erro';
      }
    }
    
    return `
      <tr class="border-b border-gray-100">
        <td class="py-2 px-2 text-gray-700">${user.email}</td>
        <td class="py-2 px-2">
          <span class="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">${user.role}</span>
        </td>
        <td class="py-2 px-2 text-gray-600">${lastLogin}</td>
        <td class="py-2 px-2">
          <span class="px-2 py-1 rounded text-xs ${isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}">
            ${isActive ? 'Ativo' : 'Inativo'}
          </span>
        </td>
      </tr>
    `;
  }).join('');
  
  // Atualizar paginação e contadores
  updateActiveUsersPagination(totalPages);
  updateActiveUsersCount();
}

// Atualizar controles de paginação de usuários ativos
function updateActiveUsersPagination(totalPages) {
  const paginationDiv = document.getElementById('activeUsersPagination');
  const pageInfo = document.getElementById('activeUsersPageInfo');
  
  if (!paginationDiv) return;
  
  // Atualizar info da página
  if (pageInfo) {
    pageInfo.textContent = `Página ${activeUsersCurrentPage} de ${totalPages || 1}`;
  }
  
  // Limpar paginação anterior
  paginationDiv.innerHTML = '';
  
  if (totalPages <= 1) {
    return; // Não mostrar paginação se houver apenas 1 página
  }
  
  // Botão Anterior
  const prevBtn = document.createElement('button');
  prevBtn.textContent = '« Anterior';
  prevBtn.className = `px-3 py-1 text-xs rounded ${activeUsersCurrentPage === 1 ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`;
  prevBtn.disabled = activeUsersCurrentPage === 1;
  prevBtn.onclick = () => {
    if (activeUsersCurrentPage > 1) {
      activeUsersCurrentPage--;
      renderActiveUsersTable(filteredActiveUsers);
    }
  };
  paginationDiv.appendChild(prevBtn);
  
  // Números das páginas
  const maxVisiblePages = 5;
  let startPage = Math.max(1, activeUsersCurrentPage - Math.floor(maxVisiblePages / 2));
  let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
  
  if (endPage - startPage < maxVisiblePages - 1) {
    startPage = Math.max(1, endPage - maxVisiblePages + 1);
  }
  
  if (startPage > 1) {
    const firstBtn = document.createElement('button');
    firstBtn.textContent = '1';
    firstBtn.className = 'px-2 py-1 text-xs rounded bg-gray-200 text-gray-700 hover:bg-gray-300';
    firstBtn.onclick = () => {
      activeUsersCurrentPage = 1;
      renderActiveUsersTable(filteredActiveUsers);
    };
    paginationDiv.appendChild(firstBtn);
    
    if (startPage > 2) {
      const ellipsis = document.createElement('span');
      ellipsis.textContent = '...';
      ellipsis.className = 'px-2 py-1 text-xs text-gray-500';
      paginationDiv.appendChild(ellipsis);
    }
  }
  
  for (let i = startPage; i <= endPage; i++) {
    const pageBtn = document.createElement('button');
    pageBtn.textContent = i.toString();
    pageBtn.className = `px-2 py-1 text-xs rounded ${i === activeUsersCurrentPage ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`;
    pageBtn.onclick = () => {
      activeUsersCurrentPage = i;
      renderActiveUsersTable(filteredActiveUsers);
    };
    paginationDiv.appendChild(pageBtn);
  }
  
  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      const ellipsis = document.createElement('span');
      ellipsis.textContent = '...';
      ellipsis.className = 'px-2 py-1 text-xs text-gray-500';
      paginationDiv.appendChild(ellipsis);
    }
    
    const lastBtn = document.createElement('button');
    lastBtn.textContent = totalPages.toString();
    lastBtn.className = 'px-2 py-1 text-xs rounded bg-gray-200 text-gray-700 hover:bg-gray-300';
    lastBtn.onclick = () => {
      activeUsersCurrentPage = totalPages;
      renderActiveUsersTable(filteredActiveUsers);
    };
    paginationDiv.appendChild(lastBtn);
  }
  
  // Botão Próximo
  const nextBtn = document.createElement('button');
  nextBtn.textContent = 'Próximo »';
  nextBtn.className = `px-3 py-1 text-xs rounded ${activeUsersCurrentPage === totalPages ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`;
  nextBtn.disabled = activeUsersCurrentPage === totalPages;
  nextBtn.onclick = () => {
    if (activeUsersCurrentPage < totalPages) {
      activeUsersCurrentPage++;
      renderActiveUsersTable(filteredActiveUsers);
    }
  };
  paginationDiv.appendChild(nextBtn);
}

// Atualizar contador de usuários ativos
function updateActiveUsersCount() {
  const countEl = document.getElementById('activeUsersCount');
  if (countEl) {
    countEl.textContent = `${filteredActiveUsers.length} usuário${filteredActiveUsers.length !== 1 ? 's' : ''}`;
  }
}

async function updateUserRole(userId, newRole) {
  try {
    // Atualizar estado local primeiro (para feedback imediato)
    const userIndex = permissionsUsers.findIndex(user => user.id === userId);
    if (userIndex !== -1) {
      permissionsUsers[userIndex].role = newRole;
      // A tabela de permissões é gerenciada separadamente
    }
    
    // Atualizar no Firestore
    const { updateDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    await updateDoc(doc(window.firebaseDb, 'users', userId), {
      role: newRole,
      updatedAt: new Date()
    });
    
    // Atualizar também a variável newTablesUsers para manter consistência
    const activeUserIndex = newTablesUsers.findIndex(user => user.id === userId);
    if (activeUserIndex !== -1) {
      newTablesUsers[activeUserIndex].role = newRole;
    }
    
    
  } catch (error) {
    console.error('Erro ao atualizar função do usuário:', error);
    alert('Erro ao atualizar função do usuário');
    
    // Reverter mudança local em caso de erro
    loadUsersForTables();
  }
}

// Funções de filtro para Usuários Ativos

function filterActiveUsers(filter) {
  currentActiveFilter = filter;
  
  // Resetar para primeira página ao filtrar
  activeUsersCurrentPage = 1;
  
  // Atualizar botões de filtro
  const buttons = ['filterAllUsers', 'filterActive30Days', 'filterActive7Days', 'filterActive1Day'];
  buttons.forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (btn) {
      if (btnId === `filter${filter.charAt(0).toUpperCase() + filter.slice(1)}Users` || 
          (filter === 'all' && btnId === 'filterAllUsers') ||
          (filter === '30' && btnId === 'filterActive30Days') ||
          (filter === '7' && btnId === 'filterActive7Days') ||
          (filter === '1' && btnId === 'filterActive1Day')) {
        btn.className = 'px-2 py-1 bg-blue-matte text-white rounded text-xs hover:bg-blue-600 transition-colors';
      } else {
        btn.className = 'px-2 py-1 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300 transition-colors';
      }
    }
  });
  
  // Filtrar usuários usando a variável separada
  let filteredUsers = newTablesUsers;
  const now = Date.now();
  
  if (filter === '30') {
    filteredUsers = newTablesUsers.filter(user => {
      if (!user.lastLogin) return false;
      let date;
      if (user.lastLogin.seconds) {
        date = new Date(user.lastLogin.seconds * 1000);
      } else if (user.lastLogin.toDate) {
        date = user.lastLogin.toDate();
      } else {
        date = new Date(user.lastLogin);
      }
      return (now - date.getTime()) <= (30 * 24 * 60 * 60 * 1000);
    });
  } else if (filter === '7') {
    filteredUsers = newTablesUsers.filter(user => {
      if (!user.lastLogin) return false;
      let date;
      if (user.lastLogin.seconds) {
        date = new Date(user.lastLogin.seconds * 1000);
      } else if (user.lastLogin.toDate) {
        date = user.lastLogin.toDate();
      } else {
        date = new Date(user.lastLogin);
      }
      return (now - date.getTime()) <= (7 * 24 * 60 * 60 * 1000);
    });
  } else if (filter === '1') {
    filteredUsers = newTablesUsers.filter(user => {
      if (!user.lastLogin) return false;
      let date;
      if (user.lastLogin.seconds) {
        date = new Date(user.lastLogin.seconds * 1000);
      } else if (user.lastLogin.toDate) {
        date = user.lastLogin.toDate();
      } else {
        date = new Date(user.lastLogin);
      }
      return (now - date.getTime()) <= (24 * 60 * 60 * 1000);
    });
  }
  
  // Atualizar APENAS a tabela de usuários ativos (NÃO a de permissões)
  renderActiveUsersTable(filteredUsers);
  updateActiveUsersStats(filteredUsers);
  
  // NÃO atualizar a tabela de Usuários & Permissões - ela deve sempre mostrar todos os usuários
}

function updateActiveUsersStats(users) {
  const total = users.length;
  const active = users.filter(user => {
    if (!user.lastLogin) return false;
    let date;
    if (user.lastLogin.seconds) {
      date = new Date(user.lastLogin.seconds * 1000);
    } else if (user.lastLogin.toDate) {
      date = user.lastLogin.toDate();
    } else {
      date = new Date(user.lastLogin);
    }
    return (Date.now() - date.getTime()) <= (30 * 24 * 60 * 60 * 1000);
  }).length;
  const inactive = total - active;
  
  const totalEl = document.getElementById('totalUsers');
  const activeEl = document.getElementById('activeUsers');
  const inactiveEl = document.getElementById('inactiveUsers');
  
  if (totalEl) totalEl.textContent = total;
  if (activeEl) activeEl.textContent = active;
  if (inactiveEl) inactiveEl.textContent = inactive;
}
// Expor funções globalmente
window.loadUsers = loadUsers;
window.loadUsersForTables = loadUsersForTables;
window.updateUserRole = updateUserRole;
window.filterActiveUsers = filterActiveUsers;

// ==================== FUNÇÕES SEPARADAS PARA CARD DE PERMISSÕES ====================

// Variáveis separadas para o card de permissões
let permissionsUsersData = [];
let permissionsCurrentPage = 1;
const permissionsPerPage = 10;

// Filter state for Usuários & Permissões
window._permFilter = { search: '', role: '' };

function getPermissionsDisplayData() {
  const { search, role } = window._permFilter;
  if (!search && !role) return permissionsUsersData;
  const q = search.toLowerCase();
  return permissionsUsersData.filter(u => {
    const matchRole   = !role || (u.role || '').toLowerCase() === role;
    const matchSearch = !q ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.displayName || '').toLowerCase().includes(q);
    return matchRole && matchSearch;
  });
}

window.setPermissionsRoleFilter = function(role, btn) {
  window._permFilter.role = role;
  permissionsCurrentPage = 1;
  document.querySelectorAll('.perm-role-btn').forEach(b => {
    b.className = b.className.replace('bg-blue-600 text-white', 'bg-gray-200 text-gray-700');
    if (!b.className.includes('hover:bg-gray-300')) b.className += ' hover:bg-gray-300';
  });
  if (btn) {
    btn.className = btn.className.replace('bg-gray-200 text-gray-700', 'bg-blue-600 text-white');
    btn.className = btn.className.replace(' hover:bg-gray-300', '');
  }
  renderPermissionsTable();
  updatePermissionsPagination();
};

window.filterPermissionsTable = function() {
  const input = document.getElementById('permissionsSearchInput');
  window._permFilter.search = input ? input.value.trim() : '';
  permissionsCurrentPage = 1;
  renderPermissionsTable();
  updatePermissionsPagination();
};

// Carregar usuários especificamente para o card de permissões
async function loadPermissionsUsers(sharedSnapshot = null) {
  try {
    
    const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    
    const usersRef = collection(window.firebaseDb, 'users');
    const snapshot = sharedSnapshot || await getDocs(usersRef);
    
    permissionsUsersData = [];
    snapshot.forEach(doc => {
      const userData = doc.data();
      permissionsUsersData.push({
        id: doc.id,
        email: userData.email || 'N/A',
        displayName: userData.displayName || userData.name || 'N/A',
        role: userData.role || 'user',
        lastLogin: userData.lastLoginAt ? userData.lastLoginAt.toDate() : null
      });
    });
    
    
    renderPermissionsTable();
    updatePermissionsPagination();
  } catch (error) {
    console.error('❌ Erro ao carregar usuários para permissões:', error);
  }
}

// Renderizar tabela de permissões
function renderPermissionsTable() {
  const tbody = document.getElementById('permissionsTableBody');
  if (!tbody) {
    
    return;
  }
  
  const displayData = getPermissionsDisplayData();
  if (displayData.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-6 text-center text-gray-500">Nenhum usuário encontrado</td>
      </tr>
    `;
    return;
  }
  
  const startIndex = (permissionsCurrentPage - 1) * permissionsPerPage;
  const endIndex = startIndex + permissionsPerPage;
  const usersPage = displayData.slice(startIndex, endIndex);
  
  // Verificar se o usuário atual pode editar e quais cargos pode atribuir
  const roleFromWindow = (window.adminRoleLower || '').toLowerCase();
  const roleFromSession = (getCurrentAdminRole() || '').toLowerCase();
  const currentUserRole = normalizePermissionsRole(roleFromWindow || roleFromSession);
  
  const canEdit = ['ceo', 'gerente'].includes(currentUserRole); // CEO e Gerente podem editar
  
  // Função para gerar opções de cargo baseado na permissão do usuário
  function getRoleOptions(userRole) {
    const allRoles = [
      { value: 'user', label: 'Usuário' },
      { value: 'vendedor', label: 'Vendedor' },
      { value: 'gerente', label: 'Gerente' },
      { value: 'design', label: 'Design' },
      { value: 'streamer', label: 'Streamer' },
      { value: 'admin', label: 'Admin' },
      { value: 'socio', label: 'Sócio' },
      { value: 'ceo', label: 'Ceo' }
    ];
    
    if (currentUserRole === 'ceo') {
      // CEO pode atribuir qualquer cargo
      return allRoles.map(role => 
        `<option value="${role.value}" ${normalizePermissionsRole(userRole) === role.value ? 'selected' : ''}>${role.label}</option>`
      ).join('');
    } else if (currentUserRole === 'socio') {
      // Sócio vê todos os cargos mas não pode editar (somente leitura)
      return allRoles.map(role => 
        `<option value="${role.value}" ${normalizePermissionsRole(userRole) === role.value ? 'selected' : ''}>${role.label}</option>`
      ).join('');
    } else if (currentUserRole === 'gerente') {
      // Gerente pode administrar somente contas comuns, com estes cargos.
      if (!canManagerEditPermissionsTarget(userRole)) {
        return '<option value="" selected>Sem permissão</option>';
      }
      return allRoles
        .filter(role => MANAGER_PERMISSION_ASSIGNABLE_ROLES.includes(role.value))
        .map(role =>
          `<option value="${role.value}" ${normalizePermissionsRole(userRole) === role.value ? 'selected' : ''}>${role.label}</option>`
        ).join('');
    } else {
      // Outros não podem atribuir nenhum cargo
      return allRoles
        .filter(role => role.value === normalizePermissionsRole(userRole)) // Apenas o cargo atual
        .map(role => 
          `<option value="${role.value}" selected>${role.label}</option>`
        ).join('');
    }
  }
  
  tbody.innerHTML = usersPage.map(user => {
    const canEditUser = canEdit &&
      (currentUserRole !== 'gerente' || canManagerEditPermissionsTarget(user.role));
    return `
      <tr class="border-b border-gray-100 hover:bg-gray-50">
        <td class="py-3 px-2 text-gray-700 font-medium">${user.displayName}</td>
        <td class="py-3 px-2 text-gray-600">${user.email}</td>
        <td class="py-3 px-2">
          <span class="px-2 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">${getRoleDisplayName(user.role)}</span>
        </td>
        <td class="py-3 px-2">
          <select class="w-full text-xs border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  data-user-id="${user.id}" data-current-role="${user.role}" ${!canEditUser ? 'disabled' : ''}>
            ${getRoleOptions(user.role)}
          </select>
        </td>
        <td class="py-3 px-2">
          ${canEditUser ? `
            <button onclick="updatePermissionsUserRole('${user.id}')"
                    class="px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 transition-colors focus:ring-2 focus:ring-blue-500 focus:ring-offset-1">
              Salvar
            </button>
          ` : currentUserRole === 'gerente' ? `
            <span class="px-3 py-1 bg-gray-300 text-gray-600 rounded text-xs font-medium cursor-not-allowed">
              Cargo protegido
            </span>
          ` : currentUserRole === 'socio' ? `
            <span class="px-3 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium cursor-not-allowed">
              Sócio - Somente Leitura
            </span>
          ` : `
            <span class="px-3 py-1 bg-gray-300 text-gray-600 rounded text-xs font-medium cursor-not-allowed">
              Somente Leitura
            </span>
          `}
        </td>
      </tr>
    `;
  }).join('');
}

// Função para obter nome de exibição da função
function getRoleDisplayName(role) {
  const roleNames = {
    'user': 'Usuário',
    'vendedor': 'Vendedor',
    'gerente': 'Gerente',
    'design': 'Design',
    'streamer': 'Streamer',
    'admin': 'Admin',
    'socio': 'Sócio',
    'ceo': 'Ceo'
  };
  return roleNames[role] || role;
}

// Atualizar função do usuário (específico para permissões)
async function updatePermissionsUserRole(userId) {
  try {
    const selectElement = document.querySelector(`select[data-user-id="${userId}"]`);
    if (!selectElement) {
      console.error('❌ Select element não encontrado para o usuário:', userId);
      return;
    }
    
    const newRole = selectElement.value;
    const currentRole = selectElement.getAttribute('data-current-role');
    const targetUser = permissionsUsersData.find(user => user.id === userId);
    const currentAdminRole = normalizePermissionsRole(getCurrentAdminRole());

    if (!newRole || normalizePermissionsRole(newRole) === normalizePermissionsRole(currentRole)) return;
    
    // Verificar se o usuário atual tem permissão para atribuir este cargo
    if (!canAssignRole(newRole) ||
        (currentAdminRole === 'gerente' && !canManagerEditPermissionsTarget(targetUser?.role))) {
      alert('❌ Você não tem permissão para atribuir este cargo.');
      selectElement.value = normalizePermissionsRole(currentRole);
      return;
    }

    const button = selectElement.parentElement.nextElementSibling.querySelector('button');
    if (button) {
      button.disabled = true;
      button.textContent = 'Salvando...';
    }

    // Atualizar no Firestore
    const { updateDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const userRef = doc(window.firebaseDb, 'users', userId);
    await updateDoc(userRef, { role: newRole });
    
    if (targetUser) {
      targetUser.role = newRole;
      selectElement.setAttribute('data-current-role', newRole);
      const roleBadge = selectElement.closest('tr')?.querySelector('td:nth-child(3) span');
      if (roleBadge) roleBadge.textContent = getRoleDisplayName(newRole);
    }

    // Falha no registro de auditoria não deve marcar uma alteração já salva como falha.
    try {
      if (targetUser) {
        await logAdminAction('change_role', `Alterou cargo de ${targetUser.email} para ${getRoleDisplayName(newRole)}`);
      }
    } catch (logError) {
      console.error('Falha ao registrar a alteração de cargo:', logError);
    }

    // Mostrar feedback visual
    if (button) {
      button.disabled = false;
      button.textContent = 'Salvo!';
      button.className = 'px-3 py-1 bg-green-600 text-white rounded text-xs font-medium transition-colors';
      setTimeout(() => {
        button.textContent = 'Salvar';
        button.className = 'px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 transition-colors focus:ring-2 focus:ring-blue-500 focus:ring-offset-1';
      }, 2000);
    }
    
  } catch (error) {
    console.error('❌ Erro ao atualizar função do usuário:', error);
    alert('Erro ao atualizar função do usuário');
    
    // Reverter mudança local em caso de erro
    const selectElement = document.querySelector(`select[data-user-id="${userId}"]`);
    if (selectElement) {
      selectElement.value = normalizePermissionsRole(selectElement.getAttribute('data-current-role'));
      const button = selectElement.parentElement.nextElementSibling.querySelector('button');
      if (button) {
        button.disabled = false;
        button.textContent = 'Salvar';
      }
    }
    loadPermissionsUsers();
  }
}

// Atualizar paginação do card de permissões
function updatePermissionsPagination() {
  const displayData = getPermissionsDisplayData();
  const totalPages = Math.ceil(displayData.length / permissionsPerPage);
  const paginationContainer = document.getElementById('permissionsPagination');
  const countElement = document.getElementById('permissionsUsersCount');
  
  if (countElement) {
    const total = permissionsUsersData.length;
    const showing = displayData.length;
    countElement.textContent = showing < total
      ? `${showing} de ${total} usuários`
      : `${total} usuários`;
  }
  
  if (!paginationContainer || totalPages <= 1) {
    if (paginationContainer) paginationContainer.innerHTML = '';
    return;
  }
  
  let paginationHTML = '';
  
  // Botão anterior
  if (permissionsCurrentPage > 1) {
    paginationHTML += `<button onclick="changePermissionsPage(${permissionsCurrentPage - 1})" class="px-2 py-1 text-xs border rounded hover:bg-gray-50">‹</button>`;
  }
  
  // Páginas
  for (let i = 1; i <= totalPages; i++) {
    if (i === permissionsCurrentPage) {
      paginationHTML += `<button class="px-2 py-1 text-xs bg-blue-600 text-white rounded">${i}</button>`;
    } else {
      paginationHTML += `<button onclick="changePermissionsPage(${i})" class="px-2 py-1 text-xs border rounded hover:bg-gray-50">${i}</button>`;
    }
  }
  
  // Botão próximo
  if (permissionsCurrentPage < totalPages) {
    paginationHTML += `<button onclick="changePermissionsPage(${permissionsCurrentPage + 1})" class="px-2 py-1 text-xs border rounded hover:bg-gray-50">›</button>`;
  }
  
  paginationContainer.innerHTML = paginationHTML;
}

// Mudar página do card de permissões
function changePermissionsPage(page) {
  permissionsCurrentPage = page;
  renderPermissionsTable();
  updatePermissionsPagination();
}

// ==================== GERENCIAMENTO DE TOKENS ====================

// Variáveis para tokens
let tokensUsersData = [];
let tokensFilteredData = [];
let tokensCurrentPage = 1;
const tokensPerPage = 5;

// Carregar usuários para gerenciamento de tokens
async function loadTokensUsers(sharedSnapshot = null) {
  try {
    
    const { collection, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const usersCol = collection(window.firebaseDb, 'users');
    const snapUsers = sharedSnapshot || await getDocsFromServer(usersCol);
    
    tokensUsersData = [];
    snapUsers.forEach(doc => {
      const data = doc.data();
      tokensUsersData.push({
        id: doc.id,
        email: data.email || 'N/A',
        role: data.role || 'Usuário',
        tokens: data.tokens || 0
      });
    });
    
    // Ordenar por quantidade de tokens (maior para menor)
    tokensUsersData.sort((a, b) => {
      const tokensA = Number(a.tokens || 0);
      const tokensB = Number(b.tokens || 0);
      return tokensB - tokensA; // Decrescente
    });
    
    
    tokensFilteredData = [...tokensUsersData]; // Inicializar dados filtrados (já ordenado)
    renderTokensTable();
    updateTokensPagination();
  } catch (error) {
    console.error('❌ Erro ao carregar usuários para tokens:', error);
  }
}
// Renderizar tabela de tokens
function renderTokensTable() {
  const tbody = document.getElementById('tokensTableBody');
  if (!tbody) return;
  
  const startIndex = (tokensCurrentPage - 1) * tokensPerPage;
  const endIndex = startIndex + tokensPerPage;
  const usersPage = tokensFilteredData.slice(startIndex, endIndex);
  
  // Verificar se o usuário atual pode gerenciar tokens
  const currentUserRole = (window.adminRoleLower || '').toLowerCase();
  const canManageTokens = ['ceo', 'gerente'].includes(currentUserRole);
  
  tbody.innerHTML = usersPage.map(user => `
    <tr class="border-b border-gray-100">
      <td class="py-3 px-2">
        <div class="font-medium text-gray-900">${user.email}</div>
      </td>
      <td class="py-3 px-2">
        <span class="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">${getRoleDisplayName(user.role)}</span>
      </td>
      <td class="py-3 px-2">
        <span class="font-bold text-blue-600">${user.tokens}</span>
      </td>
      <td class="py-3 px-2">
        ${canManageTokens ? `
          <div class="flex gap-1">
            <button onclick="addTokens('${user.id}', '${user.email}')" 
                    class="px-2 py-1 bg-green-600 text-white rounded text-xs hover:bg-green-700">
              + Adicionar
            </button>
            <button onclick="removeTokens('${user.id}', '${user.email}')" 
                    class="px-2 py-1 bg-red-600 text-white rounded text-xs hover:bg-red-700">
              - Remover
            </button>
          </div>
        ` : `
          <span class="px-2 py-1 bg-gray-300 text-gray-600 rounded text-xs cursor-not-allowed">
            Somente Leitura
          </span>
        `}
      </td>
    </tr>
  `).join('');
  
  // Atualizar contador
  const countElement = document.getElementById('tokensUsersCount');
  if (countElement) {
    const totalUsers = tokensUsersData.length;
    const filteredUsers = tokensFilteredData.length;
    if (filteredUsers === totalUsers) {
      countElement.textContent = `${totalUsers} usuários`;
    } else {
      countElement.textContent = `${filteredUsers} de ${totalUsers} usuários`;
    }
  }
}

// Adicionar tokens
async function addTokens(userId, userEmail) {
  const amount = prompt(`Quantos tokens adicionar para ${userEmail}?`);
  if (!amount || isNaN(amount) || amount <= 0) {
    alert('Por favor, insira um número válido maior que zero.');
    return;
  }
  
  try {
    const { doc, updateDoc, increment } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const userRef = doc(window.firebaseDb, 'users', userId);
    await updateDoc(userRef, {
      tokens: increment(parseInt(amount))
    });
    
    // Log da ação
    await logAdminAction('add_tokens', `Adicionou ${amount} tokens para ${userEmail}`);
    
    alert(`✅ ${amount} tokens adicionados para ${userEmail}`);
    loadTokensUsers(); // Recarregar dados
  } catch (error) {
    console.error('❌ Erro ao adicionar tokens:', error);
    alert('❌ Erro ao adicionar tokens. Tente novamente.');
  }
}

// Remover tokens
async function removeTokens(userId, userEmail) {
  const amount = prompt(`Quantos tokens remover de ${userEmail}?`);
  if (!amount || isNaN(amount) || amount <= 0) {
    alert('Por favor, insira um número válido maior que zero.');
    return;
  }
  
  try {
    const { doc, updateDoc, increment } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const userRef = doc(window.firebaseDb, 'users', userId);
    await updateDoc(userRef, {
      tokens: increment(-parseInt(amount))
    });
    
    // Log da ação
    await logAdminAction('remove_tokens', `Removeu ${amount} tokens de ${userEmail}`);
    
    alert(`✅ ${amount} tokens removidos de ${userEmail}`);
    loadTokensUsers(); // Recarregar dados
  } catch (error) {
    console.error('❌ Erro ao remover tokens:', error);
    alert('❌ Erro ao remover tokens. Tente novamente.');
  }
}

// Paginação de tokens
function updateTokensPagination() {
  const totalPages = Math.ceil(tokensFilteredData.length / tokensPerPage);
  const paginationContainer = document.getElementById('tokensPagination');
  if (!paginationContainer) return;
  
  if (totalPages <= 1) {
    paginationContainer.innerHTML = '';
    return;
  }
  
  let paginationHTML = '';
  
  // Botão anterior
  if (tokensCurrentPage > 1) {
    paginationHTML += `<button onclick="changeTokensPage(${tokensCurrentPage - 1})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">‹</button>`;
  }
  
  // Páginas
  for (let i = 1; i <= totalPages; i++) {
    if (i === tokensCurrentPage) {
      paginationHTML += `<button class="px-2 py-1 text-xs bg-blue-600 text-white rounded">${i}</button>`;
    } else {
      paginationHTML += `<button onclick="changeTokensPage(${i})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">${i}</button>`;
    }
  }
  
  // Botão próximo
  if (tokensCurrentPage < totalPages) {
    paginationHTML += `<button onclick="changeTokensPage(${tokensCurrentPage + 1})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">›</button>`;
  }
  
  paginationContainer.innerHTML = paginationHTML;
}

function changeTokensPage(page) {
  const totalPages = Math.ceil(tokensFilteredData.length / tokensPerPage);
  
  // Validar página
  if (page < 1) {
    tokensCurrentPage = 1;
  } else if (page > totalPages) {
    tokensCurrentPage = totalPages;
  } else {
    tokensCurrentPage = page;
  }
  
  renderTokensTable();
  updateTokensPagination();
}

// Filtrar usuários de tokens
function filterTokensUsers() {
  const searchInput = document.getElementById('tokensSearchInput');
  if (!searchInput) return;
  
  const searchTerm = searchInput.value.toLowerCase().trim();
  
  if (searchTerm === '') {
    tokensFilteredData = [...tokensUsersData]; // Já está ordenado
  } else {
    tokensFilteredData = tokensUsersData.filter(user => 
      user.email.toLowerCase().includes(searchTerm) ||
      user.role.toLowerCase().includes(searchTerm) ||
      getRoleDisplayName(user.role).toLowerCase().includes(searchTerm)
    );
    // Manter ordenação por tokens após filtrar
    tokensFilteredData.sort((a, b) => {
      const tokensA = Number(a.tokens || 0);
      const tokensB = Number(b.tokens || 0);
      return tokensB - tokensA; // Decrescente
    });
  }
  
  tokensCurrentPage = 1; // Reset para primeira página
  renderTokensTable();
  updateTokensPagination();
}

// ==================== SISTEMA DE CUPONS ====================

// Variáveis globais para cupons
let couponsData = [];
let couponUsageData = [];
let filteredCouponUsageData = [];
let couponUsageFilters = { period: '7d', context: 'all', couponCode: 'all', productName: '' };
let _couponUsageUnsubscribe = null;
let _couponUsageGeneration = 0;

function couponUsageIsVisible() {
    return document.visibilityState !== 'hidden'
        && !!window.firebaseAuth?.currentUser
        && window.adminDataReady
        && window._activeAdminSection === 'sectionCouponUsage'
        && !document.getElementById('dashboard')?.classList.contains('hidden')
        && !!document.getElementById('page-financeiro')
        && !document.getElementById('page-financeiro').classList.contains('hidden');
}
function stopCouponUsage() {
    _couponUsageGeneration++;
    if (_couponUsageUnsubscribe) _couponUsageUnsubscribe();
    _couponUsageUnsubscribe = null;
}
function syncCouponUsageVisibility() {
    if (!couponUsageIsVisible()) stopCouponUsage();
}
document.addEventListener('visibilitychange', syncCouponUsageVisibility);
window.addEventListener('admin:pagechange', syncCouponUsageVisibility);
window.addEventListener('admin:sectionchange', syncCouponUsageVisibility);

// Carregar cupons
async function loadCoupons() {
    try {
        
        const { collection, getDocs, orderBy, query } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const couponsRef = collection(window.firebaseDb, 'coupons');
        const q = query(couponsRef, orderBy('createdAt', 'desc'));
        const snapshot = await getDocs(q);
        
        couponsData = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            couponsData.push({
                id: doc.id,
                ...data,
                createdAt: data.createdAt?.toDate() || new Date(),
                expirationDate: data.expirationDate?.toDate() || null
            });
        });
        
        
        // Garantir que afiliados estejam carregados antes de renderizar
        if (affiliatesData.length === 0) {
            try {
                await loadAffiliates();
            } catch (err) {
                console.warn('⚠️ Erro ao carregar afiliados antes de renderizar cupons:', err);
            }
        }
        renderCouponsTable();
        populateCouponCodeFilter();
    } catch (error) {
        console.error('❌ Erro ao carregar cupons:', error);
        const tbody = document.getElementById('couponsTableBody');
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="py-6 text-center text-red-500">Erro ao carregar cupons</td>
                </tr>
            `;
        }
    }
}

// Renderizar tabela de cupons
function renderCouponsTable() {
    const tbody = document.getElementById('couponsTableBody');
    const countElement = document.getElementById('activeCouponsCount');
    
    if (!tbody) return;
    
    if (couponsData.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="py-6 text-center text-gray-500">Nenhum cupom encontrado</td>
            </tr>
        `;
        if (countElement) countElement.textContent = '0 cupons';
        return;
    }
    
    if (countElement) countElement.textContent = `${couponsData.length} cupons`;
    
    tbody.innerHTML = couponsData.map(coupon => {
        const isExpired = coupon.expirationDate && coupon.expirationDate < new Date();
        const isActive = coupon.isActive && !isExpired;
        
        const discountText = coupon.discountType === 'percentage' 
            ? `${coupon.discountValue}%` 
            : `R$ ${coupon.discountValue.toFixed(2)}`;
        
        const usageTypeText = {
            'both': 'Eventos + Loja',
            'events': 'Apenas Eventos',
            'store': 'Apenas Loja'
        }[coupon.usageType] || 'N/A';
        
        const statusBadge = isActive 
            ? '<span class="px-2 py-1 bg-green-100 text-green-800 rounded text-xs">Ativo</span>'
            : '<span class="px-2 py-1 bg-red-100 text-red-800 rounded text-xs">Inativo</span>';
        
        // Buscar nome do afiliado se houver
        let affiliateName = null;
        if (coupon.affiliateId) {
            const affiliate = affiliatesData.find(a => a.id === coupon.affiliateId);
            if (affiliate) {
                affiliateName = affiliate.name || affiliate.email?.split('@')[0] || 'Afiliado';
            } else {
                // Se não encontrou, pode ser que o ID seja o email ou outro formato
                const affiliateByEmail = affiliatesData.find(a => a.email === coupon.affiliateId);
                if (affiliateByEmail) {
                    affiliateName = affiliateByEmail.name || affiliateByEmail.email?.split('@')[0] || 'Afiliado';
                } else {
                    console.warn('⚠️ Afiliado não encontrado para cupom:', coupon.code, 'affiliateId:', coupon.affiliateId);
                }
            }
        }
        
        return `
            <tr class="border-b border-gray-100 hover:bg-gray-50">
                <td class="py-2 px-2">
                    <span class="font-mono text-xs bg-gray-100 px-2 py-1 rounded">${coupon.code}</span>
                </td>
                <td class="py-2 px-2 text-xs">${discountText}</td>
                <td class="py-2 px-2">
                    <span class="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">${usageTypeText}</span>
                </td>
                <td class="py-2 px-2 text-xs">
                    ${affiliateName ? `<span class="text-xs bg-purple-100 text-purple-800 px-2 py-1 rounded" title="Vincular a: ${affiliateName}">👤 ${affiliateName}</span>` : '<span class="text-xs text-gray-400">-</span>'}
                </td>
                <td class="py-2 px-2">${statusBadge}</td>
                <td class="py-2 px-2">
                    <div class="flex gap-1">
                        <button onclick="editCoupon('${coupon.id}')" 
                                class="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200">
                            Editar
                        </button>
                        <button onclick="toggleCouponStatus('${coupon.id}', ${!isActive})" 
                                class="px-2 py-1 text-xs rounded ${isActive ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}">
                            ${isActive ? 'Desativar' : 'Ativar'}
                        </button>
                        <button onclick="deleteCoupon('${coupon.id}')" 
                                class="px-2 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200">
                            Excluir
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// Carregar histórico de uso de cupons
async function loadCouponUsage() {
    // Cancelar listener anterior se existir
    stopCouponUsage();
    if (!couponUsageIsVisible()) return;
    const generation = _couponUsageGeneration;
    const uid = window.firebaseAuth.currentUser.uid;
    try {
        const { collection, query, onSnapshot } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        if (generation !== _couponUsageGeneration || !couponUsageIsVisible() || uid !== window.firebaseAuth.currentUser?.uid) return;
        const usageRef = collection(window.firebaseDb, 'couponUsage');
        const q = query(usageRef);

        _couponUsageUnsubscribe = onSnapshot(q, (snapshot) => {
            if (generation !== _couponUsageGeneration || uid !== window.firebaseAuth.currentUser?.uid || !couponUsageIsVisible()) return;
            couponUsageData = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                couponUsageData.push({
                    id: doc.id,
                    ...data,
                    usedAt: data.usedAt?.toDate?.() || (data.usedAt ? new Date(data.usedAt) : new Date())
                });
            });
            // Ordenar localmente do mais recente
            couponUsageData.sort((a, b) => b.usedAt - a.usedAt);
            filteredCouponUsageData = [...couponUsageData];
            populateCouponCodeFilter();
            applyCouponUsageFilters();
        }, (error) => {
            console.error('❌ Erro no listener de cupons:', error);
            const tbody = document.getElementById('couponUsageTableBody');
            if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-red-500">Erro ao carregar histórico</td></tr>';
        });
    } catch (error) {
        console.error('❌ Erro ao iniciar listener de cupons:', error);
        const tbody = document.getElementById('couponUsageTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-red-500">Erro ao carregar histórico</td></tr>';
    }
}

// Popular select de cupons no filtro (mantido por compatibilidade, não exibe mais)
function populateCouponCodeFilter() {
    const sel = document.getElementById('couponUsageCodeSelect');
    if (!sel) return;
    // Coletar códigos únicos da lista de cupons cadastrados + dos registros já carregados
    const codes = new Set();
    couponsData.forEach(c => { if (c.code) codes.add(c.code.toUpperCase()); });
    couponUsageData.forEach(u => { if (u.couponCode) codes.add(u.couponCode.toUpperCase()); });
    const current = sel.value;
    sel.innerHTML = '<option value="all">— Todos —</option>';
    [...codes].sort().forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        if (code === current) opt.selected = true;
        sel.appendChild(opt);
    });
}
// Renderizar gráficos circulares por cupom (com retry se Chart.js ainda não carregou)
function renderCouponCharts(data, _retryCount) {
    if (typeof Chart === 'undefined') {
        const attempt = (_retryCount || 0) + 1;
        if (attempt <= 20) {
            setTimeout(() => renderCouponCharts(data, attempt), 500);
        }
        return;
    }
    const area = document.getElementById('couponChartsArea');
    if (!area) return;

    // Destruir gráficos anteriores
    area.querySelectorAll('canvas').forEach(c => {
        if (window.Chart) { const ch = window.Chart.getChart(c); if (ch) ch.destroy(); }
    });

    // Agrupar por cupom → evento/produto (a partir dos usos)
    const byCoupon = {};
    (data || []).forEach(u => {
        const code = u.couponCode || u.coupon_code || u.code || u.couponId || 'N/A';
        if (!byCoupon[code]) byCoupon[code] = {};
        const label = (u.productName || u.product_name || u.eventName || u.event_name || u.productId || 'Outro').slice(0, 28);
        byCoupon[code][label] = (byCoupon[code][label] || 0) + 1;
    });

    // Incluir TODOS os cupons definidos em couponsData (mesmo sem usos)
    if (Array.isArray(couponsData)) {
        couponsData.forEach(c => {
            const code = c.code || c.id;
            if (code && !byCoupon[code]) byCoupon[code] = {};
        });
    }

    const codes = Object.keys(byCoupon).sort();
    if (codes.length === 0) { area.innerHTML = ''; return; }

    const COLORS = ['#6366f1','#f59e0b','#10b981','#ef4444','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f97316','#06b6d4'];

    area.innerHTML = `
        <div class="border border-indigo-100 rounded-xl p-4 bg-gradient-to-br from-indigo-50 to-white mb-2">
            <h4 class="text-xs font-semibold text-gray-700 mb-4 flex items-center gap-2">
                <i class="fas fa-chart-pie text-indigo-500"></i>
                Distribuição por Cupom nos Eventos/Produtos Ativos
            </h4>
            <div class="flex flex-wrap gap-8 justify-center" id="couponChartsGrid"></div>
        </div>`;

    const grid = document.getElementById('couponChartsGrid');
    codes.forEach(code => {
        const eventData = byCoupon[code];
        const labels = Object.keys(eventData);
        const values = labels.map(l => eventData[l]);
        const total = values.reduce((a, b) => a + b, 0);

        const wrapper = document.createElement('div');
        wrapper.className = 'flex flex-col items-center gap-1';

        if (total === 0) {
            // Cupom sem usos: exibe badge "sem usos"
            wrapper.innerHTML = `
                <span class="bg-indigo-100 border border-indigo-300 font-mono font-bold text-indigo-700 text-xs px-3 py-1 rounded-full">${escapeAdminHtml(code)}</span>
                <div style="width:190px;height:190px" class="flex flex-col items-center justify-center bg-gray-50 border-2 border-dashed border-gray-200 rounded-xl">
                    <i class="fas fa-tag text-gray-300 text-3xl mb-2"></i>
                    <span class="text-xs text-gray-400 font-medium">Sem usos</span>
                </div>
                <span class="text-xs text-gray-400 font-medium">0 uso(s)</span>`;
            grid.appendChild(wrapper);
            return;
        }

        const safeId = `cc_${code.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}`;
        wrapper.innerHTML = `
            <span class="bg-indigo-100 border border-indigo-300 font-mono font-bold text-indigo-700 text-xs px-3 py-1 rounded-full">${escapeAdminHtml(code)}</span>
            <canvas id="${safeId}" width="190" height="190"></canvas>
            <span class="text-xs text-gray-500 font-medium">${total} uso(s)</span>`;
        grid.appendChild(wrapper);

        if (typeof Chart === 'undefined') return;
        const canvas = document.getElementById(safeId);
        if (!canvas) return;
        new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: labels.map((l, i) => `${l} — ${((values[i]/total)*100).toFixed(0)}%`),
                datasets: [{ data: values, backgroundColor: COLORS.slice(0, labels.length), borderWidth: 2, borderColor: '#fff' }]
            },
            options: {
                responsive: false, cutout: '52%',
                plugins: {
                    legend: { position: 'bottom', labels: { font: { size: 9 }, boxWidth: 10, padding: 5 } },
                    tooltip: { callbacks: { label: ctx => ` ${ctx.label}` } }
                }
            }
        });
    });
}

// Renderizar tabela de uso de cupons (paginada, 7 colunas)
function renderCouponUsageTable() {
    const tbody = document.getElementById('couponUsageTableBody');
    const countEl = document.getElementById('couponUsageCount');
    const showingEl = document.getElementById('couponTableShowing');
    const totalEl = document.getElementById('couponTableTotal');

    if (!tbody) return;
    const data = Array.isArray(filteredCouponUsageData) ? filteredCouponUsageData : couponUsageData;

    if (countEl) countEl.textContent = `${data.length} usos`;
    if (totalEl) totalEl.textContent = data.length;

    if (data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-gray-500">Nenhum uso de cupom encontrado</td></tr>';
        if (showingEl) showingEl.textContent = '0';
        updateCouponStats([]);
        return;
    }

    const pageSizeEl = document.getElementById('couponUsagePageSize');
    const pageSize = parseInt(pageSizeEl?.value || '25');
    const displayData = pageSize > 0 ? data.slice(0, pageSize) : data;
    if (showingEl) showingEl.textContent = displayData.length;

    tbody.innerHTML = displayData.map(usage => {
        const orderValue = usage.orderValue || 0;
        const discountAmount = usage.discountAmount || 0;
        const finalValue = usage.finalValue ?? (orderValue - discountAmount);
        const discountPct = usage.discountPercentage || (orderValue > 0 ? ((discountAmount / orderValue) * 100).toFixed(1) : '0.0');
        const couponCode = usage.couponCode || usage.coupon_code || usage.code || usage.couponId || 'N/A';
        const productName = usage.productName || usage.product_name || usage.eventName || usage.event_name || usage.productId || usage.itemName || 'N/A';
        const customerName = usage.customerName || usage.customer_name || usage.userName || 'N/A';
        const customerEmail = usage.customerEmail || usage.customer_email || usage.email || '';
        const ctxBadge = usage.context === 'events'
            ? '<span class="ml-1 text-[9px] bg-purple-100 text-purple-600 px-1 py-0.5 rounded">evento</span>'
            : usage.context === 'store'
            ? '<span class="ml-1 text-[9px] bg-blue-100 text-blue-600 px-1 py-0.5 rounded">loja</span>'
            : '';
        return `<tr class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-2 px-2 text-xs whitespace-nowrap">${usage.usedAt ? formatDateTime(usage.usedAt) : 'N/A'}</td>
            <td class="py-2 px-2"><span class="font-mono text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded font-semibold">${escapeAdminHtml(couponCode)}</span>${ctxBadge}</td>
            <td class="py-2 px-2 text-xs">
                <div class="font-medium">${escapeAdminHtml(customerName.split(' ')[0])}</div>
                <div class="text-gray-400 text-xs">${customerEmail ? customerEmail.split('@')[0] : ''}</div>
            </td>
            <td class="py-2 px-2 text-xs max-w-[180px]">
                <div class="font-medium truncate" title="${escapeAdminHtml(productName)}">${escapeAdminHtml(productName)}</div>
            </td>
            <td class="py-2 px-2 text-xs">R$ ${orderValue.toFixed(2).replace('.',',')}</td>
            <td class="py-2 px-2 text-xs font-medium text-green-700">-R$ ${discountAmount.toFixed(2).replace('.',',')} <span class="text-gray-400 font-normal">(${discountPct}%)</span></td>
            <td class="py-2 px-2 text-xs font-bold text-gray-800">R$ ${finalValue.toFixed(2).replace('.',',')}</td>
        </tr>`;
    }).join('');
}

// Atualizar estatísticas de cupons
function updateCouponStats(data) {
    const total = data.length;
    const totalDiscount = data.reduce((sum, u) => sum + (u.discountAmount || 0), 0);
    const totalRevenue = data.reduce((sum, u) => sum + (u.finalValue || u.orderValue - (u.discountAmount || 0)), 0);
    const averageTicket = total > 0 ? totalRevenue / total : 0;
    
    const statsTotal = document.getElementById('couponStatsTotal');
    const statsDiscount = document.getElementById('couponStatsDiscount');
    const statsRevenue = document.getElementById('couponStatsRevenue');
    const statsAverage = document.getElementById('couponStatsAverage');
    
    if (statsTotal) statsTotal.textContent = total.toLocaleString('pt-BR');
    if (statsDiscount) statsDiscount.textContent = `R$ ${totalDiscount.toFixed(2).replace('.', ',')}`;
    if (statsRevenue) statsRevenue.textContent = `R$ ${totalRevenue.toFixed(2).replace('.', ',')}`;
    if (statsAverage) statsAverage.textContent = `R$ ${averageTicket.toFixed(2).replace('.', ',')}`;
}

// Aplicar filtros de período, contexto e busca ao histórico de cupons
function applyCouponUsageFilters() {
    try {
        // Ler valores dos controles HTML
        const period  = document.getElementById('couponUsagePeriod')?.value      || couponUsageFilters.period  || '7d';
        const context = document.getElementById('couponUsageContext')?.value     || couponUsageFilters.context || 'all';
        const search  = (document.getElementById('couponUsageSearch')?.value     || '').toLowerCase().trim();
        const selectedCode = (document.getElementById('couponUsageCodeSelect')?.value || 'all');

        // Sincronizar objeto de filtros
        couponUsageFilters.period  = period;
        couponUsageFilters.context = context;

        // Atualizar label do botão Zerar conforme seleção
        const btnZerar = document.querySelector('[onclick="zerarComissoes()"]');
        if (btnZerar) {
            btnZerar.innerHTML = selectedCode === 'all'
                ? '<i class="fas fa-eraser mr-1"></i>Zerar comissões'
                : `<i class="fas fa-eraser mr-1"></i>Zerar: ${selectedCode}`;
        }

        const now = new Date();
        let fromDate = null;
        switch (period) {
            case '1d':  fromDate = new Date(now.getTime() -  1 * 24 * 60 * 60 * 1000); break;
            case '7d':  fromDate = new Date(now.getTime() -  7 * 24 * 60 * 60 * 1000); break;
            case '15d': fromDate = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000); break;
            case '30d': fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); break;
            case 'all': default: fromDate = null; break;
        }

        filteredCouponUsageData = couponUsageData.filter(u => {
            // Filtro por período
            let usedAt = u.usedAt instanceof Date ? u.usedAt
                : (u.usedAt?.toDate ? u.usedAt.toDate() : new Date(u.usedAt));
            const inPeriod = fromDate ? (usedAt >= fromDate && usedAt <= now) : true;

            // Filtro por contexto
            const ctx = (u.context || '').toLowerCase();
            const inContext = context === 'all' ? true : ctx === context;

            // Filtro por cupom específico (select)
            const inCoupon = selectedCode === 'all'
                ? true
                : (u.couponCode || '').toUpperCase() === selectedCode.toUpperCase();

            // Busca de texto: produto ou cliente
            const searchMatch = !search ||
                (u.couponCode || '').toLowerCase().includes(search) ||
                (u.productName || '').toLowerCase().includes(search) ||
                (u.productId || '').toLowerCase().includes(search) ||
                (u.customerName || '').toLowerCase().includes(search);

            return inPeriod && inContext && inCoupon && searchMatch;
        });

        updateCouponStats(filteredCouponUsageData);
        renderCouponCharts(filteredCouponUsageData);
        renderCouponUsageTable();
    } catch (e) {
        console.error('❌ Erro ao aplicar filtros de cupons:', e);
        filteredCouponUsageData = couponUsageData.slice();
        updateCouponStats(filteredCouponUsageData);
        renderCouponCharts(filteredCouponUsageData);
        renderCouponUsageTable();
    }
    renderAffiliateRanking(filteredCouponUsageData.length > 0 ? filteredCouponUsageData : couponUsageData);
}

// ===== RANKING DE AFILIADOS =====
function renderAffiliateRanking(data) {
    const container = document.getElementById('affiliateRankingContainer');
    const cardsEl = document.getElementById('affiliateRankingCards');
    if (!container || !cardsEl) return;

    // Agrupar por afiliado usando couponUsageData
    const map = {};
    (data || []).forEach(u => {
        const affId = u.affiliateId || u.affiliateName || null;
        if (!affId) return;
        if (!map[affId]) {
            map[affId] = { id: affId, name: null, conversions: 0, commission: 0, discount: 0 };
        }
        map[affId].conversions++;
        map[affId].commission += (u.commissionAmount || 0);
        map[affId].discount   += (u.discountAmount  || 0);
        // Tentar pegar nome legível
        if (!map[affId].name) {
            const aff = (typeof affiliatesData !== 'undefined' ? affiliatesData : []).find(a => a.id === affId || a.email === affId);
            map[affId].name = aff ? (aff.name || aff.email?.split('@')[0] || affId) : (u.affiliateName || affId);
        }
    });

    const ranked = Object.values(map).sort((a, b) => b.conversions - a.conversions);

    if (ranked.length === 0) {
        container.classList.add('hidden');
        return;
    }
    container.classList.remove('hidden');

    const medals = ['🥇','🥈','🥉'];
    const colors = [
        'border-yellow-300 bg-yellow-50',
        'border-gray-300 bg-gray-50',
        'border-orange-200 bg-orange-50'
    ];

    cardsEl.innerHTML = ranked.map((aff, i) => {
        const medal  = medals[i] || `#${i+1}`;
        const color  = colors[i] || 'border-gray-200 bg-white';
        const barPct = ranked[0].conversions > 0 ? Math.round((aff.conversions / ranked[0].conversions) * 100) : 0;
        return `
        <div class="border ${color} rounded-xl p-3 flex flex-col gap-1">
            <div class="flex items-center justify-between">
                <span class="text-lg">${medal}</span>
                <span class="text-xs font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">${aff.conversions} uso${aff.conversions !== 1 ? 's' : ''}</span>
            </div>
            <p class="text-xs font-bold text-gray-800 truncate" title="${aff.name}">${aff.name}</p>
            <div class="w-full bg-gray-200 rounded-full h-1.5 mt-1">
                <div class="bg-purple-500 h-1.5 rounded-full" style="width:${barPct}%"></div>
            </div>
            <div class="flex justify-between mt-1">
                <span class="text-xs text-gray-500">Comissão</span>
                <span class="text-xs font-semibold text-green-700">R$ ${aff.commission.toFixed(2).replace('.',',')}</span>
            </div>
        </div>`;
    }).join('');
}
window.renderAffiliateRanking = renderAffiliateRanking;

// ===== ZERAR COMISSÕES (global ou por cupom selecionado) =====
async function zerarComissoes() {
    const selectedCode = (document.getElementById('couponUsageCodeSelect')?.value || 'all').trim();
    const isSingle = selectedCode !== 'all';

    const msg = isSingle
        ? `⚠️ Isso vai apagar TODOS os registros de uso do cupom "${selectedCode}" e zerar suas comissões.\n\nEssa ação não pode ser desfeita. Confirmar?`
        : '⚠️ Isso vai apagar TODO o histórico de uso de cupons e zerar comissões de todos os afiliados.\n\nEssa ação não pode ser desfeita. Confirmar?';
    if (!confirm(msg)) return;

    try {
        const { collection, getDocs, query, where, writeBatch } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        let total = 0;

        if (isSingle) {
            // 1. Apagar apenas registros do cupom selecionado
            const q = query(collection(db, 'couponUsage'), where('couponCode', '==', selectedCode));
            const snap = await getDocs(q);
            if (!snap.empty) {
                const batch = writeBatch(db);
                snap.forEach(d => { batch.delete(d.ref); total++; });
                await batch.commit();
            }

            // 2. Zerar commissionAmount em affiliate_sales deste cupom
            const salesQ = query(collection(db, 'affiliate_sales'), where('couponCode', '==', selectedCode));
            const salesSnap = await getDocs(salesQ);
            if (!salesSnap.empty) {
                const batch2 = writeBatch(db);
                salesSnap.forEach(d => { batch2.update(d.ref, { commissionAmount: 0, status: 'zeroed' }); });
                await batch2.commit();
            }

            showToast('success', `Cupom "${selectedCode}" zerado! ${total} registros removidos.`, 'Concluído');
            // Remover do array local sem recarregar tudo
            couponUsageData = couponUsageData.filter(u => (u.couponCode || '').toUpperCase() !== selectedCode.toUpperCase());
        } else {
            // Zerar tudo
            const snap = await getDocs(collection(db, 'couponUsage'));
            if (!snap.empty) {
                const batch = writeBatch(db);
                snap.forEach(d => { batch.delete(d.ref); total++; });
                await batch.commit();
            }
            const salesSnap = await getDocs(collection(db, 'affiliate_sales'));
            if (!salesSnap.empty) {
                const batch2 = writeBatch(db);
                salesSnap.forEach(d => { batch2.update(d.ref, { commissionAmount: 0, status: 'zeroed' }); });
                await batch2.commit();
            }
            showToast('success', `Comissões zeradas! ${total} registros de uso de cupons removidos.`, 'Concluído');
            couponUsageData = [];
        }

        // A manutenção de comissões também precisa atualizar os históricos já abertos.
        affiliateSalesData.forEach(sale => {
            if (!isSingle || sale.couponCode === selectedCode) {
                sale.commissionAmount = 0;
                sale.status = 'zeroed';
            }
        });
        renderAffiliateSalesTable();
        filterAffiliatesTable();
        updateAffiliateStats();
        filteredCouponUsageData = [];
        renderCouponUsageTable();
        renderAffiliateRanking([]);
    } catch (err) {
        console.error('Erro ao zerar comissões:', err);
        showToast('error', 'Erro ao zerar: ' + (err.message || err), 'Erro');
    }
}
window.zerarComissoes = zerarComissoes;

// Exportar dados de uso de cupons
function exportCouponUsageData() {
    try {
        const data = filteredCouponUsageData.length > 0 ? filteredCouponUsageData : couponUsageData;
        
        if (data.length === 0) {
            alert('Nenhum dado para exportar');
            return;
        }
        
        // Criar CSV
        const headers = ['Data/Hora', 'Código Cupom', 'Cliente', 'Email', 'Produto', 'Valor Original', 'Desconto (%)', 'Valor Desconto', 'Valor Final'];
        const rows = data.map(u => {
            const orderValue = u.orderValue || 0;
            const discountAmount = u.discountAmount || 0;
            const finalValue = u.finalValue || (orderValue - discountAmount);
            const discountPercentage = u.discountPercentage || (orderValue > 0 ? ((discountAmount / orderValue) * 100).toFixed(2) : '0.00');
            const productName = u.productName || u.productId || 'N/A';
            const date = u.usedAt ? formatDateTime(u.usedAt) : 'N/A';
            
            return [
                date,
                u.couponCode || 'N/A',
                u.customerName || 'N/A',
                u.customerEmail || 'N/A',
                productName,
                orderValue.toFixed(2),
                discountPercentage,
                discountAmount.toFixed(2),
                finalValue.toFixed(2)
            ];
        });
        
        const csvContent = [
            headers.join(','),
            ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
        ].join('\n');
        
        // Download
        const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', `cupons_uso_${new Date().toISOString().split('T')[0]}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        
    } catch (error) {
        console.error('❌ Erro ao exportar dados:', error);
        alert('Erro ao exportar dados: ' + error.message);
    }
}

// Abrir modal de criação de cupom
async function openCreateCouponModal() {
    const modal = document.getElementById('createCouponModal');
    if (modal) {
        modal.classList.remove('hidden');
        // Limpar formulário
        const form = document.getElementById('createCouponForm');
        if (form) form.reset();
        
        // Popular select de afiliados (agora é async)
        await populateCouponAffiliateSelect();
    }
}

// Popular select de afiliados no modal de cupom
async function populateCouponAffiliateSelect() {
    const select = document.getElementById('couponAffiliateId');
    if (!select) return;
    
    // Limpar opções existentes (exceto a primeira)
    select.innerHTML = '<option value="">Carregando afiliados...</option>';
    
    // Se affiliatesData estiver vazio, carregar afiliados primeiro
    if (!affiliatesData || affiliatesData.length === 0) {
        try {
            await loadAffiliates();
        } catch (error) {
            console.error('Erro ao carregar afiliados:', error);
            select.innerHTML = '<option value="">Erro ao carregar afiliados</option>';
            return;
        }
    }
    
    // Limpar e adicionar opção padrão
    select.innerHTML = '<option value="">Nenhum afiliado</option>';
    
    // Adicionar afiliados ativos
    const activeAffiliates = affiliatesData.filter(a => a.affiliateStatus === 'active');
    
    if (activeAffiliates.length === 0) {
        select.innerHTML = '<option value="">Nenhum afiliado ativo</option>';
        return;
    }
    
    activeAffiliates.forEach(affiliate => {
        const option = document.createElement('option');
        option.value = affiliate.id;
        option.textContent = `${affiliate.name} (${affiliate.email})`;
        select.appendChild(option);
    });
}

// Fechar modal de criação/edição de cupom
function closeCreateCouponModal() {
    const modal = document.getElementById('createCouponModal');
    if (modal) {
        modal.classList.add('hidden');
        // Limpar ID de edição
        const editIdInput = document.getElementById('couponEditId');
        if (editIdInput) editIdInput.value = '';
        // Resetar título do modal
        const modalTitle = modal.querySelector('h3');
        if (modalTitle) modalTitle.textContent = 'Criar Novo Cupom';
        // Resetar botão de submit
        const submitBtn = document.querySelector('#createCouponForm button[type="submit"]');
        if (submitBtn) submitBtn.textContent = 'Criar Cupom';
    }
}

// Editar cupom existente
async function editCoupon(couponId) {
    try {
        const coupon = couponsData.find(c => c.id === couponId);
        if (!coupon) {
            alert('Cupom não encontrado');
            return;
        }
        
        // Abrir modal
        const modal = document.getElementById('createCouponModal');
        if (!modal) {
            alert('Modal não encontrado');
            return;
        }
        
        modal.classList.remove('hidden');
        
        // Mudar título do modal
        const modalTitle = modal.querySelector('h3');
        if (modalTitle) modalTitle.textContent = 'Editar Cupom';
        
        // Popular select de afiliados (agora é async)
        await populateCouponAffiliateSelect();
        
        // Preencher formulário com dados do cupom
        document.getElementById('couponCode').value = coupon.code || '';
        document.getElementById('discountType').value = coupon.discountType || 'percentage';
        document.getElementById('discountValue').value = coupon.discountValue || 0;
        
        // Data de expiração
        if (coupon.expirationDate) {
            const expDate = coupon.expirationDate.toDate ? coupon.expirationDate.toDate() : new Date(coupon.expirationDate);
            const dateStr = expDate.toISOString().split('T')[0];
            document.getElementById('expirationDate').value = dateStr;
        } else {
            document.getElementById('expirationDate').value = '';
        }
        
        document.getElementById('couponUsageType').value = coupon.usageType || 'both';
        
        // Selecionar afiliado se houver
        if (coupon.affiliateId) {
            const affiliateSelect = document.getElementById('couponAffiliateId');
            if (affiliateSelect) {
                affiliateSelect.value = coupon.affiliateId;
            }
        }
        
        // Adicionar campo hidden com ID do cupom sendo editado
        let editIdInput = document.getElementById('couponEditId');
        if (!editIdInput) {
            editIdInput = document.createElement('input');
            editIdInput.type = 'hidden';
            editIdInput.id = 'couponEditId';
            document.getElementById('createCouponForm').appendChild(editIdInput);
        }
        editIdInput.value = couponId;
        
        // Mudar texto do botão de submit
        const submitBtn = document.querySelector('#createCouponForm button[type="submit"]');
        if (submitBtn) submitBtn.textContent = 'Salvar Alterações';
        
    } catch (error) {
        console.error('Erro ao editar cupom:', error);
        alert('Erro ao carregar dados do cupom');
    }
}

// Criar ou atualizar cupom
async function createCoupon(event) {
    event.preventDefault();
    
    const editId = document.getElementById('couponEditId')?.value?.trim();
    const isEditing = !!editId;
    
    const affiliateIdValue = document.getElementById('couponAffiliateId')?.value?.trim() || null;
    
    const couponData = {
        code: document.getElementById('couponCode').value.toUpperCase().trim(),
        discountType: document.getElementById('discountType').value,
        discountValue: parseFloat(document.getElementById('discountValue').value),
        expirationDate: document.getElementById('expirationDate').value ? 
            new Date(document.getElementById('expirationDate').value) : null,
        usageType: document.getElementById('couponUsageType').value,
        specificEvents: [],
        affiliateId: affiliateIdValue || null // Vincular afiliado ao cupom
    };
    
    // Validações
    if (couponData.discountValue <= 0) {
        alert('O valor do desconto deve ser maior que zero');
        return;
    }
    
    if (couponData.discountType === 'percentage' && couponData.discountValue > 100) {
        alert('O desconto percentual não pode ser maior que 100%');
        return;
    }
    
    try {
        if (isEditing) {
            // Atualizar cupom existente
            
            
            const { doc, updateDoc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const couponRef = doc(window.firebaseDb, 'coupons', editId);
            const couponDoc = await getDoc(couponRef);
            
            if (!couponDoc.exists()) {
                alert('Cupom não encontrado');
                return;
            }
            
            const existingCoupon = couponDoc.data();
            
            // Verificar se o código mudou e se já existe outro cupom com esse código
            if (couponData.code !== existingCoupon.code) {
                const existingCouponWithCode = couponsData.find(c => c.code === couponData.code && c.id !== editId);
                if (existingCouponWithCode) {
                    alert('Já existe outro cupom com este código');
                    return;
                }
            }
            
            // Manter campos que não devem ser alterados
            couponData.isActive = existingCoupon.isActive;
            couponData.usageCount = existingCoupon.usageCount || 0;
            couponData.createdAt = existingCoupon.createdAt;
            couponData.createdBy = existingCoupon.createdBy;
            couponData.updatedAt = new Date();
            couponData.updatedBy = window.adminRoleLower || 'admin';
            
            await updateDoc(couponRef, couponData);
            
            
            // Log da ação
            await logAdminAction('update_coupon', `Atualizou cupom ${couponData.code} (${couponData.discountType === 'percentage' ? couponData.discountValue + '%' : 'R$ ' + couponData.discountValue})`);
            
            alert('Cupom atualizado com sucesso!');
        } else {           
            
            // Verificar se o código já existe
            const existingCoupon = couponsData.find(c => c.code === couponData.code);
            if (existingCoupon) {
                alert('Já existe um cupom com este código');
                return;
            }
            
            // Adicionar campos de criação
            couponData.isActive = true;
            couponData.usageCount = 0;
            couponData.createdAt = new Date();
            couponData.createdBy = window.adminRoleLower || 'admin';
            
            // Salvar no Firestore
            const { collection, addDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const docRef = await addDoc(collection(window.firebaseDb, 'coupons'), couponData);
            
            
            // Log da ação
            await logAdminAction('create_coupon', `Criou cupom ${couponData.code} (${couponData.discountType === 'percentage' ? couponData.discountValue + '%' : 'R$ ' + couponData.discountValue})`);
            
            alert('Cupom criado com sucesso!');
        }
        
        // Recarregar dados
        await loadCoupons();
        
        // Fechar modal
        closeCreateCouponModal();
        
    } catch (error) {
        console.error('❌ Erro ao salvar cupom:', error);
        alert('Erro ao salvar cupom: ' + error.message);
    }
}

// Alternar status do cupom
async function toggleCouponStatus(couponId, newStatus) {
    try {
        
        
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await updateDoc(doc(window.firebaseDb, 'coupons', couponId), {
            isActive: newStatus
        });
        
        // Log da ação
        const coupon = couponsData.find(c => c.id === couponId);
        await logAdminAction('toggle_coupon', `${newStatus ? 'Ativou' : 'Desativou'} cupom ${coupon?.code || couponId}`);
        
        // Recarregar dados
        await loadCoupons();
        
    } catch (error) {
        console.error('❌ Erro ao alterar status do cupom:', error);
        alert('Erro ao alterar status do cupom: ' + error.message);
    }
}

// Excluir cupom
async function deleteCoupon(couponId) {
    const coupon = couponsData.find(c => c.id === couponId);
    if (!coupon) return;
    
    if (!confirm(`Tem certeza que deseja excluir o cupom "${coupon.code}"?`)) {
        return;
    }
    
    try {
        
        
        const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await deleteDoc(doc(window.firebaseDb, 'coupons', couponId));
        
        // Log da ação
        await logAdminAction('delete_coupon', `Excluiu cupom ${coupon.code}`);
        
        // Recarregar dados
        await loadCoupons();
        
        alert('Cupom excluído com sucesso!');
        
    } catch (error) {
        console.error('❌ Erro ao excluir cupom:', error);
        alert('Erro ao excluir cupom: ' + error.message);
    }
}

// ==================== HISTÓRICO DO ADMIN ====================

// Variáveis para histórico
let adminHistoryData = [];
let adminHistoryFilteredData = [];
let adminHistoryCurrentPage = 1;
const adminHistoryPerPage = 5;

// Carregar histórico do admin
async function loadAdminHistory() {
  try {
    
    const { collection, getDocsFromServer, orderBy, limit, query } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const historyCol = collection(window.firebaseDb, 'adminHistory');
    const q = query(historyCol, orderBy('timestamp', 'desc'), limit(50));
    const snapHistory = await getDocsFromServer(q);
    
    adminHistoryData = [];
    snapHistory.forEach(doc => {
      const data = doc.data();
      adminHistoryData.push({
        id: doc.id,
        ...data
      });
    });
    
    
    adminHistoryFilteredData = [...adminHistoryData]; // Inicializar dados filtrados
    renderAdminHistoryTable();
    updateAdminHistoryPagination();
  } catch (error) {
    console.error('❌ Erro ao carregar histórico do admin:', error);
    // Se não conseguir carregar, mostrar mensagem na tabela
    const tbody = document.getElementById('adminHistoryTableBody');
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="py-6 text-center text-gray-500">
            Nenhum histórico encontrado. As ações aparecerão aqui conforme forem realizadas.
          </td>
        </tr>
      `;
    }
  }
}

// Renderizar tabela de histórico
function renderAdminHistoryTable() {
  const tbody = document.getElementById('adminHistoryTableBody');
  if (!tbody) return;
  
  const startIndex = (adminHistoryCurrentPage - 1) * adminHistoryPerPage;
  const endIndex = startIndex + adminHistoryPerPage;
  const historyPage = adminHistoryFilteredData.slice(startIndex, endIndex);
  
  tbody.innerHTML = historyPage.map(entry => `
    <tr class="border-b border-gray-100">
      <td class="py-3 px-2">
        <div class="text-xs text-gray-600">${formatDateTime(entry.timestamp)}</div>
      </td>
      <td class="py-3 px-2">
        <div class="space-y-1">
          <div class="font-medium text-xs text-gray-900">${entry.adminName || 'N/A'}</div>
        </div>
      </td>
      <td class="py-3 px-2">
        <span class="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">${getActionDisplayName(entry.action)}</span>
      </td>
      <td class="py-3 px-2">
        <div class="text-xs text-gray-600 max-w-[200px] truncate" title="${entry.details || ''}">${entry.details || 'N/A'}</div>
      </td>
    </tr>
  `).join('');
  
  // Atualizar contador
  const countElement = document.getElementById('adminHistoryCount');
  if (countElement) {
    const totalActions = adminHistoryData.length;
    const filteredActions = adminHistoryFilteredData.length;
    if (filteredActions === totalActions) {
      countElement.textContent = `${totalActions} ações`;
    } else {
      countElement.textContent = `${filteredActions} de ${totalActions} ações`;
    }
  }
}
// Log de ação do admin
async function logAdminAction(action, details) {
  try {
    
    const { collection, addDoc, serverTimestamp, doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const historyCol = collection(window.firebaseDb, 'adminHistory');
    
    // Coleta robusta dos dados do admin
    const sessionUser = JSON.parse(sessionStorage.getItem('adminSession') || '{}');
    const authUser = (window.firebaseAuth && window.firebaseAuth.currentUser) ? window.firebaseAuth.currentUser : {};
    const uid = sessionUser.uid || authUser?.uid || null;
    let adminEmail = sessionUser.email || authUser?.email || 'N/A';
    let adminRole = sessionUser.role || (window.adminRoleLower || '').toLowerCase() || 'N/A';
    
    
    
    // Buscar dados completos do usuário para obter o nome
    let adminName = 'N/A';
    if (uid) {
      try {
        
        const userRef = doc(window.firebaseDb, 'users', uid);
        const userSnap = await getDoc(userRef);
        
        
        if (userSnap.exists()) {
          const userData = userSnap.data();
          
          
          // Tentar diferentes campos para o nome
          if (userData.name && userData.name.trim() !== '') {
            adminName = userData.name;
          } else if (userData.displayName && userData.displayName.trim() !== '') {
            adminName = userData.displayName;
          } else if (userData.email) {
            // Usar parte do email antes do @ como nome
            adminName = userData.email.split('@')[0];
          } else {
            adminName = 'Usuário';
          }

          // Completar email/role se faltarem
          if (adminEmail === 'N/A' && userData.email) adminEmail = userData.email;
          if (!adminRole || adminRole === 'N/A') adminRole = (userData.role || '').toLowerCase() || 'N/A';
          
          
        } else {
          console.warn('⚠️ Documento do usuário não existe no Firebase');
          // Usar parte do email como nome
          if (adminEmail && adminEmail !== 'N/A') {
            adminName = adminEmail.split('@')[0];
          } else {
            adminName = 'Usuário';
          }
        }
      } catch (error) {
        console.warn('⚠️ Erro ao buscar nome do usuário:', error);
        // Usar parte do email como nome
        if (adminEmail && adminEmail !== 'N/A') {
          adminName = adminEmail.split('@')[0];
        } else {
          adminName = 'Usuário';
        }
      }
    } else {
      console.warn('⚠️ UID não encontrado na sessão');
      // Usar parte do email como nome
      if (adminEmail && adminEmail !== 'N/A') {
        adminName = adminEmail.split('@')[0];
      } else {
        adminName = 'Usuário';
      }
    }
    
    const logData = {
      action: action,
      details: details,
      adminName: adminName,
      timestamp: serverTimestamp()
    };
    
    
    
    await addDoc(historyCol, logData);
    
    
    // Recarregar histórico
    loadAdminHistory();
  } catch (error) {
    console.error('❌ Erro ao registrar ação do admin:', error);
    console.error('❌ Detalhes do erro:', error.message);
  }
}

// Obter nome de exibição da ação
function getActionDisplayName(action) {
  const actionNames = {
    'add_tokens': 'Adicionar Tokens',
    'remove_tokens': 'Remover Tokens',
    'change_role': 'Alterar Cargo',
    'login': 'Login',
    'logout': 'Logout',
    'export_data': 'Exportar Dados'
  };
  return actionNames[action] || action;
}

// Formatar data e hora
function formatDateTime(timestamp) {
  if (!timestamp) return 'N/A';
  
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// Paginação do histórico
function updateAdminHistoryPagination() {
  const totalPages = Math.ceil(adminHistoryFilteredData.length / adminHistoryPerPage);
  const paginationContainer = document.getElementById('adminHistoryPagination');
  if (!paginationContainer) return;
  
  if (totalPages <= 1) {
    paginationContainer.innerHTML = '';
    return;
  }
  
  let paginationHTML = '';
  
  // Botão anterior
  if (adminHistoryCurrentPage > 1) {
    paginationHTML += `<button onclick="changeAdminHistoryPage(${adminHistoryCurrentPage - 1})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">‹</button>`;
  }
  
  // Páginas
  for (let i = 1; i <= totalPages; i++) {
    if (i === adminHistoryCurrentPage) {
      paginationHTML += `<button class="px-2 py-1 text-xs bg-blue-600 text-white rounded">${i}</button>`;
    } else {
      paginationHTML += `<button onclick="changeAdminHistoryPage(${i})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">${i}</button>`;
    }
  }
  
  // Botão próximo
  if (adminHistoryCurrentPage < totalPages) {
    paginationHTML += `<button onclick="changeAdminHistoryPage(${adminHistoryCurrentPage + 1})" class="px-2 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300">›</button>`;
  }
  
  paginationContainer.innerHTML = paginationHTML;
}

function changeAdminHistoryPage(page) {
  adminHistoryCurrentPage = page;
  renderAdminHistoryTable();
  updateAdminHistoryPagination();
}

// Filtrar histórico do admin
function filterAdminHistory() {
  const searchInput = document.getElementById('historySearchInput');
  if (!searchInput) return;
  
  const searchTerm = searchInput.value.toLowerCase().trim();
  
  if (searchTerm === '') {
    adminHistoryFilteredData = [...adminHistoryData];
  } else {
    adminHistoryFilteredData = adminHistoryData.filter(entry => 
      (entry.adminEmail && entry.adminEmail.toLowerCase().includes(searchTerm)) ||
      (entry.adminName && entry.adminName.toLowerCase().includes(searchTerm)) ||
      (entry.action && entry.action.toLowerCase().includes(searchTerm)) ||
      (entry.details && entry.details.toLowerCase().includes(searchTerm)) ||
      (entry.adminRole && entry.adminRole.toLowerCase().includes(searchTerm)) ||
      (getActionDisplayName(entry.action) && getActionDisplayName(entry.action).toLowerCase().includes(searchTerm))
    );
  }
  
  adminHistoryCurrentPage = 1; // Reset para primeira página
  renderAdminHistoryTable();
  updateAdminHistoryPagination();
}

// Expor funções globalmente
window.loadPermissionsUsers = loadPermissionsUsers;
// window.listAllSalesItems removido
window.updatePermissionsUserRole = updatePermissionsUserRole;
window.changePermissionsPage = changePermissionsPage;
window.loadTokensUsers = loadTokensUsers;
window.addTokens = addTokens;
window.removeTokens = removeTokens;
window.changeTokensPage = changeTokensPage;
window.filterTokensUsers = filterTokensUsers;
window.loadAdminHistory = loadAdminHistory;
window.changeAdminHistoryPage = changeAdminHistoryPage;
window.filterAdminHistory = filterAdminHistory;

// Expor funções de cupons globalmente
window.loadCoupons = loadCoupons;
window.loadCouponUsage = loadCouponUsage;

// ==================== SISTEMA DE AFILIADOS - ADMIN ====================

// Variáveis globais para afiliados
const AFFILIATE_COMMISSION_PRODUCTS = [
    { id: 'imagens', label: 'Imagens Aéreas', suggestedRate: 20 },
    { id: 'planilhas', label: 'Planilhas de Análise', suggestedRate: 20 },
    { id: 'sensibilidades', label: 'Sensibilidades Pro', suggestedRate: 20 },
    { id: 'passe-booyah', label: 'Passe de Elite', suggestedRate: 10 }
];

function getAffiliateProductRateSummary(rates = {}) {
    return AFFILIATE_COMMISSION_PRODUCTS
        .filter(product => Object.prototype.hasOwnProperty.call(rates, product.id))
        .map(product => `${product.label}: ${Number(rates[product.id])}%`)
        .join(' · ');
}

function setAffiliateProductCommissionControls(rates = {}) {
    const hasOverrides = AFFILIATE_COMMISSION_PRODUCTS.some(product =>
        Object.prototype.hasOwnProperty.call(rates, product.id)
    );
    const details = document.getElementById('affiliateProductCommissionDetails');
    if (details) details.open = hasOverrides;

    AFFILIATE_COMMISSION_PRODUCTS.forEach(product => {
        const checkbox = document.querySelector(`[data-affiliate-product-id="${product.id}"]`);
        const input = document.querySelector(`[data-affiliate-product-rate="${product.id}"]`);
        if (!checkbox || !input) return;
        const enabled = Object.prototype.hasOwnProperty.call(rates, product.id);
        checkbox.checked = enabled;
        input.value = enabled ? String(rates[product.id]) : String(product.suggestedRate);
        input.disabled = !enabled;
        input.required = enabled;
    });
}

function toggleAffiliateProductCommission(checkbox) {
    const input = checkbox?.closest('[data-affiliate-commission-product]')?.querySelector('input[type="number"]');
    if (!input) return;
    input.disabled = !checkbox.checked;
    input.required = checkbox.checked;
}

window.toggleAffiliateProductCommission = toggleAffiliateProductCommission;

let affiliatesData = [];
let affiliateSalesData = [];
const affiliateSalesCache = new Map();
const affiliateSalesPending = new Map();
const ALL_AFFILIATE_SALES_KEY = '__all_affiliates__';
let affiliateSalesAllLoadError = false;
let affiliateSalesGeneration = 0;

function resetAffiliateSalesCache() {
    affiliateSalesGeneration++;
    affiliateSalesCache.clear();
    affiliateSalesPending.clear();
    affiliateSalesAllLoadError = false;
    affiliateSalesData = [];
    affiliatesData = [];
    const select = document.getElementById('affiliateSalesFilter');
    if (select) {
        select.innerHTML = '<option value="">Selecione um afiliado</option><option value="all">Todos os afiliados</option>';
        select.value = '';
    }
    const details = document.getElementById('affiliateDetailsOverlay');
    if (details) {
        details.style.display = 'none';
        details.innerHTML = '';
    }
    const table = document.getElementById('affiliatesTableBody');
    if (table) table.innerHTML = '';
    renderAffiliateSalesTable();
    updateAffiliateStats();
}

// Carregar afiliados
async function loadAffiliates() {
    try {
        
        const { collection, getDocs, query, where, orderBy } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        
        // Buscar usuários com role 'Afiliado'
        const usersRef = collection(window.firebaseDb, 'users');
        // Tentar com orderBy, se falhar, buscar sem orderBy
        let snapshot;
        try {
            const q = query(usersRef, where('role', '==', 'Afiliado'), orderBy('createdAt', 'desc'));
            snapshot = await getDocs(q);
        } catch (error) {
            // Se não houver índice, buscar sem orderBy
            console.warn('Índice não encontrado, buscando sem orderBy:', error);
            const q = query(usersRef, where('role', '==', 'Afiliado'));
            snapshot = await getDocs(q);
        }
        
        affiliatesData = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            // Tratar createdAt de forma segura (pode ser Timestamp, Date, string ou número)
            let createdAt = new Date();
            if (data.createdAt) {
                if (data.createdAt.toDate && typeof data.createdAt.toDate === 'function') {
                    // É um Timestamp do Firestore
                    createdAt = data.createdAt.toDate();
                } else if (data.createdAt instanceof Date) {
                    // Já é uma Date
                    createdAt = data.createdAt;
                } else if (typeof data.createdAt === 'string' || typeof data.createdAt === 'number') {
                    // É string ou número (timestamp)
                    createdAt = new Date(data.createdAt);
                }
            }
            
            affiliatesData.push({
                id: doc.id,
                email: data.email || '',
                name: data.name || data.displayName || data.email?.split('@')[0] || 'N/A',
                commissionRate: data.commissionRate ?? 10,
                commissionRateEvents: data.commissionRateEvents ?? data.commissionRate ?? 10,
                commissionRateProducts: data.commissionRateProducts ?? data.commissionRate ?? 10,
                commissionRatesByProduct: data.commissionRatesByProduct && typeof data.commissionRatesByProduct === 'object'
                    ? { ...data.commissionRatesByProduct }
                    : {},
                status: data.affiliateStatus || 'active',
                affiliateStatus: data.affiliateStatus || 'active',
                managerId: data.managerId || null,
                managerEmail: data.managerEmail || null,
                managerCommissionRate: data.managerCommissionRate != null ? data.managerCommissionRate : 10,
                createdAt: createdAt
            });
        });
        
        
        
        // Popular filtro de afiliados
        populateAffiliateFilter();
        renderAffiliateSalesTable();
        
        // Renderizar tabela
        renderAffiliatesTable();
        updateAffiliateStats();
        
        // Re-renderizar cupons para atualizar nomes de afiliados vinculados
        if (couponsData.length > 0) {
            renderCouponsTable();
        }
    } catch (error) {
        console.error('❌ Erro ao carregar afiliados:', error);
        const tbody = document.getElementById('affiliatesTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="8" class="py-6 text-center text-red-500">Erro ao carregar afiliados</td></tr>';
        }
    }
}

// Nunca consultar a coleção inteira: cada histórico é carregado sob demanda.
async function loadAffiliateSales(affiliateId, { force = false } = {}) {
    affiliateId = String(affiliateId || '').trim();
    const generation = affiliateSalesGeneration;
    const selectedId = () => document.getElementById('affiliateSalesFilter')?.value || '';
    const refresh = document.getElementById('affiliateSalesRefresh');
    if (!affiliateId) {
        renderAffiliateSalesTable();
        updateAffiliateStats();
        if (refresh) refresh.disabled = true;
        return [];
    }

    if (!force && affiliateSalesCache.has(affiliateId)) {
        renderAffiliateSalesTable();
        updateAffiliateStats();
        if (refresh) refresh.disabled = !selectedId() || affiliateSalesPending.has(selectedId());
        return affiliateSalesCache.get(affiliateId);
    }

    let request = affiliateSalesPending.get(affiliateId);
    if (!request) {
        request = (async () => {
            const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            if (generation !== affiliateSalesGeneration) return null;
            const snapshot = await getDocs(query(
                collection(window.firebaseDb, 'affiliate_sales'),
                where('affiliateId', '==', affiliateId)
            ));
            const sales = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                const value = data.createdAt;
                const createdAt = value?.toDate ? value.toDate()
                    : value instanceof Date ? value
                    : value ? new Date(value) : null;
                sales.push({ ...data, id: doc.id, createdAt });
            });
            if (generation !== affiliateSalesGeneration) return null;
            sales.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
            affiliateSalesCache.set(affiliateId, sales);
            affiliateSalesData = [...affiliateSalesCache.values()].flat();
            return sales;
        })();
        affiliateSalesPending.set(affiliateId, request);
    }
    if (selectedId() === affiliateId) {
        if (refresh) refresh.disabled = true;
        renderAffiliateSalesTable();
        updateAffiliateStats();
    }
    try {
        const sales = await request;
        if (generation !== affiliateSalesGeneration) return null;
        if (affiliateSalesPending.get(affiliateId) === request) affiliateSalesPending.delete(affiliateId);
        if (selectedId() === affiliateId) {
            renderAffiliateSalesTable();
            updateAffiliateStats();
        }
        filterAffiliatesTable();
        return sales;
    } catch (error) {
        if (generation !== affiliateSalesGeneration) return null;
        console.error('❌ Erro ao carregar vendas de afiliados:', error);
        if (selectedId() === affiliateId) {
            const results = document.getElementById('affiliateSalesResults');
            const count = document.getElementById('affiliateSalesCount');
            if (count) count.textContent = 'Falha ao atualizar as vendas';
            if (results) results.innerHTML = '<div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar as vendas. Clique em Atualizar vendas para tentar novamente.</div>';
        }
        return null;
    } finally {
        if (affiliateSalesPending.get(affiliateId) === request) affiliateSalesPending.delete(affiliateId);
        if (refresh && generation === affiliateSalesGeneration) refresh.disabled = !selectedId() || affiliateSalesPending.has(selectedId());
    }
}

async function loadAllAffiliateSales({ force = false } = {}) {
    const generation = affiliateSalesGeneration;
    const select = document.getElementById('affiliateSalesFilter');
    const refresh = document.getElementById('affiliateSalesRefresh');
    const existingRequest = affiliateSalesPending.get(ALL_AFFILIATE_SALES_KEY);
    if (existingRequest) return existingRequest;

    const affiliateIds = [...new Set(affiliatesData
        .map(affiliate => String(affiliate.id || '').trim())
        .filter(Boolean))];
    const affiliateIdsToLoad = force
        ? affiliateIds
        : affiliateIds.filter(affiliateId => !affiliateSalesCache.has(affiliateId));
    if (!affiliateIdsToLoad.length) {
        affiliateSalesAllLoadError = false;
        renderAffiliateSalesTable();
        updateAffiliateStats();
        if (refresh && select?.value === 'all') refresh.disabled = false;
        return true;
    }

    affiliateSalesAllLoadError = false;
    if (refresh && select?.value === 'all') refresh.disabled = true;
    const request = (async () => {
        const failedAffiliateIds = [];
        const batchSize = 5;
        for (let index = 0; index < affiliateIdsToLoad.length; index += batchSize) {
            const batch = affiliateIdsToLoad.slice(index, index + batchSize);
            const results = await Promise.all(batch.map(async affiliateId => ({
                affiliateId,
                sales: await loadAffiliateSales(affiliateId, { force }),
            })));
            if (generation !== affiliateSalesGeneration) return null;
            results.forEach(result => {
                if (!Array.isArray(result.sales)) failedAffiliateIds.push(result.affiliateId);
            });
        }
        return failedAffiliateIds;
    })();
    affiliateSalesPending.set(ALL_AFFILIATE_SALES_KEY, request);
    renderAffiliateSalesTable();

    try {
        const failedAffiliateIds = await request;
        if (generation !== affiliateSalesGeneration) return null;
        affiliateSalesAllLoadError = !Array.isArray(failedAffiliateIds) || failedAffiliateIds.length > 0;
        return !affiliateSalesAllLoadError;
    } finally {
        if (affiliateSalesPending.get(ALL_AFFILIATE_SALES_KEY) === request) {
            affiliateSalesPending.delete(ALL_AFFILIATE_SALES_KEY);
        }
        if (refresh && generation === affiliateSalesGeneration) {
            refresh.disabled = !select?.value || affiliateSalesPending.has(select.value);
        }
        if (select?.value === 'all' && generation === affiliateSalesGeneration) {
            renderAffiliateSalesTable();
            updateAffiliateStats();
        }
    }
}

// Popular filtro de afiliados
function populateAffiliateFilter() {
    const select = document.getElementById('affiliateSalesFilter');
    if (!select) return;

    const currentValue = select.value || '';
    select.innerHTML = '<option value="">Selecione um afiliado</option><option value="all">Todos os afiliados</option>';
    [...affiliatesData]
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'))
        .forEach(affiliate => {
        const option = document.createElement('option');
        option.value = affiliate.id;
        option.textContent = `${affiliate.name} (${affiliate.email})`;
        select.appendChild(option);
    });
    select.value = currentValue === 'all' || affiliatesData.some(affiliate => affiliate.id === currentValue)
        ? currentValue
        : '';
}

// Filtrar tabela de afiliados por busca individual
function filterAffiliatesTable() {
    const search = (document.getElementById('affiliateSearchInput')?.value || '').toLowerCase().trim();
    const statusFilter = document.getElementById('affiliateStatusFilter')?.value || 'all';

    const filtered = affiliatesData.filter(a => {
        const matchSearch = !search ||
            (a.name || '').toLowerCase().includes(search) ||
            (a.email || '').toLowerCase().includes(search);
        const matchStatus = statusFilter === 'all' || (a.status || 'active') === statusFilter;
        return matchSearch && matchStatus;
    });

    const tbody = document.getElementById('affiliatesTableBody');
    if (!tbody) return;
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-gray-500">Nenhum afiliado encontrado para "${search}"</td></tr>`;
        return;
    }
    renderAffiliatesRows(filtered, tbody);
}

// Renderizar tabela de afiliados
function renderAffiliatesTable() {
    const tbody = document.getElementById('affiliatesTableBody');
    if (!tbody) return;

    if (affiliatesData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="py-6 text-center text-gray-500">Nenhum afiliado encontrado</td></tr>';
        return;
    }
    renderAffiliatesRows(affiliatesData, tbody);
}

function renderAffiliatesRows(affiliatesList, tbody) {
    tbody.innerHTML = affiliatesList.map(affiliate => {
        // Não apresentar zero para históricos que ainda não foram consultados.
        const loaded = affiliateSalesCache.has(affiliate.id);
        const sales = affiliateSalesCache.get(affiliate.id) || [];
        const totalSales = sales.length;
        const totalCommission = sales.reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
        const pendingCommission = sales
            .filter(s => s.status === 'pending')
            .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
        
        const statusBadge = affiliate.status === 'active'
            ? '<span class="px-2 py-1 bg-green-100 text-green-800 rounded text-xs">Ativo</span>'
            : '<span class="px-2 py-1 bg-red-100 text-red-800 rounded text-xs">Inativo</span>';
        
        const managerBadge = affiliate.managerEmail
            ? `<div class="mt-1"><span class="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-xs">👔 ${affiliate.managerEmail.split('@')[0]} (${affiliate.managerCommissionRate ?? 10}%)</span></div>`
            : '';
        const productRateSummary = getAffiliateProductRateSummary(affiliate.commissionRatesByProduct);
        const baseProductRate = affiliate.commissionRateProducts ?? affiliate.commissionRate ?? 10;

        return `
            <tr class="border-b border-gray-100 hover:bg-gray-50">
                <td class="py-2 px-2 text-xs font-medium">${affiliate.name}</td>
                <td class="py-2 px-2 text-xs">
                    <div>${affiliate.email}</div>
                    ${managerBadge}
                </td>
                <td class="py-2 px-2 text-xs">
                    <div>Eventos: ${affiliate.commissionRateEvents ?? affiliate.commissionRate ?? 10}%</div>
                    <div class="text-gray-500">Produtos (padrão): ${baseProductRate}%</div>
                    ${productRateSummary ? `<div class="mt-1 text-gray-500">${productRateSummary}</div>` : ''}
                </td>
                <td class="py-2 px-2 text-xs">${loaded ? totalSales : '—'}</td>
                <td class="py-2 px-2 text-xs font-medium">${loaded ? `R$ ${totalCommission.toFixed(2)}` : '—'}</td>
                <td class="py-2 px-2 text-xs text-orange-600">${loaded ? `R$ ${pendingCommission.toFixed(2)}` : '—'}</td>
                <td class="py-2 px-2 text-xs">${statusBadge}</td>
                <td class="py-2 px-2 text-xs">
                    <div class="flex gap-1 flex-wrap">
                        <button onclick="editAffiliate('${affiliate.id}')" 
                                class="px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 text-xs">
                            Editar
                        </button>
                        <button onclick="viewAffiliateDetails('${affiliate.id}')" 
                                class="px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200 text-xs">
                            Detalhes
                        </button>
                        <button onclick="deleteAffiliate('${affiliate.id}', '${(affiliate.name || '').replace(/'/g, "\\'")}')" 
                                class="px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200 text-xs">
                            Excluir
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// Renderizar vendas do afiliado selecionado
function renderAffiliateSalesTable() {
    const results = document.getElementById('affiliateSalesResults');
    if (!results) return;

    const affiliateFilter = document.getElementById('affiliateSalesFilter')?.value || '';
    const statusFilter = document.getElementById('affiliateSalesStatusFilter')?.value || 'all';
    const search = String(document.getElementById('affiliateSalesSearch')?.value || '').trim().toLocaleLowerCase('pt-BR');
    const countEl = document.getElementById('affiliateSalesCount');
    const summary = document.getElementById('affiliateSalesSummary');
    const allSummary = document.getElementById('affiliateSalesAllSummary');
    const isAllAffiliates = affiliateFilter === 'all';
    const selectedAffiliate = affiliatesData.find(affiliate => affiliate.id === affiliateFilter);

    if (!affiliateFilter || (!isAllAffiliates && !selectedAffiliate)) {
        const refresh = document.getElementById('affiliateSalesRefresh');
        if (refresh) refresh.disabled = true;
        if (countEl) countEl.textContent = 'Selecione um afiliado';
        if (summary) summary.style.display = 'none';
        if (allSummary) allSummary.style.display = 'none';
        results.innerHTML = `<div class="rounded-xl border border-dashed border-gray-200 py-10 text-center">
            <div class="mb-2 text-2xl">👤</div>
            <p class="font-semibold text-gray-700">Escolha um afiliado</p>
            <p class="mt-1 text-sm text-gray-500">Selecione um afiliado ou “Todos os afiliados” para ver o resumo consolidado.</p>
        </div>`;
        return;
    }

    if (isAllAffiliates) {
        const allLoaded = affiliatesData.every(affiliate => affiliateSalesCache.has(affiliate.id));
        if (affiliateSalesPending.has(ALL_AFFILIATE_SALES_KEY)) {
            if (countEl) countEl.textContent = 'Carregando vendas de todos os afiliados…';
            if (summary) summary.style.display = 'none';
            if (allSummary) allSummary.style.display = 'none';
            results.innerHTML = '<div role="status" class="rounded-xl border border-gray-200 py-10 text-center text-sm text-gray-500">Consultando os históricos de cada afiliado…</div>';
            return;
        }
        if (affiliateSalesAllLoadError || !allLoaded) {
            if (countEl) countEl.textContent = 'Resumo geral incompleto';
            if (summary) summary.style.display = 'none';
            if (allSummary) allSummary.style.display = 'none';
            results.innerHTML = `<div class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                Não foi possível carregar todos os históricos; o resumo geral não será exibido com dados parciais.
                <span class="block mt-1">Clique em “Atualizar vendas” para tentar novamente.</span>
            </div>`;
            return;
        }
    } else {
        if (allSummary) allSummary.style.display = 'none';
        if (affiliateSalesPending.has(affiliateFilter)) {
            if (countEl) countEl.textContent = 'Carregando vendas do afiliado…';
            if (summary) summary.style.display = 'none';
            results.innerHTML = '<div role="status" class="rounded-xl border border-gray-200 py-10 text-center text-sm text-gray-500">Carregando somente as vendas deste afiliado…</div>';
            return;
        }
        if (!affiliateSalesCache.has(affiliateFilter)) {
            if (countEl) countEl.textContent = 'Vendas ainda não carregadas';
            if (summary) summary.style.display = 'none';
            results.innerHTML = '<div class="rounded-xl border border-gray-200 py-8 text-center text-sm text-gray-500">Clique em Atualizar vendas para carregar este afiliado.</div>';
            return;
        }
    }

    const salesForSelection = isAllAffiliates
        ? affiliatesData.flatMap(affiliate => affiliateSalesCache.get(affiliate.id) || [])
        : affiliateSalesCache.get(affiliateFilter) || [];
    const affiliatesById = new Map(affiliatesData.map(affiliate => [affiliate.id, affiliate]));
    const filteredSales = salesForSelection
        .filter(sale => statusFilter === 'all' || sale.status === statusFilter)
        .filter(sale => !search || [
            sale.customerName, sale.customerEmail, sale.productName, sale.productId,
            ...(isAllAffiliates ? [affiliatesById.get(sale.affiliateId)?.name, affiliatesById.get(sale.affiliateId)?.email] : []),
        ].some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(search)))
        .sort((a, b) => {
            const toMillis = value => {
                if (value?.toDate) return value.toDate().getTime();
                const date = value instanceof Date ? value : new Date(value || 0);
                return Number.isFinite(date.getTime()) ? date.getTime() : 0;
            };
            return toMillis(b.createdAt) - toMillis(a.createdAt);
        });

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
    const money = value => `R$ ${Number(value || 0).toFixed(2).replace('.', ',')}`;
    const formatDate = value => {
        if (!value) return 'Data não informada';
        try {
            const date = value?.toDate ? value.toDate() : value instanceof Date ? value : new Date(value || 0);
            return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data não informada';
        } catch (_) { return 'Data não informada'; }
    };

    if (isAllAffiliates) {
        const uniqueOrders = new Map();
        salesForSelection.forEach(sale => {
            const orderKey = String(sale.orderId || sale.externalReference || sale.id);
            const existing = uniqueOrders.get(orderKey);
            if (!existing || (existing.type === 'manager_commission' && sale.type === 'affiliate')) {
                uniqueOrders.set(orderKey, sale);
            }
        });
        const paidRevenue = [...uniqueOrders.values()]
            .reduce((sum, sale) => sum + Number(sale.saleValue || 0), 0);
        const pendingCommission = salesForSelection
            .filter(sale => sale.status === 'pending')
            .reduce((sum, sale) => sum + Number(sale.commissionAmount || 0), 0);
        const paidCommission = salesForSelection
            .filter(sale => sale.status === 'paid')
            .reduce((sum, sale) => sum + Number(sale.commissionAmount || 0), 0);
        if (summary) summary.style.display = 'none';
        if (allSummary) allSummary.style.display = 'grid';
        const setSummaryValue = (id, value) => {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        };
        setSummaryValue('affiliateSalesAllAffiliateCount', String(affiliatesData.length));
        setSummaryValue('affiliateSalesAllOrderCount', String(uniqueOrders.size));
        setSummaryValue('affiliateSalesAllRevenue', money(paidRevenue));
        setSummaryValue('affiliateSalesAllPendingCommission', money(pendingCommission));
        setSummaryValue('affiliateSalesAllPaidCommission', money(paidCommission));
        if (countEl) countEl.textContent = `${filteredSales.length} registros de comissão de todos os afiliados`;
    } else {
        const totalSalesValue = filteredSales.reduce((sum, sale) => sum + Number(sale.saleValue || 0), 0);
        const totalCommission = filteredSales.reduce((sum, sale) => sum + Number(sale.commissionAmount || 0), 0);
        const summaryCount = document.getElementById('affiliateSalesSummaryCount');
        const summaryValue = document.getElementById('affiliateSalesSummaryValue');
        const summaryCommission = document.getElementById('affiliateSalesSummaryCommission');
        if (countEl) countEl.textContent = `${filteredSales.length} ${filteredSales.length === 1 ? 'venda' : 'vendas'} de ${selectedAffiliate.name}`;
        if (summary) summary.style.display = 'grid';
        if (allSummary) allSummary.style.display = 'none';
        if (summaryCount) summaryCount.textContent = String(filteredSales.length);
        if (summaryValue) summaryValue.textContent = money(totalSalesValue);
        if (summaryCommission) summaryCommission.textContent = money(totalCommission);
    }

    if (!filteredSales.length) {
        results.innerHTML = `<div class="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-500">
            ${search ? 'Nenhuma venda corresponde à busca.' : isAllAffiliates ? 'Nenhuma venda encontrada com o status selecionado.' : 'Nenhuma venda encontrada para este afiliado com o status selecionado.'}
        </div>`;
        return;
    }

    results.innerHTML = filteredSales.map(sale => {
        const saleStatus = String(sale.status || '').toLowerCase();
        const statusLabel = saleStatus === 'paid' ? 'Paga' : saleStatus === 'pending' ? 'Pendente' : (sale.status || 'Sem status');
        const saleAffiliate = affiliatesById.get(sale.affiliateId);
        const statusBadge = saleStatus === 'paid'
            ? '<span class="rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">Paga</span>'
            : saleStatus === 'pending'
                ? '<span class="rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-semibold text-yellow-800">Pendente</span>'
                : `<span class="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">${escapeHtml(statusLabel)}</span>`;

        return `
            <article class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                        <h4 class="font-semibold text-gray-900">${escapeHtml(sale.customerName || sale.customerEmail || 'Cliente não informado')}</h4>
                        ${sale.customerName && sale.customerEmail ? `<p class="mt-0.5 truncate text-xs text-gray-500">${escapeHtml(sale.customerEmail)}</p>` : ''}
                        ${isAllAffiliates ? `<p class="mt-1 text-xs font-medium text-indigo-700">Afiliado: ${escapeHtml(saleAffiliate?.name || saleAffiliate?.email || 'Não identificado')}</p>` : ''}
                    </div>
                    <div class="flex items-center gap-2">
                        ${statusBadge}
                        ${sale.status === 'pending' ? `
                            <button onclick="approveAffiliateCommission('${escapeHtml(sale.id)}')"
                                class="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700">
                                Aprovar comissão
                            </button>
                        ` : ''}
                    </div>
                </div>
                <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 pt-3 text-xs text-gray-500">
                    <span>📅 ${escapeHtml(formatDate(sale.createdAt))}</span>
                    <span>${sale.saleType === 'event' ? '🎮 Evento' : '🛒 Produto'}: <strong class="font-medium text-gray-700">${escapeHtml(sale.productName || sale.productId || 'Não informado')}</strong></span>
                </div>
                <div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div class="rounded-lg bg-gray-50 p-3">
                        <span class="block text-xs text-gray-500">Valor da venda</span>
                        <strong class="mt-1 block text-sm text-gray-900">${escapeHtml(money(sale.saleValue))}</strong>
                    </div>
                    <div class="rounded-lg bg-gray-50 p-3">
                        <span class="block text-xs text-gray-500">Taxa de comissão</span>
                        <strong class="mt-1 block text-sm text-gray-900">${Number(sale.commissionRate || 0).toFixed(1)}%</strong>
                    </div>
                    <div class="col-span-2 rounded-lg bg-green-50 p-3 sm:col-span-1">
                        <span class="block text-xs text-green-700">Comissão</span>
                        <strong class="mt-1 block text-sm text-green-800">${escapeHtml(money(sale.commissionAmount))}</strong>
                    </div>
                </div>
            </article>
        `;
    }).join('');
}

// Atualizar estatísticas de afiliados
function updateAffiliateStats() {
    const totalAffiliates = affiliatesData.length;
    const selectedId = document.getElementById('affiliateSalesFilter')?.value || '';
    const loaded = affiliateSalesCache.has(selectedId);
    const sales = affiliateSalesCache.get(selectedId) || [];
    const totalSales = sales.length;
    const totalCommission = sales.reduce((sum, s) => sum + Number(s.commissionAmount || 0), 0);
    const pendingCommission = sales
        .filter(s => s.status === 'pending')
        .reduce((sum, s) => sum + Number(s.commissionAmount || 0), 0);
    
    const statsTotal = document.getElementById('affiliateStatsTotal');
    const statsSales = document.getElementById('affiliateStatsSales');
    const statsCommission = document.getElementById('affiliateStatsCommission');
    const statsPending = document.getElementById('affiliateStatsPending');
    
    if (statsTotal) statsTotal.textContent = totalAffiliates;
    if (statsSales) statsSales.textContent = loaded ? totalSales : '—';
    if (statsCommission) statsCommission.textContent = loaded ? `R$ ${totalCommission.toFixed(2).replace('.', ',')}` : '—';
    if (statsPending) statsPending.textContent = loaded ? `R$ ${pendingCommission.toFixed(2).replace('.', ',')}` : '—';
}

// Abrir modal de criação de afiliado
function openCreateAffiliateModal() {
    const modal = document.getElementById('createAffiliateModal');
    const title = document.getElementById('affiliateModalTitle');
    const form = document.getElementById('createAffiliateForm');
    const editId = document.getElementById('affiliateEditId');
    
    if (modal) {
        modal.classList.remove('hidden');
        if (title) title.textContent = 'Criar Novo Afiliado';
        if (form) form.reset();
        if (editId) editId.value = '';
        setAffiliateProductCommissionControls({});
    }
}

// Fechar modal de criação de afiliado
function closeCreateAffiliateModal() {
    const modal = document.getElementById('createAffiliateModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

// Mostrar/ocultar campo de comissão do gerente conforme e-mail preenchido
window.toggleManagerCommissionField = function() {
    const emailVal = (document.getElementById('affiliateManagerEmail')?.value || '').trim();
    const wrap = document.getElementById('affiliateManagerCommissionWrap');
    if (wrap) wrap.classList.toggle('hidden', !emailVal);
};

// Criar/editar afiliado
async function createOrUpdateAffiliate(event) {
    if (event) event.preventDefault();
    
    const email = document.getElementById('affiliateEmail')?.value?.trim();
    const commissionRateEvents = parseFloat(document.getElementById('affiliateCommissionRateEvents')?.value || 0);
    const commissionRateProducts = parseFloat(document.getElementById('affiliateCommissionRateProducts')?.value || 0);
    const status = document.getElementById('affiliateStatus')?.value || 'active';
    const editId = document.getElementById('affiliateEditId')?.value;
    const managerEmail = (document.getElementById('affiliateManagerEmail')?.value || '').trim().toLowerCase() || null;
    const managerCommissionRate = managerEmail ? parseFloat(document.getElementById('affiliateManagerCommissionRate')?.value || 10) : null;
    const existingAffiliate = affiliatesData.find(affiliate => affiliate.id === editId);
    const commissionRatesByProduct = { ...(existingAffiliate?.commissionRatesByProduct || {}) };

    for (const product of AFFILIATE_COMMISSION_PRODUCTS) {
        const checkbox = document.querySelector(`[data-affiliate-product-id="${product.id}"]`);
        const input = document.querySelector(`[data-affiliate-product-rate="${product.id}"]`);
        delete commissionRatesByProduct[product.id];
        if (!checkbox?.checked) continue;
        const rawRate = String(input?.value ?? '').trim();
        const rate = Number(rawRate);
        if (!rawRate || !Number.isFinite(rate) || rate < 0 || rate > 100) {
            showToast('error', `Informe uma comissão entre 0 e 100% para ${product.label}.`, 'Erro');
            return;
        }
        commissionRatesByProduct[product.id] = rate;
    }

    if (!email) {
        showToast('error', 'Email é obrigatório', 'Erro');
        return;
    }
    if (commissionRateEvents < 0 || commissionRateEvents > 100) {
        showToast('error', 'Percentual de comissão de eventos deve estar entre 0 e 100', 'Erro');
        return;
    }
    if (commissionRateProducts < 0 || commissionRateProducts > 100) {
        showToast('error', 'Percentual de comissão de produtos deve estar entre 0 e 100', 'Erro');
        return;
    }
    if (managerEmail && (managerCommissionRate < 0 || managerCommissionRate > 100)) {
        showToast('error', 'Comissão do gerente deve estar entre 0 e 100', 'Erro');
        return;
    }

    try {
        const { collection, query, where, getDocs, doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const usersRef = collection(window.firebaseDb, 'users');

        // Buscar usuário do afiliado pelo email
        const q = query(usersRef, where('email', '==', email));
        const snapshot = await getDocs(q);
        if (snapshot.empty) {
            showToast('error', 'Usuário não encontrado. O usuário deve estar cadastrado no sistema primeiro.', 'Erro');
            return;
        }
        const userDoc = snapshot.docs[0];
        const userId = userDoc.id;

        // Resolver UID do gerente pelo e-mail (se informado)
        let managerId = null;
        if (managerEmail) {
            try {
                const mqSnap = await getDocs(query(usersRef, where('email', '==', managerEmail)));
                if (!mqSnap.empty) managerId = mqSnap.docs[0].id;
                else showToast('warning', `Gerente "${managerEmail}" não encontrado no sistema — vínculo salvo apenas com o e-mail.`, 'Aviso');
            } catch (_) {}
        }

        // Atualizar role e dados do afiliado
        await updateDoc(doc(window.firebaseDb, 'users', userId), {
            role: 'Afiliado',
            commissionRate: commissionRateEvents,
            commissionRateEvents: commissionRateEvents,
            commissionRateProducts: commissionRateProducts,
            commissionRatesByProduct,
            affiliateStatus: status,
            managerId: managerId || null,
            managerEmail: managerEmail || null,
            managerCommissionRate: managerEmail ? managerCommissionRate : null,
            updatedAt: new Date()
        });

        const gerenteMsg = managerEmail ? ` | gerente: ${managerEmail} (${managerCommissionRate}%)` : '';
        const productRatesMsg = getAffiliateProductRateSummary(commissionRatesByProduct);
        await logAdminAction('manage_affiliate', editId
            ? `Editou afiliado ${email}${productRatesMsg ? ` — ${productRatesMsg}` : ''}${gerenteMsg}`
            : `Criou afiliado ${email} — eventos:${commissionRateEvents}% produtos:${commissionRateProducts}%${productRatesMsg ? ` — ${productRatesMsg}` : ''}${gerenteMsg}`);

        await loadAffiliates();
        closeCreateAffiliateModal();
        showToast('success', editId ? 'Afiliado atualizado com sucesso!' : 'Afiliado criado com sucesso!', 'Sucesso');
    } catch (error) {
        console.error('❌ Erro ao criar/editar afiliado:', error);
        showToast('error', 'Erro ao criar/editar afiliado: ' + error.message, 'Erro');
    }
}

// Editar afiliado
function editAffiliate(affiliateId) {
    const affiliate = affiliatesData.find(a => a.id === affiliateId);
    if (!affiliate) return;
    
    const modal = document.getElementById('createAffiliateModal');
    const title = document.getElementById('affiliateModalTitle');
    const emailInput = document.getElementById('affiliateEmail');
    const commissionEventsInput = document.getElementById('affiliateCommissionRateEvents');
    const commissionProductsInput = document.getElementById('affiliateCommissionRateProducts');
    const statusSelect = document.getElementById('affiliateStatus');
    const editId = document.getElementById('affiliateEditId');
    
    if (modal) {
        modal.classList.remove('hidden');
        if (title) title.textContent = 'Editar Afiliado';
        if (emailInput) emailInput.value = affiliate.email;
        if (commissionEventsInput) commissionEventsInput.value = affiliate.commissionRateEvents ?? affiliate.commissionRate ?? 10;
        if (commissionProductsInput) commissionProductsInput.value = affiliate.commissionRateProducts ?? affiliate.commissionRate ?? 10;
        setAffiliateProductCommissionControls(affiliate.commissionRatesByProduct || {});
        if (statusSelect) statusSelect.value = affiliate.status;
        if (editId) editId.value = affiliateId;

        // Preencher campos do gerente
        const mgrEmailEl = document.getElementById('affiliateManagerEmail');
        const mgrRateEl  = document.getElementById('affiliateManagerCommissionRate');
        const mgrWrap    = document.getElementById('affiliateManagerCommissionWrap');
        if (mgrEmailEl) mgrEmailEl.value = affiliate.managerEmail || '';
        if (mgrRateEl)  mgrRateEl.value  = affiliate.managerCommissionRate != null ? affiliate.managerCommissionRate : 10;
        if (mgrWrap)    mgrWrap.classList.toggle('hidden', !affiliate.managerEmail);
    }
}

// Ver detalhes do afiliado — modal completo com vendas + histórico de saque
async function viewAffiliateDetails(affiliateId) {
    const affiliate = affiliatesData.find(a => a.id === affiliateId);
    if (!affiliate) return;
    const sales = await loadAffiliateSales(affiliateId);
    if (!sales) {
        showToast('error', 'Não foi possível carregar as vendas deste afiliado. Tente novamente.', 'Afiliado');
        return;
    }

    // Criar/reusar modal overlay
    let overlay = document.getElementById('affiliateDetailsOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'affiliateDetailsOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:9999;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:20px 10px';
        document.body.appendChild(overlay);
    }
    overlay.style.display = 'flex';

    const totalCommission = sales.reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
    const pendingCommission = sales.filter(s => s.status === 'pending').reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
    const paidCommission = sales.filter(s => s.status === 'paid').reduce((sum, s) => sum + (s.commissionAmount || 0), 0);

    const statusBadge = affiliate.status === 'active'
        ? '<span class="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-semibold">Ativo</span>'
        : '<span class="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-xs font-semibold">Inativo</span>';

    const salesRows = sales.length === 0
        ? '<tr><td colspan="6" class="px-4 py-6 text-center text-gray-400 text-sm">Nenhuma venda registrada</td></tr>'
        : sales.map(s => {
            const date = s.createdAt ? new Date(s.createdAt).toLocaleDateString('pt-BR') : '—';
            const badge = s.status === 'paid'
                ? '<span class="px-2 py-0.5 bg-green-100 text-green-800 rounded text-xs">Paga</span>'
                : '<span class="px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded text-xs">Pendente</span>';
            const icon = s.saleType === 'event' ? '📅' : '🛒';
            return `<tr class="border-b border-gray-100 hover:bg-gray-50 text-sm">
                <td class="px-3 py-2">${date}</td>
                <td class="px-3 py-2">${s.customerName || s.customerEmail || '—'}</td>
                <td class="px-3 py-2">${icon} ${s.productName || s.productId || '—'}</td>
                <td class="px-3 py-2">R$ ${(s.saleValue || 0).toFixed(2)}</td>
                <td class="px-3 py-2 font-medium text-green-700">R$ ${(s.commissionAmount || 0).toFixed(2)}</td>
                <td class="px-3 py-2">${badge}</td>
            </tr>`;
        }).join('');

    overlay.innerHTML = `
        <div style="background:#fff;border-radius:16px;width:100%;max-width:860px;box-shadow:0 20px 60px rgba(0,0,0,0.25);overflow:hidden;margin:auto">
            <!-- Cabeçalho -->
            <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:20px 24px;display:flex;align-items:center;justify-content:space-between">
                <div>
                    <div style="color:#fff;font-size:18px;font-weight:700">${affiliate.name}</div>
                    <div style="color:rgba(255,255,255,0.8);font-size:13px;margin-top:2px">${affiliate.email}</div>
                </div>
                <button onclick="document.getElementById('affiliateDetailsOverlay').style.display='none'"
                        style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:34px;height:34px;border-radius:50%;font-size:18px;cursor:pointer;line-height:1;display:flex;align-items:center;justify-content:center">&times;</button>
            </div>

            <!-- Stats -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;padding:16px 24px;background:#f9fafb;border-bottom:1px solid #e5e7eb">
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Status</div>
                    <div>${statusBadge}</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Vendas</div>
                    <div style="font-size:20px;font-weight:700;color:#1f2937">${sales.length}</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Comissão Total</div>
                    <div style="font-size:18px;font-weight:700;color:#059669">R$ ${totalCommission.toFixed(2)}</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Pago</div>
                    <div style="font-size:18px;font-weight:700;color:#2563eb">R$ ${paidCommission.toFixed(2)}</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Pendente</div>
                    <div style="font-size:18px;font-weight:700;color:#d97706">R$ ${pendingCommission.toFixed(2)}</div>
                </div>
                <div style="text-align:center">
                    <div style="font-size:11px;color:#6b7280;margin-bottom:2px">Comissão</div>
                    <div style="font-size:14px;font-weight:600;color:#374151">Eventos ${affiliate.commissionRateEvents ?? affiliate.commissionRate ?? 10}% / Prod. padrão ${affiliate.commissionRateProducts ?? affiliate.commissionRate ?? 10}%</div>
                    ${getAffiliateProductRateSummary(affiliate.commissionRatesByProduct) ? `<div style="font-size:11px;color:#6b7280;margin-top:4px">${getAffiliateProductRateSummary(affiliate.commissionRatesByProduct)}</div>` : ''}
                </div>
            </div>

            <!-- Ações do Admin -->
            <div style="padding:12px 24px;background:#fafafa;border-bottom:1px solid #e5e7eb;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                <span style="font-size:12px;color:#6b7280;font-weight:600;margin-right:4px">AÇÕES:</span>
                <button onclick="descontarComissaoAfiliado('${affiliateId}', '${affiliate.name.replace(/'/g, "\\'")}')"
                        style="background:#dc2626;color:#fff;border:none;padding:7px 14px;border-radius:8px;font-weight:600;font-size:12px;cursor:pointer;display:flex;align-items:center;gap:6px">
                    💸 Descontar Comissão
                </button>
            </div>

            <!-- Abas -->
            <div style="padding:20px 24px">
                <div style="display:flex;gap:8px;margin-bottom:16px;border-bottom:2px solid #e5e7eb">
                    <button id="tabVendas" onclick="switchAffiliateTab('vendas')"
                            style="padding:8px 16px;font-size:13px;font-weight:600;border:none;background:none;cursor:pointer;border-bottom:2px solid #4f46e5;margin-bottom:-2px;color:#4f46e5">
                        💰 Suas Vendas (${sales.length})
                    </button>
                    <button id="tabSaques" onclick="switchAffiliateTab('saques')"
                            style="padding:8px 16px;font-size:13px;font-weight:600;border:none;background:none;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-2px;color:#6b7280">
                        💸 Histórico de Saque
                    </button>
                </div>

                <!-- Vendas -->
                <div id="affiliateTabVendas">
                    <div style="overflow-x:auto;border-radius:8px;border:1px solid #e5e7eb">
                        <table style="width:100%;border-collapse:collapse;font-size:13px">
                            <thead style="background:#f3f4f6">
                                <tr>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Data</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Cliente</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Produto</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Valor</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Comissão</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Status</th>
                                </tr>
                            </thead>
                            <tbody>${salesRows}</tbody>
                        </table>
                    </div>
                </div>

                <!-- Saques -->
                <div id="affiliateTabSaques" style="display:none">
                    <div style="overflow-x:auto;border-radius:8px;border:1px solid #e5e7eb">
                        <table style="width:100%;border-collapse:collapse;font-size:13px">
                            <thead style="background:#f3f4f6">
                                <tr>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Data</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Valor</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Chave PIX</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Titular</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Status</th>
                                    <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600">Processado em</th>
                                </tr>
                            </thead>
                            <tbody id="affiliateDetailsPayoutsBody">
                                <tr><td colspan="6" class="px-4 py-6 text-center text-gray-400 text-sm">
                                    <i class="fas fa-spinner fa-spin mr-2"></i>Carregando saques...
                                </td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>`;

    // Fechar ao clicar fora
    overlay.onclick = (e) => { if (e.target === overlay) overlay.style.display = 'none'; };

    // Carregar saques do afiliado
    _loadAffiliatePayoutsForAdmin(affiliateId);
}

function switchAffiliateTab(tab) {
    const tabVendas  = document.getElementById('affiliateTabVendas');
    const tabSaques  = document.getElementById('affiliateTabSaques');
    const btnVendas  = document.getElementById('tabVendas');
    const btnSaques  = document.getElementById('tabSaques');
    if (!tabVendas || !tabSaques) return;
    if (tab === 'vendas') {
        tabVendas.style.display = '';
        tabSaques.style.display = 'none';
        btnVendas.style.borderBottomColor = '#4f46e5'; btnVendas.style.color = '#4f46e5';
        btnSaques.style.borderBottomColor = 'transparent'; btnSaques.style.color = '#6b7280';
    } else {
        tabVendas.style.display = 'none';
        tabSaques.style.display = '';
        btnVendas.style.borderBottomColor = 'transparent'; btnVendas.style.color = '#6b7280';
        btnSaques.style.borderBottomColor = '#4f46e5'; btnSaques.style.color = '#4f46e5';
    }
}
window.switchAffiliateTab = switchAffiliateTab;

async function _loadAffiliatePayoutsForAdmin(affiliateId) {
    const tbody = document.getElementById('affiliateDetailsPayoutsBody');
    if (!tbody) return;
    try {
        const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDocs(query(
            collection(window.firebaseDb, 'affiliate_payouts'),
            where('affiliateId', '==', affiliateId)
        ));
        const payouts = [];
        snap.forEach(d => {
            const data = d.data();
            payouts.push({ id: d.id, ...data,
                createdAt: data.createdAt?.toDate?.() || new Date(),
                processedAt: data.processedAt?.toDate?.() || null });
        });
        payouts.sort((a, b) => b.createdAt - a.createdAt);

        if (payouts.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-gray-400 text-sm">Nenhum saque solicitado</td></tr>';
            return;
        }

        tbody.innerHTML = payouts.map(p => {
            const date = p.createdAt.toLocaleDateString('pt-BR');
            const proc = p.processedAt ? p.processedAt.toLocaleDateString('pt-BR') : '—';
            const badge = p.status === 'approved'
                ? '<span class="px-2 py-0.5 bg-green-100 text-green-800 rounded-full text-xs">✅ Aprovado</span>'
                : p.status === 'rejected'
                    ? `<span class="px-2 py-0.5 bg-red-100 text-red-800 rounded-full text-xs" title="${p.rejectionReason || ''}">❌ Recusado</span>`
                    : '<span class="px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-full text-xs">⏳ Pendente</span>';
            return `<tr class="border-b border-gray-100 hover:bg-gray-50 text-sm">
                <td class="px-3 py-2">${date}</td>
                <td class="px-3 py-2 font-medium text-blue-700">R$ ${(p.amount || 0).toFixed(2)}</td>
                <td class="px-3 py-2 font-mono text-xs">${p.pixKey || '—'}</td>
                <td class="px-3 py-2">${p.pixAccountName || '—'}</td>
                <td class="px-3 py-2">${badge}</td>
                <td class="px-3 py-2 text-gray-500">${proc}</td>
            </tr>`;
        }).join('');
    } catch (err) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="px-4 py-6 text-center text-red-500 text-sm">Erro ao carregar: ${err.message}</td></tr>`;
    }
}

// Excluir afiliado — remove o role Afiliado e limpa campos na coleção users
async function deleteAffiliate(affiliateId, affiliateName) {
    if (!confirm(`⚠️ Deseja remover o afiliado "${affiliateName}"?\n\nO usuário continuará existindo mas perderá o acesso à área de afiliado.\nAs vendas e comissões registradas não serão apagadas.\n\nEssa ação não pode ser desfeita.`)) return;
    try {
        const { doc, updateDoc, deleteField } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // O ID na lista é o uid do documento em /users
        await updateDoc(doc(window.firebaseDb, 'users', affiliateId), {
            role: 'user',
            affiliateStatus: deleteField(),
            affiliate: deleteField(),
            affiliateCode: deleteField(),
            commissionRate: deleteField(),
            commissionRateEvents: deleteField(),
            commissionRateProducts: deleteField(),
            commissionRatesByProduct: deleteField(),
        });

        affiliatesData = affiliatesData.filter(a => a.id !== affiliateId);
        renderAffiliatesTable();
        showToast('success', `Afiliado "${affiliateName}" removido com sucesso.`, 'Concluído');
    } catch (err) {
        console.error('Erro ao remover afiliado:', err);
        showToast('error', 'Erro ao remover: ' + (err.message || err), 'Erro');
    }
}
window.deleteAffiliate = deleteAffiliate;

// ── Descontar / Quitar comissão manualmente ───────────────────────────────────
window.descontarComissaoAfiliado = async function (affiliateId, affiliateName) {
    const latestSales = await loadAffiliateSales(affiliateId, { force: true });
    if (!latestSales) return;
    // Calcular saldo pendente atual
    const pendente = affiliateSalesData
        .filter(s => s.affiliateId === affiliateId && s.status === 'pending')
        .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);

    const msg = `Descontar comissão de ${affiliateName}\n\nSaldo pendente: R$ ${pendente.toFixed(2)}\n\nValor a descontar (ex: 15.00):`;
    const valorStr = prompt(msg, pendente > 0 ? pendente.toFixed(2) : '');
    if (!valorStr) return;

    const valor = parseFloat(valorStr.replace(',', '.'));
    if (isNaN(valor) || valor <= 0) {
        alert('Valor inválido. Informe um número positivo.');
        return;
    }

    const motivo = prompt(`Motivo / descrição (opcional):\n(ex: Pix enviado em ${new Date().toLocaleDateString('pt-BR')})`) || 'Desconto manual de comissão';

    if (!confirm(`Confirmar desconto de R$ ${valor.toFixed(2)} para ${affiliateName}?\n\nMotivo: ${motivo}`)) return;

    try {
        const { collection, doc, addDoc, updateDoc, serverTimestamp } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // 1. Registrar em affiliate_payouts como pagamento aprovado
        await addDoc(collection(window.firebaseDb, 'affiliate_payouts'), {
            affiliateId,
            affiliateName,
            amount: valor,
            status: 'approved',
            type: 'manual_deduction',
            notes: motivo,
            processedBy: window.firebaseAuth?.currentUser?.email || 'admin',
            processedAt: serverTimestamp(),
            createdAt: serverTimestamp()
        });

        // 2. Marcar vendas pendentes como 'paid' do mais antigo pro mais novo até cobrir o valor
        const vendasPendentes = affiliateSalesData
            .filter(s => s.affiliateId === affiliateId && s.status === 'pending')
            .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

        let restante = valor;
        for (const venda of vendasPendentes) {
            if (restante <= 0) break;
            await updateDoc(doc(window.firebaseDb, 'affiliate_sales', venda.id), {
                status: 'paid',
                paidAt: serverTimestamp()
            });
            // Atualizar cache local
            const idx = affiliateSalesData.findIndex(s => s.id === venda.id);
            if (idx >= 0) affiliateSalesData[idx].status = 'paid';
            restante -= (venda.commissionAmount || 0);
        }

        showToast('success', `R$ ${valor.toFixed(2)} descontado de ${affiliateName} com sucesso.`, 'Concluído', 5000);

        // Reabrir o modal para refletir os novos valores
        renderAffiliateSalesTable();
        filterAffiliatesTable();
        updateAffiliateStats();
        await viewAffiliateDetails(affiliateId);

    } catch (err) {
        console.error('[Afiliados] Erro ao descontar comissão:', err);
        showToast('error', 'Erro ao registrar desconto: ' + (err.message || err), 'Erro');
    }
};

// Aprovar comissão de afiliado
async function approveAffiliateCommission(saleId) {
    if (!confirm('Deseja aprovar e marcar esta comissão como paga?')) {
        return;
    }
    
    try {
        const { doc, updateDoc, collection, addDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const sale = affiliateSalesData.find(s => s.id === saleId);
        if (!sale) throw new Error('Carregue as vendas do afiliado antes de aprovar a comissão.');
        
        await updateDoc(doc(window.firebaseDb, 'affiliate_sales', saleId), {
            status: 'paid',
            paidAt: new Date(),
            paidBy: window.adminRoleLower || 'admin'
        });
        sale.status = 'paid';
        sale.paidAt = new Date();
        renderAffiliateSalesTable();
        filterAffiliatesTable();
        updateAffiliateStats();
        
        // Criar registro de comissão paga
        if (sale) {
            await addDoc(collection(window.firebaseDb, 'affiliate_commissions'), {
                affiliateId: sale.affiliateId,
                saleId: saleId,
                amount: sale.commissionAmount,
                status: 'paid',
                paymentMethod: 'Manual',
                createdAt: new Date(),
                paidAt: new Date()
            });
        }
        
        await logAdminAction('approve_commission', `Aprovou comissão de venda ${saleId}`);
        
        alert('Comissão aprovada e marcada como paga!');
    } catch (error) {
        console.error('❌ Erro ao aprovar comissão:', error);
        alert('Erro ao aprovar comissão: ' + error.message);
    }
}

// Expor funções globalmente
window.loadAffiliates = loadAffiliates;
window.loadAffiliateSales = loadAffiliateSales;
window.openCreateAffiliateModal = openCreateAffiliateModal;
window.closeCreateAffiliateModal = closeCreateAffiliateModal;
window.editAffiliate = editAffiliate;
window.viewAffiliateDetails = viewAffiliateDetails;
window.approveAffiliateCommission = approveAffiliateCommission;

// ============================================================
// GERENCIAMENTO DE SAQUES DE AFILIADOS
// ============================================================

let _allPayouts = [];
const _affiliatePayoutsCache = new Map();
let _affiliatePayoutsLoadGeneration = 0;

function resetAffiliatePayoutsCache() {
    _affiliatePayoutsCache.clear();
    _allPayouts = [];
    _affiliatePayoutsLoadGeneration++;
}

function _renderPayoutAffiliateFilter() {
    const select = document.getElementById('payoutsAffiliateFilter');
    if (!select) return;
    const selected = select.value;
    const affiliates = new Map();
    for (const records of _affiliatePayoutsCache.values()) {
        for (const payout of records) {
            if (!payout.affiliateId) continue;
            affiliates.set(payout.affiliateId, {
                id: payout.affiliateId,
                label: payout.affiliateName || payout.affiliateEmail || payout.affiliateId
            });
        }
    }
    const options = [...affiliates.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
    select.innerHTML = '<option value="">Todos os afiliados</option>' + options.map(affiliate =>
        `<option value="${escapeAdminHtml(affiliate.id)}">${escapeAdminHtml(affiliate.label)}</option>`
    ).join('');
    if (options.some(affiliate => affiliate.id === selected)) select.value = selected;
}

async function loadAffiliatePayouts({ force = false } = {}) {
    const affiliateId = document.getElementById('payoutsAffiliateFilter')?.value || '';
    const status = document.getElementById('payoutsStatusFilter')?.value || 'pending';
    const cacheKey = affiliateId ? `affiliate:${affiliateId}` : `global:${status}`;
    const generation = ++_affiliatePayoutsLoadGeneration;
    if (!force && _affiliatePayoutsCache.has(cacheKey)) {
        _allPayouts = _affiliatePayoutsCache.get(cacheKey);
        _renderPayoutAffiliateFilter();
        _updatePayoutStats();
        filterAffiliatePayouts();
        return;
    }

    const tbody = document.getElementById('affiliatePayoutsTableBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="py-8 text-center text-gray-500">Carregando solicitações...</td></tr>';
    try {
        const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const payoutsCollection = collection(window.firebaseDb, 'affiliate_payouts');
        const constraints = affiliateId
            ? [where('affiliateId', '==', affiliateId)]
            : status === 'all' ? [] : [where('status', '==', status)];
        const snap = await getDocs(constraints.length ? query(payoutsCollection, ...constraints) : payoutsCollection);
        if (generation !== _affiliatePayoutsLoadGeneration) return;
        const payouts = [];
        snap.forEach(d => {
            const data = d.data();
            const parseDate = value => {
                const date = value?.toDate?.() || (value ? new Date(value) : null);
                return date && !Number.isNaN(date.getTime()) ? date : null;
            };
            payouts.push({
                id: d.id,
                ...data,
                createdAt: parseDate(data.createdAt),
                processedAt: parseDate(data.processedAt)
            });
        });
        payouts.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
        _affiliatePayoutsCache.set(cacheKey, payouts);
        _allPayouts = payouts;
        _renderPayoutAffiliateFilter();
        _updatePayoutStats();
        filterAffiliatePayouts();
    } catch (err) {
        if (generation !== _affiliatePayoutsLoadGeneration) return;
        console.error('Erro ao carregar saques:', err);
        if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="py-6 text-center text-red-500">Erro ao carregar saques. Tente atualizar.</td></tr>';
    }
}

function _updatePayoutStats() {
    const affiliateId = document.getElementById('payoutsAffiliateFilter')?.value || '';
    const allGlobal = _affiliatePayoutsCache.get('global:all');
    const scoped = affiliateId ? _affiliatePayoutsCache.get(`affiliate:${affiliateId}`) : allGlobal;
    const pending = scoped ? scoped.filter(p => p.status === 'pending') : _affiliatePayoutsCache.get('global:pending');
    const approved = scoped ? scoped.filter(p => p.status === 'approved') : _affiliatePayoutsCache.get('global:approved');
    const rejected = scoped ? scoped.filter(p => p.status === 'rejected') : _affiliatePayoutsCache.get('global:rejected');
    const pendingEl = document.getElementById('payoutsPendingCount');
    const pendingTotalEl = document.getElementById('payoutsPendingTotal');
    const approvedEl = document.getElementById('payoutsApprovedTotal');
    const rejectedEl = document.getElementById('payoutsRejectedCount');
    const pendingTotal = pending?.reduce((sum, payout) => sum + (Number(payout.amount) || 0), 0);
    const approvedTotal = approved?.reduce((sum, payout) => sum + (Number(payout.amount) || 0), 0);
    if (pendingEl) pendingEl.textContent = pending ? pending.length : '—';
    if (pendingTotalEl) pendingTotalEl.textContent = pending ? `R$ ${pendingTotal.toFixed(2).replace('.', ',')}` : '—';
    if (approvedEl) approvedEl.textContent = approved ? `R$ ${approvedTotal.toFixed(2).replace('.', ',')}` : '—';
    if (rejectedEl) rejectedEl.textContent = rejected ? rejected.length : '—';
    const scope = document.getElementById('payoutsStatsScope');
    if (scope) {
        scope.textContent = affiliateId
            ? 'Indicadores do afiliado selecionado.'
            : allGlobal
                ? 'Indicadores de todas as solicitações.'
                : 'O resumo de cada status é carregado ao selecionar esse filtro.';
    }
}

function filterAffiliatePayouts() {
    const filter = document.getElementById('payoutsStatusFilter')?.value || 'all';
    const affiliateId = document.getElementById('payoutsAffiliateFilter')?.value || '';
    const search = (document.getElementById('payoutsSearch')?.value || '').trim().toLocaleLowerCase('pt-BR');
    const filtered = _allPayouts.filter(p => {
        const matchesStatus = filter === 'all' || p.status === filter;
        const matchesAffiliate = !affiliateId || p.affiliateId === affiliateId;
        const searchable = [p.affiliateName, p.affiliateEmail, p.pixKey, p.pixAccountName, p.rejectionReason]
            .filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
        return matchesStatus && matchesAffiliate && (!search || searchable.includes(search));
    });
    const summary = document.getElementById('payoutsResultsSummary');
    if (summary) {
        const labels = {
            pending: ['pendente', 'pendentes'],
            approved: ['aprovada', 'aprovadas'],
            rejected: ['recusada', 'recusadas'],
            all: ['solicitação', 'solicitações']
        };
        const label = labels[filter] || labels.all;
        summary.textContent = `${filtered.length} ${label[filtered.length === 1 ? 0 : 1]} exibida${filtered.length === 1 ? '' : 's'}`;
    }
    renderAffiliatePayoutsTable(filtered);
}

function renderAffiliatePayoutsTable(payouts) {
    const tb = document.getElementById('affiliatePayoutsTableBody');
    if (!tb) return;
    if (payouts.length === 0) {
        const filter = document.getElementById('payoutsStatusFilter')?.value || 'pending';
        const search = (document.getElementById('payoutsSearch')?.value || '').trim();
        const emptyMessage = search
            ? 'Nenhuma solicitação corresponde à busca e ao filtro.'
            : filter === 'pending'
                ? 'Nenhuma solicitação pendente. Novos pedidos de saque aparecerão aqui.'
                : 'Nenhuma solicitação encontrada para este filtro.';
        tb.innerHTML = `<tr><td colspan="8" class="py-10 text-center text-gray-500">${emptyMessage}</td></tr>`;
        return;
    }
    tb.innerHTML = payouts.map(p => {
        const date = p.createdAt ? p.createdAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data indisponível';
        const statusBadge = p.status === 'approved'
            ? '<span class="px-2 py-0.5 bg-green-100 text-green-800 rounded-full text-xs font-medium">Aprovado</span>'
            : p.status === 'rejected'
            ? '<span class="px-2 py-0.5 bg-red-100 text-red-800 rounded-full text-xs font-medium">Recusado</span>'
            : '<span class="px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-full text-xs font-medium">Pendente</span>';
        const obs = p.rejectionReason
            ? `<span class="text-red-600">${escapeAdminHtml(p.rejectionReason)}</span>`
            : (p.status === 'approved' ? `<span class="text-gray-400 text-xs">Aprovado em ${p.processedAt ? p.processedAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</span>` : '—');
        const actions = p.status === 'pending'
            ? `<div class="flex gap-1">
                 <button onclick="approveAffiliatePayout('${p.id}')" class="px-2 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs">✓ Aprovar</button>
                 <button onclick="rejectAffiliatePayout('${p.id}')" class="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs">✗ Recusar</button>
               </div>`
            : `<span class="text-gray-400 text-xs">${p.processedBy ? `por ${escapeAdminHtml(p.processedBy)}` : '—'}</span>`;
        const amount = (Number(p.amount) || 0).toFixed(2).replace('.', ',');
        return `<tr class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-2 px-3">${date}</td>
            <td class="py-2 px-3">
                <div class="font-medium">${escapeAdminHtml(p.affiliateName || p.affiliateEmail || '—')}</div>
                <div class="text-gray-400 text-xs">${escapeAdminHtml(p.affiliateEmail || '')}</div>
            </td>
            <td class="py-2 px-3 font-semibold text-green-700">R$ ${amount}</td>
            <td class="py-2 px-3 font-mono text-xs max-w-[140px] truncate" title="${escapeAdminHtml(p.pixKey || '')}">${escapeAdminHtml(p.pixKey || '—')}</td>
            <td class="py-2 px-3">${escapeAdminHtml(p.pixAccountName || '—')}</td>
            <td class="py-2 px-3">${statusBadge}</td>
            <td class="py-2 px-3 max-w-[160px]">${obs}</td>
            <td class="py-2 px-3">${actions}</td>
        </tr>`;
    }).join('');
}

async function approveAffiliatePayout(payoutId) {
    if (!confirm('Confirmar aprovação deste saque?')) return;
    try {
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const adminEmail = window.firebaseAuth?.currentUser?.email || 'admin';
        await updateDoc(doc(window.firebaseDb, 'affiliate_payouts', payoutId), {
            status: 'approved',
            processedAt: new Date(),
            processedBy: adminEmail
        });
        showToast('success', 'Saque aprovado com sucesso!', 'Saque');
        _affiliatePayoutsCache.clear();
        await loadAffiliatePayouts({ force: true });
    } catch (err) {
        console.error('Erro ao aprovar saque:', err);
        alert('Erro ao aprovar saque: ' + err.message);
    }
}

async function rejectAffiliatePayout(payoutId) {
    const reason = prompt('Digite a justificativa para recusar o saque:\n(Esta mensagem será visível ao afiliado)');
    if (reason === null) return;
    if (!reason.trim()) { alert('A justificativa não pode estar em branco.'); return; }
    try {
        const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const adminEmail = window.firebaseAuth?.currentUser?.email || 'admin';
        await updateDoc(doc(window.firebaseDb, 'affiliate_payouts', payoutId), {
            status: 'rejected',
            rejectionReason: reason.trim(),
            processedAt: new Date(),
            processedBy: adminEmail
        });
        showToast('success', 'Saque recusado.', 'Saque');
        _affiliatePayoutsCache.clear();
        await loadAffiliatePayouts({ force: true });
    } catch (err) {
        console.error('Erro ao recusar saque:', err);
        alert('Erro ao recusar saque: ' + err.message);
    }
}

window.loadAffiliatePayouts = loadAffiliatePayouts;
window.filterAffiliatePayouts = filterAffiliatePayouts;
window.approveAffiliatePayout = approveAffiliatePayout;
window.rejectAffiliatePayout = rejectAffiliatePayout;

// Configurar formulário e filtros
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('createAffiliateForm');
    if (form) {
        form.addEventListener('submit', createOrUpdateAffiliate);
    }
    
    // Configurar filtros de vendas
    const affiliateFilter = document.getElementById('affiliateSalesFilter');
    const statusFilter = document.getElementById('affiliateSalesStatusFilter');
    const searchInput = document.getElementById('affiliateSalesSearch');
    const refreshSales = document.getElementById('affiliateSalesRefresh');
    
    if (affiliateFilter) {
        affiliateFilter.addEventListener('change', () => {
            if (affiliateFilter.value === 'all') {
                loadAllAffiliateSales();
            } else {
                loadAffiliateSales(affiliateFilter.value);
            }
        });
    }
    
    if (statusFilter) {
        statusFilter.addEventListener('change', () => {
            renderAffiliateSalesTable();
        });
    }
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            renderAffiliateSalesTable();
        });
    }
    if (refreshSales) {
        refreshSales.addEventListener('click', () => {
            if (affiliateFilter?.value === 'all') {
                loadAllAffiliateSales({ force: true });
            } else {
                loadAffiliateSales(affiliateFilter?.value, { force: true });
            }
        });
    }
});

// Configurar event listeners dos filtros de cupons
function setupCouponUsageFilters() {
  // Aguardar um pouco para garantir que o DOM está pronto
  setTimeout(() => {
    try {
      const applyBtn = document.getElementById('couponUsageApply');
      const resetBtn = document.getElementById('couponUsageReset');
      const exportBtn = document.getElementById('couponUsageExport');

      if (!applyBtn || !resetBtn || !exportBtn) {
        setTimeout(setupCouponUsageFilters, 500);
        return;
      }

      const applyFn = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } applyCouponUsageFilters(); };
      const resetFn = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        const p = document.getElementById('couponUsagePeriod');
        const c = document.getElementById('couponUsageContext');
        const s = document.getElementById('couponUsageSearch');
        if (p) p.value = '7d';
        if (c) c.value = 'all';
        if (s) s.value = '';
        couponUsageFilters = { period: '7d', context: 'all', couponCode: 'all', productName: '' };
        applyCouponUsageFilters();
      };
      const exportFn = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } exportCouponUsageData(); };

      // Clonar para limpar listeners antigos
      const newApplyBtn = applyBtn.cloneNode(true);
      const newResetBtn = resetBtn.cloneNode(true);
      const newExportBtn = exportBtn.cloneNode(true);
      applyBtn.parentNode.replaceChild(newApplyBtn, applyBtn);
      resetBtn.parentNode.replaceChild(newResetBtn, resetBtn);
      exportBtn.parentNode.replaceChild(newExportBtn, exportBtn);
      newApplyBtn.addEventListener('click', applyFn);
      newResetBtn.addEventListener('click', resetFn);
      newExportBtn.addEventListener('click', exportFn);
      
      
    } catch (error) {
      console.error('❌ Erro ao configurar filtros de cupons:', error);
    }
  }, 100);
}
function normalizeShirtShipping(order) {
  const productOptions = order?.productOptions || {};
  const sources = [
    order?.shipping,
    order?.shippingAddress,
    order?.delivery,
    productOptions.delivery
  ].filter(source => source && typeof source === 'object' && !Array.isArray(source));
  const pick = (...keys) => {
    for (const source of sources) {
      for (const key of keys) {
        const value = source[key];
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          return String(value).trim();
        }
      }
    }
    return '';
  };

  return {
    name: pick('name', 'nome', 'fullName', 'recipientName'),
    cpf: pick('cpf', 'CPF'),
    cep: pick('cep', 'postalCode', 'zipCode'),
    address: pick('address', 'rua', 'street', 'logradouro'),
    number: pick('number', 'numero', 'addressNumber'),
    complement: pick('complement', 'complemento'),
    district: pick('district', 'bairro', 'neighborhood'),
    city: pick('city', 'cidade', 'municipio', 'municipality'),
    state: pick('state', 'estado', 'uf'),
    shirtName: pick('shirtName', 'nomeCamisa', 'nameOnShirt') || productOptions.name || ''
  };
}

// Listar pedidos de camisa e marcar envio
async function loadShirtOrders(){
  try{
    const body = document.getElementById('shirtOrdersBody');
    if (!body) return;
    const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const snap = await getDocs(collection(window.firebaseDb,'orders'));
    const rows = [];
    snap.forEach(d=>{
      const data = d.data();
      const t = String(data.title||data.item||'').toLowerCase();
      if (t.includes('camisa')){
        const shipping = normalizeShirtShipping(data);
        const status = data.shippingStatus || (data.shirtShipped?'shipped':'pending') || 'pending';
        const addressParts = [
          shipping.address,
          shipping.number,
          shipping.district,
          [shipping.city, shipping.state].filter(Boolean).join('/'),
          shipping.cep ? `CEP ${shipping.cep}` : ''
        ].filter(Boolean);
        const addr = [
          shipping.name ? `Para: ${shipping.name}` : '',
          addressParts.join(' - ')
        ].filter(Boolean).join(' • ');
        const extra = shipping.shirtName ? ` • Nome na camisa: ${shipping.shirtName}` : '';
        const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
          '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[char]));
        rows.push(`
          <tr class="border-b border-gray-100">
            <td class="py-2 px-2">${escapeHtml(data.customer||data.buyerEmail||data.email||'')}</td>
            <td class="py-2 px-2">${escapeHtml(data.title||'')}</td>
            <td class="py-2 px-2">${addr ? escapeHtml(addr + extra) : '<span class=\'text-gray-400\'>Sem dados</span>'}</td>
            <td class="py-2 px-2">${status==='shipped' ? '<span class="text-green-600">Enviado</span>' : '<span class="text-yellow-600">Aguardando</span>'}</td>
            <td class="py-2 px-2">
              <button class="px-2 py-1 border rounded mr-2" onclick="openShirtOrder('${escapeHtml(d.id)}')">Abrir</button>
              ${status==='shipped' ? '' : `<button class=\"px-2 py-1 bg-green-600 text-white rounded mr-2\" onclick=\"markShirtAsShipped('${escapeHtml(d.id)}')\">Marcar enviado</button>`}
              <button class="px-2 py-1 bg-red-600 text-white rounded" onclick="deleteShirtOrder('${escapeHtml(d.id)}')">🗑️ Remover</button>
            </td>
          </tr>
        `);
      }
    });
    body.innerHTML = rows.length? rows.join('') : '<tr><td colspan="5" class="py-6 text-center text-gray-500">Nenhum pedido de camisa encontrado</td></tr>';
  }catch(e){
    const body = document.getElementById('shirtOrdersBody');
    if (body) body.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-red-500">Erro ao carregar</td></tr>';
  }
}

async function markShirtAsShipped(orderId){
  try{
    const { doc, updateDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    await updateDoc(doc(collection(window.firebaseDb,'orders'), orderId),{
      shippingStatus: 'shipped',
      shippedAt: new Date()
    });
    await loadShirtOrders();
  }catch(e){
    alert('Erro ao marcar enviado');
  }
}
async function deleteShirtOrder(orderId) {
    if (!confirm('Remover este pedido de camisa? Esta ação não pode ser desfeita.')) return;
    try {
        const { doc, deleteDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await deleteDoc(doc(collection(window.firebaseDb, 'orders'), orderId));
        await loadShirtOrders();
    } catch(e) {
        alert('Erro ao remover pedido: ' + e.message);
    }
}
window.deleteShirtOrder = deleteShirtOrder;
window.markShirtAsShipped = markShirtAsShipped;
window.loadShirtOrders = loadShirtOrders;
function closeShirtOrderModal(){
  const m = document.getElementById('shirtOrderModal');
  if (m){ m.classList.add('hidden'); m.classList.remove('flex'); }
}
async function openShirtOrder(orderId){
  try{
    const { doc, getDoc, collection } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const snap = await getDoc(doc(collection(window.firebaseDb,'orders'), orderId));
    if (!snap.exists()) return;
    const o = snap.data();
    const m = document.getElementById('shirtOrderModal');
    if (!m) return;
    const po = o.productOptions || {};
    const shipping = normalizeShirtShipping(o);
    const status = o.shippingStatus === 'shipped' || o.shirtShipped ? 'Enviado' : 'Aguardando';
    // preencher campos
    const set = (id, value) => { const el = m.querySelector('#'+id); if (el) el.textContent = value == null ? '' : String(value); };
    set('shirtOrderTitle', o.title || o.item || '-');
    set('shirtOrderCustomer', o.customerName || o.customer || o.buyerEmail || '-');
    set('shirtOrderEmail', o.buyerEmail || o.customer || '-');
    set('shirtOrderStatus', status);
    set('shirtOrderId', orderId);
    set('shirtOrderAmount', (o.amount!=null? Number(o.amount) : 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}));
    set('shirtOrderSize', po.size || shipping.size || shipping.tamanho || '-');
    set('shirtOrderNameOnShirt', shipping.shirtName || '-');
    set('shipNameVal', shipping.name);
    set('shipCpfVal', shipping.cpf);
    set('shipCepVal', shipping.cep);
    set('shipAddressVal', shipping.address);
    set('shipNumberVal', shipping.number);
    set('shipComplementVal', shipping.complement);
    set('shipDistrictVal', shipping.district);
    set('shipCityVal', shipping.city);
    set('shipStateVal', shipping.state);
    // abrir
    m.classList.remove('hidden'); m.classList.add('flex');
  }catch(_){ }
}
window.openShirtOrder = openShirtOrder;
window.closeShirtOrderModal = closeShirtOrderModal;
window.openCreateCouponModal = openCreateCouponModal;
window.closeCreateCouponModal = closeCreateCouponModal;
window.createCoupon = createCoupon;
window.editCoupon = editCoupon;
window.toggleCouponStatus = toggleCouponStatus;
window.deleteCoupon = deleteCoupon;

// Bind the coupon form without reading all users on authentication.
document.addEventListener('DOMContentLoaded', function() {
  // Event listener para formulário de criação de cupons
  const createCouponForm = document.getElementById('createCouponForm');
  if (createCouponForm) {
    createCouponForm.addEventListener('submit', createCoupon);
  }
  
  // Listener de formAddTeam já registrado via onsubmit dentro de initAdmin — não duplicar aqui
  
  // Listeners de filtros do uso de cupons
  // Event listeners já configurados acima na função initAdmin
});

// ===== Reset de Dados (Perigoso) =====
function openResetDataModal(){
  const m = document.getElementById('resetDataModal');
  if (m){ m.classList.remove('hidden'); m.classList.add('flex'); }
}
function closeResetDataModal(){
  const m = document.getElementById('resetDataModal');
  if (m){ m.classList.add('hidden'); m.classList.remove('flex'); }
}
async function deleteCollectionDocs(colName){
  const log = (t)=>{ const el = document.getElementById('resetDataLog'); if (el) el.innerHTML += `<div>${t}</div>`; };
  try{
    const { collection, getDocs, deleteDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const snap = await getDocs(collection(window.firebaseDb, colName));
    let count = 0;
    for (const d of snap.docs){
      try{ await deleteDoc(doc(window.firebaseDb, colName, d.id)); count++; }catch(e){ log(`Erro ao apagar ${colName}/${d.id}`); }
    }
    log(`✔ ${colName}: ${count} documentos apagados.`);
  }catch(e){
    log(`❌ Falha ao apagar coleção ${colName}`);
  }
}
async function zeroUserTokens(){
  const log = (t)=>{ const el = document.getElementById('resetDataLog'); if (el) el.innerHTML += `<div>${t}</div>`; };
  try{
    const { collection, getDocs, updateDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const users = await getDocs(collection(window.firebaseDb,'users'));
    let count = 0;
    for (const u of users.docs){
      try{ await updateDoc(doc(window.firebaseDb,'users',u.id), { tokens: 0 }); count++; }catch(_){ }
    }
    log(`✔ users.tokens zerados (${count} usuários).`);
  }catch(e){ log('❌ Falha ao zerar tokens'); }
}
async function performDataReset(){
  const logEl = document.getElementById('resetDataLog'); if (logEl) logEl.innerHTML = '';
  const confirmText = (document.getElementById('resetConfirm')?.value||'').trim().toUpperCase();
  if (confirmText !== 'ZERAR'){ alert('Digite ZERAR para confirmar.'); return; }
  const wants = {
    orders: document.getElementById('resetOrders')?.checked,
    regs: document.getElementById('resetRegistrations')?.checked,
    couponUsage: document.getElementById('resetCouponUsage')?.checked,
    news: document.getElementById('resetNews')?.checked,
  };
  if (!wants.orders && !wants.regs && !wants.couponUsage && !wants.news){
    alert('Selecione pelo menos uma opção.'); return;
  }
  const tasks = [];
  if (wants.orders) tasks.push(deleteCollectionDocs('orders'));
  if (wants.regs) tasks.push(deleteCollectionDocs('registrations'));
  if (wants.couponUsage) tasks.push(deleteCollectionDocs('couponUsage'));
  if (wants.news) tasks.push(deleteCollectionDocs('news'));
  await Promise.allSettled(tasks);
  const log = (t)=>{ const el = document.getElementById('resetDataLog'); if (el) el.innerHTML += `<div>${t}</div>`; };
  log('<b>Concluído.</b> Atualize as seções para ver o efeito.');
}
window.openResetDataModal = openResetDataModal;
window.closeResetDataModal = closeResetDataModal;
window.performDataReset = performDataReset;

// Navegação rápida entre seções a partir do Gerenciamento de Tokens
function jumpToSelectedSection(selectId){
  try{
    const sel = document.getElementById(selectId);
    const target = sel && sel.value ? document.getElementById(sel.value) : null;
    if (target){ target.scrollIntoView({ behavior:'smooth', block:'start' }); }
  }catch(_){ }
}
window.jumpToSelectedSection = jumpToSelectedSection;

// ==================== PASSE BOOYAH CONTROLS ====================
async function loadPasseBooyahControls(){
  try{
    const resultsEl = document.getElementById('booyahResults');
    const countEl = document.getElementById('booyahCount');
    if (!resultsEl) return;

    resultsEl.innerHTML = '<div class="py-8 text-center text-sm text-gray-500">Carregando compras pagas...</div>';

    const { collection, query, where, getDocs, updateDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    // Mantém a consulta restrita ao produto; pedidos não pagos são descartados antes da renderização.
    const ordersRef = collection(window.firebaseDb, 'orders');
    const q = query(ordersRef, where('productId','==','passe-booyah'));
    const snap = await getDocs(q);

    const rows = [];
    snap.forEach(d => {
      const o = d.data() || {};
      const status = String(o.status || '').trim().toLowerCase();
      const isPaid = status === 'paid' || status === 'approved' || status === 'confirmed';
      if (!isPaid) return;

      const confirmed = !!o.booyahConfirmed;
      const playerId = (o.productOptions && (o.productOptions.playerId || o.productOptions.id || o.playerId)) || '';
      const createdAt = o.createdAt || o.timestamp || null;
      const purchaseDate = (() => {
        try {
          let date = createdAt?.toDate ? createdAt.toDate()
            : createdAt instanceof Date ? createdAt
            : typeof createdAt === 'number' ? new Date(createdAt < 1e12 ? createdAt * 1000 : createdAt)
            : createdAt?.seconds ? new Date(createdAt.seconds * 1000)
            : createdAt ? new Date(createdAt) : null;
          return date && Number.isFinite(date.getTime()) ? date : null;
        } catch (_) { return null; }
      })();
      rows.push({
        id: d.id,
        name: o.customerName || '-',
        email: o.customer || o.buyerEmail || '-',
        playerId: String(playerId || ''),
        confirmed,
        createdAt: purchaseDate,
        confirmedAt: o.booyahConfirmedAt || null,
      });
    });

    rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    window._booyahOrders = rows;
    window._booyahView = window._booyahView || 'pending';

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
    const formatDate = value => {
      try {
        const date = value?.toDate ? value.toDate()
          : value instanceof Date ? value
          : typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value)
          : value?.seconds ? new Date(value.seconds * 1000)
          : value ? new Date(value) : null;
        return date && Number.isFinite(date.getTime())
          ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(date)
          : 'Data não disponível';
      } catch (_) { return 'Data não disponível'; }
    };

    window.renderPasseBooyahControls = function(){
      const allRows = window._booyahOrders || [];
      const view = window._booyahView === 'sent' ? 'sent' : 'pending';
      const search = String(document.getElementById('booyahSearch')?.value || '').trim().toLocaleLowerCase('pt-BR');
      const pendingCount = allRows.filter(row => !row.confirmed).length;
      const sentCount = allRows.length - pendingCount;
      const pendingCountEl = document.getElementById('booyahPendingCount');
      const sentCountEl = document.getElementById('booyahSentCount');
      if (countEl) countEl.textContent = `${allRows.length} ${allRows.length === 1 ? 'compra paga' : 'compras pagas'}`;
      if (pendingCountEl) pendingCountEl.textContent = pendingCount;
      if (sentCountEl) sentCountEl.textContent = sentCount;

      const pendingTab = document.getElementById('booyahPendingTab');
      const sentTab = document.getElementById('booyahSentTab');
      if (pendingTab) {
        pendingTab.setAttribute('aria-selected', String(view === 'pending'));
        pendingTab.className = `rounded-lg px-3 py-2 text-sm font-semibold ${view === 'pending' ? 'bg-amber-50 text-amber-800' : 'bg-gray-50 text-gray-600'}`;
      }
      if (sentTab) {
        sentTab.setAttribute('aria-selected', String(view === 'sent'));
        sentTab.className = `rounded-lg px-3 py-2 text-sm font-semibold ${view === 'sent' ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-600'}`;
      }

      const filtered = allRows.filter(row => {
        if ((view === 'sent') !== row.confirmed) return false;
        if (!search) return true;
        return [row.name, row.email, row.playerId].some(value =>
          String(value || '').toLocaleLowerCase('pt-BR').includes(search));
      });

      if (!allRows.length) {
        resultsEl.innerHTML = '<div class="rounded-xl border border-dashed border-gray-200 py-10 text-center"><div class="text-2xl mb-2">🧾</div><p class="font-semibold text-gray-700">Nenhum Passe Booyah pago encontrado</p><p class="mt-1 text-sm text-gray-500">Compras pendentes ou não aprovadas não aparecem nesta lista.</p></div>';
        return;
      }
      if (!filtered.length) {
        const message = search
          ? 'Nenhum passe pago corresponde à busca.'
          : view === 'pending' ? 'Tudo em dia: não há passes pagos aguardando envio.' : 'Ainda não há passes marcados como enviados.';
        resultsEl.innerHTML = `<div class="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-500">${message}</div>`;
        return;
      }

      resultsEl.innerHTML = filtered.map(row => `
        <article class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="font-semibold text-gray-900">${escapeHtml(row.name)}</h4>
                <span class="rounded-full bg-green-100 px-2.5 py-1 text-[11px] font-semibold text-green-800">Pagamento aprovado</span>
                <span class="rounded-full ${row.confirmed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'} px-2.5 py-1 text-[11px] font-semibold">${row.confirmed ? 'Enviado' : 'Aguardando envio'}</span>
              </div>
              <p class="mt-1 truncate text-sm text-gray-500">${escapeHtml(row.email)}</p>
            </div>
            ${row.confirmed
              ? `<button type="button" data-booyah-action="delete" data-order-id="${escapeHtml(row.id)}" class="rounded-lg border border-red-100 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50" title="Excluir este registro enviado">Excluir</button>`
              : `<button type="button" data-booyah-action="confirm" data-order-id="${escapeHtml(row.id)}" class="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Marcar como enviado</button>`}
          </div>
          <div class="mt-4 grid gap-3 border-t border-gray-100 pt-3 text-sm sm:grid-cols-3">
            <div><span class="block text-xs font-medium uppercase tracking-wide text-gray-400">Player ID</span><span class="mt-1 block font-semibold text-gray-800">${escapeHtml(row.playerId || 'Não informado')}</span></div>
            <div><span class="block text-xs font-medium uppercase tracking-wide text-gray-400">Comprado em</span><span class="mt-1 block text-gray-800">${escapeHtml(formatDate(row.createdAt))}</span></div>
            ${row.confirmed ? `<div><span class="block text-xs font-medium uppercase tracking-wide text-gray-400">Enviado em</span><span class="mt-1 block text-gray-800">${escapeHtml(formatDate(row.confirmedAt))}</span></div>` : '<div><span class="block text-xs font-medium uppercase tracking-wide text-gray-400">Próxima etapa</span><span class="mt-1 block text-gray-800">Entregar o passe no jogo</span></div>'}
          </div>
        </article>
      `).join('');
    };

    window.setBooyahView = function(view){
      window._booyahView = view === 'sent' ? 'sent' : 'pending';
      window.renderPasseBooyahControls();
    };

    const searchInput = document.getElementById('booyahSearch');
    if (searchInput) searchInput.oninput = () => window.renderPasseBooyahControls();
    resultsEl.onclick = async event => {
      const button = event.target.closest('[data-booyah-action]');
      if (!button) return;
      if (button.dataset.booyahAction === 'confirm') {
        await window.confirmPasseBooyah(button.dataset.orderId);
      } else if (button.dataset.booyahAction === 'delete') {
        await window.deleteBooyahOrder(button.dataset.orderId);
      }
    };

    window.confirmPasseBooyah = async function(orderId){
      try{
        const ok = confirm('Confirmar entrega do Passe Booyah?');
        if (!ok) return;
        const ref = doc(window.firebaseDb, 'orders', orderId);
        const confirmedAt = new Date();
        await updateDoc(ref, { booyahConfirmed: true, booyahConfirmedAt: confirmedAt });
        window._booyahOrders = (window._booyahOrders || []).map(row =>
          row.id === orderId ? { ...row, confirmed: true, confirmedAt } : row);
        const notice = document.getElementById('booyahNotice');
        if (notice) {
          notice.textContent = 'Passe marcado como enviado. Você pode encontrá-lo na aba “Enviados”.';
          notice.classList.remove('hidden');
        }
        window.renderPasseBooyahControls();
      }catch(err){
        console.error('Erro ao confirmar Passe Booyah:', err);
        alert('Erro ao confirmar. Tente novamente.');
      }
    };

    window.deleteBooyahOrder = async function(orderId){
      try{
        const ok = confirm('Excluir este pedido do Passe Booyah? Esta ação não pode ser desfeita.');
        if (!ok) return;
        const { deleteDoc, doc: docFn } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await deleteDoc(docFn(window.firebaseDb, 'orders', orderId));
        window._booyahOrders = (window._booyahOrders || []).filter(row => row.id !== orderId);
        window.renderPasseBooyahControls();
      }catch(err){
        console.error('Erro ao excluir pedido Booyah:', err);
        alert('Erro ao excluir. Tente novamente.');
      }
    };
    window.renderPasseBooyahControls();
  }catch(err){
    console.error('Erro ao carregar Passe Booyah:', err);
    const resultsEl = document.getElementById('booyahResults');
    if (resultsEl) resultsEl.innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Não foi possível carregar os passes pagos. Tente atualizar a lista.</div>';
  }
}

// ==================== TOKEN TOTALS RECOMPUTE ====================
async function recomputeTokenTotals(){
  try{
    const { collection, getDocsFromServer } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    // 1) Total de tokens comprados: somar explicitamente a quantidade do título/item
    const ordersSnap = await getDocsFromServer(collection(window.firebaseDb,'orders'));
    let totalPurchased = 0;
    ordersSnap.forEach(d => {
      const o = d.data() || {};
      const title = (o.title||'') + ' ' + (o.item||'') + ' ' + (o.description||'');
      const lower = title.toLowerCase();
      if (lower.includes('token') && (o.status==='paid' || o.status==='approved' || o.status==='confirmed')){
        // Busca padrão: "NN Token" no texto
        const m = title.match(/(\d+)\s*Token/i);
        const qty = m ? parseInt(m[1],10) : (Number(o.quantity)||1);
        totalPurchased += isFinite(qty) ? qty : 0;
      }
    });

    // 2) Total de tokens usados: contar registrations com paidWithTokens
    const regsSnap = await getDocsFromServer(collection(window.firebaseDb,'registrations'));
    let totalUsed = 0;
    regsSnap.forEach(d => {
      const r = d.data() || {};
      if (r.paidWithTokens === true){
        totalUsed += Number(r.tokensUsed || r.tokenCost || 1);
      }
    });

    // 3) Atualizar UI
    const purchasedEl = document.getElementById('totalTokensPurchased');
    const usedEl = document.getElementById('totalTokensUsed');
    if (purchasedEl) purchasedEl.textContent = totalPurchased;
    if (usedEl) usedEl.textContent = totalUsed;

    // 4) Atualizar contagem de compras (cards e paginação)
    const countEl = document.getElementById('tokensCount');
    if (countEl) countEl.textContent = `${totalPurchased} compras`;

    
  }catch(err){
    console.error('❌ Error recomputing tokens:', err);
  }
}

// ==================== GERENCIAMENTO DE LINKS DO WHATSAPP ====================

// Função para mostrar notificações
function showNotification(message, type = 'info') {
  // Criar elemento de notificação
  const notification = document.createElement('div');
  notification.className = `fixed top-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg max-w-sm ${
    type === 'success' ? 'bg-green-500 text-white' :
    type === 'error' ? 'bg-red-500 text-white' :
    type === 'warning' ? 'bg-yellow-500 text-black' :
    'bg-blue-500 text-white'
  }`;
  notification.textContent = message;
  
  // Adicionar ao DOM
  document.body.appendChild(notification);
  
  // Remover após 3 segundos
  setTimeout(() => {
    if (notification.parentNode) {
      notification.parentNode.removeChild(notification);
    }
  }, 3000);
}


// ==================== PAINEL DO AFILIADO ====================

// Carregar dados do painel de afiliado
window.copyAffiliatePanelLink = function() {
  const input = document.getElementById('affiliatePanelLinkInput');
  if (!input) return;
  const url = input.value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => {
      const btn = input.nextElementSibling;
      if (btn) { const orig = btn.innerHTML; btn.innerHTML = '<i class="fas fa-check"></i> Copiado!'; btn.classList.add('bg-green-600'); setTimeout(() => { btn.innerHTML = orig; btn.classList.remove('bg-green-600'); }, 2000); }
    }).catch(() => { input.select(); document.execCommand('copy'); });
  } else {
    input.select();
    document.execCommand('copy');
  }
};

async function loadAffiliatePanelData(affiliateId) {
  try {
    // Gerar e exibir link de afiliado
    const linkInput = document.getElementById('affiliatePanelLinkInput');
    if (linkInput) {
      const baseUrl = window.location.origin + window.location.pathname.replace(/\/admin\.html$/, '/');
      linkInput.value = `${baseUrl}index.html?ref=${affiliateId}`;
    }

    // Carregar vendas do afiliado
    const { collection, query, where, getDocs, orderBy } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const salesRef = collection(window.firebaseDb, 'affiliate_sales');
    const salesQuery = query(
      salesRef,
      where('affiliateId', '==', affiliateId),
      orderBy('createdAt', 'desc')
    );
    const salesSnap = await getDocs(salesQuery);
    
    const sales = [];
    salesSnap.forEach(doc => {
      const data = doc.data();
      sales.push({
        id: doc.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date()
      });
    });
    
    // Atualizar estatísticas
    updateAffiliatePanelStats(sales);
    
    // Renderizar tabela de conversões
    renderAffiliatePanelSales(sales);
    
    // Configurar botão de solicitar pagamento
    setupPaymentRequestButton(affiliateId, sales);
    
    // Configurar filtro
    const filter = document.getElementById('affiliatePanelSalesFilter');
    if (filter) {
      filter.addEventListener('change', () => {
        renderAffiliatePanelSales(sales);
      });
    }
    
    
  } catch (error) {
    console.error('❌ Erro ao carregar dados do painel de afiliado:', error);
    const tbody = document.getElementById('affiliatePanelSalesTableBody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-red-500">Erro ao carregar conversões</td></tr>';
    }
  }
}

// Atualizar estatísticas do painel
function updateAffiliatePanelStats(sales) {
  const totalSales = sales.length;
  const totalCommission = sales.reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
  const pendingCommission = sales
    .filter(s => s.status === 'pending')
    .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
  const paidCommission = sales
    .filter(s => s.status === 'paid')
    .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
  
  const totalSalesEl = document.getElementById('affiliatePanelTotalSales');
  const totalCommissionEl = document.getElementById('affiliatePanelTotalCommission');
  const pendingCommissionEl = document.getElementById('affiliatePanelPendingCommission');
  const paidCommissionEl = document.getElementById('affiliatePanelPaidCommission');
  const availableBalanceEl = document.getElementById('affiliatePanelAvailableBalance');
  
  if (totalSalesEl) totalSalesEl.textContent = totalSales;
  if (totalCommissionEl) totalCommissionEl.textContent = `R$ ${totalCommission.toFixed(2).replace('.', ',')}`;
  if (pendingCommissionEl) pendingCommissionEl.textContent = `R$ ${pendingCommission.toFixed(2).replace('.', ',')}`;
  if (paidCommissionEl) paidCommissionEl.textContent = `R$ ${paidCommission.toFixed(2).replace('.', ',')}`;
  if (availableBalanceEl) availableBalanceEl.textContent = `R$ ${pendingCommission.toFixed(2).replace('.', ',')}`;
}

// Renderizar vendas do afiliado
function renderAffiliatePanelSales(sales) {
  const tbody = document.getElementById('affiliatePanelSalesTableBody');
  if (!tbody) return;
  
  const filter = document.getElementById('affiliatePanelSalesFilter')?.value || 'all';
  const filteredSales = filter === 'all' ? sales : sales.filter(s => s.status === filter);
  
  if (filteredSales.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-gray-500">Nenhuma conversão encontrada</td></tr>';
    return;
  }
  
  tbody.innerHTML = filteredSales.map(sale => {
    const date = sale.createdAt ? new Date(sale.createdAt).toLocaleDateString('pt-BR') : 'N/A';
    const statusBadge = sale.status === 'paid' 
      ? '<span class="px-2 py-1 bg-green-100 text-green-800 rounded text-xs">Paga</span>'
      : '<span class="px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-xs">Pendente</span>';
    
    const saleTypeIcon = sale.saleType === 'event' ? '📅' : sale.saleType === 'product' ? '🛒' : '📦';
    const saleTypeText = sale.saleType === 'event' ? 'Evento' : sale.saleType === 'product' ? 'Produto' : 'N/A';
    
    return `
      <tr class="border-b border-gray-100 hover:bg-gray-50">
        <td class="py-3 px-4 text-sm">${date}</td>
        <td class="py-3 px-4 text-sm">${sale.customerName || sale.customerEmail || 'N/A'}</td>
        <td class="py-3 px-4 text-sm">
          <div>${sale.productName || sale.productId || 'N/A'}</div>
          <div class="text-xs text-gray-500">${saleTypeIcon} ${saleTypeText}</div>
        </td>
        <td class="py-3 px-4 text-sm font-medium">R$ ${(sale.saleValue || 0).toFixed(2).replace('.', ',')}</td>
        <td class="py-3 px-4 text-sm">${(sale.commissionRate || 0).toFixed(1)}%</td>
        <td class="py-3 px-4 text-sm font-medium text-green-600">R$ ${(sale.commissionAmount || 0).toFixed(2).replace('.', ',')}</td>
        <td class="py-3 px-4 text-sm">${statusBadge}</td>
      </tr>
    `;
  }).join('');
}

// Configurar botão de solicitar pagamento
function setupPaymentRequestButton(affiliateId, sales) {
  const pendingCommission = sales
    .filter(s => s.status === 'pending')
    .reduce((sum, s) => sum + (s.commissionAmount || 0), 0);
  
  const minAmount = 25.00;
  const canRequest = pendingCommission >= minAmount;
  
  const form = document.getElementById('affiliatePaymentRequestForm');
  const message = document.getElementById('affiliatePaymentRequestMessage');
  const messageText = document.getElementById('affiliatePaymentRequestText');
  const amountInput = document.getElementById('affiliateRequestAmount');
  const submitBtn = document.getElementById('btnSubmitPaymentRequest');
  
  if (canRequest) {
    if (form) form.classList.remove('hidden');
    if (message) message.classList.add('hidden');
    if (amountInput) {
      amountInput.max = pendingCommission;
      amountInput.value = pendingCommission.toFixed(2);
    }
    
    if (submitBtn) {
      submitBtn.onclick = async () => {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Processando...';
        try {
          await submitPaymentRequest(affiliateId, pendingCommission);
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Solicitar Pagamento';
        }
      };
    }
  } else {
    if (form) form.classList.add('hidden');
    if (message) {
      message.classList.remove('hidden');
      if (messageText) {
        const missing = (minAmount - pendingCommission).toFixed(2);
        messageText.textContent = `Você precisa de mais R$ ${missing.replace('.', ',')} para solicitar pagamento. Valor mínimo: R$ 25,00`;
      }
    }
  }
}

// Solicitar pagamento
async function submitPaymentRequest(affiliateId, maxAmount) {
  try {
    const amountInput = document.getElementById('affiliateRequestAmount');
    const amount = parseFloat(amountInput?.value || 0);
    
    if (!amount || amount < 25.00) {
      alert('O valor mínimo para solicitação é R$ 25,00');
      return;
    }
    
    if (amount > maxAmount) {
      alert(`O valor solicitado não pode ser maior que o saldo disponível (R$ ${maxAmount.toFixed(2)})`);
      return;
    }
    
    if (!confirm(`Confirmar solicitação de pagamento no valor de R$ ${amount.toFixed(2).replace('.', ',')}?`)) {
      return;
    }
    
    // Criar solicitação de pagamento
    const { collection, addDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const paymentRequestsRef = collection(window.firebaseDb, 'affiliate_payment_requests');
    
    await addDoc(paymentRequestsRef, {
      affiliateId: affiliateId,
      amount: amount,
      status: 'pending',
      requestedAt: serverTimestamp(),
      createdAt: new Date()
    });
    
    // Usar toast se disponível, senão alert
    if (typeof showSuccessToast === 'function') {
      showSuccessToast('Solicitação de pagamento enviada com sucesso! Aguarde a aprovação.', 'Sucesso');
    } else {
      alert('Solicitação de pagamento enviada com sucesso! Aguarde a aprovação.');
    }
    
    // Recarregar dados
    await loadAffiliatePanelData(affiliateId);
  } catch (error) {
    console.error('❌ Erro ao solicitar pagamento:', error);
    alert('Erro ao solicitar pagamento. Por favor, tente novamente.');
  }
}

// Expor funções globalmente
window.loadAffiliatePanelData = loadAffiliatePanelData;
window.submitPaymentRequest = submitPaymentRequest;

// ===== GERENCIAMENTO DE PRODUTOS =====

let productsData = [];

function openProductsModal() {
    loadProducts();
    const modal = document.getElementById('modalProducts');
    if (modal) modal.classList.remove('hidden');
}

function closeProductsModal() {
    const modal = document.getElementById('modalProducts');
    if (modal) modal.classList.add('hidden');
}

async function loadProducts() {
    try {
        const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snapshot = await getDocs(collection(window.firebaseDb, 'products'));
        productsData = [];
        snapshot.forEach(d => productsData.push({ id: d.id, ...d.data() }));
        renderProducts();
    } catch (error) {
        console.error('Erro ao carregar produtos:', error);
        showToast('error', 'Erro ao carregar produtos', 'Erro');
    }
}

function _prodBadgeClass(active) {
    return active
        ? 'px-2 py-0.5 rounded-full text-xs font-bold flex-shrink-0 bg-green-100 text-green-700'
        : 'px-2 py-0.5 rounded-full text-xs font-bold flex-shrink-0 bg-red-100 text-red-700';
}

function updateProdStatus(idx, val) {
    productsData[idx].active = val === 'true';
    const badge = document.getElementById('prod-badge-' + idx);
    if (badge) {
        badge.className = _prodBadgeClass(val === 'true');
        badge.textContent = val === 'true' ? 'Ativo' : 'Inativo';
    }
}

function updateProdTitle(idx, val) {
    productsData[idx].name = val;
    const el = document.getElementById('prod-title-' + idx);
    if (el) el.textContent = val || 'Novo Produto';
}

function _prodCatConfig(cat) {
    const c = (cat || 'digital').toLowerCase();
    if (c === 'passe') return { label: 'Passe de Elite', icon: 'fas fa-gamepad', headerClass: 'bg-gradient-to-r from-green-600 to-emerald-500', badgeClass: 'bg-white/20 text-white' };
    if (c === 'fisico' || c === 'physical') return { label: 'Produto Físico', icon: 'fas fa-box', headerClass: 'bg-gradient-to-r from-purple-600 to-pink-500', badgeClass: 'bg-white/20 text-white' };
    if (c === 'aereas') return { label: 'Imagens Aéreas', icon: 'fas fa-map', headerClass: 'bg-gradient-to-r from-orange-500 to-amber-400', badgeClass: 'bg-white/20 text-white' };
    if (c === 'sensibilidade') return { label: 'Sensibilidade', icon: 'fas fa-sliders-h', headerClass: 'bg-gradient-to-r from-cyan-600 to-blue-500', badgeClass: 'bg-white/20 text-white' };
    return { label: 'Produto Digital', icon: 'fas fa-download', headerClass: 'bg-gradient-to-r from-blue-600 to-indigo-500', badgeClass: 'bg-white/20 text-white' };
}

function _renderPriceOptionsHtml(idx) {
    const options = productsData[idx]?.priceOptions || [];
    if (options.length === 0) return '<p class="text-xs text-gray-400 italic">Nenhum valor cadastrado. Clique em "Adicionar Valor".</p>';
    return options.map((opt, pIdx) => `
        <div class="flex items-center gap-2">
            <input type="text" value="${(opt.label || '').replace(/"/g, '&quot;')}" oninput="updatePriceOption(${idx},${pIdx},'label',this.value)" placeholder="Ex.: Básico, Premium..." class="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" style="min-width:0">
            <span class="text-gray-500 text-sm font-medium flex-shrink-0">R$</span>
            <input type="number" value="${opt.price || 0}" step="0.01" min="0" oninput="updatePriceOption(${idx},${pIdx},'price',parseFloat(this.value)||0)" class="w-24 border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 flex-shrink-0">
            ${options.length > 1 ? `<button onclick="removePriceOption(${idx},${pIdx})" class="text-red-400 hover:text-red-600 flex-shrink-0 text-lg leading-none">&times;</button>` : ''}
        </div>`).join('');
}

function addPriceOption(idx) {
    if (!Array.isArray(productsData[idx].priceOptions)) productsData[idx].priceOptions = [];
    productsData[idx].priceOptions.push({ label: '', price: 0 });
    const el = document.getElementById(`prod-prices-${idx}`);
    if (el) el.innerHTML = _renderPriceOptionsHtml(idx);
}

function removePriceOption(idx, pIdx) {
    if (!Array.isArray(productsData[idx].priceOptions)) return;
    productsData[idx].priceOptions.splice(pIdx, 1);
    if (productsData[idx].priceOptions[0]) productsData[idx].price = productsData[idx].priceOptions[0].price || 0;
    const el = document.getElementById(`prod-prices-${idx}`);
    if (el) el.innerHTML = _renderPriceOptionsHtml(idx);
}

function updatePriceOption(idx, pIdx, field, val) {
    if (!Array.isArray(productsData[idx].priceOptions)) return;
    productsData[idx].priceOptions[pIdx] = { ...(productsData[idx].priceOptions[pIdx] || {}), [field]: val };
    if (pIdx === 0 && field === 'price') productsData[idx].price = val;
}

function setProdCategory(idx, cat) {
    productsData[idx].category = cat;
    renderProducts();
    // Scroll to card after re-render
    setTimeout(() => {
        const card = document.getElementById(`prod-card-${idx}`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
}

function updateMapLink(idx, key, val) {
    if (!productsData[idx]) return;
    if (!productsData[idx].mapLinks || typeof productsData[idx].mapLinks !== 'object') productsData[idx].mapLinks = {};
    productsData[idx].mapLinks[key] = val;
}

function updateSensibLink(idx, platform, val) {
    if (!productsData[idx]) return;
    if (!productsData[idx].downloadLinks || typeof productsData[idx].downloadLinks !== 'object') productsData[idx].downloadLinks = {};
    productsData[idx].downloadLinks[platform] = val;
}
window.updateSensibLink = updateSensibLink;

function updateProdBannerPreview(idx, url) {
    const el = document.getElementById(`prod-banner-preview-${idx}`);
    if (!el) return;
    if (url) {
        el.classList.remove('hidden');
        el.innerHTML = `<img src="${url.replace(/"/g, '&quot;')}" class="w-full h-full object-cover" onerror="this.parentElement.classList.add('hidden')">`;
    } else {
        el.classList.add('hidden');
        el.innerHTML = '';
    }
}

function renderProducts() {
    const container = document.getElementById('productsContainer');
    if (!container) return;
    container.innerHTML = '';
    if (productsData.length === 0) {
        container.innerHTML = '<div class="text-center py-10 text-gray-400"><i class="fas fa-box-open text-4xl mb-3 block opacity-40"></i><p>Nenhum produto cadastrado.</p><p class="text-sm mt-1">Clique em "Adicionar" para criar um novo.</p></div>';
        return;
    }
    productsData.forEach((product, index) => {
        const cat = (product.category || 'digital').toLowerCase();
        const isActive = product.active !== false;
        const cc = _prodCatConfig(cat);

        // Garantir priceOptions
        if (!Array.isArray(product.priceOptions) || product.priceOptions.length === 0) {
            product.priceOptions = [{ label: 'Padrão', price: product.price || 0 }];
        }

        const safeTitle = (product.name || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        const safeImg   = (product.image || '').replace(/"/g, '&quot;');
        const safeDl    = (product.downloadLink || '').replace(/"/g, '&quot;');
        const safeDesc  = (product.description || '').replace(/</g, '&lt;');

        const isDigital = cat === 'digital' || cat === 'servico' || cat === 'service';
        const isFisico  = cat === 'fisico' || cat === 'physical';
        const isPasse   = cat === 'passe';
        const isAereas  = cat === 'aereas';
        const isSensib  = cat === 'sensibilidade';
        const MAP_KEYS  = ['bermuda','purgatorio','solara','kalahari','novaTerra'];
        const MAP_NAMES = { bermuda: 'Bermuda', purgatorio: 'Purgatório', solara: 'Solara', kalahari: 'Kalahari', novaTerra: 'Nova Terra' };
        if (!product.mapLinks || typeof product.mapLinks !== 'object') product.mapLinks = {};
        const ml = product.mapLinks;

        const div = document.createElement('div');
        div.id = `prod-card-${index}`;
        div.className = 'bg-white border border-gray-200 rounded-xl shadow-sm mb-6 overflow-hidden';
        div.innerHTML = `
<div class="${cc.headerClass} px-5 py-3 flex items-center justify-between">
    <div class="flex items-center gap-2">
        <i class="${cc.icon} text-white text-sm"></i>
        <span id="prod-title-${index}" class="text-white font-semibold text-sm truncate max-w-xs">${safeTitle || 'Novo Produto'}</span>
        <span id="prod-badge-${index}" class="px-2 py-0.5 rounded-full text-xs font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-red-200 text-red-800'}">${isActive ? 'Ativo' : 'Inativo'}</span>
    </div>
    <button onclick="deleteProduct(${index})" class="flex-shrink-0 text-white/70 hover:text-white text-xs transition-colors ml-3">
        <i class="fas fa-trash-alt mr-1"></i>Excluir
    </button>
</div>
<div class="p-5 space-y-4">

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider">Título</label>
            <input type="text" value="${safeTitle}" oninput="updateProdTitle(${index},this.value)"
                   class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Nome do produto">
        </div>
        <div>
            <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider">Status</label>
            <select oninput="updateProdStatus(${index},this.value)"
                    class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300">
                <option value="true"  ${isActive  ? 'selected' : ''}>Ativo</option>
                <option value="false" ${!isActive ? 'selected' : ''}>Inativo</option>
            </select>
        </div>
    </div>

    <div>
        <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider">Categoria</label>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <button onclick="setProdCategory(${index},'passe')"
                    class="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border-2 text-xs font-semibold transition-colors ${isPasse ? 'border-green-500 bg-green-50 text-green-700' : 'border-gray-200 text-gray-500 hover:border-green-300'}">
                <i class="fas fa-gamepad text-base"></i>Passe Elite
            </button>
            <button onclick="setProdCategory(${index},'fisico')"
                    class="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border-2 text-xs font-semibold transition-colors ${isFisico ? 'border-purple-500 bg-purple-50 text-purple-700' : 'border-gray-200 text-gray-500 hover:border-purple-300'}">
                <i class="fas fa-box text-base"></i>Físico
            </button>
            <button onclick="setProdCategory(${index},'digital')"
                    class="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border-2 text-xs font-semibold transition-colors ${isDigital ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-500 hover:border-blue-300'}">
                <i class="fas fa-download text-base"></i>Digital
            </button>
            <button onclick="setProdCategory(${index},'aereas')"
                    class="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border-2 text-xs font-semibold transition-colors ${isAereas ? 'border-orange-500 bg-orange-50 text-orange-700' : 'border-gray-200 text-gray-500 hover:border-orange-300'}">
                <i class="fas fa-map text-base"></i>Img. Aéreas
            </button>
            <button onclick="setProdCategory(${index},'sensibilidade')"
                    class="flex flex-col items-center gap-1 py-2 px-1 rounded-lg border-2 text-xs font-semibold transition-colors ${isSensib ? 'border-cyan-500 bg-cyan-50 text-cyan-700' : 'border-gray-200 text-gray-500 hover:border-cyan-300'}">
                <i class="fas fa-sliders-h text-base"></i>Sensibilidade
            </button>
        </div>
        <p class="text-xs text-gray-400 mt-1">
            ${isPasse    ? '<i class="fas fa-gamepad text-green-500 mr-1"></i>Coleta Nick, ID e WhatsApp do jogador após compra.' : ''}
            ${isFisico   ? '<i class="fas fa-box text-purple-500 mr-1"></i>Coleta nome, endereço, CPF e tamanho após compra.' : ''}
            ${isDigital  ? '<i class="fas fa-download text-blue-500 mr-1"></i>Link único liberado automaticamente após pagamento.' : ''}
            ${isAereas   ? '<i class="fas fa-map text-orange-500 mr-1"></i>5 mapas com links individuais. Cliente escolhe qual baixar na área do cliente.' : ''}
            ${isSensib   ? '<i class="fas fa-sliders-h text-cyan-500 mr-1"></i>Links por plataforma: PC, iOS e Android (por marca). Cliente escolhe e recebe o link correspondente.' : ''}
        </p>
    </div>

    <div>
        <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider"><i class="fas fa-image mr-1"></i>URL da Imagem / Banner</label>
        <input type="url" value="${safeImg}" oninput="productsData[${index}].image=this.value;updateProdBannerPreview(${index},this.value)"
               class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="https://...">
        <div id="prod-banner-preview-${index}" class="mt-2 h-20 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden ${safeImg ? '' : 'hidden'}">
            ${safeImg ? `<img src="${safeImg}" class="w-full h-full object-cover" onerror="this.parentElement.classList.add('hidden')">` : ''}
        </div>
    </div>

    <div>
        <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider">Infos do Produto</label>
        <textarea oninput="productsData[${index}].description=this.value" rows="3"
                  class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
                  placeholder="Descrição, o que está incluso, benefícios...">${safeDesc}</textarea>
    </div>

    ${isDigital ? `
    <div>
        <label class="block text-xs font-semibold text-gray-400 mb-1 uppercase tracking-wider">
            <i class="fab fa-google-drive text-blue-500 mr-1"></i>Link de Download (Google Drive)
        </label>
        <input type="url" value="${safeDl}" oninput="productsData[${index}].downloadLink=this.value"
               class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
               placeholder="https://drive.google.com/...">
        <p class="text-xs text-blue-600 mt-1">
            <i class="fas fa-bolt mr-1"></i>Liberado automaticamente ao confirmar pagamento. Você também pode enviar manualmente na aba de pedidos.
        </p>
    </div>` : ''}

    ${isSensib ? `
    <div class="border border-cyan-200 rounded-xl p-4 bg-cyan-50">
        <div class="flex items-center gap-2 mb-3">
            <i class="fas fa-sliders-h text-cyan-500"></i>
            <span class="text-sm font-semibold text-cyan-700">Links de Download por Plataforma</span>
        </div>
        <p class="text-xs text-cyan-600 mb-3">Preencha os links de download para cada plataforma/marca. Apenas as opções com link serão exibidas ao cliente.</p>
        <div class="space-y-3">
            <div>
                <label class="text-xs font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-1"><i class="fas fa-desktop text-cyan-500"></i> PC (Windows)</label>
                <input type="url" value="${((product.downloadLinks?.pc) || '').replace(/"/g,'&quot;')}"
                       oninput="updateSensibLink(${index},'pc',this.value)"
                       class="w-full border border-cyan-300 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-300"
                       placeholder="https://drive.google.com/...">
            </div>
            <div>
                <label class="text-xs font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-1"><i class="fab fa-apple text-cyan-500"></i> iOS (iPhone / iPad)</label>
                <input type="url" value="${((product.downloadLinks?.ios) || '').replace(/"/g,'&quot;')}"
                       oninput="updateSensibLink(${index},'ios',this.value)"
                       class="w-full border border-cyan-300 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-300"
                       placeholder="https://drive.google.com/...">
            </div>
            <div class="border-t border-cyan-200 pt-3">
                <label class="text-xs font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1 mb-2"><i class="fab fa-android text-cyan-500"></i> Android — Links por Marca</label>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    ${[['lg','LG'],['motorola','Motorola'],['samsung','Samsung'],['xiaomi','Xiaomi / Realme']].map(([key,label]) => `
                    <div class="flex items-center gap-2">
                        <label class="text-xs font-semibold text-gray-600 w-28 flex-shrink-0">${label}</label>
                        <input type="url" value="${((product.downloadLinks?.[key]) || '').replace(/"/g,'&quot;')}"
                               oninput="updateSensibLink(${index},'${key}',this.value)"
                               class="flex-1 border border-cyan-300 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-300"
                               placeholder="https://drive.google.com/...">
                    </div>`).join('')}
                </div>
            </div>
        </div>
    </div>` : ''}

    ${isAereas ? `
    <div class="border border-orange-200 rounded-xl p-4 bg-orange-50">
        <div class="flex items-center gap-2 mb-3">
            <i class="fas fa-map text-orange-500"></i>
            <span class="text-sm font-semibold text-orange-700">Links por Mapa (Google Drive)</span>
        </div>
        <p class="text-xs text-orange-600 mb-3">Cole o link do Google Drive para cada mapa. O cliente verá somente os mapas que tiverem link preenchido.</p>
        <div class="space-y-2">
            ${MAP_KEYS.map(key => `
            <div class="flex items-center gap-2">
                <label class="text-xs font-semibold text-gray-600 w-24 flex-shrink-0">${MAP_NAMES[key]}</label>
                <input type="url" value="${((ml[key]) || '').replace(/"/g,'&quot;')}"
                       oninput="updateMapLink(${index},'${key}',this.value)"
                       class="flex-1 border border-orange-300 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                       placeholder="https://drive.google.com/...">
            </div>`).join('')}
        </div>
    </div>` : ''}

    <div>
        <div class="flex items-center justify-between mb-2">
            <label class="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                <i class="fas fa-tags mr-1"></i>Valores / Planos
            </label>
            <button onclick="addPriceOption(${index})"
                    class="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg hover:bg-indigo-100 transition-colors">
                <i class="fas fa-plus mr-1"></i>Adicionar Valor
            </button>
        </div>
        <div id="prod-prices-${index}" class="space-y-2">
            ${_renderPriceOptionsHtml(index)}
        </div>
        <p class="text-xs text-gray-400 mt-1">O primeiro valor será o preço padrão. Adicione vários planos/faixas de preço se quiser.</p>
    </div>

</div>`;
        container.appendChild(div);
    });
}

function addProduct() {
    const existing = document.getElementById('_catSelectorOverlay');
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.id = '_catSelectorOverlay';
    overlay.className = 'fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4';
    overlay.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <h3 class="text-lg font-bold text-gray-800 mb-1 text-center">Tipo de Produto</h3>
            <p class="text-sm text-gray-500 text-center mb-5">Escolha a categoria do novo produto:</p>
            <div class="space-y-3">
                <button onclick="_createProductWithCat('passe')" class="w-full flex items-center gap-3 px-4 py-3 bg-green-50 border-2 border-green-200 rounded-xl hover:border-green-400 hover:bg-green-100 transition-colors text-left">
                    <i class="fas fa-gamepad text-green-600 text-xl w-7 text-center flex-shrink-0"></i>
                    <div>
                        <div class="font-semibold text-gray-800">Passe de Elite</div>
                        <div class="text-xs text-gray-500">Coleta Nick, ID do Free Fire e WhatsApp</div>
                    </div>
                </button>
                <button onclick="_createProductWithCat('fisico')" class="w-full flex items-center gap-3 px-4 py-3 bg-purple-50 border-2 border-purple-200 rounded-xl hover:border-purple-400 hover:bg-purple-100 transition-colors text-left">
                    <i class="fas fa-box text-purple-600 text-xl w-7 text-center flex-shrink-0"></i>
                    <div>
                        <div class="font-semibold text-gray-800">Produto Físico</div>
                        <div class="text-xs text-gray-500">Coleta nome, endereço, CPF e tamanho</div>
                    </div>
                </button>
                <button onclick="_createProductWithCat('digital')" class="w-full flex items-center gap-3 px-4 py-3 bg-blue-50 border-2 border-blue-200 rounded-xl hover:border-blue-400 hover:bg-blue-100 transition-colors text-left">
                    <i class="fas fa-download text-blue-600 text-xl w-7 text-center flex-shrink-0"></i>
                    <div>
                        <div class="font-semibold text-gray-800">Produto Digital</div>
                        <div class="text-xs text-gray-500">Link único de download. Coleta nome, e-mail e WhatsApp</div>
                    </div>
                </button>
                <button onclick="_createProductWithCat('aereas')" class="w-full flex items-center gap-3 px-4 py-3 bg-orange-50 border-2 border-orange-200 rounded-xl hover:border-orange-400 hover:bg-orange-100 transition-colors text-left">
                    <i class="fas fa-map text-orange-500 text-xl w-7 text-center flex-shrink-0"></i>
                    <div>
                        <div class="font-semibold text-gray-800">Imagens Aéreas</div>
                        <div class="text-xs text-gray-500">5 links por mapa: Bermuda, Purgatório, Solara, Kalahari, Nova Terra</div>
                    </div>
                </button>
                <button onclick="_createProductWithCat('sensibilidade')" class="w-full flex items-center gap-3 px-4 py-3 bg-cyan-50 border-2 border-cyan-200 rounded-xl hover:border-cyan-400 hover:bg-cyan-100 transition-colors text-left">
                    <i class="fas fa-sliders-h text-cyan-600 text-xl w-7 text-center flex-shrink-0"></i>
                    <div>
                        <div class="font-semibold text-gray-800">Sensibilidade</div>
                        <div class="text-xs text-gray-500">Links por plataforma: PC, iOS e Android (LG, Motorola, Samsung, Xiaomi/Realme)</div>
                    </div>
                </button>
            </div>
            <button onclick="document.getElementById('_catSelectorOverlay').remove()" class="w-full mt-4 py-2 text-sm text-gray-400 hover:text-gray-600 transition-colors">Cancelar</button>
        </div>`;
    document.body.appendChild(overlay);
}

function _createProductWithCat(cat) {
    const overlay = document.getElementById('_catSelectorOverlay');
    if (overlay) overlay.remove();
    const base = {
        id: `product_${Date.now()}`,
        name: '',
        description: '',
        price: 0,
        priceOptions: [{ label: 'Padrão', price: 0 }],
        category: cat,
        image: '',
        downloadLink: '',
        active: true,
        createdAt: new Date()
    };
    if (cat === 'aereas') {
        base.mapLinks = { bermuda: '', purgatorio: '', solara: '', kalahari: '', novaTerra: '' };
    }
    if (cat === 'sensibilidade') {
        base.downloadLinks = { pc: '', ios: '', lg: '', motorola: '', samsung: '', xiaomi: '' };
    }
    productsData.push(base);
    renderProducts();
    setTimeout(() => {
        const c = document.getElementById('productsContainer');
        if (c) c.scrollTop = c.scrollHeight;
    }, 100);
}

function deleteProduct(index) {
    if (confirm('Tem certeza que deseja deletar este produto?')) {
        productsData.splice(index, 1);
        renderProducts();
    }
}

async function uploadProductBanner(index) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
        const file = input.files[0];
        if (!file) return;
        const card = document.getElementById(`prod-card-${index}`);
        const btn = card ? card.querySelector('button[onclick^="uploadProductBanner"]') : null;
        try {
            if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Enviando...'; }
            const { ref, uploadBytes, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
            const storage = window.firebaseStorage;
            if (!storage) throw new Error('Firebase Storage não disponível');
            const storageRef = ref(storage, `products/${productsData[index].id}/banner`);
            const snap = await uploadBytes(storageRef, file);
            const url = await getDownloadURL(snap.ref);
            productsData[index].image = url;
            const bannerEl = document.getElementById(`prod-banner-${index}`);
            if (bannerEl) bannerEl.innerHTML = `<img src="${url}" class="w-full h-full object-cover" alt="Banner">`;
            showToast('success', 'Banner enviado com sucesso!', 'Sucesso');
        } catch (e) {
            console.error('Erro upload banner:', e);
            showToast('error', 'Erro ao enviar banner: ' + e.message, 'Erro');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-upload mr-1"></i>Upload Banner'; }
        }
    };
    input.click();
}

async function saveProducts() {
    try {
        if (productsData.length === 0) { showToast('warning', 'Nenhum produto para salvar', 'Aviso'); return; }
        // Sincronizar price com o primeiro priceOption antes de salvar
        for (const product of productsData) {
            if (Array.isArray(product.priceOptions) && product.priceOptions.length > 0) {
                product.price = Number(product.priceOptions[0].price) || 0;
            }
        }
        const { collection, doc, setDoc, deleteDoc, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const productsRef = collection(window.firebaseDb, 'products');
        const existingSnap = await getDocs(productsRef);
        const keepIds = new Set(productsData.map(p => p.id));
        for (const ed of existingSnap.docs) {
            if (!keepIds.has(ed.id)) await deleteDoc(doc(window.firebaseDb, 'products', ed.id));
        }
        for (const product of productsData) {
            const { id, ...data } = product;
            await setDoc(doc(window.firebaseDb, 'products', id), { ...data, updatedAt: new Date() });
        }
        showToast('success', `${productsData.length} produto(s) salvo(s) com sucesso!`, 'Sucesso');
        closeProductsModal();
    } catch (error) {
        console.error('Erro ao salvar produtos:', error);
        showToast('error', 'Erro ao salvar: ' + error.message, 'Erro');
    }
}

window.openProductsModal = openProductsModal;
window.closeProductsModal = closeProductsModal;
window.addProduct = addProduct;
window._createProductWithCat = _createProductWithCat;
window.deleteProduct = deleteProduct;
window.uploadProductBanner = uploadProductBanner;
window.saveProducts = saveProducts;
window.updateProdStatus = updateProdStatus;
window.updateProdTitle = updateProdTitle;
window.addPriceOption = addPriceOption;
window.removePriceOption = removePriceOption;
window.updatePriceOption = updatePriceOption;
window.updateMapLink = updateMapLink;
window.setProdCategory = setProdCategory;
window.updateProdBannerPreview = updateProdBannerPreview;

async function premiarVencedorTreino() {
    const role = String(window.adminRoleLower || '').toLowerCase().trim();
    if (['admin', 'streamer'].includes(role)) {
        showToast('error', 'Seu perfil não tem permissão para premiar treinos.', 'Acesso negado');
        return;
    }
    const emailEl = document.getElementById('premiacaoEmail');
    const eventoEl = document.getElementById('premiacaoEvento');
    const email = emailEl?.value?.trim().toLowerCase();
    const evento = eventoEl?.value || 'xtreino-tokens';
    const eventoNome = evento === 'modo-liga' ? 'XTreino Modo Liga' : 'XTreino Freitas';
    const premioTokens = 3.5;

    if (!email) { showToast('warning', 'Informe o e-mail do vencedor.', 'Atenção'); return; }
    if (!window.firebaseDb) { showToast('error', 'Firebase não inicializado.', 'Erro'); return; }

    const btn = document.querySelector('[onclick="premiarVencedorTreino()"]');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Premiando...'; }

    try {
        const { collection, query, where, getDocs, doc, updateDoc, increment } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Buscar usuário pelo e-mail
        const q = query(collection(window.firebaseDb, 'users'), where('email', '==', email));
        const snap = await getDocs(q);
        if (snap.empty) {
            showToast('error', `Nenhum usuário encontrado com o e-mail: ${email}`, 'Usuário não encontrado');
            return;
        }

        const userId = snap.docs[0].id;
        const userNome = snap.docs[0].data().displayName || snap.docs[0].data().name || email;

        // Creditar tokens
        await updateDoc(doc(window.firebaseDb, 'users', userId), {
            tokens: increment(premioTokens)
        });

        // Log
        await logAdminAction('premiar_vencedor', `Premiou ${email} (${userNome}) com ${premioTokens} tokens — ${eventoNome}`);

        showToast('success', `✅ ${premioTokens} tokens creditados para ${userNome} (${email})!`, 'Premiação realizada');
        if (emailEl) emailEl.value = '';
    } catch (err) {
        console.error('Erro ao premiar vencedor:', err);
        showToast('error', 'Erro ao premiar: ' + (err.message || err), 'Erro');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-trophy mr-1"></i> Premiar Vencedor (+3,50 tokens)'; }
    }
}
window.premiarVencedorTreino = premiarVencedorTreino;

// ==================== PACOTE SPEC (Modo Liga) ====================
function sanitizeSpecTeamName(name, fallbackName) {
    const fallback = String(fallbackName || 'Time').normalize('NFC');
    const rawName = String(name || fallback).normalize('NFC');
    let safeName = Array.from(rawName
        .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
        .replace(/\s+/gu, ' ')
        .trim()
        .replace(/^\.+/u, '')
        .replace(/[. ]+$/u, ''))
        .slice(0, 100)
        .join('');

    if (!safeName) safeName = fallback;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safeName)) {
        safeName = `_${safeName}`;
    }
    return safeName;
}

function getSpecOriginalLogoUrl(registration) {
    return String(registration?.teamLogoUrl || '').trim() || null;
}

const SPEC_LOGO_STORAGE_LIST_CACHE = new Map();
const SPEC_LOGO_STORAGE_LIST_CACHE_MS = 30000;

function getSpecStorageTeamKey(teamName) {
    return String(teamName || 'time')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 40);
}

function getSpecRegistrationCreatedAtMs(registration) {
    const createdAt = registration?.createdAt;
    if (typeof createdAt?.toMillis === 'function') return createdAt.toMillis();
    if (Number.isFinite(createdAt?.seconds)) {
        return createdAt.seconds * 1000 + (Number(createdAt.nanoseconds) || 0) / 1e6;
    }
    if (createdAt instanceof Date) return createdAt.getTime();
    if (typeof createdAt === 'number') return createdAt < 1e12 ? createdAt * 1000 : createdAt;
    if (typeof createdAt === 'string') {
        const parsed = Date.parse(createdAt);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}

function findSpecStorageOriginalLogoItem(items, registration, additionalTeamNames = []) {
    const rawTeamName = String(registration?.teamName || '').trim();
    const teamNames = [rawTeamName, rawTeamName.replace(/\s+[B-Z]$/i, ''), ...additionalTeamNames]
        .map(name => String(name || '').trim())
        .filter(Boolean);
    const keys = new Set(teamNames.map(getSpecStorageTeamKey));
    if (!keys.size) return null;
    const createdAtMs = getSpecRegistrationCreatedAtMs(registration);
    if (!createdAtMs) return null;

    const candidates = (Array.isArray(items) ? items : []).flatMap(item => {
        const itemName = String(item?.name || '');
        const timestampMatch = itemName.match(/_(\d{13})$/);
        if (!timestampMatch) return [];
        const savedTeamKey = itemName.slice(0, timestampMatch.index);
        if (!keys.has(savedTeamKey)) return [];
        return [{ item, uploadedAtMs: Number(timestampMatch[1]) }];
    });
    const closeMatches = candidates.filter(candidate =>
        Math.abs(candidate.uploadedAtMs - createdAtMs) <= 15 * 60 * 1000
    );
    return closeMatches.length === 1 ? closeMatches[0].item : null;
}

function getSpecEventLogoStoragePath(eventType) {
    const folder = String(eventType || '').trim();
    return folder && folder !== '.' && folder !== '..' && !/[\\/]/.test(folder) ? `teams/${folder}/logos` : '';
}

function getSpecUserLogoStoragePath(userId, eventType) {
    const uid = String(userId || '').trim();
    const folder = String(eventType || '').trim();
    if (!uid || uid.length > 128 || uid === '.' || uid === '..' || /[\\/]/.test(uid)
        || !folder || folder === '.' || folder === '..' || /[\\/]/.test(folder)) return '';
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'evento';
    return `profile-photos/${uid}/team-logos/${safeFolder}`;
}

async function getSpecLogoStorageItems(storagePath) {
    const storage = window.firebaseStorage;
    const path = String(storagePath || '').trim().replace(/^\/+|\/+$/g, '');
    if (!storage || !path) return [];

    const cached = SPEC_LOGO_STORAGE_LIST_CACHE.get(path);
    if (cached && Date.now() - cached.createdAt < SPEC_LOGO_STORAGE_LIST_CACHE_MS) {
        return cached.promise;
    }

    const promise = (async () => {
        const { ref, listAll } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
        const listing = await listAll(ref(storage, path));
        return listing.items || [];
    })();
    SPEC_LOGO_STORAGE_LIST_CACHE.set(path, { createdAt: Date.now(), promise });

    try {
        return await promise;
    } catch (error) {
        SPEC_LOGO_STORAGE_LIST_CACHE.delete(path);
        throw error;
    }
}

async function resolveSpecOriginalLogoUrl(registration) {
    const registrationUrl = getSpecOriginalLogoUrl(registration);
    if (registrationUrl) return registrationUrl;
    if (!window.firebaseDb) return null;

    const { collection, doc, getDoc, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const db = window.firebaseDb;
    const teamId = String(registration?.teamId || '').trim();
    let teamProfile = null;
    if (teamId) {
        const teamSnap = await getDoc(doc(db, 'teams', teamId));
        if (teamSnap.exists()) {
            teamProfile = teamSnap.data() || null;
            const teamUrl = String(teamProfile.logoOriginalUrl || '').trim();
            if (teamUrl) return teamUrl;
        }
    }

    const teamName = String(registration?.teamName || '').trim();
    if (teamName && !teamProfile) {
        const matches = await getDocs(query(collection(db, 'teams'), where('nome', '==', teamName)));
        if (matches.size === 1) {
            teamProfile = teamProfile || matches.docs[0].data() || null;
            const teamUrl = String(matches.docs[0].data()?.logoOriginalUrl || '').trim();
            if (teamUrl) return teamUrl;
        }
    }

    const eventType = String(registration?.eventType || '').trim();
    const teamNames = [teamProfile?.nome, teamProfile?.name].filter(Boolean);
    const eventPath = getSpecEventLogoStoragePath(eventType);
    let lookupError = null;
    if (eventPath) {
        try {
            const items = await getSpecLogoStorageItems(eventPath);
            const originalItem = findSpecStorageOriginalLogoItem(items, registration, teamNames);
            if (originalItem) {
                const { getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
                return getDownloadURL(originalItem);
            }
        } catch (error) {
            lookupError = error;
        }
    }

    const userIds = [...new Set([
        registration?.userId,
        teamProfile?.capitaoId,
    ].map(value => String(value || '').trim()).filter(Boolean))];
    for (const userId of userIds) {
        const userPath = getSpecUserLogoStoragePath(userId, eventType);
        if (!userPath) continue;
        try {
            const items = await getSpecLogoStorageItems(userPath);
            const originalItem = findSpecStorageOriginalLogoItem(items, registration, teamNames);
            if (originalItem) {
                const { getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
                return getDownloadURL(originalItem);
            }
        } catch (error) {
            lookupError = error;
        }
    }

    if (lookupError) throw lookupError;
    return null;
}

function getSpecImageExtension(blob, sourceUrl) {
    const mime = String(blob?.type || '').split(';')[0].trim().toLowerCase();
    const mimeExtensions = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/webp': '.webp',
        'image/gif': '.gif',
        'image/bmp': '.bmp',
        'image/svg+xml': '.svg',
        'image/avif': '.avif',
        'image/x-icon': '.ico',
    };
    if (mimeExtensions[mime]) return mimeExtensions[mime];

    try {
        const pathname = new URL(String(sourceUrl || ''), 'https://spec.invalid').pathname;
        const match = pathname.match(/\.([a-z0-9]{1,8})$/i);
        const extension = match?.[1]?.toLowerCase();
        if (extension && ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif', 'ico'].includes(extension)) {
            return extension === 'jpeg' ? '.jpg' : `.${extension}`;
        }
    } catch (_) {}

    return '.img';
}

function buildSpecLogoFilename(teamName, blob, sourceUrl, fallbackName, usedNames) {
    const safeTeamName = sanitizeSpecTeamName(teamName, fallbackName);
    const extension = getSpecImageExtension(blob, sourceUrl);
    let filename = `${safeTeamName}${extension}`;
    let suffix = 2;

    while (usedNames.has(filename.toLowerCase())) {
        filename = `${safeTeamName} (${suffix})${extension}`;
        suffix++;
    }
    usedNames.add(filename.toLowerCase());
    return filename;
}

function buildSpecLogoEntry(teamName, blob, sourceUrl, fallbackName, usedNames, logoQuality) {
    return {
        teamName,
        fileName: buildSpecLogoFilename(teamName, blob, sourceUrl, fallbackName, usedNames),
        blob,
        logoQuality,
    };
}

async function downloadOriginalTeamLogo(registration, button) {
    const originalHtml = button?.innerHTML;
    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    }

    try {
        let logoUrl = '';
        let blob;
        if (registration?._modoLigaLogoDownload) {
            const registrationId = String(registration.id || registration.registrationId || '').trim();
            if (!/^[A-Za-z0-9_-]{1,128}$/.test(registrationId)) {
                throw new Error('Não consegui identificar a inscrição para buscar a logo original.');
            }
            const currentUser = window.firebaseAuth?.currentUser;
            if (!currentUser) throw new Error('Entre novamente no painel para baixar a logo original.');
            const token = await currentUser.getIdToken();
            const response = await fetch(
                `/api/spec-logos/registrations/${encodeURIComponent(registrationId)}/original`,
                { headers: { Authorization: `Bearer ${token}` } },
            );
            if (!response.ok) {
                let payload = null;
                try { payload = await response.json(); } catch (_) {}
                throw new Error(payload?.error || `Não foi possível baixar a logo original (HTTP ${response.status}).`);
            }
            blob = await response.blob();
            logoUrl = response.url;
        } else {
            logoUrl = await resolveSpecOriginalLogoUrl(registration);
            if (!logoUrl) {
                showToast('warning', 'Não encontrei um arquivo original vinculado a esta inscrição. Se a logo foi enviada antes da correção, peça ao capitão para reenviá-la. Não baixei a miniatura para evitar perda de qualidade.', 'Logo original ausente');
                return;
            }
            const response = await fetch(logoUrl, { mode: 'cors' });
            if (!response.ok) throw new Error('Não foi possível carregar a imagem original.');
            blob = await response.blob();
        }
        if (/^(text\/|application\/json)/i.test(blob.type || '')) {
            throw new Error('O endereço não retornou um arquivo de imagem.');
        }

        const filename = buildSpecLogoFilename(
            registration?.teamName || 'Logo',
            blob,
            logoUrl,
            'Logo',
            new Set(),
        );
        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);

        showToast('success', 'Logo original baixada sem redimensionamento.', 'Download concluído');
    } catch (err) {
        showToast('error', 'Não foi possível baixar a logo original: ' + (err.message || err), 'Erro no download');
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalHtml;
        }
    }
}

async function baixarPacoteSPEC() {
    const ctx = window._currentManageHour;
    if (!ctx || !window.firebaseDb) { showToast('error', 'Contexto do horário não encontrado.', 'Erro'); return; }

    const { date, eventType, hour, rawEventId } = ctx;
    const btn = document.getElementById('specDownloadBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Gerando ZIP...'; }

    try {
        // Carregar JSZip dinamicamente se necessário
        if (typeof JSZip === 'undefined') {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
                s.onload = resolve; s.onerror = reject;
                document.head.appendChild(s);
            });
        }

        const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

        // Buscar inscrições confirmadas do horário (inclui grátis pela lisagem)
        const snap = await getDocs(query(collection(window.firebaseDb, 'registrations'), where('date', '==', date)));
        const validStatuses = new Set(['paid', 'confirmed', 'approved', 'lisagem_gratis']);
        const normalizeHour = (s) => { const m = String(s || '').match(/(\d{1,2})/); return m ? String(parseInt(m[1], 10)).padStart(2, '0') : null; };
        const targetHH = normalizeHour(hour);
        const evLower = String(eventType || '').toLowerCase();
        const rawIdLower = String(rawEventId || '').toLowerCase();

        const matched = [];
        snap.forEach(d => {
            const r = d.data();
            if (!validStatuses.has(r.status)) return;
            const rEvL = String(r.eventType || '').toLowerCase();
            if (!(evLower && rEvL.includes(evLower)) && !(rawIdLower && rEvL.includes(rawIdLower))) return;
            const regHH = normalizeHour(String(r.schedule || '')) || normalizeHour(String(r.hour || ''));
            if (targetHH && regHH && targetHH !== regHH) return;
            matched.push({ id: d.id, ...r });
        });

        matched.sort((a, b) => {
            const sa = a.slot != null ? Number(a.slot) : (a.slotNumber != null ? Number(a.slotNumber) : 9999);
            const sb = b.slot != null ? Number(b.slot) : (b.slotNumber != null ? Number(b.slotNumber) : 9999);
            if (sa !== sb) return sa - sb;
            return (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0);
        });

        if (matched.length === 0) { showToast('warning', 'Nenhuma inscrição confirmada neste horário.', 'Atenção'); return; }

        const fetchBlob = async (url) => {
            if (!url) return null;
            try {
                const r = await fetch(url, { mode: 'cors' });
                if (!r.ok) throw new Error();
                return await r.blob();
            } catch { return null; }
        };

        // Montar entradas
        const entries = [];
        const usedNames = new Set();
        let missingOriginalLogoCount = 0;
        for (let i = 0; i < matched.length; i++) {
            const r = matched[i];
            const posIdx = i + 1;
            const letter = String.fromCharCode(64 + posIdx);
            const teamName = r.teamName || `Time ${letter}`;
            let originalLogoUrl = null;
            try {
                originalLogoUrl = await resolveSpecOriginalLogoUrl(r);
            } catch (error) {
                console.warn('[logos] Não foi possível localizar o original do time:', r.teamName, error?.message);
            }
            if (!originalLogoUrl) {
                missingOriginalLogoCount++;
                continue;
            }

            const blob = await fetchBlob(originalLogoUrl);
            if (!blob) {
                missingOriginalLogoCount++;
                continue;
            }

            entries.push(buildSpecLogoEntry(
                teamName,
                blob,
                originalLogoUrl,
                `Time ${letter}`,
                usedNames,
                'original',
            ));
        }

        if (entries.length === 0) {
            showToast('warning', 'Nenhuma logo original está disponível para este horário.', 'Download não iniciado');
            return;
        }

        // Um único diretório, com os arquivos originais sem recompressão.
        const zip = new JSZip();
        const folder = zip.folder('LOGOS');
        for (const e of entries) {
            folder.file(e.fileName, e.blob);
        }

        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(zipBlob);
        a.download = `logos_${hour.replace(':', 'h')}_${date}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);

        await logAdminAction('logos_package_download', `Baixou pacote de logos — ${hour} / ${date} — ${entries.length} arquivos`);
        if (missingOriginalLogoCount > 0) {
            showToast(
                'warning',
                `Pacote gerado com ${entries.length} logo(s) originais. ${missingOriginalLogoCount} inscrição(ões) sem arquivo original foram ignoradas.`,
                'Logos originais ausentes',
            );
        } else {
            showToast('success', `✅ Pacote com ${entries.length} logo(s) original(is) gerado.`, 'Download iniciado');
        }

    } catch (err) {
        console.error('Erro ao gerar pacote SPEC:', err);
        showToast('error', 'Erro ao gerar ZIP: ' + (err.message || err), 'Erro');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-download mr-2"></i>Baixar todas as logos (ZIP)'; }
    }
}
window.baixarPacoteSPEC = baixarPacoteSPEC;

// Wrapper chamado pelos botões SPEC no modal de Slots por Horário
window.baixarPacoteSPECPorGrupo = function(eventType, rawEventId, date, hour) {
    window._currentManageHour = { date, eventType, hour, rawEventId };
    baixarPacoteSPEC();
};

function escapeAdminHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

window.saveProducts = saveProducts;

// ============================================================
// GERENCIAR EVENTOS
// ============================================================

let currentEventTab = 'camp';

function openEventsModal() {
    const modal = document.getElementById('modalEvents');
    if (!modal) return;
    modal.classList.remove('hidden');
    switchEventTab('camp');
}

function closeEventsModal() {
    const modal = document.getElementById('modalEvents');
    if (modal) modal.classList.add('hidden');
    cancelEventForm();
}

function switchEventTab(tab) {
    currentEventTab = tab;
    const tabs = ['camp', 'xtreino', 'diario'];
    const titles = { camp: 'Campeonatos Criados', xtreino: 'X-Treinos Criados', diario: 'Diário Criados' };
    const activeClass = 'bg-white shadow text-orange-600';
    const inactiveClass = 'text-gray-600 hover:bg-white';

    tabs.forEach(t => {
        const btn = document.getElementById('evtTab-' + t);
        if (!btn) return;
        btn.className = 'flex-1 py-2 px-4 rounded-md text-sm font-semibold transition-all ' + (t === tab ? activeClass : inactiveClass);
    });

    const listTitle = document.getElementById('evtListTitle');
    if (listTitle) listTitle.textContent = titles[tab];

    // SOLO disponível em CAMP e Diário.
    const tipoWrapper = document.getElementById('evtTipoWrapper');
    const tipoSelect = document.getElementById('evtTipo');
    if (tab === 'camp' || tab === 'diario') {
        if (tipoWrapper) tipoWrapper.style.display = '';
        if (tipoSelect) {
            tipoSelect.innerHTML = '<option value="SOLO">SOLO</option><option value="DUO">DUO</option><option value="SQUAD">SQUAD</option>';
        }
        const gruposWrapper = document.getElementById('evtGruposWrapper');
        if (gruposWrapper) gruposWrapper.style.display = '';
    } else {
        if (tipoWrapper) tipoWrapper.style.display = '';
        if (tipoSelect) {
            tipoSelect.innerHTML = '<option value="DUO">DUO</option><option value="SQUAD">SQUAD</option>';
        }
        const gruposWrapper = document.getElementById('evtGruposWrapper');
        if (gruposWrapper) gruposWrapper.style.display = 'none';
    }

    cancelEventForm();
    loadEventsList(tab);
}

function onEvtModoChange() {
    const modo = document.getElementById('evtModo')?.value;
    const hint = document.getElementById('evtVagasHint');
    if (!hint) return;
    if (modo === 'LIGA') {
        hint.textContent = 'Modo LIGA: deve ser 12 ou 15';
    } else {
        hint.textContent = 'Modo NORMAL: múltiplos de 12';
    }
}

function openNewEventForm() {
    document.getElementById('evtEditId').value = '';
    document.getElementById('evtEditCategory').value = currentEventTab;
    document.getElementById('evtOriginalEventType').value = '';
    document.getElementById('evtFormTitle').textContent = 'Novo Evento';
    document.getElementById('evtName').value = '';
    const evtEtNew = document.getElementById('evtEventType');
    if (evtEtNew) evtEtNew.value = '';
    document.getElementById('evtTipo').value = currentEventTab === 'camp' ? 'SOLO' : 'DUO';
    document.getElementById('evtModo').value = 'NORMAL';
    const fmtElNew = document.getElementById('evtFormato');
    if (fmtElNew) fmtElNew.value = 'Misto';
    document.getElementById('evtStatus').value = 'Aberto';
    const _ordemEl = document.getElementById('evtOrdem');
    if (_ordemEl) _ordemEl.value = '';
    document.getElementById('evtPremiado').value = 'NÃO';
    document.getElementById('evtEntrada').value = 'GRÁTIS';
    document.getElementById('evtVagas').value = '';
    const gruposEl = document.getElementById('evtGrupos');
    if (gruposEl) gruposEl.value = '';
    document.getElementById('evtData').value = '';
    document.getElementById('evtDescricao').value = '';
    document.getElementById('evtFormError').classList.add('hidden');
    onEvtModoChange();
    document.getElementById('evtFormArea').scrollIntoView({ behavior: 'smooth' });
}

function cancelEventForm() {
    document.getElementById('evtEditId').value = '';
    document.getElementById('evtOriginalEventType').value = '';
    document.getElementById('evtFormTitle').textContent = 'Novo Evento';
    document.getElementById('evtName').value = '';
    const evtEtCancel = document.getElementById('evtEventType');
    if (evtEtCancel) evtEtCancel.value = '';
    document.getElementById('evtVagas').value = '';
    const gruposEl = document.getElementById('evtGrupos');
    if (gruposEl) gruposEl.value = '';
    document.getElementById('evtData').value = '';
    document.getElementById('evtDescricao').value = '';
    document.getElementById('evtFormError').classList.add('hidden');
    // Limpar campos novos
    const precoInput = document.getElementById('evtPreco');
    if (precoInput) precoInput.value = '';
    const precoWrapper = document.getElementById('evtPrecoWrapper');
    if (precoWrapper) precoWrapper.style.display = 'none';
    clearEvtImage();
    const firstSize = document.querySelector('input[name="evtBannerSize"][value="1920x1080"]');
    if (firstSize) firstSize.checked = true;
    const regrasEl = document.getElementById('evtRegras');
    if (regrasEl) regrasEl.value = '';
    const rodadasEl = document.getElementById('evtRodadas');
    if (rodadasEl) rodadasEl.value = '';
    const pontuacaoEl = document.getElementById('evtPontuacao');
    if (pontuacaoEl) pontuacaoEl.value = '';
    const youtubeEl = document.getElementById('evtYoutubeUrl');
    if (youtubeEl) youtubeEl.value = '';
}

function validateEventForm(category) {
    const name = document.getElementById('evtName').value.trim();
    const modo = document.getElementById('evtModo').value;
    const vagas = parseInt(document.getElementById('evtVagas').value, 10);
    const urlType = document.getElementById('evtEventType')?.value || '';
    const editId = document.getElementById('evtEditId')?.value || '';
    const tipo = document.getElementById('evtTipo')?.value || '';

    if (!name) return 'Informe o nome do evento.';
    if (!vagas || vagas < 1) return 'Informe a quantidade de vagas.';
    if (urlType === 'camp-season-7' && (category !== 'camp' || !isCampSeason7EventName(name))) {
        return 'A URL /camp-season-7 só pode ser usada pelo evento Camp Season 7.';
    }
    if (urlType === 'camp-season-8' && (category !== 'camp' || !isCampSeason8EventName(name))) {
        return 'A URL /camp-s8 só pode ser usada pelo evento Camp Season 8.';
    }
    if (urlType === 'free-training' && editId !== 'VZ12DUp0bGGrr9VX9Lsp') {
        return 'A URL /gratuito é exclusiva do evento de Treino Gratuito por equipe.';
    }
    if (urlType === 'intensivo-freitas' && (category !== 'diario' || !isIntensivoFreitasEventName(name))) {
        return 'A URL /intensivo só pode ser usada pelo evento Intensivo Freitas na categoria Diário.';
    }
    if (urlType === 'diario-solo' && (category !== 'diario' || tipo !== 'SOLO')) {
        return 'A URL /solo só pode ser usada por um evento SOLO da categoria Diário.';
    }

    if (modo === 'NORMAL') {
        if (vagas % 12 !== 0) return `Modo NORMAL: a quantidade de vagas deve ser múltiplo de 12. Você informou ${vagas}.`;
    } else if (modo === 'LIGA') {
        if (vagas !== 12 && vagas !== 15) return `Modo LIGA: a quantidade de vagas deve ser 12 ou 15. Você informou ${vagas}.`;
    }

    if (category === 'camp') {
        const grupos = parseInt(document.getElementById('evtGrupos')?.value, 10);
        if (!grupos || grupos < 1) return 'Informe a quantidade de grupos para o Campeonato.';
    }

    return null;
}

function onEvtUrlTypeChange() {
    const selectedUrlType = document.getElementById('evtEventType')?.value;
    if (selectedUrlType === 'diario-solo') {
        const tipoSelect = document.getElementById('evtTipo');
        if (tipoSelect && Array.from(tipoSelect.options).some(option => option.value === 'SOLO')) {
            tipoSelect.value = 'SOLO';
        }
    }
}

function isCampSeason7EventName(value) {
    const normalized = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return normalized.includes('camp') && /\bseason\s*7\b/.test(normalized);
}

function isCampSeason8EventName(value) {
    const normalized = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return normalized.includes('camp') && /\bseason\s*8\b/.test(normalized);
}

function isIntensivoFreitasEventName(value) {
    const normalized = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return normalized.includes('intensivo') && normalized.includes('freitas');
}

let _isSavingEvent = false;

// ---- Helpers de upload de imagem do evento ----
function onEvtEntradaChange() {
    const isPago = document.getElementById('evtEntrada').value === 'PAGO';
    const wrapper = document.getElementById('evtPrecoWrapper');
    if (wrapper) wrapper.style.display = isPago ? '' : 'none';
}

function onEvtImageSelected(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const preview = document.getElementById('evtImagePreview');
    const previewImg = document.getElementById('evtImagePreviewImg');
    const previewName = document.getElementById('evtImagePreviewName');
    if (preview && previewImg) {
        previewImg.src = URL.createObjectURL(file);
        if (previewName) previewName.textContent = file.name;
        preview.classList.remove('hidden');
    }
    document.getElementById('evtImageUrl').value = '';
    const urlDirect = document.getElementById('evtImageUrlDirect');
    if (urlDirect) urlDirect.value = '';
}

function onEvtImageUrlInput(input) {
    const url = input.value.trim();
    const preview = document.getElementById('evtImagePreview');
    const previewImg = document.getElementById('evtImagePreviewImg');
    const previewName = document.getElementById('evtImagePreviewName');
    const fileInput = document.getElementById('evtImageInput');
    if (url) {
        if (fileInput) fileInput.value = '';
        document.getElementById('evtImageUrl').value = url;
        if (previewImg) previewImg.src = url;
        if (previewName) previewName.textContent = 'Link direto';
        if (preview) preview.classList.remove('hidden');
    } else {
        document.getElementById('evtImageUrl').value = '';
        if (preview) preview.classList.add('hidden');
    }
}

function clearEvtImage() {
    const input = document.getElementById('evtImageInput');
    const preview = document.getElementById('evtImagePreview');
    const previewImg = document.getElementById('evtImagePreviewImg');
    if (input) input.value = '';
    if (previewImg) previewImg.src = '';
    if (preview) preview.classList.add('hidden');
    const urlField = document.getElementById('evtImageUrl');
    if (urlField) urlField.value = '';
    const urlDirect = document.getElementById('evtImageUrlDirect');
    if (urlDirect) urlDirect.value = '';
}

async function uploadEvtImage(file, eventId) {
    const { ref, uploadBytes, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
    const { getAuth } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js');

    // Diagnóstico: verificar auth e bucket
    const auth = getAuth(window.firebaseApp);
    const currentUser = auth.currentUser;
    const bucketUrl = window.firebaseStorage?._url || window.firebaseStorage?.app?.options?.storageBucket || 'desconhecido';
    console.log('[Storage Upload] Auth user:', currentUser ? currentUser.email : 'NÃO AUTENTICADO');
    console.log('[Storage Upload] Bucket:', bucketUrl);
    console.log('[Storage Upload] File:', file.name, file.size, 'bytes');

    if (!currentUser) {
        throw new Error('Usuário não autenticado. Faça login novamente.');
    }

    const path = `events/${eventId || ('new_' + Date.now())}_${file.name}`;
    console.log('[Storage Upload] Path:', path);
    const storageRef = ref(window.firebaseStorage, path);
    await uploadBytes(storageRef, file);
    const url = await getDownloadURL(storageRef);
    console.log('[Storage Upload] Sucesso! URL:', url);
    return url;
}
// ---- Fim helpers ----

async function saveEventForm() {
    if (_isSavingEvent) return;

    const category = currentEventTab;
    const error = validateEventForm(category);
    const errorEl = document.getElementById('evtFormError');

    if (error) {
        errorEl.textContent = error;
        errorEl.classList.remove('hidden');
        return;
    }
    errorEl.classList.add('hidden');

    const saveBtn = document.querySelector('#evtFormArea button[onclick="saveEventForm()"]');
    const originalHtml = saveBtn ? saveBtn.innerHTML : null;

    _isSavingEvent = true;
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Salvando...';
    }

    const editId = document.getElementById('evtEditId').value;
    const bannerSizeEl = document.querySelector('input[name="evtBannerSize"]:checked');
    const entrada = document.getElementById('evtEntrada').value;
    const selectedUrlType = (document.getElementById('evtEventType')?.value || '').trim();
    const usesCampSeason7Url = selectedUrlType === 'camp-season-7';
    const usesCampSeason8Url = selectedUrlType === 'camp-season-8';
    const usesFreeTrainingUrl = selectedUrlType === 'free-training';
    const usesIntensivoFreitasUrl = selectedUrlType === 'intensivo-freitas';
    const usesDiarioSoloUrl = selectedUrlType === 'diario-solo';

    const data = {
        category,
        name: document.getElementById('evtName').value.trim(),
        eventType: usesFreeTrainingUrl
            ? (document.getElementById('evtOriginalEventType')?.value || null)
            : (usesCampSeason7Url || usesCampSeason8Url) ? 'camp-freitas' : (usesIntensivoFreitasUrl || usesDiarioSoloUrl) ? null : (selectedUrlType || null),
        urlSlug: usesCampSeason7Url ? 'camp-season-7' : usesCampSeason8Url ? 'camp-s8' : usesFreeTrainingUrl ? 'gratuito' : usesIntensivoFreitasUrl ? 'intensivo' : usesDiarioSoloUrl ? 'solo' : null,
        tipo: document.getElementById('evtTipo').value,
        modo: document.getElementById('evtModo').value,
        formato: (document.getElementById('evtFormato')?.value || 'MISTO').toUpperCase(),
        status: document.getElementById('evtStatus').value,
        premiado: document.getElementById('evtPremiado').value,
        premiacao: (document.getElementById('evtPremiacao')?.value || '').trim(),
        entrada,
        vagas: parseInt(document.getElementById('evtVagas').value, 10),
        quedas: parseInt(document.getElementById('evtQuedas')?.value, 10) || null,
        mapas: Array.from(document.querySelectorAll('input[name="evtMapas"]:checked')).map(el => el.value),
        descricao: document.getElementById('evtDescricao').value.trim(),
        regras: (document.getElementById('evtRegras')?.value || '').trim(),
        rodadas: (document.getElementById('evtRodadas')?.value || '').trim(),
        pontuacao: (document.getElementById('evtPontuacao')?.value || '').trim(),
        youtubeUrl: (document.getElementById('evtYoutubeUrl')?.value || '').trim(),
        bannerSize: bannerSizeEl ? bannerSizeEl.value : '1920x1080',
        ordem: parseInt(document.getElementById('evtOrdem')?.value, 10) || null,
        updatedAt: new Date().toISOString()
    };

    if (entrada === 'PAGO') {
        const preco = parseFloat(document.getElementById('evtPreco').value);
        if (preco > 0) data.preco = preco;
    } else {
        data.preco = null;
    }

    const dataVal = document.getElementById('evtData').value;
    if (dataVal) data.eventDate = new Date(dataVal).toISOString();

    if (category === 'camp') {
        data.grupos = parseInt(document.getElementById('evtGrupos')?.value, 10) || 0;
    }

    if (!editId) data.createdAt = new Date().toISOString();

    // Manter imageUrl existente como default
    const existingImageUrl = document.getElementById('evtImageUrl').value;
    if (existingImageUrl) data.imageUrl = existingImageUrl;

    try {
        if (data.urlSlug) {
            const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const existingSlug = await getDocs(query(
                collection(window.firebaseDb, 'adminEvents'),
                where('urlSlug', '==', data.urlSlug)
            ));
            if (existingSlug.docs.some(item => item.id !== editId)) {
                errorEl.textContent = 'Essa URL já está vinculada a outro evento. Escolha outro endereço.';
                errorEl.classList.remove('hidden');
                return;
            }
        }

        // Fazer upload da imagem se uma nova foi selecionada
        const imageFile = document.getElementById('evtImageInput').files?.[0];
        if (imageFile && window.firebaseStorage) {
            if (saveBtn) saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Enviando imagem...';
            const tempId = editId || ('tmp_' + Date.now());
            try {
                data.imageUrl = await uploadEvtImage(imageFile, tempId);
            } catch (uploadErr) {
                console.error('Erro no upload da imagem:', uploadErr);
                showToast('warning', 'Imagem não enviada (permissão negada). O evento será salvo sem imagem. Verifique as regras do Firebase Storage.', 'Atenção');
                // Continua sem imageUrl — o evento é salvo mesmo assim
            }
        }

        const { collection, doc, addDoc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        if (editId) {
            await updateDoc(doc(window.firebaseDb, 'adminEvents', editId), data);
            showToast('success', 'Evento atualizado com sucesso.', 'Salvo');
        } else {
            await addDoc(collection(window.firebaseDb, 'adminEvents'), data);
            showToast('success', 'Evento criado com sucesso.', 'Criado');
        }
        window.invalidateAdminReports?.();
        cancelEventForm();
        await loadEventsList(category);
    } catch (err) {
        console.error('Erro ao salvar evento:', err);
        errorEl.textContent = 'Erro ao salvar evento: ' + (err.message || err);
        errorEl.classList.remove('hidden');
    } finally {
        _isSavingEvent = false;
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = originalHtml || '<i class="fas fa-save mr-1"></i>Salvar Evento';
        }
    }
}

async function loadEventsList(category) {
    const listEl = document.getElementById('evtList');
    if (!listEl || !window.firebaseDb) return;
    listEl.innerHTML = '<div class="text-center py-8 text-gray-400"><i class="fas fa-spinner fa-spin text-2xl"></i></div>';

    try {
        const { collection, query, where, orderBy, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const colRef = collection(window.firebaseDb, 'adminEvents');
        let snap;
        try {
            snap = await getDocs(query(colRef, where('category', '==', category), orderBy('createdAt', 'desc')));
        } catch (indexErr) {
            if (indexErr?.code === 'failed-precondition') {
                snap = await getDocs(query(colRef, where('category', '==', category)));
            } else {
                throw indexErr;
            }
        }

        if (snap.empty) {
            listEl.innerHTML = '<div class="text-center py-10 text-gray-400"><i class="fas fa-calendar-times text-3xl mb-2 block"></i>Nenhum evento cadastrado ainda.</div>';
            return;
        }

        const categoryLabels = { camp: 'CAMP', xtreino: 'XTREINO', diario: 'DIÁRIO' };
        const statusColors = {
            'Aberto': 'bg-green-100 text-green-700',
            'Em andamento': 'bg-blue-100 text-blue-700',
            'Em breve': 'bg-yellow-100 text-yellow-700',
            'Fechado': 'bg-red-100 text-red-700'
        };

        listEl.innerHTML = snap.docs.map(d => {
            const ev = d.data();
            const statusCls = statusColors[ev.status] || 'bg-gray-100 text-gray-600';
            const dateStr = ev.eventDate ? new Date(ev.eventDate).toLocaleString('pt-BR') : '—';
            const gruposStr = category === 'camp' && ev.grupos ? `<span class="text-xs text-gray-500">Grupos: <b>${ev.grupos}</b></span>` : '';
            const eventPageUrl = d.id === 'VZ12DUp0bGGrr9VX9Lsp'
                ? '/gratuito'
                : typeof ev.urlSlug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(ev.urlSlug)
                ? `/${encodeURIComponent(ev.urlSlug)}`
                : `evento.html?id=${encodeURIComponent(d.id)}`;
            return `<div class="bg-white border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div class="flex-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-2 mb-1">
                        <span class="font-bold text-sm text-gray-800 truncate">${escapeAdminHtml(ev.name)}</span>
                        <span class="text-xs px-2 py-0.5 rounded-full font-semibold ${statusCls}">${ev.status || 'Aberto'}</span>
                        <span class="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-semibold">${ev.tipo}</span>
                        <span class="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">${ev.modo}</span>
                    </div>
                    <div class="flex flex-wrap gap-3 text-xs text-gray-500">
                        <span>Vagas: <b>${ev.vagas}</b></span>
                        ${gruposStr}
                        <span>Premiado: <b>${ev.premiado}</b></span>
                        <span>Entrada: <b>${ev.entrada}</b></span>
                        <span>Data: <b>${dateStr}</b></span>
                    </div>
                    ${ev.descricao ? `<p class="text-xs text-gray-400 mt-1 truncate">${escapeAdminHtml(ev.descricao)}</p>` : ''}
                </div>
                <div class="flex gap-2 flex-shrink-0 flex-wrap">
                    ${category === 'camp' ? `<button onclick="openCampGroupsModal('${d.id}', this.dataset.name)" data-name="${escapeAdminHtml(ev.name || '')}" title="Gerenciar grupos" class="px-3 py-1.5 bg-orange-50 text-orange-600 rounded-lg text-xs font-semibold hover:bg-orange-100"><i class="fas fa-users mr-1"></i>Grupos</button>` : ''}
                    <a href="${eventPageUrl}" target="_blank" class="px-3 py-1.5 bg-gray-50 text-gray-600 rounded-lg text-xs font-semibold hover:bg-gray-100 inline-flex items-center" title="Ver página do evento">
                        <i class="fas fa-external-link-alt mr-1"></i>Ver Página
                    </a>
                    <button onclick="openEventSlotsModal('${d.id}', this.dataset.name)" data-name="${escapeAdminHtml(ev.name || '')}" title="Ver slots por horário" class="px-3 py-1.5 bg-green-50 text-green-700 rounded-lg text-xs font-semibold hover:bg-green-100">
                        <i class="fas fa-hashtag mr-1"></i>Slots
                    </button>
                    <button onclick="editEventItem('${d.id}')" title="Editar" class="px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-xs font-semibold hover:bg-blue-100">
                        <i class="fas fa-pen mr-1"></i>Editar
                    </button>
                    <button onclick="deleteEventItem('${d.id}')" title="Excluir" class="px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-semibold hover:bg-red-100">
                        <i class="fas fa-trash mr-1"></i>Excluir
                    </button>
                </div>
            </div>`;
        }).join('');
    } catch (err) {
        console.error('Erro ao carregar eventos:', err);
        listEl.innerHTML = '<div class="text-center py-8 text-red-400">Erro ao carregar eventos.</div>';
    }
}

async function editEventItem(eventId) {
    if (!window.firebaseDb) return;
    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDoc(doc(window.firebaseDb, 'adminEvents', eventId));
        if (!snap.exists()) { showToast('error', 'Evento não encontrado.', 'Erro'); return; }
        const ev = snap.data();

        document.getElementById('evtEditId').value = eventId;
        document.getElementById('evtOriginalEventType').value = ev.eventType || '';
        document.getElementById('evtFormTitle').textContent = 'Editar Evento';
        document.getElementById('evtName').value = ev.name || '';
        const evtEventTypeEl = document.getElementById('evtEventType');
        if (evtEventTypeEl) {
            if (ev.urlSlug === 'camp-season-7' || (ev.category === 'camp' && isCampSeason7EventName(ev.name))) {
                evtEventTypeEl.value = 'camp-season-7';
            } else if (ev.urlSlug === 'camp-s8' || (ev.category === 'camp' && isCampSeason8EventName(ev.name))) {
                evtEventTypeEl.value = 'camp-season-8';
            } else if (ev.urlSlug === 'gratuito') {
                evtEventTypeEl.value = 'free-training';
            } else if (ev.urlSlug === 'intensivo' || (ev.category === 'diario' && isIntensivoFreitasEventName(ev.name))) {
                evtEventTypeEl.value = 'intensivo-freitas';
            } else if (ev.urlSlug === 'solo') {
                evtEventTypeEl.value = 'diario-solo';
            } else {
                evtEventTypeEl.value = ev.eventType || '';
            }
        }
        document.getElementById('evtTipo').value = ev.tipo || 'SOLO';
        document.getElementById('evtModo').value = ev.modo || 'NORMAL';
        const fmtEl = document.getElementById('evtFormato');
        if (fmtEl) fmtEl.value = (ev.formato || 'MISTO').toUpperCase();
        document.getElementById('evtStatus').value = ev.status || 'Aberto';
        const ordemEl = document.getElementById('evtOrdem');
        if (ordemEl) ordemEl.value = ev.ordem != null ? ev.ordem : '';
        document.getElementById('evtPremiado').value = ev.premiado || 'NÃO';
        const premiacaoEl = document.getElementById('evtPremiacao');
        if (premiacaoEl) premiacaoEl.value = ev.premiacao || '';
        document.getElementById('evtEntrada').value = ev.entrada || 'GRÁTIS';
        document.getElementById('evtVagas').value = ev.vagas || '';
        const gruposEl = document.getElementById('evtGrupos');
        if (gruposEl) gruposEl.value = ev.grupos || '';
        if (ev.eventDate) {
            const dt = new Date(ev.eventDate);
            const pad = n => String(n).padStart(2, '0');
            document.getElementById('evtData').value = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        } else {
            document.getElementById('evtData').value = '';
        }
        document.getElementById('evtDescricao').value = ev.descricao || '';
        const regrasEl = document.getElementById('evtRegras');
        if (regrasEl) regrasEl.value = ev.regras || '';
        const rodadasEl = document.getElementById('evtRodadas');
        if (rodadasEl) rodadasEl.value = ev.rodadas || '';
        const pontuacaoEl = document.getElementById('evtPontuacao');
        if (pontuacaoEl) pontuacaoEl.value = ev.pontuacao || '';
        const youtubeEl = document.getElementById('evtYoutubeUrl');
        if (youtubeEl) youtubeEl.value = ev.youtubeUrl || '';

        // Quedas
        const quedasEl = document.getElementById('evtQuedas');
        if (quedasEl) quedasEl.value = ev.quedas || '';

        // Mapas — desmarcar tudo e marcar os salvos
        document.querySelectorAll('input[name="evtMapas"]').forEach(cb => {
            cb.checked = Array.isArray(ev.mapas) && ev.mapas.includes(cb.value);
        });

        // Preço
        const precoInput = document.getElementById('evtPreco');
        if (precoInput) precoInput.value = ev.preco || '';
        onEvtEntradaChange();

        // Banner size
        if (ev.bannerSize) {
            const sizeRadio = document.querySelector(`input[name="evtBannerSize"][value="${ev.bannerSize}"]`);
            if (sizeRadio) sizeRadio.checked = true;
        }

        // Imagem existente
        clearEvtImage();
        if (ev.imageUrl) {
            const preview = document.getElementById('evtImagePreview');
            const previewImg = document.getElementById('evtImagePreviewImg');
            const previewName = document.getElementById('evtImagePreviewName');
            const urlField = document.getElementById('evtImageUrl');
            if (previewImg) previewImg.src = ev.imageUrl;
            if (previewName) previewName.textContent = 'Imagem atual';
            if (preview) preview.classList.remove('hidden');
            if (urlField) urlField.value = ev.imageUrl;
        }

        document.getElementById('evtFormError').classList.add('hidden');
        onEvtModoChange();
        document.getElementById('evtFormArea').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
        console.error('Erro ao carregar evento para edição:', err);
        showToast('error', 'Erro ao carregar evento.', 'Erro');
    }
}

// ===== CAMP GRUPOS (Multi-Phase) =====
let _campGroupsEventId = null;
let _campGroupsPhase = 'fase1';
let _campPhaseList = []; // phases found in Firestore for this event, sorted

function _phaseLabel(key) {
    if (!key) return '';
    if (key === 'semifinal') return 'Semifinal';
    if (key === 'final') return 'Final 🏆';
    if (key === 'classificatoria') return 'Fase 1';
    const m = key.match(/^fase(\d+)$/i);
    if (m) return `Fase ${m[1]}`;
    return key;
}
function _phaseOrder(key) {
    if (key === 'final') return 99;
    if (key === 'semifinal') return 98;
    if (key === 'classificatoria') return 1;
    const m = key.match(/^fase(\d+)$/i);
    return m ? parseInt(m[1]) : 50;
}
function _phaseTeamSize(key) {
    return (key === 'semifinal' || key === 'final') ? 15 : 12;
}
function _prevPhaseKey(key) {
    if (key === 'final') return 'semifinal';
    if (key === 'semifinal') {
        const fases = _campPhaseList.filter(p => /^fase\d+$/.test(p.key));
        return fases.length ? fases[fases.length - 1].key : 'fase1';
    }
    const m = key.match(/^fase(\d+)$/i);
    if (m) { const n = parseInt(m[1]); return n > 1 ? `fase${n - 1}` : null; }
    return null;
}

function openCampGroupsModal(eventId, eventName) {
    _campGroupsEventId = eventId;
    _campGroupsPhase = 'fase1';
    _campPhaseList = [];
    const modal = document.getElementById('campGroupsModal');
    if (!modal) return;
    const titleEl = document.getElementById('campGroupsTitle');
    if (titleEl) titleEl.innerHTML = `<i class="fas fa-users text-orange-500 mr-2"></i>Grupos — ${escapeAdminHtml(eventName || 'Campeonato')}`;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    loadCampPhaseList(false);
}

function closeCampGroupsModal() {
    const modal = document.getElementById('campGroupsModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    _campGroupsEventId = null;
    _campPhaseList = [];
}

async function loadCampPhaseList(keepCurrentPhase = false) {
    const tabsEl = document.getElementById('campPhaseTabs');
    if (!window.firebaseDb || !_campGroupsEventId) return;
    if (tabsEl) tabsEl.innerHTML = '<span class="text-xs text-gray-400"><i class="fas fa-spinner fa-spin mr-1"></i>Carregando...</span>';

    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        // Probe known keys directly — no index needed, no collection query
        const keysToProbe = [
            'classificatoria', // legacy alias
            'fase1','fase2','fase3','fase4','fase5','fase6','fase7','fase8',
            'semifinal','final'
        ];
        const seen = new Set();
        const phases = [];
        const reads = keysToProbe.map(k =>
            getDoc(doc(window.firebaseDb, 'camp_groups', `${_campGroupsEventId}_${k}`))
                .then(snap => ({ k, snap }))
                .catch(() => ({ k, snap: null }))
        );
        const results = await Promise.all(reads);
        results.forEach(({ k, snap }) => {
            if (!snap || !snap.exists()) return;
            let key = k === 'classificatoria' ? 'fase1' : k;
            if (seen.has(key)) return;
            seen.add(key);
            phases.push({ key, label: _phaseLabel(key), order: _phaseOrder(key) });
        });
        phases.sort((a, b) => a.order - b.order);
        _campPhaseList = phases;

        _renderCampPhaseTabs(phases);
        _updateNextPhaseSelect(phases);

        const toSelect = keepCurrentPhase && phases.find(p => p.key === _campGroupsPhase)
            ? _campGroupsPhase : (phases[0]?.key || 'fase1');
        setCampGroupsPhase(toSelect, true);

    } catch (err) {
        console.error('Erro ao carregar fases:', err);
        if (tabsEl) tabsEl.innerHTML = '<span class="text-xs text-red-400">Erro ao carregar fases.</span>';
    }
}

function _renderCampPhaseTabs(phases) {
    const tabsEl = document.getElementById('campPhaseTabs');
    if (!tabsEl) return;
    if (!phases.length) {
        tabsEl.innerHTML = '<span class="text-xs text-gray-400 italic">Nenhuma fase gerada ainda.</span>';
        return;
    }
    let html = '';
    phases.forEach((p, i) => {
        html += `<button id="campPhaseBtn_${p.key}" onclick="setCampGroupsPhase('${p.key}')"
            class="px-3 py-1.5 rounded-lg font-bold text-xs bg-gray-100 text-gray-700 transition-colors whitespace-nowrap">
            ${escapeAdminHtml(p.label.toUpperCase())}
        </button>`;
        if (i < phases.length - 1) html += `<i class="fas fa-arrow-right text-gray-400 text-xs self-center"></i>`;
    });
    tabsEl.innerHTML = html;
}

function _updateNextPhaseSelect(phases) {
    const sel = document.getElementById('campNextPhaseSelect');
    if (!sel) return;
    const existingKeys = new Set(phases.map(p => p.key));
    const opts = [];

    if (!existingKeys.has('fase1')) {
        opts.push({ key: 'fase1', label: 'Fase 1 (inscritos)' });
    } else {
        const lastN = phases.filter(p => /^fase\d+$/.test(p.key))
            .reduce((mx, p) => Math.max(mx, parseInt(p.key.replace('fase', ''))), 0);
        if (lastN > 0 && !existingKeys.has('semifinal')) {
            opts.push({ key: `fase${lastN + 1}`, label: `Fase ${lastN + 1}` });
            opts.push({ key: 'semifinal', label: 'Semifinal (direto)' });
        }
        if (existingKeys.has('semifinal') && !existingKeys.has('final')) {
            opts.push({ key: 'final', label: 'Final' });
        }
    }
    if (!opts.length) opts.push({ key: 'regenerar', label: '— Regenerar fase atual —' });

    sel.innerHTML = opts.map(o => `<option value="${o.key}">${o.label}</option>`).join('');
    _onNextPhaseSelectChange();
}

function _onNextPhaseSelectChange() {
    const sel = document.getElementById('campNextPhaseSelect');
    const key = sel?.value || '';
    const advWrapper = document.getElementById('campAdvancingWrapper');
    const labelEl = document.getElementById('campAdvancingLabel');
    const genBtn = document.getElementById('campGenerateBtn');
    const isFinal = key === 'final';
    if (advWrapper) advWrapper.style.display = isFinal ? 'none' : '';
    if (labelEl) {
        if (key === 'semifinal' || key === 'final') labelEl.textContent = `Times que avançam para a ${_phaseLabel(key)}`;
        else { const n = key.match(/^fase(\d+)$/)?.[1]; labelEl.textContent = n ? `Times que avançam para Fase ${n}` : 'Times que avançam'; }
    }
    if (genBtn) genBtn.innerHTML = `<i class="fas fa-list-ol mr-1"></i>Gerar ${_phaseLabel(key)}`;
}

function setCampGroupsPhase(phase, reload = true) {
    _campGroupsPhase = phase;
    document.querySelectorAll('[id^="campPhaseBtn_"]').forEach(btn => {
        const isActive = btn.id === `campPhaseBtn_${phase}`;
        btn.className = isActive
            ? 'px-3 py-1.5 rounded-lg font-bold text-xs bg-orange-600 text-white transition-colors whitespace-nowrap'
            : 'px-3 py-1.5 rounded-lg font-bold text-xs bg-gray-100 text-gray-700 transition-colors whitespace-nowrap';
    });
    const teamSize = _phaseTeamSize(phase);
    const phaseLabel = _phaseLabel(phase);
    const descTextEl = document.getElementById('campPhaseDescText');
    if (descTextEl) {
        if (phase === 'final') descTextEl.textContent = `Final: ${teamSize} times por grupo. Times vêm dos que avançaram na Semifinal.`;
        else if (phase === 'semifinal') descTextEl.textContent = `Semifinal: ${teamSize} times por grupo, vindos da fase anterior. Informe quantos avançam para a Final.`;
        else { const n = phase.match(/^fase(\d+)$/)?.[1] || '1'; descTextEl.textContent = `${phaseLabel}: ${teamSize} times por grupo${n === '1' ? ', ordem de inscrição' : ', top 6 de cada grupo anterior'}. 6 avançam por grupo.`; }
    }
    const infoEl = document.getElementById('campPhaseInfo');
    if (infoEl) infoEl.classList.add('hidden');
    if (reload) loadCampGroups();
}

async function loadCampGroups() {
    const container = document.getElementById('campGroupsContent');
    if (!container || !window.firebaseDb || !_campGroupsEventId) return;
    container.innerHTML = '<div class="text-center py-8 text-gray-400"><i class="fas fa-spinner fa-spin text-2xl"></i></div>';
    try {
        const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const phase = _campGroupsPhase;
        // Try the phase key; also try 'classificatoria' as alias when phase=fase1
        const keysToTry = [phase];
        if (phase === 'fase1') keysToTry.push('classificatoria');
        let data = null;
        for (const k of keysToTry) {
            const snap = await getDoc(doc(window.firebaseDb, 'camp_groups', `${_campGroupsEventId}_${k}`));
            if (snap.exists()) { data = snap.data(); break; }
        }
        if (!data) {
            container.innerHTML = `<div class="text-center py-8 text-gray-400 text-sm">Nenhum grupo gerado para esta fase.<br>Use o seletor abaixo para gerar.</div>`;
            return;
        }
        renderCampGroups(data.groups || [], data.advancingPerGroup || 0, data.generatedAt, data.teamSize);
    } catch (err) {
        console.error('Erro ao carregar grupos:', err);
        container.innerHTML = '<div class="text-center py-4 text-red-400 text-sm">Erro ao carregar grupos.</div>';
    }
}

function renderCampGroups(groups, advancingPerGroup, generatedAt, teamSize) {
    const container = document.getElementById('campGroupsContent');
    if (!container) return;
    if (!groups || !groups.length) {
        container.innerHTML = '<div class="text-center py-8 text-gray-400 text-sm">Nenhum grupo gerado.</div>';
        return;
    }
    const capacity = teamSize || (_campGroupsPhase === 'classificatoria' ? 12 : 15);
    const totalTeams = groups.reduce((s, g) => s + g.teams.length, 0);
    const dateStr = generatedAt?.toDate ? generatedAt.toDate().toLocaleString('pt-BR') : (generatedAt ? new Date(generatedAt).toLocaleString('pt-BR') : '');
    const advInfo = advancingPerGroup
        ? `<div class="flex items-center gap-2 mb-4 p-3 bg-blue-50 border border-blue-100 rounded-xl text-sm text-blue-700">
               <i class="fas fa-arrow-up"></i>
               <span><b>${advancingPerGroup}</b> time(s) avançam por grupo</span>
               <span class="ml-auto text-xs text-blue-400">${totalTeams} times · ${groups.length} grupos</span>
           </div>` : '';
    const dateInfo = dateStr ? `<p class="text-xs text-gray-400 mb-3">Gerado em: ${dateStr}</p>` : '';
    container.innerHTML = advInfo + dateInfo + groups.map(g => {
        const count = g.teams.length;
        const isFull = count >= capacity;
        const statusBadge = isFull
            ? `<span class="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-bold">COMPLETO</span>`
            : `<span class="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-bold">AGUARDANDO</span>`;
        return `
        <div class="border border-gray-200 rounded-xl overflow-hidden mb-3">
            <div class="bg-orange-50 border-b border-orange-100 px-4 py-2 flex justify-between items-center gap-2">
                <span class="font-bold text-orange-700 text-sm">${g.name} <span class="font-normal text-gray-500">(${count}/${capacity})</span></span>
                ${statusBadge}
            </div>
            <ul class="divide-y divide-gray-100">
                ${g.teams.map((t, j) => `
                <li class="flex items-center gap-3 px-4 py-2">
                    <span class="w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-xs font-bold flex items-center justify-center flex-shrink-0">${j + 1}</span>
                    <span class="text-sm text-gray-800 flex-1">${escapeAdminHtml(t)}</span>
                    ${advancingPerGroup && j < advancingPerGroup ? '<span class="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap">Avança ↑</span>' : ''}
                </li>`).join('')}
            </ul>
        </div>`;
    }).join('');
}

async function _getTeamsFromPrevPhase(eventId, prevKey) {
    const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const keysToTry = [prevKey];
    if (prevKey === 'fase1') keysToTry.push('classificatoria');
    for (const k of keysToTry) {
        const snap = await getDoc(doc(window.firebaseDb, 'camp_groups', `${eventId}_${k}`));
        if (snap.exists()) return snap.data();
    }
    return null;
}

async function generateCampGroups() {
    const eventId = _campGroupsEventId;
    if (!eventId) return;

    // Phase to generate comes from the selector
    const sel = document.getElementById('campNextPhaseSelect');
    const phase = sel?.value || 'fase1';
    if (phase === 'regenerar') { await reorganizarGrupos(); return; }

    const advancingInput = document.getElementById('campAdvancingInput');
    const totalAdvancing = parseInt(advancingInput?.value || '0', 10) || 0;
    const teamSize = _phaseTeamSize(phase);

    const btn = document.getElementById('campGenerateBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Gerando...'; }

    try {
        const { collection, query, where, getDocs, doc, setDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        let teams = [];

        const isFirstPhase = phase === 'fase1' || phase === 'classificatoria';
        if (isFirstPhase) {
            // Fase 1: from registrations sorted by inscription date
            const regsSnap = await getDocs(query(
                collection(window.firebaseDb, 'registrations'),
                where('eventType', '==', eventId)
            ));
            const validSt = new Set(['confirmed', 'paid', 'approved']);
            const entries = []; const seen = new Set();
            regsSnap.docs.forEach(d => {
                const data = d.data();
                if (!validSt.has(data.status) || !data.teamName) return;
                const norm = data.teamName.trim().toLowerCase().replace(/\s+/g, ' ');
                if (seen.has(norm)) return;
                seen.add(norm);
                const ts = data.createdAt?.toMillis?.() || (data.createdAt?.seconds || 0) * 1000;
                entries.push({ name: data.teamName, ts });
            });
            entries.sort((a, b) => a.ts - b.ts);
            teams = entries.map(e => e.name);
        } else {
            // Subsequent phases: top-N from previous phase groups
            const prevKey = _prevPhaseKey(phase);
            if (!prevKey) { showToast('warning', 'Fase anterior não encontrada.', 'Atenção'); return; }
            const prevData = await _getTeamsFromPrevPhase(eventId, prevKey);
            if (!prevData) {
                showToast('warning', `Gere os grupos de "${_phaseLabel(prevKey)}" primeiro.`, 'Atenção');
                return;
            }
            const prevAdv = prevData.advancingPerGroup || 6;
            if (!prevAdv) { showToast('warning', 'Defina quantos avançam na fase anterior antes de gerar a próxima.', 'Atenção'); return; }
            (prevData.groups || []).forEach(g => g.teams.slice(0, prevAdv).forEach(t => { if (t) teams.push(t); }));
        }

        if (!teams.length) { showToast('warning', 'Nenhum time encontrado para esta fase.', 'Sem times'); return; }

        const groups = [];
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        for (let i = 0; i < teams.length; i += teamSize) {
            const gIdx = groups.length;
            const letter = letters[gIdx] || String(gIdx + 1);
            groups.push({ name: `Grupo ${letter}`, teams: teams.slice(i, i + teamSize) });
        }

        const defaultAdv = phase === 'final' ? 0 : 6;
        const advancingPerGroup = totalAdvancing > 0 && groups.length > 0
            ? Math.ceil(totalAdvancing / groups.length) : defaultAdv;

        await setDoc(doc(window.firebaseDb, 'camp_groups', `${eventId}_${phase}`), {
            eventId, phaseKey: phase, phaseOrder: _phaseOrder(phase),
            teamSize, advancingPerGroup, totalAdvancing: totalAdvancing || advancingPerGroup * groups.length,
            groups, generatedAt: serverTimestamp()
        });

        const advMsg = advancingPerGroup ? ` · ${advancingPerGroup} avançam por grupo` : '';
        showToast('success', `${_phaseLabel(phase)}: ${groups.length} grupo(s) · ${teams.length} times${advMsg}.`, 'Gerado');
        _updatePhaseInfo(phase, groups.length, teams.length, advancingPerGroup);

        await loadCampPhaseList(false);
        setCampGroupsPhase(phase, false);
        renderCampGroups(groups, advancingPerGroup, null, teamSize);

    } catch (err) {
        console.error('Erro ao gerar grupos:', err);
        showToast('error', 'Erro ao gerar grupos: ' + (err.message || ''), 'Erro');
    } finally {
        if (btn) { btn.disabled = false; _onNextPhaseSelectChange(); }
    }
}

async function reorganizarGrupos() {
    const eventId = _campGroupsEventId;
    const phase = _campGroupsPhase;
    if (!eventId) return;
    if (!confirm(`Reorganizar redistribuirá todos os grupos de "${_phaseLabel(phase)}" pela ordem atual. Confirmar?`)) return;

    const btn = document.getElementById('campReorganizeBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Reorganizando...'; }

    try {
        const { collection, query, where, getDocs, doc, setDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const teamSize = _phaseTeamSize(phase);
        const advancingInput = document.getElementById('campAdvancingInput');
        const totalAdvancing = parseInt(advancingInput?.value || '0', 10) || 0;
        let teams = [];

        const isFirst = phase === 'fase1' || phase === 'classificatoria';
        if (isFirst) {
            const regsSnap = await getDocs(query(
                collection(window.firebaseDb, 'registrations'),
                where('eventType', '==', eventId)
            ));
            const validSt = new Set(['confirmed', 'paid', 'approved']);
            const entries = []; const seen = new Set();
            regsSnap.docs.forEach(d => {
                const data = d.data();
                if (!validSt.has(data.status) || !data.teamName) return;
                const norm = data.teamName.trim().toLowerCase().replace(/\s+/g, ' ');
                if (seen.has(norm)) return; seen.add(norm);
                const ts = data.createdAt?.toMillis?.() || (data.createdAt?.seconds || 0) * 1000;
                entries.push({ name: data.teamName, ts });
            });
            entries.sort((a, b) => a.ts - b.ts);
            teams = entries.map(e => e.name);
        } else {
            const prevKey = _prevPhaseKey(phase);
            const prevData = prevKey ? await _getTeamsFromPrevPhase(eventId, prevKey) : null;
            if (!prevData) { showToast('warning', 'Fase anterior não encontrada.', 'Atenção'); return; }
            const prevAdv = prevData.advancingPerGroup || 6;
            (prevData.groups || []).forEach(g => g.teams.slice(0, prevAdv).forEach(t => { if (t) teams.push(t); }));
        }

        if (!teams.length) { showToast('warning', 'Nenhum time encontrado.', 'Sem times'); return; }

        const groups = [];
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        for (let i = 0; i < teams.length; i += teamSize) {
            const gIdx = groups.length;
            const letter = letters[gIdx] || String(gIdx + 1);
            groups.push({ name: `Grupo ${letter}`, teams: teams.slice(i, i + teamSize) });
        }
        const advancingPerGroup = totalAdvancing > 0 && groups.length > 0 ? Math.ceil(totalAdvancing / groups.length) : (phase === 'final' ? 0 : 6);

        await setDoc(doc(window.firebaseDb, 'camp_groups', `${eventId}_${phase}`), {
            eventId, phaseKey: phase, phaseOrder: _phaseOrder(phase),
            teamSize, advancingPerGroup, totalAdvancing: totalAdvancing || advancingPerGroup * groups.length,
            groups, generatedAt: serverTimestamp()
        });

        renderCampGroups(groups, advancingPerGroup, null, teamSize);
        _updatePhaseInfo(phase, groups.length, teams.length, advancingPerGroup);
        showToast('success', `Grupos reorganizados: ${groups.length} grupo(s), ${teams.length} time(s).`, 'Reorganizado');

    } catch (err) {
        console.error('Erro ao reorganizar grupos:', err);
        showToast('error', 'Erro ao reorganizar: ' + (err.message || ''), 'Erro');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-redo mr-1"></i>Reorganizar'; }
    }
}

function _updatePhaseInfo(phase, numGroups, numTeams, advancingPerGroup) {
    const infoEl = document.getElementById('campPhaseInfo');
    if (!infoEl) return;
    const totalAdv = advancingPerGroup * numGroups;
    if (phase === 'final') {
        infoEl.textContent = `Final: ${numTeams} times em ${numGroups} grupo(s).`;
    } else if (phase === 'semifinal') {
        infoEl.textContent = `Semifinal: ${numGroups} grupo(s) · ${numTeams} times · ${totalAdv} avançam para a Final`;
    } else {
        const nextLabel = _phaseLabel(`fase${(_phaseOrder(phase) || 1) + 1}`);
        infoEl.textContent = `${numGroups} grupo(s) · ${numTeams} times · ${totalAdv} avançam → ${nextLabel}`;
    }
    infoEl.classList.remove('hidden');
}

async function deleteEventItem(eventId) {
    if (!confirm('Tem certeza que deseja excluir este evento?')) return;
    try {
        const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        await deleteDoc(doc(window.firebaseDb, 'adminEvents', eventId));
        showToast('success', 'Evento excluído.', 'Excluído');
        await loadEventsList(currentEventTab);
    } catch (err) {
        console.error('Erro ao excluir evento:', err);
        showToast('error', 'Erro ao excluir evento.', 'Erro');
    }
}

async function loadEventsPreview() {
    const previewEl = document.getElementById('eventsPreview');
    if (!previewEl || !window.firebaseDb) return;

    try {
        const { collection, getDocs, query, orderBy, limit } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const colRef = collection(window.firebaseDb, 'adminEvents');
        let snap;
        try {
            snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(6)));
        } catch (indexErr) {
            if (indexErr?.code === 'failed-precondition') {
                snap = await getDocs(query(colRef, limit(6)));
            } else {
                throw indexErr;
            }
        }

        if (snap.empty) {
            previewEl.innerHTML = '<p class="text-sm text-gray-400 text-center py-3">Nenhum evento cadastrado. Clique em "Criar / Gerenciar" para começar.</p>';
            return;
        }

        const catLabel = { camp: '🏆 Campeonato', xtreino: '🎮 X-Treino', diario: '📅 Diário' };
        const statusColors = { 'Aberto': 'bg-green-100 text-green-700', 'Em andamento': 'bg-blue-100 text-blue-700', 'Fechado': 'bg-red-100 text-red-700' };

        previewEl.innerHTML = snap.docs.map(d => {
            const ev = d.data();
            const statusCls = statusColors[ev.status] || 'bg-gray-100 text-gray-600';
            // Normaliza category para lowercase antes de buscar no mapa (evita 'CAMP' não encontrado)
            const catStr = catLabel[(ev.category || '').toLowerCase()] || ev.category || '—';
            return `<div class="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <div class="flex items-center gap-2 min-w-0">
                    <span class="text-xs text-gray-500 whitespace-nowrap">${catStr}</span>
                    <span class="font-medium text-sm truncate">${escapeAdminHtml(ev.name || '(sem nome)')}</span>
                    <span class="text-xs px-1.5 py-0.5 rounded-full ${statusCls} whitespace-nowrap">${ev.status || 'Aberto'}</span>
                </div>
                <span class="text-xs text-gray-400 whitespace-nowrap ml-2">${ev.tipo} · ${ev.modo} · ${ev.vagas} vagas</span>
            </div>`;
        }).join('');
    } catch (err) {
        const previewEl2 = document.getElementById('eventsPreview');
        if (previewEl2) previewEl2.innerHTML = '<p class="text-sm text-gray-400 text-center py-3">Não foi possível carregar eventos.</p>';
    }
}
async function loadRoomCreationEvents(forceRefresh = false) {
    const list = document.getElementById('roomCreationEventsList');
    if (!list) return;
    if (!canManageLobbitoRooms()) {
        list.innerHTML = '<div class="col-span-full rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Seu cargo não tem acesso à criação de salas.</div>';
        return;
    }
    const refresh = document.getElementById('roomCreationRefresh');
    if (refresh) {
        refresh.disabled = true;
        refresh.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Carregando...';
    }
    list.innerHTML = '<div class="col-span-full py-8 text-center text-sm text-gray-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando eventos...</div>';
    try {
        const { collection, getDocs, getDocsFromServer } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const eventsCollection = collection(window.firebaseDb, 'adminEvents');
        const snapshot = forceRefresh
            ? await getDocsFromServer(eventsCollection)
            : await getDocs(eventsCollection);
        const events = snapshot.docs
            .map(document => ({ id: document.id, ...document.data() }))
            .sort((first, second) => String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR'));
        if (!events.length) {
            list.innerHTML = '<div class="col-span-full rounded-lg border border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-500">Nenhum evento cadastrado. Crie ou publique um evento antes de solicitar uma sala.</div>';
            return;
        }

        const statusColors = {
            'Aberto': 'bg-green-100 text-green-700',
            'Em andamento': 'bg-blue-100 text-blue-700',
            'Em breve': 'bg-yellow-100 text-yellow-700',
            'Fechado': 'bg-gray-100 text-gray-600',
        };
        list.innerHTML = events.map(event => {
            const eventDate = typeof event.eventDate === 'string' ? event.eventDate.slice(0, 10) : '';
            const dateLabel = event.eventDate
                ? new Date(event.eventDate).toLocaleDateString('pt-BR')
                : 'Data não definida';
            return `<article class="flex flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row sm:items-center">
                <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                        <h2 class="truncate text-sm font-bold text-gray-900">${escapeAdminHtml(event.name || 'Evento sem nome')}</h2>
                        <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusColors[event.status] || 'bg-gray-100 text-gray-600'}">${escapeAdminHtml(event.status || 'Status não informado')}</span>
                    </div>
                    <p class="mt-1 text-xs text-gray-500">${escapeAdminHtml(event.tipo || 'SQUAD')} • ${escapeAdminHtml(event.modo || 'NORMAL')} • ${escapeAdminHtml(dateLabel)}</p>
                </div>
                <button type="button"
                    onclick="openLobbitoRoomsModal('${escapeAdminHtml(event.id)}', this.dataset.name, this.dataset.tipo, this.dataset.date)"
                    data-name="${escapeAdminHtml(event.name || '')}"
                    data-tipo="${escapeAdminHtml(event.tipo || 'SQUAD')}"
                    data-date="${escapeAdminHtml(eventDate)}"
                    class="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700">
                    <i class="fas fa-gamepad mr-1"></i>Criar / ver salas
                </button>
            </article>`;
        }).join('');
    } catch (error) {
        console.error('[Lobbito] Não foi possível carregar os eventos.', error);
        list.innerHTML = '<div class="col-span-full rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Não foi possível carregar os eventos. Atualize a seção para tentar novamente.</div>';
    } finally {
        if (refresh) {
            refresh.disabled = false;
            refresh.innerHTML = '<i class="fas fa-sync-alt mr-1"></i>Atualizar eventos';
        }
    }
}

const LOBBITO_MODE_OPTIONS = [
    { value: 'br-solo', label: 'Battle Royale — Solo' },
    { value: 'br-duo', label: 'Battle Royale — Duo' },
    { value: 'br-squad', label: 'Battle Royale — Squad' },
];

function canManageLobbitoRooms() {
    const role = String(window.adminRoleLower || '').normalize('NFD')
        .replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
    return ['ceo', 'gerente', 'staff', 'moderador'].includes(role);
}

function normalizeLobbitoModeFromEvent(eventType) {
    const type = String(eventType || '').trim().toLowerCase();
    if (type === 'solo') return 'br-solo';
    if (type === 'duo') return 'br-duo';
    return 'br-squad';
}

function setLobbitoRoomsMessage(message, isError = false) {
    const status = document.getElementById('lobbitoRoomsStatus');
    if (!status) return;
    status.textContent = message;
    status.className = `mt-3 rounded-lg px-3 py-2 text-sm ${isError
        ? 'bg-red-50 text-red-700 border border-red-200'
        : 'bg-blue-50 text-blue-700 border border-blue-100'}`;
    status.classList.remove('hidden');
}

async function callLobbitoRooms({ method = 'GET', eventId, body } = {}) {
    const user = window.firebaseAuth?.currentUser;
    if (!user) throw new Error('Entre novamente no painel para continuar.');
    const token = await user.getIdToken();
    const url = method === 'GET'
        ? `/.netlify/functions/lobbito-rooms?eventId=${encodeURIComponent(eventId || '')}`
        : '/.netlify/functions/lobbito-rooms';
    const response = await fetch(url, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let result = {};
    try { result = await response.json(); } catch {}
    if (!response.ok) {
        const error = new Error(result.error || 'Não foi possível acessar as salas Lobbito.');
        error.code = result.code || '';
        throw error;
    }
    return result;
}

async function loadLobbitoTemplates() {
    const select = document.getElementById('lobbitoRoomTemplate');
    const info = document.getElementById('lobbitoRoomTemplateInfo');
    if (!select) return;
    const previousTemplateId = select.value;
    select.disabled = true;
    if (info) info.textContent = 'Carregando modelos salvos na sua conta Lobbito...';
    select.innerHTML = '<option value="">Carregando meus modelos...</option>';
    try {
        const result = await callLobbitoRooms({
            method: 'POST',
            body: { action: 'templates' },
        });
        const templates = Array.isArray(result.templates) ? result.templates : [];
        if (!templates.length) {
            select.innerHTML = '<option value="">Nenhum modelo salvo — usar padrão da Lobbito</option>';
            select.disabled = true;
            if (info) info.textContent = 'Não há modelos Battle Royale salvos nesta conta Lobbito.';
            handleLobbitoTemplateSelection();
            return;
        }
        select.innerHTML = `<option value="">Sem modelo — usar padrão da Lobbito</option>${templates.map(template => {
            const modeLabel = LOBBITO_MODE_OPTIONS.find(option => option.value === template.mode)?.label || template.mode;
            const details = [modeLabel, template.mapName].filter(Boolean).join(' • ');
            return `<option value="${escapeAdminHtml(template.id)}" data-mode="${escapeAdminHtml(template.mode)}" data-name="${escapeAdminHtml(template.name)}">${escapeAdminHtml(template.name)}${details ? ` — ${escapeAdminHtml(details)}` : ''}</option>`;
        }).join('')}`;
        select.disabled = false;
        if (templates.some(template => template.id === previousTemplateId)) {
            select.value = previousTemplateId;
        }
        if (info) info.textContent = 'O modelo aplica modo, mapa e regras salvos. Nome, senha, jogadores e espectadores continuam definidos nesta tela.';
        handleLobbitoTemplateSelection();
    } catch (error) {
        select.innerHTML = '<option value="">Não foi possível carregar os modelos</option>';
        select.disabled = true;
        if (info) info.textContent = error.message || 'Não foi possível consultar os modelos Lobbito.';
        handleLobbitoTemplateSelection();
    }
}

function handleLobbitoTemplateSelection() {
    const select = document.getElementById('lobbitoRoomTemplate');
    const modeSelect = document.getElementById('lobbitoRoomMode');
    const info = document.getElementById('lobbitoRoomTemplateInfo');
    if (!select || !modeSelect) return;
    const selected = select.selectedOptions?.[0];
    const templateId = select.value || '';
    const templateMode = selected?.dataset.mode || '';
    if (templateId && LOBBITO_MODE_OPTIONS.some(option => option.value === templateMode)) {
        modeSelect.value = templateMode;
        modeSelect.disabled = true;
        if (info) {
            const templateName = selected.dataset.name || selected.textContent.trim();
            info.textContent = `O modelo “${templateName}” fornece o modo, mapa e regras. Nome, senha, jogadores e espectadores continuam definidos nesta tela; deixe o nível mínimo vazio para preservar o do modelo.`;
        }
    } else {
        if (modeSelect.disabled && modeSelect.dataset.defaultMode) {
            modeSelect.value = modeSelect.dataset.defaultMode;
        }
        modeSelect.disabled = false;
    }
}

function openLobbitoRoomsModal(eventId, eventName, eventType = 'SQUAD', eventDate = '') {
    if (!canManageLobbitoRooms()) {
        window.showToast?.('error', 'Seu cargo não pode criar ou consultar salas Lobbito.', 'Acesso restrito');
        return;
    }
    const modal = document.getElementById('lobbitoRoomsModal');
    if (!modal) return;
    document.getElementById('lobbitoRoomsEventId').value = eventId || '';
    document.getElementById('lobbitoRoomsEventName').textContent = eventName || 'Evento';
    document.getElementById('lobbitoRoomDate').value = eventDate || '';
    document.getElementById('lobbitoRoomSchedule').value = '';
    document.getElementById('lobbitoRoomLabel').value = 'Principal';
    document.getElementById('lobbitoApiRoomName').value = 'PLATAF. FREITAS';
    document.getElementById('lobbitoRoomMode').value = normalizeLobbitoModeFromEvent(eventType);
    document.getElementById('lobbitoRoomMode').disabled = false;
    document.getElementById('lobbitoRoomMode').dataset.defaultMode = document.getElementById('lobbitoRoomMode').value;
    document.getElementById('lobbitoMaxPlayers').value = '48';
    document.getElementById('lobbitoMaxSpectators').value = '30';
    document.getElementById('lobbitoMinAccountLevel').value = '';
    const templateSelect = document.getElementById('lobbitoRoomTemplate');
    if (templateSelect) {
        templateSelect.innerHTML = '<option value="">Carregando meus modelos...</option>';
        templateSelect.value = '';
        templateSelect.disabled = true;
    }
    document.getElementById('lobbitoRoomsStatus').classList.add('hidden');
    document.getElementById('lobbitoRoomsList').innerHTML =
        '<div class="py-5 text-center text-sm text-gray-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando salas...</div>';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    loadLobbitoTemplates();
    loadLobbitoRooms();
}

async function loadLobbitoRooms() {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    const list = document.getElementById('lobbitoRoomsList');
    if (!eventId || !list) return;
    try {
        const result = await callLobbitoRooms({ eventId });
        renderLobbitoRooms(result.rooms || []);
    } catch (error) {
        list.innerHTML = `<div class="py-5 text-center text-sm text-red-600">${escapeAdminHtml(error.message)}</div>`;
    }
}

function renderLobbitoRooms(rooms) {
    const list = document.getElementById('lobbitoRoomsList');
    if (!list) return;
    if (!rooms.length) {
        list.innerHTML = '<div class="py-5 text-center text-sm text-gray-400">Ainda não há salas Lobbito vinculadas a este evento.</div>';
        return;
    }
    const statusLabels = {
        CREATING: 'Criando',
        CREATION_UNKNOWN: 'Aguardando confirmação',
        START_UNKNOWN: 'Confirmar início',
        WAITING_PLAYERS: 'Pronta para jogadores',
        IN_PROGRESS: 'Em andamento',
        FINISHED: 'Finalizada',
        FAILED: 'Falhou',
        CANCELLED: 'Cancelada',
    };
    list.innerHTML = rooms.map(room => {
        const modeLabel = LOBBITO_MODE_OPTIONS.find(option => option.value === room.mode)?.label || room.mode;
        const schedule = [room.eventDate, room.schedule].filter(Boolean).join(' • ');
        const roomStatus = String(room.status || '').toUpperCase();
        const canStart = room.canManage
            && room.roomOpen !== false
            && roomStatus === 'WAITING_PLAYERS';
        const canChangeMap = room.canManage
            && room.roomOpen !== false
            && ['WAITING_PLAYERS', 'FINISHED'].includes(roomStatus);
        const canClose = room.canManage
            && room.roomOpen !== false
            && ['WAITING_PLAYERS', 'IN_PROGRESS', 'FINISHED'].includes(roomStatus);
        const credentials = room.roomId || room.password
            ? `<div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div class="rounded-lg bg-white border border-gray-200 px-3 py-2"><span class="block text-xs text-gray-500">ID da sala</span><strong class="select-all text-gray-900">${escapeAdminHtml(room.roomId || '—')}</strong></div>
                <div class="rounded-lg bg-white border border-gray-200 px-3 py-2"><span class="block text-xs text-gray-500">Senha</span><strong class="select-all text-gray-900">${escapeAdminHtml(room.password || '—')}</strong></div>
               </div>
               <button type="button" onclick="copyLobbitoRoomCredentials('${escapeAdminHtml(room.id)}')"
                   class="mt-2 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                   <i class="fas fa-copy mr-1"></i>Copiar ID e senha
               </button>`
            : '';
        const pending = ['CREATING', 'CREATION_UNKNOWN', 'START_UNKNOWN'].includes(roomStatus);
        const refresh = pending
            ? `<button type="button" onclick="refreshLobbitoRoom('${escapeAdminHtml(room.id)}')"
                   class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                   <i class="fas fa-sync-alt mr-1"></i>Verificar status
               </button>`
            : '';
        return `<article class="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h5 class="font-bold text-sm text-gray-900">${escapeAdminHtml(room.roomLabel || 'Sala')}</h5>
                    <p class="mt-1 text-xs text-gray-500">${escapeAdminHtml(schedule || 'Data/horário não informados')} • ${escapeAdminHtml(modeLabel)} • ${Number(room.maxPlayers) || 0} jogadores${room.maxSpectators ? ` • ${Number(room.maxSpectators)} espectadores` : ''}</p>
                    ${room.templateName ? `<p class="mt-1 text-xs text-indigo-700">Modelo: ${escapeAdminHtml(room.templateName)}</p>` : ''}
                </div>
                <span class="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-800">${escapeAdminHtml(statusLabels[room.status] || room.status || 'Status desconhecido')}</span>
            </div>
            ${room.errorMessage ? `<p class="mt-2 text-xs text-red-700">${escapeAdminHtml(room.errorMessage)}</p>` : ''}
            ${credentials}
            ${refresh ? `<div class="mt-3">${refresh}</div>` : ''}
            ${room.canManage ? `<div class="mt-3 flex flex-wrap gap-2">
                ${canStart ? `<button type="button" onclick="startLobbitoRoom('${escapeAdminHtml(room.id)}', this)"
                    class="rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50">
                    <i class="fas fa-play mr-1"></i>Iniciar partida
                </button>` : ''}
                ${canChangeMap ? `<button type="button" onclick="openLobbitoMapPicker('${escapeAdminHtml(room.id)}')"
                    class="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                    <i class="fas fa-map-marked-alt mr-1"></i>Mudar de mapa
                </button>` : ''}
                ${canClose ? `<button type="button" onclick="closeLobbitoRoom('${escapeAdminHtml(room.id)}')"
                    class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">
                    <i class="fas fa-door-closed mr-1"></i>Fechar sala
                </button>` : ''}
                <button type="button" onclick="viewLobbitoRoomResults('${escapeAdminHtml(room.id)}')"
                    class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100">
                    <i class="fas fa-chart-bar mr-1"></i>Ver resultado
                </button>
            </div>
            <div id="lobbitoRoomAction-${escapeAdminHtml(room.id)}" class="hidden mt-3 rounded-lg border border-gray-200 bg-white p-3"></div>` : ''}
        </article>`;
    }).join('');
}

async function createLobbitoRoom() {
    if (!canManageLobbitoRooms()) return;
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    const button = document.getElementById('lobbitoRoomCreateButton');
    const form = {
        action: 'create',
        eventId,
        eventDate: document.getElementById('lobbitoRoomDate')?.value || '',
        schedule: document.getElementById('lobbitoRoomSchedule')?.value || '',
        roomLabel: document.getElementById('lobbitoRoomLabel')?.value || '',
        apiRoomName: document.getElementById('lobbitoApiRoomName')?.value || '',
        templateId: document.getElementById('lobbitoRoomTemplate')?.value || '',
        templateName: document.getElementById('lobbitoRoomTemplate')?.selectedOptions?.[0]?.dataset.name || '',
        mode: document.getElementById('lobbitoRoomMode')?.value || '',
        maxPlayers: Number(document.getElementById('lobbitoMaxPlayers')?.value),
        maxSpectators: Number(document.getElementById('lobbitoMaxSpectators')?.value),
        minAccountLevel: document.getElementById('lobbitoMinAccountLevel')?.value.trim() === ''
            ? null
            : Number(document.getElementById('lobbitoMinAccountLevel')?.value),
    };
    if (!form.roomLabel.trim()) {
        setLobbitoRoomsMessage('Informe uma identificação para localizar esta sala depois.', true);
        return;
    }
    const templateNotice = form.templateId
        ? ` O modelo “${form.templateName}” será aplicado.`
        : '';
    if (!confirm(`Criar esta sala real na Lobbito?${templateNotice} Uma criação confirmada consome uma unidade da cota. A partida não será iniciada automaticamente.`)) return;

    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Enviando...';
    }
    setLobbitoRoomsMessage('Solicitando a sala à Lobbito...');
    try {
        const result = await callLobbitoRooms({ method: 'POST', body: form });
        const status = result.room?.status;
        setLobbitoRoomsMessage(
            status === 'WAITING_PLAYERS'
                ? 'Sala criada. O ID e a senha estão visíveis somente para a equipe.'
                : status === 'FAILED'
                    ? (result.room?.errorMessage || 'A Lobbito recusou a criação da sala.')
                    : result.alreadyCreated
                        ? 'Este evento, data, horário e identificação já têm uma sala registrada.'
                        : 'Pedido enviado. Use “Verificar status” para acompanhar até a sala ficar pronta.',
            status === 'FAILED'
        );
        await loadLobbitoRooms();
    } catch (error) {
        setLobbitoRoomsMessage(error.message, true);
        await loadLobbitoRooms();
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = '<i class="fas fa-plus-circle mr-1"></i>Criar sala na Lobbito';
        }
    }
}

async function refreshLobbitoRoom(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    try {
        await callLobbitoRooms({
            method: 'POST',
            body: { action: 'refresh', eventId, recordId },
        });
        await loadLobbitoRooms();
    } catch (error) {
        setLobbitoRoomsMessage(error.message, true);
    }
}

async function startLobbitoRoom(recordId, button) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    if (!confirm('Iniciar esta partida na Lobbito agora? Essa ação não pode ser desfeita.')) return;
    if (button) {
        button.disabled = true;
        button.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Iniciando...';
    }
    setLobbitoRoomsMessage('Solicitando o início da partida à Lobbito...');
    try {
        const result = await callLobbitoRooms({
            method: 'POST',
            body: { action: 'start', eventId, recordId },
        });
        setLobbitoRoomsMessage(
            result.room?.status === 'START_UNKNOWN'
                ? 'A Lobbito não confirmou o início. Verifique o status da sala antes de tentar novamente.'
                : 'Partida iniciada na Lobbito.'
        );
        await loadLobbitoRooms();
    } catch (error) {
        setLobbitoRoomsMessage(error.message || 'Não foi possível iniciar a partida.', true);
        await loadLobbitoRooms();
    }
}

async function openLobbitoMapPicker(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    const panel = document.getElementById(`lobbitoRoomAction-${recordId}`);
    if (!panel) return;
    panel.classList.remove('hidden');
    panel.innerHTML = '<p class="text-sm text-gray-500"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando mapas disponíveis...</p>';
    try {
        const result = await callLobbitoRooms({
            method: 'POST',
            body: { action: 'maps', eventId },
        });
        const maps = Array.isArray(result.maps) ? result.maps : [];
        if (!maps.length) throw new Error('A Lobbito não retornou mapas disponíveis.');
        panel.innerHTML = `
            <label for="lobbitoMapSelect-${recordId}" class="mb-1 block text-xs font-semibold text-gray-700">Novo mapa</label>
            <div class="flex flex-wrap items-center gap-2">
                <select id="lobbitoMapSelect-${recordId}" class="min-w-48 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                    ${maps.map(map => `<option value="${Number(map.mapId)}">${escapeAdminHtml(map.name)}</option>`).join('')}
                </select>
                <button type="button" onclick="applyLobbitoMapChange('${escapeAdminHtml(recordId)}')"
                    class="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700">
                    Aplicar mapa
                </button>
                <button type="button" onclick="document.getElementById('lobbitoRoomAction-${escapeAdminHtml(recordId)}')?.classList.add('hidden')"
                    class="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50">
                    Cancelar
                </button>
            </div>
            <p class="mt-2 text-xs text-gray-500">Só altere antes de iniciar a sala ou entre partidas.</p>`;
    } catch (error) {
        panel.innerHTML = `<p class="text-sm text-red-700">${escapeAdminHtml(error.message || 'Não foi possível carregar os mapas.')}</p>`;
    }
}

async function applyLobbitoMapChange(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    const panel = document.getElementById(`lobbitoRoomAction-${recordId}`);
    const select = document.getElementById(`lobbitoMapSelect-${recordId}`);
    if (!panel || !select) return;
    const mapId = Number(select.value);
    const mapName = select.selectedOptions?.[0]?.textContent || 'selecionado';
    if (!Number.isSafeInteger(mapId)) {
        setLobbitoRoomsMessage('Selecione um mapa válido.', true);
        return;
    }
    if (!confirm(`Alterar o mapa da sala para ${mapName}?`)) return;
    panel.innerHTML = '<p class="text-sm text-gray-500"><i class="fas fa-spinner fa-spin mr-2"></i>Alterando mapa...</p>';
    try {
        await callLobbitoRooms({
            method: 'POST',
            body: { action: 'changeMap', eventId, recordId, mapId },
        });
        setLobbitoRoomsMessage(`Mapa alterado para ${mapName}.`);
        await loadLobbitoRooms();
    } catch (error) {
        panel.innerHTML = `<p class="text-sm text-red-700">${escapeAdminHtml(error.message || 'Não foi possível alterar o mapa.')}</p>`;
    }
}

async function closeLobbitoRoom(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    if (!confirm('Fechar esta sala na Lobbito? A ação encerra a sala e não pode ser desfeita.')) return;
    setLobbitoRoomsMessage('Fechando a sala na Lobbito...');
    try {
        await callLobbitoRooms({
            method: 'POST',
            body: { action: 'close', eventId, recordId },
        });
        setLobbitoRoomsMessage('Sala fechada na Lobbito.');
        await loadLobbitoRooms();
    } catch (error) {
        setLobbitoRoomsMessage(error.message || 'Não foi possível fechar a sala.', true);
    }
}

function formatLobbitoResultDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function renderLobbitoResults(matches) {
    if (!matches.length) {
        return '<p class="text-sm text-gray-500">Ainda não há partidas iniciadas nesta sala.</p>';
    }
    const resultLabels = {
        CONFIRMED: 'Resultado confirmado',
        DRAW: 'Empate',
        PENDING: 'Resultado pendente de confirmação',
    };
    return `<div class="space-y-3">${matches.map(match => {
        const result = match.result || {};
        const resultStatus = String(result.status || '').toUpperCase();
        const winner = result.winner && typeof result.winner === 'object'
            ? (result.winner.name || result.winner.teamName || result.winner.id || JSON.stringify(result.winner))
            : result.winner;
        const stats = result.stats && typeof result.stats === 'object'
            ? `<details class="mt-2">
                <summary class="cursor-pointer text-xs font-semibold text-indigo-700">Detalhes do placar</summary>
                <pre class="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 text-[11px] text-gray-700">${escapeAdminHtml(JSON.stringify(result.stats, null, 2))}</pre>
            </details>`
            : '';
        return `<article class="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <strong class="text-sm text-gray-900">Partida ${Number(match.matchNumber) || '—'}${match.map ? ` • ${escapeAdminHtml(match.map)}` : ''}</strong>
                <span class="rounded-full bg-indigo-100 px-2 py-1 text-[11px] font-semibold text-indigo-800">${escapeAdminHtml(resultLabels[resultStatus] || match.status || 'Sem resultado confirmado')}</span>
            </div>
            <p class="mt-2 text-xs text-gray-600">Início: ${escapeAdminHtml(formatLobbitoResultDate(match.startedAt))} • Fim: ${escapeAdminHtml(formatLobbitoResultDate(match.endedAt))}</p>
            ${winner ? `<p class="mt-1 text-xs text-gray-700"><strong>Vencedor:</strong> ${escapeAdminHtml(String(winner))}</p>` : ''}
            ${result.source ? `<p class="mt-1 text-xs text-gray-500">Origem: ${escapeAdminHtml(result.source === 'AUTO' ? 'Automática' : result.source)}</p>` : ''}
            ${result.note ? `<p class="mt-1 text-xs text-gray-600">${escapeAdminHtml(result.note)}</p>` : ''}
            ${stats}
        </article>`;
    }).join('')}</div>`;
}

async function viewLobbitoRoomResults(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    const panel = document.getElementById(`lobbitoRoomAction-${recordId}`);
    if (!panel) return;
    panel.classList.remove('hidden');
    panel.innerHTML = '<p class="text-sm text-gray-500"><i class="fas fa-spinner fa-spin mr-2"></i>Consultando resultados...</p>';
    try {
        const result = await callLobbitoRooms({
            method: 'POST',
            body: { action: 'results', eventId, recordId },
        });
        panel.innerHTML = `<h6 class="mb-2 text-xs font-bold uppercase tracking-wide text-gray-700">Resultados da Lobbito</h6>${renderLobbitoResults(Array.isArray(result.matches) ? result.matches : [])}`;
    } catch (error) {
        panel.innerHTML = `<p class="text-sm text-red-700">${escapeAdminHtml(error.message || 'Não foi possível consultar os resultados.')}</p>`;
    }
}

async function copyLobbitoRoomCredentials(recordId) {
    const eventId = document.getElementById('lobbitoRoomsEventId')?.value || '';
    try {
        const result = await callLobbitoRooms({ eventId });
        const room = (result.rooms || []).find(item => item.id === recordId);
        if (!room?.roomId || !room?.password) throw new Error('O ID e a senha ainda não estão disponíveis.');
        await navigator.clipboard.writeText(`ID da sala: ${room.roomId}\nSenha: ${room.password}`);
        setLobbitoRoomsMessage('ID e senha copiados. Eles não são enviados aos clientes pelo site.');
    } catch (error) {
        setLobbitoRoomsMessage(error.message || 'Não foi possível copiar as credenciais.', true);
    }
}

function closeLobbitoRoomsModal() {
    const modal = document.getElementById('lobbitoRoomsModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}


// ===== SLOTS POR HORÁRIO =====
async function openEventSlotsModal(eventId, eventName) {
    const modal = document.getElementById('eventSlotsModal');
    if (!modal) return;
    document.getElementById('eventSlotsEventName').textContent = eventName;
    document.getElementById('eventSlotsEventId').value = eventId;
    document.getElementById('eventSlotsBody').innerHTML =
        '<div class="text-center py-8 text-gray-400"><i class="fas fa-spinner fa-spin text-2xl"></i><p class="mt-2 text-sm">Carregando slots...</p></div>';
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    try {
        const { collection, query, where, getDocs, doc: _fbDoc, getDoc: _fbGetDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        // Buscar o doc adminEvents para obter o campo eventType real e o nome
        // CRÍTICO: booking flow salva r.eventType = canonical ('xtreino-tokens'), não o doc ID
        // Se adminEvents.eventType for null, derivar pelo nome do evento (ex: 'XTreino Freitas' → 'xtreino-tokens')
        // Canonização inline (não depende de canonicalType do escopo interno)
        const _canonInline = t => {
            const s = String(t || '').toLowerCase().replace(/[\s_]+/g, '-');
            if (s.includes('xtreino') || s === 'xtreino-tokens') return 'xtreino-tokens';
            if (s === 'modo-liga' || s.includes('modo') && s.includes('liga')) return 'modo-liga';
            if (s === 'camp-freitas' || s.includes('camp') && s.includes('freitas')) return 'camp-freitas';
            if (s === 'camp-final' || s.includes('camp') && s.includes('final') || s.includes('vaga') && s.includes('final')) return 'camp-final';
            if (s === 'semanal-freitas' || s.includes('semanal')) return 'semanal-freitas';
            return t;
        };

        let _evFieldType = null;
        try {
            const _evDocSnap = await _fbGetDoc(_fbDoc(window.firebaseDb, 'adminEvents', eventId));
            if (_evDocSnap.exists()) {
                const _evData = _evDocSnap.data();
                _evFieldType = _canonInline(_evData?.eventType || _evData?.name || eventId);
            }
        } catch (_) {}

        const _regsRef = collection(window.firebaseDb, 'registrations');
        // CRÍTICO: nunca usar eventName como tipo de query — pode casar com aliases de outros eventos.
        // Usar apenas: eventType canônico derivado do doc, e o docId bruto.
        const _typesToQuery = new Set([_evFieldType, eventId].filter(Boolean));

        // Executar as queries (uma por tipo distinto) e mesclar
        const _allDocs = new Map();
        await Promise.all([..._typesToQuery].map(async t => {
            try {
                const s = await getDocs(query(_regsRef, where('eventType', '==', t)));
                s.docs.forEach(d => _allDocs.set(d.id, d));
            } catch (_) {}
        }));
        const snap = { docs: [..._allDocs.values()] };
        // Apenas inscrições confirmadas/pagas/grátis (sem pendentes)
        const validStatuses = new Set(['confirmed', 'paid', 'approved', 'lisagem_gratis']);
        // Data de hoje em horário de Brasília (UTC-3)
        const _brNow = new Date(Date.now() - 3 * 60 * 60 * 1000);
        const todayStr = _brNow.toISOString().split('T')[0];

        const docs = snap.docs.filter(d => {
            const r = d.data();
            if (!validStatuses.has(r.status)) return false;
            // Remove registros de datas passadas (mantém: sem data, data inválida, hoje ou futuro)
            if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date < todayStr) return false;
            return true;
        });

        if (docs.length === 0) {
            document.getElementById('eventSlotsBody').innerHTML =
                '<div class="text-center py-8 text-gray-400"><i class="fas fa-users text-3xl mb-2 block"></i><p class="text-sm">Nenhum participante inscrito ainda.</p></div>';
            return;
        }

        // Buscar logos dos times da coleção teams (fallback para inscrições sem teamLogoUrl)
        const _slotsLogoMap = {};
        try {
            const teamsSnap = await getDocs(collection(window.firebaseDb, 'teams'));
            teamsSnap.docs.forEach(td => {
                const t = td.data();
                if (t.nome && t.logoUrl) _slotsLogoMap[t.nome.toLowerCase().trim()] = t.logoUrl;
            });
        } catch(_) {}

        // Normaliza formato de horário para comparação uniforme:
        // "21:00" → "21h", "Domingo 21h" → "21h", "Segunda 14:00" → "14h"
        const normSched = s => {
            if (!s) return '—';
            const str = String(s).trim();
            // Extrai padrão HH:MM (ex: "21:00", "09:30")
            const mColon = str.match(/(\d{1,2}):(\d{2})/);
            if (mColon) return `${parseInt(mColon[1], 10)}h`;
            // Extrai padrão Nh, NNh, N h, NN h (com ou sem espaço antes do h)
            const mH = str.match(/(\d{1,2})\s*h/i);
            if (mH) return `${parseInt(mH[1], 10)}h`;
            // Extrai número puro no final (ex: "Domingo 21")
            const mNum = str.match(/(\d{1,2})\s*$/);
            if (mNum) return `${parseInt(mNum[1], 10)}h`;
            return str;
        };

        // Agrupar por DATA + HORÁRIO (normalizado) — evita misturar inscritos de dias diferentes
        // Isso garante que cada seção mostre exatamente os mesmos participantes que
        // o modal "Gerenciar" mostra ao filtrar por data específica no board de horários.
        const bySchedule = {};
        docs.forEach(d => {
            const r = { ...d.data(), _docId: d.id };
            const sched = normSched(r.schedule);
            const dateKey = r.date || '—';
            const key = `${dateKey}||${sched}`;
            if (!bySchedule[key]) bySchedule[key] = { date: dateKey, sched, regs: [] };
            bySchedule[key].regs.push(r);
        });

        // Ordenar por createdAt (chegada) — slotNumber como fallback
        Object.values(bySchedule).forEach(group => {
            group.regs.sort((a, b) => {
                const ta = a.createdAt?.seconds ?? null;
                const tb = b.createdAt?.seconds ?? null;
                if (ta !== null && tb !== null) return ta - tb;
                const sa = a.slot != null ? Number(a.slot) : (a.slotNumber != null ? Number(a.slotNumber) : null);
                const sb = b.slot != null ? Number(b.slot) : (b.slotNumber != null ? Number(b.slotNumber) : null);
                if (sa !== null && sb !== null) return sa - sb;
                if (sa !== null) return -1;
                if (sb !== null) return 1;
                return 0;
            });
            // Deduplica apenas por ID de documento
            const seenIds = new Set();
            group.regs = group.regs.filter(r => {
                if (r._docId && seenIds.has(r._docId)) return false;
                if (r._docId) seenIds.add(r._docId);
                return true;
            });
        });

        // Ordenar seções: primeiro por data, depois por horário
        const schedKeys = Object.keys(bySchedule).sort((a, b) => {
            const ga = bySchedule[a], gb = bySchedule[b];
            if (ga.date !== gb.date) return ga.date.localeCompare(gb.date);
            return ga.sched.localeCompare(gb.sched);
        });

        const statusLabel = { confirmed: 'Confirmado', paid: 'Pago', approved: 'Aprovado', pending: 'Ag. Pagamento' };
        const statusCls = {
            confirmed: 'bg-green-100 text-green-700',
            paid: 'bg-blue-100 text-blue-700',
            approved: 'bg-emerald-100 text-emerald-700',
            pending: 'bg-orange-100 text-orange-700'
        };

        // Detectar se é Modo Liga para exibir o download das logos do horário
        const _isLigaEv = eventId === 'modo-liga' || (_evFieldType || '').includes('liga') || (_evFieldType || '').includes('modo');

        let html = '';
        for (const key of schedKeys) {
            const { date: groupDate, sched, regs } = bySchedule[key];
            const dateFmtHeader = groupDate && /^\d{4}-\d{2}-\d{2}$/.test(groupDate)
                ? groupDate.split('-').reverse().slice(0,2).join('/') : groupDate;
            const _specBtn = _isLigaEv
                ? `<button onclick="baixarPacoteSPECPorGrupo('${escapeAdminHtml(_evFieldType||'')}','${escapeAdminHtml(eventId)}','${escapeAdminHtml(groupDate)}','${escapeAdminHtml(sched)}')"
                          class="ml-auto px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors flex-shrink-0"
                          title="Baixar logos originais deste horário em um ZIP">
                      <i class="fas fa-download"></i> Logos
                   </button>`
                : '';
            html += `
            <div class="mb-6">
                <div class="flex items-center gap-2 mb-3 flex-wrap">
                    <span class="bg-blue-600 text-white px-3 py-1 rounded-full text-xs font-bold"><i class="fas fa-clock mr-1"></i>${escapeAdminHtml(sched)}</span>
                    <span class="text-xs font-semibold text-gray-600">${escapeAdminHtml(dateFmtHeader)}</span>
                    <span class="text-xs text-gray-400">${regs.length} inscrito(s)</span>
                    ${_specBtn}
                </div>
                <div class="overflow-x-auto rounded-lg border border-gray-200">
                <table class="w-full text-sm">
                    <thead>
                        <tr class="bg-gray-50 text-xs text-gray-500 uppercase">
                            <th class="px-3 py-2 text-left w-20">Slot</th>
                            <th class="px-3 py-2 text-center w-14">Logo</th>
                            <th class="px-3 py-2 text-left">Equipe / Nome</th>
                            <th class="px-3 py-2 text-left w-28">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${regs.map((r, idx) => {
                            // Exibir posição dentro do grupo data+horário,
                            // igual ao que o cliente vê — independente do slotNumber armazenado
                            const _rEvType = (r.eventType || '').toLowerCase();
                            const _isLigaSlot = eventId === 'modo-liga' || _rEvType === 'modo-liga' || _rEvType === 'acesso' || _rEvType.includes('acesso');
                            const slotLabel = _isLigaSlot
                                ? `Vaga ${String.fromCharCode(64 + idx + 1)}`
                                : `Vaga #${idx + 1}`;
                            const st = r.status || 'pending';
                            const leaderName = r.leaderName && r.leaderName !== r.teamName ? r.leaderName : null;
                            const nomeArq = (r.teamName || 'time').replace(/[^a-zA-Z0-9]/g,'_');
                            const _slotLogoUrl = r.teamLogoUrl || r.teamLogoThumb || _slotsLogoMap[(r.teamName||'').toLowerCase().trim()] || null;
                            const logoCell = _slotLogoUrl
                                ? `<div class="flex flex-col items-center gap-1">
                                    <img src="${_slotLogoUrl}" class="w-9 h-9 rounded-lg object-contain" style="background:transparent" title="${escapeAdminHtml(r.teamName||'')}">
                                    <a href="${_slotLogoUrl}" download="logo_${nomeArq}.png" class="text-xs text-blue-600 hover:text-blue-800 font-medium" title="Baixar logo"><i class="fas fa-download"></i></a>
                                   </div>`
                                : `<div class="flex items-center justify-center w-9 h-9 rounded-lg bg-gray-100 text-gray-300 mx-auto" title="Sem logo cadastrada"><i class="fas fa-image text-lg"></i></div>`;
                            const isFreeEntry = r.freeSlot === true || r.listingType === 'free';
                            const isPendingEntry = st === 'pending';
                            const statusDisplay = isFreeEntry
                                ? `<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-700">🎁 Grátis</span>`
                                : `<span class="px-2 py-0.5 rounded-full text-xs font-semibold ${statusCls[st] || 'bg-gray-100 text-gray-500'}">${statusLabel[st] || st}</span>`;
                            const rowBg = isFreeEntry ? 'bg-orange-50/40' : isPendingEntry ? 'bg-yellow-50' : '';
                            return `<tr class="border-t border-gray-100 hover:bg-orange-50 transition-colors ${rowBg}">
                                <td class="px-3 py-2 font-bold ${isPendingEntry ? 'text-yellow-600' : 'text-orange-600'} text-base">${escapeAdminHtml(slotLabel)}</td>
                                <td class="px-3 py-2 text-center">${logoCell}</td>
                                <td class="px-3 py-2">
                                    <p class="font-medium text-gray-800">${escapeAdminHtml(r.teamName || r.email || '—')}</p>
                                    ${leaderName ? `<p class="text-xs text-gray-400">Líder: ${escapeAdminHtml(leaderName)}</p>` : ''}
                                </td>
                                <td class="px-3 py-2">${statusDisplay}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
                </div>
            </div>`;
        }

        document.getElementById('eventSlotsBody').innerHTML = html;
    } catch(e) {
        document.getElementById('eventSlotsBody').innerHTML =
            '<div class="text-center py-8 text-red-400"><i class="fas fa-exclamation-circle text-2xl mb-2 block"></i><p class="text-sm">Erro ao carregar slots.</p></div>';
    }
}

function closeEventSlotsModal() {
    const modal = document.getElementById('eventSlotsModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
}

async function repairEventSlots() {
    const eventId = document.getElementById('eventSlotsEventId').value;
    const eventName = document.getElementById('eventSlotsEventName').textContent;
    if (!eventId) return;

    const btn = document.getElementById('repairSlotsBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Corrigindo...'; }

    try {
        const { collection, query, where, getDocs, writeBatch, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snap = await getDocs(query(
            collection(window.firebaseDb, 'registrations'),
            where('eventType', '==', eventId)
        ));
        const validStatuses = new Set(['confirmed', 'paid', 'approved', 'lisagem_gratis']);
        // Data de hoje em horário de Brasília (UTC-3)
        const _brNow = new Date(Date.now() - 3 * 60 * 60 * 1000);
        const todayStr = _brNow.toISOString().split('T')[0];

        const docs = snap.docs.filter(d => {
            const r = d.data();
            if (!validStatuses.has(r.status)) return false;
            // Ignora registros de datas passadas ao reparar slots
            if (r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date < todayStr) return false;
            return true;
        });

        if (docs.length === 0) {
            alert('Nenhum participante encontrado para corrigir.');
            return;
        }

        // Normaliza schedule (mesma lógica do modal de exibição)
        const _normSched = s => {
            if (!s) return '—';
            const str = String(s).trim();
            const mColon = str.match(/(\d{1,2}):(\d{2})/);
            if (mColon) return `${parseInt(mColon[1], 10)}h`;
            const mH = str.match(/(\d{1,2})\s*h/i);
            if (mH) return `${parseInt(mH[1], 10)}h`;
            const mNum = str.match(/(\d{1,2})\s*$/);
            if (mNum) return `${parseInt(mNum[1], 10)}h`;
            return str;
        };

        // Agrupar por horário NORMALIZADO (evita grupos separados p/ "21h" e "Domingo 21h")
        const bySchedule = {};
        docs.forEach(d => {
            const r = d.data();
            const sched = _normSched(r.schedule);
            if (!bySchedule[sched]) bySchedule[sched] = [];
            bySchedule[sched].push({ id: d.id, data: r });
        });

        // Dentro de cada horário, ordenar por createdAt (chegada) — slotNumber como fallback
        Object.values(bySchedule).forEach(arr => {
            arr.sort((a, b) => {
                const ta = a.data.createdAt?.seconds ?? null;
                const tb = b.data.createdAt?.seconds ?? null;
                if (ta !== null && tb !== null) return ta - tb;
                const sa = a.data.slot != null ? Number(a.data.slot) : (a.data.slotNumber != null ? Number(a.data.slotNumber) : null);
                const sb = b.data.slot != null ? Number(b.data.slot) : (b.data.slotNumber != null ? Number(b.data.slotNumber) : null);
                if (sa !== null && sb !== null) return sa - sb;
                if (sa !== null) return -1;
                if (sb !== null) return 1;
                return 0;
            });
        });

        // Preencher apenas slots SEM número atribuído — slots ocupados NUNCA são alterados
        const batch = writeBatch(window.firebaseDb);
        let updateCount = 0;

        for (const regs of Object.values(bySchedule)) {
            // Encontrar max slot já atribuído (imutável)
            let maxSlot = 0;
            const semSlot = [];
            regs.forEach(entry => {
                const s = entry.data.slot != null ? Number(entry.data.slot)
                        : (entry.data.slotNumber != null ? Number(entry.data.slotNumber) : null);
                if (s !== null && !isNaN(s) && s > 0) {
                    if (s > maxSlot) maxSlot = s;
                } else {
                    semSlot.push(entry);
                }
            });
            // Ordenar sem-slot por data de compra (cronológico)
            semSlot.sort((a, b) => (a.data.createdAt?.seconds ?? 0) - (b.data.createdAt?.seconds ?? 0));
            // Atribuir apenas as vagas sem número, continuando do último slot ocupado
            semSlot.forEach(entry => {
                maxSlot++;
                const newSlot = maxSlot;
                const newSlotDisplay = eventId === 'modo-liga'
                    ? `Vaga ${String.fromCharCode(64 + newSlot)}`
                    : `Vaga #${newSlot}`;
                batch.update(doc(window.firebaseDb, 'registrations', entry.id), {
                    slot: newSlot,
                    slotNumber: newSlot,
                    slotDisplay: newSlotDisplay
                });
                updateCount++;
            });
        }

        if (updateCount === 0) {
            alert('Nenhum slot duplicado encontrado — tudo certo!');
            return;
        }

        await batch.commit();

        // Sincronizar slotCounters com a contagem real após o reparo
        try {
            const { doc: _doc, setDoc: _setDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const counterData = {};
            for (const [sched, regs] of Object.entries(bySchedule)) {
                counterData[sched] = regs.length; // total de slots usados neste horário
            }
            await _setDoc(_doc(window.firebaseDb, 'slotCounters', eventId), counterData);
        } catch(_se) { console.warn('slotCounters sync falhou após reparo:', _se.message); }

        alert(`✅ ${updateCount} registro(s) corrigido(s) com sucesso!`);
        // Recarregar o modal para exibir os slots atualizados
        await openEventSlotsModal(eventId, eventName);

    } catch(e) {
        console.error('Erro ao corrigir slots:', e);
        alert('Erro ao corrigir slots: ' + (e.message || 'tente novamente.'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-wrench mr-1"></i>Corrigir Slots Duplicados'; }
    }
}

window.loadRoomCreationEvents = loadRoomCreationEvents;
window.openLobbitoRoomsModal = openLobbitoRoomsModal;
window.closeLobbitoRoomsModal = closeLobbitoRoomsModal;
window.createLobbitoRoom = createLobbitoRoom;
window.loadLobbitoRooms = loadLobbitoRooms;
window.loadLobbitoTemplates = loadLobbitoTemplates;
window.handleLobbitoTemplateSelection = handleLobbitoTemplateSelection;
window.refreshLobbitoRoom = refreshLobbitoRoom;
window.copyLobbitoRoomCredentials = copyLobbitoRoomCredentials;
window.openLobbitoMapPicker = openLobbitoMapPicker;
window.applyLobbitoMapChange = applyLobbitoMapChange;
window.closeLobbitoRoom = closeLobbitoRoom;
window.viewLobbitoRoomResults = viewLobbitoRoomResults;
window.openEventSlotsModal = openEventSlotsModal;
window.closeEventSlotsModal = closeEventSlotsModal;
window.repairEventSlots = repairEventSlots;

window.loadEventsPreview = loadEventsPreview;
window.openEventsModal = openEventsModal;
window.closeEventsModal = closeEventsModal;
window.switchEventTab = switchEventTab;
window.onEvtModoChange = onEvtModoChange;
window.openNewEventForm = openNewEventForm;
window.cancelEventForm = cancelEventForm;
window.saveEventForm = saveEventForm;
window.editEventItem = editEventItem;
window.deleteEventItem = deleteEventItem;
window.onEvtImageSelected = onEvtImageSelected;
window.onEvtImageUrlInput = onEvtImageUrlInput;
window.clearEvtImage = clearEvtImage;
window.onEvtEntradaChange = onEvtEntradaChange;

// ========== CENTRAL DE VENDEDORES ==========
let sellerCentralState = { mode: '', self: null, admin: null, events: [], availabilityRequestId: 0 };
let sellerAdminOrdersPage = 1;
const sellerAdminOrdersPageSize = 25;
let sellerPaymentStatusTimer = null;
const sellerSpecLogoFiles = new WeakMap();
let sellerOpcaoSpecSelecionada = '';
let sellerLetrasSpecDisponiveis = [];
let sellerAvataresSpecDisponiveis = [];
let sellerConsultaLetrasSpecId = 0;

function sellerCentralEscape(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
}

function sellerCentralMoney(cents) {
    return (Number(cents || 0) / 100).toLocaleString('pt-BR', {
        style: 'currency', currency: 'BRL',
    });
}

function sellerCentralDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
    });
}

function sellerCentralDateKey(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

function sellerSaoPauloDateTime(referenceTime = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(referenceTime);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return {
        date: `${values.year}-${values.month}-${values.day}`,
        hour: Number(values.hour),
        minute: Number(values.minute),
    };
}

function sellerHourHasPassed(date, hourValue, currentTime = sellerSaoPauloDateTime()) {
    const match = String(hourValue || '').match(/^\s*(\d{1,2})/);
    const hour = match ? Number(match[1]) : NaN;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return true;
    if (date < currentTime.date) return true;
    if (date > currentTime.date) return false;
    return hour < currentTime.hour || (hour === currentTime.hour && currentTime.minute >= 1);
}

function sellerCentralLabel(status) {
    const labels = {
        paid: 'Pago', pending: 'Pendente', creating: 'Preparando Pix',
        cancelled: 'Cancelado', rejected: 'Recusado', expired: 'Expirado',
        refunded: 'Reembolsado', charged_back: 'Contestado',
        none: 'Sem comissão', pending_commission: 'Aguardando liberação',
        available: 'Disponível', reversed: 'Estornada',
        requested: 'Solicitado', in_review: 'Em análise',
        approved: 'Aprovado', processing: 'Em processamento',
    };
    return labels[status] || status || '—';
}

function sellerPixKeyTypeLabel(type) {
    const labels = {
        phone: 'Telefone',
        cpf: 'CPF',
        random: 'Chave aleatória',
        email: 'E-mail',
    };
    return Object.prototype.hasOwnProperty.call(labels, type) ? labels[type] : 'Tipo não informado';
}

function sellerCentralNotice(message, type = 'info') {
    const element = document.getElementById('sellerCentralStatus');
    if (!element) return;
    const colors = {
        success: 'bg-emerald-50 border border-emerald-200 text-emerald-800',
        error: 'bg-red-50 border border-red-200 text-red-800',
        info: 'bg-blue-50 border border-blue-200 text-blue-800',
    };
    element.className = `mb-4 rounded-lg px-3 py-2 text-sm ${colors[type] || colors.info}`;
    element.textContent = message;
    element.classList.remove('hidden');
}
const SELLER_TRAINING_RULES_VERSION = 'v3';

async function renderSellerTraining(data) {
    sellerTrainingState = data;
    window._sellerTrainingComplete = data.isComplete === true;
    const status = document.getElementById('sellerTrainingStatus');
    const lessonsElement = document.getElementById('sellerTrainingLessons');
    const rulesElement = document.getElementById('sellerTrainingRules');
    const acceptedCheckbox = document.getElementById('sellerTrainingRulesAccepted');
    const completeNotice = document.getElementById('sellerTrainingComplete');
    const completedIds = new Set(Array.isArray(data.completedLessonIds) ? data.completedLessonIds : []);
    const lessons = Array.isArray(data.lessons) ? data.lessons : [];
    const allLessonsComplete = lessons.length > 0 && lessons.every(lesson => completedIds.has(lesson.id));

    if (status) {
        status.textContent = data.isComplete
            ? 'Aulas concluídas e regras aceitas.'
            : allLessonsComplete
                ? 'Todas as aulas foram concluídas. Leia o regulamento e marque o aceite para liberar a Central.'
                : 'Conclua todas as aulas para liberar as operações da Central de Vendedores.';
        status.className = `mb-4 rounded-lg border px-3 py-2 text-sm ${data.isComplete
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-blue-200 bg-blue-50 text-blue-900'}`;
    }

    if (lessonsElement) {
        lessonsElement.innerHTML = lessons.map((lesson, index) => `
            <article class="rounded-xl border border-gray-200 bg-white p-4 md:p-5">
                <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <p class="text-xs font-semibold uppercase tracking-wide text-blue-700">Aula ${index + 1}</p>
                        <h3 class="mt-1 font-bold text-gray-900">${sellerCentralEscape(lesson.title)}</h3>
                    </div>
                    <span class="rounded-full px-2.5 py-1 text-xs font-semibold ${completedIds.has(lesson.id)
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'}">${completedIds.has(lesson.id) ? 'Concluída' : 'Pendente'}</span>
                </div>
                <video class="block w-full max-h-[70vh] rounded-lg bg-black" controls playsinline preload="metadata"
                    data-seller-training-video="${sellerCentralEscape(lesson.id)}"
                    src="${sellerCentralEscape(lesson.videoUrl)}"></video>
                <p class="mt-2 text-xs text-gray-500">${completedIds.has(lesson.id)
                    ? 'Você já concluiu esta aula. Ela pode ser assistida novamente.'
                    : 'A aula será marcada como concluída quando o vídeo chegar ao final.'}</p>
            </article>
        `).join('');
        lessonsElement.querySelectorAll('video[data-seller-training-video]').forEach(video => {
            video.addEventListener('ended', () => completeSellerTrainingLessonFromPlayer(video));
        });
    }

    rulesElement?.classList.toggle('hidden', !allLessonsComplete);
    sellerTrainingRulesObserver?.disconnect();
    sellerTrainingRulesObserver = null;
    if (acceptedCheckbox) {
        acceptedCheckbox.checked = data.isComplete === true;
        acceptedCheckbox.disabled = !allLessonsComplete || data.isComplete === true;
        if (!acceptedCheckbox.dataset.bound) {
            acceptedCheckbox.dataset.bound = 'true';
            acceptedCheckbox.addEventListener('change', acceptSellerTrainingRules);
        }
        if (allLessonsComplete && data.isComplete !== true) {
            const rulesEnd = document.getElementById('sellerTrainingRulesEnd');
            if (rulesEnd && typeof IntersectionObserver === 'function') {
                sellerTrainingRulesObserver = new IntersectionObserver(entries => {
                    if (entries.some(entry => entry.isIntersecting)) {
                        acceptedCheckbox.disabled = false;
                        sellerTrainingRulesObserver?.disconnect();
                        sellerTrainingRulesObserver = null;
                    }
                }, { threshold: 0.75 });
                sellerTrainingRulesObserver.observe(rulesEnd);
            } else {
                acceptedCheckbox.disabled = false;
            }
        }
    }
    completeNotice?.classList.toggle('hidden', data.isComplete !== true);
}

async function loadSellerTraining({ allowInitialRedirect = true } = {}) {
    const status = document.getElementById('sellerTrainingStatus');
    if (status) status.textContent = 'Carregando o treinamento...';
    try {
        const data = await sellerCentralRequest('seller-training-status');
        await renderSellerTraining(data);
        const shouldOpenCentral = allowInitialRedirect
            && window._sellerTrainingInitialRoute === true
            && data.isComplete === true;
        window._sellerTrainingInitialRoute = false;
        if (shouldOpenCentral) {
            const centralLink = document.querySelector('.sidebar-link[onclick*="sectionSellerCentral"]');
            window.adminNav('financeiro', 'sectionSellerCentral', centralLink);
        }
        return data;
    } catch (error) {
        window._sellerTrainingComplete = false;
        window._sellerTrainingInitialRoute = false;
        if (status) {
            status.textContent = error.message || 'Não foi possível carregar o treinamento. Tente novamente.';
            status.className = 'mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800';
        }
        throw error;
    }
}

async function completeSellerTrainingLessonFromPlayer(video) {
    const lessonId = video?.dataset?.sellerTrainingVideo;
    if (!lessonId || video.dataset.completionRequested === 'true'
        || sellerTrainingState?.completedLessonIds?.includes(lessonId)) return;
    video.dataset.completionRequested = 'true';
    const status = document.getElementById('sellerTrainingStatus');
    if (status) status.textContent = 'Salvando a conclusão da aula...';
    try {
        await sellerCentralRequest('seller-training-complete-lesson', { lessonId });
        await loadSellerTraining({ allowInitialRedirect: false });
    } catch (error) {
        video.dataset.completionRequested = 'false';
        if (status) {
            status.textContent = error.message || 'Não foi possível salvar a conclusão da aula.';
            status.className = 'mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800';
        }
    }
}

async function acceptSellerTrainingRules(event) {
    const checkbox = event.currentTarget;
    const errorElement = document.getElementById('sellerTrainingRulesError');
    if (!checkbox.checked) return;
    checkbox.disabled = true;
    if (errorElement) errorElement.classList.add('hidden');
    try {
        await sellerCentralRequest('seller-training-accept-rules', {
            rulesVersion: SELLER_TRAINING_RULES_VERSION,
        });
        window._sellerTrainingComplete = true;
        window._sellerTrainingInitialRoute = false;
        await renderSellerTraining({
            ...sellerTrainingState,
            rulesAcceptedVersion: SELLER_TRAINING_RULES_VERSION,
            isComplete: true,
        });
        window._adminSections?.initialized.delete('sectionSellerCentral');
        window._adminSections?.loadedAt.delete('sectionSellerCentral');
        const centralLink = document.querySelector('.sidebar-link[onclick*="sectionSellerCentral"]');
        window.adminNav('financeiro', 'sectionSellerCentral', centralLink);
    } catch (error) {
        checkbox.checked = false;
        checkbox.disabled = false;
        if (errorElement) {
            errorElement.textContent = error.message || 'Não foi possível salvar o aceite. Tente novamente.';
            errorElement.classList.remove('hidden');
        }
    }
}


async function sellerCentralRequest(action, payload = {}) {
    const user = window.firebaseAuth?.currentUser;
    if (!user) throw new Error('Faça login novamente para acessar a Central.');
    const token = await user.getIdToken();
    const response = await fetch('/.netlify/functions/seller-central', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, ...payload }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(data.error || 'Não foi possível concluir esta ação.');
        error.code = data.code || '';
        error.statusCode = response.status;
        throw error;
    }
    return data;
}

async function sellerCentralDashboardRequest() {
    try {
        return await sellerCentralRequest('seller-dashboard');
    } catch (error) {
        if (!String(error?.message || '').includes('temporariamente indisponível')) throw error;
        await new Promise(resolve => setTimeout(resolve, 600));
        return sellerCentralRequest('seller-dashboard');
    }
}

function sellerEventPriceCents(event) {
    const price = Number(event?.preco);
    return String(event?.entrada || '').toUpperCase() === 'PAGO'
        && Number.isFinite(price) && price > 0
        ? Math.round(price * 100)
        : 0;
}

function sellerEventIsModoLiga(event, eventId = '') {
    const normalize = value => String(value || '').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_]+/g, '-');
    return [eventId, event?.eventType, event?.name, event?.label, event?.title, event?.modo]
        .some(value => {
            const normalized = normalize(value);
            return normalized === 'liga' || normalized === 'acesso' || normalized.includes('modo-liga');
        });
}

function clearSellerSpecLogoFile(item) {
    const selected = sellerSpecLogoFiles.get(item);
    if (selected?.previewUrl) URL.revokeObjectURL(selected.previewUrl);
    sellerSpecLogoFiles.delete(item);
    const input = item?.querySelector('[data-seller-spec-logo-file]');
    const preview = item?.querySelector('[data-seller-spec-logo-preview]');
    const previewName = item?.querySelector('[data-seller-spec-logo-name]');
    const previewStatus = item?.querySelector('[data-seller-spec-logo-preview-status]');
    if (input) input.value = '';
    if (preview) {
        preview.onload = null;
        preview.onerror = null;
        preview.removeAttribute('src');
        preview.classList.add('hidden');
    }
    if (previewName) previewName.textContent = '';
    if (previewStatus) previewStatus.textContent = '';
    renderizarSelecaoSpecVendedor();
}

function setSellerSpecLogoFile(item, file) {
    if (!item || !file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
        sellerCentralNotice('Envie a logo em PNG, JPG ou WebP.', 'error');
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        sellerCentralNotice('A logo deve ter no máximo 10 MB.', 'error');
        return;
    }
    clearSellerSpecLogoFile(item);
    const previewUrl = URL.createObjectURL(file);
    sellerSpecLogoFiles.set(item, { file, previewUrl });
    const preview = item.querySelector('[data-seller-spec-logo-preview]');
    const previewName = item.querySelector('[data-seller-spec-logo-name]');
    const previewStatus = item.querySelector('[data-seller-spec-logo-preview-status]');
    if (preview) {
        preview.onload = () => {
            preview.classList.remove('hidden');
            if (previewStatus) previewStatus.textContent = 'Prévia da logo carregada.';
        };
        preview.onerror = () => {
            preview.classList.add('hidden');
            if (previewStatus) previewStatus.textContent = 'Não foi possível mostrar a prévia deste arquivo.';
        };
        preview.src = previewUrl;
        preview.classList.remove('hidden');
    }
    if (previewName) previewName.textContent = file.name;
    if (previewStatus) previewStatus.textContent = 'Carregando prévia…';
    void atualizarLetrasSpecVendedor();
}

function updateSellerItemSpecLogo(item) {
    const eventId = item?.querySelector('[data-field="eventId"]')?.value || '';
    const event = sellerCentralState.events.find(entry => entry.id === eventId);
    const section = item?.querySelector('[data-seller-spec-logo-section]');
    const visible = sellerEventIsModoLiga(event, eventId);
    section?.classList.toggle('hidden', !visible);
    if (!visible && item) {
        clearSellerSpecLogoFile(item);
        void atualizarLetrasSpecVendedor();
    }
}

function linhasLogoModoLigaVendedor() {
    return sellerOrderItemElements().filter(item => {
        const eventId = item.querySelector('[data-field="eventId"]')?.value || '';
        const event = sellerCentralState.events.find(entry => entry.id === eventId);
        return sellerEventIsModoLiga(event, eventId) && Boolean(sellerSpecLogoFiles.get(item)?.file);
    });
}

function markupLetrasSpecVendedor(letras) {
    return letras.map(letra => `
        <button type="button" data-seller-spec-choice="${letra}" aria-pressed="${sellerOpcaoSpecSelecionada === letra}"
            class="flex min-h-10 items-center justify-center rounded-lg border px-3 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${sellerOpcaoSpecSelecionada === letra
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-300 bg-white text-slate-800 hover:border-teal-600 hover:bg-teal-50'}">
            ${letra}
        </button>
    `).join('');
}

function rotuloAvatarSpecVendedor(selecao) {
    const avatares = {
        'avatar:kelly': { nome: 'Kelly', codigo: '902000007' },
        'avatar:maxim': { nome: 'Maxim', codigo: '902000030' },
        'avatar:andrew': { nome: 'Andrew', codigo: '902000006' },
    };
    return avatares[selecao] || null;
}

function markupAvataresSpecVendedor(avatares) {
    return avatares.map(avatar => {
        const rotulo = rotuloAvatarSpecVendedor(avatar.selection);
        if (!rotulo) return '';
        return `
            <button type="button" data-seller-spec-choice="${avatar.selection}" aria-pressed="${sellerOpcaoSpecSelecionada === avatar.selection}"
                class="flex min-h-12 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${sellerOpcaoSpecSelecionada === avatar.selection
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-teal-600 hover:bg-teal-50'}">
                <span class="font-semibold">Avatar ${rotulo.nome}</span>
                <span class="font-mono text-xs">${rotulo.codigo}</span>
            </button>
        `;
    }).join('');
}

function vendedorTemOpcaoSpecDisponivel(selecao) {
    return sellerLetrasSpecDisponiveis.includes(selecao)
        || sellerAvataresSpecDisponiveis.some(avatar => avatar.selection === selecao);
}

function rotuloEscolhaSpecVendedor(selecao) {
    if (/^[A-Z]$/.test(selecao)) return `Letra ${selecao}`;
    const avatar = rotuloAvatarSpecVendedor(selecao);
    return avatar ? `Avatar ${avatar.nome}` : '';
}

function renderizarSelecaoSpecVendedor(mensagem = '', tipoMensagem = 'info') {
    const linhas = linhasLogoModoLigaVendedor();
    if (!linhas.length) {
        sellerOpcaoSpecSelecionada = '';
        sellerLetrasSpecDisponiveis = [];
        sellerAvataresSpecDisponiveis = [];
    }
    for (const linha of sellerOrderItemElements()) {
        const painel = linha.querySelector('[data-seller-spec-letter-panel]');
        const status = linha.querySelector('[data-seller-spec-letter-status]');
        const opcoes = linha.querySelector('[data-seller-spec-letter-options]');
        const selecao = linha.querySelector('[data-seller-spec-letter-selection]');
        const visivel = linhas.includes(linha);
        painel?.classList.toggle('hidden', !visivel);
        if (!visivel) continue;
        if (status && mensagem) {
            status.textContent = mensagem;
            status.className = `mt-2 text-xs ${tipoMensagem === 'error' ? 'text-rose-700' : 'text-teal-800'}`;
        }
        if (opcoes) {
            const letras = sellerLetrasSpecDisponiveis.length
                ? `<p class="col-span-full text-[10px] font-bold uppercase tracking-wide text-slate-500">Letras disponíveis</p>${markupLetrasSpecVendedor(sellerLetrasSpecDisponiveis)}`
                : '';
            const avatares = sellerAvataresSpecDisponiveis.length
                ? `<p class="col-span-full mt-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Avatares disponíveis</p><div class="col-span-full grid gap-2 sm:grid-cols-3">${markupAvataresSpecVendedor(sellerAvataresSpecDisponiveis)}</div>`
                : '';
            opcoes.innerHTML = letras || avatares
                ? `${letras}${avatares}`
                : '<p class="col-span-full text-xs text-slate-500">Nenhuma letra ou avatar disponível para estes horários.</p>';
        }
        if (selecao) {
            const rotulo = rotuloEscolhaSpecVendedor(sellerOpcaoSpecSelecionada);
            selecao.textContent = rotulo
                ? `Opção escolhida para esta logo: ${rotulo}.`
                : 'Nenhuma letra ou avatar selecionado.';
        }
    }
}

async function atualizarLetrasSpecVendedor() {
    const consultaId = ++sellerConsultaLetrasSpecId;
    const linhas = linhasLogoModoLigaVendedor();
    if (!linhas.length) {
        renderizarSelecaoSpecVendedor();
        return;
    }

    const horariosPorData = new Map();
    for (const linha of linhas) {
        const data = linha.querySelector('[data-field="date"]')?.value || '';
        const horariosSelecionados = [...linha.querySelectorAll('[data-field="hour"][aria-pressed="true"]')]
            .map(button => Number(String(button.dataset.hour || '').split(':')[0]));
        if (!data || !horariosSelecionados.length) {
            renderizarSelecaoSpecVendedor('Marque a data e os horários para consultar as opções disponíveis.');
            return;
        }
        if (horariosSelecionados.some(horario => ![18, 19, 20, 21, 22, 23, 0, 1, 2].includes(horario))) {
            sellerOpcaoSpecSelecionada = '';
            sellerLetrasSpecDisponiveis = [];
            sellerAvataresSpecDisponiveis = [];
            renderizarSelecaoSpecVendedor('Letras e avatares SPEC estão disponíveis para horários de 18h a 02h.', 'error');
            return;
        }
        if (!horariosPorData.has(data)) horariosPorData.set(data, new Set());
        horariosSelecionados.forEach(horario => horariosPorData.get(data).add(horario));
    }

    renderizarSelecaoSpecVendedor('Consultando as letras e os avatares livres para todos os horários selecionados…');
    try {
        const usuario = window.firebaseAuth?.currentUser;
        if (!usuario) throw new Error('Faça login novamente para consultar as letras disponíveis.');
        const token = await usuario.getIdToken();
        const resultados = await Promise.all([...horariosPorData.entries()].map(async ([data, horarios]) => {
            const response = await fetch('/.netlify/functions/modo-liga-spec-letters', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ eventType: 'modo-liga', date: data, hours: [...horarios] }),
            });
            const resposta = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(resposta.message || resposta.error || 'Não foi possível consultar as opções SPEC.');
            return {
                letras: Array.isArray(resposta.availableLetters) ? resposta.availableLetters : [],
                avatares: Array.isArray(resposta.availableAvatars) ? resposta.availableAvatars : [],
            };
        }));
        if (consultaId !== sellerConsultaLetrasSpecId) return;
        const letrasComuns = resultados.length
            ? resultados.slice(1).reduce((letras, atuais) => letras.filter(letra => atuais.letras.includes(letra)), resultados[0].letras)
            : [];
        const avataresComuns = resultados.length
            ? resultados[0].avatares.filter(avatar => resultados.slice(1).every(atuais =>
                atuais.avatares.some(outro => outro.selection === avatar.selection && outro.code === avatar.code)))
            : [];
        sellerLetrasSpecDisponiveis = [...new Set(letrasComuns.map(letra => String(letra).toUpperCase()))]
            .filter(letra => /^[A-Z]$/.test(letra))
            .sort();
        const codigosValidosAvatar = {
            'avatar:kelly': '902000007',
            'avatar:maxim': '902000030',
            'avatar:andrew': '902000006',
        };
        sellerAvataresSpecDisponiveis = avataresComuns.filter(avatar =>
            codigosValidosAvatar[avatar.selection] === String(avatar.code || ''),
        );
        if (sellerOpcaoSpecSelecionada && !vendedorTemOpcaoSpecDisponivel(sellerOpcaoSpecSelecionada)) {
            sellerOpcaoSpecSelecionada = '';
        }
        const quantidadeLetras = sellerLetrasSpecDisponiveis.length;
        const quantidadeAvatares = sellerAvataresSpecDisponiveis.length;
        renderizarSelecaoSpecVendedor(
            quantidadeLetras || quantidadeAvatares
                ? `${quantidadeLetras} ${quantidadeLetras === 1 ? 'letra' : 'letras'} e ${quantidadeAvatares} ${quantidadeAvatares === 1 ? 'avatar disponível' : 'avatares disponíveis'} para os horários selecionados.`
                : 'Nenhuma letra ou avatar está livre para todos os horários selecionados. Atualize ou escolha outros horários.',
            quantidadeLetras || quantidadeAvatares ? 'info' : 'error',
        );
    } catch (error) {
        if (consultaId !== sellerConsultaLetrasSpecId) return;
        sellerLetrasSpecDisponiveis = [];
        sellerAvataresSpecDisponiveis = [];
        sellerOpcaoSpecSelecionada = '';
        renderizarSelecaoSpecVendedor(error.message || 'Não foi possível consultar as opções SPEC.', 'error');
    }
}

async function uploadSellerSpecLogo(file, requestId, rowIndex) {
    const user = window.firebaseAuth?.currentUser;
    if (!user || !window.firebaseStorage) {
        throw new Error('Entre novamente no painel para enviar a logo.');
    }
    if (file.type !== 'image/png') {
        if (typeof createImageBitmap !== 'function') {
            throw new Error('Este navegador não consegue preparar a imagem para o SPEC. Envie um arquivo PNG.');
        }
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
            bitmap.close();
            throw new Error('Não foi possível preparar a logo para o SPEC.');
        }
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!pngBlob) throw new Error('Não foi possível converter a logo para PNG.');
        if (pngBlob.size > 10 * 1024 * 1024) {
            throw new Error('A logo convertida ultrapassou 10 MB. Envie uma imagem menor.');
        }
        file = new File([pngBlob], `${file.name.replace(/\.[^.]+$/, '') || 'logo'}.png`, {
            type: 'image/png',
        });
    }
    const extensionByType = {
        'image/png': 'png',
    };
    const extension = extensionByType[file.type];
    if (!extension) throw new Error('Envie a logo em PNG, JPG ou WebP.');
    const path = `profile-photos/${user.uid}/team-logos/seller-modo-liga/${requestId}/${rowIndex}.${extension}`;
    const { ref, uploadBytes, getDownloadURL } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js');
    const fileRef = ref(window.firebaseStorage, path);
    await uploadBytes(fileRef, file, {
        contentType: file.type,
        customMetadata: {
            source: 'seller-modo-liga-logo-request',
            sellerUid: user.uid,
            requestId,
            rowIndex: String(rowIndex),
        },
    });
    return { path, url: await getDownloadURL(fileRef) };
}

async function prepareSellerOrderItemsForSubmission(items, requestId) {
    const uploadedByRow = new Map();
    for (const item of items) {
        if (!item.sellerLogoFile || uploadedByRow.has(item.sellerLogoRowIndex)) continue;
        uploadedByRow.set(
            item.sellerLogoRowIndex,
            await uploadSellerSpecLogo(item.sellerLogoFile, requestId, item.sellerLogoRowIndex),
        );
    }
    return items.map(({ sellerLogoFile, sellerLogoRowIndex, ...item }) => {
        const uploadedLogo = uploadedByRow.get(sellerLogoRowIndex);
        return uploadedLogo ? {
            ...item,
            logoStoragePath: uploadedLogo.path,
            teamLogoUrl: uploadedLogo.url,
        } : item;
    });
}

function sellerOrderItems(order) {
    if (Array.isArray(order?.items) && order.items.length) {
        return order.items.map(item => {
            const quantity = Math.max(1, Number(item.quantity) || 1);
            const unitPriceCents = Math.max(0, Number(item.unitPriceCents) || 0);
            return {
                eventId: String(item.eventId || ''),
                eventName: String(item.eventName || order.eventName || 'Evento'),
                category: String(item.category || ''),
                date: String(item.date || ''),
                hour: String(item.hour || ''),
                quantity,
                unitPriceCents,
                amountCents: Math.max(0, Number(item.amountCents) || unitPriceCents * quantity),
            };
        });
    }
    const quantity = Math.max(1, Number(order?.quantity) || 1);
    const amountCents = Math.max(0, Number(order?.amountCents) || 0);
    return [{
        eventId: String(order?.eventId || ''),
        eventName: String(order?.eventName || 'Evento'),
        category: String(order?.category || ''),
        date: String(order?.date || ''),
        hour: String(order?.hour || ''),
        quantity,
        unitPriceCents: Math.max(0, Number(order?.unitPriceCents) || Math.round(amountCents / quantity)),
        amountCents,
    }];
}
function sellerOrderTeamNamesHtml(order) {
    const savedNames = Array.isArray(order?.teamNames) ? order.teamNames : [];
    const itemNames = Array.isArray(order?.items)
        ? order.items.flatMap(item => Array.isArray(item?.teamNames) ? item.teamNames : [])
        : [];
    const names = (savedNames.some(name => String(name || '').trim()) ? savedNames : itemNames)
        .map(name => String(name || '').trim())
        .filter(Boolean);
    const visibleNames = names.length ? names : [String(order?.teamName || order?.customerName || '').trim()].filter(Boolean);
    return visibleNames.length
        ? visibleNames.map(name => `<span class="block">${sellerCentralEscape(name)}</span>`).join('')
        : '—';
}


function sellerOrderItemsHtml(order) {
    return sellerOrderItems(order).map(item => {
        const details = [
            item.category,
            item.date,
            item.hour,
            `${item.quantity} ${item.quantity === 1 ? 'vaga' : 'vagas'}`,
            sellerCentralMoney(item.amountCents),
        ].filter(Boolean).join(' · ');
        return `<div>${sellerCentralEscape(item.eventName)}<span class="block text-gray-400">${sellerCentralEscape(details)}</span></div>`;
    }).join('');
}

function sellerAdminOrderItemsHtml(order) {
    const items = sellerOrderItems(order);
    if (!items.length) return '—';
    const itemCount = items.length;
    const totalVacancies = items.reduce((sum, item) => sum + item.quantity, 0);
    const eventNames = [...new Set(items.map(item => item.eventName).filter(Boolean))];
    const visibleEventNames = eventNames.slice(0, 2);
    const eventSummary = visibleEventNames.join(' · ') +
        (eventNames.length > visibleEventNames.length ? ` + ${eventNames.length - visibleEventNames.length} evento(s)` : '');
    const itemCountLabel = `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`;
    const vacancyLabel = `${totalVacancies} ${totalVacancies === 1 ? 'vaga' : 'vagas'}`;
    const itemRows = items.map(item => {
        const details = [
            item.category,
            item.date,
            item.hour,
            `${item.quantity} ${item.quantity === 1 ? 'vaga' : 'vagas'}`,
        ].filter(Boolean).join(' · ');
        return `<li class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-gray-100 py-2">
            <span class="min-w-0"><strong class="block font-semibold text-gray-700">${sellerCentralEscape(item.eventName)}</strong><span class="text-gray-500">${sellerCentralEscape(details)}</span></span>
            <span class="whitespace-nowrap font-semibold text-gray-700">${sellerCentralMoney(item.amountCents)}</span>
        </li>`;
    }).join('');
    return `<div class="min-w-0">
        <span class="block truncate font-semibold text-gray-800" title="${sellerCentralEscape(eventNames.join(' · '))}">${sellerCentralEscape(eventSummary || 'Pedido')}</span>
        <span class="mt-0.5 block text-gray-500">${itemCountLabel} · ${vacancyLabel}</span>
        ${itemCount > 1 ? `<details class="seller-admin-order-details mt-1">
            <summary class="cursor-pointer select-none text-[11px] font-semibold text-blue-700 hover:text-blue-900">Ver itens da venda</summary>
            <ul class="mt-1 max-h-48 overflow-y-auto rounded-md border border-gray-100 bg-gray-50 px-2">${itemRows}</ul>
        </details>` : `<span class="mt-0.5 block truncate text-gray-500" title="${sellerCentralEscape([
            items[0].category, items[0].date, items[0].hour,
        ].filter(Boolean).join(' · '))}">${sellerCentralEscape([
            items[0].category, items[0].date, items[0].hour,
        ].filter(Boolean).join(' · '))}</span>`}
    </div>`;
}

function sellerOrderItemsText(order) {
    return sellerOrderItems(order).map(item => [
        item.eventName,
        item.category,
        item.date,
        item.hour,
        `${item.quantity} ${item.quantity === 1 ? 'vaga' : 'vagas'}`,
        sellerCentralMoney(item.amountCents),
    ].filter(Boolean).join(' · ')).join(' | ');
}

function scheduleSellerPaymentStatusRefresh() {
    clearTimeout(sellerPaymentStatusTimer);
    sellerPaymentStatusTimer = null;
    const data = sellerCentralState.self;
    const pendingOrders = (data?.orders || [])
        .filter(order => ['pending', 'creating'].includes(order.paymentStatus))
        .slice(0, 50);
    const section = document.getElementById('sectionSellerCentral');
    if (sellerCentralState.mode !== 'seller'
        || data?.profile?.active !== true
        || !pendingOrders.length
        || !section
        || section.classList.contains('hidden')
        || section.style.display === 'none') return;

    sellerPaymentStatusTimer = setTimeout(async () => {
        sellerPaymentStatusTimer = null;
        if (document.hidden) {
            scheduleSellerPaymentStatusRefresh();
            return;
        }
        try {
            const result = await sellerCentralRequest('seller-order-statuses', {
                orderIds: pendingOrders.map(order => order.id),
            });
            const statuses = new Map((result.orders || []).map(order => [order.id, order.paymentStatus]));
            const changed = pendingOrders.some(order => {
                const status = statuses.get(order.id);
                return status && status !== order.paymentStatus;
            });
            if (changed) {
                await loadSellerCentral();
                return;
            }
        } catch (error) {
            if (String(error?.message || '').includes('ainda não está ativo')) return;
        }
        scheduleSellerPaymentStatusRefresh();
    }, 15000);
}

function sellerAccessDateLabel(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return String(value || '—');
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day, 12).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
    });
}

async function copySellerText(value) {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return;
        } catch (_) {}
    }
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand?.('copy');
    field.remove();
    if (!copied) throw new Error('Não foi possível copiar. Tente atualizar a página e novamente.');
}

function splitSellerOrderCents(totalCents, weights) {
    const total = Math.max(0, Math.round(Number(totalCents) || 0));
    const safeWeights = weights.map(value => Math.max(0, Math.round(Number(value) || 0)));
    const weightTotal = safeWeights.reduce((sum, value) => sum + value, 0);
    if (!safeWeights.length || !weightTotal) return safeWeights.map(() => 0);
    const portions = safeWeights.map((weight, index) => ({
        index,
        cents: Math.floor(total * weight / weightTotal),
        remainder: (total * weight) % weightTotal,
    }));
    let remaining = total - portions.reduce((sum, portion) => sum + portion.cents, 0);
    portions.sort((first, second) => second.remainder - first.remainder || first.index - second.index);
    for (let index = 0; index < portions.length && remaining > 0; index += 1, remaining -= 1) {
        portions[index].cents += 1;
    }
    portions.sort((first, second) => first.index - second.index);
    return portions.map(portion => portion.cents);
}

async function loadSellerEvents() {
    const container = document.getElementById('sellerOrderItems');
    if (!container || !window.firebaseDb) return;
    try {
        const { collection, getDocs, query, where } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const snapshot = await getDocs(query(
            collection(window.firebaseDb, 'adminEvents'),
            where('status', '==', 'Aberto')
        ));
        sellerCentralState.events = snapshot.docs
            .map(document => ({ id: document.id, ...document.data() }))
            .filter(event => sellerEventPriceCents(event) > 0)
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
        for (const item of container.querySelectorAll('[data-order-item]')) {
            const select = item.querySelector('[data-field="eventId"]');
            const selectedEventId = select?.value || '';
            if (select) {
                const placeholder = sellerCentralState.events.length
                    ? 'Selecione um evento'
                    : 'Nenhum evento pago aberto';
                select.innerHTML = `<option value="">${placeholder}</option>` + sellerCentralState.events.map(event =>
                    `<option value="${sellerCentralEscape(event.id)}">${sellerCentralEscape(event.name || event.id)} · ${sellerCentralMoney(sellerEventPriceCents(event))}/vaga</option>`
                ).join('');
                if (sellerCentralState.events.some(event => event.id === selectedEventId)) {
                    select.value = selectedEventId;
                }
                select.disabled = sellerCentralState.events.length === 0;
            }
            updateSellerItemCategoryOptions(item);
            if (select?.value) void loadSellerAvailableHours(item);
        }
        updateSellerOrderSummary();
    } catch (error) {
        sellerCentralNotice(error.message || 'Não foi possível carregar os eventos.', 'error');
    }
}

function sellerOrderItemElements() {
    return [...(document.getElementById('sellerOrderItems')?.querySelectorAll('[data-order-item]') || [])];
}

function addSellerOrderItem({ focusNewItem = false } = {}) {
    const container = document.getElementById('sellerOrderItems');
    if (!container) return;
    const items = sellerOrderItemElements();
    if (items.length >= 20) {
        sellerCentralNotice('Uma cobrança pode ter no máximo 20 itens.', 'error');
        return;
    }
    const options = sellerCentralState.events.length
        ? '<option value="">Selecione um evento</option>' + sellerCentralState.events.map(event =>
            `<option value="${sellerCentralEscape(event.id)}">${sellerCentralEscape(event.name || event.id)} · ${sellerCentralMoney(sellerEventPriceCents(event))}/vaga</option>`
        ).join('')
        : '<option value="">Carregando eventos...</option>';
    const index = items.length + 1;
    const today = sellerCentralDateKey(new Date());
    container.insertAdjacentHTML('beforeend', `
        <section data-order-item class="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-3">
            <div class="flex items-center justify-between gap-2">
                <h5 data-item-title class="text-xs font-bold text-gray-700">Item ${index}</h5>
                <button type="button" data-remove-order-item class="rounded px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50" aria-label="Remover item">Remover</button>
            </div>
            <label class="block text-xs font-semibold text-gray-600">Evento
                <select data-field="eventId" required class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">${options}</select>
            </label>
            <label data-category-field class="hidden block text-xs font-semibold text-gray-600">Modalidade ou categoria
                <select data-field="category" class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                    <option value="">Selecione</option>
                </select>
            </label>
            <div class="grid sm:grid-cols-3 gap-3">
                <label class="block text-xs font-semibold text-gray-600">Data da reserva
                    <input data-field="date" required type="date" min="${today}" value="${today}" class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                </label>
                <fieldset class="block text-xs font-semibold text-gray-600 sm:col-span-2">
                    <legend>Horários disponíveis</legend>
                    <div data-hours-list role="group" aria-label="Selecione um ou mais horários" class="mt-1 grid max-h-28 gap-1 overflow-y-auto rounded-lg border border-gray-300 bg-white p-1.5" style="grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));">
                        <p class="col-span-full text-xs font-normal text-gray-500">Selecione um evento e uma data para ver os horários.</p>
                    </div>
                </fieldset>
                <label class="block text-xs font-semibold text-gray-600">Quantidade de vagas
                    <input data-field="quantity" required type="number" min="1" max="20" value="1" class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                </label>
            </div>
            <div data-seller-spec-logo-section class="hidden rounded-lg border border-teal-200 bg-teal-50 p-3">
                <div class="mb-2">
                    <p class="text-xs font-bold text-teal-900">Logo do time para o Modo Liga <span class="font-normal">(opcional)</span></p>
                    <p class="mt-1 text-[11px] text-teal-800">Envie uma logo e escolha uma letra ou avatar livre. Após a confirmação do pagamento, a logo será enviada ao SPEC com a opção escolhida.</p>
                </div>
                <div data-seller-logo-dropzone class="flex min-h-20 flex-col items-center justify-center rounded-lg border-2 border-dashed border-teal-300 bg-white px-3 py-3 text-center transition-colors">
                    <i class="fas fa-image text-teal-700" aria-hidden="true"></i>
                    <span class="mt-1 text-xs font-semibold text-gray-700">Arraste a logo para esta área</span>
                    <span class="mt-0.5 text-[11px] text-gray-500">ou escolha PNG, JPG ou WebP · até 10 MB</span>
                    <input data-seller-spec-logo-file type="file" accept="image/png,image/jpeg,image/webp" class="sr-only">
                    <button data-seller-logo-choose type="button" class="mt-2 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">Escolher arquivo</button>
                    <div class="mt-3 flex w-full flex-col items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:justify-center">
                        <img data-seller-spec-logo-preview alt="Prévia da logo do time" class="hidden h-36 w-36 shrink-0 rounded-lg border border-gray-300 bg-slate-200 object-contain p-2">
                        <div class="min-w-0 text-center sm:text-left">
                            <span data-seller-spec-logo-name class="break-all text-xs font-medium text-gray-700"></span>
                            <p data-seller-spec-logo-preview-status class="mt-1 text-[11px] text-gray-500" aria-live="polite"></p>
                        </div>
                    </div>
                </div>
                <div data-seller-spec-letter-panel class="hidden mt-3 rounded-lg border border-teal-200 bg-white p-3">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <h6 class="text-sm font-bold text-teal-900">Identificação no Modo Liga</h6>
                            <p class="mt-1 text-xs text-gray-600">Escolha uma letra ou avatar disponível para todos os horários desta logo.</p>
                        </div>
                        <button type="button" data-seller-spec-letter-refresh class="shrink-0 rounded-md border border-teal-200 px-2 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50">
                            Atualizar
                        </button>
                    </div>
                    <p data-seller-spec-letter-status class="mt-2 text-xs text-teal-800" aria-live="polite">Marque a data e os horários para consultar as opções disponíveis.</p>
                    <div data-seller-spec-letter-options class="mt-2 grid grid-cols-6 gap-2 sm:grid-cols-8"></div>
                    <p data-seller-spec-letter-selection class="mt-3 text-xs font-semibold text-teal-900">Nenhuma letra ou avatar selecionado.</p>
                </div>
            </div>
        </section>`);
    if (newItem) {
        newItem.dataset.sellerItemKey = window.crypto?.randomUUID?.()
            || `seller-item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    const newItem = container.lastElementChild;
    updateSellerOrderItemControls();
    updateSellerOrderSummary();
    if (focusNewItem && newItem) {
        requestAnimationFrame(() => {
            newItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newItem.querySelector('[data-field="eventId"]')?.focus({ preventScroll: true });
        });
    }
}

function updateSellerOrderItemControls() {
    const items = sellerOrderItemElements();
    items.forEach((item, index) => {
        const title = item.querySelector('[data-item-title]');
        const remove = item.querySelector('[data-remove-order-item]');
        if (title) title.textContent = `Item ${index + 1}`;
        if (remove) remove.classList.toggle('hidden', items.length <= 1);
    });
    const addButton = document.getElementById('sellerAddOrderItem');
    if (addButton) addButton.disabled = items.length >= 20;
}
function renderSellerTeamNameFields() {
    const container = document.getElementById('sellerTeamNamesContainer');
    if (!container) return;
    const previousNames = new Map([...container.querySelectorAll('[data-seller-team-name]')]
        .map(input => [input.dataset.sellerTeamKey, input.value]));
    const fields = [];

    for (const [rowIndex, row] of sellerOrderItemElements().entries()) {
        const rowKey = row.dataset.sellerItemKey || `seller-item-${rowIndex + 1}`;
        const quantity = Math.max(1, Math.min(20,
            Math.floor(Number(row.querySelector('[data-field="quantity"]')?.value) || 1)));
        const selectedHours = [...row.querySelectorAll('[data-field="hour"][aria-pressed="true"]')]
            .map(button => button.dataset.hour);
        const hours = selectedHours.length ? selectedHours : ['__pending__'];

        for (const [hourIndex, hour] of hours.entries()) {
            for (let seatIndex = 0; seatIndex < quantity && fields.length < 20; seatIndex += 1) {
                const key = JSON.stringify([rowKey, hour, seatIndex]);
                const pendingKey = JSON.stringify([rowKey, '__pending__', seatIndex]);
                const value = previousNames.get(key)
                    ?? (hour !== '__pending__' && hourIndex === 0 ? previousNames.get(pendingKey) : '')
                    ?? '';
                fields.push({
                    key,
                    value,
                    label: `TIME ${seatIndex + 1}`,
                });
            }
            if (fields.length >= 20) break;
        }
        if (fields.length >= 20) break;
    }

    container.innerHTML = fields.map(field => `
        <label class="block text-xs font-semibold text-gray-600">${sellerCentralEscape(field.label)}
            <input data-seller-team-name data-seller-team-key="${sellerCentralEscape(field.key)}" required maxlength="120" autocomplete="organization" placeholder="Digite o nome deste time" value="${sellerCentralEscape(field.value)}" class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm">
        </label>
    `).join('');
}


    renderSellerTeamNameFields();
function updateSellerOrderSummary() {
    const summary = document.getElementById('sellerOrderSummary');
    if (!summary) return;
    const rows = sellerOrderItemElements();
    const selectedSlots = rows.flatMap(row => {
        const eventId = row.querySelector('[data-field="eventId"]')?.value || '';
        const event = sellerCentralState.events.find(entry => entry.id === eventId);
        const quantity = Math.max(1, Math.floor(Number(row.querySelector('[data-field="quantity"]')?.value) || 1));
        return [...row.querySelectorAll('[data-field="hour"][aria-pressed="true"]')]
            .map(button => ({ event, quantity, hour: button.dataset.hour }));
    }).filter(slot => slot.event);
    const pendingRows = rows.filter(row => !row.querySelector('[data-field="eventId"]')?.value
        || !row.querySelector('[data-field="hour"]:checked')).length;
    if (!selectedSlots.length) {
        summary.classList.remove('border-rose-200', 'bg-rose-50', 'text-rose-700');
        summary.textContent = rows.length
            ? 'Marque um ou mais horários disponíveis para ver o valor.'
            : 'Adicione um evento para ver o valor.';
        return;
    }
    const totalQuantity = selectedSlots.reduce((sum, slot) => sum + slot.quantity, 0);
    const totalCents = selectedSlots.reduce((sum, slot) => sum + sellerEventPriceCents(slot.event) * slot.quantity, 0);
    if (totalQuantity > 20) {
        summary.textContent = `O máximo é 20 vagas por cobrança. Reduza a quantidade (atual: ${totalQuantity}).`;
        summary.classList.add('border-rose-200', 'bg-rose-50', 'text-rose-700');
        return;
    }
    summary.classList.remove('border-rose-200', 'bg-rose-50', 'text-rose-700');
    const pendingText = pendingRows
        ? ` · ${pendingRows} ${pendingRows === 1 ? 'linha pendente' : 'linhas pendentes'}`
        : '';
    summary.textContent = `${selectedSlots.length} ${selectedSlots.length === 1 ? 'horário' : 'horários'} · ${totalQuantity} ${totalQuantity === 1 ? 'vaga' : 'vagas'} · ${sellerCentralMoney(totalCents)} estimados${pendingText} · Um único Pix para tudo.`;
}

function updateSellerItemCategoryOptions(item) {
    const eventId = item?.querySelector('[data-field="eventId"]')?.value || '';
    const event = sellerCentralState.events.find(entry => entry.id === eventId);
    const field = item?.querySelector('[data-category-field]');
    const select = item?.querySelector('[data-field="category"]');
    if (!field || !select) return;
    const categories = Array.isArray(event?.categories) ? event.categories
        : Array.isArray(event?.modalidades) ? event.modalidades
            : Array.isArray(event?.categoryOptions) ? event.categoryOptions
                : Array.isArray(event?.category) ? event.category : [];
    const selectedValue = select.value;
    field.classList.toggle('hidden', categories.length === 0);
    select.required = categories.length > 0;
    select.innerHTML = '<option value="">Selecione</option>' + categories.map(item => {
        const value = typeof item === 'string' ? item
            : String(item?.id ?? item?.value ?? item?.name ?? item?.label ?? '');
        const label = typeof item === 'string' ? item
            : String(item?.label ?? item?.name ?? item?.value ?? '');
        return `<option value="${sellerCentralEscape(value)}">${sellerCentralEscape(label)}</option>`;
    }).join('');
    const validValues = categories.map(option => typeof option === 'string' ? option
        : String(option?.id ?? option?.value ?? option?.name ?? option?.label ?? ''));
    if (validValues.includes(selectedValue)) select.value = selectedValue;
    updateSellerItemSpecLogo(item);
}

async function loadSellerAvailableHours(item) {
    const hoursList = item?.querySelector('[data-hours-list]');
    const eventId = item?.querySelector('[data-field="eventId"]')?.value || '';
    const date = item?.querySelector('[data-field="date"]')?.value || '';
    const quantity = Math.max(1, Math.floor(Number(item?.querySelector('[data-field="quantity"]')?.value) || 1));
    if (!hoursList) return;
    const requestId = (Number(item.dataset.availabilityRequestId) || 0) + 1;
    item.dataset.availabilityRequestId = String(requestId);
    if (!eventId || !date) {
        hoursList.innerHTML = '<p class="col-span-full text-xs font-normal text-gray-500">Selecione um evento e uma data para ver os horários.</p>';
        void atualizarLetrasSpecVendedor();
        return;
    }
    const previouslySelectedHours = [...hoursList.querySelectorAll('[data-field="hour"][aria-pressed="true"]')]
        .map(button => button.dataset.hour);
    hoursList.innerHTML = '<p class="col-span-full text-xs font-normal text-gray-500">Verificando horários disponíveis...</p>';
    try {
        const result = await sellerCentralRequest('seller-available-hours', { eventId, date, quantity });
        if (!item.isConnected || requestId !== Number(item.dataset.availabilityRequestId)
            || eventId !== item.querySelector('[data-field="eventId"]')?.value
            || date !== item.querySelector('[data-field="date"]')?.value
            || quantity !== Math.max(1, Math.floor(Number(item.querySelector('[data-field="quantity"]')?.value) || 1))) return;
        const hours = Array.isArray(result.hours) ? result.hours : [];
        const currentTime = sellerSaoPauloDateTime();
        const selectableHours = hours.filter(hour => !sellerHourHasPassed(date, hour, currentTime));
        hoursList.innerHTML = selectableHours.map(hour => {
            const value = String(hour);
            const hourNumber = Number(value.split(':')[0]);
            const hourKey = String(hourNumber).padStart(2, '0');
            const remainingCount = Number(result.remainingByHour?.[hourKey]);
            if (!Number.isInteger(remainingCount) || remainingCount < 0) {
                throw new Error('Não foi possível carregar quantas vagas restam neste horário.');
            }
            const remainingLabel = `Restam ${remainingCount} ${remainingCount === 1 ? 'vaga' : 'vagas'}`;
            const label = hourNumber === 0 ? '00h' : `${hourNumber}h`;
            const selected = previouslySelectedHours.includes(value);
            return `<button type="button" data-field="hour" data-hour="${sellerCentralEscape(value)}" aria-label="${sellerCentralEscape(`${label}, ${remainingLabel}`)}" aria-pressed="${selected}" class="${sellerHourButtonClasses(selected)}"><span>${sellerCentralEscape(label)}</span><span class="mt-0.5 text-[9px] font-normal opacity-80">${sellerCentralEscape(remainingLabel)}</span></button>`;
        }).join('');
        if (!selectableHours.length) hoursList.innerHTML = '<p class="col-span-full text-xs font-normal text-gray-500">Nenhum horário disponível nesta data.</p>';
        void atualizarLetrasSpecVendedor();
        updateSellerOrderSummary();
    } catch (error) {
        if (!item.isConnected || requestId !== Number(item.dataset.availabilityRequestId)) return;
        hoursList.innerHTML = '<p class="col-span-full text-xs font-normal text-rose-600">Não foi possível verificar os horários.</p>';
        void atualizarLetrasSpecVendedor();
        sellerCentralNotice(error.message || 'Não foi possível verificar os horários disponíveis.', 'error');
    }
}

function expirePassedSellerHours() {
    if (document.hidden) return;
    const currentTime = sellerSaoPauloDateTime();
    let changed = false;
    for (const item of sellerOrderItemElements()) {
        const date = item.querySelector('[data-field="date"]')?.value || '';
        const hoursList = item.querySelector('[data-hours-list]');
        if (!date || !hoursList) continue;
        const expiredButtons = [...hoursList.querySelectorAll('[data-field="hour"]')]
            .filter(button => sellerHourHasPassed(date, button.dataset.hour, currentTime));
        if (!expiredButtons.length) continue;
        expiredButtons.forEach(button => button.remove());
        if (!hoursList.querySelector('[data-field="hour"]')) {
            hoursList.innerHTML = '<p class="col-span-full text-xs font-normal text-gray-500">Nenhum horário restante para esta data.</p>';
        }
        changed = true;
    }
    if (changed) updateSellerOrderSummary();
}

function startSellerHourExpiryWatcher() {
    if (window._sellerHourExpiryWatcher) return;
    window._sellerHourExpiryWatcher = window.setInterval(expirePassedSellerHours, 5000);
}

function sellerHourButtonClasses(selected) {
    const stateClasses = selected
        ? 'border-blue-600 bg-blue-600 text-white'
        : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 hover:bg-blue-50';
    return `flex min-h-[42px] w-full flex-col items-center justify-center whitespace-nowrap rounded-md border px-1 py-1 text-xs font-medium leading-4 transition focus:outline-none focus:ring-2 focus:ring-blue-500 ${stateClasses}`;
}

function collectSellerOrderItems() {
    const rows = sellerOrderItemElements();
    const teamNamesByKey = new Map([
        ...(document.getElementById('sellerTeamNamesContainer')?.querySelectorAll('[data-seller-team-name]') || []),
    ].map(input => [input.dataset.sellerTeamKey, input.value.trim()]));
    if (!rows.length) throw new Error('Adicione pelo menos um evento ou horário.');
    const items = rows.flatMap((row, index) => {
        const rowKey = row.dataset.sellerItemKey || `seller-item-${index + 1}`;
        const eventId = row.querySelector('[data-field="eventId"]')?.value || '';
        const categorySelect = row.querySelector('[data-field="category"]');
        const date = row.querySelector('[data-field="date"]')?.value || '';
        const selectedHours = [...row.querySelectorAll('[data-field="hour"][aria-pressed="true"]')]
            .map(button => button.dataset.hour);
        const quantity = Number(row.querySelector('[data-field="quantity"]')?.value);
        if (!eventId) throw new Error(`Selecione o evento do item ${index + 1}.`);
        if (!date) throw new Error(`Selecione a data do item ${index + 1}.`);
        if (!selectedHours.length) throw new Error(`Marque pelo menos um horário para o item ${index + 1}.`);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
            throw new Error(`A quantidade do item ${index + 1} deve ser entre 1 e 20.`);
        }
        if (categorySelect?.required && !categorySelect.value) {
            throw new Error(`Selecione a modalidade ou categoria do item ${index + 1}.`);
        }
        const logoFile = sellerSpecLogoFiles.get(row)?.file || null;
        const event = sellerCentralState.events.find(entry => entry.id === eventId);
        const isModoLiga = sellerEventIsModoLiga(event, eventId);
        if (logoFile && isModoLiga && !sellerOpcaoSpecSelecionada) {
            throw new Error(`Escolha uma letra ou avatar disponível para a logo do item ${index + 1}.`);
        }
        if (logoFile && isModoLiga && !vendedorTemOpcaoSpecDisponivel(sellerOpcaoSpecSelecionada)) {
            throw new Error('A opção escolhida não está mais disponível. Atualize as opções e escolha outra.');
        }
        const selecaoSpec = /^[A-Z]$/.test(sellerOpcaoSpecSelecionada)
            ? { modoLigaSpecLetter: sellerOpcaoSpecSelecionada }
            : { modoLigaSpecAvatar: sellerOpcaoSpecSelecionada };
        return selectedHours.map(hour => {
            const teamNames = Array.from({ length: quantity }, (_, seatIndex) =>
                teamNamesByKey.get(JSON.stringify([rowKey, hour, seatIndex])) || '');
            if (teamNames.some(teamName => !teamName)) {
                throw new Error(`Preencha o nome do time para cada vaga do item ${index + 1}.`);
            }
            return {
                eventId,
                category: categorySelect?.value || '',
                date,
                hour,
                quantity,
                teamNames,
                sellerLogoFile: logoFile,
                sellerLogoRowIndex: index,
                ...(logoFile && isModoLiga ? selecaoSpec : {}),
            };
        });
    });
    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    if (totalQuantity > 20) throw new Error('O máximo é 20 vagas por cobrança.');
    return items;
}

function renderSellerPix(result) {
    const panel = document.getElementById('sellerPixPanel');
    const code = document.getElementById('sellerPixCode');
    const qr = document.getElementById('sellerPixQr');
    if (!panel || !code || !qr) return;
    code.value = result.qrCode || '';
    const itemDetails = Array.isArray(result.items) && result.items.length
        ? result.items.map(item => [
            item.eventName || 'Evento',
            item.category,
            item.date,
            item.hour,
            `${Number(item.quantity || 1)} vaga(s)`,
        ].filter(Boolean).join(' · ')).join(' | ')
        : `${result.eventName || 'Evento'} · ${Number(result.quantity || 1)} vaga(s)`;
    document.getElementById('sellerPixDetails').textContent =
        `${itemDetails} · ${sellerCentralMoney(result.amountCents)} · ${sellerCentralLabel(result.paymentStatus || 'pending')} · Pedido ${result.reference}`;
    if (result.qrCodeBase64) {
        qr.src = `data:image/png;base64,${result.qrCodeBase64}`;
        qr.classList.remove('hidden');
    } else {
        qr.removeAttribute('src');
        qr.classList.add('hidden');
    }
    const expiry = result.expiresAt ? new Date(result.expiresAt) : null;
    document.getElementById('sellerPixExpiry').textContent = expiry && !Number.isNaN(expiry.getTime())
        ? `Pix válido até ${expiry.toLocaleString('pt-BR')}.`
        : 'Compartilhe o código Pix com o cliente.';
    panel.classList.remove('hidden');
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

window.copySellerPixCode = async function() {
    const value = document.getElementById('sellerPixCode')?.value || '';
    if (!value) return sellerCentralNotice('Não há código Pix para copiar.', 'error');
    try {
        await navigator.clipboard.writeText(value);
    } catch (_) {
        const input = document.getElementById('sellerPixCode');
        input?.select();
        document.execCommand('copy');
    }
    sellerCentralNotice('Código Pix copiado. Envie-o ao cliente para pagamento.', 'success');
};

function csvCell(value) {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

function downloadSellerCsv(filename, headers, rows) {
    const csv = [headers, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

window.exportSellerCentralCsv = function(kind) {
    const role = String(window.adminRoleLower || '').toLowerCase();
    const admin = role === 'ceo' || role === 'gerente';
    if (kind === 'ledger' && !admin && sellerCentralState.self) {
        const rows = sellerCentralState.self.ledger.map(entry => [
            sellerCentralDate(entry.createdAt), entry.description || entry.type,
            sellerCentralMoney(entry.creditCents), sellerCentralMoney(entry.debitCents),
            entry.reference || '',
        ]);
        return downloadSellerCsv('extrato-central-vendedores.csv',
            ['Data', 'Descrição', 'Crédito', 'Débito', 'Referência'], rows);
    }
    if (kind === 'orders' && !admin && sellerCentralState.self) {
        const rows = sellerCentralState.self.orders.map(order => [
            sellerCentralDate(order.createdAt), order.customerName, order.customerEmail,
            sellerOrderItemsText(order), order.quantity, sellerCentralMoney(order.amountCents),
            sellerCentralLabel(order.paymentStatus),
        ]);
        return downloadSellerCsv('minhas-vendas.csv',
            ['Data', 'Cliente', 'E-mail', 'Evento', 'Vagas', 'Valor', 'Pagamento'], rows);
    }
    if (!admin || !sellerCentralState.admin) return;
    if (kind === 'admin-ledger') {
        const names = new Map(sellerCentralState.admin.sellers.map(seller => [seller.uid, seller.name]));
        const rows = sellerCentralState.admin.ledger.map(entry => [
            sellerCentralDate(entry.createdAt), names.get(entry.sellerUid) || entry.sellerUid,
            entry.description || entry.type, sellerCentralMoney(entry.creditCents),
            sellerCentralMoney(entry.debitCents), entry.reference || '', entry.actorUid || '',
            sellerCentralMoney(entry.balanceAfterCents),
        ]);
        return downloadSellerCsv('extrato-financeiro-vendedores.csv',
            ['Data', 'Vendedor', 'Movimentação', 'Crédito', 'Débito', 'Referência', 'Responsável', 'Saldo após'], rows);
    }
    const filtered = getFilteredSellerAdminOrders();
    const names = new Map(sellerCentralState.admin.sellers.map(seller => [seller.uid, seller.name]));
    const rows = filtered.map(order => [
        sellerCentralDate(order.createdAt), names.get(order.sellerUid) || order.sellerUid,
        order.customerName, order.customerEmail, sellerOrderItemsText(order), order.quantity,
        sellerCentralMoney(order.amountCents), sellerCentralLabel(order.paymentStatus),
        sellerCentralMoney(sellerCentralState.admin.commissions.find(item => item.orderId === order.id)?.amountCents),
    ]);
    downloadSellerCsv('relatorio-vendas-vendedores.csv',
        ['Data', 'Vendedor', 'Cliente', 'E-mail', 'Evento', 'Vagas', 'Valor', 'Pagamento', 'Comissão'], rows);
};

function getFilteredSellerAdminOrders() {
    const data = sellerCentralState.admin;
    if (!data) return [];
    const sellerId = document.getElementById('sellerAdminSellerFilter')?.value || '';
    const eventId = document.getElementById('sellerAdminEventFilter')?.value || '';
    const status = document.getElementById('sellerAdminStatusFilter')?.value || 'all';
    const commissionStatus = document.getElementById('sellerAdminCommissionFilter')?.value || 'all';
    const from = document.getElementById('sellerAdminFromDate')?.value || '';
    const to = document.getElementById('sellerAdminToDate')?.value || '';
    return data.orders.filter(order => {
        const date = sellerCentralDateKey(order.createdAt);
        const commission = data.commissions.find(item => item.orderId === order.id);
        return (!sellerId || order.sellerUid === sellerId)
            && (!eventId || sellerOrderItems(order).some(item => item.eventId === eventId))
            && (status === 'all'
                || (status === 'pending' ? ['pending', 'creating'].includes(order.paymentStatus)
                    : status === 'refunded' ? ['refunded', 'charged_back'].includes(order.paymentStatus)
                        : order.paymentStatus === status))
            && (commissionStatus === 'all' || (commission?.status || 'none') === commissionStatus)
            && (!from || date >= from)
            && (!to || date <= to);
    });
}

window.resetSellerAdminOrdersPage = function() {
    sellerAdminOrdersPage = 1;
    window.renderSellerCentral?.();
};

window.clearSellerAdminOrderFilters = function() {
    const defaults = {
        sellerAdminSellerFilter: '',
        sellerAdminEventFilter: '',
        sellerAdminStatusFilter: 'all',
        sellerAdminCommissionFilter: 'all',
        sellerAdminFromDate: '',
        sellerAdminToDate: '',
    };
    for (const [id, value] of Object.entries(defaults)) {
        const control = document.getElementById(id);
        if (control) control.value = value;
    }
    sellerAdminOrdersPage = 1;
    window.renderSellerCentral?.();
};

window.changeSellerAdminOrdersPage = function(page) {
    const filteredOrders = getFilteredSellerAdminOrders();
    const totalPages = Math.max(1, Math.ceil(filteredOrders.length / sellerAdminOrdersPageSize));
    const requestedPage = Number(page);
    sellerAdminOrdersPage = Number.isInteger(requestedPage)
        ? Math.min(totalPages, Math.max(1, requestedPage))
        : 1;
    window.renderSellerCentral?.();
};

function renderSellerSelfPanel() {
    const data = sellerCentralState.self;
    if (!data) return;
    const profile = data.profile || {};
    const wallet = data.wallet || {};
    const orders = data.orders || [];
    const paid = orders.filter(order => order.paymentStatus === 'paid');
    const pending = orders.filter(order => ['pending', 'creating'].includes(order.paymentStatus));
    const commissions = data.commissions || [];
    const commissionTotal = commissions.reduce((sum, item) => sum + (Number(item.amountCents) || 0), 0);
    const sellerIsActive = profile.active === true;
    const accessNotice = document.getElementById('sellerAccessNotice');
    accessNotice?.classList.toggle('hidden', sellerIsActive);
    if (accessNotice && !sellerIsActive) {
        accessNotice.textContent = 'Seu acesso ainda não está ativo. Peça a um CEO ou Gerente para ativar seu cadastro na Central de Vendedores.';
    }
    document.getElementById('sellerOrderForm')?.classList.toggle('hidden', !sellerIsActive);
    document.getElementById('sellerWalletPending').textContent = sellerCentralMoney(wallet.pendingCents);
    document.getElementById('sellerWalletAvailable').textContent = sellerCentralMoney(wallet.availableCents);
    document.getElementById('sellerWalletProcessing').textContent = sellerCentralMoney(wallet.processingCents);
    document.getElementById('sellerWalletPaid').textContent = sellerCentralMoney(wallet.paidCents);
    document.getElementById('sellerCommissionTotal').textContent = sellerCentralMoney(commissionTotal);
    document.getElementById('sellerWalletDebt').textContent = sellerCentralMoney(wallet.refundDebtCents);
    document.getElementById('sellerSalesCount').textContent = String(orders.length);
    document.getElementById('sellerPaidSalesCount').textContent = String(paid.length);
    document.getElementById('sellerPendingSalesCount').textContent = String(pending.length);
    document.getElementById('sellerSalesVolume').textContent =
        sellerCentralMoney(orders.reduce((sum, order) => sum + (Number(order.amountCents) || 0), 0));
    const pixKey = document.getElementById('sellerPixKey');
    if (pixKey && !pixKey.value) pixKey.value = profile.pixKey || '';
    const pixKeyType = document.getElementById('sellerPixKeyType');
    if (pixKeyType && !pixKeyType.value) pixKeyType.value = profile.pixKeyType || '';

    const commissionByOrder = new Map(commissions.map(commission => [commission.orderId, commission]));
    const filter = document.getElementById('sellerSalesStatusFilter')?.value || 'all';
    const eventFilter = document.getElementById('sellerSalesEventFilter');
    const selectedEvent = eventFilter?.value || '';
    const orderEvents = [...new Map(orders.flatMap(order => sellerOrderItems(order)
        .filter(item => item.eventId)
        .map(item => [item.eventId, { id: item.eventId, name: item.eventName }]))).values()];
    if (eventFilter) {
        eventFilter.innerHTML = '<option value="">Todos os eventos</option>' + orderEvents.map(event =>
            `<option value="${sellerCentralEscape(event.id)}">${sellerCentralEscape(event.name)}</option>`
        ).join('');
        if (orderEvents.some(event => event.id === selectedEvent)) eventFilter.value = selectedEvent;
    }
    const from = document.getElementById('sellerSalesFromDate')?.value || '';
    const to = document.getElementById('sellerSalesToDate')?.value || '';
    const visibleOrders = orders.filter(order => filter === 'all'
        || (filter === 'pending' ? ['pending', 'creating'].includes(order.paymentStatus)
            : filter === 'refunded' ? ['refunded', 'charged_back'].includes(order.paymentStatus)
                : order.paymentStatus === filter))
        .filter(order => {
            const date = sellerCentralDateKey(order.createdAt);
            return (!selectedEvent || sellerOrderItems(order).some(item => item.eventId === selectedEvent))
                && (!from || date >= from) && (!to || date <= to);
        });
    const ordersBody = document.getElementById('sellerOrdersTableBody');
    if (ordersBody) {
        if (!ordersBody.dataset.copyAccessBound) {
            ordersBody.dataset.copyAccessBound = 'true';
            ordersBody.addEventListener('click', event => {
                const button = event.target.closest('[data-copy-seller-order-access]');
                if (button && !button.disabled) {
                    void window.copySellerOrderAccess(button.dataset.copySellerOrderAccess, button);
                }
            });
        }
        ordersBody.innerHTML = visibleOrders.length ? visibleOrders.map(order => {
            const commission = commissionByOrder.get(order.id);
            const pixAction = ['pending', 'creating'].includes(order.paymentStatus) && order.qrCode
                ? `<button type="button" class="mt-1 rounded bg-emerald-100 px-2 py-1 text-emerald-800" onclick="openSellerOrderPix('${sellerCentralEscape(order.id)}')">Ver Pix</button>`
                : '';
            const accessAction = order.fulfillment !== 'booking'
                ? '—'
                : order.paymentStatus === 'paid'
                    ? `<button type="button" data-copy-seller-order-access="${sellerCentralEscape(order.id)}" class="rounded bg-blue-50 px-2 py-1 font-semibold text-blue-700 hover:bg-blue-100">Copiar link ID/senha</button>`
                    : ['pending', 'creating'].includes(order.paymentStatus)
                        ? '<span class="text-amber-700" title="O link aparece após a confirmação do pagamento.">Libera após aprovação</span>'
                        : '<span class="text-gray-400">Indisponível</span>';
            return `<tr class="border-b border-gray-100">
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralDate(order.createdAt))}</td>
                <td class="py-2 px-2">${sellerOrderTeamNamesHtml(order)}</td>
                <td class="py-2 px-2">${sellerOrderItemsHtml(order)}<div class="mt-1 text-gray-400">${order.fulfillment === 'manual' ? `Inscrição manual · ${sellerCentralEscape(sellerCentralLabel(order.enrollmentStatus || 'pending'))}` : 'Reserva automática'}</div></td>
                <td class="py-2 px-2">${sellerCentralMoney(order.amountCents)}</td>
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralLabel(order.paymentStatus))}${pixAction}</td>
                <td class="py-2 px-2">${commission ? `${sellerCentralMoney(commission.amountCents)} · ${sellerCentralEscape(sellerCentralLabel(commission.status))}` : '—'}</td>
                <td class="py-2 px-2">${accessAction}</td>
            </tr>`;
        }).join('') : '<tr><td colspan="7" class="py-5 text-center text-gray-400">Nenhuma venda encontrada.</td></tr>';
    }
    scheduleSellerPaymentStatusRefresh();

    const ledgerBody = document.getElementById('sellerLedgerTableBody');
    if (ledgerBody) {
        let runningBalance = 0;
        const balances = new Map();
        [...(data.ledger || [])].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
            .forEach(entry => {
                runningBalance += (Number(entry.creditCents) || 0) - (Number(entry.debitCents) || 0);
                balances.set(entry.id, runningBalance);
            });
        const ledger = data.ledger || [];
        ledgerBody.innerHTML = ledger.length ? ledger.map(entry => `
            <tr class="border-b border-gray-100">
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralDate(entry.createdAt))}</td>
                <td class="py-2 px-2">${sellerCentralEscape(entry.description || entry.type)}</td>
                <td class="py-2 px-2 text-emerald-700">${entry.creditCents ? sellerCentralMoney(entry.creditCents) : '—'}</td>
                <td class="py-2 px-2 text-rose-700">${entry.debitCents ? sellerCentralMoney(entry.debitCents) : '—'}</td>
                <td class="py-2 px-2">${sellerCentralEscape(entry.reference || '')}<div class="text-gray-400">Saldo: ${sellerCentralMoney(entry.balanceAfterCents ?? balances.get(entry.id))}</div></td>
            </tr>`).join('') : '<tr><td colspan="5" class="py-5 text-center text-gray-400">O extrato aparecerá quando houver movimentações.</td></tr>';
    }
    const withdrawalsBody = document.getElementById('sellerWithdrawalsTableBody');
    if (withdrawalsBody) {
        const withdrawals = data.withdrawals || [];
        withdrawalsBody.innerHTML = withdrawals.length ? withdrawals.map(withdrawal => `
            <tr class="border-b border-gray-100">
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralDate(withdrawal.createdAt))}</td>
                <td class="py-2 px-2">${sellerCentralMoney(withdrawal.amountCents)}</td>
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralLabel(withdrawal.status))}</td>
                <td class="py-2 px-2">${sellerCentralEscape(withdrawal.transactionId || withdrawal.resolutionNote || '—')}</td>
            </tr>`).join('') : '<tr><td colspan="4" class="py-5 text-center text-gray-400">Nenhuma solicitação de saque.</td></tr>';
    }
}

function renderSellerAdminPanel() {
    const data = sellerCentralState.admin;
    if (!data) return;
    const sellers = data.sellers || [];
    const orders = data.orders || [];
    const commissions = data.commissions || [];
    const withdrawals = data.withdrawals || [];
    const sellerNames = new Map(sellers.map(seller => [seller.uid, seller.name || seller.email || seller.uid]));
    const paid = orders.filter(order => order.paymentStatus === 'paid');
    const pending = orders.filter(order => ['pending', 'creating'].includes(order.paymentStatus));
    const pendingManualEnrollments = orders.filter(order =>
        order.fulfillment === 'manual' && order.paymentStatus === 'paid' && order.enrollmentStatus !== 'completed').length;
    const pendingCommission = commissions.filter(item => item.status === 'pending')
        .reduce((sum, item) => sum + (Number(item.amountCents) || 0), 0);
    const availableCommission = sellers.reduce((sum, seller) =>
        sum + (Number(seller.wallet?.availableCents) || 0), 0);
    const unpaidWithdrawalCount = withdrawals.filter(item => ['requested', 'in_review', 'approved'].includes(item.status)).length;
    const paidWithdrawals = withdrawals.filter(item => item.status === 'paid')
        .reduce((sum, item) => sum + (Number(item.amountCents) || 0), 0);
    const totalRefundDebt = sellers.reduce((sum, seller) =>
        sum + (Number(seller.wallet?.refundDebtCents) || 0), 0);
    document.getElementById('sellerAdminPaidCount').textContent = String(paid.length);
    document.getElementById('sellerAdminPendingCount').textContent = String(pending.length);
    document.getElementById('sellerAdminPendingCommission').textContent = sellerCentralMoney(pendingCommission);
    document.getElementById('sellerAdminRevenue').textContent =
        sellerCentralMoney(paid.reduce((sum, order) => sum + (Number(order.amountCents) || 0), 0));
    document.getElementById('sellerAdminAvailableCommission').textContent = sellerCentralMoney(availableCommission);
    document.getElementById('sellerAdminWithdrawalCount').textContent = String(unpaidWithdrawalCount);
    document.getElementById('sellerAdminPaidWithdrawals').textContent = sellerCentralMoney(paidWithdrawals);
    document.getElementById('sellerAdminManualEnrollmentCount').textContent = String(pendingManualEnrollments);
    document.getElementById('sellerAdminRefundDebt').textContent = sellerCentralMoney(totalRefundDebt);
    const userSelect = document.getElementById('sellerAdminSellerFilter');
    const selectedSeller = userSelect?.value || '';
    if (userSelect) {
        userSelect.innerHTML = '<option value="">Todos os vendedores</option>' + sellers.map(seller =>
            `<option value="${sellerCentralEscape(seller.uid)}">${sellerCentralEscape(seller.name)} (${sellerCentralEscape(seller.email)})</option>`
        ).join('');
        if (sellers.some(seller => seller.uid === selectedSeller)) userSelect.value = selectedSeller;
    }
    const eventSelect = document.getElementById('sellerAdminEventFilter');
    const selectedEvent = eventSelect?.value || '';
    const events = [...new Map(orders.flatMap(order => sellerOrderItems(order)
        .filter(item => item.eventId)
        .map(item => [item.eventId, { id: item.eventId, name: item.eventName }]))).values()];
    if (eventSelect) {
        eventSelect.innerHTML = '<option value="">Todos os eventos</option>' + events.map(event =>
            `<option value="${sellerCentralEscape(event.id)}">${sellerCentralEscape(event.name)}</option>`
        ).join('');
        if (events.some(event => event.id === selectedEvent)) eventSelect.value = selectedEvent;
    }
    const sellerPerformance = new Map();
    for (const order of paid) {
        const current = sellerPerformance.get(order.sellerUid) || { count: 0, revenue: 0 };
        current.count += 1;
        current.revenue += Number(order.amountCents) || 0;
        sellerPerformance.set(order.sellerUid, current);
    }
    const commissionPerformance = new Map();
    for (const commission of commissions) {
        const current = commissionPerformance.get(commission.sellerUid) || { pending: 0 };
        if (commission.status === 'pending') current.pending += Number(commission.amountCents) || 0;
        commissionPerformance.set(commission.sellerUid, current);
    }
    const usersBody = document.getElementById('sellerAdminUsersTableBody');
    if (usersBody) {
        usersBody.innerHTML = sellers.length ? sellers.map(seller => `
            <tr class="border-b border-gray-100" data-seller-row="${sellerCentralEscape(seller.uid)}">
                <td class="py-2 px-2">${sellerCentralEscape(seller.name)}<div class="text-gray-400">${sellerCentralEscape(seller.email)}</div></td>
                <td class="py-2 px-2"><input data-active type="checkbox" ${seller.profile?.active === true ? 'checked' : ''} aria-label="Vendedor ativo"></td>
                <td class="py-2 px-2"><input data-rate type="number" min="0" max="100" step="0.1" value="${Number(seller.profile?.commissionRate ?? 25)}" class="w-20 rounded border border-gray-300 px-2 py-1" aria-label="Percentual de comissão"></td>
                <td class="py-2 px-2">${sellerPerformance.get(seller.uid)?.count || 0}</td>
                <td class="py-2 px-2">${sellerCentralMoney(sellerPerformance.get(seller.uid)?.revenue || 0)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(commissionPerformance.get(seller.uid)?.pending || 0)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(seller.wallet?.availableCents)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(seller.wallet?.processingCents)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(seller.wallet?.paidCents)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(seller.wallet?.refundDebtCents)}</td>
                <td class="py-2 px-2"><button type="button" onclick="saveSellerCentralProfile(this)" class="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white">Salvar</button></td>
            </tr>`).join('') : '<tr><td colspan="11" class="py-5 text-center text-gray-400">Nenhum usuário com cargo Vendedor.</td></tr>';
    }
    const filteredOrders = getFilteredSellerAdminOrders();
    const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / sellerAdminOrdersPageSize));
    sellerAdminOrdersPage = Math.min(sellerAdminOrdersPage, totalOrderPages);
    const orderStartIndex = (sellerAdminOrdersPage - 1) * sellerAdminOrdersPageSize;
    const visibleOrders = filteredOrders.slice(orderStartIndex, orderStartIndex + sellerAdminOrdersPageSize);
    const ordersBody = document.getElementById('sellerAdminOrdersTableBody');
    if (ordersBody) {
        ordersBody.innerHTML = filteredOrders.length ? visibleOrders.map(order => {
            const commission = commissions.find(item => item.orderId === order.id);
            const commissionStatus = commission?.status || 'none';
            const sellerUid = String(order.sellerUid || '');
            const sellerDisplayName = sellerNames.get(sellerUid) || sellerUid || '—';
            const sellerDisplay = sellerDisplayName === sellerUid && sellerUid
                ? `<span title="ID completo: ${sellerCentralEscape(sellerUid)}">ID ${sellerCentralEscape(sellerUid.slice(0, 8))}…</span>`
                : sellerCentralEscape(sellerDisplayName);
            const commissionDetails = commission
                ? `<span class="block font-semibold text-gray-800">${sellerCentralMoney(commission.amountCents)}</span>
                    <span class="block text-[10px] text-gray-500">${Number(commission.rate) || 0}%</span>
                    <span class="mt-1 inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">${sellerCentralEscape(sellerCentralLabel(commissionStatus))}</span>`
                : '<span class="text-gray-400">Sem comissão</span>';
            const paymentStatus = sellerCentralEscape(sellerCentralLabel(order.paymentStatus));
            const paymentTone = order.paymentStatus === 'paid'
                ? 'bg-emerald-50 text-emerald-700'
                : ['pending', 'creating'].includes(order.paymentStatus)
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-gray-100 text-gray-600';
            const enrollmentStatus = order.fulfillment === 'manual'
                ? (order.enrollmentStatus === 'completed'
                    ? '<span class="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Concluída</span>'
                    : order.paymentStatus === 'paid'
                        ? `<button type="button" onclick="completeSellerManualEnrollment('${sellerCentralEscape(order.id)}')" class="rounded-lg bg-orange-50 px-2 py-1 font-semibold text-orange-800 hover:bg-orange-100">Concluir inscrição</button>`
                        : '<span class="text-gray-500">Aguardando pagamento</span>')
                : '<span class="inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">Reserva automática</span>';
            return `<tr class="border-b border-gray-100 align-top hover:bg-gray-50/70">
                <td class="py-3 px-2 text-gray-600">${sellerCentralEscape(sellerCentralDate(order.createdAt))}</td>
                <td class="break-words py-3 px-2 font-medium text-gray-700">${sellerDisplay}</td>
                <td class="break-words py-3 px-2"><span class="block font-medium text-gray-800">${sellerCentralEscape(order.customerName || '—')}</span><span class="mt-0.5 block break-all text-[10px] text-gray-500">${sellerCentralEscape(order.customerEmail || '')}</span></td>
                <td class="py-3 px-2">${sellerAdminOrderItemsHtml(order)}</td>
                <td class="py-3 px-2 font-semibold text-gray-800">${sellerCentralMoney(order.amountCents)}</td>
                <td class="py-3 px-2">${commissionDetails}</td>
                <td class="py-3 px-2"><span class="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${paymentTone}">${paymentStatus}</span></td>
                <td class="py-3 px-2">${enrollmentStatus}</td>
            </tr>`;
        }).join('') : '<tr><td colspan="8" class="py-8 text-center text-gray-400">Nenhuma venda corresponde aos filtros.</td></tr>';
    }
    const ordersPagination = document.getElementById('sellerAdminOrdersPagination');
    if (ordersPagination) {
        const firstVisibleOrder = filteredOrders.length ? orderStartIndex + 1 : 0;
        const lastVisibleOrder = Math.min(orderStartIndex + sellerAdminOrdersPageSize, filteredOrders.length);
        ordersPagination.innerHTML = filteredOrders.length
            ? `<span>Mostrando ${firstVisibleOrder}–${lastVisibleOrder} de ${filteredOrders.length} venda${filteredOrders.length === 1 ? '' : 's'}</span>
                ${totalOrderPages > 1 ? `<div class="flex items-center gap-2">
                    <button type="button" onclick="changeSellerAdminOrdersPage(${sellerAdminOrdersPage - 1})" ${sellerAdminOrdersPage <= 1 ? 'disabled' : ''} class="rounded border border-gray-300 px-3 py-1.5 font-semibold enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50">Anterior</button>
                    <span>Página ${sellerAdminOrdersPage} de ${totalOrderPages}</span>
                    <button type="button" onclick="changeSellerAdminOrdersPage(${sellerAdminOrdersPage + 1})" ${sellerAdminOrdersPage >= totalOrderPages ? 'disabled' : ''} class="rounded border border-gray-300 px-3 py-1.5 font-semibold enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50">Próxima</button>
                </div>` : ''}`
            : '<span>Nenhuma venda para mostrar.</span>';
    }
    const withdrawalsBody = document.getElementById('sellerAdminWithdrawalsTableBody');
    if (withdrawalsBody) {
        const withdrawalFilter = document.getElementById('sellerAdminWithdrawalFilter')?.value || 'all';
        const visibleWithdrawals = withdrawals.filter(item => withdrawalFilter === 'all' || item.status === withdrawalFilter);
        withdrawalsBody.innerHTML = visibleWithdrawals.length ? [...visibleWithdrawals].map(withdrawal => `
            <tr class="border-b border-gray-100" data-withdrawal-row="${sellerCentralEscape(withdrawal.id)}">
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralDate(withdrawal.createdAt))}</td>
                <td class="py-2 px-2">${sellerCentralEscape(sellerNames.get(withdrawal.sellerUid) || withdrawal.sellerUid)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(withdrawal.amountCents)}</td>
                <td class="py-2 px-2 break-all">${sellerCentralEscape(withdrawal.pixKey)}<div class="text-xs text-gray-400">${sellerCentralEscape(sellerPixKeyTypeLabel(withdrawal.pixKeyType))}</div></td>
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralLabel(withdrawal.status))}${withdrawal.transactionId ? `<div class="text-gray-400">${sellerCentralEscape(withdrawal.transactionId)}</div>` : ''}</td>
                <td class="py-2 px-2"><div class="flex min-w-[230px] gap-1">
                    <select data-status class="min-w-24 rounded border border-gray-300 px-1 py-1" aria-label="Novo status do saque">
                        ${['in_review','approved','paid','rejected','cancelled'].map(status => `<option value="${status}" ${withdrawal.status === status ? 'selected' : ''}>${sellerCentralEscape(sellerCentralLabel(status))}</option>`).join('')}
                    </select>
                    <input data-transaction type="text" maxlength="160" placeholder="ID da transferência" class="w-28 rounded border border-gray-300 px-1 py-1" aria-label="Identificador da transferência">
                    <button type="button" onclick="saveSellerWithdrawal(this)" class="rounded bg-gray-800 px-2 py-1 text-white">Salvar</button>
                </div></td>
            </tr>`).join('') : '<tr><td colspan="6" class="py-5 text-center text-gray-400">Nenhum saque corresponde ao filtro.</td></tr>';
    }
    const reportBody = document.getElementById('sellerAdminEventReportBody');
    if (reportBody) {
        const byEvent = new Map();
        const commissionByOrder = new Map(commissions.map(commission => [commission.orderId, commission]));
        for (const order of orders.filter(item => item.paymentStatus === 'paid')) {
            const items = sellerOrderItems(order);
            const lineWeights = items.map(item => item.amountCents || item.unitPriceCents * item.quantity);
            const effectiveRevenue = Math.max(0, (Number(order.amountCents) || 0) - (Number(order.refundedCents) || 0));
            const lineRevenue = splitSellerOrderCents(effectiveRevenue, lineWeights);
            const commission = commissionByOrder.get(order.id);
            const lineCommissions = splitSellerOrderCents(Number(commission?.amountCents) || 0, lineWeights);
            const byOrderEvent = new Map();
            items.forEach((item, index) => {
                if (!item.eventId) return;
                const group = byOrderEvent.get(item.eventId) || {
                    name: item.eventName, revenue: 0, commissions: 0,
                };
                group.revenue += lineRevenue[index] || 0;
                group.commissions += lineCommissions[index] || 0;
                byOrderEvent.set(item.eventId, group);
            });
            for (const [eventId, orderEvent] of byOrderEvent) {
                const group = byEvent.get(eventId) || {
                    name: orderEvent.name, sellers: new Set(), count: 0, revenue: 0, commissions: 0,
                };
                group.sellers.add(order.sellerUid);
                group.count += 1;
                group.revenue += orderEvent.revenue;
                group.commissions += orderEvent.commissions;
                byEvent.set(eventId, group);
            }
        }
        const rows = [...byEvent.values()];
        reportBody.innerHTML = rows.length ? rows.map(group => `
            <tr class="border-b border-gray-100">
                <td class="py-2 px-2">${sellerCentralEscape(group.name)}</td>
                <td class="py-2 px-2">${group.sellers.size}</td>
                <td class="py-2 px-2">${group.count}</td>
                <td class="py-2 px-2">${sellerCentralMoney(group.revenue)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(group.commissions)}</td>
                <td class="py-2 px-2">${sellerCentralMoney(group.revenue - group.commissions)}</td>
            </tr>`).join('') : '<tr><td colspan="6" class="py-5 text-center text-gray-400">Ainda não há vendas pagas por evento.</td></tr>';
    }
    const ledgerBody = document.getElementById('sellerAdminLedgerTableBody');
    if (ledgerBody) {
        const ledger = data.ledger || [];
        ledgerBody.innerHTML = ledger.length ? ledger.map(entry => `
            <tr class="border-b border-gray-100">
                <td class="py-2 px-2">${sellerCentralEscape(sellerCentralDate(entry.createdAt))}</td>
                <td class="py-2 px-2">${sellerCentralEscape(sellerNames.get(entry.sellerUid) || entry.sellerUid)}</td>
                <td class="py-2 px-2">${sellerCentralEscape(entry.description || entry.type)}</td>
                <td class="py-2 px-2 text-emerald-700">${entry.creditCents ? sellerCentralMoney(entry.creditCents) : '—'}</td>
                <td class="py-2 px-2 text-rose-700">${entry.debitCents ? sellerCentralMoney(entry.debitCents) : '—'}</td>
                <td class="py-2 px-2">${sellerCentralEscape(entry.reference || '')}</td>
                <td class="py-2 px-2">${sellerCentralEscape(entry.actorUid || '')}</td>
            </tr>`).join('') : '<tr><td colspan="7" class="py-5 text-center text-gray-400">Nenhuma movimentação registrada.</td></tr>';
    }
}

window.renderSellerCentral = function() {
    if (sellerCentralState.mode === 'seller') renderSellerSelfPanel();
    if (sellerCentralState.mode === 'admin') renderSellerAdminPanel();
};

window.openSellerOrderPix = function(reference) {
    const order = sellerCentralState.self?.orders?.find(item => item.id === reference);
    if (!order?.qrCode) return sellerCentralNotice('O código Pix desta venda não está mais disponível.', 'error');
    renderSellerPix({
        reference: order.id, eventName: order.eventName, quantity: order.quantity, amountCents: order.amountCents,
        items: order.items || [],
        qrCode: order.qrCode, qrCodeBase64: order.qrCodeBase64, expiresAt: order.pixExpiresAt,
        paymentStatus: order.paymentStatus,
    });
};

window.copySellerOrderAccess = async function(orderId, button) {
    const order = sellerCentralState.self?.orders?.find(item => item.id === orderId);
    if (!order || order.paymentStatus !== 'paid' || order.fulfillment !== 'booking') {
        return sellerCentralNotice('O link só pode ser copiado após a aprovação do pagamento.', 'info');
    }
    const originalLabel = button?.textContent || 'Copiar link ID/senha';
    if (button) {
        button.disabled = true;
        button.textContent = 'Buscando links…';
    }
    try {
        const result = await sellerCentralRequest('seller-order-access', { orderId });
        const access = Array.isArray(result.access) ? result.access : [];
        const available = access.filter(item => item.status === 'available' && item.url);
        if (!available.length) {
            const messages = {
                not_configured: 'O link deste evento e horário ainda não foi cadastrado pela organização.',
                inactive: 'O link deste evento e horário está desativado no momento.',
                expired: 'O prazo de acesso desta reserva expirou.',
                needs_review: 'Esta reserva precisa de conferência da organização.',
            };
            const blocked = access[0];
            return sellerCentralNotice(
                blocked ? `${blocked.eventName || 'Evento'}: ${messages[blocked.status] || 'O link não está disponível.'}`
                    : 'Nenhum link de sala foi encontrado para esta venda.',
                'info',
            );
        }
        const text = available.map(item => [
            `Evento: ${item.eventName || 'Evento'}${item.category ? ` · ${item.category}` : ''}`,
            `Data: ${sellerAccessDateLabel(item.eventDate)} · Horário: ${item.schedule || '—'}`,
            `Link de ID e senha: ${item.url}`,
        ].join('\n')).join('\n\n');
        await copySellerText(text);
        const missingCount = access.length - available.length;
        sellerCentralNotice(
            missingCount
                ? `${available.length} link(s) copiado(s). ${missingCount} horário(s) não têm link disponível.`
                : 'Link(s) de ID e senha copiado(s). Já pode enviar ao cliente.',
            missingCount ? 'info' : 'success',
        );
    } catch (error) {
        sellerCentralNotice(error.message || 'Não foi possível copiar os links desta venda.', 'error');
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = originalLabel;
        }
    }
};

window.saveSellerCentralProfile = async function(button) {
    const row = button?.closest('[data-seller-row]');
    if (!row) return;
    button.disabled = true;
    try {
        await sellerCentralRequest('admin-configure-seller', {
            sellerUid: row.dataset.sellerRow,
            active: row.querySelector('[data-active]')?.checked === true,
            commissionRate: Number(row.querySelector('[data-rate]')?.value),
        });
        sellerCentralNotice('Configuração do vendedor salva e registrada no histórico.', 'success');
        await loadSellerCentral();
    } catch (error) {
        sellerCentralNotice(error.message, 'error');
    } finally {
        button.disabled = false;
    }
};

window.completeSellerManualEnrollment = async function(orderId) {
    if (!confirm('A inscrição manual deste cliente já foi concluída?')) return;
    try {
        await sellerCentralRequest('admin-complete-manual-enrollment', { orderId });
        sellerCentralNotice('Inscrição manual marcada como concluída.', 'success');
        await loadSellerCentral();
    } catch (error) {
        sellerCentralNotice(error.message, 'error');
    }
};

window.saveSellerWithdrawal = async function(button) {
    const row = button?.closest('[data-withdrawal-row]');
    if (!row) return;
    const status = row.querySelector('[data-status]')?.value || '';
    const transactionId = row.querySelector('[data-transaction]')?.value?.trim() || '';
    if (status === 'paid' && !transactionId) {
        sellerCentralNotice('Informe o identificador da transferência Pix para registrar o pagamento.', 'error');
        return;
    }
    if (!confirm(`Alterar o saque para “${sellerCentralLabel(status)}”?`)) return;
    button.disabled = true;
    try {
        await sellerCentralRequest('admin-update-withdrawal', {
            withdrawalId: row.dataset.withdrawalRow,
            status,
            transactionId,
        });
        sellerCentralNotice('Status do saque atualizado.', 'success');
        await loadSellerCentral();
    } catch (error) {
        sellerCentralNotice(error.message, 'error');
    } finally {
        button.disabled = false;
    }
};

async function bindSellerCentralForms() {
    const orderForm = document.getElementById('sellerOrderForm');
    const itemContainer = document.getElementById('sellerOrderItems');
    const addItemButton = document.getElementById('sellerAddOrderItem');
    if (orderForm) startSellerHourExpiryWatcher();
    if (itemContainer && !itemContainer.dataset.bound) {
        itemContainer.dataset.bound = 'true';
        if (!sellerOrderItemElements().length) addSellerOrderItem();
        itemContainer.addEventListener('click', event => {
            const chooseLogoButton = event.target.closest('[data-seller-logo-choose]');
            if (chooseLogoButton) {
                event.preventDefault();
                chooseLogoButton.closest('[data-order-item]')?.querySelector('[data-seller-spec-logo-file]')?.click();
                return;
            }
            const removeButton = event.target.closest('[data-remove-order-item]');
            if (removeButton) {
                const rows = sellerOrderItemElements();
                if (rows.length <= 1) return;
                const row = removeButton.closest('[data-order-item]');
                if (row) clearSellerSpecLogoFile(row);
                row?.remove();
                updateSellerOrderItemControls();
                updateSellerOrderSummary();
                void atualizarLetrasSpecVendedor();
                return;
            }
            const hourButton = event.target.closest('[data-field="hour"]');
            if (hourButton) {
                const selected = hourButton.getAttribute('aria-pressed') === 'true';
                hourButton.setAttribute('aria-pressed', String(!selected));
                hourButton.className = sellerHourButtonClasses(!selected);
                updateSellerOrderSummary();
                void atualizarLetrasSpecVendedor();
                return;
            }
            const specChoiceButton = event.target.closest('[data-seller-spec-choice]');
            if (specChoiceButton) {
                const opcao = String(specChoiceButton.dataset.sellerSpecChoice || '').trim();
                if (vendedorTemOpcaoSpecDisponivel(opcao)) {
                    sellerOpcaoSpecSelecionada = opcao;
                    renderizarSelecaoSpecVendedor();
                }
                return;
            }
            if (event.target.closest('[data-seller-spec-letter-refresh]')) {
                void atualizarLetrasSpecVendedor();
            }
        });
        itemContainer.addEventListener('change', event => {
            const row = event.target.closest('[data-order-item]');
            if (!row) return;
            if (event.target.matches('[data-seller-spec-logo-file]')) {
                setSellerSpecLogoFile(row, event.target.files?.[0]);
            } else if (event.target.matches('[data-field="eventId"]')) {
                updateSellerItemCategoryOptions(row);
                void loadSellerAvailableHours(row);
            } else if (event.target.matches('[data-field="date"], [data-field="quantity"]')) {
                void loadSellerAvailableHours(row);
                if (event.target.matches('[data-field="date"]')) {
                    void atualizarLetrasSpecVendedor();
                }
            }
            updateSellerOrderSummary();
        });
        itemContainer.addEventListener('dragover', event => {
            const dropzone = event.target.closest('[data-seller-logo-dropzone]');
            if (!dropzone) return;
            event.preventDefault();
            dropzone.classList.add('border-teal-600', 'bg-teal-50');
        });
        itemContainer.addEventListener('dragleave', event => {
            const dropzone = event.target.closest('[data-seller-logo-dropzone]');
            if (dropzone && !dropzone.contains(event.relatedTarget)) {
                dropzone.classList.remove('border-teal-600', 'bg-teal-50');
            }
        });
        itemContainer.addEventListener('drop', event => {
            const dropzone = event.target.closest('[data-seller-logo-dropzone]');
            if (!dropzone) return;
            event.preventDefault();
            dropzone.classList.remove('border-teal-600', 'bg-teal-50');
            const file = Array.from(event.dataTransfer?.files || [])
                .find(candidate => /^image\/(png|jpeg|webp)$/i.test(candidate.type || ''));
            if (!file) {
                sellerCentralNotice('Arraste uma logo em PNG, JPG ou WebP.', 'error');
                return;
            }
            setSellerSpecLogoFile(dropzone.closest('[data-order-item]'), file);
        });
        itemContainer.addEventListener('input', event => {
            if (event.target.matches('[data-field="quantity"]')) updateSellerOrderSummary();
        });
    }
    if (addItemButton && !addItemButton.dataset.bound) {
        addItemButton.dataset.bound = 'true';
        addItemButton.addEventListener('click', event => {
            event.preventDefault();
            try {
                addSellerOrderItem({ focusNewItem: true });
            } catch (error) {
                console.error('[Seller Central] Falha ao adicionar item à cobrança.', error);
                sellerCentralNotice('Não foi possível adicionar outro evento ou horário. Atualize a página e tente novamente.', 'error');
            }
        });
    }
    if (orderForm && !orderForm.dataset.bound) {
        orderForm.dataset.bound = 'true';
        orderForm.addEventListener('submit', async event => {
            event.preventDefault();
            const button = document.getElementById('sellerCreateOrderButton');
            button.disabled = true;
            button.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Gerando Pix...';
            try {
                const selectedItems = collectSellerOrderItems();
                const orderPayload = {
                    fulfillment: 'booking',
                    customerPhone: document.getElementById('sellerCustomerPhone').value.trim(),
                    items: selectedItems.map(({ sellerLogoFile, sellerLogoRowIndex, ...item }) => item),
                };
                const logoFingerprints = selectedItems.map(item => item.sellerLogoFile
                    ? [item.sellerLogoFile.name, item.sellerLogoFile.size, item.sellerLogoFile.lastModified, item.sellerLogoFile.type]
                    : null);
                const signature = JSON.stringify({ ...orderPayload, logoFingerprints });
                if (!window._sellerOrderIntent || window._sellerOrderIntent.signature !== signature) {
                    window._sellerOrderIntent = {
                        signature,
                        requestId: window.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 15)}`,
                    };
                }
                const items = await prepareSellerOrderItemsForSubmission(
                    selectedItems,
                    window._sellerOrderIntent.requestId,
                );
                const result = await sellerCentralRequest('create-order', {
                    ...orderPayload,
                    items,
                    requestId: window._sellerOrderIntent.requestId,
                });
                window._sellerOrderIntent = null;
                if (result.paymentStatus === 'paid') {
                    document.getElementById('sellerPixPanel')?.classList.add('hidden');
                    sellerCentralNotice('Esta ordem já está paga. Nenhuma nova cobrança foi criada.', 'success');
                } else {
                    renderSellerPix(result);
                    sellerCentralNotice('Venda criada. Envie o QR Code ou o código Pix ao cliente; a comissão só será lançada após confirmação do Mercado Pago.', 'success');
                }
                await loadSellerCentral();
                void atualizarLetrasSpecVendedor();
            } catch (error) {
                sellerCentralNotice(error.message, 'error');
            } finally {
                button.disabled = false;
                button.textContent = 'Gerar Pix e abrir pedido';
            }
        });
    }
    const withdrawalForm = document.getElementById('sellerWithdrawalForm');
    if (withdrawalForm && !withdrawalForm.dataset.bound) {
        withdrawalForm.dataset.bound = 'true';
        withdrawalForm.addEventListener('submit', async event => {
            event.preventDefault();
            const button = withdrawalForm.querySelector('button[type="submit"]');
            button.disabled = true;
            try {
                const amount = Number(document.getElementById('sellerWithdrawalAmount').value);
                const result = await sellerCentralRequest('request-withdrawal', {
                    amount,
                    pixKey: document.getElementById('sellerPixKey').value.trim(),
                    pixKeyType: document.getElementById('sellerPixKeyType').value,
                });
                document.getElementById('sellerWithdrawalAmount').value = '';
                sellerCentralNotice('Solicitação registrada. O valor está reservado enquanto a organização analisa o saque.', 'success');
                await loadSellerCentral();
            } catch (error) {
                sellerCentralNotice(error.message, 'error');
            } finally {
                button.disabled = false;
            }
        });
    }
};

async function loadSellerCentral() {
    const role = String(window.adminRoleLower || '').toLowerCase();
    const selfPanel = document.getElementById('sellerSelfPanel');
    const adminPanel = document.getElementById('sellerAdminPanel');
    if (role === 'vendedor') {
        sellerCentralState.mode = 'seller';
        selfPanel?.classList.add('hidden');
        if (window._sellerTrainingComplete !== true) {
            const training = await sellerCentralRequest('seller-training-status');
            await renderSellerTraining(training);
            if (!training.isComplete) {
                sellerCentralNotice('Conclua todas as aulas e aceite o regulamento na seção Treinamento para liberar as operações.', 'info');
                return;
            }
        }
        window._sellerTrainingComplete = true;
        window._sellerTrainingInitialRoute = false;
        selfPanel?.classList.remove('hidden');
        adminPanel?.classList.add('hidden');
        await bindSellerCentralForms();
        await loadSellerEvents();
        try {
            sellerCentralState.self = await sellerCentralDashboardRequest();
            if (error.code === 'seller_training_required') {
                window._sellerTrainingComplete = false;
                await loadSellerTraining({ allowInitialRedirect: false });
                sellerCentralNotice('Conclua todas as aulas e aceite o regulamento na seção Treinamento para liberar as operações.', 'info');
                const trainingLink = document.querySelector('.sidebar-link[onclick*="sectionSellerTraining"]');
                window.adminNav('financeiro', 'sectionSellerTraining', trainingLink);
                return;
            }
        } catch (error) {
            const accessNotice = document.getElementById('sellerAccessNotice');
            if (accessNotice) {
                accessNotice.textContent = error.message || 'Não foi possível verificar o acesso de vendedor.';
                accessNotice.classList.remove('hidden');
            }
            throw error;
        }
    } else if (['ceo', 'gerente'].includes(role)) {
        sellerCentralState.mode = 'admin';
        selfPanel?.classList.add('hidden');
        adminPanel?.classList.remove('hidden');
        sellerCentralState.admin = await sellerCentralRequest('admin-dashboard');
    } else {
        throw new Error('Seu cargo não tem acesso à Central de Vendedores.');
    }
    window.renderSellerCentral();
}

window.refreshSellerCentral = async function() {
    try {
        await loadSellerCentral();
        sellerCentralNotice('Dados atualizados.', 'success');
    } catch (error) {
        sellerCentralNotice(error.message, 'error');
    }
};

// ========== ADMIN PAGE LAZY LOADING ==========
// Cada menu carrega seus próprios dados sob demanda e reutiliza a leitura por 60s.
window._adminPages = { initialized: new Set(), pending: new Map(), loadedAt: new Map() };
window._adminSections = { initialized: new Set(), pending: new Map(), loadedAt: new Map() };
window._adminUsersSnapshot = null;

async function getAdminUsersSnapshot(uid) {
    const cached = window._adminUsersSnapshot;
    if (cached?.uid === uid && Date.now() - cached.loadedAt < 60000) return cached.snapshot;
    const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
    const snapshot = await getDocs(collection(window.firebaseDb, 'users'));
    if (window.firebaseAuth.currentUser?.uid === uid) {
        window._adminUsersSnapshot = { uid, snapshot, loadedAt: Date.now() };
    }
    return snapshot;
}

window.loadPageData = async function(page, requestedSectionId) {
    if (!window.firebaseDb || !window.firebaseAuth?.currentUser || !window.adminDataReady) return;
    const pageElement = document.getElementById('page-' + page);
    if (!pageElement || pageElement.classList.contains('hidden')) return;

    const sectionId = requestedSectionId
        || window._adminActiveSections?.[page]
        || (window._activeAdminPage === page ? window._activeAdminSection : null);
    if (!sectionId) return;
    if (window._activeAdminPage && window._activeAdminPage !== page) return;
    if (window._activeAdminSection && window._activeAdminSection !== sectionId) return;

    const role = (window.adminRoleLower || '').toLowerCase();
    const allowedSections = window._adminAllowedSections || [];
    if (sectionId === 'sectionAffiliatePanel') {
        if (role !== 'afiliado') return;
    } else if (!allowedSections.includes(sectionId)) {
        return;
    }

    if (sectionId !== 'sectionCouponUsage' && _couponUsageUnsubscribe) {
        stopCouponUsage();
    }
    const state = window._adminSections;
    if (state.pending.has(sectionId)) return state.pending.get(sectionId);
    if (state.initialized.has(sectionId) && Date.now() - state.loadedAt.get(sectionId) < 60000) {
        if (sectionId === 'sectionCouponUsage' && !_couponUsageUnsubscribe) await loadCouponUsage();
        return;
    }

    const uid = window.firebaseAuth.currentUser.uid;
    const request = (async () => {
        if (page === 'principal') {
            await window.loadPrincipalAdminData(sectionId);
        } else {
            switch (sectionId) {
                case 'sectionUsersManagement': {
                    const users = await getAdminUsersSnapshot(uid);
                    await loadUsersForTables(users);
                    await loadPermissionsUsers(users);
                    try { setupRoleGuards(); } catch (_) {}
                    break;
                }
                case 'sectionTokens': {
                    const users = await getAdminUsersSnapshot(uid);
                    await loadTokensUsers(users);
                    break;
                }
                case 'sectionAdminHistory':
                    await loadAdminHistory();
                    break;
                case 'sectionCoupons':
                    await loadCoupons();
                    break;
                case 'sectionCouponUsage':
                    setupCouponUsageFilters();
                    await loadCouponUsage();
                    break;
                case 'sectionAffiliates':
                case 'sectionAffiliateSales':
                    await loadAffiliates();
                    break;
                case 'sectionAffiliatePayouts':
                    await loadAffiliatePayouts();
                    break;
                case 'sectionSellerCentral':
                    await loadSellerCentral();
                case 'sectionSellerTraining':
                    await loadSellerTraining();
                    break;
                    break;
                case 'sectionPasseBooyah':
                    await loadPasseBooyahControls();
                    break;
                case 'sectionAffiliatePanel':
                    await loadAffiliatePanelData(uid);
                    break;
                case 'sectionHighlights':
                    await loadHighlights();
                    break;
                case 'sectionNews':
                    await loadNews();
                    break;
                case 'sectionProducts':
                    await loadProducts();
                    break;
                case 'sectionEvents':
                    await loadEventsPreview();
                case 'sectionRoomCreation':
                    await loadRoomCreationEvents();
                    break;
                    break;
                case 'sectionMarketReports':
                    if (typeof window.loadMarketReports === 'function') {
                        await window.loadMarketReports();
                    }
                    break;
                case 'sectionSchedules':
                    await window.loadDynamicEventsIntoBoard();
                    if (document.getElementById('boardDate')?.value
                        && document.getElementById('boardEventType')?.value
                        && typeof loadBoard === 'function') {
                        await loadBoard();
                    }
                    break;
                case 'sectionEventLinks':
                    if (typeof window.openEventLinksAdmin === 'function') {
                        await window.openEventLinksAdmin();
                    }
                    break;
                case 'sectionSpecLogos':
                    await import('./js/admin-spec-logos.mjs?v=modo-liga-spec-seller-letter-avatar-4')
                        .then(m => m.openSpecLogosAdmin())
                        .catch(error => {
                            console.error('[SPEC] Falha ao carregar as logos:', error);
                            const root = document.getElementById('specLogosRoot');
                            if (root) root.innerHTML = '<div class="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">Não foi possível abrir as logos do SPEC. Atualize a seção para tentar novamente.</div>';
                        });
                    break;
                case 'sectionFreefireScoring':
                    await import('./js/admin-freefire-scoring.mjs?v=matchresult-obs-multi-target-39')
                        .then(m => m.openFreefireScoringAdmin())
                        .catch(error => {
                            console.error('[Free Fire] Falha ao carregar o placar:', error);
                            const root = document.getElementById('freefireScoringRoot');
                            if (root) {
                                root.innerHTML = '<div class="ff-error" role="alert"><strong>Não foi possível abrir o placar.</strong><br><span data-freefire-error-detail></span><br><small>Atualize a seção para tentar novamente.</small></div>';
                                const detail = root.querySelector('[data-freefire-error-detail]');
                                if (detail) {
                                    const cause = error?.cause;
                                    const name = cause?.name || error?.name || 'Erro';
                                    const message = cause?.message || error?.message || String(error || 'Erro desconhecido');
                                    const stack = cause?.stack || error?.stack || '';
                                    detail.textContent = [
                                        `Etapa: ${error?.scoringStage || 'importação ou inicialização'}`,
                                        `${name}: ${message}`,
                                        ...stack.split('\n').slice(0, 3),
                                    ].join('\n');
                                }
                            }
                        });
                    break;
                case 'sectionRanking':
                    await import('./js/admin-freefire-scoring.mjs?v=matchresult-obs-multi-target-39')
                        .then(m => m.openFreefireRankingAdmin())
                        .catch(error => {
                            console.error('[Ranking] Falha ao carregar a seção:', error);
                            const status = document.getElementById('rankingLoadError');
                            if (status) {
                                status.hidden = false;
                                status.textContent = 'Não foi possível carregar o Ranking. Atualize a página e tente novamente.';
                            }
                        });
                    break;
                case 'sectionShirtOrders':
                    await loadShirtOrders();
                    break;
                case 'sectionTokenStats':
                    if (['ceo', 'socio'].includes(role)) {
                        await loadTokensData();
                        await carregarPedidosConfirmados();
                    }
                    await loadPending(['ceo', 'socio'].includes(role));
                    break;
                case 'sectionOrders':
                    await loadRecentOrders();
                    break;
                case 'sectionUsers':
                    await renderActiveUsers();
                    break;
                // Filtros, reset e formulários estáticos não precisam consultar o banco
                // até que o administrador execute uma ação.
            }
        }
    if (window.firebaseAuth.currentUser?.uid === uid) {
        state.initialized.add(sectionId);
        state.loadedAt.set(sectionId, Date.now());
        window._adminPages.initialized.add(page);
        window._adminPages.loadedAt.set(page, Date.now());
    }
    })();
    state.pending.set(sectionId, request);
    try { await request; }
    catch (error) {
        console.error('[Admin] Falha ao carregar a seção:', sectionId, error);
        showToast('error', 'Não foi possível carregar todos os dados. Abra esta seção novamente para tentar de novo.');
    } finally {
        if (state.pending.get(sectionId) === request) state.pending.delete(sectionId);
    }
};

// ===== LIMPEZA: remover inscrições sem horário válido =====
window.limparInscricoesSemHorario = async function() {
    if (!window.firebaseDb) { alert('Firebase não conectado.'); return; }
    const { collection, query, where, getDocs, deleteDoc, doc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');

    const hasDigit = (s) => /\d/.test(String(s ?? ''));

    // Usar a data do board se disponível, senão usar hoje (BR)
    const boardDateEl = document.getElementById('boardDate');
    const dateRef = boardDateEl?.value || window.BrasiliaTime.dateKey();

    // Buscar TODAS as inscrições da data selecionada e filtrar em JS
    const snap = await getDocs(
        query(collection(window.firebaseDb, 'registrations'), where('date', '==', dateRef))
    );

    const invalidos = [];
    snap.docs.forEach(d => {
        const f = d.data();
        if (!hasDigit(f.schedule)) {
            invalidos.push({ id: d.id, data: f });
        }
    });

    if (invalidos.length === 0) {
        alert(`Nenhuma inscrição sem horário válido encontrada para ${dateRef}.`);
        return;
    }

    const lista = invalidos.map(({ id, data: f }) =>
        `• ${f.teamName || f.email || id} | schedule: "${f.schedule ?? 'null'}" | status: ${f.status || '?'}`
    ).join('\n');

    const confirmar = confirm(`Encontradas ${invalidos.length} inscrição(ões) sem horário válido em ${dateRef}:\n\n${lista}\n\nDeseja deletar TODAS?`);
    if (!confirmar) return;

    let deletadas = 0;
    for (const { id } of invalidos) {
        try {
            await deleteDoc(doc(window.firebaseDb, 'registrations', id));
            deletadas++;
        } catch (e) {
            console.error('Erro ao deletar', id, e);
        }
    }
    alert(`✅ ${deletadas} inscrição(ões) removida(s) com sucesso.`);
    try { await loadBoard(); } catch(_) {}
};

// ===== UTILITÁRIO: APROVAR PEDIDO PRESO EM PENDING =====
// Uso no console do admin: markOrderPaid('email@cliente.com')
// Ou por ID do pedido: markOrderPaid(null, 'ORDER_ID')
window.markOrderPaid = async function(targetEmail, orderId = null) {
    if (!targetEmail && !orderId) { alert('Informe o e-mail do cliente ou o ID do pedido.'); return; }
    if (!window.firebaseDb) { alert('Firebase não conectado.'); return; }
    try {
        const { collection, query, where, getDocs, doc, updateDoc, serverTimestamp } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;

        let ordersToApprove = [];

        if (orderId) {
            // Buscar pelo ID direto
            const { getDoc } = await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
            const snap = await getDoc(doc(db, 'orders', orderId));
            if (snap.exists()) ordersToApprove.push({ id: snap.id, ...snap.data() });
        } else {
            // Buscar pedidos pending pelo e-mail do cliente
            const email = targetEmail.toLowerCase().trim();
            const q = query(collection(db, 'orders'),
                where('status', '==', 'pending'),
                where('buyerEmail', '==', email));
            const snap = await getDocs(q);
            if (snap.empty) {
                // Tenta pelo campo 'customer'
                const q2 = query(collection(db, 'orders'),
                    where('status', '==', 'pending'),
                    where('customer', '==', email));
                const snap2 = await getDocs(q2);
                snap2.forEach(d => ordersToApprove.push({ id: d.id, ...d.data() }));
            } else {
                snap.forEach(d => ordersToApprove.push({ id: d.id, ...d.data() }));
            }
        }

        if (ordersToApprove.length === 0) {
            alert('Nenhum pedido pendente encontrado para este cliente.');
            return;
        }

        const lista = ordersToApprove.map(o => `• ${o.id} | ${o.title || o.item || 'Produto'} | R$ ${o.amount || o.total || '?'}`).join('\n');
        const ok = confirm(`Aprovar ${ordersToApprove.length} pedido(s) como PAGO?\n\n${lista}`);
        if (!ok) return;

        let count = 0;
        for (const order of ordersToApprove) {
            await updateDoc(doc(db, 'orders', order.id), {
                status: 'paid',
                paidAt: serverTimestamp()
            });
            count++;
        }

        alert(`✅ ${count} pedido(s) marcado(s) como pago(s). O cliente já pode acessar em Minha Conta → Meus Produtos.`);
        console.log(`[markOrderPaid] ${count} pedido(s) aprovado(s).`, ordersToApprove.map(o => o.id));
    } catch (err) {
        console.error('[markOrderPaid] Erro:', err);
        alert('Erro: ' + (err.message || err));
    }
};

// ===== UTILITÁRIO: ZERAR HISTÓRICO DE VENDAS DE AFILIADO =====
window.zeroCouponUsageForEmail = async function(targetEmail) {
    if (!targetEmail) { alert('Informe o e-mail do afiliado.'); return; }
    if (!window.firebaseDb) { alert('Firebase não conectado.'); return; }
    const email = targetEmail.toLowerCase().trim();
    try {
        const { collection, query, where, getDocs, deleteDoc, doc } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;

        // 1. Achar o cupom do afiliado pelo e-mail
        let couponCode = null;
        const affSnap = await getDocs(collection(db, 'affiliates'));
        affSnap.forEach(d => {
            const data = d.data();
            if ((data.email || '').toLowerCase() === email) {
                couponCode = data.couponCode || data.code || null;
            }
        });
        if (!couponCode) {
            // Tenta na coleção coupons
            const coupSnap = await getDocs(collection(db, 'coupons'));
            coupSnap.forEach(d => {
                const data = d.data();
                if ((data.affiliateEmail || data.email || '').toLowerCase() === email) {
                    couponCode = d.id;
                }
            });
        }
        if (!couponCode) { alert(`Afiliado não encontrado para: ${email}`); return; }

        const ok = confirm(`Zerar TODOS os registros de vendas do cupom "${couponCode}" (${email})?\nEsta ação não pode ser desfeita.`);
        if (!ok) return;

        // 2. Deletar couponUsage pelo couponCode
        const q = query(collection(db, 'couponUsage'), where('couponCode', '==', couponCode));
        const snap = await getDocs(q);
        let count = 0;
        for (const d of snap.docs) {
            await deleteDoc(doc(db, 'couponUsage', d.id));
            count++;
        }
        // Tenta também pela versão em maiúsculas (alguns sistemas salvam assim)
        if (count === 0) {
            const q2 = query(collection(db, 'couponUsage'), where('couponCode', '==', couponCode.toUpperCase()));
            const snap2 = await getDocs(q2);
            for (const d of snap2.docs) {
                await deleteDoc(doc(db, 'couponUsage', d.id));
                count++;
            }
        }

        alert(`✅ ${count} registro(s) de vendas removido(s) para ${email} (cupom: ${couponCode}).`);
        console.log(`[zeroCouponUsageForEmail] ${count} docs deletados para ${email} / ${couponCode}`);
    } catch (err) {
        console.error('[zeroCouponUsageForEmail] Erro:', err);
        alert('Erro: ' + (err.message || err));
    }
};

// Utilitário: corrigir slot de um time específico
// Uso no console: await fixTeamSlot('X GOD', 'xtreino-tokens', '2026-05-26', 9)
window.fixTeamSlot = async function(teamName, eventType, date, newSlot) {
    if (!window.firebaseDb) { alert('Firebase não conectado.'); return; }
    try {
        const { collection, query, where, getDocs, doc, updateDoc } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;
        const q = query(
            collection(db, 'registrations'),
            where('teamName', '==', teamName),
            where('eventType', '==', eventType),
            where('date', '==', date)
        );
        const snap = await getDocs(q);
        if (snap.empty) { alert(`Nenhum registro encontrado para "${teamName}" em ${date}.`); return; }
        const newSlotDisplay = eventType === 'modo-liga'
            ? `Vaga ${String.fromCharCode(64 + newSlot)}`
            : `Vaga #${newSlot}`;
        let count = 0;
        for (const d of snap.docs) {
            await updateDoc(doc(db, 'registrations', d.id), {
                slot: newSlot,
                slotNumber: newSlot,
                slotDisplay: newSlotDisplay
            });
            count++;
            console.log(`[fixTeamSlot] Atualizado: ${d.id} → slot ${newSlot}`);
        }
        alert(`✅ ${count} registro(s) do time "${teamName}" atualizados para ${newSlotDisplay}.`);
    } catch (err) {
        console.error('[fixTeamSlot] Erro:', err);
        alert('Erro: ' + (err.message || err));
    }
};

// Utilitário: renumerar slots de um evento para uma data específica (ou hoje)
// Uso: await repairDateSlots('xtreino-tokens', '2026-05-26')
// Ou para hoje: await repairDateSlots('xtreino-tokens')
window.repairDateSlots = async function(eventType, targetDate) {
    if (!window.firebaseDb) { alert('Firebase não conectado.'); return; }
    try {
        const { collection, query, where, getDocs, writeBatch, doc, setDoc } =
            await import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js');
        const db = window.firebaseDb;

        // Usar data de hoje em Brasília se não informada
        if (!targetDate) {
            const now = new Date(Date.now() - 3 * 60 * 60 * 1000);
            targetDate = now.toISOString().slice(0, 10);
        }

        const snap = await getDocs(query(
            collection(db, 'registrations'),
            where('eventType', '==', eventType),
            where('date', '==', targetDate)
        ));

        const validStatuses = new Set(['confirmed', 'paid', 'approved']);
        const docs = snap.docs.filter(d => validStatuses.has(d.data().status));

        if (docs.length === 0) {
            alert(`Nenhum registro encontrado para ${eventType} em ${targetDate}.`);
            return;
        }

        // Agrupar por horário
        const bySchedule = {};
        docs.forEach(d => {
            const r = d.data();
            const sched = r.schedule || '—';
            if (!bySchedule[sched]) bySchedule[sched] = [];
            bySchedule[sched].push({ id: d.id, data: r });
        });

        // Ordenar por slot crescente → createdAt como fallback (mesma lógica do repairEventSlots)
        Object.values(bySchedule).forEach(arr => {
            arr.sort((a, b) => {
                const sa = a.data.slot != null ? Number(a.data.slot) : (a.data.slotNumber != null ? Number(a.data.slotNumber) : null);
                const sb = b.data.slot != null ? Number(b.data.slot) : (b.data.slotNumber != null ? Number(b.data.slotNumber) : null);
                if (sa !== null && sb !== null) return sa - sb;
                if (sa !== null) return -1;
                if (sb !== null) return 1;
                return (a.data.createdAt?.seconds ?? 0) - (b.data.createdAt?.seconds ?? 0);
            });
        });

        // Deduplicar por nome de time dentro de cada horário (manter o mais antigo)
        Object.keys(bySchedule).forEach(sched => {
            const seenTeams = new Set();
            bySchedule[sched] = bySchedule[sched].filter(entry => {
                const key = (entry.data.teamName || '').toLowerCase().trim();
                if (seenTeams.has(key)) return false;
                seenTeams.add(key);
                return true;
            });
        });

        // Preencher apenas slots SEM número atribuído — slots ocupados NUNCA são alterados
        const batch = writeBatch(db);
        let updateCount = 0;
        const counterData = {};

        for (const [sched, regs] of Object.entries(bySchedule)) {
            let maxSlot = 0;
            const semSlot = [];
            regs.forEach(entry => {
                const s = entry.data.slot != null ? Number(entry.data.slot)
                        : (entry.data.slotNumber != null ? Number(entry.data.slotNumber) : null);
                if (s !== null && !isNaN(s) && s > 0) {
                    if (s > maxSlot) maxSlot = s;
                } else {
                    semSlot.push(entry);
                }
            });
            semSlot.sort((a, b) => (a.data.createdAt?.seconds ?? 0) - (b.data.createdAt?.seconds ?? 0));
            semSlot.forEach(entry => {
                maxSlot++;
                const newSlot = maxSlot;
                const newSlotDisplay = eventType === 'modo-liga'
                    ? `Vaga ${String.fromCharCode(64 + newSlot)}`
                    : `Vaga #${newSlot}`;
                batch.update(doc(db, 'registrations', entry.id), {
                    slot: newSlot,
                    slotNumber: newSlot,
                    slotDisplay: newSlotDisplay
                });
                updateCount++;
            });
            counterData[sched] = regs.length;
        }

        await batch.commit();

        // Sincronizar slotCounters
        try {
            await setDoc(doc(db, 'slotCounters', eventType), counterData, { merge: true });
        } catch(_) {}

        const resumo = Object.entries(bySchedule)
            .map(([s, r]) => `  ${s}: ${r.length} time(s)`)
            .join('\n');
        alert(`✅ ${updateCount} registro(s) corrigidos em ${targetDate}:\n${resumo}`);
        console.log(`[repairDateSlots] ${eventType} | ${targetDate} | ${updateCount} updates\n${resumo}`);
    } catch(err) {
        console.error('[repairDateSlots] Erro:', err);
        alert('Erro: ' + (err.message || err));
    }
};

