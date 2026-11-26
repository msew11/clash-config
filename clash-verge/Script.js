// 固定规则：直接写完整的目标策略
// 优先于下面各组的规则
const CUSTOM_RULES = [
  //"DOMAIN,ip.net.coffee,DIRECT"
];

const CLAUDE_VPS_GROUP = "☀️ Claude-VPS";
const MEDIA_GROUP = "🌐 外网影音";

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
    targetGroupName: MEDIA_GROUP,
    include: [],
    exclude: [".*"],
    fixedMembers: [CLAUDE_VPS_GROUP],
    rules: [
      "RULE-SET,Twitter",
      "RULE-SET,YouTube",
      "RULE-SET,Twitch"
    ]
  },
  {
    targetGroupName: CLAUDE_VPS_GROUP,
    provider: "ClaudeVPS",
    include: ["^(🇺🇸 )?VPS-Claude-(WG|Trojan)$"],
    exclude: [],
    fixedMembers: ["REJECT"],
    // 此组域名查询经同一策略组连接 Cloudflare DoH。
    dnsServer: `https://1.1.1.1/dns-query#${CLAUDE_VPS_GROUP}`,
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

function findMediaGroups(groups) {
  const parents = new Map(groups.map(group => [group.name, new Set()]));
  parents.set(MEDIA_GROUP, new Set());
  for (const group of groups) {
    for (const member of group.proxies || []) {
      parents.get(member)?.add(group);
    }
  }

  // 排除直接或间接引用影音组的订阅组，避免形成循环。
  const excluded = new Set([MEDIA_GROUP]);
  for (const name of excluded) {
    for (const parent of parents.get(name)) {
      excluded.add(parent.name);
    }
  }

  const available = groups.filter(group => !excluded.has(group.name));
  // 主节点选择通常是多个手动选择组共用的成员；不能唯一识别时不猜。
  const candidates = available.filter(group => {
    if (group.type !== "select") return false;
    let references = 0;
    for (const parent of parents.get(group.name)) {
      if (parent !== group && parent.type === "select" && ++references === 2) {
        return true;
      }
    }
    return false;
  });
  return (candidates.length === 1 ? candidates : available).map(group => group.name);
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

    if (item.targetGroupName === MEDIA_GROUP) {
      delete target.use;
      delete target["include-all"];
      delete target["include-all-proxies"];
      delete target["include-all-providers"];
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
  for (const group of subscriptionGroups) {
    // 嵌套策略组用 proxies 引用，不把代理集合的节点展开到订阅组。
    const members = (group.proxies || []).filter(name => name !== CLAUDE_VPS_GROUP);
    members.splice(1, 0, CLAUDE_VPS_GROUP);
    group.proxies = members;
  }

  const oldRules = Array.isArray(config.rules)
    ? config.rules
    : [];
  customGroups.find(group => group.name === MEDIA_GROUP).proxies.push(
    ...findMediaGroups(subscriptionGroups)
  );

  // 自定义组置顶，顺序与 ROUTING_GROUPS 一致。
  config["proxy-groups"] = customGroups.concat(subscriptionGroups);

  // 固定规则 → 分组规则 → 订阅原有规则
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
    if (item.targetGroupName === CLAUDE_VPS_GROUP) {
      policy["whoami.ds.akahelp.net"] = item.dnsServer;
      policy["o-o.myaddr.l.google.com"] = item.dnsServer;
    }
  }

  return config;
}