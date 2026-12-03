// Subprojects are a proposed breakdown of the proposal, not records of work done.
window.RESEARCH_PLAN = [
  { id: "WP01-01", parentId: "WP01", name: "治理理论与关键技术文献梳理", reference: "第25—26页 · §3.1.1.1", years: [2026], deliverable: "检索方案、证据表与理论及技术综述", suggestedNext: "核对研究范围、检索词和资料来源" },
  { id: "WP01-02", parentId: "WP01", name: "利益相关者访谈与主题分析", reference: "第26—28页 · §3.1.1", years: [2026], deliverable: "访谈提纲、匿名化主题编码及初步治理框架", suggestedNext: "拟定访谈对象类别与提纲" },
  { id: "WP01-03", parentId: "WP01", name: "德尔菲咨询与框架修订", reference: "第28页 · §3.1.1", years: [], deliverable: "咨询方案、各轮条目与修订依据", suggestedNext: "核对标书两轮与三轮的表述" },
  { id: "WP02-01", parentId: "WP02", name: "拟合作机构与数据结构调查", reference: "第29—31、63页 · §3.1.2.1", years: [2026], deliverable: "拟合作清单、数据结构问卷和评分口径", suggestedNext: "核实合作状态及医院问卷版本" },
  { id: "WP02-02", parentId: "WP02", name: "传统医疗参照数据库", reference: "第19、28、63页 · §2.1.2", years: [2027], deliverable: "传统来源目录、时间范围、匹配规则与数据快照", suggestedNext: "登记短缺上报、采购和医院等来源及可用条件" },
  { id: "WP02-03", parentId: "WP02", name: "通用数据模型与编码字典", reference: "第29—32、63页 · §3.1.2.1", years: [2026], deliverable: "表结构、变量字典和源到目标映射版本", suggestedNext: "梳理医院六类数据的字段和编码" },
  { id: "WP02-04", parentId: "WP02", name: "供应链图模型与多主体组网", reference: "第32—34、63页 · §3.1.2.2", years: [2027], deliverable: "节点与边模型、来源标识及可查询的图快照", suggestedNext: "界定机构、药品、批次和流通事件" },
  { id: "WP02-05", parentId: "WP02", name: "Fabric 联盟链与隐私架构", reference: "第33—34、63页 · §3.1.2.2", years: [2027], deliverable: "组网方案、数据分工决策和存证验证记录", suggestedNext: "论证 CDM 存储、IPFS 和链上摘要的边界" },
  { id: "WP02-06", parentId: "WP02", name: "共享机制与标准共识", reference: "第35—36、63页 · §3.1.2.3", years: [2027], deliverable: "接入标准、共享规则和共识指南", suggestedNext: "归纳接入、授权、责任追溯与退出规则" },
  { id: "WP02-07", parentId: "WP02", name: "数据接入试点与质控", reference: "第29—35、63页 · 表5.1", years: [2027], deliverable: "数据目录、字典映射版本、质控问题及联调验收", suggestedNext: "登记数据交付条件与试点验收材料" },
  { id: "WP03-01", parentId: "WP03", name: "供应安全风险指标集", reference: "第20、36—37、63页 · §3.1.3.1", years: [2028], deliverable: "断供等指标定义、粒度与专家共识", suggestedNext: "明确药品品规、来源、观察窗口和断供定义" },
  { id: "WP03-02", parentId: "WP03", name: "传统数据指标计算与基准模型", reference: "第37—43、63页 · §3.1.3.2", years: [2028], deliverable: "随机森林、循环神经网络及 N-BEATSx 的比较记录", suggestedNext: "冻结传统数据、结局定义与比较条件" },
  { id: "WP03-03", parentId: "WP03", name: "传统与新平台的一致性评价", reference: "第20、43—44页 · §3.1.3", years: [], deliverable: "同地区两类来源的指标与相关因素一致性报告", suggestedNext: "对齐同地区、同时间窗口和药品口径" },
  { id: "WP03-04", parentId: "WP03", name: "供应链图模型构建与评价", reference: "第45—46、63页 · §3.1.3", years: [2028, 2029], deliverable: "图卷积循环模型、数据快照和区分度与校准度报告", suggestedNext: "定义图数据版本和模型验证方案" },
  { id: "WP03-05", parentId: "WP03", name: "预警模型优化与实证试点", reference: "第63页 · 表5.1", years: [2029], deliverable: "专家反馈、实证验证与试用记录", suggestedNext: "确定模型版本及试点评价条件" },
  { id: "WP04-01", parentId: "WP04", name: "使用安全风险指标集", reference: "第46—47、63页 · §3.1.4.1", years: [2028], deliverable: "指标定义、编码与咨询记录", suggestedNext: "区分质量和用药相关指标及其数据来源" },
  { id: "WP04-02", parentId: "WP04", name: "联邦 PRR 与 TSS 信号发现", reference: "第21、47—52、63页 · §3.1.4.2", years: [2028], deliverable: "两类分布式信号发现方法与复现材料", suggestedNext: "明确各哨点计算输入及允许汇总的输出" },
  { id: "WP04-03", parentId: "WP04", name: "联邦 IPTW 因果效应估计", reference: "第21、47—52、63页 · §3.1.4.2", years: [2028], deliverable: "联邦估计方法、识别假设及平衡诊断方案", suggestedNext: "明确目标效应、混杂控制和诊断" },
  { id: "WP04-04", parentId: "WP04", name: "分布式方法模拟验证", reference: "第21、52—53、63页 · §3.1.4", years: [2028], deliverable: "与汇总数据分析的偏倚、精确度和覆盖度比较", suggestedNext: "明确站点数量、用药比例与模拟场景" },
  { id: "WP04-05", parentId: "WP04", name: "安全信号参考集与实证验证", reference: "第21、53—55、63页 · §3.1.4", years: [2029], deliverable: "普通及因果参考信号版本、实证验证和复核记录", suggestedNext: "固定参考信号来源、队列定义与评价口径" },
  { id: "WP05-01", parentId: "WP05", name: "跨部门专家组与案例梳理", reference: "第55—56、63页 · §3.1.5.1", years: [2030], deliverable: "利益相关者范围、典型案例和咨询材料", suggestedNext: "核对各方职责和参与条件" },
  { id: "WP05-02", parentId: "WP05", name: "风险事件分类分级", reference: "第56—57页 · §3.1.5.2", years: [2030], deliverable: "分类分级依据、适用范围与核准后的规则版本", suggestedNext: "逐项论证表3.11中的示例指标与阈值" },
  { id: "WP05-03", parentId: "WP05", name: "风险追溯与协同决策", reference: "第57—58页 · §3.1.5.2", years: [2030], deliverable: "追溯路径、各方决策责任与指导意见", suggestedNext: "明确不同主体的共享范围与决策顺序" },
  { id: "WP05-04", parentId: "WP05", name: "责任分担与协同处置", reference: "第58页 · §3.1.5.2", years: [2030], deliverable: "响应、事后评估及责任分担流程", suggestedNext: "登记处置责任与复盘材料" },
  { id: "WP05-05", parentId: "WP05", name: "治理共识与政策建议", reference: "第63—64页 · 表5.1", years: [2030], deliverable: "专家共识、政策建议和供结题总报告采用的材料", suggestedNext: "跟踪共识修订、同行评议与成果证据" }
];

// Initial public view of the project requested for display by the administrator.
window.PUBLISHED_PROJECTS = [{
  id: "WP03-06",
  parentId: "WP03",
  name: "药品短缺上报记录的信号验证",
  status: "doing",
  owner: "黄涛",
  due: "2027-01-31",
  progress: "1. 标化IQVIA药品名称，通过Molecule list和NFC3，确定药品的标化通用名\n2. 标化药品短缺上报记录，通过产品名称、生产厂家、剂型等，确定药品的标化通用名",
  nextAction: "1.统计分析：药品短缺上报和药品采购量之间的关系",
  updatedOn: "2026-12-03"
}];
