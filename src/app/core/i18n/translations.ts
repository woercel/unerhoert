import { TranslateLoader, TranslationObject } from '@ngx-translate/core';
import { Observable, from } from 'rxjs';
import { loadChunk } from '../load-chunk';
import type { Language } from './language';

const TRANSLATIONS: Record<Language, () => Promise<{ default: TranslationObject }>> = {
  de: () => import('../../../i18n/de.json'),
  en: () => import('../../../i18n/en.json'),
};

/**
 * Loads the texts as part of the build. As files of their own with a fixed name, the browser could
 * still have those of the version before, without the texts that are new.
 */
export class BundledTranslations implements TranslateLoader {
  getTranslation(language: Language): Observable<TranslationObject> {
    return from(loadChunk(TRANSLATIONS[language]).then((texts) => texts.default));
  }
}
