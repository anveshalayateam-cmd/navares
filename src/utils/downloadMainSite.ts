const APP_LAUNCHER_FILENAME = 'ILoveMars-App.html';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode icon'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Icon read failed'));
    reader.readAsDataURL(blob);
  });
}

async function fetchEmbeddedLogoDataUrl(): Promise<string> {
  try {
    const res = await fetch('/assets/aistudio/1123-Photoroom_ef752b24.png', { cache: 'force-cache' });
    if (res.ok) {
      return await blobToDataUrl(await res.blob());
    }
  } catch {
    // Fallback below
  }
  return '';
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
}

/**
 * Downloads a branded ILoveMars App Launcher file with embedded app logo that opens
 * the main 3D Mars Explorer directly on the live HTTPS origin (/?main=1) so WebGL 3D
 * globe rendering, WASM terrain, and online NASA/ESA/JPL data feeds work seamlessly.
 */
export async function downloadMainWebsite(): Promise<void> {
  const origin = window.location.origin;
  const launchUrl = `${origin}/?main=1`;
  const logoDataUrl = await fetchEmbeddedLogoDataUrl();
  const safeLaunchAttr = escapeHtmlAttr(launchUrl);
  const safeLogoAttr = escapeHtmlAttr(
    logoDataUrl || `${origin}/assets/aistudio/1123-Photoroom_ef752b24.png`
  );

  const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ILoveMars — 3D Mars Explorer</title>
    <link rel="icon" type="image/png" href="${safeLogoAttr}" />
    <link rel="apple-touch-icon" href="${safeLogoAttr}" />
    <meta http-equiv="refresh" content="0;url=${safeLaunchAttr}" />
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: radial-gradient(circle at 50% 35%, #111b2a 0%, #060a13 70%);
        color: #f1f5f9;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .card {
        max-width: 420px;
        padding: 32px;
        border-radius: 24px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(11, 15, 23, 0.88);
        text-align: center;
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.8);
      }
      .logo {
        width: 96px;
        height: 96px;
        border-radius: 22px;
        object-fit: cover;
        box-shadow: 0 0 32px rgba(34, 211, 238, 0.28);
        margin-bottom: 18px;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.02em;
      }
      p {
        margin: 0 0 22px;
        font-size: 13px;
        line-height: 1.55;
        color: #cbd5e1;
      }
      .btn {
        display: inline-block;
        padding: 12px 26px;
        border-radius: 9999px;
        color: #fff;
        font-size: 14px;
        font-weight: 600;
        text-decoration: none;
        background: linear-gradient(90deg, #0ea5e9, #f97316);
        box-shadow: 0 0 24px rgba(34, 211, 238, 0.35);
      }
    </style>
    <script>
      window.location.replace(${JSON.stringify(launchUrl)});
    </script>
  </head>
  <body>
    <main class="card">
      <img class="logo" src="${safeLogoAttr}" alt="ILoveMars Logo" />
      <h1>Launching ILoveMars 3D Explorer</h1>
      <p>Connecting to live NASA / JPL / MOLA 3D Mars globe services and online telemetry...</p>
      <a class="btn" href="${safeLaunchAttr}">Open 3D Mars App</a>
    </main>
  </body>
</html>
`;

  triggerFileDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), APP_LAUNCHER_FILENAME);
}
