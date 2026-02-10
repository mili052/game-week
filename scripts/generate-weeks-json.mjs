import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dataDir = path.join(root, "data");
const outFile = path.join(dataDir, "weeks.json");

function parseMetaFromFirstLine(firstLine, fallbackId) {
  const line = String(firstLine ?? "").trim();
  const m = line.match(/(\d+月\d+日)至(\d+月\d+日)/);
  const range = m ? `${m[1]}至${m[2]}` : "";
  const label = fallbackId ? `${fallbackId} 周报` : "周报";
  return { range, label };
}

async function main() {
  const entries = await fs.readdir(dataDir, { withFileTypes: true });
  const txtFiles = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".txt"))
    .map((e) => e.name)
    .sort()
    .reverse(); // 新的在前

  const weeks = [];
  for (const filename of txtFiles) {
    const id = filename.replace(/\.txt$/i, "");
    const full = path.join(dataDir, filename);
    const content = await fs.readFile(full, "utf8");
    const firstLine = content.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
    const meta = parseMetaFromFirstLine(firstLine, id);

    weeks.push({
      id,
      label: meta.label,
      range: meta.range,
      txt: `data/${filename}`,
    });
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    weeks,
  };

  await fs.writeFile(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`✅ 已生成：${path.relative(root, outFile)}（${weeks.length} 周）`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

