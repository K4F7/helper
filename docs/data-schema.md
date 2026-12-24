# 课表数据结构与 262 预排课表映射说明

## 一、浏览器导入 Excel 列映射（已适配 `附件4.262学期预排课表.xls`）

`src/services/excelParser.ts` 会自动扫描所有工作表，跳过辅助 Sheet，选中包含 `课程` 及排课字段的表头行：

| Excel 列名 | 映射到字段 | 处理规则 |
| --- | --- | --- |
| `承担单位` | `unit` | 原文保留 |
| `课程` | `code`, `name` | 自动拆分 `[1004501561]互联网+商业模式创新` 为代码与名称 |
| `学分` / `学时` | `credit`, `hours` | 转为数字 |
| `课程类别一` + `课程类别二` | `category`, `block`, `type` | 拼接为 `课程类别二/课程类别一`，兼容 2024/2026 培养方案（含 `2026综合素养拓展/公共课/体育课`） |
| `授课方式` | `method` | 如 `理论`、`实验` |
| `上课班号` | `classCode` | 用于组合 `offerKey` 与教学班标识 |
| `上课班级名称` | `className` | 体育课提取具体项目（如 `网球`/`羽毛球`）；辅修课识别 `辅修班` |
| `任课教师部门【主讲教师】` | `college` | 原文保留 |
| `任课教师` | `teacher` | 原文保留 |
| `合班信息` | `adminClass`, `classText` | 拆分统计生成顶部班级下拉索引 `classes` |
| `上课时间地点` | `weeksRaw`, `weeks`, `weekday`, `start`, `end`, `periodRaw`, `place` | 支持逗号分隔多段上课时间（如 `1-16周 一[6-8] 麦一教1108(108),1-16周 二[3-5] ...`）、分散周次（`3,4,8,9周`）及单双周 |
| `校区` | `campus` | 用于校区筛选与跨校区连续上课风险提醒 |

## 二、标准云端 JSON 结构（Effect v4 `CourseDatasetSchema`）

通过弹窗中「导出为标准 JSON（云端托管用）」可直接生成，格式由 `src/domain/types.ts` 中的 `CourseDatasetSchema` 校验：

```json
{
  "blocks": ["必修课", "公共外语选修课", "美育选修", "体育", "其他课程"],
  "classes": [
    { "name": "软件工程241", "count": 42 }
  ],
  "schedule": [],
  "generalCourses": [],
  "meta": {
    "label": "262学期预排课表",
    "source": "remote-json",
    "updatedAt": "2026-12-24T10:00:00.000Z"
  }
}
```
