# 梦色列车 · Little trip around the world

首版 Next.js + TypeScript + PostgreSQL 源码，品牌名称 **「梦色列车」**（取自《偶像大师 Million Live!》箱崎星梨花角色曲「夢色トレーン」），副标题 **“Little trip around the world”**（取自水濑伊织 & 艾米莉同名组合曲），面向 QNAP NAS（QTS 5.x）的 Docker 局域网部署。数据库和图片存NAS；个人账号、中文响应式页面，Web/API同源。

## 当前状态（重要）

**源码已实现，但尚未验证为可运行/可部署版本。**

- 已通过：34项Node规则/回归/地理编码/多Origin/图片压缩测试、TypeScript类型检查（`npm run typecheck`）、Next.js 16 生产构建（`npm run build`）、脚本语法与文档一致性检查；本地PG16.16容器与项目凭证连接已核验。
- 已实现地图与地点功能（v0.6.0）：基于 `maplibre-gl` + `@vis.gl/react-maplibre` 实现地图总览、缩略图气泡图钉与 Popover、地图内搜索店名/地址选点、点击地图实时更换选点信息、用户自定义输入国家+城市（+可选地区）并确认地图行政区候选入库（`DEC-018`），以及无结果城市中心回退。
- 当前登录503根因已确认：运行中的Next进程若未注入DATABASE_URL（health返回DB_NOT_CONFIGURED），请停止旧Web服务并使用 `npm run local:dev` 重启，访问 `http://localhost:3000`。
- 未验证：NAS 实机 Docker/Portainer 部署、LAN HTTPS 证书实测、备份恢复演练与商业地图 Key 实测。
- 公网访问已获批延期，不包含在本次实现中。

应用源码版本0.1.0；需求/设计配套版本0.7.1。不要在NAS实机门禁通过前宣称已在NAS部署完成。

## 源码功能

- 本地账号密码登录、数据库会话、个人数据隔离，无公开注册。
- 目的地列表/详情/编辑，内置旅行地点、地图点击选点、地址查询候选确认与无结果城市中心回退，打卡/归档与筛选。
- MapLibre 地图总览、缩略图气泡图钉与基本信息 Popover。
- 营业时间/商品文本、多项原币种费用、NAS私有图片上传/鉴权读取。
- 多地点计划、可空名称/日期、完成状态、四组排序。
- 重复目的地条目、时间/时区/停留、上下排序、相邻手动交通和费用；清除受影响交通前确认。
- 乐观锁冲突提示、用户修改串行化及持久化Docker配置。

没有原生客户端、自动路线/换汇、离线编辑、永久删除、公网隧道。

## 文档入口

| 文件 | 内容 |
|---|---|
| [使用说明](docs/user-guide.md) | 登录、目的地/图片/费用、计划/交通、打卡归档及错误处理 |
| [部署说明](docs/deployment.md) | Docker/Portainer、LAN HTTPS、初始化账号、持久化与手动备份 |
| [本地数据库与 DataGrip](docs/local-development.md) | 独立Docker开发DB、5433连接、专用secret、管理/迁移/启动命令 |
| [TODO](docs/todo.md) | 发布阻塞、地图/公网延期、后续产品和运维事项 |
| [免费地图方案对比](docs/map-options.md) | 前端地图插件（MapLibre/Leaflet/高德/Google/OpenLayers）与底图/检索数据源对比及选型建议 |
| [需求](docs/requirements.md) / [设计](docs/design.md) | 已确认范围、实际路径/模型/API/测试映射 |
| [变更记录](docs/change-log.md) / [Agent规则](AGENTS.md) | 决策来源、同步闭环及后续开发门禁 |
| [原始输入](original%20requirement.md) | 历史输入，保留未改 |

## 本地检查命令

需Node.js22。规则测试可直接运行，不需安装包或DB：

```sh
node --experimental-strip-types --test tests/*.test.ts
```

在获准安装依赖的人工环境完成安装后：

```sh
npm install
npm run typecheck
npm test
npm run build
```

本次agent没有重试或绕过此前安装拦截。当前项目已有用户提供的锁文件，需审核并执行构建/安全验证；Docker检测到锁会使用npm ci，尚未验证镜像构建。

无需.env的本项目本地管理脚本（当前数据库已运行，不需重新创建或删除卷）：

```sh
npm run local:db:up
npm run local:db:check
npm run local:db:migrate
# 按本地文档交互设置APP_USER_NAME/APP_USER_PASSWORD后：
npm run local:user:create
npm run local:dev
```

DataGrip：127.0.0.1:5433，Database/User均yumeiro_dev；密码只存本机私有Docker secret。详细步骤见本地文档。原db:migrate/user:create/dev脚本仍保留用于显式环境配置。

部署/密码安全设置详见部署文档；不要把真实密码放仓库/截图/聊天。生产默认Secure cookie，必须使用HTTPS。

## 下一步

用local:dev重启Web以注入已验证的本地DB连接，确认health为200，再执行登录/API/浏览器与生产构建验证；最后在获得NAS操作授权后部署、验证LAN与数据恢复。地图选型和公网访问不阻塞本版局域网任务，也不自动启动服务。
