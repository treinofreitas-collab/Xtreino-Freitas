import assert from 'node:assert/strict';
import test from 'node:test';
import {
    collectCampSeason8BannerTeams,
    fitLogoWithinBox,
    isCampSeason8BannerEligible,
    isCampSeason8Event,
} from '../../artifacts/xtreino/public/js/camp-season-8-banner.mjs';

test('identifies Camp Season 8 from event labels and custom slugs', () => {
    assert.equal(isCampSeason8Event('CAMP FREITAS SEASON 8 - R$ 1.500'), true);
    assert.equal(isCampSeason8Event('camp-s8'), true);
    assert.equal(isCampSeason8Event('camp-season-8'), true);
    assert.equal(isCampSeason8Event('Camp Season 7'), false);
    assert.equal(isCampSeason8Event('Modo Liga'), false);
});

test('only offers the banner for a purchased upload on a confirmed Season 8 registration', () => {
    assert.equal(isCampSeason8BannerEligible({
        eventType: 'camp-freitas',
        title: 'CAMP FREITAS SEASON 8 - Slot 1',
        teamLogoUrl: 'https://storage.example/team.png',
        teamLogoUploadedAtPurchase: true,
    }), true);
    assert.equal(isCampSeason8BannerEligible({
        eventType: 'camp-freitas',
        title: 'Camp Season 8 - Slot 1',
        teamLogoUrl: 'https://storage.example/saved-team.png',
        teamLogoUploadedAtPurchase: false,
    }), false);
    assert.equal(isCampSeason8BannerEligible({
        eventType: 'camp-freitas',
        title: 'Camp Season 7 - Slot 1',
        teamLogoUrl: 'https://storage.example/team.png',
        teamLogoUploadedAtPurchase: true,
    }), false);
});

test('lists one banner per team and uploaded logo, even with repeated registrations', () => {
    const registrations = [
        { title: 'Camp Season 8', teamName: 'Team A', teamLogoUrl: 'https://storage.example/a.png', teamLogoUploadedAtPurchase: true },
        { title: 'Camp Season 8', teamName: 'Team A', teamLogoUrl: 'https://storage.example/a.png', teamLogoUploadedAtPurchase: true },
        { title: 'Camp Season 8', teamName: 'Team B', teamLogoUrl: 'https://storage.example/b.png', teamLogoUploadedAtPurchase: true },
        { title: 'Camp Season 8', teamName: 'Team C', teamLogoUrl: 'https://storage.example/c.png', teamLogoUploadedAtPurchase: false },
    ];
    assert.deepEqual(collectCampSeason8BannerTeams(registrations), [
        { teamName: 'Team A', logoUrl: 'https://storage.example/a.png' },
        { teamName: 'Team B', logoUrl: 'https://storage.example/b.png' },
    ]);
});

test('fits logos inside the banner frame without cropping or distortion', () => {
    assert.deepEqual(
        fitLogoWithinBox(1000, 500, { x: 10, y: 20, width: 400, height: 300 }),
        { x: 10, y: 70, width: 400, height: 200 },
    );
    assert.throws(
        () => fitLogoWithinBox(0, 500, { x: 0, y: 0, width: 400, height: 300 }),
        /dimensões da logo/i,
    );
});
