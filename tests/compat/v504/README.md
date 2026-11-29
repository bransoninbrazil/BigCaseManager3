# 5.0.4 兼容对照

`reference.json` 是从 BigCaseManage 5.0.4 已发布安装包的 `main.js` 只读采集的完整快照。输入是 `tests/fixtures/bc.ts` 的固定假数据，日期为 2026-01-05。基线覆盖表记录、72 个列表筛选组合、已完成、当下、三种人员范围的整月日历、例行、日常、回收站、目录、Excel 视图及导出。

常规测试读取固定快照并检查输入夹具的 SHA-256、文件读写和实际查询差异。运行 `node scripts/compare-010.mjs`，或加上 `--report ./compare-010.md` 输出差异表。

## 独立复现

原始发行文件为 `big-case-manage-5.0.4.zip`，SHA-256 为 `a5af5f78e6e3e9a74f2db682d414305b90d9ed0169aa72fef07f4c57515598b3`。安装包中的 `big-case-manage/manifest.json` 声明版本 5.0.4。采集器校验 `main.js` 的 SHA-256 为 `4993714ba1eadc90fc1947fc49196e9c843e5546c17891e4b99c9604dccd54f7`。在项目根目录运行以下命令：

```sh
temp_dir=$(mktemp -d)
unzip -p big-case-manage-5.0.4.zip big-case-manage/main.js > "$temp_dir/main.js"
node scripts/compare-010.mjs --capture "$temp_dir/main.js" "$temp_dir/reference.json"
cmp tests/compat/v504/reference.json "$temp_dir/reference.json"
```

采集器在内存中运行旧发行版的查询函数，拦截写入。公开版重命名了「重点」「其他」分类，采集器在旧版输入与输出边界对应这些名字。查询结果中的记录 ID、编号、成员范围、统计值沿用旧版实际输出。原始夹具的哈希固定了输入，旧发行包的代码和个人库均不随插件分发。

此前从 5.0.4 源码提交 `6ad49fb` 采集的五组列表 ID 和计数保留在 `golden.json` 中，供交叉核验。`parse.ts` 是旧版的表解析器，用于检查新版本写出的文件。
