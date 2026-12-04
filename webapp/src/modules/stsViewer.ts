/** Renders a NISO STS document with the NIST XSLT Blender STS Viewer stylesheets. */

const XSLT_NS = 'http://www.w3.org/1999/XSL/Transform';

interface XsltWindow extends Window {
    xsltPolyfillReady?: () => Promise<unknown>;
}

let flattenedStylesheet: Promise<string> | null = null;

/** Imported templates must lose to the importing stylesheet even when their pattern is more specific. */
const IMPORT_PRIORITY_GAP = 1000;

function stylesheetUrl(path: string): string {
    const base = new URL(import.meta.env.BASE_URL || '/', window.location.origin);
    return new URL(path, base).href;
}

function parserError(doc: Document): string | null {
    const error = doc.querySelector('parsererror');
    return error?.textContent?.trim() || null;
}

function stripDoctype(xml: string): string {
    const start = xml.search(/<!DOCTYPE/i);
    if (start < 0) return xml;
    let quote = '';
    let brackets = 0;
    for (let index = start + '<!DOCTYPE'.length; index < xml.length; index++) {
        const char = xml[index];
        if (quote) {
            if (char === quote) quote = '';
            continue;
        }
        if (char === '"' || char === "'") {
            quote = char;
            continue;
        }
        if (char === '[') {
            brackets++;
            continue;
        }
        if (char === ']') {
            brackets = Math.max(0, brackets - 1);
            continue;
        }
        if (char === '>' && brackets === 0) return xml.slice(0, start) + xml.slice(index + 1);
    }
    return xml;
}

function usesNativeXslt(): boolean {
    return (
        typeof XSLTProcessor === 'function' &&
        Function.prototype.toString.call(XSLTProcessor).includes('[native code]')
    );
}

function loadXmlDocument(url: string): Promise<XMLDocument> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', url);
        request.overrideMimeType('application/xml');
        request.responseType = 'document';
        request.onload = () => {
            const doc = request.responseXML;
            if (!doc) {
                reject(new Error(`Could not parse ${url}.`));
                return;
            }
            const error = parserError(doc);
            if (error) reject(new Error(error));
            else resolve(doc);
        };
        request.onerror = () => reject(new Error(`Could not load ${url}.`));
        request.send();
    });
}

async function fetchXml(url: string): Promise<XMLDocument> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url} (${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'application/xml');
    const error = parserError(doc);
    if (error) throw new Error(error);
    return doc;
}

function splitUnion(match: string): string[] {
    const parts: string[] = [];
    let current = '';
    let quote = '';
    let depth = 0;
    for (const char of match) {
        if (quote) {
            current += char;
            if (char === quote) quote = '';
            continue;
        }
        if (char === '"' || char === "'") {
            quote = char;
            current += char;
            continue;
        }
        if (char === '(' || char === '[') {
            depth++;
            current += char;
            continue;
        }
        if (char === ')' || char === ']') {
            depth = Math.max(0, depth - 1);
            current += char;
            continue;
        }
        if (char === '|' && depth === 0) {
            parts.push(current.trim());
            current = '';
            continue;
        }
        current += char;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

/** Default XSLT 1.0 priority for one alternative of a match pattern. */
function defaultPriority(pattern: string): number {
    const trimmed = pattern.trim().replace(/^(child::|attribute::)/, '');
    const nodeTest = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
    if (/^processing-instruction\(('|").*?\1\)$/.test(nodeTest)) return 0;
    if (/^([A-Za-z_][\w.-]*:)?[A-Za-z_][\w.-]*$/.test(nodeTest)) return 0;
    if (/^[A-Za-z_][\w.-]*:\*$/.test(nodeTest)) return -0.25;
    if (/^(\*|node\(\)|text\(\)|comment\(\)|processing-instruction\(\))$/.test(nodeTest))
        return -0.5;
    return 0.5;
}

function lowerImportedPriority(template: Element, levels: number) {
    const explicit = template.getAttribute('priority');
    const shift = levels * IMPORT_PRIORITY_GAP;
    if (explicit !== null && explicit.trim() !== '') {
        const value = Number(explicit);
        if (Number.isFinite(value)) template.setAttribute('priority', String(value - shift));
        return;
    }
    const alternatives = splitUnion(template.getAttribute('match') ?? '');
    if (alternatives.length === 0) return;
    alternatives.forEach((alternative, index) => {
        const copy = index === 0 ? template : (template.cloneNode(true) as Element);
        if (index > 0) template.after(copy);
        copy.setAttribute('match', alternative);
        copy.setAttribute('priority', String(defaultPriority(alternative) - shift));
    });
}

function copyNamespaceDeclarations(from: Element, to: Element) {
    for (const attr of [...from.attributes]) {
        if (
            (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) &&
            !to.hasAttribute(attr.name)
        ) {
            to.setAttribute(attr.name, attr.value);
        }
    }
}

/**
 * Inlines xsl:import and xsl:include. The polyfill cannot fetch them during importStylesheet.
 * Imported templates are given a lower priority so they still lose to the importing stylesheet.
 */
async function flattenStylesheet(
    url: string,
    importLevels = 0,
    seen = new Set<string>(),
): Promise<XMLDocument> {
    if (seen.has(url)) throw new Error(`Stylesheet import cycle at ${url}.`);
    seen.add(url);
    const doc = await fetchXml(url);
    if (importLevels > 0) {
        for (const template of [...doc.getElementsByTagNameNS(XSLT_NS, 'template')]) {
            if (template.hasAttribute('match')) lowerImportedPriority(template, importLevels);
        }
    }
    const links = [...doc.documentElement.children].filter(
        (child): child is Element =>
            child instanceof Element &&
            child.namespaceURI === XSLT_NS &&
            (child.localName === 'import' || child.localName === 'include'),
    );
    for (const link of links) {
        const href = link.getAttribute('href');
        if (!href) {
            link.remove();
            continue;
        }
        const imported = await flattenStylesheet(
            new URL(href, url).href,
            link.localName === 'import' ? importLevels + 1 : importLevels,
            seen,
        );
        copyNamespaceDeclarations(imported.documentElement, doc.documentElement);
        for (const child of [...imported.documentElement.children]) {
            link.before(doc.importNode(child, true));
        }
        link.remove();
    }
    return doc;
}

function loadFlattenedStylesheet(): Promise<string> {
    if (!flattenedStylesheet) {
        flattenedStylesheet = flattenStylesheet(stylesheetUrl('sts-viewer/sts-view10.xsl'))
            .then(doc => new XMLSerializer().serializeToString(doc))
            .catch(error => {
                flattenedStylesheet = null;
                throw error;
            });
    }
    return flattenedStylesheet;
}

async function loadStylesheet(): Promise<XMLDocument> {
    if (usesNativeXslt()) return loadXmlDocument(stylesheetUrl('sts-viewer/sts-view10.xsl'));
    const doc = new DOMParser().parseFromString(await loadFlattenedStylesheet(), 'application/xml');
    const error = parserError(doc);
    if (error) throw new Error(error);
    return doc;
}

/**
 * Returns a complete HTML document. The caller shows it in an iframe so the
 * STS stylesheet does not restyle the rest of the application.
 */
export async function renderStsHtml(xml: string): Promise<string> {
    const host = window as XsltWindow;
    if (typeof host.xsltPolyfillReady === 'function') await host.xsltPolyfillReady();
    if (typeof XSLTProcessor === 'undefined') {
        throw new Error('This browser has no XSLT processor, and the polyfill did not install.');
    }

    const source = new DOMParser().parseFromString(stripDoctype(xml), 'application/xml');
    const sourceError = parserError(source);
    if (sourceError) throw new Error(sourceError);

    const processor = new XSLTProcessor();
    processor.importStylesheet(await loadStylesheet());
    const result = processor.transformToDocument(source);
    const root = result?.documentElement;
    if (!root || root.localName === 'parsererror') {
        throw new Error(root?.textContent?.trim() || 'The STS stylesheet produced no output.');
    }

    const styleHref = stylesheetUrl('sts-viewer/sts-html.css');
    const markup = new XMLSerializer().serializeToString(root);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${styleHref}"></head><body><div id="displaySTS">${markup}</div></body></html>`;
}
