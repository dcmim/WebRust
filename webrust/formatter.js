// Pure JavaScript Rust std::fmt Formatting Engine for WebRust

import { RustError, formatRustType, isFloatType, isIntType, isNumericType } from './types.js';

function escapeRustString(str) {
  let out = '';
  for (const ch of str) {
    switch (ch) {
      case '\\':
        out += '\\\\';
        break;
      case '"':
        out += '\\"';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\r':
        out += '\\r';
        break;
      case '\t':
        out += '\\t';
        break;
      case '\0':
        out += '\\0';
        break;
      default:
        out += ch;
    }
  }
  return out;
}

function escapeRustChar(ch) {
  switch (ch) {
    case '\\':
      return '\\\\';
    case "'":
      return "\\'";
    case '\n':
      return '\\n';
    case '\r':
      return '\\r';
    case '\t':
      return '\\t';
    case '\0':
      return '\\0';
    default:
      return ch;
  }
}

function unwrapRef(val) {
  let cur = val;
  while (
    cur &&
    (cur.type.kind === 'ref' ||
      cur.type.kind === 'mutex_guard' ||
      cur.type.kind === 'refcell_borrow' ||
      cur.type.kind === 'refcell_borrow_mut' ||
      cur.type.kind === 'rwlock_read_guard' ||
      cur.type.kind === 'rwlock_write_guard')
  ) {
    cur = cur.value.get();
  }
  if (cur && (cur.type.kind === 'box' || cur.type.kind === 'rc' || cur.type.kind === 'arc')) {
    return unwrapRef(cur.value.inner);
  }
  if (cur && cur.type.kind === 'cow') {
    return unwrapRef(cur.value.inner);
  }
  return cur;
}

export function formatDisplay(val, customDisplayFn = null) {
  const unwrapped = unwrapRef(val);
  const { type, value } = unwrapped;
  if (customDisplayFn) {
    const custom = customDisplayFn(unwrapped);
    if (custom !== null && custom !== undefined) return custom;
  }
  if (type.kind === 'primitive') {
    switch (type.name) {
      case 'bool':
        return value ? 'true' : 'false';
      case 'char':
      case '&str':
      case 'String':
        return String(value);
      case 'f32':
      case 'f64': {
        if (Object.is(value, -0)) return '-0';
        if (Number.isNaN(value)) return 'NaN';
        if (value === Infinity) return 'inf';
        if (value === -Infinity) return '-inf';
        return String(value);
      }
      case '()':
        return '()';
      default:
        return String(value);
    }
  }
  if (type.kind === 'duration') {
    return `${value.ms}ms`;
  }
  if (type.kind === 'ptr') {
    return `0x${(value.addr || 0n).toString(16)}`;
  }
  if (type.kind === 'exit_status') {
    return `exit status: ${value.code}`;
  }
  if (type.kind === 'fs_path') {
    return String(value.path);
  }
  if (type.kind === 'wrapping' || type.kind === 'saturating' || type.kind === 'nonzero') {
    return formatDisplay(value.inner ?? value.val, customDisplayFn);
  }
  if (type.kind === 'ipv4_addr' || type.kind === 'ipv6_addr' || type.kind === 'ip_addr' || type.kind === 'socket_addr' || type.kind === 'socket_addr_v4' || type.kind === 'socket_addr_v6') {
    return String(value.str || value.addr || '');
  }
  return formatDebug(unwrapped, false);
}

export function formatDebug(val, pretty = false, indent = 0) {
  const unwrapped = unwrapRef(val);
  const { type, value } = unwrapped;
  if (type.kind === 'primitive') {
    switch (type.name) {
      case '&str':
      case 'String':
        return `"${escapeRustString(value)}"`;
      case 'char':
        return `'${escapeRustChar(value)}'`;
      case 'bool':
        return value ? 'true' : 'false';
      case 'f32':
      case 'f64': {
        if (Object.is(value, -0)) return '-0.0';
        if (Number.isNaN(value)) return 'NaN';
        if (value === Infinity) return 'inf';
        if (value === -Infinity) return '-inf';
        const s = String(value);
        return s.includes('.') || s.includes('e') || s.includes('E') ? s : `${s}.0`;
      }
      case '()':
        return '()';
      default:
        return String(value);
    }
  }

  if (type.kind === 'ptr') {
    return `0x${(value.addr || 0n).toString(16)}`;
  }
  if (type.kind === 'instant') {
    return `Instant { ms: ${value.ms} }`;
  }
  if (type.kind === 'system_time') {
    return `SystemTime { ms: ${value.ms} }`;
  }
  if (type.kind === 'exit_status') {
    return `ExitStatus(${value.code})`;
  }
  if (type.kind === 'command_output') {
    return `Output { status: ExitStatus(${value.status.value.code}), stdout_len: ${value.stdout.value.length}, stderr_len: ${value.stderr.value.length} }`;
  }
  if (type.kind === 'dir_entry') {
    return `DirEntry("${value.path}")`;
  }
  if (type.kind === 'fs_path') {
    return `"${escapeRustString(String(value.path))}"`;
  }
  if (type.kind === 'vec_deque' || type.kind === 'linked_list' || type.kind === 'binary_heap') {
    const items = value.items || value;
    return `[${items.map((v) => formatDebug(v, false)).join(', ')}]`;
  }
  if (type.kind === 'btree_map') {
    const entries = [...value.values()];
    return `{${entries.map((e) => `${formatDebug(e.key, false)}: ${formatDebug(e.val, false)}`).join(', ')}}`;
  }
  if (type.kind === 'btree_set') {
    const items = [...value.values()];
    return `{${items.map((v) => formatDebug(v, false)).join(', ')}}`;
  }
  if (type.kind === 'cell' || type.kind === 'once_cell') {
    const inner = type.kind === 'cell' ? value.get() : value.get();
    return inner ? `${type.kind === 'cell' ? 'Cell' : 'OnceCell'} { value: ${formatDebug(inner, false)} }` : 'OnceCell(Uninit)';
  }
  if (type.kind === 'atomic') {
    return String(value.val?.value ?? value.val);
  }
  if (type.kind === 'wrapping' || type.kind === 'saturating' || type.kind === 'nonzero') {
    return formatDebug(value.inner ?? value.val, false);
  }
  if (type.kind === 'rwlock') {
    return `RwLock { data: ${formatDebug(value.inner, pretty, indent)} }`;
  }
  if (type.kind === 'ipv4_addr' || type.kind === 'ipv6_addr' || type.kind === 'ip_addr' || type.kind === 'socket_addr' || type.kind === 'socket_addr_v4' || type.kind === 'socket_addr_v6') {
    return String(value.str || value.addr || '');
  }
  if (type.kind === 'fs_metadata') {
    return `Metadata { is_file: ${value.isFile}, is_dir: ${value.isDir}, len: ${value.len} }`;
  }
  if (type.kind === 'rc_weak' || type.kind === 'sync_weak') {
    return '(Weak)';
  }
  if (type.kind === 'cursor') {
    return `Cursor { inner: ${formatDebug(value.inner, false)}, pos: ${value.pos} }`;
  }

  if (type.kind === 'tuple') {
    if (value.length === 0) return '()';
    if (pretty) {
      const pad = ' '.repeat(indent + 4);
      const closePad = ' '.repeat(indent);
      const items = value.map((v) => `${pad}${formatDebug(v, true, indent + 4)},`).join('\n');
      return `(\n${items}\n${closePad})`;
    }
    if (value.length === 1) return `(${formatDebug(value[0], false)},)`;
    return `(${value.map((v) => formatDebug(v, false)).join(', ')})`;
  }

  if (type.kind === 'array' || type.kind === 'vec' || type.kind === 'slice') {
    if (value.length === 0) return '[]';
    if (pretty) {
      const pad = ' '.repeat(indent + 4);
      const closePad = ' '.repeat(indent);
      const items = value.map((v) => `${pad}${formatDebug(v, true, indent + 4)},`).join('\n');
      return `[\n${items}\n${closePad}]`;
    }
    return `[${value.map((v) => formatDebug(v, false)).join(', ')}]`;
  }

  if (type.kind === 'hashmap') {
    if (value.size === 0) return '{}';
    const entries = [...value.values()];
    if (pretty) {
      const pad = ' '.repeat(indent + 4);
      const closePad = ' '.repeat(indent);
      const items = entries
        .map((e) => `${pad}${formatDebug(e.key, true, indent + 4)}: ${formatDebug(e.val, true, indent + 4)},`)
        .join('\n');
      return `{\n${items}\n${closePad}}`;
    }
    return `{${entries.map((e) => `${formatDebug(e.key, false)}: ${formatDebug(e.val, false)}`).join(', ')}}`;
  }

  if (type.kind === 'hashset') {
    if (value.size === 0) return '{}';
    const items = [...value.values()];
    if (pretty) {
      const pad = ' '.repeat(indent + 4);
      const closePad = ' '.repeat(indent);
      const lines = items.map((v) => `${pad}${formatDebug(v, true, indent + 4)},`).join('\n');
      return `{\n${lines}\n${closePad}}`;
    }
    return `{${items.map((v) => formatDebug(v, false)).join(', ')}}`;
  }

  if (type.kind === 'option') {
    if (value === null) return 'None';
    if (pretty) {
      return `Some(\n${' '.repeat(indent + 4)}${formatDebug(value, true, indent + 4)},\n${' '.repeat(indent)})`;
    }
    return `Some(${formatDebug(value, false)})`;
  }

  if (type.kind === 'result') {
    const tag = value.ok ? 'Ok' : 'Err';
    if (pretty) {
      return `${tag}(\n${' '.repeat(indent + 4)}${formatDebug(value.val, true, indent + 4)},\n${' '.repeat(indent)})`;
    }
    return `${tag}(${formatDebug(value.val, false)})`;
  }

  if (type.kind === 'struct') {
    if (value.isTuple) {
      const elems = value.tupleFields || [];
      if (elems.length === 0) return type.name;
      return `${type.name}(${elems.map((v) => formatDebug(v, false)).join(', ')})`;
    }
    if (!value.fields || value.fields.size === 0) return type.name;
    const entries = [...value.fields.entries()];
    if (pretty) {
      const pad = ' '.repeat(indent + 4);
      const closePad = ' '.repeat(indent);
      const lines = entries
        .map(([k, v]) => `${pad}${k}: ${formatDebug(v, true, indent + 4)},`)
        .join('\n');
      return `${type.name} {\n${lines}\n${closePad}}`;
    }
    return `${type.name} { ${entries.map(([k, v]) => `${k}: ${formatDebug(v, false)}`).join(', ')} }`;
  }

  if (type.kind === 'enum') {
    if (!value.data) return value.variant;
    if (Array.isArray(value.data)) {
      return `${value.variant}(${value.data.map((v) => formatDebug(v, false)).join(', ')})`;
    }
    const entries = [...value.data.entries()];
    return `${value.variant} { ${entries.map(([k, v]) => `${k}: ${formatDebug(v, false)}`).join(', ')} }`;
  }

  if (type.kind === 'range') {
    const start = value.start !== null ? formatDebug(value.start, false) : '';
    const end = value.end !== null ? formatDebug(value.end, false) : '';
    return `${start}${type.inclusive ? '..=' : '..'}${end}`;
  }

  if (type.kind === 'arc') {
    return formatDebug(value.inner, pretty, indent);
  }

  if (type.kind === 'mutex') {
    return `Mutex { data: ${formatDebug(value.inner, pretty, indent)} }`;
  }

  if (type.kind === 'duration') {
    return `${value.ms}ms`;
  }

  if (type.kind === 'fn') {
    return `<fn ${formatRustType(type)}>`;
  }

  return String(value);
}

function parseFormatSpec(specStr, loc) {
  const spec = {
    fill: ' ',
    align: null,
    sign: null,
    alternate: false,
    zeroPad: false,
    width: null,
    widthArg: null,
    precision: null,
    precisionArg: null,
    type: '',
  };

  if (!specStr) return spec;

  let i = 0;
  if (i + 1 < specStr.length && ['<', '^', '>'].includes(specStr[i + 1])) {
    spec.fill = specStr[i];
    spec.align = specStr[i + 1];
    i += 2;
  } else if (i < specStr.length && ['<', '^', '>'].includes(specStr[i])) {
    spec.align = specStr[i];
    i += 1;
  }

  if (i < specStr.length && (specStr[i] === '+' || specStr[i] === '-')) {
    if (specStr[i] === '+') spec.sign = '+';
    i += 1;
  }

  if (i < specStr.length && specStr[i] === '#') {
    spec.alternate = true;
    i += 1;
  }

  if (i < specStr.length && specStr[i] === '0') {
    spec.zeroPad = true;
    i += 1;
  }

  const widthMatch = specStr.slice(i).match(/^(\d+\$|\d+|[a-zA-Z_][a-zA-Z0-9_]*\$)/);
  if (widthMatch) {
    const token = widthMatch[1];
    if (token.endsWith('$')) {
      spec.widthArg = token.slice(0, -1);
    } else {
      spec.width = Number.parseInt(token, 10);
    }
    i += token.length;
  }

  if (i < specStr.length && specStr[i] === '.') {
    i += 1;
    const precMatch = specStr.slice(i).match(/^(\*|\d+\$|\d+|[a-zA-Z_][a-zA-Z0-9_]*\$)/);
    if (!precMatch) {
      throw new RustError('SyntaxError', `invalid format string precision in \`${specStr}\``, loc);
    }
    const token = precMatch[1];
    if (token === '*') {
      spec.precision = '*';
    } else if (token.endsWith('$')) {
      spec.precisionArg = token.slice(0, -1);
    } else {
      spec.precision = Number.parseInt(token, 10);
    }
    i += token.length;
  }

  if (i < specStr.length) {
    const rest = specStr.slice(i);
    if (!['?', 'b', 'o', 'x', 'X', 'e', 'E', 'p'].includes(rest)) {
      throw new RustError('SyntaxError', `unknown format trait \`${rest}\``, loc);
    }
    spec.type = rest;
  }

  return spec;
}

function applyAlignment(str, width, align, fill = ' ') {
  if (!width || str.length >= width) return str;
  const padLen = width - str.length;
  if (align === '<') {
    return str + fill.repeat(padLen);
  }
  if (align === '^') {
    const left = Math.floor(padLen / 2);
    const right = padLen - left;
    return fill.repeat(left) + str + fill.repeat(right);
  }
  return fill.repeat(padLen) + str;
}

function formatWithSpec(rawVal, spec, resolvedWidth, resolvedPrecision, loc, customDisplayFn = null) {
  const val = unwrapRef(rawVal);
  let raw = '';
  const isNum = isNumericType(val.type);

  if (spec.type === '?') {
    raw = formatDebug(val, spec.alternate, 0);
  } else if (spec.type === 'b' || spec.type === 'o' || spec.type === 'x' || spec.type === 'X') {
    if (!isIntType(val.type)) {
      throw new RustError(
        'TypeError',
        `the trait \`${spec.type}\` is not implemented for \`${val.type.name}\``,
        loc
      );
    }
    const radix = spec.type === 'b' ? 2 : spec.type === 'o' ? 8 : 16;
    const prefix = spec.alternate
      ? spec.type === 'b'
        ? '0b'
        : spec.type === 'o'
          ? '0o'
          : spec.type === 'x'
            ? '0x'
            : '0X'
      : '';
    const v = val.value;
    const neg = v < 0n;
    const abs = neg ? -v : v;
    let digits = abs.toString(radix);
    if (spec.type === 'X') digits = digits.toUpperCase();
    const signStr = neg ? '-' : spec.sign === '+' ? '+' : '';
    if (spec.zeroPad && resolvedWidth && !spec.align) {
      const targetDigits = Math.max(0, resolvedWidth - signStr.length - prefix.length);
      digits = digits.padStart(targetDigits, '0');
    }
    raw = `${signStr}${prefix}${digits}`;
  } else if (spec.type === 'e' || spec.type === 'E') {
    if (!isNum) {
      throw new RustError('TypeError', `exponential format requires numeric type`, loc);
    }
    const num = Number(val.value);
    const neg = num < 0 || Object.is(num, -0);
    const abs = Math.abs(num);
    let expStr =
      resolvedPrecision !== null ? abs.toExponential(resolvedPrecision) : abs.toExponential();
    expStr = expStr.replace('e+', 'e');
    if (spec.type === 'E') expStr = expStr.replace('e', 'E');
    const signStr = neg ? '-' : spec.sign === '+' ? '+' : '';
    raw = `${signStr}${expStr}`;
  } else {
    if (isFloatType(val.type)) {
      const num = val.value;
      const neg = num < 0 || Object.is(num, -0);
      const abs = Math.abs(num);
      let body;
      if (!Number.isFinite(num)) {
        body = Number.isNaN(num) ? 'NaN' : 'inf';
      } else if (resolvedPrecision !== null) {
        body = abs.toFixed(resolvedPrecision);
      } else {
        body = String(abs);
      }
      const signStr = Number.isNaN(num) ? '' : neg ? '-' : spec.sign === '+' ? '+' : '';
      if (spec.zeroPad && resolvedWidth && !spec.align && Number.isFinite(num)) {
        body = body.padStart(Math.max(0, resolvedWidth - signStr.length), '0');
      }
      raw = `${signStr}${body}`;
    } else if (isIntType(val.type)) {
      const neg = val.value < 0n;
      const absStr = (neg ? -val.value : val.value).toString();
      const signStr = neg ? '-' : spec.sign === '+' ? '+' : '';
      let body = absStr;
      if (spec.zeroPad && resolvedWidth && !spec.align) {
        body = body.padStart(Math.max(0, resolvedWidth - signStr.length), '0');
      }
      raw = `${signStr}${body}`;
    } else {
      raw = formatDisplay(val, customDisplayFn);
      if (resolvedPrecision !== null && (val.type.name === '&str' || val.type.name === 'String')) {
        raw = [...raw].slice(0, resolvedPrecision).join('');
      }
    }
  }

  const defaultAlign = isNum ? '>' : '<';
  const align = spec.align || defaultAlign;
  return applyAlignment(raw, resolvedWidth, align, spec.fill);
}

export function formatRustString(
  template,
  positionalArgs,
  namedArgs,
  envLookup,
  loc = null,
  customDisplayFn = null
) {
  let result = '';
  let nextPosIndex = 0;
  const usedIndices = new Set();
  let i = 0;

  while (i < template.length) {
    const ch = template[i];

    if (ch === '{') {
      if (template[i + 1] === '{') {
        result += '{';
        i += 2;
        continue;
      }
      const closeIdx = template.indexOf('}', i + 1);
      if (closeIdx === -1) {
        throw new RustError('SyntaxError', 'invalid format string: expected `}` but string ended', loc);
      }
      const inside = template.slice(i + 1, closeIdx);
      const colonIdx = inside.indexOf(':');
      const argPart = colonIdx === -1 ? inside : inside.slice(0, colonIdx);
      const specPart = colonIdx === -1 ? '' : inside.slice(colonIdx + 1);
      const spec = parseFormatSpec(specPart, loc);

      let resolvedWidth = spec.width;
      if (spec.widthArg !== null) {
        const wVal = unwrapRef(
          resolveArg(spec.widthArg, positionalArgs, namedArgs, envLookup, usedIndices, loc)
        );
        resolvedWidth = Number(wVal.value);
      }

      let resolvedPrecision = spec.precision;
      if (spec.precision === '*') {
        if (nextPosIndex >= positionalArgs.length) {
          throw new RustError('CompileError', 'missing argument for `*` precision', loc);
        }
        usedIndices.add(nextPosIndex);
        resolvedPrecision = Number(unwrapRef(positionalArgs[nextPosIndex++]).value);
      } else if (spec.precisionArg !== null) {
        const pVal = unwrapRef(
          resolveArg(spec.precisionArg, positionalArgs, namedArgs, envLookup, usedIndices, loc)
        );
        resolvedPrecision = Number(pVal.value);
      }

      let val;
      if (argPart === '') {
        if (nextPosIndex >= positionalArgs.length) {
          throw new RustError(
            'CompileError',
            `${positionalArgs.length} positional arguments in format string, but more placeholders were given`,
            loc
          );
        }
        usedIndices.add(nextPosIndex);
        val = positionalArgs[nextPosIndex++];
      } else if (/^\d+$/.test(argPart)) {
        const idx = Number.parseInt(argPart, 10);
        if (idx >= positionalArgs.length) {
          throw new RustError(
            'CompileError',
            `invalid reference to positional argument ${idx} (there are ${positionalArgs.length} arguments)`,
            loc
          );
        }
        usedIndices.add(idx);
        val = positionalArgs[idx];
      } else if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(argPart)) {
        val = resolveArg(argPart, positionalArgs, namedArgs, envLookup, usedIndices, loc);
      } else {
        throw new RustError('SyntaxError', `invalid format argument \`${argPart}\``, loc);
      }

      result += formatWithSpec(val, spec, resolvedWidth, resolvedPrecision, loc, customDisplayFn);
      i = closeIdx + 1;
      continue;
    }

    if (ch === '}') {
      if (template[i + 1] === '}') {
        result += '}';
        i += 2;
        continue;
      }
      throw new RustError('SyntaxError', 'unmatched `}` in format string (use `}}` to escape)', loc);
    }

    result += ch;
    i += 1;
  }

  if (usedIndices.size < positionalArgs.length) {
    throw new RustError(
      'CompileError',
      `argument never used in format string (provided ${positionalArgs.length}, used ${usedIndices.size})`,
      loc
    );
  }

  return result;
}

function resolveArg(name, positionalArgs, namedArgs, envLookup, usedIndices, loc) {
  if (/^\d+$/.test(name)) {
    const idx = Number.parseInt(name, 10);
    if (idx >= positionalArgs.length) {
      throw new RustError('CompileError', `invalid positional argument index ${idx}`, loc);
    }
    usedIndices.add(idx);
    return positionalArgs[idx];
  }
  if (namedArgs.has(name)) {
    return namedArgs.get(name);
  }
  if (envLookup) {
    const captured = envLookup(name);
    if (captured) return captured;
  }
  throw new RustError('CompileError', `there is no argument named \`${name}\``, loc);
}
