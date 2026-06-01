const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT_DIR = __dirname;
const OUTPUT_DIR = path.join(ROOT_DIR, "output");
const ENV_PATH = path.join(ROOT_DIR, ".env");

function loadEnvFile(filePath) {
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

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      result[key] = "true";
      continue;
    }
    result[key] = next;
    i += 1;
  }
  return result;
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

function isUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function imageToReference(imagePathOrUrl) {
  if (isUrl(imagePathOrUrl)) return imagePathOrUrl;
  const absolutePath = path.resolve(process.cwd(), imagePathOrUrl);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`找不到图片: ${absolutePath}`);
  }
  const ext = path.extname(absolutePath).toLowerCase();
  const mime =
    ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" :
    ext === ".webp" ? "image/webp" :
    ext === ".gif" ? "image/gif" :
    "image/png";
  const base64 = fs.readFileSync(absolutePath).toString("base64");
  return `data:${mime};base64,${base64}`;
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
  const text = request.toLowerCase();
  if (/电商|商品|产品|宣传|卖点|手机壳|iphone|促销|广告/.test(text)) {
    return "ecommerce";
  }
  if (/动漫|角色|法相|天地|战斗|热血|修仙|国漫|变身/.test(text)) {
    return "character_fantasy";
  }
  return "general_story";
}

function buildSystemPrompt() {
  return [
    "你是资深 AI 视频导演、广告创意总监和提示词工程师。",
    "你会根据用户上传的参考图片和文字需求，输出可直接交给图像生成与图生视频模型使用的专业分镜。",
    "必须保持参考图片中的主体身份、外观、材质、颜色、比例和关键细节一致。",
    "如果是角色幻想视频，强调角色一致性、镜头调度、能量形态、法相天地、动作节奏和电影感。",
    "如果是电商视频，强调产品真实可见、材质卖点、使用场景、展示节奏、转化导向和平台短视频审美。",
    "输出必须是严格 JSON，不要 markdown，不要解释。",
    "JSON 结构必须包含 video_type, creative_strategy, style_lock, shots。",
    "shots 是数组，每项必须包含 shot_id, stage, duration_sec, scene_desc, image_prompt, video_prompt, transition, audio_hint。",
    "image_prompt 和 video_prompt 使用中文为主，可混入必要英文模型关键词。",
    "每条 video_prompt 都要包含 camera movement、subject consistency、motion detail、lighting、negative_prompt。",
    "不要生成违法、色情、血腥或侵犯商标包装承诺的内容；电商文案不要虚构认证、销量或官方授权。"
  ].join("\n");
}

function buildUserPrompt(input) {
  return [
    `用户需求: ${input.request}`,
    `自动分类: ${input.videoType}`,
    `分镜数量: ${input.shots}`,
    `总时长: ${input.duration} 秒`,
    `平台: ${input.platform}`,
    `画幅: ${input.aspectRatio}`,
    `目标受众: ${input.audience || "未指定"}`,
    "参考图片已经作为 image_reference 提供给下游节点；请在提示词中明确要求锁定参考图主体。",
    "请输出严格 JSON。"
  ].join("\n");
}

function buildDryRunScript(input) {
  if (input.videoType === "ecommerce") {
    const stages = ["开场定帧", "材质特写", "场景展示", "卖点强化", "收束转化"];
    return {
      video_type: "ecommerce",
      creative_strategy: "用干净、真实、节奏明快的产品广告语言，把参考图中的手机壳作为唯一主角，突出外观、手感、保护感和生活方式。",
      style_lock: "premium tech commercial, clean tabletop lighting, realistic product detail, consistent product identity",
      shots: Array.from({ length: input.shots }, (_, index) => {
        const id = String(index + 1).padStart(2, "0");
        const stage = stages[Math.min(index, stages.length - 1)] || "补充展示";
        return {
          shot_id: `shot_${id}`,
          stage,
          duration_sec: Math.max(3, Math.round(input.duration / input.shots)),
          scene_desc: `${stage}: 参考图中的手机壳占据画面主体，背景简洁，镜头突出材质、边缘、按键孔位和上手机后的质感。`,
          image_prompt: `锁定参考图手机壳的颜色、形状、纹理、开孔和比例，${stage}，高级电商产品摄影，干净台面，柔和轮廓光，真实材质，no extra logos, no text overlay`,
          video_prompt: `以参考图手机壳为唯一主体，${stage}，camera movement: slow dolly, macro push-in, smooth orbit; subject consistency: keep exact case color, texture, cutouts and silhouette; motion detail: subtle light sweep, hand model optional, product remains sharp; lighting: premium studio softbox, clean reflections; negative_prompt: distorted phone case, wrong cutouts, extra logo, fake certification, unreadable text`,
          transition: "match cut",
          audio_hint: "轻快科技感节拍，细腻 whoosh 转场"
        };
      })
    };
  }

  const stages = ["对峙", "力量觉醒", "法相展开", "天地压迫", "高燃定格", "余波收束"];
  return {
    video_type: "character_fantasy",
    creative_strategy: "围绕参考图角色做国漫高燃短片，先建立角色，再把法相天地逐级放大，最后用英雄式定格收束。",
    style_lock: "cinematic anime, wuxia fantasy, consistent character design, dramatic volumetric lighting, impact frame",
    shots: Array.from({ length: input.shots }, (_, index) => {
      const id = String(index + 1).padStart(2, "0");
      const stage = stages[Math.min(index, stages.length - 1)] || "爆发延展";
      return {
        shot_id: `shot_${id}`,
        stage,
        duration_sec: Math.max(3, Math.round(input.duration / input.shots)),
        scene_desc: `${stage}: 参考图角色保持原本脸型、发型、服装和主色调，镜头逐步放大气场，背后出现巨大神圣法相。`,
        image_prompt: `锁定参考图动漫角色外观，${stage}，帅气法相天地，巨大能量法相在身后显现，国漫电影感，动态构图，体积光，motion blur, impact frame, high consistency character design`,
        video_prompt: `参考图角色生成帅气法相天地视频，${stage}，camera movement: fast push-in, low angle orbit, dramatic tilt-up; subject consistency: keep exact face, hairstyle, outfit, color palette; motion detail: robe and hair flutter, energy waves expand, giant avatar rises behind, particles spiral, impact frame; lighting: cinematic anime volumetric rim light; negative_prompt: face change, outfit change, extra limbs, blurry identity, low quality`,
        transition: "energy flash",
        audio_hint: "低频鼓点、能量升腾、冲击音效"
      };
    })
  };
}

function extractJsonObject(text) {
  const trimmed = String(text || "").trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const match = trimmed.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM 没有返回 JSON 对象");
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
  const content = getByPath(data, "choices.0.message.content");
  return normalizeScript(extractJsonObject(content), input);
}

function normalizeScript(script, input) {
  const shots = Array.isArray(script.shots) ? script.shots.slice(0, input.shots) : [];
  return {
    video_type: script.video_type || input.videoType,
    creative_strategy: script.creative_strategy || "",
    style_lock: script.style_lock || "",
    shots: shots.map((shot, index) => ({
      shot_id: shot.shot_id || `shot_${String(index + 1).padStart(2, "0")}`,
      stage: shot.stage || `镜头 ${index + 1}`,
      duration_sec: asInt(shot.duration_sec, Math.max(3, Math.round(input.duration / input.shots))),
      scene_desc: String(shot.scene_desc || "").trim(),
      image_prompt: String(shot.image_prompt || shot.img_prompt || "").trim(),
      video_prompt: String(shot.video_prompt || "").trim(),
      transition: shot.transition || "cut",
      audio_hint: shot.audio_hint || ""
    }))
  };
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
    const prompt = `${shot.image_prompt}\nStyle lock: ${script.style_lock}\nReference image must be followed.`;
    if (cfg.dryRun) {
      return { ...shot, prompt, image_url: `mock://images/${shot.shot_id}.png` };
    }
    const data = await postJson(cfg.imageApiUrl, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.imageApiKey}`
      },
      body: {
        prompt,
        reference_image: input.referenceImage,
        size: cfg.imageSize,
        seed: cfg.seed
      }
    });
    return {
      ...shot,
      prompt,
      image_url: String(getByPath(data, cfg.imageResponsePath) || "")
    };
  });
}

async function generateVideos(imageTasks, cfg) {
  return runWithConcurrency(imageTasks, cfg.concurrency, async task => {
    const prompt = `${task.video_prompt}\nScene: ${task.scene_desc}\nTransition: ${task.transition}`;
    if (cfg.dryRun) {
      return { ...task, prompt, video_url: `mock://videos/${task.shot_id}.mp4`, error: "" };
    }
    try {
      const data = await postJson(cfg.videoApiUrl, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.videoApiKey}`
        },
        body: {
          prompt,
          image_url: task.image_url,
          duration_sec: task.duration_sec,
          aspect_ratio: cfg.videoAspectRatio
        }
      });
      return {
        ...task,
        prompt,
        video_url: String(getByPath(data, cfg.videoResponsePath) || ""),
        error: ""
      };
    } catch (error) {
      return { ...task, prompt, video_url: "", error: error.message };
    }
  });
}

function filterSegments(videoTasks) {
  return videoTasks.filter(item => item && String(item.video_url || "").trim() !== "");
}

function hasFfmpeg() {
  const result = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  return result.status === 0;
}

function buildConcatManifest(outputPath, segments) {
  const content = segments
    .filter(item => !isUrl(item.video_url) && !item.video_url.startsWith("mock://"))
    .map(item => `file '${path.resolve(item.video_url).replace(/'/g, "'\\''")}'`)
    .join("\n");
  fs.writeFileSync(outputPath, content, "utf8");
}

function mergeWithFfmpeg(concatPath, outputVideoPath) {
  const result = spawnSync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-c", "copy", outputVideoPath],
    { encoding: "utf8" }
  );
  return { ok: result.status === 0, stdout: result.stdout, stderr: result.stderr };
}

function writeCozeNodeMap(filePath, input, cfg) {
  const content = [
    "# Coze 节点映射",
    "",
    "1. 开始节点",
    "   - 输入: `image`, `request`, `shots`, `duration`, `audience`, `platform`, `aspect_ratio`",
    "",
    "2. 代码节点: 需求分类",
    "   - 规则: 电商关键词进入 `ecommerce`，角色/动漫/法相关键词进入 `character_fantasy`，其他进入 `general_story`",
    "",
    "3. LLM 节点: 专业分镜与提示词",
    "   - System Prompt 使用 `run.js` 中的 `buildSystemPrompt()`",
    "   - User Prompt 使用用户需求、分类、画幅、时长和受众",
    "   - 输出 JSON: `video_type`, `creative_strategy`, `style_lock`, `shots[]`",
    "",
    "4. 循环节点: 遍历 `shots`",
    "   - 图片生成节点: 输入 `image_prompt` + 上传参考图",
    "   - 视频生成节点: 输入生成图 + `video_prompt` + 分镜时长",
    "",
    "5. 代码节点: 过滤空视频",
    "   - 移除 `video_url` 为空的片段，保留错误信息方便重试",
    "",
    "6. 结束节点",
    "   - 输出: 分镜 JSON、图片任务、视频片段、最终视频地址或片段列表",
    "",
    "## 本次运行配置",
    "",
    `- video_type: ${input.videoType}`,
    `- shots: ${input.shots}`,
    `- duration: ${input.duration}`,
    `- aspect_ratio: ${cfg.videoAspectRatio}`,
    `- dry_run: ${cfg.dryRun}`
  ].join("\n");
  fs.writeFileSync(filePath, content, "utf8");
}

function usageAndExit() {
  console.log([
    "用法:",
    'npm run workflow:video -- --image .\\角色.png --request "生成帅气法相天地视频" --shots 6',
    'npm run workflow:video -- --image .\\case.png --request "生成电商宣传视频" --shots 5'
  ].join("\n"));
  process.exitCode = 1;
}

async function main() {
  loadEnvFile(ENV_PATH);
  const args = parseArgs(process.argv.slice(2));
  if (!args.image || !args.request) {
    usageAndExit();
    return;
  }

  const cfg = {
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
    videoAspectRatio: args.aspect || process.env.VIDEO_ASPECT_RATIO || "16:9",
    seed: asInt(process.env.SEED, 20260601),
    concurrency: asInt(process.env.CONCURRENCY, 2),
    enableFfmpeg: asBool(process.env.ENABLE_FFMPEG, false)
  };

  if (!cfg.dryRun) {
    for (const [name, value] of [
      ["LLM_BASE_URL", cfg.llmBaseUrl],
      ["LLM_API_KEY", cfg.llmApiKey],
      ["IMAGE_API_URL", cfg.imageApiUrl],
      ["VIDEO_API_URL", cfg.videoApiUrl]
    ]) {
      if (!value) throw new Error(`DRY_RUN=false 时必须配置 ${name}`);
    }
  }

  const input = {
    image: args.image,
    referenceImage: imageToReference(args.image),
    request: args.request,
    shots: asInt(args.shots || args.num_shots || args.numShots, 6),
    duration: asInt(args.duration, 10),
    audience: args.audience || "",
    platform: args.platform || "douyin",
    aspectRatio: cfg.videoAspectRatio,
    videoType: classifyRequest(args.request)
  };

  ensureDir(OUTPUT_DIR);
  const runDir = path.join(OUTPUT_DIR, timestamp());
  ensureDir(runDir);

  console.log(`[1/6] 保存输入: ${runDir}`);
  writeJson(path.join(runDir, "input.json"), { ...input, referenceImage: "[data-url-or-url-hidden]" });

  console.log(`[2/6] 生成专业分镜和提示词: ${input.videoType}`);
  const script = normalizeScript(await generateScript(input, cfg), input);
  writeJson(path.join(runDir, "script.json"), script);

  console.log(`[3/6] 生成参考图片任务: ${script.shots.length} 个镜头`);
  const imageTasks = await generateImages(script, input, cfg);
  writeJson(path.join(runDir, "image_tasks.json"), imageTasks);

  console.log("[4/6] 生成视频片段任务");
  const videoTasks = await generateVideos(imageTasks, cfg);
  writeJson(path.join(runDir, "video_tasks.json"), videoTasks);

  console.log("[5/6] 过滤有效视频片段");
  const filteredSegments = filterSegments(videoTasks);
  writeJson(path.join(runDir, "filtered_segments.json"), filteredSegments);

  console.log("[6/6] 输出结果");
  const concatPath = path.join(runDir, "concat.txt");
  buildConcatManifest(concatPath, filteredSegments);

  let finalVideoPath = "";
  let ffmpegResult = null;
  if (cfg.enableFfmpeg && hasFfmpeg() && fs.readFileSync(concatPath, "utf8").trim()) {
    finalVideoPath = path.join(runDir, "final.mp4");
    ffmpegResult = mergeWithFfmpeg(concatPath, finalVideoPath);
    if (!ffmpegResult.ok) finalVideoPath = "";
  }

  writeCozeNodeMap(path.join(runDir, "coze_node_map.md"), input, cfg);
  const finalResult = {
    run_dir: runDir,
    video_type: input.videoType,
    total_shots: script.shots.length,
    valid_segments: filteredSegments.length,
    dry_run: cfg.dryRun,
    final_video_path: finalVideoPath,
    concat_manifest_path: concatPath,
    coze_node_map_path: path.join(runDir, "coze_node_map.md"),
    ffmpeg_enabled: cfg.enableFfmpeg,
    ffmpeg_installed: hasFfmpeg(),
    ffmpeg_result: ffmpegResult
  };
  writeJson(path.join(runDir, "final_result.json"), finalResult);
  console.log(JSON.stringify(finalResult, null, 2));
}

main().catch(error => {
  console.error("运行失败:");
  console.error(error.message || error);
  process.exitCode = 1;
});
