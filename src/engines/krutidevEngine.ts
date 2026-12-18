export interface ConversionReport {
  output: string;
  unmappedCharacters: string[];
  warning: string | null;
}

const unicodeToKrutiMap: Array<[string, string]> = [
  ['क्ष', '{k'],
  ['त्र', '='],
  ['ज्ञ', 'K'],
  ['श्र', 'J'],
  ['क्र', 'Ø'],
  ['प्र', 'iz'],
  ['द्र', 'nz'],
  ['ट्र', 'Vª'],
  ['ह्य', 'á'],
  ['द्य', '|'],
  ['द्व', '}'],
  ['त्त', 'Ùk'],
  ['क्त', 'ä'],
  ['क्', 'D'],
  ['ख्', '['],
  ['ग्', 'X'],
  ['घ्', '?'],
  ['च्', 'P'],
  ['ज्', 'T'],
  ['झ्', 'Ö'],
  ['ण्', '.'],
  ['त्', 'R'],
  ['थ्', 'F'],
  ['ध्', '/'],
  ['न्', 'U'],
  ['प्', 'I'],
  ['फ्', '¶'],
  ['ब्', 'C'],
  ['भ्', 'H'],
  ['म्', 'E'],
  ['य्', ';~'],
  ['ल्', 'Y'],
  ['व्', 'O'],
  ['श्', "'"],
  ['ष्', '"'],
  ['स्', 'L'],
  ['ह्', 'g~'],
  ['अ', 'v'],
  ['आ', 'vk'],
  ['इ', 'b'],
  ['ई', 'bZ'],
  ['उ', 'm'],
  ['ऊ', 'Å'],
  ['ए', ','],
  ['ऐ', ',s'],
  ['ओ', 'vks'],
  ['औ', 'vkS'],
  ['ऋ', '_'],
  ['क', 'd'],
  ['ख', '[k'],
  ['ग', 'x'],
  ['घ', '?k'],
  ['ङ', '³'],
  ['च', 'p'],
  ['छ', 'N'],
  ['ज', 't'],
  ['झ', '>'],
  ['ञ', '´'],
  ['ट', 'V'],
  ['ठ', 'B'],
  ['ड', 'M'],
  ['ढ', '<'],
  ['ण', '.k'],
  ['त', 'r'],
  ['थ', 'Fk'],
  ['द', 'n'],
  ['ध', '/k'],
  ['न', 'u'],
  ['प', 'i'],
  ['फ', 'Q'],
  ['ब', 'c'],
  ['भ', 'Hk'],
  ['म', 'e'],
  ['य', ';'],
  ['र', 'j'],
  ['ल', 'y'],
  ['व', 'o'],
  ['श', "'k"],
  ['ष', '"k'],
  ['स', 'l'],
  ['ह', 'g'],
  ['ळ', 'G'],
  ['ा', 'k'],
  ['ी', 'h'],
  ['ु', 'q'],
  ['ू', 'w'],
  ['ृ', '`'],
  ['े', 's'],
  ['ै', 'S'],
  ['ो', 'ks'],
  ['ौ', 'kS'],
  ['ं', 'a'],
  ['ँ', '¡'],
  ['ः', '%'],
  ['्', '~'],
  ['़', '+'],
  ['।', 'A'],
  ['०', '0'],
  ['१', '1'],
  ['२', '2'],
  ['३', '3'],
  ['४', '4'],
  ['५', '5'],
  ['६', '6'],
  ['७', '7'],
  ['८', '8'],
  ['९', '9'],
];

const unicodeLookup = new Map<string, string>(unicodeToKrutiMap);

const krutiToUnicodeMap: Array<[string, string]> = [
  ['vkS', 'औ'],
  ['vks', 'ओ'],
  ['vk', 'आ'],
  ['bZ', 'ई'],
  [',s', 'ऐ'],
  ['kS', 'ौ'],
  ['ks', 'ो'],
  ['{k', 'क्ष'],
  ['Ùk', 'त्त'],
  ['iz', 'प्र'],
  ['nz', 'द्र'],
  ['Vª', 'ट्र'],
  ['[k', 'ख'],
  ['?k', 'घ'],
  ['.k', 'ण'],
  ['Fk', 'थ'],
  ['/k', 'ध'],
  ['Hk', 'भ'],
  ["'k", 'श'],
  ['"k', 'ष'],
  ['g~', 'ह्'],
  ['=', 'त्र'],
  ['K', 'ज्ञ'],
  ['J', 'श्र'],
  ['Ø', 'क्र'],
  ['á', 'ह्य'],
  ['|', 'द्य'],
  ['}', 'द्व'],
  ['ä', 'क्त'],
  ['D', 'क्'],
  ['[', 'ख्'],
  ['X', 'ग्'],
  ['?', 'घ्'],
  ['P', 'च्'],
  ['T', 'ज्'],
  ['Ö', 'झ्'],
  ['.', 'ण्'],
  ['R', 'त्'],
  ['F', 'थ्'],
  ['/', 'ध्'],
  ['U', 'न्'],
  ['I', 'प्'],
  ['¶', 'फ्'],
  ['C', 'ब्'],
  ['H', 'भ्'],
  ['E', 'म्'],
  [';~', 'य्'],
  ['Y', 'ल्'],
  ['O', 'व्'],
  ["'", 'श्'],
  ['"', 'ष्'],
  ['L', 'स्'],
  ['v', 'अ'],
  ['b', 'इ'],
  ['m', 'उ'],
  ['Å', 'ऊ'],
  [',', 'ए'],
  ['_', 'ऋ'],
  ['d', 'क'],
  ['x', 'ग'],
  ['³', 'ङ'],
  ['p', 'च'],
  ['N', 'छ'],
  ['t', 'ज'],
  ['>', 'झ'],
  ['´', 'ञ'],
  ['V', 'ट'],
  ['B', 'ठ'],
  ['M', 'ड'],
  ['<', 'ढ'],
  ['r', 'त'],
  ['n', 'द'],
  ['u', 'न'],
  ['i', 'प'],
  ['Q', 'फ'],
  ['c', 'ब'],
  ['e', 'म'],
  [';', 'य'],
  ['j', 'र'],
  ['y', 'ल'],
  ['l', 'स'],
  ['o', 'व'],
  ['g', 'ह'],
  ['G', 'ळ'],
  ['k', 'ा'],
  ['h', 'ी'],
  ['q', 'ु'],
  ['w', 'ू'],
  ['`', 'ृ'],
  ['s', 'े'],
  ['S', 'ै'],
  ['a', 'ं'],
  ['¡', 'ँ'],
  ['%', 'ः'],
  ['~', '्'],
  ['+', '़'],
  ['A', '।'],
];

function isDevanagariConsonant(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x0915 && code <= 0x0939) || ch === 'ळ';
}

function isDevanagariMatraChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x093e && code <= 0x094c) || ch === 'ं' || ch === 'ँ' || ch === 'ः';
}

function reorderUnicodeForKruti(text: string): string {
  const chars = Array.from(text);
  let i = 0;
  while (i + 2 < chars.length) {
    if (chars[i] === 'र' && chars[i + 1] === '्' && isDevanagariConsonant(chars[i + 2])) {
      const precededByHalant = i > 0 && chars[i - 1] === '्';
      if (!precededByHalant) {
        chars.splice(i, 2);
        let target = i + 1;
        while (target < chars.length && (isDevanagariMatraChar(chars[target]) || chars[target] === '्')) {
          if (chars[target] === '्' && target + 1 < chars.length) target += 2;
          else target += 1;
        }
        chars.splice(Math.min(target, chars.length), 0, '\uFFF0');
        continue;
      }
    }
    i += 1;
  }

  let k = 1;
  while (k < chars.length) {
    if (chars[k] === '\u093F') {
      let start = k - 1;
      while (start >= 2 && chars[start - 1] === '्' && isDevanagariConsonant(chars[start - 2])) {
        start -= 2;
      }
      chars.splice(k, 1);
      chars.splice(start, 0, '\u093F');
    }
    k += 1;
  }
  return chars.join('');
}

export function unicodeToKrutiDev(input: string): ConversionReport {
  if (!input) return { output: '', unmappedCharacters: [], warning: null };
  const normalized = reorderUnicodeForKruti(input);
  let out = '';
  const unmapped = new Set<string>();
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === '\uFFF0') {
      out += 'Z';
      i += 1;
      continue;
    }
    if (ch === '\u093F') {
      out += 'f';
      i += 1;
      continue;
    }
    let matched = false;
    for (let len = 3; len >= 1; len--) {
      if (i + len <= normalized.length) {
        const sub = normalized.slice(i, i + len);
        const mapped = unicodeLookup.get(sub);
        if (mapped !== undefined) {
          out += mapped;
          i += len;
          matched = true;
          break;
        }
      }
    }
    if (!matched) {
      const code = ch.charCodeAt(0);
      if (code >= 0x0900 && code <= 0x097f) {
        unmapped.add(ch);
      }
      out += ch;
      i += 1;
    }
  }
  const unmappedList = Array.from(unmapped);
  return {
    output: out,
    unmappedCharacters: unmappedList,
    warning:
      unmappedList.length > 0
        ? `Unmapped Devanagari chars preserved as-is: ${unmappedList.join(', ')}`
        : null,
  };
}

export function krutiDevToUnicode(input: string): ConversionReport {
  if (!input) return { output: '', unmappedCharacters: [], warning: null };
  const tokens: string[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === 'f') {
      tokens.push('\u093F');
      i += 1;
      continue;
    }
    if (ch === 'Z') {
      tokens.push('\uFFF0');
      i += 1;
      continue;
    }
    let matched = false;
    for (const [k, u] of krutiToUnicodeMap) {
      if (k === '.' && (i + 1 >= input.length || /\s/.test(input[i + 1]))) {
        continue;
      }
      if (input.startsWith(k, i)) {
        tokens.push(u);
        i += k.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      tokens.push(ch);
      i += 1;
    }
  }

  const reordered: string[] = [];
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok === '\u093F') {
      let end = idx + 1;
      while (end < tokens.length && tokens[end].endsWith('्')) {
        end += 1;
      }
      if (end < tokens.length) {
        for (let j = idx + 1; j <= end; j++) {
          reordered.push(tokens[j]);
        }
        reordered.push('ि');
        idx = end + 1;
        continue;
      }
    }
    if (tok === '\uFFF0' && reordered.length > 0) {
      let insertPos = reordered.length - 1;
      while (
        insertPos > 0 &&
        reordered[insertPos].length === 1 &&
        isDevanagariMatraChar(reordered[insertPos])
      ) {
        insertPos -= 1;
      }
      reordered.splice(insertPos, 0, 'र्');
      idx += 1;
      continue;
    }
    reordered.push(tok);
    idx += 1;
  }

  return { output: reordered.join(''), unmappedCharacters: [], warning: null };
}
