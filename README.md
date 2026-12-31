# 小家时光 · 自研家庭多账户高清图文日记本

专为家庭与有娃日常打造的私人多账户高清图文日记本——**零年费、零广告、数据 100% 归自己**，针对 2核2G / 3M 带宽 / 40GB 云服务器深度优化。

## 核心特性
- **多账户独立登录**：管理员统一创建账号（关闭公开注册），支持「管理员」「家庭成员（可写可看）」「长辈只读（仅看共享本）」三种角色。
- **私密本 + 共享「宝宝成长本」**：爸妈各有私密日记，共同维护宝宝成长时间线；填一次宝宝生日，每篇成长日记自动显示「宝宝 X 岁 X 个月 X 天」。
- **高清省空间图片引擎**：手机随手拍照或相册多选，自动生成 ~40 KB 列表缩略图（3M 带宽秒开）+ ~250 KB 2048px 高清展示图（40 GB 硬盘能存 10 万+ 张），同时支持按需勾选「保留 100% 未压缩原图」与自动识别 EXIF 拍摄日期。
- **日历回看 + 那年今日 + 高清照片墙 + 全文搜索**：支持按月历缩略图翻看、标签筛选、全屏高清灯箱与原图下载。
- **一键整库打包备份 (`.zip`)**：导出全部人类可读 Markdown 日记 + 高清/原图照片 + SQLite 数据库，随时拷回电脑永不锁死。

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
