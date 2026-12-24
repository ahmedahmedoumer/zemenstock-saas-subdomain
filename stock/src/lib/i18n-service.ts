import {
  createLocale,
  downloadLocaleKeysExcel,
  downloadLocaleTemplate,
  getLocaleCatalog,
  getLocaleKeys,
  importLocaleFile,
  listLocales,
  upsertLocale,
} from "@/lib/api";

/** Web-facing i18n service used by settings and appearance. */
export const i18nService = {
  listLocales,
  keys: getLocaleKeys,
  catalog: getLocaleCatalog,
  importFile: importLocaleFile,
  downloadTemplate: downloadLocaleTemplate,
  downloadKeysExcel: downloadLocaleKeysExcel,
  createLocale,
  upsertLocale,
};
