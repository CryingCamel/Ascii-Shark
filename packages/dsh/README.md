# DSH ASCII Shark (`dsh-ascii-shark`)

DeepSeek Harness 桌面版 / Web 版的整窗 ASCII 海洋插件：可逐条自定义的鲨鱼群、鱼群、尾流，以及点击落点的 Obsidian Prism 水波。效果层完全透传输入，实时跟随 DSH 的深浅主题。

## 安装

- **桌面端插件市场（推荐，发布 npm 后）**：打开 DeepSeek Harness → **设置 → 插件 / 插件市场**，搜索 **`dsh-ascii-shark`** 安装并启用，刷新窗口（`Ctrl+R`）即可生效。
- **Web 版命令行**：
  ```bash
  dsh plugin --profile web add dsh-ascii-shark
  ```
- **本地目录安装（离线或源码调试）**：
  1. 将本目录放到长期保留的位置，运行一次自检：
     ```powershell
     pwsh -File .\Install.ps1
     ```
  2. 打开 DeepSeek Harness → **设置 → 插件 → 从本地目录安装**，指向本目录并启用，刷新窗口即可。

## 设置

打开 **设置 → ASCII海洋**：

- **海洋生物**：总开关；鱼群密度 `0–200%`。
- **鲨鱼**：逐条配置的列表，默认 5 条（锤头鲨 100%、经典鲨 86%、经典鲨 77%、护士鲨 84%、尖吻鲭鲨 70%）。「添加鲨鱼」从 8 种里挑一条加入，单条展开后可改体型 `50–160%` 与配色（原色、青碧、靛蓝、紫、琥珀、珊瑚），也可以直接删掉；上限 8 条。
- **外观**：不透明度默认 `24%`；墨色可选跟随主题、五种预设或自定义取色；速度 `40–200%`；字符大小 `75–140%`。
- **点击水波**：独立开关；水波强度默认 `40%`。

设置保存在当前 DSH profile 的 `localStorage`（键为 `dsh-ascii-shark.settings.v1`），修改即时生效，无需重载。

## 实际参数

| 项目 | 值 |
| --- | --- |
| 鲨鱼 | 默认 5 条：hammerhead 100%、classic 86%、classic 77%、nurse 84%、mako 70%，配色均为原色 |
| 最大体长 | `clamp(0.44 × min(W, H), 170, 430) × 体型` 逻辑像素 |
| 海洋绘制格 | 11×16 逻辑像素 × 字符大小，12px / 600，`"Cascadia Mono", "Consolas", monospace` |
| 海洋不透明度 / 速度 / 鱼群密度 / 字符大小 | 0.24 / 1.00× / 1.00× / 1.00× |
| 墨色 | 跟随主题（着色滤镜 1:1:1） |
| 海洋 DPR 上限 | 1.5 |
| 波纹绘制格 | 7×15 逻辑像素，10px，`ui-monospace, Consolas, monospace` |
| 波纹速度 / 不透明度 | 0.60× / 0.40 |
| 波纹 DPR 上限 | 2 |
| 分区权重 | 左栏 0.64、正文 0.86、右栏 0.72、顶栏 0.63、输入区 0.60 |

运行期调试读数：控制台执行 `__DSH_ASCII_SHARK__.snapshot()`；性能采样 `__DSH_ASCII_SHARK__.perf(true)`。

## 从源码构建

```powershell
npm install        # 仅安装 esbuild
npm run build      # 生成 client.js
```

`src/vendor` 下的 `ascii-sharks` 与 `obsidian-prism` 源码随包分发，以满足 GPL-3.0 的对应源码要求。

## 卸载

在 DeepSeek Harness「设置 → 插件」中停用并移除 `dsh-ascii-shark` 即可（也可运行 `pwsh -File .\Uninstall.ps1 -Verify` 复核状态）。卸载后监听器、动画循环、WebGL 资源和 canvas 均由 `dispose()` 释放。

## 许可

基于 **GPL-3.0-only** 开源。`src/vendor/ascii-sharks` 为 MIT（Copyright (c) 2026 drewdi），`src/vendor/obsidian-prism` 为 GPL-3.0-only + Section 7（Copyright (C) 2026 RMvdesi）。完整声明见 `LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.md`、`ATTRIBUTION.md` 和 `MODIFICATIONS.md`。
