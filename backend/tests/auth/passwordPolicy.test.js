const test = require('node:test');
const assert = require('node:assert/strict');
const { getPasswordValidationError } = require('../../dist/services/passwordPolicy');

test('password policy rejects weak and oversized passwords', () => {
  assert.notEqual(getPasswordValidationError('short'), null);
  assert.notEqual(getPasswordValidationError('LongPassword1'), null);
  assert.notEqual(getPasswordValidationError(`Aa1!${'x'.repeat(125)}`), null);
});

test('password policy accepts a password satisfying all requirements', () => {
  assert.equal(getPasswordValidationError('SecurePass1!'), null);
});
