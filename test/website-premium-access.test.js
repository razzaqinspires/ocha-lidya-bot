import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const project = path.resolve('.');

test('Premium Website Builder enforces package slots and feature-credit costs', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-website-premium-'));
  const moduleUrl = rel => pathToFileURL(path.join(project, rel)).href;
  const script = `
    import assert from 'node:assert/strict';
    const config = await import(${JSON.stringify(moduleUrl('src/config.js'))});
    await config.loadConfig();
    const profiles = await import(${JSON.stringify(moduleUrl('src/ai/user-profiles.js'))});
    const websites = await import(${JSON.stringify(moduleUrl('src/rental/website-sites.js'))});
    const user = '6281555555555@s.whatsapp.net';
    await profiles.registerUserProfile(user, 'Website Premium');
    await profiles.grantPremiumEntitlement(user, { planId: 'pratama', days: 30, tokens: 100, broadcastTokens: 5, websiteSlots: 1, actor: 'test-owner' });
    const site = await websites.createWebsiteSite(user, { template: 'business', slug: 'premium-site', title: 'Premium Site' });
    assert.equal(site.source, 'premium');
    let status = await profiles.getPremiumStatus(user);
    assert.equal(status.websiteSlotsRemaining, 0);
    assert.equal(status.tokens, 90);
    await websites.updateWebsiteSite(user, site.slug, { tagline: 'Updated premium website' });
    const published = await websites.publishWebsiteSite(user, site.slug, 'https://example.test');
    assert.equal(published.status, 'published');
    status = await profiles.getPremiumStatus(user);
    assert.equal(status.tokens, 84, 'edit costs 1 and publish costs 5 credits');
    await assert.rejects(() => websites.createWebsiteSite(user, { template: 'portfolio', slug: 'second-premium-site' }), /Website Builder tersedia|slot/i);
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: temp,
      env: { ...process.env, OCHA_ROO_ROOT: path.join(temp, 'data', 'roo'), OCHA_ROO_MASTER_KEY: 'c'.repeat(64) },
      encoding: 'utf8',
      timeout: 30_000,
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});
