import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const voice = process.env.EDGE_TTS_VOICE ?? "zh-CN-XiaoxiaoNeural";
const rate = process.env.EDGE_TTS_RATE ?? "+0%";
const volume = process.env.EDGE_TTS_VOLUME ?? "+0%";
const outputDir = resolve(process.cwd(), "public", "audio", "edge-tts");

const prompts = [
  { id: "session_started", text: "开练，先把今天这一轮拿下。" },
  { id: "session_resumed", text: "很好，回来就继续，节奏接上。" },
  { id: "session_paused_no_person", text: "我看不到你了，回到画面我们继续冲。" },
  { id: "slot_rest", text: "休息二十秒，稳住呼吸。" },
  { id: "slot_action_squat", text: "下一组深蹲，先拿下前五次。" },
  { id: "slot_action_jumping_jack", text: "下一组开合跳，先拿下前五次。" },
  { id: "slot_action_high_knees", text: "下一组高抬腿，先拿下前五次。" },
  { id: "slot_action_push_up", text: "下一组俯卧撑，先拿下前五次。" },
  { id: "light_nudge", text: "你还在，继续动起来，再做几次就进入状态。" },
  { id: "strong_nudge", text: "别断，跟我做完这一组，今天就赢了。" },
  { id: "progress_milestone", text: "已完成一个阶段，继续保持节奏。" },
  { id: "session_completed", text: "完成了，今天这一次训练拿下。" },
  { id: "rep_milestone", text: "总计次数达标，继续保持。" },
  { id: "slot_rep_milestone", text: "前五次拿下了，继续保持节奏。" },
];

async function main() {
  await mkdir(outputDir, { recursive: true });

  for (const prompt of prompts) {
    const outPath = resolve(outputDir, `${prompt.id}.mp3`);
    console.log(`Generating ${prompt.id} -> ${outPath}`);

    const run = spawnSync(
      "edge-tts",
      [
        "--voice",
        voice,
        "--rate",
        rate,
        "--volume",
        volume,
        "--text",
        prompt.text,
        "--write-media",
        outPath,
      ],
      {
        stdio: "inherit",
        shell: process.platform === "win32",
      },
    );

    if (run.status !== 0) {
      throw new Error(`edge-tts failed for prompt: ${prompt.id}`);
    }
  }

  console.log(`Done. Generated ${prompts.length} files in ${outputDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

