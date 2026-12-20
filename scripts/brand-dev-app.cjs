const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const APP_NAME = 'InkRead';
const electronDirectory = path.join(projectRoot, 'node_modules', 'electron');
const distDirectory = path.join(electronDirectory, 'dist');
const electronBundle = path.join(distDirectory, 'Electron.app');
const brandedBundle = path.join(distDirectory, `${APP_NAME}.app`);

function setPlistString(plistPath, key, value) {
  execFileSync('plutil', ['-replace', key, '-string', value, plistPath], {
    stdio: 'ignore',
  });
}

function brandDevElectronBundle() {
  if (process.platform !== 'darwin' || !fs.existsSync(electronDirectory)) {
    return;
  }

  if (fs.existsSync(electronBundle) && !fs.existsSync(brandedBundle)) {
    fs.renameSync(electronBundle, brandedBundle);
  }
  if (!fs.existsSync(brandedBundle)) {
    return;
  }

  const infoPlist = path.join(brandedBundle, 'Contents', 'Info.plist');
  if (fs.existsSync(infoPlist)) {
    setPlistString(infoPlist, 'CFBundleName', APP_NAME);
    setPlistString(infoPlist, 'CFBundleDisplayName', APP_NAME);
  }

  const iconSource = path.join(projectRoot, 'assets', 'icons', 'icon.icns');
  const iconTarget = path.join(brandedBundle, 'Contents', 'Resources', 'electron.icns');
  if (fs.existsSync(iconSource) && fs.existsSync(path.dirname(iconTarget))) {
    fs.copyFileSync(iconSource, iconTarget);
  }

  const launcherPath = path.join(electronDirectory, 'path.txt');
  const relativeExecutable = `${APP_NAME}.app/Contents/MacOS/Electron`;
  if (
    !fs.existsSync(launcherPath) ||
    fs.readFileSync(launcherPath, 'utf8') !== relativeExecutable
  ) {
    fs.writeFileSync(launcherPath, relativeExecutable);
  }
}

brandDevElectronBundle();
