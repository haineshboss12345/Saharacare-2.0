const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');
module.exports = config => {
  config = withAndroidManifest(config, result => {
  const application = result.modResults.manifest.application[0];
  application.$['android:usesCleartextTraffic'] = 'false';
  application.$['android:allowBackup'] = 'false';
  return result;
  });
  return withAppBuildGradle(config, result => {
    const marker = '// SaharaCare standalone internal preview';
    const anchor = '    buildTypes {';
    if (result.modResults.language !== 'groovy' || !result.modResults.contents.includes(anchor)) {
      throw new Error('Unsupported Android template: cannot safely add the preview variant.');
    }
    // Non-debuggable variants bundle JS/assets. This is deliberately separate
    // from production signing; the public Android debug key is for testing only.
    if (!result.modResults.contents.includes(marker)) result.modResults.contents = result.modResults.contents.replace(anchor, `${anchor}
        ${marker}
        preview {
            initWith(buildTypes.release)
            matchingFallbacks = ['release']
            applicationIdSuffix '.preview'
            versionNameSuffix '-preview'
            resValue 'string', 'app_name', 'SaharaCare Preview'
            signingConfig signingConfigs.debug
            debuggable false
            minifyEnabled false
            shrinkResources false
        }`);
    const defaultConfig = '    defaultConfig {';
    if (!result.modResults.contents.includes(defaultConfig)) throw new Error('Unsupported Android defaultConfig template.');
    if (!result.modResults.contents.includes('CMAKE_OBJECT_PATH_MAX')) result.modResults.contents = result.modResults.contents.replace(defaultConfig, `${defaultConfig}
        // Hash long generated C++ object paths for Windows/Ninja.
        externalNativeBuild {
            cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=240' }
        }`);
    // Repair the too-small value from the first Windows attempt as well.
    result.modResults.contents = result.modResults.contents.replace('-DCMAKE_OBJECT_PATH_MAX=128', '-DCMAKE_OBJECT_PATH_MAX=240');
    return result;
  });
};
