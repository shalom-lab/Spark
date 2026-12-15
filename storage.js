// Local and GitHub collections are independent. A revision belongs to one collection only.
const LOCAL_KEY = 'spark_snippets';

function readSetting(key) {
    try { return localStorage.getItem(key); } catch { return null; }
}

function connection() {
    for (const prefix of ['gh-spark-', 'spark_']) {
        const token = readSetting(prefix + 'token');
        const repo = readSetting(prefix + 'repo');
        if (token && repo) return { token, repo };
    }
    return null;
}

function remember(config) {
    localStorage.removeItem('gh-spark-token');
    if (config) {
        localStorage.setItem('gh-spark-repo', config.repo);
        localStorage.setItem('gh-spark-token', config.token);
    } else localStorage.removeItem('gh-spark-repo');
    localStorage.removeItem('spark_token');
    localStorage.removeItem('spark_repo');
}

function parseCollection(json) {
    const items = JSON.parse(json);
    const ids = new Set();
    if (!Array.isArray(items)) throw Error('invalid');
    for (const item of items) {
        if (!item || !(typeof item.id === 'string' || Number.isSafeInteger(item.id))
            || !String(item.id).trim() || ids.has(String(item.id))
            || !['title', 'lang', 'code'].every(k => typeof item[k] === 'string')
            || !(item.tags == null || (Array.isArray(item.tags) && item.tags.every(t => typeof t === 'string')))) {
            throw Error('invalid');
        }
        ids.add(String(item.id));
    }
    return items;
}

async function request(config, file = true, body) {
    if (!/^[a-z\d-]+\/(?!\.{1,2}$)[\w.-]+$/i.test(config.repo) || !config.token.trim()) throw Error('badRepo');
    const url = 'https://api.github.com/repos/' + config.repo + (file ? '/contents/snippets.json' : '');
    const response = await fetch(url, {
        method: body ? 'PUT' : 'GET',
        headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/vnd.github+json',
            ...(body && { 'Content-Type': 'application/json' }) },
        cache: 'no-store', signal: AbortSignal.timeout(20000),
        body: body && JSON.stringify(body)
    });
    if (!response.ok) {
        const errors = { 401: 'auth', 403: 'denied', 404: 'missing', 409: 'conflict', 422: 'rejected', 429: 'limit' };
        throw Error(errors[response.status] || 'network');
    }
    return response.json();
}

async function loadCollection(config, preview) {
    if (preview) {
        const res = await fetch('./snippets.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw Error('network');
        return { revision: null, items: parseCollection(await res.text()) };
    }
    if (!config) {
        const revision = readSetting(LOCAL_KEY);
        return { revision, items: revision === null ? examples() : parseCollection(revision) };
    }
    let file;
    try {
        file = await request(config);
    } catch (error) {
        if (error.message !== 'missing') throw error;
        // Only treat a missing file as an empty collection after checking the repo.
        await request(config, false);
        return { revision: null, items: [] };
    }
    if (file.encoding === 'none') throw Error('size');
    if (!file.sha || typeof file.content !== 'string') throw Error('invalid');
    const bytes = Uint8Array.from(atob(file.content), c => c.charCodeAt(0));
    let json;
    try { json = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw Error('invalid'); }
    return { revision: file.sha, items: parseCollection(json) };
}

async function saveCollection(config, revision, items) {
    const json = JSON.stringify(items, null, 2);
    if (!config) {
        if (readSetting(LOCAL_KEY) !== revision) throw Error('conflict');
        localStorage.setItem(LOCAL_KEY, json);
        return json;
    }
    const bytes = new TextEncoder().encode(json);
    if (bytes.length > 1024 * 1024) throw Error('size');
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    const result = await request(config, true, {
        message: 'Spark: update snippets', content: btoa(binary), ...(revision && { sha: revision })
    });
    if (!result.content?.sha) throw Error('network');
    return result.content.sha;
}
