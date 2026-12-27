import type { LanguageCode } from '../data/languages'
import type { TranslateResult } from '../types'

const DEEPL_FREE_ENDPOINT = 'https://api-free.deepl.com/v2/translate'
const DEEPL_PRO_ENDPOINT = 'https://api.deepl.com/v2/translate'

const DEEPL_SOURCE_MAP: Record<string, string> = {
  ar: 'AR',
  bg: 'BG',
  cs: 'CS',
  da: 'DA',
  de: 'DE',
  el: 'EL',
  en: 'EN',
  es: 'ES',
  et: 'ET',
  fi: 'FI',
  fr: 'FR',
  he: 'HE',
  hu: 'HU',
  id: 'ID',
  it: 'IT',
  ja: 'JA',
  ko: 'KO',
  lt: 'LT',
  lv: 'LV',
  nl: 'NL',
  no: 'NB',
  pl: 'PL',
  pt: 'PT',
  ro: 'RO',
  ru: 'RU',
  sk: 'SK',
  sl: 'SL',
  sv: 'SV',
  th: 'TH',
  tr: 'TR',
  uk: 'UK',
  vi: 'VI',
  'zh-CN': 'ZH',
  'zh-TW': 'ZH',
}

const DEEPL_TARGET_MAP: Record<string, string> = {
  ...DEEPL_SOURCE_MAP,
  en: 'EN-US',
  pt: 'PT-BR',
  'zh-CN': 'ZH-HANS',
  'zh-TW': 'ZH-HANT',
}

const DEEPL_DETECTED_TO_LOCAL: Record<string, LanguageCode> = {
  NB: 'no' as LanguageCode,
  ZH: 'zh-CN' as LanguageCode,
  'ZH-HANS': 'zh-CN' as LanguageCode,
  'ZH-HANT': 'zh-TW' as LanguageCode,
  'EN-US': 'en' as LanguageCode,
  'EN-GB': 'en' as LanguageCode,
  'PT-BR': 'pt' as LanguageCode,
  'PT-PT': 'pt' as LanguageCode,
}

export interface DeepLTranslationItem {
  detected_source_language?: string
  text: string
}

export interface DeepLResponse {
  translations?: DeepLTranslationItem[]
  message?: string
}

export class DeepLTranslateError extends Error {
  constructor(message: string, name = 'DeepL') {
    super(message)
    this.name = name
  }
}

export function resolveDeepLEndpoint(apiKey: string): string {
  return apiKey.trim().endsWith(':fx') ? DEEPL_FREE_ENDPOINT : DEEPL_PRO_ENDPOINT
}

export function toDeepLSourceLang(code: LanguageCode): string | undefined | null {
  if (code === 'auto')
    return undefined
  return DEEPL_SOURCE_MAP[code] ?? null
}

export function toDeepLTargetLang(code: LanguageCode): string | null {
  return DEEPL_TARGET_MAP[code] ?? null
}

export function fromDeepLDetectedLang(detected: string | undefined, fallback: LanguageCode): LanguageCode {
  if (!detected)
    return fallback
  const upper = detected.toUpperCase()
  if (DEEPL_DETECTED_TO_LOCAL[upper])
    return DEEPL_DETECTED_TO_LOCAL[upper]
  return upper.toLowerCase() as LanguageCode
}

export async function translateWithDeepL(
  text: string,
  from: LanguageCode,
  to: LanguageCode,
  apiKey?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TranslateResult> {
  const trimmedKey = apiKey?.trim()
  if (!trimmedKey)
    throw new DeepLTranslateError('Please set your DeepL API key in extension preferences', 'DeepL API Key Missing')

  const targetLang = toDeepLTargetLang(to)
  if (!targetLang)
    throw new DeepLTranslateError(`DeepL does not support target language "${to}"`, 'Unsupported Language')

  const sourceLang = toDeepLSourceLang(from)
  if (sourceLang === null)
    throw new DeepLTranslateError(`DeepL does not support source language "${from}"`, 'Unsupported Language')

  const payload: Record<string, unknown> = {
    text: [text],
    target_lang: targetLang,
  }
  if (sourceLang)
    payload.source_lang = sourceLang

  const response = await fetchImpl(resolveDeepLEndpoint(trimmedKey), {
    method: 'POST',
    headers: {
      'Authorization': `DeepL-Auth-Key ${trimmedKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    if (response.status === 403)
      throw new DeepLTranslateError('Invalid DeepL API key', 'DeepL Authentication Failed')
    if (response.status === 429)
      throw new DeepLTranslateError('Please try again later', 'Too many requests')
    if (response.status === 456)
      throw new DeepLTranslateError('DeepL character quota exceeded', 'Quota Exceeded')

    let detail = `HTTP ${response.status}`
    try {
      const errBody = await response.json() as DeepLResponse
      if (errBody?.message)
        detail = errBody.message
    }
    catch {}
    throw new DeepLTranslateError(detail, 'DeepL Error')
  }

  const data = await response.json() as DeepLResponse
  const first = data.translations?.[0]
  if (!first)
    throw new DeepLTranslateError('Empty translation response from DeepL', 'DeepL Error')

  return {
    original: text,
    translated: first.text,
    from: from === 'auto' ? fromDeepLDetectedLang(first.detected_source_language, from) : from,
    to,
  }
}
