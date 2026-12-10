/**
 * eGain KB language code → numeric id. These ids are fixed across tenants (bit
 * flags, plus a few later additions); the eGain KB console uses this same table
 * (knowledgebase `common/helpers/langugeIdPropertyMappings.ts`) when it creates
 * articles, rather than looking ids up.
 */
export const KB_LANGUAGE_IDS: Readonly<Record<string, number>> = {
  'en-us': 1,
  'fr-fr': 2,
  'en-gb': 4,
  'es-es': 8,
  'it-it': 16,
  'nl-nl': 32,
  'da-dk': 64,
  'sv-se': 128,
  'pt-pt': 256,
  'fi-fi': 512,
  'nb-no': 1024,
  'nn-no': 2048,
  'ja-jp': 4096,
  'de-de': 8192,
  'pt-br': 16384,
  'zh-cn': 32768,
  'zh-tw': 65536,
  'ko-kr': 131072,
  'ru-ru': 262144,
  'el-gr': 524288,
  'tr-tr': 1048576,
  'pl-pl': 2097152,
  'cs-cz': 4194304,
  'sk-sk': 8388608,
  'hu-hu': 16777216,
  'sr-sr': 33554432,
  'ar-sa': 67108864,
  'hr-hr': 134217728,
  'ro-ro': 268435456,
  'th-th': 536870912,
  'xx-xx': 1073741824,
  'vi-vn': 2049,
  'id-id': 2050,
  'ms-my': 2051,
  'fil-ph': 2052,
  'hi-in': 2053,
  'uk-ua': 2054,
  'bg-bg': 2055,
  'sl-si': 2056,
  'fr-ca': 2057,
  'de-at': 2058,
}

export function kbLanguageIdForCode(code: string): string | undefined {
  const id = KB_LANGUAGE_IDS[code.trim().toLowerCase()]
  return id != null ? String(id) : undefined
}
