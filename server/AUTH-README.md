# AION 卖家登录与安全（Seller Auth & Security）

每家工厂最多 3 个账号，各看各的：

| 角色 | 能看 |
|---|---|
| owner 老板 | 全部 |
| export 出口负责人 | 概览·买家·询盘·报价·订单·物流·工具 |
| finance 财务 | 概览·付款/应收·销售洞察（只读） |

## 安全设计

- 密码只存 PBKDF2-HMAC-SHA256 哈希（每人独立盐，600,000 次迭代），**连 AION 也看不到原密码**。
- 登录令牌随机生成，服务器只存令牌的 SHA-256 哈希；12 小时过期，退出即失效。
- 连续输错 5 次锁定 15 分钟；账号不存在与密码错误返回同一提示，不泄露账号是否存在。
- 每一次登录尝试（成功/失败/锁定/改密）都写入 `login_log`（账号、工厂、IP、时间、结果）。
- 令牌绑定工厂：A 工厂账号进不了 B 工厂工作台（页面与接口双重校验）。
- 全程 HTTPS（seller/buyer/api 均已启用证书，http 自动跳转 https）。
- 改密码后所有旧登录立即失效，必须重新登录。
- 登录页常驻安全说明（中文），让工厂主一眼看到以上保护。

## 接口（api.aionindustry.com）

- `POST /auth/login` {username, password} → {token, factory, role, tabs}
- `GET /auth/me`（Authorization: Bearer 令牌）
- `POST /auth/logout`
- `POST /auth/change-password` {old_password, new_password≥10位}

## 开通账号（在香港服务器终端执行，密码隐藏输入）

先更新服务器代码并下载开通工具：

```bash
curl -fsSL https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/install.sh | bash
curl -fsSL https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/create_account.py -o /opt/aion/create_account.py
```

然后为每家工厂开 3 个账号（示例：鑫瑞莱）：

```bash
python3 /opt/aion/create_account.py --factory xinruilai --role owner   --username xinruilai-boss
python3 /opt/aion/create_account.py --factory xinruilai --role export  --username xinruilai-export
python3 /opt/aion/create_account.py --factory xinruilai --role finance --username xinruilai-finance
python3 /opt/aion/create_account.py --list
```

忘记密码：用同一命令加 `--replace` 重置（原密码无法找回，这是安全设计）。

## 已知限制（诚实说明）

- 当前卖家页是静态页面，登录门与角色菜单隐藏在前端执行；页面内嵌的演示数据在技术上仍随 HTML 下发。真实订单/付款数据接入时必须改为登录后由接口按工厂下发，届时才算数据级隔离。
- Oland 卖家页（oland-seller.html）尚未加登录门，下一步同步。
