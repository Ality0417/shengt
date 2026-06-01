const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT_DIR = __dirname;
const OUTPUT_DIR = path.join(ROOT_DIR, "output");
const ENV_PATH = path.join(ROOT_DIR, ".env");

function loadEnvFile(filePath = ENV_PATH) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function timestamp() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "-",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0")
  ].join("");
}

function asInt(value, fallback) {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asBool(value, fallback = false) {
  if (value == null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function getByPath(source, pointer) {
  if (!pointer) return source;
  return pointer.split(".").reduce((acc, key) => {
    if (acc == null) return undefined;
    return /^\d+$/.test(key) ? acc[Number(key)] : acc[key];
  }, source);
}

async function postJson(url, { headers, body }) {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${text}`);
  }
  return data;
}

function classifyRequest(request) {
  const text = String(request || "").toLowerCase();
  const ecommerce = [
    "\u7535\u5546", "\u5546\u54c1", "\u4ea7\u54c1", "\u5ba3\u4f20",
    "\u5356\u70b9", "\u624b\u673a\u58f3", "iphone", "\u4fc3\u9500", "\u5e7f\u544a"
  ];
  const fantasy = [
    "\u52a8\u6f2b", "\u89d2\u8272", "\u6cd5\u76f8", "\u5929\u5730",
    "\u6218\u6597", "\u70ed\u8840", "\u4fee\u4ed9", "\u56fd\u6f2b", "\u53d8\u8eab"
  ];
  const actionShowcase = [
    "\u6ed1\u677f", "\u800d\u5e05", "\u8fd0\u52a8", "\u8dd1\u9177",
    "\u8df3\u821e", "\u9a91\u884c", "\u8f6c\u5708", "\u51fa\u573a", "\u52a8\u4f5c"
  ];
  if (ecommerce.some(word => text.includes(word))) return "ecommerce";
  if (fantasy.some(word => text.includes(word))) return "character_fantasy";
  if (actionShowcase.some(word => text.includes(word))) return "action_showcase";
  return "general_story";
}

function distributeDurations(totalDuration, shotCount) {
  const total = Math.max(1, asInt(totalDuration, 10));
  const count = Math.max(1, asInt(shotCount, 1));
  const base = Math.floor(total / count);
  const remainder = total % count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

function includesAny(text, words) {
  return words.some(word => text.includes(word));
}

function pickFirst(text, pairs, fallback) {
  const found = pairs.find(([word]) => text.includes(word));
  return found ? found[1] : fallback;
}

function analyzeCreativeBrief(input) {
  const request = String(input.request || "");
  const text = request.toLowerCase();
  const isVertical = input.aspectRatio === "9:16";
  const platformTone = {
    douyin: "抖音节奏，开场 1 秒强钩子，动作明确，画面冲击强",
    xiaohongshu: "小红书质感，生活方式氛围，干净审美，软种草表达",
    kuaishou: "快手节奏，卖点直接，动作清楚，信息容易看懂",
    bilibili: "B 站质感，镜头连续性更强，偏电影化叙事"
  }[input.platform] || "短视频节奏，信息清楚，镜头干净";

  if (input.videoType === "ecommerce") {
    const product = pickFirst(text, [
      ["iphone", "iPhone 手机壳"],
      ["\u624b\u673a\u58f3", "手机壳"],
      ["\u8033\u673a", "耳机"],
      ["\u9999\u6c34", "香水"],
      ["\u978b", "鞋"],
      ["\u5305", "包"]
    ], "上传的商品");
    const sellingPoints = [
      ["\u900f\u660e", "透明材质的通透感"],
      ["\u9632\u6454", "防摔保护和高出边缘"],
      ["\u78c1\u5438", "磁吸圈对位和吸附感"],
      ["\u8d85\u8584", "轻薄手感"],
      ["\u9ad8\u7ea7", "高级质感"],
      ["\u5973", "时尚搭配感"],
      ["\u5e74\u8f7b", "年轻数码生活方式"]
    ].filter(([word]) => text.includes(word)).map(([, value]) => value);
    return {
      product,
      audience: input.audience || pickFirst(text, [["\u5e74\u8f7b", "年轻数码用户"], ["\u5973", "注重穿搭和质感的用户"]], "目标购买用户"),
      intent: request,
      style: pickFirst(text, [
        ["\u9ad8\u7ea7", "高级极简科技广告"],
        ["\u6f6e", "潮流社媒电商广告"],
        ["\u79d1\u6280", "干净未来感科技广告"],
        ["\u751f\u6d3b", "温暖生活方式产品短片"]
      ], "高级电商短视频"),
      visualFocus: sellingPoints.length ? sellingPoints.join("、") : "材质、轮廓、保护细节和上手质感",
      platformTone,
      composition: isVertical ? "竖屏构图，商品居中安全区，适合手机端观看" : "横屏电影感商品构图"
    };
  }

  if (input.videoType === "character_fantasy") {
    const powerForm = pickFirst(text, [
      ["\u6cd5\u76f8\u5929\u5730", "顶天立地的巨大神圣法相"],
      ["\u6cd5\u76f8", "角色背后的巨大神圣法相"],
      ["\u53d8\u8eab", "逐步爆发的变身气场"],
      ["\u6218\u6597", "战斗能量爆发"],
      ["\u4fee\u4ed9", "修仙灵力法相"]
    ], "电影感能量显化");
    const mood = pickFirst(text, [
      ["\u5e05", "帅气、压迫、英雄感"],
      ["\u71c3", "高燃、爆发、强冲击"],
      ["\u9ed1\u6697", "黑暗神话、压迫感"],
      ["\u4ed9", "仙气、玄妙、飘逸"]
    ], "英雄感和电影感");
    const environment = pickFirst(text, [
      ["\u7af9\u6797", "雨夜竹林"],
      ["\u57ce\u5e02", "霓虹城市天台"],
      ["\u96ea", "雪山战场"],
      ["\u706b", "燃烧战场"],
      ["\u6d77", "风暴海崖"]
    ], "辽阔神话战场");
    return {
      subject: "上传的动漫角色",
      intent: request,
      powerForm,
      mood,
      environment,
      style: pickFirst(text, [
        ["\u56fd\u6f2b", "国漫电影感玄幻风格"],
        ["\u65e5\u6f2b", "日漫热血战斗风格"],
        ["3d", "风格化 3D 动漫电影感"],
        ["\u5199\u5b9e", "半写实电影玄幻风格"]
      ], "电影感动漫玄幻风格"),
      platformTone,
      composition: isVertical ? "竖屏英雄构图，低机位居中，法相在背后完整可见" : "横屏低机位电影构图，角色与法相层次清晰"
    };
  }

  return {
    subject: "上传的参考主体",
    intent: request,
    style: pickFirst(text, [
      ["\u7535\u5f71", "电影感叙事短片"],
      ["\u6cbb\u6108", "温暖治愈短片"],
      ["\u79d1\u6280", "干净未来感短片"],
      ["\u590d\u53e4", "复古编辑部风格短片"]
    ], "电影感短视频"),
    platformTone,
    composition: isVertical ? "竖屏手机端构图" : "横屏电影感构图"
  };
}

function buildStagePlan(input, brief) {
  const text = String(input.request || "").toLowerCase();
  if (input.videoType === "ecommerce") {
    const base = [
      ["开场钩子", `用清晰、有质感的商品亮相开场，第一眼就让观众知道这是${brief.product}，并贴合用户需求：${brief.intent}`],
      ["外观证据", `展示${brief.product}的真实外形、边缘、开孔、厚度和参考图中的关键设计，重点突出${brief.visualFocus}`],
      ["使用场景", `把${brief.product}放进${brief.audience}会认可的真实使用场景里，避免像棚拍空镜一样单薄`],
      ["卖点强化", `把用户最关心的卖点做成可看见的动作或光影变化：${brief.visualFocus}`],
      ["收束转化", "用干净的商品定格结尾，形成一条完整的电商宣传短片"]
    ];
    if (includesAny(text, ["\u9632\u6454", "\u4fdd\u62a4"])) {
      base.splice(2, 0, ["保护力演示", "用不破坏商品的方式表现防摔保护，例如轻微落放、边角缓冲、边缘高出屏幕的特写"]);
    }
    return base;
  }

  if (input.videoType === "character_fantasy") {
    const base = [
      ["角色定场", "先交代上传角色的脸型、发型、服装、主色调和轮廓，确保观众认得出就是参考图角色"],
      ["气场觉醒", `把用户需求转化为第一波可见能量：${brief.powerForm}`],
      ["空间放大", `把场景扩展到${brief.environment}，让角色和能量层次变大，画面有天地尺度`],
      ["招式爆发", `围绕“${brief.intent}”设计最关键的${brief.mood}动作爆点`],
      ["冲击定格", "用角色和法相同时清楚可见的电影级冲击帧结尾"]
    ];
    if (includesAny(text, ["\u6cd5\u76f8", "\u5929\u5730"])) {
      base.splice(3, 0, ["法相降临", `让${brief.powerForm}在角色背后完整显现，形成巨大的压迫感和神圣尺度`]);
    }
    return base;
  }

  if (input.videoType === "action_showcase") {
    return [
      ["低机位出场", `用低机位建立上传主体的形象和姿态，明确这是“${brief.intent}”的动作短片`],
      ["推板起步", "让主体开始滑行，画面重点从静态介绍转入速度感和姿态控制"],
      ["压弯加速", "通过转弯、压低重心、衣物或配件随风摆动，表现耍帅和运动节奏"],
      ["动作爆点", "设计一个最有记忆点的滑板动作或帅气瞬间，例如小跳、转身、擦镜而过或高光定格"],
      ["帅气定格", "用可做封面的英雄式定格收尾，主体清楚、姿态好看、画面干净"]
    ];
  }

  return [
    ["开场钩子", `根据用户需求介绍上传主体：${brief.intent}`],
    ["细节建立", "展示主体最重要的外观细节，并保持参考图一致性"],
    ["动作推进", "加入用户要求的主要动作、情绪或变化"],
    ["视觉高潮", "给出最强的画面回报"],
    ["结尾定格", "用干净可用的最终镜头收束"]
  ];
}

function getShotDirection(input, brief, stage, index) {
  if (input.videoType === "ecommerce") {
    const directions = {
      "开场钩子": {
        imageFocus: `商品占画面中心 70%，以 45 度角展示${brief.product}的完整轮廓，背景干净，留出适合短视频封面的安全区。`,
        camera: "从轻微虚焦快速拉到清晰，随后做 10 度以内的慢速环绕。",
        motion: "一束柔和高光从商品边缘滑过，先让观众看清整体外观，再看见材质反光。"
      },
      "外观证据": {
        imageFocus: `微距特写商品边缘、开孔、按钮位和厚度，让${brief.visualFocus}成为画面主体。`,
        camera: "微距镜头沿商品边缘横向滑动，最后停在最关键卖点处。",
        motion: "边缘轮廓被光线勾出，开孔和细节保持锐利，不加入多余手部动作。"
      },
      "保护力演示": {
        imageFocus: "商品放在干净桌面或手机旁，突出边角缓冲和高出屏幕的保护结构。",
        camera: "镜头低角度贴近边角，模拟轻放或轻触，不做暴力摔落。",
        motion: "商品轻轻落到桌面，边角位置有细微震动和光泽变化，表现保护感但不夸张。"
      },
      "使用场景": {
        imageFocus: `${brief.product}安装在手机上或被手持，场景符合${brief.audience}的日常使用。`,
        camera: "从手部拿起开始，平稳跟随到上手展示，再轻微推近。",
        motion: "手部自然转动手机，展示握持感和侧边线条，避免手指畸形。"
      },
      "卖点强化": {
        imageFocus: `把${brief.visualFocus}作为单一画面中心，不要同时堆太多元素。`,
        camera: "镜头由局部特写拉到半全景，形成卖点到整体的视觉解释。",
        motion: "光扫、反射、轻微旋转或磁吸对位动作只服务一个核心卖点。"
      },
      "收束转化": {
        imageFocus: "商品正面或 3/4 角度稳定定格，背景简洁，适合做广告结尾封面。",
        camera: "慢速后退一点点，最后完全稳定定格。",
        motion: "最后 0.5 秒保持商品静止，让观众记住外观和质感。"
      }
    };
    return directions[stage] || directions["卖点强化"];
  }

  if (input.videoType === "character_fantasy") {
    const directions = {
      "角色定场": {
        imageFocus: "角色半身或全身低机位构图，脸、发型、服装和主色调必须清楚，背后只出现能量预兆。",
        camera: "镜头从脚边气浪推到角色脸部，最后停在眼神或姿态上。",
        motion: "衣摆和头发被微弱能量吹动，地面尘埃轻起，法相暂不完全出现。"
      },
      "气场觉醒": {
        imageFocus: "角色站在画面中心，脚下出现能量阵或气浪，背后开始出现法相轮廓。",
        camera: "快速推近后轻微环绕，制造能量包围角色的感觉。",
        motion: "能量从脚下向上攀升，粒子围绕角色旋转，眼神或武器出现高光。"
      },
      "空间放大": {
        imageFocus: `${brief.environment}被拉开，角色变小但仍清楚，背后的${brief.powerForm}开始占据天空。`,
        camera: "镜头从角色身后拉远并上升，展示天地尺度。",
        motion: "云层、雪雾、火光或风暴被能量推开，空间压迫感逐步增强。"
      },
      "法相降临": {
        imageFocus: `${brief.powerForm}完整出现在角色背后，法相比角色巨大，但不能遮住角色主体。`,
        camera: "低机位仰拍上摇，从角色背影摇到法相头部，再回到角色正面。",
        motion: "法相缓慢睁眼或抬手，巨大能量轮廓从背景压下来，粒子向外爆开。"
      },
      "招式爆发": {
        imageFocus: "角色做出最帅的攻击或释放姿态，法相同步做出同方向动作，形成大小呼应。",
        camera: "快速横移加轻微震动，在冲击点做一帧定格。",
        motion: "能量波向前爆发，衣摆和发丝剧烈运动，背景被冲击波撕开层次。"
      },
      "冲击定格": {
        imageFocus: "角色和法相同时清楚可见，画面是可做封面的英雄式定格。",
        camera: "镜头缓慢推近后完全停住，保留冲击帧。",
        motion: "粒子慢慢漂浮，光芒从角色背后扩散，最后画面稳定。"
      }
    };
    return directions[stage] || directions["招式爆发"];
  }

  if (input.videoType === "action_showcase") {
    const directions = {
      "低机位出场": {
        imageFocus: "主体站在滑板上或滑板旁，低机位广角构图，主体姿态清楚，滑板轮廓完整可见，背景不要抢主体。",
        camera: "镜头从滑板轮子附近低机位向上推进到主体，最后停在主体帅气姿态上。",
        motion: "滑板轮子轻微转动，衣物或毛发有轻微风感，先建立主体和滑板关系。"
      },
      "推板起步": {
        imageFocus: "主体一脚踩板一脚发力，重心前倾，画面能看出即将启动的动作方向。",
        camera: "镜头贴近地面跟随滑板向前移动，保持主体在画面中心。",
        motion: "脚部蹬地后滑板开始前进，轮子转动清楚，背景产生轻微速度线或运动模糊。"
      },
      "压弯加速": {
        imageFocus: "主体压低重心做转弯动作，滑板倾斜，姿态有速度感和控制感。",
        camera: "镜头横向跟拍并轻微环绕，突出转弯弧线。",
        motion: "滑板沿弧线滑过，地面有轻微摩擦痕迹，主体保持平衡，动作流畅。"
      },
      "动作爆点": {
        imageFocus: "主体做出最帅的动作瞬间，滑板略微离地或擦镜而过，表情/姿态有自信感。",
        camera: "镜头快速推进到动作爆点，在最高点或最近点做一帧冲击定格。",
        motion: "滑板弹起或快速掠过镜头，背景拉出速度感，主体轮廓仍然清晰。"
      },
      "帅气定格": {
        imageFocus: "主体完成动作后站稳，滑板停在脚下或手边，画面适合作为封面。",
        camera: "镜头缓慢后退并稳定，最后定格在主体完整姿态。",
        motion: "尘埃或光线缓慢落下，主体保持帅气姿态，最后画面稳定。"
      }
    };
    return directions[stage] || directions["动作爆点"];
  }

  const general = [
    {
      imageFocus: "用清楚构图介绍上传主体，主体占画面中心。",
      camera: "平稳推进，让观众看清主体。",
      motion: "只加入轻微环境运动，先建立主体。"
    },
    {
      imageFocus: "突出主体最重要的细节。",
      camera: "局部特写横移或微距推进。",
      motion: "细节随光线变化变得更清楚。"
    },
    {
      imageFocus: "展示用户要求的主要动作或情绪。",
      camera: "跟随主体动作移动。",
      motion: "动作要明确，不要让主体漂移。"
    },
    {
      imageFocus: "给出视觉高潮画面。",
      camera: "快速推进或拉远形成冲击。",
      motion: "动态最强，但主体仍然清晰。"
    },
    {
      imageFocus: "稳定收尾定格。",
      camera: "慢速稳定后停住。",
      motion: "最后保留干净画面。"
    }
  ];
  return general[Math.min(index, general.length - 1)];
}

function buildDryRunScript(input) {
  const durations = distributeDurations(input.duration, input.shots);
  const brief = analyzeCreativeBrief(input);
  const plan = buildStagePlan(input, brief);
  if (input.videoType === "ecommerce") {
    return {
      video_type: "ecommerce",
      creative_brief: brief,
      creative_strategy: `需求分析：这是一个电商宣传视频。核心主体是${brief.product}，必须严格参考上传图片的外观、颜色、材质、比例和开孔细节。创作重点是把“${brief.intent}”转化为${brief.audience}能立刻理解的卖点画面，重点表现${brief.visualFocus}。`,
      style_lock: `${brief.style}，${brief.platformTone}，${brief.composition}，真实商品质感，主体外观全片一致`,
      shots: Array.from({ length: input.shots }, (_, index) => {
        const [stage, goal] = plan[Math.min(index, plan.length - 1)] || plan[plan.length - 1];
        const direction = getShotDirection(input, brief, stage, index);
        return {
          shot_id: `shot_${String(index + 1).padStart(2, "0")}`,
          stage,
          duration_sec: durations[index],
          scene_desc: `${stage}：${goal}。画面重点：${direction.imageFocus}`,
          image_prompt: `画面提示词：参考图锁定，主体为${brief.product}。用户需求：${input.request}。本镜头目标：${goal}。静态关键帧构图：${direction.imageFocus}。重点表现：${brief.visualFocus}。画面风格：${brief.style}，${brief.composition}。要求商品颜色、材质、开孔、边缘、轮廓、比例与参考图一致；干净背景，真实产品摄影，柔和轮廓光，高级电商质感。不要额外品牌 logo，不要文字贴片，不要虚构认证。`,
          video_prompt: `视频提示词：根据“${input.request}”生成电商短视频镜头。镜头阶段：${stage}。镜头目标：${goal}。镜头运动：${direction.camera} 主体一致性：全程保持上传${brief.product}的颜色、材质、开孔、边缘、轮廓和比例，不要换款。动态细节：${direction.motion} 同时突出${brief.visualFocus}。灯光：${brief.style}，干净商业布光，商品清晰。平台节奏：${brief.platformTone}。反向提示词：商品变形、开孔错误、多余 logo、虚假认证、虚假销量、文字乱码、手指畸形、低清晰度、过度磨皮、背景杂乱。`,
          transition: "匹配剪辑",
          audio_hint: "轻快科技感节奏，干净的 whoosh 转场，商品出现时有轻微点击音"
        };
      })
    };
  }

  if (input.videoType === "character_fantasy") {
    return {
      video_type: "character_fantasy",
      creative_brief: brief,
      creative_strategy: `需求分析：这是一个角色幻想视频。核心主体是${brief.subject}，必须锁定参考图角色的脸型、发型、服装、主色调和轮廓。用户想要“${brief.intent}”，所以视频要围绕${brief.powerForm}展开，场景为${brief.environment}，整体情绪是${brief.mood}。`,
      style_lock: `${brief.style}，${brief.mood}，${brief.platformTone}，${brief.composition}，角色设定一致，体积光，冲击帧`,
      shots: Array.from({ length: input.shots }, (_, index) => {
        const [stage, goal] = plan[Math.min(index, plan.length - 1)] || plan[plan.length - 1];
        const direction = getShotDirection(input, brief, stage, index);
        return {
          shot_id: `shot_${String(index + 1).padStart(2, "0")}`,
          stage,
          duration_sec: durations[index],
          scene_desc: `${stage}：${goal}。画面重点：${direction.imageFocus}`,
          image_prompt: `画面提示词：参考图角色锁定，主体为${brief.subject}。用户需求：${input.request}。本镜头目标：${goal}。静态关键帧构图：${direction.imageFocus}。法相/能量形态：${brief.powerForm}。场景：${brief.environment}。情绪：${brief.mood}。风格：${brief.style}，${brief.composition}。要求保持参考图角色的脸型、发型、服装、主色调、武器或配饰一致；体积光，粒子能量，冲击帧，国漫电影感。`,
          video_prompt: `视频提示词：根据“${input.request}”生成角色幻想短视频镜头。镜头阶段：${stage}。镜头目标：${goal}。镜头运动：${direction.camera} 主体一致性：全程保持上传角色的脸型、发型、服装、轮廓、主色调和身份特征，不要换脸不要换衣服。动态细节：${direction.motion} 灯光：${brief.style}，体积光，轮廓光，角色面部清晰可辨。场景：${brief.environment}。反向提示词：换脸、服装变化、五官崩坏、多手多脚、手指畸形、法相遮住主体、角色模糊、低清晰度、画面脏乱、过度曝光。`,
          transition: "能量闪白转场",
          audio_hint: "低频鼓点，能量升腾音，法相出现时加入电影冲击音"
        };
      })
    };
  }

  return {
    video_type: input.videoType === "action_showcase" ? "action_showcase" : "general_story",
    creative_brief: brief,
    creative_strategy: `需求分析：根据用户需求“${brief.intent}”制作参考图一致的短视频。重点是保持上传主体的身份、颜色、材质和比例，同时把用户要求转化为清楚的镜头动作。`,
    style_lock: `${brief.style}，${brief.platformTone}，${brief.composition}，参考图主体一致`,
    shots: Array.from({ length: input.shots }, (_, index) => {
      const [stage, goal] = plan[Math.min(index, plan.length - 1)] || plan[plan.length - 1];
      const direction = getShotDirection(input, brief, stage, index);
      return {
        shot_id: `shot_${String(index + 1).padStart(2, "0")}`,
        stage,
        duration_sec: durations[index],
        scene_desc: `${stage}：${goal}。画面重点：${direction.imageFocus}`,
        image_prompt: `画面提示词：参考图主体锁定。用户需求：${input.request}。本镜头目标：${goal}。静态关键帧构图：${direction.imageFocus}。风格：${brief.style}，${brief.composition}。保持上传主体的身份、颜色、材质和比例一致，画面干净，主体清晰。`,
        video_prompt: `视频提示词：根据“${input.request}”生成短视频镜头。镜头阶段：${stage}。镜头目标：${goal}。镜头运动：${direction.camera} 主体一致性：保持上传参考主体的身份、颜色、材质和比例。动态细节：${direction.motion} 灯光：${brief.style}。反向提示词：主体漂移、变形、颜色错误、文字乱码、低清晰度、画面杂乱。`,
        transition: "干净剪切",
        audio_hint: "电影感短视频音效"
      };
    })
  };
}

function normalizeScript(script, input) {
  const shots = Array.isArray(script.shots) ? script.shots.slice(0, input.shots) : [];
  return {
    video_type: script.video_type || input.videoType,
    creative_brief: script.creative_brief || null,
    creative_strategy: script.creative_strategy || "",
    style_lock: script.style_lock || "",
    shots: shots.map((shot, index) => ({
      shot_id: shot.shot_id || `shot_${String(index + 1).padStart(2, "0")}`,
      stage: shot.stage || `Shot ${index + 1}`,
      duration_sec: asInt(shot.duration_sec, Math.max(2, Math.round(input.duration / input.shots))),
      scene_desc: String(shot.scene_desc || "").trim(),
      image_prompt: String(shot.image_prompt || shot.img_prompt || "").trim(),
      video_prompt: String(shot.video_prompt || "").trim(),
      transition: shot.transition || "cut",
      audio_hint: shot.audio_hint || ""
    }))
  };
}

function buildSystemPrompt() {
  return [
    "你是资深 AI 视频导演、广告创意总监和提示词工程师。",
    "请根据上传参考图和用户文字需求，生成严格 JSON 格式的中文分镜方案。",
    "必须先分析用户想要的视频类型、主体、风格、场景、动作、卖点或视觉目标。",
    "必须保持参考图主体一致：身份、脸型、发型、服装、颜色、材质、比例、开孔、轮廓和关键细节不能漂移。",
    "角色幻想视频要强调角色一致性、镜头调度、法相/能量形态、动作节奏、空间尺度和电影感。",
    "电商视频要强调商品真实可见、材质卖点、使用场景、展示节奏、转化导向，不要虚构认证、销量或官方授权。",
    "只输出 JSON，不要 markdown，不要解释。",
    "JSON 必须包含 video_type, creative_brief, creative_strategy, style_lock, shots。",
    "shots 数组中每项必须包含 shot_id, stage, duration_sec, scene_desc, image_prompt, video_prompt, transition, audio_hint。",
    "所有 stage、scene_desc、image_prompt、video_prompt、transition、audio_hint 都必须使用中文。",
    "每条 video_prompt 必须明确包含：镜头运动、主体一致性、动态细节、灯光、反向提示词。"
  ].join("\n");
}

function buildUserPrompt(input) {
  return [
    `用户需求：${input.request}`,
    `自动分类：${input.videoType}`,
    `分镜数量：${input.shots}`,
    `总时长：${input.duration} 秒`,
    `发布平台：${input.platform}`,
    `画幅：${input.aspectRatio}`,
    `目标受众：${input.audience || "未指定"}`,
    "上传图片会作为下游图片/视频节点的参考图，请在提示词里明确要求锁定参考图主体。",
    "请输出严格 JSON，字段和值尽量使用中文。"
  ].join("\n");
}

function extractJsonObject(text) {
  const trimmed = String(text || "").trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const match = trimmed.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM did not return a JSON object");
  return JSON.parse(match[0]);
}

async function generateScript(input, cfg) {
  if (cfg.dryRun) return buildDryRunScript(input);
  const data = await postJson(cfg.llmBaseUrl, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.llmApiKey}`
    },
    body: {
      model: cfg.llmModel,
      temperature: 0.7,
      messages: [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: buildUserPrompt(input) }
      ]
    }
  });
  return normalizeScript(extractJsonObject(getByPath(data, "choices.0.message.content")), input);
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => runner()));
  return results;
}

async function generateImages(script, input, cfg) {
  return runWithConcurrency(script.shots, cfg.concurrency, async shot => {
    const imageTaskPrompt = [
      "【图片任务】生成本镜头的静态关键帧/参考图。",
      shot.image_prompt,
      `风格锁定：${script.style_lock}`,
      "输出要求：只生成一张可作为图生视频首帧的高质量静态图；主体清晰，构图稳定，不要包含运动过程或多格漫画；必须严格参考上传图片，保持主体一致。"
    ].join("\n");
    if (cfg.dryRun) {
      return {
        ...shot,
        image_task_prompt: imageTaskPrompt,
        image_url: `mock://images/${shot.shot_id}.png`
      };
    }
    const data = await postJson(cfg.imageApiUrl, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.imageApiKey}`
      },
      body: {
        prompt: imageTaskPrompt,
        reference_image: input.referenceImage,
        size: cfg.imageSize,
        seed: cfg.seed
      }
    });
    return {
      ...shot,
      image_task_prompt: imageTaskPrompt,
      image_url: String(getByPath(data, cfg.imageResponsePath) || "")
    };
  });
}

async function generateVideos(imageTasks, cfg) {
  return runWithConcurrency(imageTasks, cfg.concurrency, async task => {
    const videoTaskPrompt = [
      "【视频任务】基于图片任务生成出的参考图，制作本镜头的视频运动。",
      task.video_prompt,
      `参考首帧：${task.image_url}`,
      `场景描述：${task.scene_desc}`,
      `转场方式：${task.transition}`,
      `音效建议：${task.audio_hint}`,
      "输出要求：不要重新设计主体外观；重点执行镜头运动、动作变化、光影变化和动态节奏。"
    ].join("\n");
    if (cfg.dryRun) {
      return {
        shot_id: task.shot_id,
        stage: task.stage,
        duration_sec: task.duration_sec,
        scene_desc: task.scene_desc,
        video_prompt: task.video_prompt,
        video_task_prompt: videoTaskPrompt,
        transition: task.transition,
        audio_hint: task.audio_hint,
        image_url: task.image_url,
        video_url: `mock://videos/${task.shot_id}.mp4`,
        error: ""
      };
    }
    try {
      const data = await postJson(cfg.videoApiUrl, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.videoApiKey}`
        },
        body: {
          prompt: videoTaskPrompt,
          image_url: task.image_url,
          duration_sec: task.duration_sec,
          aspect_ratio: cfg.videoAspectRatio
        }
      });
      return {
        shot_id: task.shot_id,
        stage: task.stage,
        duration_sec: task.duration_sec,
        scene_desc: task.scene_desc,
        video_prompt: task.video_prompt,
        video_task_prompt: videoTaskPrompt,
        transition: task.transition,
        audio_hint: task.audio_hint,
        image_url: task.image_url,
        video_url: String(getByPath(data, cfg.videoResponsePath) || ""),
        error: ""
      };
    } catch (error) {
      return {
        shot_id: task.shot_id,
        stage: task.stage,
        duration_sec: task.duration_sec,
        scene_desc: task.scene_desc,
        video_prompt: task.video_prompt,
        video_task_prompt: videoTaskPrompt,
        transition: task.transition,
        audio_hint: task.audio_hint,
        image_url: task.image_url,
        video_url: "",
        error: error.message
      };
    }
  });
}

function hasFfmpeg() {
  const result = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  return result.status === 0;
}

function writeCozeNodeMap(filePath, input, cfg) {
  const content = [
    "# Coze Node Map",
    "",
    "1. Start node: image, request, shots, duration, audience, platform, aspect_ratio",
    "2. Code node: classify request into ecommerce, character_fantasy, or general_story",
    "3. LLM node: generate video_type, creative_strategy, style_lock, shots[]",
    "4. Loop node: call image generation for each image_prompt",
    "5. Loop node: call image-to-video generation for each video_prompt",
    "6. Code node: filter empty video_url segments and keep errors for retry",
    "7. End node: return storyboard, image tasks, video tasks, final video or segment list",
    "",
    `video_type: ${input.videoType}`,
    `shots: ${input.shots}`,
    `duration: ${input.duration}`,
    `aspect_ratio: ${cfg.videoAspectRatio}`,
    `dry_run: ${cfg.dryRun}`
  ].join("\n");
  fs.writeFileSync(filePath, content, "utf8");
}

function buildCfg(overrides = {}) {
  loadEnvFile();
  return {
    dryRun: asBool(process.env.DRY_RUN, true),
    llmBaseUrl: process.env.LLM_BASE_URL || "",
    llmApiKey: process.env.LLM_API_KEY || "",
    llmModel: process.env.LLM_MODEL || "gpt-4.1",
    imageApiUrl: process.env.IMAGE_API_URL || "",
    imageApiKey: process.env.IMAGE_API_KEY || process.env.LLM_API_KEY || "",
    imageResponsePath: process.env.IMAGE_RESPONSE_PATH || "data.0.url",
    videoApiUrl: process.env.VIDEO_API_URL || "",
    videoApiKey: process.env.VIDEO_API_KEY || process.env.LLM_API_KEY || "",
    videoResponsePath: process.env.VIDEO_RESPONSE_PATH || "data.video_url",
    imageSize: process.env.IMAGE_SIZE || "1024x576",
    videoAspectRatio: overrides.aspectRatio || process.env.VIDEO_ASPECT_RATIO || "16:9",
    seed: asInt(process.env.SEED, 20260601),
    concurrency: asInt(process.env.CONCURRENCY, 2),
    enableFfmpeg: asBool(process.env.ENABLE_FFMPEG, false)
  };
}

async function runWorkflowJob(rawInput, cfg = buildCfg({ aspectRatio: rawInput.aspectRatio })) {
  if (!rawInput.image || !rawInput.request) throw new Error("Missing image or request");
  if (!cfg.dryRun) {
    for (const [name, value] of [
      ["LLM_BASE_URL", cfg.llmBaseUrl],
      ["LLM_API_KEY", cfg.llmApiKey],
      ["IMAGE_API_URL", cfg.imageApiUrl],
      ["VIDEO_API_URL", cfg.videoApiUrl]
    ]) {
      if (!value) throw new Error(`DRY_RUN=false requires ${name}`);
    }
  }

  const input = {
    image: rawInput.image,
    referenceImage: rawInput.referenceImage || rawInput.image,
    request: rawInput.request,
    shots: asInt(rawInput.shots, 4),
    duration: asInt(rawInput.duration, 10),
    audience: rawInput.audience || "",
    platform: rawInput.platform || "douyin",
    aspectRatio: cfg.videoAspectRatio,
    videoType: classifyRequest(rawInput.request)
  };

  ensureDir(OUTPUT_DIR);
  const runDir = path.join(OUTPUT_DIR, timestamp());
  ensureDir(runDir);

  writeJson(path.join(runDir, "input.json"), { ...input, referenceImage: "[image-reference-hidden]" });
  const script = normalizeScript(await generateScript(input, cfg), input);
  writeJson(path.join(runDir, "script.json"), script);
  const imageTasks = await generateImages(script, input, cfg);
  writeJson(path.join(runDir, "image_tasks.json"), imageTasks);
  const videoTasks = await generateVideos(imageTasks, cfg);
  writeJson(path.join(runDir, "video_tasks.json"), videoTasks);
  const filteredSegments = videoTasks.filter(item => item && String(item.video_url || "").trim());
  writeJson(path.join(runDir, "filtered_segments.json"), filteredSegments);
  const concatPath = path.join(runDir, "concat.txt");
  fs.writeFileSync(concatPath, "", "utf8");
  const cozeNodeMapPath = path.join(runDir, "coze_node_map.md");
  writeCozeNodeMap(cozeNodeMapPath, input, cfg);

  const finalResult = {
    run_dir: runDir,
    video_type: input.videoType,
    total_shots: script.shots.length,
    valid_segments: filteredSegments.length,
    dry_run: cfg.dryRun,
    final_video_path: "",
    concat_manifest_path: concatPath,
    coze_node_map_path: cozeNodeMapPath,
    ffmpeg_enabled: cfg.enableFfmpeg,
    ffmpeg_installed: hasFfmpeg(),
    ffmpeg_result: null
  };
  writeJson(path.join(runDir, "final_result.json"), finalResult);

  return { input, script, imageTasks, videoTasks, filteredSegments, finalResult, cozeNodeMap: fs.readFileSync(cozeNodeMapPath, "utf8") };
}

module.exports = {
  buildCfg,
  classifyRequest,
  runWorkflowJob
};
