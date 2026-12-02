declare module "*.mdx" {
  import type { MDXContent } from "mdx/types";

  export const frontmatter: Record<string, unknown> | undefined;
  export const readingTime: number | undefined;
  const MDXComponent: MDXContent;
  export default MDXComponent;
}
