/**
 * Reads a shared look code (`/app?look=<code>`), the base-36 seed shown in
 * each Saved row. It is user input from a URL, so only 1–7 base-36
 * characters within the 32-bit seed range are accepted.
 */
export function parseLook(text: string | null | undefined): number | undefined {
  if (!text || !/^[0-9a-z]{1,7}$/i.test(text)) return;
  const seed = parseInt(text, 36);
  return seed <= 0xffffffff ? seed : undefined;
}
