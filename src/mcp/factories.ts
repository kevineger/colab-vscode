/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Contents,
  ContentsManager,
  KernelManager,
  ServerConnection,
  SessionManager,
} from '@jupyterlab/services';

/**
 * A factory that creates a session manager from server connection settings.
 *
 * Used for dependency injection so tests can provide stubs without
 * instantiating a real {@link SessionManager}.
 */
export type SessionManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<SessionManager, 'startNew'>;

/**
 * The default factory that creates a real {@link SessionManager}
 * backed by a real {@link KernelManager}.
 *
 * @param settings - Jupyter server connection settings.
 * @returns A {@link SessionManager} bound to the given settings.
 */
export const defaultSessionManagerFactory: SessionManagerFactory = (
  settings,
) => {
  const kernelManager = new KernelManager({ serverSettings: settings });
  return new SessionManager({ serverSettings: settings, kernelManager });
};

/**
 * A factory that creates a contents manager from server connection settings.
 *
 * Used for dependency injection so tests can provide stubs without
 * instantiating a real {@link ContentsManager}.
 */
export type ContentsManagerFactory = (
  settings: ServerConnection.ISettings,
) => Pick<Contents.IManager, 'get' | 'save'>;

/**
 * The default factory that creates a real {@link ContentsManager}.
 *
 * @param settings - Jupyter server connection settings.
 * @returns A {@link ContentsManager} bound to the given settings.
 */
export const defaultContentsManagerFactory: ContentsManagerFactory = (
  settings,
) => new ContentsManager({ serverSettings: settings });
