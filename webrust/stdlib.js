// Pure Browser-Safe WebRust Standard Library Runtime (core + alloc + std)
// Zero Node-native dependencies. All OS/disk/process execution is virtualized or blocked.

import {
  RustError,
  INT_TYPES,
  FLOAT_TYPES,
  getIntBounds,
  coerceLiteralToType,
  isIntType,
  isFloatType,
  primitiveType,
  tupleType,
  vecType,
  sliceType,
  optionType,
  resultType,
  refType,
  ptrType,
  fnType,
  iteratorType,
  vecDequeType,
  linkedListType,
  btreeMapType,
  btreeSetType,
  binaryHeapType,
  cellType,
  onceCellType,
  rwLockType,
  rwLockGuardType,
  condvarType,
  barrierType,
  onceType,
  atomicType,
  wrappingType,
  saturatingType,
  nonZeroType,
  weakType,
  cowType,
  ipAddrType,
  socketAddrType,
  cursorType,
  bufReaderType,
  bufWriterType,
  stderrType,
  fsMetadataType,
  openOptionsType,
  formatRustType,
  unknownType,
} from './types.js';
import { INT_TYPE_NAMES, NONZERO_TYPE_NAMES, ATOMIC_TYPE_NAMES, isBlockedNativePath } from './stdlib-catalog.js';

const FLOAT_CONST_VALUES = {
  PI: Math.PI,
  TAU: Math.PI * 2,
  E: Math.E,
  LN_2: Math.LN2,
  LN_10: Math.LN10,
  LOG2_E: Math.LOG2E,
  LOG2_10: Math.LOG2E * Math.LN10,
  LOG10_E: Math.LOG10E,
  LOG10_2: Math.LOG10E * Math.LN2,
  SQRT_2: Math.SQRT2,
  FRAC_1_SQRT_2: Math.SQRT1_2,
  SQRT_3: Math.sqrt(3),
  FRAC_1_SQRT_3: 1 / Math.sqrt(3),
  FRAC_PI_2: Math.PI / 2,
  FRAC_PI_3: Math.PI / 3,
  FRAC_PI_4: Math.PI / 4,
  FRAC_PI_6: Math.PI / 6,
  FRAC_PI_8: Math.PI / 8,
  FRAC_1_PI: 1 / Math.PI,
  FRAC_2_PI: 2 / Math.PI,
  FRAC_2_SQRT_PI: 2 / Math.sqrt(Math.PI),
  EGAMMA: 0.5772156649015329,
  PHI: (1 + Math.sqrt(5)) / 2,
  FRAC_1_SQRT_PI: 1 / Math.sqrt(Math.PI),
};

const ENV_CONST_VALUES = {
  OS: 'webrust',
  ARCH: 'wasm32',
  FAMILY: 'wasm',
  DLL_PREFIX: '',
  DLL_SUFFIX: '.wasm',
  EXE_PREFIX: '',
  EXE_SUFFIX: '.wasm',
};

function nonZeroInnerType(nzName) {
  return nzName.replace(/^NonZero/, '').toLowerCase();
}

function atomicInnerType(atomName) {
  if (atomName === 'AtomicBool') return 'bool';
  if (atomName === 'AtomicPtr') return 'usize';
  return atomName.replace(/^Atomic/, '').toLowerCase();
}

function bigIntMask(bits) {
  return (1n << BigInt(bits)) - 1n;
}

function toUnsignedBits(val, bits) {
  return BigInt.asUintN(bits, val);
}

function fromSignedOrUnsigned(unsignedVal, bounds) {
  return bounds.signed ? BigInt.asIntN(bounds.bits, unsignedVal) : BigInt.asUintN(bounds.bits, unsignedVal);
}

function bigIntToBytes(val, bits, bigEndian) {
  const byteLen = bits / 8;
  const u = BigInt.asUintN(bits, val);
  const out = [];
  for (let i = 0; i < byteLen; i++) {
    const shift = BigInt((bigEndian ? byteLen - 1 - i : i) * 8);
    out.push(Number((u >> shift) & 0xffn));
  }
  return out;
}

function bytesToBigInt(bytes, bounds, bigEndian) {
  let u = 0n;
  for (let i = 0; i < bytes.length; i++) {
    const b = BigInt(bytes[i] & 0xff);
    const shift = BigInt((bigEndian ? bytes.length - 1 - i : i) * 8);
    u |= b << shift;
  }
  return fromSignedOrUnsigned(u, bounds);
}

function bigIntSqrt(n) {
  if (n < 0n) return 0n;
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

function f32Bits(num) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, num, false);
  return BigInt(new DataView(buf).getUint32(0, false));
}

function f32FromBits(bits) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setUint32(0, Number(bits & 0xffffffffn), false);
  return new DataView(buf).getFloat32(0, false);
}

function f64Bits(num) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, num, false);
  return new DataView(buf).getBigUint64(0, false);
}

function f64FromBits(bits) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, bits, false);
  return new DataView(buf).getFloat64(0, false);
}

function makeOrdering(cmpNum, makeValue) {
  const variant = cmpNum < 0 ? 'Less' : cmpNum > 0 ? 'Greater' : 'Equal';
  return makeValue({ kind: 'enum', name: 'Ordering', typeArgs: [] }, { variant, data: null });
}

export function createStdlibRuntime(ctx) {
  const {
    unwrapRefVal,
    makeValue,
    formatDisplay,
    formatDebug,
    cloneRustValue,
    deepEqual,
    compareRustValues,
    invokeCallable,
    checkIntBounds,
    astTypeToRuntime,
    makeIteratorFromValue,
    drainIterator,
    typeAliases,
    typeDefs,
    getUnsafeDepth,
    emitStdout,
    emitStderr,
    fsBackend,
    envMap,
    envArgs,
    getCurrentDir,
    setCurrentDir,
    nextPtrAddrRef,
    hashKey,
    ProcessExitSignal,
  } = ctx;

  function alignUp(val, align) {
    const a = Math.max(1, align);
    return Math.ceil(val / a) * a;
  }

  function layoutOfType(t, seen = new Set()) {
    if (!t || t.kind === 'unknown' || t.kind === 'never') return { size: 0, align: 1 };
    if (t.kind === 'primitive') {
      switch (t.name) {
        case '()': return { size: 0, align: 1 };
        case 'bool':
        case 'i8':
        case 'u8': return { size: 1, align: 1 };
        case 'i16':
        case 'u16': return { size: 2, align: 2 };
        case 'i32':
        case 'u32':
        case 'f32':
        case 'char': return { size: 4, align: 4 };
        case 'i64':
        case 'u64':
        case 'f64':
        case 'isize':
        case 'usize': return { size: 8, align: 8 };
        case 'i128':
        case 'u128': return { size: 16, align: 16 };
        case '&str': return { size: 16, align: 8 };
        case 'String': return { size: 24, align: 8 };
        default: return { size: 8, align: 8 };
      }
    }
    if (t.kind === 'ref' || t.kind === 'ptr') {
      if (t.inner && (t.inner.kind === 'slice' || (t.inner.kind === 'primitive' && t.inner.name === 'str'))) {
        return { size: 16, align: 8 };
      }
      return { size: 8, align: 8 };
    }
    if (t.kind === 'slice') return { size: 16, align: 8 };
    if (t.kind === 'vec' || t.kind === 'vec_deque') return { size: 24, align: 8 };
    if (t.kind === 'box' || t.kind === 'rc' || t.kind === 'arc' || t.kind === 'rc_weak' || t.kind === 'sync_weak' || t.kind === 'fn') {
      return { size: 8, align: 8 };
    }
    if (t.kind === 'wrapping' || t.kind === 'saturating' || t.kind === 'cell') {
      return layoutOfType(t.inner, seen);
    }
    if (t.kind === 'nonzero') {
      return layoutOfType(t.inner || primitiveType(nonZeroInnerType(t.name || 'NonZeroUsize')), seen);
    }
    if (t.kind === 'atomic') {
      return layoutOfType(primitiveType(atomicInnerType(t.name || 'AtomicUsize')), seen);
    }
    if (t.kind === 'array') {
      const el = layoutOfType(t.element, seen);
      const stride = alignUp(el.size, el.align);
      return { size: stride * (t.length || 0), align: el.align };
    }
    if (t.kind === 'tuple') {
      let offset = 0;
      let maxAlign = 1;
      for (const el of t.elements || []) {
        const l = layoutOfType(el, seen);
        maxAlign = Math.max(maxAlign, l.align);
        offset = alignUp(offset, l.align) + l.size;
      }
      return { size: alignUp(offset, maxAlign), align: maxAlign };
    }
    if (t.kind === 'option') {
      const inner = layoutOfType(t.inner, seen);
      const hasNiche =
        t.inner?.kind === 'nonzero' ||
        t.inner?.kind === 'ref' ||
        t.inner?.kind === 'box' ||
        t.inner?.kind === 'rc' ||
        t.inner?.kind === 'arc' ||
        (t.inner?.kind === 'primitive' && t.inner.name === 'bool');
      if (hasNiche) return inner;
      const align = Math.max(1, inner.align);
      return { size: alignUp(align + inner.size, align), align };
    }
    if (t.kind === 'result') {
      const lo = layoutOfType(t.ok, seen);
      const le = layoutOfType(t.err, seen);
      const maxPayloadAlign = Math.max(1, lo.align, le.align);
      const maxPayloadSize = Math.max(lo.size, le.size);
      return { size: alignUp(maxPayloadAlign + maxPayloadSize, maxPayloadAlign), align: maxPayloadAlign };
    }
    if (t.kind === 'struct' && typeDefs?.has(t.name) && !seen.has(t.name)) {
      seen.add(t.name);
      const def = typeDefs.get(t.name);
      let offset = 0;
      let maxAlign = 1;
      for (const f of def.fields || []) {
        const ft = f.ty ? astTypeToRuntime(f.ty, typeAliases) : unknownType();
        const l = layoutOfType(ft, seen);
        maxAlign = Math.max(maxAlign, l.align);
        offset = alignUp(offset, l.align) + l.size;
      }
      seen.delete(t.name);
      return { size: alignUp(offset, maxAlign), align: maxAlign };
    }
    if (t.kind === 'enum' && typeDefs?.has(t.name) && !seen.has(t.name)) {
      seen.add(t.name);
      const def = typeDefs.get(t.name);
      let maxSize = 0;
      let maxAlign = 1;
      for (const v of def.variants || []) {
        let vSize = 0;
        let vAlign = 1;
        for (const f of v.fields || []) {
          const ft = f.ty ? astTypeToRuntime(f.ty, typeAliases) : f ? astTypeToRuntime(f, typeAliases) : unknownType();
          const l = layoutOfType(ft, seen);
          vAlign = Math.max(vAlign, l.align);
          vSize = alignUp(vSize, l.align) + l.size;
        }
        maxAlign = Math.max(maxAlign, vAlign);
        maxSize = Math.max(maxSize, alignUp(vSize, vAlign));
      }
      seen.delete(t.name);
      if (maxSize === 0) return { size: 1, align: 1 };
      return { size: alignUp(maxAlign + maxSize, maxAlign), align: maxAlign };
    }
    if (t.kind === 'cow') return { size: 24, align: 8 };
    return { size: 8, align: 8 };
  }

  function layoutOfValue(val) {
    const raw = unwrapRefVal(val);
    if (raw.type.kind === 'primitive' && raw.type.name === '&str') {
      return { size: new TextEncoder().encode(String(raw.value)).length, align: 1 };
    }
    if (raw.type.kind === 'slice') {
      const el = layoutOfType(raw.type.element);
      const stride = alignUp(el.size, el.align);
      return { size: stride * raw.value.length, align: el.align };
    }
    return layoutOfType(raw.type);
  }

  function transmuteValue(val, targetType, loc) {
    const v = unwrapRefVal(val);
    if (!targetType || targetType.kind === 'unknown') return v;
    const src = v.type;
    // f32 <-> u32 / i32
    if (src.kind === 'primitive' && src.name === 'f32' && isIntType(targetType)) {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setFloat32(0, v.value, false);
      const bits = targetType.name === 'i32' ? BigInt(new DataView(buf).getInt32(0, false)) : BigInt(new DataView(buf).getUint32(0, false));
      return makeValue(targetType, checkIntBounds(targetType.name, bits, loc, 'wrap'));
    }
    if (isIntType(src) && targetType.kind === 'primitive' && targetType.name === 'f32') {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setUint32(0, Number(BigInt(v.value) & 0xffffffffn), false);
      return makeValue(primitiveType('f32'), new DataView(buf).getFloat32(0, false));
    }
    // f64 <-> u64 / i64
    if (src.kind === 'primitive' && src.name === 'f64' && isIntType(targetType)) {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, v.value, false);
      const bits = targetType.name === 'i64' ? new DataView(buf).getBigInt64(0, false) : new DataView(buf).getBigUint64(0, false);
      return makeValue(targetType, checkIntBounds(targetType.name, bits, loc, 'wrap'));
    }
    if (isIntType(src) && targetType.kind === 'primitive' && targetType.name === 'f64') {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setBigUint64(0, BigInt(v.value) & 0xffffffffffffffffn, false);
      return makeValue(primitiveType('f64'), new DataView(buf).getFloat64(0, false));
    }
    // int <-> int (bit-preserving wrap)
    if (isIntType(src) && isIntType(targetType)) {
      return makeValue(targetType, checkIntBounds(targetType.name, v.value, loc, 'wrap'));
    }
    // bool <-> u8 / i8
    if (src.kind === 'primitive' && src.name === 'bool' && isIntType(targetType)) {
      return makeValue(targetType, v.value ? 1n : 0n);
    }
    if (isIntType(src) && targetType.kind === 'primitive' && targetType.name === 'bool') {
      return makeValue(primitiveType('bool'), (BigInt(v.value) & 0xffn) !== 0n);
    }
    // char <-> u32 / i32
    if (src.kind === 'primitive' && src.name === 'char' && isIntType(targetType)) {
      return makeValue(targetType, checkIntBounds(targetType.name, BigInt(v.value.codePointAt(0)), loc, 'wrap'));
    }
    if (isIntType(src) && targetType.kind === 'primitive' && targetType.name === 'char') {
      return makeValue(primitiveType('char'), String.fromCodePoint(Number(v.value)));
    }
    // [u8; N] <-> int / f32 / f64
    if (src.kind === 'array' && src.element?.name === 'u8' && (isIntType(targetType) || isFloatType(targetType))) {
      const bytes = extractBytes(v);
      if (isFloatType(targetType)) {
        const buf = bytes.slice(0, targetType.name === 'f32' ? 4 : 8).buffer;
        const dv = new DataView(buf);
        return makeValue(targetType, targetType.name === 'f32' ? dv.getFloat32(0, true) : dv.getFloat64(0, true));
      }
      const b = getIntBounds(targetType.name);
      return makeValue(targetType, bytesToBigInt(bytes, b, false));
    }
    return makeValue(targetType, v.value);
  }

  function makeBufferPtr(buffer, elemType, mutable, index = 0, baseAddr = null, strideOverride = null) {
    let addr = baseAddr;
    if (addr === null) {
      addr = nextPtrAddrRef.value;
      nextPtrAddrRef.value += BigInt(Math.max(16, buffer.length * 8));
    }
    const elLayout = layoutOfType(elemType);
    const stride = strideOverride ?? BigInt(Math.max(1, elLayout.size));
    const curAddr = addr + BigInt(index) * stride;
    return makeValue(ptrType(elemType, mutable), {
      addr: curAddr,
      baseAddr: addr,
      buffer,
      index,
      stride,
      get: () => {
        if (index < 0 || index >= buffer.length) {
          throw new RustError('Panic', `pointer dereference out of bounds (index ${index}, len ${buffer.length})`, null);
        }
        return buffer[index];
      },
      set: (nv) => {
        if (!mutable) throw new RustError('CompileError', 'cannot write through `*const` pointer', null);
        if (index < 0 || index >= buffer.length) {
          throw new RustError('Panic', `pointer write out of bounds (index ${index}, len ${buffer.length})`, null);
        }
        buffer[index] = nv;
      },
    });
  }

  function offsetRawPtr(ptrVal, delta) {
    const pv = ptrVal.value;
    const stride = pv.stride ?? BigInt(Math.max(1, layoutOfType(ptrVal.type.inner).size));
    const dBig = BigInt(delta);
    if (pv.buffer) {
      return makeBufferPtr(pv.buffer, ptrVal.type.inner, ptrVal.type.mutable, (pv.index ?? 0) + Number(dBig), pv.baseAddr ?? pv.addr, stride);
    }
    const newAddr = (pv.addr ?? 0n) + dBig * stride;
    return makeValue(ptrVal.type, {
      ...pv,
      addr: newAddr,
      stride,
    });
  }

  function makeByteVec(bytes) {
    return makeValue(
      vecType(primitiveType('u8')),
      Array.from(bytes, (b) => makeValue(primitiveType('u8'), BigInt(b)))
    );
  }

  function extractBytes(val) {
    const raw = unwrapRefVal(val);
    if (raw.type.kind === 'primitive' && (raw.type.name === 'String' || raw.type.name === '&str')) {
      return new TextEncoder().encode(String(raw.value));
    }
    return Uint8Array.from((raw.value || []).map((v) => Number(unwrapRefVal(v).value)));
  }

  function evalIntMethod(inner, method, args, loc) {
    const typeName = inner.type.name;
    const bounds = getIntBounds(typeName);
    const v = inner.value;
    const wrap = (val) => checkIntBounds(typeName, val, loc, 'wrap');
    const inBounds = (val) => val >= bounds.min && val <= bounds.max;
    const optInt = (val) =>
      val === null
        ? makeValue(optionType(inner.type), null)
        : makeValue(optionType(inner.type), makeValue(inner.type, val));
    const tupleOverflow = (val, overflowed) =>
      makeValue(tupleType([inner.type, primitiveType('bool')]), [
        makeValue(inner.type, wrap(val)),
        makeValue(primitiveType('bool'), overflowed),
      ]);

    const argInt = (idx = 0) => unwrapRefVal(args[idx]).value;

    switch (method) {
      case 'abs': {
        if (!bounds.signed) return inner;
        if (v === bounds.min) throw new RustError('Panic', 'attempt to negate with overflow', loc);
        return makeValue(inner.type, v < 0n ? -v : v);
      }
      case 'unsigned_abs': {
        const uName = typeName.startsWith('i') ? `u${typeName.slice(1)}` : typeName;
        return makeValue(primitiveType(uName), v < 0n ? -v : v);
      }
      case 'abs_diff': {
        const other = argInt(0);
        const uName = typeName.startsWith('i') ? `u${typeName.slice(1)}` : typeName;
        const diff = v >= other ? v - other : other - v;
        return makeValue(primitiveType(uName), diff);
      }
      case 'signum':
        return makeValue(inner.type, v > 0n ? 1n : v < 0n ? -1n : 0n);
      case 'is_positive':
        return makeValue(primitiveType('bool'), v > 0n);
      case 'is_negative':
        return makeValue(primitiveType('bool'), v < 0n);
      case 'is_power_of_two':
        return makeValue(primitiveType('bool'), v > 0n && (v & (v - 1n)) === 0n);
      case 'next_power_of_two': {
        if (v <= 1n) return makeValue(inner.type, 1n);
        let p = 1n;
        while (p < v) p <<= 1n;
        if (!inBounds(p)) throw new RustError('Panic', 'attempt to multiply with overflow', loc);
        return makeValue(inner.type, p);
      }
      case 'checked_next_power_of_two': {
        if (v <= 1n) return optInt(1n);
        let p = 1n;
        while (p < v) p <<= 1n;
        return inBounds(p) ? optInt(p) : optInt(null);
      }
      case 'pow': {
        const exp = argInt(0);
        if (exp < 0n) throw new RustError('Panic', 'negative exponent', loc);
        return makeValue(inner.type, checkIntBounds(typeName, v ** exp, loc));
      }
      case 'isqrt': {
        if (v < 0n) throw new RustError('Panic', 'argument of integer square root cannot be negative', loc);
        return makeValue(inner.type, bigIntSqrt(v));
      }
      case 'ilog2': {
        if (v <= 0n) throw new RustError('Panic', 'argument of integer logarithm must be positive', loc);
        return makeValue(primitiveType('u32'), BigInt(v.toString(2).length - 1));
      }
      case 'ilog10': {
        if (v <= 0n) throw new RustError('Panic', 'argument of integer logarithm must be positive', loc);
        return makeValue(primitiveType('u32'), BigInt(v.toString(10).length - 1));
      }
      case 'ilog': {
        const base = argInt(0);
        if (v <= 0n || base <= 1n) throw new RustError('Panic', 'invalid base or argument for ilog', loc);
        let res = 0n;
        let cur = v;
        while (cur >= base) {
          cur /= base;
          res += 1n;
        }
        return makeValue(primitiveType('u32'), res);
      }
      case 'checked_ilog2':
        return v <= 0n
          ? makeValue(optionType(primitiveType('u32')), null)
          : makeValue(optionType(primitiveType('u32')), makeValue(primitiveType('u32'), BigInt(v.toString(2).length - 1)));
      case 'checked_ilog10':
        return v <= 0n
          ? makeValue(optionType(primitiveType('u32')), null)
          : makeValue(optionType(primitiveType('u32')), makeValue(primitiveType('u32'), BigInt(v.toString(10).length - 1)));
      case 'checked_add': {
        const r = v + argInt(0);
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_sub': {
        const r = v - argInt(0);
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_mul': {
        const r = v * argInt(0);
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_div': {
        const d = argInt(0);
        if (d === 0n || (bounds.signed && v === bounds.min && d === -1n)) return optInt(null);
        return optInt(v / d);
      }
      case 'checked_rem': {
        const d = argInt(0);
        if (d === 0n || (bounds.signed && v === bounds.min && d === -1n)) return optInt(null);
        return optInt(v % d);
      }
      case 'checked_neg': {
        const r = -v;
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_abs': {
        const r = v < 0n ? -v : v;
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_pow': {
        const exp = argInt(0);
        const r = v ** exp;
        return inBounds(r) ? optInt(r) : optInt(null);
      }
      case 'checked_shl': {
        const s = Number(argInt(0));
        if (s < 0 || s >= bounds.bits) return optInt(null);
        return optInt(wrap(v << BigInt(s)));
      }
      case 'checked_shr': {
        const s = Number(argInt(0));
        if (s < 0 || s >= bounds.bits) return optInt(null);
        return optInt(wrap(v >> BigInt(s)));
      }
      case 'saturating_add': {
        const r = v + argInt(0);
        return makeValue(inner.type, r > bounds.max ? bounds.max : r < bounds.min ? bounds.min : r);
      }
      case 'saturating_sub': {
        const r = v - argInt(0);
        return makeValue(inner.type, r > bounds.max ? bounds.max : r < bounds.min ? bounds.min : r);
      }
      case 'saturating_mul': {
        const r = v * argInt(0);
        return makeValue(inner.type, r > bounds.max ? bounds.max : r < bounds.min ? bounds.min : r);
      }
      case 'saturating_div': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
        if (bounds.signed && v === bounds.min && d === -1n) return makeValue(inner.type, bounds.max);
        return makeValue(inner.type, v / d);
      }
      case 'saturating_neg': {
        const r = -v;
        return makeValue(inner.type, r > bounds.max ? bounds.max : r < bounds.min ? bounds.min : r);
      }
      case 'saturating_abs': {
        const r = v < 0n ? -v : v;
        return makeValue(inner.type, r > bounds.max ? bounds.max : r);
      }
      case 'saturating_pow': {
        const exp = argInt(0);
        const r = v ** exp;
        return makeValue(inner.type, r > bounds.max ? bounds.max : r < bounds.min ? bounds.min : r);
      }
      case 'wrapping_add':
        return makeValue(inner.type, wrap(v + argInt(0)));
      case 'wrapping_sub':
        return makeValue(inner.type, wrap(v - argInt(0)));
      case 'wrapping_mul':
        return makeValue(inner.type, wrap(v * argInt(0)));
      case 'wrapping_div': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
        return makeValue(inner.type, wrap(v / d));
      }
      case 'wrapping_rem': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to calculate the remainder with a divisor of zero', loc);
        return makeValue(inner.type, wrap(v % d));
      }
      case 'wrapping_neg':
        return makeValue(inner.type, wrap(-v));
      case 'wrapping_abs':
        return makeValue(inner.type, wrap(v < 0n ? -v : v));
      case 'wrapping_pow':
        return makeValue(inner.type, wrap(v ** argInt(0)));
      case 'wrapping_shl':
        return makeValue(inner.type, wrap(v << BigInt(Number(argInt(0)) % bounds.bits)));
      case 'wrapping_shr':
        return makeValue(inner.type, wrap(v >> BigInt(Number(argInt(0)) % bounds.bits)));
      case 'overflowing_add': {
        const r = v + argInt(0);
        return tupleOverflow(r, !inBounds(r));
      }
      case 'overflowing_sub': {
        const r = v - argInt(0);
        return tupleOverflow(r, !inBounds(r));
      }
      case 'overflowing_mul': {
        const r = v * argInt(0);
        return tupleOverflow(r, !inBounds(r));
      }
      case 'overflowing_neg': {
        const r = -v;
        return tupleOverflow(r, !inBounds(r));
      }
      case 'div_euclid': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
        let q = v / d;
        const r = v % d;
        if (r < 0n) q += d > 0n ? -1n : 1n;
        return makeValue(inner.type, checkIntBounds(typeName, q, loc));
      }
      case 'rem_euclid': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
        const absD = d < 0n ? -d : d;
        let r = v % absD;
        if (r < 0n) r += absD;
        return makeValue(inner.type, r);
      }
      case 'div_ceil': {
        const d = argInt(0);
        if (d === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
        let q = v / d;
        const r = v % d;
        if (r !== 0n && (r > 0n) === (d > 0n)) q += 1n;
        return makeValue(inner.type, checkIntBounds(typeName, q, loc));
      }
      case 'next_multiple_of': {
        const rhs = argInt(0);
        if (rhs === 0n) throw new RustError('Panic', 'zero divisor in next_multiple_of', loc);
        const r = ((v % rhs) + rhs) % rhs;
        const ans = r === 0n ? v : v + (rhs - r);
        return makeValue(inner.type, checkIntBounds(typeName, ans, loc));
      }
      case 'is_multiple_of': {
        const rhs = argInt(0);
        return makeValue(primitiveType('bool'), rhs === 0n ? v === 0n : v % rhs === 0n);
      }
      case 'midpoint':
        return makeValue(inner.type, (v + argInt(0)) >> 1n);
      case 'count_ones': {
        const u = toUnsignedBits(v, bounds.bits);
        let count = 0n;
        for (const ch of u.toString(2)) if (ch === '1') count += 1n;
        return makeValue(primitiveType('u32'), count);
      }
      case 'count_zeros': {
        const u = toUnsignedBits(v, bounds.bits);
        let ones = 0;
        for (const ch of u.toString(2)) if (ch === '1') ones += 1;
        return makeValue(primitiveType('u32'), BigInt(bounds.bits - ones));
      }
      case 'leading_zeros': {
        const u = toUnsignedBits(v, bounds.bits);
        if (u === 0n) return makeValue(primitiveType('u32'), BigInt(bounds.bits));
        return makeValue(primitiveType('u32'), BigInt(bounds.bits - u.toString(2).length));
      }
      case 'leading_ones': {
        const inv = toUnsignedBits(~v, bounds.bits);
        if (inv === 0n) return makeValue(primitiveType('u32'), BigInt(bounds.bits));
        return makeValue(primitiveType('u32'), BigInt(bounds.bits - inv.toString(2).length));
      }
      case 'trailing_zeros': {
        const u = toUnsignedBits(v, bounds.bits);
        if (u === 0n) return makeValue(primitiveType('u32'), BigInt(bounds.bits));
        const bin = u.toString(2);
        let tz = 0n;
        for (let i = bin.length - 1; i >= 0 && bin[i] === '0'; i--) tz += 1n;
        return makeValue(primitiveType('u32'), tz);
      }
      case 'trailing_ones': {
        const u = toUnsignedBits(v, bounds.bits);
        const bin = u.toString(2).padStart(bounds.bits, '0');
        let to = 0n;
        for (let i = bin.length - 1; i >= 0 && bin[i] === '1'; i--) to += 1n;
        return makeValue(primitiveType('u32'), to);
      }
      case 'rotate_left': {
        const n = BigInt(Number(argInt(0)) % bounds.bits);
        const u = toUnsignedBits(v, bounds.bits);
        const mask = bigIntMask(bounds.bits);
        const rot = n === 0n ? u : ((u << n) | (u >> (BigInt(bounds.bits) - n))) & mask;
        return makeValue(inner.type, fromSignedOrUnsigned(rot, bounds));
      }
      case 'rotate_right': {
        const n = BigInt(Number(argInt(0)) % bounds.bits);
        const u = toUnsignedBits(v, bounds.bits);
        const mask = bigIntMask(bounds.bits);
        const rot = n === 0n ? u : ((u >> n) | (u << (BigInt(bounds.bits) - n))) & mask;
        return makeValue(inner.type, fromSignedOrUnsigned(rot, bounds));
      }
      case 'swap_bytes': {
        const bytes = bigIntToBytes(v, bounds.bits, true).reverse();
        return makeValue(inner.type, bytesToBigInt(bytes, bounds, true));
      }
      case 'reverse_bits': {
        const bin = toUnsignedBits(v, bounds.bits).toString(2).padStart(bounds.bits, '0').split('').reverse().join('');
        return makeValue(inner.type, fromSignedOrUnsigned(BigInt(`0b${bin}`), bounds));
      }
      case 'to_be':
        return makeValue(inner.type, bytesToBigInt(bigIntToBytes(v, bounds.bits, true), bounds, false));
      case 'to_le':
      case 'from_le':
        return inner;
      case 'from_be':
        return makeValue(inner.type, bytesToBigInt(bigIntToBytes(v, bounds.bits, false), bounds, true));
      case 'to_be_bytes':
        return makeByteVec(bigIntToBytes(v, bounds.bits, true));
      case 'to_le_bytes':
      case 'to_ne_bytes':
        return makeByteVec(bigIntToBytes(v, bounds.bits, false));
      case 'min':
        return compareRustValues(inner, args[0], loc) <= 0 ? inner : unwrapRefVal(args[0]);
      case 'max':
        return compareRustValues(inner, args[0], loc) >= 0 ? inner : unwrapRefVal(args[0]);
      case 'clamp': {
        const lo = unwrapRefVal(args[0]);
        const hi = unwrapRefVal(args[1]);
        if (compareRustValues(inner, lo, loc) < 0) return lo;
        if (compareRustValues(inner, hi, loc) > 0) return hi;
        return inner;
      }
      case 'cmp':
        return makeOrdering(compareRustValues(inner, args[0], loc), makeValue);
      case 'partial_cmp':
        return makeValue(optionType({ kind: 'enum', name: 'Ordering', typeArgs: [] }), makeOrdering(compareRustValues(inner, args[0], loc), makeValue));
      case 'clone':
        return inner;
      default:
        return null;
    }
  }

  function evalFloatMethod(inner, method, args, loc) {
    const typeName = inner.type.name;
    const is32 = typeName === 'f32';
    const wrapFloat = (n) => makeValue(inner.type, is32 ? Math.fround(n) : n);
    const x = inner.value;
    const argF = (idx = 0) => Number(unwrapRefVal(args[idx]).value);

    switch (method) {
      case 'floor': return wrapFloat(Math.floor(x));
      case 'ceil': return wrapFloat(Math.ceil(x));
      case 'round': return wrapFloat(x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5));
      case 'round_ties_even': return wrapFloat(Math.round(x));
      case 'trunc': return wrapFloat(Math.trunc(x));
      case 'fract': return wrapFloat(x - Math.trunc(x));
      case 'abs': return wrapFloat(Math.abs(x));
      case 'signum': return wrapFloat(Number.isNaN(x) ? NaN : x < 0 || Object.is(x, -0) ? -1 : 1);
      case 'copysign': {
        const y = argF(0);
        const negY = y < 0 || Object.is(y, -0);
        return wrapFloat(negY ? -Math.abs(x) : Math.abs(x));
      }
      case 'mul_add': return wrapFloat(x * argF(0) + argF(1));
      case 'div_euclid': {
        const b = argF(0);
        const q = Math.trunc(x / b);
        const r = x % b;
        return wrapFloat(r < 0 ? (b > 0 ? q - 1 : q + 1) : q);
      }
      case 'rem_euclid': {
        const b = Math.abs(argF(0));
        const r = x % b;
        return wrapFloat(r < 0 ? r + b : r);
      }
      case 'powi': return wrapFloat(Math.pow(x, Number(unwrapRefVal(args[0]).value)));
      case 'powf': return wrapFloat(Math.pow(x, argF(0)));
      case 'sqrt': return wrapFloat(Math.sqrt(x));
      case 'cbrt': return wrapFloat(Math.cbrt(x));
      case 'exp': return wrapFloat(Math.exp(x));
      case 'exp2': return wrapFloat(Math.pow(2, x));
      case 'exp_m1': return wrapFloat(Math.expm1(x));
      case 'ln': return wrapFloat(Math.log(x));
      case 'log': return wrapFloat(Math.log(x) / Math.log(argF(0)));
      case 'log2': return wrapFloat(Math.log2(x));
      case 'log10': return wrapFloat(Math.log10(x));
      case 'ln_1p': return wrapFloat(Math.log1p(x));
      case 'hypot': return wrapFloat(Math.hypot(x, argF(0)));
      case 'sin': return wrapFloat(Math.sin(x));
      case 'cos': return wrapFloat(Math.cos(x));
      case 'tan': return wrapFloat(Math.tan(x));
      case 'asin': return wrapFloat(Math.asin(x));
      case 'acos': return wrapFloat(Math.acos(x));
      case 'atan': return wrapFloat(Math.atan(x));
      case 'atan2': return wrapFloat(Math.atan2(x, argF(0)));
      case 'sin_cos':
        return makeValue(tupleType([inner.type, inner.type]), [wrapFloat(Math.sin(x)), wrapFloat(Math.cos(x))]);
      case 'sinh': return wrapFloat(Math.sinh(x));
      case 'cosh': return wrapFloat(Math.cosh(x));
      case 'tanh': return wrapFloat(Math.tanh(x));
      case 'asinh': return wrapFloat(Math.asinh(x));
      case 'acosh': return wrapFloat(Math.acosh(x));
      case 'atanh': return wrapFloat(Math.atanh(x));
      case 'to_degrees': return wrapFloat((x * 180) / Math.PI);
      case 'to_radians': return wrapFloat((x * Math.PI) / 180);
      case 'recip': return wrapFloat(1 / x);
      case 'min':
      case 'minimum': {
        const y = argF(0);
        if (Number.isNaN(x)) return wrapFloat(y);
        if (Number.isNaN(y)) return wrapFloat(x);
        return wrapFloat(Math.min(x, y));
      }
      case 'max':
      case 'maximum': {
        const y = argF(0);
        if (Number.isNaN(x)) return wrapFloat(y);
        if (Number.isNaN(y)) return wrapFloat(x);
        return wrapFloat(Math.max(x, y));
      }
      case 'clamp': {
        const lo = argF(0);
        const hi = argF(1);
        return wrapFloat(Math.min(hi, Math.max(lo, x)));
      }
      case 'midpoint': return wrapFloat((x + argF(0)) / 2);
      case 'is_nan': return makeValue(primitiveType('bool'), Number.isNaN(x));
      case 'is_infinite': return makeValue(primitiveType('bool'), !Number.isNaN(x) && !Number.isFinite(x));
      case 'is_finite': return makeValue(primitiveType('bool'), Number.isFinite(x));
      case 'is_normal': return makeValue(primitiveType('bool'), Number.isFinite(x) && x !== 0);
      case 'is_subnormal': return makeValue(primitiveType('bool'), false);
      case 'is_sign_positive': return makeValue(primitiveType('bool'), !Object.is(x, -0) && !(x < 0));
      case 'is_sign_negative': return makeValue(primitiveType('bool'), Object.is(x, -0) || x < 0);
      case 'to_bits':
        return is32
          ? makeValue(primitiveType('u32'), f32Bits(x))
          : makeValue(primitiveType('u64'), f64Bits(x));
      case 'to_be_bytes':
        return makeByteVec(bigIntToBytes(is32 ? f32Bits(x) : f64Bits(x), is32 ? 32 : 64, true));
      case 'to_le_bytes':
      case 'to_ne_bytes':
        return makeByteVec(bigIntToBytes(is32 ? f32Bits(x) : f64Bits(x), is32 ? 32 : 64, false));
      case 'total_cmp': {
        const y = argF(0);
        if (x === y) return makeOrdering(0, makeValue);
        return makeOrdering(x < y ? -1 : 1, makeValue);
      }
      case 'clone':
        return inner;
      default:
        return null;
    }
  }

  function evalCharOrBoolMethod(inner, method, args, loc) {
    if (inner.type.name === 'bool') {
      if (method === 'then') {
        if (!inner.value) return makeValue(optionType(unknownType()), null);
        const res = invokeCallable(args[0], [], [], loc);
        if (res && typeof res.then === 'function') {
          return res.then((v) => makeValue(optionType(v.type), v));
        }
        return makeValue(optionType(res.type), res);
      }
      if (method === 'then_some') {
        return inner.value ? makeValue(optionType(args[0].type), args[0]) : makeValue(optionType(args[0].type), null);
      }
      return null;
    }

    const ch = String(inner.value);
    const cp = ch.codePointAt(0);
    const isAscii = cp <= 0x7f;
    switch (method) {
      case 'is_alphabetic': return makeValue(primitiveType('bool'), /\p{L}/u.test(ch));
      case 'is_numeric': return makeValue(primitiveType('bool'), /\p{N}/u.test(ch));
      case 'is_alphanumeric': return makeValue(primitiveType('bool'), /[\p{L}\p{N}]/u.test(ch));
      case 'is_lowercase': return makeValue(primitiveType('bool'), /\p{Ll}/u.test(ch));
      case 'is_uppercase': return makeValue(primitiveType('bool'), /\p{Lu}/u.test(ch));
      case 'is_whitespace': return makeValue(primitiveType('bool'), /\s/u.test(ch));
      case 'is_control': return makeValue(primitiveType('bool'), /\p{Cc}/u.test(ch));
      case 'is_ascii': return makeValue(primitiveType('bool'), isAscii);
      case 'is_ascii_alphabetic': return makeValue(primitiveType('bool'), /^[A-Za-z]$/.test(ch));
      case 'is_ascii_uppercase': return makeValue(primitiveType('bool'), /^[A-Z]$/.test(ch));
      case 'is_ascii_lowercase': return makeValue(primitiveType('bool'), /^[a-z]$/.test(ch));
      case 'is_ascii_alphanumeric': return makeValue(primitiveType('bool'), /^[A-Za-z0-9]$/.test(ch));
      case 'is_ascii_digit': return makeValue(primitiveType('bool'), /^[0-9]$/.test(ch));
      case 'is_ascii_octdigit': return makeValue(primitiveType('bool'), /^[0-7]$/.test(ch));
      case 'is_ascii_hexdigit': return makeValue(primitiveType('bool'), /^[0-9A-Fa-f]$/.test(ch));
      case 'is_ascii_punctuation': return makeValue(primitiveType('bool'), /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/.test(ch));
      case 'is_ascii_graphic': return makeValue(primitiveType('bool'), cp >= 0x21 && cp <= 0x7e);
      case 'is_ascii_whitespace': return makeValue(primitiveType('bool'), ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f');
      case 'is_ascii_control': return makeValue(primitiveType('bool'), (cp >= 0 && cp <= 0x1f) || cp === 0x7f);
      case 'to_ascii_lowercase': return makeValue(primitiveType('char'), /^[A-Z]$/.test(ch) ? ch.toLowerCase() : ch);
      case 'to_ascii_uppercase': return makeValue(primitiveType('char'), /^[a-z]$/.test(ch) ? ch.toUpperCase() : ch);
      case 'eq_ignore_ascii_case': {
        const other = String(unwrapRefVal(args[0]).value);
        return makeValue(primitiveType('bool'), ch.toLowerCase() === other.toLowerCase());
      }
      case 'to_lowercase': return makeValue(primitiveType('String'), ch.toLowerCase());
      case 'to_uppercase': return makeValue(primitiveType('String'), ch.toUpperCase());
      case 'is_digit': {
        const radix = Number(unwrapRefVal(args[0]).value);
        const d = Number.parseInt(ch, radix);
        return makeValue(primitiveType('bool'), !Number.isNaN(d) && d < radix);
      }
      case 'to_digit': {
        const radix = Number(unwrapRefVal(args[0]).value);
        const d = Number.parseInt(ch, radix);
        return !Number.isNaN(d) && d < radix
          ? makeValue(optionType(primitiveType('u32')), makeValue(primitiveType('u32'), BigInt(d)))
          : makeValue(optionType(primitiveType('u32')), null);
      }
      case 'len_utf8': return makeValue(primitiveType('usize'), BigInt(new TextEncoder().encode(ch).length));
      case 'len_utf16': return makeValue(primitiveType('usize'), BigInt(ch.length));
      case 'escape_default':
      case 'escape_debug':
        return makeValue(primitiveType('String'), ch === '\n' ? '\\n' : ch === '\t' ? '\\t' : ch === '\r' ? '\\r' : ch === '\\' ? '\\\\' : ch);
      case 'escape_unicode':
        return makeValue(primitiveType('String'), `\\u{${cp.toString(16)}}`);
      default:
        return null;
    }
  }

  async function evalStrMethod(inner, method, args, loc) {
    const s = String(inner.value);
    const isOwned = inner.type.name === 'String';
    switch (method) {
      case 'as_mut_str':
        return makeValue(primitiveType('String'), s);
      case 'with_capacity':
      case 'capacity':
        return makeValue(primitiveType('usize'), BigInt(s.length));
      case 'clear':
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        inner.value = '';
        return makeValue(primitiveType('()'), undefined);
      case 'truncate': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const newLen = Number(unwrapRefVal(args[0]).value);
        const enc = new TextEncoder().encode(s);
        if (newLen < enc.length) inner.value = new TextDecoder().decode(enc.slice(0, newLen));
        return makeValue(primitiveType('()'), undefined);
      }
      case 'pop': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const cps = [...s];
        if (cps.length === 0) return makeValue(optionType(primitiveType('char')), null);
        const last = cps.pop();
        inner.value = cps.join('');
        return makeValue(optionType(primitiveType('char')), makeValue(primitiveType('char'), last));
      }
      case 'insert': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const idx = Number(unwrapRefVal(args[0]).value);
        const ch = String(unwrapRefVal(args[1]).value);
        const bytes = new TextEncoder().encode(s);
        const before = new TextDecoder().decode(bytes.slice(0, idx));
        const after = new TextDecoder().decode(bytes.slice(idx));
        inner.value = before + ch + after;
        return makeValue(primitiveType('()'), undefined);
      }
      case 'insert_str': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const idx = Number(unwrapRefVal(args[0]).value);
        const ins = String(unwrapRefVal(args[1]).value);
        const bytes = new TextEncoder().encode(s);
        const before = new TextDecoder().decode(bytes.slice(0, idx));
        const after = new TextDecoder().decode(bytes.slice(idx));
        inner.value = before + ins + after;
        return makeValue(primitiveType('()'), undefined);
      }
      case 'remove': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const idx = Number(unwrapRefVal(args[0]).value);
        const bytes = new TextEncoder().encode(s);
        const before = new TextDecoder().decode(bytes.slice(0, idx));
        const rest = [...new TextDecoder().decode(bytes.slice(idx))];
        const ch = rest.shift() || '';
        inner.value = before + rest.join('');
        return makeValue(primitiveType('char'), ch);
      }
      case 'retain': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const pred = args[0];
        let kept = '';
        for (const ch of s) {
          const ok = unwrapRefVal(await invokeCallable(pred, [makeValue(primitiveType('char'), ch)], [], loc));
          if (ok.value) kept += ch;
        }
        inner.value = kept;
        return makeValue(primitiveType('()'), undefined);
      }
      case 'split_off': {
        if (!isOwned) throw new RustError('CompileError', 'cannot mutate `&str`', loc);
        const at = Number(unwrapRefVal(args[0]).value);
        const bytes = new TextEncoder().encode(s);
        inner.value = new TextDecoder().decode(bytes.slice(0, at));
        return makeValue(primitiveType('String'), new TextDecoder().decode(bytes.slice(at)));
      }
      case 'trim_start':
        return makeValue(primitiveType('&str'), s.trimStart());
      case 'trim_end':
        return makeValue(primitiveType('&str'), s.trimEnd());
      case 'trim_matches': {
        const pat = String(unwrapRefVal(args[0]).value);
        const chars = new Set([...pat]);
        const arr = [...s];
        while (arr.length > 0 && chars.has(arr[0])) arr.shift();
        while (arr.length > 0 && chars.has(arr[arr.length - 1])) arr.pop();
        return makeValue(primitiveType('&str'), arr.join(''));
      }
      case 'trim_start_matches': {
        const pat = String(unwrapRefVal(args[0]).value);
        const chars = new Set([...pat]);
        const arr = [...s];
        while (arr.length > 0 && chars.has(arr[0])) arr.shift();
        return makeValue(primitiveType('&str'), arr.join(''));
      }
      case 'trim_end_matches': {
        const pat = String(unwrapRefVal(args[0]).value);
        const chars = new Set([...pat]);
        const arr = [...s];
        while (arr.length > 0 && chars.has(arr[arr.length - 1])) arr.pop();
        return makeValue(primitiveType('&str'), arr.join(''));
      }
      case 'strip_prefix': {
        const pat = String(unwrapRefVal(args[0]).value);
        return s.startsWith(pat)
          ? makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), s.slice(pat.length)))
          : makeValue(optionType(primitiveType('&str')), null);
      }
      case 'strip_suffix': {
        const pat = String(unwrapRefVal(args[0]).value);
        return s.endsWith(pat)
          ? makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), s.slice(0, s.length - pat.length)))
          : makeValue(optionType(primitiveType('&str')), null);
      }
      case 'find': {
        const pat = String(unwrapRefVal(args[0]).value);
        const idx = s.indexOf(pat);
        if (idx < 0) return makeValue(optionType(primitiveType('usize')), null);
        const byteIdx = new TextEncoder().encode(s.slice(0, idx)).length;
        return makeValue(optionType(primitiveType('usize')), makeValue(primitiveType('usize'), BigInt(byteIdx)));
      }
      case 'rfind': {
        const pat = String(unwrapRefVal(args[0]).value);
        const idx = s.lastIndexOf(pat);
        if (idx < 0) return makeValue(optionType(primitiveType('usize')), null);
        const byteIdx = new TextEncoder().encode(s.slice(0, idx)).length;
        return makeValue(optionType(primitiveType('usize')), makeValue(primitiveType('usize'), BigInt(byteIdx)));
      }
      case 'split_once': {
        const pat = String(unwrapRefVal(args[0]).value);
        const idx = s.indexOf(pat);
        if (idx < 0) return makeValue(optionType(tupleType([primitiveType('&str'), primitiveType('&str')])), null);
        const pair = makeValue(tupleType([primitiveType('&str'), primitiveType('&str')]), [
          makeValue(primitiveType('&str'), s.slice(0, idx)),
          makeValue(primitiveType('&str'), s.slice(idx + pat.length)),
        ]);
        return makeValue(optionType(pair.type), pair);
      }
      case 'rsplit_once': {
        const pat = String(unwrapRefVal(args[0]).value);
        const idx = s.lastIndexOf(pat);
        if (idx < 0) return makeValue(optionType(tupleType([primitiveType('&str'), primitiveType('&str')])), null);
        const pair = makeValue(tupleType([primitiveType('&str'), primitiveType('&str')]), [
          makeValue(primitiveType('&str'), s.slice(0, idx)),
          makeValue(primitiveType('&str'), s.slice(idx + pat.length)),
        ]);
        return makeValue(optionType(pair.type), pair);
      }
      case 'rsplit': {
        const pat = String(unwrapRefVal(args[0]).value);
        const parts = s.split(pat).reverse().map((p) => makeValue(primitiveType('&str'), p));
        return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), parts), loc);
      }
      case 'split_whitespace':
      case 'split_ascii_whitespace': {
        const parts = s.trim() === '' ? [] : s.trim().split(/\s+/).map((p) => makeValue(primitiveType('&str'), p));
        return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), parts), loc);
      }
      case 'splitn': {
        const n = Number(unwrapRefVal(args[0]).value);
        const pat = String(unwrapRefVal(args[1]).value);
        const parts = [];
        if (n > 0) {
          let rem = s;
          for (let k = 0; k < n - 1; k++) {
            const idx = rem.indexOf(pat);
            if (idx < 0) break;
            parts.push(makeValue(primitiveType('&str'), rem.slice(0, idx)));
            rem = rem.slice(idx + pat.length);
          }
          parts.push(makeValue(primitiveType('&str'), rem));
        }
        return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), parts), loc);
      }
      case 'matches': {
        const pat = String(unwrapRefVal(args[0]).value);
        const found = [];
        let pos = 0;
        while (pat.length > 0) {
          const idx = s.indexOf(pat, pos);
          if (idx < 0) break;
          found.push(makeValue(primitiveType('&str'), pat));
          pos = idx + pat.length;
        }
        return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), found), loc);
      }
      case 'replacen': {
        const from = String(unwrapRefVal(args[0]).value);
        const to = String(unwrapRefVal(args[1]).value);
        let count = Number(unwrapRefVal(args[2]).value);
        let res = s;
        let out = '';
        while (count > 0 && from.length > 0) {
          const idx = res.indexOf(from);
          if (idx < 0) break;
          out += res.slice(0, idx) + to;
          res = res.slice(idx + from.length);
          count--;
        }
        return makeValue(primitiveType('String'), out + res);
      }
      case 'repeat': {
        const n = Number(unwrapRefVal(args[0]).value);
        return makeValue(primitiveType('String'), s.repeat(Math.max(0, n)));
      }
      case 'split_at': {
        const mid = Number(unwrapRefVal(args[0]).value);
        const bytes = new TextEncoder().encode(s);
        if (mid < 0 || mid > bytes.length) throw new RustError('Panic', `byte index ${mid} is out of bounds`, loc);
        const dec = new TextDecoder();
        return makeValue(tupleType([primitiveType('&str'), primitiveType('&str')]), [
          makeValue(primitiveType('&str'), dec.decode(bytes.slice(0, mid))),
          makeValue(primitiveType('&str'), dec.decode(bytes.slice(mid))),
        ]);
      }
      case 'bytes': {
        const bytes = Array.from(new TextEncoder().encode(s), (b) => makeValue(primitiveType('u8'), BigInt(b)));
        return makeIteratorFromValue(makeValue(vecType(primitiveType('u8')), bytes), loc);
      }
      case 'char_indices': {
        const enc = new TextEncoder();
        let byteOffset = 0;
        const pairs = [...s].map((ch) => {
          const curOffset = byteOffset;
          byteOffset += enc.encode(ch).length;
          return makeValue(tupleType([primitiveType('usize'), primitiveType('char')]), [
            makeValue(primitiveType('usize'), BigInt(curOffset)),
            makeValue(primitiveType('char'), ch),
          ]);
        });
        return makeIteratorFromValue(makeValue(vecType(tupleType([primitiveType('usize'), primitiveType('char')])), pairs), loc);
      }
      case 'to_ascii_lowercase':
        return makeValue(primitiveType('String'), s.replace(/[A-Z]/g, (c) => c.toLowerCase()));
      case 'to_ascii_uppercase':
        return makeValue(primitiveType('String'), s.replace(/[a-z]/g, (c) => c.toUpperCase()));
      case 'eq_ignore_ascii_case':
        return makeValue(primitiveType('bool'), s.toLowerCase() === String(unwrapRefVal(args[0]).value).toLowerCase());
      case 'is_ascii':
        return makeValue(primitiveType('bool'), /^[\x00-\x7f]*$/.test(s));
      case 'is_char_boundary': {
        const idx = Number(unwrapRefVal(args[0]).value);
        const bytes = new TextEncoder().encode(s);
        return makeValue(primitiveType('bool'), idx >= 0 && idx <= bytes.length && (idx === bytes.length || (bytes[idx] & 0xc0) !== 0x80));
      }
      case 'escape_default':
      case 'escape_debug':
        return makeValue(primitiveType('String'), JSON.stringify(s).slice(1, -1));
      case 'as_ptr': {
        const byteVals = Array.from(new TextEncoder().encode(s), (b) => makeValue(primitiveType('u8'), BigInt(b)));
        return makeBufferPtr(byteVals, primitiveType('u8'), false, 0, null, 1n);
      }
      case 'reserve':
      case 'reserve_exact':
      case 'shrink_to_fit':
      case 'shrink_to':
        return makeValue(primitiveType('()'), undefined);
      default:
        return null;
    }
  }

  async function evalVecOrSliceMethod(inner, method, args, loc) {
    const arr = inner.value;
    switch (method) {
      case 'capacity':
        return makeValue(primitiveType('usize'), BigInt(arr.length));
      case 'reserve':
      case 'reserve_exact':
      case 'shrink_to_fit':
      case 'shrink_to':
        return makeValue(primitiveType('()'), undefined);
      case 'as_slice':
      case 'as_mut_slice':
        return makeValue(sliceType(inner.type.element), arr);
      case 'as_ptr':
      case 'as_mut_ptr':
        return makeBufferPtr(arr, inner.type.element, method === 'as_mut_ptr', 0);
      case 'to_vec':
        return makeValue(vecType(inner.type.element), arr.map((el) => cloneRustValue(el, loc)));
      case 'swap_remove': {
        const idx = Number(unwrapRefVal(args[0]).value);
        const val = arr[idx];
        arr[idx] = arr[arr.length - 1];
        arr.pop();
        return val;
      }
      case 'truncate': {
        const len = Number(unwrapRefVal(args[0]).value);
        if (len < arr.length) arr.length = len;
        return makeValue(primitiveType('()'), undefined);
      }
      case 'resize': {
        const newLen = Number(unwrapRefVal(args[0]).value);
        const val = args[1];
        if (newLen < arr.length) arr.length = newLen;
        while (arr.length < newLen) arr.push(cloneRustValue(val, loc));
        if (inner.type.element.kind === 'unknown') inner.type = vecType(val.type);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'resize_with': {
        const newLen = Number(unwrapRefVal(args[0]).value);
        const f = args[1];
        if (newLen < arr.length) arr.length = newLen;
        while (arr.length < newLen) arr.push(await invokeCallable(f, [], [], loc));
        return makeValue(primitiveType('()'), undefined);
      }
      case 'append': {
        const other = unwrapRefVal(args[0]).value;
        arr.push(...other.splice(0, other.length));
        return makeValue(primitiveType('()'), undefined);
      }
      case 'extend': {
        const it = makeIteratorFromValue(args[0], loc);
        const items = await drainIterator(it);
        arr.push(...items);
        if (inner.type.element.kind === 'unknown' && items[0]) inner.type = vecType(items[0].type);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'extend_from_slice': {
        const sl = unwrapRefVal(args[0]).value;
        for (const el of sl) arr.push(cloneRustValue(el, loc));
        return makeValue(primitiveType('()'), undefined);
      }
      case 'retain': {
        const pred = args[0];
        const kept = [];
        for (const el of arr) {
          const ref = makeValue(refType(el.type, false), { get: () => el });
          const ok = unwrapRefVal(await invokeCallable(pred, [ref], [], loc));
          if (ok.value) kept.push(el);
        }
        arr.splice(0, arr.length, ...kept);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'dedup': {
        const out = [];
        for (const el of arr) {
          if (out.length === 0 || !deepEqual(out[out.length - 1], el)) out.push(el);
        }
        arr.splice(0, arr.length, ...out);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'drain': {
        const r = unwrapRefVal(args[0]);
        const start = r.value?.start ? Number(r.value.start.value) : 0;
        const end = r.value?.end ? Number(r.value.end.value) + (r.type.inclusive ? 1 : 0) : arr.length;
        const removed = arr.splice(start, Math.max(0, end - start));
        return makeIteratorFromValue(makeValue(vecType(inner.type.element), removed), loc);
      }
      case 'split_off': {
        const at = Number(unwrapRefVal(args[0]).value);
        const tail = arr.splice(at, arr.length - at);
        return makeValue(vecType(inner.type.element), tail);
      }
      case 'split_first':
        if (arr.length === 0) return makeValue(optionType(unknownType()), null);
        return makeValue(optionType(unknownType()), makeValue(tupleType([inner.type.element, sliceType(inner.type.element)]), [arr[0], makeValue(sliceType(inner.type.element), arr.slice(1))]));
      case 'split_last':
        if (arr.length === 0) return makeValue(optionType(unknownType()), null);
        return makeValue(optionType(unknownType()), makeValue(tupleType([inner.type.element, sliceType(inner.type.element)]), [arr[arr.length - 1], makeValue(sliceType(inner.type.element), arr.slice(0, -1))]));
      case 'split_at': {
        const mid = Number(unwrapRefVal(args[0]).value);
        return makeValue(tupleType([sliceType(inner.type.element), sliceType(inner.type.element)]), [
          makeValue(sliceType(inner.type.element), arr.slice(0, mid)),
          makeValue(sliceType(inner.type.element), arr.slice(mid)),
        ]);
      }
      case 'swap': {
        const a = Number(unwrapRefVal(args[0]).value);
        const b = Number(unwrapRefVal(args[1]).value);
        const tmp = arr[a];
        arr[a] = arr[b];
        arr[b] = tmp;
        return makeValue(primitiveType('()'), undefined);
      }
      case 'rotate_left': {
        const mid = arr.length === 0 ? 0 : Number(unwrapRefVal(args[0]).value) % arr.length;
        const head = arr.splice(0, mid);
        arr.push(...head);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'rotate_right': {
        const mid = arr.length === 0 ? 0 : Number(unwrapRefVal(args[0]).value) % arr.length;
        const tail = arr.splice(arr.length - mid, mid);
        arr.unshift(...tail);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'fill': {
        const val = args[0];
        for (let i = 0; i < arr.length; i++) arr[i] = cloneRustValue(val, loc);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'fill_with': {
        const f = args[0];
        for (let i = 0; i < arr.length; i++) arr[i] = await invokeCallable(f, [], [], loc);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'copy_from_slice':
      case 'clone_from_slice': {
        const src = unwrapRefVal(args[0]).value;
        for (let i = 0; i < arr.length && i < src.length; i++) arr[i] = cloneRustValue(src[i], loc);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'windows': {
        const size = Number(unwrapRefVal(args[0]).value);
        const wins = [];
        for (let i = 0; i + size <= arr.length; i++) {
          wins.push(makeValue(sliceType(inner.type.element), arr.slice(i, i + size)));
        }
        return makeIteratorFromValue(makeValue(vecType(sliceType(inner.type.element)), wins), loc);
      }
      case 'chunks':
      case 'chunks_exact': {
        const size = Number(unwrapRefVal(args[0]).value);
        const chunks = [];
        for (let i = 0; i < arr.length; i += size) {
          const sl = arr.slice(i, i + size);
          if (method === 'chunks_exact' && sl.length < size) break;
          chunks.push(makeValue(sliceType(inner.type.element), sl));
        }
        return makeIteratorFromValue(makeValue(vecType(sliceType(inner.type.element)), chunks), loc);
      }
      case 'rchunks': {
        const size = Number(unwrapRefVal(args[0]).value);
        const chunks = [];
        for (let end = arr.length; end > 0; end -= size) {
          chunks.push(makeValue(sliceType(inner.type.element), arr.slice(Math.max(0, end - size), end)));
        }
        return makeIteratorFromValue(makeValue(vecType(sliceType(inner.type.element)), chunks), loc);
      }
      case 'binary_search': {
        const target = unwrapRefVal(args[0]);
        let lo = 0;
        let hi = arr.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          const cmp = compareRustValues(arr[mid], target, loc);
          if (cmp < 0) lo = mid + 1;
          else if (cmp > 0) hi = mid;
          else return makeValue(resultType(primitiveType('usize'), primitiveType('usize')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(mid)) });
        }
        return makeValue(resultType(primitiveType('usize'), primitiveType('usize')), { ok: false, val: makeValue(primitiveType('usize'), BigInt(lo)) });
      }
      case 'partition_point': {
        const pred = args[0];
        let lo = 0;
        let hi = arr.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          const ref = makeValue(refType(arr[mid].type, false), { get: () => arr[mid] });
          const ok = unwrapRefVal(await invokeCallable(pred, [ref], [], loc)).value;
          if (ok) lo = mid + 1;
          else hi = mid;
        }
        return makeValue(primitiveType('usize'), BigInt(lo));
      }
      case 'sort_unstable':
        arr.sort((a, b) => compareRustValues(a, b, loc));
        return makeValue(primitiveType('()'), undefined);
      case 'sort_by':
      case 'sort_unstable_by': {
        const cmpFn = args[0];
        const decorated = [...arr];
        // Async insertion sort for exact async closure invocation support
        for (let i = 1; i < decorated.length; i++) {
          let j = i;
          while (j > 0) {
            const r1 = makeValue(refType(decorated[j - 1].type, false), { get: () => decorated[j - 1] });
            const r2 = makeValue(refType(decorated[j].type, false), { get: () => decorated[j] });
            const ord = unwrapRefVal(await invokeCallable(cmpFn, [r1, r2], [], loc));
            if (ord.value?.variant === 'Greater') {
              const t = decorated[j - 1];
              decorated[j - 1] = decorated[j];
              decorated[j] = t;
              j--;
            } else break;
          }
        }
        arr.splice(0, arr.length, ...decorated);
        return makeValue(primitiveType('()'), undefined);
      }
      case 'sort_by_key':
      case 'sort_unstable_by_key': {
        const keyFn = args[0];
        const pairs = [];
        for (const el of arr) {
          const ref = makeValue(refType(el.type, false), { get: () => el });
          pairs.push({ el, key: await invokeCallable(keyFn, [ref], [], loc) });
        }
        pairs.sort((a, b) => compareRustValues(a.key, b.key, loc));
        arr.splice(0, arr.length, ...pairs.map((p) => p.el));
        return makeValue(primitiveType('()'), undefined);
      }
      case 'is_sorted': {
        for (let i = 1; i < arr.length; i++) {
          if (compareRustValues(arr[i - 1], arr[i], loc) > 0) return makeValue(primitiveType('bool'), false);
        }
        return makeValue(primitiveType('bool'), true);
      }
      case 'starts_with': {
        const needle = unwrapRefVal(args[0]).value;
        if (needle.length > arr.length) return makeValue(primitiveType('bool'), false);
        for (let i = 0; i < needle.length; i++) {
          if (!deepEqual(arr[i], needle[i])) return makeValue(primitiveType('bool'), false);
        }
        return makeValue(primitiveType('bool'), true);
      }
      case 'ends_with': {
        const needle = unwrapRefVal(args[0]).value;
        if (needle.length > arr.length) return makeValue(primitiveType('bool'), false);
        const offset = arr.length - needle.length;
        for (let i = 0; i < needle.length; i++) {
          if (!deepEqual(arr[offset + i], needle[i])) return makeValue(primitiveType('bool'), false);
        }
        return makeValue(primitiveType('bool'), true);
      }
      case 'repeat': {
        const n = Number(unwrapRefVal(args[0]).value);
        const res = [];
        for (let k = 0; k < n; k++) {
          for (const el of arr) res.push(cloneRustValue(el, loc));
        }
        return makeValue(vecType(inner.type.element), res);
      }
      case 'concat': {
        const flat = [];
        for (const sub of arr) {
          for (const el of unwrapRefVal(sub).value || []) flat.push(el);
        }
        return makeValue(vecType(inner.type.element.element || unknownType()), flat);
      }
      default:
        return null;
    }
  }

  async function evalOptionOrResultMethod(inner, method, args, loc) {
    if (inner.type.kind === 'option') {
      switch (method) {
        case 'is_some_and':
          if (inner.value === null) return makeValue(primitiveType('bool'), false);
          return makeValue(primitiveType('bool'), Boolean(unwrapRefVal(await invokeCallable(args[0], [inner.value], [], loc)).value));
        case 'is_none_or':
          if (inner.value === null) return makeValue(primitiveType('bool'), true);
          return makeValue(primitiveType('bool'), Boolean(unwrapRefVal(await invokeCallable(args[0], [inner.value], [], loc)).value));
        case 'unwrap_or_default':
          return inner.value !== null ? inner.value : makeValue(inner.type.inner, defaultJsForType(inner.type.inner));
        case 'map_or':
          return inner.value === null ? args[0] : await invokeCallable(args[1], [inner.value], [], loc);
        case 'map_or_else':
          return inner.value === null
            ? await invokeCallable(args[0], [], [], loc)
            : await invokeCallable(args[1], [inner.value], [], loc);
        case 'ok_or_else':
          return inner.value !== null
            ? makeValue(resultType(inner.type.inner, unknownType()), { ok: true, val: inner.value })
            : makeValue(resultType(inner.type.inner, unknownType()), { ok: false, val: await invokeCallable(args[0], [], [], loc) });
        case 'filter': {
          if (inner.value === null) return inner;
          const ref = makeValue(refType(inner.value.type, false), { get: () => inner.value });
          const ok = unwrapRefVal(await invokeCallable(args[0], [ref], [], loc)).value;
          return ok ? inner : makeValue(inner.type, null);
        }
        case 'or':
          return inner.value !== null ? inner : args[0];
        case 'or_else':
          return inner.value !== null ? inner : await invokeCallable(args[0], [], [], loc);
        case 'and':
          return inner.value !== null ? args[0] : inner;
        case 'xor': {
          const b = unwrapRefVal(args[0]);
          if (inner.value !== null && b.value === null) return inner;
          if (inner.value === null && b.value !== null) return b;
          return makeValue(inner.type, null);
        }
        case 'inspect':
          if (inner.value !== null) {
            const ref = makeValue(refType(inner.value.type, false), { get: () => inner.value });
            await invokeCallable(args[0], [ref], [], loc);
          }
          return inner;
        case 'insert':
          inner.value = args[0];
          inner.type = optionType(args[0].type);
          return inner.value;
        case 'get_or_insert':
          if (inner.value === null) inner.value = args[0];
          return inner.value;
        case 'get_or_insert_with':
          if (inner.value === null) inner.value = await invokeCallable(args[0], [], [], loc);
          return inner.value;
        case 'replace': {
          const prev = inner.value;
          inner.value = args[0];
          return makeValue(inner.type, prev);
        }
        case 'contains':
          return makeValue(primitiveType('bool'), inner.value !== null && deepEqual(inner.value, args[0]));
        case 'zip': {
          const b = unwrapRefVal(args[0]);
          if (inner.value === null || b.value === null) return makeValue(optionType(unknownType()), null);
          const pair = makeValue(tupleType([inner.value.type, b.value.type]), [inner.value, b.value]);
          return makeValue(optionType(pair.type), pair);
        }
        case 'unzip': {
          if (inner.value === null) {
            return makeValue(tupleType([optionType(unknownType()), optionType(unknownType())]), [
              makeValue(optionType(unknownType()), null),
              makeValue(optionType(unknownType()), null),
            ]);
          }
          const [a, b] = inner.value.value;
          return makeValue(tupleType([optionType(a.type), optionType(b.type)]), [
            makeValue(optionType(a.type), a),
            makeValue(optionType(b.type), b),
          ]);
        }
        case 'copied':
        case 'cloned':
          return inner.value === null ? inner : makeValue(optionType(unwrapRefVal(inner.value).type), cloneRustValue(inner.value, loc));
        case 'flatten':
          return inner.value === null ? inner : inner.value;
        case 'transpose': {
          if (inner.value === null) return makeValue(resultType(optionType(unknownType()), unknownType()), { ok: true, val: makeValue(optionType(unknownType()), null) });
          const res = unwrapRefVal(inner.value);
          return res.value.ok
            ? makeValue(resultType(optionType(res.value.val.type), res.type.err), { ok: true, val: makeValue(optionType(res.value.val.type), res.value.val) })
            : makeValue(resultType(optionType(unknownType()), res.value.val.type), { ok: false, val: res.value.val });
        }
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(makeValue(vecType(inner.type.inner), inner.value !== null ? [inner.value] : []), loc);
        case 'as_deref':
        case 'as_mut':
          return inner;
      }
    }

    if (inner.type.kind === 'result') {
      switch (method) {
        case 'is_ok_and':
          return inner.value.ok
            ? makeValue(primitiveType('bool'), Boolean(unwrapRefVal(await invokeCallable(args[0], [inner.value.val], [], loc)).value))
            : makeValue(primitiveType('bool'), false);
        case 'is_err_and':
          return !inner.value.ok
            ? makeValue(primitiveType('bool'), Boolean(unwrapRefVal(await invokeCallable(args[0], [inner.value.val], [], loc)).value))
            : makeValue(primitiveType('bool'), false);
        case 'expect_err':
          if (inner.value.ok) throw new RustError('Panic', `${unwrapRefVal(args[0]).value}: ${formatDebug(inner.value.val)}`, loc);
          return inner.value.val;
        case 'unwrap_or_default':
          return inner.value.ok ? inner.value.val : makeValue(inner.type.ok, defaultJsForType(inner.type.ok));
        case 'map_or':
          return inner.value.ok ? await invokeCallable(args[1], [inner.value.val], [], loc) : args[0];
        case 'map_or_else':
          return inner.value.ok
            ? await invokeCallable(args[1], [inner.value.val], [], loc)
            : await invokeCallable(args[0], [inner.value.val], [], loc);
        case 'and':
          return inner.value.ok ? args[0] : inner;
        case 'or':
          return inner.value.ok ? inner : args[0];
        case 'or_else':
          return inner.value.ok ? inner : await invokeCallable(args[0], [inner.value.val], [], loc);
        case 'inspect':
          if (inner.value.ok) {
            await invokeCallable(args[0], [makeValue(refType(inner.value.val.type, false), { get: () => inner.value.val })], [], loc);
          }
          return inner;
        case 'inspect_err':
          if (!inner.value.ok) {
            await invokeCallable(args[0], [makeValue(refType(inner.value.val.type, false), { get: () => inner.value.val })], [], loc);
          }
          return inner;
        case 'copied':
        case 'cloned':
          return inner.value.ok
            ? makeValue(inner.type, { ok: true, val: cloneRustValue(inner.value.val, loc) })
            : inner;
        case 'flatten':
          return inner.value.ok ? inner.value.val : inner;
        case 'transpose': {
          if (!inner.value.ok) return makeValue(optionType(inner.type), inner);
          const opt = unwrapRefVal(inner.value.val);
          return opt.value === null
            ? makeValue(optionType(unknownType()), null)
            : makeValue(optionType(resultType(opt.value.type, inner.type.err)), makeValue(resultType(opt.value.type, inner.type.err), { ok: true, val: opt.value }));
        }
        case 'as_ref':
        case 'as_mut':
        case 'as_deref':
          return inner;
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(makeValue(vecType(inner.type.ok), inner.value.ok ? [inner.value.val] : []), loc);
      }
    }
    return null;
  }

  function defaultJsForType(t) {
    if (!t || t.kind === 'primitive') {
      if (t?.name === 'bool') return false;
      if (t?.name === 'char') return '\0';
      if (t?.name === 'String' || t?.name === '&str') return '';
      if (isFloatType(t)) return 0;
      if (isIntType(t)) return 0n;
      return undefined;
    }
    if (t.kind === 'vec') return [];
    if (t.kind === 'option') return null;
    if (t.kind === 'hashmap' || t.kind === 'hashset' || t.kind === 'btree_map' || t.kind === 'btree_set') return new Map();
    return undefined;
  }

  async function evalIteratorAdapter(iter, method, args, turbofish, scope, loc) {
    switch (method) {
      case 'filter_map': {
        const fn = args[0];
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            while (true) {
              const item = await iter.value.next();
              if (item === null) return null;
              const opt = unwrapRefVal(await invokeCallable(fn, [item], [], loc));
              if (opt.value !== null) return opt.value;
            }
          },
        });
      }
      case 'flat_map': {
        const fn = args[0];
        let subIter = null;
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            while (true) {
              if (subIter) {
                const v = await subIter.value.next();
                if (v !== null) return v;
                subIter = null;
              }
              const outer = await iter.value.next();
              if (outer === null) return null;
              const produced = await invokeCallable(fn, [outer], [], loc);
              subIter = makeIteratorFromValue(produced, loc);
            }
          },
        });
      }
      case 'flatten': {
        let subIter = null;
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            while (true) {
              if (subIter) {
                const v = await subIter.value.next();
                if (v !== null) return v;
                subIter = null;
              }
              const outer = await iter.value.next();
              if (outer === null) return null;
              subIter = makeIteratorFromValue(outer, loc);
            }
          },
        });
      }
      case 'take_while': {
        const pred = args[0];
        let done = false;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (done) return null;
            const item = await iter.value.next();
            if (item === null) return null;
            const ref = makeValue(refType(item.type, false), { get: () => item });
            if (!unwrapRefVal(await invokeCallable(pred, [ref], [], loc)).value) {
              done = true;
              return null;
            }
            return item;
          },
        });
      }
      case 'skip_while': {
        const pred = args[0];
        let skipping = true;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            while (true) {
              const item = await iter.value.next();
              if (item === null) return null;
              if (!skipping) return item;
              const ref = makeValue(refType(item.type, false), { get: () => item });
              if (!unwrapRefVal(await invokeCallable(pred, [ref], [], loc)).value) {
                skipping = false;
                return item;
              }
            }
          },
        });
      }
      case 'map_while': {
        const pred = args[0];
        let done = false;
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            if (done) return null;
            const item = await iter.value.next();
            if (item === null) return null;
            const opt = unwrapRefVal(await invokeCallable(pred, [item], [], loc));
            if (opt.value === null) {
              done = true;
              return null;
            }
            return opt.value;
          },
        });
      }
      case 'step_by': {
        const step = Number(unwrapRefVal(args[0]).value);
        if (step <= 0) throw new RustError('Panic', 'step_by step must be > 0', loc);
        let first = true;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (first) {
              first = false;
              return await iter.value.next();
            }
            for (let i = 1; i < step; i++) {
              if ((await iter.value.next()) === null) return null;
            }
            return await iter.value.next();
          },
        });
      }
      case 'scan': {
        let state = args[0];
        const fn = args[1];
        const stateRef = makeValue(refType(state.type, true), {
          get: () => state,
          set: (v) => { state = v; },
        });
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            const item = await iter.value.next();
            if (item === null) return null;
            const opt = unwrapRefVal(await invokeCallable(fn, [stateRef, item], [], loc));
            return opt.value === null ? null : opt.value;
          },
        });
      }
      case 'intersperse': {
        const sep = args[0];
        let buffered = null;
        let emitSep = false;
        let started = false;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (emitSep && buffered !== null) {
              emitSep = false;
              return cloneRustValue(sep, loc);
            }
            if (buffered !== null) {
              const out = buffered;
              buffered = null;
              emitSep = true;
              return out;
            }
            const item = await iter.value.next();
            if (item === null) return null;
            if (!started) {
              started = true;
              return item;
            }
            buffered = item;
            return cloneRustValue(sep, loc);
          },
        });
      }
      case 'cycle': {
        const buf = [];
        let filling = true;
        let idx = 0;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (filling) {
              const item = await iter.value.next();
              if (item !== null) {
                buf.push(item);
                return item;
              }
              filling = false;
              if (buf.length === 0) return null;
            }
            const out = cloneRustValue(buf[idx], loc);
            idx = (idx + 1) % buf.length;
            return out;
          },
        });
      }
      case 'peekable': {
        let peeked = undefined;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (peeked !== undefined) {
              const out = peeked;
              peeked = undefined;
              return out;
            }
            return await iter.value.next();
          },
          peek: async () => {
            if (peeked === undefined) {
              peeked = await iter.value.next();
            }
            return peeked === null
              ? makeValue(optionType(iter.type.element), null)
              : makeValue(optionType(iter.type.element), peeked);
          },
        });
      }
      case 'peek':
        if (iter.value.peek) return await iter.value.peek();
        return makeValue(optionType(iter.type.element), null);
      case 'fuse':
      case 'by_ref':
        return iter;
      case 'find_map': {
        const fn = args[0];
        while (true) {
          const item = await iter.value.next();
          if (item === null) return makeValue(optionType(unknownType()), null);
          const opt = unwrapRefVal(await invokeCallable(fn, [item], [], loc));
          if (opt.value !== null) return opt;
        }
      }
      case 'rposition': {
        const pred = args[0];
        const items = await drainIterator(iter);
        for (let i = items.length - 1; i >= 0; i--) {
          const ref = makeValue(refType(items[i].type, false), { get: () => items[i] });
          if (unwrapRefVal(await invokeCallable(pred, [ref], [], loc)).value) {
            return makeValue(optionType(primitiveType('usize')), makeValue(primitiveType('usize'), BigInt(i)));
          }
        }
        return makeValue(optionType(primitiveType('usize')), null);
      }
      case 'partition': {
        const pred = args[0];
        const left = [];
        const right = [];
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          const ref = makeValue(refType(item.type, false), { get: () => item });
          if (unwrapRefVal(await invokeCallable(pred, [ref], [], loc)).value) left.push(item);
          else right.push(item);
        }
        const t = iter.type.element;
        return makeValue(tupleType([vecType(t), vecType(t)]), [
          makeValue(vecType(t), left),
          makeValue(vecType(t), right),
        ]);
      }
      case 'unzip': {
        const items = await drainIterator(iter);
        const a = [];
        const b = [];
        for (const pair of items) {
          const p = unwrapRefVal(pair);
          a.push(p.value[0]);
          b.push(p.value[1]);
        }
        return makeValue(tupleType([vecType(a[0]?.type || unknownType()), vecType(b[0]?.type || unknownType())]), [
          makeValue(vecType(a[0]?.type || unknownType()), a),
          makeValue(vecType(b[0]?.type || unknownType()), b),
        ]);
      }
      case 'max_by_key':
      case 'min_by_key': {
        const fn = args[0];
        const isMax = method === 'max_by_key';
        let best = null;
        let bestKey = null;
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          const ref = makeValue(refType(item.type, false), { get: () => item });
          const k = await invokeCallable(fn, [ref], [], loc);
          if (best === null || (isMax ? compareRustValues(k, bestKey, loc) > 0 : compareRustValues(k, bestKey, loc) < 0)) {
            best = item;
            bestKey = k;
          }
        }
        return makeValue(optionType(iter.type.element), best);
      }
      case 'is_sorted': {
        const items = await drainIterator(iter);
        for (let i = 1; i < items.length; i++) {
          if (compareRustValues(items[i - 1], items[i], loc) > 0) return makeValue(primitiveType('bool'), false);
        }
        return makeValue(primitiveType('bool'), true);
      }
      case 'size_hint':
        return makeValue(tupleType([primitiveType('usize'), optionType(primitiveType('usize'))]), [
          makeValue(primitiveType('usize'), 0n),
          makeValue(optionType(primitiveType('usize')), null),
        ]);
      case 'next': {
        const item = await iter.value.next();
        return makeValue(optionType(iter.type.element), item);
      }
      default:
        return null;
    }
  }

  function makeBTreeOrderedEntries(map) {
    return [...map.values()].sort((a, b) => compareRustValues(a.key, b.key, null));
  }

  function makeBTreeOrderedItems(set) {
    return [...set.values()].sort((a, b) => compareRustValues(a, b, null));
  }

  async function evalStdObjectMethod(inner, method, args, turbofish, scope, loc) {
    // Numeric primitives
    if (isIntType(inner.type)) return evalIntMethod(inner, method, args, loc);
    if (isFloatType(inner.type)) return evalFloatMethod(inner, method, args, loc);
    if (inner.type.kind === 'primitive' && (inner.type.name === 'char' || inner.type.name === 'bool')) {
      return evalCharOrBoolMethod(inner, method, args, loc);
    }
    if (inner.type.kind === 'primitive' && (inner.type.name === 'String' || inner.type.name === '&str')) {
      return await evalStrMethod(inner, method, args, loc);
    }
    if (inner.type.kind === 'vec' || inner.type.kind === 'array' || inner.type.kind === 'slice') {
      return await evalVecOrSliceMethod(inner, method, args, loc);
    }
    if (inner.type.kind === 'option' || inner.type.kind === 'result') {
      return await evalOptionOrResultMethod(inner, method, args, loc);
    }

    // Wrapping<T> & Saturating<T>
    if (inner.type.kind === 'wrapping' || inner.type.kind === 'saturating') {
      const prefix = inner.type.kind === 'wrapping' ? 'wrapping_' : 'saturating_';
      if (method === '0') return inner.value.inner;
      const wrappedArgs = args.map((a) => {
        const u = unwrapRefVal(a);
        return (u.type.kind === 'wrapping' || u.type.kind === 'saturating') ? u.value.inner : u;
      });
      const res = evalIntMethod(inner.value.inner, method.startsWith(prefix) ? method : `${prefix}${method}`, wrappedArgs, loc)
        || evalIntMethod(inner.value.inner, method, wrappedArgs, loc);
      if (res) {
        return isIntType(res.type) && res.type.name === inner.value.inner.type.name
          ? makeValue(inner.type, { inner: res })
          : res;
      }
    }

    // NonZero*
    if (inner.type.kind === 'nonzero') {
      if (method === 'get') return inner.value.inner;
      return evalIntMethod(inner.value.inner, method, args, loc);
    }

    // Atomic*
    if (inner.type.kind === 'atomic') {
      const atom = inner.value;
      const numVal = (x) => unwrapRefVal(x);
      switch (method) {
        case 'load': return atom.val;
        case 'store': atom.val = numVal(args[0]); return makeValue(primitiveType('()'), undefined);
        case 'swap': {
          const prev = atom.val;
          atom.val = numVal(args[0]);
          return prev;
        }
        case 'into_inner':
        case 'get_mut':
          return atom.val;
        case 'fetch_add': {
          const prev = atom.val;
          atom.val = makeValue(prev.type, checkIntBounds(prev.type.name, prev.value + numVal(args[0]).value, loc, 'wrap'));
          return prev;
        }
        case 'fetch_sub': {
          const prev = atom.val;
          atom.val = makeValue(prev.type, checkIntBounds(prev.type.name, prev.value - numVal(args[0]).value, loc, 'wrap'));
          return prev;
        }
        case 'fetch_and': {
          const prev = atom.val;
          atom.val = makeValue(prev.type, typeof prev.value === 'boolean' ? (prev.value && numVal(args[0]).value) : (prev.value & numVal(args[0]).value));
          return prev;
        }
        case 'fetch_or': {
          const prev = atom.val;
          atom.val = makeValue(prev.type, typeof prev.value === 'boolean' ? (prev.value || numVal(args[0]).value) : (prev.value | numVal(args[0]).value));
          return prev;
        }
        case 'fetch_xor': {
          const prev = atom.val;
          atom.val = makeValue(prev.type, typeof prev.value === 'boolean' ? (prev.value !== numVal(args[0]).value) : (prev.value ^ numVal(args[0]).value));
          return prev;
        }
        case 'compare_exchange':
        case 'compare_exchange_weak': {
          const expected = numVal(args[0]);
          const desired = numVal(args[1]);
          if (deepEqual(atom.val, expected)) {
            atom.val = desired;
            return makeValue(resultType(atom.val.type, atom.val.type), { ok: true, val: expected });
          }
          return makeValue(resultType(atom.val.type, atom.val.type), { ok: false, val: atom.val });
        }
      }
    }

    // Cell<T>, OnceCell<T>, RwLock<T>, Condvar, Barrier, Once, Weak<T>, Cow<T>
    if (inner.type.kind === 'cell') {
      const cell = inner.value;
      switch (method) {
        case 'get': return cloneRustValue(cell.get(), loc);
        case 'set': cell.set(args[0]); return makeValue(primitiveType('()'), undefined);
        case 'replace': { const prev = cell.get(); cell.set(args[0]); return prev; }
        case 'take': {
          const prev = cell.get();
          cell.set(makeValue(prev.type, defaultJsForType(prev.type)));
          return prev;
        }
        case 'into_inner': return cell.get();
        case 'get_mut': return makeValue(refType(cell.get().type, true), { get: () => cell.get(), set: (v) => cell.set(v) });
      }
    }
    if (inner.type.kind === 'once_cell') {
      const oc = inner.value;
      switch (method) {
        case 'get': {
          const v = oc.get();
          return v ? makeValue(optionType(v.type), v) : makeValue(optionType(inner.type.inner), null);
        }
        case 'set': {
          if (oc.get() !== null) return makeValue(resultType(primitiveType('()'), args[0].type), { ok: false, val: args[0] });
          oc.set(args[0]);
          return makeValue(resultType(primitiveType('()'), args[0].type), { ok: true, val: makeValue(primitiveType('()'), undefined) });
        }
        case 'get_or_init': {
          if (oc.get() === null) oc.set(await invokeCallable(args[0], [], [], loc));
          return oc.get();
        }
        case 'take': {
          const prev = oc.get();
          oc.set(null);
          return prev ? makeValue(optionType(prev.type), prev) : makeValue(optionType(inner.type.inner), null);
        }
      }
    }
    if (inner.type.kind === 'rwlock') {
      if (method === 'read' || method === 'try_read') {
        const res = await inner.value.read(scope);
        return res;
      }
      if (method === 'write' || method === 'try_write') {
        const res = await inner.value.write(scope);
        return res;
      }
      if (method === 'into_inner') return inner.value.inner;
    }
    if (inner.type.kind === 'condvar') {
      if (method === 'notify_one') { inner.value.notifyOne(); return makeValue(primitiveType('()'), undefined); }
      if (method === 'notify_all') { inner.value.notifyAll(); return makeValue(primitiveType('()'), undefined); }
      if (method === 'wait') return makeValue(resultType(args[0].type, primitiveType('String')), { ok: true, val: args[0] });
    }
    if (inner.type.kind === 'barrier' && method === 'wait') {
      return await inner.value.wait();
    }
    if (inner.type.kind === 'once') {
      if (method === 'call_once') {
        if (!inner.value.done) {
          inner.value.done = true;
          await invokeCallable(args[0], [], [], loc);
        }
        return makeValue(primitiveType('()'), undefined);
      }
      if (method === 'is_completed') return makeValue(primitiveType('bool'), inner.value.done);
    }
    if (inner.type.kind === 'sql_conn') {
      const conn = inner.value;
      if (method === 'execute') {
        const sql = String(unwrapRefVal(args[0]).value);
        const rowsAffected = conn.execute(sql);
        return makeValue(primitiveType('u64'), rowsAffected);
      }
      if (method === 'query') {
        const sql = String(unwrapRefVal(args[0]).value);
        const rows = conn.query(sql);
        return makeValue(vecType(vecType(primitiveType('String'))), rows);
      }
    }
    if (inner.type.kind === 'regex') {
      const reObj = inner.value;
      if (method === 'is_match') {
        const text = String(unwrapRefVal(args[0]).value);
        return makeValue(primitiveType('bool'), reObj.re.test(text));
      }
    }
    if (inner.type.kind === 'rc_weak' || inner.type.kind === 'sync_weak') {
      if (method === 'upgrade') return inner.value.upgrade();
      if (method === 'strong_count') return makeValue(primitiveType('usize'), BigInt(inner.value.strongCount()));
    }
    if (inner.type.kind === 'cow') {
      if (method === 'into_owned') {
        const val = cloneRustValue(inner.value.inner, loc);
        if (val.type.kind === 'primitive' && val.type.name === '&str') {
          return makeValue(primitiveType('String'), String(val.value));
        }
        return val;
      }
      if (method === 'to_mut') {
        if (!inner.value.owned) {
          inner.value.owned = true;
          inner.value.inner = cloneRustValue(inner.value.inner, loc);
        }
        return makeValue(refType(inner.value.inner.type, true), {
          get: () => inner.value.inner,
          set: (v) => { inner.value.inner = v; },
        });
      }
      if (method === 'is_borrowed') return makeValue(primitiveType('bool'), !inner.value.owned);
      if (method === 'is_owned') return makeValue(primitiveType('bool'), inner.value.owned);
    }

    // VecDeque & LinkedList
    if (inner.type.kind === 'vec_deque' || inner.type.kind === 'linked_list') {
      const items = inner.value;
      switch (method) {
        case 'push_back': items.push(args[0]); return makeValue(primitiveType('()'), undefined);
        case 'push_front': items.unshift(args[0]); return makeValue(primitiveType('()'), undefined);
        case 'pop_back': return items.length ? makeValue(optionType(items[items.length - 1].type), items.pop()) : makeValue(optionType(inner.type.element), null);
        case 'pop_front': return items.length ? makeValue(optionType(items[0].type), items.shift()) : makeValue(optionType(inner.type.element), null);
        case 'front': return items.length ? makeValue(optionType(items[0].type), items[0]) : makeValue(optionType(inner.type.element), null);
        case 'back': return items.length ? makeValue(optionType(items[items.length - 1].type), items[items.length - 1]) : makeValue(optionType(inner.type.element), null);
        case 'get': {
          const i = Number(unwrapRefVal(args[0]).value);
          return i >= 0 && i < items.length ? makeValue(optionType(items[i].type), items[i]) : makeValue(optionType(inner.type.element), null);
        }
        case 'len': return makeValue(primitiveType('usize'), BigInt(items.length));
        case 'is_empty': return makeValue(primitiveType('bool'), items.length === 0);
        case 'clear': items.length = 0; return makeValue(primitiveType('()'), undefined);
        case 'contains': return makeValue(primitiveType('bool'), items.some((el) => deepEqual(el, unwrapRefVal(args[0]))));
        case 'rotate_left': {
          const k = items.length ? Number(unwrapRefVal(args[0]).value) % items.length : 0;
          items.push(...items.splice(0, k));
          return makeValue(primitiveType('()'), undefined);
        }
        case 'rotate_right': {
          const k = items.length ? Number(unwrapRefVal(args[0]).value) % items.length : 0;
          items.unshift(...items.splice(items.length - k, k));
          return makeValue(primitiveType('()'), undefined);
        }
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), [...items]), loc);
      }
    }

    // BinaryHeap
    if (inner.type.kind === 'binary_heap') {
      const items = inner.value;
      switch (method) {
        case 'push':
          items.push(args[0]);
          items.sort((a, b) => compareRustValues(b, a, loc));
          if (inner.type.element.kind === 'unknown') inner.type = binaryHeapType(args[0].type);
          return makeValue(primitiveType('()'), undefined);
        case 'pop':
          return items.length ? makeValue(optionType(items[0].type), items.shift()) : makeValue(optionType(inner.type.element), null);
        case 'peek':
          return items.length ? makeValue(optionType(items[0].type), items[0]) : makeValue(optionType(inner.type.element), null);
        case 'len': return makeValue(primitiveType('usize'), BigInt(items.length));
        case 'is_empty': return makeValue(primitiveType('bool'), items.length === 0);
        case 'clear': items.length = 0; return makeValue(primitiveType('()'), undefined);
        case 'into_sorted_vec': {
          const sorted = [...items].sort((a, b) => compareRustValues(a, b, loc));
          return makeValue(vecType(inner.type.element), sorted);
        }
        case 'into_vec':
          return makeValue(vecType(inner.type.element), [...items]);
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), [...items]), loc);
      }
    }

    // BTreeMap & BTreeSet
    if (inner.type.kind === 'btree_map') {
      const map = inner.value;
      switch (method) {
        case 'insert': {
          const hk = hashKey(args[0]);
          const prev = map.has(hk) ? map.get(hk).val : null;
          map.set(hk, { key: args[0], val: args[1] });
          if (inner.type.key.kind === 'unknown') inner.type = btreeMapType(args[0].type, args[1].type);
          return makeValue(optionType(args[1].type), prev);
        }
        case 'get': {
          const e = map.get(hashKey(args[0]));
          return e ? makeValue(optionType(e.val.type), e.val) : makeValue(optionType(inner.type.value), null);
        }
        case 'contains_key': return makeValue(primitiveType('bool'), map.has(hashKey(args[0])));
        case 'remove': {
          const hk = hashKey(args[0]);
          const e = map.get(hk);
          map.delete(hk);
          return e ? makeValue(optionType(e.val.type), e.val) : makeValue(optionType(inner.type.value), null);
        }
        case 'first_key_value': {
          const ord = makeBTreeOrderedEntries(map);
          if (ord.length === 0) return makeValue(optionType(unknownType()), null);
          const pair = makeValue(tupleType([ord[0].key.type, ord[0].val.type]), [ord[0].key, ord[0].val]);
          return makeValue(optionType(pair.type), pair);
        }
        case 'last_key_value': {
          const ord = makeBTreeOrderedEntries(map);
          if (ord.length === 0) return makeValue(optionType(unknownType()), null);
          const last = ord[ord.length - 1];
          const pair = makeValue(tupleType([last.key.type, last.val.type]), [last.key, last.val]);
          return makeValue(optionType(pair.type), pair);
        }
        case 'pop_first': {
          const ord = makeBTreeOrderedEntries(map);
          if (ord.length === 0) return makeValue(optionType(unknownType()), null);
          map.delete(hashKey(ord[0].key));
          const pair = makeValue(tupleType([ord[0].key.type, ord[0].val.type]), [ord[0].key, ord[0].val]);
          return makeValue(optionType(pair.type), pair);
        }
        case 'pop_last': {
          const ord = makeBTreeOrderedEntries(map);
          if (ord.length === 0) return makeValue(optionType(unknownType()), null);
          const last = ord[ord.length - 1];
          map.delete(hashKey(last.key));
          const pair = makeValue(tupleType([last.key.type, last.val.type]), [last.key, last.val]);
          return makeValue(optionType(pair.type), pair);
        }
        case 'keys':
          return makeIteratorFromValue(makeValue(vecType(inner.type.key), makeBTreeOrderedEntries(map).map((e) => e.key)), loc);
        case 'values':
          return makeIteratorFromValue(makeValue(vecType(inner.type.value), makeBTreeOrderedEntries(map).map((e) => e.val)), loc);
        case 'len': return makeValue(primitiveType('usize'), BigInt(map.size));
        case 'is_empty': return makeValue(primitiveType('bool'), map.size === 0);
        case 'clear': map.clear(); return makeValue(primitiveType('()'), undefined);
        case 'entry': {
          const hk = hashKey(args[0]);
          return makeValue({ kind: 'map_entry', key: args[0], hk, map, mapType: inner.type }, { k: args[0], hk, map, mapType: inner.type });
        }
        case 'iter':
        case 'into_iter': {
          const pairs = makeBTreeOrderedEntries(map).map((e) =>
            makeValue(tupleType([e.key.type, e.val.type]), [e.key, e.val])
          );
          return makeIteratorFromValue(makeValue(vecType(unknownType()), pairs), loc);
        }
      }
    }
    if (inner.type.kind === 'btree_set') {
      const set = inner.value;
      switch (method) {
        case 'insert': {
          const hk = hashKey(args[0]);
          const had = set.has(hk);
          if (!had) {
            set.set(hk, args[0]);
            if (inner.type.element.kind === 'unknown') inner.type = btreeSetType(args[0].type);
          }
          return makeValue(primitiveType('bool'), !had);
        }
        case 'contains': return makeValue(primitiveType('bool'), set.has(hashKey(args[0])));
        case 'remove': return makeValue(primitiveType('bool'), set.delete(hashKey(args[0])));
        case 'first': {
          const ord = makeBTreeOrderedItems(set);
          return ord.length ? makeValue(optionType(ord[0].type), ord[0]) : makeValue(optionType(inner.type.element), null);
        }
        case 'last': {
          const ord = makeBTreeOrderedItems(set);
          return ord.length ? makeValue(optionType(ord[ord.length - 1].type), ord[ord.length - 1]) : makeValue(optionType(inner.type.element), null);
        }
        case 'pop_first': {
          const ord = makeBTreeOrderedItems(set);
          if (!ord.length) return makeValue(optionType(inner.type.element), null);
          set.delete(hashKey(ord[0]));
          return makeValue(optionType(ord[0].type), ord[0]);
        }
        case 'pop_last': {
          const ord = makeBTreeOrderedItems(set);
          if (!ord.length) return makeValue(optionType(inner.type.element), null);
          const last = ord[ord.length - 1];
          set.delete(hashKey(last));
          return makeValue(optionType(last.type), last);
        }
        case 'len': return makeValue(primitiveType('usize'), BigInt(set.size));
        case 'is_empty': return makeValue(primitiveType('bool'), set.size === 0);
        case 'clear': set.clear(); return makeValue(primitiveType('()'), undefined);
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), makeBTreeOrderedItems(set)), loc);
      }
    }

    // HashMap / HashSet extra methods
    if (inner.type.kind === 'hashmap') {
      const map = inner.value;
      if (method === 'get_key_value') {
        const e = map.get(hashKey(args[0]));
        if (!e) return makeValue(optionType(unknownType()), null);
        const pair = makeValue(tupleType([e.key.type, e.val.type]), [e.key, e.val]);
        return makeValue(optionType(pair.type), pair);
      }
      if (method === 'remove_entry') {
        const hk = hashKey(args[0]);
        const e = map.get(hk);
        if (!e) return makeValue(optionType(unknownType()), null);
        map.delete(hk);
        const pair = makeValue(tupleType([e.key.type, e.val.type]), [e.key, e.val]);
        return makeValue(optionType(pair.type), pair);
      }
      if (method === 'retain') {
        const pred = args[0];
        for (const [hk, e] of [...map.entries()]) {
          const refVal = makeValue(refType(e.val.type, true), { get: () => e.val, set: (nv) => { e.val = nv; } });
          const ok = unwrapRefVal(await invokeCallable(pred, [e.key, refVal], [], loc)).value;
          if (!ok) map.delete(hk);
        }
        return makeValue(primitiveType('()'), undefined);
      }
    }
    if (inner.type.kind === 'hashset') {
      const set = inner.value;
      if (method === 'is_subset') {
        const other = unwrapRefVal(args[0]).value;
        return makeValue(primitiveType('bool'), [...set.keys()].every((k) => other.has(k)));
      }
      if (method === 'is_superset') {
        const other = unwrapRefVal(args[0]).value;
        return makeValue(primitiveType('bool'), [...other.keys()].every((k) => set.has(k)));
      }
      if (method === 'is_disjoint') {
        const other = unwrapRefVal(args[0]).value;
        return makeValue(primitiveType('bool'), [...set.keys()].every((k) => !other.has(k)));
      }
      if (method === 'symmetric_difference') {
        const other = unwrapRefVal(args[0]).value;
        const sym = [
          ...[...set.entries()].filter(([k]) => !other.has(k)).map(([, v]) => v),
          ...[...other.entries()].filter(([k]) => !set.has(k)).map(([, v]) => v),
        ];
        return makeIteratorFromValue(makeValue(vecType(inner.type.element), sym), loc);
      }
    }

    // Cursor, BufReader, BufWriter, Stderr
    if (inner.type.kind === 'cursor') {
      const c = inner.value;
      const buf = extractBytes(c.inner);
      if (method === 'position') return makeValue(primitiveType('u64'), BigInt(c.pos));
      if (method === 'set_position') { c.pos = Number(unwrapRefVal(args[0]).value); return makeValue(primitiveType('()'), undefined); }
      if (method === 'into_inner' || method === 'get_ref') return c.inner;
      if (method === 'read_to_string') {
        const text = new TextDecoder().decode(buf.slice(c.pos));
        c.pos = buf.length;
        const ref = args[0];
        const cur = unwrapRefVal(ref.value.get()).value;
        ref.value.set(makeValue(primitiveType('String'), cur + text));
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(text.length)) });
      }
      if (method === 'read_line') {
        const slice = buf.slice(c.pos);
        const nl = slice.indexOf(10);
        const take = nl >= 0 ? nl + 1 : slice.length;
        const text = new TextDecoder().decode(slice.slice(0, take));
        c.pos += take;
        const ref = args[0];
        const cur = unwrapRefVal(ref.value.get()).value;
        ref.value.set(makeValue(primitiveType('String'), cur + text));
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(take)) });
      }
      if (method === 'write' || method === 'write_all') {
        const added = extractBytes(args[0]);
        const curArr = c.inner.value;
        for (let i = 0; i < added.length; i++) {
          const bVal = makeValue(primitiveType('u8'), BigInt(added[i]));
          if (c.pos + i < curArr.length) curArr[c.pos + i] = bVal;
          else curArr.push(bVal);
        }
        c.pos += added.length;
        return method === 'write_all'
          ? makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) })
          : makeValue(resultType(primitiveType('usize'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(added.length)) });
      }
      if (method === 'flush') return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
    }
    if (inner.type.kind === 'buf_reader' || inner.type.kind === 'buf_writer') {
      if (method === 'into_inner' || method === 'get_ref') return inner.value.inner;
      if (method === 'read_to_string' || method === 'read_line' || method === 'read' || method === 'write' || method === 'write_all' || method === 'flush') {
        return await evalStdObjectMethod(unwrapRefVal(inner.value.inner), method, args, turbofish, scope, loc);
      }
    }
    if (inner.type.kind === 'stderr') {
      if (method === 'flush') return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      if (method === 'write' || method === 'write_all') {
        const text = new TextDecoder().decode(extractBytes(args[0]));
        emitStderr(text);
        return method === 'write_all'
          ? makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) })
          : makeValue(resultType(primitiveType('usize'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(text.length)) });
      }
    }

    // Net IP & SocketAddr methods
    if (inner.type.kind === 'ipv4_addr') {
      const oct = inner.value.octets;
      switch (method) {
        case 'octets': return makeValue({ kind: 'array', element: primitiveType('u8'), length: 4 }, oct.map((n) => makeValue(primitiveType('u8'), BigInt(n))));
        case 'is_loopback': return makeValue(primitiveType('bool'), oct[0] === 127);
        case 'is_unspecified': return makeValue(primitiveType('bool'), oct.every((n) => n === 0));
        case 'is_private': return makeValue(primitiveType('bool'), oct[0] === 10 || (oct[0] === 172 && oct[1] >= 16 && oct[1] <= 31) || (oct[0] === 192 && oct[1] === 168));
        case 'to_bits': return makeValue(primitiveType('u32'), BigInt(((oct[0] << 24) | (oct[1] << 16) | (oct[2] << 8) | oct[3]) >>> 0));
      }
    }
    if (inner.type.kind === 'socket_addr' || inner.type.kind === 'socket_addr_v4' || inner.type.kind === 'socket_addr_v6') {
      if (method === 'port') return makeValue(primitiveType('u16'), BigInt(inner.value.port));
      if (method === 'ip') return inner.value.ip;
      if (method === 'is_ipv4') return makeValue(primitiveType('bool'), inner.value.v4);
      if (method === 'is_ipv6') return makeValue(primitiveType('bool'), !inner.value.v4);
    }

    // OpenOptions & Metadata
    if (inner.type.kind === 'open_options') {
      const opts = inner.value;
      if (['read', 'write', 'append', 'truncate', 'create', 'create_new'].includes(method)) {
        opts[method] = Boolean(unwrapRefVal(args[0]).value);
        return makeValue(openOptionsType(), opts);
      }
      if (method === 'open') {
        const p = String(unwrapRefVal(args[0]).value);
        const b = await fsBackend();
        const exists = await b.exists(p);
        if (!exists && (opts.create || opts.create_new)) {
          await b.writeBytes(p, new Uint8Array(0));
        } else if (!exists) {
          return makeValue(resultType({ kind: 'fs_file' }, primitiveType('String')), {
            ok: false,
            val: makeValue(primitiveType('String'), `No such file: ${p}`),
          });
        } else if (opts.truncate && opts.write) {
          await b.writeBytes(p, new Uint8Array(0));
        }
        return makeValue(resultType({ kind: 'fs_file' }, primitiveType('String')), {
          ok: true,
          val: makeValue({ kind: 'fs_file' }, { path: p, append: opts.append }),
        });
      }
    }
    if (inner.type.kind === 'fs_metadata') {
      if (method === 'is_file') return makeValue(primitiveType('bool'), inner.value.isFile);
      if (method === 'is_dir') return makeValue(primitiveType('bool'), inner.value.isDir);
      if (method === 'len') return makeValue(primitiveType('u64'), BigInt(inner.value.len));
    }

    // Raw pointer methods (.is_null, .addr, .add, .sub, .offset, .read, .write, .cast, .as_ref)
    if (inner.type.kind === 'ptr') {
      if (method === 'is_null') return makeValue(primitiveType('bool'), (inner.value.addr || 0n) === 0n);
      if (method === 'addr') return makeValue(primitiveType('usize'), inner.value.addr || 0n);
      if (method === 'cast') {
        const target = turbofish[0] ? astTypeToRuntime(turbofish[0], typeAliases) : inner.type.inner;
        return makeValue(ptrType(target, inner.type.mutable), inner.value);
      }
      if (method === 'add' || method === 'wrapping_add') {
        return offsetRawPtr(inner, BigInt(unwrapRefVal(args[0]).value));
      }
      if (method === 'sub' || method === 'wrapping_sub') {
        return offsetRawPtr(inner, -BigInt(unwrapRefVal(args[0]).value));
      }
      if (method === 'offset' || method === 'wrapping_offset') {
        return offsetRawPtr(inner, BigInt(unwrapRefVal(args[0]).value));
      }
      if (method === 'offset_from') {
        const origin = unwrapRefVal(args[0]);
        if (inner.value.buffer && origin.value.buffer === inner.value.buffer) {
          return makeValue(primitiveType('isize'), BigInt((inner.value.index ?? 0) - (origin.value.index ?? 0)));
        }
        const stride = inner.value.stride ?? 8n;
        return makeValue(primitiveType('isize'), ((inner.value.addr ?? 0n) - (origin.value.addr ?? 0n)) / stride);
      }
      if (method === 'read' || method === 'read_unaligned' || method === 'read_volatile') {
        if (getUnsafeDepth && getUnsafeDepth() === 0) {
          throw new RustError('CompileError', `call to unsafe method \`${method}\` requires unsafe function or block`, loc);
        }
        return inner.value.get();
      }
      if (method === 'write' || method === 'write_unaligned' || method === 'write_volatile') {
        if (getUnsafeDepth && getUnsafeDepth() === 0) {
          throw new RustError('CompileError', `call to unsafe method \`${method}\` requires unsafe function or block`, loc);
        }
        if (!inner.type.mutable) {
          throw new RustError('CompileError', `cannot write through \`*const\` pointer`, loc);
        }
        inner.value.set(args[0]);
        return makeValue(primitiveType('()'), undefined);
      }
      if (method === 'as_ref') {
        if (getUnsafeDepth && getUnsafeDepth() === 0) {
          throw new RustError('CompileError', 'call to unsafe method `as_ref` requires unsafe function or block', loc);
        }
        if ((inner.value.addr || 0n) === 0n) {
          return makeValue(optionType(refType(inner.type.inner, false)), null);
        }
        const r = makeValue(refType(inner.type.inner, false), {
          addr: inner.value.addr,
          get: inner.value.get,
        });
        return makeValue(optionType(r.type), r);
      }
    }

    // Generic Ordering methods
    if (inner.type.kind === 'enum' && inner.type.name === 'Ordering') {
      if (method === 'is_eq') return makeValue(primitiveType('bool'), inner.value.variant === 'Equal');
      if (method === 'is_ne') return makeValue(primitiveType('bool'), inner.value.variant !== 'Equal');
      if (method === 'is_lt') return makeValue(primitiveType('bool'), inner.value.variant === 'Less');
      if (method === 'is_le') return makeValue(primitiveType('bool'), inner.value.variant !== 'Greater');
      if (method === 'is_gt') return makeValue(primitiveType('bool'), inner.value.variant === 'Greater');
      if (method === 'is_ge') return makeValue(primitiveType('bool'), inner.value.variant !== 'Less');
      if (method === 'reverse') {
        const v = inner.value.variant === 'Less' ? 'Greater' : inner.value.variant === 'Greater' ? 'Less' : 'Equal';
        return makeValue(inner.type, { variant: v, data: null });
      }
    }

    return null;
  }

  function resolveStdPath(segments, fullPath, loc) {
    const blocked = isBlockedNativePath(fullPath);
    if (blocked) {
      throw new RustError(
        'CompileError',
        `\`${fullPath}\` is a native OS/hardware API unavailable in WebRust (cannot run in a browser)`,
        loc
      );
    }

    const clean = fullPath.replace(/^(std|core|alloc)::/, '');

    // Primitive associated constants & functions (`i32::MAX`, `u8::from_str_radix`, `f64::consts::PI`, etc.)
    if (segments.length >= 2) {
      const segNames = segments.map((s) => s.name);
      const cleanParts = clean.split('::');
      if (cleanParts.length === 2 && INT_TYPES.has(cleanParts[0])) {
        const [tName, item] = cleanParts;
        const bounds = getIntBounds(tName);
        if (item === 'MIN' || item === 'min_value') return { kind: 'value', value: makeValue(primitiveType(tName), bounds.min) };
        if (item === 'MAX' || item === 'max_value') return { kind: 'value', value: makeValue(primitiveType(tName), bounds.max) };
        if (item === 'BITS') return { kind: 'value', value: makeValue(primitiveType('u32'), BigInt(bounds.bits)) };
        if (item === 'from_str_radix') {
          return {
            kind: 'value',
            value: makeValue(fnType([], resultType(primitiveType(tName), primitiveType('String'))), {
              native: (args) => {
                const s = String(unwrapRefVal(args[0]).value).trim();
                const radix = Number(unwrapRefVal(args[1]).value);
                const parsed = Number.parseInt(s, radix);
                if (Number.isNaN(parsed)) {
                  return makeValue(resultType(primitiveType(tName), primitiveType('String')), {
                    ok: false,
                    val: makeValue(primitiveType('String'), `invalid digit found in string`),
                  });
                }
                return makeValue(resultType(primitiveType(tName), primitiveType('String')), {
                  ok: true,
                  val: makeValue(primitiveType(tName), checkIntBounds(tName, BigInt(parsed), loc)),
                });
              },
            }),
          };
        }
        if (item === 'from_be_bytes' || item === 'from_le_bytes' || item === 'from_ne_bytes') {
          return {
            kind: 'value',
            value: makeValue(fnType([], primitiveType(tName)), {
              native: (args) => {
                const bytes = extractBytes(args[0]);
                return makeValue(primitiveType(tName), bytesToBigInt(bytes, bounds, item === 'from_be_bytes'));
              },
            }),
          };
        }
        if (item === 'from_be' || item === 'from_le') {
          return {
            kind: 'value',
            value: makeValue(fnType([], primitiveType(tName)), {
              native: (args) => evalIntMethod(makeValue(primitiveType(tName), unwrapRefVal(args[0]).value), item, [], loc),
            }),
          };
        }
      }

      if ((cleanParts[0] === 'f32' || cleanParts[0] === 'f64') && cleanParts[1] === 'consts' && cleanParts.length === 3) {
        const val = FLOAT_CONST_VALUES[cleanParts[2]];
        if (val !== undefined) {
          return {
            kind: 'value',
            value: makeValue(primitiveType(cleanParts[0]), cleanParts[0] === 'f32' ? Math.fround(val) : val),
          };
        }
      }
      if (cleanParts.length === 2 && (cleanParts[0] === 'f32' || cleanParts[0] === 'f64')) {
        const [fName, item] = cleanParts;
        const wrap = (n) => makeValue(primitiveType(fName), fName === 'f32' ? Math.fround(n) : n);
        if (item === 'INFINITY') return { kind: 'value', value: wrap(Infinity) };
        if (item === 'NEG_INFINITY') return { kind: 'value', value: wrap(-Infinity) };
        if (item === 'NAN') return { kind: 'value', value: wrap(NaN) };
        if (item === 'EPSILON') return { kind: 'value', value: wrap(fName === 'f32' ? 1.1920929e-7 : Number.EPSILON) };
        if (item === 'MAX') return { kind: 'value', value: wrap(fName === 'f32' ? 3.4028235e38 : Number.MAX_VALUE) };
        if (item === 'MIN') return { kind: 'value', value: wrap(fName === 'f32' ? -3.4028235e38 : -Number.MAX_VALUE) };
        if (item === 'MIN_POSITIVE') return { kind: 'value', value: wrap(fName === 'f32' ? 1.17549435e-38 : Number.MIN_VALUE) };
        if (item === 'DIGITS') return { kind: 'value', value: makeValue(primitiveType('u32'), BigInt(fName === 'f32' ? 6 : 15)) };
        if (item === 'MANTISSA_DIGITS') return { kind: 'value', value: makeValue(primitiveType('u32'), BigInt(fName === 'f32' ? 24 : 53)) };
        if (item === 'RADIX') return { kind: 'value', value: makeValue(primitiveType('u32'), 2n) };
        if (item === 'from_bits') {
          return {
            kind: 'value',
            value: makeValue(fnType([], primitiveType(fName)), {
              native: (args) => {
                const bits = BigInt(unwrapRefVal(args[0]).value);
                return wrap(fName === 'f32' ? f32FromBits(bits) : f64FromBits(bits));
              },
            }),
          };
        }
        if (item === 'from_be_bytes' || item === 'from_le_bytes' || item === 'from_ne_bytes') {
          return {
            kind: 'value',
            value: makeValue(fnType([], primitiveType(fName)), {
              native: (args) => {
                const bytes = extractBytes(args[0]);
                const bits = bytesToBigInt(bytes, { bits: fName === 'f32' ? 32 : 64, signed: false }, item === 'from_be_bytes');
                return wrap(fName === 'f32' ? f32FromBits(bits) : f64FromBits(bits));
              },
            }),
          };
        }
      }
      if (segNames.length >= 2 && segNames[segNames.length - 2] === 'consts' && clean.startsWith('env::consts::')) {
        const key = cleanParts[cleanParts.length - 1];
        if (key in ENV_CONST_VALUES) {
          return { kind: 'value', value: makeValue(primitiveType('&str'), ENV_CONST_VALUES[key]) };
        }
      }
    }

    // char::from_u32 / char::from_digit
    if (clean === 'char::from_u32') {
      return {
        kind: 'value',
        value: makeValue(fnType([], optionType(primitiveType('char'))), {
          native: (args) => {
            const cp = Number(unwrapRefVal(args[0]).value);
            if (cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
              return makeValue(optionType(primitiveType('char')), null);
            }
            return makeValue(optionType(primitiveType('char')), makeValue(primitiveType('char'), String.fromCodePoint(cp)));
          },
        }),
      };
    }
    if (clean === 'char::from_digit') {
      return {
        kind: 'value',
        value: makeValue(fnType([], optionType(primitiveType('char'))), {
          native: (args) => {
            const num = Number(unwrapRefVal(args[0]).value);
            const radix = Number(unwrapRefVal(args[1]).value);
            if (radix < 2 || radix > 36 || num < 0 || num >= radix) {
              return makeValue(optionType(primitiveType('char')), null);
            }
            return makeValue(optionType(primitiveType('char')), makeValue(primitiveType('char'), num.toString(radix)));
          },
        }),
      };
    }

    // cmp::Ordering & sync::atomic::Ordering variants
    if (clean === 'cmp::Ordering::Less' || clean === 'Ordering::Less') {
      return { kind: 'value', value: makeValue({ kind: 'enum', name: 'Ordering' }, { variant: 'Less', data: null }) };
    }
    if (clean === 'cmp::Ordering::Equal' || clean === 'Ordering::Equal') {
      return { kind: 'value', value: makeValue({ kind: 'enum', name: 'Ordering' }, { variant: 'Equal', data: null }) };
    }
    if (clean === 'cmp::Ordering::Greater' || clean === 'Ordering::Greater') {
      return { kind: 'value', value: makeValue({ kind: 'enum', name: 'Ordering' }, { variant: 'Greater', data: null }) };
    }
    for (const atomOrd of ['Relaxed', 'Release', 'Acquire', 'AcqRel', 'SeqCst']) {
      if (clean === `sync::atomic::Ordering::${atomOrd}` || clean === `atomic::Ordering::${atomOrd}` || clean === `Ordering::${atomOrd}`) {
        return { kind: 'value', value: makeValue({ kind: 'enum', name: 'Ordering' }, { variant: atomOrd, data: null }) };
      }
    }

    // String::with_capacity
    if (clean === 'String::with_capacity') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('String')), {
          native: () => makeValue(primitiveType('String'), ''),
        }),
      };
    }

    // NonZero*::new
    for (const nz of NONZERO_TYPE_NAMES) {
      if (clean === `num::${nz}::new` || clean === `${nz}::new` || clean === `num::NonZero::new` || clean === 'NonZero::new') {
        const innerName = clean.includes('NonZero::') ? 'usize' : nonZeroInnerType(nz);
        return {
          kind: 'value',
          value: makeValue(fnType([], optionType(nonZeroType(nz, primitiveType(innerName)))), {
            native: (args) => {
              const v = unwrapRefVal(args[0]);
              if (v.value === 0n) return makeValue(optionType(nonZeroType(nz, v.type)), null);
              return makeValue(optionType(nonZeroType(nz, v.type)), makeValue(nonZeroType(nz, v.type), { inner: v }));
            },
          }),
        };
      }
    }

    // Wrapping / Saturating
    if (clean === 'num::Wrapping' || clean === 'Wrapping' || clean === 'num::Wrapping::new' || clean === 'Wrapping::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], wrappingType(unknownType())), {
          native: (args) => makeValue(wrappingType(args[0].type), { inner: unwrapRefVal(args[0]) }),
        }),
      };
    }
    if (clean === 'num::Saturating' || clean === 'Saturating' || clean === 'num::Saturating::new' || clean === 'Saturating::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], saturatingType(unknownType())), {
          native: (args) => makeValue(saturatingType(args[0].type), { inner: unwrapRefVal(args[0]) }),
        }),
      };
    }

    // Atomics (`AtomicBool::new`, `AtomicUsize::new`, ...)
    for (const at of ATOMIC_TYPE_NAMES) {
      if (clean === `sync::atomic::${at}::new` || clean === `atomic::${at}::new` || clean === `${at}::new`) {
        const tName = atomicInnerType(at);
        return {
          kind: 'value',
          value: makeValue(fnType([], atomicType(at)), {
            native: (args) => makeValue(atomicType(at), { val: unwrapRefVal(args[0]), innerType: primitiveType(tName) }),
          }),
        };
      }
    }

    // Collections: VecDeque, LinkedList, BTreeMap, BTreeSet, BinaryHeap
    if (clean === 'collections::VecDeque::new' || clean === 'VecDeque::new' || clean === 'collections::VecDeque::with_capacity' || clean === 'VecDeque::with_capacity') {
      return { kind: 'value', value: makeValue(fnType([], vecDequeType()), { native: () => makeValue(vecDequeType(), []) }) };
    }
    if (clean === 'collections::LinkedList::new' || clean === 'LinkedList::new') {
      return { kind: 'value', value: makeValue(fnType([], linkedListType()), { native: () => makeValue(linkedListType(), []) }) };
    }
    if (clean === 'collections::BTreeMap::new' || clean === 'BTreeMap::new') {
      return { kind: 'value', value: makeValue(fnType([], btreeMapType()), { native: () => makeValue(btreeMapType(), new Map()) }) };
    }
    if (clean === 'collections::BTreeSet::new' || clean === 'BTreeSet::new') {
      return { kind: 'value', value: makeValue(fnType([], btreeSetType()), { native: () => makeValue(btreeSetType(), new Map()) }) };
    }
    if (clean === 'collections::BinaryHeap::new' || clean === 'BinaryHeap::new' || clean === 'collections::BinaryHeap::with_capacity' || clean === 'BinaryHeap::with_capacity') {
      return { kind: 'value', value: makeValue(fnType([], binaryHeapType()), { native: () => makeValue(binaryHeapType(), []) }) };
    }

    // Cell, OnceCell, OnceLock, RwLock, Condvar, Barrier, Once, Weak, Cow
    if (clean === 'cell::Cell::new' || clean === 'Cell::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], cellType()), {
          native: (args) => {
            let cur = args[0];
            return makeValue(cellType(cur.type), { get: () => cur, set: (v) => { cur = v; } });
          },
        }),
      };
    }
    if (clean === 'cell::OnceCell::new' || clean === 'OnceCell::new' || clean === 'sync::OnceLock::new' || clean === 'OnceLock::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], onceCellType()), {
          native: () => {
            let cur = null;
            return makeValue(onceCellType(), { get: () => cur, set: (v) => { cur = v; } });
          },
        }),
      };
    }
    if (clean === 'sync::RwLock::new' || clean === 'RwLock::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], rwLockType()), {
          native: (args) => {
            const box = { inner: args[0], readers: 0, writer: false, waiters: [] };
            const notify = () => {
              while (box.waiters.length > 0) box.waiters.shift()();
            };
            return makeValue(rwLockType(args[0].type), {
              get inner() { return box.inner; },
              read: async (rScope) => {
                while (box.writer) await new Promise((r) => box.waiters.push(r));
                box.readers += 1;
                let released = false;
                const unlock = () => {
                  if (!released) {
                    released = true;
                    box.readers = Math.max(0, box.readers - 1);
                    if (box.readers === 0) notify();
                  }
                };
                if (rScope) rScope.tempDrops.push({ fn: unlock });
                const guard = makeValue(rwLockGuardType(box.inner.type, false), { get: () => box.inner, unlock });
                return makeValue(resultType(guard.type, primitiveType('String')), { ok: true, val: guard });
              },
              write: async (wScope) => {
                while (box.writer || box.readers > 0) await new Promise((r) => box.waiters.push(r));
                box.writer = true;
                let released = false;
                const unlock = () => {
                  if (!released) {
                    released = true;
                    box.writer = false;
                    notify();
                  }
                };
                if (wScope) wScope.tempDrops.push({ fn: unlock });
                const guard = makeValue(rwLockGuardType(box.inner.type, true), {
                  get: () => box.inner,
                  set: (nv) => { box.inner = nv; },
                  unlock,
                });
                return makeValue(resultType(guard.type, primitiveType('String')), { ok: true, val: guard });
              },
            });
          },
        }),
      };
    }
    if (clean === 'sync::Condvar::new' || clean === 'Condvar::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], condvarType()), {
          native: () => {
            const waiters = [];
            return makeValue(condvarType(), {
              notifyOne: () => { if (waiters.length) waiters.shift()(); },
              notifyAll: () => { while (waiters.length) waiters.shift()(); },
            });
          },
        }),
      };
    }
    if (clean === 'sync::Barrier::new' || clean === 'Barrier::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], barrierType()), {
          native: (args) => {
            const count = Number(unwrapRefVal(args[0]).value);
            let arrived = 0;
            let waiters = [];
            return makeValue(barrierType(), {
              wait: async () => {
                arrived += 1;
                if (arrived >= count) {
                  arrived = 0;
                  const w = waiters;
                  waiters = [];
                  for (const fn of w) fn(false);
                  return makeValue(primitiveType('bool'), true);
                }
                const leader = await new Promise((r) => waiters.push(r));
                return makeValue(primitiveType('bool'), leader);
              },
            });
          },
        }),
      };
    }
    if (clean === 'sync::Once::new' || clean === 'Once::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], onceType()), {
          native: () => makeValue(onceType(), { done: false }),
        }),
      };
    }
    if (clean === 'rc::Rc::downgrade' || clean === 'Rc::downgrade' || clean === 'sync::Arc::downgrade' || clean === 'Arc::downgrade') {
      const isSync = clean.includes('Arc');
      return {
        kind: 'value',
        value: makeValue(fnType([], weakType(unknownType(), isSync)), {
          native: (args) => {
            const target = unwrapRefVal(args[0]);
            const st = target.value.state;
            return makeValue(weakType(target.type.inner, isSync), {
              strongCount: () => st.strongCount,
              upgrade: () => {
                if (st.strongCount <= 0) return makeValue(optionType(target.type), null);
                st.strongCount += 1;
                return makeValue(optionType(target.type), makeValue(target.type, {
                  state: st,
                  get inner() { return st.inner; },
                  dropRef: () => { st.strongCount = Math.max(0, st.strongCount - 1); },
                }));
              },
            });
          },
        }),
      };
    }
    if (clean === 'borrow::Cow::Borrowed' || clean === 'Cow::Borrowed' || clean === 'borrow::Cow::Owned' || clean === 'Cow::Owned') {
      const owned = clean.endsWith('Owned');
      return {
        kind: 'value',
        value: makeValue(fnType([], cowType()), {
          native: (args) => makeValue(cowType(unwrapRefVal(args[0]).type), { owned, inner: unwrapRefVal(args[0]) }),
        }),
      };
    }

    // std::mem
    if (clean === 'mem::swap') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          native: (args) => {
            const a = args[0];
            const b = args[1];
            const tmp = a.value.get();
            a.value.set(b.value.get());
            b.value.set(tmp);
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (clean === 'mem::replace') {
      return {
        kind: 'value',
        value: makeValue(fnType([], unknownType()), {
          native: (args) => {
            const dest = args[0];
            const prev = dest.value.get();
            dest.value.set(args[1]);
            return prev;
          },
        }),
      };
    }
    if (clean === 'mem::take') {
      return {
        kind: 'value',
        value: makeValue(fnType([], unknownType()), {
          native: (args) => {
            const dest = args[0];
            const prev = dest.value.get();
            dest.value.set(makeValue(prev.type, defaultJsForType(prev.type)));
            return prev;
          },
        }),
      };
    }
    if (clean === 'mem::size_of' || clean === 'mem::align_of') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('usize')), {
          native: (_args, typeArgs) => {
            const layout = layoutOfType(typeArgs?.[0]);
            return makeValue(primitiveType('usize'), BigInt(clean === 'mem::size_of' ? layout.size : layout.align));
          },
        }),
      };
    }
    if (clean === 'mem::size_of_val' || clean === 'mem::align_of_val') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('usize')), {
          native: (args) => {
            const layout = layoutOfValue(args[0]);
            return makeValue(primitiveType('usize'), BigInt(clean === 'mem::size_of_val' ? layout.size : layout.align));
          },
        }),
      };
    }
    if (clean === 'mem::forget') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), { native: () => makeValue(primitiveType('()'), undefined) }),
      };
    }
    if (clean === 'mem::transmute' || clean === 'mem::transmute_copy') {
      return {
        kind: 'value',
        value: makeValue(fnType([], unknownType()), {
          isUnsafe: true,
          name: clean,
          native: (args, typeArgs) => {
            const srcArg = typeArgs && typeArgs.length >= 2 ? coerceLiteralToType(args[0], typeArgs[0], loc) : args[0];
            const target = typeArgs && typeArgs.length > 0 ? typeArgs[typeArgs.length - 1] : null;
            return transmuteValue(srcArg, target, loc);
          },
        }),
      };
    }

    // std::slice::from_raw_parts / from_raw_parts_mut
    if (clean === 'slice::from_raw_parts' || clean === 'slice::from_raw_parts_mut') {
      return {
        kind: 'value',
        value: makeValue(fnType([], sliceType(unknownType())), {
          isUnsafe: true,
          name: clean,
          native: (args) => {
            const ptr = args[0];
            const len = Number(unwrapRefVal(args[1]).value);
            if (!ptr.value?.buffer) {
              const single = ptr.value?.get ? [ptr.value.get()] : [];
              return makeValue(sliceType(ptr.type.inner), single.slice(0, len));
            }
            const start = ptr.value.index ?? 0;
            return makeValue(sliceType(ptr.type.inner), ptr.value.buffer.slice(start, start + len));
          },
        }),
      };
    }

    // std::ptr
    if (clean === 'ptr::null' || clean === 'ptr::null_mut') {
      return {
        kind: 'value',
        value: makeValue(fnType([], ptrType(unknownType(), clean.endsWith('_mut'))), {
          native: () => makeValue(ptrType(unknownType(), clean.endsWith('_mut')), {
            addr: 0n,
            get: () => { throw new RustError('Panic', 'dereferenced null raw pointer', loc); },
            set: () => { throw new RustError('Panic', 'wrote through null raw pointer', loc); },
          }),
        }),
      };
    }
    if (clean === 'ptr::read' || clean === 'ptr::read_unaligned' || clean === 'ptr::read_volatile') {
      return {
        kind: 'value',
        value: makeValue(fnType([], unknownType()), {
          isUnsafe: true,
          name: clean,
          native: (args) => args[0].value.get(),
        }),
      };
    }
    if (clean === 'ptr::write' || clean === 'ptr::write_unaligned' || clean === 'ptr::write_volatile') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          isUnsafe: true,
          name: clean,
          native: (args) => {
            args[0].value.set(args[1]);
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (clean === 'ptr::swap') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          isUnsafe: true,
          name: clean,
          native: (args) => {
            const tmp = args[0].value.get();
            args[0].value.set(args[1].value.get());
            args[1].value.set(tmp);
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (clean === 'ptr::from_ref' || clean === 'ptr::from_mut') {
      return {
        kind: 'value',
        value: makeValue(fnType([], ptrType(unknownType(), clean.endsWith('_mut'))), {
          native: (args) => {
            const r = args[0];
            const addr = nextPtrAddrRef.value;
            nextPtrAddrRef.value += 8n;
            return makeValue(ptrType(r.type.inner || r.type, clean.endsWith('_mut')), {
              addr: r.value.addr || addr,
              get: r.value.get,
              set: r.value.set,
            });
          },
        }),
      };
    }

    // std::cmp, std::hint, std::any, std::convert, std::iter, std::panic
    if (clean === 'cmp::min') {
      return { kind: 'value', value: makeValue(fnType([], unknownType()), { native: (args) => (compareRustValues(args[0], args[1], loc) <= 0 ? args[0] : args[1]) }) };
    }
    if (clean === 'cmp::max') {
      return { kind: 'value', value: makeValue(fnType([], unknownType()), { native: (args) => (compareRustValues(args[0], args[1], loc) >= 0 ? args[0] : args[1]) }) };
    }
    if (clean === 'hint::black_box' || clean === 'convert::identity') {
      return { kind: 'value', value: makeValue(fnType([], unknownType()), { native: (args) => args[0] }) };
    }
    if (clean === 'hint::spin_loop') {
      return { kind: 'value', value: makeValue(fnType([], primitiveType('()')), { native: () => makeValue(primitiveType('()'), undefined) }) };
    }
    if (clean === 'any::type_name_of_val') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('&str')), {
          native: (args) => makeValue(primitiveType('&str'), formatRustType(unwrapRefVal(args[0]).type)),
        }),
      };
    }
    if (clean === 'panic::catch_unwind') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(unknownType(), primitiveType('String'))), {
          native: async (args) => {
            try {
              const out = await invokeCallable(args[0], [], [], loc);
              return makeValue(resultType(out.type, primitiveType('String')), { ok: true, val: out });
            } catch (err) {
              return makeValue(resultType(unknownType(), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }

    // std::iter constructors
    if (clean === 'iter::empty') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: () => makeValue(iteratorType(unknownType()), { next: async () => null }),
        }),
      };
    }
    if (clean === 'iter::once') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: (args) => {
            let done = false;
            return makeValue(iteratorType(args[0].type), {
              next: async () => (done ? null : ((done = true), args[0])),
            });
          },
        }),
      };
    }
    if (clean === 'iter::repeat') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: (args) => makeValue(iteratorType(args[0].type), {
            next: async () => cloneRustValue(args[0], loc),
          }),
        }),
      };
    }
    if (clean === 'iter::repeat_n') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: (args) => {
            let rem = Number(unwrapRefVal(args[1]).value);
            return makeValue(iteratorType(args[0].type), {
              next: async () => (rem-- > 0 ? cloneRustValue(args[0], loc) : null),
            });
          },
        }),
      };
    }
    if (clean === 'iter::from_fn') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: (args) => {
            const fn = args[0];
            return makeValue(iteratorType(unknownType()), {
              next: async () => {
                const opt = unwrapRefVal(await invokeCallable(fn, [], [], loc));
                return opt.value === null ? null : opt.value;
              },
            });
          },
        }),
      };
    }
    if (clean === 'iter::successors') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(unknownType())), {
          native: (args) => {
            let cur = unwrapRefVal(args[0]).value;
            const fn = args[1];
            let first = true;
            return makeValue(iteratorType(unknownType()), {
              next: async () => {
                if (cur === null) return null;
                if (first) {
                  first = false;
                  return cur;
                }
                const ref = makeValue(refType(cur.type, false), { get: () => cur });
                const nextOpt = unwrapRefVal(await invokeCallable(fn, [ref], [], loc));
                cur = nextOpt.value;
                return cur;
              },
            });
          },
        }),
      };
    }

    // std::io extras (stderr, Cursor, BufReader, BufWriter, sink, empty, copy)
    if (clean === 'io::stderr') {
      return { kind: 'value', value: makeValue(fnType([], stderrType()), { native: () => makeValue(stderrType(), {}) }) };
    }
    if (clean === 'io::Cursor::new' || clean === 'Cursor::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], cursorType()), {
          native: (args) => makeValue(cursorType(args[0].type), { inner: args[0], pos: 0 }),
        }),
      };
    }
    if (clean === 'io::BufReader::new' || clean === 'BufReader::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], bufReaderType()), {
          native: (args) => makeValue(bufReaderType(args[0].type), { inner: args[0] }),
        }),
      };
    }
    if (clean === 'io::BufWriter::new' || clean === 'BufWriter::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], bufWriterType()), {
          native: (args) => makeValue(bufWriterType(args[0].type), { inner: args[0] }),
        }),
      };
    }

    // std::net IP & SocketAddr constructors
    if (clean === 'net::Ipv4Addr::new' || clean === 'Ipv4Addr::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], ipAddrType(4)), {
          native: (args) => {
            const octets = args.slice(0, 4).map((a) => Number(unwrapRefVal(a).value));
            return makeValue(ipAddrType(4), { octets, str: octets.join('.') });
          },
        }),
      };
    }
    if (clean === 'net::Ipv4Addr::LOCALHOST' || clean === 'Ipv4Addr::LOCALHOST') {
      return { kind: 'value', value: makeValue(ipAddrType(4), { octets: [127, 0, 0, 1], str: '127.0.0.1' }) };
    }
    if (clean === 'net::SocketAddr::new' || clean === 'SocketAddr::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], socketAddrType(0)), {
          native: (args) => {
            const ip = unwrapRefVal(args[0]);
            const port = Number(unwrapRefVal(args[1]).value);
            return makeValue(socketAddrType(0), {
              ip,
              port,
              v4: ip.type.kind === 'ipv4_addr',
              str: `${ip.value.str}:${port}`,
            });
          },
        }),
      };
    }

    // std::fs & std::path extras
    if (clean === 'fs::OpenOptions::new' || clean === 'OpenOptions::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], openOptionsType()), {
          native: () => makeValue(openOptionsType(), { read: false, write: false, append: false, truncate: false, create: false, create_new: false }),
        }),
      };
    }
    if (clean === 'fs::rename') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: async (args) => {
            try {
              const b = await fsBackend();
              const from = String(unwrapRefVal(args[0]).value);
              const to = String(unwrapRefVal(args[1]).value);
              await b.copy(from, to);
              await b.removeFile(from);
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
            } catch (err) {
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: false, val: makeValue(primitiveType('String'), err.message || String(err)) });
            }
          },
        }),
      };
    }
    if (clean === 'fs::metadata' || clean === 'fs::symlink_metadata') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(fsMetadataType(), primitiveType('String'))), {
          native: async (args) => {
            const p = String(unwrapRefVal(args[0]).value);
            const b = await fsBackend();
            if (!(await b.exists(p))) {
              return makeValue(resultType(fsMetadataType(), primitiveType('String')), { ok: false, val: makeValue(primitiveType('String'), `No such file or directory: ${p}`) });
            }
            const isFile = await b.isFile(p);
            const isDir = await b.isDir(p);
            const len = isFile ? (await b.readBytes(p)).length : 0;
            return makeValue(resultType(fsMetadataType(), primitiveType('String')), { ok: true, val: makeValue(fsMetadataType(), { isFile, isDir, len }) });
          },
        }),
      };
    }
    if (clean === 'path::PathBuf::new' || clean === 'PathBuf::new' || clean === 'path::PathBuf::from' || clean === 'PathBuf::from') {
      return {
        kind: 'value',
        value: makeValue(fnType([], { kind: 'fs_path' }), {
          native: (args) => makeValue({ kind: 'fs_path' }, { path: args[0] ? String(unwrapRefVal(args[0]).value) : '' }),
        }),
      };
    }

    // std::env extras (vars, set_current_dir, temp_dir)
    if (clean === 'env::vars') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(tupleType([primitiveType('String'), primitiveType('String')]))), {
          native: () => {
            const pairs = [...envMap.entries()].map(([k, v]) =>
              makeValue(tupleType([primitiveType('String'), primitiveType('String')]), [
                makeValue(primitiveType('String'), k),
                makeValue(primitiveType('String'), v),
              ])
            );
            return makeIteratorFromValue(makeValue(vecType(tupleType([primitiveType('String'), primitiveType('String')])), pairs), loc);
          },
        }),
      };
    }
    if (clean === 'env::set_current_dir') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: (args) => {
            setCurrentDir(String(unwrapRefVal(args[0]).value));
            return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
          },
        }),
      };
    }
    if (clean === 'env::temp_dir') {
      return {
        kind: 'value',
        value: makeValue(fnType([], { kind: 'fs_path' }), {
          native: () => makeValue({ kind: 'fs_path' }, { path: '/tmp' }),
        }),
      };
    }

    // std::process (browser-safe subset ONLY: exit, abort, id; Command is blocked above)
    if (clean === 'process::exit') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('i32')], { kind: 'never' }), {
          native: (args) => {
            const code = Number(unwrapRefVal(args[0]).value);
            throw new ProcessExitSignal(code);
          },
        }),
      };
    }
    if (clean === 'process::abort') {
      return {
        kind: 'value',
        value: makeValue(fnType([], { kind: 'never' }), {
          native: () => {
            throw new RustError('Panic', 'process aborted', loc);
          },
        }),
      };
    }
    if (clean === 'process::id') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('u32')), {
          native: () => makeValue(primitiveType('u32'), 1n),
        }),
      };
    }

    // std::thread extras
    if (clean === 'thread::yield_now' || clean === 'thread::park') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          native: async () => {
            await Promise.resolve();
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (clean === 'thread::available_parallelism') {
      const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('usize'), primitiveType('String'))), {
          native: () => makeValue(resultType(primitiveType('usize'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('usize'), BigInt(cores)) }),
        }),
      };
    }

    // Enhanced HTTP / HTTPS Internet Capture (reqwest / ureq / net::http / fetch)
    if (clean === 'net::http::get' || clean === 'reqwest::get' || clean === 'reqwest::blocking::get' || clean === 'ureq::get' || clean === 'fetch') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('&str')], resultType(primitiveType('String'), primitiveType('String'))), {
          native: async (args) => {
            const url = String(unwrapRefVal(args[0]).value);
            try {
              let resp;
              try {
                resp = await fetch(url);
              } catch {
                const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
                resp = await fetch(proxyUrl);
              }
              const text = await resp.text();
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: resp.ok || resp.status < 400,
                val: makeValue(primitiveType('String'), text),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }

    // Enhanced SQLite / Database Support (rusqlite / sqlx / sqlite)
    if (clean === 'rusqlite::Connection::open' || clean === 'sqlx::sqlite::SqlitePool::connect' || clean === 'sqlite::Connection::open') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('&str')], resultType({ kind: 'sql_conn' }, primitiveType('String'))), {
          native: (args) => {
            const path = String(unwrapRefVal(args[0]).value);
            if (!globalThis.__webrust_db) globalThis.__webrust_db = new Map();
            let db = globalThis.__webrust_db.get(path);
            if (!db) {
              db = { tables: new Map() };
              globalThis.__webrust_db.set(path, db);
            }
            const connObj = {
              db,
              path,
              execute: (sql) => {
                const upper = sql.trim().toUpperCase();
                if (upper.startsWith('CREATE TABLE')) {
                  const match = sql.match(/CREATE TABLE\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)/i);
                  if (match) {
                    const tableName = match[1];
                    const cols = match[2].split(',').map(c => c.trim().split(/\s+/)[0]);
                    if (!db.tables.has(tableName)) {
                      db.tables.set(tableName, { columns: cols, rows: [] });
                    }
                  }
                } else if (upper.startsWith('INSERT INTO')) {
                  const match = sql.match(/INSERT INTO\s+([a-zA-Z0-9_]+)\s*(?:\(([^)]+)\))?\s*VALUES\s*\(([^)]+)\)/i);
                  if (match) {
                    const tableName = match[1];
                    const vals = match[3].split(',').map(v => v.trim().replace(/^['"]|['"]$/g, ''));
                    let table = db.tables.get(tableName);
                    if (!table) {
                      table = { columns: vals.map((_, i) => `col_${i+1}`), rows: [] };
                      db.tables.set(tableName, table);
                    }
                    table.rows.push(vals);
                  }
                }
                return 1n;
              },
              query: (sql) => {
                const upper = sql.trim().toUpperCase();
                const match = sql.match(/SELECT\s+(.+?)\s+FROM\s+([a-zA-Z0-9_]+)/i);
                if (match) {
                  const tableName = match[2];
                  const table = db.tables.get(tableName);
                  if (table) {
                    return table.rows.map(r => makeValue(vecType(vecType(primitiveType('String'))), r.map(v => makeValue(primitiveType('String'), String(v)))));
                  }
                }
                return [];
              }
            };
            return makeValue(resultType({ kind: 'sql_conn' }, primitiveType('String')), {
              ok: true,
              val: makeValue({ kind: 'sql_conn' }, connObj),
            });
          },
        }),
      };
    }

    // Enhanced Serde JSON & Regex Support
    if (clean === 'serde_json::from_str') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('&str')], resultType(unknownType(), primitiveType('String'))), {
          native: (args) => {
            const s = String(unwrapRefVal(args[0]).value);
            try {
              const parsed = JSON.parse(s);
              return makeValue(resultType(unknownType(), primitiveType('String')), { ok: true, val: makeValue(unknownType(), parsed) });
            } catch (err) {
              return makeValue(resultType(unknownType(), primitiveType('String')), { ok: false, val: makeValue(primitiveType('String'), err.message) });
            }
          },
        }),
      };
    }
    if (clean === 'serde_json::to_string') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], resultType(primitiveType('String'), primitiveType('String'))), {
          native: (args) => {
            const v = unwrapRefVal(args[0]).value;
            try {
              const json = JSON.stringify(v);
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('String'), json) });
            } catch (err) {
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), { ok: false, val: makeValue(primitiveType('String'), err.message) });
            }
          },
        }),
      };
    }
    if (clean === 'regex::Regex::new' || clean === 'Regex::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('&str')], resultType({ kind: 'regex' }, primitiveType('String'))), {
          native: (args) => {
            const pattern = String(unwrapRefVal(args[0]).value);
            try {
              const re = new RegExp(pattern);
              return makeValue(resultType({ kind: 'regex' }, primitiveType('String')), {
                ok: true,
                val: makeValue({ kind: 'regex' }, { re }),
              });
            } catch (err) {
              return makeValue(resultType({ kind: 'regex' }, primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message),
              });
            }
          },
        }),
      };
    }

    return null;
  }

  return {
    evalStdObjectMethod,
    evalIteratorAdapter,
    resolveStdPath,
  };
}
