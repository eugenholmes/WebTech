function Header({ me, logout }) {
  return (
    <div className="header">
      <div>
        <h1>Quản lý Người dùng &amp; Phân quyền</h1>
        <div className="muted">
          {me.fullName} ({me.email}) · {me.roles.map((r) => <span key={r.id} className="badge">{r.name}</span>)}
        </div>
      </div>
      <button onClick={logout}>Đăng xuất</button>
    </div>
  );
}
