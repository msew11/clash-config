// 固定规则：直接写完整的目标策略
// 优先于下面各组的规则
const CUSTOM_RULES = [
  //"DOMAIN,ip.net.coffee,DIRECT"
];

const CLAUDE_VPS_PROVIDER = "ClaudeVPS";
const CLAUDE_VPS_NODES = "^(🇺🇸 )?VPS-Claude-(WG|Trojan)$";

// 分组规则：脚本自动补上 targetGroupName
const ROUTING_GROUPS = [
  {
    targetGroupName: "🐎 牛马",
    include: [],
    exclude: [".*"],
    rules: [
      "DOMAIN-SUFFIX,niumatoken.com",
      "DOMAIN-SUFFIX,niumacode.cc"
    ]
  },
  {
    targetGroupName: "🌐 外网影音",
    include: [],
    exclude: [],
    fixedMembers: ["☀️ Claude-VPS"],
    includeAllProviders: true,
    rules: [
      "RULE-SET,Twitter",
      "RULE-SET,YouTube",
      "RULE-SET,Twitch"
    ]
  },
  {
    targetGroupName: "☀️ Claude-VPS",
    provider: CLAUDE_VPS_PROVIDER,
    include: [CLAUDE_VPS_NODES],
    exclude: [],
    fixedMembers: ["REJECT"],
    // 此组域名查询经同一策略组连接 Cloudflare DoH。
    dnsServer: "https://1.1.1.1/dns-query#☀️ Claude-VPS",
    rules: [
      "RULE-SET,Claude",
      "RULE-SET,OpenAI",
      "RULE-SET,Gemini",
      "RULE-SET,Google",
      "RULE-SET,GitHub"
    ]
  }
];

// 自动补上策略组名，保留末尾的规则选项
function addTarget(rule, targetGroupName) {
  const options = rule.match(/(?:,(?:no-resolve|src))+$/i);
  const base = options
    ? rule.slice(0, -options[0].length)
    : rule;

  return `${base},${targetGroupName}${options ? options[0] : ""}`;
}

function main(config) {
  const groups = Array.isArray(config["proxy-groups"])
    ? config["proxy-groups"]
    : [];

  const proxies = Array.isArray(config.proxies)
    ? config.proxies
    : [];

  const customGroups = [];

  // 每次执行都创建新数组，避免修改外面的 CUSTOM_RULES
  const rulesToPrepend = [...new Set(CUSTOM_RULES)];

  for (const item of ROUTING_GROUPS) {
    const includePatterns = (item.include || []).map(
      pattern => new RegExp(pattern, "i")
    );

    const excludePatterns = (item.exclude || []).map(
      pattern => new RegExp(pattern, "i")
    );

    const members = item.fixedMembers
      ? [...item.fixedMembers]
      : ["DIRECT", "REJECT"];

    for (const proxy of proxies) {
      const name = proxy && proxy.name;

      if (typeof name !== "string" || !name) continue;

      const included =
        includePatterns.length === 0 ||
        includePatterns.some(pattern => pattern.test(name));

      const excluded = excludePatterns.some(
        pattern => pattern.test(name)
      );

      if (included && !excluded && !members.includes(name)) {
        members.push(name);
      }
    }

    let target = groups.find(
      group => group.name === item.targetGroupName
    );

    if (target) {
      target.type = "select";
      target.proxies = members;
    } else {
      target = {
        name: item.targetGroupName,
        type: "select",
        proxies: members
      };

      groups.push(target);
    }

    if (item.provider) {
      target.use = [item.provider];
      target.filter = item.include[0];
    }

    if (item.includeAllProviders) {
      target["include-all-providers"] = true;
    }

    if (!customGroups.includes(target)) {
      customGroups.push(target);
    }

    for (const rule of item.rules || []) {
      const fullRule = addTarget(rule, item.targetGroupName);

      if (!rulesToPrepend.includes(fullRule)) {
        rulesToPrepend.push(fullRule);
      }
    }
  }

  const subscriptionGroups = groups.filter(group => !customGroups.includes(group));
  if (config["proxy-providers"]?.[CLAUDE_VPS_PROVIDER]) {
    for (const group of subscriptionGroups) {
      // 已启用全部代理集合的组会自动引入 ClaudeVPS。
      if (!group["include-all"] && !group["include-all-providers"]) {
        const use = group.use || [];
        if (!use.includes(CLAUDE_VPS_PROVIDER)) {
          group.use = [...use, CLAUDE_VPS_PROVIDER];
        }
      }

      // 保留机场的名称筛选，只给 VPS 节点开例外。
      if (group.filter) {
        const patterns = group.filter.split("`");
        if (!patterns.includes(CLAUDE_VPS_NODES)) {
          group.filter += "`" + CLAUDE_VPS_NODES;
        }
      }
      if (group["exclude-filter"]) {
        const guard = `\\A(?!${CLAUDE_VPS_NODES})[\\s\\S]*?`;
        group["exclude-filter"] = group["exclude-filter"].split("`").map(
          pattern => pattern.startsWith(guard) ? pattern : `${guard}(?:${pattern})`
        ).join("`");
      }
    }
  }

  // 自定义组置顶，顺序与 ROUTING_GROUPS 一致。
  config["proxy-groups"] = customGroups.concat(subscriptionGroups);

  // 固定规则 → 分组规则 → 订阅原有规则
  const oldRules = Array.isArray(config.rules)
    ? config.rules
    : [];

  config.rules = rulesToPrepend.concat(
    oldRules.filter(rule =>
      !rulesToPrepend.includes(rule) &&
      !/^RULE-SET,Claude,/i.test(rule)
    )
  );
  // DNS 与域名路由共用 rules 名单，避免重复维护。
  const dns = config.dns || (config.dns = {});
  const policy = dns["nameserver-policy"] || (dns["nameserver-policy"] = {});
  for (const item of ROUTING_GROUPS) {
    if (!item.dnsServer) continue;
    for (const rule of item.rules || []) {
      const [type, value] = rule.split(",");
      if (type === "RULE-SET") policy[`rule-set:${value}`] = item.dnsServer;
      else if (type === "DOMAIN-SUFFIX") policy[`+.${value}`] = item.dnsServer;
      else if (type === "DOMAIN") policy[value] = item.dnsServer;
    }
    // 仅检测用；不代表所有域名的 DNS 证据。
    if (item.targetGroupName === "☀️ Claude-VPS") {
      policy["whoami.ds.akahelp.net"] = item.dnsServer;
      policy["o-o.myaddr.l.google.com"] = item.dnsServer;
    }
  }

  return config;
}