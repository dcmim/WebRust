// Pure JavaScript Rust Interpreter, Borrow Checker, Trait Solver & Stdlib for WebRust

import {
  RustError,
  arcType,
  arrayType,
  atomicType,
  barrierType,
  binaryHeapType,
  boxType,
  btreeMapType,
  btreeSetType,
  bufReaderType,
  bufWriterType,
  castRustValue,
  cellType,
  checkIntBounds,
  coerceLiteralToType,
  condvarType,
  cowType,
  cursorType,
  dirEntryType,
  durationType,
  enumType,
  fnType,
  formatRustType,
  fsMetadataType,
  futureType,
  hashMapType,
  hashSetType,
  instantType,
  ipAddrType,
  isCopyType,
  isFloatType,
  isIntType,
  isNumericType,
  iteratorType,
  joinHandleType,
  linkedListType,
  makeValue,
  mutexGuardType,
  mutexType,
  nonZeroType,
  onceCellType,
  onceType,
  openOptionsType,
  optionType,
  primitiveType,
  ptrType,
  rangeType,
  rcType,
  receiverType,
  refCellType,
  refType,
  resultType,
  rwLockType,
  saturatingType,
  senderType,
  serializeValue,
  sliceType,
  socketAddrType,
  stderrType,
  stdinType,
  stdoutType,
  structType,
  systemTimeType,
  tcpListenerType,
  tcpStreamType,
  tupleType,
  typesEqual,
  udpSocketType,
  unknownType,
  vecDequeType,
  vecType,
  weakType,
  wrappingType,
} from './types.js';
import { formatDebug, formatDisplay, formatRustString } from './formatter.js';
import { createStdlibRuntime } from './stdlib.js';
import { NONZERO_TYPE_NAMES, ATOMIC_TYPE_NAMES, isBlockedNativePath } from './stdlib-catalog.js';

class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

class BreakSignal {
  constructor(label, value) {
    this.label = label;
    this.value = value;
  }
}

class ContinueSignal {
  constructor(label) {
    this.label = label;
  }
}

class ProcessExitSignal {
  constructor(code = 0) {
    this.code = code;
  }
}

const MAX_LOOP_ITERS = 200000;

function astTypeToRuntime(astType, typeAliasMap = null, genericEnv = null) {
  if (!astType) return unknownType();
  switch (astType.kind) {
    case 'InferType':
      return unknownType();
    case 'NeverType':
      return { kind: 'never' };
    case 'RefType': {
      const inner = astTypeToRuntime(astType.inner, typeAliasMap, genericEnv);
      if (!astType.mutable && inner.kind === 'primitive' && inner.name === 'str') {
        return primitiveType('&str');
      }
      return refType(inner, astType.mutable);
    }
    case 'PtrType':
      return ptrType(astTypeToRuntime(astType.inner, typeAliasMap, genericEnv), astType.mutable);
    case 'TupleType':
      return tupleType(astType.elements.map((e) => astTypeToRuntime(e, typeAliasMap, genericEnv)));
    case 'ArrayType':
      return arrayType(astTypeToRuntime(astType.element, typeAliasMap, genericEnv), astType.length);
    case 'SliceType':
      return sliceType(astTypeToRuntime(astType.element, typeAliasMap, genericEnv));
    case 'FnType':
      return fnType(
        astType.params.map((p) => astTypeToRuntime(p, typeAliasMap, genericEnv)),
        astTypeToRuntime(astType.ret, typeAliasMap, genericEnv),
        false
      );
    case 'TraitObjectType':
      return unknownType();
    case 'PathType': {
      const segs = astType.path.segments;
      const last = segs[segs.length - 1];
      const name = last.name;
      const args = (last.typeArgs || []).map((a) => astTypeToRuntime(a, typeAliasMap, genericEnv));

      if (genericEnv && genericEnv.has(name)) {
        return genericEnv.get(name);
      }
      if (typeAliasMap && typeAliasMap.has(name)) {
        return astTypeToRuntime(typeAliasMap.get(name).ty, typeAliasMap, genericEnv);
      }
      if (
        [
          'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
          'u8', 'u16', 'u32', 'u64', 'u128', 'usize',
          'f32', 'f64', 'bool', 'char', 'str', 'String',
        ].includes(name)
      ) {
        return primitiveType(name);
      }
      if (name === 'Vec') return vecType(args[0] || unknownType());
      if (name === 'VecDeque') return vecDequeType(args[0] || unknownType());
      if (name === 'LinkedList') return linkedListType(args[0] || unknownType());
      if (name === 'HashMap') return hashMapType(args[0] || unknownType(), args[1] || unknownType());
      if (name === 'BTreeMap') return btreeMapType(args[0] || unknownType(), args[1] || unknownType());
      if (name === 'HashSet') return hashSetType(args[0] || unknownType());
      if (name === 'BTreeSet') return btreeSetType(args[0] || unknownType());
      if (name === 'BinaryHeap') return binaryHeapType(args[0] || unknownType());
      if (name === 'Option') return optionType(args[0] || unknownType());
      if (name === 'Result') return resultType(args[0] || unknownType(), args[1] || unknownType());
      if (name === 'JoinHandle') return joinHandleType(args[0] || primitiveType('()'));
      if (name === 'Sender') return senderType(args[0] || unknownType());
      if (name === 'Receiver') return receiverType(args[0] || unknownType());
      if (name === 'Arc') return arcType(args[0] || unknownType());
      if (name === 'Box') return boxType(args[0] || unknownType());
      if (name === 'Rc') return rcType(args[0] || unknownType());
      if (name === 'Weak') return weakType(args[0] || unknownType());
      if (name === 'Cow') return cowType(args[0] || unknownType());
      if (name === 'Cell') return cellType(args[0] || unknownType());
      if (name === 'RefCell') return refCellType(args[0] || unknownType());
      if (name === 'OnceCell' || name === 'OnceLock') return onceCellType(args[0] || unknownType());
      if (name === 'Mutex') return mutexType(args[0] || unknownType());
      if (name === 'RwLock') return rwLockType(args[0] || unknownType());
      if (name === 'Condvar') return condvarType();
      if (name === 'Barrier') return barrierType();
      if (name === 'Once') return onceType();
      if (name === 'Wrapping') return wrappingType(args[0] || unknownType());
      if (name === 'Saturating') return saturatingType(args[0] || unknownType());
      if (NONZERO_TYPE_NAMES.includes(name)) return nonZeroType(name, primitiveType(name.replace(/^NonZero/, '').toLowerCase()));
      if (ATOMIC_TYPE_NAMES.includes(name)) return atomicType(name);
      if (name === 'Duration') return durationType();
      if (name === 'Instant') return instantType();
      if (name === 'SystemTime') return systemTimeType();
      if (name === 'Stdin') return stdinType();
      if (name === 'Stdout') return stdoutType();
      if (name === 'Stderr') return stderrType();
      if (name === 'Cursor') return cursorType(args[0] || unknownType());
      if (name === 'BufReader') return bufReaderType(args[0] || unknownType());
      if (name === 'BufWriter') return bufWriterType(args[0] || unknownType());
      if (name === 'TcpListener') return tcpListenerType();
      if (name === 'TcpStream') return tcpStreamType();
      if (name === 'UdpSocket') return udpSocketType();
      if (name === 'Ipv4Addr') return ipAddrType(4);
      if (name === 'Ipv6Addr') return ipAddrType(6);
      if (name === 'IpAddr') return ipAddrType(0);
      if (name === 'SocketAddr' || name === 'SocketAddrV4' || name === 'SocketAddrV6') return socketAddrType(0);
      if (name === 'Metadata') return fsMetadataType();
      if (name === 'OpenOptions') return openOptionsType();
      if (name === 'DirEntry') return dirEntryType();
      if (name === 'PathBuf' || name === 'Path') return { kind: 'fs_path' };
      return structType(name, args);
    }
    default:
      return unknownType();
  }
}

// Check if an identifier `varName` appears inside an AST subtree
function astReferencesIdent(node, varName) {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) {
    return node.some((item) => astReferencesIdent(item, varName));
  }
  if (node.kind === 'PathExpr' && node.segments.length === 1 && node.segments[0].name === varName) {
    return true;
  }
  if (node.kind === 'MacroExpandedExpr') {
    return Array.isArray(node.tokens) && node.tokens.some((t) => t.type === 'ident' && t.value === varName);
  }
  if (node.kind === 'MacroExpr') {
    if (astReferencesIdent(node.args, varName)) return true;
    if (node.namedArgs && astReferencesIdent(node.namedArgs, varName)) return true;
    // Check named format placeholders like println!("{x}")
    if (node.args?.[0]?.kind === 'LiteralExpr' && node.args[0].litType === 'string') {
      const tpl = node.args[0].value;
      const re = new RegExp(`\\{\\s*${varName}\\s*(?::[^}]*)?\\}`);
      if (re.test(tpl)) return true;
    }
    return false;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'kind' || key === 'macroDefs') continue;
    if (astReferencesIdent(node[key], varName)) return true;
  }
  return false;
}

class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.slots = new Map();
    this.items = new Map();
    this.tempBorrows = [];
    this.tempDrops = [];
    this.remainingNodes = null; // AST nodes remaining in current block for NLL liveness
  }

  define(name, val, mutable = false, holdsBorrow = null) {
    // Rust shadowing: new binding in same scope shadows previous without overwriting its cell
    const slot = {
      name,
      cell: { val },
      mutable,
      moved: false,
      movedLoc: null,
      sharedBorrows: new Set(),
      mutBorrow: null,
      holdsBorrow, // BorrowHandle if this variable is a reference or MutexGuard
      onDrop: null, // Optional cleanup callback (e.g. MutexGuard unlock, Sender close)
    };
    this.slots.set(name, slot);
    return slot;
  }

  lookupSlot(name) {
    let cur = this;
    while (cur) {
      if (cur.slots.has(name)) return { slot: cur.slots.get(name), scope: cur };
      cur = cur.parent;
    }
    return null;
  }

  lookupItem(name) {
    let cur = this;
    while (cur) {
      if (cur.items.has(name)) return cur.items.get(name);
      cur = cur.parent;
    }
    return null;
  }
}

function hashKey(val) {
  const { type, value } = unwrapRefVal(val);
  if (type.kind === 'primitive') {
    return `${type.name}:${String(value)}`;
  }
  if (type.kind === 'tuple') {
    return `(${value.map(hashKey).join(',')})`;
  }
  if (type.kind === 'enum') {
    return `${type.name}::${value.variant}`;
  }
  return JSON.stringify(serializeValue(val));
}

function unwrapRefVal(val) {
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
  return cur;
}

function deepEqual(a, b) {
  const va = unwrapRefVal(a);
  const vb = unwrapRefVal(b);
  if (va.type.kind === 'primitive' && vb.type.kind === 'primitive') {
    if (isIntType(va.type) && isIntType(vb.type)) return va.value === vb.value;
    if (isFloatType(va.type) && isFloatType(vb.type)) return va.value === vb.value;
    return va.value === vb.value;
  }
  if (
    (va.type.kind === 'wrapping' && vb.type.kind === 'wrapping') ||
    (va.type.kind === 'saturating' && vb.type.kind === 'saturating') ||
    (va.type.kind === 'nonzero' && vb.type.kind === 'nonzero') ||
    (va.type.kind === 'cow' && vb.type.kind === 'cow')
  ) {
    return deepEqual(va.value.inner, vb.value.inner);
  }
  if (va.type.kind === 'tuple' && vb.type.kind === 'tuple') {
    return va.value.length === vb.value.length && va.value.every((el, i) => deepEqual(el, vb.value[i]));
  }
  if (
    (va.type.kind === 'array' || va.type.kind === 'vec' || va.type.kind === 'slice' || va.type.kind === 'vec_deque' || va.type.kind === 'linked_list') &&
    (vb.type.kind === 'array' || vb.type.kind === 'vec' || vb.type.kind === 'slice' || vb.type.kind === 'vec_deque' || vb.type.kind === 'linked_list')
  ) {
    return va.value.length === vb.value.length && va.value.every((el, i) => deepEqual(el, vb.value[i]));
  }
  if (va.type.kind === 'option' && vb.type.kind === 'option') {
    if (va.value === null && vb.value === null) return true;
    if (va.value === null || vb.value === null) return false;
    return deepEqual(va.value, vb.value);
  }
  if (va.type.kind === 'result' && vb.type.kind === 'result') {
    return va.value.ok === vb.value.ok && deepEqual(va.value.val, vb.value.val);
  }
  if ((va.type.kind === 'ipv4_addr' || va.type.kind === 'ipv6_addr' || va.type.kind === 'ip_addr' || va.type.kind === 'socket_addr' || va.type.kind === 'socket_addr_v4' || va.type.kind === 'socket_addr_v6') && va.type.kind === vb.type.kind) {
    return va.value.str === vb.value.str;
  }
  if (va.type.kind === 'fs_path' && vb.type.kind === 'fs_path') {
    return va.value.path === vb.value.path;
  }
  if (va.type.kind === 'struct' && vb.type.kind === 'struct' && va.type.name === vb.type.name) {
    if (va.value.isTuple) {
      return va.value.tupleFields.every((f, i) => deepEqual(f, vb.value.tupleFields[i]));
    }
    for (const [k, v] of va.value.fields.entries()) {
      if (!deepEqual(v, vb.value.fields.get(k))) return false;
    }
    return true;
  }
  if (va.type.kind === 'enum' && vb.type.kind === 'enum' && va.type.name === vb.type.name) {
    if (va.value.variant !== vb.value.variant) return false;
    if (!va.value.data && !vb.value.data) return true;
    if (Array.isArray(va.value.data) && Array.isArray(vb.value.data)) {
      return va.value.data.every((el, i) => deepEqual(el, vb.value.data[i]));
    }
    if (va.value.data instanceof Map && vb.value.data instanceof Map) {
      for (const [k, v] of va.value.data.entries()) {
        if (!deepEqual(v, vb.value.data.get(k))) return false;
      }
      return true;
    }
    return false;
  }
  return va.value === vb.value;
}

function compareRustValues(a, b, loc) {
  let va = unwrapRefVal(a);
  let vb = unwrapRefVal(b);
  if (va.type.kind === 'wrapping' || va.type.kind === 'saturating' || va.type.kind === 'nonzero') va = va.value.inner;
  if (vb.type.kind === 'wrapping' || vb.type.kind === 'saturating' || vb.type.kind === 'nonzero') vb = vb.value.inner;
  if (isNumericType(va.type) && isNumericType(vb.type)) {
    return va.value < vb.value ? -1 : va.value > vb.value ? 1 : 0;
  }
  if (va.type.kind === 'primitive' && vb.type.kind === 'primitive') {
    if (va.type.name === 'char' || va.type.name === 'String' || va.type.name === '&str') {
      return va.value < vb.value ? -1 : va.value > vb.value ? 1 : 0;
    }
    if (va.type.name === 'bool') {
      return (va.value ? 1 : 0) - (vb.value ? 1 : 0);
    }
  }
  throw new RustError(
    'TypeError',
    `binary operation cannot be applied to \`${formatRustType(va.type)}\` and \`${formatRustType(vb.type)}\``,
    loc
  );
}

export async function interpretProgram(ast, options = {}) {
  const stdoutLines = [];
  const stderrLines = [];
  let stdoutBuffer = '';
  const onStdout = options.onStdout || null;
  const onStderr = options.onStderr || null;

  const emitStdout = (text, newline = false) => {
    const chunk = newline ? `${text}\n` : text;
    stdoutBuffer += chunk;
    if (newline) {
      stdoutLines.push(text);
    }
    if (onStdout) onStdout(chunk);
  };

  const emitStderr = (text) => {
    stderrLines.push(text);
    if (onStderr) onStderr(`${text}\n`);
  };

  const testMode = Boolean(options.testMode);
  let unsafeDepth = 0;
  const nextPtrAddrRef = { value: 0x1000n };
  const testItems = [];

  // Stdin queue for std::io::stdin()
  const stdinLines = (() => {
    if (Array.isArray(options.stdin)) return options.stdin.map((l) => (l.endsWith('\n') ? l : `${l}\n`));
    if (typeof options.stdin === 'string' && options.stdin.length > 0) {
      return options.stdin.match(/[^\n]*\n|[^\n]+$/g) || [];
    }
    return [];
  })();

  // Virtual Browser-Safe Env & Args state for std::env
  const envMap = new Map();
  if (options.env && typeof options.env === 'object') {
    const entries = options.env instanceof Map ? options.env.entries() : Object.entries(options.env);
    for (const [k, v] of entries) {
      if (v !== undefined) envMap.set(String(k), String(v));
    }
  }
  const envArgs = Array.isArray(options.args) ? options.args.map(String) : ['webrust'];
  let currentDir = options.cwd || '/';

  // Pure Browser Virtual Filesystem & Storage Snapshot
  const vfs = {
    files: new Map(),
    dirs: new Set(['/', '.']),
  };
  const normVfsPath = (p) => {
    const str = String(p).replace(/\\/g, '/');
    if (str === '' || str === '.') return currentDir || '/';
    const parts = [];
    const rawParts = (str.startsWith('/') ? str : `${currentDir === '/' ? '' : currentDir}/${str}`).split('/');
    for (const seg of rawParts) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return `/${parts.join('/')}`;
  };
  const ensureParentVfsDirs = (fullPath) => {
    const parts = fullPath.split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur += `/${parts[i]}`;
      vfs.dirs.add(cur);
    }
  };
  const loadFsSnapshot = (fsData) => {
    if (!fsData || typeof fsData !== 'object') return;
    const entries = fsData instanceof Map ? fsData.entries() : Object.entries(fsData);
    for (const [k, v] of entries) {
      const np = normVfsPath(k);
      ensureParentVfsDirs(np);
      if (v instanceof Uint8Array) vfs.files.set(np, new Uint8Array(v));
      else if (Array.isArray(v)) vfs.files.set(np, Uint8Array.from(v));
      else vfs.files.set(np, new TextEncoder().encode(String(v)));
    }
  };
  if (options.storage?.load) {
    loadFsSnapshot(await options.storage.load());
  }
  loadFsSnapshot(options.fs);

  const serializeVfs = () => {
    const out = {};
    const utf8 = new TextDecoder('utf-8', { fatal: true });
    for (const [k, bytes] of vfs.files.entries()) {
      try {
        out[k] = utf8.decode(bytes);
      } catch {
        out[k] = Array.from(bytes);
      }
    }
    return out;
  };

  async function fsBackend() {
    return {
      readText: async (p) => {
        const np = normVfsPath(p);
        if (!vfs.files.has(np)) throw new Error(`No such file or directory: ${p}`);
        return new TextDecoder().decode(vfs.files.get(np));
      },
      readBytes: async (p) => {
        const np = normVfsPath(p);
        if (!vfs.files.has(np)) throw new Error(`No such file or directory: ${p}`);
        return new Uint8Array(vfs.files.get(np));
      },
      writeBytes: async (p, bytes) => {
        const np = normVfsPath(p);
        ensureParentVfsDirs(np);
        vfs.files.set(np, new Uint8Array(bytes));
      },
      copy: async (from, to) => {
        const src = normVfsPath(from);
        const dst = normVfsPath(to);
        if (!vfs.files.has(src)) throw new Error(`No such file or directory: ${from}`);
        const data = new Uint8Array(vfs.files.get(src));
        ensureParentVfsDirs(dst);
        vfs.files.set(dst, data);
        return data.length;
      },
      removeFile: async (p) => {
        const np = normVfsPath(p);
        if (!vfs.files.has(np)) throw new Error(`No such file or directory: ${p}`);
        vfs.files.delete(np);
      },
      createDir: async (p) => {
        const np = normVfsPath(p);
        vfs.dirs.add(np);
      },
      createDirAll: async (p) => {
        const np = normVfsPath(p);
        ensureParentVfsDirs(`${np}/_`);
        vfs.dirs.add(np);
      },
      removeDirAll: async (p) => {
        const np = normVfsPath(p);
        const prefix = np === '/' ? '/' : `${np}/`;
        let found = vfs.dirs.has(np);
        vfs.dirs.delete(np);
        for (const d of [...vfs.dirs]) {
          if (d.startsWith(prefix)) {
            vfs.dirs.delete(d);
            found = true;
          }
        }
        for (const f of [...vfs.files.keys()]) {
          if (f.startsWith(prefix)) {
            vfs.files.delete(f);
            found = true;
          }
        }
        if (!found) throw new Error(`No such file or directory: ${p}`);
      },
      exists: async (p) => {
        const np = normVfsPath(p);
        return vfs.files.has(np) || vfs.dirs.has(np);
      },
      isFile: async (p) => vfs.files.has(normVfsPath(p)),
      isDir: async (p) => vfs.dirs.has(normVfsPath(p)),
      readDir: async (p) => {
        const np = normVfsPath(p);
        if (!vfs.dirs.has(np)) throw new Error(`No such directory: ${p}`);
        const prefix = np === '/' ? '/' : `${np}/`;
        const seen = new Set();
        const entries = [];
        for (const k of [...vfs.files.keys(), ...vfs.dirs]) {
          if (k.startsWith(prefix) && k !== np) {
            const rest = k.slice(prefix.length);
            const first = rest.split('/')[0];
            if (first && !seen.has(first)) {
              seen.add(first);
              entries.push({ name: first, path: `${String(p).replace(/\/$/, '')}/${first}` });
            }
          }
        }
        return entries;
      },
    };
  }

  // Virtual Async Loopback Networking for std::net
  let nextNetPort = 40000;
  const tcpListeners = new Map(); // addr -> { queue: [], waiters: [] }
  const udpSockets = new Map(); // addr -> { queue: [], waiters: [] }

  function createTcpStreamPair(clientAddr, serverAddr) {
    const c2s = [];
    const c2sWaiters = [];
    const s2c = [];
    const s2cWaiters = [];

    const makeEnd = (inBuf, inWaiters, outBuf, outWaiters, local, peer) => ({
      localAddr: local,
      peerAddr: peer,
      write: (bytes) => {
        const copy = new Uint8Array(bytes);
        if (outWaiters.length > 0) {
          outWaiters.shift()(copy);
        } else {
          outBuf.push(copy);
        }
        return copy.length;
      },
      readChunk: async () => {
        if (inBuf.length > 0) return inBuf.shift();
        return new Promise((resolve) => inWaiters.push(resolve));
      },
      drainAvailable: () => {
        if (inBuf.length === 0) return new Uint8Array(0);
        const total = inBuf.reduce((acc, c) => acc + c.length, 0);
        const out = new Uint8Array(total);
        let offset = 0;
        while (inBuf.length > 0) {
          const chunk = inBuf.shift();
          out.set(chunk, offset);
          offset += chunk.length;
        }
        return out;
      },
    });

    return {
      client: makeEnd(s2c, s2cWaiters, c2s, c2sWaiters, clientAddr, serverAddr),
      server: makeEnd(c2s, c2sWaiters, s2c, s2cWaiters, serverAddr, clientAddr),
    };
  }

  // Registries & Built-in Extern "C" FFI
  const typeDefs = new Map(); // name -> StructItem | EnumItem + derives
  const traitDefs = new Map(); // name -> TraitItem
  const inherentImpls = new Map(); // typeName -> Map(methodName -> FnItem)
  const traitImpls = new Map(); // `${typeName}::${traitName}` -> Map(methodName -> FnItem)
  const typeAliases = new Map();
  const functions = new Map();
  const externFns = new Map();
  const globalScope = new Scope(null);
  const importedNames = new Map(); // shortName -> full path segments

  const BUILTIN_JS_MATH_FFI = {
    abs: (x) => Math.abs(Number(x)),
    labs: (x) => BigInt(Math.abs(Number(x))),
    fabs: (x) => Math.abs(Number(x)),
    sqrt: (x) => Math.sqrt(Number(x)),
    sin: (x) => Math.sin(Number(x)),
    cos: (x) => Math.cos(Number(x)),
    tan: (x) => Math.tan(Number(x)),
    pow: (x, y) => Math.pow(Number(x), Number(y)),
    floor: (x) => Math.floor(Number(x)),
    ceil: (x) => Math.ceil(Number(x)),
    round: (x) => Math.round(Number(x)),
  };

  // Register built-in traits
  const BUILTIN_TRAITS = new Set(['Debug', 'Display', 'Clone', 'Copy', 'PartialEq', 'Eq', 'PartialOrd', 'Ord', 'Default', 'ToString']);

  function registerItem(item, targetScope = globalScope, modPath = []) {
    switch (item.kind) {
      case 'ExpandedItems':
        for (const sub of item.items) registerItem(sub, targetScope, modPath);
        break;
      case 'MacroRulesItem':
        break;
      case 'ModItem': {
        const isCfgTest = (item.attrs || []).some((a) => a.name === 'cfg' && a.args.includes('test'));
        if (isCfgTest && !testMode) break;
        const nextPath = [...modPath, item.name];
        for (const sub of item.items || []) {
          registerItem(sub, targetScope, nextPath);
        }
        break;
      }
      case 'ExternBlockItem': {
        for (const fnSig of item.items || []) {
          externFns.set(fnSig.name, fnSig);
          const customImpl = options.externFns?.[fnSig.name] || BUILTIN_JS_MATH_FFI[fnSig.name];
          const retRuntime = fnSig.retType ? astTypeToRuntime(fnSig.retType, typeAliases) : primitiveType('i32');
          const nativeVal = makeValue(fnType([], retRuntime, false, true), {
            name: fnSig.name,
            isUnsafe: true,
            native: async (args, _ta, callLoc) => {
              if (!customImpl) {
                throw new RustError(
                  'CompileError',
                  `extern "C" symbol \`${fnSig.name}\` is a native C/OS symbol unavailable in WebRust (provide a JS binding via \`options.externFns\` to bridge it)`,
                  callLoc
                );
              }
              const jsArgs = args.map((a) => {
                const u = unwrapRefVal(a);
                return typeof u.value === 'bigint' ? Number(u.value) : u.value;
              });
              const res = await customImpl(...jsArgs);
              if (retRuntime.kind === 'primitive' && retRuntime.name === '()') {
                return makeValue(primitiveType('()'), undefined);
              }
              if (isIntType(retRuntime)) {
                return makeValue(retRuntime, checkIntBounds(retRuntime.name, BigInt(Math.trunc(Number(res))), callLoc));
              }
              if (isFloatType(retRuntime)) {
                return makeValue(retRuntime, retRuntime.name === 'f32' ? Math.fround(Number(res)) : Number(res));
              }
              return makeValue(retRuntime, res);
            },
          });
          functions.set(fnSig.name, { __nativeExtern: nativeVal, attrs: fnSig.attrs || [], isUnsafe: true });
        }
        break;
      }
      case 'UseItem':
        for (const p of item.paths) {
          const joined = p.segments.join('::');
          if (isBlockedNativePath(joined)) {
            throw new RustError(
              'CompileError',
              `\`${joined}\` is a native OS/hardware API unavailable in WebRust (cannot run in a browser)`,
              item.loc
            );
          }
          const last = p.segments[p.segments.length - 1];
          const localName = p.alias || last;
          if (last === '*') {
            const enumName = p.segments[p.segments.length - 2];
            const def = typeDefs.get(enumName);
            if (def && def.kind === 'EnumItem') {
              for (const v of def.variants) {
                importedNames.set(v.name, [enumName, v.name]);
              }
            }
          } else {
            importedNames.set(localName, p.segments);
          }
        }
        break;
      case 'StructItem':
      case 'EnumItem': {
        const derives = new Set();
        for (const attr of item.attrs || []) {
          if (attr.name === 'derive') {
            for (const a of attr.args) derives.add(a);
          }
        }
        const enriched = { ...item, derives };
        typeDefs.set(item.name, enriched);
        break;
      }
      case 'TraitItem':
        traitDefs.set(item.name, item);
        break;
      case 'TypeAliasItem':
        typeAliases.set(item.name, item);
        break;
      case 'ImplItem': {
        const targetType = astTypeToRuntime(item.targetType, typeAliases);
        const typeName = targetType.name || formatRustType(targetType);
        if (item.traitPath) {
          const traitType = astTypeToRuntime(item.traitPath, typeAliases);
          const traitName = traitType.name || formatRustType(traitType);
          const key = `${typeName}::${traitName}`;
          if (!traitImpls.has(key)) traitImpls.set(key, new Map());
          const map = traitImpls.get(key);
          for (const member of item.items) {
            if (member.kind === 'FnItem') {
              map.set(member.name, member);
            }
          }
        } else {
          if (!inherentImpls.has(typeName)) inherentImpls.set(typeName, new Map());
          const map = inherentImpls.get(typeName);
          for (const member of item.items) {
            if (member.kind === 'FnItem') {
              map.set(member.name, member);
            }
          }
        }
        break;
      }
      case 'FnItem': {
        const isTest = (item.attrs || []).some((a) => a.name === 'test');
        if (isTest) {
          testItems.push({ fnItem: item, fullName: [...modPath, item.name].join('::') });
        }
        if (targetScope === globalScope) {
          functions.set(item.name, item);
        }
        targetScope.items.set(item.name, item);
        break;
      }
      default:
        break;
    }
  }

  // First pass: register all top-level definitions
  for (const item of ast.items) {
    registerItem(item, globalScope);
  }

  // Evaluate top-level const/static
  for (const item of ast.items) {
    if (item.kind === 'ConstItem' || item.kind === 'StaticItem') {
      let val = await evalExpr(item.init, globalScope);
      if (item.ty) {
        val = coerceLiteralToType(val, astTypeToRuntime(item.ty, typeAliases), item.loc);
      }
      globalScope.define(item.name, val, Boolean(item.mutable));
    }
  }

  // Clone helper for Rust `.clone()` and `#[derive(Clone)]`
  function cloneRustValue(val, loc = null) {
    const v = unwrapRefVal(val);
    switch (v.type.kind) {
      case 'primitive':
        return makeValue(v.type, v.value);
      case 'ptr':
      case 'duration':
      case 'instant':
      case 'system_time':
      case 'ipv4_addr':
      case 'ipv6_addr':
      case 'ip_addr':
      case 'socket_addr':
      case 'socket_addr_v4':
      case 'socket_addr_v6':
      case 'fs_path':
        return makeValue(v.type, v.value);
      case 'wrapping':
      case 'saturating':
      case 'nonzero':
        return makeValue(v.type, { inner: cloneRustValue(v.value.inner, loc) });
      case 'cow':
        return makeValue(v.type, { owned: true, inner: cloneRustValue(v.value.inner, loc) });
      case 'tuple':
        return makeValue(v.type, v.value.map((el) => cloneRustValue(el, loc)));
      case 'array':
        return makeValue(v.type, v.value.map((el) => cloneRustValue(el, loc)));
      case 'vec':
      case 'vec_deque':
      case 'linked_list':
      case 'binary_heap':
        return makeValue(v.type, v.value.map((el) => cloneRustValue(el, loc)));
      case 'hashmap':
      case 'btree_map': {
        const m = new Map();
        for (const [k, entry] of v.value.entries()) {
          m.set(k, { key: cloneRustValue(entry.key, loc), val: cloneRustValue(entry.val, loc) });
        }
        return makeValue(v.type, m);
      }
      case 'hashset':
      case 'btree_set': {
        const s = new Map();
        for (const [k, item] of v.value.entries()) {
          s.set(k, cloneRustValue(item, loc));
        }
        return makeValue(v.type, s);
      }
      case 'option':
        return v.value === null ? makeValue(v.type, null) : makeValue(v.type, cloneRustValue(v.value, loc));
      case 'result':
        return makeValue(v.type, { ok: v.value.ok, val: cloneRustValue(v.value.val, loc) });
      case 'box':
        return makeValue(v.type, { inner: cloneRustValue(v.value.inner, loc) });
      case 'rc':
        v.value.state.strongCount += 1;
        return makeValue(v.type, {
          state: v.value.state,
          get inner() { return v.value.state.inner; },
          dropRef: () => { v.value.state.strongCount = Math.max(0, v.value.state.strongCount - 1); },
        });
      case 'arc':
        v.value.state.strongCount += 1;
        return makeValue(v.type, {
          state: v.value.state,
          get inner() { return v.value.state.inner; },
          dropRef: () => { v.value.state.strongCount = Math.max(0, v.value.state.strongCount - 1); },
        });
      case 'rc_weak':
      case 'sync_weak':
        return makeValue(v.type, v.value);
      case 'struct': {
        const def = typeDefs.get(v.type.name);
        if (def && !def.derives.has('Clone') && !def.derives.has('Copy') && !hasTraitImpl(v.type, 'Clone')) {
          throw new RustError('CompileError', `no method named \`clone\` found for struct \`${v.type.name}\` (add \`#[derive(Clone)]\`)`, loc);
        }
        if (v.value.isTuple) {
          return makeValue(v.type, {
            isTuple: true,
            tupleFields: v.value.tupleFields.map((f) => cloneRustValue(f, loc)),
          });
        }
        const fields = new Map();
        for (const [k, f] of v.value.fields.entries()) {
          fields.set(k, cloneRustValue(f, loc));
        }
        return makeValue(v.type, { isTuple: false, fields });
      }
      case 'enum': {
        const def = typeDefs.get(v.type.name);
        if (def && !def.derives.has('Clone') && !def.derives.has('Copy') && !hasTraitImpl(v.type, 'Clone')) {
          throw new RustError('CompileError', `no method named \`clone\` found for enum \`${v.type.name}\` (add \`#[derive(Clone)]\`)`, loc);
        }
        let data = null;
        if (Array.isArray(v.value.data)) {
          data = v.value.data.map((d) => cloneRustValue(d, loc));
        } else if (v.value.data instanceof Map) {
          data = new Map();
          for (const [k, d] of v.value.data.entries()) {
            data.set(k, cloneRustValue(d, loc));
          }
        }
        return makeValue(v.type, { variant: v.value.variant, data });
      }
      case 'sender':
        v.value.addRef();
        return makeValue(v.type, v.value);
      default:
        return makeValue(v.type, v.value);
    }
  }

  function hasTraitImpl(rustType, traitName) {
    const t = rustType.kind === 'ref' ? rustType.inner : rustType;
    const typeName = t.name || formatRustType(t);
    if (traitImpls.has(`${typeName}::${traitName}`)) return true;

    const def = typeDefs.get(typeName);
    if (def && def.derives.has(traitName)) return true;

    if (traitName === 'Debug' || traitName === 'Display' || traitName === 'Clone' || traitName === 'PartialEq' || traitName === 'PartialOrd' || traitName === 'Eq' || traitName === 'Ord' || traitName === 'Default') {
      if (t.kind === 'primitive') {
        if (traitName === 'Display' && t.name === '()') return false;
        return true;
      }
      if (t.kind === 'vec' || t.kind === 'hashmap' || t.kind === 'hashset' || t.kind === 'option' || t.kind === 'result' || t.kind === 'tuple' || t.kind === 'array') {
        if (traitName === 'Display') return false;
        return true;
      }
      if (def) {
        if (traitName === 'Eq' && def.derives.has('PartialEq')) return true;
        if (traitName === 'Ord' && def.derives.has('PartialOrd')) return true;
      }
    }
    return false;
  }

  function releaseBorrow(handle) {
    if (!handle || !handle.active) return;
    handle.active = false;
    if (handle.mutable) {
      if (handle.slot.mutBorrow === handle) handle.slot.mutBorrow = null;
    } else {
      handle.slot.sharedBorrows.delete(handle);
    }
  }

  function releaseScopeResources(scope, excludeDropFn = null) {
    for (const handle of scope.tempBorrows) {
      releaseBorrow(handle);
    }
    scope.tempBorrows = [];
    for (const td of scope.tempDrops) {
      if (td.fn && td.fn !== excludeDropFn) td.fn();
    }
    scope.tempDrops = [];
    for (const slot of scope.slots.values()) {
      if (slot.holdsBorrow) {
        releaseBorrow(slot.holdsBorrow);
        slot.holdsBorrow = null;
      }
      if (!slot.moved && slot.onDrop) {
        slot.onDrop();
        slot.onDrop = null;
      }
    }
  }

  // NLL liveness pruning: release borrows held by reference variables that are no longer used
  // (Lexical Drop destructors like Rc/Arc/Ref/MutexGuard stay alive until scope exit or explicit drop().)
  function pruneDeadBorrowsInScope(scope, currentStmtIndex, stmts, tailExpr) {
    if (!stmts) return;
    const futureNodes = stmts.slice(currentStmtIndex);
    if (tailExpr) futureNodes.push(tailExpr);

    for (const slot of scope.slots.values()) {
      if (slot.holdsBorrow && slot.holdsBorrow.active) {
        if (!astReferencesIdent(futureNodes, slot.name)) {
          releaseBorrow(slot.holdsBorrow);
          slot.holdsBorrow = null;
        }
      }
    }
  }

  function checkNotBorrowedForMutation(slot, loc) {
    if (slot.mutBorrow && slot.mutBorrow.active) {
      throw new RustError(
        'BorrowError',
        `cannot mutate \`${slot.name}\` because it is mutably borrowed`,
        loc
      );
    }
    if (slot.sharedBorrows.size > 0) {
      throw new RustError(
        'BorrowError',
        `cannot assign to \`${slot.name}\` because it is borrowed`,
        loc
      );
    }
  }

  function checkNotBorrowedForMove(slot, loc) {
    if (slot.mutBorrow && slot.mutBorrow.active) {
      throw new RustError(
        'BorrowError',
        `cannot move out of \`${slot.name}\` because it is borrowed`,
        loc
      );
    }
    if (slot.sharedBorrows.size > 0) {
      throw new RustError(
        'BorrowError',
        `cannot move out of \`${slot.name}\` because it is borrowed`,
        loc
      );
    }
  }

  function readSlotValue(slot, loc, consume = false) {
    if (slot.moved) {
      throw new RustError('BorrowError', `use of moved value: \`${slot.name}\``, loc);
    }
    const val = slot.cell.val;
    if (consume && !isCopyType(val.type, typeDefs)) {
      checkNotBorrowedForMove(slot, loc);
      slot.moved = true;
      slot.movedLoc = loc;
    }
    return val;
  }

  function bindPattern(pattern, val, scope, mutableDefault = false, loc = null, holdsBorrow = null) {
    const v = val;
    switch (pattern.kind) {
      case 'WildcardPattern':
      case 'RestPattern':
        return true;
      case 'IdentPattern': {
        // Check if pattern is actually a unit enum variant like `None`
        const unitMatch = tryMatchUnitVariant(pattern.name, v);
        if (unitMatch !== null) return unitMatch;
        const slot = scope.define(pattern.name, v, pattern.mutable || mutableDefault, holdsBorrow);
        if (v.type.kind === 'ref' && v.value?.handle) {
          slot.holdsBorrow = v.value.handle;
        }
        if ((v.type.kind === 'mutex_guard' || v.type.kind === 'refcell_borrow' || v.type.kind === 'refcell_borrow_mut') && v.value?.unlock) {
          slot.onDrop = v.value.unlock;
        }
        if (v.type.kind === 'sender' && v.value?.close) {
          slot.onDrop = v.value.close;
        }
        if ((v.type.kind === 'rc' || v.type.kind === 'arc') && v.value?.dropRef) {
          slot.onDrop = v.value.dropRef;
        }
        return true;
      }
      case 'TuplePattern': {
        const inner = unwrapRefVal(v);
        if (inner.type.kind !== 'tuple' || inner.value.length !== pattern.elements.length) return false;
        for (let i = 0; i < pattern.elements.length; i++) {
          if (!bindPattern(pattern.elements[i], inner.value[i], scope, mutableDefault, loc)) return false;
        }
        return true;
      }
      case 'SlicePattern': {
        const inner = unwrapRefVal(v);
        if (inner.type.kind !== 'array' && inner.type.kind !== 'vec' && inner.type.kind !== 'slice') return false;
        const restIdx = pattern.elements.findIndex((p) => p.kind === 'RestPattern');
        if (restIdx === -1) {
          if (inner.value.length !== pattern.elements.length) return false;
          for (let i = 0; i < pattern.elements.length; i++) {
            if (!bindPattern(pattern.elements[i], inner.value[i], scope, mutableDefault, loc)) return false;
          }
          return true;
        }
        const before = pattern.elements.slice(0, restIdx);
        const after = pattern.elements.slice(restIdx + 1);
        if (inner.value.length < before.length + after.length) return false;
        for (let i = 0; i < before.length; i++) {
          if (!bindPattern(before[i], inner.value[i], scope, mutableDefault, loc)) return false;
        }
        for (let j = 0; j < after.length; j++) {
          const idx = inner.value.length - after.length + j;
          if (!bindPattern(after[j], inner.value[idx], scope, mutableDefault, loc)) return false;
        }
        return true;
      }
      case 'RefPattern': {
        const inner = unwrapRefVal(v);
        return bindPattern(pattern.inner, inner, scope, pattern.mutable, loc);
      }
      case 'LiteralPattern': {
        const inner = unwrapRefVal(v);
        if (pattern.litType === 'int' && isIntType(inner.type)) return inner.value === pattern.value;
        if (pattern.litType === 'float' && isFloatType(inner.type)) return inner.value === pattern.value;
        if (pattern.litType === 'bool' && inner.type.name === 'bool') return inner.value === pattern.value;
        if (pattern.litType === 'char' && inner.type.name === 'char') return inner.value === pattern.value;
        if (pattern.litType === 'string' && (inner.type.name === '&str' || inner.type.name === 'String')) {
          return inner.value === pattern.value;
        }
        return false;
      }
      case 'RangePattern': {
        const inner = unwrapRefVal(v);
        if (pattern.start.litType === 'int' && isIntType(inner.type)) {
          return pattern.inclusive
            ? inner.value >= pattern.start.value && inner.value <= pattern.end.value
            : inner.value >= pattern.start.value && inner.value < pattern.end.value;
        }
        if (pattern.start.litType === 'char' && inner.type.name === 'char') {
          return pattern.inclusive
            ? inner.value >= pattern.start.value && inner.value <= pattern.end.value
            : inner.value >= pattern.start.value && inner.value < pattern.end.value;
        }
        return false;
      }
      case 'OrPattern': {
        for (const p of pattern.patterns) {
          const tempScope = new Scope(scope);
          if (bindPattern(p, v, tempScope, mutableDefault, loc)) {
            for (const [k, s] of tempScope.slots.entries()) {
              scope.slots.set(k, s);
            }
            return true;
          }
        }
        return false;
      }
      case 'PathPattern': {
        const segs = pattern.path;
        const inner = unwrapRefVal(v);
        const variantName = segs[segs.length - 1];
        if (inner.type.kind === 'option' && variantName === 'None') return inner.value === null;
        if (inner.type.kind === 'enum' && inner.value.variant === variantName && !inner.value.data) {
          return true;
        }
        return false;
      }
      case 'TupleStructPattern': {
        const segs = pattern.path;
        const inner = unwrapRefVal(v);
        const name = segs[segs.length - 1];
        if (inner.type.kind === 'option' && name === 'Some') {
          if (inner.value === null || pattern.args.length !== 1) return false;
          return bindPattern(pattern.args[0], inner.value, scope, mutableDefault, loc);
        }
        if (inner.type.kind === 'result' && (name === 'Ok' || name === 'Err')) {
          const wantOk = name === 'Ok';
          if (inner.value.ok !== wantOk || pattern.args.length !== 1) return false;
          return bindPattern(pattern.args[0], inner.value.val, scope, mutableDefault, loc);
        }
        if (inner.type.kind === 'enum' && inner.value.variant === name && Array.isArray(inner.value.data)) {
          if (inner.value.data.length !== pattern.args.length) return false;
          for (let i = 0; i < pattern.args.length; i++) {
            if (!bindPattern(pattern.args[i], inner.value.data[i], scope, mutableDefault, loc)) return false;
          }
          return true;
        }
        if (inner.type.kind === 'struct' && inner.type.name === name && inner.value.isTuple) {
          if (inner.value.tupleFields.length !== pattern.args.length) return false;
          for (let i = 0; i < pattern.args.length; i++) {
            if (!bindPattern(pattern.args[i], inner.value.tupleFields[i], scope, mutableDefault, loc)) return false;
          }
          return true;
        }
        return false;
      }
      case 'StructPattern': {
        const segs = pattern.path;
        const inner = unwrapRefVal(v);
        const name = segs[segs.length - 1];
        let fieldsMap = null;
        if (inner.type.kind === 'struct' && inner.type.name === name && !inner.value.isTuple) {
          fieldsMap = inner.value.fields;
        } else if (inner.type.kind === 'enum' && inner.value.variant === name && inner.value.data instanceof Map) {
          fieldsMap = inner.value.data;
        }
        if (!fieldsMap) return false;
        for (const f of pattern.fields) {
          if (!fieldsMap.has(f.name)) return false;
          if (!bindPattern(f.pattern, fieldsMap.get(f.name), scope, mutableDefault, loc)) return false;
        }
        return true;
      }
      default:
        return false;
    }
  }

  function tryMatchUnitVariant(name, val) {
    const inner = unwrapRefVal(val);
    if (name === 'None' && inner.type.kind === 'option') {
      return inner.value === null;
    }
    if (inner.type.kind === 'enum') {
      const def = typeDefs.get(inner.type.name);
      const isUnitVariant = def?.variants.some((v) => v.name === name && v.variantKind === 'unit');
      if (isUnitVariant) {
        return inner.value.variant === name && !inner.value.data;
      }
    }
    if (importedNames.has(name) && inner.type.kind === 'enum') {
      const segs = importedNames.get(name);
      if (segs[segs.length - 1] === name) {
        return inner.value.variant === name;
      }
    }
    return null; // Not a unit variant -> treat as variable binding
  }

  function checkMatchExhaustiveness(scrutineeVal, arms, loc) {
    const inner = unwrapRefVal(scrutineeVal);
    const hasCatchAll = arms.some(
      (arm) =>
        !arm.guard &&
        (arm.pattern.kind === 'WildcardPattern' ||
          (arm.pattern.kind === 'IdentPattern' && tryMatchUnitVariant(arm.pattern.name, inner) === null))
    );
    if (hasCatchAll) return;

    const collectPatternNames = (pat, out = new Set()) => {
      if (pat.kind === 'OrPattern') {
        pat.patterns.forEach((p) => collectPatternNames(p, out));
      } else if (pat.kind === 'LiteralPattern') {
        out.add(String(pat.value));
      } else if (pat.kind === 'IdentPattern') {
        out.add(pat.name);
      } else if (pat.kind === 'PathPattern') {
        out.add(pat.path[pat.path.length - 1]);
      } else if (pat.kind === 'TupleStructPattern' || pat.kind === 'StructPattern') {
        out.add(pat.path[pat.path.length - 1]);
      }
      return out;
    };

    const covered = new Set();
    for (const arm of arms) {
      if (!arm.guard) collectPatternNames(arm.pattern, covered);
    }

    if (inner.type.kind === 'primitive' && inner.type.name === 'bool') {
      if (!covered.has('true') || !covered.has('false')) {
        throw new RustError('CompileError', 'non-exhaustive patterns: `true` and `false` must both be covered', loc);
      }
    } else if (inner.type.kind === 'option') {
      if (!covered.has('Some') || !covered.has('None')) {
        throw new RustError('CompileError', 'non-exhaustive patterns: `Some(_)` and `None` must both be covered', loc);
      }
    } else if (inner.type.kind === 'result') {
      if (!covered.has('Ok') || !covered.has('Err')) {
        throw new RustError('CompileError', 'non-exhaustive patterns: `Ok(_)` and `Err(_)` must both be covered', loc);
      }
    } else if (inner.type.kind === 'enum') {
      const def = typeDefs.get(inner.type.name);
      if (def) {
        const missing = def.variants.filter((v) => !covered.has(v.name)).map((v) => v.name);
        if (missing.length > 0) {
          throw new RustError(
            'CompileError',
            `non-exhaustive patterns: \`${missing.join('`, `')}\` not covered`,
            loc
          );
        }
      }
    }
  }

  function findMethodDef(rustType, methodName) {
    const t = rustType.kind === 'ref' || rustType.kind === 'mutex_guard' ? rustType.inner : rustType;
    const typeName = t.name || formatRustType(t);
    const inherent = inherentImpls.get(typeName);
    if (inherent && inherent.has(methodName)) {
      return { fnItem: inherent.get(methodName), traitName: null };
    }
    for (const [key, map] of traitImpls.entries()) {
      if (key.startsWith(`${typeName}::`) && map.has(methodName)) {
        const traitName = key.split('::')[1];
        return { fnItem: map.get(methodName), traitName };
      }
    }
    // Check default methods on implemented traits
    for (const [key] of traitImpls.entries()) {
      if (key.startsWith(`${typeName}::`)) {
        const traitName = key.split('::')[1];
        const tDef = traitDefs.get(traitName);
        const defMethod = tDef?.methods.find((m) => m.name === methodName && m.body);
        if (defMethod) return { fnItem: defMethod, traitName };
      }
    }
    return null;
  }

  async function invokeCallable(fnVal, args, typeArgs = [], callLoc = null) {
    if (fnVal.type.kind !== 'fn') {
      throw new RustError('TypeError', `expected function, found \`${formatRustType(fnVal.type)}\``, callLoc);
    }
    const fnObj = fnVal.value;
    if (fnObj.isUnsafe && unsafeDepth === 0) {
      throw new RustError(
        'CompileError',
        `call to unsafe function \`${fnObj.name || 'extern'}\` is unsafe and requires unsafe function or block`,
        callLoc
      );
    }
    if (fnObj.native) {
      return fnObj.native(args, typeArgs, callLoc);
    }

    const { fnItem, closureNode, capturedScope, selfBinding } = fnObj;

    if (closureNode) {
      const callScope = new Scope(capturedScope);
      if (closureNode.params.length !== args.length) {
        throw new RustError(
          'CompileError',
          `this closure takes ${closureNode.params.length} argument(s) but ${args.length} were supplied`,
          callLoc
        );
      }
      for (let i = 0; i < closureNode.params.length; i++) {
        let argVal = args[i];
        if (closureNode.params[i].ty) {
          argVal = coerceLiteralToType(argVal, astTypeToRuntime(closureNode.params[i].ty, typeAliases), callLoc);
        }
        bindPattern(closureNode.params[i].pattern, argVal, callScope, false, callLoc);
      }
      const expectedRet = closureNode.retType ? astTypeToRuntime(closureNode.retType, typeAliases) : null;
      try {
        let res = await evalExpr(closureNode.body, callScope);
        if (expectedRet) res = coerceLiteralToType(res, expectedRet, callLoc);
        return res;
      } catch (sig) {
        if (sig instanceof ReturnSignal) {
          let retVal = sig.value;
          if (expectedRet) retVal = coerceLiteralToType(retVal, expectedRet, callLoc);
          return retVal;
        }
        throw sig;
      } finally {
        releaseScopeResources(callScope);
      }
    }

    if (fnItem.isUnsafe && unsafeDepth === 0) {
      throw new RustError(
        'CompileError',
        `call to unsafe function \`${fnItem.name}\` is unsafe and requires unsafe function or block`,
        callLoc
      );
    }

    // Named function / method (`fnItem`)
    const genericEnv = new Map();
    if (fnItem.generics && fnItem.generics.length > 0) {
      for (let i = 0; i < fnItem.generics.length; i++) {
        const gParam = fnItem.generics[i];
        let boundType = typeArgs[i] || null;
        if (!boundType) {
          for (let pIdx = 0; pIdx < fnItem.params.length; pIdx++) {
            const pTy = fnItem.params[pIdx].ty;
            if (pTy?.kind === 'PathType' && pTy.path.segments[0]?.name === gParam.name && args[pIdx]) {
              boundType = args[pIdx].type;
              break;
            }
            if (pTy?.kind === 'RefType' && pTy.inner?.kind === 'PathType' && pTy.inner.path.segments[0]?.name === gParam.name && args[pIdx]) {
              boundType = args[pIdx].type.kind === 'ref' ? args[pIdx].type.inner : args[pIdx].type;
              break;
            }
          }
        }
        if (boundType) {
          for (const boundPath of gParam.bounds || []) {
            const traitName = boundPath.segments[boundPath.segments.length - 1].name;
            if (!hasTraitImpl(boundType, traitName)) {
              throw new RustError(
                'CompileError',
                `the trait bound \`${formatRustType(boundType)}: ${traitName}\` is not satisfied`,
                callLoc
              );
            }
          }
          genericEnv.set(gParam.name, boundType);
        }
      }
    }

    const runFnBody = async () => {
      const fnScope = new Scope(capturedScope || globalScope);
      if (selfBinding) {
        fnScope.define('self', selfBinding.val, selfBinding.mutable);
      }
      if (fnItem.params.length !== args.length) {
        throw new RustError(
          'CompileError',
          `function \`${fnItem.name}\` takes ${fnItem.params.length} argument(s) but ${args.length} were supplied`,
          callLoc
        );
      }
      for (let i = 0; i < fnItem.params.length; i++) {
        const paramDef = fnItem.params[i];
        const expectedParamType = astTypeToRuntime(paramDef.ty, typeAliases, genericEnv);
        const coerced = coerceLiteralToType(args[i], expectedParamType, callLoc);
        bindPattern(paramDef.pattern, coerced, fnScope, false, callLoc);
      }

      const expectedRetType = fnItem.retType
        ? astTypeToRuntime(fnItem.retType, typeAliases, genericEnv)
        : primitiveType('()');

      if (fnItem.isUnsafe) unsafeDepth++;
      try {
        let res = await evalBlock(fnItem.body, fnScope);
        res = coerceLiteralToType(res, expectedRetType, callLoc);
        return res;
      } catch (sig) {
        if (sig instanceof ReturnSignal) {
          return coerceLiteralToType(sig.value, expectedRetType, callLoc);
        }
        throw sig;
      } finally {
        if (fnItem.isUnsafe) unsafeDepth--;
        releaseScopeResources(fnScope);
      }
    };

    if (fnItem.isAsync) {
      const expectedRetType = fnItem.retType
        ? astTypeToRuntime(fnItem.retType, typeAliases, genericEnv)
        : primitiveType('()');
      const promise = runFnBody();
      promise.catch(() => {});
      return makeValue(futureType(expectedRetType), { promise });
    }

    return runFnBody();
  }

  async function evalBlock(block, parentScope) {
    const scope = new Scope(parentScope);
    let tailVal = null;
    try {
      for (let i = 0; i < block.stmts.length; i++) {
        const stmt = block.stmts[i];
        pruneDeadBorrowsInScope(scope, i, block.stmts, block.tailExpr);

        if (stmt.kind === 'ItemStmt') {
          registerItem(stmt.item, scope);
        } else if (stmt.kind === 'LetStmt') {
          let val = stmt.init ? await evalExpr(stmt.init, scope, { consume: true }) : makeValue(unknownType(), undefined);
          if (stmt.ty) {
            const targetTy = astTypeToRuntime(stmt.ty, typeAliases);
            val = coerceLiteralToType(val, targetTy, stmt.loc);
          } else if (val.isUntypedLiteral) {
            val = makeValue(val.type, val.value);
          }

          const matched = bindPattern(stmt.pattern, val, scope, false, stmt.loc);
          if (!matched) {
            if (stmt.elseBranch) {
              await evalBlock(stmt.elseBranch, scope);
              throw new RustError('Panic', '`let ... else` branch diverged without returning/breaking', stmt.loc);
            }
            throw new RustError('CompileError', 'refutable pattern in local `let` binding', stmt.loc);
          }
          // Release any temporary borrows from RHS that weren't moved into the pattern binding
          for (const h of scope.tempBorrows) {
            let kept = false;
            for (const s of scope.slots.values()) {
              if (s.holdsBorrow === h) kept = true;
            }
            if (!kept) releaseBorrow(h);
          }
          scope.tempBorrows = [];
          for (const td of scope.tempDrops) {
            let kept = false;
            for (const s of scope.slots.values()) {
              if (s.onDrop === td.fn) kept = true;
            }
            if (!kept) td.fn();
          }
          scope.tempDrops = [];
        } else if (stmt.kind === 'ExprStmt') {
          await evalExpr(stmt.expr, scope);
          for (const h of scope.tempBorrows) releaseBorrow(h);
          scope.tempBorrows = [];
          for (const td of scope.tempDrops) td.fn();
          scope.tempDrops = [];
        }
      }

      if (block.tailExpr) {
        tailVal = await evalExpr(block.tailExpr, scope, { consume: true });
        return tailVal;
      }
      return makeValue(primitiveType('()'), undefined);
    } finally {
      const keepDrop = tailVal?.value?.unlock || null;
      if (keepDrop && scope.parent) {
        scope.parent.tempDrops.push({ fn: keepDrop });
      }
      releaseScopeResources(scope, keepDrop);
    }
  }

  function resolvePlace(expr, scope, loc) {
    if (expr.kind === 'PathExpr' && expr.segments.length === 1) {
      const name = expr.segments[0].name;
      const found = scope.lookupSlot(name);
      if (!found) {
        throw new RustError('CompileError', `cannot find value \`${name}\` in this scope`, loc);
      }
      return { kind: 'slot', slot: found.slot };
    }
    if (expr.kind === 'UnaryExpr' && expr.op === '*') {
      return { kind: 'deref', targetExpr: expr.expr };
    }
    if (expr.kind === 'FieldExpr') {
      return { kind: 'field', targetExpr: expr.target, field: expr.field, isTupleIndex: expr.isTupleIndex };
    }
    if (expr.kind === 'IndexExpr') {
      return { kind: 'index', targetExpr: expr.target, indexExpr: expr.index };
    }
    return null;
  }

  async function assignToPlace(placeNode, newVal, op, scope, loc) {
    if (placeNode.kind === 'PathExpr' && placeNode.segments.length === 1) {
      const name = placeNode.segments[0].name;
      const found = scope.lookupSlot(name);
      if (!found) throw new RustError('CompileError', `cannot find value \`${name}\` in this scope`, loc);
      const { slot } = found;
      if (!slot.mutable) {
        throw new RustError('CompileError', `cannot assign twice to immutable variable \`${name}\``, loc);
      }
      checkNotBorrowedForMutation(slot, loc);
      if (op === '=') {
        slot.cell.val = coerceLiteralToType(newVal, slot.cell.val.type, loc);
        slot.moved = false;
      } else {
        const computed = computeBinaryOp(op.slice(0, -1), slot.cell.val, newVal, loc);
        slot.cell.val = computed;
      }
      return makeValue(primitiveType('()'), undefined);
    }

    if (placeNode.kind === 'UnaryExpr' && placeNode.op === '*') {
      const refVal = await evalExpr(placeNode.expr, scope);
      if (refVal.type.kind === 'ptr') {
        if (unsafeDepth === 0) {
          throw new RustError('CompileError', 'dereference of raw pointer is unsafe and requires unsafe function or block', loc);
        }
        if (!refVal.type.mutable) {
          throw new RustError('CompileError', 'cannot assign to `*...`, which is behind a `*const` pointer', loc);
        }
        const cur = refVal.value.get();
        const nextVal = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
        refVal.value.set(nextVal);
        return makeValue(primitiveType('()'), undefined);
      }
      if (refVal.type.kind === 'ref' || refVal.type.kind === 'refcell_borrow' || refVal.type.kind === 'rwlock_read_guard') {
        if (refVal.type.kind === 'refcell_borrow' || refVal.type.kind === 'rwlock_read_guard' || !refVal.type.mutable) {
          throw new RustError('BorrowError', 'cannot assign to `*...`, which is behind a `&` reference', loc);
        }
        const cur = refVal.value.get();
        const nextVal = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
        refVal.value.set(nextVal);
        return makeValue(primitiveType('()'), undefined);
      }
      if (refVal.type.kind === 'mutex_guard' || refVal.type.kind === 'refcell_borrow_mut' || refVal.type.kind === 'rwlock_write_guard') {
        const cur = refVal.value.get();
        const nextVal = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
        refVal.value.set(nextVal);
        return makeValue(primitiveType('()'), undefined);
      }
      if (refVal.type.kind === 'box') {
        const cur = refVal.value.inner;
        const nextVal = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
        refVal.value.inner = nextVal;
        return makeValue(primitiveType('()'), undefined);
      }
      throw new RustError('TypeError', `type \`${formatRustType(refVal.type)}\` cannot be dereferenced`, loc);
    }

    if (placeNode.kind === 'FieldExpr') {
      const targetRef = await evalPlaceRef(placeNode.target, scope, true, loc);
      const targetVal = unwrapRefVal(targetRef);
      if (targetVal.type.kind === 'struct') {
        if (placeNode.isTupleIndex) {
          const idx = Number(placeNode.field);
          const cur = targetVal.value.tupleFields[idx];
          targetVal.value.tupleFields[idx] = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
          return makeValue(primitiveType('()'), undefined);
        }
        const cur = targetVal.value.fields.get(placeNode.field);
        if (!cur) throw new RustError('CompileError', `no field \`${placeNode.field}\` on type \`${targetVal.type.name}\``, loc);
        targetVal.value.fields.set(
          placeNode.field,
          op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc)
        );
        return makeValue(primitiveType('()'), undefined);
      }
    }

    if (placeNode.kind === 'IndexExpr') {
      const targetRef = await evalPlaceRef(placeNode.target, scope, true, loc);
      const targetVal = unwrapRefVal(targetRef);
      const idxVal = unwrapRefVal(await evalExpr(placeNode.index, scope));
      const idx = Number(idxVal.value);
      if (targetVal.type.kind === 'vec' || targetVal.type.kind === 'array') {
        if (idx < 0 || idx >= targetVal.value.length) {
          throw new RustError('Panic', `index out of bounds: the len is ${targetVal.value.length} but the index is ${idx}`, loc);
        }
        const cur = targetVal.value[idx];
        targetVal.value[idx] = op === '=' ? coerceLiteralToType(newVal, cur.type, loc) : computeBinaryOp(op.slice(0, -1), cur, newVal, loc);
        return makeValue(primitiveType('()'), undefined);
      }
    }

    throw new RustError('CompileError', 'invalid left-hand side of assignment', loc);
  }

  async function evalPlaceRef(expr, scope, mutable, loc) {
    if (expr.kind === 'PathExpr' && expr.segments.length === 1) {
      const name = expr.segments[0].name;
      const found = scope.lookupSlot(name);
      if (!found) throw new RustError('CompileError', `cannot find value \`${name}\` in this scope`, loc);
      const { slot } = found;
      if (slot.moved) throw new RustError('BorrowError', `use of moved value: \`${name}\``, loc);

      if (slot.cell.val.type.kind === 'ref' || slot.cell.val.type.kind === 'mutex_guard' || slot.cell.val.type.kind === 'refcell_borrow_mut' || slot.cell.val.type.kind === 'rwlock_write_guard') {
        if (mutable && !slot.cell.val.type.mutable && slot.cell.val.type.kind === 'ref') {
          throw new RustError('BorrowError', `cannot borrow \`${name}\` as mutable, as it is behind a \`&\` reference`, loc);
        }
        return slot.cell.val;
      }

      const addr = nextPtrAddrRef.value;
      nextPtrAddrRef.value += 8n;

      if (mutable) {
        if (!slot.mutable) {
          throw new RustError('BorrowError', `cannot borrow \`${name}\` as mutable, as it is not declared as mutable`, loc);
        }
        if (slot.mutBorrow && slot.mutBorrow.active) {
          throw new RustError('BorrowError', `cannot borrow \`${name}\` as mutable more than once at a time`, loc);
        }
        if (slot.sharedBorrows.size > 0) {
          throw new RustError('BorrowError', `cannot borrow \`${name}\` as mutable because it is also borrowed as immutable`, loc);
        }
        const handle = { slot, mutable: true, active: true };
        slot.mutBorrow = handle;
        scope.tempBorrows.push(handle);
        return makeValue(refType(slot.cell.val.type, true), {
          addr,
          get: () => slot.cell.val,
          set: (v) => {
            slot.cell.val = v;
          },
          slot,
          handle,
        });
      }

      if (slot.mutBorrow && slot.mutBorrow.active) {
        throw new RustError('BorrowError', `cannot borrow \`${name}\` as immutable because it is also borrowed as mutable`, loc);
      }
      const handle = { slot, mutable: false, active: true };
      slot.sharedBorrows.add(handle);
      scope.tempBorrows.push(handle);
      return makeValue(refType(slot.cell.val.type, false), {
        addr,
        get: () => slot.cell.val,
        set: (v) => {
          if (unsafeDepth > 0) {
            slot.cell.val = v;
            return;
          }
          throw new RustError('BorrowError', 'cannot mutate behind `&` reference', loc);
        },
        slot,
        handle,
      });
    }

    // Dereference `*r`
    if (expr.kind === 'UnaryExpr' && expr.op === '*') {
      const inner = await evalExpr(expr.expr, scope);
      if (inner.type.kind === 'ref' || inner.type.kind === 'mutex_guard' || inner.type.kind === 'refcell_borrow_mut' || inner.type.kind === 'rwlock_write_guard') {
        return inner;
      }
    }

    // Fallback: evaluate value and create temporary ref
    const val = await evalExpr(expr, scope);
    if (val.type.kind === 'ref' || val.type.kind === 'mutex_guard' || val.type.kind === 'refcell_borrow_mut' || val.type.kind === 'rwlock_write_guard') return val;
    const cell = { val };
    const addr = nextPtrAddrRef.value;
    nextPtrAddrRef.value += 8n;
    return makeValue(refType(val.type, mutable), {
      addr,
      get: () => cell.val,
      set: (v) => {
        cell.val = v;
      },
    });
  }

  function computeBinaryOp(op, leftRaw, rightRaw, loc) {
    const left = unwrapRefVal(leftRaw);
    const right = unwrapRefVal(rightRaw);

    if (op === '-' && left.type.kind === 'instant' && right.type.kind === 'instant') {
      const ms = Math.max(0, left.value.tMs - right.value.tMs);
      return makeValue(durationType(), { ms, ns: BigInt(Math.round(ms * 1_000_000)) });
    }

    if (op === '==') return makeValue(primitiveType('bool'), deepEqual(left, right));
    if (op === '!=') return makeValue(primitiveType('bool'), !deepEqual(left, right));
    if (op === '<') return makeValue(primitiveType('bool'), compareRustValues(left, right, loc) < 0);
    if (op === '<=') return makeValue(primitiveType('bool'), compareRustValues(left, right, loc) <= 0);
    if (op === '>') return makeValue(primitiveType('bool'), compareRustValues(left, right, loc) > 0);
    if (op === '>=') return makeValue(primitiveType('bool'), compareRustValues(left, right, loc) >= 0);

    // Wrapping<T> and Saturating<T> operator arithmetic
    if ((left.type.kind === 'wrapping' && right.type.kind === 'wrapping') || (left.type.kind === 'saturating' && right.type.kind === 'saturating')) {
      const lIn = left.value.inner;
      const rIn = right.value.inner;
      if (isIntType(lIn.type) && isIntType(rIn.type)) {
        const tName = lIn.type.name;
        const lv = lIn.value;
        const rv = rIn.value;
        let rawRes;
        switch (op) {
          case '+': rawRes = lv + rv; break;
          case '-': rawRes = lv - rv; break;
          case '*': rawRes = lv * rv; break;
          case '/':
            if (rv === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
            rawRes = lv / rv;
            break;
          case '%':
            if (rv === 0n) throw new RustError('Panic', 'attempt to calculate the remainder with a divisor of zero', loc);
            rawRes = lv % rv;
            break;
          case '&': rawRes = lv & rv; break;
          case '|': rawRes = lv | rv; break;
          case '^': rawRes = lv ^ rv; break;
          case '<<': rawRes = lv << rv; break;
          case '>>': rawRes = lv >> rv; break;
          default:
            throw new RustError('TypeError', `unsupported operator \`${op}\` for \`${formatRustType(left.type)}\``, loc);
        }
        let finalVal;
        if (left.type.kind === 'wrapping') {
          finalVal = checkIntBounds(tName, rawRes, loc, 'wrap');
        } else {
          // saturate to integer type bounds
          const signed = tName.startsWith('i');
          const bits = tName.endsWith('8') ? 8 : tName.endsWith('16') ? 16 : tName.endsWith('32') ? 32 : tName.endsWith('128') ? 128 : 64;
          const min = signed ? -(1n << BigInt(bits - 1)) : 0n;
          const max = signed ? (1n << BigInt(bits - 1)) - 1n : (1n << BigInt(bits)) - 1n;
          finalVal = rawRes < min ? min : rawRes > max ? max : rawRes;
        }
        return makeValue(left.type, { inner: makeValue(lIn.type, finalVal) });
      }
    }

    // String + &str concatenation
    if (op === '+' && left.type.kind === 'primitive' && left.type.name === 'String' && right.type.kind === 'primitive' && (right.type.name === '&str' || right.type.name === 'String')) {
      return makeValue(primitiveType('String'), left.value + right.value);
    }

    // Numeric arithmetic
    let l = left;
    let r = right;
    if (l.isUntypedLiteral && !r.isUntypedLiteral && isNumericType(r.type)) {
      l = coerceLiteralToType(l, r.type, loc);
    } else if (r.isUntypedLiteral && !l.isUntypedLiteral && isNumericType(l.type)) {
      r = coerceLiteralToType(r, l.type, loc);
    }

    if (isIntType(l.type) && isIntType(r.type)) {
      if (!typesEqual(l.type, r.type)) {
        throw new RustError('TypeError', `mismatched integer types: \`${l.type.name}\` and \`${r.type.name}\``, loc);
      }
      let res;
      switch (op) {
        case '+': res = l.value + r.value; break;
        case '-': res = l.value - r.value; break;
        case '*': res = l.value * r.value; break;
        case '/':
          if (r.value === 0n) throw new RustError('Panic', 'attempt to divide by zero', loc);
          res = l.value / r.value;
          break;
        case '%':
          if (r.value === 0n) throw new RustError('Panic', 'attempt to calculate the remainder with a divisor of zero', loc);
          res = l.value % r.value;
          break;
        case '&': res = l.value & r.value; break;
        case '|': res = l.value | r.value; break;
        case '^': res = l.value ^ r.value; break;
        case '<<': res = l.value << r.value; break;
        case '>>': res = l.value >> r.value; break;
        default:
          throw new RustError('TypeError', `unsupported operator \`${op}\` for \`${l.type.name}\``, loc);
      }
      const checked = checkIntBounds(l.type.name, res, loc);
      const val = makeValue(l.type, checked);
      if (l.isUntypedLiteral && r.isUntypedLiteral) val.isUntypedLiteral = true;
      return val;
    }

    if (isFloatType(l.type) && isFloatType(r.type)) {
      let res;
      switch (op) {
        case '+': res = l.value + r.value; break;
        case '-': res = l.value - r.value; break;
        case '*': res = l.value * r.value; break;
        case '/': res = l.value / r.value; break;
        case '%': res = l.value % r.value; break;
        default:
          throw new RustError('TypeError', `unsupported operator \`${op}\` for \`${l.type.name}\``, loc);
      }
      const outType = l.type.name === 'f32' && r.type.name === 'f32' ? primitiveType('f32') : primitiveType('f64');
      const val = makeValue(outType, outType.name === 'f32' ? Math.fround(res) : res);
      if (l.isUntypedLiteral && r.isUntypedLiteral) val.isUntypedLiteral = true;
      return val;
    }

    if (l.type.name === 'bool' && r.type.name === 'bool') {
      if (op === '&') return makeValue(primitiveType('bool'), l.value && r.value);
      if (op === '|') return makeValue(primitiveType('bool'), l.value || r.value);
      if (op === '^') return makeValue(primitiveType('bool'), Boolean(l.value) !== Boolean(r.value));
    }

    throw new RustError(
      'TypeError',
      `cannot apply binary operator \`${op}\` to \`${formatRustType(left.type)}\` and \`${formatRustType(right.type)}\``,
      loc
    );
  }

  function makeIteratorFromValue(val, loc) {
    const v = unwrapRefVal(val);
    if (v.type.kind === 'iterator') {
      return v;
    }
    if (v.type.kind === 'range') {
      const start = v.value.start ? Number(v.value.start.value) : 0;
      const end = v.value.end ? Number(v.value.end.value) : Infinity;
      const elemType = v.type.element || primitiveType('i32');
      let cur = start;
      return makeValue(iteratorType(elemType), {
        next: async () => {
          const done = v.type.inclusive ? cur > end : cur >= end;
          if (done) return null;
          const item = makeValue(elemType, BigInt(cur));
          cur += 1;
          return item;
        },
        // Support `.rev()` on ranges
        collectAllSync: () => {
          const items = [];
          const limit = v.type.inclusive ? end + 1 : end;
          for (let i = start; i < limit; i++) {
            items.push(makeValue(elemType, BigInt(i)));
          }
          return items;
        },
      });
    }
    if (v.type.kind === 'vec' || v.type.kind === 'array' || v.type.kind === 'slice' || v.type.kind === 'vec_deque' || v.type.kind === 'linked_list' || v.type.kind === 'binary_heap') {
      let idx = 0;
      const arr = v.value;
      return makeValue(iteratorType(v.type.element), {
        next: async () => {
          if (idx >= arr.length) return null;
          return arr[idx++];
        },
      });
    }
    if (v.type.kind === 'hashset' || v.type.kind === 'btree_set') {
      const arr = v.type.kind === 'btree_set'
        ? [...v.value.values()].sort((a, b) => compareRustValues(a, b, loc))
        : [...v.value.values()];
      let idx = 0;
      return makeValue(iteratorType(v.type.element), {
        next: async () => (idx < arr.length ? arr[idx++] : null),
      });
    }
    if (v.type.kind === 'hashmap' || v.type.kind === 'btree_map') {
      const rawEntries = v.type.kind === 'btree_map'
        ? [...v.value.values()].sort((a, b) => compareRustValues(a.key, b.key, loc))
        : [...v.value.values()];
      const entries = rawEntries.map((e) =>
        makeValue(tupleType([e.key.type, e.val.type]), [e.key, e.val])
      );
      let idx = 0;
      return makeValue(iteratorType(tupleType([v.type.key, v.type.value])), {
        next: async () => (idx < entries.length ? entries[idx++] : null),
      });
    }
    if (v.type.kind === 'receiver') {
      return makeValue(iteratorType(v.type.inner), {
        next: async () => {
          const res = await v.value.recv();
          return res.value.ok ? res.value.val : null;
        },
      });
    }
    throw new RustError('TypeError', `\`${formatRustType(v.type)}\` is not an iterator`, loc);
  }

  async function drainIterator(iterVal) {
    const items = [];
    while (true) {
      const item = await iterVal.value.next();
      if (item === null) break;
      items.push(item);
    }
    return items;
  }

  async function evalIteratorMethod(iterVal, method, args, turbofish, scope, loc) {
    const iter = makeIteratorFromValue(iterVal, loc);
    switch (method) {
      case 'next': {
        const item = await iter.value.next();
        return item === null
          ? makeValue(optionType(iter.type.element), null)
          : makeValue(optionType(iter.type.element), item);
      }
      case 'map': {
        const fn = args[0];
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            const item = await iter.value.next();
            if (item === null) return null;
            return await invokeCallable(fn, [item], [], loc);
          },
        });
      }
      case 'filter': {
        const pred = args[0];
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            while (true) {
              const item = await iter.value.next();
              if (item === null) return null;
              const keep = unwrapRefVal(await invokeCallable(pred, [item], [], loc));
              if (keep.value) return item;
            }
          },
        });
      }
      case 'filter_map': {
        const fn = args[0];
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            while (true) {
              const item = await iter.value.next();
              if (item === null) return null;
              const res = unwrapRefVal(await invokeCallable(fn, [item], [], loc));
              if (res.type.kind === 'option' && res.value !== null) {
                return res.value;
              }
            }
          },
        });
      }
      case 'flat_map': {
        const fn = args[0];
        let innerIter = null;
        return makeValue(iteratorType(unknownType()), {
          next: async () => {
            while (true) {
              if (innerIter) {
                const sub = await innerIter.value.next();
                if (sub !== null) return sub;
                innerIter = null;
              }
              const item = await iter.value.next();
              if (item === null) return null;
              const mapped = await invokeCallable(fn, [item], [], loc);
              innerIter = makeIteratorFromValue(mapped, loc);
            }
          },
        });
      }
      case 'enumerate': {
        let idx = 0n;
        return makeValue(iteratorType(tupleType([primitiveType('usize'), iter.type.element])), {
          next: async () => {
            const item = await iter.value.next();
            if (item === null) return null;
            const res = makeValue(tupleType([primitiveType('usize'), item.type]), [
              makeValue(primitiveType('usize'), idx),
              item,
            ]);
            idx += 1n;
            return res;
          },
        });
      }
      case 'take': {
        let remaining = Number(unwrapRefVal(args[0]).value);
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (remaining <= 0) return null;
            remaining -= 1;
            return await iter.value.next();
          },
        });
      }
      case 'skip': {
        let toSkip = Number(unwrapRefVal(args[0]).value);
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            while (toSkip > 0) {
              const skipped = await iter.value.next();
              if (skipped === null) return null;
              toSkip -= 1;
            }
            return await iter.value.next();
          },
        });
      }
      case 'zip': {
        const other = makeIteratorFromValue(args[0], loc);
        return makeValue(iteratorType(tupleType([iter.type.element, other.type.element])), {
          next: async () => {
            const a = await iter.value.next();
            if (a === null) return null;
            const b = await other.value.next();
            if (b === null) return null;
            return makeValue(tupleType([a.type, b.type]), [a, b]);
          },
        });
      }
      case 'chain': {
        const other = makeIteratorFromValue(args[0], loc);
        let firstDone = false;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (!firstDone) {
              const a = await iter.value.next();
              if (a !== null) return a;
              firstDone = true;
            }
            return await other.value.next();
          },
        });
      }
      case 'rev': {
        let buffer = null;
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            if (buffer === null) {
              buffer = (await drainIterator(iter)).reverse();
            }
            return buffer.length > 0 ? buffer.shift() : null;
          },
        });
      }
      case 'cloned':
      case 'copied': {
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            const item = await iter.value.next();
            return item === null ? null : cloneRustValue(item, loc);
          },
        });
      }
      case 'inspect': {
        const fn = args[0];
        return makeValue(iteratorType(iter.type.element), {
          next: async () => {
            const item = await iter.value.next();
            if (item === null) return null;
            await invokeCallable(fn, [item], [], loc);
            return item;
          },
        });
      }
      case 'collect': {
        const items = await drainIterator(iter);
        const target = turbofish[0] ? astTypeToRuntime(turbofish[0], typeAliases) : null;
        if (target && target.kind === 'hashset') {
          const map = new Map();
          for (const it of items) {
            const u = unwrapRefVal(it);
            map.set(hashKey(u), u);
          }
          return makeValue(hashSetType(items[0]?.type || target.element), map);
        }
        if (target && target.kind === 'hashmap') {
          const map = new Map();
          for (const pair of items) {
            const [k, v] = pair.value;
            map.set(hashKey(k), { key: k, val: v });
          }
          return makeValue(hashMapType(target.key, target.value), map);
        }
        if (target && target.kind === 'primitive' && target.name === 'String') {
          return makeValue(primitiveType('String'), items.map((c) => String(unwrapRefVal(c).value)).join(''));
        }
        const elemType = items[0]?.type || iter.type.element || unknownType();
        return makeValue(vecType(elemType), items);
      }
      case 'fold': {
        let acc = args[0];
        const fn = args[1];
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          acc = await invokeCallable(fn, [acc, item], [], loc);
        }
        return acc;
      }
      case 'reduce': {
        const fn = args[0];
        let acc = await iter.value.next();
        if (acc === null) return makeValue(optionType(iter.type.element), null);
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          acc = await invokeCallable(fn, [acc, item], [], loc);
        }
        return makeValue(optionType(acc.type), acc);
      }
      case 'sum': {
        const items = await drainIterator(iter);
        if (items.length === 0) {
          const target = turbofish[0] ? astTypeToRuntime(turbofish[0], typeAliases) : primitiveType('i32');
          return makeValue(target, isFloatType(target) ? 0 : 0n);
        }
        let acc = unwrapRefVal(items[0]);
        for (let i = 1; i < items.length; i++) {
          acc = computeBinaryOp('+', acc, items[i], loc);
        }
        return acc;
      }
      case 'product': {
        const items = await drainIterator(iter);
        if (items.length === 0) return makeValue(primitiveType('i32'), 1n);
        let acc = unwrapRefVal(items[0]);
        for (let i = 1; i < items.length; i++) {
          acc = computeBinaryOp('*', acc, items[i], loc);
        }
        return acc;
      }
      case 'count': {
        let c = 0n;
        while ((await iter.value.next()) !== null) c += 1n;
        return makeValue(primitiveType('usize'), c);
      }
      case 'any': {
        const pred = args[0];
        while (true) {
          const item = await iter.value.next();
          if (item === null) return makeValue(primitiveType('bool'), false);
          const itemRef = makeValue(refType(item.type, false), { get: () => item });
          if (unwrapRefVal(await invokeCallable(pred, [itemRef], [], loc)).value) {
            return makeValue(primitiveType('bool'), true);
          }
        }
      }
      case 'all': {
        const pred = args[0];
        while (true) {
          const item = await iter.value.next();
          if (item === null) return makeValue(primitiveType('bool'), true);
          const itemRef = makeValue(refType(item.type, false), { get: () => item });
          if (!unwrapRefVal(await invokeCallable(pred, [itemRef], [], loc)).value) {
            return makeValue(primitiveType('bool'), false);
          }
        }
      }
      case 'find': {
        const pred = args[0];
        while (true) {
          const item = await iter.value.next();
          if (item === null) return makeValue(optionType(iter.type.element), null);
          const itemRef = makeValue(refType(item.type, false), { get: () => item });
          if (unwrapRefVal(await invokeCallable(pred, [itemRef], [], loc)).value) {
            return makeValue(optionType(item.type), item);
          }
        }
      }
      case 'position': {
        const pred = args[0];
        let idx = 0n;
        while (true) {
          const item = await iter.value.next();
          if (item === null) return makeValue(optionType(primitiveType('usize')), null);
          const itemRef = makeValue(refType(item.type, false), { get: () => item });
          if (unwrapRefVal(await invokeCallable(pred, [itemRef], [], loc)).value) {
            return makeValue(optionType(primitiveType('usize')), makeValue(primitiveType('usize'), idx));
          }
          idx += 1n;
        }
      }
      case 'for_each': {
        const fn = args[0];
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          await invokeCallable(fn, [item], [], loc);
        }
        return makeValue(primitiveType('()'), undefined);
      }
      case 'min': {
        const items = await drainIterator(iter);
        if (items.length === 0) return makeValue(optionType(iter.type.element), null);
        let best = items[0];
        for (let i = 1; i < items.length; i++) {
          if (compareRustValues(items[i], best, loc) < 0) best = items[i];
        }
        return makeValue(optionType(best.type), best);
      }
      case 'max': {
        const items = await drainIterator(iter);
        if (items.length === 0) return makeValue(optionType(iter.type.element), null);
        let best = items[0];
        for (let i = 1; i < items.length; i++) {
          if (compareRustValues(items[i], best, loc) > 0) best = items[i];
        }
        return makeValue(optionType(best.type), best);
      }
      case 'nth': {
        const n = Number(unwrapRefVal(args[0]).value);
        for (let i = 0; i < n; i++) {
          if ((await iter.value.next()) === null) return makeValue(optionType(iter.type.element), null);
        }
        const item = await iter.value.next();
        return makeValue(optionType(iter.type.element), item);
      }
      case 'last': {
        let last = null;
        while (true) {
          const item = await iter.value.next();
          if (item === null) break;
          last = item;
        }
        return makeValue(optionType(iter.type.element), last);
      }
      default: {
        const ext = await stdlib.evalIteratorAdapter(iter, method, args, turbofish, scope, loc);
        if (ext !== null && ext !== undefined) return ext;
        throw new RustError('CompileError', `no method named \`${method}\` found for iterator`, loc);
      }
    }
  }

  async function evalMethodCall(targetExpr, method, turbofish, argExprs, scope, loc) {
    // Evaluate receiver cleanly (handle auto-ref for mutable methods like push/insert/clear)
    const MUTATING_METHODS = new Set([
      'push', 'pop', 'insert', 'remove', 'clear', 'reverse', 'sort', 'push_str', 'extend', 'take', 'entry',
      'push_back', 'push_front', 'pop_back', 'pop_front', 'pop_first', 'pop_last', 'retain', 'dedup',
      'sort_by', 'sort_by_key', 'sort_unstable', 'rotate_left', 'rotate_right', 'append', 'truncate', 'drain',
      'split_off', 'resize', 'fill',
    ]);

    let targetVal;
    let targetSlot = null;
    if (targetExpr.kind === 'PathExpr' && targetExpr.segments.length === 1) {
      const name = targetExpr.segments[0].name;
      const found = scope.lookupSlot(name);
      if (found) {
        targetSlot = found.slot;
        if (targetSlot.moved) {
          throw new RustError('BorrowError', `use of moved value: \`${name}\``, loc);
        }
        targetVal = targetSlot.cell.val;
      } else {
        targetVal = await evalExpr(targetExpr, scope);
      }
    } else {
      targetVal = await evalExpr(targetExpr, scope);
    }

    const args = [];
    for (const a of argExprs) {
      args.push(await evalExpr(a, scope, { consume: true }));
    }

    let inner = unwrapRefVal(targetVal);

    // Universal clone (runs BEFORE auto-deref so Rc::clone / r.clone() clones the smart pointer itself!)
    if (method === 'clone') {
      return cloneRustValue(targetVal, loc);
    }

    // RefCell methods (runs before auto-deref through Rc<RefCell<T>>)
    if (inner.type.kind === 'rc' && inner.value.inner?.type?.kind === 'refcell' && (method === 'borrow' || method === 'borrow_mut')) {
      inner = inner.value.inner;
    }
    if (inner.type.kind === 'refcell') {
      if (method === 'borrow') {
        return inner.value.borrow(loc, scope);
      }
      if (method === 'borrow_mut') {
        return inner.value.borrowMut(loc, scope);
      }
    }

    // Auto-deref smart pointers (Box<T>, Rc<T>, Arc<T>) for user-defined and built-in methods
    while (inner && (inner.type.kind === 'box' || inner.type.kind === 'rc' || inner.type.kind === 'arc')) {
      inner = unwrapRefVal(inner.value.inner);
    }

    // Check user-defined inherent & trait methods first!
    const customMethod = findMethodDef(inner.type, method);
    if (customMethod) {
      const { fnItem } = customMethod;
      if (fnItem.selfParam?.mutable && targetSlot && !targetSlot.mutable && targetVal.type.kind !== 'ref' && targetVal.type.kind !== 'mutex_guard' && targetVal.type.kind !== 'refcell_borrow_mut' && targetVal.type.kind !== 'rwlock_write_guard') {
        throw new RustError('BorrowError', `cannot borrow \`${targetSlot.name}\` as mutable, as it is not declared as mutable`, loc);
      }
      if (fnItem.selfParam?.mutable && targetSlot) {
        checkNotBorrowedForMutation(targetSlot, loc);
      }
      let selfVal = targetVal;
      if (fnItem.selfParam?.byRef && targetVal.type.kind !== 'ref' && targetVal.type.kind !== 'mutex_guard' && targetVal.type.kind !== 'rwlock_write_guard') {
        if (targetSlot) {
          selfVal = makeValue(refType(inner.type, fnItem.selfParam.mutable), {
            get: () => unwrapRefVal(targetSlot.cell.val),
            set: (v) => { targetSlot.cell.val = v; },
          });
        } else {
          const box = { val: inner };
          selfVal = makeValue(refType(inner.type, fnItem.selfParam.mutable), {
            get: () => box.val,
            set: (v) => { box.val = v; },
          });
        }
      }
      const fnVal = makeValue(fnType([], primitiveType('()'), fnItem.isAsync, fnItem.isUnsafe), {
        fnItem,
        capturedScope: globalScope,
        selfBinding: { val: selfVal, mutable: Boolean(fnItem.selfParam?.mutable) },
      });
      return invokeCallable(fnVal, args, turbofish, loc);
    }

    // Mutating check for built-in mutating methods
    if (MUTATING_METHODS.has(method) && targetSlot && targetVal.type.kind !== 'ref' && targetVal.type.kind !== 'mutex_guard' && targetVal.type.kind !== 'refcell_borrow_mut' && targetVal.type.kind !== 'rwlock_write_guard') {
      if (!targetSlot.mutable) {
        throw new RustError('BorrowError', `cannot borrow \`${targetSlot.name}\` as mutable, as it is not declared as mutable`, loc);
      }
      checkNotBorrowedForMutation(targetSlot, loc);
    }

    if (method === 'to_string') {
      return makeValue(primitiveType('String'), formatDisplay(inner));
    }

    // Iterator methods directly on iterator or range
    if (inner.type.kind === 'iterator' || inner.type.kind === 'range') {
      return evalIteratorMethod(inner, method, args, turbofish, scope, loc);
    }

    // Vec / Array / Slice methods
    if (inner.type.kind === 'vec' || inner.type.kind === 'array' || inner.type.kind === 'slice') {
      switch (method) {
        case 'len':
          return makeValue(primitiveType('usize'), BigInt(inner.value.length));
        case 'is_empty':
          return makeValue(primitiveType('bool'), inner.value.length === 0);
        case 'push':
          inner.value.push(args[0]);
          if (inner.type.element.kind === 'unknown') inner.type = vecType(args[0].type);
          return makeValue(primitiveType('()'), undefined);
        case 'pop':
          return inner.value.length === 0
            ? makeValue(optionType(inner.type.element), null)
            : makeValue(optionType(inner.type.element), inner.value.pop());
        case 'get': {
          const i = Number(unwrapRefVal(args[0]).value);
          if (i < 0 || i >= inner.value.length) return makeValue(optionType(refType(inner.type.element)), null);
          return makeValue(optionType(refType(inner.type.element)), inner.value[i]);
        }
        case 'contains': {
          const target = unwrapRefVal(args[0]);
          return makeValue(primitiveType('bool'), inner.value.some((el) => deepEqual(el, target)));
        }
        case 'insert': {
          const i = Number(unwrapRefVal(args[0]).value);
          inner.value.splice(i, 0, args[1]);
          return makeValue(primitiveType('()'), undefined);
        }
        case 'remove': {
          const i = Number(unwrapRefVal(args[0]).value);
          return inner.value.splice(i, 1)[0];
        }
        case 'clear':
          inner.value.length = 0;
          return makeValue(primitiveType('()'), undefined);
        case 'reverse':
          inner.value.reverse();
          return makeValue(primitiveType('()'), undefined);
        case 'sort':
          inner.value.sort((a, b) => compareRustValues(a, b, loc));
          return makeValue(primitiveType('()'), undefined);
        case 'join': {
          const sep = String(unwrapRefVal(args[0]).value);
          return makeValue(primitiveType('String'), inner.value.map((el) => formatDisplay(el)).join(sep));
        }
        case 'iter': {
          const base = makeIteratorFromValue(inner, loc);
          return makeValue(iteratorType(refType(inner.type.element, false)), {
            next: async () => {
              const item = await base.value.next();
              return item === null ? null : makeValue(refType(item.type, false), { get: () => item });
            },
          });
        }
        case 'into_iter':
        case 'iter_mut':
          if (method === 'into_iter' && targetSlot && !isCopyType(inner.type, typeDefs)) {
            checkNotBorrowedForMove(targetSlot, loc);
            targetSlot.moved = true;
          }
          return makeIteratorFromValue(inner, loc);
        case 'first':
          return inner.value.length === 0
            ? makeValue(optionType(inner.type.element), null)
            : makeValue(optionType(inner.type.element), inner.value[0]);
        case 'last':
          return inner.value.length === 0
            ? makeValue(optionType(inner.type.element), null)
            : makeValue(optionType(inner.type.element), inner.value[inner.value.length - 1]);
        default:
          break;
      }
    }

    // String & &str methods
    if (inner.type.kind === 'primitive' && (inner.type.name === 'String' || inner.type.name === '&str')) {
      switch (method) {
        case 'len':
          return makeValue(primitiveType('usize'), BigInt(new TextEncoder().encode(inner.value).length));
        case 'is_empty':
          return makeValue(primitiveType('bool'), inner.value.length === 0);
        case 'push_str':
          if (inner.type.name !== 'String') throw new RustError('CompileError', 'cannot call `push_str` on `&str`', loc);
          inner.value += String(unwrapRefVal(args[0]).value);
          return makeValue(primitiveType('()'), undefined);
        case 'push':
          if (inner.type.name !== 'String') throw new RustError('CompileError', 'cannot call `push` on `&str`', loc);
          inner.value += String(unwrapRefVal(args[0]).value);
          return makeValue(primitiveType('()'), undefined);
        case 'as_str':
          return makeValue(primitiveType('&str'), inner.value);
        case 'as_bytes': {
          const bytes = Array.from(new TextEncoder().encode(inner.value), (b) => makeValue(primitiveType('u8'), BigInt(b)));
          return makeValue(sliceType(primitiveType('u8')), bytes);
        }
        case 'into_bytes': {
          const bytes = Array.from(new TextEncoder().encode(inner.value), (b) => makeValue(primitiveType('u8'), BigInt(b)));
          return makeValue(vecType(primitiveType('u8')), bytes);
        }
        case 'to_uppercase':
          return makeValue(primitiveType('String'), inner.value.toUpperCase());
        case 'to_lowercase':
          return makeValue(primitiveType('String'), inner.value.toLowerCase());
        case 'trim':
          return makeValue(primitiveType('&str'), inner.value.trim());
        case 'contains':
          return makeValue(primitiveType('bool'), inner.value.includes(String(unwrapRefVal(args[0]).value)));
        case 'starts_with':
          return makeValue(primitiveType('bool'), inner.value.startsWith(String(unwrapRefVal(args[0]).value)));
        case 'ends_with':
          return makeValue(primitiveType('bool'), inner.value.endsWith(String(unwrapRefVal(args[0]).value)));
        case 'replace':
          return makeValue(primitiveType('String'), inner.value.replaceAll(String(unwrapRefVal(args[0]).value), String(unwrapRefVal(args[1]).value)));
        case 'split': {
          const delim = String(unwrapRefVal(args[0]).value);
          const parts = inner.value.split(delim).map((p) => makeValue(primitiveType('&str'), p));
          return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), parts), loc);
        }
        case 'chars': {
          const chars = [...inner.value].map((c) => makeValue(primitiveType('char'), c));
          return makeIteratorFromValue(makeValue(vecType(primitiveType('char')), chars), loc);
        }
        case 'lines': {
          const lines = inner.value.split(/\r?\n/).map((l) => makeValue(primitiveType('&str'), l));
          return makeIteratorFromValue(makeValue(vecType(primitiveType('&str')), lines), loc);
        }
        case 'parse': {
          const target = turbofish[0] ? astTypeToRuntime(turbofish[0], typeAliases) : primitiveType('i32');
          const trimmed = inner.value.trim();
          if (isIntType(target)) {
            if (!/^[+-]?\d+$/.test(trimmed)) {
              return makeValue(resultType(target, primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), `invalid digit found in string`),
              });
            }
            const parsed = checkIntBounds(target.name, BigInt(trimmed), loc);
            return makeValue(resultType(target, primitiveType('String')), {
              ok: true,
              val: makeValue(target, parsed),
            });
          }
          if (isFloatType(target)) {
            const num = Number(trimmed);
            if (Number.isNaN(num) || trimmed === '') {
              return makeValue(resultType(target, primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), `invalid float literal`),
              });
            }
            return makeValue(resultType(target, primitiveType('String')), {
              ok: true,
              val: makeValue(target, target.name === 'f32' ? Math.fround(num) : num),
            });
          }
          throw new RustError('CompileError', `cannot parse into \`${formatRustType(target)}\``, loc);
        }
        default:
          break;
      }
    }

    // HashMap methods
    if (inner.type.kind === 'hashmap') {
      const map = inner.value;
      switch (method) {
        case 'insert': {
          const k = args[0];
          const v = args[1];
          const hk = hashKey(k);
          const prev = map.has(hk) ? map.get(hk).val : null;
          map.set(hk, { key: k, val: v });
          if (inner.type.key.kind === 'unknown') inner.type = hashMapType(k.type, v.type);
          return makeValue(optionType(v.type), prev);
        }
        case 'get': {
          const hk = hashKey(args[0]);
          const entry = map.get(hk);
          return entry ? makeValue(optionType(entry.val.type), entry.val) : makeValue(optionType(inner.type.value), null);
        }
        case 'get_mut': {
          const hk = hashKey(args[0]);
          const entry = map.get(hk);
          if (!entry) return makeValue(optionType(refType(inner.type.value, true)), null);
          const refVal = makeValue(refType(entry.val.type, true), {
            get: () => entry.val,
            set: (nv) => { entry.val = nv; },
          });
          return makeValue(optionType(refVal.type), refVal);
        }
        case 'contains_key':
          return makeValue(primitiveType('bool'), map.has(hashKey(args[0])));
        case 'remove': {
          const hk = hashKey(args[0]);
          const entry = map.get(hk);
          map.delete(hk);
          return entry ? makeValue(optionType(entry.val.type), entry.val) : makeValue(optionType(inner.type.value), null);
        }
        case 'len':
          return makeValue(primitiveType('usize'), BigInt(map.size));
        case 'is_empty':
          return makeValue(primitiveType('bool'), map.size === 0);
        case 'clear':
          map.clear();
          return makeValue(primitiveType('()'), undefined);
        case 'keys':
          return makeIteratorFromValue(
            makeValue(vecType(inner.type.key), [...map.values()].map((e) => e.key)),
            loc
          );
        case 'values':
          return makeIteratorFromValue(
            makeValue(vecType(inner.type.value), [...map.values()].map((e) => e.val)),
            loc
          );
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(inner, loc);
        case 'entry': {
          const k = args[0];
          const hk = hashKey(k);
          return makeValue({ kind: 'map_entry', key: k, hk, map, mapType: inner.type }, { k, hk, map, mapType: inner.type });
        }
        default:
          break;
      }
    }

    // HashMap Entry methods (`or_insert`, `or_insert_with`)
    if (inner.type.kind === 'map_entry') {
      const { k, hk, map, mapType } = inner.value;
      if (method === 'or_insert' || method === 'or_insert_with') {
        if (!map.has(hk)) {
          const initVal = method === 'or_insert' ? args[0] : await invokeCallable(args[0], [], [], loc);
          map.set(hk, { key: k, val: initVal });
          if (mapType.key.kind === 'unknown') {
            mapType.key = k.type;
            mapType.value = initVal.type;
          }
        }
        const entry = map.get(hk);
        return makeValue(refType(entry.val.type, true), {
          get: () => entry.val,
          set: (nv) => { entry.val = nv; },
        });
      }
    }

    // HashSet methods
    if (inner.type.kind === 'hashset') {
      const set = inner.value;
      switch (method) {
        case 'insert': {
          const hk = hashKey(args[0]);
          const existed = set.has(hk);
          if (!existed) {
            set.set(hk, args[0]);
            if (inner.type.element.kind === 'unknown') inner.type = hashSetType(args[0].type);
          }
          return makeValue(primitiveType('bool'), !existed);
        }
        case 'contains':
          return makeValue(primitiveType('bool'), set.has(hashKey(args[0])));
        case 'remove':
          return makeValue(primitiveType('bool'), set.delete(hashKey(args[0])));
        case 'len':
          return makeValue(primitiveType('usize'), BigInt(set.size));
        case 'is_empty':
          return makeValue(primitiveType('bool'), set.size === 0);
        case 'clear':
          set.clear();
          return makeValue(primitiveType('()'), undefined);
        case 'iter':
        case 'into_iter':
          return makeIteratorFromValue(inner, loc);
        case 'union': {
          const other = unwrapRefVal(args[0]).value;
          const merged = [...set.values()];
          for (const [k, v] of other.entries()) {
            if (!set.has(k)) merged.push(v);
          }
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), merged), loc);
        }
        case 'intersection': {
          const other = unwrapRefVal(args[0]).value;
          const common = [...set.entries()].filter(([k]) => other.has(k)).map(([, v]) => v);
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), common), loc);
        }
        case 'difference': {
          const other = unwrapRefVal(args[0]).value;
          const diff = [...set.entries()].filter(([k]) => !other.has(k)).map(([, v]) => v);
          return makeIteratorFromValue(makeValue(vecType(inner.type.element), diff), loc);
        }
        default:
          break;
      }
    }

    // Option methods
    if (inner.type.kind === 'option') {
      switch (method) {
        case 'is_some': return makeValue(primitiveType('bool'), inner.value !== null);
        case 'is_none': return makeValue(primitiveType('bool'), inner.value === null);
        case 'unwrap':
          if (inner.value === null) throw new RustError('Panic', 'called `Option::unwrap()` on a `None` value', loc);
          return inner.value;
        case 'expect':
          if (inner.value === null) throw new RustError('Panic', `${unwrapRefVal(args[0]).value}`, loc);
          return inner.value;
        case 'unwrap_or':
          return inner.value !== null ? inner.value : args[0];
        case 'unwrap_or_else':
          return inner.value !== null ? inner.value : await invokeCallable(args[0], [], [], loc);
        case 'map':
          if (inner.value === null) return makeValue(optionType(unknownType()), null);
          {
            const mapped = await invokeCallable(args[0], [inner.value], [], loc);
            return makeValue(optionType(mapped.type), mapped);
          }
        case 'and_then':
          if (inner.value === null) return makeValue(optionType(unknownType()), null);
          return await invokeCallable(args[0], [inner.value], [], loc);
        case 'ok_or':
          return inner.value !== null
            ? makeValue(resultType(inner.type.inner, args[0].type), { ok: true, val: inner.value })
            : makeValue(resultType(inner.type.inner, args[0].type), { ok: false, val: args[0] });
        case 'take': {
          const prev = inner.value;
          inner.value = null;
          return makeValue(inner.type, prev);
        }
        case 'as_ref':
          return inner.value === null
            ? makeValue(optionType(refType(inner.type.inner)), null)
            : makeValue(optionType(refType(inner.type.inner)), inner.value);
        default:
          break;
      }
    }

    // Result methods
    if (inner.type.kind === 'result') {
      switch (method) {
        case 'is_ok': return makeValue(primitiveType('bool'), inner.value.ok);
        case 'is_err': return makeValue(primitiveType('bool'), !inner.value.ok);
        case 'unwrap':
          if (!inner.value.ok) throw new RustError('Panic', `called \`Result::unwrap()\` on an \`Err\` value: ${formatDebug(inner.value.val)}`, loc);
          return inner.value.val;
        case 'unwrap_err':
          if (inner.value.ok) throw new RustError('Panic', `called \`Result::unwrap_err()\` on an \`Ok\` value: ${formatDebug(inner.value.val)}`, loc);
          return inner.value.val;
        case 'expect':
          if (!inner.value.ok) throw new RustError('Panic', `${unwrapRefVal(args[0]).value}: ${formatDebug(inner.value.val)}`, loc);
          return inner.value.val;
        case 'unwrap_or':
          return inner.value.ok ? inner.value.val : args[0];
        case 'unwrap_or_else':
          return inner.value.ok ? inner.value.val : await invokeCallable(args[0], [inner.value.val], [], loc);
        case 'map':
          if (!inner.value.ok) return inner;
          {
            const mapped = await invokeCallable(args[0], [inner.value.val], [], loc);
            return makeValue(resultType(mapped.type, inner.type.err), { ok: true, val: mapped });
          }
        case 'map_err':
          if (inner.value.ok) return inner;
          {
            const mappedErr = await invokeCallable(args[0], [inner.value.val], [], loc);
            return makeValue(resultType(inner.type.ok, mappedErr.type), { ok: false, val: mappedErr });
          }
        case 'and_then':
          if (!inner.value.ok) return inner;
          return await invokeCallable(args[0], [inner.value.val], [], loc);
        case 'ok':
          return inner.value.ok
            ? makeValue(optionType(inner.type.ok), inner.value.val)
            : makeValue(optionType(inner.type.ok), null);
        case 'err':
          return !inner.value.ok
            ? makeValue(optionType(inner.type.err), inner.value.val)
            : makeValue(optionType(inner.type.err), null);
        default:
          break;
      }
    }

    // Concurrency types: JoinHandle, Sender, Receiver, Mutex, Arc
    if (inner.type.kind === 'join_handle') {
      if (method === 'join') {
        return await inner.value.join();
      }
    }
    if (inner.type.kind === 'sender') {
      if (method === 'send') {
        return inner.value.send(args[0]);
      }
    }
    if (inner.type.kind === 'receiver') {
      if (method === 'recv') {
        return await inner.value.recv();
      }
      if (method === 'try_recv') {
        return inner.value.tryRecv();
      }
      if (method === 'iter' || method === 'into_iter') {
        return makeIteratorFromValue(inner, loc);
      }
    }
    if (inner.type.kind === 'mutex') {
      if (method === 'lock') {
        const res = await inner.value.lock();
        if (scope && res.value?.ok && res.value.val?.value?.unlock) {
          scope.tempDrops.push({ fn: res.value.val.value.unlock });
        }
        return res;
      }
    }

    // Stdin & Stdout methods (`std::io`)
    if (inner.type.kind === 'stdin') {
      if (method === 'read_line') {
        const bufRef = args[0];
        if (!bufRef || bufRef.type.kind !== 'ref' || !bufRef.type.mutable) {
          throw new RustError('TypeError', 'expected `&mut String` in `stdin().read_line(...)`', loc);
        }
        let line = '';
        if (options.onStdin) {
          const next = await options.onStdin();
          if (typeof next === 'string') line = next;
        } else if (stdinLines.length > 0) {
          line = stdinLines.shift();
        }
        const curStr = unwrapRefVal(bufRef.value.get()).value;
        bufRef.value.set(makeValue(primitiveType('String'), curStr + line));
        const byteLen = new TextEncoder().encode(line).length;
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(byteLen)),
        });
      }
    }
    if (inner.type.kind === 'stdout') {
      if (method === 'flush') {
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('()'), undefined),
        });
      }
      if (method === 'write_all') {
        const bytesVal = unwrapRefVal(args[0]);
        const bytes = Uint8Array.from((bytesVal.value || []).map((v) => Number(unwrapRefVal(v).value)));
        emitStdout(new TextDecoder().decode(bytes), false);
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('()'), undefined),
        });
      }
    }

    // Time & Duration (`std::time`)
    if (inner.type.kind === 'duration') {
      const ms = inner.value.ms ?? 0;
      const ns = inner.value.ns ?? BigInt(Math.round(ms * 1_000_000));
      switch (method) {
        case 'as_secs': return makeValue(primitiveType('u64'), BigInt(Math.floor(ms / 1000)));
        case 'as_millis': return makeValue(primitiveType('u128'), BigInt(Math.floor(ms)));
        case 'as_micros': return makeValue(primitiveType('u128'), ns / 1000n);
        case 'as_nanos': return makeValue(primitiveType('u128'), ns);
        case 'as_secs_f64': return makeValue(primitiveType('f64'), ms / 1000);
        case 'as_secs_f32': return makeValue(primitiveType('f32'), Math.fround(ms / 1000));
      }
    }
    if (inner.type.kind === 'instant') {
      if (method === 'elapsed') {
        const diffMs = Math.max(0, performance.now() - inner.value.tMs);
        return makeValue(durationType(), { ms: diffMs, ns: BigInt(Math.round(diffMs * 1_000_000)) });
      }
      if (method === 'duration_since') {
        const earlier = unwrapRefVal(args[0]);
        const diffMs = Math.max(0, inner.value.tMs - earlier.value.tMs);
        return makeValue(durationType(), { ms: diffMs, ns: BigInt(Math.round(diffMs * 1_000_000)) });
      }
    }
    if (inner.type.kind === 'system_time') {
      if (method === 'duration_since') {
        const earlier = unwrapRefVal(args[0]);
        const diffMs = inner.value.epochMs - earlier.value.epochMs;
        if (diffMs < 0) {
          return makeValue(resultType(durationType(), primitiveType('String')), {
            ok: false,
            val: makeValue(primitiveType('String'), 'second time provided was later than self'),
          });
        }
        return makeValue(resultType(durationType(), primitiveType('String')), {
          ok: true,
          val: makeValue(durationType(), { ms: diffMs, ns: BigInt(Math.round(diffMs * 1_000_000)) }),
        });
      }
    }

    // Path (`std::path::Path` / `std::path::PathBuf`) & DirEntry (`std::fs::DirEntry`)
    if (inner.type.kind === 'fs_path') {
      const pStr = inner.value.path;
      const backend = await fsBackend();
      switch (method) {
        case 'exists': return makeValue(primitiveType('bool'), await backend.exists(pStr));
        case 'is_file': return makeValue(primitiveType('bool'), await backend.isFile(pStr));
        case 'is_dir': return makeValue(primitiveType('bool'), await backend.isDir(pStr));
        case 'is_absolute': return makeValue(primitiveType('bool'), pStr.startsWith('/'));
        case 'is_relative': return makeValue(primitiveType('bool'), !pStr.startsWith('/'));
        case 'to_str': return makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), pStr));
        case 'display': return makeValue(primitiveType('String'), pStr);
        case 'as_path':
        case 'to_path_buf':
          return makeValue({ kind: 'fs_path' }, { path: pStr });
        case 'file_name': {
          const parts = pStr.replace(/[/\\]+$/, '').split(/[/\\]/);
          const last = parts[parts.length - 1] || '';
          return last ? makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), last)) : makeValue(optionType(primitiveType('&str')), null);
        }
        case 'file_stem': {
          const base = pStr.split(/[/\\]/).pop() || '';
          const dotIdx = base.lastIndexOf('.');
          const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
          return stem ? makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), stem)) : makeValue(optionType(primitiveType('&str')), null);
        }
        case 'parent': {
          const cleaned = pStr.replace(/[/\\]+$/, '');
          const idx = cleaned.lastIndexOf('/');
          if (idx < 0) return makeValue(optionType({ kind: 'fs_path' }), cleaned ? makeValue({ kind: 'fs_path' }, { path: '' }) : null);
          const par = idx === 0 ? '/' : cleaned.slice(0, idx);
          return makeValue(optionType({ kind: 'fs_path' }), makeValue({ kind: 'fs_path' }, { path: par }));
        }
        case 'extension': {
          const base = pStr.split(/[/\\]/).pop() || '';
          const dotIdx = base.lastIndexOf('.');
          return dotIdx > 0
            ? makeValue(optionType(primitiveType('&str')), makeValue(primitiveType('&str'), base.slice(dotIdx + 1)))
            : makeValue(optionType(primitiveType('&str')), null);
        }
        case 'join': {
          const otherArg = unwrapRefVal(args[0]);
          const other = otherArg.type.kind === 'fs_path' ? otherArg.value.path : String(otherArg.value);
          const joined = other.startsWith('/') ? other : (pStr ? `${pStr.replace(/\/$/, '')}/${other}` : other);
          return makeValue({ kind: 'fs_path' }, { path: joined });
        }
        case 'push': {
          const otherArg = unwrapRefVal(args[0]);
          const other = otherArg.type.kind === 'fs_path' ? otherArg.value.path : String(otherArg.value);
          inner.value.path = other.startsWith('/') ? other : (pStr ? `${pStr.replace(/\/$/, '')}/${other}` : other);
          return makeValue(primitiveType('()'), undefined);
        }
        case 'pop': {
          const cleaned = pStr.replace(/[/\\]+$/, '');
          const idx = cleaned.lastIndexOf('/');
          if (!cleaned) return makeValue(primitiveType('bool'), false);
          inner.value.path = idx < 0 ? '' : (idx === 0 ? '/' : cleaned.slice(0, idx));
          return makeValue(primitiveType('bool'), true);
        }
        case 'set_extension': {
          const ext = String(unwrapRefVal(args[0]).value);
          const base = pStr.split('/').pop() || '';
          const dot = base.lastIndexOf('.');
          const stemPath = dot > 0 ? pStr.slice(0, pStr.length - (base.length - dot)) : pStr;
          inner.value.path = ext ? `${stemPath}.${ext}` : stemPath;
          return makeValue(primitiveType('bool'), true);
        }
        case 'with_extension': {
          const ext = String(unwrapRefVal(args[0]).value);
          const base = pStr.split('/').pop() || '';
          const dot = base.lastIndexOf('.');
          const stemPath = dot > 0 ? pStr.slice(0, pStr.length - (base.length - dot)) : pStr;
          return makeValue({ kind: 'fs_path' }, { path: ext ? `${stemPath}.${ext}` : stemPath });
        }
      }
    }
    if (inner.type.kind === 'dir_entry') {
      if (method === 'path') {
        return makeValue({ kind: 'fs_path' }, { path: inner.value.path });
      }
      if (method === 'file_name') {
        return makeValue(primitiveType('String'), inner.value.name);
      }
    }
    if (inner.type.kind === 'fs_file') {
      const backend = await fsBackend();
      if (method === 'read_to_string') {
        const bufRef = args[0];
        const text = await backend.readText(inner.value.path);
        const curStr = unwrapRefVal(bufRef.value.get()).value;
        bufRef.value.set(makeValue(primitiveType('String'), curStr + text));
        const byteLen = new TextEncoder().encode(text).length;
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(byteLen)),
        });
      }
      if (method === 'write_all' || method === 'write') {
        const bytesVal = unwrapRefVal(args[0]);
        let bytes = bytesVal.type.kind === 'primitive'
          ? new TextEncoder().encode(String(bytesVal.value))
          : Uint8Array.from((bytesVal.value || []).map((v) => Number(unwrapRefVal(v).value)));
        if (inner.value.append && (await backend.exists(inner.value.path))) {
          const prev = await backend.readBytes(inner.value.path);
          const combined = new Uint8Array(prev.length + bytes.length);
          combined.set(prev, 0);
          combined.set(bytes, prev.length);
          await backend.writeBytes(inner.value.path, combined);
        } else {
          await backend.writeBytes(inner.value.path, bytes);
        }
        if (method === 'write_all') {
          return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
            ok: true,
            val: makeValue(primitiveType('()'), undefined),
          });
        }
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(bytes.length)),
        });
      }
    }

    // Networking (`std::net`: TcpListener, TcpStream, UdpSocket)
    if (inner.type.kind === 'tcp_listener') {
      if (method === 'local_addr') {
        return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('String'), inner.value.addr),
        });
      }
      if (method === 'accept') {
        const serverStream = await inner.value.accept();
        const streamVal = makeValue(tcpStreamType(), serverStream);
        const pairVal = makeValue(tupleType([tcpStreamType(), primitiveType('String')]), [
          streamVal,
          makeValue(primitiveType('String'), serverStream.peerAddr),
        ]);
        return makeValue(resultType(pairVal.type, primitiveType('String')), { ok: true, val: pairVal });
      }
      if (method === 'incoming') {
        return makeValue(iteratorType(resultType(tcpStreamType(), primitiveType('String'))), {
          next: async () => {
            const serverStream = await inner.value.accept();
            return makeValue(resultType(tcpStreamType(), primitiveType('String')), {
              ok: true,
              val: makeValue(tcpStreamType(), serverStream),
            });
          },
        });
      }
    }
    if (inner.type.kind === 'tcp_stream') {
      if (method === 'local_addr') {
        return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('String'), inner.value.localAddr),
        });
      }
      if (method === 'peer_addr') {
        return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('String'), inner.value.peerAddr),
        });
      }
      if (method === 'write' || method === 'write_all') {
        const raw = unwrapRefVal(args[0]);
        let bytes;
        if (raw.type.kind === 'primitive') {
          bytes = new TextEncoder().encode(String(raw.value));
        } else {
          bytes = Uint8Array.from((raw.value || []).map((v) => Number(unwrapRefVal(v).value)));
        }
        const n = inner.value.write(bytes);
        if (method === 'write_all') {
          return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
            ok: true,
            val: makeValue(primitiveType('()'), undefined),
          });
        }
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(n)),
        });
      }
      if (method === 'read') {
        const bufRef = args[0];
        const chunk = await inner.value.readChunk();
        const curTarget = unwrapRefVal(bufRef.value.get());
        const arr = curTarget.value;
        const count = curTarget.type.kind === 'array' ? Math.min(arr.length, chunk.length) : chunk.length;
        for (let i = 0; i < count; i++) {
          const byteVal = makeValue(primitiveType('u8'), BigInt(chunk[i]));
          if (i < arr.length) arr[i] = byteVal;
          else arr.push(byteVal);
        }
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(count)),
        });
      }
      if (method === 'read_to_string') {
        const bufRef = args[0];
        const chunk = await inner.value.readChunk();
        const text = new TextDecoder().decode(chunk);
        const curStr = unwrapRefVal(bufRef.value.get()).value;
        bufRef.value.set(makeValue(primitiveType('String'), curStr + text));
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(chunk.length)),
        });
      }
    }
    if (inner.type.kind === 'udp_socket') {
      if (method === 'local_addr') {
        return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('String'), inner.value.addr),
        });
      }
      if (method === 'send_to') {
        const raw = unwrapRefVal(args[0]);
        const targetAddr = String(unwrapRefVal(args[1]).value);
        const bytes = raw.type.kind === 'primitive'
          ? new TextEncoder().encode(String(raw.value))
          : Uint8Array.from((raw.value || []).map((v) => Number(unwrapRefVal(v).value)));
        const targetSock = udpSockets.get(targetAddr);
        if (!targetSock) {
          return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
            ok: false,
            val: makeValue(primitiveType('String'), `UDP target not reachable: ${targetAddr}`),
          });
        }
        const pkt = { bytes, fromAddr: inner.value.addr };
        if (targetSock.waiters.length > 0) targetSock.waiters.shift()(pkt);
        else targetSock.queue.push(pkt);
        return makeValue(resultType(primitiveType('usize'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('usize'), BigInt(bytes.length)),
        });
      }
      if (method === 'recv_from') {
        const bufRef = args[0];
        const pkt = await inner.value.recvPacket();
        const curTarget = unwrapRefVal(bufRef.value.get());
        const arr = curTarget.value;
        const count = curTarget.type.kind === 'array' ? Math.min(arr.length, pkt.bytes.length) : pkt.bytes.length;
        for (let i = 0; i < count; i++) {
          const byteVal = makeValue(primitiveType('u8'), BigInt(pkt.bytes[i]));
          if (i < arr.length) arr[i] = byteVal;
          else arr.push(byteVal);
        }
        const tupleRes = makeValue(tupleType([primitiveType('usize'), primitiveType('String')]), [
          makeValue(primitiveType('usize'), BigInt(count)),
          makeValue(primitiveType('String'), pkt.fromAddr),
        ]);
        return makeValue(resultType(tupleRes.type, primitiveType('String')), {
          ok: true,
          val: tupleRes,
        });
      }
    }

    // Complete Browser-Safe WebRust Stdlib Method Dispatch (primitives, collections, wrappers, atomics, io, net, fs)
    const stdMethodRes = await stdlib.evalStdObjectMethod(inner, method, args, turbofish, scope, loc);
    if (stdMethodRes !== null && stdMethodRes !== undefined) {
      return stdMethodRes;
    }

    throw new RustError(
      'CompileError',
      `no method named \`${method}\` found for type \`${formatRustType(inner.type)}\``,
      loc
    );
  }

  const stdlib = createStdlibRuntime({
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
    getUnsafeDepth: () => unsafeDepth,
    emitStdout,
    emitStderr,
    fsBackend,
    envMap,
    envArgs,
    getCurrentDir: () => currentDir,
    setCurrentDir: (d) => { currentDir = normVfsPath(d); },
    nextPtrAddrRef,
    hashKey,
    ProcessExitSignal,
  });

  function makeChannelPair() {
    const queue = [];
    const waiters = [];
    let closed = false;
    let senderCount = 1;

    const closeSender = () => {
      senderCount -= 1;
      if (senderCount <= 0) {
        closed = true;
        while (waiters.length > 0) {
          const w = waiters.shift();
          w(makeValue(resultType(unknownType(), primitiveType('String')), {
            ok: false,
            val: makeValue(primitiveType('String'), 'receiving on a closed channel'),
          }));
        }
      }
    };

    const senderObj = {
      send: (val) => {
        if (waiters.length > 0) {
          const w = waiters.shift();
          w(makeValue(resultType(val.type, primitiveType('String')), { ok: true, val }));
        } else {
          queue.push(val);
        }
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
          ok: true,
          val: makeValue(primitiveType('()'), undefined),
        });
      },
      close: closeSender,
      addRef: () => { senderCount += 1; },
    };

    const receiverObj = {
      recv: () => {
        if (queue.length > 0) {
          const val = queue.shift();
          return Promise.resolve(makeValue(resultType(val.type, primitiveType('String')), { ok: true, val }));
        }
        if (closed) {
          return Promise.resolve(makeValue(resultType(unknownType(), primitiveType('String')), {
            ok: false,
            val: makeValue(primitiveType('String'), 'receiving on a closed channel'),
          }));
        }
        return new Promise((resolve) => waiters.push(resolve));
      },
      tryRecv: () => {
        if (queue.length > 0) {
          const val = queue.shift();
          return makeValue(resultType(val.type, primitiveType('String')), { ok: true, val });
        }
        return makeValue(resultType(unknownType(), primitiveType('String')), {
          ok: false,
          val: makeValue(primitiveType('String'), closed ? 'disconnected' : 'empty'),
        });
      },
    };

    return makeValue(tupleType([senderType(unknownType()), receiverType(unknownType())]), [
      makeValue(senderType(unknownType()), senderObj),
      makeValue(receiverType(unknownType()), receiverObj),
    ]);
  }

  function makeMutexValue(initialVal) {
    let locked = false;
    const waitQueue = [];
    const box = { inner: initialVal };

    const unlock = () => {
      if (waitQueue.length > 0) {
        const nextResolve = waitQueue.shift();
        nextResolve();
      } else {
        locked = false;
      }
    };

    const mutexObj = {
      inner: initialVal,
      lock: async () => {
        if (locked) {
          await new Promise((resolve) => waitQueue.push(resolve));
        } else {
          locked = true;
        }
        let released = false;
        const safeUnlock = () => {
          if (!released) {
            released = true;
            unlock();
          }
        };
        const guard = makeValue(mutexGuardType(box.inner.type), {
          get: () => box.inner,
          set: (nv) => {
            box.inner = nv;
            mutexObj.inner = nv;
          },
          unlock: safeUnlock,
        });
        return makeValue(resultType(guard.type, primitiveType('String')), {
          ok: true,
          val: guard,
        });
      },
    };

    return makeValue(mutexType(initialVal.type), mutexObj);
  }

  function resolvePathValue(segments, scope, loc) {
    // Expand imported paths
    let resolvedSegs = segments;
    if (segments.length === 1 && importedNames.has(segments[0].name)) {
      const mapped = importedNames.get(segments[0].name);
      resolvedSegs = mapped.map((s) => ({ name: s, typeArgs: segments[0].typeArgs || [] }));
    } else if (segments.length > 1 && importedNames.has(segments[0].name)) {
      const prefix = importedNames.get(segments[0].name);
      resolvedSegs = [...prefix.map((s) => ({ name: s, typeArgs: [] })), ...segments.slice(1)];
    }

    const fullPath = resolvedSegs.map((s) => s.name).join('::');
    const blocked = isBlockedNativePath(fullPath);
    if (blocked) {
      throw new RustError(
        'CompileError',
        `\`${fullPath}\` is a native OS/hardware API unavailable in WebRust (cannot run in a browser)`,
        loc
      );
    }

    // Single segment lookup (local var -> nested fn -> top-level fn -> prelude)
    if (resolvedSegs.length === 1) {
      const name = resolvedSegs[0].name;
      const slotFound = scope.lookupSlot(name);
      if (slotFound) {
        // Note: reading variable directly moves or copies in consume mode; caller handles consume flag
        return { kind: 'slot', slot: slotFound.slot };
      }
      const itemFound = scope.lookupItem(name);
      if (itemFound && itemFound.kind === 'FnItem') {
        return {
          kind: 'value',
          value: makeValue(fnType([], primitiveType('()'), itemFound.isAsync), {
            fnItem: itemFound,
            capturedScope: scope,
          }),
        };
      }
      if (functions.has(name)) {
        const fnItem = functions.get(name);
        if (fnItem.__nativeExtern) {
          return { kind: 'value', value: fnItem.__nativeExtern };
        }
        return {
          kind: 'value',
          value: makeValue(fnType([], primitiveType('()'), fnItem.isAsync, fnItem.isUnsafe), {
            fnItem,
            capturedScope: globalScope,
          }),
        };
      }

      // Prelude constructors & functions
      if (name === 'None') {
        return { kind: 'value', value: makeValue(optionType(unknownType()), null) };
      }
      if (name === 'Some') {
        return {
          kind: 'value',
          value: makeValue(fnType([unknownType()], optionType(unknownType())), {
            native: (args) => makeValue(optionType(args[0].type), args[0]),
          }),
        };
      }
      if (name === 'Ok') {
        return {
          kind: 'value',
          value: makeValue(fnType([unknownType()], resultType(unknownType(), unknownType())), {
            native: (args) => makeValue(resultType(args[0].type, unknownType()), { ok: true, val: args[0] }),
          }),
        };
      }
      if (name === 'Err') {
        return {
          kind: 'value',
          value: makeValue(fnType([unknownType()], resultType(unknownType(), unknownType())), {
            native: (args) => makeValue(resultType(unknownType(), args[0].type), { ok: false, val: args[0] }),
          }),
        };
      }
      if (name === 'drop') {
        return {
          kind: 'value',
          value: makeValue(fnType([unknownType()], primitiveType('()')), {
            native: (args) => {
              const v = args[0];
              if (v?.value?.dropRef) v.value.dropRef();
              if (v?.value?.unlock) v.value.unlock();
              if (v?.value?.close) v.value.close();
              return makeValue(primitiveType('()'), undefined);
            },
          }),
        };
      }
      // Tuple struct constructor?
      const def = typeDefs.get(name);
      if (def && def.kind === 'StructItem') {
        if (def.structKind === 'unit') {
          return { kind: 'value', value: makeValue(structType(name), { isTuple: false, fields: new Map() }) };
        }
        if (def.structKind === 'tuple') {
          return {
            kind: 'value',
            value: makeValue(fnType([], structType(name)), {
              native: (args) => makeValue(structType(name), { isTuple: true, tupleFields: args }),
            }),
          };
        }
      }
    }

    // Multi-segment stdlib & associated functions
    const stdMatch = fullPath.replace(/^(std|core|alloc)::/, '');
    if (stdMatch === 'String::from' || stdMatch === 'String::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('String')), {
          native: (args) =>
            makeValue(primitiveType('String'), args.length > 0 ? String(unwrapRefVal(args[0]).value) : ''),
        }),
      };
    }
    if (stdMatch === 'String::from_utf8') {
      return {
        kind: 'value',
        value: makeValue(fnType([vecType(primitiveType('u8'))], resultType(primitiveType('String'), primitiveType('String'))), {
          native: (args) => {
            const raw = unwrapRefVal(args[0]);
            const bytes = Uint8Array.from((raw.value || []).map((v) => Number(unwrapRefVal(v).value)));
            try {
              const str = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('String'), str),
              });
            } catch {
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), 'invalid utf-8 sequence'),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'String::from_utf8_lossy' || stdMatch === 'str::from_utf8') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('String')), {
          native: (args) => {
            const raw = unwrapRefVal(args[0]);
            const bytes = Uint8Array.from((raw.value || []).map((v) => Number(unwrapRefVal(v).value)));
            const str = new TextDecoder().decode(bytes);
            if (stdMatch === 'str::from_utf8') {
              return makeValue(resultType(primitiveType('&str'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('&str'), str),
              });
            }
            return makeValue(primitiveType('String'), str);
          },
        }),
      };
    }
    if (stdMatch === 'Vec::new' || stdMatch === 'Vec::with_capacity') {
      return {
        kind: 'value',
        value: makeValue(fnType([], vecType(unknownType())), {
          native: () => makeValue(vecType(unknownType()), []),
        }),
      };
    }
    if (stdMatch === 'collections::HashMap::new' || stdMatch === 'HashMap::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], hashMapType(unknownType(), unknownType())), {
          native: () => makeValue(hashMapType(unknownType(), unknownType()), new Map()),
        }),
      };
    }
    if (stdMatch === 'collections::HashSet::new' || stdMatch === 'HashSet::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], hashSetType(unknownType())), {
          native: () => makeValue(hashSetType(unknownType()), new Map()),
        }),
      };
    }
    if (stdMatch === 'Option::Some') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], optionType(unknownType())), {
          native: (args) => makeValue(optionType(args[0].type), args[0]),
        }),
      };
    }
    if (stdMatch === 'Option::None') {
      return { kind: 'value', value: makeValue(optionType(unknownType()), null) };
    }
    if (stdMatch === 'Result::Ok') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], resultType(unknownType(), unknownType())), {
          native: (args) => makeValue(resultType(args[0].type, unknownType()), { ok: true, val: args[0] }),
        }),
      };
    }
    if (stdMatch === 'Result::Err') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], resultType(unknownType(), unknownType())), {
          native: (args) => makeValue(resultType(unknownType(), args[0].type), { ok: false, val: args[0] }),
        }),
      };
    }

    // Smart Pointers: Box, Rc, Arc, RefCell
    if (stdMatch === 'boxed::Box::new' || stdMatch === 'Box::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], boxType(unknownType())), {
          native: (args) => makeValue(boxType(args[0].type), { inner: args[0] }),
        }),
      };
    }
    if (stdMatch === 'boxed::Box::into_raw' || stdMatch === 'Box::into_raw') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], ptrType(unknownType(), true)), {
          native: (args) => {
            const b = unwrapRefVal(args[0]);
            const addr = nextPtrAddrRef.value;
            nextPtrAddrRef.value += 8n;
            return makeValue(ptrType(b.type.inner || b.value.inner.type, true), {
              addr,
              get: () => b.value.inner,
              set: (nv) => { b.value.inner = nv; },
            });
          },
        }),
      };
    }
    if (stdMatch === 'boxed::Box::from_raw' || stdMatch === 'Box::from_raw') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], boxType(unknownType())), {
          isUnsafe: true,
          name: 'Box::from_raw',
          native: (args) => {
            const p = args[0];
            return makeValue(boxType(p.type.inner), { inner: p.value.get() });
          },
        }),
      };
    }
    if (stdMatch === 'rc::Rc::new' || stdMatch === 'Rc::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], rcType(unknownType())), {
          native: (args) => {
            const state = { inner: args[0], strongCount: 1 };
            return makeValue(rcType(args[0].type), {
              state,
              get inner() { return state.inner; },
              dropRef: () => { state.strongCount = Math.max(0, state.strongCount - 1); },
            });
          },
        }),
      };
    }
    if (stdMatch === 'rc::Rc::clone' || stdMatch === 'Rc::clone') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], rcType(unknownType())), {
          native: (args) => cloneRustValue(args[0], loc),
        }),
      };
    }
    if (stdMatch === 'rc::Rc::strong_count' || stdMatch === 'Rc::strong_count') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], primitiveType('usize')), {
          native: (args) => {
            const r = unwrapRefVal(args[0]);
            return makeValue(primitiveType('usize'), BigInt(r.value.state.strongCount));
          },
        }),
      };
    }
    if (stdMatch === 'cell::RefCell::new' || stdMatch === 'RefCell::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], refCellType(unknownType())), {
          native: (args) => {
            const cell = { val: args[0], readers: 0, writing: false };
            return makeValue(refCellType(args[0].type), {
              borrow: (bLoc, bScope) => {
                if (cell.writing) {
                  throw new RustError('Panic', 'already mutably borrowed: BorrowError', bLoc);
                }
                cell.readers += 1;
                let released = false;
                const unlock = () => {
                  if (!released) {
                    released = true;
                    cell.readers = Math.max(0, cell.readers - 1);
                  }
                };
                if (bScope) bScope.tempDrops.push({ fn: unlock });
                return makeValue({ kind: 'refcell_borrow', inner: cell.val.type }, {
                  get: () => cell.val,
                  unlock,
                });
              },
              borrowMut: (bLoc, bScope) => {
                if (cell.writing || cell.readers > 0) {
                  throw new RustError('Panic', 'already borrowed: BorrowMutError', bLoc);
                }
                cell.writing = true;
                let released = false;
                const unlock = () => {
                  if (!released) {
                    released = true;
                    cell.writing = false;
                  }
                };
                if (bScope) bScope.tempDrops.push({ fn: unlock });
                return makeValue({ kind: 'refcell_borrow_mut', inner: cell.val.type }, {
                  get: () => cell.val,
                  set: (nv) => { cell.val = nv; },
                  unlock,
                });
              },
            });
          },
        }),
      };
    }
    if (stdMatch === 'thread::spawn') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], joinHandleType(unknownType())), {
          native: (args) => {
            const closure = args[0];
            const promise = (async () => {
              await Promise.resolve();
              try {
                const res = await invokeCallable(closure, [], [], loc);
                return makeValue(resultType(res.type, primitiveType('String')), { ok: true, val: res });
              } catch (err) {
                return makeValue(resultType(unknownType(), primitiveType('String')), {
                  ok: false,
                  val: makeValue(primitiveType('String'), err.message || String(err)),
                });
              } finally {
                if (closure.value?.isMoveCapture && closure.value.capturedScope) {
                  releaseScopeResources(closure.value.capturedScope);
                }
              }
            })();
            promise.catch(() => {});
            return makeValue(joinHandleType(unknownType()), { join: () => promise });
          },
        }),
      };
    }
    if (stdMatch === 'thread::sleep') {
      return {
        kind: 'value',
        value: makeValue(fnType([durationType()], primitiveType('()')), {
          native: async (args) => {
            const dur = unwrapRefVal(args[0]);
            const ms = dur.type.kind === 'duration' ? dur.value.ms : Number(dur.value);
            await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2000)));
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }

    // Time & Duration (`std::time`)
    if (stdMatch === 'time::Duration::from_millis' || stdMatch === 'Duration::from_millis') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('u64')], durationType()), {
          native: (args) => {
            const ms = Number(unwrapRefVal(args[0]).value);
            return makeValue(durationType(), { ms, ns: BigInt(Math.round(ms)) * 1_000_000n });
          },
        }),
      };
    }
    if (stdMatch === 'time::Duration::from_secs' || stdMatch === 'Duration::from_secs') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('u64')], durationType()), {
          native: (args) => {
            const secs = BigInt(unwrapRefVal(args[0]).value);
            return makeValue(durationType(), { ms: Number(secs) * 1000, ns: secs * 1_000_000_000n });
          },
        }),
      };
    }
    if (stdMatch === 'time::Duration::from_micros' || stdMatch === 'Duration::from_micros') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('u64')], durationType()), {
          native: (args) => {
            const us = BigInt(unwrapRefVal(args[0]).value);
            return makeValue(durationType(), { ms: Number(us) / 1000, ns: us * 1000n });
          },
        }),
      };
    }
    if (stdMatch === 'time::Duration::from_nanos' || stdMatch === 'Duration::from_nanos') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('u64')], durationType()), {
          native: (args) => {
            const ns = BigInt(unwrapRefVal(args[0]).value);
            return makeValue(durationType(), { ms: Number(ns) / 1_000_000, ns });
          },
        }),
      };
    }
    if (stdMatch === 'time::Duration::from_secs_f64' || stdMatch === 'Duration::from_secs_f64') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('f64')], durationType()), {
          native: (args) => {
            const ms = Number(unwrapRefVal(args[0]).value) * 1000;
            return makeValue(durationType(), { ms, ns: BigInt(Math.round(ms * 1_000_000)) });
          },
        }),
      };
    }
    if (stdMatch === 'time::Instant::now' || stdMatch === 'Instant::now') {
      return {
        kind: 'value',
        value: makeValue(fnType([], instantType()), {
          native: () => makeValue(instantType(), { tMs: performance.now() }),
        }),
      };
    }
    if (stdMatch === 'time::SystemTime::now' || stdMatch === 'SystemTime::now') {
      return {
        kind: 'value',
        value: makeValue(fnType([], systemTimeType()), {
          native: () => makeValue(systemTimeType(), { epochMs: Date.now() }),
        }),
      };
    }
    if (stdMatch === 'time::SystemTime::UNIX_EPOCH' || stdMatch === 'SystemTime::UNIX_EPOCH' || stdMatch === 'time::UNIX_EPOCH' || stdMatch === 'UNIX_EPOCH') {
      return {
        kind: 'value',
        value: makeValue(systemTimeType(), { epochMs: 0 }),
      };
    }

    // File System (`std::fs` & `std::path::Path`)
    if (stdMatch === 'fs::read_to_string') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('String'), primitiveType('String'))), {
          native: async (args) => {
            try {
              const text = await (await fsBackend()).readText(unwrapRefVal(args[0]).value);
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: true,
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
    if (stdMatch === 'fs::read') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(vecType(primitiveType('u8')), primitiveType('String'))), {
          native: async (args) => {
            try {
              const bytes = await (await fsBackend()).readBytes(unwrapRefVal(args[0]).value);
              return makeValue(resultType(vecType(primitiveType('u8')), primitiveType('String')), {
                ok: true,
                val: makeValue(vecType(primitiveType('u8')), Array.from(bytes, (b) => makeValue(primitiveType('u8'), BigInt(b)))),
              });
            } catch (err) {
              return makeValue(resultType(vecType(primitiveType('u8')), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::write') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: async (args) => {
            try {
              const path = String(unwrapRefVal(args[0]).value);
              const content = unwrapRefVal(args[1]);
              const bytes = content.type.kind === 'primitive'
                ? new TextEncoder().encode(String(content.value))
                : Uint8Array.from((content.value || []).map((b) => Number(unwrapRefVal(b).value)));
              await (await fsBackend()).writeBytes(path, bytes);
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('()'), undefined),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::copy') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('u64'), primitiveType('String'))), {
          native: async (args) => {
            try {
              const bytesCopied = await (await fsBackend()).copy(unwrapRefVal(args[0]).value, unwrapRefVal(args[1]).value);
              return makeValue(resultType(primitiveType('u64'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('u64'), BigInt(bytesCopied)),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('u64'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::remove_file') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: async (args) => {
            try {
              await (await fsBackend()).removeFile(unwrapRefVal(args[0]).value);
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('()'), undefined),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::create_dir' || stdMatch === 'fs::create_dir_all') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: async (args) => {
            try {
              const b = await fsBackend();
              if (stdMatch === 'fs::create_dir_all') await b.createDirAll(unwrapRefVal(args[0]).value);
              else await b.createDir(unwrapRefVal(args[0]).value);
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('()'), undefined),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::remove_dir_all' || stdMatch === 'fs::remove_dir') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('()'), primitiveType('String'))), {
          native: async (args) => {
            try {
              await (await fsBackend()).removeDirAll(unwrapRefVal(args[0]).value);
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('()'), undefined),
              });
            } catch (err) {
              return makeValue(resultType(primitiveType('()'), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::exists') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(primitiveType('bool'), primitiveType('String'))), {
          native: async (args) => makeValue(resultType(primitiveType('bool'), primitiveType('String')), {
            ok: true,
            val: makeValue(primitiveType('bool'), await (await fsBackend()).exists(unwrapRefVal(args[0]).value)),
          }),
        }),
      };
    }
    if (stdMatch === 'fs::read_dir') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(iteratorType(unknownType()), primitiveType('String'))), {
          native: async (args) => {
            try {
              const entries = await (await fsBackend()).readDir(unwrapRefVal(args[0]).value);
              const wrapped = entries.map((e) =>
                makeValue(resultType(dirEntryType(), primitiveType('String')), {
                  ok: true,
                  val: makeValue(dirEntryType(), e),
                })
              );
              const iter = makeIteratorFromValue(makeValue(vecType(resultType(dirEntryType(), primitiveType('String'))), wrapped), loc);
              return makeValue(resultType(iter.type, primitiveType('String')), { ok: true, val: iter });
            } catch (err) {
              return makeValue(resultType(iteratorType(unknownType()), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), err.message || String(err)),
              });
            }
          },
        }),
      };
    }
    if (stdMatch === 'fs::File::open' || stdMatch === 'fs::File::create') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType({ kind: 'fs_file' }, primitiveType('String'))), {
          native: async (args) => {
            const p = String(unwrapRefVal(args[0]).value);
            const b = await fsBackend();
            if (stdMatch === 'fs::File::create') {
              await b.writeBytes(p, new Uint8Array(0));
            } else if (!(await b.exists(p))) {
              return makeValue(resultType({ kind: 'fs_file' }, primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), `No such file: ${p}`),
              });
            }
            return makeValue(resultType({ kind: 'fs_file' }, primitiveType('String')), {
              ok: true,
              val: makeValue({ kind: 'fs_file' }, { path: p }),
            });
          },
        }),
      };
    }
    if (stdMatch === 'path::Path::new' || stdMatch === 'Path::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([], { kind: 'fs_path' }), {
          native: (args) => makeValue({ kind: 'fs_path' }, { path: String(unwrapRefVal(args[0]).value) }),
        }),
      };
    }

    // Standard I/O (`std::io`)
    if (stdMatch === 'io::stdin') {
      return {
        kind: 'value',
        value: makeValue(fnType([], stdinType()), {
          native: () => makeValue(stdinType(), {}),
        }),
      };
    }
    if (stdMatch === 'io::stdout') {
      return {
        kind: 'value',
        value: makeValue(fnType([], stdoutType()), {
          native: () => makeValue(stdoutType(), {}),
        }),
      };
    }

    // Networking (`std::net`)
    if (stdMatch === 'net::TcpListener::bind' || stdMatch === 'TcpListener::bind') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(tcpListenerType(), primitiveType('String'))), {
          native: (args) => {
            let addr = String(unwrapRefVal(args[0]).value);
            if (addr.endsWith(':0')) {
              const host = addr.slice(0, -2) || '127.0.0.1';
              addr = `${host}:${nextNetPort++}`;
            }
            if (tcpListeners.has(addr)) {
              return makeValue(resultType(tcpListenerType(), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), `address already in use: ${addr}`),
              });
            }
            const state = { queue: [], waiters: [] };
            tcpListeners.set(addr, state);
            return makeValue(resultType(tcpListenerType(), primitiveType('String')), {
              ok: true,
              val: makeValue(tcpListenerType(), {
                addr,
                accept: () => {
                  if (state.queue.length > 0) return Promise.resolve(state.queue.shift());
                  return new Promise((resolve) => state.waiters.push(resolve));
                },
              }),
            });
          },
        }),
      };
    }
    if (stdMatch === 'net::TcpStream::connect' || stdMatch === 'TcpStream::connect') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(tcpStreamType(), primitiveType('String'))), {
          native: (args) => {
            const addr = String(unwrapRefVal(args[0]).value);
            const listener = tcpListeners.get(addr);
            if (!listener) {
              return makeValue(resultType(tcpStreamType(), primitiveType('String')), {
                ok: false,
                val: makeValue(primitiveType('String'), `connection refused: ${addr}`),
              });
            }
            const clientAddr = `127.0.0.1:${nextNetPort++}`;
            const { client, server } = createTcpStreamPair(clientAddr, addr);
            if (listener.waiters.length > 0) listener.waiters.shift()(server);
            else listener.queue.push(server);
            return makeValue(resultType(tcpStreamType(), primitiveType('String')), {
              ok: true,
              val: makeValue(tcpStreamType(), client),
            });
          },
        }),
      };
    }
    if (stdMatch === 'net::UdpSocket::bind' || stdMatch === 'UdpSocket::bind') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType(udpSocketType(), primitiveType('String'))), {
          native: (args) => {
            let addr = String(unwrapRefVal(args[0]).value);
            if (addr.endsWith(':0')) {
              const host = addr.slice(0, -2) || '127.0.0.1';
              addr = `${host}:${nextNetPort++}`;
            }
            const state = { queue: [], waiters: [] };
            udpSockets.set(addr, state);
            return makeValue(resultType(udpSocketType(), primitiveType('String')), {
              ok: true,
              val: makeValue(udpSocketType(), {
                addr,
                recvPacket: () => {
                  if (state.queue.length > 0) return Promise.resolve(state.queue.shift());
                  return new Promise((resolve) => state.waiters.push(resolve));
                },
              }),
            });
          },
        }),
      };
    }

    // Environment (`std::env`)
    if (stdMatch === 'env::args') {
      return {
        kind: 'value',
        value: makeValue(fnType([], iteratorType(primitiveType('String'))), {
          native: () => {
            const items = envArgs.map((a) => makeValue(primitiveType('String'), a));
            return makeIteratorFromValue(makeValue(vecType(primitiveType('String')), items), loc);
          },
        }),
      };
    }
    if (stdMatch === 'env::var') {
      return {
        kind: 'value',
        value: makeValue(fnType([primitiveType('&str')], resultType(primitiveType('String'), primitiveType('String'))), {
          native: (args) => {
            const key = String(unwrapRefVal(args[0]).value);
            if (envMap.has(key)) {
              return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
                ok: true,
                val: makeValue(primitiveType('String'), envMap.get(key)),
              });
            }
            return makeValue(resultType(primitiveType('String'), primitiveType('String')), {
              ok: false,
              val: makeValue(primitiveType('String'), `environment variable not found: ${key}`),
            });
          },
        }),
      };
    }
    if (stdMatch === 'env::set_var') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          native: (args) => {
            envMap.set(String(unwrapRefVal(args[0]).value), String(unwrapRefVal(args[1]).value));
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (stdMatch === 'env::remove_var') {
      return {
        kind: 'value',
        value: makeValue(fnType([], primitiveType('()')), {
          native: (args) => {
            envMap.delete(String(unwrapRefVal(args[0]).value));
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }
    if (stdMatch === 'env::current_dir') {
      return {
        kind: 'value',
        value: makeValue(fnType([], resultType({ kind: 'fs_path' }, primitiveType('String'))), {
          native: () => makeValue(resultType({ kind: 'fs_path' }, primitiveType('String')), {
            ok: true,
            val: makeValue({ kind: 'fs_path' }, { path: currentDir }),
          }),
        }),
      };
    }

    if (stdMatch === 'sync::mpsc::channel' || stdMatch === 'mpsc::channel') {
      return {
        kind: 'value',
        value: makeValue(fnType([], tupleType([senderType(unknownType()), receiverType(unknownType())])), {
          native: () => makeChannelPair(),
        }),
      };
    }
    if (stdMatch === 'sync::Arc::new' || stdMatch === 'Arc::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], arcType(unknownType())), {
          native: (args) => {
            const state = { inner: args[0], strongCount: 1 };
            return makeValue(arcType(args[0].type), {
              state,
              get inner() { return state.inner; },
              dropRef: () => { state.strongCount = Math.max(0, state.strongCount - 1); },
            });
          },
        }),
      };
    }
    if (stdMatch === 'sync::Arc::clone' || stdMatch === 'Arc::clone') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], arcType(unknownType())), {
          native: (args) => cloneRustValue(args[0], loc),
        }),
      };
    }
    if (stdMatch === 'sync::Arc::strong_count' || stdMatch === 'Arc::strong_count') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], primitiveType('usize')), {
          native: (args) => {
            const a = unwrapRefVal(args[0]);
            return makeValue(primitiveType('usize'), BigInt(a.value.state.strongCount));
          },
        }),
      };
    }
    if (stdMatch === 'sync::Mutex::new' || stdMatch === 'Mutex::new') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], mutexType(unknownType())), {
          native: (args) => makeMutexValue(args[0]),
        }),
      };
    }
    if (stdMatch === 'mem::drop') {
      return {
        kind: 'value',
        value: makeValue(fnType([unknownType()], primitiveType('()')), {
          native: (args) => {
            const v = args[0];
            if (v?.value?.dropRef) v.value.dropRef();
            if (v?.value?.unlock) v.value.unlock();
            if (v?.value?.close) v.value.close();
            return makeValue(primitiveType('()'), undefined);
          },
        }),
      };
    }

    // Enum variant constructor `Enum::Variant` or Associated function `Type::func`
    if (resolvedSegs.length === 2) {
      const [left, right] = resolvedSegs.map((s) => s.name);
      const def = typeDefs.get(left);
      if (def && def.kind === 'EnumItem') {
        const variant = def.variants.find((v) => v.name === right);
        if (variant) {
          if (variant.variantKind === 'unit') {
            return {
              kind: 'value',
              value: makeValue(enumType(left), { variant: right, data: null }),
            };
          }
          if (variant.variantKind === 'tuple') {
            return {
              kind: 'value',
              value: makeValue(fnType([], enumType(left)), {
                native: (args) => {
                  if (args.length !== variant.fields.length) {
                    throw new RustError('CompileError', `variant \`${left}::${right}\` takes ${variant.fields.length} field(s), found ${args.length}`, loc);
                  }
                  const coerced = args.map((a, idx) =>
                    coerceLiteralToType(a, astTypeToRuntime(variant.fields[idx], typeAliases), loc)
                  );
                  return makeValue(enumType(left), { variant: right, data: coerced });
                },
              }),
            };
          }
        }
      }

      // Inherent associated function `Type::new(...)`
      const inherent = inherentImpls.get(left);
      if (inherent && inherent.has(right)) {
        const fnItem = inherent.get(right);
        return {
          kind: 'value',
          value: makeValue(fnType([], primitiveType('()'), fnItem.isAsync), {
            fnItem,
            capturedScope: globalScope,
          }),
        };
      }
      // Trait associated function `Type::default()`
      for (const [key, map] of traitImpls.entries()) {
        if (key.startsWith(`${left}::`) && map.has(right)) {
          const fnItem = map.get(right);
          return {
            kind: 'value',
            value: makeValue(fnType([], primitiveType('()'), fnItem.isAsync), {
              fnItem,
              capturedScope: globalScope,
            }),
          };
        }
      }
    }

    const stdExtra = stdlib.resolveStdPath(resolvedSegs, fullPath, loc);
    if (stdExtra) return stdExtra;

    throw new RustError('CompileError', `cannot find value or function \`${fullPath}\` in this scope`, loc);
  }

  async function evalExpr(expr, scope, opts = {}) {
    const consume = Boolean(opts.consume);

    switch (expr.kind) {
      case 'LiteralExpr': {
        if (expr.litType === 'int') {
          if (expr.suffix) {
            const checked = checkIntBounds(expr.suffix, expr.value, expr.loc);
            return makeValue(primitiveType(expr.suffix), checked);
          }
          const v = makeValue(primitiveType('i32'), expr.value);
          v.isUntypedLiteral = true;
          return v;
        }
        if (expr.litType === 'float') {
          if (expr.suffix === 'f32') {
            return makeValue(primitiveType('f32'), Math.fround(expr.value));
          }
          const v = makeValue(primitiveType('f64'), expr.value);
          if (!expr.suffix) v.isUntypedLiteral = true;
          return v;
        }
        if (expr.litType === 'bool') return makeValue(primitiveType('bool'), expr.value);
        if (expr.litType === 'char') return makeValue(primitiveType('char'), expr.value);
        if (expr.litType === 'string') return makeValue(primitiveType('&str'), expr.value);
        if (expr.litType === 'bytes') {
          const bytes = [...expr.value].map((c) => makeValue(primitiveType('u8'), BigInt(c.codePointAt(0))));
          return makeValue(arrayType(primitiveType('u8'), bytes.length), bytes);
        }
        break;
      }

      case 'PathExpr': {
        const res = resolvePathValue(expr.segments, scope, expr.loc);
        if (res.kind === 'slot') {
          // If reading a named reference variable, re-check if its borrow is still active
          return readSlotValue(res.slot, expr.loc, consume);
        }
        return res.value;
      }

      case 'BlockExpr':
        return evalBlock(expr, scope);

      case 'TupleExpr': {
        const elems = [];
        for (const el of expr.elements) {
          elems.push(await evalExpr(el, scope, { consume: true }));
        }
        return makeValue(tupleType(elems.map((e) => e.type)), elems);
      }

      case 'ArrayExpr': {
        if (expr.repeatCount) {
          const val = await evalExpr(expr.elements[0], scope);
          const count = Number(unwrapRefVal(await evalExpr(expr.repeatCount, scope)).value);
          const arr = Array.from({ length: count }, () => cloneRustValue(val, expr.loc));
          return makeValue(arrayType(val.type, count), arr);
        }
        const elems = [];
        for (const el of expr.elements) {
          elems.push(await evalExpr(el, scope, { consume: true }));
        }
        return makeValue(arrayType(elems[0]?.type || unknownType(), elems.length), elems);
      }

      case 'VecMacroExpr': {
        if (expr.repeatCount) {
          const val = await evalExpr(expr.elements[0], scope);
          const count = Number(unwrapRefVal(await evalExpr(expr.repeatCount, scope)).value);
          const arr = Array.from({ length: count }, () => cloneRustValue(val, expr.loc));
          return makeValue(vecType(val.type), arr);
        }
        const elems = [];
        for (const el of expr.elements) {
          elems.push(await evalExpr(el, scope, { consume: true }));
        }
        return makeValue(vecType(elems[0]?.type || unknownType()), elems);
      }

      case 'StructLiteralExpr': {
        // Support Enum::StructVariant { ... } OR Struct { ... }
        const segs = expr.path.map((s) => s.name);
        if (segs.length === 2) {
          const [enumName, varName] = segs;
          const def = typeDefs.get(enumName);
          if (def && def.kind === 'EnumItem') {
            const variant = def.variants.find((v) => v.name === varName && v.variantKind === 'struct');
            if (!variant) {
              throw new RustError('CompileError', `unknown struct variant \`${enumName}::${varName}\``, expr.loc);
            }
            const fieldMap = new Map();
            for (const f of expr.fields) {
              const fVal = await evalExpr(f.value, scope, { consume: true });
              const fDef = variant.fields.find((fd) => fd.name === f.name);
              if (!fDef) throw new RustError('CompileError', `no field \`${f.name}\` in variant \`${varName}\``, expr.loc);
              fieldMap.set(f.name, coerceLiteralToType(fVal, astTypeToRuntime(fDef.ty, typeAliases), expr.loc));
            }
            return makeValue(enumType(enumName), { variant: varName, data: fieldMap });
          }
        }

        const structName = segs[segs.length - 1];
        const def = typeDefs.get(structName);
        if (!def || def.kind !== 'StructItem') {
          throw new RustError('CompileError', `cannot find struct \`${structName}\` in this scope`, expr.loc);
        }
        const fieldMap = new Map();
        for (const f of expr.fields) {
          const fVal = await evalExpr(f.value, scope, { consume: true });
          const fDef = def.fields.find((fd) => fd.name === f.name);
          if (!fDef) throw new RustError('CompileError', `struct \`${structName}\` has no field \`${f.name}\``, expr.loc);
          fieldMap.set(f.name, coerceLiteralToType(fVal, astTypeToRuntime(fDef.ty, typeAliases), expr.loc));
        }
        if (expr.spread) {
          const spreadVal = unwrapRefVal(await evalExpr(expr.spread, scope, { consume: true }));
          if (spreadVal.type.kind === 'struct' && spreadVal.type.name === structName) {
            for (const [k, v] of spreadVal.value.fields.entries()) {
              if (!fieldMap.has(k)) fieldMap.set(k, v);
            }
          }
        }
        for (const fDef of def.fields) {
          if (!fieldMap.has(fDef.name)) {
            throw new RustError('CompileError', `missing field \`${fDef.name}\` in initializer of \`${structName}\``, expr.loc);
          }
        }
        return makeValue(structType(structName), { isTuple: false, fields: fieldMap });
      }

      case 'RangeExpr': {
        const start = expr.start ? unwrapRefVal(await evalExpr(expr.start, scope)) : null;
        const end = expr.end ? unwrapRefVal(await evalExpr(expr.end, scope)) : null;
        const elemType = start?.type || end?.type || primitiveType('i32');
        return makeValue(rangeType(elemType, expr.inclusive), { start, end });
      }

      case 'RefExpr':
        return evalPlaceRef(expr.expr, scope, expr.mutable, expr.loc);

      case 'UnsafeBlockExpr': {
        unsafeDepth++;
        try {
          return await evalBlock(expr.body, scope);
        } finally {
          unsafeDepth--;
        }
      }

      case 'MacroExpandedExpr': {
        const parsedBlock = ast.__parseExprFromTokens(expr.tokens);
        return await evalBlock(parsedBlock, scope);
      }

      case 'UnaryExpr': {
        if (expr.op === '*') {
          const val = await evalExpr(expr.expr, scope);
          if (val.type.kind === 'ptr') {
            if (unsafeDepth === 0) {
              throw new RustError('CompileError', 'dereference of raw pointer is unsafe and requires unsafe function or block', expr.loc);
            }
            return val.value.get();
          }
          if (
            val.type.kind === 'ref' ||
            val.type.kind === 'mutex_guard' ||
            val.type.kind === 'rwlock_read_guard' ||
            val.type.kind === 'rwlock_write_guard' ||
            val.type.kind === 'refcell_borrow' ||
            val.type.kind === 'refcell_borrow_mut'
          ) {
            return val.value.get();
          }
          if (val.type.kind === 'box' || val.type.kind === 'rc' || val.type.kind === 'arc') {
            return val.value.inner;
          }
          throw new RustError('TypeError', `type \`${formatRustType(val.type)}\` cannot be dereferenced`, expr.loc);
        }
        const val = unwrapRefVal(await evalExpr(expr.expr, scope));
        if (expr.op === '!') {
          if (val.type.name === 'bool') return makeValue(primitiveType('bool'), !val.value);
          if (isIntType(val.type)) return makeValue(val.type, ~val.value);
        }
        if (expr.op === '-') {
          if (isIntType(val.type)) {
            const negated = -val.value;
            const res = makeValue(val.type, checkIntBounds(val.type.name, negated, expr.loc));
            if (val.isUntypedLiteral) res.isUntypedLiteral = true;
            return res;
          }
          if (isFloatType(val.type)) {
            const res = makeValue(val.type, -val.value);
            if (val.isUntypedLiteral) res.isUntypedLiteral = true;
            return res;
          }
        }
        throw new RustError('TypeError', `cannot apply unary operator \`${expr.op}\` to \`${formatRustType(val.type)}\``, expr.loc);
      }

      case 'BinaryExpr': {
        if (
          ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(expr.op)
        ) {
          const rightVal = await evalExpr(expr.right, scope, { consume: true });
          return assignToPlace(expr.left, rightVal, expr.op, scope, expr.loc);
        }
        if (expr.op === '&&') {
          const l = unwrapRefVal(await evalExpr(expr.left, scope));
          if (!l.value) return makeValue(primitiveType('bool'), false);
          const r = unwrapRefVal(await evalExpr(expr.right, scope));
          return makeValue(primitiveType('bool'), Boolean(r.value));
        }
        if (expr.op === '||') {
          const l = unwrapRefVal(await evalExpr(expr.left, scope));
          if (l.value) return makeValue(primitiveType('bool'), true);
          const r = unwrapRefVal(await evalExpr(expr.right, scope));
          return makeValue(primitiveType('bool'), Boolean(r.value));
        }
        const left = await evalExpr(expr.left, scope);
        const right = await evalExpr(expr.right, scope);
        return computeBinaryOp(expr.op, left, right, expr.loc);
      }

      case 'CastExpr': {
        const target = astTypeToRuntime(expr.targetType, typeAliases);
        const rawVal = await evalExpr(expr.expr, scope);
        const val = target.kind === 'ptr' ? rawVal : unwrapRefVal(rawVal);
        return castRustValue(val, target, expr.loc);
      }

      case 'IfExpr': {
        const cond = unwrapRefVal(await evalExpr(expr.cond, scope));
        if (cond.type.name !== 'bool') {
          throw new RustError('TypeError', `mismatched types: expected \`bool\`, found \`${formatRustType(cond.type)}\``, expr.loc);
        }
        if (cond.value) {
          return evalBlock(expr.thenBranch, scope);
        }
        if (expr.elseBranch) {
          return expr.elseBranch.kind === 'BlockExpr'
            ? evalBlock(expr.elseBranch, scope)
            : evalExpr(expr.elseBranch, scope, { consume: true });
        }
        return makeValue(primitiveType('()'), undefined);
      }

      case 'IfLetExpr': {
        const scrutinee = await evalExpr(expr.scrutinee, scope, { consume: true });
        const armScope = new Scope(scope);
        try {
          if (bindPattern(expr.pattern, scrutinee, armScope, false, expr.loc)) {
            return await evalBlock(expr.thenBranch, armScope);
          }
        } finally {
          releaseScopeResources(armScope);
        }
        if (expr.elseBranch) {
          return expr.elseBranch.kind === 'BlockExpr'
            ? evalBlock(expr.elseBranch, scope)
            : evalExpr(expr.elseBranch, scope, { consume: true });
        }
        return makeValue(primitiveType('()'), undefined);
      }

      case 'MatchExpr': {
        const scrutinee = await evalExpr(expr.scrutinee, scope, { consume: true });
        checkMatchExhaustiveness(scrutinee, expr.arms, expr.loc);
        for (const arm of expr.arms) {
          const armScope = new Scope(scope);
          try {
            if (bindPattern(arm.pattern, scrutinee, armScope, false, expr.loc)) {
              if (arm.guard) {
                const guardVal = unwrapRefVal(await evalExpr(arm.guard, armScope));
                if (!guardVal.value) continue;
              }
              return await evalExpr(arm.body, armScope, { consume: true });
            }
          } finally {
            releaseScopeResources(armScope);
          }
        }
        throw new RustError('Panic', 'non-exhaustive patterns at runtime', expr.loc);
      }

      case 'LoopExpr': {
        let iters = 0;
        while (true) {
          if (++iters > MAX_LOOP_ITERS) {
            throw new RustError('Panic', 'loop iteration limit exceeded (possible infinite loop)', expr.loc);
          }
          try {
            await evalBlock(expr.body, scope);
          } catch (sig) {
            if (sig instanceof ContinueSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              continue;
            }
            if (sig instanceof BreakSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              return sig.value || makeValue(primitiveType('()'), undefined);
            }
            throw sig;
          }
        }
      }

      case 'WhileExpr': {
        let iters = 0;
        while (true) {
          if (++iters > MAX_LOOP_ITERS) {
            throw new RustError('Panic', 'while loop iteration limit exceeded', expr.loc);
          }
          const cond = unwrapRefVal(await evalExpr(expr.cond, scope));
          if (!cond.value) break;
          try {
            await evalBlock(expr.body, scope);
          } catch (sig) {
            if (sig instanceof ContinueSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              continue;
            }
            if (sig instanceof BreakSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              return sig.value || makeValue(primitiveType('()'), undefined);
            }
            throw sig;
          }
        }
        return makeValue(primitiveType('()'), undefined);
      }

      case 'WhileLetExpr': {
        let iters = 0;
        while (true) {
          if (++iters > MAX_LOOP_ITERS) {
            throw new RustError('Panic', 'while let loop iteration limit exceeded', expr.loc);
          }
          const scrutinee = await evalExpr(expr.scrutinee, scope, { consume: true });
          const loopScope = new Scope(scope);
          try {
            if (!bindPattern(expr.pattern, scrutinee, loopScope, false, expr.loc)) {
              break;
            }
            await evalBlock(expr.body, loopScope);
          } catch (sig) {
            if (sig instanceof ContinueSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              continue;
            }
            if (sig instanceof BreakSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              return sig.value || makeValue(primitiveType('()'), undefined);
            }
            throw sig;
          } finally {
            releaseScopeResources(loopScope);
          }
        }
        return makeValue(primitiveType('()'), undefined);
      }

      case 'ForExpr': {
        const iterTarget = await evalExpr(expr.iter, scope, { consume: true });
        const iter = makeIteratorFromValue(iterTarget, expr.loc);
        let iters = 0;
        while (true) {
          if (++iters > MAX_LOOP_ITERS) {
            throw new RustError('Panic', 'for loop iteration limit exceeded', expr.loc);
          }
          const item = await iter.value.next();
          if (item === null) break;
          const loopScope = new Scope(scope);
          try {
            bindPattern(expr.pattern, item, loopScope, false, expr.loc);
            await evalBlock(expr.body, loopScope);
          } catch (sig) {
            if (sig instanceof ContinueSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              continue;
            }
            if (sig instanceof BreakSignal) {
              if (sig.label && sig.label !== expr.label) throw sig;
              return sig.value || makeValue(primitiveType('()'), undefined);
            }
            throw sig;
          } finally {
            releaseScopeResources(loopScope);
          }
        }
        return makeValue(primitiveType('()'), undefined);
      }

      case 'BreakExpr': {
        const val = expr.value ? await evalExpr(expr.value, scope, { consume: true }) : makeValue(primitiveType('()'), undefined);
        throw new BreakSignal(expr.label, val);
      }

      case 'ContinueExpr':
        throw new ContinueSignal(expr.label);

      case 'ReturnExpr': {
        const val = expr.value ? await evalExpr(expr.value, scope, { consume: true }) : makeValue(primitiveType('()'), undefined);
        throw new ReturnSignal(val);
      }

      case 'ClosureExpr': {
        const closureParamTypes = expr.params.map((p) =>
          p.ty ? astTypeToRuntime(p.ty, typeAliases) : unknownType()
        );
        const closureRetType = expr.retType ? astTypeToRuntime(expr.retType, typeAliases) : unknownType();
        // If `move`, mark non-Copy captured variables in parent scope as moved!
        if (expr.isMove) {
          const paramNames = new Set();
          for (const p of expr.params) {
            if (p.pattern.kind === 'IdentPattern') paramNames.add(p.pattern.name);
          }
          const movedVars = new Map();
          const captureScope = new Scope(scope);
          const scanAndMove = (cur) => {
            if (!cur) return;
            for (const [name, slot] of cur.slots.entries()) {
              if (!paramNames.has(name) && !movedVars.has(name) && astReferencesIdent(expr.body, name)) {
                const val = readSlotValue(slot, expr.loc, true);
                movedVars.set(name, val);
                const cSlot = captureScope.define(name, val, slot.mutable);
                if (val.type.kind === 'sender' && val.value?.close) {
                  cSlot.onDrop = val.value.close;
                } else if ((val.type.kind === 'rc' || val.type.kind === 'arc') && val.value?.dropRef) {
                  cSlot.onDrop = val.value.dropRef;
                } else if ((val.type.kind === 'mutex_guard' || val.type.kind === 'refcell_borrow' || val.type.kind === 'refcell_borrow_mut') && val.value?.unlock) {
                  cSlot.onDrop = val.value.unlock;
                }
              }
            }
            if (cur.parent && cur.parent !== globalScope) scanAndMove(cur.parent);
          };
          scanAndMove(scope);
          return makeValue(fnType(closureParamTypes, closureRetType, false), {
            closureNode: expr,
            capturedScope: captureScope,
            isMoveCapture: true,
          });
        }
        return makeValue(fnType(closureParamTypes, closureRetType, false), {
          closureNode: expr,
          capturedScope: scope,
        });
      }

      case 'AsyncBlockExpr': {
        const promise = (async () => evalBlock(expr.body, scope))();
        promise.catch(() => {});
        return makeValue(futureType(unknownType()), { promise });
      }

      case 'AwaitExpr': {
        const target = await evalExpr(expr.expr, scope, { consume: true });
        if (target.type.kind === 'future') {
          return await target.value.promise;
        }
        if (target.type.kind === 'join_handle') {
          return await target.value.join();
        }
        throw new RustError('TypeError', `\`${formatRustType(target.type)}\` is not a future`, expr.loc);
      }

      case 'TryExpr': {
        const val = unwrapRefVal(await evalExpr(expr.expr, scope, { consume: true }));
        if (val.type.kind === 'result') {
          if (val.value.ok) return val.value.val;
          throw new ReturnSignal(val);
        }
        if (val.type.kind === 'option') {
          if (val.value !== null) return val.value;
          throw new ReturnSignal(makeValue(optionType(unknownType()), null));
        }
        throw new RustError('TypeError', `the \`?\` operator can only be applied to values that implement \`Try\` (\`Result\` or \`Option\`), found \`${formatRustType(val.type)}\``, expr.loc);
      }

      case 'CallExpr': {
        const callee = await evalExpr(expr.callee, scope);
        const args = [];
        for (const a of expr.args) {
          args.push(await evalExpr(a, scope, { consume: true }));
        }
        const typeArgs =
          expr.callee.kind === 'PathExpr'
            ? (expr.callee.segments[expr.callee.segments.length - 1].typeArgs || []).map((t) =>
                astTypeToRuntime(t, typeAliases)
              )
            : [];
        return invokeCallable(callee, args, typeArgs, expr.loc);
      }

      case 'MethodCallExpr':
        return evalMethodCall(expr.target, expr.method, expr.turbofish, expr.args, scope, expr.loc);

      case 'FieldExpr': {
        let target = unwrapRefVal(await evalExpr(expr.target, scope));
        while (target && (target.type.kind === 'box' || target.type.kind === 'rc' || target.type.kind === 'arc')) {
          target = unwrapRefVal(target.value.inner);
        }
        if (
          (target.type.kind === 'wrapping' ||
            target.type.kind === 'saturating' ||
            target.type.kind === 'nonzero') &&
          expr.isTupleIndex &&
          expr.field === '0'
        ) {
          return target.value.inner;
        }
        if (target.type.kind === 'tuple' && expr.isTupleIndex) {
          const idx = Number(expr.field);
          if (idx >= target.value.length) {
            throw new RustError('CompileError', `no field \`${idx}\` on tuple \`${formatRustType(target.type)}\``, expr.loc);
          }
          return target.value[idx];
        }
        if (target.type.kind === 'struct') {
          if (expr.isTupleIndex && target.value.isTuple) {
            const idx = Number(expr.field);
            return target.value.tupleFields[idx];
          }
          if (target.value.fields?.has(expr.field)) {
            return target.value.fields.get(expr.field);
          }
        }
        throw new RustError('CompileError', `no field \`${expr.field}\` on type \`${formatRustType(target.type)}\``, expr.loc);
      }

      case 'IndexExpr': {
        const target = unwrapRefVal(await evalExpr(expr.target, scope));
        const idxVal = unwrapRefVal(await evalExpr(expr.index, scope));
        if (idxVal.type.kind === 'range') {
          const arr = target.value;
          const start = idxVal.value.start ? Number(idxVal.value.start.value) : 0;
          const end = idxVal.value.end ? Number(idxVal.value.end.value) : arr.length;
          const sliceEnd = idxVal.type.inclusive ? end + 1 : end;
          if (start < 0 || sliceEnd > arr.length || start > sliceEnd) {
            throw new RustError('Panic', `slice index starts at ${start} / ends at ${sliceEnd} out of bounds for len ${arr.length}`, expr.loc);
          }
          return makeValue(sliceType(target.type.element), arr.slice(start, sliceEnd));
        }
        if (target.type.kind === 'vec' || target.type.kind === 'array' || target.type.kind === 'slice') {
          const idx = Number(idxVal.value);
          if (idx < 0 || idx >= target.value.length) {
            throw new RustError('Panic', `index out of bounds: the len is ${target.value.length} but the index is ${idx}`, expr.loc);
          }
          return target.value[idx];
        }
        if (target.type.kind === 'hashmap') {
          const hk = hashKey(idxVal);
          const entry = target.value.get(hk);
          if (!entry) throw new RustError('Panic', `no entry found for key`, expr.loc);
          return entry.val;
        }
        throw new RustError('TypeError', `cannot index into a value of type \`${formatRustType(target.type)}\``, expr.loc);
      }

      case 'MatchesMacroExpr': {
        const scrutinee = await evalExpr(expr.expr, scope, { consume: false });
        const armScope = new Scope(scope);
        try {
          if (!bindPattern(expr.pattern, scrutinee, armScope, false, expr.loc)) {
            return makeValue(primitiveType('bool'), false);
          }
          if (expr.guard) {
            const gVal = unwrapRefVal(await evalExpr(expr.guard, armScope));
            return makeValue(primitiveType('bool'), Boolean(gVal.value));
          }
          return makeValue(primitiveType('bool'), true);
        } finally {
          releaseScopeResources(armScope);
        }
      }

      case 'MacroExpr':
        return evalMacro(expr, scope);

      default:
        throw new RustError('CompileError', `unsupported expression kind \`${expr.kind}\``, expr.loc);
    }
  }

  function exprToSourceSummary(node) {
    if (!node) return '';
    switch (node.kind) {
      case 'LiteralExpr':
        if (node.litType === 'string') return JSON.stringify(node.value);
        if (node.litType === 'char') return `'${node.value}'`;
        return String(node.value);
      case 'PathExpr':
        return node.segments.map((s) => s.name).join('::');
      case 'UnaryExpr':
        return `${node.op}${exprToSourceSummary(node.expr)}`;
      case 'BinaryExpr':
        return `${exprToSourceSummary(node.left)} ${node.op} ${exprToSourceSummary(node.right)}`;
      case 'CallExpr':
        return `${exprToSourceSummary(node.callee)}(${node.args.map(exprToSourceSummary).join(', ')})`;
      default:
        return node.kind;
    }
  }

  async function evalMacro(expr, scope) {
    const { name, args, namedArgs, loc } = expr;
    const envLookup = (varName) => {
      const found = scope.lookupSlot(varName);
      if (!found) return null;
      return readSlotValue(found.slot, loc, false);
    };

    if (name === 'asm' || name === 'global_asm' || name === 'core::arch::asm' || name === 'std::arch::asm') {
      throw new RustError('CompileError', `\`${name}!\` (inline hardware assembly) is a native API unavailable in WebRust (cannot run in a browser)`, loc);
    }

    if (name === 'println' || name === 'print' || name === 'eprintln' || name === 'eprint' || name === 'format' || name === 'panic') {
      if (args.length === 0) {
        if (name === 'println') emitStdout('', true);
        if (name === 'eprintln') emitStderr('');
        if (name === 'panic') throw new RustError('Panic', 'explicit panic', loc);
        return makeValue(name === 'format' ? primitiveType('String') : primitiveType('()'), name === 'format' ? '' : undefined);
      }
      const tplVal = unwrapRefVal(await evalExpr(args[0], scope));
      if (tplVal.type.kind !== 'primitive' || (tplVal.type.name !== '&str' && tplVal.type.name !== 'String')) {
        throw new RustError('SyntaxError', `format argument must be a string literal`, loc);
      }
      const posVals = [];
      for (let i = 1; i < args.length; i++) {
        posVals.push(await evalExpr(args[i], scope));
      }
      const namedMap = new Map();
      for (const na of namedArgs || []) {
        namedMap.set(na.name, await evalExpr(na.expr, scope));
      }

      const formatted = formatRustString(tplVal.value, posVals, namedMap, envLookup, loc);
      if (name === 'println') {
        emitStdout(formatted, true);
        return makeValue(primitiveType('()'), undefined);
      }
      if (name === 'print') {
        emitStdout(formatted, false);
        return makeValue(primitiveType('()'), undefined);
      }
      if (name === 'eprintln') {
        emitStderr(formatted);
        return makeValue(primitiveType('()'), undefined);
      }
      if (name === 'eprint') {
        stderrLines.push(formatted);
        if (onStderr) onStderr(formatted);
        return makeValue(primitiveType('()'), undefined);
      }
      if (name === 'format') {
        return makeValue(primitiveType('String'), formatted);
      }
      if (name === 'panic') {
        throw new RustError('Panic', formatted, loc);
      }
    }

    if (name === 'write' || name === 'writeln') {
      if (args.length < 1) {
        throw new RustError('SyntaxError', `${name}! expects at least a writer destination`, loc);
      }
      const dstRaw = await evalExpr(args[0], scope);
      const dst = unwrapRefVal(dstRaw);
      let formatted = '';
      if (args.length >= 2) {
        const tplVal = unwrapRefVal(await evalExpr(args[1], scope));
        const posVals = [];
        for (let i = 2; i < args.length; i++) {
          posVals.push(await evalExpr(args[i], scope));
        }
        const namedMap = new Map();
        for (const na of namedArgs || []) {
          namedMap.set(na.name, await evalExpr(na.expr, scope));
        }
        formatted = formatRustString(tplVal.value, posVals, namedMap, envLookup, loc);
      }
      if (name === 'writeln') formatted += '\n';

      if (dst.type.kind === 'primitive' && dst.type.name === 'String') {
        const curStr = dstRaw.type.kind === 'ref' ? String(dstRaw.value.get().value) : String(dst.value);
        const nextVal = makeValue(primitiveType('String'), curStr + formatted);
        if (dstRaw.type.kind === 'ref' && dstRaw.value.set) {
          dstRaw.value.set(nextVal);
        } else {
          dst.value = nextVal.value;
        }
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      }
      if (dst.type.kind === 'stdout') {
        emitStdout(formatted, false);
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      }
      if (dst.type.kind === 'stderr') {
        stderrLines.push(formatted);
        if (onStderr) onStderr(formatted);
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      }
      if (dst.type.kind === 'fs_file') {
        const b = await fsBackend();
        const bytes = new TextEncoder().encode(formatted);
        if (dst.value.append && (await b.exists(dst.value.path))) {
          const prev = await b.readBytes(dst.value.path);
          const merged = new Uint8Array(prev.length + bytes.length);
          merged.set(prev, 0);
          merged.set(bytes, prev.length);
          await b.writeBytes(dst.value.path, merged);
        } else {
          await b.writeBytes(dst.value.path, bytes);
        }
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      }
      if (dst.type.kind === 'tcp_stream') {
        dst.value.writeBytes(Array.from(new TextEncoder().encode(formatted)));
        return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
      }
      return makeValue(resultType(primitiveType('()'), primitiveType('String')), { ok: true, val: makeValue(primitiveType('()'), undefined) });
    }

    if (name === 'concat') {
      const parts = [];
      for (const a of args) {
        parts.push(formatDisplay(await evalExpr(a, scope)));
      }
      return makeValue(primitiveType('&str'), parts.join(''));
    }

    if (name === 'stringify') {
      return makeValue(primitiveType('&str'), args.map(exprToSourceSummary).join(', '));
    }

    if (name === 'line') {
      return makeValue(primitiveType('u32'), BigInt(loc?.line || 1));
    }
    if (name === 'column') {
      return makeValue(primitiveType('u32'), BigInt(loc?.col || 1));
    }
    if (name === 'file') {
      return makeValue(primitiveType('&str'), options.fileName || 'src/main.rs');
    }
    if (name === 'module_path') {
      return makeValue(primitiveType('&str'), options.crateName || 'webrust_crate');
    }

    if (name === 'cfg') {
      const arg = args[0];
      if (!arg) return makeValue(primitiveType('bool'), false);
      if (arg.kind === 'PathExpr') {
        const flag = arg.segments.map((s) => s.name).join('::');
        return makeValue(primitiveType('bool'), flag === 'wasm' || flag === 'target_family_wasm' || flag === 'debug_assertions');
      }
      if (arg.kind === 'BinaryExpr' && arg.op === '=') {
        const k = arg.left.kind === 'PathExpr' ? arg.left.segments.map((s) => s.name).join('::') : '';
        const v = arg.right.kind === 'LiteralExpr' ? String(arg.right.value) : '';
        if (k === 'target_arch') return makeValue(primitiveType('bool'), v === 'wasm32');
        if (k === 'target_family') return makeValue(primitiveType('bool'), v === 'wasm');
        if (k === 'target_os') return makeValue(primitiveType('bool'), v === 'webrust' || v === 'unknown');
        return makeValue(primitiveType('bool'), false);
      }
      return makeValue(primitiveType('bool'), false);
    }

    if (name === 'env' || name === 'option_env') {
      const keyVal = unwrapRefVal(await evalExpr(args[0], scope));
      const key = String(keyVal.value);
      if (envMap.has(key)) {
        const sVal = makeValue(primitiveType('&str'), envMap.get(key));
        return name === 'option_env' ? makeValue(optionType(primitiveType('&str')), sVal) : sVal;
      }
      if (name === 'option_env') {
        return makeValue(optionType(primitiveType('&str')), null);
      }
      throw new RustError('CompileError', `environment variable \`${key}\` not defined at compile time`, loc);
    }

    if (name === 'include_str' || name === 'include_bytes') {
      const pathVal = unwrapRefVal(await evalExpr(args[0], scope));
      const p = String(pathVal.value);
      const b = await fsBackend();
      if (!(await b.exists(p))) {
        throw new RustError('CompileError', `couldn't read ${p}: No such file in virtual FS`, loc);
      }
      if (name === 'include_str') {
        return makeValue(primitiveType('&str'), await b.readText(p));
      }
      const bytes = await b.readBytes(p);
      return makeValue(arrayType(primitiveType('u8'), bytes.length), Array.from(bytes, (x) => makeValue(primitiveType('u8'), BigInt(x))));
    }

    if (name === 'assert' || name === 'debug_assert') {
      const cond = unwrapRefVal(await evalExpr(args[0], scope));
      if (!cond.value) {
        const msg = args[1] ? formatDisplay(await evalExpr(args[1], scope)) : 'assertion failed';
        throw new RustError('Panic', msg, loc);
      }
      return makeValue(primitiveType('()'), undefined);
    }

    if (name === 'assert_eq' || name === 'assert_ne' || name === 'debug_assert_eq' || name === 'debug_assert_ne') {
      const a = await evalExpr(args[0], scope);
      const b = await evalExpr(args[1], scope);
      const eq = deepEqual(a, b);
      const isEq = name === 'assert_eq' || name === 'debug_assert_eq';
      if (isEq && !eq) {
        throw new RustError('Panic', `assertion \`left == right\` failed\n  left: ${formatDebug(a)}\n right: ${formatDebug(b)}`, loc);
      }
      if (!isEq && eq) {
        throw new RustError('Panic', `assertion \`left != right\` failed\n  left: ${formatDebug(a)}\n right: ${formatDebug(b)}`, loc);
      }
      return makeValue(primitiveType('()'), undefined);
    }

    if (name === 'dbg') {
      const val = await evalExpr(args[0], scope, { consume: true });
      emitStderr(`[${loc ? `${loc.line}:${loc.col}` : '?'}] ${formatDebug(val)}`);
      return val;
    }

    if (name === 'todo' || name === 'unimplemented' || name === 'unreachable') {
      const msg = name === 'unreachable' ? 'internal error: entered unreachable code' : 'not yet implemented';
      throw new RustError('Panic', msg, loc);
    }

    if (name === 'tokio::join' || name === 'futures::join' || name === 'join') {
      const promises = [];
      for (const a of args) {
        const fVal = await evalExpr(a, scope, { consume: true });
        if (fVal.type.kind === 'future') {
          promises.push(fVal.value.promise);
        } else if (fVal.type.kind === 'join_handle') {
          promises.push(fVal.value.join());
        } else {
          promises.push(Promise.resolve(fVal));
        }
      }
      const results = await Promise.all(promises);
      return makeValue(tupleType(results.map((r) => r.type)), results);
    }

    throw new RustError('CompileError', `unknown macro \`${name}!\``, loc);
  }

  // Built-in Test Runner mode (`#[test]`, `#[should_panic]`, `#[ignore]`)
  if (testMode) {
    const results = [];
    let passed = 0;
    let failed = 0;
    let ignored = 0;
    for (const { fnItem, fullName } of testItems) {
      const isIgnored = (fnItem.attrs || []).some((a) => a.name === 'ignore');
      if (isIgnored && !options.includeIgnored) {
        ignored++;
        results.push({ name: fullName, status: 'ignored', durationMs: 0, error: null });
        emitStdout(`test ${fullName} ... ignored`, true);
        continue;
      }
      const shouldPanic = (fnItem.attrs || []).some((a) => a.name === 'should_panic');
      const tStart = performance.now();
      const testCallVal = makeValue(fnType([], primitiveType('()'), fnItem.isAsync, fnItem.isUnsafe), {
        fnItem,
        capturedScope: globalScope,
      });
      try {
        let res = await invokeCallable(testCallVal, [], [], fnItem.loc);
        if (res && res.type.kind === 'future') {
          await res.value.promise;
        }
        const dur = Math.round((performance.now() - tStart) * 100) / 100;
        if (shouldPanic) {
          failed++;
          const msg = `test did not panic as expected`;
          results.push({ name: fullName, status: 'failed', durationMs: dur, error: msg });
          emitStdout(`test ${fullName} ... FAILED`, true);
        } else {
          passed++;
          results.push({ name: fullName, status: 'ok', durationMs: dur, error: null });
          emitStdout(`test ${fullName} ... ok`, true);
        }
      } catch (err) {
        const dur = Math.round((performance.now() - tStart) * 100) / 100;
        if (shouldPanic) {
          passed++;
          results.push({ name: fullName, status: 'ok', durationMs: dur, error: null });
          emitStdout(`test ${fullName} ... ok`, true);
        } else {
          failed++;
          results.push({ name: fullName, status: 'failed', durationMs: dur, error: err.message || String(err) });
          emitStdout(`test ${fullName} ... FAILED`, true);
        }
      }
    }
    const finalStdout = stdoutBuffer;
    const fsSnapshot = serializeVfs();
    if (options.storage?.save) {
      await options.storage.save(fsSnapshot);
    }
    return {
      stdout: finalStdout,
      stdoutLines,
      stderr: stderrLines.join('\n'),
      returnValue: null,
      fs: fsSnapshot,
      exitCode: failed > 0 ? 1 : 0,
      testReport: {
        total: results.length,
        passed,
        failed,
        ignored,
        results,
      },
    };
  }

  // Entry point: execute `main()`
  const mainFn = functions.get('main');
  if (!mainFn) {
    throw new RustError('CompileError', '`main` function not found in crate');
  }

  const mainCallVal = makeValue(fnType([], primitiveType('()'), mainFn.isAsync, mainFn.isUnsafe), {
    fnItem: mainFn,
    capturedScope: globalScope,
  });

  let exitCode = 0;
  let returnValue = makeValue(primitiveType('()'), undefined);
  try {
    returnValue = await invokeCallable(mainCallVal, [], [], mainFn.loc);
    if (returnValue && returnValue.type.kind === 'future') {
      returnValue = await returnValue.value.promise;
    }
  } catch (sig) {
    if (sig instanceof ProcessExitSignal) {
      exitCode = sig.code;
      returnValue = makeValue(primitiveType('()'), undefined);
    } else {
      throw sig;
    }
  }

  const fsSnapshot = serializeVfs();
  if (options.storage?.save) {
    await options.storage.save(fsSnapshot);
  }

  // Flush remaining partial stdout buffer line if any
  const finalStdout = stdoutBuffer;
  return {
    stdout: finalStdout,
    stdoutLines,
    stderr: stderrLines.join('\n'),
    returnValue: serializeValue(returnValue),
    fs: fsSnapshot,
    exitCode,
  };
}
