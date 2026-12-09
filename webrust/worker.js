// Universal WebRust Worker Entrypoint (Browser Web Worker & Node worker_threads)

import { tokenize } from './lexer.js';
import { parseProgram } from './parser.js';
import { interpretProgram } from './interpreter.js';

async function executeCode(code, options = {}) {
  const start = performance.now();
  const post = (msg) => {
    if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
      self.postMessage(msg);
    } else if (globalThis.__webrustParentPort) {
      globalThis.__webrustParentPort.postMessage(msg);
    }
  };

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

// Browser Web Worker listener
if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', (event) => {
    const { code, options } = event.data || {};
    if (typeof code === 'string') {
      executeCode(code, options || {});
    }
  });
} else if (typeof process !== 'undefined' && process.versions?.node) {
  // Node worker_threads listener
  import('node:worker_threads').then(({ parentPort }) => {
    if (parentPort) {
      globalThis.__webrustParentPort = parentPort;
      parentPort.on('message', (msg) => {
        const { code, options } = msg || {};
        if (typeof code === 'string') {
          executeCode(code, options || {});
        }
      });
    }
  });
}
