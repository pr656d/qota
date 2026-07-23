import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function readGenericPassword(service, account) {
  if (process.platform !== 'darwin') return undefined;
  const args = ['find-generic-password', '-s', service];
  if (account) args.push('-a', account);
  args.push('-w');
  try {
    const { stdout } = await execFileAsync('security', args, { timeout: 5_000, maxBuffer: 1_048_576 });
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function hasGenericPassword(service, account) {
  if (process.platform !== 'darwin') return false;
  const args = ['find-generic-password', '-s', service];
  if (account) args.push('-a', account);
  try {
    await execFileAsync('security', args, { timeout: 5_000, maxBuffer: 1_048_576 });
    return true;
  } catch {
    return false;
  }
}

export function genericPasswordServices(dump, prefix) {
  return genericPasswordEntries(dump, prefix).map((entry) => entry.service);
}

export function genericPasswordEntries(dump, prefix) {
  const entries = [];
  for (const block of dump.split('class: "genp"').slice(1)) {
    const service = block.match(/"svce"<blob>="([^"]+)"/)?.[1];
    const account = block.match(/"acct"<blob>="([^"]+)"/)?.[1];
    if (service?.startsWith(prefix)) entries.push({ service, account });
  }
  return entries;
}

export async function findGenericPasswordServices(prefix) {
  if (process.platform !== 'darwin') return [];
  try {
    const { stdout } = await execFileAsync('security', ['dump-keychain'], { timeout: 10_000, maxBuffer: 16_777_216 });
    return genericPasswordServices(stdout, prefix);
  } catch {
    return [];
  }
}

export async function findGenericPasswordEntries(prefix) {
  if (process.platform !== 'darwin') return [];
  try {
    const { stdout } = await execFileAsync('security', ['dump-keychain'], { timeout: 10_000, maxBuffer: 16_777_216 });
    return genericPasswordEntries(stdout, prefix);
  } catch {
    return [];
  }
}
