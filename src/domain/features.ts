/**
 * Switches for parts of the system that are built but turned off for now.
 * Flip one to true to bring it back — the screens and the server both read
 * it, so a hidden feature can't be reached by posting to it directly.
 */
export const FEATURES = {
  /**
   * 登記成交 on the lead page, for every role. Off on request (2026-12-11).
   * Deals already recorded still show in the lead's history and still count
   * on the dashboard.
   */
  registerDeal: false,
} as const;
