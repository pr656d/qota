import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { defaultConfigPath, loadCpaConfig, qotaDirectory, writeCpaConfig } from './config.js';
import { UsageError } from './errors.js';

export const SETUP_PROVIDERS = new Set(['codex', 'antigravity']);
const RELEASE_URL = 'https://api.github.com/repos/router-for-me/CLIProxyAPI/releases/latest';

function run(command, args, { stdio = 'inherit', spawnImpl = spawn, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(command, args, { stdio, cwd });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new UsageError(`${command} ${args.join(' ')} exited ${code ?? 'without exit code'}`));
    });
  });
}

async function executableExists(command, runner = run) {
  try {
    await runner(command, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function targetAssetName(release, platform, arch) {
  const os = platform === 'win32' ? 'windows' : platform;
  const cpu = arch === 'arm64' ? 'aarch64' : arch === 'x64' ? 'amd64' : undefined;
  if (!cpu) throw new UsageError(`CLIProxyAPI download unsupported architecture: ${arch}`);
  const extension = os === 'windows' ? 'zip' : 'tar.gz';
  const name = `CLIProxyAPI_${release}_${os}_${cpu}.${extension}`;
  return name;
}

async function json(url, fetchImpl) {
  const response = await fetchImpl(url, { headers: { accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new UsageError(`CLIProxyAPI release request failed (${response.status})`);
  return response.json();
}

async function text(url, fetchImpl) {
  const response = await fetchImpl(url, { headers: { accept: 'application/octet-stream' } });
  if (!response.ok) throw new UsageError(`CLIProxyAPI download failed (${response.status})`);
  return response.text();
}

async function findBinary(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = await findBinary(path);
      if (nested) return nested;
    } else if (/^(?:CLIProxyAPI|cli-proxy-api)(?:\.exe)?$/i.test(entry.name)) {
      return path;
    }
  }
  return undefined;
}

export async function downloadCpa({ fetchImpl = globalThis.fetch, runner = run, platform = process.platform, arch = process.arch, directory = join(qotaDirectory(), 'cpa') } = {}) {
  const release = await json(RELEASE_URL, fetchImpl);
  const version = String(release.tag_name || '').replace(/^v/, '');
  if (!version) throw new UsageError('CLIProxyAPI release response missing version');
  const assetName = targetAssetName(version, platform, arch);
  const asset = release.assets?.find((entry) => entry.name === assetName);
  const checksums = release.assets?.find((entry) => entry.name === 'checksums.txt');
  if (!asset || !checksums) throw new UsageError(`CLIProxyAPI release lacks ${assetName} or checksums.txt`);
  const checksumText = await text(checksums.browser_download_url, fetchImpl);
  const expected = new RegExp(`^([a-f0-9]{64})\\s+[* ]?${assetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'mi').exec(checksumText)?.[1];
  if (!expected) throw new UsageError(`CLIProxyAPI checksum missing for ${assetName}`);
  const archive = Buffer.from(await (await fetchImpl(asset.browser_download_url)).arrayBuffer());
  const { createHash } = await import('node:crypto');
  const actual = createHash('sha256').update(archive).digest('hex');
  if (actual !== expected.toLowerCase()) throw new UsageError(`CLIProxyAPI checksum mismatch for ${assetName}`);
  const installDirectory = join(directory, version);
  await mkdir(installDirectory, { recursive: true, mode: 0o700 });
  await chmod(installDirectory, 0o700);
  const archivePath = join(installDirectory, assetName);
  await writeFile(archivePath, archive, { mode: 0o600 });
  if (platform === 'win32') {
    await runner('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${installDirectory.replace(/'/g, "''")}' -Force`], { cwd: installDirectory });
  } else {
    await runner('tar', ['-xzf', archivePath, '-C', installDirectory], { cwd: installDirectory });
  }
  const binary = await findBinary(installDirectory);
  if (!binary) throw new UsageError('CLIProxyAPI archive contained no executable');
  if (platform !== 'win32') await chmod(binary, 0o700);
  return binary;
}

export async function resolveCpaExecutable({ runner = run, platform = process.platform, arch = process.arch, output = process.stdout, downloader = downloadCpa, directory } = {}) {
  if (process.env.QOTA_CPA_BIN) return process.env.QOTA_CPA_BIN;
  for (const command of ['cliproxy', 'cliproxyapi']) {
    if (await executableExists(command, runner)) return command;
  }
  output.write('Downloading verified CLIProxyAPI release...\n');
  return downloader({ runner, platform, arch, directory });
}

function parseProviders(value) {
  const providers = String(value || 'codex,antigravity').split(',').map((item) => item.trim()).filter(Boolean);
  if (providers.length === 0) throw new UsageError('--providers must include codex or antigravity');
  for (const provider of providers) {
    if (!SETUP_PROVIDERS.has(provider)) throw new UsageError(`--providers only supports codex or antigravity; got ${provider}`);
  }
  return [...new Set(providers)];
}

function startCpa(binary, cpaConfigPath, { spawnImpl = spawn } = {}) {
  const child = spawnImpl(binary, ['-config', cpaConfigPath], { detached: true, stdio: 'ignore' });
  child.unref();
  return child.pid;
}

export async function writeCpaServerConfig(path, managementKey, authDirectory) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700);
  await mkdir(authDirectory, { recursive: true, mode: 0o700 });
  await chmod(authDirectory, 0o700);
  const yaml = [
    'host: "127.0.0.1"',
    'port: 8317',
    'remote-management:',
    '  allow-remote: false',
    `  secret-key: "${managementKey}"`,
    '  disable-control-panel: true',
    `auth-dir: "${authDirectory}"`,
    'api-keys: []',
    '',
  ].join('\n');
  await writeFile(path, yaml, { mode: 0o600 });
  await chmod(path, 0o600);
}

export async function setupQota({ providers, configPath = defaultConfigPath(), output = process.stdout, dependencies = {} } = {}) {
  const selected = parseProviders(providers);
  const runner = dependencies.runner || run;
  const random = dependencies.randomBytes || randomBytes;
  const binary = dependencies.binary || await resolveCpaExecutable({
    runner,
    output,
    platform: dependencies.platform,
    arch: dependencies.arch,
    downloader: dependencies.downloader,
    directory: dependencies.cpaDirectory,
  });
  const managementKey = random(32).toString('hex');
  const directory = dirname(configPath);
  const cpaConfigPath = join(directory, 'cliproxyapi.yaml');
  const authDirectory = join(directory, 'auth');

  await writeCpaServerConfig(cpaConfigPath, managementKey, authDirectory);
  await writeCpaConfig(configPath, { url: 'http://127.0.0.1:8317', managementKey, cpaBinary: binary, cpaConfigPath });
  output.write('Connecting provider accounts...\n');
  for (const provider of selected) await runner(binary, ['-config', cpaConfigPath, `-${provider}-login`]);
  const pid = (dependencies.startCpa || startCpa)(binary, cpaConfigPath, dependencies);
  output.write(`CLIProxyAPI started (${pid}). qota is ready.\n`);
  return { providers: selected, pid, cpa: await loadCpaConfig(configPath) };
}

export { parseProviders, run, startCpa, targetAssetName };
