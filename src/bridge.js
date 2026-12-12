'use strict';
// Talks to Reactio Draw running in an iframe (?embed): {reactio:1,id,op,args} out, {reactio:1,id,ok,result|error} back,
// {reactio:1,event:'ready'|'change'|…} as events. Only messages from that iframe's window are read.

class ReactioBridge {
  /**
   * @param {Window} host the window that holds the iframe (listens for messages)
   * @param {() => Window|null} frame the iframe's contentWindow
   * @param {{ onEvent?: (name: string) => void, timeout?: number, loaded?: Promise<unknown> }} opts  loaded: resolves when
   *   the iframe's page has been read to its end (its load event); commands wait for it as well as for 'ready'
   */
  constructor(host, frame, opts = {}) {
    this.host = host; this.frame = frame; this.opts = opts;
    this.n = 0; this.wait = new Map(); this.ready = false; this.readyWaiters = [];
    this.listener = (e) => this.receive(e);
    host.addEventListener('message', this.listener);
  }

  receive(e) {
    const d = e && e.data;
    if (!d || typeof d !== 'object' || d.reactio !== 1) return;
    const w = this.frame(); if (!w || e.source !== w) return;
    if (d.event) {
      if (d.event === 'ready') { this.ready = true; this.readyWaiters.splice(0).forEach((f) => f()); }
      if (this.opts.onEvent) this.opts.onEvent(d.event);
      return;
    }
    const p = d.id && this.wait.get(d.id); if (!p) return;
    this.wait.delete(d.id); window.clearTimeout(p.timer);
    if (d.ok) p.resolve(d.result); else p.reject(new Error(d.error || 'Reactio Draw error'));
  }

  whenReady() {
    const ready = this.ready ? Promise.resolve() : new Promise((r) => this.readyWaiters.push(r));
    // Reactio Draw says 'ready' before the end of its page is read, where OpenChemLib (stereo in SMILES and InChI) sits;
    // a drawing set before that loses its stereo for the session, so commands also wait for the page's load event
    return this.opts.loaded ? Promise.all([ready, this.opts.loaded]).then(() => undefined) : ready;
  }

  async call(op, args = {}) {
    await this.whenReady();
    const w = this.frame(); if (!w) throw new Error('Reactio Draw is not open');
    const id = `o${++this.n}`;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => { this.wait.delete(id); reject(new Error(`Reactio Draw did not answer (${op})`)); }, this.opts.timeout || 20000);
      this.wait.set(id, { resolve, reject, timer });
      w.postMessage({ reactio: 1, id, op, args }, '*');
    });
  }

  dispose() {
    this.host.removeEventListener('message', this.listener);
    for (const p of this.wait.values()) { window.clearTimeout(p.timer); p.reject(new Error('Reactio Draw closed')); }
    this.wait.clear();
  }
}

// CDXML that ChemDraw reads and Reactio Draw reads back in full: the Reactio document rides in a comment before
// </CDXML> (the same marker Reactio Draw writes itself).
function withReactioData(cdxml, json) {
  const b64 = Buffer.from(String(json), 'utf8').toString('base64');
  return String(cdxml).replace(/<!--rd:[A-Za-z0-9+/=]+-->/g, '').replace(/<\/CDXML>\s*$/, `<!--rd:${b64}--></CDXML>\n`);
}

/** Reactio document stored in a CDXML file (JSON text), or null */
function reactioDataOf(cdxml) {
  const m = String(cdxml).match(/<!--rd:([A-Za-z0-9+/=]+)-->/);
  if (!m) return null;
  try { const j = Buffer.from(m[1], 'base64').toString('utf8'); JSON.parse(j); return j; } catch { return null; }
}

// SVG picture that stays editable: the Reactio document in <metadata id="reactio-draw"> (ignored by every viewer)
const SVG_META_RE = /<metadata id="reactio-draw">([A-Za-z0-9+/=]+)<\/metadata>/;
function svgWithReactioData(svg, json) {
  const b64 = Buffer.from(String(json), 'utf8').toString('base64');
  const clean = String(svg).replace(new RegExp(SVG_META_RE.source, 'g'), '');
  return clean.replace(/<svg\b[^>]*>/, (m) => `${m}<metadata id="reactio-draw">${b64}</metadata>`);
}
function svgReactioData(svg) {
  const m = String(svg).match(SVG_META_RE);
  if (!m) return null;
  try { const j = Buffer.from(m[1], 'base64').toString('utf8'); JSON.parse(j); return j; } catch { return null; }
}

module.exports = { ReactioBridge, withReactioData, reactioDataOf, svgWithReactioData, svgReactioData };
