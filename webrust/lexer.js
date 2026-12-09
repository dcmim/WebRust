// Pure JavaScript Rust Lexer for WebRust

import { RustError } from './types.js';

export const KEYWORDS = new Set([
  'as',
  'async',
  'await',
  'break',
  'const',
  'continue',
  'dyn',
  'else',
  'enum',
  'extern',
  'false',
  'fn',
  'for',
  'if',
  'impl',
  'in',
  'let',
  'loop',
  'match',
  'mod',
  'move',
  'mut',
  'pub',
  'ref',
  'return',
  'self',
  'Self',
  'static',
  'struct',
  'trait',
  'true',
  'type',
  'unsafe',
  'use',
  'where',
  'while',
]);

const INT_SUFFIXES = [
  'i128', 'u128', 'isize', 'usize', 'i64', 'u64', 'i32', 'u32', 'i16', 'u16', 'i8', 'u8',
];
const FLOAT_SUFFIXES = ['f64', 'f32'];

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentContinue(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch, radix = 10) {
  if (radix === 2) return ch === '0' || ch === '1';
  if (radix === 8) return ch >= '0' && ch <= '7';
  if (radix === 10) return ch >= '0' && ch <= '9';
  if (radix === 16) {
    return (
      (ch >= '0' && ch <= '9') ||
      (ch >= 'a' && ch <= 'f') ||
      (ch >= 'A' && ch <= 'F')
    );
  }
  return false;
}

export function tokenize(source) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (source[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  const peek = (offset = 0) => source[i + offset] ?? '';

  const readEscape = (loc) => {
    advance(); // consume '\'
    const esc = peek();
    if (!esc) throw new RustError('SyntaxError', 'unterminated escape sequence', loc);
    advance();
    switch (esc) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case '\\':
        return '\\';
      case '"':
        return '"';
      case "'":
        return "'";
      case '0':
        return '\0';
      case 'x': {
        const hex = source.slice(i, i + 2);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
          throw new RustError('SyntaxError', `invalid hex escape \`\\x${hex}\``, loc);
        }
        advance(2);
        return String.fromCodePoint(Number.parseInt(hex, 16));
      }
      case 'u': {
        if (peek() !== '{') {
          throw new RustError('SyntaxError', 'expected `{` after `\\u`', loc);
        }
        advance();
        let hex = '';
        while (i < source.length && peek() !== '}') {
          if (peek() !== '_') hex += peek();
          advance();
        }
        if (peek() !== '}') {
          throw new RustError('SyntaxError', 'unterminated unicode escape', loc);
        }
        advance();
        if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) {
          throw new RustError('SyntaxError', `invalid unicode escape \`\\u{${hex}}\``, loc);
        }
        const cp = Number.parseInt(hex, 16);
        if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
          throw new RustError('SyntaxError', `invalid unicode scalar value U+${hex}`, loc);
        }
        return String.fromCodePoint(cp);
      }
      case '\n': {
        while (i < source.length && (peek() === ' ' || peek() === '\t' || peek() === '\n' || peek() === '\r')) {
          advance();
        }
        return '';
      }
      default:
        throw new RustError('SyntaxError', `unknown character escape \`\\${esc}\``, loc);
    }
  };

  while (i < source.length) {
    const ch = peek();

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      advance();
      continue;
    }

    // Line comment
    if (ch === '/' && peek(1) === '/') {
      while (i < source.length && peek() !== '\n') advance();
      continue;
    }

    // Nested block comment
    if (ch === '/' && peek(1) === '*') {
      const loc = { line, col };
      advance(2);
      let depth = 1;
      while (i < source.length && depth > 0) {
        if (peek() === '/' && peek(1) === '*') {
          depth++;
          advance(2);
        } else if (peek() === '*' && peek(1) === '/') {
          depth--;
          advance(2);
        } else {
          advance();
        }
      }
      if (depth > 0) {
        throw new RustError('SyntaxError', 'unterminated block comment', loc);
      }
      continue;
    }

    const loc = { line, col };

    // Raw string literals: r"...", r#"..."#, br#"..."#
    if (
      (ch === 'r' || (ch === 'b' && peek(1) === 'r')) &&
      (peek(ch === 'b' ? 2 : 1) === '"' || peek(ch === 'b' ? 2 : 1) === '#')
    ) {
      const isByte = ch === 'b';
      if (isByte) advance();
      advance(); // consume 'r'
      let hashes = 0;
      while (peek() === '#') {
        hashes++;
        advance();
      }
      if (peek() !== '"') {
        throw new RustError('SyntaxError', 'expected `"` in raw string literal', loc);
      }
      advance(); // consume '"'
      let str = '';
      const closing = '"' + '#'.repeat(hashes);
      let closed = false;
      while (i < source.length) {
        if (source.startsWith(closing, i)) {
          advance(closing.length);
          closed = true;
          break;
        }
        str += peek();
        advance();
      }
      if (!closed) {
        throw new RustError('SyntaxError', 'unterminated raw string literal', loc);
      }
      tokens.push({ type: isByte ? 'bytes' : 'string', value: str, loc });
      continue;
    }

    // Byte string / byte char: b"..." or b'a'
    if (ch === 'b' && (peek(1) === '"' || peek(1) === "'")) {
      advance();
      if (peek() === '"') {
        advance();
        let str = '';
        while (i < source.length && peek() !== '"') {
          str += peek() === '\\' ? readEscape(loc) : (advance(), source[i - 1]);
        }
        if (peek() !== '"') throw new RustError('SyntaxError', 'unterminated byte string', loc);
        advance();
        tokens.push({ type: 'bytes', value: str, loc });
        continue;
      }
      if (peek() === "'") {
        advance();
        let val = peek() === '\\' ? readEscape(loc) : (advance(), source[i - 1]);
        if (peek() !== "'") throw new RustError('SyntaxError', 'unterminated byte literal', loc);
        advance();
        if (val.codePointAt(0) > 127) {
          throw new RustError('SyntaxError', 'byte literal must be ASCII', loc);
        }
        tokens.push({ type: 'int', value: BigInt(val.codePointAt(0)), suffix: 'u8', loc });
        continue;
      }
    }

    // String literal "..."
    if (ch === '"') {
      advance();
      let str = '';
      while (i < source.length && peek() !== '"') {
        if (peek() === '\\') {
          str += readEscape(loc);
        } else {
          str += peek();
          advance();
        }
      }
      if (peek() !== '"') {
        throw new RustError('SyntaxError', 'unterminated double quote string', loc);
      }
      advance();
      tokens.push({ type: 'string', value: str, loc });
      continue;
    }

    // Lifetime / loop label `'ident` OR Char literal `'a'`
    if (ch === "'") {
      // Check if it's a lifetime or label: `'a` not followed by `'` (and starts with identStart, not `\`)
      if (isIdentStart(peek(1)) && peek(1) !== '\\') {
        // Look ahead to see if there's a closing single quote immediately after the ident
        let k = 1;
        while (isIdentContinue(peek(k))) k++;
        if (peek(k) !== "'") {
          advance(); // consume `'`
          let label = '';
          while (i < source.length && isIdentContinue(peek())) {
            label += peek();
            advance();
          }
          tokens.push({ type: 'lifetime', value: label, loc });
          continue;
        }
      }

      advance();
      if (peek() === "'") {
        throw new RustError('SyntaxError', 'empty character literal', loc);
      }
      let charVal = '';
      if (peek() === '\\') {
        charVal = readEscape(loc);
      } else {
        const cp = source.codePointAt(i);
        charVal = String.fromCodePoint(cp);
        advance(charVal.length);
      }
      if (peek() !== "'") {
        throw new RustError('SyntaxError', 'character literal may only contain one codepoint', loc);
      }
      advance();
      tokens.push({ type: 'char', value: charVal, loc });
      continue;
    }

    // Number literal (int or float)
    if (ch >= '0' && ch <= '9') {
      let radix = 10;
      let isFloat = false;
      let raw = '';

      if (ch === '0' && (peek(1) === 'x' || peek(1) === 'X')) {
        radix = 16;
        advance(2);
      } else if (ch === '0' && (peek(1) === 'b' || peek(1) === 'B')) {
        radix = 2;
        advance(2);
      } else if (ch === '0' && (peek(1) === 'o' || peek(1) === 'O')) {
        radix = 8;
        advance(2);
      }

      while (i < source.length && (isDigit(peek(), radix) || peek() === '_')) {
        if (peek() !== '_') raw += peek();
        advance();
      }

      if (raw.length === 0) {
        throw new RustError('SyntaxError', 'no valid digits found for number', loc);
      }

      // Decimal point (only for base 10, and not range `..` or tuple/method `.ident`)
      if (radix === 10 && peek() === '.' && peek(1) !== '.' && !isIdentStart(peek(1))) {
        isFloat = true;
        raw += '.';
        advance();
        while (i < source.length && (isDigit(peek(), 10) || peek() === '_')) {
          if (peek() !== '_') raw += peek();
          advance();
        }
      }

      // Exponent (base 10)
      if (radix === 10 && (peek() === 'e' || peek() === 'E')) {
        isFloat = true;
        raw += peek();
        advance();
        if (peek() === '+' || peek() === '-') {
          raw += peek();
          advance();
        }
        let expDigits = '';
        while (i < source.length && (isDigit(peek(), 10) || peek() === '_')) {
          if (peek() !== '_') expDigits += peek();
          advance();
        }
        if (!expDigits) {
          throw new RustError('SyntaxError', 'expected at least one digit in exponent', loc);
        }
        raw += expDigits;
      }

      // Optional type suffix
      let suffix = null;
      if (isIdentStart(peek())) {
        let ident = '';
        while (i < source.length && isIdentContinue(peek())) {
          ident += peek();
          advance();
        }
        if (FLOAT_SUFFIXES.includes(ident)) {
          isFloat = true;
          suffix = ident;
        } else if (!isFloat && INT_SUFFIXES.includes(ident)) {
          suffix = ident;
        } else {
          throw new RustError('SyntaxError', `invalid suffix \`${ident}\` for number literal`, loc);
        }
      }

      if (isFloat) {
        tokens.push({ type: 'float', value: Number(raw), suffix, loc });
      } else {
        const prefix = radix === 16 ? '0x' : radix === 8 ? '0o' : radix === 2 ? '0b' : '';
        tokens.push({ type: 'int', value: BigInt(prefix + raw), suffix, loc });
      }
      continue;
    }

    // Identifiers & Keywords
    if (isIdentStart(ch)) {
      let ident = '';
      while (i < source.length && isIdentContinue(peek())) {
        ident += peek();
        advance();
      }
      if (ident === 'true' || ident === 'false') {
        tokens.push({ type: 'bool', value: ident === 'true', loc });
      } else if (KEYWORDS.has(ident)) {
        tokens.push({ type: 'keyword', value: ident, loc });
      } else {
        tokens.push({ type: 'ident', value: ident, loc });
      }
      continue;
    }

    // Multi-character operators
    const threeChar = source.slice(i, i + 3);
    if (threeChar === '..=' || threeChar === '<<=' || threeChar === '>>=') {
      tokens.push({ type: 'punct', value: threeChar, loc });
      advance(3);
      continue;
    }

    const twoChar = source.slice(i, i + 2);
    if (
      [
        '::', '->', '=>', '..', '==', '!=', '<=', '>=', '&&', '||',
        '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
      ].includes(twoChar)
    ) {
      tokens.push({ type: 'punct', value: twoChar, loc });
      advance(2);
      continue;
    }

    // Single-character punctuation/operators
    if ('+-*/%&|^!=<>(){}[],;:.?@#$'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, loc });
      advance();
      continue;
    }

    throw new RustError('SyntaxError', `unexpected character \`${ch}\``, loc);
  }

  tokens.push({ type: 'eof', value: '', loc: { line, col } });
  return tokens;
}
