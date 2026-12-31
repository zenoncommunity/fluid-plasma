export type UnicodeRange = { label: string; from: number; to: number };

export type ExcludedRange = UnicodeRange & { reason: string };

export type CodepointSet = { label: string; points: number[] };

export const textFont = {
  family: "Giphurs",
  sourceFile: "Giphurs/fonts/webfonts/Giphurs[wght].woff2",
  subsetFile: "Giphurs/fonts/webfonts/Giphurs[wght]-latin.woff2",
  retained: [
    { label: "Basic Latin", from: 0x0020, to: 0x007e },
    { label: "Latin-1 Supplement", from: 0x00a0, to: 0x00ff },
    { label: "Latin Extended-A", from: 0x0100, to: 0x017f },
    { label: "Latin Extended-B", from: 0x0180, to: 0x024f },
    { label: "IPA Extensions", from: 0x0250, to: 0x02af },
    { label: "Spacing Modifier Letters", from: 0x02b0, to: 0x02ff },
    { label: "Combining Diacritical Marks", from: 0x0300, to: 0x036f },
    { label: "General Punctuation", from: 0x2000, to: 0x206f },
    { label: "Superscripts and Subscripts", from: 0x2070, to: 0x209f },
    { label: "Currency Symbols", from: 0x20a0, to: 0x20cf },
    { label: "Letterlike Symbols and Number Forms", from: 0x2100, to: 0x218f },
    { label: "Arrows", from: 0x2190, to: 0x21ff },
    { label: "Mathematical Operators", from: 0x2200, to: 0x22ff },
    { label: "Geometric Shapes", from: 0x25a0, to: 0x25ff },
    { label: "Dingbats", from: 0x2700, to: 0x27bf },
  ] as UnicodeRange[],
  excluded: [
    {
      label: "Greek and Coptic",
      from: 0x0370,
      to: 0x03ff,
      reason:
        "English MVP copy; CodexMono retains Greek for code contexts; system stack absorbs stray Greek",
    },
    {
      label: "Cyrillic and Cyrillic Supplement",
      from: 0x0400,
      to: 0x052f,
      reason: "English MVP copy; system stack absorbs stray Cyrillic",
    },
    {
      label: "Miscellaneous Technical",
      from: 0x2300,
      to: 0x23ff,
      reason: "zero coverage in Giphurs; code-context glyphs owned by CodexMono",
    },
    {
      label: "Box Drawing and Block Elements",
      from: 0x2500,
      to: 0x259f,
      reason: "zero coverage in Giphurs; terminal-grid glyphs owned by CodexMono",
    },
    {
      label: "Miscellaneous Symbols",
      from: 0x2600,
      to: 0x26ff,
      reason: "zero coverage in Giphurs; UI icons ship in @znn/fp-icons",
    },
  ] as ExcludedRange[],
};

export const codeFont = {
  family: "CodexMono",
  woff2File: "CodexMono/fonts/woff2/CodexMono.woff2",
  ttfFile: "CodexMono/fonts/ttf/CodexMono.ttf",
  checksumsFile: "CodexMono/docs/CHECKSUMS.md",
  requiredFull: [
    { label: "Basic Latin", from: 0x0020, to: 0x007e },
    { label: "Latin-1 Supplement", from: 0x00a0, to: 0x00ff },
    { label: "Latin Extended-A", from: 0x0100, to: 0x017f },
    { label: "Box Drawing", from: 0x2500, to: 0x257f },
    { label: "Block Elements", from: 0x2580, to: 0x259f },
    { label: "Geometric Shapes", from: 0x25a0, to: 0x25ff },
  ] as UnicodeRange[],
  requiredCodepoints: [
    {
      label: "Arrows core",
      points: [
        0x2190, 0x2191, 0x2192, 0x2193, 0x2194, 0x2195, 0x2196, 0x2197, 0x2198, 0x2199, 0x21d0,
        0x21d1, 0x21d2, 0x21d3, 0x21d4, 0x21e6, 0x21e7, 0x21e8,
      ],
    },
    {
      label: "Mathematical operators core",
      points: [
        0x2200, 0x2202, 0x2203, 0x2205, 0x2206, 0x2207, 0x2208, 0x2209, 0x220b, 0x2211, 0x2212,
        0x2213, 0x2215, 0x221a, 0x221e, 0x2220, 0x2227, 0x2228, 0x2229, 0x222a, 0x222b, 0x2234,
        0x2237, 0x2248, 0x2260, 0x2261, 0x2264, 0x2265, 0x226a, 0x226b, 0x2282, 0x2283, 0x2286,
        0x2287, 0x2295, 0x2296, 0x2297, 0x22a2, 0x22a3, 0x22a5, 0x22c4, 0x22ee, 0x22ef,
      ],
    },
  ] as CodepointSet[],
  reportOnly: [
    { label: "Latin Extended-B", from: 0x0180, to: 0x024f },
    { label: "IPA Extensions", from: 0x0250, to: 0x02af },
    { label: "Greek and Coptic", from: 0x0370, to: 0x03ff },
    { label: "Cyrillic and Cyrillic Supplement", from: 0x0400, to: 0x052f },
    { label: "General Punctuation", from: 0x2000, to: 0x206f },
    { label: "Superscripts and Subscripts", from: 0x2070, to: 0x209f },
    { label: "Currency Symbols", from: 0x20a0, to: 0x20cf },
    { label: "Letterlike Symbols", from: 0x2100, to: 0x214f },
    { label: "Number Forms", from: 0x2150, to: 0x218f },
    { label: "Arrows", from: 0x2190, to: 0x21ff },
    { label: "Mathematical Operators", from: 0x2200, to: 0x22ff },
    { label: "Miscellaneous Technical", from: 0x2300, to: 0x23ff },
    { label: "Miscellaneous Symbols", from: 0x2600, to: 0x26ff },
    { label: "Dingbats", from: 0x2700, to: 0x27bf },
  ] as UnicodeRange[],
};
