import { isTauri } from "@tauri-apps/api/core";
import { browserPlatform } from "./browser";
import type { Platform } from "./platform";
import { tauriPlatform } from "./tauri";

export type { FileFilter, PickedFile, Platform } from "./platform";

/** Platform services for the current runtime. */
export const platform: Platform = isTauri() ? tauriPlatform : browserPlatform;
