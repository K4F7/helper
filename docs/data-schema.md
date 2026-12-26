# 课表数据结构与 262 预排课表映射说明

## 一、浏览器导入 Excel 列映射（`src/services/excelParser.ts`）

`excelParser.ts` 会自动扫描工作簿中的工作表，通过 `HEADER_ALIASES` 匹配包含课程与排课信息的表头行（支持 `.xls` / `.xlsx` / `.csv` / `.json`，单文件上限 30 MB；CSV 使用 `raw: true` 读取以保留前导零与 `1-8` 等区间字符串；JSON 自动剥离 BOM）：

| 字段 | 兼容 Excel 列名 | 处理规则 |
| --- | --- | --- |
| `unit` | `承担单位`、`开课单位`、`开课学院` | 原文保留 |
| `code`, `name` | `课程`、`课程名称`、`课程代码`、`课程号`、`课号`、`课程名` | 自动拆分 `[1004501561]互联网+商业模式创新` 为代码与名称 |
| `credit`, `hours` | `学分`、`学时`、`总学时` | 转为数字 |
| `category`, `block`, `type` | `课程类别一`/`课程性质`/`选修/必修`、`课程类别二`/`课程类别`/`课程归属`、`板块`/`通识模块`/`课程模块` | 拼接为 `课程类别二/课程类别一`，兼容 2024/2026 培养方案及四类通识模块 |
| `method` | `授课方式`、`教学方式` | 如 `理论`、`实验` |
| `exam` | `考核方式`、`考试方式` | 如 `考试`、`考查`（若表内无此列则为空；模糊匹配列头时排除含“容量/人数/考试/考场”的列） |
| `classCode` | `上课班号`、`上课班级代码`、`教学班号` | 教学班标识 |
| `className` | `上课班级名称`、`教学班名称`、`项目` | 体育课提取具体项目（如 `网球`/`羽毛球`）；辅修课识别 `辅修班` |
| `classGroup` | `上课班组`、`班组` | 与 `classCode` / `offerKey` 协同区分教学班 |
| `college` | `任课教师部门【主讲教师】`、`院系`、`开课院系`、`教师部门` | 原文保留 |
| `teacher`, `otherTeachers` | `任课教师`/`主讲教师`/`教师`、`其他教师`/`辅助教师` | 原文保留 |
| `adminClass`, `classText` | `合班信息`、`行政班`、`上课班级`、`面向班级` | 拆分统计生成班级下拉索引 `classes` |
| `weeksRaw`, `weeks`, `weekday`, `start`, `end`, `periodRaw`, `place` | `上课时间地点`/`时间地点`、`周次`、`节次`、`上课地点`/`地点`/`教室` | 支持多段逗号/中文逗号分隔、分散周次、单双周（按段解析，全单周列表继承末尾单双标记）及 `—`/`至` 范围 |
| `campus` | `校区` | 用于同校区筛选与跨校区连续上课风险检测 |

## 二、标准 JSON 结构（Zod `CourseDatasetSchema`）

格式由 [`src/domain/types.ts`](../src/domain/types.ts) 中的 `CourseDatasetSchema` 定义并校验，可通过「切换班级 → 课表数据 → 导出 JSON」生成：

```json
{
  "blocks": ["必修课", "公共外语选修课", "美育选修", "体育", "其他课程"],
  "classes": [
    { "name": "示例专业241", "count": 42 }
  ],
  "schedule": [
    {
      "id": "row-1",
      "offerKey": "...",
      "code": "1000000001",
      "name": "示例课程",
      "credit": 2,
      "hours": 32,
      "teacher": "张三",
      "otherTeachers": "",
      "category": "通识选修/科学、技术与方法选修",
      "block": "科学、技术与方法选修",
      "displayBlock": "科学、技术与方法选修",
      "type": "general",
      "status": "",
      "method": "理论",
      "exam": "",
      "classCode": "01",
      "className": "",
      "classGroup": "",
      "mainClass": "",
      "groupName": "",
      "adminClass": "示例专业241",
      "classText": "示例专业241",
      "weeksRaw": "1-16",
      "weeks": [1, 2, 3, 4],
      "periodRaw": "一[6-8节]",
      "weekday": 1,
      "start": 6,
      "end": 8,
      "place": "示例教学楼101",
      "unit": "示例学院",
      "college": "示例学院",
      "campus": "主校区",
      "searchText": "..."
    }
  ],
  "generalCourses": [
    {
      "gid": "...",
      "sheet": "...",
      "applies": "...",
      "module": "...",
      "block": "美育选修",
      "code": "16...",
      "name": "...",
      "owner": "...",
      "credit": 2,
      "remark": "",
      "online": true,
      "forGrade24": true,
      "inSchedule": false,
      "searchText": "..."
    }
  ],
  "meta": {
    "label": "262学期预排课表",
    "source": "remote-json",
    "updatedAt": "2026-12-24T10:00:00.000Z",
    "fileName": "courses-262.json"
  }
}
```

`meta.source` 支持 `'empty' | 'local-excel' | 'local-json' | 'remote-json'`；所有非必填字段（如 `hours`、`otherTeachers`、`exam`、`classCode`、`classGroup`、`mainClass`、`groupName`、`meta.fileName` 等）均通过 `Schema.optional(...)` 声明。

## 三、网课与互斥规则说明

- **代码前缀区分**：
  - `15*`：校级慕课（MOOC）。毕业学分不设上限；2026 新规规定四年最高按 **5 学分** 计入课程加权、**3 学分** 计入推免加权；无补考。
  - `16*`：外校网课（按课程名识别 `尔雅` / `智慧树`，列表展示时剥离 `(尔雅/智慧树网络课程)` 后缀）。毕业学分不设上限；四年最高按 **2 学分** 计入课程与推免加权；无补考。
- **四类通识模块**：`历史、政治与社会选修`（`历史政治`）、`哲学、思维与语言选修`（`哲学语言`）、`科学、技术与方法选修`（`科学技术`）、`美育选修`（`美育`）。
- **等价互斥映射**：见 `src/domain/constants.ts` 中的 `EQUIVALENT_COURSE_PAIRS`（维护线下课 ↔ 校级慕课及同课程线上/线下二选一互斥课号对）。
- **默认学分上限**：`DEFAULT_CREDIT_LIMIT = 26`（含预选必修、重修与补修，顶部可按个人情况修改）。
- **托管策略**：`public/courses-262.json` 被 `.gitignore` 排除。线上由 R2 桶 `course-schedule-assets` 经 Worker 提供（支持 `ETag`/`304`，与代码 CI/CD 解耦，通过 `pnpm run dataset:upload` 独立更新），本地开发无 R2 对象时自动回退至 `public/courses-262.json`；如需切换源，设置环境变量 `VITE_REMOTE_DATASET_URL`。
- **瘦身字段**：导出与托管 JSON 可省略 `searchText` 及与 `adminClass` 相同的 `classText`（前端 `buildIndexedDataset` 按需回填，向后兼容旧版 JSON）。
