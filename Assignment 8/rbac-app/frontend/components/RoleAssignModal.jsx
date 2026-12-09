function RoleAssignModal({ user, roles, me, notify, onClose, onSaved }) {
  const initial = user.roles.map((r) => String(r.id));
  const [selected, setSelected] = useState(initial);
  const [saving, setSaving] = useState(false);
  const isSelf = sameId(user.id, me.id);

  const toggle = (id) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const handleSave = async () => {
    if (saving) return;
    const toAdd = selected.filter((id) => !initial.includes(id));
    const toRemove = initial.filter((id) => !selected.includes(id));
    const ops = [
      ...toAdd.map((id) => ({ id, action: "gán", run: () => api.put(`/users/${user.id}/roles/${id}`) })),
      ...toRemove.map((id) => ({ id, action: "gỡ", run: () => api.delete(`/users/${user.id}/roles/${id}`) })),
    ];
    if (!ops.length) return onClose();
    setSaving(true);
    // Chạy song song, chờ TẤT CẢ kết thúc dù có thao tác thất bại
    const results = await Promise.allSettled(ops.map((op) => op.run()));
    setSaving(false);
    if (!getToken()) return;
    const failed = results
      .map((r, i) => ({ r, op: ops[i] }))
      .filter(({ r }) => r.status === "rejected")
      .map(({ r, op }) => `Không thể ${op.action} "${roles.find((x) => sameId(x.id, op.id))?.name}": ${r.reason.message}`);
    if (failed.length) notify("error", failed.join(" "));
    else notify("success", `Đã cập nhật vai trò cho ${user.fullName}.`);
    onSaved(results.some((r) => r.status === "rejected" && r.reason.status === 403));
  };

  return (
    <div className="modal-overlay" onClick={saving ? undefined : onClose}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={`Vai trò của ${user.fullName}`} onClick={(e) => e.stopPropagation()}>
        <h3>Vai trò của {user.fullName}</h3>
        {roles.map((r) => {
          const id = String(r.id);
          const missing = r.permissions.filter((p) => !me.permissions.includes(p));
          const lockedSelf = isSelf && initial.includes(id); // không tự gỡ role của mình
          return (
            <label key={id} className="check">
              <input type="checkbox" checked={selected.includes(id)} disabled={saving || missing.length > 0 || lockedSelf} onChange={() => toggle(id)} />
              <span>
                <b>{r.name}</b> <span className="muted">({r.code}, {r.permissions.length} quyền)</span>
                {missing.length > 0 && <span className="muted"> — vượt quyền của bạn</span>}
                {lockedSelf && <span className="muted"> — không thể tự gỡ</span>}
              </span>
            </label>
          );
        })}
        <div className="modal-actions">
          <button className="primary" onClick={handleSave} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
          <button onClick={onClose} disabled={saving}>Hủy</button>
        </div>
      </div>
    </div>
  );
}
