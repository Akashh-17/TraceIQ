import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDemoAccount } from '../src/utils/demo-account';

test('no demo account is configured: nobody is treated as the demo account', () => {
  assert.equal(isDemoAccount('demo@acmecorp.in', undefined), false);
  assert.equal(isDemoAccount('demo@acmecorp.in', ''), false);
});

test('the configured demo account is recognised, ignoring case and spaces', () => {
  assert.equal(isDemoAccount('demo@acmecorp.in', 'demo@acmecorp.in'), true);
  assert.equal(isDemoAccount('Demo@AcmeCorp.in', 'demo@acmecorp.in'), true);
  assert.equal(isDemoAccount(' demo@acmecorp.in ', ' DEMO@acmecorp.in'), true);
});

test('other accounts, including the admin, are not the demo account', () => {
  assert.equal(isDemoAccount('akash@acmecorp.in', 'demo@acmecorp.in'), false);
  assert.equal(isDemoAccount('demo@acmecorp.in.evil.com', 'demo@acmecorp.in'), false);
});
