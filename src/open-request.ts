const OPEN_PARAM = "open";

/** Ex.: readOpenRequest("?open=%2FUsers%2Fme%2Fapi") === "/Users/me/api" */
export function readOpenRequest(search: string): string | null {
  const path = new URLSearchParams(search).get(OPEN_PARAM)?.trim();
  return path ? path : null;
}
