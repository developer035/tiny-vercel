const express = require("express");
const path = require("path");
const {
    S3Client,
    GetObjectCommand
} = require("@aws-sdk/client-s3");
require("dotenv").config({ path: path.join(__dirname, ".env") });


const app = express();
const PORT = process.env.PORT || 8000;
const BUCKET = process.env.R2_BUCKET || "tiny-vercel";
const BASE_DOMAIN = normalizeBaseDomain(process.env.PROXY_BASE_DOMAIN || "");

app.set("trust proxy", true);

function normalizeBaseDomain(raw) {
    if (!raw || typeof raw !== "string") return "";
    return raw
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, "")
        .replace(/^\*?\./, "")
        .replace(/\/+$/, "")
        .replace(/:\d+$/, "");
}

function getRequestHost(req) {
    const forwarded = req.headers["x-forwarded-host"];
    const rawHost = Array.isArray(forwarded)
        ? forwarded[0]
        : forwarded || req.headers.host || req.hostname || "";
    return String(rawHost).split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}

function resolveSubdomain(req, baseDomain = BASE_DOMAIN) {
    const hostname = getRequestHost(req);
    if (!hostname) return null;

    if (hostname === "localhost") return null;
    if (hostname.endsWith(".localhost")) {
        const sub = hostname.slice(0, -".localhost".length);
        return sub || null;
    }

    if (baseDomain) {
        if (hostname === baseDomain) return null;
        const suffix = `.${baseDomain}`;
        if (!hostname.endsWith(suffix)) return null;
        const sub = hostname.slice(0, -suffix.length);
        return sub || null;
    }

    const parts = hostname.split(".");
    return parts.length > 1 ? parts[0] : hostname;
}

const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
    }
});

function escapeHtml(value) {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderErrorHtml(statusCode, message, homeHref = "/") {
    const code = Number(statusCode) || 500;
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Tiny Vercel</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        background: #09090b;
        color: #fafafa;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        text-align: center;
      }
      .wrap { width: 100%; max-width: 420px; }
      .card {
        border-radius: 12px;
        border: 1px solid rgba(39, 39, 42, 0.9);
        background: #121214;
        overflow: hidden;
        margin-bottom: 24px;
      }
      .card img { display: block; width: 100%; height: auto; }
      .code-fallback {
        display: none;
        margin: 0 0 16px;
        font-size: 64px;
        font-weight: 700;
        letter-spacing: -0.025em;
      }
      h1 {
        margin: 0;
        font-size: 20px;
        font-weight: 600;
        letter-spacing: -0.025em;
      }
      .actions {
        margin-top: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
      }
      a.btn, button.btn {
        display: inline-block;
        padding: 10px 20px;
        border-radius: 8px;
        background: #ffffff;
        color: #09090b;
        font-size: 12px;
        font-weight: 600;
        text-decoration: none;
        border: 1px solid #ffffff;
        cursor: pointer;
        font-family: inherit;
      }
      a.btn:hover, button.btn:hover { background: #e4e4e7; border-color: #e4e4e7; }
      button.btn-secondary {
        background: transparent;
        color: #fafafa;
        border: 1px solid rgba(63, 63, 70, 0.9);
      }
      button.btn-secondary:hover {
        background: rgba(39, 39, 42, 0.7);
        border-color: rgba(82, 82, 91, 0.9);
      }
      footer.credit {
        margin-top: 32px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        font-size: 11px;
        color: #a1a1aa;
      }
      .credit-row {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
      }
      .credit-row a {
        color: #e4e4e7;
        text-decoration: none;
      }
      .credit-row a.underlined {
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      .credit-row a:hover { color: #ffffff; }
      .gh-tag {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 9999px;
        border: 1px solid rgba(63, 63, 70, 0.8);
        background: rgba(24, 24, 27, 0.8);
        color: #d4d4d8;
        font-size: 11px;
        text-decoration: none;
      }
      .gh-tag:hover {
        border-color: rgba(113, 113, 122, 0.9);
        color: #ffffff;
      }
    </style>
  </head>
  <body>
    <main class="wrap">
      <div class="card">
        <img
          src="https://http.cat/${code}"
          alt="HTTP ${code}"
          onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='https://http.cat/${code}.jpg';}else{this.parentElement.style.display='none';document.getElementById('code-fallback').style.display='block';}"
        />
      </div>
      <div id="code-fallback" class="code-fallback">${code}</div>
      <h1>${escapeHtml(message)}</h1>
      <div class="actions">
        <a class="btn" href="${escapeHtml(homeHref)}">Return home</a>
        <button type="button" class="btn btn-secondary" onclick="window.location.reload()">Retry</button>
      </div>
      <footer class="credit">
        <div class="credit-row">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:4px;overflow:hidden;background:#010103;border:1px solid rgba(39,39,42,0.8);flex-shrink:0;">
            <img src="https://tinyvercel.rohantewari.dev/logo.png" alt="Tiny Vercel" style="width:100%;height:100%;object-fit:contain;transform:scale(1.3);" />
          </span>
          <span>
            This site is deployed to <a class="underlined" href="https://tinyvercel.rohantewari.dev" target="_blank" rel="noopener noreferrer">Tiny Vercel</a>. Made with 💖 by <a href="https://rohantewari.dev" target="_blank" rel="noopener noreferrer">Rohan Tewari</a>
          </span>
        </div>
        <a class="gh-tag" href="https://github.com/rohantewari/tiny-vercel" target="_blank" rel="noopener noreferrer">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
          </svg>
          <span>tiny-vercel</span>
        </a>
      </footer>
    </main>
  </body>
</html>`;
}

function sendProxyError(req, res, statusCode, message, homeHref = "/") {
    const ext = path.posix.extname(req.path || "").toLowerCase();
    const isNonHtmlAsset = Boolean(ext && ext !== ".html" && ext !== ".htm");
    if (!isNonHtmlAsset && req.accepts("html")) {
        return res
            .status(statusCode)
            .type("html")
            .send(renderErrorHtml(statusCode, message, homeHref));
    }
    return res.status(statusCode).send(message);
}

app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

app.get(/.*/, async (req, res) => {
    try {
        // 1. Resolve hostname
        const subdomain = resolveSubdomain(req);
        if (!subdomain) {
            return sendProxyError(req, res, 404, "Project subdomain not specified.");
        }

        // TODO: Replace with database lookup.
        const projectId = subdomain;

        // 2. Resolve requested file
        let requestedPath = decodeURIComponent(req.path);

        if (requestedPath === "/") {
            requestedPath = "/index.html";
        }

        // Prevent path traversal
        const normalizedPath = path.posix.normalize(requestedPath);

        if (
            normalizedPath.includes("..") ||
            normalizedPath.startsWith("//")
        ) {
            return sendProxyError(req, res, 400, "The requested path is invalid.");
        }

        // 3. Build R2 object key
        const key = `__outputs/${projectId}${normalizedPath}`;

        console.log("Fetching from R2:", key);

        // 4. Fetch authenticated object
        const result = await s3.send(
            new GetObjectCommand({
                Bucket: BUCKET,
                Key: key
            })
        );

        // 5. Forward response headers
        res.setHeader(
            "Content-Type",
            result.ContentType || "application/octet-stream"
        );

        if (result.ETag) {
            res.setHeader("ETag", result.ETag);
        }

        if (result.CacheControl) {
            res.setHeader("Cache-Control", result.CacheControl);
        }

        if (result.ContentLength !== undefined) {
            res.setHeader("Content-Length", result.ContentLength);
        }

        // 6. Stream R2 object to browser
        result.Body.pipe(res);

    } catch (error) {
        console.error("Proxy error:", error);

        if (error.name === "NoSuchKey" || error.name === "NotFound") {
            console.warn("R2 object not found:", {
                hostname: getRequestHost(req),
                baseDomain: BASE_DOMAIN || "(unset)",
                subdomain: resolveSubdomain(req),
                path: req.path,
            });
            return sendProxyError(
                req,
                res,
                404,
                "This deployed page or file doesn't exist."
            );
        }

        if (!res.headersSent) {
            sendProxyError(req, res, 502, "Unable to fetch deployed website.");
        } else {
            res.destroy(error);
        }
    }
});

// if (require.main === module) {
//     app.listen(PORT, () => {
//         console.log(`Tiny Vercel Proxy running on ${PORT}`);
//     });
// }

// module.exports = {
//     app,
//     normalizeBaseDomain,
//     getRequestHost,
//     resolveSubdomain,
//     renderErrorHtml,
//     sendProxyError,
// };
app.use((err, req, res, _next) => {
    console.error("Unhandled proxy error:", err);
    if (!res.headersSent) {
        sendProxyError(req, res, 500, "Unable to fetch deployed website.");
    }
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Tiny Vercel Proxy running on ${PORT}`);
    });
}

Object.assign(app, {
    normalizeBaseDomain,
    getRequestHost,
    resolveSubdomain,
    renderErrorHtml,
    sendProxyError,
});

module.exports = app;
