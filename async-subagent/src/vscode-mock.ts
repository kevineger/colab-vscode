import { createRequire } from 'module';
import Module = require('module');
const require = createRequire(import.meta.url);

// Minimal mock to prevent crashes when importing from colab-vscode
const vscodeMock = {
  Uri: { parse: (s: string) => ({ fsPath: s }) },
  EventEmitter: class {
    event = () => {};
    fire() {}
  },
  Disposable: { from: () => ({ dispose: () => {} }) },
  window: { showInformationMessage: () => {} },
  workspace: { getConfiguration: () => ({ get: () => undefined }) },
};

// @ts-expect-error - _load is an internal Node.js method
const originalLoad = Module._load;
// @ts-expect-error - _load is an internal Node.js method
Module._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === 'vscode') return vscodeMock;
  return originalLoad.call(this, request, parent, isMain);
};
