import { ApplicationConfig, inject, provideAppInitializer } from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { I18n, resolveLanguage } from './core/i18n/language';
import { BundledTranslations } from './core/i18n/translations';

export const appConfig: ApplicationConfig = {
  providers: [
    provideTranslateService({
      fallbackLang: 'en',
      loader: provideTranslateLoader(BundledTranslations),
    }),
    provideAppInitializer(() => inject(I18n).use(resolveLanguage())),
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
    },
  ],
};
