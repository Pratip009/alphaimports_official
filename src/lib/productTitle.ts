/**
 * Turns legacy product names such as
 *   "10 Cts twt. Canary Diamond Lot size 1.3-3.0mm (0.01-0.10 cts)"
 * into a clean card headline plus short, scannable facts:
 *   title: "Canary Diamond Lot"
 *   facts: { totalCt: "10 ct", size: "1.3–3.0 mm", perStone: "0.01–0.10 ct each" }
 *
 * Display only: the stored product name is never changed. If a name can't be
 * parsed sensibly, the tidied full name is returned and facts stay empty.
 */

export interface ParsedTitle {
  title: string;
  totalCt?: string;
  totalCtNum?: number;
  size?: string;
  perStone?: string;
  pieces?: string;
}

const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with", "w/"]);
const KEEP_UPPER = /^(AAA?A?|AA|A|GIA|IGI|AGS|EGL|GCAL|HRD|VVS\d?|VS\d?|SI\d?|I\d|IF|FL|CZ|HPHT|CVD|D|E|F|G|H|I|J|K|L|M|N|USA|UK|II|III|IV)$/;

const dash = (s: string) => s.replace(/\s*[-–—]\s*/g, "–");
const num = (s: string) => s.replace(/^0+(\d)/, "$1");

function tidy(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/(\d)(mm|ct|cts)\b/gi, "$1 $2")
    .replace(/\b(mm|cts?)\(/gi, "$1 (")
    .replace(/^[\s,.\-–:|·]+|[\s,\-–:|·]+$/g, "")
    .trim();
}

/** Capitalises lower-case words; leaves acronyms, grades and numbers alone. */
export function smartTitleCase(s: string): string {
  return s
    .split(" ")
    .map((w, i) => {
      if (!w) return w;
      const bare = w.replace(/[^A-Za-z/]/g, "");
      if (KEEP_UPPER.test(bare) && w === w.toUpperCase()) return w;
      if (/\d/.test(w)) return w.replace(/\b(mm|ct|cts)\b/gi, (m) => m.toLowerCase());
      if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
      // ALL-CAPS legacy words ("RUBY") → "Ruby"; leave mixed-case words as written
      if (w === w.toUpperCase() && bare.length > 3) return w.charAt(0) + w.slice(1).toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

export function parseProductTitle(name: string): ParsedTitle {
  const original = tidy(name || "");
  let rest = ` ${original} `;
  const out: ParsedTitle = { title: original };

  // Total weight at the start: "10 Cts twt.", "7.38 Ct tw", "5 Carats TW", "3 ctw"
  const tw = rest.match(/^\s*(\d+(?:\.\d+)?)\s*(?:carats?|cts?|ctw)\.?\s*(?:t\.?\s?w\.?\s?t?\.?|twt\.?|tw\.?)?(?=\s)/i);
  if (tw) {
    const n = parseFloat(tw[1]);
    if (n > 0 && n < 100000) {
      out.totalCtNum = n;
      out.totalCt = `${num(tw[1])} ct`;
      rest = " " + rest.slice(tw[0].length);
    }
  }

  // Per-stone carat range: "(0.01-0.10 cts)" or "Lot size: 0.25-0.50 ct" / "size 5-30 cts."
  const per =
    rest.match(/\(\s*(\d*\.?\d+\s*[-–—]\s*\d*\.?\d+|\d*\.?\d+)\s*(?:cts?|carats?)\.?\s*(?:each|ea\.?)?\s*\)/i) ||
    rest.match(/\bsize\s*:?\s*(\d*\.?\d+\s*[-–—]\s*\d*\.?\d+)\s*(?:cts?|carats?)\b\.?/i);
  if (per) {
    out.perStone = `${dash(per[1]).replace(/\s+/g, "")} ct each`;
    rest = rest.replace(per[0], " ");
  }

  // Piece count: "10 pc Lot", "5 piece Lot", "25 Pcs"
  const pcs = rest.match(/\b(\d+)\s*(?:pcs?|pieces?)\.?(?=\s)/i);
  if (pcs) {
    out.pieces = `${pcs[1]} pcs`;
    rest = rest.replace(pcs[0], " ");
  }

  // Size: "size 1.3-3.0 mm", "Size 4.5X5.4 mm", "8x6 mm", or a single "2.5 mm" at the start
  const size =
    rest.match(/\bsize\s*:?\s*(\d*\.?\d+(?:\s*(?:[-–—]|x|×)\s*\d*\.?\d+)?)\s*mm\b/i) ||
    rest.match(/\b(\d*\.?\d+\s*(?:[-–—]|x|×)\s*\d*\.?\d+)\s*mm\b/i) ||
    rest.match(/^\s*(\d*\.?\d+)\s*mm\b/i);
  if (size) {
    out.size = `${dash(size[1]).replace(/\s*[x×X]\s*/g, " × ")} mm`;
    rest = rest.replace(size[0], " ");
  }

  rest = tidy(rest.replace(/\b(lot)\s+size\b\s*:?/i, "$1").replace(/\bsize\s*:?\s*$/i, ""));
  // Only use the shortened headline when it still says what the item is.
  if (rest.length >= 4 && /[a-z]{3}/i.test(rest)) {
    out.title = smartTitleCase(rest);
  } else {
    out.title = smartTitleCase(original);
    delete out.size;
    delete out.perStone;
    delete out.pieces;
  }
  return out;
}