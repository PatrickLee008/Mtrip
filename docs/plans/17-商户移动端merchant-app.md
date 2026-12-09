# 17-商户移动端 merchant-app

2026-12-09 知识库跨端影响：首页百分比无需单独配置，但商户长住提案、后台审批/发布、房型/有效期及资金规则仍保留；消费者固定 7 晚与原可配置门槛、60/90 晚档位和无数据隐藏、聚合范围及超过 30 晚的结果范围待对齐。 商户 App 的请求状态、消费者展示和后台发布仍需联验；共享服务存在不等于真机流程已验收。 [本轮差异与跨端影响](<../../obsidian/mTrip_obsidian/mTrip 消费者 App 知识库/09-导入记录/v1.0.10至v1.0.11差异与跨端影响.md>)。历史实施、QA 和手动记录保留。

2026-12-01 知识库影响核对：商户 v1.0.15 要求移动端促销入口支持长住请求/状态/驳回与重交，普通促销免审批；商户查看退款结果，由平台处理，并分开显示运营结算与实际打款。现有共享服务不代表 App 全链路已覆盖，本轮未做真机或资金验收。 [商户差异](<../../obsidian/mTrip_obsidian/mTrip 商户 App 知识库/09-导入记录/v1.0.14至v1.0.15差异与跨端影响.md>) · [后台修订](<../../obsidian/mTrip_obsidian/mTrip 超级管理后台知识库/09-导入记录/v1.0.20同版本修订-2026-12-01差异与跨端影响.md>)。本次只改资料，保留原有实施和手动记录。

2026-11-25 商户 v1.0.14 来源未变；消费者 v1.0.10/后台 v1.0.20 新增长住提案审批和五种到店取消/结算，App 需核对退款申请/进度、未入住赔付、实际打款及运营状态。普通非长住促销仍免审批；商户原文与后台长住例外尚未同步。本次仅知识库与静态影响，真机状态不变。 见[跨端差异](<../../obsidian/mTrip_obsidian/mTrip 超级管理后台知识库/09-导入记录/v1.0.19至v1.0.20差异与跨端影响.md>)。

2026-11-24 消费者 v1.0.9 联盟推广计划明确关联已有用户账户，并在用户端 App 展示现金联盟功能；商户 v1.0.14 M5 §5.4 仍不要求 merchant-app 增加联盟页面。商户正常预订结算和联盟现金台账继续分离，比例佣金基数在消费者/后台 PRD 间冲突，待确认。M20 §20.5 新增平台自动原路或财务人工退款，商户 App 仍只展示/申请相关退款；酒店取消退钱包与新规则的优先级、状态同步待确认。仅静态影响记录，未改 App 或真机验收状态；见[版本差异](../../obsidian/mTrip_obsidian/mTrip%20消费者%20App%20知识库/09-导入记录/v1.0.8至v1.0.9差异与跨端影响.md)。
2026-11-24 被驳回申请恢复已按用户确认完成：原身份显式重新申请／仅超管带原因重开到补正4，重新提交审核后才开放KYC；保留原ID与身份，各轮公司／业务资料及决定独立留痕，旧补正写前归档。已拒绝列表补超管删除双确认，历史默认折叠，只读详情写入口保护。189项注册／删除／队列／重开、KYC75／批准83／认可详情15、后台48／导航6及App组件／质量基线通过，独立复核缺口已修。仅新增权限／历史表迁移，本机8090／8094备份更新并核对双端入口；原申请资料dump一致，未真实重开／删除／发码，原生与远端未发布，未提交推送。见[实施与验证](./audits/2026-11-24-onboarding-reapply.md)。

2026-11-20 商户App到店条款接入统一后台政策/商户受限选择，保存校验政策和选择版本，佣金只读并列出各门店适用值；预订详情分开显示运营完成与财务对账。类型检查及65项隔离资金业务通过，后台配置14项交互通过；真机/真实银行未验，未提交或部署。见[交付](./audits/2026-11-20-pay-at-hotel-unification.md)。
2026-11-24 公司注册号采集与更正完成：App公司信息新增50字符选填号，草稿回填及最终基础提交保存；后台新流程基础注册1/2/4复用update权限，带原因／原值校验／行锁／站点及时间线审计，基础通过及正式商户只读。空号门槛及原流程保留，无迁移。注册82／KYC75／最终批准78、后台35项交互及App组件回归、质量基线和H5构建通过；8090／8094已备份更新，双池已刷新。现有商户资料未更改，原生包及远端未发布、未提交推送。见[实施与验证](./audits/2026-11-24-onboarding-registration-number.md)。

## 2026-11-20 商户 v1.0.14 知识库影响（只读）

商户账号管理多个门店，新版要求商户整体暂停与单门店暂停分别限制操作、显示真实状态；门店定向通知受员工权限约束，商户名称与门店名称不能混用。佣金覆盖和已确认预订快照涉及共享后端，App 需与 Web、后台保持同一口径。商户 v1.0.13 的联盟推广在用户端 App，仍不要求 merchant-app 增加现金联盟钱包页。见[差异与影响](../../obsidian/mTrip_obsidian/mTrip%20商户%20App%20知识库/09-导入记录/v1.0.13至v1.0.14差异与跨端影响.md)。本次未改 App、接口或真机验收状态。

2026-11-19 追加用户决定：新添加商户固定站点7，已覆盖App注册请求、OTP验证后的会话站点及后台/服务端创建和最终批准门禁；旧缓存不再让新注册落入站点1。商户7014现有数据的版本迁移脚本已编写，生产未执行。App类型检查、注册和4组注册站点回归通过，完整基线通过，见[迁移与验证](./audits/2026-11-19-property-app-visibility.md)。

## 2026-11-19 已发布酒店在消费者 App 不可见

生产只读核对确认 merchant 7014 / Test Hotel 7522 归属停用站点1，QA消费者账号使用站点7；酒店审核、发布与房型资格全部正常，站点1列表/详情可读，站点7不可见。商户App生产配置与common store硬编码默认1，现统一默认7，store改为读取环境配置并对无效缓存回退；有效缓存和现有业务归属保留。类型检查、注册回归及5组真实store验证通过，完整基线通过（545个PHP文件、shared 282用例/1928断言、后台构建及消费者类型检查）。现有生产商户及关联数据迁移待授权，代码未提交/推送/部署，见[排查与处理方案](./audits/2026-11-19-property-app-visibility.md)。

## 2026-11-17 商务与支付条款入口

菜单设置页现接入商户到店支付条款接口：展示资格、佣金、交易手续费及版本；商户主账号可设置 No-show 开关和授权上限内的房费预收比例。TypeScript 检查通过，登录态和真机操作仍待验。

> 独立计划文件。商户移动端不并入既有 `client-app` 模块 10，目录为 `merchant-app/`，技术栈和工程习惯参考 `client-app`。

## 2026-11-16 到店支付预订详情（联调中）

商户 App 预订详情已按现有商户订单接口展示线上预付、到店余额、mTrip 佣金、商户预收、交易手续费、未到店费用选择、条款版本及入住触发的运营结算状态。`npm run typecheck` 通过，登录态和真机尚未验；商户联盟页面仍不在此端的 MVP 范围。

## 2026-11-16 商户 PRD v1.0.13 知识库影响（只读核对）

商户知识库当前版本为 v1.0.13；新增 M5 §5.4 明确酒店商户的联盟链接/二维码、现金佣金余额和提现申请在**用户端 App**，而非 merchant-app。当前商户 App 未见相应专页/API；不能将用户端普通推荐或不可提现的普通钱包视为现金联盟能力。商户 App 的酒店经营、结算及到店支付仍按原有业务口径，不并入联盟现金佣金。端别和账户绑定、独立钱包及提现契约待确认，见[版本差异与跨端影响](../../obsidian/mTrip_obsidian/mTrip%20商户%20App%20知识库/09-导入记录/v1.0.12至v1.0.13差异与跨端影响.md)。

本次只更新需求资料和影响记录；既有 v1.0 / v1.0.12 实施条目保留原历史语境，未改 App 代码、发布或真机验收状态。

## 2026-11-10 iPhone 真机开发环境

已使用用户选择的公司团队完成开发签名，在 iPhone 15 Pro / iOS 27.0.1 安装商户开发包；用户确认语言选择后可进入引导/登录页。SDK 51 新增 `expo-dev-client`、`start:device`（LAN 8083）及 `patch:ios`，修复新 Swift SDK 下 localization calendar switch 与 dev-menu 模拟器宏编译错误。初次启动崩溃报告明确指向 UIKit 的未采用 Scene 检查；`plugins/with-ios-scene.js` / `MtripSceneDelegate.mm` 将已在真机验证的窗口、链接及前后台事件适配固化至 Expo prebuild，生成的 `ios/` 不入库。

本机 API 地址通过忽略的 `.env.local` 指向 Mac 局域网 8081，网关 healthz 正常，未调整认证规则。Xcode 27 的工具布局与旧 Expo CLI 不兼容，使用 `xcodebuild` + `devicectl` 构建安装，最低 iOS 15 仅作为本机参数；未更改产品发布基线。配置插件已验证原生源与已安装包一致、重复执行不追加，以及 Scene manifest 和模板变更拦截；Expo prebuild、原生编译签名、类型检查通过。

日常运行 `npm run start:device --prefix merchant-app`，同一 Wi-Fi 下选择开发服务器即可；原生依赖/权限/插件变化才需重建。完整步骤见[启动开发指南 §6.1](../guides/setup/启动开发指南.md#61-商户-app-的-iphone-真机开发包)。登录后业务、相机及 Face ID 仍待各自真机验收；本次不代表完整业务验收，未提交或推送。

## 2026-10-26 Menu 菜单与设置页面

依据本模块既定 `PRD/mTrip_Merchant App PRD_v1.0.docx` 第 6.5–6.7 节及用户本轮“页面优先、未确认功能暂不实现”授权，对齐 [Figma Menu 页面组 `7154:30877`](https://www.figma.com/design/fsK2rrl2sadcowrxspvGV8/mTrip_Merchant?node-id=7154-30877&m=dev)。共享知识库为 v1.0.12，仅作关联与差异参考，未自动升级团队基线；新版 6.8 与原型存在注销申请/直接永久删除文案差异，均不接通业务提交。

| 页面/条款 | 本轮交付与边界 |
| --- | --- |
| Menu | 独立页面替换旧退出面板；真实账号头像缩写/身份、物业上下文、三组菜单、线性图标、退出入口及固定底栏；首页和预订页直接进入 Menu |
| 物业与通知 | 复用授权物业列表与会话内 `propertyId`，支持全部/具体物业；铃铛进入既有通知中心。不写死完整度徽章或未读红点 |
| 商户资料（6.5） | 公司名来自账号 `subjectName`；只读 `/auth/contacts` 显示后端脱敏邮箱/手机；注册号/地址缺少来源时显示暂无信息。公司名可本页预览编辑，Logo/资料保存未开放，不发修改请求 |
| 通知偏好（6.5） | 邮件三项与短信安全提醒，采用原型开关初值；仅本页预览，提示不改变通知投递，保存禁用，不伪造服务端配置 |
| 安全（6.6） | 2FA 卡片、会话区及主账号专属注销申请预览；2FA 状态缺失显示 `--`，不伪造设备/同步时间；重置、其他会话吊销及注销提交未开放。原生生物识别设置暂不扩展 |
| 本地化（6.7） | 中英文选择/重置/真实本机语言保存，复用 store/storage/i18n；显示设备时区并说明报表时区未开放，币种跟随业务；日期/时间格式只展示，不改业务时区/报表 |
| 后续模块 | 酒店资料/房型、收益、预算、促销、活动、员工、评价、支持、规则、FAQ、指南保留原型入口并提示未开放，不新增对应业务页面 |

退出保留 App 专用 logout、本地会话清理与导航栈重置；取消不发请求，确认使用同步锁防重复点击，服务端仍会使同账号其他会话失效。本次未修改后端/迁移/权限/认证规则，无真实订单或通知写操作。

验证：`npm run test:menu --prefix merchant-app` 覆盖实际组件处理器的页面导航、未开放动作、退出取消/并发/完成后重置、语言保存/失败/重置及主账号注销入口（模拟 UI/store，无网络）；现有 bookings/validation/registration 回归、中英键集、merchant-app typecheck/Web export、`git diff --check` 均通过。质量基线等价执行：断网只读 PHP 8.1 容器 lint 436 个文件、shared 147 用例/1132 断言，admin-web build、client-app typecheck 通过；admin build 有既有大 chunk 提示。

本机 8094 已更新，旧 H5 已备份至本机临时目录，HTML/入口 bundle 与导出一致。Chrome 登录态已检查 393×852 Menu/资料/通知偏好/安全及禁用注销提交、320×740 本地化/语言选择重置、1440×900 居中与无横向溢出、全部物业切换后恢复原选中项、通知中心/预订双向入口、退出确认取消。未真实退出或修改用户语言；语言保存成功/失败由模拟回归覆盖，原生真机及英文完整视觉待验。按用户授权纳入本次本地提交，未推送。

## 2026-10-15 访客消息兼容

M11 首期已完成商家 Web + 消费者端，商户 App 源码与订单消息协议保留：`guest-thread`/`guest-message` 接同一 ChatService，并用隔离 order-service 验证共用会话与回复到消费者。商户 App 独立会话列表/完整工作台仍按确认方案留下一阶段，未声称原生新工作台或真机已验。详见[实施报告](./audits/2026-10-15-guest-messaging.md)。

## 目标

按 `PRD/mTrip_Merchant App PRD_v1.0.docx` 和 Figma `mTrip_Merchant` 原型落地商户移动端：先完成全部设计页面，再按页面业务与 PRD 逐步接入 `/api/v1/merchant/*`、商品/订单/营销/财务等商户口径 API。

## 2026-10-13 注册基础审批通过顶部提示

对齐 Figma `839:6075` 的 Register successful 顶部 Push Notification：注册申请状态页检测到基础审批 `registrationStatus=approved` 且 KYC 文件已可上传时，显示深色勾选通知卡片 5 秒，使用中英资源文案。仅在注册状态页可见时弹出；同一申请通过本地记录只提示一次，避免 20 秒状态轮询和刷新重复弹出。继续沿用现有 KYC 入口与后端审批门禁，未修改审批结果或发送实际推送。

基本信息获批后隐藏「使用其他手机号注册」次要入口，避免误触清除当前申请会话并返回入驻起点；保留「前往上传 KYC 文件」主操作。审核中等未获批状态仍保留切换手机号入口。

类型检查、Web export、注册联系方式/格式及 Bookings 回归通过。H5 已发布至 8094；真实审批状态变更与真机通知展示待用户验收。

## 2026-10-13 业务详情联系方式预填

进入 Business Details 时，所有业务卡片的空白手机号、邮箱使用前面 Contact Info 的注册联系方式预填，保留完整国际区号；已有业务联系方式不覆盖，各字段独立补齐，仍可手动修改。使用页面 focus 触发，不在每次输入时回填，支持返回重进、公司信息保存后及草稿恢复。

新增 `test:registration` 覆盖多业务、独立字段保留、手动修改、恢复草稿、新增业务和重置后不泄漏旧申请联系方式。该测试、联系方式/Bookings 回归、typecheck 和 Web export 通过；H5 已发布至 8094。未修改后端、未发送验证码或写入真实申请；本轮未做浏览器/真机流程验收。

## 2026-10-12 联系方式格式提示

Contact Info 点击下一步分别提示手机号/邮箱未填或格式错误；手机号按当前 +86（1 开头、第二位 3–9、11 位）/+95（9 开头、8–10 位本地号码）校验。归一化接受常用空格/短横线等分隔符、缅甸单个国内前缀 0，不再删除字母/任意字符把非法号码变成合法数据。邮箱检查单个 @、本地部分/域名标签与长度，拒绝连续点、空格、非法域名等。

业务详情保存/提交错误提示定位业务序号；允许未填写的草稿，不再静默清空非法手机号。Verify Account 发码/重发及邮箱登录/恢复复用校验，格式错误时不请求接口。提示复用现有 Toast，保持原型布局，中英同步；不更改后端鉴权或短信配置。

`npm run test:validation --prefix merchant-app` 覆盖格式、归一化、实际 Contact Info 处理器导航门禁与业务保存/OTP 发码门禁（模拟 API）；typecheck/Web export、Bookings 资源回归与差异检查通过，H5 发布 8094。本轮无浏览器控制工具，视觉/真机未验；未发短信/邮件或操作真实申请。

## 2026-10-12 Verify Account 恢复 SMS

注册 Step 2 恢复 SMS 卡片与手机号显示，邮箱默认选中；渠道可用性沿用 register/config，短信未配置时仍展示选项，但选择后提示未配置并禁止发送。仅短信可用时自动选短信；发码、OTP 校验和重发使用同一所选渠道。中英说明改为选择验证码接收方式。未修改短信配置/后端/认证测试开关，也未扩大到激活或登录渠道。

验证：typecheck/Web export/差异检查通过；一次性组件逻辑测试以模拟接口验证 SMS 可见、邮箱默认、不可用 SMS 禁止发送、仅 SMS 时自动选择、SMS 发码/重发和中英键集一致。H5 发布至 8094，当前会话无浏览器控制工具，未做视觉/真机及真实送达验收；未发送短信/邮件。

## 2026-10-10 Company Info 原型收敛

已核对 Figma `2332:21915`，Step 4 仅保留业务数量和公司/组织名称；移除公司注册号、注册国家、公司地址输入及中英必填提示。Step 4/5 保存不再发送这三项，避免覆盖存量资料；App 注册提交与完整度同步按公司名称/业务条目/业务完整性判断，酒店业务自身的地址/国家/城市要求及后台录入、KYC 门禁不变。

验证：App typecheck/Web export、PHP lint、独立测试库注册回归及差异检查通过。测试覆盖仅原型字段保存两家业务、100% 完整度、成功提交/补正重交/基础审批、空公司名称及未完整业务拒绝。H5 已发布至 8094，Chrome 393×852 中文页双字段布局与空名称提示通过；未写用户真实申请、未发送邮件，真实会话下一步/提交及真机未验。商户主/App 实例更新；`mtrip.sh` 服务白名单遗漏 `merchant-service-app`，本次确认目标后直接重启该容器，未顺带修改部署脚本。

## 2026-10-08 登录访问码标签修复

访问码浮动标签的整体 `opacity: 0.6` 使白色背景半透明、输入框上边框穿过文字；改为文字颜色单独使用 alpha，背景保持不透明，布局和认证流程不变。App typecheck/Web export、差异检查通过，H5 已发布；Chrome 393×852 英文登录页确认标签区域不再透出边框，未发起登录请求，原生真机未验。

## 2026-10-08 Bookings（B0–B7）

用户确认真正多选、到店付款收款后才允许退房、取消与退款继续分开处理。8 个链接含通知 `4203:33920`、标题 `4022:4610`、连接线 `4040:32469/4022:4613`，实际页面组为列表 `4022:4609`、待付款 `4040:31912`、已付款 `4022:4612`、到店付款 `4040:32473`。

| 任务 | 本轮结果 |
|---|---|
| B0 状态/契约 | 预订/付款双标签；方式 4 且付款 Pending/Failed 显示到店付，收款后显示 Paid，方式仍保留。部分退款/失败准确显示，取消不等于退款 |
| B1 后端 | 列表支持 `bookingStatuses=2,3`、`paymentFilters=paid,hotel`，组内 OR、组间 AND，保留旧标量参数；返回动作及房型币种（空值回退站点）。详情截止为 ISO offset。未收款到店付退房接口拒绝/动作隐藏，也影响 Web |
| B2 路由/物业 | Bookings/BookingDetail 路由；首页与列表共享会话内物业，具体物业发正数 Header，All Properties 省略；通知不继承首页选择，服务器仍强制授权范围 |
| B3 列表 | 防抖搜索、真实分页/刷新、多选/清空/应用、加载/失败/空态、卡片/底部导航，不写死原型订单 |
| B4 详情 | 统一状态、进度、住客/住宿/特殊请求/账单、倒计时/服务器刷新、取消/No-show/退房终态，无主导航 |
| B5 操作/备注 | 入住选填房号、退房、线下收款、取消必填原因、No-show 确认；动作与权限取交集，防重复提交；备注追加保留历史 |
| B6 入口/联系 | 首页 View All/卡片、通知 CTA 接详情；电话授权审计取号再开拨号器；预订内消息无用户/会话关闭不可发送。历史超过 200 条返回最近 200 条按时间顺序排列，避免新回复不可见，不扩展完整 Messages |
| B7 验证/部署 | TypeScript/H5 export/中英状态时区权限单测/订单通知物业隔离回归通过；H5 发布 8083/8094，订单服务热重启。393×852 原生 Chrome 入口/筛选多选通过；真实订单详情/写操作及真机待有效会话 |

测试：`npm run test:bookings --prefix merchant-app`、`npm run typecheck --prefix merchant-app`、`npm run build:web --prefix merchant-app`、`bash scripts/test-booking-remediation.sh`。隔离回归覆盖多选分页/旧参数/币种/时间、未收款退房拒绝和收款后幂等退房、备注追加、最新消息/关闭会话/无用户、No-show 截止/物业隔离，仅写独立测试库，不操作真实订单/备注/消息。未新增退款操作、认证/短信能力或 Git 提交。

Chrome 旧会话刷新返回 `Token已过期`，现有请求层清理本地会话；已恢复引导入口等待用户重新登录，未绕过邮箱/TOTP。无权限状态/筛选视觉检查不等同于真实订单端到端验收。

项目质量基线等价执行通过：本地只读 PHP 镜像全量后端 lint、shared 112 用例/1016 断言、admin-web build、client-app typecheck；另加 merchant-web build 通过。Web 构建的既有大 chunk 警告不影响成功状态，未发布其他端的构建产物。

## 2026-10-08 通知页（Figma `4203:33920`）

首页铃铛进入独立 Notifications 页，按原型呈现返回栏、All/Unread/Bookings 筛选、未读数、绿色未读卡和更多菜单，不带底部导航。列表/汇总使用真实商户通知接口，支持分页、刷新、详情、单条与全部已读。View Booking 先校验通知目标再读取已授权订单；支持类通知的 Reply 仅在合法订单链接且具备消息权限时开放，复用既有客人消息接口，不发送模拟消息。关闭详情后丢弃旧异步结果，重复点击不会重复扣减未读数，长正文可滚动。中英本地资源同步。

Clear all 二次确认后调用新增 `POST /api/v1/merchant/notifications/clear`，使用既有 `mch:notifications:read` 权限。仅为当前账号记录 `hidden_at`，不删除平台通知、不影响其他账号或尚未投递的未来通知；列表、汇总及目标解析均排除已隐藏记录。迁移 `V20261008120000__merchant-notification-hide.sql` 已应用，本地迁移账本 34/34；M12 测试入口同步升级存量隔离库。

验证：App typecheck/Web export、双语 346 键一致、PHP lint、S3 独立测试库回归通过（含重复清空、账号隔离、未来通知继续投递）；无凭据网关探针返回 `40101`，确认路由与鉴权已生效。S7 HTTP 回归新增断言但本轮未执行；浏览器验收工具报 `unsupported Codex auth method: apikey`，真实登录态视觉、订单详情/回复和原生端键盘体验仍待验收。本轮未清空用户真实通知、未向客人发送消息，未提交 Git。

## 2026-10-08 登录后退出入口

首页底部“菜单”打开沿用首页配色的账号面板，展示当前姓名/用户名及“退出登录”。二次确认说明服务端会使该账号其他会话失效；取消不做任何注销操作。确认后调用 App 专用 `/api/v1/app/merchant/auth/logout`，即使网络失败也按既有 store 逻辑清理本地 JWT/资料及原生生物识别开关，完成后重置导航栈至引导页，不能返回工作台。菜单中的其他业务功能仍未开放。中英文文案同步；typecheck、Web 导出、双语键集及差异格式检查通过。`:8083` 开发服务未运行，真实登录态点击退出与原生端重启恢复尚未验收。

## 2026-10-08 登录后首页（Figma `3744:25670`）

将原 Dashboard 占位页替换为原型中的物业切换、问候与日期、四项指标、快捷入口、近期预订和底部导航。物业列表取已授权 `/store/list` 中的酒店，选择具体物业时经营/收益/预订详情及入住请求均携带正数 `X-Mtrip-Property-Id`，选“全部物业”时省略请求头，由后端继续裁剪权限范围。今日到店/离店人数、近 7 日平均入住率和最多 10 条近期预订来自 `/stats/dashboard`；本月至今净结算额与币种来自 `/earnings/overview`。设计稿中的人名、酒店、金额和预订均不作为生产假数据。

同日 H5 联调修复：`:8083` 跨源访问网关 `:8081` 时，浏览器预检报 `x-timestamp is not allowed by Access-Control-Allow-Headers`，致 `/store/list`、`/stats/dashboard`、`/earnings/overview` 三个正式 GET 均未发出。`deploy/openresty/conf.d/mtrip.conf` 的商户路由只补齐 App 已使用的 `X-Site-Id`、`X-Client-Type`、`X-Lang`、`X-Client-Id`、`X-Timestamp`、`X-Nonce`、`X-Sign`，不改鉴权。`openresty -t` 通过并热加载；预检从缺头 204 变为包含完整白名单的 204，现有登录态 Chrome 刷新后真实显示物业、四项指标和近期预订，物业选择弹窗有已授权物业。未执行入住写操作。

近期预订卡按真实支付/入住状态显示；有 `mch:order:detail` 权限的账号可查看既有预订详情，有 `mch:order:check-in` 权限的账号可对已确认预订二次确认后调用既有入住接口。物业选择、下拉刷新和近期预订“查看全部（最近 10 条）”可用。设计稿底部其他业务页、通知及客服/评价快捷入口仍属后续模块，本次点击显示未开放提示，不虚构对应数据或路由。App 本地文案提供中英两套。验证与剩余风险见本轮交接记录。

## 2026-10-02 商户 App 中英资源国际化

对齐 `client-app` 首次进入的语言选择行为：启动时先恢复独立的 `mtrip:merchant:lang`，已有中英选择直接进入原有路由；未选过语言时按设备语言预选中文或英文并展示语言页，用户点击继续后持久化，以后启动不重复询问。旧 `my-MM` 资源文件保留，但本次仅开放 `zh-CN`/`en-US` 两种语言；旧本地缅甸语选择不会继续生效，会重新要求选择。语言选择不清理注册草稿、商户会话或站点状态。

入驻五步、申请状态、KYC 文件与签署、邮箱激活/登录、二维码与 Authenticator 2FA、生物识别提示、工作台占位页的本地文案均改由中英资源提供；城市下拉只翻译显示名称，提交给后端的英文城市值不变。请求继续以选定语言发送 `X-Lang`。服务端返回的审核原因、协议正文和错误 `message` 属于动态内容，App 不臆造法律文本翻译，仍按服务端原文展示；如需全链路翻译，后端需提供对应语言内容。

验证：`merchant-app` typecheck/Web export、两份语言资源键集比对和调用键检查通过。独立 `127.0.0.1:8083` 首次打开显示双语选择页，选择英文后进入英文引导页、刷新不重复弹；独立 `localhost:8083` 选择中文后进入中文工作台、刷新保持中文。未触发 OTP、申请提交或登录写操作；真机系统语言、短屏布局和服务端动态文案仍待设备验收。

## 2026-10-02 中国手机号注册实测与恢复入口

Contact Info 和 Business Details 的手机号字段现在可选 `+95`/`+86`，保存前按选中的区号归一化为 E.164。此前固定 `+95` 导致用户输入中国手机号 `13768615461` 时绑定成 `+9513768615461`，与已激活申请 `APP-2026-415AE25BBD`（ID 8）的双联系方式相同；邮箱 OTP 因而找回已批准申请，Company Info 无法保存，刷新后恢复到 Account Activated。邮箱本身不是阻止新注册的唯一条件。已批准等只读状态页新增“Register with Another Phone Number”，清除本机入驻会话后可从 Register Now 重来；Company Info 也在保存前拦截只读申请并返回状态页。

在独立本地 Expo Web `:8083` 用用户指定的 `+8613768615461`、`229041307@qq.com` 和其提供的真实邮箱 OTP，走通 Register Now → Contact Info → Verify Account → Company Info → Business Details。新建草稿 `APP-2026-2CACFEA6F2`（ID 9，站点 1）保存 QA 公司信息后进入下一步；刷新后恢复同一可编辑草稿，再点 Next 仍成功。Business Details 联系人区号切到 `+86` 已在 UI 确认。ID 9 保持 `registration_status=0/current_step=3`，未填虚构业务资料、未正式提交审批；ID 8 和其商户实体未删除或改动。App typecheck、Web export、差异检查通过。此次只验证 `:8083` 开发页，本机 `:8094` H5 与真机未验收；本地网关签名关闭，签名鉴权亦未验证。

## 2026-10-02 Register Now 真实申请状态分流

重新核对 Figma 桌面文件 `2685:22241` 的注册入口、五步表单及 `839:5984`/`839:6075` 审核状态页：新草稿和要求补正的申请在邮箱 OTP 后继续 Company Info；同一手机号与邮箱找回已提交、审核中、已批准或驳回申请时，读取 `/application/detail` 的 `canEdit` 并进入申请状态页，不再误进不可编辑的 Company Info。审批中显示禁用的 `Proceed to KYC Upload`，基础注册批准且 KYC 可编辑时启用该入口，符合原型状态区分。详情加载失败时保留已消费的 OTP 会话供重试。相同联系方式不会创建第二份申请；需申请新主体时不能通过重填已批准申请实现。

验证：App typecheck、Web export、注册隔离回归通过；回归新增已提交/已批准申请重新 OTP 找回以及批准后保存仍被拒的断言，隔离脚本也修正了“已有同名测试库时退出却触发清理”的风险。未发送真实邮件、未修改申请 ID 7 或运行时测试模式；真实账号逐屏、真机及签名网关仍待人工验收。

## 2026-10-02 入驻后激活与 2FA 原型整改

- Merchant App 真实模式现在串起邮箱激活 OTP → Authenticator 扫码/手动密钥绑定 → 6 位动态码验证 → 完成激活 → 可选生物识别；恢复身份验证器仍先验证邮箱 OTP。若先前已绑定但激活未完成，重新验证邮箱后可直接完成激活，不会卡在重复绑定页。
- 登录保留 Access Code → Authenticator 主入口和邮箱 OTP → Authenticator 备用入口；未绑 Authenticator 的存量账号在邮箱校验后先走绑定页。Merchant Web 邮箱/Google/SMS OTP 校验后也只返回 2FA challenge，不再直接发业务 JWT。服务端只接受 `amr=totp` 的普通商户会话，旧的纯 OTP 会话须重新登录；管理员只读代登录仍走原有独立门禁。**本轮未新增短信 OTP 发送渠道或 App 短信入口**。
- Merchant Web 在 TOTP 步骤可生成 120 秒一次性 App 配对二维码；原生 App 使用相机扫码兑换新的 2FA challenge，再输入 Authenticator 动态码。绑定二维码由后端 `otpauthUri` 生成，手动密钥可复制；扫码/Web 配对不代替 TOTP 校验。
- 生物识别仅在原生设备具备硬件且已录入时允许启用；成功通过系统验证后保存开关，重启 App 时先解锁再恢复会话。原生业务 JWT 迁至 SecureStore，Web 沿用原存储；本地退出等待安全存储清理。生物识别只解锁本机已有会话，不能绕过服务端 2FA 或续签过期 JWT。
- 服务端认证测试模式仍由非生产环境许可、后台安全配置共同控制；App 当前只开放邮箱 OTP，故其固定 `000000` 入口只出现在邮箱步骤，后端既有短信测试能力未改，Authenticator 动态码始终真实校验。静态原型模式与该测试模式独立，本次没有开启运行时测试模式或发送真实邮件。
- 验证：`merchant-app` typecheck/Web export、`merchant-web` build、认证隔离回归及完整入驻到物业发布隔离 E2E 通过。E2E 首跑缺少站点币种夹具，补 `sys_site` 测试数据后全链路通过。尚需真机相机/Face ID/Touch ID、真实账号逐屏视觉、生产签名网关与邮件送达验收；既有申请 ID 7 和真实执照未被本轮测试修改。

## 2026-09-30 真实入驻接入（T0-T7）

T0-T3 已在本地提交 `44c36a9`；本批继续实现 T4-T7 的 App 代码，后台辅助入驻继续保留。以下按时间记录环境验收，真机交互仍待完成。

同日测试复核：本机忽略的 `merchant-app/.env` 已将静态原型改为 `false`；主开发库 `merchant_auth_test_mode` 从 `1` 关闭为 `0`，网关 `/auth/config` 与站点 1 `/register/config` 均返回 `testMode:false`。App typecheck、Web 导出和注册/KYC/认证三套隔离回归通过。标准服务栈因 MySQL 迁移账本 28/33 且 `V20260921121500` 低于已应用最高版本而未能完整启动；迁移脚本拒绝倒序执行，未绕过。App Client ID/Secret 仍为空，未发真实邮件、未创建真实申请。T4-T7 的端到端验收继续保持进行中。

解锁后 Web UI 复核：发现旧 Expo 进程仍加载关闭前的原型配置，已仅重启该 `merchant-app` 进程。新进程在 Chrome iPhone 16（393×852）视口下显示真实入驻引导；联系方式必填校验与仅邮箱验证选择正常，登录入口进入新 `MerchantAccount` 页面而非原型登录页；激活页访问码/临时凭据、邮箱登录、Authenticator 恢复三种模式均可切换，空输入给出校验提示。没有点击发码，也未进入需要真实 registration token 的 T4-T6 页面。客户端凭据、测试邮箱及数据库迁移阻塞仍在。

本次真实邮箱联调（站点 1，主开发库）：用户指定 `229041307@qq.com` 并授权独立测试号码 `+959000093001`。`/register/config` 返回 `testMode:false`；邮箱 OTP 发送返回成功（300 秒、6 位），用户收到邮件并提供验证码，校验成功生成申请 `APP-2026-79FE9BEADA`（ID 7）；验证码与 registration token 均未写入文档。当前容器 `MTRIP_CLIENT_SIGN=false`，因此无 App Client ID/Secret 仍可联调本地网关，但**不等于签名鉴权已通过**。本轮从本地网关直接调用申请接口，未通过 Merchant App 页面输入验证码或验证原生 SecureStore 重启恢复。

申请 ID 7 使用标记为 QA 的两家同名酒店，草稿业务 ID 分别为 7/8；重复保存、重新读取及补正更新均保持 ID、`clientRef`、城市独立。提交后后台原有“入驻申请”列表真实显示该申请；后台要求补正后，详情返回原因及 `resubmit_required/canEdit=true`，原申请修改并重交回到 `submitted`。后台批准基础注册后状态为 `registrationStatus=approved/merchantKycStatus=draft/accountStatus=not_created`，两家酒店各有独立必需文件清单，商户级清单及协议版本可读取；缺少签署与文件时 KYC 提交返回 40901。没有上传证件、代签协议、完成最终审批或激活账号。QQ 邮箱本次**实际收到**验证码，不能把 SMTP 接收成功与送达混为一谈；先前该地址未收到历史探针的记录仍是独立事件。MySQL 迁移账本倒序问题仍使全栈健康检查失败，真机上传/手写、App 登录态逐页与签名网关仍待验收。

后续 KYC 文件测试：用户指定本机一张带公章的营业执照扫描件，重新通过真实邮箱 OTP 恢复申请 ID 7（测试模式仍关闭）。仅向商户级 `business_reg` 上传该 978,418 字节 JPEG，返回文件 ID 67、版本 1；清单回读为 `pending_review/hasFile=true`，两个物业范围及其他商户文件均未变化。运行中网关对 `/uploads/kyc/` 静态路径返回 404。**该真实执照主体与虚构 QA 申请公司名不一致，仅作上传技术验证，不能据此审核通过或复用到身份证、银行证明、酒店许可等类型。**未提交 KYC、签署协议、执行最终审批或激活；App 页面选择文件与真机上传仍由用户自行验收。

- `src/api/request.ts` 对全部 `/api/v1/app/*` 请求统一附加 `X-Client-Id/X-Timestamp/X-Nonce/X-Sign`，签名路径不含 query；只有部署提供 `EXPO_PUBLIC_CLIENT_ID/CLIENT_SECRET` 时才签名。
- `EXPO_PUBLIC_ONBOARDING_PROTOTYPE` 改为仅显式 `true` 才启用，代码与 `.env.example` 默认均为 `false`。静态原型模式与服务端认证测试模式严格分离：前者完全不请求后端，仅用于视觉走查；后者始终走真实接口、创建真实申请数据，只跳过邮件/短信外部投递。
- 注册联系方式独立于首家业务联系人保存；缅甸本地手机号在发送前归一化为 E.164。第一阶段只展示并提交 `otpChannel=email`，短信入口暂不暴露。
- `register/config` 与申请状态新增只读 `testMode`。App 不提供开关；服务端开启后，发码响应驱动固定码 `000000` 提示，关闭后不再显示且既有测试 OTP/token 仍由后端失效。
- OTP 页使用服务端 `expiresIn/resendAfter/pinLength/recipient/testMode`，实现真实倒计时和重新发送，不做接口失败后的静默原型降级。
- registration token、申请 ID、站点及注册联系方式在原生端写入 SecureStore，Web 回退既有存储；启动时校验站点和 24 小时期限，再调用 `/application/detail` 恢复草稿与审核状态。网络暂时失败保留会话，服务端明确返回 `40101/40102` 才清理无效 token。
- 当前本机被忽略的 `merchant-app/.env` 已关闭原型模式，但 `EXPO_PUBLIC_CLIENT_ID/CLIENT_SECRET` 仍为空；真实联调前须配置有效 App 客户端。本批不创建共享客户端凭据。

### 分批开发任务清单

| 任务 | 状态 | 交付与验收标准 |
|---|---|---|
| T0 契约与模式边界 | [x] | 统一当前状态类型；真实链路默认开启；文档明确静态原型、服务端测试模式和生产模式的边界。 |
| T1 App 客户端签名 | [x] | `/api/v1/app/*` 统一按后端原文签名；保留 `/api/v1/merchant/*` 既有行为；缺客户端配置时不伪造签名。 |
| T2 邮箱 OTP | [x] | 手机号与邮箱都提交，手机为 E.164；UI 仅邮箱；倒计时/重发/单次校验生效；测试模式使用服务端返回的 `testMode` 与 `000000`。 |
| T3 会话恢复 | [x] | 安全保存 token/申请 ID/站点/联系方式；重启调用 detail 恢复；跨站、过期、服务端失效与临时断网行为明确。 |
| T4 完整注册草稿与多首批物业 | [~] | 完整字段、稳定 `clientRef`、多业务 ID 映射和补正保存/重交已接；待真实客户端验证重启及两家同名酒店不串数据。 |
| T5 三状态审核状态机 | [~] | registration/KYC/account 状态、补正、驳回及激活入口已接；待登录态 UI 逐状态验收。 |
| T6 动态 KYC 与协议签署 | [~] | 动态范围清单、上传/替换、阅读回执、手写 PNG 签名及分范围补正已接；`test_confirmed` 单独标识；待真机/Web 手写与真实上传验收。 |
| T7 最终批准与账号激活 | [~] | 邮箱激活 OTP、访问码/临时密码、Authenticator、邮箱登录和恢复已接；待真实签名网关、测试模式切换和送达验收。 |

验证结果：`merchant-app` typecheck、Web 导出、三语 JSON、`git diff --check` 通过；注册、KYC、认证三套后端隔离回归通过。静态原型及服务端测试模式现均关闭，网关配置响应已核对；无 App Client ID/Secret，尚未做申请写入、SMTP 送达和真机上传/签名验收。

## 后端联动（2026-09-09，进行中）

- 新增公开移动端注册 OTP 接口：`GET /api/v1/app/merchant/register/config`、`POST /register/otp-send`、`POST /register/otp-verify`；站点从 `X-Site-Id` 强制取得。
- 网关 App 路由表及独立实例池已补 `merchant -> merchant-service-app`，移动端请求不会落到管理端主池。
- 注册页不再以固定数据决定验证方式：后端只返回当前站点已启用的 `email` / `sms` 渠道，用户二选一；验证成功返回 24 小时的签名 registration token。
- 新增站点级 SMTP 渠道配置、AES 加密的账号密码和不含验证码正文的投递日志。生产增量为 `database/migrations/V20260909123000__add-email-channel.sql`。
- 尚未接入 App：申请保存/提交、后台 Send KYC 后才可上传的 KYC 接口、Access Code、首次扫码 2FA 绑定与生物识别；原型页面仍保持本地演示，后续按状态机逐段替换。

### M3-M8 后端完成（2026-09-10）

- 新增 `V20260910094500__add-merchant-application-registration-owner.sql`，为申请保存经 OTP 验证的渠道和收件人哈希；不会在申请表保存原始 OTP 或 registration token。
- `MerchantAppOnboardingService` 已实现草稿保存、正式提交、状态查询、KYC 要求、单文件上传与 KYC 提交；每次读取或写入均验证 registration token 与申请所属关系。
- 后台未 Send KYC 前（非 `stage=3`）服务端拒绝上传和提交。KYC 提交只校验模板中的必需文件，非必需文件不会阻塞；提交后进 `stage=4`，不能继续覆盖文件。
- 此段记录 2026-09-10 后端交付时的状态；当前 App 接入进度以本页顶部 T0-T7 清单为准。

### M0-M4 App 接入（2026-09-10）

- 注册 Step 1/2 保存公司和首个业务联系人；Step 3 从 M0 读取站点真实启用的 SMS/Email 渠道，取消固定收件人。
- Step 4 真正调用 OTP 发送/校验；校验成功后自动执行 M3 草稿保存和 M4 正式提交，审核页不再用定时器伪造“已批准”。
- 此段为 2026-09-10 的历史记录；当前 KYC 上传代码已接入，真实网关与真机上传仍待验收。

## PRD 范围摘录

- 入驻与认证：Become Our Partner、注册表单、OTP、KYC 资料、状态查询、驳回重交、审批后 Merchant Access Code、强制 Authenticator 2FA、可选本机生物识别。
- 物业与房型：多物业/多业态入口，酒店资料、房型、设施、图片、价格、库存、政策、草稿/提交/审核状态。
- 房量房价：日历/列表、开关售、库存、基础/日期/周末/季节价、最小/最大入住、CTA/CTD、PMS/Channel Manager 同步状态与失败提醒。
- 预订管理：列表、搜索筛选、详情、客人信息、支付摘要、确认/入住/退房/取消/No-show、内部备注、时间线、同步状态。
- 经营与结算：Dashboard KPI、收入、入住率、ADR、佣金、单笔结算、结算历史、导出与申诉入口。
- 通知/设置/RBAC/营销/评价/帮助中心：通知分类与已读、2FA/设备/语言设置、员工角色权限、促销活动、评价回复、工单/FAQ/住客消息。

## 技术和目录约定

### 状态栏规范

- Figma 画布中的 iPhone 状态栏(时间、信号、电池、深浅色外观)仅作为设计稿环境说明,merchant-app 页面代码一律**不手绘**这些元素。
- 页面只通过 `expo-status-bar` 设置系统状态栏透明和图标深浅色；布局使用 `SafeAreaView` 让开真实设备安全区。
- 后续所有 Figma 页面实现前,先忽略/移除导出代码中的 `Status bar - iPhone` / `StatusBarIPhone` 节点。


- 技术栈：Expo 51 + React Native 0.74 + TypeScript + React Navigation + Zustand + axios + i18next，依赖版本对齐 `client-app`。
- API：默认基地址 `EXPO_PUBLIC_API_BASE_URL`，商户端请求统一拼接 `/api/v1/merchant`；登录先拿 `challengeToken`，再走 `/auth/2fa/setup|verify` 取得商户 JWT。
- 存储：注册会话沿用独立的 `mtrip:merchant:*` key；原生业务 JWT 用 SecureStore 保存，Web 回退既有存储，避免与 C 端 `client-app` 登录态串用。
- 样式：不引入 Tailwind；Figma 导出只作为参考，页面转成 RN `StyleSheet`、复用 `src/config/theme.ts` 与 `src/config/typography.ts`。
- 图片/图标：Figma 资产下载到 `merchant-app/assets/images/...`，不长期依赖 7 天临时 URL。

## 当前阶段

| 阶段 | 内容 | 状态 | 说明 |
|---|---|---|---|
| 0 | 独立工程骨架 | [x] | 新增 `merchant-app/`，复用 client-app 技术栈、别名、i18n、请求层、store、Toast、web 样式补丁。 |
| 1 | 引导首屏 | [x] | 完成 Figma `839:5721`：主色顶部、logo、三条卖点、底部 Register / Log In。 |
| 2 | 登录与 2FA 骨架 | [~] | 已接 `/merchant/auth/login`、`/auth/2fa/setup`、`/auth/2fa/verify` 的数据流；视觉未按后续 Figma 逐屏精修。 |
| 3 | 注册 / OTP / KYC 页面 | [~] | Figma 5 步页面与 T0-T7 代码已接；真实客户端签名网关、邮件送达、真机上传/签名及逐状态 UI 验收待做。 |
| 4 | Dashboard 与业务 Tab | [ ] | 按 PRD 模块搭建 Dashboard、Booking、Availability、Rooms、More 等导航。 |
| 5 | 业务功能接 API | [ ] | 在页面全部完成后按模块接入 merchant/goods/order/finance/marketing API。 |

## 本次实现记录(2026-09-08)

- 新增 `merchant-app/package.json`、`app.json`、`tsconfig.json`、`babel.config.js`、`.env.example`、`.gitignore`。
- 新增 `src/api/request.ts` 与 `src/api/merchant.ts`，统一响应结构 `{code,message,data}`，成功返回 `data`，401 清本地登录态。
- 新增 `src/store/commonStore.ts`、`src/store/merchantStore.ts`、`src/store/index.ts`，启动时注入请求 hooks 与日志上下文。
- 新增 `src/screens/onboarding/OnboardingScreen.tsx`，按 Figma `839:5721` 实现首屏，使用本地下载的 logo 与三枚 SVG 图标。
- 新增 `src/screens/auth/LoginScreen.tsx`、`RegisterScreen.tsx`、`src/screens/dashboard/DashboardScreen.tsx` 作为路由和后续页面承接。
- 验证：`npm run typecheck --prefix merchant-app` 通过；`npm run build:web --prefix merchant-app` 通过，验证后已删除 `merchant-app/dist`。

## 本次实现记录(2026-09-08 注册 Step 1 页面)

- 明确并落地状态栏规范：删除 `OnboardingScreen` 手绘时间/信号/电池状态栏；后续页面只使用系统透明状态栏和 `SafeAreaView`。
- 实现 Figma `839:6106` 注册 Step 1 Company Info：返回区、Step 1/4、25% 进度条、标题说明、业务数量选择框、公司/集团名称输入框、底部 disabled Next。
- 下载注册页 Figma 图标到 `assets/images/register/back.svg` 与 `assets/images/register/chevron-down.svg`；运行时代码用 `Svg + Path` 渲染,避免 Expo Web 的 `SvgXml` 兼容问题。
- 补齐 `register.*` i18n 三语言键。
- 验证：`npm run typecheck --prefix merchant-app` 与 `npm run build:web --prefix merchant-app` 通过，构建产物已清理。
- 注意：`npm install --prefix merchant-app --ignore-scripts --prefer-offline` 已安装本地依赖，`node_modules/` 已加入 `.gitignore`。

## 2026-09-08 Web 运行警告修正

- 修复 `FeatureIcon.tsx` 在 Expo Web 下 `SvgXml` 为 `undefined` 导致的运行时报错；三枚图标改用 `Svg + Path` 渲染，path 数据逐字取自已下载的 Figma SVG 资产。
- Web 端标题阴影改用 `textShadow`，底板阴影改用 `boxShadow`；原生端继续使用 RN 的 `textShadow*` / `shadow*` 样式。
- 验证：`npm run typecheck --prefix merchant-app` 与 `npm run build:web --prefix merchant-app` 通过，构建产物已清理。

## 2026-09-08 启动脚本修正

- 本地已进入 `merchant-app/` 目录时直接执行 `npm start` 或 `npm run dev`；不要再执行 `npm start --prefix merchant-app`，否则 npm 会寻找 `merchant-app/merchant-app/package.json`。
- 因本机访问 `https://api.expo.dev` 可能断开，默认 `start/android/ios/web/dev` 脚本已加 `--offline --port 8083`。Expo 51 中 `--offline` 与 `--localhost/--lan/--host` 互斥,因此脚本不再显式传 host 参数;如需联网 LAN 模式,去掉 `--offline` 后手动执行 Expo 命令。
- `npm run dev` 已补齐，当前等同 Web 调试：`expo start --web --offline --port 8083`。
- 验证：`npm run typecheck --prefix merchant-app` 通过。

## 本次实现记录(2026-09-08 注册 Step 2 页面)

- 实现 Figma `839:6159` 注册 Step 2 Business Details,继续遵守“不手绘手机状态栏”规范。
- 新增 `src/screens/auth/RegisterBusinessDetailsScreen.tsx`,包含 Back、Step 2/4、50% 进度条、Business Details 标题、两张 Business 详情卡、Terms/Privacy checkbox、底部 Submit。
- `RegisterScreen` 的 Next 现导航到 `RegisterBusinessDetails`;为方便按原型走页面流,按钮保留设计稿的 40% 淡色视觉但可点击。
- 注册 Step 2 的返回/下拉图标已下载到 `assets/images/register/back-step2.svg` 与 `chevron-down-step2.svg`;运行时代码继续用 `Svg + Path` 渲染。
- 补齐 `register.businessDetails.*` 三语言 i18n。
- 验证:`npm run typecheck --prefix merchant-app` 与 `npm run build:web --prefix merchant-app` 通过,构建产物已清理。

## 本次实现记录(2026-09-09 入驻、KYC 与 2FA 原型流程)

- 新增 `src/screens/onboarding/MerchantFlowScreens.tsx`，实现 Figma `839:6107` 账号验证、`839:6133` OTP、`839:5984`/`839:6075` 注册审核状态与成功提醒；审核成功后可进入 KYC。
- 实现 Figma `839:6160`/`839:6192` KYC 文档状态：三份必传材料可模拟上传，全部完成前保持 Submit to Admin 禁用；随后展示本地模拟的审核中与 Figma `839:6044` 批准状态。
- 实现 Merchant Access Code 登录 `839:5779`、QR 扫描 `839:6224` 的 2 秒扫描线/边框动效、Authenticator 下载提示 `839:5844`、链接二维码 `839:5889`、验证码与完成弹窗 `839:5916`/`839:5941`，再进入生物识别选择 `1603:13873` 与 Figma `1591:13854` 的首页占位页。
- 补齐 10 个 Stack 路由，注册 Step 2 Submit 现连接到账号验证。文档上传、审批、OTP、扫码和生物识别目前均是可点击的本地原型状态，未伪造尚未确认的移动端入驻 API。
- 验证：`npm run typecheck --prefix merchant-app` 与 `npm run build:web --prefix merchant-app` 通过；构建产物已删除。

## 2026-09-10 统一 KYC 与真实上传联动

- 用户确认 KYC 不按 Business Type 分流。后台审核人员仅能发送申请级的 `Unified Merchant KYC` 清单；生产迁移 `V20260910110000__unify-merchant-kyc-template.sql` 幂等创建该可维护清单，历史分类模板只保留审计用途。
- `send-kyc` 不再接收模板、业务单元或业务类型参数；其创建 `biz_unit=''` 的申请级文档占位，并将申请置为 `stage=3`。App M5/M6/M7 同样只读取、上传和校验该统一清单，服务端继续强制 stage=3 门禁。
- merchant-app 已以 `expo-document-picker` 替换 KYC 点击模拟：管理员发送请求后，审核状态页轮询 M8 开放上传；资料页读取 M5、选择 PDF/JPG/PNG/WebP、以 multipart 调 M6，并只在所有必需资料上传后调用 M7。注册 Step 2 已删除 Business Type 字段。
- 验证：`npm run typecheck --prefix merchant-app`、`npm run build:web --prefix merchant-app`、`npm run build --prefix admin-web`、`bash scripts/db-migrate.sh --validate` 与 `git diff --check` 通过；Web 构建产物已清理。

## 2026-09-23 入驻流程按 Figma SECTION 2685:22241 对齐（静态界面收敛）

对照 Figma `mTrip_Merchant` SECTION `2685:22241`「Register & New Acc Login Flow」（22 屏）逐屏核对 merchant-app 现状，收敛为 5 步注册 + KYC 签署闭环。本轮只做界面与导航顺序，不新增业务逻辑。

- 新增 `src/screens/auth/RegisterContactScreen.tsx`（Step 1/5 Contact Info，Figma `2331:21717` / 组件 `2326:21552`）：`+95` 手机号 + 邮箱两个浮动标签字段，校验后写入注册草稿并进入渠道选择。
- 注册顺序改为 Figma 口径：`Onboarding → RegisterContact(1/5) → RegisterVerification(2/5) → RegisterOtp(3/5) → Register(4/5 Company Info) → RegisterBusinessDetails(5/5) → RegistrationReview`；进度条统一为 `current/total`（20/40/60/80/100%）。原顺序为 Company Info → Business Details → Verify → OTP 共 4 步且步数文案不一致。
- **唯一功能位移**：`apiApplicationSave` / `apiApplicationSubmit` 从 OTP 页移到 Business Details 的 Submit（重排后 OTP 阶段还没填公司信息，留在原处会提前提交空公司名）；OTP 页只保留验证并保存 registration token。
- 新增共用件 `src/components/onboarding/RegistrationForm.tsx`（`RegistrationScaffold` / `FloatingField` / `FieldInput` / `SelectField` / `PhoneField`），三个注册步骤页共用；`RegisterScreen` 与 `RegisterBusinessDetailsScreen` 因此删掉了各自重复的壳与图标（-530 / +379 行）。字段高度统一为 Figma 的 54，浮动标签统一 12px。
- Business Details 按 Figma 加回 `Business Type *` 下拉（Select Type 占位，静态只给 toast），并按稿移除原「I agree to Terms & Conditions and Privacy Policy」勾选行——Figma 该步骤没有勾选行，条款改由 KYC 阶段的 Terms & Conditions 弹窗承担。
- KYC 文档页（`KycDocumentsScreen`）对齐 `839:6160` / `839:6192`：页标题改 Outfit Bold 24、补「Upload required documents for **all 1 properties** to proceed.」段、告警盒换稿面文案、文档卡改稿面卡头（编号徽章 + Business N Documents + PDF/JPG/PNG）与虚线文档行（圆形图标 + REQUIRED 红标 + 上传按钮；已传态绿底 + 文件名 + 勾选徽章 + Replace 按钮）。
- 新增 `SignatureCard` / `TermsModal` / `SignatureModal`（`MerchantFlowComponents.tsx`）：KYC 页底部 E-Signature 卡（未签白卡 + Sign Now，签后转绿 + Signed），`Sign Now → Terms & Conditions 弹窗 → E-Signature 弹窗 → Confirm Signature`；签名框按「先做静态界面」只还原视觉，未实现手写绘制。Submit to Admin 现在额外要求 `signed`。
- Enter Code 页按稿把帮助行改为「刷新图标 + 4:58」与下划线 `Resend Code?`。
- i18n 三语言补 `register.contactInfo.*` 与 `register.businessDetails.{submitting,submitFailed,required,sessionExpired}`。
- **静态走查兜底**：`KycDocumentsScreen` 在接口未返回清单（无注册 token）时渲染 Figma 样张三份材料（Business Registration / Hotel Operating License / Owner ID / Passport），代码集中在 `FIGMA_SAMPLE_DOCUMENTS` 常量并标注接 API 后删除。
- **已知偏差（待后续决策）**：Figma 文档卡按业务分组（Business 1 / Business 2 Documents），后端已是申请级统一 KYC 清单（见 2026-09-10 记录），因此实现固定渲染 1 张卡（卡头文案 `Business 1 Documents`）；`PhoneField` 的 `+95` 国家码按稿为静态，未做区号选择。
- 验证：`npx tsc --noEmit` 通过，`npx expo export -p web` 通过（产物已删）；另用一次性 CDP 脚本以 390×844 设备视口对 5 个注册步骤页、KYC 文档页、Terms 弹窗、E-Signature 弹窗与签后绿卡逐屏截图核对，脚本与截图不留在仓库。
- 🐞 交付后走查报缺陷并已修：`Verify Account`（Step 2/5）与 `Enter Code`（Step 3/5）顶部的盾牌圆形图标**贴左未居中**。根因是 `IconBubble` 作为 `WhiteStepScaffold` 内容列（`whiteContent`，默认 `alignItems: stretch`）的直接子元素渲染，而 Figma 这两页的内容列 `EL-cace00dd` 是 `alignItems: center`；标题自带居中所以只有图标偏。已给 `MerchantFlowComponents` 的 `iconBubble` 加 `alignSelf: 'center'`（`IconBubble` 全仓只有这两处调用且都是稿面要求居中的 hero 图标，改一处两页同时生效）；`WhiteStepScaffold` 本身不动——KYC 文档页用的是 `EL-8c95bf53`（`alignItems: stretch`），全局居中反而会跑偏。复验：`tsc --noEmit` 与 `expo export -p web` 通过（产物已清理），CDP 390×844 截图确认两页图标居中。
- 🐞 同轮走查第二、三处缺陷并已修（均在 `RegisterVerificationScreen` 的渠道选项卡）：
  - **选中/未选中配色不切换**：原实现把图标底色写死按渠道类型区分（`icon === 'mail'` → teal light、SMS 恒为白底），与选中态无关，所以点选只换了卡片底色和描边，圆形图标框不动。对照 Figma 组件 `344:827`（选中）与 `344:856`（未选中）：**选中** = 卡片 teal light + Info Blue 2px 描边 / 图标底白 / 图标主色；**未选中** = 卡片白 + Slate 200 2px 描边 / 图标底 teal light / 图标 Slate 900。已改为按 `selected` 取 `optionIconSelected`（白底）/ `optionIconIdle`（teal light），并给 `SimpleIcon` 传 `selected ? colors.primary : colors.slate900`；删掉按渠道写死的 `optionIconMail`。
  - **默认渠道应为 SMS**：原 `useState<RegistrationChannel>('email')` 且拉到渠道后无条件 `setMethod(next[0])`，站点返回顺序里 email 在前就会默认选 Email。已改为初始 `'sms'`，并在拿到站点启用的渠道后 `setMethod((current) => (next.includes(current) ? current : next[0] ?? current))`——SMS 可用则保持 SMS，未启用 SMS 才回退到后端返回的第一个可用渠道（不写死成必然 SMS，避免站点禁用短信时选到不可用渠道）。
  - 复验：`tsc --noEmit` 与 `expo export -p web` 通过（产物已清理）；CDP 390×844 截图确认「默认进入 = SMS 选中 + Email 未选中（两卡配色相反）」与「点 Email 后配色对调」两个方向都正确。
- 🐞 同轮走查第四处问题（用户报「点 Send OTP 返回参数 phone 不能为空」）——**这是 App 与后端的真实契约不一致**，顺带按用户要求加了静态原型开关：
  - **根因**：`backend/services/merchant-service/app/Controller/App/Merchant/RegistrationController.php` 的 `sendOtp/verifyOtp` 要求 `phone`、`email`、`otpChannel`（verify 另要 `otpCode`）四个参数，且手机号与邮箱**都必须传**（服务端用两者哈希做联系方式一致性校验，见 `MerchantRegistrationOtpService::validateContacts/verify`）；而 App 发的是 `{ channel, recipient }`，`requireStr('phone')` 直接抛「phone 不能为空」。email 渠道同样会失败，属历史遗留、与本次改动无关。
  - **修真实契约**：`src/api/merchant.ts` 改为 `apiRegistrationOtpSend(phone, email, otpChannel)` / `apiRegistrationOtpVerify(phone, email, otpChannel, otpCode)`；`src/api/types.ts` 的 `RegistrationOtpResult` 补后端实际返回的 `testMode`、`RegistrationVerifyResult` 补 `applicationId`。真实链路下 Step 3 用草稿里的 `business.contactPhone` / `business.contactEmail` 一起提交。
  - **加静态原型开关**（用户要求「可以先跳过真实校验，我需要静态可操作」）：`src/config/env.ts` 新增 `ONBOARDING_PROTOTYPE`，由 `EXPO_PUBLIC_ONBOARDING_PROTOTYPE` 控制、默认 `true`（`.env` / `.env.example` 各加一行）。打开时注册 5 步与 KYC 页不调后端：Verify Account 不请求 `/register/config`、渠道列表为空时按稿面同时展示 SMS 与 Email、Send OTP 用本地联系方式（缺失则用稿面示例值）直接进 Step 3；Enter Code 任意 6 位即通过（不取 registration token）；Business Details Submit 校验必填后直接进审核页；审核页（注册与 KYC 两态）按「已通过」渲染保证按钮可点；KYC 文档行点击即本地标记为已上传（不打开文件选择器）、Submit to Admin 直接进 KYC 审核页。**关掉开关（`EXPO_PUBLIC_ONBOARDING_PROTOTYPE=false`）即为 100% 真实链路，没有任何静默回退**——刻意不做「失败即降级」，避免联调期把接口错误吞掉。
  - 复验：`tsc --noEmit` 与 `expo export -p web` 通过（产物已清理）；用 CDP 390×844 从引导首屏起**真点一遍**：`Onboarding → Register Now → Contact Info（填手机/邮箱）→ Verify Account → Send OTP（成功进入 Enter Code，副标题显示已填手机号）→ 填 6 位 → Verify & Continue → Company Info → Business Details（填联系人/手机/邮箱）→ Submit → 注册审核页 → Proceed to KYC Upload → KYC 文档页（三份资料点成已上传 + 签名 Signed）→ Submit to Admin（容器 opacity=1，可点）→ KYC 审核页`，全链路通过。
- 🐞 同轮走查第五处问题：`Enter Code`（注册 OTP，`TwoFaVerify` 共用同一组件）的 OTP 框里 `- - - - - -` 占位符**贴左未居中**。根因不是缺样式，而是 **`textAlign` 写在 prop 上、Web 端被静默丢弃**：`react-native-web/dist/exports/TextInput/index.js` 的 `forwardPropsList` 不含 `textAlign`，`pickProps()` 会把它过滤掉；而 RN 原生 `TextInput.d.ts` 里 `textAlign` 是合法 prop（所以 `tsc` 不报错），于是 iOS/Android 生效、Web 失效。已把 `textAlign: 'center'` 移入 `styles.otpInput`（style 两端都走 `text-align`）；同时把 `paddingHorizontal: 18` 拆成 `paddingRight: 18` + `paddingLeft: 26`，多出的 8px 用于抵消 `letterSpacing: 8` 给最后一个字符加的尾部字距造成的约 4px 左偏。复验：CDP 实测 `getComputedStyle(input).textAlign === 'center'`、输入框中心 195 = 390/2，截图确认**占位符与已输入数字（1 2 3 4 5 6）都居中**。**注意**：这是 RNW 的通用坑，后续任何 `<TextInput>`/`<Text>` 想居中都必须写 style 而不是 prop。
- 🔧 走查反馈「Number of Business 点击弹 Coming Soon，把提示取消掉」——按确认的方案把**三个下拉都做成可用选择**（用户选择：Number of Business 驱动 Step 5 卡片数；Business Type 与 Headquarters City 一并处理），不再有任何 Coming Soon 提示：
  - 新增 `src/components/onboarding/MerchantFlowComponents.tsx::SelectSheet`（通用底部选择面板：标题 + 当前项打勾 + Cancel + 超长可滚动），三个下拉共用。
  - 新增 `src/config/onboardingOptions.ts` 存放选项,**两项都不是臆造**:`ONBOARDING_BUSINESS_TYPES` 必须与后端 `MerchantAppOnboardingService::BUSINESS_TYPES` 一致(`hotel/car_rental/restaurant/airline/attraction`,**5 个**);注意 merchant-web 语言包里多一个 `other`,后端不接受,故未采用,否则 `application/save` 会以「businessType 不受支持」拒绝。`ONBOARDING_CITIES` 取自仓库既有平台目的地种子 `database/merchant/14-merchant-ranking.sql`(`ranking_destination` 8 条:Yangon/Bagan/Inle Lake/Mandalay/Ngapali Beach/Naypyidaw/Kyaiktiyo/Mrauk U);后端 `city` 本身是自由文本(`VARCHAR(50)`,无字典表),接站点字典后应改为远程获取。
  - `registrationStore` 新增 `businessCount`(+setter)与 `business.type`(businessType),`clear()` 一并复位;Number of Business 的选择结果决定 Step 5 渲染几张业务卡片,与后端 `num_businesses = count(businesses)` 口径一致。第 1 张卡直接绑注册草稿(提交时用得到),第 2..N 张静态阶段只存在本页本地状态,提交时随草稿一起拼进 `businesses[]`(后端 `save` 本就按数组逐条 `saveBusiness`)。Submit 现在校验**每一张**卡的必填项;真实链路的 payload 由 `{businessName, ...business}` 改为显式映射并补上 `businessType`(后端支持且会校验)。
  - i18n 三语言补 `register.companyInfo.businessCountOption.{one,many}` 与 `register.businessDetails.businessTypeOptions.*`;**复数按仓库既有写法**(本项目 `compatibilityJSON: 'v3'`,client-app 的 `roomsValue` 同样处理)——用 `one`/`many` 嵌套键手工挑,不用 i18next 的 `_one`/`_other` 后缀(第一版误用后缀,界面直接渲染出原始 key `register.companyInfo.businessCountOption`)。`common.comingSoon` 已无任何引用,三语言一并删除。
  - 复验:`tsc --noEmit` 与 `expo export -p web` 通过(产物已清理);CDP 390×844 实测:点 Number of Business 弹出 1–5 面板(当前项打勾)→ 选 `3 Businesses` → Step 4 显示 `3 Businesses` → Next 后 Step 5 出现 Business 1/2/3 三张卡;Business Type 面板列出后端 5 个枚举并选中 `Hotel`;City 面板选中 `Mandalay` 后字段回显。
- 🐞 走查反馈「Company Info 的 Next 按钮背景色不对(填完公司名仍发淡)」。根因是 2026-09-08 留下的 hack:注册 Step 1(现 Step 4)页脚按钮无条件叠加 `style={{ opacity: 0.4 }}` + `styles.nextDisabledLook`。**Figma 那个 0.4 不是无条件样式,而是设计稿画的是空表单**——页脚按钮组件 `EL-690831d9` 自身 `opacity: 0.4000000059604645`,而 Company Info / Business Details / Verification contact 三个画板的公司名等字段都还是 placeholder(未填)态,所以稿面呈现的是「未填完」的淡色。已删除该无条件覆盖,让这一屏与同一流程的 Contact Info `Next`、Business Details `Submit` 保持一致(实色主色 `#0D9488`),必填校验继续走原有的 toast 提示。复验:CDP 实测 `getComputedStyle` 为 `rgb(13,148,136)` + `opacity: 1`,**空表单与填完两种状态一致**;`tsc --noEmit` 与 `expo export -p web` 通过(产物已清理)。**若后续要还原稿面的"未填完淡色"**,正确做法是按校验结果驱动 `PrimaryButton` 的 `disabled`(其内置 `disabled: { opacity: 0.4 }`),而不是硬编码透明度——但那需要 Contact Info 一起改才不至于两屏不一致,故本轮未做。

## 下一步

1. 配置真实 App Client ID/Secret 并开启本地客户端签名，在隔离站点验收签名网关、App 草稿恢复及逐状态页面；本机静态原型已关闭，直接网关接口的两家同名酒店与补正回归已通过。
2. 用户当前要求保持测试模式关闭；如以后单独授权验证固定码，再按超管开关执行 `false → true → false` 网关联调。本次 QQ 邮箱已实际收到注册 OTP，激活与恢复邮件仍未验证。
3. 获得合适的测试资料及协议签署授权后，真机和 Web 验证文件上传、协议滚动门禁、PNG 手写签名、邮箱激活与恢复；覆盖弱网和过期凭证。不得把模拟材料或测试确认当成真实 KYC/签名。
4. 业务首页完成前保持 Dashboard 占位；`ONBOARDING_CITIES` 仍是种子静态列表，站点目的地字典具备后再改为远程获取。
