// Starter snippets live in the browser only. Never upload them on connection.
function examples() {
    const rows = [
        ['函数防抖 Debounce', 'JS', ['工具函数', '性能优化'], true,
`function debounce(fn, delay = 300) {
  let timer
  return function (...args) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      fn.apply(this, args)
    }, delay)
  }
}`],
        ['列表去重并保持顺序', 'PYTHON', ['数据处理', '列表'], true,
`def unique(items):
    """保留每个元素第一次出现的位置"""
    return list(dict.fromkeys(items))

nums = [3, 1, 3, 2, 1]
print(unique(nums))  # [3, 1, 2]`],
        ['Grid 自适应布局', 'CSS', ['布局', '响应式'], false,
`.grid {
  display: grid;
  grid-template-columns: repeat(
    auto-fit, minmax(240px, 1fr)
  );
  gap: 1.5rem;
}`],
        ['按月统计活跃用户', 'SQL', ['数据库', '数据分析'], false,
`SELECT
  DATE_TRUNC('month', created_at) AS month,
  COUNT(DISTINCT user_id) AS active_users
FROM events
GROUP BY 1
ORDER BY month DESC;`],
        ['通用 API 响应类型', 'TS', ['类型定义', 'API'], true,
`type ApiResponse<T> = {
  data: T
  message: string
  status: number
}

type User = { id: number; name: string }
type UserResponse = ApiResponse<User>`],
        ['查看磁盘空间占用', 'BASH', ['命令行', '系统'], false,
`#!/usr/bin/env bash

# 按大小列出当前目录下最大的 10 项
du -ah . | sort -rh | head -n 10

# 查看磁盘剩余空间
df -h`],
        ['带超时的请求', 'JS', ['API', '异步'], false,
`async function getJSON(url, ms = 5000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(ms)
  })
  if (!res.ok) throw Error(res.statusText)
  return res.json()
}`],
        ['合并多份 CSV', 'PYTHON', ['数据处理', '文件'], false,
`from pathlib import Path
import pandas as pd

files = Path("data").glob("*.csv")
frames = [pd.read_csv(f) for f in files]
result = pd.concat(frames, ignore_index=True)`],
        ['文本多行省略', 'CSS', ['布局', '文本'], false,
`.excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}`]
    ];
    return rows.map(([title, lang, tags, favorite, code], i) => ({
        id: 'example-' + i, title, lang, tags, favorite, code, createdAt: Date.UTC(2026, 3, 9 - i)
    }));
}
