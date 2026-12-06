import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  parseMarkdownBlocks,
  PROJECT_DOCS_TABS,
  ProjectDocsDrawer,
  sanitizeHref,
} from '../ProjectDocsDrawer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FORBIDDEN_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HTML_RE = /<\s*(script|iframe|object|embed|style|img|svg|form)\b|onerror\s*=|onload\s*=|javascript\s*:/i;

describe('Wave 18 Project Documentation Dossier & Interactive Docs Reader', () => {
  it('loads all 4 standalone markdown docs non-empty with distinct file paths and zero emojis or HTML sinks', () => {
    expect(PROJECT_DOCS_TABS).toHaveLength(4);
    expect(PROJECT_DOCS_TABS.map((t) => t.filePath)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const doc of PROJECT_DOCS_TABS) {
      expect(doc.markdown.trim().length).toBeGreaterThan(2000);
      expect(doc.shortVi.length).toBeGreaterThan(4);
      expect(doc.shortEn.length).toBeGreaterThan(4);
      expect(FORBIDDEN_EMOJI_RE.test(doc.markdown)).toBe(false);
      expect(FORBIDDEN_EMOJI_RE.test(`${doc.shortVi} ${doc.shortEn} ${doc.titleVi} ${doc.titleEn}`)).toBe(
        false,
      );
      expect(FORBIDDEN_HTML_RE.test(doc.markdown)).toBe(false);
    }
  });

  it('contains factual codebase-grounded sections across all 4 standalone documents', () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS_TABS.map((d) => d.markdown);

    // 01 Overview
    expect(overview).toContain('NEXUS LAKE v7.0');
    expect(overview).toContain('DuckDB-WASM');
    expect(overview).toContain('Living World');
    expect(overview).toContain('Parquet Z-Order');
    expect(overview).toContain('dbt-test');

    // 02 User Guide
    expect(guide).toContain('2D Scatter');
    expect(guide).toContain('3D Cube View');
    expect(guide).toContain('Stream Ingest');
    expect(guide).toContain('Z-Order Compact');
    expect(guide).toContain('Anomaly Spike');
    expect(guide).toContain('Sub-ms Query');

    // 03 Tech Stack & Architecture
    expect(arch).toContain('19.0.0');
    expect(arch).toContain('SwiftShader');
    expect(arch).toContain('Content-Security-Policy');
    expect(arch).toContain('tvt:pause-bg-webgl');
    expect(arch).toContain('NEXUS_OLAP_BIN_WGSL');
    expect(arch).toContain('FastAPI');

    // 04 Engineering Skills
    expect(skills).toContain('IEEE-754');
    expect(skills).toContain('golden_vectors.json');
    expect(skills).toContain('Kahn');
    expect(skills).toContain('Yjs');
    expect(skills).toContain('MCP');
  });

  it('parses markdown blocks (headings, tables, lists, code fences, blockquotes) cleanly for every doc', () => {
    for (const doc of PROJECT_DOCS_TABS) {
      const { blocks, headings } = parseMarkdownBlocks(doc.markdown);
      expect(blocks.length).toBeGreaterThan(10);
      expect(headings.length).toBeGreaterThanOrEqual(3);
      expect(blocks.some((b) => b.type === 'heading' && b.level === 1)).toBe(true);
      expect(blocks.some((b) => b.type === 'table')).toBe(true);
    }

    // Verify fenced code parsing in 03-tech-architecture.md
    const techParsed = parseMarkdownBlocks(PROJECT_DOCS_TABS[2].markdown);
    expect(techParsed.blocks.some((b) => b.type === 'code')).toBe(true);
  });

  it('sanitizes markdown link URLs strictly to http(s) and hash anchors', () => {
    expect(sanitizeHref('https://github.com/tvt987')).toBe('https://github.com/tvt987');
    expect(sanitizeHref('http://127.0.0.1:8000/health')).toBe('http://127.0.0.1:8000/health');
    expect(sanitizeHref('#doc-section-1')).toBe('#doc-section-1');
    expect(sanitizeHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHref('vbscript:msgbox(1)')).toBeNull();
  });

  it('mounts via portal, pauses/resumes background WebGL via tvt:pause-bg-webgl, switches 4 tabs, and closes on Escape', () => {
    const events: boolean[] = [];
    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
      if (typeof detail?.paused === 'boolean') events.push(detail.paused);
    };
    window.addEventListener('tvt:pause-bg-webgl', listener);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onClose = vi.fn();

    act(() => {
      root.render(
        React.createElement(ProjectDocsDrawer, {
          open: true,
          onClose,
          locale: 'en',
          theme: 'light',
        }),
      );
    });

    try {
      const dialog = document.body.querySelector('[data-testid="project-docs-drawer"]');
      expect(dialog).not.toBeNull();
      expect(events).toEqual([true]);

      for (let i = 0; i < 4; i += 1) {
        const tabBtn = document.body.querySelector<HTMLButtonElement>(
          `[data-testid="project-docs-tab-${i}"]`,
        );
        expect(tabBtn).not.toBeNull();
        act(() => {
          tabBtn!.click();
        });
        expect(tabBtn!.getAttribute('aria-selected')).toBe('true');
      }

      const article = document.body.querySelector('[data-testid="project-docs-article"]');
      expect(article?.textContent).toContain('Engineering Skills Matrix');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
      window.removeEventListener('tvt:pause-bg-webgl', listener);
    }

    expect(events).toEqual([true, false]);
  });
});
