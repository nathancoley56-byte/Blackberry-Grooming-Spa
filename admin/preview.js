(function () {
  const cms = window.CMS;
  const createClass = window.createClass;
  const h = window.h;

  if (!cms || !createClass || !h) {
    throw new Error('Decap CMS preview APIs are unavailable.');
  }

  cms.registerPreviewStyle('/admin/preview.css');

  const entries = {
    hero: { content: 'hero', section: 'hero-section' },
    general: { content: 'settings', section: 'hero-section' },
    footer: { content: 'footer', section: 'site-footer' },
    services_list: { content: 'services', section: 'services' },
    calculator_rules: { content: 'estimator', section: 'estimator' },
    gallery_list: { content: 'gallery', section: 'gallery' },
    reviews_list: { content: 'reviews', section: 'reviews' },
    about_content: { content: 'about', section: 'about' }
  };
  const contentNames = ['settings', 'services', 'estimator', 'gallery', 'reviews', 'about', 'hero', 'footer'];
  const imageFields = new Set(['image', 'logo_image', 'image_before', 'image_after', 'image_1', 'image_2']);

  function resolveImages(data, getAsset, key) {
    if (typeof data === 'string' && data && imageFields.has(key)) {
      const asset = getAsset(data);
      return asset ? asset.toString() : data;
    }
    if (Array.isArray(data)) return data.map(item => resolveImages(item, getAsset));
    if (data && typeof data === 'object') {
      return Object.fromEntries(Object.entries(data).map(([field, value]) =>
        [field, resolveImages(value, getAsset, field)]));
    }
    return data;
  }

  async function loadContent() {
    const files = await Promise.all(contentNames.map(async name => {
      const response = await fetch(`/content/${name}.json`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`content/${name}.json: HTTP ${response.status}`);
      return [name, await response.json()];
    }));
    return Object.fromEntries(files);
  }

  Object.entries(entries).forEach(([entryName, entry]) => {
    const Preview = createClass({
      getInitialState: function () {
        return { content: null, error: null };
      },
      componentDidMount: function () {
        this.mounted = true;
        this.lastDraft = this.draftSnapshot();
        window.addEventListener('message', this.onPreviewReady);
        loadContent().then(content => {
          if (this.mounted) this.setState({ content });
        }).catch(error => {
          console.error('CMS preview could not load site content.', error);
          if (this.mounted) this.setState({ error: error.message });
        });
      },
      componentDidUpdate: function () {
        const draft = this.draftSnapshot();
        if (draft === this.lastDraft) return;
        this.lastDraft = draft;
        clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => {
          if (!this.frame) return;
          this.scrollY = this.frame.contentWindow.scrollY;
          this.frame.src = `/?cmsPreview=1&revision=${Date.now()}`;
        }, 300);
      },
      componentWillUnmount: function () {
        this.mounted = false;
        clearTimeout(this.reloadTimer);
        window.removeEventListener('message', this.onPreviewReady);
      },
      draftSnapshot: function () {
        const data = this.props.entry && this.props.entry.get('data');
        return JSON.stringify(data ? data.toJS() : {});
      },
      onPreviewReady: function (event) {
        if (!this.frame || event.source !== this.frame.contentWindow ||
            event.origin !== window.location.origin || !event.data) return;
        if (event.data.type === 'cms-site-preview-error') {
          this.setState({ error: event.data.message });
          return;
        }
        if (event.data.type !== 'cms-site-preview-ready' || !this.state.content) return;
        try {
          const draft = resolveImages(JSON.parse(this.draftSnapshot()), this.props.getAsset);
          this.frame.contentWindow.postMessage({
            type: 'cms-site-preview',
            content: { ...this.state.content, [entry.content]: draft },
            section: entry.section,
            scrollY: this.scrollY
          }, window.location.origin);
        } catch (error) {
          console.error('CMS preview could not apply the current draft.', error);
          this.setState({ error: error.message });
        }
      },
      render: function () {
        if (this.state.error) {
          return h('div', { className: 'preview-status', role: 'alert' },
            `Live preview unavailable: ${this.state.error}`);
        }
        if (!this.state.content) return h('div', { className: 'preview-status' }, 'Loading live preview...');
        return h('iframe', {
          className: 'site-preview-frame',
          title: 'Live site preview',
          src: '/?cmsPreview=1',
          ref: frame => { this.frame = frame; }
        });
      }
    });
    cms.registerPreviewTemplate(entryName, Preview);
  });
})();
