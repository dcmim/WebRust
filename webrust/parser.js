// Pure JavaScript Rust Parser, macro_rules! Expander & AST Builder for WebRust

import { RustError } from './types.js';

const BIN_PRECEDENCE = {
  '=': 2,
  '+=': 2,
  '-=': 2,
  '*=': 2,
  '/=': 2,
  '%=': 2,
  '&=': 2,
  '|=': 2,
  '^=': 2,
  '<<=': 2,
  '>>=': 2,
  '..': 4,
  '..=': 4,
  '||': 6,
  '&&': 8,
  '==': 10,
  '!=': 10,
  '<': 10,
  '<=': 10,
  '>': 10,
  '>=': 10,
  '|': 12,
  '^': 14,
  '&': 16,
  '<<': 18,
  '>>': 18,
  '+': 20,
  '-': 20,
  '*': 22,
  '/': 22,
  '%': 22,
};

const RIGHT_ASSOC = new Set([
  '=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=',
]);

function matchingDelim(open) {
  if (open === '(') return ')';
  if (open === '[') return ']';
  if (open === '{') return '}';
  return null;
}

// Token-level macro_rules! matcher and expander
function matchMacroPattern(patternTokens, inputTokens) {
  function tryMatch(pIdx, iIdx, bindings) {
    if (pIdx === patternTokens.length && iIdx === inputTokens.length) {
      return bindings;
    }
    if (pIdx >= patternTokens.length) return null;

    const pt = patternTokens[pIdx];

    // Repetition `$( ... ) [sep] (* | + | ?)`
    if (pt.type === 'punct' && pt.value === '$' && patternTokens[pIdx + 1]?.value === '(') {
      let depth = 1;
      let j = pIdx + 2;
      while (j < patternTokens.length && depth > 0) {
        if (patternTokens[j].value === '(') depth++;
        else if (patternTokens[j].value === ')') depth--;
        j++;
      }
      const subPat = patternTokens.slice(pIdx + 2, j - 1);
      let sep = null;
      let quantIdx = j;
      if (
        quantIdx < patternTokens.length &&
        !['*', '+', '?'].includes(patternTokens[quantIdx].value)
      ) {
        sep = patternTokens[quantIdx];
        quantIdx++;
      }
      const quant = patternTokens[quantIdx]?.value;
      const nextPIdx = quantIdx + 1;

      const repNames = new Set();
      for (let k = 0; k < subPat.length - 1; k++) {
        if (subPat[k].value === '$' && subPat[k + 1]?.type === 'ident') {
          repNames.add(subPat[k + 1].value);
        }
      }

      // Collect repeated occurrences greedily
      const occurrences = [];
      let curI = iIdx;
      while (true) {
        if (quant === '?' && occurrences.length >= 1) break;
        const startI = curI;
        if (occurrences.length > 0 && sep) {
          const tok = inputTokens[curI];
          if (!tok || tok.value !== sep.value || tok.type !== sep.type) break;
          curI++;
        }
        const matchedRep = matchPrefix(subPat, inputTokens, curI);
        if (!matchedRep) {
          curI = startI;
          break;
        }
        occurrences.push(matchedRep.bindings);
        curI = matchedRep.nextIdx;
        if (curI === startI) break; // prevent infinite empty match
      }

      // Allow trailing separator if present before nextPIdx? (standard Rust allows optional trailing comma in args before call)
      if (occurrences.length > 0 && sep && inputTokens[curI]?.value === sep.value && inputTokens[curI]?.type === sep.type) {
        const withTrail = tryMatch(nextPIdx, curI + 1, mergeRepBindings(bindings, repNames, occurrences));
        if (withTrail) return withTrail;
      }

      if (quant === '+' && occurrences.length === 0) return null;
      return tryMatch(nextPIdx, curI, mergeRepBindings(bindings, repNames, occurrences));
    }

    // Metavariable `$name:frag`
    if (
      pt.type === 'punct' &&
      pt.value === '$' &&
      patternTokens[pIdx + 1]?.type === 'ident' &&
      patternTokens[pIdx + 2]?.value === ':'
    ) {
      const varName = patternTokens[pIdx + 1].value;
      const frag = patternTokens[pIdx + 3]?.value;
      const nextPatTok = patternTokens[pIdx + 4] || null;
      const consumed = consumeFragment(frag, inputTokens, iIdx, nextPatTok);
      if (!consumed) return null;
      const nextBindings = new Map(bindings);
      nextBindings.set(varName, { kind: 'single', tokens: consumed.tokens });
      return tryMatch(pIdx + 4, consumed.nextIdx, nextBindings);
    }

    // Literal token match
    const it = inputTokens[iIdx];
    if (!it || it.type !== pt.type || it.value !== pt.value) return null;
    return tryMatch(pIdx + 1, iIdx + 1, bindings);
  }

  function matchPrefix(subPat, input, startIdx) {
    // Find minimal prefix of input[startIdx..] matching subPat cleanly
    for (let end = startIdx; end <= input.length; end++) {
      const res = matchMacroPattern(subPat, input.slice(startIdx, end));
      if (res) {
        return { bindings: res, nextIdx: end };
      }
    }
    return null;
  }

  function mergeRepBindings(base, repNames, occurrences) {
    const out = new Map(base);
    for (const name of repNames) {
      const list = occurrences.map((occ) => occ.get(name)?.tokens || []);
      out.set(name, { kind: 'rep', items: list });
    }
    return out;
  }

  return tryMatch(0, 0, new Map());
}

function consumeFragment(frag, tokens, startIdx, nextPatTok) {
  if (startIdx >= tokens.length) return null;
  const first = tokens[startIdx];

  if (frag === 'ident') {
    if (first.type === 'ident' || first.type === 'keyword') {
      return { tokens: [first], nextIdx: startIdx + 1 };
    }
    return null;
  }
  if (frag === 'literal') {
    if (['int', 'float', 'bool', 'char', 'string', 'bytes'].includes(first.type)) {
      return { tokens: [first], nextIdx: startIdx + 1 };
    }
    if (first.value === '-' && (tokens[startIdx + 1]?.type === 'int' || tokens[startIdx + 1]?.type === 'float')) {
      return { tokens: tokens.slice(startIdx, startIdx + 2), nextIdx: startIdx + 2 };
    }
    return null;
  }
  if (frag === 'block') {
    if (first.value !== '{') return null;
    let depth = 0;
    let i = startIdx;
    while (i < tokens.length) {
      if (tokens[i].value === '{') depth++;
      else if (tokens[i].value === '}') {
        depth--;
        if (depth === 0) return { tokens: tokens.slice(startIdx, i + 1), nextIdx: i + 1 };
      }
      i++;
    }
    return null;
  }
  if (frag === 'tt') {
    if (matchingDelim(first.value)) {
      const open = first.value;
      const close = matchingDelim(open);
      let depth = 0;
      let i = startIdx;
      while (i < tokens.length) {
        if (tokens[i].value === open) depth++;
        else if (tokens[i].value === close) {
          depth--;
          if (depth === 0) return { tokens: tokens.slice(startIdx, i + 1), nextIdx: i + 1 };
        }
        i++;
      }
      return null;
    }
    return { tokens: [first], nextIdx: startIdx + 1 };
  }

  // `expr`, `ty`, `stmt`, `pat`, `path`: scan balanced delimiters up to next literal token or end
  let pDepth = 0;
  let bDepth = 0;
  let cDepth = 0;
  let i = startIdx;
  while (i < tokens.length) {
    const t = tokens[i];
    if (pDepth === 0 && bDepth === 0 && cDepth === 0 && i > startIdx) {
      if (nextPatTok && t.type === nextPatTok.type && t.value === nextPatTok.value) {
        break;
      }
      if (!nextPatTok && (t.value === ',' || t.value === ';')) {
        // Only stop at top-level comma/semicolon if caller pattern ended here
        break;
      }
    }
    if (t.value === '(') pDepth++;
    else if (t.value === ')') {
      if (pDepth === 0) break;
      pDepth--;
    } else if (t.value === '[') bDepth++;
    else if (t.value === ']') {
      if (bDepth === 0) break;
      bDepth--;
    } else if (t.value === '{') cDepth++;
    else if (t.value === '}') {
      if (cDepth === 0) break;
      cDepth--;
    }
    i++;
  }
  if (i === startIdx) return null;
  return { tokens: tokens.slice(startIdx, i), nextIdx: i };
}

function expandMacroBody(bodyTokens, bindings) {
  const out = [];
  let i = 0;
  while (i < bodyTokens.length) {
    const t = bodyTokens[i];
    if (t.type === 'punct' && t.value === '$') {
      if (bodyTokens[i + 1]?.value === '(') {
        let depth = 1;
        let j = i + 2;
        while (j < bodyTokens.length && depth > 0) {
          if (bodyTokens[j].value === '(') depth++;
          else if (bodyTokens[j].value === ')') depth--;
          j++;
        }
        const subBody = bodyTokens.slice(i + 2, j - 1);
        let sep = null;
        let qIdx = j;
        if (qIdx < bodyTokens.length && !['*', '+'].includes(bodyTokens[qIdx].value)) {
          sep = bodyTokens[qIdx];
          qIdx++;
        }
        // Find repetition length from first `$var` inside subBody
        let count = 0;
        for (let k = 0; k < subBody.length - 1; k++) {
          if (subBody[k].value === '$' && subBody[k + 1]?.type === 'ident') {
            const b = bindings.get(subBody[k + 1].value);
            if (b?.kind === 'rep') {
              count = b.items.length;
              break;
            }
          }
        }
        for (let r = 0; r < count; r++) {
          if (r > 0 && sep) out.push(sep);
          const sliceBindings = new Map(bindings);
          for (const [k, v] of bindings.entries()) {
            if (v.kind === 'rep') {
              sliceBindings.set(k, { kind: 'single', tokens: v.items[r] || [] });
            }
          }
          out.push(...expandMacroBody(subBody, sliceBindings));
        }
        i = qIdx + 1;
        continue;
      }

      if (bodyTokens[i + 1]?.type === 'ident') {
        const varName = bodyTokens[i + 1].value;
        const b = bindings.get(varName);
        if (b?.kind === 'single') {
          out.push(...b.tokens);
          i += 2;
          continue;
        }
      }
    }
    out.push(t);
    i++;
  }
  return out;
}

export function parseProgram(tokens, sharedMacros = null) {
  let pos = 0;
  const injected = [];
  const macroDefs = sharedMacros || new Map();

  const peek = (offset = 0) => {
    if (offset === 0 && injected.length > 0) return injected[injected.length - 1];
    const idx = pos + offset - injected.length;
    return tokens[idx] || tokens[tokens.length - 1];
  };

  const advance = () => {
    if (injected.length > 0) return injected.pop();
    const tok = tokens[pos];
    if (tok && tok.type !== 'eof') pos++;
    return tok;
  };

  const at = (type, value = undefined) => {
    const t = peek();
    if (t.type !== type) return false;
    return value === undefined ? true : t.value === value;
  };

  const match = (type, value = undefined) => {
    if (at(type, value)) return advance();
    return null;
  };

  const expect = (type, value = undefined, msg = null) => {
    const t = peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      return advance();
    }
    const expectedStr = value !== undefined ? `\`${value}\`` : type;
    throw new RustError(
      'SyntaxError',
      msg || `expected ${expectedStr}, found \`${t.value || t.type}\``,
      t.loc
    );
  };

  const expectClosingAngle = () => {
    const t = peek();
    if (t.type === 'punct' && t.value === '>') return advance();
    if (t.type === 'punct' && t.value === '>>') {
      advance();
      injected.push({ type: 'punct', value: '>', loc: { line: t.loc.line, col: t.loc.col + 1 } });
      return { type: 'punct', value: '>', loc: t.loc };
    }
    throw new RustError('SyntaxError', `expected \`>\`, found \`${t.value || t.type}\``, t.loc);
  };

  function collectBalancedTokens(openDelim) {
    const closeDelim = matchingDelim(openDelim);
    if (!closeDelim) throw new RustError('SyntaxError', `expected delimiter`, peek().loc);
    expect('punct', openDelim);
    const collected = [];
    let depth = 1;
    while (!at('eof') && depth > 0) {
      const t = advance();
      if (t.type === 'punct' && t.value === openDelim) depth++;
      else if (t.type === 'punct' && t.value === closeDelim) {
        depth--;
        if (depth === 0) break;
      }
      collected.push(t);
    }
    return collected;
  }

  function invokeCustomMacro(name, argTokens, loc) {
    const rules = macroDefs.get(name);
    if (!rules) return null;
    for (const rule of rules) {
      const bindings = matchMacroPattern(rule.pattern, argTokens);
      if (bindings) {
        const expanded = expandMacroBody(rule.body, bindings);
        return expanded;
      }
    }
    throw new RustError('SyntaxError', `no rules expected the token stream in \`${name}!\``, loc);
  }

  function parseMacroRulesItem() {
    const loc = expect('ident', 'macro_rules').loc;
    expect('punct', '!');
    const name = expect('ident').value;
    const outerOpen = peek().value;
    const outerClose = matchingDelim(outerOpen);
    expect('punct', outerOpen);
    const rules = [];
    while (!at('punct', outerClose) && !at('eof')) {
      const patOpen = peek().value;
      const pattern = collectBalancedTokens(patOpen);
      expect('punct', '=>');
      const bodyOpen = peek().value;
      const body = collectBalancedTokens(bodyOpen);
      rules.push({ pattern, body });
      match('punct', ';');
    }
    expect('punct', outerClose);
    if (outerOpen !== '{') match('punct', ';');
    macroDefs.set(name, rules);
    return { kind: 'MacroRulesItem', name, rules, loc };
  }

  function parseAttributes() {
    const attrs = [];
    while (at('punct', '#')) {
      const loc = peek().loc;
      advance();
      match('punct', '!');
      expect('punct', '[');
      const nameTok = expect('ident');
      const args = [];
      if (match('punct', '(')) {
        while (!at('punct', ')') && !at('eof')) {
          if (at('ident') || at('keyword')) {
            args.push(advance().value);
          } else {
            advance();
          }
          match('punct', ',');
        }
        expect('punct', ')');
      } else if (match('punct', '=')) {
        while (!at('punct', ']') && !at('eof')) advance();
      }
      expect('punct', ']');
      attrs.push({ name: nameTok.value, args, loc });
    }
    return attrs;
  }

  function parseGenericParams() {
    if (!match('punct', '<')) return [];
    const params = [];
    while (!at('punct', '>') && !at('punct', '>>') && !at('eof')) {
      if (at('lifetime')) {
        advance();
        if (match('punct', ':')) {
          while (!at('punct', ',') && !at('punct', '>') && !at('punct', '>>')) advance();
        }
        match('punct', ',');
        continue;
      }
      const nameTok = expect('ident', undefined, 'expected generic parameter name');
      const bounds = [];
      if (match('punct', ':')) {
        do {
          if (at('lifetime')) {
            advance();
          } else {
            bounds.push(parseTypePath());
          }
        } while (match('punct', '+'));
      }
      params.push({ name: nameTok.value, bounds, loc: nameTok.loc });
      if (!match('punct', ',')) break;
    }
    expectClosingAngle();
    return params;
  }

  function parseWhereClause() {
    const predicates = [];
    if (!match('keyword', 'where')) return predicates;
    while (!at('punct', '{') && !at('punct', ';') && !at('eof')) {
      const target = parseType();
      expect('punct', ':');
      const bounds = [];
      do {
        if (at('lifetime')) {
          advance();
        } else {
          bounds.push(parseTypePath());
        }
      } while (match('punct', '+'));
      predicates.push({ target, bounds });
      if (!match('punct', ',')) break;
    }
    return predicates;
  }

  function parseTypePath() {
    const segments = [];
    let first = true;
    while (true) {
      if (first && match('punct', '::')) {
        // leading ::
      }
      first = false;
      const segTok =
        at('ident') || at('keyword', 'self') || at('keyword', 'Self')
          ? advance()
          : expect('ident');
      let typeArgs = [];
      if (at('punct', '<')) {
        typeArgs = parseTypeArgs();
      }
      segments.push({ name: segTok.value, typeArgs });
      if (!match('punct', '::')) break;
    }
    return { kind: 'TypePath', segments };
  }

  function parseTypeArgs() {
    expect('punct', '<');
    const args = [];
    while (!at('punct', '>') && !at('punct', '>>') && !at('eof')) {
      if (at('lifetime')) {
        advance();
        match('punct', ',');
        continue;
      }
      if (at('ident') && peek(1).value === '=') {
        advance();
        advance();
      }
      args.push(parseType());
      if (!match('punct', ',')) break;
    }
    expectClosingAngle();
    return args;
  }

  function parseType() {
    const loc = peek().loc;

    if (match('punct', '!')) {
      return { kind: 'NeverType', loc };
    }
    if (at('ident', '_')) {
      advance();
      return { kind: 'InferType', loc };
    }
    if (match('punct', '&')) {
      if (at('lifetime')) advance();
      const mutable = Boolean(match('keyword', 'mut'));
      const inner = parseType();
      return { kind: 'RefType', mutable, inner, loc };
    }
    if (match('punct', '*')) {
      let mutable = false;
      if (match('keyword', 'mut')) mutable = true;
      else match('keyword', 'const');
      return { kind: 'PtrType', mutable, inner: parseType(), loc };
    }
    if (match('punct', '(')) {
      if (match('punct', ')')) {
        return { kind: 'TupleType', elements: [], loc };
      }
      const first = parseType();
      if (match('punct', ',')) {
        const elements = [first];
        while (!at('punct', ')') && !at('eof')) {
          elements.push(parseType());
          if (!match('punct', ',')) break;
        }
        expect('punct', ')');
        return { kind: 'TupleType', elements, loc };
      }
      expect('punct', ')');
      return first;
    }
    if (match('punct', '[')) {
      const elem = parseType();
      if (match('punct', ';')) {
        const lenTok = expect('int', undefined, 'expected integer array length');
        expect('punct', ']');
        return { kind: 'ArrayType', element: elem, length: Number(lenTok.value), loc };
      }
      expect('punct', ']');
      return { kind: 'SliceType', element: elem, loc };
    }
    if (match('keyword', 'impl') || match('keyword', 'dyn')) {
      const path = parseTypePath();
      if (match('punct', '(')) {
        const params = [];
        while (!at('punct', ')') && !at('eof')) {
          params.push(parseType());
          if (!match('punct', ',')) break;
        }
        expect('punct', ')');
        const ret = match('punct', '->') ? parseType() : { kind: 'TupleType', elements: [], loc };
        return { kind: 'FnType', params, ret, loc };
      }
      return { kind: 'TraitObjectType', path, loc };
    }
    if (match('keyword', 'fn')) {
      expect('punct', '(');
      const params = [];
      while (!at('punct', ')') && !at('eof')) {
        params.push(parseType());
        if (!match('punct', ',')) break;
      }
      expect('punct', ')');
      const ret = match('punct', '->') ? parseType() : { kind: 'TupleType', elements: [], loc };
      return { kind: 'FnType', params, ret, loc };
    }

    const path = parseTypePath();
    return { kind: 'PathType', path, loc };
  }

  function parsePattern(allowOr = true) {
    const first = parseSinglePattern();
    if (allowOr && at('punct', '|')) {
      const patterns = [first];
      while (match('punct', '|')) {
        patterns.push(parseSinglePattern());
      }
      return { kind: 'OrPattern', patterns, loc: first.loc };
    }
    return first;
  }

  function parseSinglePattern() {
    const t = peek();
    const loc = t.loc;

    if (match('punct', '..')) return { kind: 'RestPattern', loc };
    if (at('ident', '_')) {
      advance();
      return { kind: 'WildcardPattern', loc };
    }

    if (match('punct', '(')) {
      if (match('punct', ')')) return { kind: 'TuplePattern', elements: [], loc };
      const elements = [];
      while (!at('punct', ')') && !at('eof')) {
        elements.push(parsePattern(true));
        if (!match('punct', ',')) break;
      }
      expect('punct', ')');
      return { kind: 'TuplePattern', elements, loc };
    }

    if (match('punct', '[')) {
      const elements = [];
      while (!at('punct', ']') && !at('eof')) {
        elements.push(parsePattern(true));
        if (!match('punct', ',')) break;
      }
      expect('punct', ']');
      return { kind: 'SlicePattern', elements, loc };
    }

    if (match('punct', '&')) {
      const mutable = Boolean(match('keyword', 'mut'));
      const inner = parseSinglePattern();
      return { kind: 'RefPattern', mutable, inner, loc };
    }

    if (match('punct', '-')) {
      const numTok = peek();
      if (numTok.type !== 'int' && numTok.type !== 'float') {
        throw new RustError('SyntaxError', 'expected numeric literal after `-` in pattern', loc);
      }
      advance();
      const lit = { kind: 'LiteralPattern', litType: numTok.type, value: -numTok.value, loc };
      if (at('punct', '..=') || at('punct', '..')) {
        const inclusive = advance().value === '..=';
        const end = parseRangePatternEnd();
        return { kind: 'RangePattern', start: lit, end, inclusive, loc };
      }
      return lit;
    }

    if (t.type === 'int' || t.type === 'float' || t.type === 'bool' || t.type === 'char' || t.type === 'string') {
      advance();
      const lit = { kind: 'LiteralPattern', litType: t.type, value: t.value, loc };
      if (at('punct', '..=') || at('punct', '..')) {
        const inclusive = advance().value === '..=';
        const end = parseRangePatternEnd();
        return { kind: 'RangePattern', start: lit, end, inclusive, loc };
      }
      return lit;
    }

    const isRef = Boolean(match('keyword', 'ref'));
    const isMut = Boolean(match('keyword', 'mut'));
    const identTok = at('keyword', 'self')
      ? advance()
      : expect('ident', undefined, `expected pattern, found \`${peek().value}\``);

    if (!isRef && !isMut && (at('punct', '::') || at('punct', '(') || at('punct', '{'))) {
      const segments = [identTok.value];
      while (match('punct', '::')) {
        segments.push(expect('ident').value);
      }
      if (match('punct', '(')) {
        const args = [];
        while (!at('punct', ')') && !at('eof')) {
          args.push(parsePattern(true));
          if (!match('punct', ',')) break;
        }
        expect('punct', ')');
        return { kind: 'TupleStructPattern', path: segments, args, loc };
      }
      if (match('punct', '{')) {
        const fields = [];
        let hasRest = false;
        while (!at('punct', '}') && !at('eof')) {
          if (match('punct', '..')) {
            hasRest = true;
            match('punct', ',');
            break;
          }
          const fMut = Boolean(match('keyword', 'mut'));
          const fName = expect('ident').value;
          let fPat = null;
          if (match('punct', ':')) {
            fPat = parsePattern(true);
          } else {
            fPat = { kind: 'IdentPattern', name: fName, mutable: fMut, byRef: false, loc };
          }
          fields.push({ name: fName, pattern: fPat });
          if (!match('punct', ',')) break;
        }
        expect('punct', '}');
        return { kind: 'StructPattern', path: segments, fields, hasRest, loc };
      }
      return { kind: 'PathPattern', path: segments, loc };
    }

    return { kind: 'IdentPattern', name: identTok.value, mutable: isMut, byRef: isRef, loc };
  }

  function parseRangePatternEnd() {
    const neg = Boolean(match('punct', '-'));
    const t = peek();
    if (t.type !== 'int' && t.type !== 'char') {
      throw new RustError('SyntaxError', 'expected range end literal in pattern', t.loc);
    }
    advance();
    return {
      kind: 'LiteralPattern',
      litType: t.type,
      value: neg ? -t.value : t.value,
      loc: t.loc,
    };
  }

  function parseItem(attrs = []) {
    const loc = peek().loc;
    match('keyword', 'pub');

    if (at('ident', 'macro_rules') && peek(1).value === '!') {
      return parseMacroRulesItem();
    }
    if (at('keyword', 'use')) return parseUseItem();
    if (at('keyword', 'const')) return parseConstItem();
    if (at('keyword', 'static')) return parseStaticItem();
    if (at('keyword', 'struct')) return parseStructItem(attrs);
    if (at('keyword', 'enum')) return parseEnumItem(attrs);
    if (at('keyword', 'trait')) return parseTraitItem(attrs, false);
    if (at('keyword', 'impl')) return parseImplItem(attrs, false);
    if (at('keyword', 'type')) return parseTypeAliasItem();
    if (at('keyword', 'mod')) return parseModItem(attrs);
    if (at('keyword', 'extern')) return parseExternItem(attrs);
    if (at('keyword', 'unsafe')) {
      if (peek(1).value === 'trait') {
        advance();
        return parseTraitItem(attrs, true);
      }
      if (peek(1).value === 'impl') {
        advance();
        return parseImplItem(attrs, true);
      }
      if (peek(1).value === 'fn' || peek(1).value === 'async' || peek(1).value === 'extern') {
        return parseFnItem(attrs);
      }
    }
    if (at('keyword', 'async') || at('keyword', 'fn')) {
      return parseFnItem(attrs);
    }

    // Item-level macro invocation!
    if (at('ident') && peek(1).value === '!') {
      const mName = advance().value;
      advance(); // '!'
      const argToks = collectBalancedTokens(peek().value);
      match('punct', ';');
      const expanded = invokeCustomMacro(mName, argToks, loc);
      if (expanded) {
        const subProg = parseProgram([...expanded, { type: 'eof', value: '', loc }], macroDefs);
        return { kind: 'ExpandedItems', items: subProg.items, loc };
      }
    }

    throw new RustError('SyntaxError', `unexpected token \`${peek().value}\` at item level`, loc);
  }

  function parseModItem(attrs) {
    const loc = expect('keyword', 'mod').loc;
    const name = expect('ident').value;
    if (match('punct', ';')) {
      return { kind: 'ModItem', name, items: [], attrs, loc };
    }
    expect('punct', '{');
    const items = [];
    while (!at('punct', '}') && !at('eof')) {
      const iAttrs = parseAttributes();
      items.push(parseItem(iAttrs));
    }
    expect('punct', '}');
    return { kind: 'ModItem', name, items, attrs, loc };
  }

  function parseExternItem(attrs) {
    const loc = expect('keyword', 'extern').loc;
    let abi = 'C';
    if (at('string')) abi = advance().value;
    if (at('keyword', 'fn') || at('keyword', 'unsafe')) {
      const fnItem = parseFnItem(attrs);
      fnItem.abi = abi;
      return fnItem;
    }
    expect('punct', '{');
    const items = [];
    while (!at('punct', '}') && !at('eof')) {
      const mAttrs = parseAttributes();
      match('keyword', 'pub');
      const fnSig = parseFnItem(mAttrs, true);
      fnSig.isUnsafe = true;
      fnSig.isExtern = true;
      fnSig.abi = abi;
      items.push(fnSig);
    }
    expect('punct', '}');
    return { kind: 'ExternBlockItem', abi, items, attrs, loc };
  }

  function parseUseItem() {
    const loc = expect('keyword', 'use').loc;
    const paths = [];
    function parseTree(prefix) {
      if (match('punct', '{')) {
        while (!at('punct', '}') && !at('eof')) {
          parseTree(prefix);
          if (!match('punct', ',')) break;
        }
        expect('punct', '}');
        return;
      }
      if (match('punct', '*')) {
        paths.push({ segments: [...prefix, '*'], alias: null });
        return;
      }
      const segs = [...prefix];
      const first = at('keyword', 'self') ? advance() : expect('ident');
      segs.push(first.value);
      while (match('punct', '::')) {
        if (at('punct', '{') || at('punct', '*')) {
          parseTree(segs);
          return;
        }
        const next = at('keyword', 'self') ? advance() : expect('ident');
        segs.push(next.value);
      }
      let alias = null;
      if (match('keyword', 'as')) {
        alias = expect('ident').value;
      }
      paths.push({ segments: segs, alias });
    }
    parseTree([]);
    expect('punct', ';');
    return { kind: 'UseItem', paths, loc };
  }

  function parseConstItem() {
    const loc = expect('keyword', 'const').loc;
    const name = expect('ident').value;
    let ty = null;
    if (match('punct', ':')) ty = parseType();
    expect('punct', '=');
    const init = parseExpr(0, true);
    expect('punct', ';');
    return { kind: 'ConstItem', name, ty, init, loc };
  }

  function parseStaticItem() {
    const loc = expect('keyword', 'static').loc;
    const mutable = Boolean(match('keyword', 'mut'));
    const name = expect('ident').value;
    let ty = null;
    if (match('punct', ':')) ty = parseType();
    expect('punct', '=');
    const init = parseExpr(0, true);
    expect('punct', ';');
    return { kind: 'StaticItem', name, mutable, ty, init, loc };
  }

  function parseTypeAliasItem() {
    const loc = expect('keyword', 'type').loc;
    const name = expect('ident').value;
    const generics = parseGenericParams();
    expect('punct', '=');
    const ty = parseType();
    expect('punct', ';');
    return { kind: 'TypeAliasItem', name, generics, ty, loc };
  }

  function parseStructItem(attrs) {
    const loc = expect('keyword', 'struct').loc;
    const name = expect('ident').value;
    const generics = parseGenericParams();
    parseWhereClause();

    if (match('punct', ';')) {
      return { kind: 'StructItem', name, generics, structKind: 'unit', fields: [], attrs, loc };
    }
    if (match('punct', '(')) {
      const fields = [];
      while (!at('punct', ')') && !at('eof')) {
        match('keyword', 'pub');
        fields.push({ ty: parseType() });
        if (!match('punct', ',')) break;
      }
      expect('punct', ')');
      expect('punct', ';');
      return { kind: 'StructItem', name, generics, structKind: 'tuple', fields, attrs, loc };
    }
    expect('punct', '{');
    const fields = [];
    while (!at('punct', '}') && !at('eof')) {
      parseAttributes();
      match('keyword', 'pub');
      const fName = expect('ident').value;
      expect('punct', ':');
      const fType = parseType();
      fields.push({ name: fName, ty: fType });
      if (!match('punct', ',')) break;
    }
    expect('punct', '}');
    return { kind: 'StructItem', name, generics, structKind: 'named', fields, attrs, loc };
  }

  function parseEnumItem(attrs) {
    const loc = expect('keyword', 'enum').loc;
    const name = expect('ident').value;
    const generics = parseGenericParams();
    parseWhereClause();
    expect('punct', '{');
    const variants = [];
    while (!at('punct', '}') && !at('eof')) {
      parseAttributes();
      const vName = expect('ident').value;
      if (match('punct', '(')) {
        const tupleTypes = [];
        while (!at('punct', ')') && !at('eof')) {
          tupleTypes.push(parseType());
          if (!match('punct', ',')) break;
        }
        expect('punct', ')');
        variants.push({ name: vName, variantKind: 'tuple', fields: tupleTypes });
      } else if (match('punct', '{')) {
        const namedFields = [];
        while (!at('punct', '}') && !at('eof')) {
          const fName = expect('ident').value;
          expect('punct', ':');
          namedFields.push({ name: fName, ty: parseType() });
          if (!match('punct', ',')) break;
        }
        expect('punct', '}');
        variants.push({ name: vName, variantKind: 'struct', fields: namedFields });
      } else {
        variants.push({ name: vName, variantKind: 'unit', fields: [] });
      }
      if (!match('punct', ',')) break;
    }
    expect('punct', '}');
    return { kind: 'EnumItem', name, generics, variants, attrs, loc };
  }

  function parseTraitItem(attrs, isUnsafe = false) {
    const loc = expect('keyword', 'trait').loc;
    const name = expect('ident').value;
    const generics = parseGenericParams();
    if (match('punct', ':')) {
      do {
        parseTypePath();
      } while (match('punct', '+'));
    }
    parseWhereClause();
    expect('punct', '{');
    const methods = [];
    while (!at('punct', '}') && !at('eof')) {
      const mAttrs = parseAttributes();
      methods.push(parseFnItem(mAttrs, true));
    }
    expect('punct', '}');
    return { kind: 'TraitItem', name, generics, methods, isUnsafe, attrs, loc };
  }

  function parseImplItem(attrs, isUnsafe = false) {
    const loc = expect('keyword', 'impl').loc;
    const generics = parseGenericParams();
    const firstType = parseType();
    let traitPath = null;
    let targetType = firstType;
    if (match('keyword', 'for')) {
      traitPath = firstType;
      targetType = parseType();
    }
    parseWhereClause();
    expect('punct', '{');
    const items = [];
    while (!at('punct', '}') && !at('eof')) {
      const mAttrs = parseAttributes();
      match('keyword', 'pub');
      if (at('keyword', 'type')) {
        items.push(parseTypeAliasItem());
      } else if (at('keyword', 'const')) {
        items.push(parseConstItem());
      } else {
        items.push(parseFnItem(mAttrs, false));
      }
    }
    expect('punct', '}');
    return { kind: 'ImplItem', generics, traitPath, targetType, items, isUnsafe, attrs, loc };
  }

  function parseFnItem(attrs = [], allowSignatureOnly = false) {
    const loc = peek().loc;
    const isUnsafe = Boolean(match('keyword', 'unsafe'));
    const isAsync = Boolean(match('keyword', 'async'));
    if (match('keyword', 'extern') && at('string')) {
      advance();
    }
    expect('keyword', 'fn');
    const name = expect('ident').value;
    const generics = parseGenericParams();
    expect('punct', '(');
    const params = [];
    let selfParam = null;
    while (!at('punct', ')') && !at('eof')) {
      if (
        at('keyword', 'self') ||
        (at('keyword', 'mut') && peek(1).type === 'keyword' && peek(1).value === 'self') ||
        (at('punct', '&') &&
          (peek(1).value === 'self' ||
            (peek(1).value === 'mut' && peek(2).value === 'self') ||
            (peek(1).type === 'lifetime' &&
              (peek(2).value === 'self' || (peek(2).value === 'mut' && peek(3).value === 'self')))))
      ) {
        let byRef = false;
        let mutable = false;
        if (match('punct', '&')) {
          byRef = true;
          if (at('lifetime')) advance();
          mutable = Boolean(match('keyword', 'mut'));
        } else {
          mutable = Boolean(match('keyword', 'mut'));
        }
        expect('keyword', 'self');
        selfParam = { byRef, mutable };
      } else {
        const pat = parsePattern(false);
        expect('punct', ':');
        const ty = parseType();
        params.push({ pattern: pat, ty });
      }
      if (!match('punct', ',')) break;
    }
    expect('punct', ')');
    let retType = null;
    if (match('punct', '->')) {
      retType = parseType();
    }
    const whereClause = parseWhereClause();
    if (allowSignatureOnly && match('punct', ';')) {
      return {
        kind: 'FnItem',
        name,
        isAsync,
        isUnsafe,
        generics,
        selfParam,
        params,
        retType,
        whereClause,
        body: null,
        attrs,
        loc,
      };
    }
    const body = parseBlock();
    return {
      kind: 'FnItem',
      name,
      isAsync,
      isUnsafe,
      generics,
      selfParam,
      params,
      retType,
      whereClause,
      body,
      attrs,
      loc,
    };
  }

  function parseBlock() {
    const loc = expect('punct', '{').loc;
    const stmts = [];
    let tailExpr = null;

    while (!at('punct', '}') && !at('eof')) {
      if (match('punct', ';')) continue;

      const attrs = parseAttributes();
      if (
        (at('ident', 'macro_rules') && peek(1).value === '!') ||
        at('keyword', 'fn') ||
        (at('keyword', 'unsafe') && (peek(1).value === 'fn' || peek(1).value === 'trait' || peek(1).value === 'impl')) ||
        (at('keyword', 'async') && peek(1).value === 'fn') ||
        at('keyword', 'struct') ||
        at('keyword', 'enum') ||
        at('keyword', 'trait') ||
        at('keyword', 'impl') ||
        at('keyword', 'use') ||
        at('keyword', 'const') ||
        at('keyword', 'type') ||
        at('keyword', 'mod') ||
        at('keyword', 'extern') ||
        (at('keyword', 'pub') &&
          ['fn', 'struct', 'enum', 'trait', 'use', 'const', 'type', 'mod', 'unsafe'].includes(peek(1).value))
      ) {
        stmts.push({ kind: 'ItemStmt', item: parseItem(attrs), loc: peek().loc });
        continue;
      }

      if (at('keyword', 'let')) {
        stmts.push(parseLetStmt());
        continue;
      }

      const expr = parseExpr(0, true);
      if (match('punct', ';')) {
        stmts.push({ kind: 'ExprStmt', expr, loc: expr.loc });
      } else if (at('punct', '}')) {
        tailExpr = expr;
        break;
      } else if (exprNeedsNoSemicolon(expr)) {
        stmts.push({ kind: 'ExprStmt', expr, loc: expr.loc });
      } else {
        throw new RustError('SyntaxError', `expected \`;\` or \`}\`, found \`${peek().value}\``, peek().loc);
      }
    }

    expect('punct', '}');
    return { kind: 'BlockExpr', stmts, tailExpr, loc };
  }

  function exprNeedsNoSemicolon(expr) {
    return (
      expr.kind === 'IfExpr' ||
      expr.kind === 'IfLetExpr' ||
      expr.kind === 'MatchExpr' ||
      expr.kind === 'LoopExpr' ||
      expr.kind === 'WhileExpr' ||
      expr.kind === 'WhileLetExpr' ||
      expr.kind === 'ForExpr' ||
      expr.kind === 'BlockExpr' ||
      expr.kind === 'UnsafeBlockExpr'
    );
  }

  function parseLetStmt() {
    const loc = expect('keyword', 'let').loc;
    const pattern = parsePattern(false);
    let ty = null;
    if (match('punct', ':')) ty = parseType();
    let init = null;
    if (match('punct', '=')) init = parseExpr(0, true);
    let elseBranch = null;
    if (match('keyword', 'else')) elseBranch = parseBlock();
    expect('punct', ';');
    return { kind: 'LetStmt', pattern, ty, init, elseBranch, loc };
  }

  function parseExpr(minPrec = 0, allowStructLiteral = true) {
    let left = parsePrefix(allowStructLiteral);

    while (true) {
      if (at('keyword', 'as') && 24 >= minPrec) {
        const opLoc = advance().loc;
        const targetType = parseType();
        left = { kind: 'CastExpr', expr: left, targetType, loc: opLoc };
        continue;
      }

      const tok = peek();
      if (tok.type !== 'punct') break;
      const op = tok.value;

      if ((op === '..' || op === '..=') && BIN_PRECEDENCE[op] >= minPrec) {
        advance();
        let right = null;
        if (
          !at('punct', ']') &&
          !at('punct', ')') &&
          !at('punct', ',') &&
          !at('punct', ';') &&
          !at('punct', '{') &&
          !at('punct', '}')
        ) {
          right = parseExpr(BIN_PRECEDENCE[op] + 1, allowStructLiteral);
        }
        left = {
          kind: 'RangeExpr',
          start: left,
          end: right,
          inclusive: op === '..=',
          loc: tok.loc,
        };
        continue;
      }

      const prec = BIN_PRECEDENCE[op];
      if (prec === undefined || prec < minPrec) break;

      advance();
      const nextMin = RIGHT_ASSOC.has(op) ? prec : prec + 1;
      const right = parseExpr(nextMin, allowStructLiteral);
      left = { kind: 'BinaryExpr', op, left, right, loc: tok.loc };
    }

    return left;
  }

  function parsePrefix(allowStructLiteral) {
    const tok = peek();
    const loc = tok.loc;
    let expr;

    if (tok.type === 'lifetime' && peek(1).type === 'punct' && peek(1).value === ':') {
      const label = advance().value;
      advance();
      if (at('keyword', 'loop')) return parseLoopExpr(label);
      if (at('keyword', 'while')) return parseWhileExpr(label);
      if (at('keyword', 'for')) return parseForExpr(label);
      throw new RustError('SyntaxError', 'expected `loop`, `while`, or `for` after label', loc);
    }

    if (
      tok.type === 'int' ||
      tok.type === 'float' ||
      tok.type === 'bool' ||
      tok.type === 'char' ||
      tok.type === 'string' ||
      tok.type === 'bytes'
    ) {
      advance();
      expr = { kind: 'LiteralExpr', litType: tok.type, value: tok.value, suffix: tok.suffix || null, loc };
    } else if (at('punct', '{')) {
      expr = parseBlock();
    } else if (match('keyword', 'unsafe')) {
      const body = parseBlock();
      expr = { kind: 'UnsafeBlockExpr', body, loc };
    } else if (at('keyword', 'if')) {
      expr = parseIfExpr();
    } else if (at('keyword', 'match')) {
      expr = parseMatchExpr();
    } else if (at('keyword', 'loop')) {
      expr = parseLoopExpr(null);
    } else if (at('keyword', 'while')) {
      expr = parseWhileExpr(null);
    } else if (at('keyword', 'for')) {
      expr = parseForExpr(null);
    } else if (at('keyword', 'async')) {
      advance();
      match('keyword', 'move');
      if (at('punct', '{')) {
        expr = { kind: 'AsyncBlockExpr', body: parseBlock(), loc };
      } else {
        throw new RustError('SyntaxError', 'expected `{` after `async`', loc);
      }
    } else if (match('keyword', 'return')) {
      let value = null;
      if (!at('punct', ';') && !at('punct', '}') && !at('punct', ',') && !at('punct', ')')) {
        value = parseExpr(0, allowStructLiteral);
      }
      expr = { kind: 'ReturnExpr', value, loc };
    } else if (match('keyword', 'break')) {
      let label = null;
      if (at('lifetime')) label = advance().value;
      let value = null;
      if (!at('punct', ';') && !at('punct', '}') && !at('punct', ',') && !at('punct', ')')) {
        value = parseExpr(0, allowStructLiteral);
      }
      expr = { kind: 'BreakExpr', label, value, loc };
    } else if (match('keyword', 'continue')) {
      let label = null;
      if (at('lifetime')) label = advance().value;
      expr = { kind: 'ContinueExpr', label, loc };
    } else if (at('keyword', 'move') || at('punct', '|') || at('punct', '||')) {
      expr = parseClosureExpr();
    } else if (match('punct', '..') || match('punct', '..=')) {
      const inclusive = tok.value === '..=';
      let end = null;
      if (
        !at('punct', ']') &&
        !at('punct', ')') &&
        !at('punct', ',') &&
        !at('punct', ';') &&
        !at('punct', '}')
      ) {
        end = parseExpr(BIN_PRECEDENCE['..'] + 1, allowStructLiteral);
      }
      expr = { kind: 'RangeExpr', start: null, end, inclusive, loc };
    } else if (match('punct', '&')) {
      const mutable = Boolean(match('keyword', 'mut'));
      const target = parsePrefix(allowStructLiteral);
      expr = { kind: 'RefExpr', mutable, expr: target, loc };
    } else if (match('punct', '*')) {
      const target = parsePrefix(allowStructLiteral);
      expr = { kind: 'UnaryExpr', op: '*', expr: target, loc };
    } else if (match('punct', '!')) {
      const target = parsePrefix(allowStructLiteral);
      expr = { kind: 'UnaryExpr', op: '!', expr: target, loc };
    } else if (match('punct', '-')) {
      const target = parsePrefix(allowStructLiteral);
      expr = { kind: 'UnaryExpr', op: '-', expr: target, loc };
    } else if (match('punct', '(')) {
      if (match('punct', ')')) {
        expr = { kind: 'TupleExpr', elements: [], loc };
      } else {
        const first = parseExpr(0, true);
        if (match('punct', ',')) {
          const elements = [first];
          while (!at('punct', ')') && !at('eof')) {
            elements.push(parseExpr(0, true));
            if (!match('punct', ',')) break;
          }
          expect('punct', ')');
          expr = { kind: 'TupleExpr', elements, loc };
        } else {
          expect('punct', ')');
          expr = first;
        }
      }
    } else if (match('punct', '[')) {
      if (match('punct', ']')) {
        expr = { kind: 'ArrayExpr', elements: [], repeatCount: null, loc };
      } else {
        const first = parseExpr(0, true);
        if (match('punct', ';')) {
          const count = parseExpr(0, true);
          expect('punct', ']');
          expr = { kind: 'ArrayExpr', elements: [first], repeatCount: count, loc };
        } else {
          const elements = [first];
          while (match('punct', ',')) {
            if (at('punct', ']')) break;
            elements.push(parseExpr(0, true));
          }
          expect('punct', ']');
          expr = { kind: 'ArrayExpr', elements, repeatCount: null, loc };
        }
      }
    } else if (at('ident') || at('keyword', 'self') || at('keyword', 'Self') || at('punct', '::')) {
      expr = parsePathOrStructOrMacro(allowStructLiteral);
    } else {
      throw new RustError('SyntaxError', `unexpected token \`${tok.value || tok.type}\` in expression`, loc);
    }

    return parsePostfix(expr);
  }

  function parsePathOrStructOrMacro(allowStructLiteral) {
    const loc = peek().loc;
    const segments = [];
    match('punct', '::');
    const firstTok =
      at('keyword', 'self') || at('keyword', 'Self') ? advance() : expect('ident');
    segments.push({ name: firstTok.value, typeArgs: [] });

    while (match('punct', '::')) {
      if (at('punct', '<')) {
        segments[segments.length - 1].typeArgs = parseTypeArgs();
        break;
      }
      const nextTok =
        at('keyword', 'self') || at('keyword', 'Self') ? advance() : expect('ident');
      segments.push({ name: nextTok.value, typeArgs: [] });
    }

    if (match('punct', '!')) {
      return parseMacroCall(segments.map((s) => s.name).join('::'), loc);
    }

    if (allowStructLiteral && at('punct', '{') && looksLikeStructLiteral()) {
      advance();
      const fields = [];
      let spread = null;
      while (!at('punct', '}') && !at('eof')) {
        if (match('punct', '..')) {
          spread = parseExpr(0, true);
          match('punct', ',');
          break;
        }
        const fName = expect('ident').value;
        let value;
        if (match('punct', ':')) {
          value = parseExpr(0, true);
        } else {
          value = { kind: 'PathExpr', segments: [{ name: fName, typeArgs: [] }], loc };
        }
        fields.push({ name: fName, value });
        if (!match('punct', ',')) break;
      }
      expect('punct', '}');
      return { kind: 'StructLiteralExpr', path: segments, fields, spread, loc };
    }

    return { kind: 'PathExpr', segments, loc };
  }

  function looksLikeStructLiteral() {
    const n1 = peek(1);
    if (n1.type === 'punct' && n1.value === '}') return true;
    if (n1.type === 'punct' && n1.value === '..') return true;
    if (n1.type === 'ident') {
      const n2 = peek(2);
      if (n2.type === 'punct' && (n2.value === ':' || n2.value === ',' || n2.value === '}')) {
        return true;
      }
    }
    return false;
  }

  function parseMacroCall(name, loc) {
    // Check user-defined `macro_rules!` macro first!
    if (macroDefs.has(name)) {
      const argToks = collectBalancedTokens(peek().value);
      const expanded = invokeCustomMacro(name, argToks, loc);
      // Parse expanded tokens as block (if starts with '{') or expression
      const subParserTokens = [...expanded, { type: 'eof', value: '', loc }];
      // Build a mini-program or expression parse by wrapping in a dummy fn if needed, OR expose parseSingleExpr!
      return { kind: 'MacroExpandedExpr', tokens: subParserTokens, macroDefs, loc };
    }

    let closeDelim = ')';
    if (match('punct', '(')) closeDelim = ')';
    else if (match('punct', '[')) closeDelim = ']';
    else if (match('punct', '{')) closeDelim = '}';
    else throw new RustError('SyntaxError', `expected macro delimiter after \`${name}!\``, loc);

    if (name === 'vec') {
      if (match('punct', closeDelim)) {
        return { kind: 'VecMacroExpr', elements: [], repeatCount: null, loc };
      }
      const first = parseExpr(0, true);
      if (match('punct', ';')) {
        const count = parseExpr(0, true);
        expect('punct', closeDelim);
        return { kind: 'VecMacroExpr', elements: [first], repeatCount: count, loc };
      }
      const elements = [first];
      while (match('punct', ',')) {
        if (at('punct', closeDelim)) break;
        elements.push(parseExpr(0, true));
      }
      expect('punct', closeDelim);
      return { kind: 'VecMacroExpr', elements, repeatCount: null, loc };
    }

    if (name === 'matches') {
      const targetExpr = parseExpr(0, true);
      expect('punct', ',');
      const pattern = parsePattern();
      let guard = null;
      if (match('keyword', 'if')) {
        guard = parseExpr(0, true);
      }
      match('punct', ',');
      expect('punct', closeDelim);
      return { kind: 'MatchesMacroExpr', expr: targetExpr, pattern, guard, loc };
    }

    const args = [];
    const namedArgs = [];
    const minTemplatePos = (name === 'write' || name === 'writeln') ? 2 : 1;
    while (!at('punct', closeDelim) && !at('eof')) {
      if (
        (name === 'println' || name === 'print' || name === 'eprintln' || name === 'eprint' || name === 'format' || name === 'panic' || name === 'write' || name === 'writeln') &&
        args.length >= minTemplatePos &&
        at('ident') &&
        peek(1).type === 'punct' &&
        peek(1).value === '='
      ) {
        const argName = advance().value;
        advance();
        const valExpr = parseExpr(0, true);
        namedArgs.push({ name: argName, expr: valExpr });
      } else {
        args.push(parseExpr(0, true));
      }
      if (!match('punct', ',')) break;
    }
    expect('punct', closeDelim);
    return { kind: 'MacroExpr', name, args, namedArgs, loc };
  }

  function parsePostfix(expr) {
    while (true) {
      const loc = peek().loc;
      if (match('punct', '(')) {
        const args = [];
        while (!at('punct', ')') && !at('eof')) {
          args.push(parseExpr(0, true));
          if (!match('punct', ',')) break;
        }
        expect('punct', ')');
        expr = { kind: 'CallExpr', callee: expr, args, loc };
        continue;
      }
      if (match('punct', '[')) {
        const index = parseExpr(0, true);
        expect('punct', ']');
        expr = { kind: 'IndexExpr', target: expr, index, loc };
        continue;
      }
      if (match('punct', '?')) {
        expr = { kind: 'TryExpr', expr, loc };
        continue;
      }
      if (match('punct', '.')) {
        if (match('keyword', 'await')) {
          expr = { kind: 'AwaitExpr', expr, loc };
          continue;
        }
        if (at('int')) {
          const idxTok = advance();
          expr = { kind: 'FieldExpr', target: expr, field: String(idxTok.value), isTupleIndex: true, loc };
          continue;
        }
        const memberTok = expect('ident', undefined, 'expected field or method name after `.`');
        let turbofish = [];
        if (at('punct', '::') && peek(1).type === 'punct' && peek(1).value === '<') {
          advance();
          turbofish = parseTypeArgs();
        }
        if (match('punct', '(')) {
          const args = [];
          while (!at('punct', ')') && !at('eof')) {
            args.push(parseExpr(0, true));
            if (!match('punct', ',')) break;
          }
          expect('punct', ')');
          expr = { kind: 'MethodCallExpr', target: expr, method: memberTok.value, turbofish, args, loc };
          continue;
        }
        expr = { kind: 'FieldExpr', target: expr, field: memberTok.value, isTupleIndex: false, loc };
        continue;
      }
      break;
    }
    return expr;
  }

  function parseIfExpr() {
    const loc = expect('keyword', 'if').loc;
    if (match('keyword', 'let')) {
      const pattern = parsePattern(true);
      expect('punct', '=');
      const scrutinee = parseExpr(0, false);
      const thenBranch = parseBlock();
      let elseBranch = null;
      if (match('keyword', 'else')) {
        elseBranch = at('keyword', 'if') ? parseIfExpr() : parseBlock();
      }
      return { kind: 'IfLetExpr', pattern, scrutinee, thenBranch, elseBranch, loc };
    }
    const cond = parseExpr(0, false);
    const thenBranch = parseBlock();
    let elseBranch = null;
    if (match('keyword', 'else')) {
      elseBranch = at('keyword', 'if') ? parseIfExpr() : parseBlock();
    }
    return { kind: 'IfExpr', cond, thenBranch, elseBranch, loc };
  }

  function parseMatchExpr() {
    const loc = expect('keyword', 'match').loc;
    const scrutinee = parseExpr(0, false);
    expect('punct', '{');
    const arms = [];
    while (!at('punct', '}') && !at('eof')) {
      const pattern = parsePattern(true);
      let guard = null;
      if (match('keyword', 'if')) {
        guard = parseExpr(0, false);
      }
      expect('punct', '=>');
      const body = parseExpr(0, true);
      arms.push({ pattern, guard, body });
      if (!match('punct', ',')) {
        if (!exprNeedsNoSemicolon(body) && !at('punct', '}')) {
          throw new RustError('SyntaxError', `expected \`,\` or \`}\` after match arm`, peek().loc);
        }
      }
    }
    expect('punct', '}');
    return { kind: 'MatchExpr', scrutinee, arms, loc };
  }

  function parseLoopExpr(label) {
    const loc = expect('keyword', 'loop').loc;
    return { kind: 'LoopExpr', label, body: parseBlock(), loc };
  }

  function parseWhileExpr(label) {
    const loc = expect('keyword', 'while').loc;
    if (match('keyword', 'let')) {
      const pattern = parsePattern(true);
      expect('punct', '=');
      const scrutinee = parseExpr(0, false);
      return { kind: 'WhileLetExpr', label, pattern, scrutinee, body: parseBlock(), loc };
    }
    const cond = parseExpr(0, false);
    return { kind: 'WhileExpr', label, cond, body: parseBlock(), loc };
  }

  function parseForExpr(label) {
    const loc = expect('keyword', 'for').loc;
    const pattern = parsePattern(false);
    expect('keyword', 'in');
    const iter = parseExpr(0, false);
    return { kind: 'ForExpr', label, pattern, iter, body: parseBlock(), loc };
  }

  function parseClosureExpr() {
    const loc = peek().loc;
    const isMove = Boolean(match('keyword', 'move'));
    const params = [];
    if (!match('punct', '||')) {
      expect('punct', '|');
      while (!at('punct', '|') && !at('eof')) {
        const pat = parsePattern(false);
        let ty = null;
        if (match('punct', ':')) ty = parseType();
        params.push({ pattern: pat, ty });
        if (!match('punct', ',')) break;
      }
      expect('punct', '|');
    }
    let retType = null;
    if (match('punct', '->')) retType = parseType();
    const body = at('punct', '{') ? parseBlock() : parseExpr(0, true);
    return { kind: 'ClosureExpr', isMove, params, retType, body, loc };
  }

  const items = [];
  while (!at('eof')) {
    const attrs = parseAttributes();
    const item = parseItem(attrs);
    if (item.kind === 'ExpandedItems') {
      items.push(...item.items);
    } else {
      items.push(item);
    }
  }
  return { kind: 'Program', items, __parseExprFromTokens: (toks) => parseExprStandalone(toks, macroDefs) };
}

export function parseExprStandalone(tokens, macroDefs = new Map()) {
  // Wrap in `fn __macro_eval() { ... }` and extract block AST cleanly!
  const wrapped = [
    { type: 'keyword', value: 'fn', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    { type: 'ident', value: '__macro_eval', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    { type: 'punct', value: '(', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    { type: 'punct', value: ')', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    { type: 'punct', value: '{', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    ...tokens.filter((t) => t.type !== 'eof'),
    { type: 'punct', value: '}', loc: tokens[0]?.loc || { line: 1, col: 1 } },
    { type: 'eof', value: '', loc: tokens[0]?.loc || { line: 1, col: 1 } },
  ];
  const prog = parseProgram(wrapped, macroDefs);
  return prog.items[0].body;
}
