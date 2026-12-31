// Offline tests: no database and no Clarifai account needed. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import handleRegister from '../controllers/register.js';
import handleProfile from '../controllers/profile.js';

const fakeRes = () => {
    const res = { statusCode: 200, body: undefined };
    res.done = new Promise(resolve => {
        res.status = code => { res.statusCode = code; return res; };
        res.json = body => { res.body = body; resolve(res); return res; };
    });
    return res;
};

const user = { id: 1, name: 'A', email: 'a@x.com', entries: '0' };
const bcrypt = { hashSync: () => 'hash' };

// Just enough of knex's transaction for register: both inserts work, then the
// commit either works or fails.
const fakeDb = ({ commitFails }) => ({
    transaction: async work => {
        const insertLogin = { into: () => insertLogin, returning: async () => [{ email: user.email }] };
        const insertUser = { returning: () => insertUser, insert: async () => [user] };
        const trx = () => insertUser;
        trx.insert = () => insertLogin;
        const result = await new Promise((resolve, reject) => {
            trx.commit = resolve;
            trx.rollback = reject;
            const returned = work(trx);
            if (returned && returned.then) returned.then(resolve, reject);
        });
        if (commitFails) throw new Error('commit failed');
        return result;
    }
});

const registerReq = { body: { email: user.email, name: user.name, password: 'p' } };

test('register sends the new user back', async () => {
    const res = fakeRes();
    handleRegister(registerReq, res, fakeDb({ commitFails: false }), bcrypt);
    await res.done;
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, user);
});

test('register reports an error when the commit fails', async () => {
    const res = fakeRes();
    handleRegister(registerReq, res, fakeDb({ commitFails: true }), bcrypt);
    await res.done;
    assert.equal(res.statusCode, 400);
    assert.equal(res.body, 'Unable to register');
});

test('profile does not ask the database for the email', async () => {
    let columns;
    const db = { select: (...c) => { columns = c.flat(); return { from: () => ({ where: async () => [{ id: 1 }] }) }; } };
    const res = fakeRes();
    handleProfile({ params: { id: '1' } }, res, db);
    await res.done;
    assert.deepEqual(columns, ['id', 'name', 'entries', 'joined']);
});

test('package.json marks the project as ES modules', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
    assert.equal(pkg.type, 'module');
});

const imageUrl = async (body, { pat = 'test-key', fetch } = {}) => {
    const { default: handleImageUrl } = await import('../controllers/imageUrl.js');
    const res = fakeRes();
    handleImageUrl({ body }, res, pat, fetch);
    await res.done;
    return res;
};

test('imageurl sends the key and the picture to Clarifai and returns its answer', async () => {
    let call;
    const answer = { status: { code: 10000 }, outputs: [{ data: { regions: [] } }] };
    const res = await imageUrl({ imageUrl: 'https://x/y.jpg' }, {
        fetch: async (url, options) => { call = { url, options }; return { ok: true, json: async () => answer }; }
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, answer);
    assert.match(call.url, /^https:\/\/api\.clarifai\.com\//);
    assert.equal(call.options.headers.Authorization, 'Key test-key');
    assert.equal(JSON.parse(call.options.body).inputs[0].data.image.url, 'https://x/y.jpg');
});

test('imageurl reports Clarifai errors and network errors as 400', async () => {
    const refused = await imageUrl({ imageUrl: 'https://x/y.jpg' }, { fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
    assert.equal(refused.statusCode, 400);
    const failed = await imageUrl({ imageUrl: 'https://x/y.jpg' }, { fetch: async () => ({ ok: true, json: async () => ({ status: { code: 10020 } }) }) });
    assert.equal(failed.statusCode, 400);
    const offline = await imageUrl({ imageUrl: 'https://x/y.jpg' }, { fetch: async () => { throw new Error('offline'); } });
    assert.equal(offline.statusCode, 400);
});

test('imageurl refuses a missing url or a missing key without calling Clarifai', async () => {
    const fetch = () => assert.fail('Clarifai was called');
    assert.equal((await imageUrl({}, { fetch })).statusCode, 400);
    assert.equal((await imageUrl({ imageUrl: { a: 1 } }, { fetch })).statusCode, 400);
    assert.equal((await imageUrl({ imageUrl: 'https://x/y.jpg' }, { pat: '', fetch })).statusCode, 500);
});
