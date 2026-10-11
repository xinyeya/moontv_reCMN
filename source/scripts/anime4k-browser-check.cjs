// Headless integration check. Requires playwright via NODE_PATH and the esbuild QA bundle.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright');
const root = resolve('build/anime4k-qa');
const css = readFileSync('src/app/globals.css', 'utf8');
const readOnlyCss = css.slice(
  css.indexOf('/* 无控制权'),
  css.indexOf('/* 隐藏移动端竖屏')
);
const requests = [];
const server = createServer((req, res) => {
  requests.push(req.url);
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html');
    res.end(
      `<html><head><style>${readOnlyCss}</style></head><body style="background:#182030;color:white"><h2>Anime4K client GPU test</h2><div id="player" style="width:640px;height:360px"></div><script type="module" src="/anime4k-entry.js"></script></body></html>`
    );
    return;
  }
  try {
    const path = resolve(root, '.' + req.url);
    if (!path.startsWith(root + require('node:path').sep)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Content-Type', 'text/javascript');
    res.end(readFileSync(path));
  } catch {
    res.writeHead(404).end();
  }
});
(async () => {
  await new Promise((done) => server.listen(3218, '127.0.0.1', done));
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    const consoleErrors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://127.0.0.1:3218');
    await page.waitForFunction(() => window.qa, { timeout: 15000 });
    await page.evaluate(() => {
      new MutationObserver(() => {
        const text = document.querySelector('.art-notice')?.textContent;
        if (text) window.qaLastNotice = text;
      }).observe(document.querySelector('#player'), {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    assert.equal(await page.evaluate(() => window.qa.plugin.enabled), false);
    assert.equal(await page.locator('.maoying-anime4k-canvas').count(), 0);
    const before = requests.length;
    const gpu = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter();
      return Boolean(adapter);
    });
    assert(gpu, 'No WebGPU adapter available in this environment');
    for (const scale of [1.5, 2, 3, 4]) {
      await page.evaluate(async (scale) => {
        const { art, plugin } = window.qa;
        art.setting.find('anime4k-scale').onSelect({ html: `${scale}x` });
        await plugin.toggle(true);
      }, scale);
      try {
        await page.waitForFunction(
          (scale) => {
            const canvas = document.querySelector('.maoying-anime4k-canvas');
            return (
              canvas?.style.visibility === 'visible' &&
              canvas.width === 160 * scale
            );
          },
          scale,
          { timeout: 20000 }
        );
      } catch (error) {
        console.log(
          await page.evaluate(() => ({
            notice: window.qaLastNotice,
            enabled: window.qa.plugin.enabled,
            size: [
              window.qa.art.video.videoWidth,
              window.qa.art.video.videoHeight,
            ],
            ready: window.qa.art.video.readyState,
            paused: window.qa.art.video.paused,
            canvas: document.querySelector('canvas')?.outerHTML,
          }))
        );
        console.log(consoleErrors);
        throw error;
      }
      assert.equal(
        await page.evaluate(() => window.qa.art.video.style.opacity),
        '0'
      );
      await page
        .locator('#player')
        .screenshot({ path: join('build', `anime4k-${scale}x.png`) });
      await page.evaluate(() => window.qa.plugin.toggle(false));
      assert.equal(await page.locator('.maoying-anime4k-canvas').count(), 0);
      assert.equal(
        await page.evaluate(() => window.qa.art.video.style.opacity),
        ''
      );
    }
    for (const mode of [
      'ModeA',
      'ModeB',
      'ModeC',
      'ModeAA',
      'ModeBB',
      'ModeCA',
    ]) {
      await page.evaluate(async (mode) => {
        window.qa.art.setting.find('anime4k-mode').onSelect({ html: mode });
        await window.qa.plugin.toggle(true);
      }, mode);
      await page.waitForFunction(
        () =>
          document.querySelector('.maoying-anime4k-canvas')?.style
            .visibility === 'visible'
      );
      await page.evaluate(() => window.qa.plugin.toggle(false));
    }
    await page.evaluate(async () => {
      await window.qa.plugin.toggle(true);
      window.qaUnlock = window.qa.lock();
    });
    await page.waitForFunction(
      () =>
        document.querySelector('.maoying-anime4k-canvas')?.style.visibility ===
        'visible'
    );
    await page.locator('#player video').dblclick();
    assert.equal(
      await page.evaluate(() => window.qa.art.video.paused),
      false,
      'Read-only viewer toggled playback through the canvas'
    );
    assert.equal(
      await page.locator('.art-controls').isVisible(),
      false,
      'Viewer controls were not hidden'
    );
    await page.evaluate(() => {
      window.qaUnlock();
      window.qa.art.destroy();
    });
    assert.equal(await page.locator('.maoying-anime4k-canvas').count(), 0);
    assert(requests.length > before, 'Pipeline was not loaded on demand');
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log(
      JSON.stringify({
        headlessChrome: true,
        webgpu: gpu,
        scales: [1.5, 2, 3, 4],
        modes: 6,
        renderedScreenshots: true,
        viewerInputLocked: true,
        lazyLoading: true,
        cleanup: true,
        errors,
      })
    );
  } finally {
    await browser.close();
  }
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => server.close());
