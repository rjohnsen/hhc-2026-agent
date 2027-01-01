'use strict';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function readMapPins(doc = document) {
 return [...doc.querySelectorAll('button.hhc-map-pin')].map((node, index) => ({
  index,
  label: String(node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
  visited: node.classList.contains('is-visited') || node.classList.contains('is-current'),
  current: node.classList.contains('is-current'),
  undiscovered: node.classList.contains('is-undiscovered'),
  disabled: node.disabled === true
 }));
}

function selectPin(pins, label) {
 const matches = pins.filter(pin => pin.label === label);
 if (matches.length !== 1) return {status: 'pin-not-unique', count: matches.length};
 const pin = matches[0];
 if (!pin.visited || pin.undiscovered || pin.disabled) return {status: 'destination-locked', pin};
 return {status: 'selected', pin};
}

async function currentArea(page) {
 return page.evaluate(() => String(document.querySelector('.glr-chrome .area-name')?.textContent || '').trim().slice(0, 100));
}

async function openMap(page) {
 const badgeSection = await page.evaluate(() => location.pathname === '/badge' ? new URLSearchParams(location.search).get('section') : null);
 if (badgeSection && badgeSection !== 'map') {
  const exit = page.locator('.badge a[href="/"]').filter({hasText: /^\[Exit\]$/});
  if (await exit.count() !== 1) return {status: 'badge-exit-unavailable'};
  await exit.click({timeout: 5000});
 }
 const open = await page.evaluate(() => location.pathname === '/badge' && new URLSearchParams(location.search).get('section') === 'map');
 if (!open) {
  const link = page.locator('a.settings.profile-btn[title=Map]');
  if (await link.count() !== 1 || await link.getAttribute('href') !== '/badge?section=map')
   return {status: 'map-link-unavailable'};
  await link.click({timeout: 5000});
 }
 try {await page.locator('button.hhc-map-pin').first().waitFor({state: 'visible', timeout: 5000});}
 catch {return {status: 'map-unavailable'};}
 return {status: 'open'};
}

async function closeMap(page) {
 const open = await page.evaluate(() => location.pathname === '/badge' && new URLSearchParams(location.search).get('section') === 'map');
 if (!open) return {status: 'already-closed'};
 const exit = page.locator('.badge a[href="/"]').filter({hasText: /^\[Exit\]$/});
 if (await exit.count() !== 1) return {status: 'exit-unavailable'};
 await exit.click({timeout: 5000});
 return {status: 'closed'};
}

async function list(page, {preserveOpen = false} = {}) {
 const opened = await openMap(page);
 if (opened.status !== 'open') return opened;
 const pins = await page.evaluate(readMapPins);
 if (preserveOpen) return {status: 'map-open', pins};
 const closed = await closeMap(page);
 return {status: closed.status === 'closed' ? 'map-listed' : 'map-left-open', pins};
}

async function travel(page, target, {timeoutMs = 15000} = {}) {
 if (typeof target !== 'string' || !target.trim() || target.length > 80) throw Error('A map destination label is required');
 const from = await currentArea(page);
 if (from === target) return {status: 'already-here', from, target};
 const opened = await list(page, {preserveOpen: true});
 if (opened.status !== 'map-open') return opened;
 const picked = selectPin(opened.pins, target);
 if (picked.status !== 'selected') {await closeMap(page);return {status: picked.status, from, target, count: picked.count ?? null};}
 // The badge navigation can overlap a pin at some viewport sizes. Activate the
 // verified map control itself, after rechecking its identity and availability.
 const activated = await page.evaluate(({index, label}) => {
  const pins = [...document.querySelectorAll('button.hhc-map-pin')];
  const pin = pins[index];
  const text = node => String(node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!pin || text(pin) !== label || pins.filter(node => text(node) === label).length !== 1 ||
   pin.disabled || pin.classList.contains('is-undiscovered') ||
   !(pin.classList.contains('is-visited') || pin.classList.contains('is-current')))
   return false;
  pin.click();
  return true;
 }, {index: picked.pin.index, label: target});
 if (!activated) {await closeMap(page);return {status: 'pin-changed', from, target};}
 const action = page.locator('button').filter({hasText: /^Travel here$/});
 if (await action.count() !== 1) {await closeMap(page);return {status: 'travel-control-unavailable', from, target};}
 await action.click({timeout: 5000});
 const deadline = Date.now() + timeoutMs;
 while (Date.now() < deadline) {
  const to = await currentArea(page);
  const mapOpen = await page.evaluate(() => location.pathname === '/badge' && new URLSearchParams(location.search).get('section') === 'map');
  if (to && to !== from && !mapOpen) return {status: 'travel-verified', from, to, target};
  await sleep(150);
 }
 const observedArea = await currentArea(page);
 await closeMap(page);
 return {status: 'travel-unverified', from, target, observedArea};
}

module.exports = {readMapPins, selectPin, currentArea, openMap, closeMap, list, travel};
