import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DeepLTranslateError,
  fromDeepLDetectedLang,
  resolveDeepLEndpoint,
  toDeepLSourceLang,
  toDeepLTargetLang,
  translateWithDeepL,
} from '../src/logic/deepl.ts'
import type { LanguageCode } from '../src/data/languages.ts'

test('resolveDeepLEndpoint chooses free vs pro endpoint by :fx suffix', () => {
  assert.equal(resolveDeepLEndpoint('abc123:fx'), 'https://api-free.deepl.com/v2/translate')
  assert.equal(resolveDeepLEndpoint('  abc123:fx  '), 'https://api-free.deepl.com/v2/translate')
  assert.equal(resolveDeepLEndpoint('abc123-pro-key'), 'https://api.deepl.com/v2/translate')
})

test('language code mapping handles auto, Chinese variants, and unsupported codes', () => {
  assert.equal(toDeepLSourceLang('auto' as LanguageCode), undefined)
  assert.equal(toDeepLSourceLang('zh-CN' as LanguageCode), 'ZH')
  assert.equal(toDeepLTargetLang('zh-CN' as LanguageCode), 'ZH-HANS')
  assert.equal(toDeepLTargetLang('zh-TW' as LanguageCode), 'ZH-HANT')
  assert.equal(toDeepLTargetLang('en' as LanguageCode), 'EN-US')
  assert.equal(toDeepLTargetLang('eo' as LanguageCode), null)
  assert.equal(fromDeepLDetectedLang('ZH', 'auto' as LanguageCode), 'zh-CN')
  assert.equal(fromDeepLDetectedLang('NB', 'auto' as LanguageCode), 'no')
  assert.equal(fromDeepLDetectedLang('EN', 'auto' as LanguageCode), 'en')
})

test('translateWithDeepL rejects missing API key with DeepLTranslateError', async () => {
  await assert.rejects(
    () => translateWithDeepL('hello', 'auto' as LanguageCode, 'zh-CN' as LanguageCode, ''),
    (err: unknown) => err instanceof DeepLTranslateError && err.name === 'DeepL API Key Missing',
  )
})

test('translateWithDeepL sends proper payload and parses detected source language', async () => {
  let capturedUrl = ''
  let capturedInit: RequestInit | undefined
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url)
    capturedInit = init
    return new Response(
      JSON.stringify({
        translations: [{ detected_source_language: 'EN', text: '你好世界' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }) as typeof fetch

  const res = await translateWithDeepL(
    'Hello world',
    'auto' as LanguageCode,
    'zh-CN' as LanguageCode,
    'test-key:fx',
    mockFetch,
  )

  assert.equal(capturedUrl, 'https://api-free.deepl.com/v2/translate')
  assert.equal((capturedInit?.headers as Record<string, string>).Authorization, 'DeepL-Auth-Key test-key:fx')
  const sentBody = JSON.parse(String(capturedInit?.body))
  assert.deepEqual(sentBody, { text: ['Hello world'], target_lang: 'ZH-HANS' })
  assert.deepEqual(res, {
    original: 'Hello world',
    translated: '你好世界',
    from: 'en',
    to: 'zh-CN',
  })
})

test('translateWithDeepL maps 403, 429, and 456 errors cleanly', async () => {
  const makeFetch = (status: number) => (async () => new Response('{}', { status })) as typeof fetch

  await assert.rejects(
    () => translateWithDeepL('hi', 'en' as LanguageCode, 'fr' as LanguageCode, 'bad:fx', makeFetch(403)),
    (err: unknown) => err instanceof DeepLTranslateError && err.name === 'DeepL Authentication Failed',
  )
  await assert.rejects(
    () => translateWithDeepL('hi', 'en' as LanguageCode, 'fr' as LanguageCode, 'bad:fx', makeFetch(429)),
    (err: unknown) => err instanceof DeepLTranslateError && err.name === 'Too many requests',
  )
  await assert.rejects(
    () => translateWithDeepL('hi', 'en' as LanguageCode, 'fr' as LanguageCode, 'bad:fx', makeFetch(456)),
    (err: unknown) => err instanceof DeepLTranslateError && err.name === 'Quota Exceeded',
  )
})
