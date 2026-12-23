import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCardRendererPolicy, renderGroupCard } from '../src/core/group-card-renderer.js';

test('group card renderer preserves the supplied 1344x756 canvas and avatar coordinates', () => {
  assert.equal(groupCardRendererPolicy.width, 1344);
  assert.equal(groupCardRendererPolicy.height, 756);
  assert.equal(groupCardRendererPolicy.aspectRatio, '16:9');
  assert.deepEqual(groupCardRendererPolicy.avatar, {
    x: 145, y: 184, width: 384, height: 384,
    centerX: 337, centerY: 376, radius: 192
  });
});

test('renderer fails soft when optional sharp or a template is unavailable', async () => {
  const result = await renderGroupCard({ mode: 'welcome', memberName: 'Test Member' });
  assert.ok(result === null || Buffer.isBuffer(result));
  const leave = await renderGroupCard({ mode: 'leave', memberName: 'Test Member' });
  assert.ok(leave === null || Buffer.isBuffer(leave));
});

test('unknown group card mode is rejected', async () => {
  await assert.rejects(() => renderGroupCard({ mode: 'unknown' }), /mode kartu grup/);
});
