const { createApp, computed, ref, shallowRef, nextTick, watch, onMounted } = Vue;

const languages = new Map([
    ['JS', ['JavaScript', '#f6d54d', 'javascript']],
    ['PYTHON', ['Python', '#65adfa', 'python']],
    ['CSS', ['CSS', '#f28db8', 'css']],
    ['SQL', ['SQL', '#ffac66', 'sql']],
    ['TS', ['TypeScript', '#48c9dc', 'typescript']],
    ['BASH', ['Bash', '#8fd982', 'bash']],
    ['R', ['R', '#70a7e8', 'r']],
    ['HTML', ['HTML', '#ff8464', 'xml']],
    ['YAML', ['YAML', '#fa7979', 'yaml']],
    ['MD', ['Markdown', '#86c5cf', 'markdown']],
    ['JSON', ['JSON', '#d7c674', 'json']],
    ['TEXT', ['Plain Text', '#a5acb8', 'plaintext']]
]);
const language = id => languages.get(id.toUpperCase()) || [id, '#a5acb8', 'plaintext'];
const lines = text => text.split(/\r\n?|\n/).length;
const numbers = n => Array.from({length: n}, (_, i) => i + 1).join('\n');
const badges = new Map(Object.entries({ PYTHON: 'Py', BASH: '>_', CSS: '#', HTML: '<>', TEXT: 'T' }));
const badge = id => badges.get(id.toUpperCase()) || id.slice(0, 3);
function highlight(text, lang) {
    if (window.hljs && text.length <= 50000) {
        try { return hljs.highlight(text, { language: language(lang)[2] }).value; }
        catch { /* Fall back to escaped text for unsupported languages. */ }
    }
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const errors = {
    auth: ['令牌无效或已过期，请在设置中更新。', 'Update your expired or invalid token in settings.'],
    denied: ['请求被拒绝，请检查仓库权限或 API 用量。', 'Access denied. Check permissions and API usage.'],
    limit: ['请求过于频繁，请稍后重试。', 'Rate limit reached. Try again later.'],
    missing: ['找不到仓库，请检查路径和访问权限。', 'Repository unavailable. Check path and permissions.'],
    network: ['连接失败，请检查网络并刷新确认最新状态。', 'Connection failed. Check your network and refresh.'],
    badRepo: ['请填写令牌和有效的仓库路径（用户名/仓库名）。', 'Enter a token and a valid owner/repository.'],
    invalid: ['片段文件格式错误，已停止写入，请检查 JSON 和重复 ID。', 'Invalid collection. Check JSON and duplicate IDs.'],
    conflict: ['数据已在别处更改。请先复制未保存的内容，再关闭窗口并刷新。', 'Collection changed. Copy your draft before closing and refreshing.'],
    rejected: ['提交被拒绝，请检查分支限制或刷新后重试。', 'Write rejected. Check branch rules or refresh.'],
    size: ['当前同步模式支持最大 1 MiB 的 JSON 文件。', 'This sync mode supports JSON files up to 1 MiB.'],
    storage: ['浏览器存储不可用或空间不足，请检查设置并备份数据。', 'Browser storage unavailable or full. Check settings and back up your data.']
};

createApp({
    setup() {
        const locale = ref(readSetting('spark_lang') === 'en' ? 'en' : 'zh');
        const light = ref(readSetting('spark_theme') === 'light');
        const list = ref(readSetting('spark_layout') === 'list');
        const size = ref(Number(readSetting('spark_size')) || 14);
        if (size.value < 12 || size.value > 22) size.value = 14;
        const copied = ref(null);
        const t = (zh, en) => locale.value === 'zh' ? zh : en;
        const toast = ref('');
        let timeout;
        function notify(text) {
            clearTimeout(timeout);
            toast.value = text;
            timeout = setTimeout(() => { toast.value = ''; copied.value = null; }, 2600);
        }
        function preference(key, value) {
            try { localStorage.setItem(key, value); } catch { notify(t(...errors.storage)); }
        }
        watch(locale, () => {
            document.documentElement.lang = t('zh-CN', 'en');
            document.title = t('Spark · 代码片段库', 'Spark · Snippets');
        }, { immediate: true });
        watch(locale, value => preference('spark_lang', value));
        watch(light, value => {
            document.documentElement.classList.toggle('light', value);
            preference('spark_theme', value ? 'light' : 'dark');
        });
        watch(list, value => preference('spark_layout', value ? 'list' : 'grid'));
        watch(size, value => {
            preference('spark_size', value);
            nextTick(syncScroll);
        });

        const items = shallowRef([]);
        const active = shallowRef(connection());
        const hosted = /^https?:$/.test(location.protocol);
        const preview = ref(hosted && !active.value && readSetting('spark_library') !== 'local');
        const source = computed(() => preview.value ? t('站点片段 · 只读', 'Site · Read only')
            : active.value?.repo || t('本地存储','Local storage'));
        const draft = ref({});
        const ready = ref(false);
        const busy = ref(false);
        const pending = ref(0);
        const syncError = ref('');
        const syncStatus = computed(() => syncError.value ? t('同步暂停', 'Sync paused')
            : t('正在同步', 'Syncing') + ' · ' + pending.value);
        const problem = ref('');
        const dialog = ref(null);
        const panel = ref('');
        const drawer = ref(false);
        const query = ref('');
        const category = ref('');
        const starred = ref(false);
        const sort = ref('recent');
        const search = ref(null);
        const main = ref(null);
        const selected = shallowRef(null);
        const form = ref({});
        const editor = ref(null);
        const mirror = ref(null);
        const gutter = ref(null);
        const confirming = ref(false);
        const highlighted = computed(() => highlight(form.value.code || '', form.value.lang || 'TEXT'));
        const lineNumbers = computed(() => numbers(lines(form.value.code || '')));
        let revision, original, previousError, sending = false, attempted;

        const favorites = computed(() => items.value.filter(s => s.favorite).length);
        const counts = computed(() => {
            const stats = new Map();
            for (const s of items.value) stats.set(s.lang, (stats.get(s.lang) || 0) + 1);
            return [...stats].sort((a, b) => b[1] - a[1]);
        });
        const tags = computed(() => {
            const unique = new Map();
            for (const item of items.value) {
                for (const tag of item.tags || []) if (tag) unique.set(tag.toLowerCase(), tag);
            }
            return [...unique.values()];
        });
        const options = computed(() => [...new Set([...languages.keys(), ...counts.value.map(([id]) => id)])]);
        const results = computed(() => {
            const q = query.value.trim().toLowerCase();
            const matches = items.value.filter(s => {
                if (category.value && s.lang !== category.value || starred.value && !s.favorite) return false;
                if (!q) return true;
                if (q.startsWith('#')) return s.tags?.some(tag => tag.toLowerCase() === q.slice(1));
                return [s.title, language(s.lang)[0], ...(s.tags || []), s.code].some(v => v.toLowerCase().includes(q));
            });
            if (sort.value === 'title') return matches.sort((a, b) => a.title.localeCompare(b.title, locale.value));
            const time = s => Number(s.updatedAt || s.createdAt) || 0;
            return matches.sort((a, b) => sort.value === 'recent' ? time(b) - time(a) : time(a) - time(b));
        });
        watch([query, category, starred, sort, list], () => main.value?.scrollTo(0, 0));
        function filter(lang = '', stars = false) {
            category.value = lang;
            starred.value = stars;
            if (!lang && !stars) query.value = '';
            drawer.value = false;
            main.value?.scrollTo(0, 0);
        }
        const tagged = tag => query.value.trim().toLowerCase() === '#' + tag.toLowerCase();
        function toggleTag(tag) {
            query.value = tagged(tag) ? '' : '#' + tag;
            drawer.value = false;
        }

        async function run(task) {
            if (busy.value) return;
            busy.value = true;
            copied.value = null;
            problem.value = '';
            toast.value = '';
            try { await task(); }
            catch (err) {
                const fallback = err instanceof SyntaxError || err.name === 'InvalidCharacterError' ? 'invalid'
                    : ['QuotaExceededError', 'SecurityError'].includes(err.name) ? 'storage' : 'network';
                problem.value = t(...(errors[err.message] || errors[fallback]));
                nextTick(() => document.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' }));
            } finally { busy.value = false; }
        }
        function load(config, switching = false, asPreview = false, initial = false) {
            if (pending.value) return;
            return run(async () => {
                const data = await loadCollection(config, asPreview);
                if (switching) {
                    if (config || active.value) remember(config && draft.value.remember ? config : null);
                    if (!config) preference('spark_library', asPreview ? 'site' : 'local');
                    preview.value = asPreview;
                    active.value = config;
                    filter();
                    close();
                }
                revision = data.revision;
                items.value = data.items;
                ready.value = true;
                if (!initial) notify(t('片段库已加载', 'Library loaded'));
            });
        }
        function refresh(initial = false) {
            return load(active.value, false, preview.value, initial);
        }
        function connect() {
            const config = { repo: draft.value.repo.trim(), token: draft.value.token.trim() };
            if (!pending.value) return load(config, true);
            if (!syncError.value || config.repo !== active.value.repo) return;
            try { remember(draft.value.remember ? config : null); }
            catch { problem.value = t(...errors.storage); return; }
            active.value = config;
            close();
            sync();
        }

        // Each immutable snapshot includes all earlier actions. Only one PUT may own the current SHA.
        async function sync() {
            if (sending || !pending.value) return;
            sending = true;
            const retry = !!syncError.value;
            syncError.value = '';
            try {
                if (retry) {
                    // A timed-out request may already have reached GitHub.
                    const remote = await loadCollection(active.value);
                    if (remote.revision !== revision) {
                        if (!attempted || JSON.stringify(remote.items) !== JSON.stringify(attempted.items)) {
                            throw Error('conflict');
                        }
                        revision = remote.revision;
                        pending.value -= attempted.count;
                        attempted = null;
                    }
                }
                while (pending.value) {
                    attempted = { items: items.value, count: pending.value };
                    revision = await saveCollection(active.value, revision, attempted.items);
                    pending.value -= attempted.count;
                    attempted = null;
                }
                notify(t('更新完成，已同步到 GitHub', 'Changes synced to GitHub'));
            } catch (err) {
                if (err.message === 'conflict') {
                    syncError.value = t('远端已更改，未覆盖。请先导出备份，再重新加载。', 'Remote changed. Export a backup before reloading.');
                } else if (err.message === 'network' || !errors[err.message]) {
                    syncError.value = t('连接失败。请检查网络后重试同步。', 'Check your connection and retry sync.');
                } else syncError.value = t(...errors[err.message]);
                notify(t('GitHub 同步暂停，改动仍保留在当前页面', 'Sync paused. Changes are still on this page.'));
            } finally { sending = false; }
        }
        async function discardPending() {
            if (!syncError.value || !confirm(t('放弃本页所有未同步的更改，重新读取 GitHub？',
                'Discard all unsynced changes and reload from GitHub?'))) return;
            await run(async () => {
                const remote = await loadCollection(active.value);
                revision = remote.revision;
                items.value = remote.items;
                pending.value = 0;
                attempted = null;
                syncError.value = '';
                filter();
                notify(t('已重新加载 GitHub 片段', 'Reloaded from GitHub'));
            });
            if (problem.value) syncError.value = t('重新加载失败，仍保留本页改动。', 'Reload failed. Your changes are still here.');
        }
        function commit(next, message, reset = false) {
            if (!ready.value || preview.value || busy.value) return;
            function apply() {
                items.value = next;
                close();
                if (reset || category.value && !counts.value.some(([id]) => id === category.value)) filter();
            }
            if (active.value) {
                apply();
                pending.value++;
                notify(message + (syncError.value ? t(' · 等待重试', ' · Waiting for retry') : t(' · 已加入同步队列', ' · Queued')));
                if (!syncError.value) sync();
                return;
            }
            return run(async () => {
                revision = await saveCollection(null, revision, next);
                apply();
                notify(message);
            });
        }
        function favorite(s) {
            commit(items.value.map(item => item === s ? { ...s, favorite: !s.favorite } : item),
                s.favorite ? t('已取消收藏', 'Removed from favorites') : t('已收藏', 'Added to favorites'));
        }
        function open(mode, item = null) {
            if (busy.value) return;
            if (!panel.value) previousError = problem.value;
            drawer.value = false;
            problem.value = '';
            toast.value = '';
            panel.value = mode;
            selected.value = item;
            if (mode === 'settings') {
                draft.value = { repo: '', token: '', ...active.value, remember: !!connection() };
            } else if (mode === 'edit') {
                form.value = { title: item?.title || '', lang: item?.lang || category.value || 'JS',
                    code: item?.code || '', tags: item?.tags?.join(' ') || '' };
                original = JSON.stringify(form.value);
            }
            nextTick(() => {
                if (!dialog.value.open) dialog.value.showModal();
                dialog.value.scrollTop = 0;
                dialog.value.querySelector('[autofocus]')?.focus();
            });
        }
        function close() {
            dialog.value.close();
            panel.value = '';
            selected.value = null;
            draft.value = {};
            form.value = {};
            confirming.value = false;
            problem.value = ready.value || busy.value ? '' : previousError;
        }
        const dirty = () => panel.value === 'edit' && JSON.stringify(form.value) !== original;
        function cancel() {
            if (busy.value) return;
            if (confirming.value) confirming.value = false;
            else if (dirty()) {
                confirming.value = true;
                nextTick(() => dialog.value.querySelector('footer button')?.focus());
            }
            else if (panel.value === 'delete') open('view', selected.value);
            else close();
        }
        function save() {
            const { title, code, lang, tags } = form.value;
            if (!title.trim() || !code.trim()) {
                problem.value = t('标题和代码都不能为空。', 'Enter a title and code.');
                return;
            }
            const seen = new Set();
            const clean = tags.split(/[\s,，]+/).map(v => v.replace(/^#+/, '')).filter(v => {
                const key = v.toLowerCase();
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            });
            const updatedAt = Date.now();
            const prev = selected.value;
            const fields = { title: title.trim(), lang, code, tags: clean, updatedAt };
            const next = prev ? items.value.map(s => s === prev ? { ...s, ...fields } : s)
                : [...items.value, { id: crypto.randomUUID?.() || String(updatedAt), createdAt: updatedAt, ...fields }];
            commit(next, t('片段已保存', 'Snippet saved'), !prev);
        }
        function remove() {
            commit(items.value.filter(s => s !== selected.value), t('片段已删除', 'Snippet deleted'));
        }
        async function copy(item) {
            const text = item.code;
            copied.value = null;
            try {
                if (navigator.clipboard) await navigator.clipboard.writeText(text);
                else {
                    const input = document.createElement('textarea');
                    input.value = text;
                    (dialog.value.open ? dialog.value : document.body).append(input);
                    try {
                        input.select();
                        if (!document.execCommand('copy')) throw Error();
                    } finally { input.remove(); }
                }
                copied.value = item.id;
                notify(t('已复制完整代码', 'Full code copied'));
            } catch { notify(t('复制失败，请打开详情手动复制', 'Copy failed. Select the code manually.')); }
        }
        function backup() {
            const link = document.createElement('a');
            link.download = 'spark_backup.json';
            link.href = URL.createObjectURL(new Blob([JSON.stringify(items.value, null, 2)], { type: 'application/json' }));
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }
        function syncScroll() {
            if (!editor.value) return;
            mirror.value.scrollTop = gutter.value.scrollTop = editor.value.scrollTop;
            mirror.value.scrollLeft = editor.value.scrollLeft;
        }
        function focusCode(event) {
            if (event.isComposing) return;
            event.preventDefault();
            editor.value.focus();
        }
        function indent(event) {
            if (event.shiftKey) return;
            event.preventDefault();
            const el = event.target;
            el.setRangeText('    ', el.selectionStart, el.selectionEnd, 'end');
            form.value.code = el.value;
        }
        onMounted(() => {
            refresh(true);
            matchMedia('(max-width: 1000px)').addEventListener('change', () => drawer.value = false);
            window.addEventListener('beforeunload', e => {
                if (dirty() || pending.value || busy.value && ready.value) { e.preventDefault(); e.returnValue = true; }
            });
            window.addEventListener('keydown', e => {
                if (e.isComposing) return;
                if (panel.value) {
                    if (panel.value === 'edit' && !confirming.value && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        save();
                    }
                    return;
                }
                if (e.key === 'Escape') drawer.value = false;
                if ((e.key === '/' && e.target !== search.value) || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
                    e.preventDefault();
                    drawer.value = false;
                    nextTick(() => search.value.focus());
                }
            });
        });
        return { locale, light, list, t, toast, active, draft, items, ready, busy, problem, dialog, panel,
            drawer, query, category, starred, sort, search, main, selected, form, editor, mirror, gutter, confirming,
            favorites, counts, tags, options, results, filter, tagged, toggleTag, load, connect, favorite, open,
            close, cancel, save, remove, copy, backup, syncScroll, indent, language, lines, highlight,
            badge, size, copied, highlighted, lineNumbers, focusCode, preview, source, hosted, refresh,
            pending, syncError, syncStatus, sync, discardPending };
    }
}).component('preview-code', {
    props: ['text', 'lang'],
    setup(props) {
        const sample = computed(() => props.text.slice(0, 3000).split(/\r\n?|\n/, 6).join('\n'));
        return { sample, numbers, lines, highlight };
    },
    template: `<pre><span class="nums" aria-hidden="true">{{ numbers(lines(sample)) }}</span><code v-html="highlight(sample,lang)"></code></pre>`
}).component('icon', {
    props: ['name'],
    render() {
        return Vue.h('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': true },
            icons[this.name].map(([tag, attrs]) => Vue.h(tag, attrs)));
    }
}).mount('#app');
