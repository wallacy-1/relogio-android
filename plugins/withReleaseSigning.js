const { withAppBuildGradle } = require('expo/config-plugins');

// Release assina com credentials/keystore.properties (fora do git). Sem o arquivo, o build de release falha
// em vez de sair assinado com a chave de debug, que é pública.
const RELEASE_CONFIG = `
        release {
            def props = new Properties()
            def propsFile = rootProject.file('../credentials/keystore.properties')
            if (propsFile.exists()) {
                propsFile.withInputStream { props.load(it) }
                storeFile rootProject.file('../credentials/' + props['storeFile'])
                storePassword props['storePassword']
                keyAlias props['keyAlias']
                keyPassword props['keyPassword']
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (!gradle.includes("credentials/keystore.properties")) {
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
