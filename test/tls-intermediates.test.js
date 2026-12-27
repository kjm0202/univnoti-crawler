import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import tls from 'node:tls';
import { intermediatePins, installTrustedIntermediates, verifiedIntermediates } from '../src/tls-intermediates.js';

const fingerprint = (pem) => createHash('sha256').update(new X509Certificate(pem).raw).digest('hex');

test('eight exact DER pins match valid public intermediate CAs signed by Node roots', () => {
  const certificates = verifiedIntermediates().map((p) => new X509Certificate(p));
  const roots = tls.rootCertificates.map((p) => new X509Certificate(p));
  assert.equal(certificates.length, 8);
  assert.deepEqual(certificates.map((c) => fingerprint(c.raw)).sort(), Object.values(intermediatePins).sort());
  for (const cert of certificates) {
    assert.equal(cert.ca, true);
    assert.ok(Date.parse(cert.validFrom) <= Date.now() && Date.now() <= Date.parse(cert.validTo));
    assert.ok(roots.some((root) => cert.checkIssued(root) && cert.verify(root.publicKey)));
  }
});

test('the Hallym Polytechnic issuer is the published Thawte G5 intermediate', () => {
  const name = 'Thawte G5 TLS RSA4096 SHA384 2022 CA1';
  const cert = verifiedIntermediates().map(p => new X509Certificate(p))
    .find(c => fingerprint(c.raw) === intermediatePins[name]);
  assert.ok(cert?.subject.split('\n').includes('CN=' + name));
  assert.ok(cert.issuer.split('\n').includes('CN=DigiCert TLS RSA4096 Root G5'));
  assert.equal(cert.serialNumber, '02FE2AB3226901C01483803D28CCE1F2');
});

test('installation preserves all default trust certificates and is idempotent', () => {
  const before = tls.getCACertificates('default').map(fingerprint);
  installTrustedIntermediates();
  const first = tls.getCACertificates('default').map(fingerprint);
  assert.deepEqual(new Set(first), new Set([...before, ...Object.values(intermediatePins)]));
  installTrustedIntermediates();
  assert.deepEqual(tls.getCACertificates('default').map(fingerprint), first);
});

test('native fetch still rejects a self-signed server after installation', async (t) => {
  installTrustedIntermediates();
  const dir = mkdtempSync(join(tmpdir(), 'univnoti-tls-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert,
  ], { stdio: 'ignore' });
  const server = https.createServer({ key: readFileSync(key), cert: readFileSync(cert) },
    (_request, response) => response.end('must not be received'));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await assert.rejects(
    fetch('https://127.0.0.1:' + server.address().port, { signal: AbortSignal.timeout(5_000) }),
    (error) => error.cause?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT',
  );
});

test('production crawler has no TLS verification bypass', () => {
  const src = new URL('../src/', import.meta.url);
  for (const file of readdirSync(src).filter((name) => name.endsWith('.js'))) {
    const code = readFileSync(new URL(file, src), 'utf8');
    assert.doesNotMatch(code, /rejectUnauthorized\s*:\s*false/, file);
    assert.doesNotMatch(code, /allowPartialTrustChain\s*:\s*true/, file);
    assert.doesNotMatch(code, /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0['"]/, file);
  }
});
