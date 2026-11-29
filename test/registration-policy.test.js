import test from 'node:test';
import assert from 'node:assert/strict';
import { isRegistrationCommandAllowed, registrationRequiredMessage } from '../src/core/registration-policy.js';

test('unregistered users can access only menu and explicit registration aliases', () => {
  for (const command of ['menu', 'register', 'reg', 'daftar', 'registrasi']) {
    assert.equal(isRegistrationCommandAllowed({ command }), true, `${command} must remain accessible`);
  }
  for (const command of ['help', 'profile', 'premium', 'broadcast', 'website', 'sewa', 'ping']) {
    assert.equal(isRegistrationCommandAllowed({ command }), false, `${command} must be gated`);
  }
  assert.equal(isRegistrationCommandAllowed(null), false);
  assert.match(registrationRequiredMessage(), /\.register/);
});
