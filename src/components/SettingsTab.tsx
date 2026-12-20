import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  BookOpen,
  Database,
  Info,
  Palette,
  PenLine,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { AppInfo, Settings, ToastKind } from '../types';
import type {
  ThemeCreatePayload,
  ThemeDescriptor,
  ThemeRenamePayload,
  ThemeUpdatePayload,
} from '../themes/types';
import { translate, type TranslationKey } from '../lib/i18n';
import { useI18n } from '../lib/i18n-react';
import {
  formatError,
  RenameThemeModal,
  SaveThemeModal,
  type ThemeNameValidation,
} from './SettingsTabModals';
import {
  AboutSettingsPanel,
  DataSettingsPanel,
  EditorSettingsPanel,
  GeneralSettingsPanel,
  ReadingSettingsPanel,
} from './SettingsTabParts';
import {
  buildThemePanelContext,
  getAutoThemeDescription,
  getEffectiveAppearance,
  normalizeThemeSourceId,
  SettingsThemePanel,
} from './SettingsThemePanel';

export interface SettingsTabProps {
  settings: Settings;
  appInfo: AppInfo;
  themes: ThemeDescriptor[];
  onChange: (patch: Partial<Settings>) => void;
  onNotify: (message: string, kind?: ToastKind) => void;
  onRefreshThemes: () => Promise<void>;
  onInstallTheme: () => Promise<void>;
  onOpenThemesDirectory: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onCreateTheme: (payload: ThemeCreatePayload) => Promise<ThemeDescriptor>;
  onUpdateTheme: (payload: ThemeUpdatePayload) => Promise<ThemeDescriptor>;
  onRenameTheme: (payload: ThemeRenamePayload) => Promise<ThemeDescriptor>;
}

type CategoryId = 'general' | 'theme' | 'reading' | 'editor' | 'data' | 'about';

interface CategoryDef {
  id: CategoryId;
  labelKey: TranslationKey;
  keywordsKey: TranslationKey;
}

const CATEGORIES: readonly CategoryDef[] = [
  { id: 'general', labelKey: 'settings.nav.general', keywordsKey: 'settings.keywords.general' },
  { id: 'theme', labelKey: 'settings.nav.theme', keywordsKey: 'settings.keywords.theme' },
  { id: 'reading', labelKey: 'settings.nav.reading', keywordsKey: 'settings.keywords.reading' },
  { id: 'editor', labelKey: 'settings.nav.editor', keywordsKey: 'settings.keywords.editor' },
  { id: 'data', labelKey: 'settings.nav.data', keywordsKey: 'settings.keywords.data' },
  { id: 'about', labelKey: 'settings.nav.about', keywordsKey: 'settings.keywords.about' },
];

const CATEGORY_ICONS = {
  general: SlidersHorizontal,
  theme: Palette,
  reading: BookOpen,
  editor: PenLine,
  data: Database,
  about: Info,
} as const;

export function SettingsTab({
  settings,
  appInfo,
  themes,
  onChange,
  onNotify,
  onRefreshThemes,
  onInstallTheme,
  onOpenThemesDirectory,
  onClearHistory,
  onCreateTheme,
  onUpdateTheme,
  onRenameTheme,
}: SettingsTabProps) {
  const { language, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<CategoryId>('theme');
  const [search, setSearch] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ThemeDescriptor | null>(null);
  const [updating, setUpdating] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const themeContext = useMemo(
    () => buildThemePanelContext(settings, themes, t),
    [settings, themes, t],
  );

  const reservedThemeNames = useMemo(() => {
    const reserved = new Set<string>();
    for (const languageCode of ['zh', 'en'] as const) {
      reserved.add(translate(languageCode, 'settings.themeSystem').trim().toLocaleLowerCase());
      reserved.add(translate(languageCode, 'settings.themeLight').trim().toLocaleLowerCase());
      reserved.add(translate(languageCode, 'settings.themeDark').trim().toLocaleLowerCase());
    }
    return reserved;
  }, []);

  useEffect(() => {
    if (activeCategory !== 'theme') {
      scrollRef.current?.scrollTo({ top: 0 });
    }
  }, [activeCategory]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLocaleLowerCase() === 'k') {
        if (saveOpen || renameTarget) {
          return;
        }
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [renameTarget, saveOpen]);

  function filterCategories(query: string): CategoryDef[] {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      return [...CATEGORIES];
    }
    return CATEGORIES.filter((category) =>
      `${t(category.labelKey)} ${t(category.keywordsKey)}`
        .toLocaleLowerCase()
        .includes(normalized),
    );
  }

  const matchedCategories = filterCategories(search);

  function handleSearchChange(value: string) {
    setSearch(value);
    const normalized = value.trim().toLocaleLowerCase();
    if (!normalized) {
      return;
    }
    const matches = filterCategories(value);
    if (matches.length > 0 && !matches.some((category) => category.id === activeCategory)) {
      setActiveCategory(matches[0].id);
    }
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && search) {
      event.preventDefault();
      event.stopPropagation();
      setSearch('');
    }
  }

  function handleSelectGlobal(cardKey: string) {
    if (cardKey === themeContext.selectedKey) {
      return;
    }
    const hadOverrides = themeContext.overrides.length > 0;
    if (cardKey === 'system') {
      onChange({ theme: 'system', globalTheme: '', partThemes: {} });
    } else if (cardKey === 'light' || cardKey === 'dark') {
      onChange({ theme: cardKey, globalTheme: '', partThemes: {} });
    } else {
      const theme = themeContext.themes.find(
        (item) =>
          item.id === cardKey &&
          (item.scope === 'system' || item.scope === 'user'),
      );
      if (!theme) {
        return;
      }
      onChange({ theme: theme.appearance, globalTheme: theme.id, partThemes: {} });
    }
    if (hadOverrides) {
      onNotify(t('toast.themeOverridesCleared'), 'info');
    }
  }

  function handlePartOverrideChange(partId: string, themeId: string) {
    const next = { ...themeContext.partThemes };
    const normalized = normalizeThemeSourceId(themeId);
    if (normalized) {
      next[partId] = normalized;
    } else {
      delete next[partId];
    }
    onChange({ partThemes: next });
  }

  function handleClearOverrides() {
    if (themeContext.overrides.length === 0) {
      return;
    }
    const isUserBase = themeContext.explicitGlobal?.scope === 'user';
    onChange({ partThemes: {} });
    onNotify(
      t(isUserBase ? 'toast.overridesDiscarded' : 'toast.overridesReset'),
      'info',
    );
  }

  function handleSaveAs() {
    if (themeContext.overrides.length === 0) {
      return;
    }
    setSaveOpen(true);
  }

  function handleOpenRename(theme: ThemeDescriptor) {
    if (theme.scope !== 'user') {
      return;
    }
    setRenameTarget(theme);
  }

  async function handleSaveModify() {
    const explicitBase = themeContext.explicitGlobal;
    if (!explicitBase || explicitBase.scope !== 'user' || updating) {
      return;
    }
    setUpdating(true);
    try {
      await onUpdateTheme({
        id: explicitBase.id,
        partThemes: { ...themeContext.partThemes },
      });
      onNotify(t('toast.themeUpdated', { name: explicitBase.name }), 'success');
    } catch (error) {
      onNotify(
        t('toast.themeUpdateFailed', { error: formatError(error) }),
        'error',
      );
    } finally {
      setUpdating(false);
    }
  }

  function validateThemeName(
    rawName: string,
    excludeId: string | null,
  ): ThemeNameValidation {
    const name = rawName.trim();
    if (!name) {
      return { ok: false, error: t('theme.nameErrorRequired') };
    }
    if (name.length > 40) {
      return { ok: false, error: t('theme.nameErrorTooLong') };
    }
    const normalized = name.toLocaleLowerCase();
    if (reservedThemeNames.has(normalized)) {
      return { ok: false, error: t('theme.nameErrorReserved', { name }) };
    }
    const duplicate = themes.some(
      (theme) =>
        theme.id !== excludeId &&
        theme.name.trim().toLocaleLowerCase() === normalized,
    );
    if (duplicate) {
      return { ok: false, error: t('theme.nameErrorDuplicate', { name }) };
    }
    return { ok: true, name };
  }

  async function submitSaveTheme(name: string) {
    const explicitBase = themeContext.explicitGlobal;
    await onCreateTheme({
      name,
      appearance: getEffectiveAppearance(settings, explicitBase),
      globalThemeId: explicitBase?.id ?? null,
      partThemes: { ...themeContext.partThemes },
    });
    setSaveOpen(false);
    onNotify(t('toast.themeSaved', { name }), 'success');
  }

  async function submitRenameTheme(name: string) {
    const target = renameTarget;
    if (!target) {
      return;
    }
    await onRenameTheme({ id: target.id, name });
    setRenameTarget(null);
    onNotify(t('toast.themeRenamed', { name }), 'success');
  }

  const compositionRows = themeContext.overrides.map((entry) => ({
    label: entry.part.label[language],
    value: entry.sourceLabel,
  }));
  const autoDescription = getAutoThemeDescription(themeContext, t);
  const explicitBase = themeContext.explicitGlobal;
  const saveNotes = [t('theme.saveNoteNew')];
  if (!explicitBase) {
    if (settings.theme === 'system') {
      saveNotes.push(
        t('theme.saveNoteFollowSystem', { appearance: themeContext.appearanceLabel }),
      );
    } else {
      saveNotes.push(
        t('theme.saveNoteFixedAppearance', { appearance: themeContext.appearanceLabel }),
      );
    }
  } else if (explicitBase.scope !== 'user') {
    saveNotes.push(
      t('theme.saveNoteFixedAppearance', { appearance: themeContext.appearanceLabel }),
    );
  }

  const searchShortcut = appInfo.platform === 'darwin' ? '⌘K' : 'Ctrl K';

  return (
    <section className="settings-tab-view" aria-label={t('settings.aria')}>
      <aside className="settings-tab-nav" aria-label={t('settings.navAria')}>
        <div className="settings-nav-head">
          <span className="settings-nav-eyebrow">{t('settings.eyebrow')}</span>
          <h1 className="settings-nav-title">{t('settings.title')}</h1>
          <label className="settings-search">
            <Search
              className="settings-search-icon"
              size={15}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              id="settings-search-input"
              className="settings-search-input"
              type="search"
              value={search}
              placeholder={t('settings.searchPlaceholder')}
              aria-label={t('settings.searchLabel')}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => handleSearchChange(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            <kbd className="settings-search-kbd" aria-hidden="true">
              {searchShortcut}
            </kbd>
          </label>
        </div>

        <nav className="settings-nav-list" aria-label={t('settings.navAria')}>
          {matchedCategories.map((category) => {
            const Icon = CATEGORY_ICONS[category.id];
            const isActive = category.id === activeCategory;
            return (
              <button
                key={category.id}
                id={`settings-nav-${category.id}`}
                type="button"
                data-settings-category={category.id}
                className={`settings-nav-item${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveCategory(category.id)}
              >
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                <span>{t(category.labelKey)}</span>
              </button>
            );
          })}
          {matchedCategories.length === 0 ? (
            <p className="settings-nav-empty" role="status">
              {t('settings.searchEmpty')}
            </p>
          ) : null}
        </nav>

        <div className="settings-nav-foot">
          <span className="settings-nav-dot" aria-hidden="true" />
          <span>{t('settings.autoSaveNote')}</span>
        </div>
      </aside>

      {activeCategory === 'theme' ? (
        <SettingsThemePanel
          context={themeContext}
          updating={updating}
          onSelectGlobal={handleSelectGlobal}
          onPartOverrideChange={handlePartOverrideChange}
          onClearOverrides={handleClearOverrides}
          onSaveAs={handleSaveAs}
          onSaveModify={() => void handleSaveModify()}
          onRenameTheme={handleOpenRename}
        />
      ) : (
        <div className="settings-tab-main">
          <div className="settings-tab-scroll" ref={scrollRef}>
            {activeCategory === 'general' ? (
              <GeneralSettingsPanel settings={settings} onChange={onChange} />
            ) : null}
            {activeCategory === 'reading' ? (
              <ReadingSettingsPanel settings={settings} onChange={onChange} />
            ) : null}
            {activeCategory === 'editor' ? (
              <EditorSettingsPanel settings={settings} onChange={onChange} />
            ) : null}
            {activeCategory === 'data' ? (
              <DataSettingsPanel
                appInfo={appInfo}
                onInstallTheme={onInstallTheme}
                onRefreshThemes={onRefreshThemes}
                onOpenThemesDirectory={onOpenThemesDirectory}
                onClearHistory={onClearHistory}
                onNotify={onNotify}
              />
            ) : null}
            {activeCategory === 'about' ? <AboutSettingsPanel appInfo={appInfo} /> : null}
          </div>
        </div>
      )}

      {saveOpen ? (
        <SaveThemeModal
          baseLabel={themeContext.baseLabel}
          compositionRows={compositionRows}
          autoDescription={autoDescription}
          notes={saveNotes}
          validateName={(rawName) => validateThemeName(rawName, null)}
          onSubmit={submitSaveTheme}
          onClose={() => setSaveOpen(false)}
        />
      ) : null}

      {renameTarget ? (
        <RenameThemeModal
          initialName={renameTarget.name}
          validateName={(rawName) => validateThemeName(rawName, renameTarget.id)}
          onSubmit={submitRenameTheme}
          onClose={() => setRenameTarget(null)}
        />
      ) : null}
    </section>
  );
}
