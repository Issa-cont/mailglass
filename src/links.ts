import { parseFragment, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { getDomain } from "tldts";
import type { Link } from "./model.ts";

export function site(host: string) {
  return getDomain(host, { allowPrivateDomains: true }) ?? host;
}

function webAddress(raw: string) {
  try {
    const url = new URL(raw.startsWith("//") ? "https:" + raw : raw);
    if (!["https:", "http:"].includes(url.protocol)) return;
    const host = url.hostname.replace(/\.$/, "");
    if (!host || host.length > 253) return;
    return { host, protocol: url.protocol.slice(0, -1), login: !!(url.username || url.password) };
  } catch {
    return;
  }
}

function labelDomain(label: string) {
  const compact = label.trim();
  if (!compact || /\s/.test(compact)) return;
  const url = webAddress(/^(https?:)?\/\//i.test(compact) ? compact : "https://" + compact);
  if (url && (url.host.includes(".") || url.host.startsWith("["))) return url.host;
}

// Work on parse5's plain objects. No browser document, clickable links or remote images.
function walk(root: Tree.ParentNode, visit: (node: Tree.ChildNode) => void) {
  const stack = [...root.childNodes].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    visit(node);
    if ("childNodes" in node && !["script", "style", "template"].includes(node.nodeName)) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
    }
  }
}

export function extractLinks(html?: string, text?: string): Link[] {
  const links: Link[] = [];
  function add(raw: string, label?: string) {
    const url = webAddress(raw.trim());
    if (!url) return;
    if (links.length >= 200) throw new RangeError("Too many links");
    links.push({ ...url, labelHost: label ? labelDomain(label) : undefined });
  }

  if (html) {
    const tree = parseFragment(html);
    walk(tree, (node) => {
      if (!("tagName" in node) || node.tagName !== "a") return;
      const href = node.attrs.find((attr) => attr.name === "href")?.value;
      if (!href) return;
      let label = "";
      walk(node, (child) => {
        if ("value" in child) label += child.value;
      });
      add(href, label);
    });
  }
  if (text) {
    for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
      let end = match[0].length;
      while (/[.,;!?)]/.test(match[0][end - 1]!)) end--;
      add(match[0].slice(0, end));
    }
  }
  return links;
}
