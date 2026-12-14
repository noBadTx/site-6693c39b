Base: ver_dfc9bece-bb0 (3ead17d), via 274bdad from run_a8569445-0d6 (9e8f09e), not the later interview tree. Startup configuration already deferred only payment_platform; retain this and the contact address.

Applied the Desk, source styles, home dependencies and example removals from ver_61bb7df6-130 (8863ae9) by path. Compared against ver_a8c5a322-f5f (9c464d7) for interview copy, analytics, support links and production origin. Additional Desk changes guard replacement, media state and asynchronous exports. No checkout or Worker transplant.

Run `node scripts/check-desk.mjs` before preview (also in prebuild). When changing configuration, verify that this check itself is still in the candidate. A branch forked before this fix cannot check its own missing guard. Compare the deployed revision to the checked commit before testing both sources, pending permissions, edited results, language, exports and column edges on the preview URL.

## 第四版交接与增量基线 · `task_08a9bd9985f44c12ab38`

| 基线 | 读取来源与可用性 |
| --- | --- |
| 本轮实际读取的 `noBadTx/site-6693c39b` main | Shipsite 的只读分支证据确认，读取时默认分支 HEAD 为 `c5335fa3356907c4c81aac2d1842cbf00b0050a2`；源码事实来自同轮仓库快照。 |
| 固定基线 | 任务指定 `c5335fa3356907c4c81aac2d1842cbf00b0050a2`，与本轮平台读取的 HEAD 相同；固定值本身不能证明此后 main 未前进。 |
| 正式部署基线 | 未取得 `audio2text.co` 当前生产 Worker 的版本、对应提交及产物，不能列出生产与 main 的实际差异。仓库 API 对短引用 `6693c39b` 返回 422；该引用不能作为生产提交。`.shipsite/memory.md` 中 `ver_2594359c-a3f` 只是旧交接当时的线上说法。 |
| 历史预览 | `verification/README.md` 记载 Worker 版本 `670ea625-5494-48d0-ba04-591ea64f07f0`，并将一个 Desk 脚本与源码提交 `90364f36c94c460d98007e8ab1b49a49b63cb5a8` 的构建文件比对；不是本轮预览或生产基线，也不证明整站产物相同。 |

### 原始交接与归档门槛

- `turn_2199d192d61046c387c1`：原始会话未取得；仅有 `.shipsite/memory.md` 的转述及 `verification/v4-handoff.md` 中 `orq_r1eegukr1d` 的设计引用。`sessmsg_915a3e282338445f8ebf`：原始消息未取得，所供快照没有该消息正文。
- HTML 第一片（预期 7,967 字符）、第二片（预期 7,316 字符）、说明全文均未取得。原顺序、原始 CRLF、拼接 15,283 字符和尾部 `</script></html>` 均无从核验；摘要不充当原件，不补写、不重建。
- `.shipsite/private/v4/audio-to-text-prototype-v4.html`、`.shipsite/private/v4/instructions.txt` 均未写入。`wrangler.toml` 所列静态根为 `dist`，`emit-static-assets.mjs` 将配方 CSS 写到 `public/__shipsite/static`，`artifact-manifest.mjs` 只枚举指定目录（默认 `dist`）。这些信息不证明 `.shipsite/private/v4/` 的仓库或平台访问权限，也不证明全部构建与发布路径均排除它。须同时取得完整原件、确认非公开权限和完整静态输出边界后，才可分别原样归档。

### 台账映射：仅登记可证来源，不结项

- **13 条未上线**：未取得平台清单的逐项原始 ID、正文、来源和状态，13 项均无法建立可靠的一对一映射。
- **6 条开放**：未取得平台清单的逐项原始 ID、正文、来源和状态，6 项均无法建立可靠的一对一映射；下列仓库 QA 记录有八条，不能截取六条冒充平台清单。
- 下表以原文件为正文来源，保留原行及标识不动。`Open issues` 只代表仓库记录的分组，不等于本轮实测结果或平台状态。

| 原文定位 | 原记录来源 | 继承状态或关联 |
| --- | --- | --- |
| `.shipsite/memory.md` → `Owner decisions` → `orq_rpyq7jt16j` | `dijiang:turn_2199d192d61046c387c1` | 双模型串行待办；原条目未取得，所属平台清单未证实。 |
| 同上 → `orq_r1ywkrj1mo` | `dijiang:turn_2199d192d61046c387c1` | 双模型串行待办；原条目未取得，所属平台清单未证实。 |
| 同上 → `orq_r1nrs4sl1o` | `dijiang:turn_2199d192d61046c387c1` | 双模型串行待办；原条目未取得，所属平台清单未证实。 |
| `.shipsite/memory.md` → `Open issues` → `route-1:jtbd-e2e-failed:transcribe:transcribe:sample:local-audio:acceptance_failed:transcribe:local-audio` | `run_f03e044d-3e9` | 保留；样例 QA 失败与 V4 移除示例的关系待用本轮代码和预览确认。 |
| 同上 → `page.checkout.job` (`D13`) | `run_f03e044d-3e9` | 保留；结账选项和金额问题，不并入工具区验收。 |
| 同上 → `page.pricing.interview-minutes` (`D09`) | `run_a8305147-9b7-infra-qa` | 保留；Interview 时长及额度。 |
| 同上 → `page.pricing.studio-minutes` (`D10`) | `run_a8305147-9b7-infra-qa` | 保留；Studio 时长及额度。 |
| 同上 → `page.pricing.interview-queue` (`D11`) | `run_a8305147-9b7-infra-qa` | 保留；Interview 队列。 |
| 同上 → `page.pricing.studio-batch` (`D12`) | `run_a8305147-9b7-infra-qa` | 保留；Studio 队列与批量下载。 |
| 同上 → `page.account.job` (`D03`) | `run_a8305147-9b7-infra-qa` | 保留；账户取消续订。 |
| 同上 → `page.account.guest-plan` (`D02`) | `run_a8305147-9b7-infra-qa` | 保留；访客计划读取。 |

### 可定位的矛盾与未验证项

| 记录差异 | 当前处理 |
| --- | --- |
| `.shipsite/memory.md`：`turn_c5be90b0de604ec1b3d2` 记载 HTML 截断，`turn_2199d192d61046c387c1` 的转述记载收到完整两片；`verification/v4-handoff.md` 仅为设计引用。 | 第四版取代 V1–V3 和截断旧稿；保留两条历史记录，不将完整到件的转述当成已取得原件。 |
| 历史交接称 `ver_2594359c-a3f` 为当时的线上基底；历史预览另有 Worker 版本与源码标识。 | 保留各自来源与环境，均不当作当前生产提交。 |
| `.shipsite/memory.md` 的旧样例 QA 报 Play 未找到，`lib/site-config.json` 的 `local-audio` 固件为零音频帧的 WAV；V4 明确不恢复产品示例。 | 不用复活示例修复测试，也不据此关闭记录；后续使用有效的非产品测试录音核实真实播放。 |
| `.shipsite/memory.md` 的七条商务与账户 QA 原文带 `[done D…]`，但列在 `Open issues`。 | 同时保留两种标记，不以 `done` 推断已修复或上线，也不改状态。 |
| `Desk.tsx` 已有 Model 在语言之前，默认 `tiny`/Fast、另有 `small`/Accurate；`lib/media-transcription.ts` 调用本地 Worker，而 `lib/site-config.json` 的旧隐私说明只写 `whisper-tiny.en`。 | 保留现有模型入口；Worker 权重、多语言、缓存、错误和续跑仍待核实，不能从选项或文案推断。 |
| 历史预览记录覆盖单选、去示例及空态隐藏导出；当前快照仍有空结果文案、分段编辑及 TXT-only 单项导出。 | 历史预览不是第四版验收；以本轮实际部署预览及对应提交为准。 |

### 必须保留的修复与发布约束

- 仅在最新 main 上做增量修改，不回滚重建、不移植 Worker。保留本文件前述已继承的工具区和访谈修复、`freeFirstLaunch.deferred` 仅含 `payment_platform`、替换与采集状态防护、异步导出状态隔离和 `scripts/check-desk.mjs` 的候选树与导出检查。当前源码还包含客户端取消、按帧检查点续跑和声道抵消防护；改动相关路径时不得无意移除这些行为。
- 保留 `audio2text.co`、`hello@audio2text.co`、既定生产 Worker `shipsite-site-prj-d7da436d-95d-site-6693c39b`，以及现有 `task_start`、`task_complete`、`edit`、`export` 事件。统计 ID 以 Shipsite 设置及当前 `lib/site-config.json` 为准：GA4 `G-QVCNERXR5G`、Cloudflare `bab3f26d20534e908674ccaa22cf8248`、Plausible `https://plausible.shipsolo.io/js/script.js`（`audio2text.co`）；不从旧补丁回填。源码配置不代表线上事件已经核验。
- 原件和台账缺失不阻断可独立实施的第四版工具区修改。先实际部署双端第四版预览并验收，再串行核实并补齐双模型，最后重测最终预览。只有代码与对应预览共同证实后才可归档重复或被替代条目；保留原文、来源及未完成证据，不批删。增长、新页、泛化排版不并行，平台统计和收录外链另行处理。
- `holdGoLive=true`：仅预览，禁止发布 `ver_6ace9b40-4e9`。只有站长明确确认最终预览后才由 Shipsite 发布；发布后核对线上提交及功能。任务没有部署或线上核验权限。
