/** h('div', {class, onclick, ...}, ...children) — text is always inserted as text, never as HTML. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k === 'class' ? 'className' : k] = v;
    else e.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter(k => k != null && k !== false));
  return e;
}
export const $ = s => document.querySelector(s);
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('atlas.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('atlas.' + k, JSON.stringify(v)); } catch { /* private mode: progress lasts for this visit only */ } },
};
/** Replace the contents of a node, skipping null/false children. */
export const fill = (el, ...kids) => { el.replaceChildren(...kids.flat(3).filter(k => k != null && k !== false)); return el; };
