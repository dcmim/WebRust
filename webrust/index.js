// Self-hosted Worker Runtime Listener & Bootstrap (MUST be at top of entry point)
const isBrowserWorker =
  typeof globalThis['WorkerGlobalScope'] === 'function' &&
  typeof self !== 'undefined' &&
  self instanceof globalThis['WorkerGlobalScope'] &&
  typeof self.addEventListener === 'function';

async function executeWorkerPayload(code, options = {}, post) {
  const start = performance.now();
  try {
    const tokens = tokenize(code);
    const ast = parseProgram(tokens);
    const result = await interpretProgram(ast, {
      ...options,
      onStdout: (chunk) => post({ type: 'stdout', chunk }),
      onStderr: (chunk) => post({ type: 'stderr', chunk }),
    });
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    post({
      type: 'done',
      ok: true,
      stdout: result.stdout,
      stdoutLines: result.stdoutLines,
      stderr: result.stderr,
      returnValue: result.returnValue,
      fs: result.fs ?? null,
      exitCode: result.exitCode ?? 0,
      testReport: result.testReport ?? null,
      durationMs,
      error: null,
    });
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    post({
      type: 'done',
      ok: false,
      stdout: '',
      stdoutLines: [],
      stderr: '',
      returnValue: null,
      fs: null,
      exitCode: 1,
      testReport: null,
      durationMs,
      error: {
        kind: err.kind || 'Error',
        message: err.message || String(err),
        rawMessage: err.rawMessage || err.message || String(err),
        loc: err.loc || null,
      },
    });
  }
}

if (isBrowserWorker) {
  self.addEventListener('message', (event) => {
    const { code, options } = event.data || {};
    if (typeof code === 'string') {
      executeWorkerPayload(code, options || {}, (msg) => self.postMessage(msg));
    }
  });
} else if (typeof Worker === 'undefined' && typeof process !== 'undefined' && process.versions?.node) {
  const wtSpecifier = 'node:' + 'worker_threads';
  const { isMainThread, parentPort } = await import(/* @vite-ignore */ wtSpecifier);
  if (!isMainThread && parentPort) {
    parentPort.on('message', (msg) => {
      const { code, options } = msg || {};
      if (typeof code === 'string') {
        executeWorkerPayload(code, options || {}, (out) => parentPort.postMessage(out));
      }
    });
  }
}

// Pure JavaScript Single-File-Ready WebRust Public API & Stdlib Enhancements
import { tokenize } from './lexer.js';
import { parseProgram } from './parser.js';
import { interpretProgram } from './interpreter.js';

export { tokenize } from './lexer.js';
export { parseProgram } from './parser.js';
export { interpretProgram } from './interpreter.js';
export { RustError, formatRustType, serializeValue } from './types.js';
export { formatDebug, formatDisplay, formatRustString } from './formatter.js';
export {
  BLOCKED_NATIVE_APIS,
  isBlockedNativePath,
  getStdlibStats,
  hasStdFunction,
  listStdlibModules,
  listTypeMethods,
} from './stdlib-catalog.js';

export async function runRust(code, options = {}) {
  const start = performance.now();
  try {
    const tokens = tokenize(code);
    const ast = parseProgram(tokens);
    const result = await interpretProgram(ast, options);
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      ok: true,
      stdout: result.stdout,
      stdoutLines: result.stdoutLines,
      stderr: result.stderr,
      returnValue: result.returnValue,
      fs: result.fs ?? null,
      exitCode: result.exitCode ?? 0,
      testReport: result.testReport ?? null,
      durationMs,
      error: null,
    };
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      ok: false,
      stdout: '',
      stdoutLines: [],
      stderr: '',
      returnValue: null,
      fs: null,
      exitCode: 1,
      testReport: null,
      durationMs,
      error: {
        kind: err.kind || 'Error',
        message: err.message || String(err),
        rawMessage: err.rawMessage || err.message || String(err),
        loc: err.loc || null,
      },
    };
  }
}

export async function runRustTests(code, options = {}) {
  return runRust(code, { ...options, testMode: true });
}

function extractSerializableWorkerOptions(options = {}) {
  const out = {};
  const keys = [
    'stdin',
    'env',
    'args',
    'cwd',
    'fs',
    'testMode',
    'includeIgnored',
    'fileName',
    'crateName',
  ];
  for (const k of keys) {
    if (options[k] !== undefined) {
      out[k] = options[k];
    }
  }
  return out;
}

export async function runRustInWorker(code, options = {}) {
  const timeoutMs = options.timeoutMs ?? 8000;
  const onStdout = options.onStdout || null;
  const onStderr = options.onStderr || null;
  const workerOptions = extractSerializableWorkerOptions(options);

  // Browser Web Worker path (self-hosted from this single file via import.meta.url)
  if (typeof Worker !== 'undefined') {
    return new Promise((resolve) => {
      const worker = new Worker(new URL(import.meta.url), { type: 'module' });
      let settled = false;
      let accStdout = '';
      let accStderr = '';

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.terminate();
        resolve({
          ok: false,
          stdout: accStdout,
          stdoutLines: accStdout ? accStdout.split('\n').filter(Boolean) : [],
          stderr: accStderr,
          returnValue: null,
          fs: null,
          exitCode: 1,
          testReport: null,
          durationMs: timeoutMs,
          error: {
            kind: 'TimeoutError',
            message: `Execution timed out after ${timeoutMs}ms`,
            rawMessage: `Execution timed out after ${timeoutMs}ms`,
            loc: null,
          },
        });
      }, timeoutMs);

      worker.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'stdout') {
          accStdout += msg.chunk;
          if (onStdout) onStdout(msg.chunk);
        } else if (msg.type === 'stderr') {
          accStderr += msg.chunk;
          if (onStderr) onStderr(msg.chunk);
        } else if (msg.type === 'done') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          resolve({
            ok: msg.ok,
            stdout: msg.stdout || accStdout,
            stdoutLines: msg.stdoutLines || [],
            stderr: msg.stderr || accStderr,
            returnValue: msg.returnValue,
            fs: msg.fs ?? null,
            exitCode: msg.exitCode ?? (msg.ok ? 0 : 1),
            testReport: msg.testReport ?? null,
            durationMs: msg.durationMs,
            error: msg.error,
          });
        }
      };

      worker.onerror = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.terminate();
        resolve({
          ok: false,
          stdout: accStdout,
          stdoutLines: [],
          stderr: accStderr,
          returnValue: null,
          fs: null,
          exitCode: 1,
          testReport: null,
          durationMs: 0,
          error: {
            kind: 'WorkerError',
            message: err.message || 'Web Worker execution failed',
            rawMessage: err.message || 'Web Worker execution failed',
            loc: null,
          },
        });
      };

      worker.postMessage({ code, options: workerOptions });
    });
  }

  // Node.js worker_threads path (self-hosted from this single file via import.meta.url)
  const wtSpecifier = 'node:' + 'worker_threads';
  const { Worker: NodeWorker } = await import(/* @vite-ignore */ wtSpecifier);
  return new Promise((resolve) => {
    const workerUrl = new URL(import.meta.url);
    const worker = new NodeWorker(workerUrl);
    let settled = false;
    let accStdout = '';
    let accStderr = '';

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve({
        ok: false,
        stdout: accStdout,
        stdoutLines: [],
        stderr: accStderr,
        returnValue: null,
        fs: null,
        exitCode: 1,
        testReport: null,
        durationMs: timeoutMs,
        error: {
          kind: 'TimeoutError',
          message: `Execution timed out after ${timeoutMs}ms`,
          rawMessage: `Execution timed out after ${timeoutMs}ms`,
          loc: null,
        },
      });
    }, timeoutMs);

    worker.on('message', (msg) => {
      if (!msg) return;
      if (msg.type === 'stdout') {
        accStdout += msg.chunk;
        if (onStdout) onStdout(msg.chunk);
      } else if (msg.type === 'stderr') {
        accStderr += msg.chunk;
        if (onStderr) onStderr(msg.chunk);
      } else if (msg.type === 'done') {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.terminate();
        resolve({
          ok: msg.ok,
          stdout: msg.stdout || accStdout,
          stdoutLines: msg.stdoutLines || [],
          stderr: msg.stderr || accStderr,
          returnValue: msg.returnValue,
          fs: msg.fs ?? null,
          exitCode: msg.exitCode ?? (msg.ok ? 0 : 1),
          testReport: msg.testReport ?? null,
          durationMs: msg.durationMs,
          error: msg.error,
        });
      }
    });

    worker.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve({
        ok: false,
        stdout: accStdout,
        stdoutLines: [],
        stderr: accStderr,
        returnValue: null,
        fs: null,
        exitCode: 1,
        testReport: null,
        durationMs: 0,
        error: {
          kind: 'WorkerError',
          message: err.message || 'Node worker_threads execution failed',
          rawMessage: err.message || 'Node worker_threads execution failed',
          loc: null,
        },
      });
    });

    worker.postMessage({ code, options: workerOptions });
  });
}
