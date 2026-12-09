function RoleModal({ role, catalog, me, notify, onClose, onSaved, onError }) {
  const isNew = !role;
  const [form, setForm] = useState({ code: "", name: role?.name || "", description: role?.description || "" });
  const [perms, setPerms] = useState(role?.permissions || []);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Nhóm danh mục quyền theo resource: { users: [...], roles: [...], permissions: [...] }
  const groups = catalog.reduce((acc, p) => ({ ...acc, [p.resource]: [...(acc[p.resource] || []), p] }), {});

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const code = form.code.trim();
    const name = form.name.trim();
    const description = form.description.trim() || null;
    const fieldErrors = {};
    if (isNew && !/^[a-z][a-z0-9-]{2,49}$/.test(code)) fieldErrors.code = "Mã vai trò phải có 3–50 ký tự, bắt đầu bằng chữ thường và chỉ gồm chữ thường, số hoặc gạch nối.";
    if (name.length < 2 || name.length > 100) fieldErrors.name = "Tên vai trò phải có 2–100 ký tự.";
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;

    setSaving(true);
    let patched = false;
    try {
      if (isNew) {
        await api.post("/roles", { code, name, description, permissions: perms });
      } else {
        const fields = {};
        if (name !== role.name) fields.name = name;
        if (description !== (role.description ?? null)) fields.description = description;
        // Lưu khi sửa: PATCH nếu tên/mô tả đổi, rồi PUT permissions nếu bộ quyền đổi
        if (Object.keys(fields).length) {
          await api.patch(`/roles/${role.id}`, fields);
          patched = true;
        }
        const changed = perms.length !== role.permissions.length || perms.some((p) => !role.permissions.includes(p));
        if (!role.isSystem && changed) await api.put(`/roles/${role.id}/permissions`, { permissions: perms });
      }
      notify("success", isNew ? "Tạo vai trò thành công." : "Cập nhật vai trò thành công.");
      await onSaved();
    } catch (err) {
      for (const d of err.details) {
        if (["code", "name", "description", "permissions"].includes(d.field)) {
          fieldErrors[d.field] = [fieldErrors[d.field], d.message].filter(Boolean).join(" ");
        }
      }
      if (err.code === "ROLE_CODE_EXISTS") fieldErrors.code = err.message;
      setErrors({ ...fieldErrors });
      if (patched || !Object.keys(fieldErrors).length) await onError(err, patched);
    } finally {
      setSaving(false);
    }
  };

  const title = isNew ? "Thêm vai trò" : "Sửa vai trò";
  return (
    <div className="modal-overlay" onClick={saving ? undefined : onClose}>
      <form className="modal-content" role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()} noValidate onSubmit={handleSubmit}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" aria-label="Đóng" disabled={saving} onClick={onClose}>×</button>
        </div>
        <fieldset className="modal-fields" disabled={saving}>
          {isNew && <>
            <label>Mã vai trò *<input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
            {errors.code && <p className="error">{errors.code}</p>}
          </>}
          <label>Tên vai trò *<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          {errors.name && <p className="error">{errors.name}</p>}
          <label>Mô tả<textarea rows="3" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          {errors.description && <p className="error">{errors.description}</p>}
          <div>
            <strong>Quyền</strong>
            {!catalog.length && <p className="muted">Không có danh mục quyền để chọn.</p>}
            {Object.entries(groups).map(([resource, items]) => (
              <fieldset className="choices" key={resource}>
                <legend>{resource}</legend>
                {items.map((p) => (
                  <label className="check" key={p.code}>
                    <input type="checkbox" checked={perms.includes(p.code)} disabled={role?.isSystem || !can(me, p.code)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPerms((current) => checked ? [...current, p.code] : current.filter((code) => code !== p.code));
                      }} />
                    <span>{p.code}{p.description && <span className="muted"> — {p.description}</span>}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            {errors.permissions && <p className="error">{errors.permissions}</p>}
          </div>
        </fieldset>
        <div className="modal-actions">
          <button className="primary" type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" disabled={saving} onClick={onClose}>Hủy</button>
        </div>
      </form>
    </div>
  );
}
