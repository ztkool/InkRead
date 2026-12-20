import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, ChevronDown, Pencil, X } from 'lucide-react';
import type { Settings } from '../types';
import type { ThemeBaseScheme, ThemeDescriptor } from '../themes/types';
import {
  THEME_PARTS,
  type ThemePartGroup,
  type ThemePartId,
} from '../themes/parts';
import type { TranslationKey, TranslationParams } from '../lib/i18n';
import { useI18n } from '../lib/i18n-react';
import { SettingsPanelHeader } from './SettingsTabParts';

export type Translator = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

export interface ThemeOverrideEntry {
  part: (typeof THEME_PARTS)[number];
  sourceId: string;
  sourceLabel: string;
}

export interface ThemePanelContext {
  themes: ThemeDescriptor[];
  installedThemes: ThemeDescriptor[];
  userThemes: ThemeDescriptor[];
  explicitGlobal: ThemeDescriptor | null;
  selectedKey: string;
  baseLabel: string;
  appearance: ThemeBaseScheme;
  appearanceLabel: string;
  overrides: ThemeOverrideEntry[];
  partThemes: Record<string, string>;
}

const DEFAULT_THEME_IDS: Record<ThemeBaseScheme, string> = {
  light: 'light',
  dark: 'dark',
};

const LEGACY_DEFAULT_THEME_IDS: Record<string, string> = {
  'default-light': 'light',
  'default-dark': 'dark',
};

export function normalizeThemeSourceId(rawId: string): string {
  const trimmed = rawId.trim();
  return LEGACY_DEFAULT_THEME_IDS[trimmed] ?? trimmed;
}

/**
 * Preview-only fallback palette. Real previews always read the theme
 * descriptor's tokens first; these values only fill gaps while a descriptor
 * has not provided tokens yet.
 */
const FALLBACK_PREVIEW_TOKENS: Record<ThemeBaseScheme, Record<string, string>> = {
  light: {
    '--bg': '#f3efe6',
    '--bg-elevated': '#fbf9f4',
    '--panel': '#f7f3eb',
    '--surface': '#fffdf9',
    '--surface-2': '#f0eadf',
    '--text': '#27241f',
    '--text-soft': '#514b42',
    '--muted': '#857d70',
    '--border': '#e3dbcd',
    '--border-strong': '#d4c9b8',
    '--accent': '#b85c38',
    '--accent-strong': '#98472a',
    '--accent-soft': 'rgba(184, 92, 56, 0.11)',
    '--shadow-sm': '0 1px 2px rgba(45, 35, 20, 0.05)',
  },
  dark: {
    '--bg': '#101216',
    '--bg-elevated': '#171a20',
    '--panel': '#14171c',
    '--surface': '#181c22',
    '--surface-2': '#222730',
    '--text': '#eae4d9',
    '--text-soft': '#c4beb3',
    '--muted': '#928c80',
    '--border': '#282d36',
    '--border-strong': '#353b46',
    '--accent': '#de9a5d',
    '--accent-strong': '#f0b274',
    '--accent-soft': 'rgba(222, 154, 93, 0.14)',
    '--shadow-sm': '0 1px 2px rgba(0, 0, 0, 0.22)',
  },
};

const GROUP_DEFS: ReadonlyArray<{
  id: ThemePartGroup;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
}> = [
  {
    id: 'chrome',
    titleKey: 'theme.group.chrome',
    descriptionKey: 'theme.groupDesc.chrome',
  },
  {
    id: 'content',
    titleKey: 'theme.group.content',
    descriptionKey: 'theme.groupDesc.content',
  },
  {
    id: 'overlay',
    titleKey: 'theme.group.overlay',
    descriptionKey: 'theme.groupDesc.overlay',
  },
  {
    id: 'base',
    titleKey: 'theme.group.base',
    descriptionKey: 'theme.groupDesc.base',
  },
  {
    id: 'system',
    titleKey: 'theme.group.system',
    descriptionKey: 'theme.groupDesc.system',
  },
];

const PART_HINT_KEYS: Record<ThemePartId, TranslationKey> = {
  'base.tokens': 'theme.partHint.base.tokens',
  'base.controls': 'theme.partHint.base.controls',
  'base.brand': 'theme.partHint.base.brand',
  'chrome.shell': 'theme.partHint.chrome.shell',
  'chrome.toolbar': 'theme.partHint.chrome.toolbar',
  'chrome.sidebar': 'theme.partHint.chrome.sidebar',
  'chrome.tabs': 'theme.partHint.chrome.tabs',
  'chrome.workspace': 'theme.partHint.chrome.workspace',
  'content.welcome': 'theme.partHint.content.welcome',
  'content.reader': 'theme.partHint.content.reader',
  'content.markdown': 'theme.partHint.content.markdown',
  'content.editor': 'theme.partHint.content.editor',
  'content.source-editor': 'theme.partHint.content.source-editor',
  'content.toc': 'theme.partHint.content.toc',
  'content.frontmatter': 'theme.partHint.content.frontmatter',
  'overlay.settings': 'theme.partHint.overlay.settings',
  'overlay.file-dialog': 'theme.partHint.overlay.file-dialog',
  'overlay.unsaved-dialog': 'theme.partHint.overlay.unsaved-dialog',
  'overlay.about-dialog': 'theme.partHint.overlay.about-dialog',
  'overlay.context-menu': 'theme.partHint.overlay.context-menu',
  'overlay.toasts': 'theme.partHint.overlay.toasts',
  'overlay.drop': 'theme.partHint.overlay.drop',
  'system.boot-fatal': 'theme.partHint.system.boot-fatal',
};

export function getSystemAppearance(): ThemeBaseScheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getEffectiveAppearance(
  settings: Settings,
  explicitGlobal: ThemeDescriptor | null,
): ThemeBaseScheme {
  if (explicitGlobal) {
    return explicitGlobal.appearance;
  }
  if (settings.theme === 'system') {
    return getSystemAppearance();
  }
  return settings.theme === 'dark' ? 'dark' : 'light';
}

export function getDefaultTheme(
  themes: ThemeDescriptor[],
  scheme: ThemeBaseScheme,
): ThemeDescriptor | null {
  return (
    themes.find(
      (theme) => theme.scope === 'default' && theme.id === DEFAULT_THEME_IDS[scheme],
    ) ??
    themes.find((theme) => theme.scope === 'default' && theme.appearance === scheme) ??
    themes.find((theme) => theme.id === DEFAULT_THEME_IDS[scheme]) ??
    themes.find((theme) => theme.appearance === scheme) ??
    null
  );
}

export function resolveExplicitGlobal(
  themes: ThemeDescriptor[],
  settings: Settings,
): ThemeDescriptor | null {
  if (!settings.globalTheme) {
    return null;
  }
  return (
    themes.find(
      (theme) =>
        theme.id === settings.globalTheme &&
        (theme.scope === 'system' || theme.scope === 'user'),
    ) ?? null
  );
}

export function getPreviewTokens(
  theme: ThemeDescriptor | null | undefined,
  scheme: ThemeBaseScheme,
): Record<string, string> {
  const tokens: Record<string, string> = { ...FALLBACK_PREVIEW_TOKENS[scheme] };
  const source = (theme?.tokens ?? {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(source)) {
    if (name.startsWith('--') && typeof value === 'string' && value.trim()) {
      tokens[name] = value;
    }
  }
  return tokens;
}

function getSourceLabel(themeId: string, themes: ThemeDescriptor[], t: Translator): string {
  const normalized = normalizeThemeSourceId(themeId);
  if (normalized === 'light') {
    return t('theme.optionDefaultLight');
  }
  if (normalized === 'dark') {
    return t('theme.optionDefaultDark');
  }
  return (
    themes.find((theme) => theme.id === normalized)?.name ??
    t('settings.globalThemeUnknown', { id: themeId })
  );
}

export function buildThemePanelContext(
  settings: Settings,
  themes: ThemeDescriptor[],
  t: Translator,
): ThemePanelContext {
  const userThemes = themes.filter((theme) => theme.scope === 'user');
  const installedThemes = themes.filter((theme) => theme.scope === 'system');
  const explicitGlobal = resolveExplicitGlobal(themes, settings);
  const appearance = getEffectiveAppearance(settings, explicitGlobal);
  const appearanceLabel =
    appearance === 'dark' ? t('settings.themeDark') : t('settings.themeLight');
  const baseLabel = explicitGlobal
    ? explicitGlobal.name
    : settings.theme === 'system'
      ? t('theme.followSystemCurrent', { appearance: appearanceLabel })
      : t(settings.theme === 'dark' ? 'settings.themeDark' : 'settings.themeLight');
  const partThemes: Record<string, string> = {};
  for (const [partId, rawThemeId] of Object.entries(settings.partThemes)) {
    if (typeof rawThemeId !== 'string' || !rawThemeId) {
      continue;
    }
    const normalized = normalizeThemeSourceId(rawThemeId);
    if (normalized) {
      partThemes[partId] = normalized;
    }
  }
  const overrides: ThemeOverrideEntry[] = THEME_PARTS.filter(
    (part) => Boolean(partThemes[part.id]),
  ).map((part) => {
    const sourceId = partThemes[part.id];
    return {
      part,
      sourceId,
      sourceLabel: getSourceLabel(sourceId, themes, t),
    };
  });

  return {
    themes,
    installedThemes,
    userThemes,
    explicitGlobal,
    selectedKey: explicitGlobal ? explicitGlobal.id : settings.theme,
    baseLabel,
    appearance,
    appearanceLabel,
    overrides,
    partThemes,
  };
}

export function getAutoThemeDescription(
  context: ThemePanelContext,
  t: Translator,
  overrideCount = context.overrides.length,
): string {
  return overrideCount > 0
    ? t('theme.autoDescription', { base: context.baseLabel, count: overrideCount })
    : t('theme.autoDescriptionNone', { base: context.baseLabel });
}

function toTokenStyle(tokens: Record<string, string>): CSSProperties {
  const style: Record<string, string> = {};
  for (const [name, value] of Object.entries(tokens)) {
    if (name.startsWith('--') && value) {
      style[name] = value;
    }
  }
  return style as CSSProperties;
}

function getSourceAccent(sourceId: string, context: ThemePanelContext): string | undefined {
  const normalized = normalizeThemeSourceId(sourceId);
  if (normalized === 'light' || normalized === 'dark') {
    const scheme: ThemeBaseScheme = normalized === 'dark' ? 'dark' : 'light';
    return getPreviewTokens(getDefaultTheme(context.themes, scheme), scheme)['--accent'];
  }
  if (normalized) {
    const sourceTheme = context.themes.find((theme) => theme.id === normalized);
    if (sourceTheme) {
      return getPreviewTokens(sourceTheme, sourceTheme.appearance)['--accent'];
    }
  }
  if (context.explicitGlobal) {
    return getPreviewTokens(context.explicitGlobal, context.explicitGlobal.appearance)['--accent'];
  }
  return getPreviewTokens(
    getDefaultTheme(context.themes, context.appearance),
    context.appearance,
  )['--accent'];
}

interface MiniAppProps {
  tokens: Record<string, string>;
  sample: string;
}

function MiniApp({ tokens, sample }: MiniAppProps) {
  return (
    <div className="theme-mini-app" style={toTokenStyle(tokens)} aria-hidden="true">
      <div className="theme-mini-sidebar">
        <span className="theme-mini-dot" />
        <span className="theme-mini-bar" />
        <span className="theme-mini-bar is-short" />
        <span className="theme-mini-bar" />
      </div>
      <div className="theme-mini-main">
        <span className="theme-mini-topbar" />
        <span className="theme-mini-tabs" />
        <span className="theme-mini-content">
          <span className="theme-mini-title">{sample}</span>
          <span className="theme-mini-line" />
          <span className="theme-mini-line is-short" />
          <span className="theme-mini-block" />
        </span>
      </div>
    </div>
  );
}

interface ThemeCardProps {
  cardKey: string;
  name: string;
  description: string;
  selected: boolean;
  previews: Array<Record<string, string>>;
  onSelect: () => void;
  onRename?: () => void;
}

function ThemeCard({
  cardKey,
  name,
  description,
  selected,
  previews,
  onSelect,
  onRename,
}: ThemeCardProps) {
  const { t } = useI18n();
  const sample = t('theme.previewSample');
  return (
    <div
      className={`theme-card-shell${selected ? ' is-selected' : ''}${
        onRename ? ' has-rename' : ''
      }`}
    >
      <button
        type="button"
        className={`theme-card${selected ? ' is-selected' : ''}`}
        data-theme-card={cardKey}
        aria-pressed={selected}
        aria-label={t('theme.selectAria', { name })}
        onClick={onSelect}
      >
        <span
          className={`theme-card-preview${previews.length > 1 ? ' is-split' : ''}`}
        >
          <span className="theme-card-preview-inner">
            {previews.map((tokens, index) => (
              <MiniApp key={index} tokens={tokens} sample={sample} />
            ))}
          </span>
          {selected ? (
            <span className="theme-card-check" aria-hidden="true">
              <Check size={13} strokeWidth={2.4} />
            </span>
          ) : null}
        </span>
        <span className="theme-card-meta">
          <span className="theme-card-name">{name}</span>
          <span className="theme-card-desc">{description}</span>
        </span>
      </button>
      {onRename ? (
        <button
          type="button"
          className="theme-card-rename"
          onClick={(event) => {
            event.stopPropagation();
            onRename();
          }}
          title={t('theme.renameTheme')}
          aria-label={t('theme.renameAria', { name })}
        >
          <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

interface SettingsThemePanelProps {
  context: ThemePanelContext;
  updating: boolean;
  onSelectGlobal: (cardKey: string) => void;
  onPartOverrideChange: (partId: string, themeId: string) => void;
  onClearOverrides: () => void;
  onSaveAs: () => void;
  onSaveModify: () => void;
  onRenameTheme: (theme: ThemeDescriptor) => void;
}

export function SettingsThemePanel({
  context,
  updating,
  onSelectGlobal,
  onPartOverrideChange,
  onClearOverrides,
  onSaveAs,
  onSaveModify,
  onRenameTheme,
}: SettingsThemePanelProps) {
  const { language, t } = useI18n();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const defaultLightTheme = getDefaultTheme(context.themes, 'light');
  const defaultDarkTheme = getDefaultTheme(context.themes, 'dark');
  const lightTokens = getPreviewTokens(defaultLightTheme, 'light');
  const darkTokens = getPreviewTokens(defaultDarkTheme, 'dark');

  const currentThemeLabel =
    context.overrides.length > 0
      ? `${t('theme.currentChip', { theme: context.baseLabel })} · ${t(
          'theme.overridesCount',
          { count: context.overrides.length },
        )}`
      : t('theme.currentChip', { theme: context.baseLabel });

  const explicitBase = context.explicitGlobal;
  const isUserBase = explicitBase?.scope === 'user';

  return (
    <div className="settings-tab-main">
      <div className="settings-tab-scroll">
        <div className="settings-panel settings-theme-panel">
          <SettingsPanelHeader
            eyebrow={t('settings.eyebrow.theme')}
            title={t('settings.nav.theme')}
            description={t('theme.pageDesc')}
            aside={<span className="settings-current-theme">{currentThemeLabel}</span>}
          />

          <section
            className="settings-section-block"
            data-theme-section="default"
            aria-labelledby="settings-theme-default-title"
          >
            <div className="settings-block-head">
              <div>
                <h3
                  className="settings-block-title"
                  id="settings-theme-default-title"
                >
                  {t('theme.defaultSectionTitle')}
                </h3>
                <p className="settings-block-desc">{t('theme.defaultSectionDesc')}</p>
              </div>
            </div>
            <div className="theme-card-grid">
              <ThemeCard
                cardKey="system"
                name={t('settings.themeSystem')}
                description={t('theme.systemCardDesc')}
                selected={context.selectedKey === 'system'}
                previews={[lightTokens, darkTokens]}
                onSelect={() => onSelectGlobal('system')}
              />
              <ThemeCard
                cardKey="light"
                name={t('settings.themeLight')}
                description={t('theme.lightCardDesc')}
                selected={context.selectedKey === 'light'}
                previews={[lightTokens]}
                onSelect={() => onSelectGlobal('light')}
              />
              <ThemeCard
                cardKey="dark"
                name={t('settings.themeDark')}
                description={t('theme.darkCardDesc')}
                selected={context.selectedKey === 'dark'}
                previews={[darkTokens]}
                onSelect={() => onSelectGlobal('dark')}
              />
            </div>
          </section>

          <section
            className="settings-section-block"
            data-theme-section="installed"
            aria-labelledby="settings-theme-installed-title"
          >
            <div className="settings-block-head">
              <div>
                <h3
                  className="settings-block-title"
                  id="settings-theme-installed-title"
                >
                  {t('theme.installedSectionTitle')}
                </h3>
                <p className="settings-block-desc">
                  {t('theme.installedSectionDesc')}
                </p>
              </div>
              <span className="settings-count-pill">
                {t('theme.installedCount', { count: context.installedThemes.length })}
              </span>
            </div>
            {context.installedThemes.length > 0 ? (
              <div className="theme-card-grid">
                {context.installedThemes.map((theme) => (
                  <ThemeCard
                    key={theme.id}
                    cardKey={theme.id}
                    name={theme.name}
                    description={
                      theme.description?.trim() || t('theme.installedCardFallbackDesc')
                    }
                    selected={context.selectedKey === theme.id}
                    previews={[getPreviewTokens(theme, theme.appearance)]}
                    onSelect={() => onSelectGlobal(theme.id)}
                  />
                ))}
              </div>
            ) : (
              <p className="settings-empty">{t('theme.noInstalledThemes')}</p>
            )}
          </section>

          <section
            className="settings-section-block"
            data-theme-section="user"
            aria-labelledby="settings-theme-user-title"
          >
            <div className="settings-block-head">
              <div>
                <h3 className="settings-block-title" id="settings-theme-user-title">
                  {t('theme.userSectionTitle')}
                </h3>
                <p className="settings-block-desc">{t('theme.userSectionDesc')}</p>
              </div>
              <span className="settings-count-pill">
                {t('theme.userCount', { count: context.userThemes.length })}
              </span>
            </div>
            {context.userThemes.length > 0 ? (
              <div className="theme-card-grid">
                {context.userThemes.map((theme) => (
                  <ThemeCard
                    key={theme.id}
                    cardKey={theme.id}
                    name={theme.name}
                    description={
                      theme.description?.trim() || t('theme.userCardFallbackDesc')
                    }
                    selected={context.selectedKey === theme.id}
                    previews={[getPreviewTokens(theme, theme.appearance)]}
                    onSelect={() => onSelectGlobal(theme.id)}
                    onRename={() => onRenameTheme(theme)}
                  />
                ))}
              </div>
            ) : (
              <p className="settings-empty">{t('theme.noUserThemes')}</p>
            )}
          </section>

          <section
            className="settings-section-block settings-section-overrides"
            aria-labelledby="settings-theme-overrides-title"
          >
            <div className="settings-block-head">
              <div>
                <h3
                  className="settings-block-title"
                  id="settings-theme-overrides-title"
                >
                  {t('theme.overridesTitle')}
                </h3>
                <p className="settings-block-desc">{t('theme.overridesDesc')}</p>
              </div>
              {context.overrides.length > 0 ? (
                <button
                  type="button"
                  className="settings-text-button"
                  data-action="reset-all-overrides"
                  onClick={onClearOverrides}
                  disabled={updating}
                >
                  {t('theme.resetAllOverrides')}
                </button>
              ) : null}
            </div>

            <div className="theme-part-groups">
              {GROUP_DEFS.map((group) => {
                const groupParts = THEME_PARTS.filter(
                  (part) => part.group === group.id,
                );
                const overriddenCount = groupParts.filter((part) =>
                  Boolean(context.partThemes[part.id]),
                ).length;
                const isCollapsed = Boolean(collapsedGroups[group.id]);
                const bodyId = `theme-part-group-${group.id}`;
                return (
                  <div
                    key={group.id}
                    className={`theme-part-group${isCollapsed ? ' is-collapsed' : ''}`}
                  >
                    <button
                      type="button"
                      className="theme-part-group-toggle"
                      aria-expanded={!isCollapsed}
                      aria-controls={bodyId}
                      onClick={() =>
                        setCollapsedGroups((current) => ({
                          ...current,
                          [group.id]: !current[group.id],
                        }))
                      }
                    >
                      <span className="theme-part-group-main">
                        <span className="theme-part-group-title">
                          {t(group.titleKey)}
                        </span>
                        <span className="theme-part-group-desc">
                          {t(group.descriptionKey)}
                        </span>
                      </span>
                      <span className="theme-part-group-meta">
                        {overriddenCount > 0
                          ? t('theme.groupMeta', {
                              count: groupParts.length,
                              overridden: overriddenCount,
                            })
                          : t('theme.groupMetaNone', { count: groupParts.length })}
                      </span>
                      <ChevronDown
                        size={16}
                        strokeWidth={1.9}
                        className="theme-part-group-chevron"
                        aria-hidden="true"
                      />
                    </button>
                    <div className="theme-part-group-body" id={bodyId} hidden={isCollapsed}>
                      {groupParts.map((part) => {
                        const sourceId = normalizeThemeSourceId(
                          context.partThemes[part.id] ?? '',
                        );
                        const isOverridden = Boolean(sourceId);
                        const partLabel = part.label[language];
                        const accent = getSourceAccent(sourceId, context);
                        const isKnownSource =
                          !sourceId ||
                          sourceId === 'light' ||
                          sourceId === 'dark' ||
                          context.installedThemes.some((theme) => theme.id === sourceId) ||
                          context.userThemes.some((theme) => theme.id === sourceId);
                        return (
                          <div
                            key={part.id}
                            className={`theme-part-row${
                              isOverridden ? ' is-overridden' : ''
                            }`}
                          >
                            <div className="theme-part-copy">
                              <div className="theme-part-name-row">
                                <span className="theme-part-name">{partLabel}</span>
                                {isOverridden ? (
                                  <span className="theme-part-badge">
                                    {t('theme.overridden')}
                                  </span>
                                ) : null}
                              </div>
                              <span className="theme-part-hint">
                                {t(PART_HINT_KEYS[part.id as ThemePartId])}
                              </span>
                            </div>
                            <div className="theme-part-controls">
                              <span
                                className="theme-part-dot"
                                aria-hidden="true"
                                style={
                                  accent
                                    ? ({ '--part-dot': accent } as CSSProperties)
                                    : undefined
                                }
                              />
                              <select
                                id={`setting-part-theme-${part.id}`}
                                className="select-input theme-part-select"
                                data-part-id={part.id}
                                value={sourceId}
                                aria-label={t('theme.partSelectAria', {
                                  part: partLabel,
                                })}
                                onChange={(event) =>
                                  onPartOverrideChange(part.id, event.target.value)
                                }
                              >
                                <option value="">{t('theme.followGlobal')}</option>
                                <option value="light">
                                  {t('theme.optionDefaultLight')}
                                </option>
                                <option value="dark">
                                  {t('theme.optionDefaultDark')}
                                </option>
                                {context.installedThemes.map((theme) => (
                                  <option key={theme.id} value={theme.id}>
                                    {theme.name}
                                  </option>
                                ))}
                                {context.userThemes.map((theme) => (
                                  <option key={theme.id} value={theme.id}>
                                    {theme.name}
                                  </option>
                                ))}
                                {sourceId && !isKnownSource ? (
                                  <option value={sourceId}>
                                    {t('settings.globalThemeUnknown', { id: sourceId })}
                                  </option>
                                ) : null}
                              </select>
                              {isOverridden ? (
                                <button
                                  type="button"
                                  className="theme-part-reset"
                                  aria-label={t('theme.clearOverrideAria', {
                                    part: partLabel,
                                  })}
                                  title={t('theme.clearOverrideAria', { part: partLabel })}
                                  onClick={() => onPartOverrideChange(part.id, '')}
                                >
                                  <X size={13} strokeWidth={2} aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {context.overrides.length > 0 ? (
        <div
          className="settings-action-bar"
          role="region"
          aria-label={t('theme.actionBarAria')}
        >
          <div className="settings-action-summary">
            <span className="settings-action-kicker">
              {isUserBase && explicitBase
                ? t('theme.kickerUserModified', { name: explicitBase.name })
                : t('theme.kickerSystemTemp')}
            </span>
            <div className="settings-action-chips">
              <span className="settings-action-chip">
                {t('theme.chipGlobal', { theme: context.baseLabel })}
              </span>
              {context.overrides.map((entry) => (
                <span key={entry.part.id} className="settings-action-chip">
                  {t('theme.chipOverride', {
                    part: entry.part.label[language],
                    source: entry.sourceLabel,
                  })}
                </span>
              ))}
            </div>
          </div>
          <div className="settings-action-buttons">
            {isUserBase && explicitBase ? (
              <>
                <button
                  type="button"
                  className="settings-ghost-button"
                  data-action="discard-overrides"
                  onClick={onClearOverrides}
                  disabled={updating}
                >
                  {t('theme.discardChanges')}
                </button>
                <button
                  type="button"
                  className="secondary-button settings-action-button"
                  data-action="save-as"
                  onClick={onSaveAs}
                  disabled={updating}
                >
                  {t('theme.saveAsCopy')}
                </button>
                <button
                  type="button"
                  className="primary-button settings-action-button"
                  data-action="save-modify"
                  onClick={onSaveModify}
                  disabled={updating}
                >
                  {updating
                    ? t('common.working')
                    : t('theme.saveModify', { name: explicitBase.name })}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="settings-ghost-button"
                  data-action="reset-overrides"
                  onClick={onClearOverrides}
                  disabled={updating}
                >
                  {t('theme.resetGlobal')}
                </button>
                <button
                  type="button"
                  className="primary-button settings-action-button"
                  data-action="save-as"
                  onClick={onSaveAs}
                  disabled={updating}
                >
                  {t('theme.saveAsNew')}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
