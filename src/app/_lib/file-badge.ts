export type CodeFileKind =
  | "ts"
  | "js"
  | "style"
  | "mdx"
  | "config"
  | "web"
  | "shell";

const EXTENSION_KINDS: Readonly<Record<string, CodeFileKind>> = {
  ts: "ts",
  tsx: "ts",
  mts: "ts",
  cts: "ts",
  js: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  scss: "style",
  sass: "style",
  css: "style",
  mdx: "mdx",
  md: "mdx",
  json: "config",
  yaml: "config",
  yml: "config",
  toml: "config",
  xml: "config",
  txt: "config",
  html: "web",
  svg: "web",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  ps1: "shell",
};

const KNOWN_DOTFILES: Readonly<Record<string, CodeFileKind>> = {
  ".env": "config",
  ".env.local": "config",
  ".env.example": "config",
  ".gitignore": "config",
  ".oxlintrc.json": "config",
  ".oxfmtrc.json": "config",
};

const FILE_PATH_RE =
  /^(?:[a-z0-9._[\]-]+\/)*[a-z0-9_][a-z0-9._[\]-]*\.([a-z0-9]+)$/i;

/**
 * Recognizes filenames and relative file paths (such as `_print.scss`,
 * `src/app/page.tsx`, `package.json`, or `.env.local`) for subtle language
 * dot accents on inline code pills, while avoiding false positives on URLs,
 * emails, or property chains.
 */
export function detectCodeFileKind(raw: string): CodeFileKind | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 96) return null;
  if (/[\s():@'"<>]/.test(trimmed)) return null;

  const normalized = trimmed.replace(/^\.\//, "");
  const basename = normalized.split("/").pop() ?? "";
  const dotfileKind = KNOWN_DOTFILES[basename.toLowerCase()];
  if (dotfileKind) return dotfileKind;

  const match = FILE_PATH_RE.exec(normalized);
  if (!match?.[1]) return null;

  const ext = match[1].toLowerCase();
  return EXTENSION_KINDS[ext] ?? null;
}
