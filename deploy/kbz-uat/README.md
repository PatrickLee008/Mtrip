# KBZ MMQR 测试机中转和 FRP 回调

测试服务器是 KBZ 白名单出口。消费者应用只调用 MTrip 网关。出站请求和银行回调分属两个域名。

| 操作 | 请求链路 |
|---|---|
| 测试连接、预下单、查单及退款查单 | 本地 payment-service → HTTPS tapi.myanmartrip.com → KBZ UAT |
| 支付通知 | KBZ → HTTPS m.myanmartrip.com → HTTP lrcapi.frp.1x2mmm.net → frpc → 本机宝塔 80 → 本地网关 18081 → payment-service |
| 提交退款 | 仍直连 KBZ 双向 TLS 接口，需独立核对出口白名单和退款证书。当前普通 HTTP 中转不支持退款提交。 |

## 收款账户

1. 先应用 `V20261218090000__kbz-uat-relay-url.sql`，更新 shared、system-service、payment-service、admin-web。
2. 在后台「收款账户」编辑测试站点的 KBZ MMQR 账户，环境选 UAT，中转地址选 `https://tapi.myanmartrip.com`。选直连可恢复原行为。旧账户默认直连，生产环境忽略并在保存时清空此项。无需设置本地中转环境变量、口令或 SSH 隧道。
3. 回调基础地址使用 `https://m.myanmartrip.com`。程序自动追加 `/api/v1/payment/callback/kbz-mmqr`。不要把 FRP 地址填入收款账户。
4. 先点「测试」查询随机单号。KBZ 返回 AOP14505 表示没有该订单，说明查单已到达银行，仍需真实 UAT 出码、扫码和到账测试。启用账户并绑定渠道前核对站点、币种和业务数据。

## Nginx

以下片段均在相应站点的 `server` 内使用。已有同名 location 时修改原块。每次先在对应机器校验配置，再重载对应实例。

- 测试服务器 `tapi.myanmartrip.com` 的独立 HTTPS 站点可用 [tapi.conf](tapi.conf)，只转发固定的预下单和查单 POST，保留银行签名。没有额外的代理认证，建议将可访问范围限定在测试网络。
- 测试服务器 `m.myanmartrip.com` 的 HTTPS 站点加 [m-callback.conf](m-callback.conf)。上游 Host 必须是 `lrcapi.frp.1x2mmm.net`，FRP 依靠该域名识别隧道。保留完整路径和 POST 正文，不要重定向或固定应答成功。
- 本机 frpc 的 HTTP 代理指向 `127.0.0.1:80`。本机宝塔的 `lrcapi.frp.1x2mmm.net` 站点加 [frp-local.conf](frp-local.conf)。精确回调优先于该站点原有的 `/api/` 规则。网关映射为 `127.0.0.1:18081:80`，不能将管理端或全量 API 暴露到穿透入口。

银行测试接口和 FRP 链路均含明文 HTTP 段，仅供 UAT。不要记录原始请求、签名或密钥。生产使用正式银行地址和独立 HTTPS 回调。

## 逐段验证

```bash
for host in http://127.0.0.1:18081 http://lrcapi.frp.1x2mmm.net https://m.myanmartrip.com; do
  curl -i -H 'Content-Type: application/json' -d '{}' "$host/api/v1/payment/callback/kbz-mmqr"
done
```

空 POST 应返回 HTTP 200 和纯文本 `fail`，说明不完整的报文被支付服务拒绝。用唯一的虚构订单号核对本地 `payment-callback` 日志，避免误把另一环境的 fail 当成链路打通。浏览器地址栏发出 GET，无法验证银行 POST。遇到 502 检查本机宝塔错误日志中的实际上游端口，遇到 404 检查测试机 HTTPS 站点、路径、转发 Host 和重载状态。
