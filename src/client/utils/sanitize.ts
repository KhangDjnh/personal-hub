import { marked } from 'marked';

const ALLOWED_ELEMENTS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'img',
  'input',
  'span',
  'div',
];

const ALLOWED_ATTRIBUTES = ['href', 'title', 'src', 'alt', 'type', 'checked', 'disabled', 'class'];

type DomPurifyModule = {
  sanitize: (
    dirty: string,
    config?: Record<string, unknown>
  ) => string;
};

let domPurifyPromise: Promise<DomPurifyModule> | null = null;

function loadDOMPurify(): Promise<DomPurifyModule> {
  domPurifyPromise ??= import('dompurify').then(
    (mod) => (mod.default ?? mod) as unknown as DomPurifyModule
  );
  return domPurifyPromise;
}

export function renderMarkdownToRawHtml(markdown: string): string {
  return marked.parse(markdown, {
    gfm: true,
    breaks: true,
    async: false,
  }) as string;
}

function hardenRenderedTree(container: HTMLElement): void {
  for (const link of container.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    if (!/^(https?:|mailto:|#)/i.test(href.trim())) {
      link.removeAttribute('href');
    } else if (/^https?:/i.test(href.trim())) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }

  for (const input of container.querySelectorAll('input')) {
    if (input.getAttribute('type') !== 'checkbox') {
      input.remove();
    } else {
      input.setAttribute('disabled', '');
    }
  }
}

export async function safeRenderMarkdown(container: HTMLElement, markdown: string): Promise<void> {
  const rawHtml = renderMarkdownToRawHtml(markdown);

  if ('setHTML' in Element.prototype) {
    (
      container as HTMLElement & {
        setHTML: (
          html: string,
          opts?: { sanitizer?: { elements: string[]; attributes: string[] } }
        ) => void;
      }
    ).setHTML(rawHtml, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    container.innerHTML = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
  }

  hardenRenderedTree(container);
}
