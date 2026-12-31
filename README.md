# 小家时光 · 自研家庭多账户高清时光合集本

专为家庭与有娃日常打造的私人多账户高清照片合集本——**零年费、零广告、数据 100% 归自己**，以「合集」而非朋友圈流水账组织每一段珍贵回忆，针对 2核2G / 3M 带宽 / 40GB 云服务器深度优化。

## 核心特性
- **时光合集馆（按年份精装封面墙）**：拍完照片立即创建一个专属合集（支持单天或多日旅行区间），记录标题、日期、地点、细节故事与标签，精选置顶、按年份/标签/关键词（含照片备注）一秒找回回忆。
- **沉浸式合集画册 + 随时追加**：点进合集即可浏览画册详情或紧凑网格，支持**任选一张设为封面**、给**每张照片单独写一句细节备注**，以及随时一键**「追加新照片」**进同一个合集。
- **多账户独立登录与家庭共享**：管理员统一创建账号（关闭公开注册），支持「管理员」「家庭成员（可写可看、可共同往共享合集追加照片）」「长辈只读（仅看共享本）」三种角色；「宝宝成长本」自动显示宝宝月龄。
- **高清省空间图片引擎**：手机随手拍照或批量选图，自动支持 iPhone `.HEIC` 转换，生成 ~40 KB 缩略图（3M 带宽秒开）+ ~250 KB 2048px 高清图（40 GB 盘能存 10 万+ 张），并支持按需勾选「保留 100% 原图」与 EXIF 拍摄日期自动识别。
- **一键整库打包备份 (`.zip`)**：导出全部人类可读 Markdown 合集文档（含每张照片备注）+ 高清/原图照片 + SQLite 数据库，随时拷回电脑永不锁死。

## 一键更新已部署的阿里云服务器
如果阿里云服务器上已经部署过旧版本，在 Workbench 终端运行这一行即可无损升级（不会影响 `data/` 中的已有照片和日记）：
```bash
cd /opt/xiaojia-diary && git pull && bash /opt/xiaojia-diary/deploy/deploy-aliyun-ubuntu.sh
```

## 本地运行（Mac）
```bash
npm install
npm run build
npm start
# 浏览器打开 http://localhost:3000
```

## 一键部署到阿里云 Ubuntu 24.04（推荐）
1. 在阿里云 ECS 控制台 → 安全组 → 入方向，放行 **80**（和未来的 **443**）端口。
2. **方式 A（直接在阿里云网页终端 Workbench 一行命令拉取部署）**：
```bash
apt-get update && apt-get install -y git && git clone https://github.com/Tttyyyy361/-.git /opt/xiaojia-diary && bash /opt/xiaojia-diary/deploy/deploy-aliyun-ubuntu.sh
```
3. **方式 B（如果服务器访问 GitHub 较慢，直接从本机 Mac 一键推送部署）**：
```bash
bash deploy/push-to-server.sh 你的服务器公网IP
```
4. 部署完成后，手机浏览器打开 `http://你的服务器公网IP`，点分享 → **「添加到主屏幕」** 即可像原生 App 一样随时随地拍照写日记！

## 以后绑定域名配免费 HTTPS（可选）
等域名备案好并解析到服务器 IP 后，在服务器上执行：
```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d 你的域名
```
即可全自动配置永久免费 HTTPS 证书并自动续期。
