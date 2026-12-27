import { createHash, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tls from 'node:tls';

// Six original public issuers plus the RapidSSL G5 (Daeshin) and
// Thawte G5 (Hallym Polytechnic) intermediates published by DigiCert.
// https://knowledge.digicert.com/general-information/digicert-trusted-root-authority-certificates
// These are hashes of the exact DER bytes, not OpenSSL's name-formatted
// fingerprint output (which differs in OpenSSL 4.1.1 with -nameopt RFC2253).
export const intermediatePins = Object.freeze({
  'RapidSSL G5 TLS RSA4096 SHA384 2022 CA1': 'bb320985266f61c5d182724f15cec428a698ed71262b4e097cb11aed8a41aae6',
  'Sectigo Public Server Authentication CA DV R36': '8c54c334b66ba4e426772af4a3f9136c19a1aec729fdb28c535c07a5a4ef22e0',
  'Sectigo Public Server Authentication CA OV R36': '6542d176bed50f193c0ce297ae44ecd8a0a86bec2ede682769344059b4e78530',
  'Sectigo RSA Organization Validation Secure Server CA': '72a34ac2b424aed3f6b0b04755b88cc027dccc806fddb22b4cd7c47773973ec0',
  'RapidSSL TLS RSA CA G1': '4422e963ee53cd58cc9f85cd40bf5ffec0095fdf1a154535661c1c06bcadc69b',
  'GlobalSign GCC R6 AlphaSSL CA 2025': 'a883559231f8388daf35ce41c8101040ae8fd9b656434247b9475af592cc08ca',
  'TuringSign RSA Secure CA 3': 'eaf9df32da5800a0a3804eb4f0106733030cc8c2aedbe0e5b0ebd034a7ce8402',
  'Thawte G5 TLS RSA4096 SHA384 2022 CA1': '48569c4fabff4e3aa22e0e19613e90da89aa2ee2469b0718695437f5384edc4c',
});

const bundle = new URL('../data/public-intermediates.pem', import.meta.url);
const sha256 = (cert) => createHash('sha256').update(cert.raw).digest('hex');
const inValidity = (cert, now) =>
  Date.parse(cert.validFrom) <= now && now <= Date.parse(cert.validTo);

export function verifiedIntermediates() {
  const data = readFileSync(bundle, 'utf8');
  const pem = /-----BEGIN CERTIFICATE-----[\r\n]+[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/g;
  const certs = data.match(pem) ?? [];
  const expected = new Set(Object.values(intermediatePins));
  if (data.replace(pem, '').trim() || certs.length !== expected.size) {
    throw new Error('Invalid public intermediate CA bundle');
  }

  // Only roots already present in both Node's public root bundle and its
  // effective default trust store can authorize these extra chain members.
  const bundled = new Set(tls.rootCertificates.map((p) => sha256(new X509Certificate(p))));
  const now = Date.now();
  const roots = tls.getCACertificates('default').map((p) => new X509Certificate(p))
    .filter((root) => bundled.has(sha256(root)) && root.ca && inValidity(root, now) &&
      root.checkIssued(root) && root.verify(root.publicKey));
  for (const p of certs) {
    const cert = new X509Certificate(p);
    if (!expected.delete(sha256(cert)) || !cert.ca || !inValidity(cert, now) ||
        !roots.some((root) => cert.checkIssued(root) && cert.verify(root.publicKey))) {
      throw new Error('Unverified public intermediate CA');
    }
  }
  if (expected.size) throw new Error('Missing public intermediate CA');
  return certs;
}

let installed = false;

// Run before opening network connections. Preserve Node's effective trust
// store; do not enable partial-chain trust or change hostname/expiry checks.
export function installTrustedIntermediates() {
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error('Insecure TLS environment');
  }
  if (installed) return;
  const certs = verifiedIntermediates();
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...certs]);
  installed = true;
}
