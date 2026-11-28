export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. PUBLIC WEBSITE ROUTE (nyfcorg.org/)
    if (url.pathname === "/" && request.method === "GET") {
      const html = (await env.PAGES_KV.get("html")) || `
        <div style="font-family:sans-serif;text-align:center;padding:80px 20px;">
          <h1>Welcome to NYFCORG</h1>
          <p>Our website is under construction.</p>
          <a href="/editor" style="color:#2563eb;">Open Editor</a>
        </div>`;
      const css = (await env.PAGES_KV.get("css")) || "";

      return new Response(
        `<!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>NYFCORG</title>
          <style>${css}</style>
        </head>
        <body>${html}</body>
        </html>`,
        { headers: { "Content-Type": "text/html;charset=UTF-8" } }
      );
    }

        // 2. FIRST-PARTY VENDOR ASSETS
    const vendorMap = {
      "/vendor/grapes.min.css": ["https://cloudflare.com", "text/css"],
      "/vendor/grapes.min.js": ["https://cloudflare.com", "application/javascript"],
      "/vendor/blocks-basic.min.js": ["https://jsdelivr.net", "application/javascript"],
    };
    if (vendorMap[url.pathname]) {
      const [targetUrl, contentType] = vendorMap[url.pathname];
      const upstream = await fetch(targetUrl, {
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (!upstream.ok) {
        return new Response(`// Upstream error ${upstream.status} from ${targetUrl}`, {
          status: 502,
          headers: { "Content-Type": "text/plain" },
        });
      }
      return new Response(upstream.body, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    }


    // 3. LOAD SAVED PROJECT INTO EDITOR (GET /api/page)
    if (url.pathname === "/api/page" && request.method === "GET") {
      const project = await env.PAGES_KV.get("project");
      return new Response(project || "{}", {
        headers: { "Content-Type": "application/json" },
      });
    }

    // 4. SAVE & PUBLISH FROM EDITOR (POST /api/page)
    if (url.pathname === "/api/page" && request.method === "POST") {
      const body = await request.json();
      if (body.project) await env.PAGES_KV.put("project", JSON.stringify(body.project));
      if (body.html !== undefined) await env.PAGES_KV.put("html", body.html);
      if (body.css !== undefined) await env.PAGES_KV.put("css", body.css);

      return new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // 5. GRAPESJS DRAG-AND-DROP EDITOR (/editor)
    if (url.pathname === "/editor" && request.method === "GET") {
      return new Response(EDITOR_HTML, {
        headers: { "Content-Type": "text/html;charset=UTF-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};

const EDITOR_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>NYFCORG Page Builder</title>
  <link rel="stylesheet" href="/vendor/grapes.min.css" />
  <style>
    body, html { margin: 0; height: 100%; overflow: hidden; font-family: sans-serif; background: #1e1e24; }
    #topbar {
      height: 44px; background: #1e1e24; color: #fff; display: flex;
      align-items: center; justify-content: space-between; padding: 0 16px;
      border-bottom: 1px solid #333;
    }
    #topbar button {
      background: #2563eb; color: #fff; border: none; padding: 7px 14px;
      border-radius: 5px; cursor: pointer; font-weight: 600; margin-left: 8px;
    }
    #topbar button.secondary { background: #374151; }
    #gjs { height: calc(100vh - 44px) !important; }
    #loader { color: #9ca3af; padding: 40px; text-align: center; }
  </style>
</head>
<body>
  <div id="topbar">
    <strong>NYFCORG Visual Builder</strong>
    <div>
      <span id="status" style="font-size:13px;color:#9ca3af;margin-right:10px;">Ready</span>
      <button class="secondary" onclick="window.open('/', '_blank')">View Live Site</button>
      <button onclick="savePage()">Save & Publish</button>
    </div>
  </div>
  <div id="gjs"><div id="loader">Loading visual editor...</div></div>

  <script src="/vendor/grapes.min.js"></script>
  <script src="/vendor/blocks-basic.min.js"></script>
  <script>
    window.addEventListener('DOMContentLoaded', () => {
      if (typeof grapesjs === 'undefined') {
        document.getElementById('loader').innerHTML = 'Error initializing GrapesJS.';
        return;
      }

      const editor = grapesjs.init({
        container: '#gjs',
        height: '100%',
        fromElement: false,
        plugins: ['gjs-blocks-basic'],
        pluginsOpts: {
          'gjs-blocks-basic': { flexGrid: true }
        },
        storageManager: false
      });

      fetch('/api/page')
        .then(res => res.json())
        .then(data => {
          if (data && Object.keys(data).length > 0) {
            editor.loadProjectData(data);
          }
        });

      window.savePage = async function() {
        const status = document.getElementById('status');
        status.textContent = 'Saving...';
        const payload = {
          project: editor.getProjectData(),
          html: editor.getHtml(),
          css: editor.getCss()
        };
        const res = await fetch('/api/page', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        status.textContent = res.ok ? 'Published!' : 'Error saving';
        setTimeout(() => { status.textContent = 'Ready'; }, 2500);
      };
    });
  </script>
</body>
</html>`;
