const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  class Element {
    constructor() {
      this.hidden = false;
      this.attributes = {};
      this.dataset = {};
      this.textContent = '';
    }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    set src(value) { this.setAttribute('src', value); }
    set href(value) { this.setAttribute('href', value); }
  }
  const ids = [
    'estimator-content', 'inline-booking-section', 'inline-booking-panel',
    'inline-booking-notice', 'inline-booking-scheduler', 'inline-booking-link', 'acuity-setup-notice'
  ];
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  elements['acuity-setup-notice'].textContent = 'Booking unavailable';
  const link = new Element();
  link.setAttribute('href', '#estimator');
  link.textContent = 'Price Estimator';
  const document = {
    getElementById: id => elements[id],
    querySelectorAll: () => [link]
  };
  const cmsData = { estimator: { enabled: false } };
  const context = vm.createContext({ document, cmsData, URL });
  const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = source.indexOf('        let acuityBaseUrl =');
  const end = source.indexOf('        function openBookingModal(', start);
  assert.ok(start !== -1 && end !== -1);
  vm.runInContext(source.slice(start, end), context);
  vm.runInContext("acuityBaseUrl = 'https://example.as.me/?owner=12'", context);
  return { context, elements, cmsData, link };
}

test('disabled estimator shows the general Acuity scheduling page', () => {
  const { context, elements, link } = setup();
  vm.runInContext('renderInlineBooking(); updateEstimatorLinks()', context);
  assert.equal(elements['estimator-content'].hidden, true);
  assert.equal(elements['inline-booking-section'].hidden, false);
  assert.equal(elements['inline-booking-panel'].hidden, false);
  assert.equal(link.textContent, 'Book an Appointment');
  assert.equal(elements['inline-booking-scheduler'].getAttribute('src'), 'https://example.as.me/?owner=12');
  assert.equal(elements['inline-booking-link'].getAttribute('href'), 'https://example.as.me/?owner=12');
});

test('switching modes restores links and handles unavailable booking', () => {
  const { context, elements, cmsData, link } = setup();
  vm.runInContext('renderInlineBooking(); updateEstimatorLinks()', context);
  cmsData.estimator.enabled = true;
  vm.runInContext('renderInlineBooking(); updateEstimatorLinks()', context);
  assert.equal(elements['inline-booking-section'].hidden, true);
  assert.equal(elements['estimator-content'].hidden, false);
  assert.equal(elements['inline-booking-scheduler'].getAttribute('src'), null);
  assert.equal(link.textContent, 'Price Estimator');

  cmsData.estimator.enabled = false;
  vm.runInContext("acuityBaseUrl = ''; renderInlineBooking()", context);
  assert.equal(elements['inline-booking-panel'].hidden, true);
  assert.equal(elements['inline-booking-notice'].textContent, 'Booking unavailable');
});
