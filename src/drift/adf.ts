interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
}

function attrText(node: AdfNode, key: string): string {
  const value = node.attrs?.[key];
  return typeof value === 'string' ? value : '';
}

function joinChildren(node: AdfNode): string {
  return (node.content ?? []).map((child) => adfToPlainText(child)).join('');
}

export function adfToPlainText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const current = node as AdfNode;
  switch (current.type) {
    case 'text':
      return current.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'mention':
      return attrText(current, 'text');
    case 'emoji':
      return attrText(current, 'shortName');
    case 'inlineCard':
    case 'blockCard':
      return attrText(current, 'url');
    case 'status':
      return attrText(current, 'text');
    case 'listItem':
      return `\n- ${joinChildren(current).trim()}`;
    case 'heading':
      return `\n## ${joinChildren(current).trim()}\n`;
    case 'codeBlock':
      return `\n\`\`\`\n${joinChildren(current)}\n\`\`\`\n`;
    case 'paragraph':
    case 'blockquote':
    case 'panel':
      return `\n${joinChildren(current).trim()}\n`;
    case 'tableRow':
    case 'rule':
      return `\n${joinChildren(current)}`;
    case 'tableCell':
    case 'tableHeader':
      return `${joinChildren(current).trim()} `;
    case 'doc':
    case 'bulletList':
    case 'orderedList':
    case 'table':
    case 'mediaGroup':
    case 'mediaSingle':
      return joinChildren(current);
    default:
      return joinChildren(current);
  }
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr|li|table)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

export function bodyToPlainText(body: unknown): string {
  if (body == null) return '';
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return bodyToPlainText(JSON.parse(trimmed) as unknown);
      } catch {
        return trimmed;
      }
    }
    if (trimmed.startsWith('<')) return collapseWhitespace(htmlToText(trimmed));
    return trimmed;
  }
  if (typeof body === 'object') {
    return collapseWhitespace(adfToPlainText(body));
  }
  return '';
}

function collapseWhitespace(value: string): string {
  return value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
