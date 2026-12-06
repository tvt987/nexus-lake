import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  FileText,
  Layers,
  ListTree,
  Terminal,
  X,
} from 'lucide-react';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import engineeringSkillsDoc from '../../docs/04-engineering-skills.md?raw';
import type { Locale, ThemeMode } from '../types/lakehouse';

export interface ProjectDocSpec {
  readonly id: string;
  readonly index: number;
  readonly filePath: string;
  readonly shortVi: string;
  readonly shortEn: string;
  readonly titleVi: string;
  readonly titleEn: string;
  readonly markdown: string;
}

export const PROJECT_DOCS_TABS: readonly ProjectDocSpec[] = [
  {
    id: 'overview',
    index: 0,
    filePath: 'docs/01-project-overview.md',
    shortVi: '01 Tổng Quan',
    shortEn: '01 Overview',
    titleVi: 'Tổng Quan Dự Án',
    titleEn: 'Project Overview',
    markdown: overviewDoc,
  },
  {
    id: 'user-guide',
    index: 1,
    filePath: 'docs/02-user-guide.md',
    shortVi: '02 Hướng Dẫn',
    shortEn: '02 User Guide',
    titleVi: 'Hướng Dẫn Sử Dụng',
    titleEn: 'User Guide',
    markdown: userGuideDoc,
  },
  {
    id: 'tech-arch',
    index: 2,
    filePath: 'docs/03-tech-architecture.md',
    shortVi: '03 Công Nghệ',
    shortEn: '03 Tech Stack',
    titleVi: 'Công Nghệ Bên Trong',
    titleEn: 'Tech Stack & Architecture',
    markdown: techArchDoc,
  },
  {
    id: 'skills',
    index: 3,
    filePath: 'docs/04-engineering-skills.md',
    shortVi: '04 Kỹ Năng',
    shortEn: '04 Skills',
    titleVi: 'Kỹ Năng Kỹ Thuật',
    titleEn: 'Engineering Skills Matrix',
    markdown: engineeringSkillsDoc,
  },
] as const;

export interface TocHeading {
  readonly id: string;
  readonly level: 2 | 3;
  readonly text: string;
}

export type MarkdownBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3 | 4; readonly id: string; readonly text: string }
  | { readonly type: 'paragraph'; readonly text: string }
  | { readonly type: 'blockquote'; readonly lines: readonly string[] }
  | { readonly type: 'hr' }
  | { readonly type: 'code'; readonly lang: string; readonly code: string }
  | { readonly type: 'ul'; readonly items: readonly string[] }
  | { readonly type: 'ol'; readonly items: readonly string[] }
  | {
      readonly type: 'table';
      readonly headers: readonly string[];
      readonly aligns: readonly ('left' | 'center' | 'right')[];
      readonly rows: readonly (readonly string[])[];
    };

function slugifyHeading(raw: string, seen: Map<string, number>): string {
  const base =
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 48) || 'section';
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? `doc-${base}` : `doc-${base}-${count}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): ('left' | 'center' | 'right')[] {
  return splitTableRow(line).map((cell) => {
    const starts = cell.startsWith(':');
    const ends = cell.endsWith(':');
    if (starts && ends) return 'center';
    if (ends) return 'right';
    return 'left';
  });
}

export function sanitizeHref(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!url) return null;
  if (url.startsWith('#')) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return null;
}

/**
 * Pure, zero-dependency, XSS-safe Markdown block parser.
 * Produces structured AST blocks rendered strictly through React JSX elements.
 */
export function parseMarkdownBlocks(rawMarkdown: string): {
  blocks: MarkdownBlock[];
  headings: TocHeading[];
} {
  const clean = rawMarkdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = clean.split('\n');
  const blocks: MarkdownBlock[] = [];
  const headings: TocHeading[] = [];
  const slugCounts = new Map<string, number>();

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      const id = slugifyHeading(text, slugCounts);
      blocks.push({ type: 'heading', level, id, text });
      if (level === 2 || level === 3) {
        const plainTocText = text
          .replace(/`([^`]+)`/g, '$1')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/\*([^*]+)\*/g, '$1');
        headings.push({ id, level, text: plainTocText });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const aligns = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !/^\s*$/.test(lines[i])) {
        const parsedRow = splitTableRow(lines[i]);
        if (parsedRow.length > 0) rows.push(parsedRow);
        i += 1;
      }
      blocks.push({ type: 'table', headers, aligns, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        let itemText = lines[i].trim().replace(/^[-*]\s+/, '');
        i += 1;
        while (
          i < lines.length &&
          lines[i].startsWith('  ') &&
          !/^\s*[-*]\s+/.test(lines[i]) &&
          !/^\s*\d+\.\s+/.test(lines[i]) &&
          lines[i].trim() !== ''
        ) {
          itemText += ` ${lines[i].trim()}`;
          i += 1;
        }
        items.push(itemText);
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        let itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        i += 1;
        while (
          i < lines.length &&
          lines[i].startsWith('  ') &&
          !/^\s*\d+\.\s+/.test(lines[i]) &&
          !/^\s*[-*]\s+/.test(lines[i]) &&
          lines[i].trim() !== ''
        ) {
          itemText += ` ${lines[i].trim()}`;
          i += 1;
        }
        items.push(itemText);
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^```/.test(cur) ||
        /^#{1,4}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return { blocks, headings };
}

/**
 * Pure React JSX inline renderer supporting `code`, **bold**, *italic*, and safe [label](url) links.
 * Strictly zero dangerouslySetInnerHTML / innerHTML.
 */
function renderInlineTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null = null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const tok = match[0];
    const k = `${keyPrefix}-${partIdx++}`;

    if (tok.startsWith('`') && tok.endsWith('`')) {
      nodes.push(
        <code
          key={k}
          className="font-mono-tech text-[11.5px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--accent-cyan)]"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push(
        <strong key={k} className="font-semibold text-[var(--text-primary)]">
          {renderInlineTokens(tok.slice(2, -2), `${k}-b`)}
        </strong>,
      );
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      nodes.push(
        <em key={k} className="italic text-[var(--text-secondary)]">
          {tok.slice(1, -1)}
        </em>,
      );
    } else if (tok.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok);
      if (linkMatch) {
        const safeHref = sanitizeHref(linkMatch[2]);
        if (safeHref) {
          const isExternal = /^https?:\/\//i.test(safeHref);
          nodes.push(
            <a
              key={k}
              href={safeHref}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              className="text-[var(--accent-signal)] underline decoration-[var(--accent-signal)]/40 hover:decoration-[var(--accent-signal)] font-medium"
            >
              {linkMatch[1]}
            </a>,
          );
        } else {
          nodes.push(linkMatch[1]);
        }
      } else {
        nodes.push(tok);
      }
    } else {
      nodes.push(tok);
    }

    lastIdx = match.index + tok.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export interface ProjectDocsDrawerProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  theme: ThemeMode;
  initialTabIndex?: number;
}

export const ProjectDocsDrawer: React.FC<ProjectDocsDrawerProps> = ({
  open,
  onClose,
  locale,
  theme,
  initialTabIndex = 0,
}) => {
  const [activeTabIdx, setActiveTabIdx] = useState<number>(
    Math.max(0, Math.min(PROJECT_DOCS_TABS.length - 1, initialTabIndex)),
  );
  const [copied, setCopied] = useState<boolean>(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const articleScrollRef = useRef<HTMLDivElement>(null);

  const isVi = locale === 'vi';
  const activeDoc = PROJECT_DOCS_TABS[activeTabIdx] ?? PROJECT_DOCS_TABS[0];

  const parsed = useMemo(() => parseMarkdownBlocks(activeDoc.markdown), [activeDoc.markdown]);

  const docStats = useMemo(() => {
    const raw = activeDoc.markdown;
    const lineCount = raw.split('\n').length;
    const kb = (new TextEncoder().encode(raw).length / 1024).toFixed(1);
    return { lineCount, kb };
  }, [activeDoc.markdown]);

  // Pause background WebGL / Canvas animation loop (0% GPU) while reading docs!
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
    };
  }, [open]);

  // Escape key closes drawer cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  // Reset scroll to top on tab switch
  useEffect(() => {
    if (articleScrollRef.current) {
      articleScrollRef.current.scrollTop = 0;
    }
    setActiveHeadingId(parsed.headings[0]?.id ?? null);
  }, [activeTabIdx, parsed.headings]);

  const handleCopyMarkdown = useCallback(() => {
    const text = activeDoc.markdown;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }, [activeDoc.markdown]);

  const handleJumpToHeading = useCallback((headingId: string) => {
    setActiveHeadingId(headingId);
    const container = articleScrollRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  if (!open || typeof document === 'undefined') return null;

  const tabIcons = [BookOpen, FileText, Cpu, Layers] as const;

  return createPortal(
    <div
      data-testid="project-docs-backdrop"
      data-theme={theme}
      className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4 lg:p-6"
      onClick={onClose}
      role="presentation"
    >
      <section
        data-testid="project-docs-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-docs-heading"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1140px] h-[92vh] max-h-[820px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Dossier Header */}
        <header className="px-4 py-3 nexus-hairline-b bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-signal-soft)] border border-[var(--accent-signal)]/35 text-[var(--accent-signal)] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="project-docs-heading"
                  className="font-display font-bold text-sm sm:text-[15px] tracking-tight text-[var(--text-primary)] m-0 truncate"
                >
                  {isVi
                    ? 'NEXUS LAKE v7.0 — Hồ Sơ Kỹ Thuật & Hướng Dẫn'
                    : 'NEXUS LAKE v7.0 — Engineering Dossier & Docs'}
                </h2>
                <span className="hidden sm:inline-flex items-center font-mono-tech text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] border border-[var(--accent-cyan)]/35 whitespace-nowrap">
                  4 STANDALONE MD · VI / EN
                </span>
                <span
                  data-testid="project-docs-gpu-paused-pill"
                  className="hidden lg:inline-flex items-center gap-1 font-mono-tech text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border border-[var(--accent-emerald)]/35 whitespace-nowrap"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-emerald)]" />
                  <span>{isVi ? 'WebGL Tạm Dừng (0% GPU)' : 'WebGL Paused (0% GPU)'}</span>
                </span>
              </div>
              <p className="font-mono-tech text-[10px] text-[var(--text-muted)] m-0 mt-0.5 truncate">
                {activeDoc.filePath} · {docStats.lineCount} {isVi ? 'dòng' : 'lines'} · {docStats.kb} KB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="project-docs-copy-btn"
              onClick={handleCopyMarkdown}
              className="px-2.5 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-inset)] hover:border-[var(--accent-signal)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-mono-tech text-[10.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                  <span className="text-[var(--accent-emerald)]">
                    {isVi ? 'Đã Chép MD' : 'Copied MD'}
                  </span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isVi ? 'Sao Chép Markdown' : 'Copy Markdown'}
                  </span>
                  <span className="sm:hidden">Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="project-docs-close-btn"
              onClick={onClose}
              aria-label={isVi ? 'Đóng trình đọc tài liệu' : 'Close documentation reader'}
              className="px-2 py-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-crimson)] hover:text-[var(--accent-crimson)] text-[var(--text-primary)] font-mono-tech text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span className="hidden sm:inline text-[9.5px] text-[var(--text-muted)]">ESC</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* 4 Standalone Document Tab Bar */}
        <div
          role="tablist"
          aria-label={isVi ? '4 tài liệu kỹ thuật dự án' : '4 project documentation files'}
          className="px-3 sm:px-4 py-2 nexus-hairline-b bg-[var(--bg-inset)] flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {PROJECT_DOCS_TABS.map((doc, idx) => {
            const Icon = tabIcons[idx] ?? FileText;
            const active = activeTabIdx === idx;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`project-docs-tab-${idx}`}
                onClick={() => setActiveTabIdx(idx)}
                className={`px-3 py-1.5 rounded-md border font-mono-tech text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent-signal)] border-[var(--accent-signal)] text-white shadow-xs'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{isVi ? doc.shortVi : doc.shortEn}</span>
              </button>
            );
          })}
        </div>

        {/* Body: Quick Section Jump TOC + Scrollable Pure-JSX Markdown Reader */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Desktop Quick Section Jump Rail */}
          <aside
            aria-label={isVi ? 'Mục lục nhanh' : 'Quick section jump'}
            className="hidden md:flex w-[240px] shrink-0 flex-col nexus-hairline-r bg-[var(--bg-inset)] overflow-y-auto scroll-contain p-3 gap-2"
          >
            <div className="flex items-center gap-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] pb-1.5 nexus-hairline-b">
              <ListTree className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
              <span>{isVi ? 'Nhảy Mục Nhanh' : 'Quick Section Jump'}</span>
            </div>

            <nav className="flex flex-col gap-0.5">
              {parsed.headings.map((h) => {
                const isCurrent = activeHeadingId === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleJumpToHeading(h.id)}
                    className={`text-left rounded-md px-2 py-1.5 text-[11.5px] leading-snug transition-colors cursor-pointer ${
                      h.level === 3 ? 'pl-4 text-[11px]' : 'font-medium'
                    } ${
                      isCurrent
                        ? 'bg-[var(--accent-signal-soft)] text-[var(--accent-signal)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {h.text}
                  </button>
                );
              })}
            </nav>

            <div className="mt-auto pt-3 nexus-hairline-t space-y-1 font-mono-tech text-[10px] text-[var(--text-muted)]">
              <div className="text-[var(--text-secondary)] font-semibold">
                {isVi ? 'Nguồn Độc Lập' : 'Standalone Source'}
              </div>
              <div className="break-all">{activeDoc.filePath}</div>
              <div>
                {isVi ? 'Phản chiếu tại gốc repo: ' : 'Mirrored at repo root: '}
                <span className="text-[var(--accent-cyan)]">docs/</span>
              </div>
            </div>
          </aside>

          {/* Mobile Compact Section Jump Strip */}
          {parsed.headings.length > 0 && (
            <div className="flex md:hidden items-center gap-1.5 px-3 py-1.5 nexus-hairline-b bg-[var(--bg-inset)] overflow-x-auto shrink-0">
              <ListTree className="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
              {parsed.headings
                .filter((h) => h.level === 2)
                .map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleJumpToHeading(h.id)}
                    className="px-2 py-0.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] font-mono-tech text-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {h.text}
                  </button>
                ))}
            </div>
          )}

          {/* Main Scrollable Article Surface */}
          <div
            ref={articleScrollRef}
            data-testid="project-docs-article"
            className="flex-1 min-w-0 overflow-y-auto scroll-contain bg-[var(--bg-surface)] px-4 sm:px-7 py-5 sm:py-6"
          >
            <article className="max-w-[780px] mx-auto space-y-4 text-[13.5px] sm:text-[14px] leading-[1.68] text-[var(--text-secondary)]">
              {parsed.blocks.map((block, bIdx) => {
                const key = `${activeDoc.id}-b-${bIdx}`;
                switch (block.type) {
                  case 'heading': {
                    if (block.level === 1) {
                      return (
                        <h1
                          key={key}
                          id={block.id}
                          className="font-display font-bold text-xl sm:text-2xl tracking-tight text-[var(--text-primary)] pb-2.5 mb-1 nexus-hairline-b scroll-mt-4"
                        >
                          {renderInlineTokens(block.text, key)}
                        </h1>
                      );
                    }
                    if (block.level === 2) {
                      return (
                        <h2
                          key={key}
                          id={block.id}
                          className="font-display font-bold text-base sm:text-lg tracking-tight text-[var(--text-primary)] pt-3 pb-1.5 nexus-hairline-b scroll-mt-4"
                        >
                          {renderInlineTokens(block.text, key)}
                        </h2>
                      );
                    }
                    if (block.level === 3) {
                      return (
                        <h3
                          key={key}
                          id={block.id}
                          className="font-display font-semibold text-[14.5px] sm:text-[15.5px] text-[var(--accent-signal)] pt-1.5 scroll-mt-4"
                        >
                          {renderInlineTokens(block.text, key)}
                        </h3>
                      );
                    }
                    return (
                      <h4
                        key={key}
                        id={block.id}
                        className="font-mono-tech font-bold text-xs uppercase tracking-wider text-[var(--accent-cyan)] pt-1 scroll-mt-4"
                      >
                        {renderInlineTokens(block.text, key)}
                      </h4>
                    );
                  }

                  case 'paragraph':
                    return (
                      <p key={key} className="m-0 text-[var(--text-secondary)]">
                        {renderInlineTokens(block.text, key)}
                      </p>
                    );

                  case 'blockquote':
                    return (
                      <blockquote
                        key={key}
                        className="m-0 px-3.5 py-2.5 rounded-r-md border-l-3 border-[var(--accent-signal)] bg-[var(--bg-inset)] text-[12.5px] sm:text-[13px] text-[var(--text-secondary)] space-y-1"
                      >
                        {block.lines.map((ln, lIdx) => (
                          <div key={`${key}-q-${lIdx}`}>
                            {renderInlineTokens(ln, `${key}-q-${lIdx}`)}
                          </div>
                        ))}
                      </blockquote>
                    );

                  case 'hr':
                    return (
                      <hr
                        key={key}
                        className="border-0 border-t border-[var(--border-hairline)] my-4"
                      />
                    );

                  case 'code':
                    return (
                      <div
                        key={key}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] overflow-hidden"
                      >
                        <div className="px-3 py-1 nexus-hairline-b bg-[var(--bg-elevated)] flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            <Terminal className="w-3 h-3 text-[var(--accent-cyan)]" />
                            <span>{block.lang}</span>
                          </span>
                        </div>
                        <pre className="m-0 p-3 font-mono-tech text-[11.5px] leading-[1.55] text-[var(--text-primary)] overflow-x-auto">
                          <code>{block.code}</code>
                        </pre>
                      </div>
                    );

                  case 'ul':
                    return (
                      <ul key={key} className="m-0 pl-5 list-disc space-y-1.5 marker:text-[var(--accent-signal)]">
                        {block.items.map((item, iIdx) => (
                          <li key={`${key}-li-${iIdx}`} className="pl-0.5">
                            {renderInlineTokens(item, `${key}-li-${iIdx}`)}
                          </li>
                        ))}
                      </ul>
                    );

                  case 'ol':
                    return (
                      <ol key={key} className="m-0 pl-5 list-decimal space-y-1.5 marker:text-[var(--accent-signal)] marker:font-mono-tech marker:font-semibold">
                        {block.items.map((item, iIdx) => (
                          <li key={`${key}-oli-${iIdx}`} className="pl-0.5">
                            {renderInlineTokens(item, `${key}-oli-${iIdx}`)}
                          </li>
                        ))}
                      </ol>
                    );

                  case 'table':
                    return (
                      <div
                        key={key}
                        className="w-full overflow-x-auto rounded-lg border border-[var(--border-hairline)]"
                      >
                        <table className="w-full border-collapse text-left text-[12px] sm:text-[12.5px]">
                          <thead>
                            <tr className="bg-[var(--bg-elevated)] nexus-hairline-b">
                              {block.headers.map((h, cIdx) => {
                                const align = block.aligns[cIdx] ?? 'left';
                                return (
                                  <th
                                    key={`${key}-th-${cIdx}`}
                                    className={`px-3 py-2 font-mono-tech font-bold text-[11px] text-[var(--text-primary)] whitespace-nowrap ${
                                      align === 'right'
                                        ? 'text-right'
                                        : align === 'center'
                                          ? 'text-center'
                                          : 'text-left'
                                    }`}
                                  >
                                    {renderInlineTokens(h, `${key}-th-${cIdx}`)}
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr
                                key={`${key}-tr-${rIdx}`}
                                className={
                                  rIdx % 2 === 1
                                    ? 'bg-[var(--bg-inset)]/70 nexus-hairline-b last:border-b-0'
                                    : 'bg-[var(--bg-surface)] nexus-hairline-b last:border-b-0'
                                }
                              >
                                {block.headers.map((_, cIdx) => {
                                  const cell = row[cIdx] ?? '';
                                  const align = block.aligns[cIdx] ?? 'left';
                                  return (
                                    <td
                                      key={`${key}-td-${rIdx}-${cIdx}`}
                                      className={`px-3 py-2 align-top text-[var(--text-secondary)] ${
                                        align === 'right'
                                          ? 'text-right tabular-nums'
                                          : align === 'center'
                                            ? 'text-center'
                                            : 'text-left'
                                      }`}
                                    >
                                      {renderInlineTokens(cell, `${key}-td-${rIdx}-${cIdx}`)}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                }
              })}
            </article>
          </div>
        </div>

        {/* Footer Navigation Bar */}
        <footer className="px-4 py-2.5 nexus-hairline-t bg-[var(--bg-inset)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={activeTabIdx <= 0}
            onClick={() => setActiveTabIdx((i) => Math.max(0, i - 1))}
            className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--text-secondary)] font-mono-tech text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>{isVi ? 'Tài Liệu Trước' : 'Previous Doc'}</span>
          </button>

          <span className="font-mono-tech text-[10px] text-[var(--text-muted)] tabular-nums">
            {activeTabIdx + 1} / {PROJECT_DOCS_TABS.length} ·{' '}
            {isVi ? activeDoc.titleVi : activeDoc.titleEn}
          </span>

          <button
            type="button"
            disabled={activeTabIdx >= PROJECT_DOCS_TABS.length - 1}
            onClick={() => setActiveTabIdx((i) => Math.min(PROJECT_DOCS_TABS.length - 1, i + 1))}
            className="px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--text-secondary)] font-mono-tech text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{isVi ? 'Tài Liệu Tiếp' : 'Next Doc'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
};

export default ProjectDocsDrawer;
