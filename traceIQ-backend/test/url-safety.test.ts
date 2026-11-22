import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddress, assertPublicHttpUrl } from '../src/utils/url-safety';

test('private, loopback and link-local addresses are blocked', () => {
  for (const address of [
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1',
    '169.254.169.254', // cloud metadata endpoint
    '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1',
    '::ffff:10.0.0.1', // IPv4 written as IPv6
  ]) {
    assert.equal(isPrivateAddress(address), true, `${address} should be private`);
  }
});

test('public addresses are allowed', () => {
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(address), false, `${address} should be public`);
  }
});

test('webhook URLs pointing at private hosts are rejected', async () => {
  for (const url of ['http://127.0.0.1:5432', 'http://localhost/admin', 'http://[::1]/', 'http://169.254.169.254/latest']) {
    await assert.rejects(assertPublicHttpUrl(url), /public internet address/, url);
  }
});

test('only http and https webhook URLs are accepted', async () => {
  await assert.rejects(assertPublicHttpUrl('ftp://8.8.8.8/file'), /http:\/\/ or https:\/\//);
  await assert.rejects(assertPublicHttpUrl('not a url'), /valid URL/);
});

test('a public IP webhook URL passes', async () => {
  await assertPublicHttpUrl('https://8.8.8.8/hook'); // IP literal: no DNS needed
});
