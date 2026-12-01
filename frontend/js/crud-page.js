// Halaman CRUD generik untuk data master (Barang, Pelanggan, Pengguna)
// Tampilan daftar (UI-04/11/14) dan form tambah/ubah (UI-05/12/15) mengikuti rancangan Figma.
// config: { title, crumb, entity, endpoint, roles, writeRoles, head:{title,subtitle}, metrics(rows), filtersHtml, filter(row),
//           columns:[{label,num,render(row)}], form:{icon,subtitle}, fields:[{key,label,type,options,required,hint,placeholder,prefix,maxlength,min,max,default}],
//           below(rows), beforeSave(body,row), afterSave(row) }
function crudPage(config) {
  const user = initLayout(config.title, config.roles, { crumb: config.crumb });
  if (!user) return;
  const canWrite = config.writeRoles.includes(user.role);
  let editingId = null, rows = [];
  const opt = (o) => (typeof o === "string" ? { value: o, label: o } : o);
  const req = (f) => (f.required ? ` <span class="req">*</span>` : "");

  const fieldHtml = (f) => {
    const input = f.options
      ? `<select name="${f.key}">${f.options.map(opt).map((o) => `<option value="${o.value}">${o.label}</option>`).join("")}</select>`
      : `<input name="${f.key}" type="${f.type || "text"}" placeholder="${esc(f.placeholder || "")}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} ${f.maxlength ? `maxlength="${f.maxlength}"` : ""}>`;
    return `<div class="field" ${f.full ? 'style="grid-column:1/-1"' : ""}><label>${f.label}${req(f)}</label>
      ${f.prefix ? `<div class="input-prefix"><span>${f.prefix}</span>${input}</div>` : input}${f.hint ? `<div class="hint">${f.hint}</div>` : ""}</div>`;
  };

  $(".content").insertAdjacentHTML("beforeend", `
    <div id="alert" class="alert"></div>
    <div id="listView" style="display:flex;flex-direction:column;gap:24px">
      <div class="page-head"><div><h2>${config.head.title}</h2><p>${config.head.subtitle}</p></div></div>
      <div class="metrics" id="metrics"></div>
      <div class="card">
        <div class="filters">
          <div class="grow"><label>Cari</label><div class="input-icon"><span class="ms">search</span><input id="q" placeholder="Cari ${config.entity.toLowerCase()}..."></div></div>
          ${config.filtersHtml || ""}
          ${canWrite ? `<button class="btn btn-primary" id="addBtn" style="height:40px"><span class="ms">add</span>Tambah ${config.entity}</button>` : ""}
        </div>
        <div class="table-wrap"><table><thead><tr>${config.columns.map((c) => `<th class="${c.num ? "num" : ""}">${c.label}</th>`).join("")}
          <th>Status</th>${canWrite ? `<th class="num">Aksi</th>` : ""}</tr></thead><tbody id="rows"></tbody></table></div>
        <div class="card-foot"><span id="info"></span></div>
      </div>
      <div id="below"></div>
    </div>
    <form id="formView" class="card form-card" style="display:none" novalidate>
      <div class="card-head"><div class="title"><span class="ms">${config.form.icon}</span><div><h3 id="formTitle"></h3><div class="muted">${config.form.subtitle}</div></div></div>
        <button type="button" class="btn btn-sm" id="backBtn"><span class="ms">arrow_back</span>Kembali</button></div>
      <div class="card-body"><div id="mAlert" class="alert" style="margin-bottom:16px"></div>
        <div class="grid2" style="gap:0 20px">${config.fields.map(fieldHtml).join("")}</div></div>
      <div class="form-actions"><button type="button" class="btn" id="cancelBtn">Batal</button><button class="btn btn-primary"><span class="ms">save</span>Simpan</button></div>
    </form>`);

  async function load() {
    rows = await api(`${config.endpoint}?q=${encodeURIComponent($("#q").value)}${canWrite ? "&all=1" : ""}`);
    const list = config.filter ? rows.filter(config.filter) : rows;
    if (config.metrics) $("#metrics").innerHTML = config.metrics(rows.filter((r) => r.is_active));
    $("#rows").innerHTML = list.length ? list.map((r) => `<tr>${config.columns.map((c) => `<td class="${c.num ? "num" : ""}">${c.render(r)}</td>`).join("")}
      <td>${activeBadge(r.is_active)}</td>
      ${canWrite ? `<td class="num"><div class="row-actions"><button class="btn btn-sm" data-edit="${r.id}"><span class="ms" style="font-size:15px">edit</span>Ubah</button>
        ${r.is_active ? `<button class="btn btn-sm btn-outline-danger icon-only" data-del="${r.id}" title="Nonaktifkan" aria-label="Nonaktifkan"><span class="ms" aria-hidden="true">block</span></button>`
          : `<button class="btn btn-sm icon-only" data-on="${r.id}" title="Aktifkan" aria-label="Aktifkan"><span class="ms" aria-hidden="true">check_circle</span></button>`}</div></td>` : ""}</tr>`).join("")
      : `<tr><td colspan="${config.columns.length + 2}" class="empty">Tidak ada data</td></tr>`;
    $("#info").textContent = `Menampilkan ${list.length} dari ${rows.length} ${config.entity.toLowerCase()}`;
    if (config.below) $("#below").innerHTML = config.below(rows.filter((r) => r.is_active));
  }

  function showForm(row) {
    editingId = row ? row.id : null;
    $("#formTitle").textContent = (row ? "Ubah " : "Tambah ") + config.entity + (row ? "" : " Baru");
    $("#mAlert").className = "alert";
    config.fields.forEach((f) => {
      const el = $("#formView").elements[f.key];
      el.value = row ? (f.type === "password" ? "" : row[f.key] ?? "") : (f.options ? opt(f.options[0]).value : f.default ?? "");
    });
    $("#listView").style.display = "none"; $("#formView").style.display = "block";
  }
  const showList = () => { $("#formView").style.display = "none"; $("#listView").style.display = "flex"; };

  // Aksi berisiko selalu meminta konfirmasi
  async function toggle(id, on) {
    const row = rows.find((r) => r.id === id);
    const ok = await confirmDialog({ title: `${on ? "Aktifkan" : "Nonaktifkan"} ${config.entity}?`, danger: !on, ok: on ? "Aktifkan" : "Nonaktifkan",
      message: on ? `${row.name} akan aktif kembali.` : `Apakah Anda yakin ingin menonaktifkan ${row.name}? ${config.deactivateNote || ""}` });
    if (!ok) return;
    try {
      await api(on ? `${config.endpoint}/${id}/activate` : `${config.endpoint}/${id}`, { method: on ? "POST" : "DELETE" });
      showAlert($("#alert"), on ? "Data diaktifkan" : "Data dinonaktifkan", "ok"); load();
    } catch (err) { showAlert($("#alert"), err.message); }
  }

  $("#q").oninput = load;
  document.querySelectorAll("[data-filter]").forEach((el) => (el.onchange = load));
  if (canWrite) $("#addBtn").onclick = () => showForm(null);
  $("#backBtn").onclick = showList; $("#cancelBtn").onclick = showList;
  $("#rows").onclick = (e) => {
    const d = (e.target.closest("button") || {}).dataset || {};
    if (d.edit) showForm(rows.find((r) => r.id === Number(d.edit)));
    if (d.del) toggle(Number(d.del), false);
    if (d.on) toggle(Number(d.on), true);
  };
  $("#formView").onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData($("#formView")));
    if (!body.password) delete body.password; // saat ubah, password kosong = tidak diganti
    const row = editingId ? rows.find((r) => r.id === editingId) : null;
    if (config.beforeSave && !(await config.beforeSave(body, row))) return;
    try {
      const saved = await api(editingId ? `${config.endpoint}/${editingId}` : config.endpoint, { method: editingId ? "PUT" : "POST", body });
      showList();
      showAlert($("#alert"), "Data tersimpan", "ok");
      if (config.afterSave) config.afterSave(saved);
      load();
    } catch (err) { showAlert($("#mAlert"), err.message); }
  };
  load();
}
