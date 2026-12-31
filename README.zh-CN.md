# Lint Everything

[**直接试用 →**](https://keweizhuazuki.github.io/lint-everything/?lang=zh) · [English](README.md) · [Agent Skill](skills/lint-everything/SKILL.md) · [规则手册](docs/guide.md) · [提议新规则](https://github.com/keweizhuazuki/lint-everything/issues/new?template=check.yml)

**AI 写的周报说新增了 128 人，表格里只有 118 人。** Lint Everything 在交付前把报告、幻灯片里的数字和你指定的数据源逐一核对，也能找出失效链接、残留占位符和不存在的命令。

[![报告写了 128 人，CSV 里网站 72 人、移动端 46 人，合计 118 人。工具定位到报告第 3 行。](docs/receipt.svg)](https://keweizhuazuki.github.io/lint-everything/?lang=zh)

## 30 秒试用

先挑一个错误试试。点击检查结果就能定位原文，点「查看修正版」可以看到同一组检查通过。

[周报多写了 10 人](https://keweizhuazuki.github.io/lint-everything/?lang=zh&example=report) · [README 教你执行不存在的命令](https://keweizhuazuki.github.io/lint-everything/?lang=zh&example=scripts) · [终稿里留着临时链接](https://keweizhuazuki.github.io/lint-everything/?lang=zh&example=copy)

**换成自己的文件**。点「检查我的文件」，同时选入 CSV 和报告。点「核对数字」，确认求和列和原文表述，再点「应用并复查」。可以把规则保存下来，下次写周报时复用。文件只在浏览器本地处理。

命令行需要 Node.js 22 或更高版本。首次下载需要网络，安装后可以离线运行，无需模型、API 密钥或其他运行时依赖。

```sh
npx -y github:keweizhuazuki/lint-everything --demo
npx -y github:keweizhuazuki/lint-everything --demo --fixed
```

第一条命令会**故意返回 1**，找出人数错误、丢失的文件和内部引用标记。第二条用同一套规则检查修正版，返回 0。演示不会改动你的项目文件。

## 检查自己的项目

```sh
npm install --save-dev github:keweizhuazuki/lint-everything
npx lint-everything .
npx lint-everything --staged
npx lint-everything --since HEAD
npx lint-everything docs/ --format prompt
```

| 交付内容 | 默认会查什么 |
| --- | --- |
| 文档、Word、PPT | 内部引用标记、临时工作区链接、中英文占位符、部分审阅痕迹 |
| Markdown、README | 本地链接、脚注、代码围栏、最近的 package.json 中不存在的 npm 脚本 |
| CSV、TSV、Excel、JSON | 错列、重复表头、错误值、JSON 语法和重复键 |
| 代码、Agent Skill | 省略实现的注释、只运行个别测试的标记、合并冲突、技能名称与说明 |

默认有错误会返回 1。加 `--strict` 后，警告也会拦截交付。读取失败或配置无效等情况返回 2。`--staged` 按 Git 索引中的完整内容检查，工作区里未暂存的改动不会改变结果。

老项目可以先用 `--since HEAD` 只拦住新增的问题。它会比较两个完整快照，即使报告没动，只要数据源变了导致数字对不上，也能报出来。可与 `--staged` 组合，检查本次准备提交的内容。[六个公开仓库实测](docs/field-test.md)

## 只核对一次，无需配置文件

例如，核对周报里的人数和 CSV 的「新增」列，或同时核对 Word、PPT 与 Excel 的汇总单元格。

```sh
npx lint-everything --from 明细.csv --sum 新增 --match "注册总数为 {value} 人" 周报.md
npx lint-everything --from stats.xlsx --cell '明细!B4' --match "注册总数为 {value} 人" 简报.docx 演示.pptx
```

把数字替换为 `{value}`，其余文字、空格和单位要和原文一致。程序会列出求和行数或单元格、计算值以及各文件中第一处表述的位置。每次核对都会检查所有匹配项，原件保持不变。

## 把改过一次的错写成规则

可以在试用页点「保存规则」，也可以在项目根目录创建 `.lint-everything.json`。下面的规则要求简报和幻灯片里的注册人数与 Excel 的汇总值一致，并阻止文档带着预览站链接上线。

```json
{
  "facts": [
    {
      "id": "signup-total",
      "from": "stats.xlsx",
      "cell": "明细!B4",
      "in": ["简报.docx", "演示.pptx"],
      "match": "注册总数为 {value} 人"
    }
  ],
  "checks": [
    {
      "id": "no-preview-host",
      "files": "docs/**/*.md",
      "forbid": "staging.internal",
      "message": "请换成公开文档网址。"
    }
  ]
}
```

每个目标文件都必须出现指定表述，同一表述出现多次会逐一核对。漏掉整句话、源数据读不到、数字不符都会报错。还支持 CSV 按列求和和 JSON Pointer，见[完整示例](skills/lint-everything/references/contracts.md)。可以直接修改仓库里的[小样本](examples/launch)试试。

## 安装 Agent Skill

```sh
npx skills add keweizhuazuki/lint-everything --skill lint-everything
```

也可以[下载独立 Skill 压缩包](https://github.com/keweizhuazuki/lint-everything/releases/download/v0.3.0/lint-everything-skill-0.3.0.zip)，解压到 Agent 的技能目录。里面已包含检查程序。安装后可以这样交代任务。

> 用 $lint-everything 检查这次发布材料。把简报和演示里的注册总数与 stats.xlsx 中的明细表 B4 核对。先列出问题和位置，保留原文件。

## 接入 GitHub Actions

在已有工作流的 checkout 步骤后加入以下内容。生产环境建议固定到审阅过的提交 SHA。

```yaml
- uses: keweizhuazuki/lint-everything@v0.3.0
  with:
    strict: 'true'
```

CLI 还可以输出 JSON、SARIF、GitHub 标注和给 Agent 的修复提示。详见[使用手册](docs/guide.md)。

## 边界与反馈

数字核对需要先指定来源。工具只读取工作簿保存的值，不重算公式，也不判断真伪、作者身份或排版质量。外部网址、图像、PDF 和图表仍需另行检查。分享报告前请检查路径、数字和项目自定义消息是否敏感。

如果遇到漏报或误报，欢迎[提供一组脱敏的正反例](https://github.com/keweizhuazuki/lint-everything/issues/new?template=check.yml)。如果它帮你拦住过一次错误，欢迎点个 Star，让更多人找到这个项目。

[参与贡献](CONTRIBUTING.md) · [隐私说明](SECURITY.md) · [MIT 许可证](LICENSE)
