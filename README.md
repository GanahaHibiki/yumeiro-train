# 梦色列车 · Little trip around the world

一个面向个人自托管部署的旅行计划与目的地收藏 Web 应用（适配桌面与手机浏览器），支持通过地图和列表整理想去的目的地、上传私有图片、并编排多城市旅行行程。

## 核心功能

- **目的地收藏与分类**：按国家 + 城市（可选地区）整理目的地，支持美食 / 景点 / 活动 / 购物 / 其他分类，记录营业时间、目标商品详情与多币种预计费用（原币种展示，不混币种加总）。
- **自定义旅行地点**：支持直接输入新的国家 + 城市（可选地区），经地图行政区候选确认后入库，并自动关联城市与下级地区筛选范围。
- **MapLibre 地图总览与选点**：
  - 全屏悬浮地图总览，以缩略图气泡图钉展示未归档目的地，点击弹出基本信息 Popover（支持查看详情、加入计划、打卡、归档）。
  - 支持地图内搜索店名 / 地址选点、点击地图任意位置实时反查更换选点信息，以及搜索无结果时自动回退至城市中心代表坐标。
  - 默认采用免 Key 开放地图方案（OpenFreeMap + Photon / Nominatim），并预留高德（`AMAP_WEB_KEY`）与自定义底图样式（`NEXT_PUBLIC_MAP_STYLE_URL`）扩展。
- **目的地图片管理**：私有目录存储与账号鉴权读取；完整等比展示不裁剪；手机高像素照片自动双层等比压缩（前端原生预压缩 + 后端自适应压缩，输出最长边 ≤ 2400px、≤ 10 MiB 的 WebP，自动去 EXIF 隐私元数据）。
- **旅行计划编排**：支持单个计划关联多个旅行地点、按时间与完成状态四组自动排序、重复添加目的地条目、维护计划时间/时区/预计停留、上下按钮调整顺序，以及手动维护相邻目的地间交通耗时、方式与原币种费用。
- **个人账号隔离**：本地账号密码登录（scrypt 加盐哈希 + 数据库会话 Cookie），无公开注册入口，支持多受信任 `APP_ORIGIN` 白名单。

## 技术栈

- **前端 / 服务端**：Next.js 16 (App Router) + React 19 + TypeScript + Node.js 22
- **地图**：MapLibre GL JS (`maplibre-gl` + `@vis.gl/react-maplibre`)
- **数据库 / 图片处理**：PostgreSQL 16 (`pg`) + `sharp`
- **容器与代理**：Docker Compose + Caddy（内网 HTTPS）

## 本地开发与启动

前置条件：**Node.js 22**、**Docker**。

```sh
# 1. 安装依赖
npm install

# 2. 启动本机独立开发数据库（PostgreSQL 16，绑定 127.0.0.1:5433）
npm run local:db:up
npm run local:db:check

# 3. 初始化表结构与默认地点目录
npm run local:db:migrate

# 4. 创建个人登录账号（密码 12–200 位）
read -r -p 'App username: ' APP_USER_NAME
read -r -s -p 'App password: ' APP_USER_PASSWORD
printf '\n'
export APP_USER_NAME APP_USER_PASSWORD
npm run local:user:create
unset APP_USER_NAME APP_USER_PASSWORD

# 5. 启动本地开发服务（默认 http://localhost:3000）
npm run local:dev
```

常用开发与管理命令：

```sh
npm run typecheck         # TypeScript 类型检查
npm test                  # 运行单元测试
npm run build             # Next.js 生产构建
npm run local:db:status   # 查看本地数据库容器状态
npm run local:db:stop     # 停止本地数据库（保留数据卷）
```

> 本地数据库管理工具（如 DataGrip）连接参数：Host `127.0.0.1`、Port `5433`、Database `yumeiro_dev`、User `yumeiro_dev`，密码保存在本机私有文件 `data/local-postgres/password`（macOS 可执行 `node scripts/local-db.mjs copy-password` 复制到剪贴板）。

## GitHub Actions CI 与镜像发布

工作流位于 `.github/workflows/ci.yml`，监听 `main` 分支的 push：

1. **Verify（自动）**：运行 `npm ci`、`npm run typecheck`、`npm test`、`npm run build`。
2. **Build and push Docker image（人工审批）**：Verify 通过后进入 `docker-publish` 环境等待审批；批准后才构建 `linux/amd64` 镜像并推送至 Docker Hub，拒绝或取消则不构建、不推送。推送标签为：
   - `latest`
   - `package.json` 中的版本号（如 `0.1.0`）
   - `sha-<短提交SHA>`（固定版本回溯用）

同一时间只保留最新一次发布：新提交到来时，旧的待审批或进行中的发布会被取消。

### 一次性仓库配置

1. GitHub 仓库 **Settings → Environments** 新建 `docker-publish`：
   - **Required reviewers**：添加你自己的 GitHub 账号（公开仓库免费套餐可用）。
   - **Deployment branches and tags**：限制为仅 `main`。
2. 在该 Environment 中添加 Secrets（不要放在仓库级或提交到代码中）：
   - `DOCKERHUB_USERNAME`：Docker Hub 用户名。
   - `DOCKERHUB_TOKEN`：Docker Hub Access Token（Read & Write 权限）。
3. 在 Docker Hub 创建公开仓库 `yumeiro-train`。

### 拉取已发布镜像（含 1ms 拉取加速）

1ms.run 仅提供拉取加速，不接收推送；推送只到 Docker Hub。国内 NAS 拉取时把域名前缀替换为 `docker.1ms.run`，保留命名空间与镜像名：

```sh
# 默认最新版
docker pull docker.1ms.run/<DockerHub用户名>/yumeiro-train:latest
# 或固定版本 / 提交
docker pull docker.1ms.run/<DockerHub用户名>/yumeiro-train:0.1.0
docker pull docker.1ms.run/<DockerHub用户名>/yumeiro-train:sha-<短提交SHA>
```

使用远程镜像部署时，在 `.env` 中把 `APP_IMAGE` 设为对应镜像地址，然后拉取并按镜像启动（保留数据卷，不重新本地构建）：

```sh
docker compose pull app
docker compose up -d --no-build
```

> 1ms 公共加速域名的匿名可用性、限流策略及登录要求以其官方文档为准，本仓库尚未在 NAS 上实测拉取；如不可用，可回退 Docker Hub 或其它镜像加速源，或在 NAS 上改回本地 `docker compose build app`。

## Docker 部署（自托管 / NAS）

项目提供 `Dockerfile`、`compose.yaml`、`Caddyfile` 与 `.env.example`（包含 `db`、`app`、`proxy` 三个服务，数据库与图片均通过独立命名卷持久化）。

### 1. 准备环境变量

复制 `.env.example` 为 `.env` 并填写本地配置（切勿提交 `.env`）：

| 变量 | 说明 |
|---|---|
| `DB_PASSWORD` | 数据库随机强密码（建议 32 位以上纯字母数字） |
| `APP_HOST` | 局域网访问主机名或 IP（不含协议和端口） |
| `LAN_BIND_IP` | 宿主监听的局域网接口 IP（默认 `127.0.0.1`） |
| `HTTPS_PORT` | 对外提供的 HTTPS 端口（默认 `8443`） |
| `APP_IMAGE` | 应用镜像名称与标签（默认 `yumeiro-train:0.1.0`；可改为 Docker Hub / `docker.1ms.run/<用户名>/yumeiro-train:<标签>` 已发布镜像） |
| `APP_ORIGIN`（可选） | 支持单个或英文逗号分隔的多个受信任 HTTPS Origin 白名单 |
| `AMAP_WEB_KEY`（可选） | 配置后中国大陆地址/POI 检索自动切换高德 Web 服务 |
| `NEXT_PUBLIC_MAP_STYLE_URL`（可选） | 自定义 MapLibre 矢量底图样式 URL |

### 2. 构建并启动服务

```sh
docker compose config --quiet
docker compose build app
docker compose up -d
docker compose ps
```

应用启动时会自动执行数据库迁移（`scripts/migrate.mjs`），健康检查地址为 `/api/v1/health`。

### 3. 初始化个人账号

```sh
read -r -p 'Username: ' APP_USER_NAME
read -r -s -p 'Password (12-200 chars): ' APP_USER_PASSWORD
printf '\n'
export APP_USER_NAME APP_USER_PASSWORD
docker compose exec -e APP_USER_NAME -e APP_USER_PASSWORD app node scripts/create-user.mjs
unset APP_USER_NAME APP_USER_PASSWORD
```

### 4. 信任内网 HTTPS 证书

默认 `Caddyfile` 使用 Caddy 内部 CA 提供局域网 HTTPS。可导出根证书（仅导出 `root.crt`，切勿泄露私钥）并安装信任到使用设备：

```sh
docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./lan-root.crt
```

随后通过 `https://<APP_HOST>:<HTTPS_PORT>/` 登录使用。升级或重启容器时请勿执行 `docker compose down -v`，以免删除持久化数据卷。
