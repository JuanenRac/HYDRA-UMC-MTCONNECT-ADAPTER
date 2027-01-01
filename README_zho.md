<!-- =============================================================================
HYDRA-UMC-MTCONNECT-ADAPTER - MTConnect probe/current/sample endpoints
Copyright (C) JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
GPL-3.0-or-later - see LICENSE
============================================================================= -->

<p align="center">
  <img src="images/HYDRA_UMC_BANNER.svg" alt="HYDRA-UMC-MTCONNECT-ADAPTER banner" width="100%">
</p>

# 🏭 HYDRA-UMC-MTCONNECT-ADAPTER

<p align="center"><a href="README.md">🇺🇸 English</a> | <a href="README_spa.md">🇪🇸 Español</a> | <a href="README_fra.md">🇫🇷 Français</a> | <a href="README_ita.md">🇮🇹 Italiano</a> | <a href="README_deu.md">🇩🇪 Deutsch</a> | 🇨🇳 <b>简体中文</b> | <a href="README_jpn.md">🇯🇵 日本語</a> | <a href="README_por.md">🇵🇹 Português</a></p>

### 🛠️ 用于机床监控的标准化 XML/HTTP 接口

<p align="center">
  <img src="https://img.shields.io/badge/License-GPL%203.0--or--later-blue.svg" alt="GPL 3.0 or later">
  <img src="https://img.shields.io/badge/Standard-MTConnect-blue.svg" alt="Standard">
  <img src="https://img.shields.io/badge/Format-XML%20%2F%20HTTP-orange.svg" alt="Format">
  <img src="https://img.shields.io/badge/Tests-325%20passing-2ea44f.svg" alt="Tests">
  <img src="https://img.shields.io/badge/Version-0.2.8-0f6cbd.svg" alt="Version">
  <img src="https://img.shields.io/badge/Maturity-functional-0F6CBD.svg" alt="Maturity">
</p>

---

**诚实核查 - 今天真正能运行的部分：** 单位换算(`src/units.ts`)、质量/时间戳/错误码映射(`src/dataitem.ts`)、轮询/缓存(`src/reader.ts`)、由真实 HYDRA-UMC-SERVER 支持的机器读取器(`src/hydraServerReader.ts`)，以及 HTTP 服务器(`src/server.ts`)都是真实的并经过测试(16 个文件共 325 个测试通过，其中包括通过 `supertest` 对一个真实监听套接字发出的真实 HTTP 请求——而不仅仅是编译检查)。默认情况下设备模型是一个 HydraNode（`hydra_umc_1`）；设置 `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` 后，会根据 HYDRA-UMC-SERVER 自身的实时机器人列表为每台机器人生成一个 Device（已用模拟列表测试）。所输出的 XML 已经过验证，结构符合规范(命名空间、`Device`/`DataItem` id、共享的 `instanceId`),但尚未针对真实的第三方 MTConnect Agent 或采集器进行过实际联调测试。具体已交付的内容请见 `CHANGELOG.md`。

---

> **安全与安防现状:**本生态系统不是经认证的安全系统。目前尚无硬件 E-STOP 通路,没有由固件强制执行的限位或联锁;运动指令仅在一台 3D 打印机和一台贴片机上驱动过真实机器(未在 CNC 或激光机上),这里的任何停止都不是安全功能;固件映像使用 CRC-32 和 Ed25519 签名校验,发布构建会拒绝已公开的开发密钥(中继之后的 URTC 引导程序不再使用共享密钥:主板用公钥表校验 Ed25519 记录,扩展板只有在主板确认了该确切映像之后才会安装它);TLS 与双向 TLS 均为可选项,默认关闭;自制电路板尚未组装或测试。在依赖此处任何说法来保障人身安全之前,请先阅读[安全基线](https://github.com/JuanenRac/HYDRA-UMC-DOCS/blob/main/docs/SECURITY_BASELINE.md)和[威胁模型](https://github.com/JuanenRac/HYDRA-UMC-DOCS/blob/main/docs/THREAT_MODEL.md)。

---

## 📋 速览

| | |
|---|---|
| 版本 | `0.2.8` |
| 成熟度 | 可用 |
| 测试 | 325 (`npm test`) |
| 技术栈 | Node.js / Express / MTConnect 1.7 XML |
| 目标 | HYDRA-UMC 工作单元的 Raspberry Pi CM5 |
| 真实硬件 | 不适用：这里的内容不在硬件上运行 |

**跳转：** [概述](#-概述) · [架构](#-架构) · [配置](#-配置) · [快速开始](#-快速开始) · [测试](#-测试) · [仓库结构](#-仓库结构) · [相关项目](#-相关项目)

## 🚦 项目状态

每一行是本仓库的一个部分，灯号表示它今天做到了哪一步。内容依据仓库能够展示的证据（测试、构建、运行），而不是计划。

🟢 已完成并验证 · 🟡 可用，有已知限制 · 🟠 部分完成或尚未验证 · 🔴 未完成或不可用 · ⚪ 不适用

| 领域 | 状态 | 在这里的含义 |
|---|---|---|
| 软件 | 🟡 | 主要用途可用；本 README 中的诚实性检查列出了仍然缺少的内容 |
| 测试 | 🟢 | 325 项自动测试，每次变更都会运行 |
| 真实硬件 | ⚪ | 不适用：这里的内容不在硬件上运行 |
| 接口与协议 | 🟡 | 提供的路由或消息已有文档，并用客户端测试过；尚未被所有客户端使用 |
| 集成 | 🟡 | 其消息和路由已对照 SDK 的共享契约检查；尚未与真实设备一起运行 |
| 安全性 | 🟡 | 访问控制、输入限制或签名已实现并在计算机上测试；项目之外无人审查过 |
| 部署 | 🟠 | 已作为发布版本公开；在干净机器上安装有文档，但没有记录 |
| 运维 | 🟠 | 会写日志；尚无指标或健康检查端点 |
| 设备协议 | 🟠 | 使用其设备的协议；仅用仿真和模拟器检查过，从未对真实机器检查 |
| 文档 | 🟢 | 八种语言的 README，每次变更都会与清单核对 |

## 🎯 概述

**HYDRA-UMC-MTCONNECT-ADAPTER** 是用于机床监控的传统及工厂标准桥接
服务。它实现了 MTConnect 协议（1.7 版文档，已用官方 XSD 校验），将机器人集群暴露为一组
标准化的机床。

它提供一个只读的 XML/HTTP 接口，使传统工业软件无需专用驱动程序即可
监控 HydraNode 的执行状态、可用性和主轴温度。

### 关键特性：
* 🏭 **标准化机器数据：** 将一个 HydraNode 暴露为符合 MTConnect 标准的设备。*（默认一个 HydraNode（`hydra_umc_1`）；设置 `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` 后为 HYDRA-UMC-SERVER 实时列表中的每台机器人生成一个 Device — 见 `docs/API.md`）*
* 📄 **XML 数据流：** `GET /current` 中真实的、经轮询得到的 `<Events>`/`<Samples>` 块，采用标准 XML 格式。*(已实现)*
* 🔌 **真实机器数据源：** `HydraServerMachineReader`(`src/hydraServerReader.ts`、`HYDRA_UMC_SERVER_URL`)会轮询真实运行中的 HYDRA-UMC-SERVER 自身的 `GET /api/settings`,并报告某台真实机器人的真实状态(`AVAILABLE`/`ACTIVE`/`INTERRUPTED`/`PROGRAM_COMPLETED`/`READY`)——不仅仅是 `FixtureMachineReader` 兜底方案。详见 `docs/API.md`。*(已实现)*
* 🌐 **HTTP 接口：** 可通过简单的 RESTful 查询访问，便于集成。*(已实现)*
* 🔍 **代理兼容性：** 已验证会输出符合规范形态的 XML（正确的命名空间、一致的 `Device`/`DataItem` id、共享的 `instanceId`——见 `tests/server.test.ts`）——尚未针对真实的第三方 MTConnect 代理/采集器进行实测。
* 📐 **真实的单位/质量映射：** 每个 DataItem 的原生单位、质量、UTC 时间戳和错误代码都由一个真实的、带版本管理的映射计算得出——无需硬件即可测试。*(已实现)*
* 🩹 **降级模式输出：** 当数据源宕机或报告无效数据时，会以 MTConnect 自身真实的 `UNAVAILABLE` 值呈现，而不是崩溃或过期数据；文档仍然符合官方模式。
* 🧮 **观测缓冲区：** DataItem 的每次变化都是一条带有独立序列号的观测，保存在可容纳 `MTCONNECT_BUFFER_SIZE` 条观测的缓冲区中；`GET /sample?from=<nextSequence>&count=<n>` 只返回此后发生的内容，因此客户端循环不会丢失或重复任何变化。*(已实现)*
* 🧪 **不编造数据：** 没有 `HYDRA_UMC_SERVER_URL` 时，所有 DataItem 均为 `UNAVAILABLE`；合成的演示数值仅在设置 `HYDRA_UMC_MTCONNECT_DEMO=1` 时提供，且设备的描述中会注明。*(已实现)*
* 🧩 **状态、按设备的路由与 HTTP 状态码：** CONDITION 类型的 DataItem 以 Normal、Warning、Fault 或 Unavailable 输出（带消息和原生代码），设备拥有时会在 `/probe` 中声明；设备声明了 `ASSET_CHANGED` 和 `ASSET_REMOVED`（它没有资产，所以保持 UNAVAILABLE）；`/HydraNode_1/probe`、`/current` 和 `/sample` 针对该设备应答；`HYDRA_UMC_MTCONNECT_HTTP_ERRORS=1` 让 MTConnectError 携带 HTTP 400 或 404 而不是 200（默认关闭）。全部已用官方 XSD 校验。 *(已实现)*
* 🔌 **面向 cppagent 的 SHDR 输出：** 设置 `HYDRA_UMC_MTCONNECT_SHDR_PORT` 后，适配器还会通过 TCP 以 SHDR 行（`时间|dataItemId|值`，状态为 `时间|id|级别|原生代码|||消息`）提供相同的观测值，现成的 MTConnect 代理即可读取。客户端先收到每个 DataItem 的最新值，随后收到每次变化；它唯一可以发送的行是 `* PING`，回复 `* PONG`。只读。除非 `HYDRA_UMC_MTCONNECT_SHDR_HOST` 另行指定，否则监听 `127.0.0.1`。已用模拟代理测试。 *(已实现，尚未用真实 cppagent 试过)*
* 🔌 **读取 CNC 桥接的 SHDR 数据流(可选):** 设置 `HYDRA_UMC_MTCONNECT_SHDR_SOURCE=host:port` 后，代理从另一个适配器的 SHDR 输出获取机床的执行状态和可用性；连接丢失时，所有 DataItem 显示为不可用，而不是最后一次的值。只读。
* 🤖 **每台机器人一个 Device（可选）：** 设置 `HYDRA_UMC_MTCONNECT_DEVICE_PER_ROBOT=1` 后，设备模型跟随 HYDRA-UMC-SERVER 的实时机器人列表：每台机器人一个 Device `Robot_<id>`，带有自己的 `execution` 和 `avail` 以及不会冲突的 id（`robot_<id>_execution`）；新出现的机器人会被声明，离开的机器人变为 UNAVAILABLE，`/Robot_<id>/current` 只回答一台机器人。默认关闭：单一的 `HydraNode_1` 保持原样。*（已实现，已用模拟列表测试）*
* ⏪ **历史与实时流：** `GET /current?at=<sequence>` 返回设备在较早序列号时的状态，`GET /sample?interval=<ms>` 保持连接打开，每个间隔发送一个包含新观测的 multipart 部分（空部分即心跳），并有打开流的上限（`MTCONNECT_MAX_STREAMS`）和最小间隔（`MTCONNECT_MIN_STREAM_INTERVAL_MS`）。*（已实现）*
* 🔌 **CNC 的 DataItem（可选，默认关闭）：** 设置 `HYDRA_UMC_MTCONNECT_CNC_ITEMS=1` 后，设备还会声明 `estop`（`EMERGENCY_STOP`）、`door`（`DOOR_STATE`）、`spindle_speed`（`SPINDLE_SPEED`，`REVOLUTION/MINUTE`）、`path_feedrate`（`PATH_FEEDRATE`，`MILLIMETER/SECOND`，由桥接报告的 mm/min 换算）以及一个 `system` 状况，SHDR 来源读取器从 `HYDRA-UMC-BRIDGE-CNC` 的数据流中为它们供值（状况带代码和消息；桥接不知道的值保持不可用）。不开启时，设备与以前完全一样。只读。*（已实现，用 MTConnect 1.7 模式和模拟数据流测试；尚未用真实 cppagent 或 CNC 试过）*

## 🧩 在 HYDRA-UMC 中的角色

**HYDRA-UMC-MTCONNECT-ADAPTER** 把机器人以 MTConnect 设备的形式呈现给工厂监控软件：通过 HTTP 提供只读 XML（`/probe`、`/current`、`/sample`），数据来自 `HYDRA-UMC-SERVER`。它不会向任何机器发送命令。

> **平台：** 本 README 中的 CM5 指的是目前正在运行的试验台；HYDRA-UMC 的目标平台是 NVIDIA Jetson Orin NX 16 GB，这是尚未制造或测试的设计。

## 🏛️ 架构

<p align="center">
  <img src="images/architecture.svg" alt="HYDRA-UMC-MTCONNECT-ADAPTER architecture" width="100%">
</p>

<details>
<summary>图表的文本版本（Mermaid）</summary>

```mermaid
flowchart LR
    HYDRA["HYDRA-SERVER"] --> ADAP["MTCONNECT-ADAPTER"]
    ADAP --> XML["XML / HTTP Stream"]
    XML --> AGENT["MTCONNECT-AGENT"]
    AGENT --> HTTP["HTTP GET /current"]
    HTTP --> MONITOR["Industrial Monitor / ERP"]
```

</details>

### 架构与设计决策

* **为何这是 HYDRA-UMC-GATEWAY-INDUSTRIAL 的兄弟项目，而非子模块。** 每个协议适配器都是可独立部署/重启的进程——一次 MTConnect XML 生成问题永远不会导致与其并行运行的 OPC-UA 或 MQTT 适配器宕机。
* **为何是一个真实的 MTConnect 设备/代理流，而非通用的 XML 导出。** 支持 MTConnect 的工厂软件（许多 CNC/MES 工具）期望该标准所定义的特定设备/代理/组件模式——通用导出会需要在另一端使用自定义解析器，从而完全违背了使用 MTConnect 协议的初衷。
* **为何入口点今天只打印身份/版本，在健康检查监听器启动后才退出。** 处于脚手架（scaffolding）阶段，与父项目自身 README 中的理由相同——一个真正的适配器本质上是长期运行的。
* **这如何融入生态系统的其余部分。** 作为 HYDRA-UMC-GATEWAY-INDUSTRIAL 下的同级服务——将 HYDRA-UMC-SERVER 自身的状态转换为一个真实的 MTConnect 设备/代理数据流。
* **真实的 HTTP 测试,而不仅仅是编译检查。** `tests/server.test.ts` 使用 `supertest`(在真实监听套接字上发出的真实 HTTP 请求)来验证 `GET /probe` 和 `GET /current` 返回符合规范形状的 XML,具有匹配的命名空间、两个文档之间一致的 `Device`/`DataItem` id,以及共享的 `instanceId`。
* **为何单位转换、质量分类和读取机器是三个独立的模块。** `src/units.ts`（纯转换数学运算）、`src/dataitem.ts`（质量/时间戳/错误代码映射）和 `src/reader.ts`（对 `MachineReader` 进行轮询/缓存）都可以单独测试，无需硬件或 HTTP——这正是一个明确的关注点：通过完整的 HTTP 往返发现的单位转换错误既难以定位又容易被忽略。
* **为何降级的 DataItem 渲染 MTConnect 真实的 `UNAVAILABLE` 值，而不是自定义的错误形式。** MTConnect 代理和客户端本来就知道如何显示 `UNAVAILABLE`——复用规范自身的词汇，意味着下游工具今天就能平稳降级。原因（无数据、单位转换、数据源宕机、数据过期）不放入文档：官方模式没有对应属性，而带有多余属性的文档会被做校验的解析器拒绝。
* **为何 `CachedReader` 的轮询限制是通用的，而非针对 `spindle_temp` 硬编码。** 目前该环境中还没有真实的机器数据源，但它所防范的真实风险——每次访问 `/current` 都对一台使用了几十年的控制器发起请求轰炸——适用于未来最终取代 `FixtureMachineReader` 的任何数据源，因此这个节流机制存在于 `MachineReader` 接口层面，而不是存在于单个 DataItem 自身的处理逻辑中。

## 🖼️ 屏幕截图

在测试台上使用虚构的示例数据截取，背后没有真实的安装。

<p align="center">
  <img src="images/screenshots/current.png" alt="MTConnect 文档" width="100%">
</p>

<p align="center"><em>适配器以 XML 提供当前值，此处使用合成演示数据源，而非真实机床。</em></p>

## ⚙️ 配置

监听端口首先从 `HYDRA_UMC_MTCONNECT_PORT` 读取（默认 5000）。共享的 `PORT` 仍可作为最后手段并会打印警告，这样多个服务共用的环境文件就不会意外把代理移到另一个服务的端口上；已设置但不是有效端口的值会终止启动，容器健康检查遵循相同的顺序。

`HYDRA_UMC_MTCONNECT_SHDR_PORT`（常用端口为 7878）以 SHDR 向 cppagent 之类的代理提供相同的观测数据。另有两个数据源，各自在设置地址之前保持关闭：`HYDRA_UMC_MTCONNECT_JOBS_URL`（HYDRA-UMC-JOB-DISPATCHER，配合 `HYDRA_UMC_MTCONNECT_JOBS_TOKEN`）提供 `PartCount`（已完成的作业数）和 `Program`（机器人当前执行的作业），`HYDRA_UMC_MTCONNECT_FAULTS_URL`（配合 `HYDRA_UMC_MTCONNECT_FAULTS_TOKEN`）根据控制器和工具头的活动故障提供两个状态 `mcu_condition` 和 `urtc_condition`。停止的数据源只会让它自己的 DataItem 变为 UNAVAILABLE，且这两个数据源服务于单一设备 `HydraNode_1`（与每个机器人一个 Device 的模式同时使用会被拒绝）。`docs/adapter-manifest.json` 为连接器中心描述该适配器。

## 🚀 快速开始

需要 Node.js 20 或更高版本及 npm。

```bash
npm install
npm test
npm run build
npm start
curl http://127.0.0.1:5000/probe
```

## 🧪 测试

运行 `npm test` 会执行 325 个自动测试。 不需要硬件，也不需要这台机器以外的任何东西。

CI 运行 `HYDRA_UMC_CI=1 python tools/ci_validate.py`，检查清单、文档、八个 README 和图片。

## 🏗️ 构建与发布

### 前提条件
- [Node.js](https://nodejs.org/)（建议 v20 或更高版本）
- npm

### 安装
```bash
npm install
```

### 开发模式
使用 `tsx` 直接运行适配器（无需打包器）：
- **Windows：** 双击 `dev.bat` 或运行 `npm run dev`
- **Linux/Mac：** 运行 `./dev.sh` 或 `npm run dev`

### 生产构建
使用 esbuild 将适配器打包为单个可部署文件：
- **Windows：** 双击 `build.bat` 或运行 `npm run build`
- **Linux/Mac：** 运行 `./build.sh` 或 `npm run build`

然后启动它：
```bash
npm start
```

适配器监听 `0.0.0.0:5000`——任何 MTConnect Agent/采集器都可以查询
`GET http://<host>:5000/probe`（静态设备模型）、
`GET http://<host>:5000/current`（最新的 DataItem 值），以及
`GET http://<host>:5000/sample?from=<sequence>`（真实、诚实的流式缓冲区语义——见 `docs/API.md`）。

要报告一台真实的机器人，请设置 `HYDRA_UMC_SERVER_URL`。HYDRA-UMC-SERVER 只会对已登录的账户响应 `GET /api/settings`，因此还要给适配器提供凭据：`HYDRA_UMC_SERVER_TOKEN`（服务器已签发的令牌），或 `HYDRA_UMC_SERVER_USER` 和 `HYDRA_UMC_SERVER_PASSWORD`（适配器自行登录，并在会话过期时重新登录）。两者都没有时，数据源会被报告为不可用（`SOURCE_UNAVAILABLE`）。`HYDRA_UMC_MTCONNECT_HOST` 用来收窄监听地址（默认 `0.0.0.0`），例如在本地反向代理之后设为 `127.0.0.1`。服务器的响应最多读取 4 MiB。

### 版本管理
`npm run build` 只负责打包服务器。版本只由 `python tools/hydra_project_tool.py bump`（通过 `bump_manifest_version.py`）提升。

## 📂 仓库结构

<p align="center">
  <img src="images/repository-structure.svg" alt="Repository structure of HYDRA-UMC-MTCONNECT-ADAPTER" width="100%">
</p>

<details>
<summary>目录树的文本版本</summary>

```text
HYDRA-UMC-MTCONNECT-ADAPTER/
├── src/                       源代码（Node/TypeScript —— 适配器、映射器、HTTP）
├── tests/                     Vitest 测试套件——data item 映射、单位、reader 与服务器行为
├── docs/                      项目文档
├── images/                    README 横幅和截图
├── schemas/                   mtconnect-1.7/: 用于校验响应的 MTConnect 1.7 XSD 模式 (附 NOTICE)
├── scripts/                   实用脚本（bump-version.mjs）
├── tools/                     build_test.py (不改版本的构建检查)、ci_validate.py (CI 使用的清单/CHANGELOG/文档校验)、hydra_project_tool.py,以及共享的 _doc_policy.py 和 _readme_parity.py
├── .github/                   CI 工作流和 Issue 模板
├── CHANGELOG.md               每个版本的变更
├── Dockerfile                 容器镜像
├── build-test.sh              不修改内容的构建检查
├── build.sh                   构建并检查；从不改变版本
├── bump_manifest_version.py   同步清单版本
├── dev.sh                     开发模式
├── hydra-umc.project.json     清单：版本、成熟度、系列
├── package.json               包的元数据和脚本
└── test.sh                    运行测试
```

</details>

## 🗺️ 路线图与已知限制

**当前已知限制**

* **第一阶段：** OPC-UA 发布/订阅实现，用于高速数据交换和传统协议桥接。
* **第二阶段：** 用于海量 IoT 设备管理和高并发的 MQTT Broker 集群。
* **第三阶段：** MTConnect 适配器支持，用于多厂商 CNC 和 PLC 机械集成。
* **第四阶段：** 支持 MTConnect 多设备聚合以及标准化的 XML/HTTP 遥测流。

## 🌍 语言

本 README 和仓库文档提供八种语言：英语、西班牙语、德语、法语、意大利语、日语、中文和葡萄牙语（葡萄牙）。它们同时编写，并由 CI 检查八个文件拥有相同的章节和相同的链接。 本仓库没有自己的界面或消息目录，因此没有需要翻译的界面文字。

## 🔗 相关项目

本项目是同一作者(JuanenRac / Electro Hobby 3D)打造的 HYDRA-UMC 机器人生态系统的一部分。值得了解,因为某个请求实际上可能是关于这些项目之一,而非本仓库本身。

**父项目**
- **[HYDRA-UMC-GATEWAY-INDUSTRIAL](https://github.com/JuanenRac/HYDRA-UMC-GATEWAY-INDUSTRIAL)** — 具备真实指令白名单/背压控制层的、中继至工业协议的集成中枢;本仓库是其自身工业网关中一个具体协议适配器所属的父项目。

**兄弟项目** —— HYDRA-UMC-GATEWAY-INDUSTRIAL 自身工业网关中的其他协议适配器
- **[HYDRA-UMC-OPCUA-SERVER](https://github.com/JuanenRac/HYDRA-UMC-OPCUA-SERVER)** — 经真实二进制协议客户端会话验证的真实 OPC-UA 地址空间。
- **[HYDRA-UMC-MQTT-BROKER](https://github.com/JuanenRac/HYDRA-UMC-MQTT-BROKER)** — 具备可选按客户端认证与主题 ACL 的真实 MQTT 代理。

**直接相关**
- **[HYDRA-UMC-SERVER](https://github.com/JuanenRac/HYDRA-UMC-SERVER)** — 每个控制客户端真正通信的真实无头后端(REST/WebSocket) —— 本适配器所暴露状态的来源。

**生态系统中的其他项目**

*核心硬件与平台*
- **[HYDRA-UMC](https://github.com/JuanenRac/HYDRA-UMC)** — 机器人手臂主板设计——NVIDIA Jetson Orin NX 主机 + 双核 STM32H757(CM5 保留为试验台),目标是通过 CAN-OTA/SPI-OTA 协调最多 8 条工具臂(固件处于早期阶段,尚无已组装的电路板)。
- **[HYDRA-UMC-OS](https://github.com/JuanenRac/HYDRA-UMC-OS)** — 面向 CM5 的可复现 Raspberry Pi OS 产品层——只读代理、经过验证的配置/配置文件、WiFi 首次配网。
- **[HYDRA-UMC-SDK](https://github.com/JuanenRac/HYDRA-UMC-SDK)** — 每个桥接都据此校验自身指令的共享 JSON-Schema 契约与软件作业门限边界(并非经认证的安全功能)。
- **[HYDRA-UMC-CONNECTOR-HUB](https://github.com/JuanenRac/HYDRA-UMC-CONNECTOR-HUB)** — 面向外部机器连接器的声明式适配器清单注册与校验工具；把 SDK 自身的契约理念扩展到外部机器，而不取代工业网关类项目。

*核心后端与客户端*
- **[HYDRA-UMC-STUDIO](https://github.com/JuanenRac/HYDRA-UMC-STUDIO)** — 具有实时多机器人 3D 可视化的网页控制面板。
- **[HYDRA-UMC-SUITE](https://github.com/JuanenRac/HYDRA-UMC-SUITE)** — 面向多台服务器的桌面(PySide6)集群指挥中心，打包为独立可执行文件。
- **[HYDRA-UMC-ANDROID-CONTROL](https://github.com/JuanenRac/HYDRA-UMC-ANDROID-CONTROL)** — 具有生物识别登录和配对 Wear OS 伴侣应用的原生 Android 控制应用。
- **[HYDRA-UMC-IOS-CONTROL](https://github.com/JuanenRac/HYDRA-UMC-IOS-CONTROL)** — 具有实时 WebSocket 同步的 iOS/iPadOS 控制应用(SwiftUI)。
- **[HYDRA-UMC-DSI](https://github.com/JuanenRac/HYDRA-UMC-DSI)** — 面向机载 7 英寸 DSI 触摸屏的原生触控界面，直接嵌入 CM5 本体。
- **[HYDRA-UMC-EDITOR-URDF](https://github.com/JuanenRac/HYDRA-UMC-EDITOR-URDF)** — 将完成的模型推送到 STUDIO 自身目录的桌面版图形化 URDF 创建/编辑工具。
- **[HYDRA-UMC-EDITOR-STL](https://github.com/JuanenRac/HYDRA-UMC-EDITOR-STL)** — 桌面 STL 模型编辑器，在 HYDRA-UMC-EDITOR-URDF 编辑的同一模型目录中变换/替换/移除/添加真实部件。
- **[HYDRA-UMC-BRIDGE-AMR](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-AMR)** — 通过 VDA 5050 MQTT 发布者为 AGV/AMR 车队提供的协调边界(仅针对仿真车队测试)。
- **[HYDRA-UMC-BRIDGE-CNC](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-CNC)** — 具备 GRBL 状态/控制字节访问能力的高层 CNC 单元协调器(仅针对模拟器测试)。
- **[HYDRA-UMC-BRIDGE-DROIDS](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-DROIDS)** — 面向足式/人形机器人的协调边界,带有 Boston Dynamics Spot 指令发送器(仅针对模拟器测试)。
- **[HYDRA-UMC-BRIDGE-LASER](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-LASER)** — 读取 3 路钥匙/外壳/联锁 GPIO 信号的激光单元协调器(仅针对模拟芯片测试;无法使激光器上膛或发射)。
- **[HYDRA-UMC-BRIDGE-OPENPNP](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-OPENPNP)** — 面向 OpenPnP 贴片机板级流程的安全高层协调器。
- **[HYDRA-UMC-BRIDGE-PRINTER3D](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-PRINTER3D)** — 面向 Moonraker/Klipper 3D 打印机的安全协调边界，具备真实的受控作业指令。
- **[HYDRA-UMC-BRIDGE-ROS2](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-ROS2)** — 带有惰性导入 rclpy ROS 2 传输层的协调器(尚未在 ROS 2 环境中运行)。
- **[HYDRA-UMC-BRIDGE-UAV](https://github.com/JuanenRac/HYDRA-UMC-BRIDGE-UAV)** — 面向搭载摄像头的无人机的协调边界,带有 MAVLink 指令发送器(仅针对模拟器测试)。

*URTC 工具平台*
- **[URTC](https://github.com/JuanenRac/URTC)** — 面向实体 Universal Robot Tool Controller 板卡的固件，通过 CAN 总线支持 25 种以上工具配置。
- **[URTC-FLASHER](https://github.com/JuanenRac/URTC-FLASHER)** — 面向 URTC 板卡的桌面图形烧录工具，支持 CAN-OTA 以及全芯片 SWD/JTAG。
- **[URTC-TESTER](https://github.com/JuanenRac/URTC-TESTER)** — 面向 URTC 板卡的桌面实时 CAN 总线诊断工具，每种工具配置对应一个面板。
- **[URTC-WEB-STUDIO](https://github.com/JuanenRac/URTC-WEB-STUDIO)** — 通过 Web Serial API 实现的浏览器版 URTC-TESTER 替代方案，无需本地安装。
- **[URTC-GATEWAY](https://github.com/JuanenRac/URTC-GATEWAY)** — URTC CAN 总线前的网关：允许的标识符列表、速率限制和会话密钥；软件已在计算机上测试，尚未在真实总线上测试。

*视觉 AI 节点(Hailo-8)*
- **[HYDRA-UMC-VISION-NODE](https://github.com/JuanenRac/HYDRA-UMC-VISION-NODE)** — 面向 Hailo-8 视觉流水线的集成中枢，具备逐阶段的真实硬件就绪检测。
- **[HYDRA-UMC-DETECTION-HEF](https://github.com/JuanenRac/HYDRA-UMC-DETECTION-HEF)** — 具备 Hailo 架构/校验和安全加载验证的真实编译模型注册表。
- **[HYDRA-UMC-VISION-STREAMER](https://github.com/JuanenRac/HYDRA-UMC-VISION-STREAMER)** — 具备真实 HailoRT 集成边界的真实 GStreamer 流水线 + MediaMTX 配置生成器。
- **[HYDRA-UMC-VISUAL-SERVOING-API](https://github.com/JuanenRac/HYDRA-UMC-VISUAL-SERVOING-API)** — 以区域状态为授权条件的 Position-Based Visual Servoing 修正律;尚无摄像头位姿估计。
- **[HYDRA-UMC-SAFETY-ZONES](https://github.com/JuanenRac/HYDRA-UMC-SAFETY-ZONES)** — 从文件读取物体位置的 v0 区域入侵、校准新鲜度与 E-STOP 请求逻辑;没有检测器为其供数,也尚未连接任何物理 E-STOP。

*认知 AI 节点(Hailo-10)*
- **[HYDRA-UMC-COGNITIVE-NODE](https://github.com/JuanenRac/HYDRA-UMC-COGNITIVE-NODE)** — 面向 Hailo-10 认知流水线(LLM/VLA/语音编排)的集成中枢。
- **[HYDRA-UMC-VLA-ENGINE](https://github.com/JuanenRac/HYDRA-UMC-VLA-ENGINE)** — 面向 Vision-Language-Action 模型的真实动作 token 编解码与轨迹生成。
- **[HYDRA-UMC-VOICE-UI](https://github.com/JuanenRac/HYDRA-UMC-VOICE-UI)** — 具备受限、需确认的 Watch 中继的真实语音前端(VAD + 意图解析)。
- **[HYDRA-UMC-SEMANTIC-PLANNER](https://github.com/JuanenRac/HYDRA-UMC-SEMANTIC-PLANNER)** — 基于真实规则的任务分解，以及针对 MCU 错误码的语义化错误恢复。
- **[HYDRA-UMC-DOCS-QA](https://github.com/JuanenRac/HYDRA-UMC-DOCS-QA)** — 面向本生态系统自身 Markdown 文档的真实纯标准库 TF-IDF 文档检索。
- **[HYDRA-UMC-LOCAL-TECHNICIAN](https://github.com/JuanenRac/HYDRA-UMC-LOCAL-TECHNICIAN)** — 面向生态系统自身的本地、按策略门控的 AI 维护技师——观察、诊断并提出修复建议;两个最高风险等级目前特意尚未实现。

*编排与集群*
- **[HYDRA-UMC-ORCHESTRATOR](https://github.com/JuanenRac/HYDRA-UMC-ORCHESTRATOR)** — 具备真实 gRPC/Protobuf 健康报告契约与任务状态机的集成中枢。
- **[HYDRA-UMC-JOB-DISPATCHER](https://github.com/JuanenRac/HYDRA-UMC-JOB-DISPATCHER)** — 基于真实 HTTP API 的真实优先级任务队列，支持去重。
- **[HYDRA-UMC-NODE-HEALING](https://github.com/JuanenRac/HYDRA-UMC-NODE-HEALING)** — 具备重试/退避与身份不匹配检测的真实基于 gRPC 的车队健康看门狗。
- **[HYDRA-UMC-PATH-PLANNER-3D](https://github.com/JuanenRac/HYDRA-UMC-PATH-PLANNER-3D)** — 具备真实障碍物/工作空间碰撞校验的真实基于 RRT 的三维路径规划器。
- **[HYDRA-UMC-SWARM-SYNC](https://github.com/JuanenRac/HYDRA-UMC-SWARM-SYNC)** — 经过多单元收敛属性测试的真实 CRDT LWW-Element-Map 状态同步。

*数字孪生与仿真*
- **[HYDRA-UMC-TWIN](https://github.com/JuanenRac/HYDRA-UMC-TWIN)** — 面向数字孪生引擎的集成中枢，具备真实的版本兼容性同步契约。
- **[HYDRA-UMC-HIL-BRIDGE](https://github.com/JuanenRac/HYDRA-UMC-HIL-BRIDGE)** — 在仿真与真实硬件之间带有软件碰撞联锁的硬件在环路由器(未在真实硬件上测试)。
- **[HYDRA-UMC-PHYSICS-REPLICA](https://github.com/JuanenRac/HYDRA-UMC-PHYSICS-REPLICA)** — 面向真实 URDF 子集的真实正向运动学与关节限位校验。
- **[HYDRA-UMC-SYNTHETIC-DATA-GEN](https://github.com/JuanenRac/HYDRA-UMC-SYNTHETIC-DATA-GEN)** — 具备 YOLO/COCO 标注导出功能的真实程序化 2D 场景生成器。

*数据与分析*
- **[HYDRA-UMC-DATALAKE](https://github.com/JuanenRac/HYDRA-UMC-DATALAKE)** — 具备真实数据摄入/查询 HTTP API 的真实 sqlite3 时序数据存储。
- **[HYDRA-UMC-ANOMALY-DETECTOR](https://github.com/JuanenRac/HYDRA-UMC-ANOMALY-DETECTOR)** — 具备漂移监测能力的真实 FFT + 统计基线异常检测器。
- **[HYDRA-UMC-PRODUCTION-REPORTS](https://github.com/JuanenRac/HYDRA-UMC-PRODUCTION-REPORTS)** — 基于 DATALAKE 历史数据的真实 OEE/可用率计算，支持可复现的 CSV 导出。
- **[HYDRA-UMC-TELEMETRY-COLLECTOR](https://github.com/JuanenRac/HYDRA-UMC-TELEMETRY-COLLECTOR)** — 面向 DATALAKE 的真实 CAN/WebSocket 数据摄入管道，支持序列去重。

*辅助工具与生态系统运维*
- **[HYDRA-UMC-DASHBOARD-AI](https://github.com/JuanenRac/HYDRA-UMC-DASHBOARD-AI)** — 基于 DATALAKE/ANOMALY-DETECTOR 的智能摘要与异常高亮面板，具备诚实的统计回退机制。
- **[HYDRA-UMC-TOOL-CLI](https://github.com/JuanenRac/HYDRA-UMC-TOOL-CLI)** — 具备真实、稳定退出码契约的车队 CLI，是 HYDRA-UMC-SERVER 自身 API 的真实在线客户端。
- **[HYDRA-UMC-WATCH](https://github.com/JuanenRac/HYDRA-UMC-WATCH)** — 带有触觉提醒模式与配对手机语音中继的 WearOS 伴侣应用(尚未在实体手表上运行)。
- **[URTC-SMART-RACK](https://github.com/JuanenRac/URTC-SMART-RACK)** — 面向板卡安装机架的固件，具备真实的工具 ID 解码与 Smart Idle 预热逻辑。
- **[URTC-VISION-TOOL](https://github.com/JuanenRac/URTC-VISION-TOOL)** — 面向热成像/RGB 检测工具头的固件及真实 Python 视觉伴侣程序。
- **[HYDRA-UMC-UPDATER](https://github.com/JuanenRac/HYDRA-UMC-UPDATER)** — 发现、克隆并更新本生态系统中每个仓库的管理类桌面工具。
- **[HYDRA-UMC-OS-REBUILDER](https://github.com/JuanenRac/HYDRA-UMC-OS-REBUILDER)** —— 构建即刻可烧录、预装生态系统最新版本的 CM5 镜像的 Windows/Linux 桌面工具,具备类似 Raspberry Pi Imager 风格的首次启动 Wi-Fi/用户/SSH 配置。
- **[HYDRA-UMC-OPS-AGENT](https://github.com/JuanenRac/HYDRA-UMC-OPS-AGENT)** — 维护事件协调器：一个低权限的边缘角色采集经过脱敏的库存/健康快照，一个控制面角色以只读方式渲染它，并请求某个 AI 提供方给出诊断建议——从不应用补丁，也从不部署任何内容。
- **[HYDRA-UMC-DEV-SERVER](https://github.com/JuanenRac/HYDRA-UMC-DEV-SERVER)** — 可复现的开发主机（Raspberry Pi 5 / CM5），保存整个生态系统的源代码，并在持久队列下运行有界的构建/测试任务；这是专用的开发角色，明确区别于运行中的 CM5。

## 📚 文档

更多阅读：

* **[docs/API.md](docs/API.md)** —— 真实的 HTTP 端点参考文档：`GET /probe`/`GET /current`/`GET /sample` 的请求/响应形态、完整的 XML 报文示例、两种真实的 `MachineReader` 实现(`FixtureMachineReader`/`HydraServerMachineReader`),以及对仍属占位实现部分的明确说明(唯一固定的 HydraNode——按机器人划分的动态设备树是另一项更大的独立工作)。
* [生态系统的安全基线](https://github.com/JuanenRac/HYDRA-UMC-DOCS/blob/main/docs/SECURITY_BASELINE.md)
* [生态系统的威胁模型](https://github.com/JuanenRac/HYDRA-UMC-DOCS/blob/main/docs/THREAT_MODEL.md)
* [本仓库的更新日志](CHANGELOG.md)
* [本仓库的许可证](LICENSE.md)

## 🤝 参与贡献与社区

* 提交 pull request 之前，请运行 `HYDRA_UMC_CI=1 py -3 tools/ci_validate.py`（或 `HYDRA_UMC_CI=1 python3 tools/ci_validate.py`）：它必须输出 `CI_VALIDATION=PASS`。此检查不要运行 `build.sh` 或 `build.bat`；构建不是检查。
* 八个 README 由 HYDRA-UMC-DOCS 中的同一个源生成；请勿手工编辑。修改源文件，再用 `tools/make_readmes.py` 重新生成。
* 不要在 README 中声称尚未运行过的内容：属实时请写“仅模拟”或“尚未在硬件上试过”。
* 请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)、[行为准则](CODE_OF_CONDUCT.md)、[SECURITY.md](SECURITY.md) 和 [SUPPORT.md](SUPPORT.md)。

## 👤 作者

**JuanenRac (Electro Hobby 3D)** · electrohobby3d@gmail.com

## 📜 许可证

GPL-3.0-or-later - [LICENSE](LICENSE).
