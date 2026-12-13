# 预览首页复核 · 2026-12-13

[实测地址](https://shipsite-site-prj-d7da436d-95d-site-6693c39b-preview.herry-xiang-com.workers.dev/) · HTTP 200。两端响应头 `x-shipsite-worker-version` 与 Wrangler 的 100% 流量版本一致：`670ea625-5494-48d0-ba04-591ea64f07f0`。这是截图时实际部署的 Worker，不是报告提交后可能产生的新部署。

## 源码核对

[Desk.tsx](https://github.com/noBadTx/site-6693c39b/blob/90364f36c94c460d98007e8ab1b49a49b63cb5a8/components/native/Desk.tsx) 包含同组 radio，未发现示例录音入口或加载逻辑。`node scripts/check-desk.mjs` 通过。用 `NEXT_PUBLIC_BUILD_ENV=preview npm run build` 编译后，含 Desk 的 `2dz_13p1xmurq.js` 与预览首页加载的文件逐字节相同，SHA-256：`13e15d3acb4c2bdb1766a1cade97c7e0b17a90382d16507ce47e159b80d21c14`。比对范围仅限该脚本。

## Chromium 全页截图和测量

| 项目 | 桌面 1440×900 | 手机模拟 390×844 |
|---|---|---|
| 默认文件模式 | [截图](1440-file.png) | [截图](390-file.png) |
| 麦克风模式 | [截图](1440-mic.png) | [截图](390-mic.png) |
| audio-source 单选 | 2 个，默认文件 | 2 个，默认文件 |
| 文件模式：文件框 / 录音按钮 | 1 / 0 | 1 / 0 |
| 麦克风模式：文件框 / 录音按钮 | 0 / 1 | 0 / 1 |
| 录音期间禁用的单选 | 2 个 | 2 个 |
| 停录切回文件 | 文件为空，无音频 | 文件为空，无音频 |
| 示例入口、空结果时的 Copy 和 Download TXT | 均未出现 | 均未出现 |
| 工具 / 正文宽度 | 1080 / 1080 px | 354 / 354 px |
| 横向溢出 | 0 px | 0 px |

使用 Playwright 和虚拟麦克风。未用实体手机或真实麦克风，未在该预览重跑完整转写、转写中切换保护和结果生成后的复制、下载。