# 本地恢复与继续开发

恢复后的项目沿用 GitHub 仓库 `https://github.com/dyhxxs/nova-chat` 的 `main` 分支。运行需要 Node.js 24 以上版本和 npm。GitHub 同步源码；数据库、上传文件、环境配置和恢复备份保存在本机。

## 本地数据与配置

- `data/`：从服务器恢复的当前网关数据库和全部上传附件。
- `services/gateway/.env`：本地网关配置，使用原服务器的 `SERVER_MASTER_KEY` 解密已保存的模型服务设置。
- `apps/mobile/.env`：开发客户端默认连接 `http://127.0.0.1:8787`。
- `.recovery/`：原始归档、SHA-256 校验清单、服务器文件快照、旧开发数据库、可移植数据备份和本地恢复报告。
- `services/gateway/data/`、`services/gateway/data-lan/`、`data-lan/`：之前电脑的开发数据库副本，保留供核对。当前网关读取根目录 `data/`。

网关工作目录为 `services/gateway`，所以其 `.env` 使用 `DATA_DIR=../../data`、`WEB_DIR=../../apps/mobile/dist/web`。本机使用 `HOST=127.0.0.1`，并关闭强制客户端升级限制。其他服务器模型配置与主密钥保留。

旧开发数据库中包含早期测试库，可能缺少当前备份工具要求的表；不要用它们覆盖当前生产数据副本。完整原始文件保留在 `.recovery/` 中。

账号密码文件 `github.txt`、`zhanghu.txt` 以及上述私有数据均已排除 Git。不要更换恢复的主密钥，否则原来的模型服务密钥将无法解密。

## 启动与开发

首次安装或依赖改变后，在项目根目录运行：

```powershell
npm ci
npm run build
npm run build:web
```

启动已构建的网关和网页：

```powershell
npm run local:start
```

Windows 启动命令通过 WMI 创建独立的隐藏后台进程，关闭启动终端后仍继续运行；守护进程会在网关异常退出后自动重启网关。注销或重启电脑后请再次运行启动命令。日志保存在 `.run/gateway-supervisor.out.log` 和 `.run/gateway-supervisor.err.log`。

浏览器打开 `http://127.0.0.1:8787`，用原 Nova Chat 账号登录。修改代码后的开发模式可以分别在两个终端启动：

```powershell
# 先停止后台网关，释放 8787 端口
npm run local:stop
npm run dev:gateway
```

```powershell
npm run web -w @nova-chat/mobile
```

前端由 Expo 提供开发服务，后端监听 8787。已构建网页需要再次运行 `npm run build:web` 才能包含前端修改。真机调试时，客户端网关地址应改为电脑局域网 IP，并调整网关监听地址；手机上的 `127.0.0.1` 指向手机自身。

## 验证与 GitHub 同步

```powershell
npm run verify
npm run build
npm run gateway:smoke -- http://127.0.0.1:8787

git pull --ff-only
git status
git add <需要提交的源码文件>
git commit -m "描述本次修改"
git push origin main
```

本机 GitHub 使用 Git Credential Manager 保存授权。代码修改后需要提交并推送，GitHub 才会更新。服务器上的线上服务仍独立运行；推送源码不会自动部署。

## 备份

```powershell
npm run gateway:backup -- --data-dir data --output-dir .recovery/manual-backup
npm run gateway:backup:verify -- --backup-dir .recovery/manual-backup
```

每次使用新的备份目录。还原时必须选择不存在的数据目录；环境配置也需要单独保留。

```powershell
npm run gateway:backup:restore -- --backup-dir .recovery/manual-backup --data-dir data-restored
```
