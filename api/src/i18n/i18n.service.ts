import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { headerKey, readTabular } from '../common/sheet.js';
import { currentTenantId } from '../tenancy/context.js';
import { allTranslationKeys, builtinCatalogs, defaultValue, type LocaleCatalog } from './catalog.js';
import { LocaleEntry } from './locale-entry.entity.js';

type CacheBucket = {
  version: number;
  catalogs: Map<string, LocaleCatalog>;
  locales: string[];
};

@Injectable()
export class I18nService {
  private readonly cache = new Map<string, CacheBucket>();

  constructor(@InjectRepository(LocaleEntry) private readonly entries: Repository<LocaleEntry>) {}

  async listLocales() {
    const tenantId = this.requireTenant();
    const bucket = await this.bucket(tenantId);
    const codes = new Set([...Object.keys(builtinCatalogs), ...bucket.locales]);
    return [...codes].sort();
  }

  listKeys() {
    const keys = allTranslationKeys();
    return {
      keys,
      defaults: {
        en: Object.fromEntries(keys.map((key) => [key, defaultValue('en', key)])),
        am: Object.fromEntries(keys.map((key) => [key, defaultValue('am', key)])),
      },
    };
  }

  async catalog(locale: string): Promise<{ locale: string; version: number; strings: LocaleCatalog }> {
    const tenantId = this.requireTenant();
    const code = this.normalizeLocale(locale);
    const bucket = await this.bucket(tenantId);
    const cached = bucket.catalogs.get(code);
    if (cached) return { locale: code, version: bucket.version, strings: cached };

    const base: LocaleCatalog = { ...(builtinCatalogs[code] ?? builtinCatalogs.en) };
    for (const key of allTranslationKeys()) {
      if (!base[key]) base[key] = defaultValue(code, key);
    }
    const rows = await this.entries.find({ where: { locale: code }, select: { key: true, value: true } });
    for (const row of rows) base[row.key] = row.value;
    bucket.catalogs.set(code, base);
    return { locale: code, version: bucket.version, strings: base };
  }

  async upsertLocale(localeInput: string, strings: Record<string, string>, name?: string) {
    const tenantId = this.requireTenant();
    const locale = this.normalizeLocale(localeInput);
    const keys = allTranslationKeys();
    const upserts: LocaleEntry[] = [];
    const missing: string[] = [];

    for (const key of keys) {
      const value = String(strings[key] ?? '').trim();
      if (!value) {
        missing.push(key);
        continue;
      }
      if (value.length > 2000) throw new BadRequestException(`Translation for "${key}" is too long.`);
      upserts.push(this.entry(tenantId, locale, key, value));
    }

    if (missing.length) {
      throw new BadRequestException(
        `Add a translation for every key. Missing ${missing.length}: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`,
      );
    }

    if (name?.trim()) {
      upserts.push(this.entry(tenantId, locale, '__meta.name', name.trim().slice(0, 80)));
    }

    await this.entries.manager.transaction(async (manager) => {
      for (const item of upserts) {
        const existing = await manager.findOne(LocaleEntry, {
          where: { tenantId, locale: item.locale, key: item.key },
        });
        if (existing) {
          existing.value = item.value;
          await manager.save(existing);
        } else {
          await manager.save(item);
        }
      }
    });

    this.invalidate(tenantId);
    return { locale, saved: keys.length, name: name?.trim() || null };
  }

  async importFile(buffer: Buffer, filename: string, localeHint?: string) {
    const tenantId = this.requireTenant();
    const rows = readTabular(buffer, filename);
    if (rows.length < 2) throw new BadRequestException('Add a header row and at least one translation row.');

    const headers = rows[0].map((cell) => cell.trim());
    const keys = headers.map(headerKey);
    const keyIndex = keys.findIndex((item) => item === 'key' || item === 'keys' || item === 'id');
    if (keyIndex < 0) throw new BadRequestException('The first sheet needs a "key" column.');

    const valueIndex = keys.findIndex((item) => item === 'value' || item === 'translation' || item === 'text');
    const localeIndex = keys.findIndex((item) => item === 'locale' || item === 'language' || item === 'lang');
    const localeColumns = headers
      .map((header, index) => ({ header, index, code: this.maybeLocale(header) }))
      .filter((item) => item.code && item.index !== keyIndex && item.index !== localeIndex);

    const upserts: LocaleEntry[] = [];
    const touched = new Set<string>();

    for (const row of rows.slice(1)) {
      const key = (row[keyIndex] ?? '').trim();
      if (!key || key.length > 180) continue;

      if (localeColumns.length) {
        for (const column of localeColumns) {
          const value = (row[column.index] ?? '').trim();
          if (!value) continue;
          const locale = column.code!;
          touched.add(locale);
          upserts.push(this.entry(tenantId, locale, key, value));
        }
        continue;
      }

      if (valueIndex < 0) throw new BadRequestException('Use columns key,value or key plus language columns (en, am, ...).');
      const value = (row[valueIndex] ?? '').trim();
      if (!value) continue;
      const locale = this.normalizeLocale(
        localeIndex >= 0 ? row[localeIndex] || localeHint || 'en' : localeHint || 'en',
      );
      touched.add(locale);
      upserts.push(this.entry(tenantId, locale, key, value));
    }

    if (!upserts.length) throw new BadRequestException('No translation rows were found in this file.');

    await this.entries.manager.transaction(async (manager) => {
      for (const item of upserts) {
        const existing = await manager.findOne(LocaleEntry, {
          where: { tenantId, locale: item.locale, key: item.key },
        });
        if (existing) {
          existing.value = item.value;
          await manager.save(existing);
        } else {
          await manager.save(item);
        }
      }
    });

    this.invalidate(tenantId);
    return { imported: upserts.length, locales: [...touched].sort() };
  }

  templateCsv() {
    const keys = allTranslationKeys();
    const lines = ['key,en,am', ...keys.map((key) => csvRow([key, defaultValue('en', key), defaultValue('am', key)]))];
    return Buffer.from(`\uFEFF${lines.join('\n')}\n`, 'utf8');
  }

  /** Excel-compatible HTML table with every key and English + Amharic defaults. */
  exportKeysExcel() {
    const keys = allTranslationKeys();
    const head = '<tr><th>key</th><th>en</th><th>am</th></tr>';
    const body = keys
      .map(
        (key) =>
          `<tr><td>${escapeHtml(key)}</td><td>${escapeHtml(defaultValue('en', key))}</td><td>${escapeHtml(defaultValue('am', key))}</td></tr>`,
      )
      .join('');
    return Buffer.from(`\uFEFF<table>${head}${body}</table>`, 'utf8');
  }

  private entry(tenantId: string, locale: string, key: string, value: string): LocaleEntry {
    return this.entries.create({
      id: randomUUID(),
      tenantId,
      locale,
      key,
      value,
    });
  }

  private async bucket(tenantId: string) {
    const current = this.cache.get(tenantId);
    if (current) return current;
    const locales = (
      await this.entries
        .createQueryBuilder('entry')
        .select('DISTINCT entry.locale', 'locale')
        .getRawMany<{ locale: string }>()
    ).map((row) => row.locale);
    const bucket: CacheBucket = { version: Date.now(), catalogs: new Map(), locales };
    this.cache.set(tenantId, bucket);
    return bucket;
  }

  private invalidate(tenantId: string) {
    this.cache.delete(tenantId);
  }

  private requireTenant() {
    const tenantId = currentTenantId();
    if (!tenantId) throw new BadRequestException('Open this stock from its address.');
    return tenantId;
  }

  private normalizeLocale(value: string) {
    const code = value.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
    if (!/^[a-z]{2,8}$/.test(code)) throw new BadRequestException('Use a short language code like en or am.');
    return code;
  }

  private maybeLocale(header: string) {
    const code = header.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
    if (!/^[a-z]{2,8}$/.test(code)) return null;
    if (['key', 'keys', 'id', 'value', 'translation', 'text', 'locale', 'language', 'lang'].includes(code)) return null;
    return code;
  }
}

function csvRow(cells: string[]) {
  return cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',');
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
