# Home Workout App Web MVP 技术方案（v1）

## 1. 目标与范围
- 目标：在 WebApp 上尽快跑通 10/20 分钟训练 MVP，满足 `doc.MD` 的核心需求。
- MVP 范围：
  - 相机姿态检测（端侧本地）。
  - 4 动作计数：深蹲、开合跳、高抬腿、俯卧撑。
  - 放弃检测：无新增 rep、离开画面、连续停顿分级。
  - 训练中实时语音激励（TTS，积极鼓励风格）。
  - 离画面自动暂停，用户回到画面后点击继续。
- 非目标：
  - 动作质量纠错与评分。
  - 连续打卡、成就体系、社交。
  - 云端上传视频或关键点。

## 2. 平台与性能策略
- 路线：WebApp first，用于最快速上线验证。
- 模型：MediaPipe Pose Landmarker Lite（浏览器端推理）。
- 性能闸门（与 `doc.MD` 对齐）：
  - 端到端检测稳定 `>= 15 FPS`。
  - 单帧处理中位延迟 `<= 66ms`。
  - 10 分钟连续训练无致命卡顿，离画面误判可恢复。
- 回退：若目标机型未达闸门，切 iPhone first。

## 3. 代码架构
- `src/config/`
  - `workoutPlans.ts`：10/20 分钟默认课表生成（40s 动作 + 20s 休息）。
  - `thresholds.ts`：催得松/催得紧阈值。
- `src/engine/`
  - `poseProvider.ts`：MediaPipe 相机姿态输入。
  - `repCounter.ts`：4 动作状态机计数。
  - `sessionController.ts`：训练主状态机（ready/active/paused_no_person/completed）。
  - `voiceCoach.ts`：TTS 播报门控（冷却 + 每分钟上限）与文案映射。
- `src/ui/`
  - `poseOverlay.ts`：骨架可视化。
- `src/app.ts`
  - 业务编排：相机、状态机、计数器、语音、DOM 更新与暂停恢复交互。

## 4. 关键状态机设计
- 训练状态：
  - `ready` -> `active`：点击开始。
  - `active` -> `paused_no_person`：连续无人超过阈值（松 5s，紧 3s）。
  - `paused_no_person` -> `active`：用户点击继续。
  - `active` -> `completed`：课表槽位耗尽。
- 停顿激励：
  - 动作阶段内 `noRepMs` 无新增计数触发提醒（松 12s，紧 8s）。
  - 连续触发达到阈值后升级强提醒（松 3 次，紧 2 次）。

## 5. 语音策略
- 风格：积极鼓励，不羞辱、不冷冰冰。
- 引擎：Edge TTS 预生成本地音频文件（`public/audio/edge-tts/*.mp3`），训练时直接播放本地资源，不依赖 WebSpeech API。
- 门控：
  - `ttsCooldownMs`：松 25s，紧 15s。
  - `maxPromptsPerMinute`：每分钟最多 4 次。
- 触发来源：
  - 开始、动作切换、停顿提醒、阶段里程碑、完成。

## 6. 需求-实现-测试矩阵
| 需求 | 实现位置 | 验证方式 |
|---|---|---|
| 固定 10/20 分钟课表 | `src/config/workoutPlans.ts` | `test/workoutPlans.test.ts` |
| 放弃检测阈值触发 | `src/engine/sessionController.ts` | `test/sessionController.test.ts` |
| 离画面自动暂停 | `src/engine/sessionController.ts` + `src/app.ts` | 单元测试 + 手动真机 |
| 训练中 TTS 激励（Edge 本地音频） | `src/engine/voiceCoach.ts` + `src/app.ts` + `public/audio/edge-tts` | `test/voiceCoach.test.ts` + 手动真机 |
| 动作计数（4 动作） | `src/engine/repCounter.ts` | `test/repCounter.test.ts` + 手动真机 |
| 本地处理不上传 | 浏览器端纯本地推理 | 代码审查（无上传接口） |

## 7. 测试策略
- 自动化单元测试（Vitest）：
  - 课表总时长正确。
  - 状态机暂停/升级/完成逻辑正确。
  - TTS 频率门控正确。
  - 计数器基础判定路径正确（深蹲）。
- 手动验收（建议）：
  - 机型：至少 1 台 iPhone Safari + 1 台 Android Chrome。
  - 场景：连续 10 分钟，检查帧率、发热、误报率、语音打断感。

## 8. 落地步骤
1. 启动开发环境并运行 WebApp。
2. 完成 10 分钟课程全链路演练（含离画面暂停与恢复）。
3. 执行自动化测试并记录结果。
4. 真机性能试跑，确认是否满足 Web 闸门。
5. 若不满足，按同一状态机迁移 iPhone native。


## 9. 2026-09-16 验证状态

当前默认字幕模式，语音文件未随源码分发。实际证据、真机验收和录制路径见 [本轮验收记录](ACCEPTANCE-2026-09-16.md)。上文性能指标为目标，不是测量结果；原文引用的 `doc.MD` 不在当前公开仓库中。
