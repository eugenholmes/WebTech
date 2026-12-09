function RolesPage({ me, notify, reloadMe }) {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [meta, setMeta] = useState({ page: 1, limit: 5, totalItems: 0, totalPages: 1 });
  const [editing, setEditing] = useState(undefined);
  const canReadCatalog = can(me, "permissions:read");

  const refreshMe = useCallback(async () => {
    try { await reloadMe(); } catch (err) {
      if (err.status !== 401) notify("error", err.message);
    }
  }, [notify, reloadMe]);

  const handleError = useCallback(async (err) => {
    if (err.status === 401) return;
    notify("error", err.message);
    if (err.status === 403) await refreshMe();
  }, [notify, refreshMe]);

  const fetchRoles = useCallback(async () => {
    try {
      const { data } = await api.get("/roles", { params: { page, limit } });
      setRoles(data.data);
      setMeta(data.meta);
      if (page > data.meta.totalPages) setPage(data.meta.totalPages);
    } catch (err) {
      await handleError(err);
    }
  }, [page, limit, handleError]);

  useEffect(() => { fetchRoles(); }, [fetchRoles]);

  useEffect(() => {
    if (!canReadCatalog) return;
    let active = true;
    (async () => {
      try {
        const { data } = await api.get("/permissions");
        if (active) setCatalog(data.data);
      } catch (err) {
        if (active) await handleError(err);
      }
    })();
    return () => { active = false; };
  }, [canReadCatalog, handleError]);

  const refreshAfterSave = async () => {
    await refreshMe();
    if (getToken()) await fetchRoles();
  };

  const deleteRole = async (role) => {
    if (!window.confirm(`Bạn có chắc muốn xóa vai trò "${role.name}"?`)) return;
    try {
      await api.delete(`/roles/${role.id}`);
      notify("success", "Đã xóa vai trò.");
      await fetchRoles();
    } catch (err) {
      await handleError(err);
      if (err.status === 404) await fetchRoles();
    }
  };

  return (
    <section>
      {can(me, "roles:create") && (
        <div className="toolbar">
          <button className="primary" onClick={() => setEditing(null)}>+ Thêm vai trò</button>
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead><tr><th>Mã</th><th>Tên</th><th>Quyền</th><th>Người dùng</th><th>Loại</th><th>Thao tác</th></tr></thead>
          <tbody>
            {!roles.length && <tr><td colSpan="6" style={{ textAlign: "center" }}>Không có dữ liệu</td></tr>}
            {roles.map((role) => (
              <tr key={role.id}>
                <td>{role.code}</td>
                <td>{role.name}{role.description && <div className="muted">{role.description}</div>}</td>
                <td>{role.permissions.map((p) => <span className="badge" key={p}>{p}</span>)}</td>
                <td>{role.userCount}</td>
                <td><span className={`badge${role.isSystem ? " system" : ""}`}>{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td>
                <td>
                  {can(me, "roles:update") && <button onClick={() => setEditing(role)}>Sửa</button>}
                  {can(me, "roles:delete") && !role.isSystem && <button className="danger" onClick={() => deleteRole(role)}>Xóa</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination meta={meta} limit={limit} onPageChange={setPage} onLimitChange={(value) => { setLimit(value); setPage(1); }} />
      {editing !== undefined && (
        <RoleModal role={editing} catalog={canReadCatalog ? catalog : []} me={me} notify={notify}
          onClose={() => setEditing(undefined)} onSaved={async () => {
            setEditing(undefined);
            await refreshAfterSave();
          }} onError={async (err, patched) => {
            await handleError(err);
            if (err.status === 404) {
              setEditing(undefined);
              await fetchRoles();
            } else if (patched) {
              await refreshAfterSave();
            }
          }} />
      )}
    </section>
  );
}
