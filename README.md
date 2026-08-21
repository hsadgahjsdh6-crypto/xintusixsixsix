# 星际探索 · 中国航天史太空穿梭

一个基于 Three.js 的网页航天探索游戏。玩家沿时间轴接近十个中国航天代表物，查看任务档案，并在最后抵达未来航标。

当前版本已包含主页、发射过场、游玩 HUD、十套靠近提示、十套详情界面、ESC 分层暂停、程序化航行音乐与结局流程。尚未完成的真实飞行器模型会自动显示程序化占位模型，因此可以边补模型边测试，不会阻断游戏运行。

## 本地启动

Windows 可直接运行 `启动游戏.bat`，也可以在项目目录启动任意静态服务器：

```bash
python -m http.server 8321
```

然后访问 `http://localhost:8321/`。不要只双击 `index.html` 测试模型；HTTP 环境才与 GitHub Pages 的加载方式一致。

## 模型协作入口

需要补充飞行器模型的协作者请先阅读 [models/README.md](models/README.md)。核心流程只有三步：

1. 将优化后的 `.glb` 放入 `models/`；
2. 在 `data/exhibits.json` 对应条目填写 `model_path` 并调整 `scale`；
3. 运行 `node scripts/sync-exhibits.mjs`，同步离线回退数据后再提交。

模型加载失败时游戏会保留原来的占位模型，便于逐个替换和独立合并。

## 主要目录

```text
models/                 角色与十个飞行器模型
data/exhibits.json      飞行器名称、坐标、模型路径与交互距离
js/ExhibitManager.classic.js
                        游玩场景模型加载与占位模型
js/InfoPanel.classic.js 详情界面及模型挂载事件
concepts/proximity-ui/  十套靠近 UI 的设计参考
textures/               首页和场景图片资源
media/                  发射过场视频
```

## 协作约定

- 一个 Pull Request 尽量只补充一个飞行器模型，便于检查尺寸和性能。
- 不要修改飞行器的 `id`、时间线顺序或坐标，除非任务明确要求。
- 不要把 Blender、Maya 等工程源文件直接放进网页资源目录；仓库中只提交运行所需的 `.glb`。
- 浏览器中确认模型、靠近 UI、详情界面和结局流程均能正常运行后再提交。

