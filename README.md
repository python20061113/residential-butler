# 住宅管家

在本机运行的三维住宅。房间、柜子和抽屉通过本地文件索引映射到这台电脑上的文件。千问管家可以对话、查找文件和操作房屋中的设备。

## Windows 启动

1. 安装 Node.js 24 和 Ollama。电视内置浏览器还需要 Chrome 或 Edge。
2. 安装下方模型，确保 Ollama 正在运行。
3. 双击 `启动.vbs`，或访问 [住宅管家](http://127.0.0.1:4323/)。

首次启动会扫描本机固定磁盘并建立索引。也可提前用环境变量 `HOUSE_ROOTS` 指定要纳入索引的目录，值为 JSON 数组，例如 `["D:/资料","D:/相册"]`。索引中的位置是当前电脑的绝对路径。项目可移动。换电脑后从一份干净的项目副本启动，即可生成新索引。

## 安装配套模型

配套模型为 **Qwen3.5-9B Q3_K_M**，含视觉组件共约 5.6 GB。

### 从本仓库的 Release 安装

从 [v0.1.0 的发布页](https://github.com/python20061113/residential-butler/releases/tag/v0.1.0) 下载全部 `model-*.part-*` 附件，放进项目根目录的 `model-parts` 文件夹。在项目根目录打开 PowerShell 并运行：

```powershell
node .\model\install-model.mjs
ollama list
```

如果 Ollama 服务使用自定义模型目录，可运行 `node .\model\install-model.mjs .\model-parts 'D:\OllamaModels'`，把最后一项改为服务实际使用的路径。安装脚本在写入模型索引之前会校验每个模型文件。

### 直接通过 Ollama 下载

```powershell
ollama pull hf.co/unsloth/Qwen3.5-9B-GGUF:Q3_K_M
```

## 本地数据

`data/` 在启动时生成，其中含有文件索引、管家记忆和浏览器登录资料。分享程序时请省略该目录。仓库里的内容不包含使用者的文件。

## 模型来源

- [Qwen3.5-9B](https://huggingface.co/Qwen/Qwen3.5-9B) 由 Qwen 团队发布，使用 Apache 2.0 许可。
- [Unsloth GGUF](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF) 提供本项目使用的 Q3_K_M 量化权重。Release 附件保存 Ollama 下载的原始权重和视觉组件，分卷重组时会校验原始文件的 SHA-256。
- 模型许可见 [model/LICENSE](model/LICENSE)。Three.js 的许可见 [web/vendor/LICENSE](web/vendor/LICENSE)。
