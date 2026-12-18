import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { prisma } from "@onesource/database";
import {
  parseProseMirrorDoc,
  type DocumentExportFormat,
  type DocumentExportResultDto,
  type ExportDocumentRequestInput,
  type ImportDocumentRequestInput,
  type ImportDocumentResultDto,
  type ProseMirrorNode,
} from "@onesource/shared";
import {
  AlignmentType,
  Document as DocxDocument,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph as DocxParagraph,
  Table as DocxTable,
  TableCell as DocxTableCell,
  TableRow as DocxTableRow,
  TextRun,
} from "docx";
import mammoth from "mammoth";
import PDFDocument from "pdfkit";
import { extractText } from "unpdf";
import { AuthorizationService } from "../common/authorization.service.js";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { DocumentsService } from "./documents.service.js";

/**
 * 3.4.17: document export & import. Export renders canonical PM JSON
 * to markdown/html/text (native walkers), docx (native `docx`
 * package) and pdf (pdfkit text layout — no image embedding in v1).
 * Import converts external content back to PM blocks: markdown/text
 * via small hand-rolled parsers, HTML via extract-only parsing
 * (scripts/styles/handlers never enter stored content — sanitization
 * by construction), DOCX via mammoth → HTML → extractor, PDF via
 * text extraction routed through Knowledge ingestion (editable
 * reconstruction is explicitly out of scope per spec).
 */

type Block = ProseMirrorNode;

const MIME_BY_FORMAT: Record<DocumentExportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  markdown: "text/markdown; charset=utf-8",
  html: "text/html; charset=utf-8",
  text: "text/plain; charset=utf-8",
};

const EXT_BY_FORMAT: Record<DocumentExportFormat, string> = {
  pdf: "pdf",
  docx: "docx",
  markdown: "md",
  html: "html",
  text: "txt",
};

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function safeHref(href: unknown): string | null {
  if (typeof href !== "string" || href.length === 0) return null;
  if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
  if (href.startsWith("/") || href.startsWith("#")) return href;
  return null;
}

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "document";
}

function chipLabel(node: Block): string {
  const label = node.attrs?.label;
  return typeof label === "string" && label ? label : "Reference";
}

function isCitation(node: Block): boolean {
  return Boolean(node.attrs?.excerpt) || node.attrs?.sourceVersion != null;
}

/** Plain inline text (chips contribute their label). */
function inlinePlain(node: Block): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "reference") {
    const excerpt = typeof node.attrs?.excerpt === "string" ? node.attrs.excerpt : "";
    return excerpt ? `"${excerpt}" [${chipLabel(node)}]` : chipLabel(node);
  }
  if (node.type === "embeddedArtifact") return `[Embedded: ${chipLabel(node)}]`;
  if (node.type === "image") {
    const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "image";
    return `[Image: ${alt}]`;
  }
  return (node.content ?? []).map(inlinePlain).join("");
}

type Mark = { type: string; attrs?: Record<string, unknown> };

function wrapMarks(text: string, marks: Mark[] | undefined, mode: "md" | "html"): string {
  let out = text;
  for (const mark of [...(marks ?? [])].reverse()) {
    if (mode === "md") {
      if (mark.type === "bold" || mark.type === "strong") out = `**${out}**`;
      else if (mark.type === "italic" || mark.type === "em") out = `*${out}*`;
      else if (mark.type === "code") out = `\`${out}\``;
      else if (mark.type === "strike") out = `~~${out}~~`;
      else if (mark.type === "link") {
        const href = safeHref(mark.attrs?.href);
        if (href) out = `[${out}](${href})`;
      }
    } else {
      if (mark.type === "bold" || mark.type === "strong") out = `<strong>${out}</strong>`;
      else if (mark.type === "italic" || mark.type === "em") out = `<em>${out}</em>`;
      else if (mark.type === "code") out = `<code>${out}</code>`;
      else if (mark.type === "strike") out = `<s>${out}</s>`;
      else if (mark.type === "link") {
        const href = safeHref(mark.attrs?.href);
        if (href) out = `<a href="${escapeHtml(href)}">${out}</a>`;
      }
    }
  }
  return out;
}

function inlineRendered(node: Block, mode: "md" | "html"): string {
  if (node.type === "text") {
    const raw = node.text ?? "";
    const text = mode === "html" ? escapeHtml(raw) : raw;
    return wrapMarks(text, node.marks as Mark[] | undefined, mode);
  }
  if (node.type === "reference") {
    const label = chipLabel(node);
    if (mode === "md") {
      const excerpt = typeof node.attrs?.excerpt === "string" ? node.attrs.excerpt : "";
      return excerpt ? `"${excerpt}" [${label}]` : `[${label}]`;
    }
    const cls = isCitation(node) ? "citation" : "reference";
    const excerpt = typeof node.attrs?.excerpt === "string" ? node.attrs.excerpt : "";
    return `<span class="${cls}">${escapeHtml(excerpt ? `"${excerpt}" [${label}]` : label)}</span>`;
  }
  if (node.type === "embeddedArtifact") {
    return mode === "md"
      ? `[Embedded: ${chipLabel(node)}]`
      : `<span class="embed">${escapeHtml(chipLabel(node))}</span>`;
  }
  if (node.type === "image") {
    const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
    const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
    return mode === "md"
      ? `![${alt}](${src})`
      : `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
  }
  if (node.type === "hardBreak") return mode === "md" ? "  \n" : "<br>";
  return (node.content ?? []).map((child) => inlineRendered(child, mode)).join("");
}

function inlineOf(node: Block, mode: "md" | "html"): string {
  return (node.content ?? []).map((child) => inlineRendered(child, mode)).join("");
}

function listItems(node: Block): Block[] {
  return node.content ?? [];
}

function itemText(item: Block, mode: "md" | "html"): string {
  return (item.content ?? [])
    .map((child) => inlineOf(child, mode))
    .join(" ")
    .trim();
}

// --- Markdown ----------------------------------------------------------------

function renderMarkdownBlock(node: Block): string {
  switch (node.type) {
    case "heading": {
      const level =
        typeof node.attrs?.level === "number" ? Math.min(6, Math.max(1, node.attrs.level)) : 1;
      return `${"#".repeat(level)} ${inlineOf(node, "md")}`;
    }
    case "bulletList":
      return listItems(node)
        .map((item) => `- ${itemText(item, "md")}`)
        .join("\n");
    case "orderedList":
      return listItems(node)
        .map((item, i) => `${i + 1}. ${itemText(item, "md")}`)
        .join("\n");
    case "taskList":
      return listItems(node)
        .map((item) => `- [${item.attrs?.checked ? "x" : " "}] ${itemText(item, "md")}`)
        .join("\n");
    case "blockquote":
      return (node.content ?? [])
        .map((child) => inlineOf(child, "md"))
        .map((line) => `> ${line}`)
        .join("\n");
    case "codeBlock":
      return `\`\`\`\n${inlinePlain(node)}\n\`\`\``;
    case "horizontalRule":
      return "---";
    case "table": {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) =>
          (cell.content ?? [])
            .map((c) => inlinePlain(c))
            .join(" ")
            .trim(),
        ),
      );
      if (rows.length === 0) return "";
      const lines = rows.map((cells) => `| ${cells.join(" | ")} |`);
      lines.splice(1, 0, `| ${rows[0]!.map(() => "---").join(" | ")} |`);
      return lines.join("\n");
    }
    case "callout":
      return (node.content ?? []).map((child) => `> ${inlineOf(child, "md")}`).join("\n");
    case "image": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      return `![${alt}](${src})`;
    }
    case "reference":
    case "embeddedArtifact":
      return inlineRendered(node, "md");
    default:
      return inlineOf(node, "md");
  }
}

function renderMarkdown(doc: Block): string {
  return (doc.content ?? []).map(renderMarkdownBlock).filter(Boolean).join("\n\n") + "\n";
}

// --- HTML --------------------------------------------------------------------

function renderHtmlBlock(node: Block): string {
  switch (node.type) {
    case "heading": {
      const level =
        typeof node.attrs?.level === "number" ? Math.min(6, Math.max(1, node.attrs.level)) : 1;
      return `<h${level}>${inlineOf(node, "html")}</h${level}>`;
    }
    case "bulletList":
      return `<ul>${listItems(node)
        .map((i) => `<li>${itemText(i, "html")}</li>`)
        .join("")}</ul>`;
    case "orderedList":
      return `<ol>${listItems(node)
        .map((i) => `<li>${itemText(i, "html")}</li>`)
        .join("")}</ol>`;
    case "taskList":
      return `<ul class="task-list">${listItems(node)
        .map(
          (i) =>
            `<li><input type="checkbox" disabled${i.attrs?.checked ? " checked" : ""}> ${itemText(i, "html")}</li>`,
        )
        .join("")}</ul>`;
    case "blockquote":
      return `<blockquote>${(node.content ?? []).map((c) => `<p>${inlineOf(c, "html")}</p>`).join("")}</blockquote>`;
    case "codeBlock":
      return `<pre><code>${escapeHtml(inlinePlain(node))}</code></pre>`;
    case "horizontalRule":
      return "<hr>";
    case "table": {
      const rows = node.content ?? [];
      const renderRow = (row: Block, cellTag: string): string =>
        `<tr>${(row.content ?? [])
          .map(
            (cell) =>
              `<${cellTag}>${(cell.content ?? []).map((c) => inlineOf(c, "html")).join(" ")}</${cellTag}>`,
          )
          .join("")}</tr>`;
      const head = rows[0] ? `<thead>${renderRow(rows[0], "th")}</thead>` : "";
      const body = rows
        .slice(1)
        .map((r) => renderRow(r, "td"))
        .join("");
      return `<table>${head}<tbody>${body}</tbody></table>`;
    }
    case "callout":
      return `<aside>${(node.content ?? []).map((c) => `<p>${inlineOf(c, "html")}</p>`).join("")}</aside>`;
    case "image": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
    }
    case "reference":
    case "embeddedArtifact":
      return `<p>${inlineRendered(node, "html")}</p>`;
    default:
      return `<p>${inlineOf(node, "html")}</p>`;
  }
}

function renderHtml(doc: Block, meta: { title: string; documentType: string }): string {
  const body = (doc.content ?? []).map(renderHtmlBlock).join("\n");
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escapeHtml(meta.title)}</title>\n<!-- document-type: ${escapeHtml(meta.documentType)} -->\n</head>\n<body>\n<h1>${escapeHtml(meta.title)}</h1>\n${body}\n</body>\n</html>\n`;
}

// --- Plain text ---------------------------------------------------------------

function renderTextBlock(node: Block): string {
  switch (node.type) {
    case "bulletList":
      return listItems(node)
        .map((item) => `- ${itemText(item, "md")}`)
        .join("\n");
    case "orderedList":
      return listItems(node)
        .map((item, i) => `${i + 1}. ${itemText(item, "md")}`)
        .join("\n");
    case "taskList":
      return listItems(node)
        .map((item) => `- [${item.attrs?.checked ? "x" : " "}] ${itemText(item, "md")}`)
        .join("\n");
    case "table":
      return (node.content ?? [])
        .map((row) =>
          (row.content ?? [])
            .map((cell) =>
              (cell.content ?? [])
                .map((c) => inlinePlain(c))
                .join(" ")
                .trim(),
            )
            .join(" | "),
        )
        .join("\n");
    case "horizontalRule":
      return "---";
    default:
      return (
        (node.content ?? [])
          .map((c) => inlinePlain(c))
          .join(" ")
          .trim() || inlinePlain(node).trim()
      );
  }
}

function renderText(doc: Block, meta: { title: string }): string {
  const body = (doc.content ?? []).map(renderTextBlock).filter(Boolean).join("\n\n");
  return `${meta.title}\n\n${body}\n`;
}

// --- DOCX ---------------------------------------------------------------------

function docxRuns(node: Block): TextRun[] {
  const runs: TextRun[] = [];
  const walk = (n: Block, marks: Mark[]): void => {
    if (n.type === "text") {
      const bold = marks.some((m) => m.type === "bold" || m.type === "strong");
      const italics = marks.some((m) => m.type === "italic" || m.type === "em");
      runs.push(new TextRun({ text: n.text ?? "", bold, italics }));
      return;
    }
    if (n.type === "reference" || n.type === "embeddedArtifact" || n.type === "image") {
      runs.push(new TextRun({ text: inlinePlain(n) }));
      return;
    }
    for (const child of n.content ?? []) walk(child, marks);
  };
  for (const child of node.content ?? [])
    walk(child, ((child as Block).marks as Mark[] | undefined) ?? []);
  return runs;
}

async function renderDocx(doc: Block, meta: { title: string }): Promise<Buffer> {
  const HEADINGS = [
    HeadingLevel.HEADING_1,
    HeadingLevel.HEADING_2,
    HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4,
    HeadingLevel.HEADING_5,
    HeadingLevel.HEADING_6,
  ];
  const headingLevel = (level: number): (typeof HEADINGS)[number] =>
    HEADINGS[Math.min(6, Math.max(1, level)) - 1]!;
  const children: Array<DocxParagraph | DocxTable> = [
    new DocxParagraph({ heading: HeadingLevel.TITLE, children: [new TextRun(meta.title)] }),
  ];
  for (const node of doc.content ?? []) {
    switch (node.type) {
      case "heading": {
        const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
        children.push(
          new DocxParagraph({ heading: headingLevel(level), children: docxRuns(node) }),
        );
        break;
      }
      case "bulletList":
      case "taskList":
        for (const item of listItems(node)) {
          children.push(
            new DocxParagraph({
              numbering: { reference: "bullets", level: 0 },
              children: docxRuns(item),
            }),
          );
        }
        break;
      case "orderedList":
        for (const item of listItems(node)) {
          children.push(
            new DocxParagraph({
              numbering: { reference: "numbers", level: 0 },
              children: docxRuns(item),
            }),
          );
        }
        break;
      case "codeBlock":
        children.push(
          new DocxParagraph({
            children: [new TextRun({ text: inlinePlain(node), font: "Consolas" })],
          }),
        );
        break;
      case "table": {
        const table = new DocxTable({
          rows: (node.content ?? []).map(
            (row) =>
              new DocxTableRow({
                children: (row.content ?? []).map(
                  (cell) =>
                    new DocxTableCell({
                      children: (cell.content ?? []).map(
                        (para) => new DocxParagraph({ children: docxRuns(para) }),
                      ),
                    }),
                ),
              }),
          ),
        });
        children.push(table);
        break;
      }
      case "horizontalRule":
        children.push(new DocxParagraph({ children: [new TextRun("---")] }));
        break;
      case "reference":
      case "embeddedArtifact":
      case "image":
        children.push(new DocxParagraph({ children: [new TextRun(inlinePlain(node))] }));
        break;
      default:
        children.push(new DocxParagraph({ children: docxRuns(node) }));
    }
  }
  const document = new DocxDocument({
    numbering: {
      config: [
        {
          reference: "bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
            },
          ],
        },
        {
          reference: "numbers",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
            },
          ],
        },
      ],
    },
    sections: [{ children }],
  });
  return Packer.toBuffer(document);
}

// --- PDF ----------------------------------------------------------------------

async function renderPdf(doc: Block, meta: { title: string }): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: "LETTER",
    margins: { top: 56, bottom: 56, left: 56, right: 56 },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => {
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
  });
  pdf.font("Helvetica-Bold").fontSize(20).text(meta.title);
  pdf.moveDown();
  for (const node of doc.content ?? []) {
    switch (node.type) {
      case "heading": {
        const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
        pdf
          .font("Helvetica-Bold")
          .fontSize(Math.max(11, 17 - level * 2))
          .text(inlinePlain(node));
        pdf.moveDown(0.5);
        break;
      }
      case "bulletList":
      case "taskList":
        pdf.font("Helvetica").fontSize(11);
        for (const item of listItems(node)) pdf.text(`• ${itemText(item, "md")}`, { indent: 18 });
        pdf.moveDown();
        break;
      case "orderedList":
        pdf.font("Helvetica").fontSize(11);
        listItems(node).forEach((item, i) =>
          pdf.text(`${i + 1}. ${itemText(item, "md")}`, { indent: 18 }),
        );
        pdf.moveDown();
        break;
      case "codeBlock":
        pdf.font("Courier").fontSize(10).text(inlinePlain(node));
        pdf.font("Helvetica").moveDown();
        break;
      case "table":
        pdf.font("Helvetica").fontSize(10);
        for (const row of node.content ?? []) {
          pdf.text(
            (row.content ?? [])
              .map((cell) =>
                (cell.content ?? [])
                  .map((c) => inlinePlain(c))
                  .join(" ")
                  .trim(),
              )
              .join(" | "),
          );
        }
        pdf.moveDown();
        break;
      case "horizontalRule":
        pdf
          .moveDown()
          .strokeColor("#999999")
          .moveTo(56, pdf.y)
          .lineTo(556, pdf.y)
          .stroke()
          .moveDown();
        break;
      default: {
        const text = inlinePlain(node).trim();
        if (text) {
          pdf.font("Helvetica").fontSize(11).text(text);
          pdf.moveDown();
        }
      }
    }
  }
  pdf.end();
  return done;
}

// --- Import: markdown / text ---------------------------------------------------

function withId(node: Record<string, unknown>): Record<string, unknown> {
  return {
    ...node,
    attrs: { ...((node.attrs as Record<string, unknown> | undefined) ?? {}), id: randomUUID() },
  };
}

type InlineNode = Record<string, unknown>;

function parseInlineMd(text: string): InlineNode[] {
  const out: InlineNode[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  const pushText = (value: string, marks?: Array<Record<string, unknown>>): void => {
    if (!value) return;
    const node: InlineNode = { type: "text", text: value };
    if (marks?.length) node.marks = marks;
    out.push(node);
  };
  while ((match = pattern.exec(text)) !== null) {
    pushText(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) pushText(token.slice(2, -2), [{ type: "bold" }]);
    else if (token.startsWith("`")) pushText(token.slice(1, -1), [{ type: "code" }]);
    else if (token.startsWith("[")) {
      const close = token.indexOf("](");
      const href = safeHref(token.slice(close + 2, -1));
      pushText(token.slice(1, close), href ? [{ type: "link", attrs: { href } }] : undefined);
    } else pushText(token.slice(1, -1), [{ type: "italic" }]);
    last = match.index + token.length;
  }
  pushText(text.slice(last));
  return out;
}

function paragraphBlock(text: string): Record<string, unknown> {
  return withId({ type: "paragraph", content: parseInlineMd(text) });
}

function parseMarkdown(text: string): Array<Record<string, unknown>> {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Array<Record<string, unknown>> = [];
  let i = 0;
  const isTableRow = (line: string): boolean => /^\s*\|.*\|\s*$/.test(line);
  const isTableSep = (line: string): boolean =>
    /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (trimmed.startsWith("```")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) buf.push(lines[i++]!);
      i++;
      blocks.push(withId({ type: "codeBlock", content: [{ type: "text", text: buf.join("\n") }] }));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push(
        withId({
          type: "heading",
          attrs: { level: heading[1]!.length },
          content: parseInlineMd(heading[2]!.trim()),
        }),
      );
      i++;
      continue;
    }
    if (trimmed === "---" || trimmed === "***") {
      blocks.push(withId({ type: "horizontalRule" }));
      i++;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        buf.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        withId({
          type: "blockquote",
          content: [withId({ type: "paragraph", content: parseInlineMd(buf.join(" ")) })],
        }),
      );
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const task = /^\s*[-*+]\s+\[( |x)\]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered) && !task;
      const items: Array<Record<string, unknown>> = [];
      while (i < lines.length) {
        const current = lines[i]!;
        const t = /^\s*[-*+]\s+\[( |x)\]\s+(.*)$/.exec(current);
        const b = /^\s*[-*+]\s+(.*)$/.exec(current);
        const n = /^\s*\d+\.\s+(.*)$/.exec(current);
        if (t) {
          items.push({
            type: "taskItem",
            attrs: { checked: t[1] === "x" },
            content: [withId({ type: "paragraph", content: parseInlineMd(t[2]!) })],
          });
          i++;
        } else if (!ordered && b) {
          items.push({
            type: "listItem",
            content: [withId({ type: "paragraph", content: parseInlineMd(b[1]!) })],
          });
          i++;
        } else if (ordered && n) {
          items.push({
            type: "listItem",
            content: [withId({ type: "paragraph", content: parseInlineMd(n[1]!) })],
          });
          i++;
        } else break;
      }
      const isTask = items.some((item) => item.type === "taskItem");
      blocks.push(
        withId({
          type: isTask ? "taskList" : ordered ? "orderedList" : "bulletList",
          content: items,
        }),
      );
      continue;
    }
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableSep(lines[i + 1]!)) {
      const rows: Array<Array<Record<string, unknown>>> = [];
      const parseRow = (rowLine: string): string[] =>
        rowLine
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      rows.push(
        parseRow(trimmed).map((c) => withId({ type: "paragraph", content: parseInlineMd(c) })),
      );
      i += 2;
      while (i < lines.length && isTableRow(lines[i]!.trim())) {
        rows.push(
          parseRow(lines[i]!.trim()).map((c) =>
            withId({ type: "paragraph", content: parseInlineMd(c) }),
          ),
        );
        i++;
      }
      blocks.push(
        withId({
          type: "table",
          content: rows.map((cells, rowIdx) => ({
            type: "tableRow",
            content: cells.map((para) => ({
              type: rowIdx === 0 ? "tableHeader" : "tableCell",
              content: [para],
            })),
          })),
        }),
      );
      continue;
    }
    const buf: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#{1,6})\s+/.test(lines[i]!.trim()) &&
      !/^\s*[-*+]\s+/.test(lines[i]!) &&
      !/^\s*\d+\.\s+/.test(lines[i]!) &&
      !lines[i]!.trim().startsWith(">")
    ) {
      buf.push(lines[i]!.trim());
      i++;
    }
    blocks.push(paragraphBlock(buf.join(" ")));
  }
  return blocks;
}

function parsePlainText(text: string): Array<Record<string, unknown>> {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) =>
      withId({ type: "paragraph", content: [{ type: "text", text: chunk.replace(/\n/g, " ") }] }),
    );
}

// --- Import: HTML (extract-only) ----------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)));
}

function parseHtml(html: string): Array<Record<string, unknown>> {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<style[\s\S]*?<\/style\s*>/gi, "")
    .replace(/<head[\s\S]*?<\/head\s*>/gi, "");
  const blocks: Array<Record<string, unknown>> = [];

  type Frame =
    | { kind: "heading"; level: number; inline: InlineNode[] }
    | { kind: "paragraph"; inline: InlineNode[] }
    | { kind: "code"; text: string }
    | { kind: "quote"; paras: Array<Record<string, unknown>> }
    | { kind: "list"; ordered: boolean; items: Array<Record<string, unknown>> }
    | { kind: "item"; inline: InlineNode[] }
    | { kind: "table"; rows: Array<Array<Record<string, unknown>>> }
    | { kind: "row"; cells: Array<Record<string, unknown>> }
    | { kind: "cell"; inline: InlineNode[]; header: boolean };

  const stack: Frame[] = [];
  const marks: Array<Record<string, unknown>> = [];
  let looseInline: InlineNode[] = [];

  const inlineText = (): Array<Record<string, unknown>> => looseInline.map((n) => ({ ...n }));

  const flushLoose = (): void => {
    const text = inlineText()
      .map((n) => (typeof n.text === "string" ? n.text : ""))
      .join("")
      .trim();
    if (text) {
      blocks.push(withId({ type: "paragraph", content: [{ type: "text", text }] }));
    }
    looseInline = [];
  };

  const pushInline = (value: string): void => {
    if (!value) return;
    const node: InlineNode = { type: "text", text: value };
    if (marks.length) node.marks = marks.map((m) => ({ ...m }));
    const frame = stack[stack.length - 1];
    if (frame && "inline" in frame) frame.inline.push(node);
    else looseInline.push(node);
  };

  const finishFrame = (frame: Frame): void => {
    switch (frame.kind) {
      case "heading":
        blocks.push(
          withId({ type: "heading", attrs: { level: frame.level }, content: frame.inline }),
        );
        break;
      case "paragraph": {
        if (frame.inline.length) {
          const para = withId({ type: "paragraph", content: frame.inline });
          const quote = stack.find((f) => f.kind === "quote") as
            Extract<Frame, { kind: "quote" }> | undefined;
          if (quote) quote.paras.push(para);
          else blocks.push(para);
        }
        break;
      }
      case "code":
        blocks.push(withId({ type: "codeBlock", content: [{ type: "text", text: frame.text }] }));
        break;
      case "quote":
        blocks.push(
          withId({
            type: "blockquote",
            content: frame.paras.length ? frame.paras : [paragraphBlock("")],
          }),
        );
        break;
      case "list":
        blocks.push(
          withId({
            type: frame.ordered ? "orderedList" : "bulletList",
            content: frame.items,
          }),
        );
        break;
      case "item": {
        const list = [...stack].reverse().find((f) => f.kind === "list") as
          Extract<Frame, { kind: "list" }> | undefined;
        list?.items.push({
          type: "listItem",
          content: [withId({ type: "paragraph", content: frame.inline })],
        });
        break;
      }
      case "cell": {
        const row = [...stack].reverse().find((f) => f.kind === "row") as
          Extract<Frame, { kind: "row" }> | undefined;
        row?.cells.push(
          withId({ type: "paragraph", content: frame.inline }) as unknown as Record<
            string,
            unknown
          >,
        );
        break;
      }
      case "row": {
        const table = [...stack].reverse().find((f) => f.kind === "table") as
          Extract<Frame, { kind: "table" }> | undefined;
        table?.rows.push(frame.cells);
        break;
      }
      case "table":
        blocks.push(
          withId({
            type: "table",
            content: frame.rows.map((cells, rowIdx) => ({
              type: "tableRow",
              content: cells.map((para) => ({
                type: rowIdx === 0 ? "tableHeader" : "tableCell",
                content: [para],
              })),
            })),
          }),
        );
        break;
    }
  };

  const closeTo = (kind: Frame["kind"]): void => {
    while (stack.length) {
      const frame = stack.pop()!;
      finishFrame(frame);
      if (frame.kind === kind) break;
    }
  };

  const tokens = cleaned.match(/<[^>]+>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (!token.startsWith("<")) {
      const inCode = stack.some((f) => f.kind === "code");
      const value = decodeEntities(token);
      if (inCode) {
        const frame = stack.find((f) => f.kind === "code") as
          Extract<Frame, { kind: "code" }> | undefined;
        if (frame) frame.text += value;
      } else {
        pushInline(value);
      }
      continue;
    }
    const tagMatch = /^<\s*(\/?)\s*([a-zA-Z0-9-]+)([^>]*)>$/.exec(token);
    if (!tagMatch) continue;
    const closing = tagMatch[1] === "/";
    const tag = tagMatch[2]!.toLowerCase();
    const attrs = tagMatch[3] ?? "";

    if (closing) {
      if (/^h[1-6]$/.test(tag)) closeTo("heading");
      else if (tag === "p") {
        if (stack.some((f) => f.kind === "paragraph")) closeTo("paragraph");
        else if (stack.some((f) => f.kind === "quote")) closeTo("quote");
      } else if (tag === "li") closeTo("item");
      else if (tag === "ul" || tag === "ol") closeTo("list");
      else if (tag === "blockquote") closeTo("quote");
      else if (tag === "pre") closeTo("code");
      else if (tag === "td" || tag === "th") closeTo("cell");
      else if (tag === "tr") closeTo("row");
      else if (tag === "table") closeTo("table");
      else if (tag === "strong" || tag === "b") removeMark(marks, "bold");
      else if (tag === "em" || tag === "i") removeMark(marks, "italic");
      else if (tag === "code") removeMark(marks, "code");
      else if (tag === "a") removeMark(marks, "link");
      continue;
    }

    if (/^h[1-6]$/.test(tag)) {
      flushLoose();
      stack.push({ kind: "heading", level: Number(tag[1]), inline: [] });
    } else if (tag === "p") {
      if (!stack.some((f) => f.kind === "quote")) flushLoose();
      stack.push({ kind: "paragraph", inline: [] });
    } else if (tag === "br") {
      pushInline("\n");
    } else if (tag === "hr") {
      flushLoose();
      blocks.push(withId({ type: "horizontalRule" }));
    } else if (tag === "ul" || tag === "ol") {
      flushLoose();
      stack.push({ kind: "list", ordered: tag === "ol", items: [] });
    } else if (tag === "li") {
      stack.push({ kind: "item", inline: [] });
    } else if (tag === "blockquote") {
      flushLoose();
      stack.push({ kind: "quote", paras: [] });
    } else if (tag === "pre") {
      flushLoose();
      stack.push({ kind: "code", text: "" });
    } else if (tag === "table") {
      flushLoose();
      stack.push({ kind: "table", rows: [] });
    } else if (tag === "tr") {
      stack.push({ kind: "row", cells: [] });
    } else if (tag === "td" || tag === "th") {
      stack.push({ kind: "cell", inline: [], header: tag === "th" });
    } else if (tag === "strong" || tag === "b") {
      marks.push({ type: "bold" });
    } else if (tag === "em" || tag === "i") {
      marks.push({ type: "italic" });
    } else if (tag === "code") {
      marks.push({ type: "code" });
    } else if (tag === "a") {
      const hrefMatch = /href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i.exec(attrs);
      const href = safeHref(decodeEntities(hrefMatch?.[1] ?? hrefMatch?.[2] ?? ""));
      if (href) marks.push({ type: "link", attrs: { href } });
    } else if (tag === "img") {
      const srcMatch = /src\s*=\s*"([^"]*)"|src\s*=\s*'([^']*)'/i.exec(attrs);
      const altMatch = /alt\s*=\s*"([^"]*)"|alt\s*=\s*'([^']*)'/i.exec(attrs);
      flushLoose();
      blocks.push(
        withId({
          type: "image",
          attrs: {
            src: decodeEntities(srcMatch?.[1] ?? srcMatch?.[2] ?? ""),
            alt: decodeEntities(altMatch?.[1] ?? altMatch?.[2] ?? ""),
          },
        }),
      );
    }
    // All other tags (div/span/section/...) are transparent containers.
  }
  while (stack.length) finishFrame(stack.pop()!);
  flushLoose();

  return blocks;
}

function removeMark(marks: Array<Record<string, unknown>>, type: string): void {
  for (let i = marks.length - 1; i >= 0; i--) {
    if (marks[i]!.type === type) {
      marks.splice(i, 1);
      return;
    }
  }
}

// --- Service --------------------------------------------------------------------

export interface ExportedDocument {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  result: DocumentExportResultDto;
}

@Injectable()
export class DocumentExportService {
  constructor(
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuthorizationService) private readonly authz: AuthorizationService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
  ) {}

  private async audit(
    actorId: string,
    workspaceId: string,
    entityId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await prisma.auditEvent.create({
      data: {
        action,
        entity: "document",
        entityId,
        workspaceId,
        actorId,
        metadata: JSON.stringify(metadata),
      },
    });
  }

  private async assertMember(userId: string, projectId: string, action: string): Promise<void> {
    const { role } = await this.authz.assertProjectAccess(userId, projectId);
    this.authz.assertRole(role, "member", action);
  }

  async exportDocument(
    userId: string,
    artifactId: string,
    input: ExportDocumentRequestInput,
  ): Promise<ExportedDocument> {
    const doc = await this.documents.getDocument(userId, artifactId);
    await this.assertMember(userId, doc.projectId, "export documents");
    const parsed = parseProseMirrorDoc(doc.content);
    if (!parsed) throw new BadRequestException("Stored document content is not valid.");
    const meta = { title: doc.title, documentType: doc.documentType };
    let buffer: Buffer;
    try {
      switch (input.format) {
        case "markdown":
          buffer = Buffer.from(renderMarkdown(parsed), "utf-8");
          break;
        case "html":
          buffer = Buffer.from(renderHtml(parsed, meta), "utf-8");
          break;
        case "text":
          buffer = Buffer.from(renderText(parsed, meta), "utf-8");
          break;
        case "docx":
          buffer = await renderDocx(parsed, meta);
          break;
        case "pdf":
          buffer = await renderPdf(parsed, meta);
          break;
      }
    } catch (err) {
      throw new BadRequestException({
        code: "DOCUMENT_EXPORT_FAILED",
        message: `Export failed: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    }
    const filename = `${slugify(doc.title)}.${EXT_BY_FORMAT[input.format]}`;
    const mimeType = MIME_BY_FORMAT[input.format];
    await this.audit(userId, doc.workspaceId, doc.artifactId, "document.exported", {
      format: input.format,
      byteCount: buffer.length,
    });
    return {
      buffer,
      filename,
      mimeType,
      result: {
        artifactId: doc.artifactId,
        format: input.format,
        filename,
        mimeType,
        byteCount: buffer.length,
      },
    };
  }

  async importDocument(
    userId: string,
    projectId: string,
    input: ImportDocumentRequestInput,
  ): Promise<ImportDocumentResultDto> {
    await this.assertMember(userId, projectId, "import documents");
    let blocks: Array<Record<string, unknown>>;
    let pdfText: string | null = null;
    try {
      switch (input.format) {
        case "markdown":
          blocks = parseMarkdown(input.content ?? "");
          break;
        case "text":
          blocks = parsePlainText(input.content ?? "");
          break;
        case "html":
          blocks = parseHtml(input.content ?? "");
          break;
        case "docx": {
          if (!input.fileBase64) throw new BadRequestException("DOCX import requires fileBase64.");
          const buffer = Buffer.from(input.fileBase64, "base64");
          const converted = await mammoth.convertToHtml({ buffer });
          blocks = parseHtml(converted.value);
          break;
        }
        case "pdf": {
          if (!input.fileBase64) throw new BadRequestException("PDF import requires fileBase64.");
          const buffer = Buffer.from(input.fileBase64, "base64");
          const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
          const rawText = extracted.text as string | string[] | null;
          pdfText = Array.isArray(rawText) ? rawText.join("\n") : (rawText ?? "");
          blocks = parsePlainText(pdfText);
          break;
        }
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException({
        code: "DOCUMENT_IMPORT_FAILED",
        message: `Import failed: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    }
    if (blocks.length === 0) {
      blocks = [withId({ type: "paragraph", content: [] })];
    }
    const firstText =
      blocks
        .map((b) => proseTextOf(b))
        .find((t) => t.trim().length > 0)
        ?.trim()
        .slice(0, 80) ?? "";
    const title = input.title ?? (firstText || "Imported document");
    const created = await this.documents.createDocument(userId, projectId, {
      documentType: "CUSTOM",
      title,
      content: JSON.stringify({ type: "doc", content: blocks }),
    });
    if (input.format === "pdf" && pdfText) {
      // Spec: PDF import initially uses Knowledge ingestion for extraction.
      // Best-effort: the document above is the primary artifact.
      try {
        await this.knowledge.ingest(userId, projectId, {
          sourceKind: "TEXT",
          title: created.title,
          text: pdfText,
        });
      } catch {
        // Ingestion failure never blocks the import.
      }
    }
    await this.audit(userId, created.workspaceId, created.artifactId, "document.imported", {
      format: input.format,
      blockCount: blocks.length,
    });
    return {
      artifactId: created.artifactId,
      title: created.title,
      format: input.format,
      blockCount: blocks.length,
    };
  }
}

function proseTextOf(node: Record<string, unknown>): string {
  if (typeof node.text === "string") return node.text;
  const content = node.content;
  if (!Array.isArray(content)) return "";
  return content.map((child) => proseTextOf(child as Record<string, unknown>)).join(" ");
}
