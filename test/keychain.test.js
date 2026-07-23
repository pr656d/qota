import assert from 'node:assert/strict';
import test from 'node:test';
import { genericPasswordEntries, genericPasswordServices } from '../src/keychain.js';

test('genericPasswordServices finds Claude credential services and variants', () => {
  const dump = [
    'class: "genp"\n"acct"<blob>="prem"\n"svce"<blob>="Claude Code-credentials"\nkeychain: "login"',
    'class: "genp"\n"acct"<blob>="prem"\n"svce"<blob>="Claude Code-credentials-8f5eb518"\nkeychain: "login"',
    'class: "genp"\n"acct"<blob>="Claude Key"\n"svce"<blob>="Claude Safe Storage"\nkeychain: "login"',
    'class: "genp"\n"acct"<blob>="prem"\n"svce"<blob>="Claude Code-credentials-d561ed91"\nkeychain: "login"',
  ].join('\n');
  assert.deepEqual(genericPasswordServices(dump, 'Claude Code-credentials'), [
    'Claude Code-credentials',
    'Claude Code-credentials-8f5eb518',
    'Claude Code-credentials-d561ed91',
  ]);
  assert.deepEqual(genericPasswordEntries(dump, 'Claude Code-credentials'), [
    { service: 'Claude Code-credentials', account: 'prem' },
    { service: 'Claude Code-credentials-8f5eb518', account: 'prem' },
    { service: 'Claude Code-credentials-d561ed91', account: 'prem' },
  ]);
});
