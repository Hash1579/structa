/**
 * BLOCK — ID Utility
 * File: core/ids.js
 *
 * Base-26 ID generation for pages and topics.
 * Page ID:  3-char, counter per shelf   → 'AAA' … 'ZZZ' (17,576 max per shelf)
 * Topic ID: 3-char, counter per page    → 'AAA' … 'ZZZ' (17,576 max per page)
 * Combined: ACYBED = Topic 'ACY' inside Page 'BED'
 *
 * IDs are permanent. Deletion never recycles an ID.
 * No imports — pure utility, no side effects.
 */

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * Convert a 0-based integer counter to a padded base-26 string.
 * toBase26(0)  → 'AAA'
 * toBase26(1)  → 'AAB'
 * toBase26(25) → 'AAZ'
 * toBase26(26) → 'ABA'
 * toBase26(675)→ 'ZZZ'  (max for 3 chars)
 */
function toBase26(n, len = 3) {
  if (n < 0) throw new Error('ID counter cannot be negative')
  let result = ''
  let remaining = n
  for (let i = 0; i < len; i++) {
    result = CHARS[remaining % 26] + result
    remaining = Math.floor(remaining / 26)
  }
  if (remaining > 0) {
    throw new Error(`Counter ${n} exceeds max for ${len}-char ID (max: ${Math.pow(26, len) - 1})`)
  }
  return result
}

/**
 * Convert a base-26 string back to integer.
 * fromBase26('AAA') → 0
 * fromBase26('AAB') → 1
 * fromBase26('ZZZ') → 675
 */
function fromBase26(str) {
  let result = 0
  for (let i = 0; i < str.length; i++) {
    result = result * 26 + CHARS.indexOf(str[i].toUpperCase())
  }
  return result
}

/**
 * Generate the next page ID given the current counter value.
 * nextPageId(0) → 'AAA'
 * nextPageId(1) → 'AAB'
 */
function nextPageId(counter) {
  return toBase26(counter, 3)
}

/**
 * Generate the next topic ID given the current counter value.
 * nextTopicId(0) → 'AAA'
 */
function nextTopicId(counter) {
  return toBase26(counter, 3)
}

/**
 * Build the full 6-char combined ID.
 * combineId('ACY', 'BED') → 'ACYBED'
 */
function combineId(topicId, pageId) {
  return `${topicId}${pageId}`
}

/**
 * Split a 6-char combined ID.
 * splitId('ACYBED') → { topicId: 'ACY', pageId: 'BED' }
 */
function splitId(combinedId) {
  if (combinedId.length !== 6) throw new Error(`Invalid combined ID: ${combinedId}`)
  return {
    topicId: combinedId.slice(0, 3),
    pageId:  combinedId.slice(3, 6),
  }
}

/**
 * Validate a page or topic ID (3 uppercase alpha chars).
 */
function isValidId(id) {
  return typeof id === 'string' && /^[A-Z]{3}$/.test(id)
}

/**
 * Validate a combined topic ID (6 uppercase alpha chars).
 */
function isValidCombinedId(id) {
  return typeof id === 'string' && /^[A-Z]{6}$/.test(id)
}

module.exports = {
  toBase26,
  fromBase26,
  nextPageId,
  nextTopicId,
  combineId,
  splitId,
  isValidId,
  isValidCombinedId,
}
