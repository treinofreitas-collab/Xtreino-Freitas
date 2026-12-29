import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const indexHtml = readFileSync(
  new URL('../../artifacts/xtreino/public/index.html', import.meta.url),
  'utf8',
);
const rankingHtml = readFileSync(
  new URL('../../artifacts/xtreino/public/ranking.html', import.meta.url),
  'utf8',
);
const marketHtml = readFileSync(
  new URL('../../artifacts/xtreino/public/mercado-da-bala/index.html', import.meta.url),
  'utf8',
);
const drawerScript = readFileSync(
  new URL('../../artifacts/xtreino/public/js/mobile-sidebar.js', import.meta.url),
  'utf8',
);
const mobileCss = readFileSync(
  new URL('../../artifacts/xtreino/public/mobile-sidebar.css', import.meta.url),
  'utf8',
);

function getDrawerLabels(html) {
  const drawerNav = html.match(/<nav class="mobile-drawer-links"[\s\S]*?<\/nav>/)?.[0] || '';
  return [...drawerNav.matchAll(/<(?:button|a)\b[\s\S]*?<\/(?:button|a)>/g)]
    .map(([entry]) => entry.replace(/&nbsp;/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

test('mobile drawer adds secondary links and keeps the existing bottom navigation', () => {
  assert.match(indexHtml, /id="mobileMenuToggle"[^>]*aria-controls="mobileSideMenu"/);
  assert.ok(indexHtml.indexOf('id="mobileMenuToggle"') > indexHtml.indexOf('id="accountBtnMobile"'));
  assert.match(indexHtml, /id="mobileSideMenu"[^>]*aria-modal="true"[^>]*aria-hidden="true" inert/);
  assert.match(indexHtml, /id="mobileDrawerBackdrop"/);
  assert.match(indexHtml, /js\/mobile-sidebar\.js\?v=mobile-sidebar-1/);
  assert.match(indexHtml, /data-mobile-drawer-tab="eventos"/);
  assert.match(indexHtml, /data-mobile-drawer-tab="loja"/);
  assert.match(indexHtml, /data-mobile-drawer-tab="sobre"/);
  assert.match(indexHtml, /data-mobile-drawer-tab="contato"/);
  assert.match(indexHtml, /href="ranking\.html"/);
  assert.match(indexHtml, /href="mercado-da-bala\/"/);
  assert.match(indexHtml, /<nav class="mobile-bottom-nav md:hidden">/);
  assert.match(indexHtml, /mobile-sidebar\.css\?v=mobile-side-menu-5/);
});

test('mobile drawer follows the requested destination order', () => {
  const labels = getDrawerLabels(indexHtml);
  assert.deepEqual(labels, [
    'EVENTOS: CAMPEONATOS, TREINOS E DIÁRIOS',
    'LOJA',
    'MERCADO DA BALA',
    'RANKING GERAL',
    'SOBRE NÓS',
    'CONTATO',
  ]);
});

test('profile avatar is desktop-only while mobile account access remains', () => {
  const avatarButton = indexHtml.match(/<button\b(?=[^>]*\bid="profileAvatarDesktop")[^>]*>/)?.[0] || '';
  const avatarClasses = avatarButton.match(/\bclass="([^"]*)"/)?.[1]?.split(/\s+/) || [];

  assert.ok(avatarButton, 'the desktop profile avatar button should exist');
  assert.ok(avatarClasses.includes('hidden'), 'the avatar should be hidden on mobile');
  assert.ok(avatarClasses.includes('md:flex'), 'the avatar should return at the desktop breakpoint');
  assert.match(indexHtml, /id="accountBtnMobile"[^>]*onclick="window\.location\.href='client\.html'/);
});

test('mobile drawer is available from ranking and Mercado da Bala pages', () => {
  for (const [page, scriptPath, cssPath] of [
    [rankingHtml, 'js/mobile-sidebar.js', 'mobile-sidebar.css'],
    [marketHtml, '../js/mobile-sidebar.js', '../mobile-sidebar.css'],
  ]) {
    assert.match(page, /id="mobileMenuToggle"[^>]*aria-controls="mobileSideMenu"/);
    assert.match(page, /id="mobileSideMenu"[^>]*aria-modal="true"[^>]*aria-hidden="true" inert/);
    assert.match(page, /id="mobileDrawerBackdrop"/);
    assert.ok(page.includes(scriptPath + '?v=mobile-sidebar-1'));
     assert.ok(page.includes(cssPath + '?v=mobile-side-menu-5'));

    const labels = getDrawerLabels(page);
    assert.deepEqual(labels, [
      'EVENTOS: CAMPEONATOS, TREINOS E DIÁRIOS',
      'LOJA',
      'MERCADO DA BALA',
      'RANKING GERAL',
      'SOBRE NÓS',
      'CONTATO',
    ]);
  }
  assert.match(rankingHtml, /href="index\.html\?tab=eventos"/);
  assert.match(rankingHtml, /href="mercado-da-bala\/"/);
  assert.match(marketHtml, /href="\.\.\/index\.html\?tab=eventos"/);
  assert.match(marketHtml, /href="\.\.\/ranking\.html"/);
});

test('mobile drawer has keyboard dismissal, focus containment, and mobile-only styling', () => {
  assert.match(drawerScript, /event\.key === 'Escape'/);
  assert.match(drawerScript, /event\.key !== 'Tab'/);
  assert.match(drawerScript, /aria-expanded/);
  assert.match(drawerScript, /mobile-drawer-open/);
  assert.match(mobileCss, /@media \(min-width: 768px\)[\s\S]*?\.mobile-side-drawer/);
  assert.match(mobileCss, /\.mobile-side-drawer\s*\{[\s\S]*?inset:\s*0 auto 0 0;[\s\S]*?transform:\s*translateX\(-104%\)/);
  assert.match(mobileCss, /@media \(max-width: 767px\)[\s\S]*?#profileAvatarDesktop,\s*#profileAvatarMobile\s*\{\s*display:\s*none\s*!important/);
  assert.match(mobileCss, /\.mobile-side-drawer\.is-open\s*\{[\s\S]*?transform:\s*translateX\(0\)/);
  assert.match(mobileCss, /\.mobile-drawer-header::before[\s\S]*?linear-gradient/);
  assert.match(mobileCss, /\.mobile-drawer-link\.is-active[\s\S]*?linear-gradient/);
  assert.match(mobileCss, /\.mobile-drawer-event-label small\s*\{[\s\S]*?font-size:\s*\.61rem/);
  assert.match(mobileCss, /@media \(max-width: 360px\)[\s\S]*?width: min\(94vw, 360px\)/);
});

test('mobile drawer opens, closes, keeps focus contained, and switches tabs', () => {
  const listeners = new Map();
  const makeNode = () => {
    const attributes = new Map();
    const classes = new Set();
    const nodeListeners = new Map();
    return {
      attributes,
      classes,
      nodeListeners,
      addEventListener(type, listener) { nodeListeners.set(type, listener); },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      removeAttribute(name) { attributes.delete(name); },
      focus() { fakeDocument.activeElement = this; },
      classList: {
        contains(name) { return classes.has(name); },
        toggle(name, force) {
          const shouldAdd = force === undefined ? !classes.has(name) : force;
          if (shouldAdd) classes.add(name);
          else classes.delete(name);
        },
      },
    };
  };

  const trigger = makeNode();
  const drawer = makeNode();
  const backdrop = makeNode();
  const closeButton = makeNode();
  const otherLink = makeNode();
  const bodyClasses = new Set();
  const fakeDocument = {
    activeElement: null,
    body: {
      classList: {
        toggle(name, force) {
          if (force) bodyClasses.add(name);
          else bodyClasses.delete(name);
        },
      },
    },
    getElementById(id) {
      return ({
        mobileMenuToggle: trigger,
        mobileSideMenu: drawer,
        mobileDrawerBackdrop: backdrop,
        mobileDrawerClose: closeButton,
      })[id] || null;
    },
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  drawer.querySelectorAll = () => [closeButton, otherLink];
  const calls = [];
  const fakeWindow = {
    innerWidth: 402,
    requestAnimationFrame(callback) { callback(); },
    addEventListener() {},
    switchMainTab(tabId) { calls.push(tabId); },
  };
  const context = vm.createContext({ document: fakeDocument, window: fakeWindow });
  vm.runInContext(drawerScript, context);

  trigger.nodeListeners.get('click')();
  assert.ok(drawer.classes.has('is-open'));
  assert.equal(trigger.attributes.get('aria-expanded'), 'true');
  assert.ok(bodyClasses.has('mobile-drawer-open'));
  assert.equal(fakeDocument.activeElement, closeButton);

  let prevented = false;
  listeners.get('keydown')({
    key: 'Tab',
    shiftKey: true,
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  assert.equal(fakeDocument.activeElement, otherLink);

  drawer.nodeListeners.get('click')({
    target: { closest: () => ({ dataset: { mobileDrawerTab: 'loja' } }) },
  });
  assert.equal(drawer.classes.has('is-open'), false);
  assert.equal(trigger.attributes.get('aria-expanded'), 'false');
  assert.equal(fakeDocument.activeElement, trigger);
  assert.deepEqual(calls, ['loja']);

  trigger.nodeListeners.get('click')();
  let escapePrevented = false;
  listeners.get('keydown')({
    key: 'Escape',
    preventDefault() { escapePrevented = true; },
  });
  assert.equal(escapePrevented, true);
  assert.equal(drawer.classes.has('is-open'), false);
});
