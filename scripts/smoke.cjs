const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { createDatabase } = require('../electron/database.cjs');

const projectRoot = path.resolve(__dirname, '..');
const packageVersion = require('../package.json').version;
const sourceFixtureFolder = path.join(projectRoot, 'tests', 'fixtures');
const screenshotDirectory =
  process.env.MD_READER_SCREENSHOT_DIR ||
  path.join(os.tmpdir(), 'smart-markdown-reader-smoke');
const databaseDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-smoke-'));
const databasePath = path.join(databaseDirectory, 'markdown-reader.db');
const draftsDirectory = path.join(databaseDirectory, 'drafts');
const themesDirectory = path.join(databaseDirectory, 'themes');
const userDataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-smoke-profile-'));
const userDataDirectory = path.join(userDataRoot, 'InkRead');
fs.mkdirSync(userDataDirectory, { recursive: true });

fs.mkdirSync(screenshotDirectory, { recursive: true });
fs.cpSync(sourceFixtureFolder, path.join(databaseDirectory, 'fixtures'), { recursive: true });
const fixtureFolder = fs.realpathSync.native(path.join(databaseDirectory, 'fixtures'));
const fixtureFile = path.join(fixtureFolder, 'demo.md');
const secondFixtureFolder = path.join(databaseDirectory, 'second-fixtures');
fs.mkdirSync(secondFixtureFolder, { recursive: true });
fs.writeFileSync(
  path.join(secondFixtureFolder, 'second-notes.md'),
  '# Second folder entry\n',
  'utf8',
);
const primaryModifier = process.platform === 'darwin' ? 'Meta' : 'Control';
const endShortcut = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End';

function log(message) {
  process.stdout.write(`${message}\n`);
}

async function launchApp() {
  const childEnvironment = {
    ...process.env,
    MD_READER_DATABASE_PATH: databasePath,
    MD_READER_PERMANENT_DELETE: '1',
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
  };
  delete childEnvironment.ELECTRON_RUN_AS_NODE;

  return electron.launch({
    executablePath: require('electron'),
    args: ['.', `--user-data-dir=${userDataDirectory}`],
    cwd: projectRoot,
    env: childEnvironment,
  });
}

async function closeApp(electronApp) {
  let timer;
  try {
    await Promise.race([
      electronApp.close(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('关闭测试应用超时')), 8000);
      }),
    ]);
  } catch {
    const child = electronApp.process();
    if (child && !child.killed) {
      child.kill('SIGKILL');
    }
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function readDraftContents() {
  try {
    return fs
      .readdirSync(draftsDirectory)
      .filter((name) => name.endsWith('.json'))
      .map((name) =>
        fs.readFileSync(path.join(draftsDirectory, name), 'utf8'),
      );
  } catch {
    return [];
  }
}

async function resizeWindow(electronApp) {
  await electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      window.setSize(1440, 940);
      window.center();
    }
  });
}

function capturePageErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const location = message.location();
      errors.push(
        `console: ${message.text()}${location.url ? ` (${location.url})` : ''}`,
      );
    }
  });
  return errors;
}

function writeSmokeTheme(parentDirectory, themeId, manifest, files) {
  const themeDirectory = path.join(parentDirectory, themeId);
  fs.mkdirSync(themeDirectory, { recursive: true });
  fs.writeFileSync(
    path.join(themeDirectory, 'theme.json'),
    JSON.stringify(manifest, null, 2),
    'utf8',
  );
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(themeDirectory, ...relativePath.split('/'));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }
  return themeDirectory;
}

function readThemeManifest(themeDirectory) {
  return JSON.parse(fs.readFileSync(path.join(themeDirectory, 'theme.json'), 'utf8'));
}

function readThemeCss(themeDirectory, relativePath) {
  return fs.readFileSync(path.join(themeDirectory, ...relativePath.split('/')), 'utf8');
}

function hiddenThemeEntries(directory, prefix) {
  return fs
    .readdirSync(directory)
    .filter((name) => name.startsWith(prefix))
    .sort();
}

async function waitForFilesystem(predicate, message, timeout = 15000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error(`${message} (waited ${timeout}ms)`);
}

async function waitForToastsToClear(page, timeout = 10000) {
  await page.waitForFunction(
    () => !document.querySelector('.toast-region .toast'),
    null,
    { timeout },
  );
}

function findUserThemeByName(name) {
  const userDirectory = path.join(themesDirectory, 'user');
  for (const entry of fs.readdirSync(userDirectory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) {
      continue;
    }
    const themeDirectory = path.join(userDirectory, entry.name);
    const manifestPath = path.join(themeDirectory, 'theme.json');
    if (!fs.existsSync(manifestPath)) {
      continue;
    }
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.name === name) {
        return { id: entry.name, directory: themeDirectory, manifest };
      }
    } catch {
      // Ignore malformed candidates and keep scanning.
    }
  }
  return null;
}

async function closeSettings(page) {
  const closeButton = page.locator('.document-tab-settings .document-tab-close');
  await closeButton.click();
  await page.locator('.settings-tab-view').waitFor({ state: 'detached' });
  await page.locator('.document-tab-settings').waitFor({ state: 'detached' });
}

async function openSettings(page) {
  await page
    .locator('.toolbar button[aria-label="设置"], .toolbar button[aria-label="Settings"]')
    .first()
    .click();
  await page.locator('.settings-tab-view').waitFor({ timeout: 10000 });
}

async function selectSettingsCategory(page, category) {
  await page.locator(`[data-settings-category="${category}"]`).click();
  await page.locator(`[data-settings-category="${category}"][aria-current="page"]`).waitFor();
}

async function chooseMenuItem(page, label) {
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

async function submitFileDialog(page, value) {
  if (value !== undefined) {
    await page.locator('#file-action-input').fill(value);
  }
  await page.locator('.dialog-confirm').click();
  await page.locator('.action-dialog').waitFor({ state: 'detached' });
}

async function createEntryFromPlus(page, menuLabel, name) {
  await folderSection(page, 'fixtures').locator('button[aria-label="新建"]').click();
  await chooseMenuItem(page, menuLabel);
  await submitFileDialog(page, name);
}

function folderSection(page, name) {
  return page.locator('.folder-section').filter({
    has: page.getByText(name, { exact: true }),
  });
}

async function ensureReadMode(page, activeName) {
  await page
    .locator('.document-tab.is-active', { hasText: activeName })
    .waitFor({ timeout: 10000 });
  const switchToRead = page.getByRole('button', { name: '切换到阅读视图' });
  if (await switchToRead.count()) {
    await switchToRead.click();
  }
  await page.locator('.markdown-body').waitFor({ state: 'attached', timeout: 10000 });
}

async function phaseOne() {
  log('阶段 1/6：首次启动、欢迎页、主题设置、中英文切换与菜单同步');
  const electronApp = await launchApp();
  let page;
  let pageErrors = [];
  try {
    page = await electronApp.firstWindow();
    pageErrors = capturePageErrors(page);
    const userDataPath = await electronApp.evaluate(
      ({ app }) => app.getPath('userData'),
    );
    assert.equal(path.basename(userDataPath), 'InkRead');
    const appIcon = await electronApp.evaluate(
      ({ nativeImage }, iconPath) => {
        const image = nativeImage.createFromPath(iconPath);
        return { empty: image.isEmpty(), size: image.getSize() };
      },
      path.join(projectRoot, 'assets', 'icons', 'icon.png'),
    );
    assert.equal(appIcon.empty, false);
    assert.deepEqual(appIcon.size, { width: 1024, height: 1024 });
    await page.locator('.welcome').waitFor({ timeout: 20000 });
    assert.equal(
      (await page.locator('.welcome-description').textContent())?.includes('阅读偏好'),
      false,
    );
    await resizeWindow(electronApp);
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(screenshotDirectory, '01-welcome-light.png'),
    });

    assert.equal(await page.locator('.sidebar-actions').count(), 0);
    assert.equal(await page.locator('.sidebar-action').count(), 0);
    await page
      .locator('.sidebar-content')
      .click({ button: 'right', position: { x: 12, y: 12 } });
    await page
      .getByRole('menuitem', { name: '打开文件', exact: true })
      .waitFor({ timeout: 5000 });
    await page
      .getByRole('menuitem', { name: '打开文件夹', exact: true })
      .waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.locator('.context-menu').waitFor({ state: 'detached', timeout: 5000 });

    await openSettings(page);
    await page.locator('.settings-tab-view').waitFor();
    const settingsBox = await page.locator('.settings-tab-view').boundingBox();
    assert.ok(settingsBox && settingsBox.x > 20 && settingsBox.y > 20);
    assert.equal(await page.locator('.document-tab-settings.is-active').count(), 1);
    assert.equal(await page.locator('.document-tab').count(), 1);
    assert.equal(
      await page.locator('#settings-nav-theme').getAttribute('aria-current'),
      'page',
    );
    assert.equal(
      await page.locator('.theme-card[data-theme-card="system"]').getAttribute('aria-pressed'),
      'true',
    );
    await page.waitForTimeout(250);
    await page.locator('.theme-card[data-theme-card="dark"]').click();
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.theme === 'dark' &&
        getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() ===
          '#14171c' &&
        document
          .querySelector('.theme-card[data-theme-card="dark"]')
          ?.getAttribute('aria-pressed') === 'true',
    );
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(screenshotDirectory, '02-settings-dark.png'),
    });

    await selectSettingsCategory(page, 'editor');
    assert.equal(await page.locator('#setting-view-mode').inputValue(), 'edit');
    assert.equal(
      await page.locator('#setting-auto-save').getAttribute('aria-checked'),
      'true',
    );

    await selectSettingsCategory(page, 'general');
    await page.selectOption('#setting-language', 'en');
    await page.locator('.settings-nav-title', { hasText: 'Settings' }).waitFor();
    await page.locator('.settings-panel-title', { hasText: 'General' }).waitFor();
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    await page.waitForFunction(() => document.title === 'Settings · InkRead');
    assert.equal(
      (await page.locator('.sidebar-brand-text strong').textContent())?.trim(),
      'InkRead',
    );
    assert.equal(
      await page.locator('button[aria-label="Settings"]').count(),
      1,
    );
    await page.waitForTimeout(450);
    let menuLabels = await electronApp.evaluate(
      ({ Menu }) => Menu.getApplicationMenu()?.items.map((item) => item.label) ?? [],
    );
    assert.ok(menuLabels.includes('File'));
    await page.screenshot({
      path: path.join(screenshotDirectory, '02b-settings-english.png'),
    });

    await selectSettingsCategory(page, 'data');
    const settingsPaths = await page.locator('.settings-path-value').allTextContents();
    assert.ok(
      settingsPaths.includes(userDataPath),
      `data directory path missing: ${userDataPath}`,
    );
    assert.ok(
      settingsPaths.includes(themesDirectory),
      `themes directory path missing: ${themesDirectory}`,
    );
    assert.equal(await page.locator('#theme-install-button').count(), 1);

    await selectSettingsCategory(page, 'general');
    await page.selectOption('#setting-language', 'zh');
    await page.locator('.settings-nav-title', { hasText: '设置' }).waitFor();
    await page.locator('.settings-panel-title', { hasText: '通用' }).waitFor();
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    await page.waitForFunction(() => document.title === '设置 · 墨读');
    assert.equal(
      (await page.locator('.sidebar-brand-text strong').textContent())?.trim(),
      '墨读',
    );
    await page.waitForTimeout(450);
    menuLabels = await electronApp.evaluate(
      ({ Menu }) => Menu.getApplicationMenu()?.items.map((item) => item.label) ?? [],
    );
    assert.ok(menuLabels.includes('文件'));
    assert.equal(menuLabels.includes('File'), false);

    await closeSettings(page);
    await page.locator('.welcome').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => document.title === '墨读');
    assert.equal(await page.locator('.document-tab').count(), 0);
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(screenshotDirectory, '03-welcome-dark.png'),
    });
    assert.deepEqual(pageErrors, []);
  } finally {
    await closeApp(electronApp);
  }

  const database = await createDatabase({ filePath: databasePath });
  try {
    assert.equal(database.getSettings().theme, 'dark');
    assert.equal(database.getSettings().globalTheme, '');
    assert.deepEqual(database.getSettings().partThemes, {});
    assert.equal(database.getSettings().language, 'zh');
    assert.equal(database.getSettings().autoSave, true);
    assert.equal(database.getRecentFiles().length, 0);
    database.setSessionTabs(
      [fixtureFile, path.join(fixtureFolder, 'guides', 'reading.md')],
      fixtureFile,
    );
    database.setSessionFolders([fixtureFolder, secondFixtureFolder]);
    database.updateSettings({
      theme: 'light',
      fontFamily: 'serif',
      fontSize: 17,
      lineHeight: 1.8,
      contentWidth: 820,
      sidebarOpen: true,
      tocOpen: true,
    });
  } finally {
    database.dispose();
  }
}

async function phaseTwo() {
  log('阶段 2/6：文档页签、多目录、所见即所得编辑与保存、原格式切换、阅读页、YAML 元信息、文件树、目录、图片、高亮、本地链接、文件管理、复制剪切粘贴、拖拽移动、删除与移除确认、实时监听、文件夹移除与数据库');
  const electronApp = await launchApp();
  let page;
  let pageErrors = [];
  try {
    page = await electronApp.firstWindow();
    pageErrors = capturePageErrors(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    await resizeWindow(electronApp);
    await page.waitForTimeout(600);
    assert.equal(await page.locator('.milkdown-top-bar').count(), 0);

    const fileMenuLabels = await electronApp.evaluate(({ Menu }) => {
      const fileMenu = Menu.getApplicationMenu()?.items.find(
        (item) => item.label === '文件' || item.label === 'File',
      );
      return fileMenu?.submenu?.items.map((item) => item.label ?? item.type) ?? [];
    });
    assert.equal(fileMenuLabels.includes('保存'), true);
    assert.equal(fileMenuLabels.includes('重新载入当前文件'), false);
    assert.equal(fileMenuLabels.includes('关闭窗口'), false);
    const viewMenuLabels = await electronApp.evaluate(({ Menu }) => {
      const viewMenu = Menu.getApplicationMenu()?.items.find(
        (item) => item.label === '视图' || item.label === 'View',
      );
      return viewMenu?.submenu?.items.map((item) => item.label ?? item.type) ?? [];
    });
    assert.equal(viewMenuLabels.includes('切换原格式 / 视图格式'), true);
    assert.equal(viewMenuLabels.some((label) => label.includes('设置')), false);
    await page.keyboard.press(`${primaryModifier}+Comma`);
    await page.locator('.settings-tab-view').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('.document-tab-settings.is-active').count(), 1);
    await closeSettings(page);

    const documentTabs = page.locator('.document-tab');
    await documentTabs.first().waitFor({ timeout: 10000 });
    assert.equal(await documentTabs.count(), 2);
    assert.deepEqual(
      (await page.locator('.document-tab-main').allTextContents()).map((text) =>
        text.trim(),
      ),
      ['demo.md', 'reading.md'],
    );
    assert.equal(await page.locator('.document-tab.is-active').count(), 1);
    assert.equal(await page.locator('.sidebar-tabs').count(), 0);
    assert.equal(await page.locator('.sidebar-tab').count(), 0);
    const fixtureRoot = folderSection(page, 'fixtures');
    const secondRoot = folderSection(page, 'second-fixtures');
    assert.equal(await page.locator('.folder-section').count(), 2);
    assert.equal(await fixtureRoot.count(), 1);
    assert.equal(await secondRoot.count(), 1);
    await secondRoot
      .locator('.tree-file', { hasText: 'second-notes.md' })
      .waitFor({ timeout: 10000 });

    const aboutOpened = await electronApp.evaluate(({ Menu }) => {
      function clickAbout(items) {
        for (const item of items) {
          if (typeof item.label === 'string' && /^关于.*墨读$/.test(item.label.trim())) {
            if (typeof item.click === 'function') {
              item.click();
              return true;
            }
          }
          if (item.submenu && clickAbout(item.submenu.items)) {
            return true;
          }
        }
        return false;
      }
      return clickAbout(Menu.getApplicationMenu()?.items ?? []);
    });
    assert.equal(aboutOpened, true);
    await page.locator('.about-dialog').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => {
      const dialog = document.querySelector('.about-dialog');
      return dialog !== null && getComputedStyle(dialog).opacity === '1';
    });
    assert.equal(await page.locator('.settings-tab-view').count(), 0);
    const aboutText = await page.locator('.about-dialog').textContent();
    assert.ok(aboutText?.includes('开发人员'));
    assert.ok(aboutText?.includes('ztkool'));
    assert.ok(aboutText?.includes(packageVersion));
    await page.screenshot({
      path: path.join(screenshotDirectory, '03b-about-dialog.png'),
    });
    await page.keyboard.press('Escape');
    await page.locator('.about-dialog').waitFor({ state: 'detached', timeout: 5000 });

    assert.equal(await page.locator('.markdown-body').count(), 0);
    assert.equal(
      await page.locator('.markdown-editor .ProseMirror h1').first().textContent(),
      '把 Markdown 读成一本书',
    );
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    const editorFrontmatter = page.locator('.markdown-editor .frontmatter-card');
    await editorFrontmatter.waitFor({ timeout: 10000 });
    assert.ok((await editorFrontmatter.textContent())?.includes('文章元信息'));
    const editorImage = page.locator('.markdown-editor .ProseMirror img').first();
    await editorImage.waitFor({ timeout: 10000 });
    assert.ok(
      (await editorImage.getAttribute('src'))?.startsWith('mdlocal://image/'),
    );
    await page.screenshot({
      path: path.join(screenshotDirectory, '03c-editor.png'),
    });

    const editor = page.locator('.markdown-editor .ProseMirror');
    await editor.click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('自动保存冒烟标记');
    await page.waitForTimeout(1300);
    assert.ok(fs.readFileSync(fixtureFile, 'utf8').includes('自动保存冒烟标记'));
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    fs.appendFileSync(fixtureFile, '\n\n外部更新冒烟标记\n', 'utf8');
    await page.waitForFunction(
      () =>
        document
          .querySelector('.markdown-editor .ProseMirror')
          ?.textContent?.includes('外部更新冒烟标记'),
      null,
      { timeout: 10000 },
    );

    await page.keyboard.press(`${primaryModifier}+/`);
    await page.locator('.source-editor-shell').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.markdown-editor .ProseMirror').count(), 0);
    assert.equal(
      (await page.locator('.source-editor-title').textContent())?.trim(),
      '原格式',
    );
    const sourceInput = page.locator('.source-editor-input');
    const sourceValue = await sourceInput.inputValue();
    assert.ok(sourceValue.startsWith('---'));
    assert.ok(sourceValue.includes('# 把 Markdown 读成一本书'));
    await page.screenshot({
      path: path.join(screenshotDirectory, '03d-source.png'),
    });
    await sourceInput.click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('原格式冒烟标记');
    await page.waitForTimeout(1300);
    assert.ok(fs.readFileSync(fixtureFile, 'utf8').includes('原格式冒烟标记'));
    await page.keyboard.press(`${primaryModifier}+/`);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.source-editor-shell').count(), 0);
    await page.waitForFunction(
      () =>
        document
          .querySelector('.markdown-editor .ProseMirror')
          ?.textContent?.includes('原格式冒烟标记'),
      null,
      { timeout: 10000 },
    );
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );

    await page.waitForTimeout(250);
    const sourceModeToggled = await electronApp.evaluate(({ Menu }) => {
      function clickItem(items) {
        for (const item of items) {
          if (item.label === '切换原格式 / 视图格式') {
            if (typeof item.click === 'function') {
              item.click();
              return true;
            }
          }
          if (item.submenu && clickItem(item.submenu.items)) {
            return true;
          }
        }
        return false;
      }
      return clickItem(Menu.getApplicationMenu()?.items ?? []);
    });
    assert.equal(sourceModeToggled, true);
    await page.locator('.source-editor-shell').waitFor({ timeout: 10000 });
    await page.waitForTimeout(200);
    await page.locator('.source-editor-switch').click();
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.source-editor-shell').count(), 0);

    await page.getByRole('button', { name: '切换到阅读视图' }).click();
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 10000 });

    assert.equal(
      await page
        .locator('.markdown-body h1')
        .first()
        .evaluate((element) => element.firstChild?.textContent?.trim()),
      '把 Markdown 读成一本书',
    );
    const metadataText = await page.locator('.frontmatter-card').textContent();
    assert.ok(metadataText?.includes('文章元信息'));
    assert.ok(metadataText?.includes('标题'));
    assert.ok(metadataText?.includes('墨读'));
    assert.ok(metadataText?.includes('阅读器'));
    const renderedBodyText = await page.locator('.markdown-body').textContent();
    assert.equal(renderedBodyText?.includes('author:'), false);
    assert.equal(renderedBodyText?.includes('description:'), false);
    assert.ok((await page.locator('.tree-row.tree-file').count()) >= 2);
    await page.locator('.tree-directory', { hasText: 'guides' }).click();
    await page.locator('.tree-file', { hasText: 'reading.md' }).waitFor();
    assert.ok((await page.locator('.tree-row.tree-file').count()) >= 3);
    assert.ok((await page.locator('.toc-item').count()) >= 5);
    assert.ok((await page.locator('.code-block .hljs-keyword').count()) > 0);

    const imageSource = await page.locator('.markdown-body img').first().getAttribute('src');
    assert.ok(imageSource && imageSource.startsWith('mdlocal://image/'));
    await page.waitForFunction(
      () => {
        const image = document.querySelector('.markdown-body img');
        return Boolean(image && image.complete && image.naturalWidth > 0);
      },
      null,
      { timeout: 10000 },
    );

    await page.screenshot({
      path: path.join(screenshotDirectory, '04-reader-light.png'),
    });

    const scrollElement = page.locator('.reader-scroll');
    await scrollElement.evaluate((element) => {
      element.scrollTop = Math.round((element.scrollHeight - element.clientHeight) * 0.46);
    });
    await page.waitForTimeout(900);

    const scrollTop = await scrollElement.evaluate((element) => element.scrollTop);
    assert.ok(scrollTop > 200);
    await page.locator('.toc-item', { hasText: '代码高亮' }).click();
    await page.waitForTimeout(700);

    const copyButton = page.locator('.code-copy').first();
    await copyButton.click();
    const clipboardText = await electronApp.evaluate(({ clipboard }) => clipboard.readText());
    assert.ok(clipboardText.includes('interface ReaderConfig'));

    const guideLink = page.locator('.markdown-body a', { hasText: '阅读指南' }).first();
    await guideLink.click();
    await ensureReadMode(page, 'reading.md');
    await page.locator('.markdown-body h1', { hasText: '阅读指南' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.document-tab').count(), 2);
    assert.equal(
      (await page.locator('.document-tab.is-active .document-tab-main').textContent())?.trim(),
      'reading.md',
    );

    await page.screenshot({
      path: path.join(screenshotDirectory, '05-reader-guide-light.png'),
    });

    await openSettings(page);
    await page.locator('.theme-card[data-theme-card="dark"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.waitForTimeout(350);
    await closeSettings(page);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(screenshotDirectory, '06-reader-dark.png'),
    });

    const demoTab = page.locator('.document-tab', { hasText: 'demo.md' });
    await demoTab.locator('.document-tab-main').click();
    await page
      .locator('.markdown-body h1', { hasText: '把 Markdown 读成一本书' })
      .waitFor({ timeout: 10000 });
    await page.waitForTimeout(700);
    const restoredScrollTop = await page
      .locator('.reader-scroll')
      .evaluate((element) => element.scrollTop);
    assert.ok(restoredScrollTop > 150);

    const externalFile = path.join(fixtureFolder, 'external-watch.md');
    fs.writeFileSync(externalFile, '# External watch\n', 'utf8');
    await page
      .locator('.tree-file', { hasText: 'external-watch.md' })
      .waitFor({ timeout: 10000 });
    fs.rmSync(externalFile);
    await page
      .locator('.tree-file', { hasText: 'external-watch.md' })
      .waitFor({ state: 'detached', timeout: 10000 });

    await createEntryFromPlus(page, '新建 Markdown 文件', 'smoke-note');
    const smokeNote = page.locator('.tree-file', { hasText: 'smoke-note.md' });
    await smokeNote.waitFor({ timeout: 10000 });
    await smokeNote.click({ button: 'right' });
    await page.screenshot({
      path: path.join(screenshotDirectory, '07-file-menu.png'),
    });
    await chooseMenuItem(page, '重命名');
    await page.waitForTimeout(260);
    await page.screenshot({
      path: path.join(screenshotDirectory, '08-rename-dialog.png'),
    });
    await submitFileDialog(page, 'smoke-renamed');
    const smokeRenamed = page.locator('.tree-file', { hasText: 'smoke-renamed.md' });
    await smokeRenamed.waitFor({ timeout: 10000 });
    assert.equal(await smokeNote.count(), 0);
    await smokeRenamed.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await page.waitForTimeout(220);
    await page.screenshot({
      path: path.join(screenshotDirectory, '09-delete-dialog.png'),
    });
    assert.equal(
      (await page.locator('.dialog-confirm').textContent())?.trim(),
      '移到废纸篓',
    );
    await page.locator('.action-dialog .secondary-button').click();
    await page.locator('.action-dialog').waitFor({ state: 'detached' });
    await smokeRenamed.waitFor({ timeout: 5000 });
    await smokeRenamed.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await page.locator('.action-dialog').waitFor({ timeout: 5000 });
    await submitFileDialog(page);
    await smokeRenamed.waitFor({ state: 'detached', timeout: 10000 });

    await createEntryFromPlus(page, '新建文件夹', 'smoke-folder');
    const smokeFolder = page.locator('.tree-directory', { hasText: 'smoke-folder' });
    await smokeFolder.waitFor({ timeout: 10000 });
    await smokeFolder.click();
    const smokeFolderBranch = page.locator('.tree-branch', { hasText: 'smoke-folder' });
    await smokeFolderBranch.locator('.tree-empty').waitFor({ timeout: 5000 });

    await page.locator('.tree-file', { hasText: 'demo.md' }).click({ button: 'right' });
    await chooseMenuItem(page, '复制');
    await smokeFolder.click({ button: 'right' });
    await chooseMenuItem(page, '粘贴');
    await smokeFolderBranch
      .locator('.tree-file', { hasText: 'demo.md' })
      .waitFor({ timeout: 10000 });

    await smokeFolder.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeFolder.waitFor({ state: 'detached', timeout: 10000 });

    await createEntryFromPlus(page, '新建 Markdown 文件', 'smoke-cut');
    const smokeCut = page.locator('.tree-file', { hasText: 'smoke-cut.md' });
    await smokeCut.waitFor({ timeout: 10000 });
    await createEntryFromPlus(page, '新建文件夹', 'smoke-move-target');
    const smokeMoveTarget = page.locator('.tree-directory', { hasText: 'smoke-move-target' });
    await smokeMoveTarget.waitFor({ timeout: 10000 });
    await smokeCut.click({ button: 'right' });
    await chooseMenuItem(page, '剪切');
    await smokeMoveTarget.click({ button: 'right' });
    await chooseMenuItem(page, '粘贴');
    await smokeCut.waitFor({ state: 'detached', timeout: 10000 });
    await smokeMoveTarget.click();
    const smokeMoveTargetBranch = page.locator('.tree-branch', { hasText: 'smoke-move-target' });
    await smokeMoveTargetBranch
      .locator('.tree-file', { hasText: 'smoke-cut.md' })
      .waitFor({ timeout: 10000 });
    await smokeMoveTarget.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeMoveTarget.waitFor({ state: 'detached', timeout: 10000 });

    await createEntryFromPlus(page, '新建 Markdown 文件', 'smoke-drag');
    const smokeDrag = page.locator('.tree-file', { hasText: 'smoke-drag.md' });
    await smokeDrag.waitFor({ timeout: 10000 });
    await createEntryFromPlus(page, '新建文件夹', 'smoke-drag-target');
    const smokeDragTarget = page.locator('.tree-directory', { hasText: 'smoke-drag-target' });
    await smokeDragTarget.waitFor({ timeout: 10000 });
    await smokeDrag.dragTo(smokeDragTarget);
    await smokeDrag.waitFor({ state: 'detached', timeout: 10000 });
    await smokeDragTarget.click();
    const smokeDragBranch = page.locator('.tree-branch', { hasText: 'smoke-drag-target' });
    await smokeDragBranch
      .locator('.tree-file', { hasText: 'smoke-drag.md' })
      .waitFor({ timeout: 10000 });
    await smokeDragTarget.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeDragTarget.waitFor({ state: 'detached', timeout: 10000 });

    await createEntryFromPlus(page, '新建 Markdown 文件', 'smoke-key');
    const smokeKey = page.locator('.tree-file', { hasText: 'smoke-key.md' });
    await smokeKey.waitFor({ timeout: 10000 });
    await createEntryFromPlus(page, '新建文件夹', 'smoke-key-target');
    const smokeKeyTarget = page.locator('.tree-directory', { hasText: 'smoke-key-target' });
    await smokeKeyTarget.waitFor({ timeout: 10000 });
    await smokeKey.focus();
    await page.keyboard.press(`${primaryModifier}+C`);
    await smokeKeyTarget.click({ button: 'right' });
    await page
      .getByRole('menuitem', { name: '粘贴', exact: true })
      .waitFor({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.locator('.context-menu').waitFor({ state: 'detached' });
    await smokeKeyTarget.focus();
    await page.keyboard.press(`${primaryModifier}+V`);
    await smokeKeyTarget.click();
    const smokeKeyBranch = page.locator('.tree-branch', { hasText: 'smoke-key-target' });
    await smokeKeyBranch
      .locator('.tree-file', { hasText: 'smoke-key.md' })
      .waitFor({ timeout: 10000 });
    await smokeKeyTarget.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeKeyTarget.waitFor({ state: 'detached', timeout: 10000 });
    await smokeKey.waitFor({ timeout: 10000 });
    await smokeKey.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeKey.waitFor({ state: 'detached', timeout: 10000 });

    await page.locator('.tree-file', { hasText: 'demo.md' }).click({ button: 'right' });
    await chooseMenuItem(page, '重命名');
    await submitFileDialog(page, 'demo-renamed');
    await page.locator('.toolbar-title', { hasText: 'demo-renamed.md' }).waitFor({ timeout: 10000 });
    await page
      .locator('.markdown-body h1', { hasText: '把 Markdown 读成一本书' })
      .waitFor({ timeout: 10000 });
    const renamedDemoFile = page.locator('.tree-file', { hasText: 'demo-renamed.md' });
    await renamedDemoFile.waitFor({ timeout: 10000 });
    await renamedDemoFile.click({ button: 'right' });
    await chooseMenuItem(page, '重命名');
    await submitFileDialog(page, 'demo');
    await page.locator('.toolbar-title', { hasText: 'demo.md' }).waitFor({ timeout: 10000 });
    await page.locator('.tree-file', { hasText: 'demo.md' }).waitFor({ timeout: 10000 });
    await renamedDemoFile.waitFor({ state: 'detached', timeout: 10000 });

    const pageErrorCountBeforeActiveMove = pageErrors.length;
    await createEntryFromPlus(page, '新建文件夹', 'smoke-active-target');
    const smokeActiveTarget = page.locator('.tree-directory', { hasText: 'smoke-active-target' });
    await smokeActiveTarget.waitFor({ timeout: 10000 });
    await page.locator('.tree-file', { hasText: 'demo.md' }).click({ button: 'right' });
    await chooseMenuItem(page, '剪切');
    await smokeActiveTarget.click({ button: 'right' });
    await chooseMenuItem(page, '粘贴');
    await page
      .locator('.document-directory', { hasText: 'smoke-active-target' })
      .waitFor({ timeout: 10000 });
    const smokeActiveBranch = page.locator('.tree-branch', { hasText: 'smoke-active-target' });
    const nestedDemo = smokeActiveBranch.locator('.tree-file', { hasText: 'demo.md' });
    await nestedDemo.waitFor({ timeout: 10000 });
    await page.waitForTimeout(900);
    await nestedDemo.click({ button: 'right' });
    await chooseMenuItem(page, '剪切');
    await fixtureRoot.locator('.folder-header').click({ button: 'right' });
    await chooseMenuItem(page, '粘贴');
    await page.waitForFunction(
      () =>
        !document.querySelector('.document-directory')?.textContent?.includes('smoke-active-target'),
      null,
      { timeout: 10000 },
    );
    await page.locator('.markdown-body h1', { hasText: '把 Markdown 读成一本书' }).waitFor({
      timeout: 10000,
    });
    await page.waitForTimeout(900);
    assert.equal(await page.locator('.tree-file', { hasText: 'demo.md' }).count(), 1);
    await smokeActiveTarget.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    await smokeActiveTarget.waitFor({ state: 'detached', timeout: 10000 });
    // 移动带相对图片的文章时，中间目录会产生一次预期内的资源 404。
    const activeMoveErrors = pageErrors.splice(pageErrorCountBeforeActiveMove);
    for (const error of activeMoveErrors) {
      if (
        !error.startsWith(
          'console: Failed to load resource: the server responded with a status of 404',
        )
      ) {
        pageErrors.push(error);
      }
    }

    await createEntryFromPlus(page, '新建 Markdown 文件', 'smoke-active');
    const smokeActive = page.locator('.tree-file', { hasText: 'smoke-active.md' });
    await smokeActive.waitFor({ timeout: 10000 });
    await smokeActive.click();
    await page.locator('.toolbar-title', { hasText: 'smoke-active.md' }).waitFor({ timeout: 10000 });
    await ensureReadMode(page, 'smoke-active.md');
    await page.locator('.document-meta').waitFor({ timeout: 10000 });
    await smokeActive.click({ button: 'right' });
    await chooseMenuItem(page, '删除');
    await submitFileDialog(page);
    const readingTab = page.locator('.document-tab', { hasText: 'reading.md' });
    await readingTab.waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.document-tab').count(), 2);
    await page
      .locator('.document-tab.is-active', { hasText: 'reading.md' })
      .waitFor({ timeout: 10000 });
    await smokeActive.waitFor({ state: 'detached', timeout: 10000 });

    const globalDemoTab = page.locator('.document-tab', { hasText: 'demo.md' });
    await openSettings(page);
    await selectSettingsCategory(page, 'editor');
    assert.equal(await page.locator('#setting-view-mode').inputValue(), 'read');
    await page.selectOption('#setting-view-mode', 'edit');
    await page.waitForTimeout(300);
    await closeSettings(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 10000 });
    await globalDemoTab.locator('.document-tab-main').click();
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.markdown-body').count(), 0);
    await page.getByRole('button', { name: '切换到阅读视图' }).click();
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 10000 });
    await readingTab.locator('.document-tab-main').click();
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.markdown-editor').count(), 0);
    await globalDemoTab.locator('.document-tab-main').click();
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 10000 });

    await readingTab.locator('.document-tab-close').click();
    await readingTab.waitFor({ state: 'detached', timeout: 10000 });
    assert.equal(await page.locator('.document-tab').count(), 1);
    assert.equal(
      (await page.locator('.document-tab.is-active .document-tab-main').textContent())?.trim(),
      'demo.md',
    );

    await page.locator('.tree-file', { hasText: 'demo.md' }).click();
    await page
      .locator('.markdown-body h1', { hasText: '把 Markdown 读成一本书' })
      .waitFor({ timeout: 10000 });
    await page.locator('.toolbar-title', { hasText: 'demo.md' }).waitFor({ timeout: 10000 });

    await openSettings(page);
    await selectSettingsCategory(page, 'editor');
    const autoSaveSwitch = page.locator('#setting-auto-save');
    assert.equal(await autoSaveSwitch.getAttribute('aria-checked'), 'true');
    await autoSaveSwitch.click();
    await page.waitForFunction(
      () => document.querySelector('#setting-auto-save')?.getAttribute('aria-checked') === 'false',
    );
    await page.waitForTimeout(300);
    await closeSettings(page);

    await page.getByRole('button', { name: '切换到编辑模式' }).click();
    const manualEditor = page.locator('.markdown-editor .ProseMirror');
    await manualEditor.waitFor({ timeout: 10000 });
    await manualEditor.click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('ctxmenutest');
    for (let index = 0; index < 'ctxmenutest'.length; index += 1) {
      await page.keyboard.press('Shift+ArrowLeft');
    }
    assert.equal(
      await page.evaluate(() => window.getSelection()?.toString()),
      'ctxmenutest',
    );
    await manualEditor
      .getByText('ctxmenutest', { exact: true })
      .click({ button: 'right' });
    await page.locator('.context-menu').waitFor({ timeout: 5000 });
    await page.getByRole('menuitem', { name: '标题', exact: true }).hover();
    await page.locator('.context-submenu').waitFor({ timeout: 5000 });
    await page.getByRole('menuitem', { name: '二级标题', exact: true }).click();
    await page.waitForTimeout(250);
    assert.equal(
      await manualEditor.locator('h2', { hasText: 'ctxmenutest' }).count(),
      1,
    );
    assert.equal(await page.locator('.milkdown-top-bar').count(), 0);

    await manualEditor.click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('手动保存冒烟标记');
    for (let index = 0; index < '手动保存冒烟标记'.length; index += 1) {
      await page.keyboard.press('Shift+ArrowLeft');
    }
    assert.equal(
      await page.evaluate(() => window.getSelection()?.toString()),
      '手动保存冒烟标记',
    );
    await manualEditor
      .getByText('手动保存冒烟标记', { exact: true })
      .click({ button: 'right' });
    await page.locator('.context-menu').waitFor({ timeout: 5000 });
    await page.getByRole('menuitem', { name: '粗体', exact: true }).click();
    await page.waitForTimeout(250);
    assert.equal(
      await manualEditor
        .locator('strong', { hasText: '手动保存冒烟标记' })
        .count(),
      1,
    );
    await page.waitForTimeout(900);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '未保存',
    );
    assert.equal(
      fs.readFileSync(fixtureFile, 'utf8').includes('手动保存冒烟标记'),
      false,
    );
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('手动保存冒烟标记'),
      ),
      true,
    );
    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(900);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    assert.ok(fs.readFileSync(fixtureFile, 'utf8').includes('手动保存冒烟标记'));
    const savedFormatted = fs.readFileSync(fixtureFile, 'utf8');
    assert.ok(savedFormatted.includes('**手动保存冒烟标记**'));
    assert.ok(savedFormatted.includes('## ctxmenutest'));
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('手动保存冒烟标记'),
      ),
      false,
    );
    assert.equal(await page.locator('.toolbar button[aria-label="保存"]').count(), 0);

    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(300);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('干净保存后再编辑冒烟标记');
    await page.waitForTimeout(250);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '未保存',
    );
    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(800);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    assert.ok(
      fs.readFileSync(fixtureFile, 'utf8').includes('干净保存后再编辑冒烟标记'),
    );

    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('换行冒烟标记');
    await page.waitForTimeout(250);
    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(800);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    const newlineSaved = fs.readFileSync(fixtureFile, 'utf8');
    assert.ok(newlineSaved.includes('换行冒烟标记'));
    assert.equal(/<br\s*\/?>/i.test(newlineSaved), false);

    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('关闭确认冒烟标记');
    await page.waitForTimeout(250);
    await page.locator('.document-tab.is-active .document-tab-close').click();
    await page.locator('.unsaved-dialog').waitFor({ timeout: 5000 });
    assert.equal(
      (await page.locator('#unsaved-dialog-title').textContent())?.trim(),
      '未保存的修改',
    );
    await page.waitForFunction(
      () => document.activeElement?.textContent?.trim() === '保存并关闭',
    );
    await page.locator('.unsaved-dialog .secondary-button').click();
    await page.locator('.unsaved-dialog').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.document-tab').count(), 1);
    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(800);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    assert.ok(fs.readFileSync(fixtureFile, 'utf8').includes('关闭确认冒烟标记'));

    await openSettings(page);
    await selectSettingsCategory(page, 'editor');
    const autoSaveSwitchAgain = page.locator('#setting-auto-save');
    assert.equal(await autoSaveSwitchAgain.getAttribute('aria-checked'), 'false');
    await autoSaveSwitchAgain.click();
    await page.waitForFunction(
      () => document.querySelector('#setting-auto-save')?.getAttribute('aria-checked') === 'true',
    );
    await page.waitForTimeout(300);
    await closeSettings(page);
    await page.getByRole('button', { name: '切换到阅读视图' }).click();
    await page.locator('.markdown-body').waitFor({ timeout: 10000 });

    await fixtureRoot.locator('button[aria-label="移除文件夹"]').click();
    await page.locator('.action-dialog').waitFor({ timeout: 5000 });
    assert.equal(
      (await page.locator('#file-action-title').textContent())?.trim(),
      '移除文件夹',
    );
    assert.ok(
      (await page.locator('.action-dialog-description').textContent())?.includes(
        '不会删除磁盘上的文件',
      ),
    );
    await page.waitForTimeout(220);
    await page.screenshot({
      path: path.join(screenshotDirectory, '10-remove-folder-dialog.png'),
    });
    await page.locator('.action-dialog .secondary-button').click();
    await page.locator('.action-dialog').waitFor({ state: 'detached' });
    assert.equal(await fixtureRoot.locator('.folder-header').isVisible(), true);
    await fixtureRoot.locator('button[aria-label="移除文件夹"]').click();
    await page.locator('.action-dialog').waitFor({ timeout: 5000 });
    await submitFileDialog(page);
    await fixtureRoot.waitFor({ state: 'detached', timeout: 10000 });
    assert.equal(await page.locator('.folder-section').count(), 1);
    assert.equal(await secondRoot.locator('.folder-header').isVisible(), true);
    assert.ok(
      (await page.locator('.markdown-body h1').first().textContent())?.includes(
        '把 Markdown 读成一本书',
      ),
    );

    await secondRoot.locator('button[aria-label="移除文件夹"]').click();
    await page.locator('.action-dialog').waitFor({ timeout: 5000 });
    await submitFileDialog(page);
    await page
      .locator('.sidebar-empty', { hasText: '还没有打开文件夹' })
      .waitFor({ timeout: 10000 });
    assert.ok(
      (await page.locator('.markdown-body h1').first().textContent())?.includes(
        '把 Markdown 读成一本书',
      ),
    );
    await page.waitForTimeout(300);
    assert.deepEqual(pageErrors, []);
  } finally {
    await closeApp(electronApp);
  }

  const database = await createDatabase({ filePath: databasePath });
  try {
    const settings = database.getSettings();
    const recentPaths = database.getRecentFiles().map((file) => file.path);
    const recentNames = recentPaths.map((filePath) => path.basename(filePath));
    assert.equal(settings.theme, 'dark');
    assert.equal(settings.globalTheme, '');
    assert.deepEqual(settings.partThemes, {});
    assert.equal(settings.sidebarOpen, true);
    assert.equal(settings.tocOpen, true);
    assert.equal(settings.autoSave, true);
    assert.ok(recentPaths.includes(fixtureFile));
    assert.ok(recentPaths.includes(path.join(fixtureFolder, 'guides', 'reading.md')));
    assert.ok(database.getRecentFile(fixtureFile).scrollRatio > 0);
    assert.equal(database.getSession().lastFile, fixtureFile);
    assert.deepEqual(database.getSession().openFiles, [fixtureFile]);
    assert.deepEqual(database.getSession().openFolders, []);
    assert.deepEqual(
      recentNames.filter(
        (name) => name.startsWith('smoke-') || name === 'external-watch.md',
      ),
      [],
    );
    assert.equal(
      recentPaths.includes(path.join(fixtureFolder, 'smoke-active-target', 'demo.md')),
      false,
    );
  } finally {
    database.dispose();
  }
}

async function phaseThree() {
  log('阶段 3/6：本地草稿缓存、异常退出恢复与丢弃清除');
  assert.deepEqual(readDraftContents(), []);

  const database = await createDatabase({ filePath: databasePath });
  try {
    database.updateSettings({ autoSave: false, viewMode: 'edit' });
    database.setSessionTabs([fixtureFile], fixtureFile);
    database.setSessionFolders([]);
  } finally {
    database.dispose();
  }

  let electronApp = await launchApp();
  try {
    let page = await electronApp.firstWindow();
    let pageErrors = capturePageErrors(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    await page.waitForTimeout(600);

    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.type('本地草稿恢复冒烟标记');
    await page.waitForTimeout(900);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '未保存',
    );
    assert.equal(
      fs.readFileSync(fixtureFile, 'utf8').includes('本地草稿恢复冒烟标记'),
      false,
    );
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('本地草稿恢复冒烟标记'),
      ),
      true,
    );

    const child = electronApp.process();
    const exited = new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      child.once('exit', resolve);
    });
    child.kill('SIGKILL');
    await exited;
    await new Promise((resolve) => setTimeout(resolve, 400));
    try {
      await electronApp.close();
    } catch {
    }
    electronApp = null;

    electronApp = await launchApp();
    page = await electronApp.firstWindow();
    pageErrors = capturePageErrors(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    await page.waitForTimeout(500);
    assert.ok(
      (
        await page.locator('.markdown-editor .ProseMirror').innerText()
      ).includes('本地草稿恢复冒烟标记'),
    );
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '未保存',
    );
    assert.equal(
      fs.readFileSync(fixtureFile, 'utf8').includes('本地草稿恢复冒烟标记'),
      false,
    );

    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(900);
    assert.equal(
      (await page.locator('.toolbar-save-status').textContent())?.trim(),
      '已保存',
    );
    assert.ok(
      fs.readFileSync(fixtureFile, 'utf8').includes('本地草稿恢复冒烟标记'),
    );
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('本地草稿恢复冒烟标记'),
      ),
      false,
    );

    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.type('本地草稿丢弃冒烟标记');
    await page.waitForTimeout(900);
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('本地草稿丢弃冒烟标记'),
      ),
      true,
    );
    await page.locator('.document-tab.is-active .document-tab-close').click();
    await page.locator('.unsaved-dialog').waitFor({ timeout: 5000 });
    await page.locator('.unsaved-dialog .danger-button').click();
    await page.locator('.unsaved-dialog').waitFor({ state: 'detached' });
    await page.locator('.document-tab').waitFor({ state: 'detached', timeout: 10000 });
    await page.waitForTimeout(400);
    assert.equal(
      readDraftContents().some((content) =>
        content.includes('本地草稿丢弃冒烟标记'),
      ),
      false,
    );
    assert.equal(
      fs.readFileSync(fixtureFile, 'utf8').includes('本地草稿丢弃冒烟标记'),
      false,
    );
    assert.deepEqual(pageErrors, []);
  } finally {
    if (electronApp) {
      await closeApp(electronApp);
    }
  }
}

async function phaseFour() {
  log('阶段 4/6：Mermaid 图表渲染、代码块语言下拉框与阅读视图');

  const mermaidFile = path.join(fixtureFolder, 'mermaid-smoke.md');
  fs.writeFileSync(
    mermaidFile,
    [
      '# Mermaid 冒烟',
      '',
      '```mermaid',
      'flowchart TD',
      '    A["打开文档"] --> B{"是否有草稿？"}',
      '    B -- "有" --> C["恢复草稿"]',
      '    B -- "没有" --> D["读取磁盘"]',
      '```',
      '',
      '```js',
      'const languagePickerSmoke = true;',
      '```',
      '',
      '图表后正文。',
      '',
    ].join('\n'),
    'utf8',
  );

  const database = await createDatabase({ filePath: databasePath });
  try {
    database.updateSettings({ autoSave: false, viewMode: 'edit', language: 'zh' });
    database.setSessionTabs([mermaidFile], mermaidFile);
    database.setSessionFolders([]);
  } finally {
    database.dispose();
  }

  const electronApp = await launchApp();
  try {
    const page = await electronApp.firstWindow();
    const pageErrors = capturePageErrors(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    const preview = page.locator('.markdown-editor .preview-panel .preview');
    await preview.locator('svg').first().waitFor({ timeout: 45000 });
    assert.ok((await preview.first().textContent())?.includes('恢复草稿'));
    assert.equal(await page.locator('.mermaid-preview-error').count(), 0);
    await page.screenshot({ path: path.join(screenshotDirectory, '04a-mermaid-edit.png') });

    const languageBlock = page.locator('.markdown-editor .milkdown-code-block', {
      hasText: 'languagePickerSmoke',
    });
    await languageBlock.locator('.language-button').click();
    await languageBlock.locator('.language-picker .search-input').waitFor();
    await languageBlock.locator('.language-picker .search-input').fill('mermaid');
    const mermaidLanguageOption = page.locator(
      '.markdown-editor .language-list-item[data-language="mermaid"]',
    );
    await mermaidLanguageOption.waitFor({ timeout: 5000 });
    assert.ok((await mermaidLanguageOption.count()) > 0);
    await languageBlock.locator('.language-button').click();
    await languageBlock
      .locator('.language-picker .list-wrapper')
      .waitFor({ state: 'detached', timeout: 5000 });

    await page.getByRole('button', { name: '切换到阅读视图' }).click();
    const diagram = page.locator('.markdown-body .mermaid-block svg');
    await diagram.first().waitFor({ timeout: 45000 });
    const block = page.locator('.markdown-body .mermaid-block');
    assert.equal(await block.getAttribute('data-mermaid-state'), 'ready');
    assert.ok((await diagram.first().textContent())?.includes('读取磁盘'));
    assert.equal(
      await page.locator('.markdown-body .mermaid-source').evaluate((element) => element.hidden),
      true,
    );
    assert.equal(
      await page.locator('.markdown-body .mermaid-error').evaluate((element) => element.hidden),
      true,
    );
    assert.equal(await page.locator('.milkdown-top-bar').count(), 0);
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(screenshotDirectory, '04b-mermaid-reading.png') });
  } finally {
    await closeApp(electronApp);
  }
}

async function phaseFive() {
  log('阶段 5/6：原生 HTML 渲染、HTML 注释隐藏与设置开关');

  const htmlFile = path.join(fixtureFolder, 'native-html-smoke.md');
  fs.writeFileSync(
    htmlFile,
    [
      '# 原生 HTML 冒烟',
      '',
      '<!-- native-comment:start -->',
      '',
      '<div class="raw-html-smoke">',
      '  <h1>H1 原生 HTML</h1>',
      '  <p>原生段落</p>',
      '</div>',
      '',
      '<script>window.__htmlSmokeInjected = true</script>',
      '',
      '<!-- native-comment:end -->',
      '',
      '| 左 | 中 | 右 |',
      '| :-- | :-: | --: |',
      '| 1 | 2 | 3 |',
      '',
      '正文。',
      '',
    ].join('\n'),
    'utf8',
  );

  const database = await createDatabase({ filePath: databasePath });
  try {
    database.updateSettings({ autoSave: false, viewMode: 'edit', language: 'zh' });
    database.setSessionTabs([htmlFile], htmlFile);
    database.setSessionFolders([]);
  } finally {
    database.dispose();
  }

  const electronApp = await launchApp();
  try {
    const page = await electronApp.firstWindow();
    const pageErrors = capturePageErrors(page);
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    await page
      .locator('.markdown-editor .md-comment-paragraph')
      .first()
      .waitFor({ state: 'attached' });
    assert.equal(await page.locator('.markdown-editor.render-html').count(), 1);
    assert.equal(
      await page.locator('.markdown-editor .md-comment-paragraph').first().isVisible(),
      false,
    );
    const editorPreview = page.locator(
      '.markdown-editor .md-html-rendered .raw-html-smoke h1',
    );
    await editorPreview.waitFor({ timeout: 10000 });
    assert.equal(await editorPreview.textContent(), 'H1 原生 HTML');
    assert.equal(
      (await page.locator('.markdown-editor .ProseMirror').innerText()).includes('raw-html-smoke'),
      false,
    );

    await page.getByRole('button', { name: '切换到阅读视图' }).click();
    await page.locator('.markdown-body .raw-html-smoke h1').waitFor({ timeout: 10000 });
    assert.equal(
      await page.locator('.markdown-body .raw-html-smoke h1').textContent(),
      'H1 原生 HTML',
    );
    assert.equal(
      await page
        .locator('.markdown-body')
        .evaluate((element) => element.innerHTML.includes('native-comment')),
      false,
    );
    assert.equal(await page.locator('.markdown-body script').count(), 0);
    assert.equal(await page.evaluate(() => window.__htmlSmokeInjected), undefined);
    assert.deepEqual(
      await page
        .locator('.markdown-body th')
        .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).textAlign)),
      ['left', 'center', 'right'],
    );
    await page.screenshot({ path: path.join(screenshotDirectory, '05a-native-html-reading.png') });

    await openSettings(page);
    await selectSettingsCategory(page, 'editor');
    const htmlSwitch = page.getByRole('switch', { name: '原生 HTML' });
    assert.equal(await htmlSwitch.getAttribute('aria-checked'), 'true');
    await htmlSwitch.click();
    await page.waitForFunction(
      () =>
        document.querySelector('#setting-render-html')?.getAttribute('aria-checked') === 'false',
    );
    await page.waitForTimeout(250);
    await closeSettings(page);
    await page
      .locator('.markdown-body .raw-html-smoke')
      .waitFor({ state: 'detached', timeout: 5000 });
    assert.ok((await page.locator('.markdown-body').innerText()).includes('native-comment'));

    await page.getByRole('button', { name: '切换到编辑模式' }).click();
    await page.locator('.markdown-editor .ProseMirror').waitFor({ timeout: 30000 });
    assert.equal(await page.locator('.markdown-editor.render-html').count(), 0);
    assert.ok(
      (await page.locator('.markdown-editor .ProseMirror').innerText()).includes('native-comment'),
    );
    await page
      .locator('.markdown-editor .md-html-rendered .raw-html-smoke h1')
      .waitFor({ state: 'hidden', timeout: 5000 });
    assert.ok(
      (await page.locator('.markdown-editor .ProseMirror').innerText()).includes('raw-html-smoke'),
    );

    await openSettings(page);
    await selectSettingsCategory(page, 'editor');
    const htmlSwitchAgain = page.getByRole('switch', { name: '原生 HTML' });
    assert.equal(await htmlSwitchAgain.getAttribute('aria-checked'), 'false');
    await htmlSwitchAgain.click();
    await page.waitForFunction(
      () =>
        document.querySelector('#setting-render-html')?.getAttribute('aria-checked') === 'true',
    );
    await page.waitForTimeout(250);
    await closeSettings(page);
    await page.locator('.markdown-editor.render-html').waitFor({ timeout: 5000 });
    await page
      .locator('.markdown-editor .md-html-rendered .raw-html-smoke h1')
      .waitFor({ timeout: 5000 });
    assert.equal(
      (await page.locator('.markdown-editor .ProseMirror').innerText()).includes('native-comment'),
      false,
    );

    await page.locator('.markdown-editor .ProseMirror').click();
    await page.keyboard.press(endShortcut);
    await page.keyboard.press('Enter');
    await page.keyboard.type('原生 HTML 冒烟标记');
    await page.waitForTimeout(600);
    await page.keyboard.press(`${primaryModifier}+S`);
    await page.waitForTimeout(900);
    const saved = fs.readFileSync(htmlFile, 'utf8');
    assert.ok(saved.includes('<!-- native-comment:start -->'));
    assert.ok(saved.includes('<!-- native-comment:end -->'));
    assert.ok(saved.includes('原生 HTML 冒烟标记'));
    assert.deepEqual(pageErrors, []);
    await page.screenshot({ path: path.join(screenshotDirectory, '05b-native-html-edit.png') });
  } finally {
    await closeApp(electronApp);
  }
}

async function phaseSix() {
  log('阶段 6/6：主题 default/system/user 分区与迁移、按部件覆盖、保存/修改/重命名、导入与持久化');
  writeSmokeTheme(
    themesDirectory,
    'smoke-global',
    {
      name: 'Smoke Global',
      description: 'Global accent override',
      version: '1.0.0',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    { 'tokens.css': ':root { --accent: #123456; }\n' },
  );
  writeSmokeTheme(
    themesDirectory,
    'smoke-sidebar',
    {
      name: 'Smoke Sidebar',
      description: 'Sidebar background override',
      version: '1.0.0',
      parts: { 'chrome.sidebar': ['sidebar.css'] },
    },
    {
      'sidebar.css':
        '.sidebar { background-color: rgb(12, 36, 60) !important; background-image: url("assets/pattern.svg") !important; }\n',
      'assets/pattern.svg':
        '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#0c243c"/></svg>',
    },
  );
  const importSourceRoot = path.join(databaseDirectory, 'theme-import-sources');
  const importedSourceTheme = writeSmokeTheme(
    importSourceRoot,
    'smoke-imported',
    {
      name: 'Smoke Imported',
      description: 'Installed from the settings UI',
      version: '1.0.0',
      appearance: 'dark',
      parts: { 'content.markdown': ['markdown.css'] },
    },
    { 'markdown.css': '.markdown-body { --smoke-imported: 1; }\n' },
  );

  const database = await createDatabase({ filePath: databasePath });
  try {
    database.updateSettings({
      language: 'zh',
      autoSave: false,
      viewMode: 'edit',
      renderHtml: true,
      sidebarOpen: true,
      tocOpen: false,
      theme: 'light',
      globalTheme: 'smoke-global',
      partThemes: { 'chrome.sidebar': 'smoke-sidebar' },
    });
    database.setSessionTabs([], null);
    database.setSessionFolders([]);
  } finally {
    database.dispose();
  }

  const electronApp = await launchApp();
  let page;
  let pageErrors = [];
  let createdThemeId = null;
  try {
    page = await electronApp.firstWindow();
    pageErrors = capturePageErrors(page);
    await page.locator('.welcome').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.themeReady === 'true' &&
        document.documentElement.dataset.theme === 'light',
    );
    // Defaults are seeded under default/<id>; legacy flat root themes migrate to user/.
    for (const themedPath of [
      path.join(themesDirectory, 'default', 'light', 'theme.json'),
      path.join(themesDirectory, 'default', 'dark', 'theme.json'),
      path.join(themesDirectory, 'user', 'smoke-global', 'theme.json'),
      path.join(themesDirectory, 'user', 'smoke-sidebar', 'theme.json'),
    ]) {
      assert.equal(fs.existsSync(themedPath), true, themedPath);
    }
    const defaultLightManifest = readThemeManifest(
      path.join(themesDirectory, 'default', 'light'),
    );
    assert.equal(defaultLightManifest.name, '默认浅色');
    assert.equal(defaultLightManifest.seedRevision, 4);
    assert.equal(Object.hasOwn(defaultLightManifest, 'extends'), false);
    const defaultDarkManifest = readThemeManifest(
      path.join(themesDirectory, 'default', 'dark'),
    );
    assert.equal(defaultDarkManifest.name, '默认深色');
    assert.equal(defaultDarkManifest.seedRevision, 4);
    assert.equal(defaultDarkManifest.extends, 'light');
    assert.equal(fs.existsSync(path.join(themesDirectory, 'system')), true);
    assert.deepEqual(
      fs.readdirSync(path.join(themesDirectory, 'system')),
      [],
      'themes/system should start empty before import',
    );
    for (const legacyPath of [
      path.join(themesDirectory, 'smoke-global'),
      path.join(themesDirectory, 'smoke-sidebar'),
      path.join(themesDirectory, 'default-light'),
      path.join(themesDirectory, 'default-dark'),
      path.join(themesDirectory, 'system', 'default-light'),
      path.join(themesDirectory, 'system', 'default-dark'),
    ]) {
      assert.equal(fs.existsSync(legacyPath), false, `legacy path still exists: ${legacyPath}`);
    }

    const initialStyles = await page.evaluate(() => {
      const sidebarStyle = getComputedStyle(document.querySelector('.sidebar'));
      return {
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
        sidebarBackground: sidebarStyle.backgroundColor,
        sidebarBackgroundImage: sidebarStyle.backgroundImage,
        themeReady: document.documentElement.dataset.themeReady,
        baseScheme: document.documentElement.dataset.theme,
      };
    });
    assert.equal(initialStyles.themeReady, 'true');
    assert.equal(initialStyles.baseScheme, 'light');
    assert.equal(initialStyles.accent, '#123456');
    assert.equal(initialStyles.sidebarBackground, 'rgb(12, 36, 60)');
    assert.ok(
      initialStyles.sidebarBackgroundImage.includes(
        'mdlocal://theme/smoke-sidebar/assets/pattern.svg',
      ),
    );

    await openSettings(page);
    await page.locator('.document-tab-settings.is-active').waitFor();
    await page.locator('.theme-card[data-theme-card="smoke-global"]').waitFor();
    assert.equal(
      await page
        .locator('.theme-card[data-theme-card="smoke-global"]')
        .getAttribute('aria-pressed'),
      'true',
    );
    assert.equal(
      await page.locator('.theme-card[data-theme-card="system"]').getAttribute('aria-pressed'),
      'false',
    );

    assert.equal(await page.locator('[data-theme-section]').count(), 3);
    const defaultSection = page.locator('[data-theme-section="default"]');
    const installedSection = page.locator('[data-theme-section="installed"]');
    const userSection = page.locator('[data-theme-section="user"]');
    await defaultSection.waitFor();
    await installedSection.waitFor();
    await userSection.waitFor();
    assert.deepEqual(
      (await defaultSection.locator('.theme-card-name').allTextContents()).map((text) =>
        text.trim(),
      ),
      ['跟随系统', '浅色', '深色'],
    );
    assert.equal(await installedSection.locator('.theme-card').count(), 0);
    assert.ok(
      (await installedSection.locator('.settings-empty').innerText()).includes(
        '还没有安装主题',
      ),
      'installed section should show its empty hint before import',
    );
    const initialUserThemeNames = (
      await userSection.locator('.theme-card-name').allTextContents()
    )
      .map((text) => text.trim())
      .sort();
    assert.deepEqual(initialUserThemeNames, ['Smoke Global', 'Smoke Sidebar']);

    // System cards are read-only; only user cards expose rename.
    for (const readOnlyCard of ['system', 'light', 'dark']) {
      assert.equal(
        await page
          .locator(
            `.theme-card-shell:has(.theme-card[data-theme-card="${readOnlyCard}"]) .theme-card-rename`,
          )
          .count(),
        0,
        `${readOnlyCard} should not expose rename`,
      );
    }
    for (const editableCard of ['smoke-global', 'smoke-sidebar']) {
      assert.equal(
        await page
          .locator(
            `.theme-card-shell:has(.theme-card[data-theme-card="${editableCard}"]) .theme-card-rename`,
          )
          .count(),
        1,
        `${editableCard} should expose rename`,
      );
    }

    const sidebarPartSelect = page.locator('.theme-part-select[data-part-id="chrome.sidebar"]');
    await sidebarPartSelect.waitFor();
    assert.equal(await page.locator('.theme-part-select').count(), 23);
    assert.equal(await sidebarPartSelect.inputValue(), 'smoke-sidebar');
    assert.equal(await page.locator('.theme-part-row.is-overridden').count(), 1);
    const initialSidebarOptions = await sidebarPartSelect
      .locator('option')
      .evaluateAll((options) =>
        options.map((option) => ({
          value: option.value,
          label: (option.textContent ?? '').trim(),
        })),
      );
    assert.equal(
      initialSidebarOptions.find((option) => option.value === 'light')?.label,
      '默认浅色',
    );
    assert.equal(
      initialSidebarOptions.find((option) => option.value === 'dark')?.label,
      '默认深色',
    );
    assert.equal(
      initialSidebarOptions.some(
        (option) => option.value === 'default-light' || option.value === 'default-dark',
      ),
      false,
      'legacy default-light/default-dark option values should not be exposed',
    );
    assert.ok(initialSidebarOptions.some((option) => option.value === 'smoke-global'));
    assert.ok(initialSidebarOptions.some((option) => option.value === 'smoke-sidebar'));
    const initialActionBar = page.locator('.settings-action-bar');
    await initialActionBar.waitFor();
    assert.equal(
      await initialActionBar.locator('[data-action="discard-overrides"]').count(),
      1,
    );
    assert.equal(
      await initialActionBar.locator('[data-action="save-modify"]').count(),
      1,
    );
    assert.ok(
      (await initialActionBar.locator('.settings-action-kicker').innerText()).includes(
        '已修改用户主题「Smoke Global」',
      ),
    );
    await sidebarPartSelect.scrollIntoViewIfNeeded();
    await waitForToastsToClear(page);
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(screenshotDirectory, '06a-theme-settings.png'),
    });

    await sidebarPartSelect.selectOption('');
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.sidebar')).backgroundColor !==
          'rgb(12, 36, 60)' && !document.querySelector('.settings-action-bar'),
    );
    assert.equal(await sidebarPartSelect.inputValue(), '');
    assert.equal(await page.locator('.theme-part-row.is-overridden').count(), 0);
    await sidebarPartSelect.selectOption('smoke-sidebar');
    await page.waitForFunction(() => {
      const sidebarStyle = getComputedStyle(document.querySelector('.sidebar'));
      return (
        sidebarStyle.backgroundColor === 'rgb(12, 36, 60)' &&
        sidebarStyle.backgroundImage.includes('pattern.svg') &&
        Boolean(document.querySelector('.settings-action-bar'))
      );
    });

    await page.locator('.theme-card[data-theme-card="light"]').click();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() ===
          '#b85c38' && !document.querySelector('.settings-action-bar'),
    );
    assert.equal(await sidebarPartSelect.inputValue(), '');
    assert.equal(await page.locator('.theme-part-row.is-overridden').count(), 0);
    assert.equal(
      await page.locator('.theme-card[data-theme-card="light"]').getAttribute('aria-pressed'),
      'true',
    );

    await sidebarPartSelect.selectOption('smoke-sidebar');
    await page.locator('.settings-action-bar').waitFor();
    const systemActionBar = page.locator('.settings-action-bar');
    assert.equal(await systemActionBar.locator('[data-action="save-modify"]').count(), 0);
    assert.equal(await systemActionBar.locator('[data-action="discard-overrides"]').count(), 0);
    assert.equal(await systemActionBar.locator('[data-action="reset-overrides"]').count(), 1);
    assert.equal(await systemActionBar.locator('[data-action="save-as"]').count(), 1);
    assert.ok(
      (await systemActionBar.locator('.settings-action-kicker').innerText()).includes(
        '只能另存为用户主题',
      ),
    );
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.sidebar')).backgroundColor ===
        'rgb(12, 36, 60)',
    );

    await systemActionBar.locator('[data-action="save-as"]').click();
    await page.locator('.settings-modal').waitFor();
    assert.equal(await page.locator('.settings-modal-backdrop').count(), 1);
    await page.locator('[data-action="confirm-save-theme"]').click();
    await page.locator('#theme-save-error').waitFor();
    assert.ok((await page.locator('#theme-save-error').innerText()).trim().length > 0);
    await page.fill('#theme-save-name', 'Smoke Habit');
    await page.locator('[data-action="confirm-save-theme"]').click();
    await page.locator('.settings-modal-backdrop').waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.theme-card-name')].some(
          (element) => element.textContent?.trim() === 'Smoke Habit',
        ) && !document.querySelector('.settings-action-bar'),
    );

    await waitForFilesystem(
      () => Boolean(findUserThemeByName('Smoke Habit')),
      'created user theme "Smoke Habit" was not written to themes/user',
    );
    const createdTheme = findUserThemeByName('Smoke Habit');
    createdThemeId = createdTheme.id;
    assert.match(createdTheme.id, /^custom-[0-9a-z]+$/);
    assert.equal(createdTheme.directory, path.join(themesDirectory, 'user', createdTheme.id));
    assert.equal(createdTheme.manifest.name, 'Smoke Habit');
    assert.equal(createdTheme.manifest.appearance, 'light');
    assert.equal(Object.hasOwn(createdTheme.manifest, 'extends'), false);
    assert.ok(createdTheme.manifest.description.includes('默认浅色'));
    assert.ok(createdTheme.manifest.description.includes('1 处区域覆盖'));
    assert.equal(Object.keys(createdTheme.manifest.parts).length, 23);
    assert.ok(Array.isArray(createdTheme.manifest.parts['chrome.sidebar']));
    const initialSidebarCss = readThemeCss(
      createdTheme.directory,
      createdTheme.manifest.parts['chrome.sidebar'][0],
    );
    const initialScopedBlocks = [
      ...initialSidebarCss.matchAll(/\.sidebar\s*\{([^}]*)\}/gs),
    ].map((match) => match[1]);
    assert.ok(
      initialScopedBlocks.some(
        (block) =>
          /--bg:\s*#f3efe6;/.test(block) && /--accent:\s*#b85c38;/.test(block),
      ),
      'created theme sidebar CSS should include scoped light tokens',
    );
    assert.match(initialSidebarCss, /rgb\(12,\s*36,\s*60\)/);
    assert.ok(initialSidebarCss.includes('pattern.svg'));
    await page
      .locator(`.theme-card[data-theme-card="${createdTheme.id}"][aria-pressed="true"]`)
      .waitFor();
    assert.equal(
      await page
        .locator(
          `.theme-card-shell:has(.theme-card[data-theme-card="${createdTheme.id}"]) .theme-card-rename`,
        )
        .count(),
      1,
    );
    await page.waitForFunction(() => {
      const sidebarStyle = getComputedStyle(document.querySelector('.sidebar'));
      return (
        sidebarStyle.backgroundColor === 'rgb(12, 36, 60)' &&
        sidebarStyle.backgroundImage.includes('pattern.svg')
      );
    });
    await page.locator('.settings-tab-scroll').evaluate((element) => {
      element.scrollTop = 0;
    });
    await waitForToastsToClear(page);
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(screenshotDirectory, '06b-theme-saved.png'),
    });

    // Modify the user theme in place: replace the sidebar override with default light.
    await sidebarPartSelect.selectOption('light');
    await page.locator('.settings-action-bar').waitFor();
    const userActionBar = page.locator('.settings-action-bar');
    assert.equal(await userActionBar.locator('[data-action="discard-overrides"]').count(), 1);
    assert.equal(await userActionBar.locator('[data-action="save-modify"]').count(), 1);
    assert.ok(
      (await userActionBar.locator('.settings-action-kicker').innerText()).includes('用户主题'),
    );
    await userActionBar.locator('[data-action="save-modify"]').click();
    await page.locator('.settings-action-bar').waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForTimeout(300);

    const backupDirectories = hiddenThemeEntries(
      path.join(themesDirectory, 'user'),
      `.legacy-${createdTheme.id}-`,
    );
    assert.equal(backupDirectories.length, 1, 'update should create one hidden backup');
    const backupDirectory = path.join(themesDirectory, 'user', backupDirectories[0]);
    const backupManifest = readThemeManifest(backupDirectory);
    assert.equal(backupManifest.name, 'Smoke Habit');
    const backupSidebarCss = readThemeCss(
      backupDirectory,
      backupManifest.parts['chrome.sidebar'][0],
    );
    assert.ok(backupSidebarCss.includes('pattern.svg'));

    const modifiedManifest = readThemeManifest(createdTheme.directory);
    assert.equal(modifiedManifest.name, 'Smoke Habit');
    assert.equal(modifiedManifest.appearance, 'light');
    assert.equal(Object.hasOwn(modifiedManifest, 'extends'), false);
    assert.equal(Object.keys(modifiedManifest.parts).length, 23);
    const modifiedSidebarCss = readThemeCss(
      createdTheme.directory,
      modifiedManifest.parts['chrome.sidebar'][0],
    );
    assert.notEqual(modifiedSidebarCss, initialSidebarCss);
    const modifiedScopedBlocks = [
      ...modifiedSidebarCss.matchAll(/\.sidebar\s*\{([^}]*)\}/gs),
    ].map((match) => match[1]);
    assert.ok(
      modifiedScopedBlocks.some(
        (block) =>
          /--bg:\s*#f3efe6;/.test(block) && /--accent:\s*#b85c38;/.test(block),
      ),
      'modified theme sidebar CSS should include scoped light tokens',
    );
    assert.equal(
      modifiedSidebarCss.includes('rgb(12, 36, 60)'),
      false,
      'old smoke sidebar CSS should be gone after light override',
    );
    assert.equal(
      modifiedSidebarCss.includes('pattern.svg'),
      false,
      'old sidebar pattern should be gone after light override',
    );
    await page.waitForFunction(() => {
      const sidebarStyle = getComputedStyle(document.querySelector('.sidebar'));
      return (
        sidebarStyle.backgroundColor !== 'rgb(12, 36, 60)' &&
        !sidebarStyle.backgroundImage.includes('pattern.svg')
      );
    });
    await page
      .locator(`.theme-card[data-theme-card="${createdTheme.id}"][aria-pressed="true"]`)
      .waitFor();

    // Rename the user theme; folder id stays stable.
    await page
      .locator(
        `.theme-card-shell:has(.theme-card[data-theme-card="${createdTheme.id}"]) .theme-card-rename`,
      )
      .click();
    await page.locator('.settings-modal').waitFor();
    await page.fill('#theme-rename-name', 'Smoke Habit Renamed');
    await page.locator('[data-action="confirm-rename-theme"]').click();
    await page.locator('.settings-modal-backdrop').waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForFunction(
      (themeId) =>
        document
          .querySelector(`.theme-card[data-theme-card="${themeId}"] .theme-card-name`)
          ?.textContent?.trim() === 'Smoke Habit Renamed',
      createdTheme.id,
    );
    const renamedManifest = readThemeManifest(createdTheme.directory);
    assert.equal(renamedManifest.name, 'Smoke Habit Renamed');
    assert.equal(
      fs.existsSync(path.join(themesDirectory, 'user', createdTheme.id, 'theme.json')),
      true,
    );
    assert.equal(
      await page
        .locator(`.theme-card[data-theme-card="${createdTheme.id}"][aria-pressed="true"]`)
        .count(),
      1,
    );

    // Import a theme package from the Data category; v2 installs into themes/system.
    await selectSettingsCategory(page, 'data');
    await electronApp.evaluate(
      ({ dialog }, sourcePath) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [sourcePath],
        });
      },
      importedSourceTheme,
    );
    await page.locator('#theme-install-button').click();
    await waitForFilesystem(
      () =>
        fs.existsSync(
          path.join(themesDirectory, 'system', 'smoke-imported', 'theme.json'),
        ),
      'imported theme was not installed into themes/system/smoke-imported',
    );
    assert.equal(
      fs.existsSync(path.join(themesDirectory, 'user', 'smoke-imported', 'theme.json')),
      false,
      'import must not write into themes/user',
    );
    await page.waitForFunction(() => !document.querySelector('#theme-refresh-button')?.disabled);
    await page.locator('#theme-refresh-button').click();
    await page.waitForTimeout(450);
    await page.waitForFunction(() => !document.querySelector('#theme-refresh-button')?.disabled);

    const installedDirectory = path.join(themesDirectory, 'system', 'smoke-imported');
    const installedManifestBefore = fs.readFileSync(
      path.join(installedDirectory, 'theme.json'),
      'utf8',
    );
    await selectSettingsCategory(page, 'theme');
    const importedCard = page.locator('.theme-card[data-theme-card="smoke-imported"]');
    await importedCard.waitFor({ timeout: 10000 });
    assert.equal(
      (await importedCard.locator('.theme-card-name').innerText()).trim(),
      'Smoke Imported',
    );
    assert.equal(
      await installedSection.locator('.theme-card').count(),
      1,
      'installed section should list the imported theme',
    );
    assert.equal(
      await installedSection.locator('.settings-empty').count(),
      0,
      'installed empty hint should disappear after import',
    );
    assert.equal(
      await page
        .locator(
          '.theme-card-shell:has(.theme-card[data-theme-card="smoke-imported"]) .theme-card-rename',
        )
        .count(),
      0,
      'installed card must not expose rename',
    );
    const sidebarOptionsAfterImport = await page
      .locator('.theme-part-select[data-part-id="chrome.sidebar"] option')
      .evaluateAll((options) => options.map((option) => option.value));
    assert.ok(sidebarOptionsAfterImport.includes('smoke-imported'));

    // Select the installed theme as a read-only global base and override a region.
    await importedCard.click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('.theme-card[data-theme-card="smoke-imported"]')
          ?.getAttribute('aria-pressed') === 'true' &&
        document.documentElement.dataset.theme === 'dark',
    );
    await sidebarPartSelect.selectOption('smoke-sidebar');
    await page.locator('.settings-action-bar').waitFor();
    const installedActionBar = page.locator('.settings-action-bar');
    assert.equal(
      await installedActionBar.locator('[data-action="save-modify"]').count(),
      0,
    );
    assert.equal(
      await installedActionBar.locator('[data-action="discard-overrides"]').count(),
      0,
    );
    assert.equal(
      await installedActionBar.locator('[data-action="reset-overrides"]').count(),
      1,
    );
    assert.equal(
      await installedActionBar.locator('[data-action="save-as"]').count(),
      1,
    );
    assert.ok(
      (await installedActionBar.locator('.settings-action-kicker').innerText()).includes(
        '只能另存为用户主题',
      ),
    );
    await page.waitForFunction(() => {
      const sidebarStyle = getComputedStyle(document.querySelector('.sidebar'));
      return (
        sidebarStyle.backgroundColor === 'rgb(12, 36, 60)' &&
        sidebarStyle.backgroundImage.includes('pattern.svg')
      );
    });
    await page.locator('.settings-tab-scroll').evaluate((element) => {
      element.scrollTop = 0;
    });
    await waitForToastsToClear(page);
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(screenshotDirectory, '06c-theme-imported.png'),
    });

    // Save the installed base + override as a new user theme, exercising name
    // validation against installed themes and appearance/description propagation.
    await installedActionBar.locator('[data-action="save-as"]').click();
    await page.locator('.settings-modal').waitFor();
    await page.fill('#theme-save-name', 'Smoke Imported');
    await page.locator('[data-action="confirm-save-theme"]').click();
    await page.locator('#theme-save-error').waitFor();
    assert.ok(
      (await page.locator('#theme-save-error').innerText()).includes('Smoke Imported'),
      'duplicate name validation should cover installed themes',
    );
    await page.fill('#theme-save-name', 'Installed Habit');
    await page.locator('[data-action="confirm-save-theme"]').click();
    await page.locator('.settings-modal-backdrop').waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.theme-card-name')].some(
          (element) => element.textContent?.trim() === 'Installed Habit',
        ) && !document.querySelector('.settings-action-bar'),
    );
    await waitForFilesystem(
      () => Boolean(findUserThemeByName('Installed Habit')),
      'user theme "Installed Habit" was not written to themes/user',
    );
    const installedHabit = findUserThemeByName('Installed Habit');
    assert.ok(installedHabit);
    assert.notEqual(installedHabit.id, createdThemeId);
    assert.match(installedHabit.id, /^custom-[0-9a-z]+$/);
    assert.equal(
      installedHabit.directory,
      path.join(themesDirectory, 'user', installedHabit.id),
    );
    assert.equal(installedHabit.manifest.name, 'Installed Habit');
    assert.equal(installedHabit.manifest.appearance, 'dark');
    assert.equal(Object.hasOwn(installedHabit.manifest, 'extends'), false);
    assert.equal(Object.keys(installedHabit.manifest.parts).length, 23);
    assert.ok(installedHabit.manifest.description.includes('Smoke Imported'));
    assert.ok(installedHabit.manifest.description.includes('1 处区域覆盖'));
    const installedHabitMarkdownCss = readThemeCss(
      installedHabit.directory,
      installedHabit.manifest.parts['content.markdown'][0],
    );
    assert.ok(
      installedHabitMarkdownCss.includes('--smoke-imported: 1'),
      'saved theme should bake the installed base content.markdown CSS',
    );
    const installedHabitSidebarCss = readThemeCss(
      installedHabit.directory,
      installedHabit.manifest.parts['chrome.sidebar'][0],
    );
    const installedHabitScopedBlocks = [
      ...installedHabitSidebarCss.matchAll(/\.sidebar\s*\{([^}]*)\}/gs),
    ].map((match) => match[1]);
    assert.ok(
      installedHabitScopedBlocks.some(
        (block) =>
          /--bg:\s*#f3efe6;/.test(block) && /--accent:\s*#b85c38;/.test(block),
      ),
      'installed-base saved theme should carry scoped smoke-sidebar light tokens',
    );
    assert.ok(installedHabitSidebarCss.includes('pattern.svg'));
    await page
      .locator(`.theme-card[data-theme-card="${installedHabit.id}"][aria-pressed="true"]`)
      .waitFor();
    assert.equal(
      await importedCard.getAttribute('aria-pressed'),
      'false',
      'installed source should no longer be selected after save-as',
    );
    assert.equal(
      fs.readFileSync(path.join(installedDirectory, 'theme.json'), 'utf8'),
      installedManifestBefore,
      'installed theme manifest must stay unchanged',
    );
    assert.deepEqual(
      fs.readdirSync(installedDirectory).filter((name) => name.startsWith('.legacy-')),
      [],
      'installed theme should not be modified or backed up',
    );
    await page.locator('.settings-tab-scroll').evaluate((element) => {
      element.scrollTop = 0;
    });
    await waitForToastsToClear(page);
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(screenshotDirectory, '06d-theme-installed-saved.png'),
    });

    // Restore the original renamed user theme as the final selected theme.
    await page.locator(`.theme-card[data-theme-card="${createdTheme.id}"]`).click();
    await page.waitForFunction(
      (themeId) =>
        document
          .querySelector(`.theme-card[data-theme-card="${themeId}"]`)
          ?.getAttribute('aria-pressed') === 'true' &&
        document.documentElement.dataset.theme === 'light' &&
        !document.querySelector('.settings-action-bar'),
      createdTheme.id,
    );
    assert.equal(
      await page
        .locator(`.theme-card[data-theme-card="${installedHabit.id}"][aria-pressed="true"]`)
        .count(),
      0,
    );
  } finally {
    await closeApp(electronApp);
  }

  const finalManifest = createdThemeId
    ? readThemeManifest(path.join(themesDirectory, 'user', createdThemeId))
    : null;
  assert.ok(finalManifest, 'created theme id was not captured');
  assert.equal(finalManifest.name, 'Smoke Habit Renamed');
  assert.equal(finalManifest.appearance, 'light');
  const finalInstalledHabit = findUserThemeByName('Installed Habit');
  assert.ok(finalInstalledHabit, 'installed-base saved user theme is missing after close');
  assert.notEqual(finalInstalledHabit.id, createdThemeId);
  assert.equal(finalInstalledHabit.manifest.name, 'Installed Habit');
  assert.equal(finalInstalledHabit.manifest.appearance, 'dark');
  assert.ok(finalInstalledHabit.manifest.description.includes('Smoke Imported'));
  assert.equal(
    fs.existsSync(path.join(themesDirectory, 'system', 'smoke-imported', 'theme.json')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(themesDirectory, 'user', 'smoke-imported', 'theme.json')),
    false,
    'installed theme must remain under themes/system',
  );

  const finalDatabase = await createDatabase({ filePath: databasePath });
  try {
    const settings = finalDatabase.getSettings();
    assert.equal(settings.globalTheme, createdThemeId);
    assert.deepEqual(settings.partThemes, {});
    assert.equal(settings.theme, 'light');
  } finally {
    finalDatabase.dispose();
  }
  assert.deepEqual(pageErrors, []);
}

async function main() {
  try {
    await phaseOne();
    await phaseTwo();
    await phaseThree();
    await phaseFour();
    await phaseFive();
    await phaseSix();
    log(`冒烟测试通过。截图已保存到 ${screenshotDirectory}`);
    log(`测试数据库：${databasePath}`);
  } finally {
    fs.rmSync(databaseDirectory, { recursive: true, force: true });
    fs.rmSync(userDataRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
