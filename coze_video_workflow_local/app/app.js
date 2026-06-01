const form = document.querySelector("#workflowForm");
const imageInput = document.querySelector("#imageInput");
const imageUrlInput = document.querySelector("#imageUrlInput");
const dropZone = document.querySelector("#dropZone");
const selectImageButton = document.querySelector("#selectImageButton");
const uploadText = document.querySelector("#uploadText");
const previewFrame = document.querySelector(".preview-frame");
const previewImage = document.querySelector("#previewImage");
const submitButton = document.querySelector("#submitButton");
const statusPill = document.querySelector("#statusPill");
const resultTitle = document.querySelector("#resultTitle");
const resultMeta = document.querySelector("#resultMeta");
const errorBox = document.querySelector("#errorBox");
const emptyState = document.querySelector("#emptyState");
const panels = document.querySelector("#panels");
const shotList = document.querySelector("#shotList");
const imageTaskList = document.querySelector("#imageTaskList");
const videoTaskList = document.querySelector("#videoTaskList");
const cozeMap = document.querySelector("#cozeMap");
const rawResult = document.querySelector("#rawResult");

const copy = {
  productVideo: "\u7535\u5546\u5ba3\u4f20\u89c6\u9891",
  characterVideo: "\u89d2\u8272\u5e7b\u60f3\u89c6\u9891",
  runningTitle: "\u6b63\u5728\u751f\u6210",
  runningMeta: "\u672c\u5730\u5de5\u4f5c\u6d41\u8fd0\u884c\u4e2d",
  failedTitle: "\u751f\u6210\u5931\u8d25",
  failedMeta: "\u68c0\u67e5\u914d\u7f6e\u6216\u8f93\u51fa\u65e5\u5fd7"
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setStatus(label, state = "") {
  statusPill.textContent = label;
  statusPill.className = `status ${state}`.trim();
}

function setError(message) {
  if (!message) {
    errorBox.classList.add("hidden");
    errorBox.textContent = "";
    return;
  }
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
}

function showSelectedFile(file) {
  if (!file) return;
  imageUrlInput.value = "";
  uploadText.textContent = file.name;
  previewImage.src = URL.createObjectURL(file);
  previewFrame.classList.add("has-image");
}

selectImageButton.addEventListener("click", () => {
  imageInput.click();
});

imageInput.addEventListener("change", () => {
  showSelectedFile(imageInput.files[0]);
});

imageUrlInput.addEventListener("input", () => {
  const value = imageUrlInput.value.trim();
  if (!value) return;
  uploadText.textContent = "\u5df2\u4f7f\u7528\u56fe\u7247\u94fe\u63a5";
  previewImage.src = value;
  previewFrame.classList.add("has-image");
});

["dragenter", "dragover"].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
});

["dragleave", "drop"].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
  });
});

dropZone.addEventListener("drop", event => {
  const file = event.dataTransfer.files[0];
  if (!file) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  imageInput.files = transfer.files;
  showSelectedFile(file);
});

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.remove("active"));
    document.querySelectorAll(".panel").forEach(item => item.classList.remove("active"));
    tab.classList.add("active");
    document.querySelector(`[data-panel="${tab.dataset.tab}"]`).classList.add("active");
  });
});

function renderShots(shots) {
  const script = window.currentScriptResult || {};
  const briefBlock = `
    <article class="shot">
      <div class="shot-head">
        <h3>${escapeHtml("\u9700\u6c42\u5206\u6790 / \u521b\u610f\u7b56\u7565")}</h3>
        <span class="tag">AI</span>
      </div>
      <p>${escapeHtml(script.creative_strategy || "")}</p>
      <div class="prompt">${escapeHtml(JSON.stringify(script.creative_brief || {}, null, 2))}</div>
    </article>
  `;
  shotList.innerHTML = briefBlock + shots.map(shot => `
    <article class="shot">
      <div class="shot-head">
        <h3>${escapeHtml(shot.shot_id)} - ${escapeHtml(shot.stage)}</h3>
        <span class="tag">${escapeHtml(shot.duration_sec)}s</span>
      </div>
      <p>${escapeHtml(shot.scene_desc)}</p>
      <div class="prompt">${escapeHtml([
        `镜头阶段：${shot.stage}`,
        `画面描述：${shot.scene_desc}`,
        `转场方式：${shot.transition || ""}`,
        `音效建议：${shot.audio_hint || ""}`
      ].join("\n"))}</div>
    </article>
  `).join("");
}

function renderTasks(container, tasks, kind) {
  const label = kind === "image" ? "\u56fe\u7247\u751f\u6210\u63d0\u793a\u8bcd" : "\u89c6\u9891\u8fd0\u52a8\u63d0\u793a\u8bcd";
  container.innerHTML = tasks.map(task => `
    <article class="task">
      <div class="task-head">
        <h3>${escapeHtml(task.shot_id)} - ${escapeHtml(task.stage)}</h3>
        <span class="tag">${kind === "image" ? "IMG" : "MP4"}</span>
      </div>
      <p>${escapeHtml(kind === "image" ? task.image_url : task.video_url)}</p>
      <strong>${label}</strong>
      <div class="prompt">${escapeHtml(kind === "image" ? task.image_task_prompt : task.video_task_prompt)}</div>
    </article>
  `).join("");
}

function renderResult(data) {
  const script = data.script || { shots: [] };
  const finalResult = data.finalResult || {};
  window.currentScriptResult = script;
  emptyState.classList.add("hidden");
  panels.classList.remove("hidden");
  resultTitle.textContent =
    script.video_type === "ecommerce" ? copy.productVideo :
    script.video_type === "character_fantasy" ? copy.characterVideo :
    "\u52a8\u4f5c\u5c55\u793a\u89c6\u9891";
  resultMeta.textContent = `${script.shots.length} shots - ${data.input.duration}s - ${finalResult.run_dir}`;

  renderShots(script.shots);
  renderTasks(imageTaskList, data.imageTasks || [], "image");
  renderTasks(videoTaskList, data.videoTasks || [], "video");
  cozeMap.textContent = data.cozeNodeMap || "";
  rawResult.textContent = JSON.stringify(data, null, 2);
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  setError("");
  setStatus("Running", "running");
  resultTitle.textContent = copy.runningTitle;
  resultMeta.textContent = copy.runningMeta;
  submitButton.disabled = true;

  try {
    const hasFile = imageInput.files && imageInput.files.length > 0;
    const hasUrl = imageUrlInput.value.trim().length > 0;
    if (!hasFile && !hasUrl) {
      throw new Error("\u8bf7\u5148\u9009\u62e9\u56fe\u7247\uff0c\u6216\u586b\u5199\u56fe\u7247\u94fe\u63a5");
    }
    const response = await fetch("/api/generate", {
      method: "POST",
      body: new FormData(form)
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || "Generation failed");
    }
    renderResult(data);
    setStatus("Done", "done");
  } catch (error) {
    setError(error.message || String(error));
    setStatus("Error", "");
    resultTitle.textContent = copy.failedTitle;
    resultMeta.textContent = copy.failedMeta;
  } finally {
    submitButton.disabled = false;
  }
});
