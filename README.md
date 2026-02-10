# game-weekly-report

把每周的文本周报放进 `data/`（例如 `data/2026-02-W2.txt`），提交到 GitHub 后会自动发布到 GitHub Pages。

## 你需要上传哪些东西？
- `index.html`
- `assets/`
- `data/`
- `scripts/`
- `.github/workflows/deploy.yml`（自动发布必需）

## 怎么“复制粘贴封面图”？
1. 把图片文件上传到仓库里（推荐放到 `data/images/`）。
2. 打开 `data/image-map.json`，按下面格式复制粘贴：
   - `"重生日记": "data/images/chongshengriji.png"`
3. 提交后网页会自动显示封面图。

## GitHub Pages 开启方式
仓库 `Settings → Pages → Source` 选择 `GitHub Actions`。

