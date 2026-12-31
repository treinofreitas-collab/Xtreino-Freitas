import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../artifacts/xtreino/public/admin.js', import.meta.url), 'utf8');
const adminPageSource = readFileSync(new URL('../../artifacts/xtreino/public/admin.html', import.meta.url), 'utf8');
const sellerCentralSource = readFileSync(new URL('../../netlify/shared/seller-central.js', import.meta.url), 'utf8');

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
    assert.match(adminPageSource, /Pix Gerados[\s\S]*?id="sellerSalesCount"/);
    assert.match(adminPageSource, /Total de Pix Gerados[\s\S]*?id="sellerSalesVolume"/);
    assert.match(adminPageSource, /<th class="py-2 px-2">NOME DO TIME<\/th>/);
    assert.match(source, /sellerIsActive = profile\.active === true/);
    assert.match(source, /sellerOrderForm'\)\?\.classList\.toggle\('hidden', !sellerIsActive\)/);
    assert.match(source, /await loadSellerEvents\(\);[\s\S]*?sellerCentralDashboardRequest\(\)/);
    assert.match(source, /sellerAccessNotice[\s\S]*?Não foi possível verificar o acesso de vendedor/);
});

test('saque da Central exige R$ 30 e não pede liberação manual de comissão', () => {
    assert.match(adminPageSource, /id="sellerWithdrawalAmount"[^>]*min="30"/);
    assert.match(adminPageSource, /Saque mínimo: R\$ 30,00/);
    assert.doesNotMatch(source, /releaseSellerCommission|admin-release-commission/);
});

test('saque da Central pede e salva o tipo da chave Pix', () => {
    assert.match(adminPageSource, /id="sellerPixKeyType" required/);
    for (const [value, label] of [
        ['phone', 'Telefone'],
        ['cpf', 'CPF'],
        ['random', 'Chave aleatória'],
        ['email', 'E-mail'],
    ]) {
        assert.match(adminPageSource, new RegExp(`<option value="${value}">${label}<\\/option>`));
    }
    assert.match(source, /pixKeyType: document\.getElementById\('sellerPixKeyType'\)\.value/);
    assert.match(source, /sellerPixKeyTypeLabel\(withdrawal\.pixKeyType\)/);
    assert.match(sellerCentralSource, /new Set\(\["phone", "cpf", "random", "email"\]\)/);
    assert.match(sellerCentralSource, /pixKeyType,\s*status: "requested"/);
});

test('venda de vendedor agrupa itens em uma cobrança e consulta horários para cada um', () => {
    assert.doesNotMatch(adminPageSource, /sellerFulfillmentSelect|Como a inscrição será concluída/);
    assert.match(adminPageSource, /id="sellerTeamName"[^>]*autocomplete="organization"/);
    assert.match(adminPageSource, /id="sellerCustomerPhone"[^>]*required/);
    assert.match(adminPageSource, /id="sellerOrderItems"/);
    assert.match(adminPageSource, /id="sellerAddOrderItem"[^>]*type="button"/);
    assert.match(adminPageSource, /admin\.js\?v=affiliate-all-sales-summary-1-seller-hour-expiry-1/);
    assert.doesNotMatch(adminPageSource, /sellerCustomerEmail|sellerTeamNames|Jogador ou equipe por vaga/);
    assert.match(adminPageSource, /o e-mail cadastrado na conta do vendedor/);
    assert.match(source, /sellerCentralRequest\('seller-available-hours'/);
    assert.match(source, /fulfillment: 'booking'/);
    assert.match(source, /items: collectSellerOrderItems\(\)/);
    assert.match(source, /function collectSellerOrderItems\(\)/);
    assert.match(source, /function sellerOrderItemsHtml\(order\)/);
    assert.match(source, /if \(itemContainer && !itemContainer\.dataset\.bound\)[\s\S]*?addItemButton\.addEventListener\('click'/);
    assert.match(source, /addSellerOrderItem\(\{ focusNewItem: true \}\)/);
    assert.match(source, /<button type="button" data-field="hour" data-hour=/);
    assert.match(source, /hourButton\.setAttribute\('aria-pressed'/);
    assert.match(source, /grid max-h-28 gap-1[^>]*grid-template-columns: repeat\(auto-fill, minmax\(56px, 1fr\)\)/);
    assert.match(source, /whitespace-nowrap rounded-md border px-1 py-1 text-xs font-medium/);
    assert.match(source, /function sellerHourHasPassed\(/);
    assert.match(source, /timeZone: 'America\/Sao_Paulo'/);
    assert.match(source, /window\.setInterval\(expirePassedSellerHours, 5000\)/);
    assert.match(source, /hourNumber === 0 \? '00h' : `\$\{hourNumber\}h`/);
    assert.match(source, /async function sellerCentralDashboardRequest\(\)[\s\S]*?setTimeout\(resolve, 600\)[\s\S]*?sellerCentralRequest\('seller-dashboard'\)/);
    assert.match(source, /sellerCentralState\.self = await sellerCentralDashboardRequest\(\)/);
    assert.match(source, /selectedHours\.map\(hour => \(\{/);
    assert.match(adminPageSource, /A quantidade de vagas será aplicada a cada horário/);
    assert.match(adminPageSource, /id="sellerOrderSummary" role="status" aria-live="polite"/);
    assert.doesNotMatch(source, /sellerEventSelect|sellerBookingDate|sellerBookingHour|sellerQuantity/);
    assert.match(sellerCentralSource, /Array\.isArray\(body\.items\)/);
    assert.match(sellerCentralSource, /no máximo \$\{MAX_SELLER_QUANTITY\} vagas no total/);
    assert.match(sellerCentralSource, /Array\.from\(\{ length: 10 \}.*index \+ 14/s);
    assert.match(sellerCentralSource, /sellerSlotHasPassed\(date, hour, currentTime\)/);
    assert.match(sellerCentralSource, /já passou para esta data/);
    assert.match(sellerCentralSource, /payerEmail: validEmail\(user\.email \|\| profile\.email/);
});
