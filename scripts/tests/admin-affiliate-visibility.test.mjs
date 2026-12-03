import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../artifacts/xtreino/public/admin.js', import.meta.url), 'utf8');
const adminPageSource = readFileSync(new URL('../../artifacts/xtreino/public/admin.html', import.meta.url), 'utf8');

const sectionPages = {
    sectionKPIs: 'page-principal',
    sectionFilters: 'page-principal',
    sectionCharts: 'page-principal',
    sectionUsers: 'page-principal',
    sectionOrders: 'page-principal',
    sectionTokenStats: 'page-principal',
    sectionUsersManagement: 'page-usuarios',
    sectionAdminHistory: 'page-usuarios',
    sectionResetData: 'page-usuarios',
    sectionCoupons: 'page-financeiro',
    sectionCouponUsage: 'page-financeiro',
    sectionAffiliates: 'page-financeiro',
    sectionAffiliateSales: 'page-financeiro',
    sectionAffiliatePayouts: 'page-financeiro',
    sectionAffiliatePanel: 'page-financeiro',
    sectionSellerCentral: 'page-financeiro',
    sectionPasseBooyah: 'page-financeiro',
    sectionHighlights: 'page-conteudo',
    sectionNews: 'page-conteudo',
    sectionProducts: 'page-conteudo',
    sectionEvents: 'page-conteudo',
    sectionShirtOrders: 'page-conteudo',
    sectionMarketReports: 'page-conteudo',
    sectionSchedules: 'page-operacoes',
    sectionEventLinks: 'page-operacoes',
};

function mockElement(id, initiallyHidden = false) {
    const classes = new Set(initiallyHidden ? ['hidden'] : []);
    return {
        id,
        parentPageId: sectionPages[id] || null,
        hidden: false,
        style: {
            setProperty() {},
            removeProperty() {},
        },
        setAttribute() {},
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            contains: name => classes.has(name),
        },
        contains: child => child?.parentPageId === id,
        closest: () => null,
    };
}

function visibilityHarness() {
    const elements = new Map();
    const document = {
        documentElement: mockElement(),
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, mockElement(id, id === 'sectionAffiliatePanel'));
            return elements.get(id);
        },
        querySelectorAll: () => [],
    };
    const context = vm.createContext({
        document,
        window: { location: { hash: '' } },
        console: { error() {}, log() {} },
    });
    const start = source.indexOf('// ===== MATRIZ DE PERMISSÕES POR CARGO =====');
    const end = source.indexOf('// ===== SEÇÕES EDITÁVEIS POR CARGO =====', start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    vm.runInContext(source.slice(start, end), context);
    return { context, document };
}

test('a seção do afiliado não está liberada para cargos administrativos', () => {
    const { context } = visibilityHarness();
    for (const role of ['ceo', 'socio', 'gerente', 'vendedor', 'operador', 'admin']) {
        assert.ok(!context.window.ROLE_SECTIONS[role]?.includes('sectionAffiliatePanel'), `${role} não deve listar o painel`);
    }
});

test('somente o cargo afiliado vê o painel e continua sem as demais seções', () => {
    const { context, document } = visibilityHarness();
    context.controlSectionVisibility('ceo');
    assert.equal(document.getElementById('sectionAffiliatePanel').style.display, 'none');

    context.controlSectionVisibility('afiliado');
    assert.equal(document.getElementById('sectionAffiliatePanel').style.display, 'block');
    assert.equal(document.getElementById('sectionAffiliatePanel').classList.contains('hidden'), false);
    assert.equal(document.getElementById('sectionOrders').style.display, 'none');
});

test('Vendedor vê e edita somente a Central de Vendedores', () => {
    const { context, document } = visibilityHarness();
    context.controlSectionVisibility('vendedor');
    assert.deepEqual([...context.window.ROLE_SECTIONS.vendedor], ['sectionSellerCentral']);
    assert.equal(document.getElementById('sectionSellerCentral').style.display, '');
    for (const section of ['sectionUsers', 'sectionTokens', 'sectionCoupons', 'sectionAffiliates', 'sectionProducts']) {
        assert.equal(document.getElementById(section).style.display, 'none', `${section} deve ficar oculta`);
    }
    assert.match(source, /vendedor:\s*\['#sectionSellerCentral','#adminSidebarToggle','#btnRefreshRole','#btnLogout'\]/);
    assert.match(adminPageSource, /adminRoleLower[\s\S]*?=== 'vendedor'[\s\S]*?sectionId !== 'sectionSellerCentral'[\s\S]*?sectionId = 'sectionSellerCentral'/);
    assert.match(adminPageSource, /id="sellerSelfPanel" class="hidden"/);
    assert.match(adminPageSource, /id="sellerAccessNotice" class="[^"]*">[\s\S]*?Verificando a ativação/);
    assert.match(adminPageSource, /id="sellerOrderForm" class="hidden/);
    assert.match(source, /sellerIsActive = profile\.active === true/);
    assert.match(source, /sellerOrderForm'\)\?\.classList\.toggle\('hidden', !sellerIsActive\)/);
    assert.match(source, /void loadSellerEvents\(\);[\s\S]*?sellerCentralRequest\('seller-dashboard'\)/);
    assert.match(source, /sellerAccessNotice[\s\S]*?Não foi possível verificar o acesso de vendedor/);
});
