import test from 'node:test'
import assert from 'node:assert/strict'
import { books, check, keys } from '../scripts/words.mjs'
import { language, languages, later, t } from '../src/words.js'

test('tests are run in English and the sentence is its own key', () => {
  assert.equal(language, 'en')
  assert.equal(t('Round {n}', { n: 3 }), 'Round 3')
  assert.equal(later('Fire'), 'Fire')
  assert.deepEqual(Object.keys(books).sort(), Object.keys(languages).filter((id) => id !== 'en').sort())
})

test('the collector finds what is on the screen and in the data', () => {
  const used = keys()
  for (const key of ['Settings', 'First Light', 'Lebel M1886', 'Private', 'in the lift hall', 'Turn your phone on its side.']) assert.ok(used.has(key), key)
  for (const key of used.keys()) assert.doesNotMatch(key, /\$\{/)
})

for (const [id, found] of Object.entries(check()))
  test(id + ' has every sentence, with the same placeholders', () => {
    assert.deepEqual(found.missing, [], 'no translation')
    assert.deepEqual(found.empty, [], 'empty translation')
    assert.deepEqual(found.holes, [], 'placeholders differ')
  })
