/* 商品管理 · 前端逻辑（原生 JS，无依赖） */
(() => {
  "use strict";

  const API = location.protocol === "file:" ? "http://127.0.0.1:8000" : "";
  const FIELDS = ["sku", "name", "category", "price", "stock"];
  const MAX_STOCK = 4294967295;
  const LOW_STOCK = 10;

  const $ = (s, el = document) => el.querySelector(s);
  const state = {
    page: 1, pageSize: 20, search: "", category: "",
    total: 0, items: [], demo: new URLSearchParams(location.search).has("demo"),
    editing: null, deleting: null, categories: new Set(), seq: 0,
  };

  const el = {
    status: $("#status"), tbody: $("#tbody"), placeholder: $("#placeholder"),
    range: $("#rangeText"), pager: $("#pager"), chips: $("#chips"), catList: $("#categoryList"),
    search: $("#searchInput"), category: $("#categoryInput"), size: $("#pageSizeSelect"),
    editDlg: $("#editDialog"), form: $("#editForm"), formError: $("#formError"),
    delDlg: $("#deleteDialog"), toasts: $("#toasts"),
  };

  /* ---------------- 工具 ---------------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hue = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.codePointAt(0)) % 360; return h; };
  const fmtInt = (n) => Number(n).toLocaleString("zh-CN");
  const fmtMoney = (n) => Number(n).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtCompact = (n) => n >= 1e8 ? (n / 1e8).toFixed(2) + " 亿" : n >= 1e4 ? (n / 1e4).toFixed(1) + " 万" : fmtMoney(n);
  function fmtTime(iso) {
    const d = new Date(iso), now = new Date();
    const pad = (x) => String(x).padStart(2, "0");
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const diff = (now - d) / 1000;
    let rel = diff < 60 ? "刚刚" : diff < 3600 ? `${Math.floor(diff / 60)} 分钟前` : diff < 86400 ? `${Math.floor(diff / 3600)} 小时前` : diff < 86400 * 30 ? `${Math.floor(diff / 86400)} 天前` : "";
    return { main: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`, rel };
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  const ICON = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 8l8-4.5L20 8v8l-8 4.5L4 16z"/><path d="M4 8l8 4.5L20 8M12 12.5V20.5"/></svg>',
    plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/><path d="M3 3l18 18"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  };

  /* ---------------- 请求层 ---------------- */
  class Offline extends Error {}

  async function request(method, path, body) {
    if (state.demo) return Demo.handle(method, path, body);
    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Offline("无法连接到后端服务");
    }
    if (res.status === 204) return { status: 204, data: null };
    let data = null;
    try { data = await res.json(); } catch { /* 空响应体 */ }
    if (res.status === 503) throw new Offline("数据库不可用");
    return { status: res.status, data };
  }

  /* ---------------- 演示数据（数据库未启动时预览界面用） ---------------- */
  const Demo = (() => {
    const seed = [
      ["CUP-001", "玻璃水杯", "日用", "29.90", 120], ["TWL-204", "纯棉浴巾 70×140", "日用", "59.00", 8],
      ["KB-87", "机械键盘 87 键 茶轴", "数码", "349.00", 34], ["MS-G3", "无线静音鼠标", "数码", "89.00", 0],
      ["CBL-C2C", "USB-C 快充线 1m", "数码", "25.80", 260], ["NB-A5", "A5 点阵笔记本", "文具", "12.50", 410],
      ["PEN-05", "0.5mm 中性笔（12 支）", "文具", "19.90", 6], ["TEA-LJ", "明前龙井 250g", "食品", "168.00", 22],
      ["NUT-MIX", "每日坚果 30 包", "食品", "99.00", 57], ["COF-BN", "云南小粒咖啡豆 500g", "食品", "78.00", 3],
      ["TS-WH-L", "基础款白 T 恤 L", "服饰", "49.00", 75], ["SK-CT", "纯棉中筒袜（5 双）", "服饰", "29.00", 140],
      ["LMP-DSK", "护眼台灯", "家居", "199.00", 15], ["PLW-MEM", "记忆棉枕头", "家居", "129.00", 9],
      ["HDP-BT5", "蓝牙降噪耳机", "数码", "599.00", 18], ["BOT-SS", "不锈钢保温杯 500ml", "日用", "69.00", 88],
      ["TAPE-W", "和纸胶带套装", "文具", "15.00", 0], ["HNY-500", "土蜂蜜 500g", "食品", "45.00", 64],
      ["JKT-DN", "轻薄羽绒服", "服饰", "399.00", 12], ["RUG-GR", "北欧风地毯 120×160", "家居", "259.00", 5],
      ["SOAP-H", "手工香皂", "日用", "18.00", 230], ["CHG-65W", "65W 氮化镓充电器", "数码", "129.00", 41],
      ["STK-NT", "便利贴 6 色", "文具", "8.80", 520], ["OAT-1K", "即食燕麦片 1kg", "食品", "32.00", 96],
    ];
    const now = Date.now();
    let id = 0;
    let rows = seed.map(([sku, name, category, price, stock], i) => {
      const t = new Date(now - (seed.length - i) * 3.7e6 * (1 + (i % 5))).toISOString();
      return { id: ++id, sku, name, category, price, stock, created_at: t, updated_at: t };
    });
    const wait = () => new Promise((r) => setTimeout(r, 160 + Math.random() * 180));
    const clone = (o) => ({ ...o });
    const vErr = (field, msg) => ({ status: 422, data: { detail: [{ loc: ["body", field], msg }] } });

    function validate(p, partial) {
      for (const f of FIELDS) {
        if (!(f in p)) { if (partial) continue; return vErr(f, "Field required"); }
        if (["sku", "name", "category"].includes(f)) p[f] = String(p[f]).trim();
      }
      return null;
    }
    async function handle(method, path, body) {
      await wait();
      const url = new URL(path, "http://demo");
      const m = url.pathname.match(/^\/api\/products(?:\/(\d+))?$/);
      const pid = m && m[1] ? Number(m[1]) : null;
      const find = () => rows.find((r) => r.id === pid);
      const dupe = (sku, self) => rows.some((r) => r.sku.toLowerCase() === sku.toLowerCase() && r.id !== self);
      if (method === "GET" && pid == null) {
        const q = (url.searchParams.get("search") || "").trim().toLowerCase();
        const c = (url.searchParams.get("category") || "").trim().toLowerCase();
        const page = +url.searchParams.get("page") || 1, size = +url.searchParams.get("page_size") || 20;
        const hit = rows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q)) && (!c || r.category.toLowerCase() === c))
          .sort((a, b) => b.id - a.id);
        return { status: 200, data: { items: hit.slice((page - 1) * size, page * size).map(clone), total: hit.length, page, page_size: size } };
      }
      if (method === "GET") { const r = find(); return r ? { status: 200, data: clone(r) } : { status: 404, data: { detail: "Product not found" } }; }
      if (method === "POST") {
        const e = validate(body, false); if (e) return e;
        if (dupe(body.sku)) return { status: 409, data: { detail: "SKU already exists" } };
        const t = new Date().toISOString();
        const r = { id: ++id, ...body, price: Number(body.price).toFixed(2), created_at: t, updated_at: t };
        rows.push(r); return { status: 201, data: clone(r) };
      }
      if (method === "PATCH") {
        const r = find(); if (!r) return { status: 404, data: { detail: "Product not found" } };
        const e = validate(body, true); if (e) return e;
        if (body.sku && dupe(body.sku, r.id)) return { status: 409, data: { detail: "SKU already exists" } };
        Object.assign(r, body, body.price != null ? { price: Number(body.price).toFixed(2) } : {}, { updated_at: new Date().toISOString() });
        return { status: 200, data: clone(r) };
      }
      if (method === "DELETE") {
        const n = rows.length; rows = rows.filter((r) => r.id !== pid);
        return rows.length < n ? { status: 204, data: null } : { status: 404, data: { detail: "Product not found" } };
      }
      return { status: 405, data: { detail: "Method not allowed" } };
    }
    return { handle };
  })();

  /* ---------------- 状态指示 ---------------- */
  function setStatus(kind) {
    const text = { ok: "已连接 MySQL", demo: "演示模式", down: "服务离线", pending: "连接中…" }[kind];
    el.status.dataset.state = kind;
    el.status.lastElementChild.textContent = text;
    el.status.title = kind === "demo" ? "当前显示的是浏览器内存中的演示数据，刷新后还原" : text;
  }

  /* ---------------- 列表 ---------------- */
  function skeleton() {
    const w = [40, 70, 50, 40, 40, 60];
    el.tbody.innerHTML = Array.from({ length: Math.min(state.pageSize, 8) }, () =>
      `<tr style="animation:none"><td class="c-id"><div class="sk" style="width:28px"></div></td>
        <td><div class="prod"><div class="avatar" style="background:var(--line);box-shadow:none"></div><div style="flex:1"><div class="sk" style="width:${w[1] + Math.random() * 80}px"></div><div class="sk" style="width:60px;margin-top:8px;height:9px"></div></div></div></td>
        <td><div class="sk" style="width:${w[2]}px;height:22px;border-radius:8px"></div></td>
        <td class="num"><div class="sk" style="width:60px;margin-left:auto"></div></td>
        <td class="num"><div class="sk" style="width:48px;margin-left:auto"></div></td>
        <td><div class="sk" style="width:110px"></div></td><td></td></tr>`).join("");
  }

  async function load() {
    const seq = ++state.seq;
    el.placeholder.hidden = true;
    if (!state.items.length) skeleton();
    const qs = new URLSearchParams({ page: state.page, page_size: state.pageSize });
    if (state.search.trim()) qs.set("search", state.search.trim());
    if (state.category.trim()) qs.set("category", state.category.trim());
    try {
      const { status, data } = await request("GET", `/api/products?${qs}`);
      if (seq !== state.seq) return;
      if (status !== 200) throw new Error(describe(status, data));
      setStatus(state.demo ? "demo" : "ok");
      state.items = data.items; state.total = data.total;
      const pages = Math.max(1, Math.ceil(data.total / state.pageSize));
      if (!data.items.length && data.total > 0 && state.page > pages) { state.page = pages; return load(); }
      data.items.forEach((p) => state.categories.add(p.category));
      render();
    } catch (err) {
      if (seq !== state.seq) return;
      state.items = []; state.total = 0;
      el.tbody.innerHTML = "";
      if (err instanceof Offline) { setStatus("down"); showOffline(err.message); }
      else { setStatus(state.demo ? "demo" : "ok"); toast(err.message, "error"); render(); }
      renderStats(); renderFoot();
    }
  }

  function render() {
    renderRows(); renderStats(); renderFoot(); renderChips();
  }

  function renderRows() {
    if (!state.items.length) {
      el.tbody.innerHTML = "";
      const filtered = state.search.trim() || state.category.trim();
      el.placeholder.hidden = false;
      el.placeholder.innerHTML = `<div class="orb">${ICON.box}</div>
        <h3>${filtered ? "没有找到匹配的商品" : "还没有商品"}</h3>
        <p>${filtered ? "换个关键词或分类试试，或者清空筛选条件。" : "点击右上角「新增商品」，添加第一件商品吧。"}</p>
        ${filtered ? '<button class="btn btn-ghost" data-act="reset">清空筛选</button>' : '<button class="btn btn-primary" data-act="create">新增商品</button>'}`;
      return;
    }
    el.placeholder.hidden = true;
    el.tbody.innerHTML = state.items.map((p, i) => {
      const h = hue(p.category);
      const stock = Number(p.stock);
      const cls = stock === 0 ? "out" : stock < LOW_STOCK ? "low" : "";
      const pct = Math.max(stock === 0 ? 0 : 4, Math.min(100, (stock / 200) * 100));
      const t = fmtTime(p.updated_at);
      const initial = [...p.name.trim()][0] || "?";
      return `<tr style="animation-delay:${Math.min(i, 12) * 22}ms">
        <td class="c-id">#${p.id}</td>
        <td><div class="prod">
          <span class="avatar" style="--h:${h}">${esc(initial)}</span>
          <div><div class="prod-name">${esc(p.name)}</div><div class="prod-sku">${esc(p.sku)}</div></div>
        </div></td>
        <td><button class="tag" style="--h:${h};border:0;cursor:pointer" data-act="filter-cat" data-cat="${esc(p.category)}" title="只看「${esc(p.category)}」">${esc(p.category)}</button></td>
        <td class="num"><span class="price"><small>¥</small>${fmtMoney(p.price)}</span></td>
        <td class="num"><span class="stock ${cls}">
          <span class="stock-num">${stock === 0 ? '<span class="badge-out">缺货</span>' : fmtInt(stock)}</span>
          <span class="stock-bar"><i style="width:${pct}%"></i></span>
        </span></td>
        <td><span class="time">${t.main}${t.rel ? `<small>${t.rel}</small>` : ""}</span></td>
        <td><div class="acts">
          <button class="icon-btn edit" data-act="edit" data-id="${p.id}" title="编辑" aria-label="编辑 ${esc(p.name)}">${ICON.edit}</button>
          <button class="icon-btn del" data-act="delete" data-id="${p.id}" title="删除" aria-label="删除 ${esc(p.name)}">${ICON.del}</button>
        </div></td>
      </tr>`;
    }).join("");
  }

  function renderStats() {
    const items = state.items;
    const stock = items.reduce((s, p) => s + Number(p.stock), 0);
    const value = items.reduce((s, p) => s + Number(p.price) * Number(p.stock), 0);
    const low = items.filter((p) => Number(p.stock) < LOW_STOCK).length;
    animateNum($("#statTotal"), state.total, fmtInt);
    animateNum($("#statStock"), stock, fmtInt);
    animateNum($("#statValue"), value, fmtCompact);
    animateNum($("#statLow"), low, fmtInt);
  }

  function animateNum(node, target, fmt) {
    const from = Number(node.dataset.v || 0);
    node.dataset.v = target;
    if (from === target) { node.textContent = fmt(target); return; }
    const t0 = performance.now(), dur = 520;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const v = from + (target - from) * e;
      node.textContent = fmt(Number.isInteger(target) ? Math.round(v) : v);
      if (k < 1 && node.dataset.v == target) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderFoot() {
    const { page, pageSize, total } = state;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    el.range.textContent = total ? `第 ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} 条，共 ${fmtInt(total)} 条` : "共 0 条";
    const nums = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
      else if (nums[nums.length - 1] !== "…") nums.push("…");
    }
    el.pager.innerHTML =
      `<button data-page="${page - 1}" ${page <= 1 ? "disabled" : ""} aria-label="上一页">${ICON.prev}</button>` +
      nums.map((n) => n === "…" ? '<span class="gap">…</span>' : `<button data-page="${n}" class="${n === page ? "on" : ""}">${n}</button>`).join("") +
      `<button data-page="${page + 1}" ${page >= pages ? "disabled" : ""} aria-label="下一页">${ICON.next}</button>`;
  }

  function renderChips() {
    const cats = [...state.categories].sort((a, b) => a.localeCompare(b, "zh-CN"));
    el.catList.innerHTML = cats.map((c) => `<option value="${esc(c)}"></option>`).join("");
    if (!cats.length) { el.chips.innerHTML = ""; return; }
    const cur = state.category.trim().toLowerCase();
    el.chips.innerHTML = `<button class="chip ${cur ? "" : "on"}" data-cat="">全部</button>` +
      cats.map((c) => `<button class="chip ${c.toLowerCase() === cur ? "on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
  }

  function showOffline(reason) {
    el.placeholder.hidden = false;
    el.placeholder.innerHTML = `<div class="orb">${ICON.plug}</div>
      <h3>${esc(reason)}</h3>
      <p>请确认 MySQL 已启动，并在 <code>Manage_system</code> 目录运行 <code>.\\scripts\\start.ps1</code>。<br>也可以先用演示数据预览界面效果。</p>
      <div class="row center"><button class="btn btn-ghost" data-act="retry">重试连接</button><button class="btn btn-primary" data-act="demo">使用演示数据</button></div>`;
  }

  function describe(status, data) {
    const d = data && data.detail;
    if (status === 404) return "商品不存在，可能已被删除";
    if (status === 409) return "SKU 已存在";
    if (typeof d === "string") return d;
    return `请求失败（${status}）`;
  }

  /* ---------------- 编辑弹窗 ---------------- */
  const input = (name) => el.form.elements[name];

  function clearErrors() {
    el.form.querySelectorAll(".f").forEach((f) => f.classList.remove("invalid"));
    el.formError.hidden = true;
  }
  function fieldError(name, msg) {
    const f = input(name).closest(".f");
    f.classList.add("invalid");
    f.querySelector(".err").textContent = msg;
  }

  function openEditor(product) {
    state.editing = product || null;
    clearErrors();
    el.form.reset();
    $("#editTitle").textContent = product ? "编辑商品" : "新增商品";
    $("#editSub").textContent = product ? `#${product.id} · 只会提交修改过的字段` : "填写商品信息，带 * 为必填";
    $("#editMeta").textContent = product ? `创建于 ${fmtTime(product.created_at).main}` : "";
    if (product) FIELDS.forEach((f) => (input(f).value = product[f]));
    el.editDlg.showModal();
    setTimeout(() => input("name").focus(), 30);
  }

  function collect() {
    const v = Object.fromEntries(FIELDS.map((f) => [f, input(f).value.trim()]));
    let ok = true;
    const need = (f, label, max) => {
      if (!v[f]) { fieldError(f, `请填写${label}`); ok = false; }
      else if ([...v[f]].length > max) { fieldError(f, `${label}最多 ${max} 个字符`); ok = false; }
    };
    need("name", "商品名称", 160); need("sku", "SKU", 64); need("category", "分类", 80);
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(v.price)) { fieldError("price", v.price ? "请输入 0 及以上、最多两位小数的金额" : "请填写单价"); ok = false; }
    if (!/^\d+$/.test(v.stock) || Number(v.stock) > MAX_STOCK) { fieldError("stock", v.stock ? "请输入 0 到 4294967295 之间的整数" : "请填写库存"); ok = false; }
    if (!ok) return null;
    return { ...v, price: v.price, stock: Number(v.stock) };
  }

  async function save(e) {
    e.preventDefault();
    clearErrors();
    const data = collect();
    if (!data) return;
    let body = data, method = "POST", path = "/api/products";
    const cur = state.editing;
    if (cur) {
      body = {};
      for (const f of FIELDS) {
        const same = f === "price" ? Number(data.price).toFixed(2) === Number(cur.price).toFixed(2) : String(data[f]) === String(cur[f]);
        if (!same) body[f] = data[f];
      }
      if (!Object.keys(body).length) { el.editDlg.close(); toast("没有需要保存的修改"); return; }
      method = "PATCH"; path = `/api/products/${cur.id}`;
    }
    const btn = $("#saveBtn");
    btn.disabled = true; btn.textContent = "保存中…";
    try {
      const { status, data: res } = await request(method, path, body);
      if (status === 200 || status === 201) {
        el.editDlg.close();
        toast(cur ? `已更新「${res.name}」` : `已新增「${res.name}」`);
        state.categories.add(res.category);
        if (!cur) state.page = 1;
        load();
      } else if (status === 409) {
        fieldError("sku", "该 SKU 已被其他商品使用（不区分大小写）");
        input("sku").focus();
      } else if (status === 422 && Array.isArray(res && res.detail)) {
        let shown = false;
        for (const item of res.detail) {
          const f = (item.loc || []).filter((x) => FIELDS.includes(x)).pop();
          if (f) { fieldError(f, item.msg); shown = true; }
        }
        if (!shown) { el.formError.hidden = false; el.formError.textContent = res.detail.map((d) => d.msg).join("；"); }
      } else if (status === 404) {
        el.editDlg.close(); toast("商品不存在，可能已被删除", "error"); load();
      } else {
        el.formError.hidden = false; el.formError.textContent = describe(status, res);
      }
    } catch (err) {
      el.formError.hidden = false; el.formError.textContent = err.message + "，请稍后重试";
      if (err instanceof Offline) setStatus("down");
    } finally {
      btn.disabled = false; btn.textContent = "保存";
    }
  }

  async function editById(id) {
    try {
      const { status, data } = await request("GET", `/api/products/${id}`);
      if (status === 200) openEditor(data);
      else { toast(describe(status, data), "error"); load(); }
    } catch (err) { toast(err.message, "error"); }
  }

  /* ---------------- 删除 ---------------- */
  function askDelete(id) {
    const p = state.items.find((x) => x.id === id);
    if (!p) return;
    state.deleting = p;
    $("#deleteName").textContent = `「${p.name}」(${p.sku})`;
    el.delDlg.showModal();
  }
  async function doDelete() {
    const p = state.deleting; if (!p) return;
    const btn = $("#confirmDeleteBtn"); btn.disabled = true;
    try {
      const { status, data } = await request("DELETE", `/api/products/${p.id}`);
      el.delDlg.close();
      if (status === 204) toast(`已删除「${p.name}」`);
      else toast(describe(status, data), "error");
      load();
    } catch (err) { toast(err.message, "error"); }
    finally { btn.disabled = false; state.deleting = null; }
  }

  /* ---------------- Toast ---------------- */
  function toast(msg, type = "ok") {
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    t.innerHTML = `<span class="dot">${type === "error" ? ICON.x : ICON.check}</span><span></span>`;
    t.lastElementChild.textContent = msg;
    el.toasts.appendChild(t);
    setTimeout(() => { t.classList.add("out"); t.addEventListener("animationend", () => t.remove()); }, 2600);
  }

  /* ---------------- 事件 ---------------- */
  const applySearch = debounce(() => { state.search = el.search.value; state.page = 1; load(); }, 280);
  const applyCategory = debounce(() => { state.category = el.category.value; state.page = 1; load(); }, 280);
  el.search.addEventListener("input", applySearch);
  el.category.addEventListener("input", applyCategory);
  el.size.addEventListener("change", () => { state.pageSize = Number(el.size.value); state.page = 1; load(); });

  function setCategory(c) { el.category.value = c; state.category = c; state.page = 1; load(); }
  function resetFilters() { el.search.value = ""; el.category.value = ""; state.search = ""; state.category = ""; state.page = 1; load(); }

  $("#resetBtn").addEventListener("click", resetFilters);
  $("#createBtn").addEventListener("click", () => openEditor(null));
  el.chips.addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (b) setCategory(b.dataset.cat); });
  el.pager.addEventListener("click", (e) => { const b = e.target.closest("button[data-page]"); if (b && !b.disabled) { state.page = Number(b.dataset.page); load(); window.scrollTo({ top: 0, behavior: "smooth" }); } });

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b) {
      const act = b.dataset.act, id = Number(b.dataset.id);
      if (act === "edit") editById(id);
      else if (act === "delete") askDelete(id);
      else if (act === "filter-cat") setCategory(b.dataset.cat);
      else if (act === "reset") resetFilters();
      else if (act === "create") openEditor(null);
      else if (act === "retry") { setStatus("pending"); load(); }
      else if (act === "demo") { state.demo = true; history.replaceState(null, "", "?demo"); load(); toast("已切换到演示数据，刷新页面不会写入数据库"); }
      return;
    }
    if (e.target.closest("[data-close]")) e.target.closest("dialog").close();
  });
  // 点击弹窗外部关闭
  [el.editDlg, el.delDlg].forEach((d) => d.addEventListener("mousedown", (e) => { if (e.target === d) d.close(); }));
  el.form.addEventListener("submit", save);
  el.form.addEventListener("input", (e) => { const f = e.target.closest(".f"); if (f) f.classList.remove("invalid"); });
  $("#confirmDeleteBtn").addEventListener("click", doDelete);

  $("#themeBtn").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("pm-theme", next);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.querySelector("dialog[open]")) {
      e.preventDefault(); el.search.focus();
    }
  });

  setStatus(state.demo ? "demo" : "pending");
  load();
})();
