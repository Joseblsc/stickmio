import {useCallback} from 'react';
import {useApp} from '../context/AppContext';
import {AppLanguage, AppLanguageSetting} from '../types/stremio';
import {resolveLanguage, translate, TranslationKey} from './index';

export function useI18n() {
  const {settings, updateSettings} = useApp();
  const languageSetting: AppLanguageSetting = settings.language || 'auto';
  const language: AppLanguage = resolveLanguage(languageSetting);

  const setLanguage = useCallback(
    (nextLang: AppLanguageSetting) => {
      return updateSettings({language: nextLang});
    },
    [updateSettings],
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(language, key, params),
    [language],
  );

  return {language, languageSetting, setLanguage, t};
}
