/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { render } from "preact";
import { CellOutputApp } from "./app";
import "./styles.css";

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
render(<CellOutputApp />, document.getElementById("root")!);
