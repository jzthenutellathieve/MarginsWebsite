const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync(require.resolve('../public/article-views.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function page({visible = true, prerendering = false, fetchImpl} = {}) {
  const requests = [], timers = new Map(), listeners = {};
  const counter = {dataset:{articleViews:'sand-cartels-southeast-asia'}, hidden:true};
  let serial = 0;
  const on = (name, callback) => {listeners[name] = callback;};
  const document = {visibilityState:visible ? 'visible' : 'hidden', prerendering,
    querySelector:() => counter, addEventListener:on};
  const window = {addEventListener:on,
    setTimeout:(fn, ms) => {timers.set(++serial, {fn, ms}); return serial;},
    clearTimeout:id => timers.delete(id)};
  vm.runInNewContext(script, {document, window, AbortSignal, fetch:async (url, options) => {
    requests.push({url, ...JSON.parse(options.body)});
    return fetchImpl ? fetchImpl(requests.length) : {ok:true, json:async () => ({ready:true, views:requests.length,waitMs:requests.length === 1 ? 5000 : 0})};
  }});
  function tick(delay) {
    const [key, {fn, ms}] = timers.entries().next().value;
    assert.equal(ms, delay);
    timers.delete(key);
    fn();
  }
  return {requests, timers, tick, counter, document, emit:(event, value = {}) => listeners[event]?.(value)};
}

test('only a visible five-second timer requests a count, restoring history checks eligibility again', async () => {
  const p = page();
  p.emit('pageshow', {persisted:false});
  p.emit('visibilitychange');
  await flush();
  assert.deepEqual(p.requests.map(r => r.action), ['start']);
  assert.equal(p.counter.textContent, '1 view');
  p.tick(5000);
  await flush();
  assert.equal(p.counter.textContent, '2 views');
  assert.equal(p.timers.size, 0);
  p.emit('pageshow', {persisted:true});
  await flush();
  assert.deepEqual(p.requests.map(r => r.action), ['start','count','start']);
  assert.equal(p.timers.size, 0);
});

test('hiding the page cancels the timer, a fast reload cannot submit a view', async () => {
  const p = page({fetchImpl:async () => ({ok:true,json:async () => ({ready:true, views:9, waitMs:5000})})});
  await flush();
  p.document.visibilityState = 'hidden';
  p.emit('visibilitychange');
  assert.equal(p.timers.size, 0);
  p.document.visibilityState = 'visible';
  p.emit('visibilitychange');
  await flush();
  assert.equal(p.timers.size, 1);
  p.emit('pagehide');
  assert.equal(p.timers.size, 0);
  assert.deepEqual(p.requests.map(r => r.action), ['start','start']);
});

test('a late response cannot create a timer on an abandoned page', async () => {
  const p = page();
  p.emit('pagehide');
  await flush();
  assert.equal(p.timers.size, 0);
  assert.equal(p.counter.hidden, true);
});

test('hidden tabs and prerendered documents wait for a visible visit', async () => {
  const p = page({visible:false, prerendering:true});
  assert.equal(p.requests.length, 0);
  p.document.visibilityState = 'visible';
  p.emit('visibilitychange');
  assert.equal(p.requests.length, 0);
  p.document.prerendering = false;
  p.emit('prerenderingchange');
  await flush();
  assert.equal(p.requests.length, 1);
});

test('a lost response retries the same action once', async () => {
  const p = page({fetchImpl:async n => {
    if (n === 1) throw new Error('Response lost');
    return {ok:true, json:async () => ({ready:true, views:15})};
  }});
  await flush();
  assert.equal(p.timers.size, 1);
  p.tick(1000);
  await flush();
  assert.equal(p.requests.length, 2);
  assert.deepEqual(p.requests.map(r => r.action), ['start','start']);
  assert.equal(p.counter.textContent, '15 views');
});

test('unconfigured storage leaves the counter hidden and does not show a fabricated zero', async () => {
  const p = page({fetchImpl:async () => ({ok:true, json:async () => ({ready:false})})});
  await flush();
  assert.equal(p.counter.hidden, true);
  assert.equal(p.counter.textContent, undefined);
  assert.equal(p.timers.size, 0);
});
