"use client";

import type { JSX, ReactNode } from "react";

/**
 * 3.2.3: small safe markdown for assistant answers.
 * Text renders as React text nodes only. Model output is never injected
 * as raw HTML. Links allow http and https only.
 * Supports headings, bold, italic, inline code, lists, quotes, rules,
 * pipe tables, and fenced code blocks with a language label.
 */

const KEYWORDS = new Set([
  "const",
  "let",
  "var",
  "function",
  "return",
  "if",
  "else",
  "for",
  "while",
  "import",
  "from",
  "export",
  "class",
  "new",
  "type",
  "interface",
  "async",
  "await",
  "true",
  "false",
  "null",
  "undefined",
  "string",
  "number",
  "boolean",
  "def",
  "print",
  "SELECT",
  "FROM",
  "WHERE",
  "INSERT",
  "UPDATE",
  "DELETE",
]);

function tokenizeCode(line: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern =
    /(\/\/.*$|#.*$|\/\*[\s\S]*?\*\/|--.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_][A-Za-z0-9_]*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > last) parts.push(line.slice(last, match.index));
    const [whole, comment, str, num, word] = match;
    const key = `${keyPrefix}-${i++}`;
    if (comment)
      parts.push(
        <span key={key} className="chat-code-comment">
          {whole}
        </span>,
      );
    else if (str)
      parts.push(
        <span key={key} className="chat-code-string">
          {whole}
        </span>,
      );
    else if (num)
      parts.push(
        <span key={key} className="chat-code-number">
          {whole}
        </span>,
      );
    else if (word && KEYWORDS.has(word))
      parts.push(
        <span key={key} className="chat-code-keyword">
          {whole}
        </span>,
      );
    else parts.push(whole);
    last = match.index + whole.length;
    if (comment) break;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|_[^_\n]+_)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith("`")) {
      parts.push(
        <code key={key} className="rounded bg-surface-container-highest px-1 py-0.5 text-[0.85em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**")) {
      parts.push(<strong key={key}>{renderInline(token.slice(2, -2), `${keyPrefix}-b`)}</strong>);
    } else if (token.startsWith("*") || token.startsWith("_")) {
      parts.push(<em key={key}>{renderInline(token.slice(1, -1), `${keyPrefix}-i`)}</em>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) {
        parts.push(
          <a
            key={key}
            href={link[2]}
            target="_blank"
            rel="noreferrer noopener"
            className="underline"
          >
            {link[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
}

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\||\|$/g, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function CodeBlock({ lang, code }: { lang: string; code: string[] }): JSX.Element {
  return (
    <div
      className="my-2 overflow-hidden rounded-lg border border-outline-variant"
      style={{ borderColor: "var(--outline-variant)" }}
    >
      <p
        className="border-b px-2 py-1 text-[11px] uppercase tracking-wide"
        style={{ borderColor: "var(--outline-variant)", color: "var(--on-surface-variant)" }}
      >
        {lang || "code"}
      </p>
      <pre className="overflow-x-auto p-2 text-xs leading-relaxed">
        <code>
          {code.map((line, index) => (
            <div key={index}>{tokenizeCode(line, `c${index}`)}</div>
          ))}
        </code>
      </pre>
    </div>
  );
}

export function ChatMarkdown({ text }: { text: string }): JSX.Element {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    // Fenced code block.
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").startsWith("```")) {
        code.push(lines[i] ?? "");
        i++;
      }
      i++;
      blocks.push(<CodeBlock key={key++} lang={fence[1] ?? ""} code={code} />);
      continue;
    }

    // Pipe table: header row then separator row.
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]?.includes("|") && (lines[i] ?? "").trim() !== "") {
        rows.push(splitRow(lines[i] ?? ""));
        i++;
      }
      blocks.push(
        <div key={key++} className="my-2 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {header.map((cell, ci) => (
                  <th
                    key={ci}
                    className="border px-2 py-1 text-left font-semibold"
                    style={{ borderColor: "var(--outline-variant)" }}
                  >
                    {renderInline(cell, `th${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className="border px-2 py-1"
                      style={{ borderColor: "var(--outline-variant)" }}
                    >
                      {renderInline(cell, `td${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings.
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1]?.length ?? 2;
      const content = renderInline(heading[2] ?? "", `h${key}`);
      const cls = level === 1 ? "text-base" : level === 2 ? "text-sm" : "text-[13px]";
      blocks.push(
        <p key={key++} className={`my-1 font-semibold ${cls}`}>
          {content}
        </p>,
      );
      i++;
      continue;
    }

    // Lists.
    if (/^\s*([-*]|•)\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const ordered = /^\s*\d+\.\s+/.test(line);
      while (
        i < lines.length &&
        (/^\s*([-*]|•)\s+/.test(lines[i] ?? "") || /^\s*\d+\.\s+/.test(lines[i] ?? ""))
      ) {
        items.push((lines[i] ?? "").replace(/^\s*([-*]|•|\d+\.)\s+/, ""));
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={key++} className={`my-1 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `li${key}-${idx}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }

    // Blockquote.
    if (/^\s*>\s?/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i] ?? "")) {
        quoted.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-1 border-l-2 pl-2"
          style={{ borderColor: "var(--outline-variant)", color: "var(--on-surface-variant)" }}
        >
          {renderInline(quoted.join(" "), `q${key}`)}
        </blockquote>,
      );
      continue;
    }

    // Horizontal rule.
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(
        <hr key={key++} className="my-2" style={{ borderColor: "var(--outline-variant)" }} />,
      );
      i++;
      continue;
    }

    // Blank line.
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Paragraph: gather until a blank line or a block start.
    const para: string[] = [line];
    i++;
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !/^```/.test(lines[i] ?? "") &&
      !/^#{1,4}\s/.test(lines[i] ?? "") &&
      !/^\s*([-*]|•|\d+\.)\s+/.test(lines[i] ?? "")
    ) {
      para.push(lines[i] ?? "");
      i++;
    }
    blocks.push(
      <p key={key++} className="my-1">
        {renderInline(para.join(" "), `p${key}`)}
      </p>,
    );
  }

  return <div className="text-sm leading-relaxed">{blocks}</div>;
}
