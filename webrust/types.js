// Pure JavaScript Rust Data Types & Value System for WebRust

export class RustError extends Error {
  constructor(kind, message, loc = null) {
    const prefix = loc ? `[${loc.line}:${loc.col}] ` : '';
    super(`${kind}: ${prefix}${message}`);
    this.name = 'RustError';
    this.kind = kind; // 'SyntaxError' | 'TypeError' | 'CompileError' | 'BorrowError' | 'Panic'
    this.rawMessage = message;
    this.loc = loc;
  }
}

export const SIGNED_INT_TYPES = new Set(['i8', 'i16', 'i32', 'i64', 'i128', 'isize']);
export const UNSIGNED_INT_TYPES = new Set(['u8', 'u16', 'u32', 'u64', 'u128', 'usize']);
export const INT_TYPES = new Set([...SIGNED_INT_TYPES, ...UNSIGNED_INT_TYPES]);
export const FLOAT_TYPES = new Set(['f32', 'f64']);
export const NUMERIC_TYPES = new Set([...INT_TYPES, ...FLOAT_TYPES]);

const INT_BOUNDS = {
  i8: { min: -128n, max: 127n, bits: 8, signed: true },
  i16: { min: -32768n, max: 32767n, bits: 16, signed: true },
  i32: { min: -2147483648n, max: 2147483647n, bits: 32, signed: true },
  i64: { min: -9223372036854775808n, max: 9223372036854775807n, bits: 64, signed: true },
  i128: { min: -(1n << 127n), max: (1n << 127n) - 1n, bits: 128, signed: true },
  isize: { min: -9223372036854775808n, max: 9223372036854775807n, bits: 64, signed: true },
  u8: { min: 0n, max: 255n, bits: 8, signed: false },
  u16: { min: 0n, max: 65535n, bits: 16, signed: false },
  u32: { min: 0n, max: 4294967295n, bits: 32, signed: false },
  u64: { min: 0n, max: 18446744073709551615n, bits: 64, signed: false },
  u128: { min: 0n, max: (1n << 128n) - 1n, bits: 128, signed: false },
  usize: { min: 0n, max: 18446744073709551615n, bits: 64, signed: false },
};

export function getIntBounds(typeName) {
  return INT_BOUNDS[typeName] || null;
}

export function isIntType(t) {
  return t && t.kind === 'primitive' && INT_TYPES.has(t.name);
}

export function isFloatType(t) {
  return t && t.kind === 'primitive' && FLOAT_TYPES.has(t.name);
}

export function isNumericType(t) {
  return isIntType(t) || isFloatType(t);
}

export function primitiveType(name) {
  return { kind: 'primitive', name };
}

export function tupleType(elements) {
  return { kind: 'tuple', elements };
}

export function arrayType(element, length) {
  return { kind: 'array', element, length };
}

export function sliceType(element) {
  return { kind: 'slice', element };
}

export function vecType(element) {
  return { kind: 'vec', element };
}

export function hashMapType(key, value) {
  return { kind: 'hashmap', key, value };
}

export function hashSetType(element) {
  return { kind: 'hashset', element };
}

export function optionType(inner) {
  return { kind: 'option', inner };
}

export function resultType(ok, err) {
  return { kind: 'result', ok, err };
}

export function refType(inner, mutable = false) {
  return { kind: 'ref', inner, mutable };
}

export function ptrType(inner, mutable = false) {
  return { kind: 'ptr', inner, mutable };
}

export function boxType(inner = unknownType()) {
  return { kind: 'box', inner };
}

export function rcType(inner = unknownType()) {
  return { kind: 'rc', inner };
}

export function refCellType(inner = unknownType()) {
  return { kind: 'refcell', inner };
}

export function structType(name, typeArgs = []) {
  return { kind: 'struct', name, typeArgs };
}

export function enumType(name, typeArgs = []) {
  return { kind: 'enum', name, typeArgs };
}

export function fnType(params = [], ret = primitiveType('()'), isAsync = false, isUnsafe = false) {
  return { kind: 'fn', params, ret, isAsync, isUnsafe };
}

export function rangeType(element = primitiveType('i32'), inclusive = false) {
  return { kind: 'range', element, inclusive };
}

export function iteratorType(element = unknownType()) {
  return { kind: 'iterator', element };
}

export function joinHandleType(inner = primitiveType('()')) {
  return { kind: 'join_handle', inner };
}

export function senderType(inner = unknownType()) {
  return { kind: 'sender', inner };
}

export function receiverType(inner = unknownType()) {
  return { kind: 'receiver', inner };
}

export function arcType(inner = unknownType()) {
  return { kind: 'arc', inner };
}

export function mutexType(inner = unknownType()) {
  return { kind: 'mutex', inner };
}

export function mutexGuardType(inner = unknownType()) {
  return { kind: 'mutex_guard', inner };
}

export function futureType(inner = unknownType()) {
  return { kind: 'future', inner };
}

export function durationType() {
  return { kind: 'duration' };
}

export function instantType() {
  return { kind: 'instant' };
}

export function systemTimeType() {
  return { kind: 'system_time' };
}

export function stdinType() {
  return { kind: 'stdin' };
}

export function stdoutType() {
  return { kind: 'stdout' };
}

export function tcpListenerType() {
  return { kind: 'tcp_listener' };
}

export function tcpStreamType() {
  return { kind: 'tcp_stream' };
}

export function udpSocketType() {
  return { kind: 'udp_socket' };
}

export function commandType() {
  return { kind: 'command' };
}

export function outputType() {
  return { kind: 'command_output' };
}

export function exitStatusType() {
  return { kind: 'exit_status' };
}

export function dirEntryType() {
  return { kind: 'dir_entry' };
}

export function vecDequeType(element = unknownType()) {
  return { kind: 'vec_deque', element };
}

export function linkedListType(element = unknownType()) {
  return { kind: 'linked_list', element };
}

export function btreeMapType(key = unknownType(), value = unknownType()) {
  return { kind: 'btree_map', key, value };
}

export function btreeSetType(element = unknownType()) {
  return { kind: 'btree_set', element };
}

export function binaryHeapType(element = unknownType()) {
  return { kind: 'binary_heap', element };
}

export function cellType(inner = unknownType()) {
  return { kind: 'cell', inner };
}

export function onceCellType(inner = unknownType()) {
  return { kind: 'once_cell', inner };
}

export function rwLockType(inner = unknownType()) {
  return { kind: 'rwlock', inner };
}

export function rwLockGuardType(inner = unknownType(), mutable = false) {
  return { kind: mutable ? 'rwlock_write_guard' : 'rwlock_read_guard', inner };
}

export function condvarType() {
  return { kind: 'condvar' };
}

export function barrierType() {
  return { kind: 'barrier' };
}

export function onceType() {
  return { kind: 'once' };
}

export function atomicType(name = 'AtomicUsize') {
  return { kind: 'atomic', name };
}

export function wrappingType(inner = unknownType()) {
  return { kind: 'wrapping', inner };
}

export function saturatingType(inner = unknownType()) {
  return { kind: 'saturating', inner };
}

export function nonZeroType(name = 'NonZeroUsize', inner = primitiveType('usize')) {
  return { kind: 'nonzero', name, inner };
}

export function weakType(inner = unknownType(), threadSafe = false) {
  return { kind: threadSafe ? 'sync_weak' : 'rc_weak', inner };
}

export function cowType(inner = unknownType()) {
  return { kind: 'cow', inner };
}

export function ipAddrType(version = 4) {
  return { kind: version === 4 ? 'ipv4_addr' : version === 6 ? 'ipv6_addr' : 'ip_addr' };
}

export function socketAddrType(version = 0) {
  return { kind: version === 4 ? 'socket_addr_v4' : version === 6 ? 'socket_addr_v6' : 'socket_addr' };
}

export function cursorType(inner = unknownType()) {
  return { kind: 'cursor', inner };
}

export function bufReaderType(inner = unknownType()) {
  return { kind: 'buf_reader', inner };
}

export function bufWriterType(inner = unknownType()) {
  return { kind: 'buf_writer', inner };
}

export function stderrType() {
  return { kind: 'stderr' };
}

export function fsMetadataType() {
  return { kind: 'fs_metadata' };
}

export function openOptionsType() {
  return { kind: 'open_options' };
}

export function genericType(name) {
  return { kind: 'generic', name };
}

export function neverType() {
  return { kind: 'never' };
}

export function unknownType() {
  return { kind: 'unknown' };
}

export function formatRustType(t) {
  if (!t) return 'unknown';
  switch (t.kind) {
    case 'primitive':
      return t.name;
    case 'tuple':
      return t.elements.length === 0
        ? '()'
        : t.elements.length === 1
          ? `(${formatRustType(t.elements[0])},)`
          : `(${t.elements.map(formatRustType).join(', ')})`;
    case 'array':
      return `[${formatRustType(t.element)}; ${t.length}]`;
    case 'slice':
      return `&[${formatRustType(t.element)}]`;
    case 'vec':
      return `Vec<${formatRustType(t.element)}>`;
    case 'hashmap':
      return `HashMap<${formatRustType(t.key)}, ${formatRustType(t.value)}>`;
    case 'hashset':
      return `HashSet<${formatRustType(t.element)}>`;
    case 'option':
      return `Option<${formatRustType(t.inner)}>`;
    case 'result':
      return `Result<${formatRustType(t.ok)}, ${formatRustType(t.err)}>`;
    case 'ref':
      return `${t.mutable ? '&mut ' : '&'}${formatRustType(t.inner)}`;
    case 'ptr':
      return `${t.mutable ? '*mut ' : '*const '}${formatRustType(t.inner)}`;
    case 'box':
      return `Box<${formatRustType(t.inner)}>`;
    case 'rc':
      return `Rc<${formatRustType(t.inner)}>`;
    case 'refcell':
      return `RefCell<${formatRustType(t.inner)}>`;
    case 'struct':
    case 'enum':
      return t.typeArgs && t.typeArgs.length > 0
        ? `${t.name}<${t.typeArgs.map(formatRustType).join(', ')}>`
        : t.name;
    case 'fn':
      return `${t.isUnsafe ? 'unsafe ' : ''}${t.isAsync ? 'async ' : ''}fn(${t.params.map(formatRustType).join(', ')}) -> ${formatRustType(t.ret)}`;
    case 'range':
      return t.inclusive
        ? `RangeInclusive<${formatRustType(t.element)}>`
        : `Range<${formatRustType(t.element)}>`;
    case 'iterator':
      return `Iterator<Item = ${formatRustType(t.element)}>`;
    case 'join_handle':
      return `JoinHandle<${formatRustType(t.inner)}>`;
    case 'sender':
      return `Sender<${formatRustType(t.inner)}>`;
    case 'receiver':
      return `Receiver<${formatRustType(t.inner)}>`;
    case 'arc':
      return `Arc<${formatRustType(t.inner)}>`;
    case 'mutex':
      return `Mutex<${formatRustType(t.inner)}>`;
    case 'mutex_guard':
      return `MutexGuard<${formatRustType(t.inner)}>`;
    case 'future':
      return `Future<Output = ${formatRustType(t.inner)}>`;
    case 'duration':
      return 'Duration';
    case 'instant':
      return 'Instant';
    case 'system_time':
      return 'SystemTime';
    case 'stdin':
      return 'Stdin';
    case 'stdout':
      return 'Stdout';
    case 'tcp_listener':
      return 'TcpListener';
    case 'tcp_stream':
      return 'TcpStream';
    case 'udp_socket':
      return 'UdpSocket';
    case 'command':
      return 'Command';
    case 'command_output':
      return 'Output';
    case 'exit_status':
      return 'ExitStatus';
    case 'dir_entry':
      return 'DirEntry';
    case 'fs_path':
      return 'PathBuf';
    case 'fs_file':
      return 'File';
    case 'fs_metadata':
      return 'Metadata';
    case 'open_options':
      return 'OpenOptions';
    case 'vec_deque':
      return `VecDeque<${formatRustType(t.element)}>`;
    case 'linked_list':
      return `LinkedList<${formatRustType(t.element)}>`;
    case 'btree_map':
      return `BTreeMap<${formatRustType(t.key)}, ${formatRustType(t.value)}>`;
    case 'btree_set':
      return `BTreeSet<${formatRustType(t.element)}>`;
    case 'binary_heap':
      return `BinaryHeap<${formatRustType(t.element)}>`;
    case 'cell':
      return `Cell<${formatRustType(t.inner)}>`;
    case 'once_cell':
      return `OnceCell<${formatRustType(t.inner)}>`;
    case 'rwlock':
      return `RwLock<${formatRustType(t.inner)}>`;
    case 'rwlock_read_guard':
      return `RwLockReadGuard<${formatRustType(t.inner)}>`;
    case 'rwlock_write_guard':
      return `RwLockWriteGuard<${formatRustType(t.inner)}>`;
    case 'condvar':
      return 'Condvar';
    case 'barrier':
      return 'Barrier';
    case 'once':
      return 'Once';
    case 'atomic':
      return t.name;
    case 'wrapping':
      return `Wrapping<${formatRustType(t.inner)}>`;
    case 'saturating':
      return `Saturating<${formatRustType(t.inner)}>`;
    case 'nonzero':
      return t.name;
    case 'rc_weak':
    case 'sync_weak':
      return `Weak<${formatRustType(t.inner)}>`;
    case 'cow':
      return `Cow<${formatRustType(t.inner)}>`;
    case 'ipv4_addr':
      return 'Ipv4Addr';
    case 'ipv6_addr':
      return 'Ipv6Addr';
    case 'ip_addr':
      return 'IpAddr';
    case 'socket_addr_v4':
      return 'SocketAddrV4';
    case 'socket_addr_v6':
      return 'SocketAddrV6';
    case 'socket_addr':
      return 'SocketAddr';
    case 'cursor':
      return `Cursor<${formatRustType(t.inner)}>`;
    case 'buf_reader':
      return `BufReader<${formatRustType(t.inner)}>`;
    case 'buf_writer':
      return `BufWriter<${formatRustType(t.inner)}>`;
    case 'stderr':
      return 'Stderr';
    case 'generic':
      return t.name;
    case 'never':
      return '!';
    case 'unknown':
      return '_';
    default:
      return String(t.name || 'unknown');
  }
}

export function typesEqual(a, b) {
  if (!a || !b) return false;
  if (a.kind === 'unknown' || b.kind === 'unknown') return true;
  if (a.kind === 'never' || b.kind === 'never') return true;
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'primitive':
      return a.name === b.name;
    case 'tuple':
      return (
        a.elements.length === b.elements.length &&
        a.elements.every((el, idx) => typesEqual(el, b.elements[idx]))
      );
    case 'array':
      return a.length === b.length && typesEqual(a.element, b.element);
    case 'slice':
    case 'vec':
    case 'hashset':
      return typesEqual(a.element, b.element);
    case 'hashmap':
      return typesEqual(a.key, b.key) && typesEqual(a.value, b.value);
    case 'option':
      return typesEqual(a.inner, b.inner);
    case 'result':
      return typesEqual(a.ok, b.ok) && typesEqual(a.err, b.err);
    case 'ref':
    case 'ptr':
      return a.mutable === b.mutable && typesEqual(a.inner, b.inner);
    case 'struct':
    case 'enum':
      return (
        a.name === b.name &&
        (a.typeArgs?.length || 0) === (b.typeArgs?.length || 0) &&
        (a.typeArgs || []).every((arg, i) => typesEqual(arg, b.typeArgs[i]))
      );
    case 'fn':
      return (
        a.params.length === b.params.length &&
        a.params.every((p, i) => typesEqual(p, b.params[i])) &&
        typesEqual(a.ret, b.ret)
      );
    case 'range':
      return a.inclusive === b.inclusive && typesEqual(a.element, b.element);
    case 'iterator':
    case 'join_handle':
    case 'sender':
    case 'receiver':
    case 'arc':
    case 'box':
    case 'rc':
    case 'refcell':
    case 'mutex':
    case 'mutex_guard':
    case 'future':
      return typesEqual(a.inner ?? a.element, b.inner ?? b.element);
    case 'duration':
    case 'instant':
    case 'system_time':
    case 'stdin':
    case 'stdout':
    case 'tcp_listener':
    case 'tcp_stream':
    case 'udp_socket':
    case 'command':
    case 'command_output':
    case 'exit_status':
    case 'dir_entry':
    case 'fs_path':
    case 'fs_file':
    case 'fs_metadata':
    case 'open_options':
    case 'condvar':
    case 'barrier':
    case 'once':
    case 'stderr':
    case 'ipv4_addr':
    case 'ipv6_addr':
    case 'ip_addr':
    case 'socket_addr_v4':
    case 'socket_addr_v6':
    case 'socket_addr':
      return true;
    case 'vec_deque':
    case 'linked_list':
    case 'btree_set':
    case 'binary_heap':
      return typesEqual(a.element, b.element);
    case 'btree_map':
      return typesEqual(a.key, b.key) && typesEqual(a.value, b.value);
    case 'cell':
    case 'once_cell':
    case 'rwlock':
    case 'rwlock_read_guard':
    case 'rwlock_write_guard':
    case 'wrapping':
    case 'saturating':
    case 'rc_weak':
    case 'sync_weak':
    case 'cow':
    case 'cursor':
    case 'buf_reader':
    case 'buf_writer':
      return typesEqual(a.inner, b.inner);
    case 'atomic':
    case 'nonzero':
      return a.name === b.name;
    case 'generic':
      return a.name === b.name;
    default:
      return false;
  }
}

export function isCopyType(t, typeDefs = null) {
  if (!t) return true;
  switch (t.kind) {
    case 'primitive':
      return t.name !== 'String';
    case 'ref':
      return !t.mutable;
    case 'ptr':
      return true; // *const T and *mut T are Copy in Rust!
    case 'tuple':
      return t.elements.every((el) => isCopyType(el, typeDefs));
    case 'array':
      return isCopyType(t.element, typeDefs);
    case 'fn':
    case 'duration':
    case 'instant':
    case 'system_time':
    case 'exit_status':
    case 'nonzero':
    case 'ipv4_addr':
    case 'ipv6_addr':
    case 'ip_addr':
    case 'socket_addr_v4':
    case 'socket_addr_v6':
    case 'socket_addr':
    case 'never':
    case 'unknown':
      return true;
    case 'wrapping':
    case 'saturating':
      return isCopyType(t.inner, typeDefs);
    case 'struct':
    case 'enum': {
      const def = typeDefs?.get(t.name);
      return Boolean(def?.derives?.has('Copy'));
    }
    case 'option':
      return isCopyType(t.inner, typeDefs);
    case 'result':
      return isCopyType(t.ok, typeDefs) && isCopyType(t.err, typeDefs);
    default:
      return false;
  }
}

export function makeValue(type, value) {
  return { type, value };
}

export function checkIntBounds(typeName, bigVal, loc = null, overflowMode = 'error') {
  const bounds = INT_BOUNDS[typeName];
  if (!bounds) {
    throw new RustError('TypeError', `unknown integer type '${typeName}'`, loc);
  }
  if (bigVal < bounds.min || bigVal > bounds.max) {
    if (overflowMode === 'wrap') {
      const mod = 1n << BigInt(bounds.bits);
      let wrapped = ((bigVal % mod) + mod) % mod;
      if (bounds.signed && wrapped > bounds.max) {
        wrapped -= mod;
      }
      return wrapped;
    }
    throw new RustError(
      'Panic',
      `literal or arithmetic out of range for \`${typeName}\` (value ${bigVal} outside [${bounds.min}, ${bounds.max}])`,
      loc
    );
  }
  return bigVal;
}

export function coerceLiteralToType(val, targetType, loc = null) {
  if (!targetType || targetType.kind === 'unknown' || targetType.kind === 'generic') return val;

  if (val.isUntypedLiteral && isIntType(val.type) && isIntType(targetType)) {
    const checked = checkIntBounds(targetType.name, val.value, loc);
    return makeValue(targetType, checked);
  }

  if (val.isUntypedLiteral && isFloatType(val.type) && isFloatType(targetType)) {
    const num = targetType.name === 'f32' ? Math.fround(val.value) : Number(val.value);
    return makeValue(targetType, num);
  }

  if (val.type.kind === 'tuple' && targetType.kind === 'tuple') {
    if (val.value.length !== targetType.elements.length) {
      throw new RustError(
        'TypeError',
        `mismatched types: expected \`${formatRustType(targetType)}\`, found \`${formatRustType(val.type)}\``,
        loc
      );
    }
    const coerced = val.value.map((el, i) => coerceLiteralToType(el, targetType.elements[i], loc));
    return makeValue(tupleType(coerced.map((c) => c.type)), coerced);
  }

  if (val.type.kind === 'array' && targetType.kind === 'array') {
    if (val.value.length !== targetType.length) {
      throw new RustError(
        'TypeError',
        `mismatched types: expected an array with a fixed size of ${targetType.length} elements, found one with ${val.value.length} elements`,
        loc
      );
    }
    const coerced = val.value.map((el) => coerceLiteralToType(el, targetType.element, loc));
    const elemType =
      targetType.element.kind === 'unknown'
        ? coerced[0]?.type || unknownType()
        : targetType.element;
    return makeValue(arrayType(elemType, targetType.length), coerced);
  }

  if (val.type.kind === 'vec' && targetType.kind === 'vec') {
    if (val.value.length === 0 && val.type.element.kind === 'unknown') {
      return makeValue(targetType, []);
    }
    const coerced = val.value.map((el) => coerceLiteralToType(el, targetType.element, loc));
    const elemType =
      targetType.element.kind === 'unknown'
        ? coerced[0]?.type || unknownType()
        : targetType.element;
    return makeValue(vecType(elemType), coerced);
  }

  if (val.type.kind === 'hashmap' && targetType.kind === 'hashmap') {
    if (val.value.size === 0 && val.type.key.kind === 'unknown') {
      return makeValue(targetType, val.value);
    }
    return makeValue(
      hashMapType(
        targetType.key.kind === 'unknown' ? val.type.key : targetType.key,
        targetType.value.kind === 'unknown' ? val.type.value : targetType.value
      ),
      val.value
    );
  }

  if (val.type.kind === 'hashset' && targetType.kind === 'hashset') {
    if (val.value.size === 0 && val.type.element.kind === 'unknown') {
      return makeValue(targetType, val.value);
    }
    return makeValue(
      hashSetType(targetType.element.kind === 'unknown' ? val.type.element : targetType.element),
      val.value
    );
  }

  if (val.type.kind === 'option' && targetType.kind === 'option') {
    if (val.value === null) return makeValue(targetType, null);
    const inner = coerceLiteralToType(val.value, targetType.inner, loc);
    return makeValue(optionType(inner.type), inner);
  }

  if (val.type.kind === 'result' && targetType.kind === 'result') {
    if (val.value.ok) {
      const inner = coerceLiteralToType(val.value.val, targetType.ok, loc);
      return makeValue(resultType(inner.type, targetType.err), { ok: true, val: inner });
    }
    const innerErr = coerceLiteralToType(val.value.val, targetType.err, loc);
    return makeValue(resultType(targetType.ok, innerErr.type), { ok: false, val: innerErr });
  }

  if ((val.type.kind === 'array' || val.type.kind === 'vec') && targetType.kind === 'slice') {
    const coerced = val.value.map((el) => coerceLiteralToType(el, targetType.element, loc));
    const elemType =
      targetType.element.kind === 'unknown'
        ? coerced[0]?.type || val.type.element
        : targetType.element;
    return makeValue(sliceType(elemType), coerced);
  }

  // &mut T -> &T, &mut T -> *mut T / *const T, &T -> *const T
  if (val.type.kind === 'ref' && targetType.kind === 'ref' && !targetType.mutable && val.type.mutable) {
    if (typesEqual(val.type.inner, targetType.inner)) {
      return makeValue(refType(val.type.inner, false), val.value);
    }
  }

  if (val.type.kind === 'ref' && targetType.kind === 'ptr') {
    if (!targetType.mutable || val.type.mutable) {
      return makeValue(ptrType(val.type.inner, targetType.mutable), {
        addr: val.value.addr || 0x1000n,
        get: val.value.get,
        set: val.value.set,
      });
    }
  }

  if (
    val.type.kind === 'ref' &&
    val.type.inner?.kind === 'primitive' &&
    val.type.inner?.name === 'String' &&
    targetType.kind === 'primitive' &&
    targetType.name === '&str'
  ) {
    const inner = val.value.get();
    return makeValue(primitiveType('&str'), inner.value);
  }
  if (
    val.type.kind === 'primitive' &&
    val.type.name === '&str' &&
    targetType.kind === 'ref' &&
    !targetType.mutable &&
    targetType.inner?.kind === 'primitive' &&
    targetType.inner?.name === 'str'
  ) {
    return val;
  }

  if (val.type.kind === 'fn' && targetType.kind === 'fn') {
    if (val.type.params.length === targetType.params.length) {
      return val;
    }
  }

  if (val.type.kind === 'ref' && targetType.kind === 'slice') {
    const inner = val.value.get();
    if (inner.type.kind === 'vec' || inner.type.kind === 'array') {
      return makeValue(sliceType(inner.type.element), inner.value);
    }
  }

  if (
    val.type.kind === 'ref' &&
    val.type.inner?.kind === 'primitive' &&
    val.type.inner?.name === '&str' &&
    targetType.kind === 'primitive' &&
    targetType.name === '&str'
  ) {
    return makeValue(primitiveType('&str'), val.value.get().value);
  }

  if (
    (val.type.kind === 'struct' || val.type.kind === 'enum') &&
    val.type.kind === targetType.kind &&
    val.type.name === targetType.name
  ) {
    return val;
  }

  if (!typesEqual(val.type, targetType)) {
    throw new RustError(
      'TypeError',
      `mismatched types: expected \`${formatRustType(targetType)}\`, found \`${formatRustType(val.type)}\``,
      loc
    );
  }

  return val;
}

export function castRustValue(val, targetType, loc = null) {
  const src = val.type;

  // &T / &mut T -> *const T / *mut T
  if (src.kind === 'ref' && targetType.kind === 'ptr') {
    if (targetType.mutable && !src.mutable) {
      throw new RustError('TypeError', `cannot cast immutable reference \`${formatRustType(src)}\` to \`*mut\``, loc);
    }
    const innerTarget = targetType.inner.kind === 'unknown' ? src.inner : targetType.inner;
    return makeValue(ptrType(innerTarget, targetType.mutable), {
      ...val.value,
      addr: val.value.addr ?? 0x1000n,
      get: val.value.get,
      set: val.value.set,
    });
  }

  // *mut T <-> *const T
  if (src.kind === 'ptr' && targetType.kind === 'ptr') {
    const innerTarget = targetType.inner.kind === 'unknown' ? src.inner : targetType.inner;
    return makeValue(ptrType(innerTarget, targetType.mutable), {
      ...val.value,
      addr: val.value.addr,
      get: val.value.get,
      set: val.value.set,
    });
  }

  // *const T / *mut T -> usize / u64 / isize
  if (src.kind === 'ptr' && isIntType(targetType)) {
    return makeValue(targetType, checkIntBounds(targetType.name, val.value.addr ?? 0x1000n, loc, 'wrap'));
  }

  // usize / isize / integer -> *const T / *mut T
  if (isIntType(src) && targetType.kind === 'ptr') {
    const addr = BigInt(val.value);
    return makeValue(ptrType(targetType.inner, targetType.mutable), {
      addr,
      get: () => { throw new RustError('Panic', addr === 0n ? 'dereferenced null raw pointer' : `dereferenced dangling raw pointer 0x${addr.toString(16)}`, loc); },
      set: () => { throw new RustError('Panic', addr === 0n ? 'wrote through null raw pointer' : `wrote through dangling raw pointer 0x${addr.toString(16)}`, loc); },
    });
  }

  if (typesEqual(src, targetType) && src.kind === targetType.kind) {
    if (isFloatType(targetType)) {
      return makeValue(
        targetType,
        targetType.name === 'f32' ? Math.fround(val.value) : Number(val.value)
      );
    }
    return makeValue(targetType, val.value);
  }

  if (isIntType(src) && isIntType(targetType)) {
    const wrapped = checkIntBounds(targetType.name, val.value, loc, 'wrap');
    return makeValue(targetType, wrapped);
  }

  if (isIntType(src) && isFloatType(targetType)) {
    const num = Number(val.value);
    return makeValue(targetType, targetType.name === 'f32' ? Math.fround(num) : num);
  }

  if (isFloatType(src) && isIntType(targetType)) {
    if (Number.isNaN(val.value)) return makeValue(targetType, 0n);
    const bounds = INT_BOUNDS[targetType.name];
    if (!Number.isFinite(val.value)) {
      return makeValue(targetType, val.value > 0 ? bounds.max : bounds.min);
    }
    const trunc = BigInt(Math.trunc(val.value));
    if (trunc < bounds.min) return makeValue(targetType, bounds.min);
    if (trunc > bounds.max) return makeValue(targetType, bounds.max);
    return makeValue(targetType, trunc);
  }

  if (isFloatType(src) && isFloatType(targetType)) {
    const num = targetType.name === 'f32' ? Math.fround(val.value) : Number(val.value);
    return makeValue(targetType, num);
  }

  if (src.kind === 'primitive' && src.name === 'bool' && isIntType(targetType)) {
    return makeValue(targetType, val.value ? 1n : 0n);
  }

  if (src.kind === 'primitive' && src.name === 'u8' && targetType.kind === 'primitive' && targetType.name === 'char') {
    return makeValue(targetType, String.fromCodePoint(Number(val.value)));
  }

  if (src.kind === 'primitive' && src.name === 'char' && isIntType(targetType)) {
    const cp = BigInt(val.value.codePointAt(0));
    const wrapped = checkIntBounds(targetType.name, cp, loc, 'wrap');
    return makeValue(targetType, wrapped);
  }

  if (
    src.kind === 'primitive' &&
    (src.name === 'String' || src.name === '&str') &&
    targetType.kind === 'primitive' &&
    targetType.name === '&str'
  ) {
    return makeValue(primitiveType('&str'), val.value);
  }

  throw new RustError(
    'TypeError',
    `non-primitive cast: \`${formatRustType(src)}\` as \`${formatRustType(targetType)}\``,
    loc
  );
}

export function serializeValue(val) {
  if (!val) return null;
  const { type, value } = val;
  if (type.kind === 'ref' || type.kind === 'box' || type.kind === 'rc' || type.kind === 'arc') {
    if (type.kind === 'ref') return serializeValue(value.get());
    return { type: formatRustType(type), value: serializeValue(value.inner) };
  }
  if (type.kind === 'ptr') {
    return { type: formatRustType(type), value: `0x${(value.addr || 0n).toString(16)}` };
  }
  if (typeof value === 'bigint') {
    if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return { type: formatRustType(type), value: Number(value), exact: value.toString() };
    }
    return { type: formatRustType(type), value: value.toString(), exact: value.toString() };
  }
  if (type.kind === 'tuple') {
    return { type: formatRustType(type), value: value.map(serializeValue) };
  }
  if (type.kind === 'array' || type.kind === 'vec' || type.kind === 'slice') {
    return { type: formatRustType(type), value: value.map(serializeValue) };
  }
  if (type.kind === 'hashmap') {
    const entries = [];
    for (const entry of value.values()) {
      entries.push([serializeValue(entry.key), serializeValue(entry.val)]);
    }
    return { type: formatRustType(type), value: entries };
  }
  if (type.kind === 'hashset') {
    return { type: formatRustType(type), value: [...value.values()].map(serializeValue) };
  }
  if (type.kind === 'option') {
    return { type: formatRustType(type), value: value === null ? null : serializeValue(value) };
  }
  if (type.kind === 'result') {
    return { type: formatRustType(type), ok: value.ok, value: serializeValue(value.val) };
  }
  if (type.kind === 'struct') {
    const fields = {};
    if (value.fields) {
      for (const [k, v] of value.fields.entries()) fields[k] = serializeValue(v);
    }
    return { type: formatRustType(type), value: fields };
  }
  if (type.kind === 'enum') {
    return {
      type: formatRustType(type),
      variant: value.variant,
      data: value.data
        ? Array.isArray(value.data)
          ? value.data.map(serializeValue)
          : Object.fromEntries([...value.data.entries()].map(([k, v]) => [k, serializeValue(v)]))
        : null,
    };
  }
  if (type.kind === 'fn') {
    return { type: formatRustType(type), value: value.name || '<closure>' };
  }
  return { type: formatRustType(type), value };
}
