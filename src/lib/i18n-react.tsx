import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { Language } from '../types';
import { translate } from './i18n';
import type { TranslationKey, TranslationParams } from './i18n';

const LanguageContext = createContext<Language>('zh');

interface LanguageProviderProps {
  language: Language;
  children: ReactNode;
}

export function LanguageProvider({ language, children }: LanguageProviderProps) {
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useI18n() {
  const language = useContext(LanguageContext);
  const t = useMemo(
    () => (key: TranslationKey, params?: TranslationParams) =>
      translate(language, key, params),
    [language],
  );
  return { language, t };
}
