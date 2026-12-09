const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('services visibility follows the toggle and hides links without removing content', () => {
  const section = { hidden: false };
  const links = [{ hidden: false }, { hidden: false }, { hidden: false }];
  const reviewsSection = { hidden: false };
  const reviewsLinks = [{ hidden: false }, { hidden: false }];
  const cmsData = { servicesEnabled: true, reviewsEnabled: true };
  const document = {
    getElementById: id => (id === 'reviews' ? reviewsSection : section),
    querySelectorAll: selector => {
      assert.ok(['a[href="#services"]', 'a[href="#reviews"]'].includes(selector));
      return selector === 'a[href="#reviews"]' ? reviewsLinks : links;
    }
  };
  const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = source.indexOf('        function updateServicesVisibility()');
  const end = source.indexOf('        function renderServices(', start);
  assert.ok(start !== -1 && end !== -1);
  const context = vm.createContext({ document, cmsData });
  vm.runInContext(source.slice(start, end), context);
  for (const [enabled, hidden] of [[true, false], [false, true], [undefined, false], [true, false]]) {
    cmsData.servicesEnabled = enabled;
    vm.runInContext('updateServicesVisibility()', context);
    assert.equal(section.hidden, hidden);
    assert.ok(links.every(link => link.hidden === hidden));
    cmsData.reviewsEnabled = enabled;
    vm.runInContext('updateServicesVisibility()', context);
    assert.equal(reviewsSection.hidden, hidden);
    assert.ok(reviewsLinks.every(link => link.hidden === hidden));
  }
});
