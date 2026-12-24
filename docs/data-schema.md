# 课表数据结构说明（Dataset Schema）

原单文件 HTML 在 `<script id="data" type="application/json">` 中内嵌了由 Excel 转换而来的全量课表 JSON。本仓库已移除该内置数据，并在 `src/data/loader.js` 中保留了对同一数据结构的完整兼容。

将同结构 JSON 放到本地 `data/courses.json`（已被 `.gitignore` 忽略），或通过 `setDataset(rawData)` 注入即可驱动应用。

## 顶层结构

```json
{
  "blocks": ["公共外语选修课", "美育选修", "..."],
  "stats": {
    "scheduleRows": 0,
    "generalRows": 0,
    "grade24GeneralRows": 0,
    "uniqueCourses": 0,
    "campusCounts": {}
  },
  "classes": [
    { "name": "班级名称", "count": 0 }
  ],
  "schedule": [],
  "generalCourses": []
}
```

## `schedule` 排课记录字段

每条记录代表教学班的一个排课时间段行：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `number \| string` | 行唯一标识 |
| `offerKey` | `string` | 教学班/开课记录标识 |
| `code` | `string` | 课程代码 |
| `name` | `string` | 课程名称 |
| `credit` | `number` | 学分 |
| `hours` | `number` | 学时 |
| `teacher` | `string` | 主讲教师 |
| `otherTeachers` | `string` | 其他教师 |
| `category` | `string` | 课程类别（用于识别必修、选修、体育、辅修等） |
| `block` | `string` | 原始归属板块 |
| `type` | `string` | 样式分类（`major` / `elective` / `public` / `general` / `pe` / `language` / `politics` / `minor` / `other`） |
| `status` | `string` | 开课状态 |
| `method` | `string` | 授课方式 |
| `exam` | `string` | 考核方式（如 `考试` / `考查`） |
| `classCode` | `string` | 上课班级代码 |
| `className` | `string` | 班级名称 |
| `classGroup` | `string` | 上课班组（多教学班合并/区分优先依据） |
| `mainClass` | `string` | 主班级 |
| `groupName` | `string` | 分组名称 |
| `adminClass` | `string` | 行政班列表 |
| `classText` | `string` | 汇总适用班级/体育项目文本 |
| `weeksRaw` | `string` | 原始周次字符串（如 `1-16`） |
| `weeks` | `number[]` | 展开后的周次数组 |
| `periodRaw` | `string` | 原始节次字符串（如 `一[1-2节]`） |
| `weekday` | `number` | 星期（`1`–`7`，无固定时间可为 `0`） |
| `start` | `number` | 开始节次（`1`–`13`） |
| `end` | `number` | 结束节次（`1`–`13`） |
| `place` | `string` | 上课地点 |
| `unit` | `string` | 承担单位 |
| `college` | `string` | 所属院系 |
| `campus` | `string` | 校区名称 |
| `searchText` | `string` | 预拼接搜索文本（可空，模块会兜底） |

## `generalCourses` 通识/网课库字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `gid` | `string` | 唯一标识 |
| `sheet` | `string` | 来源工作表名 |
| `applies` | `string` | 适用年级说明 |
| `module` | `string` | 通识模块名 |
| `block` | `string` | 归属板块 |
| `code` | `string` | 课程代码 |
| `name` | `string` | 课程名称 |
| `owner` | `string` | 开课单位或平台名 |
| `credit` | `number` | 学分 |
| `remark` | `string` | 备注（含不可选提示规则检测） |
| `online` | `boolean` | 是否为线上/校外网课 |
| `forGrade24` | `boolean` | 是否适用当前年级筛选 |
| `inSchedule` | `boolean` | 是否同时出现在排课表 |
| `searchText` | `string` | 预拼接搜索文本 |
