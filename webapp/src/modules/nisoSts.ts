/** Reads a NISO STS interchange document into text the assistant can use. */

export interface NisoSectionInfo {
    id: string;
    label: string;
    title: string;
}

export interface NisoEmbeddedRule {
    rule: string;
    description: string;
    data: unknown;
}

export interface NisoDocument {
    title: string;
    reference: string;
    language: string;
    foreword: string;
    scope: string;
    sections: NisoSectionInfo[];
    embedded: NisoEmbeddedRule[];
}

interface XmlNode {
    name: string;
    attrs: Record<string, string>;
    children: Array<XmlNode | string>;
}

const ENTITIES: Record<string, string> = {
    lt: '<',
    gt: '>',
    amp: '&',
    quot: '"',
    apos: "'",
};

function decode(value: string): string {
    return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
        if (body[0] === '#') {
            const code =
                body[1] === 'x' || body[1] === 'X'
                    ? Number.parseInt(body.slice(2), 16)
                    : Number.parseInt(body.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        return ENTITIES[body] ?? match;
    });
}

function localName(name: string): string {
    const index = name.indexOf(':');
    return index >= 0 ? name.slice(index + 1) : name;
}

function skipBracket(xml: string, start: number): number {
    if (xml.startsWith('<!--', start)) {
        const end = xml.indexOf('-->', start + 4);
        return end < 0 ? xml.length : end + 3;
    }
    let quote = '';
    for (let index = start + 2; index < xml.length; index++) {
        const char = xml[index];
        if (quote) {
            if (char === quote) quote = '';
            continue;
        }
        if (char === '"' || char === "'") {
            quote = char;
            continue;
        }
        if (char === '>') return index + 1;
    }
    return xml.length;
}

function parseAttributes(source: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const pattern = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let match = pattern.exec(source);
    while (match) {
        attrs[match[1]] = decode(match[3] ?? match[4] ?? '');
        match = pattern.exec(source);
    }
    return attrs;
}

function parseXml(xml: string): XmlNode {
    const root: XmlNode = { name: '#root', attrs: {}, children: [] };
    const stack: XmlNode[] = [root];
    let index = 0;

    while (index < xml.length) {
        const next = xml.indexOf('<', index);
        if (next < 0) {
            pushText(stack[stack.length - 1], xml.slice(index));
            break;
        }
        if (next > index) pushText(stack[stack.length - 1], xml.slice(index, next));
        if (
            xml.startsWith('<!--', next) ||
            (xml.startsWith('<!', next) && !xml.startsWith('<![CDATA[', next))
        ) {
            index = skipBracket(xml, next);
            continue;
        }
        if (xml.startsWith('<?', next)) {
            const end = xml.indexOf('?>', next + 2);
            index = end < 0 ? xml.length : end + 2;
            continue;
        }
        if (xml.startsWith('<![CDATA[', next)) {
            const end = xml.indexOf(']]>', next + 9);
            const raw = end < 0 ? xml.slice(next + 9) : xml.slice(next + 9, end);
            pushText(stack[stack.length - 1], raw);
            index = end < 0 ? xml.length : end + 3;
            continue;
        }
        if (xml.startsWith('</', next)) {
            const end = xml.indexOf('>', next + 2);
            if (stack.length > 1) stack.pop();
            index = end < 0 ? xml.length : end + 1;
            continue;
        }

        const end = xml.indexOf('>', next + 1);
        if (end < 0) break;
        const rawTag = xml.slice(next + 1, end).trim();
        const selfClosing = rawTag.endsWith('/');
        const tag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
        const space = tag.search(/\s/);
        const name = space < 0 ? tag : tag.slice(0, space);
        const node: XmlNode = {
            name,
            attrs: parseAttributes(space < 0 ? '' : tag.slice(space)),
            children: [],
        };
        stack[stack.length - 1].children.push(node);
        if (!selfClosing) stack.push(node);
        index = end + 1;
    }

    return root;
}

function pushText(node: XmlNode, value: string) {
    const text = decode(value);
    if (text.trim()) node.children.push(text);
}

function isNode(child: XmlNode | string): child is XmlNode {
    return typeof child !== 'string';
}

function elements(node: XmlNode, name?: string): XmlNode[] {
    return node.children.filter(isNode).filter(child => !name || localName(child.name) === name);
}

function findFirst(node: XmlNode, name: string): XmlNode | undefined {
    if (localName(node.name) === name) return node;
    for (const child of elements(node)) {
        const found = findFirst(child, name);
        if (found) return found;
    }
    return undefined;
}

function attr(node: XmlNode, name: string): string {
    return node.attrs[name] ?? node.attrs[`xml:${name}`] ?? '';
}

function plainText(node: XmlNode | string): string {
    if (typeof node === 'string') return node;
    return node.children.map(plainText).join(' ');
}

function normalized(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
}

function sectionTitle(section: XmlNode): string {
    const title = elements(section).find(child => localName(child.name) === 'title');
    return title ? normalized(plainText(title)) : '';
}

function sectionLabel(section: XmlNode): string {
    const label = elements(section).find(child => localName(child.name) === 'label');
    return label ? normalized(plainText(label)) : '';
}

function renderTable(table: XmlNode): string {
    return elements(table)
        .flatMap(part => (localName(part.name) === 'tr' ? [part] : elements(part, 'tr')))
        .map(row =>
            row.children
                .filter(isNode)
                .filter(cell => localName(cell.name) === 'td' || localName(cell.name) === 'th')
                .map(cell => normalized(plainText(cell)))
                .join(' | '),
        )
        .filter(Boolean)
        .join('\n');
}

function renderBlock(node: XmlNode): string {
    const name = localName(node.name);
    if (name === 'title' || name === 'label' || name === 'col' || name === 'colgroup') return '';
    if (name === 'sec' || name === 'term-sec') {
        const heading = [sectionLabel(node), sectionTitle(node)].filter(Boolean).join(' ');
        const body = node.children.filter(isNode).map(renderBlock).filter(Boolean).join('\n\n');
        return [heading, body].filter(Boolean).join('\n');
    }
    if (name === 'table-wrap') {
        const caption = elements(node, 'caption')
            .map(item => normalized(plainText(item)))
            .filter(Boolean)
            .join(' ');
        const table = elements(node, 'table').map(renderTable).filter(Boolean).join('\n');
        return [caption, table].filter(Boolean).join('\n');
    }
    if (name === 'table') return renderTable(node);
    if (name === 'list') {
        return elements(node, 'list-item')
            .map(item => `- ${normalized(plainText(item))}`)
            .filter(item => item !== '-')
            .join('\n');
    }
    if (name === 'p' || name === 'caption') return normalized(plainText(node));
    if (name === 'graphic') return '';
    if (
        name === 'code' &&
        node.children.some(child => typeof child === 'string' && child.trim().startsWith('{'))
    ) {
        return '';
    }
    return node.children
        .map(child => (typeof child === 'string' ? normalized(child) : renderBlock(child)))
        .filter(Boolean)
        .join('\n\n');
}

function collectSections(node: XmlNode, out: NisoSectionInfo[]) {
    for (const child of elements(node)) {
        if (localName(child.name) !== 'sec') continue;
        const title = sectionTitle(child);
        if (title) {
            out.push({ id: attr(child, 'id'), label: sectionLabel(child), title });
        }
        collectSections(child, out);
    }
}

function collectEmbedded(node: XmlNode, out: NisoEmbeddedRule[], seen: Set<string>) {
    for (const child of node.children) {
        if (typeof child === 'string') {
            const text = child.trim();
            if (!text.startsWith('{')) continue;
            try {
                const parsed = JSON.parse(text) as { rule?: unknown; description?: unknown };
                if (typeof parsed.rule !== 'string') continue;
                if (seen.has(parsed.rule)) continue;
                seen.add(parsed.rule);
                out.push({
                    rule: parsed.rule,
                    description: typeof parsed.description === 'string' ? parsed.description : '',
                    data: parsed,
                });
            } catch {
                continue;
            }
        } else {
            collectEmbedded(child, out, seen);
        }
    }
}

export function readNisoDocument(xml: string): NisoDocument {
    const trimmed = xml.trim();
    if (!trimmed) throw new Error('The problem description is empty.');
    const standard = findFirst(parseXml(trimmed), 'standard');
    if (!standard) {
        throw new Error(
            'This file is not a NISO STS document: the root element must be <standard>.',
        );
    }

    const title =
        elements(standard, 'front')
            .flatMap(front => elements(front))
            .flatMap(meta => elements(meta, 'title-wrap'))
            .flatMap(wrap => elements(wrap, 'full'))
            .map(node => normalized(plainText(node)))
            .find(Boolean) ?? '';

    const reference =
        elements(standard, 'front')
            .flatMap(front => elements(front))
            .flatMap(meta => elements(meta, 'std-ref'))
            .map(node => ({ type: attr(node, 'type'), text: normalized(plainText(node)) }))
            .find(item => item.type !== 'dated' && item.text)?.text ?? '';

    const language = attr(standard, 'lang');
    const front = elements(standard, 'front')[0];
    const foreword = front
        ? elements(front, 'sec')
              .filter(
                  section =>
                      attr(section, 'sec-type') === 'foreword' ||
                      sectionTitle(section) === 'Vorwort',
              )
              .map(section =>
                  section.children
                      .filter(isNode)
                      .filter(child => localName(child.name) === 'p')
                      .map(paragraph => normalized(plainText(paragraph)))
                      .join('\n\n'),
              )
              .find(Boolean) ?? ''
        : '';

    const body = elements(standard, 'body')[0];
    const sections: NisoSectionInfo[] = [];
    if (body) collectSections(body, sections);
    const scopeSection = body
        ? elements(body, 'sec').find(
              section =>
                  attr(section, 'sec-type') === 'scope' ||
                  sectionTitle(section) === 'Anwendungsbereich',
          )
        : undefined;
    const scope = scopeSection
        ? scopeSection.children
              .filter(isNode)
              .filter(child => localName(child.name) === 'p')
              .map(paragraph => normalized(plainText(paragraph)))
              .join('\n\n')
        : '';

    const embedded: NisoEmbeddedRule[] = [];
    collectEmbedded(standard, embedded, new Set());

    return { title, reference, language, foreword, scope, sections, embedded };
}

export function nisoSectionText(
    xml: string,
    query: string,
): {
    id: string;
    label: string;
    title: string;
    text: string;
    embedded: NisoEmbeddedRule[];
} {
    const standard = findFirst(parseXml(xml.trim()), 'standard');
    if (!standard)
        throw new Error(
            'This file is not a NISO STS document: the root element must be <standard>.',
        );
    const needle = query.trim().toLowerCase();
    const matches: XmlNode[] = [];
    const visit = (node: XmlNode) => {
        for (const child of elements(node)) {
            if (localName(child.name) === 'sec') {
                const id = attr(child, 'id');
                const label = sectionLabel(child);
                const title = sectionTitle(child);
                if (
                    id === query.trim() ||
                    label.toLowerCase() === needle ||
                    title.toLowerCase() === needle ||
                    (needle.length >= 3 && title.toLowerCase().includes(needle))
                ) {
                    matches.push(child);
                }
            }
            visit(child);
        }
    };
    visit(standard);

    const exact = matches.filter(section => {
        const title = sectionTitle(section).toLowerCase();
        return (
            attr(section, 'id') === query.trim() ||
            sectionLabel(section).toLowerCase() === needle ||
            title === needle
        );
    });
    const chosen = exact.length ? exact : matches;
    if (chosen.length !== 1) {
        const titles = chosen.map(section => sectionTitle(section)).filter(Boolean);
        throw new Error(
            chosen.length
                ? `Section '${query}' matches more than one title: ${titles.join('; ')}.`
                : `Section '${query}' was not found.`,
        );
    }
    const section = chosen[0];
    const embedded: NisoEmbeddedRule[] = [];
    collectEmbedded(section, embedded, new Set());
    return {
        id: attr(section, 'id'),
        label: sectionLabel(section),
        title: sectionTitle(section),
        text: renderBlock(section),
        embedded,
    };
}
