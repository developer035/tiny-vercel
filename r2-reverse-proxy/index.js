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

function resolveSubdomain(req) {
    const hostname = getRequestHost(req);
    if (!hostname) return null;

    if (BASE_DOMAIN) {
        const suffix = `.${BASE_DOMAIN}`;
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

app.get("/health", (req, res) => {
    res.json({ status: "ok" });
});

app.get(/.*/, async (req, res) => {
    try {
        // 1. Resolve hostname
        const subdomain = resolveSubdomain(req);
        if (!subdomain) {
            return res.status(404).send("Project subdomain not specified");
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
            return res.status(400).send("Invalid path");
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
            return res.status(404).send("Page not found");
        }

        if (!res.headersSent) {
            res.status(502).send("Unable to fetch website");
        } else {
            res.destroy(error);
        }
    }
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Tiny Vercel Proxy running on ${PORT}`);
    });
}

module.exports = {
    app,
    normalizeBaseDomain,
    getRequestHost,
    resolveSubdomain,
};
