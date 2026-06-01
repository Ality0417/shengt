# Coze 视频工作流本地版

这个目录把你想做的“扣子工作流”拆成本地可运行的节点：

1. 上传参考图片和文字需求
2. 让大语言模型判断视频类型，生成专业提示词和分镜
3. 按每个分镜生成参考图片任务
4. 用参考图片和分镜提示词生成视频片段任务
5. 过滤失败片段，并在可用时用 ffmpeg 合并

默认 `DRY_RUN=true`，不会调用外部接口，适合先验证流程和提示词。填好 `.env` 后改成 `DRY_RUN=false` 就会请求你配置的 LLM、图片和视频生成接口。

## 快速开始

```powershell
Copy-Item .\coze_video_workflow_local\.env.example .\coze_video_workflow_local\.env
npm run workflow:video -- --image .\角色.png --request "根据这个动漫角色生成帅气的法相天地视频" --shots 6
```

电商案例：

```powershell
npm run workflow:video -- --image .\phone-case.png --request "根据这个 iPhone17 Pro 手机壳图片生成一段电商宣传视频" --shots 5 --audience "年轻数码用户"
```

## 参数

- `--image`: 本地图片路径或图片 URL，必填
- `--request`: 你的视频需求，必填
- `--shots`: 分镜数量，默认 6
- `--audience`: 目标受众，可选
- `--duration`: 总时长秒数，默认 10
- `--platform`: 发布平台，默认 douyin
- `--aspect`: 画幅，默认读取 `.env` 的 `VIDEO_ASPECT_RATIO`

## 输出

每次运行会生成：

- `input.json`: 本次输入
- `script.json`: LLM 或 dry-run 生成的完整分镜
- `image_tasks.json`: 图片生成任务
- `video_tasks.json`: 视频生成任务
- `filtered_segments.json`: 有效视频片段
- `final_result.json`: 最终结果和文件路径
- `coze_node_map.md`: 对应 Coze 节点搭建说明

输出目录在 `coze_video_workflow_local/output/<时间戳>/`。

## 接口约定

脚本默认按通用 JSON 接口调用：

图片接口：

```json
{
  "prompt": "分镜图片提示词",
  "reference_image": "本地图片会转成 data URL，URL 会原样传入",
  "size": "1024x576",
  "seed": 20260601
}
```

视频接口：

```json
{
  "prompt": "分镜视频提示词",
  "image_url": "图片接口返回的图片 URL",
  "duration_sec": 4,
  "aspect_ratio": "16:9"
}
```

不同平台字段名可能不一样，你只需要改 `run.js` 里的 `generateImages` 和 `generateVideos` 两个函数即可对接可灵、即梦、Runway、火山方舟或你自己的服务。
