/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Kernel, KernelMessage } from '@jupyterlab/services';
import { ConnectionResolver } from '../../mcp/connection.js';
import {
  SessionManagerFactory,
  defaultSessionManagerFactory,
} from '../../mcp/factories.js';

/**
 * Manages a persistent Jupyter kernel session across multiple
 * `display_cell` invocations.
 *
 * Unlike `handleExecuteHeadless` (which creates and shuts down a
 * session per call), this class reuses a single session so that
 * variables defined in cell 1 are available in cell 2.
 *
 * The session is created lazily on the first `execute()` call and
 * reused for all subsequent calls within the same MCP connection.
 */
export class KernelSession {
  private kernelPromise: Promise<Kernel.IKernelConnection> | null = null;

  /**
   * Creates a new {@link KernelSession}.
   *
   * @param resolver - The connection resolver for Colab
   * runtimes.
   * @param createSessionManager - Factory for creating
   * session managers.
   */
  constructor(
    private readonly resolver: ConnectionResolver,
    private readonly createSessionManager:
      SessionManagerFactory = defaultSessionManagerFactory,
  ) {}

  /**
   * Executes code on the persistent kernel session.
   *
   * On the first call, resolves the Colab connection and starts
   * a Jupyter session. Subsequent calls reuse the same session.
   *
   * @param code - The Python code to execute.
   * @param onIOPub - Callback invoked for each IOPub message.
   */
  async execute(
    code: string,
    onIOPub: (msg: KernelMessage.IIOPubMessage) => void,
  ): Promise<void> {
    const kernel = await this.ensureSession();

    const future = kernel.requestExecute({ code });
    future.onIOPub = onIOPub;
    await future.done;
  }

  /**
   * Ensures the Jupyter session is started and returns the kernel
   * connection. Idempotent — if the session is already running or
   * being created, returns the existing kernel.
   *
   * @returns The active kernel connection.
   */
  private ensureSession(): Promise<Kernel.IKernelConnection> {
    this.kernelPromise ??= this.startSession().catch((err: unknown) => {
      this.kernelPromise = null;
      throw err;
    });
    return this.kernelPromise;
  }

  /**
   * Starts a new Jupyter session on the active Colab runtime and
   * runs the kernel preamble to configure output renderers.
   *
   * @returns The kernel connection for the new session.
   */
  private async startSession(): Promise<Kernel.IKernelConnection> {
    const { settings } = await this.resolver.resolve();
    const sessionManager = this.createSessionManager(settings);

    const session = await sessionManager.startNew({
      name: 'MCP Session',
      path: 'mcp-session.ipynb',
      type: 'notebook',
      kernel: { name: 'python3' },
    });

    if (!session.kernel) {
      throw new Error('Failed to start kernel.');
    }

    await this.runPreamble(session.kernel);
    return session.kernel;
  }

  /**
   * Runs a one-time configuration preamble on the kernel.
   *
   * Configures libraries to output structured MIME types that
   * our renderers can handle, rather than full HTML pages with
   * embedded scripts (which DOMPurify would strip).
   *
   * @param kernel - The kernel connection to configure.
   */
  private async runPreamble(kernel: Kernel.IKernelConnection): Promise<void> {
    const preamble = `
try:
    import plotly.io as _pio
    # Use plotly_mimetype renderer so fig.show() outputs
    # application/vnd.plotly.v1+json instead of text/html
    # with embedded <script> tags.
    _pio.renderers.default = "plotly_mimetype"
    del _pio
except ImportError:
    pass

try:
    import altair as _alt
    # Use mimetype renderer so Altair outputs
    # application/vnd.vegalite.v5+json. The client-side Vega renderer
    # uses vega-interpreter for CSP-safe expression evaluation.
    _alt.renderers.enable("mimetype")
    del _alt
except ImportError:
    pass
`;
    const future = kernel.requestExecute({
      code: preamble,
      silent: true,
    });
    await future.done;
  }
}
