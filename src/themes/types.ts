export type ThemeBaseScheme = 'light' | 'dark';
export type ThemeScope = 'default' | 'system' | 'user';

export interface ThemeManifest {
  name: string;
  description?: string;
  version?: string;
  seedRevision?: number;
  appearance?: ThemeBaseScheme;
  extends?: string;
  parts: Record<string, string[]>;
}

export interface ThemeDescriptor {
  id: string;
  name: string;
  description: string;
  version: string;
  scope: ThemeScope;
  appearance: ThemeBaseScheme;
  baseScheme: ThemeBaseScheme | null;
  builtIn: boolean;
  extends: string | null;
  parts: Record<string, string[]>;
  tokens: Record<string, string>;
}

export interface ThemeInstallResult {
  themes: ThemeDescriptor[];
  installedId: string;
  installedName: string;
}

export interface ThemeCreatePayload {
  name: string;
  appearance: ThemeBaseScheme;
  globalThemeId: string | null;
  partThemes: Record<string, string>;
}

export interface ThemeUpdatePayload {
  id: string;
  partThemes: Record<string, string>;
}

export interface ThemeRenamePayload {
  id: string;
  name: string;
}

export interface ThemeSaveResult {
  themes: ThemeDescriptor[];
  theme: ThemeDescriptor;
}
