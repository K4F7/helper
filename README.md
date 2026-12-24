# 课表助手

从单文件 `课表助手 (29).html` 拆分整理而成的可维护前端仓库，已彻底移除原 HTML 中内置的 Excel 解析数据（`<script id="data">`）。

## 目录结构

```text
.
├── index.html                 # 页面入口（不再内嵌课表数据）
├── package.json               # 项目元信息与零依赖脚本
├── docs/
│   └── data-schema.md         # 课表 JSON 数据结构说明
├── src/
│   ├── main.js                # 应用启动入口、事件绑定与数据加载
│   ├── constants.js           # 常量定义（板块集合、星期、配色等）
│   ├── data/
│   │   ├── emptyDataset.js    # 空数据集默认值
│   │   └── loader.js          # 数据规范化、offerMap 索引构建与外部 JSON 加载
│   ├── state/
│   │   └── store.js           # 本地状态持久化（localStorage）、撤销栈与运行时 UI 状态
│   ├── utils/
│   │   ├── dom.js             # DOM 工具函数
│   │   └── format.js          # 转义、规范化、分词搜索与格式化工具
│   ├── domain/
│   │   ├── classification.js  # 课程/板块/体育/辅修/网课/必修分类规则
│   │   ├── classMatch.js      # 班级与专业模糊/精确匹配与排序
│   │   ├── courseMeta.js      # 课程标识、教学班分组、节次格式化与课表色块堆叠
│   │   └── risks.js           # 时间冲突检测与跨校区风险提醒
│   ├── services/
│   │   ├── queries.js         # 已选/待排/候选/搜索/学分统计等只读查询
│   │   └── actions.js         # 班级加载、选课、待排、取消、网课与已修状态变更
│   ├── ui/
│   │   ├── render.js          # 统一渲染协调器
│   │   ├── sidebar.js         # 侧栏拖拽、已选板块汇总与板块手风琴
│   │   ├── suggest.js         # 班级与课程搜索下拉建议
│   │   ├── timetable.js       # 主课表网格、待排面板、风险面板与已选核对卡片
│   │   ├── picker.js          # 板块候选弹窗与分组渲染
│   │   └── drawer.js          # 课程详情抽屉与多教学班候选选择
│   └── styles/
│       ├── tokens.css         # CSS 变量、基础样式与按钮表单组件
│       ├── layout.css         # 顶栏、双栏布局、拖拽条、面板与响应式规则
│       ├── timetable.css      # 课表网格、课程块、状态徽标与风险/已选面板
│       ├── picker.css         # 侧栏板块、下拉建议、已修弹窗、选课弹窗与抽屉
│       └── print.css          # 打印分页与隐藏规则
└── tests/
    └── domain.test.js         # 零依赖 Node 内置单元测试
```

## 本地运行

由于使用了原生 ES Modules（`<script type="module">`），请通过本地静态服务器打开（无需构建、无需安装依赖）：

```bash
npm run dev
# 或直接运行：
python3 -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 运行测试

```bash
npm test
```

## 接入课表数据

原文件中的内置 Excel 数据已全部删除。如需加载课表数据，可在本地放置符合 [docs/data-schema.md](docs/data-schema.md) 格式的文件到 `data/courses.json`（该路径已在 `.gitignore` 中忽略，不会被提交），应用启动时会自动尝试加载；若文件不存在，则以空数据集正常启动。后续也可直接基于 `src/data/loader.js` 的 `setDataset()` 接入前端 Excel 解析或接口加载。
