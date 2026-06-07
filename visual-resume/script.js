const RESUME_SOURCE = './resume.md';

const resumeApp = document.querySelector('#resumeApp');
const profilePanel = document.querySelector('#profilePanel');
const resumeBody = document.querySelector('#resumeBody');
const printButton = document.querySelector('[data-print-resume]');

const profileFields = {
  initials: document.querySelector('[data-profile-initials]'),
  availability: document.querySelector('[data-profile-availability]'),
  name: document.querySelector('[data-profile-name]'),
  role: document.querySelector('[data-profile-role]'),
  summary: document.querySelector('[data-profile-summary]'),
  tags: document.querySelector('[data-profile-tags]'),
  contact: document.querySelector('[data-profile-contact]')
};

const safeHrefProtocols = new Set(['https:', 'http:', 'mailto:']);

function stripQuotes(value) {
  const trimmed = value.trim();
  const firstCharacter = trimmed[0];
  const lastCharacter = trimmed[trimmed.length - 1];

  if ((firstCharacter === '"' || firstCharacter === "'") && firstCharacter === lastCharacter) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function normalizeSafeHref(value) {
  if (typeof value !== 'string') return '';

  const href = value.trim();
  if (!/^[A-Za-z][A-Za-z0-9+.-]*:/.test(href) || /[\u0000-\u001F\u007F]/.test(href)) {
    return '';
  }

  try {
    const parsed = new URL(href);
    return safeHrefProtocols.has(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

function setTextContent(element, value) {
  if (element) {
    element.textContent = value;
  }
}

function getMissingCriticalNodes() {
  return Object.entries({ resumeApp, profilePanel, resumeBody })
    .filter(([, element]) => !element)
    .map(([name]) => name);
}

function parseFrontmatter(frontmatter) {
  const data = {};
  let activeKey = null;
  let activeItem = null;

  frontmatter.split(/\r?\n/).forEach((line) => {
    if (!line.trim()) return;

    const topLevel = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (topLevel) {
      const [, key, rawValue] = topLevel;
      activeKey = key;
      activeItem = null;

      if (rawValue === '') {
        data[key] = null;
      } else {
        data[key] = stripQuotes(rawValue);
      }
      return;
    }

    const arrayItem = line.match(/^\s+-\s*(.*)$/);
    if (arrayItem && activeKey) {
      const rawValue = arrayItem[1];
      if (!Array.isArray(data[activeKey])) {
        data[activeKey] = [];
      }

      const objectStart = rawValue.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (objectStart) {
        activeItem = { [objectStart[1]]: stripQuotes(objectStart[2]) };
        data[activeKey].push(activeItem);
      } else {
        activeItem = null;
        data[activeKey].push(stripQuotes(rawValue));
      }
      return;
    }

    const nested = line.match(/^\s+([A-Za-z0-9_-]+):\s*(.*)$/);
    if (nested && activeItem) {
      activeItem[nested[1]] = stripQuotes(nested[2]);
      return;
    }

    if (nested && activeKey) {
      if (!data[activeKey] || Array.isArray(data[activeKey])) {
        data[activeKey] = {};
      }
      data[activeKey][nested[1]] = stripQuotes(nested[2]);
    }
  });

  return data;
}

function parseMarkdownSections(markdown) {
  const sections = [];
  let currentSection = null;
  let currentEntry = null;

  markdown.split(/\r?\n/).forEach((line) => {
    const sectionMatch = line.match(/^##\s+(.+)$/);
    if (sectionMatch) {
      currentSection = { title: sectionMatch[1].trim(), blocks: [] };
      sections.push(currentSection);
      currentEntry = null;
      return;
    }

    const entryMatch = line.match(/^###\s+(.+)$/);
    if (entryMatch && currentSection) {
      currentEntry = { type: 'entry', title: entryMatch[1].trim(), bullets: [] };
      currentSection.blocks.push(currentEntry);
      return;
    }

    const bulletMatch = line.match(/^-\s+(.+)$/);
    if (bulletMatch && currentSection) {
      if (!currentEntry) {
        currentEntry = { type: 'list', bullets: [] };
        currentSection.blocks.push(currentEntry);
      }
      currentEntry.bullets.push(bulletMatch[1].trim());
      return;
    }

    const text = line.trim();
    if (text && currentSection) {
      currentEntry = null;
      currentSection.blocks.push({ type: 'paragraph', text });
    }
  });

  return sections;
}

function parseResumeMarkdown(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    throw new Error('resume.md 缺少 frontmatter。请确认文件以 --- 开始并包含结束分隔线。');
  }

  const sections = parseMarkdownSections(match[2]);
  if (sections.length === 0) {
    throw new Error('resume.md 没有可渲染的正文内容。请至少添加一个 ## 标题章节。');
  }

  return {
    profile: parseFrontmatter(match[1]),
    sections
  };
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function setOptionalBlock(element, value, render) {
  if (!element) return;

  const hasValue = Array.isArray(value) ? value.length > 0 : Boolean(value);
  element.hidden = !hasValue;
  element.replaceChildren();

  if (hasValue && render) {
    render(element, value);
  } else if (hasValue) {
    element.textContent = value;
  }
}

function getInitials(name) {
  if (!name) return 'VR';
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return letters || name.slice(0, 2).toUpperCase();
}

function renderProfile(profile) {
  profilePanel.hidden = false;
  setTextContent(profileFields.initials, getInitials(profile.name));
  setTextContent(profileFields.name, profile.name || 'Your Name');
  setTextContent(profileFields.role, profile.role || 'Visual Resume Template');
  setTextContent(profileFields.summary, profile.summary || '');

  setOptionalBlock(profileFields.availability, profile.availability || profile.location);
  setOptionalBlock(profileFields.tags, profile.tags, (container, tags) => {
    tags.forEach((tag) => {
      container.append(createTextElement('span', 'tag-pill', tag));
    });
  });

  const contactItems = [];
  if (profile.email) {
    const emailHref = normalizeSafeHref(`mailto:${profile.email}`);
    if (emailHref) {
      contactItems.push({ label: 'Email', url: emailHref, text: profile.email });
    }
  }
  if (profile.location) {
    contactItems.push({ label: 'Location', text: profile.location });
  }
  if (Array.isArray(profile.links)) {
    profile.links.forEach((link) => {
      const linkHref = normalizeSafeHref(link.url);
      if (link.label && linkHref) {
        contactItems.push({ label: link.label, url: linkHref, text: link.url });
      }
    });
  }

  setOptionalBlock(profileFields.contact, contactItems, (container, items) => {
    items.forEach((item) => {
      const row = document.createElement(item.url ? 'a' : 'p');
      row.className = 'contact-row';
      if (item.url) row.href = item.url;
      row.append(createTextElement('span', 'contact-label', item.label));
      row.append(createTextElement('span', 'contact-value', item.text));
      container.append(row);
    });
  });
}

function renderBlock(block) {
  if (block.type === 'paragraph') {
    return createTextElement('p', 'section-paragraph', block.text);
  }

  const wrapper = document.createElement('article');
  wrapper.className = block.type === 'entry' ? 'resume-entry' : 'resume-list-block';

  if (block.title) {
    wrapper.append(createTextElement('h3', 'entry-title', block.title));
  }

  if (block.bullets.length > 0) {
    const list = document.createElement('ul');
    block.bullets.forEach((bullet) => {
      list.append(createTextElement('li', '', bullet));
    });
    wrapper.append(list);
  }

  return wrapper;
}

function renderResumeSections(sections) {
  resumeBody.replaceChildren();

  sections.forEach((section) => {
    const sectionElement = document.createElement('section');
    sectionElement.className = 'resume-section';
    sectionElement.append(createTextElement('h2', 'section-title', section.title));
    section.blocks.forEach((block) => sectionElement.append(renderBlock(block)));
    resumeBody.append(sectionElement);
  });
}

function renderError(error) {
  if (resumeApp) {
    resumeApp.dataset.state = 'error';
  }
  if (profilePanel) {
    profilePanel.hidden = true;
  }
  if (!resumeBody) {
    console.error(error.message);
    return;
  }

  resumeBody.replaceChildren();

  const errorBox = document.createElement('section');
  errorBox.className = 'error-state';
  errorBox.append(createTextElement('h1', '', '简历内容加载失败'));
  errorBox.append(createTextElement('p', '', error.message));
  errorBox.append(createTextElement('p', '', '请检查 visual-resume/resume.md 是否存在，并确认 frontmatter 格式正确。'));
  resumeBody.append(errorBox);
}

async function loadResume() {
  try {
    const missingNodes = getMissingCriticalNodes();
    if (missingNodes.length > 0) {
      throw new Error(`页面结构缺少必要节点：${missingNodes.join(', ')}`);
    }

    const response = await fetch(RESUME_SOURCE, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`无法读取 resume.md：HTTP ${response.status}`);
    }

    const source = await response.text();
    const parsed = parseResumeMarkdown(source);
    renderProfile(parsed.profile);
    renderResumeSections(parsed.sections);
    resumeApp.dataset.state = 'ready';
  } catch (error) {
    renderError(error);
  }
}

if (printButton) {
  printButton.addEventListener('click', () => {
    window.print();
  });
}

loadResume();
