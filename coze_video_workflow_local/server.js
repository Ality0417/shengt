const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { runWorkflowJob } = require("./workflow");

const ROOT_DIR = __dirname;
const WORKSPACE_DIR = path.resolve(ROOT_DIR, "..");
const APP_DIR = path.join(ROOT_DIR, "app");
const UPLOAD_DIR = path.join(ROOT_DIR, "uploads");
const OUTPUT_DIR = path.join(ROOT_DIR, "output");
const PORT = Number(process.env.PORT || 8787);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml; charset=utf-8"
};

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function sendJson(res, status, value) {
  const text = JSON.stringify(value, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text)
  });
  res.end(text);
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function safeJoin(root, requestPath) {
  const cleanPath = decodeURIComponent(requestPath).replace(/^\/+/, "");
  const filePath = path.resolve(root, cleanPath);
  if (!filePath.startsWith(root)) return "";
  return filePath;
}

function collectBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseMultipart(buffer, contentType) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!boundaryMatch) throw new Error("Missing multipart boundary");
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const fields = {};
  const files = {};
  let start = buffer.indexOf(boundary);

  while (start !== -1) {
    const partStart = start + boundary.length + 2;
    const next = buffer.indexOf(boundary, partStart);
    if (next === -1) break;

    const part = buffer.slice(partStart, next - 2);
    const headerEnd = part.indexOf(Buffer.from("\r\n\r\n"));
    if (headerEnd !== -1) {
      const headerText = part.slice(0, headerEnd).toString("utf8");
      const body = part.slice(headerEnd + 4);
      const nameMatch = /name="([^"]+)"/i.exec(headerText);
      const filenameMatch = /filename="([^"]*)"/i.exec(headerText);
      if (nameMatch) {
        const name = nameMatch[1];
        if (filenameMatch && filenameMatch[1]) {
          const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(headerText);
          files[name] = {
            filename: path.basename(filenameMatch[1]),
            contentType: typeMatch ? typeMatch[1].trim() : "application/octet-stream",
            data: body
          };
        } else {
          fields[name] = body.toString("utf8");
        }
      }
    }

    start = next;
  }

  return { fields, files };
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
    String(now.getSeconds()).padStart(2, "0"),
    "-",
    String(now.getMilliseconds()).padStart(3, "0")
  ].join("");
}

function saveUpload(file) {
  ensureDir(UPLOAD_DIR);
  const ext = path.extname(file.filename).toLowerCase() || ".png";
  const filePath = path.join(UPLOAD_DIR, `${timestamp()}${ext}`);
  fs.writeFileSync(filePath, file.data);
  return filePath;
}

async function handleGenerate(req, res) {
  try {
    const body = await collectBody(req);
    const { fields, files } = parseMultipart(body, req.headers["content-type"]);
    const imageFile = files.image;
    const imageUrl = String(fields.imageUrl || "").trim();
    if (!imageFile && !imageUrl) {
      sendJson(res, 400, { error: "\u8bf7\u4e0a\u4f20\u53c2\u8003\u56fe\u7247\uff0c\u6216\u586b\u5199\u56fe\u7247\u94fe\u63a5" });
      return;
    }
    if (!String(fields.request || "").trim()) {
      sendJson(res, 400, { error: "\u8bf7\u586b\u5199\u89c6\u9891\u9700\u6c42" });
      return;
    }

    const imagePath = imageFile ? saveUpload(imageFile) : imageUrl;
    const details = await runWorkflowJob({
      image: imagePath,
      referenceImage: imagePath,
      request: fields.request.trim(),
      shots: fields.shots || "4",
      duration: fields.duration || "10",
      platform: fields.platform || "douyin",
      aspectRatio: fields.aspect || "16:9",
      audience: fields.audience || ""
    });
    sendJson(res, 200, {
      ok: true,
      upload: {
        filename: imageFile ? imageFile.filename : imageUrl,
        path: imagePath,
        url: imageFile ? `/uploads/${path.basename(imagePath)}` : imageUrl
      },
      ...details
    });
  } catch (error) {
    sendJson(res, 500, { error: error.message || String(error) });
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let filePath;
  if (url.pathname === "/") {
    filePath = path.join(APP_DIR, "index.html");
  } else if (url.pathname.startsWith("/uploads/")) {
    filePath = safeJoin(UPLOAD_DIR, url.pathname.replace("/uploads/", ""));
  } else {
    filePath = safeJoin(APP_DIR, url.pathname);
  }

  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendText(res, 404, "Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(filePath).pipe(res);
}

ensureDir(UPLOAD_DIR);
ensureDir(OUTPUT_DIR);

function createServer() {
  return http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/api/generate") {
      handleGenerate(req, res);
      return;
    }
    if (req.method === "GET") {
      serveStatic(req, res);
      return;
    }
    sendText(res, 405, "Method not allowed");
  });
}

function listen(port) {
  const server = createServer();
  server.once("error", error => {
    if (error.code === "EADDRINUSE") {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      server.close();
      listen(port + 1);
      return;
    }
    throw error;
  });

  server.listen(port, () => {
    console.log(`Coze video workflow app: http://localhost:${port}`);
    const addresses = Object.values(os.networkInterfaces())
      .flat()
      .filter(item => item && item.family === "IPv4" && !item.internal)
      .map(item => `http://${item.address}:${port}`);
    if (addresses.length) {
      console.log("Same Wi-Fi phone/tablet URLs:");
      for (const address of addresses) {
        console.log(`  ${address}`);
      }
    }
  });
}

listen(PORT);
