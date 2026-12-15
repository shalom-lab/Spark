// Run from the repository root with Node, Playwright and Chrome.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const server = http.createServer((req, res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    if (file === 'snippets.json') return res.end(fs.readFileSync(file));
    if (!/^(vendor\/)?[\w.-]+\.(html|js|css|svg)$/.test(file) || !fs.existsSync(file)) {
        return res.writeHead(404).end();
    }
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    res.writeHead(200, {'Content-Type': mime[path.extname(file)]});
    fs.createReadStream(file).pipe(res);
});

async function test(browser) {
    const url = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [], calls = [];
    let status = 200, file = null, version = 0, hold, lostResponse = false;
    page.setDefaultTimeout(3500);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
        if (msg.type() === 'error' && !msg.location().url.startsWith('https://api.github.com/')) errors.push(msg.text());
    });
    await page.route('**/*', async route => {
        const req = route.request();
        if (req.url().startsWith(url + '/')) return route.continue();
        assert.ok(req.url().startsWith('https://api.github.com/repos/owner/data'));
        calls.push(req.method());
        if (status !== 200) return route.fulfill({status, json: {}});
        if (!req.url().includes('/contents/')) return route.fulfill({json: {name: 'data'}});
        if (req.method() === 'GET') {
            if (file === null) return route.fulfill({status: 404, json: {}});
            return route.fulfill({json: {sha: String(version), content: Buffer.from(file).toString('base64')}});
        }
        assert.equal(req.method(), 'PUT');
        if (hold) await hold;
        const body = req.postDataJSON();
        assert.equal(body.sha, file === null ? undefined : String(version));
        file = Buffer.from(body.content, 'base64').toString();
        version++;
        if (lostResponse) return route.fulfill({status: 500, json: {}});
        await route.fulfill({json: {content: {sha: String(version)}}});
    });
    const el = selector => page.locator(selector).first();
    const click = selector => el(selector).click();
    const fill = (selector, text) => el(selector).fill(text);
    const text = selector => el(selector).innerText();
    async function cards(n) {
        await page.waitForFunction(n => document.querySelectorAll('article').length === n, n);
    }
    async function closed() { await el('dialog').waitFor({state: 'hidden'}); }
    async function synced() {
        await el('.sync-status').waitFor({state: 'detached'});
        assert.match(await text('.toast'), /已同步到 GitHub/);
    }
    await page.goto(url);
    await cards(JSON.parse(fs.readFileSync('snippets.json', 'utf8')).length);
    assert.equal(await page.locator('.star,.add,.actions button:not(.copy)').count(), 0);
    await click('.summary');
    assert.equal(await page.locator('dialog footer').count(), 0);
    await page.keyboard.press('Escape');
    await click('.source');
    await click('.switch-library');
    await closed();
    console.log('PASS read-only site preview and switch to local library');
    await cards(9);
    assert.equal(calls.length, 0);
    const actionsOpacity = opacity => page.waitForFunction(value =>
        getComputedStyle(document.querySelector('.actions')).opacity === value, opacity);
    await page.mouse.move(0, 0);
    await actionsOpacity('0');
    await el('.star').hover();
    await actionsOpacity('1');
    assert.equal(await el('.star').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await page.locator('.summary small').count(), 0);
    await page.mouse.move(0, 0);
    await actionsOpacity('0');
    await el('.preview').focus();
    await page.keyboard.press('Tab');
    await actionsOpacity('1');
    console.log('PASS card actions on hover and keyboard focus, transparent star, no header line count');
    await page.keyboard.press('/');
    assert.equal(await el('.search input').evaluate(e => e === document.activeElement), true);
    await fill('.search input', '#api');
    await cards(2);
    await click('nav > button:nth-of-type(2)');
    await cards(1);
    await click('nav > button');
    await click('article .tags button');
    assert.equal(await el('.search input').inputValue(), '#工具函数');
    await click('article .tags button');
    await cards(9);
    await fill('.search input', 'missing text!');
    await click('.empty button');
    await click('article .star');
    assert.equal(await text('nav > button:nth-of-type(2) small'), '2');
    await click('.layout button:last-child');
    await click('header button[title="切换主题"]');
    await click('.locale');
    await page.reload();
    await el('.light .list article').waitFor();
    assert.equal(await text('h1'), 'All snippets');
    await click('.layout button');
    await click('.locale');
    await el('.sort select').selectOption('old');
    assert.match(await text('.summary strong'), /省略/);
    await el('.sort select').selectOption('recent');
    console.log('PASS local start without external requests, search, tags, favorites, sort, preferences');

    await click('.add');
    await click('dialog .primary');
    await el('dialog .error').waitFor();
    const title = '超长标题 / ' + '测试代码'.repeat(20);
    const code = '<div>你好 🌟</div>\n' + 'long line '.repeat(70) + '\n' + 'test\n'.repeat(200);
    await fill('.fields textarea', title);
    await fill('#code', code);
    await fill('.edit form > label input', ' #CSS, css， web  ');
    await click('.zoom button:last-child');
    await page.keyboard.press('Escape');
    await click('footer button');
    assert.equal(await el('#code').inputValue(), code);
    await el('#code').press('Control+Enter');
    await closed();
    await page.reload();
    await cards(10);
    assert.equal(await text('.summary strong'), title);
    assert.equal(await page.locator('article:first-child .tags button').count(), 2);
    for (const width of [320, 375, 700, 701, 1000, 1001, 1320, 1321, 1440, 1920]) {
        await page.setViewportSize({width, height: 760});
        const overflow = await page.evaluate(() => [...document.querySelectorAll('body,header,main,article,.toolbar')]
            .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName));
        assert.deepEqual(overflow, [], 'Overflow at ' + width + ': ' + overflow);
        assert.ok(await el('article').evaluate(e =>
            e.getBoundingClientRect().right - e.querySelector('.star svg').getBoundingClientRect().right < 18));
        assert.ok(await el('article').evaluate(e =>
            e.querySelector('.preview').getBoundingClientRect().top - e.getBoundingClientRect().top <= 48));
    }
    await page.setViewportSize({width: 320, height: 660});
    await click('.summary');
    assert.equal(await text('#dialog-title'), title);
    assert.equal(await el('.full code').textContent(), code);
    assert.equal(await el('.full code').evaluate(e => getComputedStyle(e).fontSize), '15px');
    await click('dialog .primary');
    await el('#code').evaluate(e => { e.scrollLeft = e.scrollWidth; e.scrollTop = e.scrollHeight; });
    await page.waitForFunction(() => {
        const [numbers, mirror, input] = document.querySelectorAll('.editor > *');
        return input.scrollLeft > 0 && input.scrollTop > 2000 && input.scrollLeft === mirror.scrollLeft &&
            input.scrollTop === mirror.scrollTop && input.scrollTop === numbers.scrollTop;
    });
    await fill('.fields textarea', '改完了');
    await click('dialog .primary');
    await closed();
    assert.equal(await text('.summary strong'), '改完了');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {value: {
        writeText: async text => { window.copied = text; }
    }, configurable: true}));
    await el('article').hover();
    await click('.copy');
    assert.equal(await page.evaluate(() => window.copied), code);
    await page.evaluate(() => navigator.clipboard.writeText = async () => { throw Error(); });
    await click('.copy');
    assert.match(await text('.toast'), /失败/);
    await click('.summary');
    await click('.danger');
    await click('footer button');
    await click('.danger');
    await click('.danger');
    await closed();
    await cards(9);
    console.log('PASS create/update/delete, long title, zoom, draft protection, clipboard success/failure, 10 viewport widths and scroll sync');

    await page.setViewportSize({width: 1280, height: 800});
    await click('.source');
    await fill('input[type=password]', 'fake');
    await fill('input[placeholder="username/repo"]', 'owner/data');
    await click('dialog .primary');
    await closed();
    assert.deepEqual(calls, ['GET', 'GET']);
    await cards(0);
    await click('.add');
    await fill('.fields textarea', '中文');
    await fill('#code', code);
    await click('dialog .primary');
    await closed();
    await synced();
    assert.equal(JSON.parse(file)[0].code, code);
    let resume;
    hold = new Promise(resolve => { resume = resolve; });
    const puts = () => calls.filter(method => method === 'PUT').length;
    const before = puts();
    const started = Date.now();
    const request = page.waitForRequest(req => req.method() === 'PUT');
    await click('.star');
    await request;
    assert.equal(await el('.star').getAttribute('aria-pressed'), 'true');
    assert.match(await text('.toast'), /同步队列/);
    assert.ok(!JSON.parse(file)[0].favorite);
    const feedback = Date.now() - started;
    await click('.star');
    await click('.star');
    await el('article').hover();
    await click('.actions button');
    await fill('.fields textarea', 'queued');
    await click('dialog .primary');
    await closed();
    assert.equal(await text('.summary strong'), 'queued');
    assert.match(await text('.sync-status'), /4/);
    assert.equal(puts(), before + 1);
    assert.equal(JSON.parse(file)[0].title, '中文');
    await page.waitForTimeout(1100);
    hold = null;
    resume();
    await synced();
    assert.equal(puts(), before + 2);
    assert.equal(JSON.parse(file)[0].favorite, true);
    assert.equal(JSON.parse(file)[0].title, 'queued');
    console.log('PASS feedback before response (' + feedback + 'ms), 4 actions in 2 sequential PUTs and completion toast');
    lostResponse = true;
    await click('.star');
    await el('.sync-error').waitFor();
    assert.equal(JSON.parse(file)[0].favorite, false);
    lostResponse = false;
    await click('.sync-error button');
    await synced();
    assert.equal(puts(), before + 3);
    console.log('PASS lost response verified without duplicate write');
    await el('article').hover();
    await click('.actions button');
    await fill('.fields textarea', 'draft');
    status = 409;
    await click('dialog .primary');
    await closed();
    await el('.sync-error').waitFor();
    assert.match(await text('.sync-error'), /远端/);
    assert.equal(await text('.summary strong'), 'draft');
    assert.equal(JSON.parse(file)[0].title, 'queued');
    status = 200;
    await click('.sync-error button');
    await synced();
    assert.equal(JSON.parse(file)[0].title, 'draft');
    status = 409;
    await click('.star');
    await el('.sync-error').waitFor();
    const writes = puts();
    file = JSON.stringify([{...JSON.parse(file)[0], title: 'remote change'}]);
    version++;
    status = 200;
    await click('.sync-error button');
    await el('.sync-error').waitFor();
    assert.equal(puts(), writes);
    assert.equal(await text('.summary strong'), 'draft');
    page.once('dialog', d => d.accept());
    await click('.sync-error button:last-child');
    await el('.refresh:not(:disabled)').waitFor();
    assert.equal(await text('.summary strong'), 'remote change');
    console.log('PASS divergent remote revision not overwritten, explicit reload');
    await click('.source');
    await fill('input[placeholder="username/repo"]', 'other/repo');
    await page.keyboard.press('Escape');
    await closed();
    await click('.refresh');
    await el('.refresh:not(:disabled)').waitFor();
    assert.match(await text('.source'), /owner\/data/);
    for (const [httpStatus, match] of [[401,/令牌/],[403,/拒绝/],[500,/连接失败/]]) {
        status = httpStatus;
        await click('.refresh');
        await el('.refresh:not(:disabled)').waitFor();
        assert.match(await text('main .error'), match);
        await cards(1);
    }
    status = 200;
    file = '[{"id":1}]';
    await click('.refresh');
    await el('.refresh:not(:disabled)').waitFor();
    assert.match(await text('main .error'), /格式/);
    await cards(1);
    file = fs.readFileSync('snippets.json','utf8');
    await click('.refresh');
    await cards(JSON.parse(file).length);
    await click('.source');
    const waitDownload = page.waitForEvent('download');
    await click('dialog .row button');
    const download = await waitDownload;
    assert.deepEqual(JSON.parse(fs.readFileSync(await download.path(), 'utf8')), JSON.parse(file));
    await click('dialog .row button:last-child');
    await closed();
    await cards(9);
    console.log('PASS GitHub read-only connection, first PUT, UTF-8, revision check, conflict recovery, 401/403/500, invalid data, existing records and JSON export');

    await page.route('**/highlight.min.js', r => r.fulfill({contentType:'text/javascript', body:''}));
    await page.reload();
    await click('.add');
    await fill('.fields textarea', 'HTML');
    await fill('#code', code);
    assert.equal(await page.locator('dialog pre div').count(), 0);
    await page.evaluate(() => localStorage.setItem('spark_snippets', '[]'));
    await click('dialog .primary');
    await el('.error').waitFor();
    assert.match(await text('dialog .error'), /别处/);
    assert.equal(await el('#code').inputValue(), code);
    assert.deepEqual(errors, []);
    console.log('PASS plain text fallback, stale local revision, zero unexpected browser errors');

    await page.keyboard.press('Escape');
    await click('footer .danger');
    await page.evaluate(() => {
        localStorage.setItem('spark_repo', 'owner/data');
        localStorage.setItem('spark_token', 'legacy-test');
    });
    status = 401;
    await page.reload();
    await el('main .error').waitFor();
    await click('.source');
    assert.equal(await el('input[type=password]').inputValue(), 'legacy-test');
    await page.keyboard.press('Escape');
    await el('main .error').waitFor();
    status = 200;
    await click('.source');
    await click('dialog .primary');
    await closed();
    assert.equal(await page.evaluate(() => localStorage.getItem('gh-spark-token')), 'legacy-test');
    assert.equal(await page.evaluate(() => localStorage.getItem('gh-spark-repo')), 'owner/data');
    await page.reload();
    await cards(JSON.parse(file).length);
    await click('.source');
    await click('dialog .row button:last-child');
    await closed();
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('legacy-test')), false);
    await click('.add');
    await fill('.fields textarea', 'quota');
    await fill('#code', 'preserve');
    await page.evaluate(() => {
        Storage.prototype.setItem = () => { throw new DOMException('test', 'QuotaExceededError'); };
    });
    await click('dialog .primary');
    assert.match(await text('dialog .error'), /空间不足/);
    assert.equal(await el('#code').inputValue(), 'preserve');
    console.log('PASS legacy config, retry after failed startup, disconnect, storage full');

    const direct = await browser.newPage({hasTouch:true, viewport:{width:390,height:844}});
    direct.on('pageerror', e => errors.push(e.message));
    direct.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await direct.goto(require('node:url').pathToFileURL(path.resolve('index.html')).href);
    assert.equal(await direct.locator('article').count(), 9);
    assert.equal(await direct.locator('.actions').first().evaluate(e => getComputedStyle(e).opacity), '1');
    await direct.locator('.actions button').first().tap();
    assert.ok(await direct.locator('dialog.edit').isVisible());
    console.log('PASS touch controls remain visible and tappable');
    assert.ok(await direct.locator('.star svg').first().evaluate(el => el.getBBox().width > 0));
    assert.deepEqual(errors, []);
    console.log('PASS direct file open and local icons');
}

(async () => {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const browser = await chromium.launch({ channel: 'chrome' });
    try { await test(browser); }
    finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => server.close());
