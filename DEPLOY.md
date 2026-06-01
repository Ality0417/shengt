# 部署说明

这个项目可以放到 GitHub，但不能只靠 GitHub Pages 运行，因为它需要 Node 后端处理上传、生成分镜、调用大模型 API。

推荐结构：

1. GitHub 保存代码。
2. Render / Railway / Fly.io 从 GitHub 拉代码并运行 Node 服务。
3. 在云平台配置环境变量。

## Render 部署

1. 把本项目推送到 GitHub。
2. 打开 Render，选择 `New` -> `Blueprint`。
3. 选择这个 GitHub 仓库。
4. Render 会读取 `render.yaml` 自动创建服务。
5. 先保持 `DRY_RUN=true` 测试页面能打开。
6. 要让大模型生成分镜，把环境变量改成：

```text
DRY_RUN=false
LLM_BASE_URL=https://api.deepseek.com/chat/completions
LLM_API_KEY=你的 DeepSeek API Key
LLM_MODEL=deepseek-chat
```

图片和视频真实生成还需要再配置：

```text
IMAGE_API_URL=
IMAGE_API_KEY=
VIDEO_API_URL=
VIDEO_API_KEY=
```

## 本地启动

```powershell
npm run workflow:app
```

或双击：

```text
start_video_platform.bat
```

## 注意

- GitHub Pages 不适合这个项目，因为它没有后端。
- 免费云服务的上传文件通常不是永久存储，生成结果建议后续接对象存储。
- 不要把 `.env` 或 API Key 提交到 GitHub。
