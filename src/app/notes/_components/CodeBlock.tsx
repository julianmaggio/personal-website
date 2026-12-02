import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

export interface CodeBlockProps extends HTMLAttributes<HTMLPreElement> {
  children?: ReactNode;
  "data-language"?: string;
  "data-title"?: string;
}

export function CodeBlock({
  children,
  "data-language": language,
  "data-title": title,
  ...rest
}: CodeBlockProps) {
  const preRef = useRef<HTMLPreElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    const text = preRef.current?.textContent ?? "";
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 1_800);
    } catch {
      // Clipboard API unavailable or denied.
    }
  }

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span className="code-block-label">
          {title ? (
            <>
              <span className="code-block-title">{title}</span>
              {language && <span className="code-block-lang">{language}</span>}
            </>
          ) : (
            <span className="code-block-lang">{language ?? "text"}</span>
          )}
        </span>

        <button
          type="button"
          className="code-block-copy no-print"
          onClick={() => void handleCopy()}
          aria-label={
            copied ? "Copied code to clipboard" : "Copy code to clipboard"
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <pre ref={preRef} data-language={language} data-title={title} {...rest}>
        {children}
      </pre>
    </div>
  );
}
