# 商品管理系统

Python 3.12、FastAPI、PyMySQL 和 MySQL 8。`app/` 放后端程序和配置，`scripts/` 放数据库初始化、启动和接口验证脚本。

支持商品新增、编辑、删除、搜索、分类筛选与分页。

## 快速演示（无需 MySQL）

在项目根目录运行 `python -m http.server 8000 --bind 127.0.0.1 --directory app/static`，然后打开 [演示界面](http://127.0.0.1:8000/?demo)。可以用内置示例商品试用管理功能，修改只保存在浏览器内存中，刷新后重置。演示仅需 Python 标准库。

## 本地启动

以下命令从项目根目录执行。先启动本机 MySQL，再用有建库和授权权限的账号连接。若安装目录没有加入 `PATH`，用 `mysql.exe` 的完整路径调用。若试过快速演示，请先关闭占用端口的演示服务。

```powershell
mysql --host=127.0.0.1 --port=3306 --user=root --password
```

进入 MySQL 客户端后执行以下命令。第一次执行 `CREATE USER` 时，MySQL 会显示为应用账号生成的密码。保存该密码并填入后面的本地配置。数据库初始化脚本可以重复执行，已有商品会保留。账号已经建好时继续使用现有密码即可。

```sql
source scripts/init_db.sql
CREATE USER IF NOT EXISTS 'course_product_app'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE, DELETE ON course_product_manager.* TO 'course_product_app'@'127.0.0.1';
EXIT;
```

安装依赖并复制本地配置。

```powershell
python -m venv app/.venv
.\app\.venv\Scripts\python.exe -m pip install -r app/requirements.txt
Copy-Item app/.env.example.ps1 app/.env.local.ps1
```

编辑 `app/.env.local.ps1` 中的 `MYSQL_PASSWORD`。PowerShell 单引号字符串里的单引号要写成两个连续的单引号。MySQL 使用其他端口时，同时修改客户端连接命令和该文件里的 `MYSQL_PORT`。本地配置已加入 Git 忽略规则。也可以直接设置进程环境变量并省略复制配置这一步。运行启动脚本时，它会加载本地配置并监听 `127.0.0.1`。

```powershell
.\scripts\start.ps1
```

打开 [管理界面](http://127.0.0.1:8000/) 即可浏览、搜索、新增、编辑和删除商品。界面文件在 `app/static/`，由同一个服务提供，无需额外配置 CORS。数据库未连接时，界面会提示离线，也可以点击「使用演示数据」或访问 `http://127.0.0.1:8000/?demo`，用浏览器内存中的示例数据预览，不会写入数据库。

也可以打开 [Swagger 接口页面](http://127.0.0.1:8000/docs)，可以用 **Try it out** 新建、查询、编辑和删除商品。Swagger UI 的静态资源由 CDN 提供。[OpenAPI JSON](http://127.0.0.1:8000/openapi.json) 和接口本身由本机提供。

在另一个 PowerShell 窗口运行验证脚本。它会生成专用测试 SKU，并删除本次创建的商品。需要验证数据库断开时的行为，可以让测试应用指向一个未监听的 MySQL 端口，再传入 `--expect-unavailable`。

```powershell
python scripts/verify_api.py
```

端口 8000 已占用时，用 `start.ps1 -Port 8001` 并向验证脚本传入 `--base-url http://127.0.0.1:8001`。

## 前端交接

### API

本地 API 根地址为 `http://127.0.0.1:8000`。将前端开发服务器的完整来源加入 `CORS_ORIGINS`，多个来源用逗号分隔。默认允许 `http://localhost:5173` 和 `http://127.0.0.1:5173`。该系统面向本机课程使用，接口无需登录。

| 界面操作 | 请求 | 成功响应 |
|---|---|---|
| 列表、搜索、筛选、分页 | `GET /api/products?search=水杯&category=日用&page=1&page_size=20` | `200`，包含 `items`、`total`、`page`、`page_size` |
| 打开编辑表单 | `GET /api/products/{id}` | `200`，完整商品 |
| 提交新增表单 | `POST /api/products` | `201`，完整新商品 |
| 保存编辑 | `PATCH /api/products/{id}` | `200`，更新后的完整商品 |
| 确认删除 | `DELETE /api/products/{id}` | `204`，空响应体 |

`search` 对名称和 SKU 做字面子串匹配，`category` 做等值筛选。两者同时提供时取交集，空白条件会忽略。匹配不区分大小写。默认按 ID 倒序返回，每页 20 条，可设为 1 至 100。超过最后一页时 `items` 为空，`total` 仍为符合筛选的总数。切换搜索或分类时，前端可以重置到第 1 页。

新增请求示例，使用 `Content-Type: application/json`。

```json
{
  "sku": "CUP-001",
  "name": "玻璃水杯",
  "category": "日用",
  "price": "29.90",
  "stock": 12
}
```

新增、详情和编辑成功时返回如下结构。时间戳为 UTC，价格始终返回两位小数的字符串。

```json
{
  "id": 42,
  "sku": "CUP-001",
  "name": "玻璃水杯",
  "category": "日用",
  "price": "29.90",
  "stock": 12,
  "created_at": "2026-12-03T12:00:00Z",
  "updated_at": "2026-12-03T12:00:00Z"
}
```

编辑只提交改动的字段，例如 `{"price":"31.50","stock":10}`。至少提交一个字段，五个商品字段都不接受 `null`。

| 字段 | 校验 |
|---|---|
| `sku` | 去除首尾空白后 1 至 64 个字符，全库唯一，大小写视为相同 |
| `name` | 去除首尾空白后 1 至 160 个字符 |
| `category` | 去除首尾空白后 1 至 80 个字符 |
| `price` | 0 至 9999999999.99，最多两位小数，表单建议按字符串提交 |
| `stock` | 0 至 4294967295 的 JSON 整数 |

`404` 表示商品不存在，`409` 表示 SKU 冲突，`503` 表示数据库不可用。这三种响应的 `detail` 是字符串。`422` 的 `detail` 是字段错误数组，可用其中的 `loc` 和 `msg` 显示表单错误。删除成功后刷新列表，`204` 响应可以直接跳过 JSON 解析。

### 液态玻璃界面

把半透明材质、背景模糊和边缘高光集中用在导航栏、筛选面板和编辑弹窗。商品表格使用稳定的衬底和高对比度文字，让名称、单价和库存容易读取。背景图可用于衬托玻璃层，图案细节避开表格和表单区域。
