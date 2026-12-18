package com.example.engine.krutidev

/**
 * Unicode Devanagari <-> Kruti Dev 010 conversion engine (P3-S3, Decision D8).
 * Handles matra reordering (pre-base short 'ि' matra movement), reph ('र्' -> 'Z'),
 * conjuncts/half-forms, numerals, and punctuation.
 * Marked as assistive/preview-before-apply per R8 & P3-S3 acceptance criteria.
 */
object KrutiDevEngine {

  data class ConversionReport(
    val output: String,
    val unmappedCharacters: List<Char>,
    val warning: String? = null,
  )

  private val unicodeToKrutiMap = linkedMapOf(
    // Multi-char vowels & special combos first
    "क्ष" to "{k",
    "त्र" to "=",
    "ज्ञ" to "K",
    "श्र" to "J",
    "क्र" to "Ø",
    "प्र" to "iz",
    "द्र" to "nz",
    "ट्र" to "Vª",
    "ह्य" to "á",
    "द्य" to "|",
    "द्व" to "}",
    "त्त" to "Ùk",
    "क्त" to "ä",
    // Half forms (consonant + halant)
    "क्" to "D",
    "ख्" to "[",
    "ग्" to "X",
    "घ्" to "?",
    "च्" to "P",
    "ज्" to "T",
    "झ्" to "Ö",
    "ण्" to ".",
    "त्" to "R",
    "थ्" to "F",
    "ध्" to "/",
    "न्" to "U",
    "प्" to "I",
    "फ्" to "¶",
    "ब्" to "C",
    "भ्" to "H",
    "म्" to "E",
    "य्" to ";~",
    "ल्" to "Y",
    "व्" to "O",
    "श्" to "'",
    "ष्" to "\"",
    "स्" to "L",
    "ह्" to "g~",
    // Independent vowels
    "अ" to "v",
    "आ" to "vk",
    "इ" to "b",
    "ई" to "bZ",
    "उ" to "m",
    "ऊ" to "Å",
    "ए" to ",",
    "ऐ" to ",s",
    "ओ" to "vks",
    "औ" to "vkS",
    "ऋ" to "_",
    // Full consonants
    "क" to "d",
    "ख" to "[k",
    "ग" to "x",
    "घ" to "?k",
    "ङ" to "³",
    "च" to "p",
    "छ" to "N",
    "ज" to "t",
    "झ" to ">",
    "ञ" to "´",
    "ट" to "V",
    "ठ" to "B",
    "ड" to "M",
    "ढ" to "<",
    "ण" to ".k",
    "त" to "r",
    "थ" to "Fk",
    "द" to "n",
    "ध" to "/k",
    "न" to "u",
    "प" to "i",
    "फ" to "Q",
    "ब" to "c",
    "भ" to "Hk",
    "म" to "e",
    "य" to ";",
    "र" to "j",
    "ल" to "y",
    "व" to "o",
    "श" to "'k",
    "ष" to "\"k",
    "स" to "l",
    "ह" to "g",
    "ळ" to "G",
    // Matras & signs
    "ा" to "k",
    "ी" to "h",
    "ु" to "q",
    "ू" to "w",
    "ृ" to "`",
    "े" to "s",
    "ै" to "S",
    "ो" to "ks",
    "ौ" to "kS",
    "ं" to "a",
    "ँ" to "¡",
    "ः" to "%",
    "्" to "~",
    "़" to "+",
    "।" to "A",
    // Devanagari digits
    "०" to "0", "१" to "1", "२" to "2", "३" to "3", "४" to "4",
    "५" to "5", "६" to "6", "७" to "7", "८" to "8", "९" to "9",
  )

  private val krutiToUnicodeMap: List<Pair<String, String>> = listOf(
    "vkS" to "औ",
    "vks" to "ओ",
    "vk" to "आ",
    "bZ" to "ई",
    ",s" to "ऐ",
    "kS" to "ौ",
    "ks" to "ो",
    "{k" to "क्ष",
    "Ùk" to "त्त",
    "iz" to "प्र",
    "nz" to "द्र",
    "Vª" to "ट्र",
    "[k" to "ख",
    "?k" to "घ",
    ".k" to "ण",
    "Fk" to "थ",
    "/k" to "ध",
    "Hk" to "भ",
    "'k" to "श",
    "\"k" to "ष",
    "g~" to "ह्",
    "=" to "त्र",
    "K" to "ज्ञ",
    "J" to "श्र",
    "Ø" to "क्र",
    "á" to "ह्य",
    "|" to "द्य",
    "}" to "द्व",
    "ä" to "क्त",
    "D" to "क्",
    "[" to "ख्",
    "X" to "ग्",
    "?" to "घ्",
    "P" to "च्",
    "T" to "ज्",
    "Ö" to "झ्",
    "." to "ण्",
    "R" to "त्",
    "F" to "थ्",
    "/" to "ध्",
    "U" to "न्",
    "I" to "प्",
    "¶" to "फ्",
    "C" to "ब्",
    "H" to "भ्",
    "E" to "म्",
    ";~" to "य्",
    "Y" to "ल्",
    "O" to "व्",
    "'" to "श्",
    "\"" to "ष्",
    "L" to "स्",
    "v" to "अ",
    "b" to "इ",
    "m" to "उ",
    "Å" to "ऊ",
    "," to "ए",
    "_" to "ऋ",
    "d" to "क",
    "x" to "ग",
    "³" to "ङ",
    "p" to "च",
    "N" to "छ",
    "t" to "ज",
    ">" to "झ",
    "´" to "ञ",
    "V" to "ट",
    "B" to "ठ",
    "M" to "ड",
    "<" to "ढ",
    "r" to "त",
    "n" to "द",
    "u" to "न",
    "i" to "प",
    "Q" to "फ",
    "c" to "ब",
    "e" to "म",
    ";" to "य",
    "j" to "र",
    "y" to "ल",
    "l" to "स",
    "o" to "व",
    "g" to "ह",
    "G" to "ळ",
    "k" to "ा",
    "h" to "ी",
    "q" to "ु",
    "w" to "ू",
    "`" to "ृ",
    "s" to "े",
    "S" to "ै",
    "a" to "ं",
    "¡" to "ँ",
    "%" to "ः",
    "~" to "्",
    "+" to "़",
    "A" to "।",
  )

  fun unicodeToKrutiDev(input: String): ConversionReport {
    if (input.isEmpty()) return ConversionReport("", emptyList())
    // Step 1: Reorder Unicode pre-base short 'ि' (\u093F) before its consonant cluster,
    // and move reph ('र्' = \u0930\u094D) after the following consonant+matra using marker \uFFF0.
    val normalized = reorderUnicodeForKruti(input)
    val out = StringBuilder()
    val unmapped = mutableSetOf<Char>()
    var i = 0
    while (i < normalized.length) {
      if (normalized[i] == '\uFFF0') {
        out.append('Z')
        i++
        continue
      }
      if (normalized[i] == '\u093F') {
        out.append('f')
        i++
        continue
      }
      var matched = false
      for (len in 3 downTo 1) {
        if (i + len <= normalized.length) {
          val sub = normalized.substring(i, i + len)
          val mapped = unicodeToKrutiMap[sub]
          if (mapped != null) {
            out.append(mapped)
            i += len
            matched = true
            break
          }
        }
      }
      if (!matched) {
        val ch = normalized[i]
        if (ch in '\u0900'..'\u097F') {
          unmapped += ch
        }
        out.append(ch)
        i++
      }
    }
    val warn = if (unmapped.isNotEmpty()) {
      "Unmapped Devanagari chars preserved as-is: ${unmapped.joinToString(", ")}"
    } else null
    return ConversionReport(out.toString(), unmapped.toList(), warn)
  }

  fun krutiDevToUnicode(input: String): ConversionReport {
    if (input.isEmpty()) return ConversionReport("", emptyList())
    val tokens = mutableListOf<String>()
    var i = 0
    while (i < input.length) {
      val ch = input[i]
      if (ch == 'f') {
        tokens += "\u093F" // short i marker to push after next consonant/cluster
        i++
        continue
      }
      if (ch == 'Z') {
        tokens += "\uFFF0" // reph marker to pull before previous syllable
        i++
        continue
      }
      var matched = false
      for ((k, u) in krutiToUnicodeMap) {
        if (k == "." && (i + 1 >= input.length || input[i + 1].isWhitespace())) {
          continue
        }
        if (input.startsWith(k, i)) {
          tokens += u
          i += k.length
          matched = true
          break
        }
      }
      if (!matched) {
        tokens += ch.toString()
        i++
      }
    }

    // Reorder short 'ि' after its consonant/conjunct and reph before its consonant
    val reordered = mutableListOf<String>()
    var idx = 0
    while (idx < tokens.size) {
      val tok = tokens[idx]
      if (tok == "\u093F") {
        // Collect following consonant (plus any half-forms preceding it)
        var end = idx + 1
        while (end < tokens.size && tokens[end].endsWith("्")) {
          end++
        }
        if (end < tokens.size) {
          for (j in (idx + 1)..end) {
            reordered += tokens[j]
          }
          reordered += "ि"
          idx = end + 1
          continue
        }
      }
      if (tok == "\uFFF0" && reordered.isNotEmpty()) {
        // Walk backwards past matras/anusvara to insert 'र्' before the base consonant
        var insertPos = reordered.size - 1
        while (insertPos > 0 && isDevanagariMatraOrSign(reordered[insertPos])) {
          insertPos--
        }
        reordered.add(insertPos, "र्")
        idx++
        continue
      }
      reordered += tok
      idx++
    }
    return ConversionReport(reordered.joinToString(""), emptyList(), null)
  }

  private fun reorderUnicodeForKruti(text: String): String {
    val chars = text.toMutableList()
    // 1. Move 'र्' (\u0930\u094D) after the next consonant + matra as \uFFF0
    var i = 0
    while (i + 2 < chars.size) {
      if (chars[i] == 'र' && chars[i + 1] == '्' && isDevanagariConsonant(chars[i + 2])) {
        // Only treat as reph if not preceded by halant (not part of क्र, प्र etc.)
        val precededByHalant = i > 0 && chars[i - 1] == '्'
        if (!precededByHalant) {
          chars.removeAt(i)
          chars.removeAt(i)
          var target = i + 1
          while (target < chars.size && (isDevanagariMatraChar(chars[target]) || chars[target] == '्')) {
            if (chars[target] == '्' && target + 1 < chars.size) target += 2 else target++
          }
          chars.add(target.coerceAtMost(chars.size), '\uFFF0')
          continue
        }
      }
      i++
    }
    // 2. Move 'ि' (\u093F) before its preceding consonant cluster (handling half-consonants)
    var k = 1
    while (k < chars.size) {
      if (chars[k] == '\u093F') {
        var start = k - 1
        while (start >= 2 && chars[start - 1] == '्' && isDevanagariConsonant(chars[start - 2])) {
          start -= 2
        }
        chars.removeAt(k)
        chars.add(start, '\u093F')
      }
      k++
    }
    return chars.joinToString("")
  }

  private fun isDevanagariConsonant(ch: Char): Boolean = ch in '\u0915'..'\u0939' || ch == 'ळ'
  private fun isDevanagariMatraChar(ch: Char): Boolean = ch in '\u093E'..'\u094C' || ch in setOf('ं', 'ँ', 'ः')
  private fun isDevanagariMatraOrSign(token: String): Boolean {
    return token.length == 1 && isDevanagariMatraChar(token[0])
  }
}
