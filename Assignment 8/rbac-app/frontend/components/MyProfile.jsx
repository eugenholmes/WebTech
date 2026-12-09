function MyProfile({ me }) {
  return (
    <section className="profile">
      <h2>Hồ sơ của tôi</h2>
      <dl>
        <dt>Họ tên</dt><dd>{me.fullName}</dd>
        <dt>Email</dt><dd>{me.email}</dd>
        <dt>Số điện thoại</dt><dd>{me.phone || "Chưa cập nhật"}</dd>
        <dt>Vai trò</dt><dd>{me.roles.length ? me.roles.map((r) => <span key={r.id} className="badge">{r.name}</span>) : "Không có vai trò"}</dd>
        <dt>Quyền hiệu lực</dt><dd>{me.permissions.length ? me.permissions.map((p) => <span key={p} className="badge">{p}</span>) : "Không có quyền"}</dd>
      </dl>
    </section>
  );
}