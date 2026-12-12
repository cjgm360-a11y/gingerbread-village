// Scripted play-test: node scripts/play.mjs <steps.json>
// steps: { url, width, height, mobile, steps: [{ js?, wait?, shot?, key?, click? }] }
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const mobile = !!cfg.mobile;
const browser = await chromium.launch({ channel: 'msedge', headless: !cfg.headed, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: cfg.width || 1280, height: cfg.height || 720 }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' : undefined, recordVideo: cfg.video ? { dir: cfg.video, size: { width: cfg.width || 1280, height: cfg.height || 720 } } : undefined });
const t0 = Date.now();
const page = await ctx.newPage();
const logs = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push('[' + m.type() + '] ' + m.text().slice(0, 300)); });
page.on('pageerror', e => logs.push('[pageerror] ' + e.message + ' ' + (e.stack || '').slice(0, 400)));
await page.goto(cfg.url);
for (const s of cfg.steps) {
  if (s.goto) await page.goto(s.goto);
  if (s.reload) await page.reload();
  if (s.wait) await page.waitForTimeout(s.wait);
  if (s.until) { try { await page.waitForFunction(s.until, null, { timeout: s.timeout || 180000, polling: 500 }); } catch (e) { logs.push('[until timeout] ' + s.until); } }
  if (s.js) { try { const r = await page.evaluate(s.js); if (r !== undefined) console.log('eval:', JSON.stringify(r)); } catch (e) { logs.push('[eval error] ' + e.message); } }
  if (s.key) { for (const k of [].concat(s.key)) await page.keyboard.press(k); }
  if (s.hold) { await page.keyboard.down(s.hold); await page.waitForTimeout(s.holdMs || 1000); await page.keyboard.up(s.hold); }
  if (s.click) { try { await page.click(s.click, { timeout: 3000 }); } catch (e) { logs.push('[click error] ' + s.click + ' ' + e.message.slice(0, 120)); } }
  if (s.tap) { await page.touchscreen.tap(s.tap[0], s.tap[1]); }
  if (s.post) await page.waitForTimeout(s.post);
  if (s.shot) { await page.screenshot({ path: s.shot }); console.log('shot', s.shot); }
  console.log('t=' + ((Date.now() - t0) / 1000).toFixed(1) + 's step done');
}
const info = await page.evaluate(() => window.__gv ? { mode: __gv.mode, fps: Math.round(__gv.fps), pr: __gv.renderer.getPixelRatio() } : null).catch(e => String(e));
console.log(JSON.stringify(info));
console.log([...new Set(logs)].filter(l => !/toNonIndexed|X3595/.test(l)).slice(0, 30).join('\n'));
await ctx.close();
await browser.close();
