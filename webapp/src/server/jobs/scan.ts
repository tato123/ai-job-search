import { createServerFn } from '@tanstack/react-start'
import type { ScanCounts } from './scan-core'

/*
 * Scan server function (SPEC §4.1 "Scan now").
 *
 * This module is imported by the Job Feed route on the client, so it must stay
 * free of any server-only static imports (DB / native addons). The heavy scan
 * implementation lives in `scan-core.ts` and is pulled in via a dynamic import
 * inside the handler, which the client bundle drops entirely.
 */

export type { ScanCounts }

/** Server function powering the Job Feed "Scan now" button. */
export const scanNow = createServerFn({ method: 'POST' }).handler(
  async (): Promise<ScanCounts> => {
    const { runScan } = await import('./scan-core')
    return runScan()
  },
)
