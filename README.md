# 3D 地形编辑器

基于 React + Rust+WASM + Three.js 的 3D 地形编辑工具

## 功能特性

- **Perlin 噪声地形生成**: 可调节种子、缩放、八度、持续度、间隙度等参数
- **地形刷工具**:
  - 升高: 抬升地形
  - 降低: 下降地形
  - 平滑: 平滑地形过渡
  - 平整: 将地形拉平到指定高度
- **纹理贴图**: 默认、草地、岩石、雪地四种预设材质
- **GLB 导出**: 将编辑好的地形导出为 GLB 格式 3D 模型文件
- **实时 3D 渲染**: 基于 Three.js 的高性能 3D 渲染

## 技术栈

**前端**:
- React 18
- TypeScript
- Three.js (3D 渲染)
- Vite (构建工具)

**后端 (WASM)**:
- Rust
- wasm-bindgen
- noise (Perlin 噪声库)
- serde (序列化)

## 前置要求

- Node.js >= 16
- Rust >= 1.65
- wasm-pack

## 安装 wasm-pack

```bash
cargo install wasm-pack
```

## 构建与运行

### 1. 构建 WASM 模块

```bash
npm run build:wasm
```

### 2. 安装依赖

```bash
npm install
```

### 3. 启动开发服务器

```bash
npm run dev
```

### 4. 构建生产版本

```bash
npm run build
```

## 操作说明

- **左键拖动**: 在地形上绘制，应用画笔效果
- **右键拖动**: 旋转 3D 视角
- **滚轮**: 缩放视图
- **中键拖动**: 平移视图

## 项目结构

```
m113/
├── wasm/                      # Rust+WASM 模块
│   ├── src/
│   │   └── lib.rs            # 地形计算核心逻辑
│   └── Cargo.toml            # Rust 依赖配置
├── src/                       # React 前端
│   ├── App.tsx               # 主应用组件
│   ├── App.css               # 样式文件
│   ├── types.ts              # TypeScript 类型定义
│   ├── main.tsx              # 应用入口
│   └── wasm/                 # 编译后的 WASM 模块
├── index.html                # HTML 模板
├── package.json              # npm 配置
├── vite.config.ts            # Vite 配置
└── tsconfig.json             # TypeScript 配置
```

## WASM 核心功能

`TerrainData` 类提供以下方法:

- `generate_perlin_noise()`: 生成 Perlin 噪声地形
- `brush_raise()/brush_lower()`: 地形升降画笔
- `smooth()`: 平滑画笔
- `flatten()`: 平整画笔
- `export_glb()`: 导出 GLB 模型
- `get_vertices()/get_indices()/generate_normals()/generate_uvs()`: 几何数据生成
