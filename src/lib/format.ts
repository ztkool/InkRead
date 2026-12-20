import type { Language } from '../types';
import { translate } from './i18n';

const relativeTimeFormatters: Record<Language, Intl.RelativeTimeFormat> = {
  zh: new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' }),
  en: new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' }),
};

const dateTimeFormatters: Record<Language, Intl.DateTimeFormat> = {
  zh: new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }),
  en: new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }),
};

const dateFormatters: Record<Language, Intl.DateTimeFormat> = {
  zh: new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }),
  en: new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }),
};

const numberFormatters: Record<Language, Intl.NumberFormat> = {
  zh: new Intl.NumberFormat('zh-CN'),
  en: new Intl.NumberFormat('en-US'),
};

export function formatRelativeTime(timestamp: number, language: Language = 'zh'): string {
  const elapsedSeconds = Math.round((timestamp - Date.now()) / 1000);
  const absoluteSeconds = Math.abs(elapsedSeconds);

  if (absoluteSeconds < 45) {
    return translate(language, 'time.justNow');
  }
  if (absoluteSeconds < 3600) {
    return relativeTimeFormatters[language].format(Math.round(elapsedSeconds / 60), 'minute');
  }
  if (absoluteSeconds < 86400) {
    return relativeTimeFormatters[language].format(Math.round(elapsedSeconds / 3600), 'hour');
  }
  if (absoluteSeconds < 86400 * 7) {
    return relativeTimeFormatters[language].format(Math.round(elapsedSeconds / 86400), 'day');
  }
  return dateFormatters[language].format(new Date(timestamp));
}

export function formatDateTime(timestamp: number, language: Language = 'zh'): string {
  return dateTimeFormatters[language].format(new Date(timestamp));
}

export function formatNumber(value: number, language: Language = 'zh'): string {
  return numberFormatters[language].format(value);
}
