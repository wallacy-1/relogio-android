const { withAppBuildGradle } = require('expo/config-plugins');

// Release assina com ../chaves/relogio-android/keystore.properties (fora do repo). Sem o arquivo, o build de
// release falha em vez de sair assinado com a chave de debug, que é pública.
const KEYSTORE_PROPS = '../../chaves/relogio-android/keystore.properties';

const RELEASE_CONFIG = `
        release {
            def props = new Properties()
            def propsFile = rootProject.file('${KEYSTORE_PROPS}')
            if (propsFile.exists()) {
                propsFile.withInputStream { props.load(it) }
                storeFile file(props['storeFile'])
                storePassword props['storePassword']
                keyAlias props['keyAlias']
                keyPassword props['keyPassword']
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (!gradle.includes(KEYSTORE_PROPS)) {
      gradle = gradle.replace(/signingConfigs\s*\{/, (m) => m + RELEASE_CONFIG);
    }
    gradle = gradle.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release',
    );
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
