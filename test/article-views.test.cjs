const test = require('node:test');
const assert = require('node:assert/strict');
const {createHandler} = require('../server/article-views.cjs');
const {createStore, snapshot} = require('../server/view-store.cjs');
const {validateImport} = require('../scripts/import-article-views.cjs');

const id = 'sand-cartels-southeast-asia';
const eventId = 'e9578f2e-7734-4445-9329-d7bf2be21c51';
const ids = new Set([id]);
function request(overrides = {}) {
  return {method:'POST', url:'/api/views', headers:{origin:'https://themarginsjournals.com',
    'content-type':'application/json', 'user-agent':'Mozilla/5.0'}, body:{id, action:'start'}, ...overrides};
}
async function call(handler, req = request()) {
  const headers = {};
  const res = {setHeader:(key, value) => {headers[key] = value;}, end:body => {res.body = JSON.parse(body);}};
  await handler(req, res);
  return {status:res.statusCode, headers, body:res.body};
}

test('opening requests a five-second wait, counting uses the receipt, replay does not extend it', async () => {
  const calls = [];
  const store = {ready:true, visit:async (...args) => {
    calls.push(args);
    return {state:['pending','accepted','counted'][calls.length-1], views:calls.length === 1 ? 12 : 13};
  }};
  const handler = createHandler({env:{VERCEL_ENV:'production'}, store, ids, now:() => 1800000000000});
  const result = await call(handler);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {ready:true, views:12, waitMs:5000});
  assert.equal(result.headers['Cache-Control'], 'no-store');
  const receipt = result.headers['Set-Cookie'];
  assert.match(receipt, /^__Secure-margins-view-sand-cartels-southeast-asia=[a-f0-9-]{36}; Max-Age=1800; Path=\/api\/views; HttpOnly; Secure; SameSite=Strict$/);
  const cookie = receipt.split(';')[0];
  const token = cookie.split('=')[1];
  assert.deepEqual(calls[0], [id, token, 'start', '2027-01-15T08:00:00.000Z']);
  const headers = {...request().headers, cookie:'other=123; ' + cookie};
  const accepted = await call(handler, request({headers, body:{id, action:'count'}}));
  assert.equal(accepted.headers['Set-Cookie'], receipt);
  assert.deepEqual(accepted.body, {ready:true, views:13, waitMs:0});
  assert.equal(calls[1][1], token);
  const reload = await call(handler, request({headers}));
  assert.equal(reload.headers['Set-Cookie'], undefined);
  assert.deepEqual(reload.body, accepted.body);
});

test('legacy page loads and requests without a matching receipt are read only', async () => {
  const store = {ready:true, read:async article => {assert.equal(article, id); return {views:12};}};
  const handler = createHandler({env:{}, store, ids});
  for (const req of [
    request({method:'GET', url:'/api/views?id='+id}), request({body:{id, eventId}}),
    request({body:{id, action:'count'}}),
    request({body:{id, action:'count'}, headers:{...request().headers, cookie:'__Secure-margins-view-other='+eventId}})
  ]) assert.deepEqual((await call(handler, req)).body, {ready:true, views:12});
});

test('article totals validate and deduplicate a read-only batch', async () => {
  const store = {ready:true, totals:async batch => {
    assert.deepEqual(batch, [id,'other']);
    return {[id]:10,other:7};
  }};
  const handler = createHandler({env:{}, store, ids:new Set([id,'other'])});
  const batch = ids => call(handler, request({method:'GET',url:'/api/views?ids='+ids.join(',')}));
  assert.deepEqual((await batch([id,'other',id])).body, {ready:true, totals:{[id]:10,other:7}});
  assert.equal((await batch([id,'unknown'])).status, 404);
  assert.equal((await batch(Array(21).fill(id))).status, 400);
});

test('unknown articles, missing origins, oversized requests and invalid event IDs cannot increment', async () => {
  const handler = createHandler({env:{}, ids, store:{ready:true, visit:() => {throw new Error('Must not increment');}}});
  for (const [req, status] of [
    [request({method:'DELETE'}), 405],
    [request({headers:{}}), 403],
    [request({headers:{origin:'https://unrelated.example', 'content-type':'application/json'}}), 403],
    [request({headers:{origin:'https://themarginsjournals.com', 'content-type':'text/plain'}}), 415],
    [request({body:{id:'unknown', eventId}}), 400],
    [request({body:{id, eventId:'not-an-id'}}), 400],
    [request({body:'x'.repeat(513)}), 400],
    [request({body:'{broken'}), 400],
    [request({method:'GET', url:'/api/views?id=unknown'}), 404]
  ]) assert.equal((await call(handler, req)).status, status);
});

test('missing configuration, previews, crawlers and prefetches produce no count', async () => {
  let increments = 0;
  const store = {ready:true, visit:() => {increments++;}};
  for (const options of [{env:{}, store:{...store, ready:false}}, {env:{VERCEL_ENV:'preview'}, store}]) {
    const handler = createHandler({...options, ids});
    assert.deepEqual((await call(handler)).body, {ready:false});
    assert.deepEqual((await call(handler, request({method:'GET'}))).body, {ready:false});
  }
  const handler = createHandler({env:{}, store, ids});
  for (const headers of [{'user-agent':'Googlebot'}, {'sec-purpose':'prefetch;prerender'}]) {
    assert.deepEqual((await call(handler, request({headers:{...request().headers, ...headers}}))).body, {ready:false});
  }
  assert.equal(increments, 0);
});

test('a database outage is not reported as a zero count or exposed as a provider error', async () => {
  const fail = async () => {throw new Error('private provider details');};
  const handler = createHandler({env:{}, ids, store:{ready:true, read:fail, visit:fail}});
  for (const req of [request(), request({method:'GET', url:`/api/views?id=${id}`})]) {
    const result = await call(handler, req);
    assert.equal(result.status, 503);
    assert.deepEqual(result.body, {error:'Views are temporarily unavailable'});
  }
});

test('Redis commands use private authorization, stable keys and an atomic increment', async () => {
  const calls = [];
  const store = createStore({env:{KV_REST_API_URL:'https://test.example/', KV_REST_API_TOKEN:'test-only-token'},
    fetchImpl:async (url, options) => {
      calls.push([url, options]);
      const values = ['2','10','2026-09-08T00:00:00.000Z','2026-09-07T23:59:00.000Z'];
      const command = JSON.parse(options.body);
      if (url.endsWith('/pipeline')) return {ok:true, json:async () => [{result:values}]};
      return {ok:true, json:async () => ({result:command[0] === 'EVAL' ? [values, 'accepted'] : values})};
    }});
  assert.equal((await store.visit(id, eventId, 'count', '2026-09-08T00:00:00.000Z')).views, 12);
  const [url, options] = calls[0];
  assert.equal(url, 'https://test.example');
  assert.equal(options.headers.Authorization, 'Bearer test-only-token');
  const command = JSON.parse(options.body);
  assert.equal(command[0], 'EVAL');
  assert.equal(command[2], 2);
  assert.equal(command[3], `margins:article-views:{${id}}`);
  assert.equal(command[4], `margins:article-views:{${id}}:visit:${eventId}`);
  assert.deepEqual(command.slice(5), ['count','2026-09-08T00:00:00.000Z',1800,5000]);
  assert.equal((await store.read(id)).views, 12);
  assert.deepEqual(await store.totals([id]), {[id]:12});
  assert.equal(calls[2][0], 'https://test.example/pipeline');
  assert.equal(JSON.parse(calls[2][1].body)[0][0], 'HMGET');
  assert.equal(JSON.parse(calls[1][1].body)[0], 'HMGET');
  assert.deepEqual(snapshot([null, null, null, null]), {
    views:0, recordedViews:0, historicalViews:0, trackedSince:null, historicalThrough:null
  });
  assert.throws(() => snapshot(['not-a-count', null, null, null]));
});

test('historical imports need documented past totals for a known article', () => {
  const entry = {id, views:123, through:'2026-09-07T00:00:00Z', source:'Analytics export through September 7'};
  const now = Date.parse('2026-09-08T00:00:00Z');
  assert.equal(validateImport([entry], ids, now)[0].through, '2026-09-07T00:00:00.000Z');
  for (const entries of [[{...entry, views:-1}], [{...entry, views:1.5}], [{...entry, source:''}],
    [{...entry, through:'2099-01-01'}], [{...entry, id:'unknown'}], [entry, entry]]) {
    assert.throws(() => validateImport(entries, ids, now));
  }
});
