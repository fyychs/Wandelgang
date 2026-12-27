/**
 * The compose files an operator starts the container with (compose.yml, deploy/home/compose.yml). The quick start is
 * checked by what reaches the server: the environment compose would hand the container from a `.env`, read by the
 * server's own configuration.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadServerConfig } from '../../packages/server/src/config.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

/** `KEY=value` lines of an env file. */
function parseEnvFile(text: string): Record<string, string> {
  return Object.fromEntries([...text.matchAll(/^([A-Z_]+)=(.*)$/gm)].map((line) => [line[1]!, line[2]!]));
}

/** The indented lines under one key of the service in a compose file. */
function serviceBlock(compose: string, key: string): string[] {
  const block = new RegExp(`^ {4}${key}:.*\\n((?: {6}.*\\n)*)`, 'm').exec(compose)?.[1] ?? '';
  return block.split('\n').filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));
}

/** What compose puts into the container: the env file it names, and over that the entries of `environment`. */
function containerEnvironment(composeFile: string, dotenv: Record<string, string>): Record<string, string> {
  const compose = read(composeFile);
  const passesDotenv = /^ {4}env_file: \.env$/m.test(compose) || serviceBlock(compose, 'env_file').some((line) => /\.env$/.test(line));
  const environment = serviceBlock(compose, 'environment').map((line) => {
    const [, key, value] = /^\s+([A-Z_]+): (.*)$/.exec(line)!;
    const resolved = value!.replace(/\$\{([A-Z_]+)(?::-([^}]*))?\}/g, (_all, name: string, fallback?: string) => {
      return dotenv[name] || (fallback ?? '');
    });
    return [key!, resolved] as const;
  });
  return { ...(passesDotenv ? dotenv : {}), ...Object.fromEntries(environment) };
}

describe('compose.yml (quick start)', () => {
  const dotenv = {
    ...parseEnvFile(read('.env.example')),
    IMPRINT_NAME: 'Erika Mustermann',
    IMPRINT_STREET: 'Beispielstraße 1',
    IMPRINT_CITY: '80799 München',
    IMPRINT_EMAIL: 'operator@example.org',
    IMPRINT_CONTACT_URL_EN: 'https://example.org/contact',
    IMPRINT_CONTACT_PRIVACY_URL_EN: 'https://example.org/privacy',
    PRIVACY_HOSTING_EN: 'Runs on a rented server.',
    PRIVACY_HOSTING_DE: 'Läuft auf einem gemieteten Server.',
    MACHINE_TRANSLATION: 'off',
    ROOMFINDER_ENABLED: 'false',
    PUBLIC_URL: 'https://wandelgang.example.org',
    UPSTREAM_TIMEOUT_MS: '20000',
  };

  it('hands the server every setting the operator wrote into .env', () => {
    const config = loadServerConfig(containerEnvironment('compose.yml', dotenv));

    expect(config).toMatchObject({
      machineTranslation: false,
      roomfinderEnabled: false,
      publicUrl: 'https://wandelgang.example.org',
      upstreamTimeoutMs: 20_000,
      privacyHosting: { en: 'Runs on a rented server.' },
      imprint: { contactForm: { url: { en: 'https://example.org/contact' } } },
    });
  });

  it('keeps its own values over those of a .env copied from .env.example', () => {
    const config = loadServerConfig(containerEnvironment('compose.yml', dotenv));

    expect(config).toMatchObject({
      nodeEnv: 'production',
      host: '0.0.0.0',
      port: 3000,
      databasePath: '/app/data/wandelgang.db',
      webDistDir: '/app/packages/web/dist',
    });
  });

  it('starts without a .env file, for settings given in the shell', () => {
    expect(read('compose.yml')).toMatch(/^ {4}env_file:\n {6}- path: \.env\n {8}required: false$/m);
  });
});

describe.each(['compose.yml', 'deploy/home/compose.yml'])('%s', (composeFile) => {
  it('keeps each socket’s send buffer small, so an unread answer costs the container little', () => {
    // The kernel's default grows a send buffer to 4 MB, charged to the container's 256 MB
    expect(serviceBlock(read(composeFile), 'sysctls')).toEqual(["      net.ipv4.tcp_wmem: '4096 16384 65536'"]);
  });
});

describe('the server at home and its Caddy site', () => {
  it('gives every client address one of the names the container has, each with a share of the connections', () => {
    const aliases =
      /aliases: \[([^\]]+)\]/
        .exec(read('deploy/home/compose.yml'))?.[1]
        ?.split(',')
        .map((name) => name.trim()) ?? [];
    expect(aliases).toEqual(Array.from({ length: 8 }, (_, index) => `wandelgang-${index + 1}`));
    const site = read('deploy/home/wandelgang.caddy.template');
    const upstreams = /reverse_proxy ([^{]+)\{/.exec(site)?.[1]?.trim().split(/\s+/) ?? [];
    expect(upstreams).toEqual(aliases.map((name) => `${name}:3000`));
    // The snippet holds lb_policy ip_hash and max_conns_per_host; 8 × 25 places, no address more than 25 of them
    expect(site).toMatch(/reverse_proxy [^{]+\{\s*import bounded 25\s*\}/);
  });
});
