# 动画参谋

基于 Bangumi 数据的自然语言动画推荐网页。系统先把用户需求解析为可执行条件，再从本地数据中进行标签、全文和质量召回，最后由模型在事实候选集内排序并生成推荐理由。同时提供追番进度、放送日历、地区观看平台查询和季度锐评。

线上示例：<https://anime.nst00.com>

## 本地运行

要求 Node.js 22+、Python 3.10+。

```bash
npm install
npm run data:sync
npm run dev
```

打开 `http://localhost:3000`。`npm run data:sync` 会下载并校验最新的官方 Archive，流式构建 `data/bangumi.db`。首次同步需要约 500 MB 下载空间和约 1 GB 临时空间。仓库不包含任何数据库文件；本地数据库不可用时，推荐链路会降级到 Bangumi Public API。

模型配置按以下顺序读取：

1. `OPENAI_API_KEY`、`OPENAI_BASE_URL` 环境变量
2. 项目根目录 `api.md` 中的密钥和网关地址

项目默认使用 `gpt-5.6-luna`，可通过 `OPENAI_MODEL` 覆盖。每轮目标返回 10 部动画，候选不足时会减少。

`api.md`、`.env*`、数据库和 Archive 均已加入 `.gitignore`。凭据只在服务端读取。

## 推荐链路

```text
自然语言需求
  -> 结构化意图（题材、排除项、年份、话数、平台、评分）
  -> SQL 硬条件过滤
  -> 标签 LIKE + SQLite FTS5 + 质量候选混合召回
  -> 本地相关性评分与系列去重
  -> 模型选择及推荐理由
  -> Bangumi API 补充实时封面与统计
```

模型调用失败时会使用本地规则解释；本地数据库不可用时会降级到 Bangumi Public API。评分、年份、话数和条目链接不会由模型生成。

推荐端点默认按客户端限制为每 10 分钟 12 次，并缓存相同请求 10 分钟，用于保护模型额度。多实例部署时应将此内存限流替换为 Redis。

## 常用命令

```bash
npm run dev          # 开发服务器
npm run build        # 生产构建
npm run lint         # ESLint
npm test             # TypeScript 单元测试
python3 -m unittest  # Archive 解析测试
npm run data:sync    # 同步完整 Archive
npm run data:sample  # 创建小型开发数据库（会覆盖现有数据库）
```

健康检查位于 `/api/health`。

## Agent API

`POST /api/recommend` 接受结构化 JSON，适合直接封装为 Agent Tool：

```json
{
  "query": "近十年、12 集左右的悬疑动画，不要校园恋爱",
  "filters": { "platform": "TV", "minScore": 7 },
  "excludedIds": []
}
```

响应包含 `interpretation`、带事实字段与理由的 `recommendations`、数据来源及是否使用模型。每个结果都有稳定的 Bangumi `id` 和 `url`。

## 数据说明

条目数据来源于 [Bangumi 番组计划](https://bangumi.tv)（Archive 与 [Bangumi API](https://bangumi.github.io/api/)）。本仓库不包含任何 Bangumi 数据；自行部署时请遵守 Bangumi 的相关条款，保留数据来源与原条目链接。非浏览器 API 请求使用带项目标识的 User-Agent，并对实时详情进行缓存。

## License

代码以 [MIT License](LICENSE) 发布。
