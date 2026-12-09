function UserModal({ user, roles, me, notify, onClose, onSaved, onError }) {
  const isNew = !user;
  const [form, setForm] = useState({
    email: user?.email || "", fullName: user?.fullName || "", phone: user?.phone || "", password: "", roleIds: [],
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const validate = () => {
    const e = {};
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = "Email không hợp lệ";
    if (form.fullName.trim().length < 2) e.fullName = "Họ tên phải có ít nhất 2 ký tự";
    // TODO: phone (nếu có) dạng +84..., password (khi thêm mới) đủ mạnh
    if (form.fullName.trim().length > 100) e.fullName = "Họ tên tối đa 100 ký tự.";
    if (form.phone.trim() && !/^\+[1-9]\d{7,14}$/.test(form.phone.trim())) e.phone = "Số điện thoại phải theo định dạng E.164, ví dụ +84912345678.";
    if (isNew && !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(form.password.trim())) {
      e.password = "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (saving) return;
    if (!validate()) return;
    const clean = { email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), phone: form.phone.trim() || null };
    setSaving(true);
    try {
      if (isNew) {
        // TODO: POST /users với clean + password (+ roleIds nếu có chọn)
        const payload = { ...clean, password: form.password.trim() };
        if (can(me, "roles:assign") && form.roleIds.length) payload.roleIds = form.roleIds;
        await api.post("/users", payload);
      } else {
        // PATCH: chỉ gửi trường thay đổi
        const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== (user[k] ?? null)));
        if (Object.keys(changed).length) await api.patch(`/users/${user.id}`, changed);
      }
      notify("success", isNew ? "Tạo người dùng thành công." : "Cập nhật người dùng thành công.");
      onSaved();
    } catch (err) {
      // 400: lỗi theo từng trường; 409: email trùng
      const fieldErrors = {};
      err.details.forEach((d) => { if (d.field) fieldErrors[d.field] = d.message; });
      if (err.code === "EMAIL_ALREADY_EXISTS") fieldErrors.email = err.message;
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length || err.status === 403 || err.status === 404) await onError(err);
    } finally {
      setSaving(false);
    }
  };

  // TODO: render modal theo wireframe 4.4
  //  - ô Mật khẩu chỉ khi isNew
  //  - checkbox vai trò chỉ khi isNew && can(me, "roles:assign");
  //    disabled khi role.permissions có quyền mà me.permissions không có
  const title = isNew ? "Thêm người dùng" : "Sửa người dùng";
  return (
    <div className="modal-overlay" onClick={saving ? undefined : onClose}>
      <form className="modal-content" role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()} noValidate onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" aria-label="Đóng" disabled={saving} onClick={onClose}>×</button>
        </div>
        <fieldset className="modal-fields" disabled={saving}>
          <label>Email *<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          {errors.email && <p className="error">{errors.email}</p>}
          <label>Họ tên *<input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></label>
          {errors.fullName && <p className="error">{errors.fullName}</p>}
          <label>Số điện thoại<input type="tel" placeholder="+84912345678" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          {errors.phone && <p className="error">{errors.phone}</p>}
          {isNew && <>
            <label>Mật khẩu *<input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
            {errors.password && <p className="error">{errors.password}</p>}
          </>}
          {isNew && can(me, "roles:assign") && (
            <fieldset className="choices">
              <legend>Vai trò</legend>
              {!roles.length && <p className="muted">Không có danh sách vai trò để chọn.</p>}
              {roles.map((role) => {
                const id = String(role.id);
                const missing = role.permissions.some((p) => !can(me, p));
                return (
                  <label className="check" key={id}>
                    <input type="checkbox" disabled={missing} checked={form.roleIds.includes(id)} onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((f) => ({ ...f, roleIds: checked ? [...f.roleIds, id] : f.roleIds.filter((r) => r !== id) }));
                    }} />
                    <span>{role.name}{missing && <span className="muted"> — vượt quyền của bạn</span>}</span>
                  </label>
                );
              })}
              {errors.roleIds && <p className="error">{errors.roleIds}</p>}
            </fieldset>
          )}
        </fieldset>
        <div className="modal-actions">
          <button className="primary" type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button type="button" disabled={saving} onClick={onClose}>Hủy</button>
        </div>
      </form>
    </div>
  );
}
