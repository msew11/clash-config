# 配置快照与使用边界

## 目录

```text
Claude.list                       # 原有公开规则集，保持路径不变
OpenAI.list
Twitter.list
shadowrocket/
  default.conf                    # 原始默认配置，逐字节复制
  claude-vps.conf                 # 完整定制配置，自定义路由与 Clash 脚本对齐
clash-verge/
  install.ps1                     # 安装全局符号链接和用户登录启动项
  profile-merge.yaml              # 全局覆写，ClaudeVPS 指向本机转发地址
  profile-routing.js              # 全局策略组、分流和 DNS 逻辑
  provider-relay.py               # 把 PowerToys 管理的订阅提供给本机 Mihomo
  PrivateFakeIP.list              # 本机私有 DNS 排除名单，Git 忽略
  PrivateDirect.list              # 本机私有直连规则，Git 忽略
```

小火箭默认配置是原始快照，定制配置在此维护。Clash Verge 的全局扩展从仓库本地检出目录直接读取。

## Shadowrocket

- `default.conf` 是原件快照，不要用定制内容覆盖。
- `claude-vps.conf` 是完整配置，不是模块；节点需要另外导入。导入后检查 `Claude-VPS` 组，并手动选择 VPS 节点；该组默认 REJECT。
- `🌐 外网影音` 分流 Twitter／X、YouTube、Twitch，首项及初始选择为现有 `Claude-VPS` 组，之后通过 `policy-regex-filter=.*` 纳入全部已导入节点。可直接选其他节点，或在 `Claude-VPS` 内先选 VPS；后者默认 REJECT，未选择时影音流量也会被拒绝。小火箭保留原有 `Claude-VPS` 名称，不改为 Clash 的 `☀️ Claude-VPS`。
- 更新后需重新导入或更新并启用 `claude-vps.conf`，使用“配置”全局路由；仅修改仓库文件不会改变手机当前配置。本次没有在手机上验证分组显示或实际出口。
- 分组嵌套、手动选择及正则筛选的格式参考 [Shadowrocket 社区配置示例](https://github.com/LOWERTOP/Shadowrocket/blob/main/lazy_group.conf)。
- 两份配置不含节点密码或订阅凭据。发布后可用完整配置的 Raw URL 导入。
- 手机测试只确认模块 `[Rule]` 生效；模块中的 `[Proxy Group]` 未实现预期的默认 REJECT 行为，曾显示机场节点。因此本目录不提供声称已通过验证的模块版本。
- 手机新建的测试模块不在本机源码中，本次未复制。`default.conf` 保持原样，`claude-vps.conf` 仅对齐自定义路由和 VPS 节点名筛选，没有改为模块方案。

## Clash Verge Rev

保留现有订阅和原地址，不绑定任何机场。`install.ps1` 把 Verge 的 `profiles/Merge.yaml` 和 `profiles/Script.js` 链接到仓库文件，不改订阅索引。脚本会启动本机节点转发，并加入 Windows 用户登录启动项，不用计划任务。

### 安装与更新

1. 在 **PowerToys → 环境变量**的用户变量（或正在生效的配置文件）里设置 `CLAUDE_VPS_URL`，内容为 `ClaudeVPS` 的 HTTPS 订阅地址。
2. 安装 Python 和 PowerShell 7。在仓库根目录运行 `pwsh -NoProfile -File .\clash-verge\install.ps1`。创建符号链接需要 Windows 开发者模式或相应权限。安装前会备份现有两份全局扩展；旧版专属扩展部署用户先按原迁移备份回退，避免两套脚本同时运行。
3. 以后直接编辑仓库或 `git pull`，再点订阅页右上角「重新激活订阅」，从现有订阅重建配置，不用等机场下载成功。点全局扩展卡片也会看到链接目标的内容；建议只查看，在仓库里编辑，不通过客户端保存。

Mihomo 的 `ClaudeVPS` 集合只请求 `http://127.0.0.1:8765/providers/ClaudeVPS.yaml`。服务在每次请求时读取 PowerToys 生效的用户变量，不记录真实地址；换 URL 后，等节点集合下次更新，或在代理集合里手动刷新，不需重启服务。右上角的订阅刷新与节点集合刷新是两回事。

如要撤回，从托盘退出 Verge，移除两条**链接**而不是仓库文件，把数据目录 `clash-config-global-backup-*` 中的 `Merge.yaml`、`Script.js` 恢复到 `profiles/`，并移除用户 Startup 中的 `Clash Config Provider Relay.lnk`、停止本机转发。旧备份可能含真实链接，不要上传。

`☀️ Claude-VPS` 绑定 `ClaudeVPS` 集合；`🌐 外网影音` 优先显示该组，可用时其次显示机场的自动选择组。`ip.net.coffee` 优先走直连。

### 本机私有规则

安装前，在本地 `clash-verge/` 目录放好以下两份 UTF-8 文件，Git 会忽略它们。`install.ps1` 把 Clash Verge 数据目录 `ruleset/` 下的同名文件链接到这两份文件；若已有旧文件，安装会先备份。换机器时，用私有渠道复制这两份文件，不要提交到 Git。

新机器请按 [Clash Verge Rev 部署说明](clash-verge/README.md) 准备依赖、私有文件和环境变量。

- `PrivateFakeIP.list`：每行一个精确匹配的域名，不使用 fake IP。
- `PrivateDirect.list`：每行一条 `DOMAIN,域名` 或 `DOMAIN-SUFFIX,域名`，不写 `DIRECT`；脚本统一指定直连。

修改这些文件后，在订阅页点「重新激活订阅」。

## 自定义分流已对齐

以 `clash-verge/profile-routing.js` 的分组规则顺序和 `profile-merge.yaml` 的规则集 URL 为准，`shadowrocket/claude-vps.conf` 的置顶规则为：

1. `niumatoken.com`、`niumacode.cc` → `🐎 牛马`。
2. Twitter、YouTube、Twitch 三个远程规则集 → `🌐 外网影音`，优先于后面的 Google 等通用规则。
3. Claude、OpenAI、Gemini、Google、GitHub 五个远程规则集，保持与 Clash 相同的顺序及 URL → 小火箭现有 `Claude-VPS` 组（Clash 中名为 `☀️ Claude-VPS`）。

VPS 节点筛选也接受 Clash 脚本支持的可选 `🇺🇸 ` 名称前缀；小火箭仍默认 REJECT，需手动选节点。其后保留原版默认规则，不迁移机场专属组或兜底配置。

对齐范围是自定义分流规则，不是完整客户端行为：Clash 脚本还生成分域名 DNS 策略，小火箭仍保留原始 system DNS 设置。未声称 DNS、远程规则下载和实际出口已通过手机验收。

## 历史快照验证

- 小火箭与 Clash 对齐的仅是数条公开分流规则的顺序和规则集 URL；本机专属规则、Clash 的 DNS 策略和机场策略组不迁入手机。

当前影音分流另做静态配置与远程规则匹配检查；手机上的导入、分组排序、手动选择及实际出口仍需在 Shadowrocket 中验证。
