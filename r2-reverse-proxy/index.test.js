const test = require("node:test");
const assert = require("node:assert/strict");

const app = require("./index.js");
const {
    normalizeBaseDomain,
    resolveSubdomain,
    renderErrorHtml,
} = app;

function makeReq(host) {
    return {
        headers: host ? { host } : {},
        hostname: host || "",
    };
}

test("normalizeBaseDomain strips protocol, wildcard, port, and trailing slash", () => {
    assert.equal(normalizeBaseDomain("https://*.sub.example.com:8080/"), "sub.example.com");
    assert.equal(normalizeBaseDomain("sub.example.com"), "sub.example.com");
    assert.equal(normalizeBaseDomain(""), "");
});

test("resolveSubdomain extracts second-level subdomain when PROXY_BASE_DOMAIN is set", () => {
    const base = normalizeBaseDomain("*.sub.example.com");
    assert.equal(resolveSubdomain(makeReq("my-app.sub.example.com"), base), "my-app");
    assert.equal(resolveSubdomain(makeReq("my-app.sub.example.com:443"), base), "my-app");
    assert.equal(resolveSubdomain(makeReq("sub.example.com"), base), null);
    assert.equal(resolveSubdomain(makeReq("other.example.com"), base), null);
});

test("resolveSubdomain falls back to leftmost label when baseDomain is unset", () => {
    assert.equal(resolveSubdomain(makeReq("my-app.sub.example.com"), ""), "my-app");
    assert.equal(resolveSubdomain(makeReq("drum-landing-page.localhost:8000"), "sub.example.com"), "drum-landing-page");
    assert.equal(resolveSubdomain(makeReq("localhost:8000"), "sub.example.com"), null);
});

test("renderErrorHtml includes http.cat image, retry button, and Tiny Vercel footer", () => {
    const html = renderErrorHtml(404, "This deployed page or file doesn't exist.");
    assert.match(html, /https:\/\/http\.cat\/404/);
    assert.match(html, /This deployed page or file doesn&#39;t exist\./);
    assert.match(html, /Return home/);
    assert.match(html, /Retry/);
    assert.match(html, /https:\/\/tinyvercel\.rohantewari\.dev/);
    assert.match(html, /https:\/\/rohantewari\.dev/);
    assert.match(html, /https:\/\/github\.com\/rohantewari\/tiny-vercel/);
});
