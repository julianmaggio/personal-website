import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { resolveCssColorSwatch } from "../../_lib/color";
import { detectCodeFileKind } from "../../_lib/file-badge";

function ColorCodeChip({
  value,
  cssColor,
}: {
  value: string;
  cssColor: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 1_500);
    } catch {
      // Clipboard API unavailable or denied.
    }
  }

  return (
    <button
      type="button"
      className="code-color"
      data-copied={copied ? "true" : undefined}
      onClick={() => void handleCopy()}
      title={copied ? `Copied ${value}` : `Copy ${value}`}
      aria-label={copied ? `Copied ${value}` : `Copy color ${value}`}
    >
      <span className="color-swatch" aria-hidden="true">
        <span
          className="color-swatch-fill"
          style={{ backgroundColor: cssColor }}
        />
      </span>
      <code>{value}</code>
    </button>
  );
}

export function InlineCode({
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLElement>) {
  // Leave fenced <pre><code> blocks and Shiki inline spans untouched.
  if (typeof children === "string" && !className) {
    const cssColor = resolveCssColorSwatch(children);
    if (cssColor) {
      return <ColorCodeChip value={children.trim()} cssColor={cssColor} />;
    }

    const fileKind = detectCodeFileKind(children);
    if (fileKind) {
      return (
        <code className="code-file" data-file-kind={fileKind} {...rest}>
          <span className="file-dot" aria-hidden="true" />
          {children.trim()}
        </code>
      );
    }
  }

  return (
    <code className={className} {...rest}>
      {children}
    </code>
  );
}
