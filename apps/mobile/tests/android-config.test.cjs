const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');
const code = readFileSync(resolve(__dirname, '../plugins/android-security.cjs'), 'utf8');
const template = 'android {\n    defaultConfig {\n    }\n    buildTypes {\n        release { }\n    }\n}';
function configure(contents, language = 'groovy') {
  const module = { exports: {} }; let manifestMod, gradleMod;
  runInNewContext(code, { module, require: name => {
    assert.equal(name, 'expo/config-plugins');
    return {
      withAndroidManifest: (config, action) => { manifestMod = action; return config; },
      withAppBuildGradle: (config, action) => { gradleMod = action; return config; },
    };
  } });
  module.exports({});
  return {
    gradle: () => gradleMod({ modResults: { contents, language } }).modResults.contents,
    manifest: () => manifestMod({ modResults: { manifest: { application: [{ $: {} }] } } }).modResults.manifest,
  };
}
test('standalone preview is non-debuggable and separate from production identity/signing', () => {
  const contents = configure(template).gradle();
  assert.match(contents, /preview \{[\s\S]*applicationIdSuffix '\.preview'/);
  assert.match(contents, /debuggable false/); assert.match(contents, /signingConfig signingConfigs\.debug/);
  assert.match(contents, /CMAKE_OBJECT_PATH_MAX=240/); assert.doesNotMatch(contents, /https?:\/\//);
});
test('native build configuration is idempotent and upgrades the old over-restrictive path limit', () => {
  const once = configure(template).gradle(); assert.equal(configure(once).gradle(), once);
  assert.equal(configure(once.replace('PATH_MAX=240', 'PATH_MAX=128')).gradle(), once);
});
test('unexpected Android build templates fail closed instead of silently omitting the preview rules', () => {
  assert.throws(() => configure('plugins { }').gradle(), /Unsupported/);
  assert.throws(() => configure(template, 'kotlin').gradle(), /Unsupported/);
});
test('manifest transport and backup protections survive native generation', () => {
  const manifest = configure(template).manifest();
  assert.equal(manifest.application[0].$['android:usesCleartextTraffic'], 'false');
  assert.equal(manifest.application[0].$['android:allowBackup'], 'false');
});
