const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const templates = {};
  const listeners = {};
  const timers = new Map();
  let nextTimer = 0;
  const window = {
    CMS: {
      registerPreviewStyle() {},
      registerPreviewTemplate(name, template) { templates[name] = template; }
    },
    createClass: spec => spec,
    h() {},
    location: { origin: 'http://localhost:8000' },
    addEventListener(type, handler) { listeners[type] = handler; },
    removeEventListener(type, handler) {
      if (listeners[type] === handler) delete listeners[type];
    }
  };
  const context = {
    window, console, Set, Promise, JSON, Object, Array,
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    fetch: async url => ({ ok: true, json: async () => ({ saved: url }) })
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'admin', 'preview.js'), 'utf8'), context);

  function instance(name, draft) {
    const component = { props: {
      entry: { get: () => ({ toJS: () => draft }) },
      getAsset: image => ({ toString: () => `blob:http://localhost:8000/${image}` })
    } };
    for (const [key, value] of Object.entries(templates[name])) {
      component[key] = typeof value === 'function' ? value.bind(component) : value;
    }
    component.state = component.getInitialState();
    component.setState = update => Object.assign(component.state, update);
    return component;
  }
  return { templates, listeners, timers, instance };
}

test('registers every file editor and overlays its draft on the full site', async () => {
  const { templates, listeners, instance } = setup();
  const entries = {
    hero: 'hero', general: 'settings', footer: 'footer', services_list: 'services',
    calculator_rules: 'estimator', gallery_list: 'gallery', reviews_list: 'reviews', about_content: 'about'
  };
  assert.deepEqual(Object.keys(templates).sort(), Object.keys(entries).sort());

  for (const [name, contentName] of Object.entries(entries)) {
    const draft = { title: `draft ${name}`, nested: [{ image: 'new-image.png' }] };
    const component = instance(name, draft);
    let message;
    const frameWindow = { postMessage: (data, origin) => { message = { data, origin }; } };
    component.frame = { contentWindow: frameWindow };
    component.componentDidMount();
    await new Promise(resolve => setImmediate(resolve));
    listeners.message({ source: frameWindow, origin: 'http://localhost:8000', data: { type: 'cms-site-preview-ready' } });
    assert.equal(message.origin, 'http://localhost:8000');
    assert.equal(message.data.content[contentName].title, draft.title);
    assert.equal(message.data.content[contentName].nested[0].image, 'blob:http://localhost:8000/new-image.png');
    assert.equal(Object.keys(message.data.content).length, 8);
    component.componentWillUnmount();
  }
});

test('debounces draft changes, preserves scroll, and ignores unrelated messages', async () => {
  const { listeners, timers, instance } = setup();
  const draft = { title: 'original' };
  const component = instance('hero', draft);
  let messages = 0;
  const frameWindow = { scrollY: 123, postMessage: () => { messages++; } };
  component.frame = { contentWindow: frameWindow };
  component.componentDidMount();
  await new Promise(resolve => setImmediate(resolve));

  listeners.message({ source: {}, origin: 'http://localhost:8000', data: { type: 'cms-site-preview-ready' } });
  listeners.message({ source: frameWindow, origin: 'https://other.example', data: { type: 'cms-site-preview-ready' } });
  assert.equal(messages, 0);

  draft.title = 'first edit';
  component.componentDidUpdate();
  draft.title = 'second edit';
  component.componentDidUpdate();
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  assert.equal(component.scrollY, 123);
  assert.match(component.frame.src, /^\/\?cmsPreview=1&revision=/);
  listeners.message({
    source: frameWindow, origin: 'http://localhost:8000',
    data: { type: 'cms-site-preview-error', message: 'Rendering failed' }
  });
  assert.equal(component.state.error, 'Rendering failed');
  component.componentWillUnmount();
  assert.equal(timers.size, 0);
  assert.equal(listeners.message, undefined);
});
