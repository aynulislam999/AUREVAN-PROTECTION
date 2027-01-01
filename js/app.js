import { encodeProtectedHtml, DEFAULT_ENCODER_OPTIONS, DEMO_SOURCE_HTML } from "./encoder-engine.js";
import { analyzeAndDecode, buildDemoObfuscatedHtml, formatBytes } from "./cipher-engine.js";
import { bytesToBase64 } from "./crypto-engine.js";
import { readZip } from "./zip-lite.js";

/* ----------------------------- tiny helpers ----------------------------- */
const $ = (sel) => document.querySelector(sel);
const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.append(c);
  return node;
};
function notice(message, type = "info") {
  return el("div", { class: `notice ${type}` }, message);
}

/* --------------------------------- tabs ---------------------------------- */
document.querySelectorAll("nav.tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav.tabs button").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`#panel-${btn.dataset.tab}`).classList.add("active");
    if (btn.dataset.tab === "projects") loadProjects();
  });
});

/* ------------------------------ API client ------------------------------- */
const Api = {
  get baseUrl() { return localStorage.getItem("avp_api_base") || ""; },
  get token() { return localStorage.getItem("avp_token") || ""; },
  set token(t) { if (t) localStorage.setItem("avp_token", t); else localStorage.removeItem("avp_token"); },

  async call(path, { method = "GET", body, auth = true } = {}) {
    if (!this.baseUrl) throw new Error("Set your backend URL on the Dashboard tab first.");
    const headers = { "Content-Type": "application/json" };
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(this.baseUrl.replace(/\/$/, "") + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* binary responses handled by caller */ }
    if (!res.ok) throw new Error((data && data.error) || `Request failed (HTTP ${res.status})`);
    return data;
  },
};

$("#api-base-url").value = Api.baseUrl;
$("#save-api-base").addEventListener("click", async () => {
  localStorage.setItem("avp_api_base", $("#api-base-url").value.trim());
  await checkBackend();
});
async function checkBackend() {
  const box = $("#backend-status");
  if (!Api.baseUrl) { box.className = "notice warn"; box.textContent = "No backend URL configured yet."; return; }
  try {
    const health = await Api.call("/api/health", { auth: false });
    box.className = "notice success";
    box.textContent = `Connected: ${health.service || "backend"} is reachable and healthy.`;
  } catch (e) {
    box.className = "notice error";
    box.textContent = `Could not reach backend at ${Api.baseUrl}: ${e.message}`;
  }
}
checkBackend();

/* --------------------------------- auth ---------------------------------- */
function refreshAuthUI() {
  const signedIn = Boolean(Api.token);
  $("#auth-status").textContent = signedIn ? "Signed in" : "Not signed in";
  $("#auth-toggle-btn").textContent = signedIn ? "Sign out" : "Sign in";
  $("#protect-auth-gate").classList.toggle("hidden", signedIn);
  $("#protect-form-card").classList.toggle("hidden", !signedIn);
  $("#projects-auth-gate").classList.toggle("hidden", signedIn);
  $("#projects-list-card").classList.toggle("hidden", !signedIn);
}
$("#auth-toggle-btn").addEventListener("click", () => {
  if (Api.token) { Api.token = ""; refreshAuthUI(); }
  else document.querySelector('[data-tab="settings"]').click();
});

$("#signup-btn").addEventListener("click", async () => {
  const box = $("#signup-result");
  box.innerHTML = "";
  try {
    const data = await Api.call("/api/auth/signup", {
      method: "POST", auth: false,
      body: { email: $("#signup-email").value.trim(), password: $("#signup-password").value },
    });
    Api.token = data.token;
    box.append(notice("Account created and signed in.", "success"));
    refreshAuthUI();
  } catch (e) { box.append(notice(e.message, "error")); }
});

$("#login-btn").addEventListener("click", async () => {
  const box = $("#login-result");
  box.innerHTML = "";
  try {
    const data = await Api.call("/api/auth/login", {
      method: "POST", auth: false,
      body: { email: $("#login-email").value.trim(), password: $("#login-password").value },
    });
    Api.token = data.token;
    box.append(notice("Signed in.", "success"));
    refreshAuthUI();
  } catch (e) { box.append(notice(e.message, "error")); }
});
$("#logout-btn").addEventListener("click", () => { Api.token = ""; refreshAuthUI(); $("#login-result").innerHTML = ""; });
refreshAuthUI();

/* -------------------------------- encoder --------------------------------- */
$("#enc-preset").addEventListener("change", () => {
  $("#enc-password-wrap").style.display = $("#enc-preset").value === "password" ? "block" : "none";
});
$("#enc-drop").addEventListener("click", () => $("#enc-file").click());
$("#enc-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (f) $("#enc-source").value = await f.text();
});
["dragover", "dragleave", "drop"].forEach((evt) =>
  $("#enc-drop").addEventListener(evt, (e) => {
    e.preventDefault();
    $("#enc-drop").classList.toggle("dragging", evt === "dragover");
    if (evt === "drop" && e.dataTransfer.files[0]) {
      e.dataTransfer.files[0].text().then((t) => ($("#enc-source").value = t));
    }
  })
);
$("#enc-load-demo").addEventListener("click", () => ($("#enc-source").value = DEMO_SOURCE_HTML));

$("#enc-run").addEventListener("click", async () => {
  const box = $("#enc-result");
  box.innerHTML = "";
  const source = $("#enc-source").value;
  if (!source.trim()) return box.append(notice("Paste or load some HTML first.", "warn"));
  try {
    const { protectedHtml, stats } = await encodeProtectedHtml(source, {
      ...DEFAULT_ENCODER_OPTIONS,
      preset: $("#enc-preset").value,
      password: $("#enc-password").value,
    });
    box.append(notice(`Encoded successfully (${formatBytes(new Blob([protectedHtml]).size)}).`, "success"));
    const list = el("ul", { class: "layer-list" }, stats.layers.map((l) => el("li", {}, l)));
    box.append(list);
    const ta = el("textarea", { class: "code", readonly: "true" });
    ta.value = protectedHtml;
    ta.style.marginTop = "12px";
    box.append(ta);
    const dlBtn = el("button", { class: "btn secondary" }, "Download .html");
    dlBtn.style.marginTop = "10px";
    dlBtn.addEventListener("click", () => downloadBlob(protectedHtml, "protected.html", "text/html"));
    box.append(dlBtn);
  } catch (e) {
    box.append(notice(e.message, "error"));
  }
});

/* ------------------------------ decoder/inspector --------------------------- */
$("#dec-load-demo").addEventListener("click", () => ($("#dec-source").value = buildDemoObfuscatedHtml()));
$("#dec-run").addEventListener("click", async () => {
  const box = $("#dec-result");
  box.innerHTML = "";
  const input = $("#dec-source").value;
  if (!input.trim()) return box.append(notice("Paste something to analyze first.", "warn"));
  try {
    const r = await analyzeAndDecode(input);
    if (r.detectedLayers.length) {
      box.append(el("h2", { style: "margin-top:14px;" }, "Detected layers"));
      box.append(el("ul", { class: "layer-list" }, r.detectedLayers.map((l) =>
        el("li", {}, `${l.title} — ${l.detail}`)
      )));
    }
    box.append(notice(`Method used: ${r.methodUsed}`, r.isLikelyHtml ? "success" : (r.error ? "warn" : "info")));
    if (r.error) box.append(notice(r.error, "warn"));
    if (r.candidateOutput) {
      const ta = el("textarea", { class: "code", readonly: "true" });
      ta.value = r.candidateOutput;
      ta.style.marginTop = "12px";
      box.append(ta);
    }
  } catch (e) {
    box.append(notice(e.message, "error"));
  }
});

/* ------------------------------ protect website ------------------------------ */
let protectZipFile = null;
$("#prot-drop").addEventListener("click", () => $("#prot-file").click());
function setProtectFile(file) {
  protectZipFile = file;
  $("#prot-drop").textContent = file ? `Selected: ${file.name} (${formatBytes(file.size)})` : "Drop a website .zip file here, or click to choose one";
  $("#prot-run").disabled = !file || !$("#prot-name").value.trim();
}
$("#prot-file").addEventListener("change", (e) => setProtectFile(e.target.files[0]));
$("#prot-name").addEventListener("input", () => { $("#prot-run").disabled = !protectZipFile || !$("#prot-name").value.trim(); });
["dragover", "dragleave", "drop"].forEach((evt) =>
  $("#prot-drop").addEventListener(evt, (e) => {
    e.preventDefault();
    $("#prot-drop").classList.toggle("dragging", evt === "dragover");
    if (evt === "drop" && e.dataTransfer.files[0]) setProtectFile(e.dataTransfer.files[0]);
  })
);

$("#prot-run").addEventListener("click", async () => {
  const box = $("#prot-result");
  box.innerHTML = "";
  $("#prot-run").disabled = true;
  box.append(notice("Uploading and protecting — this runs the real obfuscation + signing pipeline on your backend.", "info"));
  try {
    const buf = new Uint8Array(await protectZipFile.arrayBuffer());
    // client-side pre-check with the SAME zip-lite engine the backend uses,
    // so obviously-bad uploads fail fast with a clear message
    await readZip(buf);
    const zipBase64 = bytesToBase64(buf);
    const data = await Api.call("/api/projects/protect", {
      method: "POST",
      body: {
        name: $("#prot-name").value.trim(),
        level: $("#prot-level").value,
        domainLock: $("#prot-domain").value.trim() || null,
        consentToArchive: $("#prot-consent").checked,
        zipBase64,
      },
    });
    box.innerHTML = "";
    box.append(notice(`Protected ${data.filesProtected} of ${data.totalFiles} files at ${data.protectionLevel} level.`, "success"));
    if (data.compatibilityReport?.warnings?.length) {
      box.append(el("h2", { style: "margin-top:14px;" }, "Compatibility warnings"));
      box.append(el("ul", { class: "layer-list" }, data.compatibilityReport.warnings.map((w) => el("li", {}, w))));
    }
    box.append(notice(
      data.archive.archived ? `Original source archived to the private GitHub repository.` : `Source archive: ${data.archive.reason}`,
      data.archive.archived ? "success" : "warn"
    ));
    const dlBtn = el("button", { class: "btn" }, "Download protected ZIP");
    dlBtn.style.marginTop = "10px";
    dlBtn.addEventListener("click", () => downloadFromApi(data.downloadUrl, `${$("#prot-name").value.trim()}-protected.zip`));
    box.append(dlBtn);
  } catch (e) {
    box.innerHTML = "";
    box.append(notice(e.message, "error"));
  } finally {
    $("#prot-run").disabled = false;
  }
});

async function downloadFromApi(path, filename) {
  const res = await fetch(Api.baseUrl.replace(/\/$/, "") + path, { headers: { Authorization: `Bearer ${Api.token}` } });
  if (!res.ok) { alert("Download failed: HTTP " + res.status); return; }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

/* --------------------------------- projects --------------------------------- */
$("#projects-refresh").addEventListener("click", loadProjects);
async function loadProjects() {
  if (!Api.token) return;
  const wrap = $("#projects-table-wrap");
  wrap.innerHTML = "Loading…";
  try {
    const { projects } = await Api.call("/api/projects");
    if (!projects.length) { wrap.innerHTML = ""; wrap.append(notice("No projects yet — protect a website to see it here.", "info")); return; }
    const table = el("table", { class: "data" }, [
      el("thead", {}, el("tr", {}, ["Name", "Level", "Archived", "Created", ""].map((h) => el("th", {}, h)))),
      el("tbody", {}, projects.map((p) => el("tr", {}, [
        el("td", {}, p.name),
        el("td", {}, el("span", { class: `chip ${p.protection_level.toLowerCase()}` }, p.protection_level)),
        el("td", {}, p.archived ? "Yes" : (p.archive_reason || "No")),
        el("td", { class: "small muted" }, new Date(p.created_at).toLocaleString()),
        el("td", {}, (() => {
          const btn = el("button", { class: "btn secondary", style: "padding:5px 10px;font-size:12px;" }, "Download");
          btn.addEventListener("click", () => downloadFromApi(`/api/projects/${p.id}/download`, `${p.name}-protected.zip`));
          return btn;
        })()),
      ]))),
    ]);
    wrap.innerHTML = "";
    wrap.append(table);
  } catch (e) {
    wrap.innerHTML = "";
    wrap.append(notice(e.message, "error"));
  }
}
