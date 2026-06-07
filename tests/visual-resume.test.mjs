import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const root = new URL('../visual-resume/', import.meta.url);
const htmlUrl = new URL('index.html', root);
const cssUrl = new URL('styles.css', root);
const jsUrl = new URL('script.js', root);
const resumeUrl = new URL('resume.md', root);

test('visual resume ships a portable static entry', async () => {
  await access(htmlUrl);
  await access(cssUrl);
  await access(jsUrl);
  await access(resumeUrl);

  const html = await readFile(htmlUrl, 'utf8');

  assert.match(html, /<html\b(?=[^>]*\blang\s*=\s*(?:"zh-CN"|'zh-CN'))[^>]*>/i);
  assert.match(html, /<meta\b(?=[^>]*\bname\s*=\s*(?:"viewport"|'viewport'))[^>]*>/i);
  assert.match(html, /<link\b(?=[^>]*\brel\s*=\s*(?:"stylesheet"|'stylesheet'))(?=[^>]*\bhref\s*=\s*(?:"\.\/styles\.css"|'\.\/styles\.css'))[^>]*>/i);
  assert.match(html, /<script\b(?=[^>]*\bsrc\s*=\s*(?:"\.\/script\.js"|'\.\/script\.js'))(?=[^>]*\bdefer(?:\s*=\s*(?:"defer"|'defer'|defer))?(?=[\s>]))[^>]*><\/script>/i);
  assert.match(html, /\bid\s*=\s*(?:"resumeApp"|'resumeApp')/);
  assert.match(html, /\bid\s*=\s*(?:"profilePanel"|'profilePanel')/);
  assert.match(html, /\bid\s*=\s*(?:"resumeBody"|'resumeBody')/);
  assert.match(html, /data-print-resume/);
  assert.doesNotMatch(html, /<script\b(?=[^>]*\btype\s*=\s*(?:"module"|'module'|module)(?=[\s>]))[^>]*>/i);
});

test('resume markdown contains the required content model', async () => {
  const resume = await readFile(resumeUrl, 'utf8');
  const frontmatterMatch = resume.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n\r?\n([\s\S]*)$/);

  assert.ok(frontmatterMatch);
  const frontmatter = frontmatterMatch[1];
  const body = frontmatterMatch[2];
  const linksMatch = frontmatter.match(/^links:\r?\n((?:[ \t]+.*(?:\r?\n|$))*)/m);

  assert.match(frontmatter, /^name:\s*(?:"[^"]+"|'[^']+'|[^\n#]+)/m);
  assert.match(frontmatter, /^role:\s*(?:"[^"]+"|'[^']+'|[^\n#]+)/m);
  assert.ok(linksMatch);
  const portfolioLink = linksMatch[1]
    .split(/\r?\n(?=\s*-\s+)/)
    .find((item) => (
      /(?:^|\r?\n)\s*(?:-\s*)?label:\s*(?:"Portfolio"|'Portfolio'|Portfolio)\s*(?:\r?\n|$)/.test(item)
      && /(?:^|\r?\n)\s*(?:-\s*)?url:\s*(?:"https?:\/\/[^"]+"|'https?:\/\/[^']+'|https?:\/\/\S+)\s*(?:\r?\n|$)/.test(item)
    ));

  assert.ok(portfolioLink);
  assert.match(frontmatter, /tags:\r?\n\s+- /);
  assert.match(body, /## 个人简介/);
  assert.match(body, /## 项目经历/);
  assert.match(body, /## 工作经历/);
  assert.match(body, /## 教育经历/);
  assert.match(body, /## 其他/);
});

test('script defines parser, renderer, and error handling boundaries', async () => {
  const js = await readFile(jsUrl, 'utf8');

  assert.doesNotThrow(() => new Function(js));
  assert.match(js, /['"]\.\/resume\.md['"]/);
  assert.match(js, /fetch\s*\(/);
  assert.match(js, /profilePanel/);
  assert.match(js, /resumeBody/);
  assert.match(js, /(?:catch\s*(?:\([^)]*\))?\s*\{|\.catch\s*\()/);
  assert.match(js, /(?:renderError|errorMessage|errorState|aria-live|role=['"]alert)/i);
  assert.match(js, /(?:setOptionalBlock|optional|\.hidden\s*=)/i);
  assert.match(js, /(?:data-print-resume|printButton)/);
  assert.match(js, /addEventListener\s*\(\s*['"]click['"]/);
  assert.match(js, /window\.print\(\)/);
  assert.doesNotMatch(js, /\.innerHTML\s*=/);
});

test('script renders markdown content and filters unsafe contact links', async () => {
  class ElementStub {
    constructor(tagName = 'div') {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.className = '';
      this.dataset = {};
      this.hidden = false;
      this.listeners = {};
      this.textContent = '';
    }

    append(...children) {
      this.children.push(...children);
    }

    replaceChildren(...children) {
      this.children = children;
      this.textContent = '';
    }

    addEventListener(eventName, handler) {
      this.listeners[eventName] = handler;
    }
  }

  const elements = {
    app: new ElementStub('main'),
    profilePanel: new ElementStub('aside'),
    resumeBody: new ElementStub('section'),
    printButton: new ElementStub('button'),
    initials: new ElementStub('span'),
    availability: new ElementStub('p'),
    name: new ElementStub('h1'),
    role: new ElementStub('p'),
    summary: new ElementStub('p'),
    tags: new ElementStub('div'),
    contact: new ElementStub('div')
  };

  const selectors = new Map([
    ['#resumeApp', elements.app],
    ['#profilePanel', elements.profilePanel],
    ['#resumeBody', elements.resumeBody],
    ['[data-print-resume]', elements.printButton],
    ['[data-profile-initials]', elements.initials],
    ['[data-profile-availability]', elements.availability],
    ['[data-profile-name]', elements.name],
    ['[data-profile-role]', elements.role],
    ['[data-profile-summary]', elements.summary],
    ['[data-profile-tags]', elements.tags],
    ['[data-profile-contact]', elements.contact]
  ]);

  const markdown = `---
name: "Alex Chen"
role: "Product Designer"
summary: "Designs clear tools"
email: alex@example.com
location: Shanghai
tags:
  - Research
  - Prototype
links:
  - label: Portfolio
    url: https://example.com
  - label: Unsafe
    url: javascript:alert(1)
---

## 项目经历
### Resume Builder <script>
- Shipped renderer safely

## 教育经历
Plain text paragraph`;

  const context = vm.createContext({
    URL,
    console,
    window: { print() {} },
    document: {
      querySelector(selector) {
        return selectors.get(selector) ?? null;
      },
      createElement(tagName) {
        return new ElementStub(tagName);
      }
    },
    fetch: async (source) => {
      assert.equal(source, './resume.md');
      return {
        ok: true,
        async text() {
          return markdown;
        }
      };
    }
  });

  vm.runInContext(await readFile(jsUrl, 'utf8'), context);
  await new Promise((resolve) => setImmediate(resolve));

  const sectionTitles = elements.resumeBody.children.map((section) => section.children[0]?.textContent);
  const projectEntry = elements.resumeBody.children[0].children[1];
  const contactHrefs = elements.contact.children
    .filter((row) => row.href)
    .map((row) => row.href);

  assert.equal(elements.app.dataset.state, 'ready');
  assert.deepEqual(sectionTitles, ['项目经历', '教育经历']);
  assert.equal(elements.name.textContent, 'Alex Chen');
  assert.equal(elements.initials.textContent, 'AC');
  assert.deepEqual(elements.tags.children.map((tag) => tag.textContent), ['Research', 'Prototype']);
  assert.equal(projectEntry.children[0].textContent, 'Resume Builder <script>');
  assert.equal(projectEntry.children[1].children[0].textContent, 'Shipped renderer safely');
  assert.deepEqual(contactHrefs, ['mailto:alex@example.com', 'https://example.com/']);
});

test('styles implement polished responsive and print layouts', async () => {
  const css = await readFile(cssUrl, 'utf8');

  assert.match(css, /-webkit-font-smoothing:\s*antialiased/);
  assert.match(css, /text-wrap:\s*balance/);
  assert.match(css, /\.resume-shell\s*\{/);
  const resumeShellRules = Array.from(css.matchAll(/\.resume-shell\s*\{([\s\S]*?)\}/g), (match) => match[1]);
  const profilePanelRule = css.match(/\.profile-panel\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  const resumeBodyRule = css.match(/\.resume-body\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  const hasProfileColumn = /(?:flex|flex-basis|width|min-width|max-width)\s*:/.test(profilePanelRule);
  const hasBodyColumn = /(?:flex|flex-basis|width|min-width|max-width)\s*:/.test(resumeBodyRule);
  const hasTwoColumnShell = resumeShellRules.some((resumeShellRule) => {
    const gridColumns = resumeShellRule.match(/grid-template-columns\s*:\s*([^;]+)/)?.[1] ?? '';
    const gridTracks = gridColumns.trim().split(/\s+(?![^(]*\))/).filter(Boolean);
    const hasGridColumns = (
      /display\s*:\s*grid/.test(resumeShellRule)
      && (gridTracks.length >= 2 || /repeat\(\s*(?:2|[3-9]|\d{2,})\s*,/i.test(gridColumns))
    );
    const hasFlexColumns = (
      /display\s*:\s*flex/.test(resumeShellRule)
      && hasProfileColumn
      && hasBodyColumn
    );

    return hasGridColumns || hasFlexColumns;
  });

  assert.ok(hasTwoColumnShell);
  assert.match(css, /\.profile-panel\s*\{/);
  assert.match(css, /\.resume-body\s*\{/);
  assert.match(css, /@media[^{]*\(\s*max-width\s*:\s*(?:var\([^)]+\)|[^)]+)\s*\)/);
  assert.match(css, /@media\s+print/);
  assert.match(css, /@page\s*\{/);
  assert.match(css, /\.print-action/);
  assert.doesNotMatch(css, /(?:^|[{\s;])transition(?:-property)?\s*:[^;}]*\ball\b/i);
});
