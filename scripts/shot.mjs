// Usage: node scripts/shot.mjs <url> <out.png> [width] [height] [waitMs] [js-to-eval-after-wait] [waitAfterMs]
import { chromium } from 'playwright';
const [url, out, w = '1280', h = '720', wait = '4000', js = '', wait2 = '1500'] = process.argv.slice(2);
const mobile = process.env.MOBILE === '1';
const browser = await chromium.launch({ channel: 'msedge', headless: process.env.HEADED !== '1', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
const logs = [];
page.on('console', m => { if (m.type() !== 'debug') logs.push('[' + m.type() + '] ' + m.text()); });
page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + e.stack));
await page.goto(url);
await page.waitForTimeout(+wait);
if (js) { try { const r = await page.evaluate(js); if (r !== undefined) console.log('eval:', JSON.stringify(r)); } catch (e) { logs.push('[eval error] ' + e.message); } await page.waitForTimeout(+wait2); }
const info = await page.evaluate(() => window.__gv ? { mode: __gv.mode, fps: Math.round(__gv.fps), calls: __gv.renderer.info.render.calls, tris: __gv.renderer.info.render.triangles, pr: __gv.renderer.getPixelRatio() } : null).catch(e => String(e));
await page.screenshot({ path: out });
console.log(JSON.stringify(info));
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
