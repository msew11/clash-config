# Clash Verge Rev · Windows 部署

现有机场订阅及订阅地址不变。Verge 的两份全局扩展和两份本机规则集通过符号链接读取本目录；Clash Verge 仍负责更新机场订阅，Mihomo 负责更新代理集合和远程规则集。

## 新机器安装

1. 安装并启动一次 Clash Verge Rev，导入并启用你自己的机场订阅。另安装 Python（确保 `pythonw.exe` 在 `PATH`）、PowerShell 7.2 或更新版本，以及 PowerToys。创建文件符号链接需要 Windows 开发者模式或有相应权限的终端。
2. 克隆 `clash-config` 到一个长期保留的目录。用私有渠道从旧机器复制 `PrivateFakeIP.list`、`PrivateDirect.list` 到本仓库的 `clash-verge/`，不要通过 Git 传输。如果重新录入，保存为 UTF-8：
   - `PrivateFakeIP.list`：每行一个精确域名，不填规则类型或策略，例如 `host.example.invalid`。
   - `PrivateDirect.list`：每行 `DOMAIN,域名` 或 `DOMAIN-SUFFIX,域名`，不追加 `,DIRECT`；例如 `DOMAIN,host.example.invalid` 或 `DOMAIN-SUFFIX,example.invalid`。
3. 在 **PowerToys → 环境变量 → 用户变量**设置 `CLAUDE_VPS_URL`，填 `ClaudeVPS` 的完整 HTTPS 订阅地址。若使用 PowerToys 配置文件，保存并启用它。不要把真实地址写进 YAML、JS 或 Git。
4. 在仓库根目录打开 PowerShell 7，执行：

   ```powershell
   pwsh -NoProfile -File .\clash-verge\install.ps1
   ```

   安装器会检查本机转发能否访问上游，备份被替换的文件并创建符号链接。转发只监听 `127.0.0.1:8765`，随当前用户登录启动，不建计划任务。若安装提示旧版专属扩展部署，先用原迁移备份恢复，再重试。
5. 回到 Verge 订阅页，点击右上角 **「重新激活订阅」**（火焰图标）应用配置。无需改原订阅地址，也无需先下载机场订阅。如果端口已被占用，先停止占用进程或移除冲突配置；上游检测失败时，检查 PowerToys 变量和网络。

## 更新与排查

- 改 `profile-merge.yaml`、`profile-routing.js` 或两份私有规则文件后，点击 **「重新激活订阅」**。GitHub 的公开配置有新版本时，先 `git pull`。两个全局扩展卡片打开的是链接目标的内容；建议在仓库里编辑，不在 Verge 编辑器中保存。
- 改 `CLAUDE_VPS_URL` 后，等待 `ClaudeVPS` 下一次更新，或在 Verge 的代理集合中手动刷新 `ClaudeVPS`。不用重装或重启转发。右上角 **「更新所有订阅」**下载的是机场订阅，不等于重新加载本机规则。
- 只检查本机转发进程是否在线，不打印订阅内容：

   ```powershell
   (Invoke-WebRequest http://127.0.0.1:8765/healthz -NoProxy).StatusCode
   ```

- 如需撤回，退出 Verge，移除数据目录中相应的符号链接，不要删除链接目标。将安装备份中的 `Merge.yaml`、`Script.js` 还原到 `profiles/`，原本存在的两份 `.list` 还原到 `ruleset/`。移除 Windows 用户 Startup 中的 `Clash Config Provider Relay.lnk` 并停止本机转发进程。备份可能含私有信息，不要上传。
