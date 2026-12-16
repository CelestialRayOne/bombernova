// Desktop builds (electron-builder). `npm run dist:win` makes release/win-unpacked/: the folder Steam ships (Steam
// installs and updates it, so no installer). Valve's Steam library is copied in when steamworks_sdk/ is present
// (downloaded from the Steamworks partner site; git-ignored, not ours to publish).
const fs = require('node:fs');

const sdk = 'steamworks_sdk/redistributable_bin';
const steamFiles = ['win64/steam_api64.dll', 'linux64/libsteam_api.so', 'osx/libsteam_api.dylib'].filter((f) => fs.existsSync(`${sdk}/${f}`));

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.bombernova.game',
  productName: 'Bombernova',
  copyright: 'Copyright © 2026 Celestial Games Studio. All rights reserved.',
  directories: { output: 'release', buildResources: 'build-resources' },
  files: ['build/electron/**/*', 'dist/**/*', 'build-resources/icon.png', 'package.json', '!**/*.map'],
  asar: true,
  // The FFI library that loads Steam is a native module: it must sit outside the archive.
  asarUnpack: ['node_modules/koffi/**', 'node_modules/@koromix/**'],
  // Its prebuilt binaries work in Electron as they are (Node-API): nothing to recompile.
  npmRebuild: false,
  electronLanguages: ['en-US'],
  extraResources: steamFiles.map((f) => ({ from: `${sdk}/${f}`, to: `steamworks_sdk/redistributable_bin/${f}` })),
  win: { target: 'dir', icon: 'build-resources/icon.png' },
  linux: { target: 'dir', icon: 'build-resources/icon.png', category: 'Game' },
};
