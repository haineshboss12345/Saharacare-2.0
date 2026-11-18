import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const release = process.argv.includes('--release');
if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = /^(EXPO_PUBLIC_[A-Z_]+)=(.*)$/.exec(line);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '');
  }
}
let failures = 0;
function check(ok, description) { console.log(`${ok ? 'PASS' : 'BLOCKED'} ${description}`); if (!ok) failures++; }
function https(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}
check(https(process.env.EXPO_PUBLIC_SUPABASE_URL), 'Supabase HTTPS URL configured (value not printed)');
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
let publicKey = key.startsWith('sb_publishable_');
try { if (!publicKey) publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'; } catch {}
check(publicKey, 'Only a publishable/legacy anon key is configured, not a server secret');
const java = spawnSync(process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java', ['-version'], { encoding: 'utf8' });
const version = /version "(\d+)(?:\.(\d+))?/.exec(java.stderr ?? '');
const major = version ? Number(version[1]) === 1 ? Number(version[2]) : Number(version[1]) : 0;
check(major >= 17, 'Local build: JDK 17 or newer');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
check(Boolean(sdk && ['android-37', 'android-37.0'].some(version => existsSync(join(sdk, 'platforms', version)))), 'Local build: Android SDK platform 37 (native template targets API 36)');
if (release) {
  check(https(process.env.EXPO_PUBLIC_API_URL), 'Hosted native AI endpoint configured');
  check(https(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL), 'Published privacy policy URL configured');
  check(https(process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL), 'Working account/data-deletion request URL configured');
  check(false, 'Native feature parity is incomplete: voice, medical files/PDF, push, registration/recovery and doctor/admin tools');
  check(false, 'Physical Android tests, clinical/privacy review and Play signing/account declarations still required');
}
console.log('No credentials were printed. Cloud builds can supply the Android toolchain, but require an owner-controlled Expo account and signing setup.');
process.exitCode = failures ? 1 : 0;
