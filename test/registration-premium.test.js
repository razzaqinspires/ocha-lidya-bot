import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const project = path.resolve('.');

test('registration, Premium checkout, quota accounting, expiry, and legacy migration', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-registration-premium-'));
  const moduleUrl = rel => pathToFileURL(path.join(project, rel)).href;
  const script = `
    import assert from 'node:assert/strict';
    const config = await import(${JSON.stringify(moduleUrl('src/config.js'))});
    await config.loadConfig();
    const profiles = await import(${JSON.stringify(moduleUrl('src/ai/user-profiles.js'))});
    const premium = await import(${JSON.stringify(moduleUrl('src/premium/service.js'))});
    const premiumPolicy = await import(${JSON.stringify(moduleUrl('src/core/premium-command-policy.js'))});
    const vault = await import(${JSON.stringify(moduleUrl('src/ai/user-vault.js'))});
    const user = '6281234567890@s.whatsapp.net';
    assert.equal(await profiles.isUserRegistered(user), false);
    const registration = await profiles.registerUserProfile(user, 'Test User');
    assert.equal(registration.created, true);
    assert.ok(registration.profile.registeredAt);
    assert.equal(registration.profile.premium, false);
    assert.equal(await profiles.isUserRegistered(user), true);
    assert.equal((await profiles.registerUserProfile(user, 'Test User')).created, false);

    await premium.updatePremiumPlan('pratama', { price: 15000, featureTokens: 100, broadcastTokens: 5, websiteSlots: 1 }, 'test-owner');
    const created = await premium.createPremiumOrder({ userJid: user, planId: 'pratama', days: 30 });
    assert.equal(created.order.status, 'pending');
    assert.equal(created.order.amount, 15000);
    const reported = await premium.reportPremiumPayment(created.order.id, user, 'Transfer selesai');
    assert.equal(reported.status, 'payment_reported');
    const approved = await premium.approvePremiumOrder(created.order.id, 'test-owner');
    assert.equal(approved.order.status, 'approved');
    let status = await profiles.getPremiumStatus(user);
    assert.equal(status.active, true);
    assert.equal(status.tokens, 100);
    assert.equal(status.broadcastTokens, 5);
    assert.equal(status.websiteSlotsRemaining, 1);
    assert.equal((await premium.approvePremiumOrder(created.order.id, 'test-owner')).alreadyApproved, true);
    assert.equal((await profiles.getPremiumStatus(user)).tokens, 100);

    const policyUser = '6281333444555@s.whatsapp.net';
    await profiles.registerUserProfile(policyUser, 'Policy User');
    let gate = await premiumPolicy.authorizePremiumCommand({ plugin: { name: 'premium-test', premiumOnly: true }, userId: policyUser });
    assert.equal(gate.allowed, false);
    await profiles.grantPremiumEntitlement(policyUser, { planId: 'pratama', days: 30, tokens: 10, broadcastTokens: 0, websiteSlots: 1, actor: 'test-owner' });
    gate = await premiumPolicy.authorizePremiumCommand({ plugin: { name: 'premium-test', premiumOnly: true, premiumTokenCost: 3 }, userId: policyUser });
    assert.equal(gate.allowed, true);
    assert.equal(gate.cost, 3);
    assert.equal((await profiles.getPremiumStatus(policyUser)).tokens, 7);
    await premiumPolicy.refundPremiumCommandCost(policyUser, gate.cost, 'test command rollback');
    assert.equal((await profiles.getPremiumStatus(policyUser)).tokens, 10);

    const evidenceUser = '6281222333444@s.whatsapp.net';
    await profiles.registerUserProfile(evidenceUser, 'Evidence User');
    const evidenceOrder = await premium.createPremiumOrder({ userJid: evidenceUser, planId: 'pratama', days: 30 });
    const evidenceBuffer = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]);
    const savedEvidence = await premium.savePremiumEvidence({ orderId: evidenceOrder.order.id, userJid: evidenceUser, buffer: evidenceBuffer, mimeType: 'image/jpeg', note: 'test proof' });
    assert.equal(savedEvidence.order.status, 'payment_reported');
    assert.equal(savedEvidence.evidence.size, evidenceBuffer.length);
    const loadedEvidence = await premium.getPremiumEvidenceBuffer(evidenceOrder.order.id);
    assert.deepEqual(loadedEvidence.buffer, evidenceBuffer);

    const consumed = await profiles.consumePremiumWebsiteSlot(user, Date.now(), 10);
    assert.equal(consumed.remaining, 0);
    assert.equal(consumed.tokensRemaining, 90);
    await assert.rejects(() => profiles.consumePremiumWebsiteSlot(user), /slot Website Builder Premium sudah habis/i);
    const refunded = await profiles.refundPremiumWebsiteSlot(user, 'test rollback', 10);
    assert.equal(refunded.remaining, 1);
    assert.equal(refunded.tokensRemaining, 100);

    assert.equal((await profiles.consumePremiumTokens(user, 'broadcast', 2)).remaining, 3);
    await assert.rejects(() => profiles.consumePremiumTokens(user, 'broadcast', 4), /tidak cukup/i);
    await profiles.refundPremiumTokens(user, 'broadcast', 1, 'test failed delivery');
    assert.equal((await profiles.getPremiumStatus(user)).broadcastTokens, 4);

    const legacy = '6289876543210@s.whatsapp.net';
    await vault.saveUserVaultSnapshot(legacy, 'profile', { userId: legacy, displayName: 'Legacy', createdAt: '2026-01-01T00:00:00.000Z', xp: 0, xpExact: '0' });
    assert.equal(await profiles.isUserRegistered(legacy), true);
    status = await profiles.getPremiumStatus(legacy);
    assert.equal(status.active, false);
    assert.equal((await vault.loadUserVaultSnapshot(legacy, 'profile')).registrationSource, 'legacy-migration');

    const expiring = '6281111222233@s.whatsapp.net';
    await profiles.registerUserProfile(expiring, 'Expiring User');
    const started = new Date('2026-11-01T00:00:00.000Z');
    await profiles.grantPremiumEntitlement(expiring, { planId: 'pratama', days: 30, tokens: 20, broadcastTokens: 2, websiteSlots: 1, actor: 'test-owner', now: started });
    status = await profiles.getPremiumStatus(expiring, Date.parse('2026-12-05T00:00:00.000Z'));
    assert.equal(status.active, false);
    const expiredProfile = await profiles.getUserProfile(expiring);
    assert.equal(expiredProfile.premium, false);
    assert.equal(expiredProfile.premiumTokenBalance, 0);
    assert.equal(expiredProfile.broadcastTokenBalance, 0);
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: temp,
      env: { ...process.env, OCHA_ROO_ROOT: path.join(temp, 'data', 'roo'), OCHA_ROO_MASTER_KEY: 'b'.repeat(64) },
      encoding: 'utf8',
      timeout: 30_000,
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});
