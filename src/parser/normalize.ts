const VARIANTS: ReadonlyArray<[RegExp, string]> = [
  [/\bpaani\b/g, "pani"],
  [/\baaj\b/g, "aj"],
  [/\braat\b/g, "raat"],
  [/\brat\b/g, "raat"],
  [/\bbajay\b/g, "baje"],
  [/\baaega\b/g, "ayega"],
  [/\baaye\s*ga\b/g, "ayega"],
  [/\bchalega\b/g, "chalay ga"],
  [/\bchale\s*ga\b/g, "chalay ga"],
  [/\bsubha\b/g, "subah"],
  [/\bsham\b/g, "shaam"]
];

export function normalizeText(original: string): string {
  let normalized = original
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\b([a-z])\s*[- ]?\s*(\d{1,4})\b/g, "$1 $2")
    .replace(/[.!،]+(?=\s|$)/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

  for (const [pattern, replacement] of VARIANTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized;
}

export function containsUrduScript(text: string): boolean {
  return /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/u.test(text);
}
