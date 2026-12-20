import type { Settings } from '../../types';
import { THEME_PARTS } from '../parts';
import partScopes from '../part-scopes.json';
import type { ThemeBaseScheme, ThemeDescriptor } from '../types';

export type ThemeCssLayerKind = 'base' | 'global' | 'part' | 'scope';

export interface ThemeCssLayer {
  kind: ThemeCssLayerKind;
  partId: string;
  themeId: string;
  url?: string;
  cssText?: string;
}

export interface ThemePlan {
  scheme: ThemeBaseScheme;
  baseTheme: ThemeDescriptor | null;
  globalTheme: ThemeDescriptor | null;
  layers: ThemeCssLayer[];
}

const DEFAULT_THEME_IDS: Record<ThemeBaseScheme, string> = {
  light: 'light',
  dark: 'dark',
};

const LEGACY_DEFAULT_IDS: Record<string, string> = {
  'default-light': 'light',
  'default-dark': 'dark',
};

const SCOPES = partScopes as Record<string, string[]>;

function defaultThemeId(scheme: ThemeBaseScheme): string {
  return DEFAULT_THEME_IDS[scheme];
}

function normalizeThemeId(rawId: string): string {
  return LEGACY_DEFAULT_IDS[rawId] ?? rawId;
}

function findDefaultTheme(
  themes: ThemeDescriptor[],
  scheme: ThemeBaseScheme,
): ThemeDescriptor | null {
  const id = defaultThemeId(scheme);
  return (
    themes.find((theme) => theme.scope === 'default' && theme.id === id) ??
    themes.find((theme) => theme.scope === 'default' && theme.appearance === scheme) ??
    themes.find((theme) => theme.id === id) ??
    themes.find((theme) => theme.appearance === scheme) ??
    null
  );
}

function findSourceTheme(
  themes: ThemeDescriptor[],
  rawId: string,
): ThemeDescriptor | undefined {
  const themeId = normalizeThemeId(rawId);
  if (themeId === 'light' || themeId === 'dark') {
    return (
      themes.find((theme) => theme.scope === 'default' && theme.id === themeId) ??
      themes.find((theme) => theme.id === themeId)
    );
  }
  return themes.find((theme) => theme.id === themeId);
}

function appendThemeLayers(
  target: ThemeCssLayer[],
  theme: ThemeDescriptor,
  kind: ThemeCssLayerKind,
  onlyPartId?: string,
  excludePartIds?: Set<string>,
) {
  const partIds = onlyPartId ? [onlyPartId] : THEME_PARTS.map((part) => part.id);
  for (const partId of partIds) {
    if (excludePartIds?.has(partId)) {
      continue;
    }
    const styles = theme.parts[partId];
    if (!Array.isArray(styles)) {
      continue;
    }
    for (const url of styles) {
      if (typeof url === 'string' && url) {
        target.push({
          kind,
          partId,
          themeId: theme.id,
          url,
        });
      }
    }
  }
}

function appendOverrideLayers(
  target: ThemeCssLayer[],
  sourceTheme: ThemeDescriptor,
  partId: string,
  fallbackTheme: ThemeDescriptor | null,
) {
  const seenUrls = new Set<string>();
  if (fallbackTheme) {
    const before = target.length;
    appendThemeLayers(target, fallbackTheme, 'part', partId);
    for (let index = before; index < target.length; index += 1) {
      if (target[index].url) {
        seenUrls.add(target[index].url as string);
      }
    }
  }
  for (const url of sourceTheme.parts[partId] ?? []) {
    if (typeof url !== 'string' || !url || seenUrls.has(url)) {
      continue;
    }
    seenUrls.add(url);
    target.push({
      kind: 'part',
      partId,
      themeId: sourceTheme.id,
      url,
    });
  }
}

function buildScopeCss(partId: string, tokens: Record<string, string> | undefined): string | null {
  const selectors = SCOPES[partId];
  if (!selectors || selectors.length === 0 || !tokens) {
    return null;
  }
  const declarations = Object.entries(tokens)
    .filter(([name]) => /^--[A-Za-z0-9_-]+$/.test(name))
    .map(([name, value]) => `  ${name}: ${value};`);
  if (declarations.length === 0) {
    return null;
  }
  declarations.push('  --theme-scope-bg: var(--bg);');
  return `${selectors.join(', ')} {\n${declarations.join('\n')}\n}`;
}

export function computeThemePlan(
  settings: Settings,
  themes: ThemeDescriptor[],
  systemDark: boolean,
): ThemePlan {
  const selectedGlobal = settings.globalTheme
    ? themes.find(
        (theme) => theme.id === settings.globalTheme && theme.scope !== 'default',
      )
    : undefined;
  const scheme: ThemeBaseScheme =
    selectedGlobal?.appearance ??
    (settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme);
  const baseTheme = findDefaultTheme(themes, scheme);
  const layers: ThemeCssLayer[] = [];
  const overrideSources = new Map<string, ThemeDescriptor>();
  for (const part of THEME_PARTS) {
    const themeId = settings.partThemes[part.id];
    if (!themeId) {
      continue;
    }
    const sourceTheme = findSourceTheme(themes, themeId);
    if (sourceTheme) {
      overrideSources.set(part.id, sourceTheme);
    }
  }
  const overriddenCssParts = new Set(
    [...overrideSources.keys()].filter((partId) => partId !== 'base.tokens'),
  );

  if (baseTheme) {
    appendThemeLayers(layers, baseTheme, 'base', undefined, overriddenCssParts);
  }

  if (selectedGlobal) {
    appendThemeLayers(layers, selectedGlobal, 'global', undefined, overriddenCssParts);
  }

  for (const part of THEME_PARTS) {
    const sourceTheme = overrideSources.get(part.id);
    if (!sourceTheme) {
      continue;
    }
    if (part.id !== 'base.tokens') {
      const scopeCss = buildScopeCss(part.id, sourceTheme.tokens);
      if (scopeCss) {
        layers.push({
          kind: 'scope',
          partId: part.id,
          themeId: sourceTheme.id,
          cssText: scopeCss,
        });
      }
      const fallbackTheme = findDefaultTheme(themes, sourceTheme.appearance);
      appendOverrideLayers(layers, sourceTheme, part.id, fallbackTheme);
      continue;
    }
    const beforeCount = layers.length;
    appendThemeLayers(layers, sourceTheme, 'part', part.id);
    if (layers.length === beforeCount) {
      const fallback = findDefaultTheme(themes, sourceTheme.appearance);
      if (fallback && fallback.id !== sourceTheme.id) {
        appendThemeLayers(layers, fallback, 'part', part.id);
      }
    }
  }

  return { scheme, baseTheme, globalTheme: selectedGlobal ?? null, layers };
}
