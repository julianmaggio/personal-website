import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import mdx from "@mdx-js/rollup";
import rehypeShiki, { type RehypeShikiOptions } from "@shikijs/rehype";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import type { Plugin } from "vite";

const FRONTMATTER_BLOCK_RE = /^---\r?\n([\s\S]*?)\r?\n---/;
const DRAFT_TRUE_RE = /^\s*draft\s*:\s*true\s*$/m;
const HEADING_TAG_RE = /^h[1-6]$/;
const FENCE_TITLE_RE = /\btitle=(?:"([^"]+)"|'([^']+)')/;
const FENCE_HIGHLIGHT_RE = /\{([\d,\s-]+)\}/;
const FENCE_LINE_NUMBERS_RE = /\b(?:showLineNumbers|lineNumbers|lines)\b/i;
const DIFF_DIRECTIVE_RE =
  /\s*(?:\/\/|#|\/\*|<!--)\s*\[!code\s+(\+\+|--)\]\s*(?:\*\/|-->)?\s*$/;
const CALLOUT_RE =
  /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\r?\n|[ \t]+|$)/i;
const WORDS_PER_MINUTE = 220;

const CALLOUT_LABELS: Record<string, string> = {
  note: "Note",
  tip: "Tip",
  important: "Important",
  warning: "Warning",
  caution: "Caution",
};

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
}

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function countMdastWords(node: MdastNode): number {
  if (
    node.type === "yaml" ||
    node.type === "toml" ||
    node.type === "mdxjsEsm"
  ) {
    return 0;
  }
  if (
    (node.type === "text" ||
      node.type === "inlineCode" ||
      node.type === "code") &&
    typeof node.value === "string"
  ) {
    const trimmed = node.value.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }
  if (!Array.isArray(node.children)) return 0;
  let total = 0;
  for (const child of node.children) {
    total += countMdastWords(child);
  }
  return total;
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function remarkReadingTime() {
  return (tree: MdastNode) => {
    if (!Array.isArray(tree.children)) return;

    const words = countMdastWords(tree);
    const minutes = Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));

    tree.children.push({
      type: "mdxjsEsm",
      value: `export const readingTime = ${minutes};`,
      data: {
        estree: {
          type: "Program",
          sourceType: "module",
          body: [
            {
              type: "ExportNamedDeclaration",
              specifiers: [],
              source: null,
              declaration: {
                type: "VariableDeclaration",
                kind: "const",
                declarations: [
                  {
                    type: "VariableDeclarator",
                    id: { type: "Identifier", name: "readingTime" },
                    init: {
                      type: "Literal",
                      value: minutes,
                      raw: String(minutes),
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    });
  };
}

function extractNodeText(node: HastNode): string {
  if (node.type === "text" && typeof node.value === "string") {
    return node.value;
  }
  if (!Array.isArray(node.children)) return "";
  return node.children.map(extractNodeText).join("");
}

function hasClass(node: HastNode, name: string): boolean {
  const cls = node.properties?.className;
  if (Array.isArray(cls)) return cls.includes(name);
  if (typeof cls === "string") return cls.split(/\s+/).includes(name);
  return false;
}

function parseHighlightedLines(meta: string): Set<number> {
  const match = FENCE_HIGHLIGHT_RE.exec(meta);
  const lines = new Set<number>();
  if (!match?.[1]) return lines;

  for (const part of match[1].split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const rangeParts = trimmed.split("-").map((n) => Number.parseInt(n, 10));
    if (rangeParts.length === 1) {
      const n = rangeParts[0];
      if (n !== undefined && Number.isFinite(n) && n > 0) lines.add(n);
    } else if (rangeParts.length === 2) {
      const start = rangeParts[0];
      const end = rangeParts[1];
      if (
        start !== undefined &&
        end !== undefined &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start > 0 &&
        end >= start
      ) {
        for (let i = start; i <= end; i += 1) lines.add(i);
      }
    }
  }

  return lines;
}

function rehypeCallouts() {
  return (tree: HastNode) => {
    const visit = (node: HastNode) => {
      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          visit(child);
        }
      }

      if (
        node.type !== "element" ||
        node.tagName !== "blockquote" ||
        !Array.isArray(node.children)
      ) {
        return;
      }

      const firstParagraph = node.children.find(
        (child) => child.type === "element" && child.tagName === "p",
      );
      if (!firstParagraph || !Array.isArray(firstParagraph.children)) return;

      const firstText = firstParagraph.children[0];
      if (
        !firstText ||
        firstText.type !== "text" ||
        typeof firstText.value !== "string"
      ) {
        return;
      }

      const match = CALLOUT_RE.exec(firstText.value);
      if (!match?.[1]) return;

      const kind = match[1].toLowerCase();
      const label = CALLOUT_LABELS[kind] ?? match[1];
      const remainder = firstText.value.slice(match[0].length);

      if (remainder.length > 0) {
        firstText.value = remainder;
      } else {
        firstParagraph.children.shift();
        if (
          firstParagraph.children[0]?.type === "element" &&
          firstParagraph.children[0].tagName === "br"
        ) {
          firstParagraph.children.shift();
        }
      }

      const paragraphEmpty = firstParagraph.children.every(
        (child) =>
          child.type === "text" &&
          typeof child.value === "string" &&
          child.value.trim().length === 0,
      );
      if (paragraphEmpty) {
        node.children = node.children.filter(
          (child) => child !== firstParagraph,
        );
      }

      node.tagName = "aside";
      node.properties = {
        ...node.properties,
        className: ["callout", `callout-${kind}`],
        "data-callout": kind,
      };

      node.children.unshift({
        type: "element",
        tagName: "p",
        properties: { className: ["callout-title"] },
        children: [{ type: "text", value: label }],
      });
    };

    visit(tree);
  };
}

function rehypeSlugHeadings() {
  return (tree: HastNode) => {
    const counts = new Map<string, number>();

    const visit = (node: HastNode) => {
      if (
        node.type === "element" &&
        typeof node.tagName === "string" &&
        HEADING_TAG_RE.test(node.tagName)
      ) {
        const props = node.properties ?? {};
        const plainText = extractNodeText(node).trim();
        let id = typeof props.id === "string" ? props.id : "";

        if (!id && plainText) {
          const base = slugifyHeading(plainText);
          if (base) {
            const seen = counts.get(base) ?? 0;
            counts.set(base, seen + 1);
            id = seen === 0 ? base : `${base}-${seen}`;
            node.properties = { ...props, id };
          }
        }

        if (
          id &&
          node.tagName !== "h1" &&
          !hasClass(node, "sr-only") &&
          Array.isArray(node.children)
        ) {
          node.children.push({
            type: "element",
            tagName: "a",
            properties: {
              href: `#${id}`,
              className: ["heading-anchor", "no-print"],
              ariaLabel: `Copy link to ${plainText}`,
            },
            children: [],
          });
        }
      }

      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          visit(child);
        }
      }
    };

    visit(tree);
  };
}

const diffLinesByMeta = new WeakMap<object, Record<number, "add" | "remove">>();

const shikiOptions: RehypeShikiOptions = {
  themes: {
    light: "vitesse-light",
    dark: "vitesse-dark",
  },
  defaultColor: false,
  inline: "tailing-curly-colon",
  lazy: true,
  fallbackLanguage: "text",
  parseMetaString(metaString) {
    const titleMatch = FENCE_TITLE_RE.exec(metaString);
    const title = titleMatch?.[1] ?? titleMatch?.[2];
    const highlighted = [...parseHighlightedLines(metaString)];
    const showLineNumbers = FENCE_LINE_NUMBERS_RE.test(metaString);
    return {
      ...(title ? { "data-title": title } : {}),
      ...(showLineNumbers ? { "data-line-numbers": "true" } : {}),
      ...(highlighted.length > 0
        ? { "data-highlight": highlighted.join(",") }
        : {}),
    };
  },
  transformers: [
    {
      name: "code-block-meta-and-diff",
      preprocess(code) {
        const diffLines: Record<number, "add" | "remove"> = {};
        const lines = code.split(/\r?\n/);
        const cleaned = lines.map((line, index) => {
          const match = DIFF_DIRECTIVE_RE.exec(line);
          if (match?.[1]) {
            diffLines[index + 1] = match[1] === "++" ? "add" : "remove";
            return line.slice(0, match.index);
          }
          if (this.options.lang === "diff") {
            if (line.startsWith("+") && !line.startsWith("+++")) {
              diffLines[index + 1] = "add";
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              diffLines[index + 1] = "remove";
            }
          }
          return line;
        });

        diffLinesByMeta.set(this.meta, diffLines);
        return cleaned.join("\n");
      },
      pre(node) {
        const lang = this.options.lang;
        if (lang && lang !== "text" && lang !== "plaintext") {
          node.properties["data-language"] = lang;
        }
        delete node.properties["data-highlight"];
      },
      line(node, lineNumber) {
        const raw = this.options.meta?.["data-highlight"];
        if (typeof raw === "string") {
          const highlighted = new Set(raw.split(",").map(Number));
          if (highlighted.has(lineNumber)) {
            this.addClassToHast(node, "highlighted");
          }
        }

        const diffKind = diffLinesByMeta.get(this.meta)?.[lineNumber];
        if (diffKind) {
          this.addClassToHast(node, "diff");
          this.addClassToHast(node, diffKind);
        }
      },
    },
  ],
};

export function createMdxPlugin(): Plugin {
  const plugin = mdx({
    remarkPlugins: [
      remarkFrontmatter,
      [remarkMdxFrontmatter, { name: "frontmatter" }],
      remarkGfm,
      remarkReadingTime,
    ],
    rehypePlugins: [
      rehypeCallouts,
      rehypeSlugHeadings,
      [rehypeShiki, shikiOptions],
    ],
  });

  return {
    ...(plugin as unknown as Plugin),
    enforce: "pre",
  };
}

/**
 * Discovers published `.mdx` note files in `notesDir` and returns their static
 * route paths (e.g. `["/notes/styleguide"]`) for SSG prerendering and
 * sitemap generation. Files prefixed with `_` or marked `draft: true` in YAML
 * frontmatter are excluded.
 */
export function discoverNoteRoutes(
  notesDir: string,
  routePrefix = "/notes",
): string[] {
  if (!existsSync(notesDir)) return [];

  const prefix = routePrefix.replace(/\/$/, "");
  const routes: string[] = [];

  for (const entry of readdirSync(notesDir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith("_")) continue;
    if (!entry.name.endsWith(".mdx")) continue;

    const fullPath = join(notesDir, entry.name);
    const source = readFileSync(fullPath, "utf8");
    const fmMatch = FRONTMATTER_BLOCK_RE.exec(source);
    if (fmMatch?.[1] && DRAFT_TRUE_RE.test(fmMatch[1])) {
      continue;
    }

    const slug = entry.name.slice(0, -".mdx".length);
    if (slug.length > 0) {
      routes.push(`${prefix}/${slug}`);
    }
  }

  return routes.sort((a, b) => a.localeCompare(b));
}
