import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { FolderOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { AppInfo, Settings, ToastKind } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { useI18n } from '../lib/i18n-react';
import { formatError } from './SettingsTabModals';

interface SettingsPanelHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  aside?: ReactNode;
}

export function SettingsPanelHeader({
  eyebrow,
  title,
  description,
  aside,
}: SettingsPanelHeaderProps) {
  return (
    <header className="settings-panel-head">
      <div className="settings-panel-heading">
        <span className="settings-panel-eyebrow">{eyebrow}</span>
        <h2 className="settings-panel-title">{title}</h2>
        <p className="settings-panel-desc">{description}</p>
      </div>
      {aside ? <div className="settings-panel-aside">{aside}</div> : null}
    </header>
  );
}

interface SelectRowProps {
  id: string;
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}

function SelectRow({
  id,
  label,
  description,
  value,
  onChange,
  children,
}: SelectRowProps) {
  return (
    <div className="settings-row">
      <div className="settings-row-copy">
        <label className="settings-row-label" htmlFor={id}>
          {label}
        </label>
        <p className="settings-row-desc">{description}</p>
      </div>
      <div className="settings-row-control">
        <select
          id={id}
          className="select-input settings-select-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </select>
      </div>
    </div>
  );
}

interface SwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: SwitchRowProps) {
  return (
    <div className="settings-row">
      <div className="settings-row-copy">
        <span className="settings-row-label">{label}</span>
        <p className="settings-row-desc">{description}</p>
      </div>
      <div className="settings-row-control">
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          className={`switch${checked ? ' is-on' : ''}`}
          onClick={() => onChange(!checked)}
        >
          <span />
        </button>
      </div>
    </div>
  );
}

interface RangeRowProps {
  id: string;
  label: string;
  description: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

function RangeRow({
  id,
  label,
  description,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}: RangeRowProps) {
  return (
    <div className="settings-range-row">
      <div className="settings-row-copy">
        <label className="settings-row-label" htmlFor={id}>
          {label}
        </label>
        <p className="settings-row-desc">{description}</p>
      </div>
      <div className="settings-range-control">
        <input
          id={id}
          className="range-input settings-range-input"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="settings-value-pill">{displayValue}</span>
      </div>
    </div>
  );
}

interface GeneralSettingsPanelProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

export function GeneralSettingsPanel({
  settings,
  onChange,
}: GeneralSettingsPanelProps) {
  const { t } = useI18n();
  return (
    <div className="settings-panel">
      <SettingsPanelHeader
        eyebrow={t('settings.eyebrow.general')}
        title={t('settings.nav.general')}
        description={t('settings.panelDesc.general')}
      />
      <div className="settings-card">
        <SelectRow
          id="setting-language"
          label={t('settings.language')}
          description={t('settings.languageDesc')}
          value={settings.language}
          onChange={(value) => onChange({ language: value === 'en' ? 'en' : 'zh' })}
        >
          <option value="zh">{t('settings.languageZh')}</option>
          <option value="en">{t('settings.languageEn')}</option>
        </SelectRow>
      </div>
      <p className="settings-footnote">{t('settings.about')}</p>
    </div>
  );
}

interface ReadingSettingsPanelProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

export function ReadingSettingsPanel({
  settings,
  onChange,
}: ReadingSettingsPanelProps) {
  const { t } = useI18n();
  return (
    <div className="settings-panel">
      <SettingsPanelHeader
        eyebrow={t('settings.eyebrow.reading')}
        title={t('settings.nav.reading')}
        description={t('settings.panelDesc.reading')}
      />
      <p className="settings-note">{t('settings.readingNote')}</p>

      <h3 className="settings-subheading">{t('settings.layout')}</h3>
      <div className="settings-card">
        <RangeRow
          id="setting-font-size"
          label={t('settings.fontSize')}
          description={t('settings.fontSizeDesc')}
          value={settings.fontSize}
          displayValue={`${settings.fontSize} px`}
          min={14}
          max={22}
          step={1}
          onChange={(value) => onChange({ fontSize: value })}
        />
        <RangeRow
          id="setting-line-height"
          label={t('settings.lineHeight')}
          description={t('settings.lineHeightDesc')}
          value={settings.lineHeight}
          displayValue={String(Number(settings.lineHeight.toFixed(2)))}
          min={1.4}
          max={2.2}
          step={0.05}
          onChange={(value) => onChange({ lineHeight: value })}
        />
        <RangeRow
          id="setting-page-width"
          label={t('settings.pageWidth')}
          description={t('settings.pageWidthDesc')}
          value={settings.contentWidth}
          displayValue={`${settings.contentWidth} px`}
          min={620}
          max={1080}
          step={10}
          onChange={(value) => onChange({ contentWidth: value })}
        />
      </div>

      <h3 className="settings-subheading">{t('settings.readingInterface')}</h3>
      <div className="settings-card">
        <SwitchRow
          id="setting-sidebar"
          label={t('settings.showSidebar')}
          description={t('settings.showSidebarDesc')}
          checked={settings.sidebarOpen}
          onChange={(checked) => onChange({ sidebarOpen: checked })}
        />
        <SwitchRow
          id="setting-toc"
          label={t('settings.showToc')}
          description={t('settings.showTocDesc')}
          checked={settings.tocOpen}
          onChange={(checked) => onChange({ tocOpen: checked })}
        />
      </div>
    </div>
  );
}

interface EditorSettingsPanelProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

export function EditorSettingsPanel({
  settings,
  onChange,
}: EditorSettingsPanelProps) {
  const { t } = useI18n();
  return (
    <div className="settings-panel">
      <SettingsPanelHeader
        eyebrow={t('settings.eyebrow.editor')}
        title={t('settings.nav.editor')}
        description={t('settings.panelDesc.editor')}
      />
      <div className="settings-card">
        <SelectRow
          id="setting-view-mode"
          label={t('settings.viewMode')}
          description={t('settings.viewModeDesc')}
          value={settings.viewMode}
          onChange={(value) => onChange({ viewMode: value === 'read' ? 'read' : 'edit' })}
        >
          <option value="edit">{t('settings.viewModeEdit')}</option>
          <option value="read">{t('settings.viewModeRead')}</option>
        </SelectRow>
        <SwitchRow
          id="setting-auto-save"
          label={t('settings.saveAuto')}
          description={t('settings.saveStrategyDesc')}
          checked={settings.autoSave}
          onChange={(checked) => onChange({ autoSave: checked })}
        />
        <SwitchRow
          id="setting-render-html"
          label={t('settings.renderHtml')}
          description={t('settings.renderHtmlDesc')}
          checked={settings.renderHtml}
          onChange={(checked) => onChange({ renderHtml: checked })}
        />
      </div>
    </div>
  );
}

type DataAction = 'install' | 'refresh' | 'open' | 'clear';

interface DataSettingsPanelProps {
  appInfo: AppInfo;
  onInstallTheme: () => Promise<void>;
  onRefreshThemes: () => Promise<void>;
  onOpenThemesDirectory: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onNotify: (message: string, kind?: ToastKind) => void;
}

export function DataSettingsPanel({
  appInfo,
  onInstallTheme,
  onRefreshThemes,
  onOpenThemesDirectory,
  onClearHistory,
  onNotify,
}: DataSettingsPanelProps) {
  const { t } = useI18n();
  const [busyAction, setBusyAction] = useState<DataAction | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    if (!confirmingClear) {
      return undefined;
    }
    const timer = window.setTimeout(() => setConfirmingClear(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingClear]);

  async function runDataAction(
    action: DataAction,
    callback: () => Promise<void>,
    errorKey: TranslationKey,
  ) {
    if (busyAction) {
      return;
    }
    setBusyAction(action);
    try {
      await callback();
    } catch (error) {
      onNotify(t(errorKey, { error: formatError(error) }), 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearClick() {
    if (busyAction) {
      return;
    }
    if (!confirmingClear) {
      setConfirmingClear(true);
      return;
    }
    setConfirmingClear(false);
    await runDataAction('clear', onClearHistory, 'toast.clearHistoryFailed');
  }

  const busy = busyAction !== null;

  return (
    <div className="settings-panel">
      <SettingsPanelHeader
        eyebrow={t('settings.eyebrow.data')}
        title={t('settings.nav.data')}
        description={t('settings.panelDesc.data')}
      />
      <p className="settings-note">{t('settings.data.themeScopeNote')}</p>

      <div className="settings-card">
        <div className="settings-path-row">
          <div className="settings-path-copy">
            <span className="settings-row-label">{t('settings.themeDirectory')}</span>
            <code className="settings-path-value">{appInfo.themeDirectory}</code>
          </div>
          <div className="settings-button-row">
            <button
              id="theme-install-button"
              type="button"
              className="secondary-button compact"
              onClick={() => void runDataAction('install', onInstallTheme, 'toast.themeInstallFailed')}
              disabled={busy}
            >
              <Plus size={14} strokeWidth={1.9} aria-hidden="true" />
              {t('settings.importTheme')}
            </button>
            <button
              id="theme-refresh-button"
              type="button"
              className="secondary-button compact"
              onClick={() => void runDataAction('refresh', onRefreshThemes, 'toast.themeRefreshFailed')}
              disabled={busy}
            >
              <RefreshCw
                size={14}
                strokeWidth={1.9}
                className={busyAction === 'refresh' ? 'spin' : undefined}
                aria-hidden="true"
              />
              {t('settings.refreshThemes')}
            </button>
            <button
              id="theme-open-directory-button"
              type="button"
              className="secondary-button compact"
              onClick={() =>
                void runDataAction('open', onOpenThemesDirectory, 'toast.themeOpenFailed')
              }
              disabled={busy}
            >
              <FolderOpen size={14} strokeWidth={1.9} aria-hidden="true" />
              {t('settings.openThemeDirectory')}
            </button>
          </div>
        </div>
        <div className="settings-path-row">
          <div className="settings-path-copy">
            <span className="settings-row-label">{t('settings.dataLocation')}</span>
            <code className="settings-path-value">{appInfo.dataDirectory}</code>
          </div>
        </div>
      </div>

      <div className="settings-card settings-danger-card">
        <div className="settings-row">
          <div className="settings-row-copy">
            <span className="settings-row-label">{t('settings.clearHistory')}</span>
            <p className="settings-row-desc">{t('settings.data.clearHistoryNote')}</p>
          </div>
          <div className="settings-row-control">
            <button
              id="clear-history-button"
              type="button"
              className={`secondary-button compact danger${confirmingClear ? ' is-confirming' : ''}`}
              onClick={() => void handleClearClick()}
              disabled={busy}
            >
              <Trash2 size={14} strokeWidth={1.9} aria-hidden="true" />
              {confirmingClear
                ? t('settings.clearHistoryConfirm')
                : t('settings.clearHistory')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AboutSettingsPanelProps {
  appInfo: AppInfo;
}

export function AboutSettingsPanel({ appInfo }: AboutSettingsPanelProps) {
  const { t } = useI18n();
  return (
    <div className="settings-panel">
      <SettingsPanelHeader
        eyebrow={t('settings.eyebrow.about')}
        title={t('settings.nav.about')}
        description={t('settings.panelDesc.about')}
      />
      <div className="settings-about-card">
        <div className="settings-about-head">
          <div className="settings-about-identity">
            <span className="settings-about-name">{appInfo.name || t('brand.name')}</span>
            <span className="settings-about-version">
              {t('about.version', { version: appInfo.version })}
            </span>
          </div>
          <span className="settings-about-subtitle">{t('brand.subtitle')}</span>
        </div>
        <p className="settings-about-note">{t('settings.about.localNote')}</p>

        <div className="settings-about-section">
          <h3 className="settings-subheading">{t('about.runtime')}</h3>
          <dl className="settings-runtime-grid">
            <div>
              <dt>{t('settings.runtime.electron')}</dt>
              <dd>{appInfo.electron || '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.runtime.chrome')}</dt>
              <dd>{appInfo.chrome || '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.runtime.node')}</dt>
              <dd>{appInfo.node || '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.runtime.sqlite')}</dt>
              <dd>{appInfo.sqlite ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.runtime.platform')}</dt>
              <dd>{appInfo.platform || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="settings-about-section">
          <h3 className="settings-subheading">{t('settings.localData')}</h3>
          <div className="settings-about-paths">
            <div className="settings-about-path">
              <span className="settings-row-label">{t('settings.themeDirectory')}</span>
              <code className="settings-path-value">{appInfo.themeDirectory}</code>
            </div>
            <div className="settings-about-path">
              <span className="settings-row-label">{t('settings.dataLocation')}</span>
              <code className="settings-path-value">{appInfo.dataDirectory}</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
